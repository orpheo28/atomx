// Facts read directly from a .kicad_pcb (KiCad 5 to 10), without KiCad: version, copper layers,
// footprints, outline, thickness, and what the file says (or does not say) about fabrication.
// Works where kicad-cli is absent (hosted MCP server).
import { NOT_MOUNTED } from './bom.ts';
import { blockEnd, findBlock, topLevelChildren } from './sexpr.ts';

export interface FabNotes {
  /** Stackup block present. Its presence does not prove the author filled it in. */
  stackup_declared: boolean;
  /** Copper finish (ENIG, HAL SnPb, …) or null when absent. */
  copper_finish: string | null;
  /** Top solder mask colour, or null when absent. */
  mask_color: string | null;
  silkscreen_color: string | null;
  impedance_controlled: boolean;
  castellated_pads: boolean;
  edge_plating: boolean;
}

export interface BoardFacts {
  file: string;
  kicad_file_version: string | null;
  /** KiCad major version deduced from the file format date. */
  kicad_major: string;
  generator_version: string | null;
  copper_layers: number | null;
  copper_layer_names: string[];
  footprints: number;
  smd_footprints: number;
  through_hole_footprints: number;
  /** Neither SMD nor through-hole: virtual, board-only, mounting holes, logos. */
  other_footprints: number;
  /** Footprints placed on the bottom side (B.Cu). */
  bottom_footprints: number;
  /** Approximate bounding box of the Edge.Cuts graphics at board level, in mm. */
  outline_mm: { width: number; height: number } | null;
  outline_items: number;
  thickness_mm: number | null;
  /** KiCad 10 design variants declared in the board. */
  variants: string[];
  fab: FabNotes;
  /** What the factory's assembly price depends on, read from the footprints and their pads. */
  assembly: AssemblyRead;
}

/**
 * Footprints that are actually assembled: SMD or through-hole, not marked DNP, board-only or excluded
 * from the BOM (mounting holes, logos, test pads). Pads with copper only (no paste-only aperture, no
 * non-plated hole); "connect" pads (edge fingers) are not soldered.
 */
export interface AssemblyRead {
  mounted: number;
  top: number;
  bottom: number;
  smd: number;
  tht: number;
  /** Solder joints: copper pads of the mounted footprints (a BGA counts one per ball). */
  solder_joints: number;
  smd_joints: number;
  tht_joints: number;
  /** Ball grid arrays (BGA, WLCSP, CSP), by reference. */
  bga_refs: string[];
  /** Bottom-terminated packages without leads (QFN, DFN, SON, LGA), by reference. */
  qfn_refs: string[];
  /** Smallest centre-to-centre distance between two identical pads of one mounted footprint with 4 SMD pads or more, in mm. */
  finest_pitch_mm: number | null;
  finest_pitch_ref: string | null;
  /** References of the mounted SMD parts, by side: what the factory's feeder positions are counted from. Absent in
   * analyses made before 10 Dec. 2026. */
  smd_refs?: { top: string[]; bottom: string[] };
}

/**
 * A mounting hole drawn as a footprint: one plated pad and a mounting name (MountingHole, M2.5_MOUNT, HOLE_, standoff).
 * Nothing is placed or soldered there, even when the file does not exclude it from the BOM (moteus-c1, 10 Dec. 2026).
 * Conservative: a single pad with another name (a wire pad) is still a part.
 */
const MOUNTING_NAME = /(MOUNT|HOLE|STANDOFF)/i;

export const BGA_NAME = /(BGA|WLCSP|[_-]CSP|^CSP|UCSP|DSBGA)/i;
export const QFN_NAME = /(QFN|DFN|(^|[_:-])[UVWX]?SON[-_\d]|MLF|MLP|LGA)/i;

function footprintRef(fp: string): string {
  return /\(property\s+"Reference"\s+"([^"]*)"/.exec(fp)?.[1] ?? /\(fp_text\s+reference\s+"?([^"\s)]+)"?/.exec(fp)?.[1] ?? '?';
}

interface Pad { num: string; type: string; shape: string; x: number; y: number; w: number; h: number; copper: boolean }

function padsOf(fp: string): Pad[] {
  const out: Pad[] = [];
  const re = /\(pad\s/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(fp))) {
    const blk = fp.slice(m.index, blockEnd(fp, m.index));
    re.lastIndex = m.index + blk.length;
    const head = /^\(pad\s+(?:"([^"]*)"|(\S+))\s+(\w+)\s+(\w+)/.exec(blk);
    const at = /\(at\s+(-?[\d.]+)\s+(-?[\d.]+)/.exec(blk);
    const size = /\(size\s+([\d.]+)\s+([\d.]+)/.exec(blk);
    const layers = /\(layers\s+([^)]*)\)/.exec(blk)?.[1] ?? '';
    if (!head || !at) continue;
    out.push({ num: head[1] ?? head[2], type: head[3], shape: head[4], x: +at[1], y: +at[2], w: size ? +size[1] : 0, h: size ? +size[2] : 0, copper: /\.Cu\b/.test(layers) });
  }
  return out;
}

const near = (a: number, b: number) => Math.abs(a - b) <= 0.05 * Math.max(a, b) + 0.005;
const sameSize = (a: Pad, b: Pad) => (near(a.w, b.w) && near(a.h, b.h)) || (near(a.w, b.h) && near(a.h, b.w));

function footprintValue(fp: string): string {
  return /\(property\s+"Value"\s+"([^"]*)"/.exec(fp)?.[1] ?? /\(fp_text\s+value\s+"?([^"\s)]+)"?/.exec(fp)?.[1] ?? '';
}

/** `notMounted`: references the schematic marks "do not populate", not carried over to the board. A footprint whose
 * value says so itself (DNP, DNF, NC…, as the BOM reads it) is not placed either. */
export function readAssembly(fps: string[], notMounted: ReadonlySet<string> = new Set()): AssemblyRead {
  const r: AssemblyRead = { mounted: 0, top: 0, bottom: 0, smd: 0, tht: 0, solder_joints: 0, smd_joints: 0, tht_joints: 0, bga_refs: [], qfn_refs: [], finest_pitch_mm: null, finest_pitch_ref: null, smd_refs: { top: [], bottom: [] } };
  for (const fp of fps) {
    const attr = /\(attr\s+([^)]*)\)/.exec(fp)?.[1] ?? '';
    const pads = padsOf(fp);
    const isSmd = /\bsmd\b/.test(attr);
    const isTht = /\bthrough_hole\b/.test(attr) || (!attr && pads.some((p) => p.type === 'thru_hole'));
    if (!isSmd && !isTht) continue;
    if (/\b(dnp|board_only|exclude_from_bom|virtual)\b/.test(attr) || /\(dnp(\s+yes)?\)/.test(fp)) continue;
    const name = /^\((?:footprint|module)\s+"?([^"\s)]+)"?/.exec(fp)?.[1] ?? '';
    const copper = pads.filter((p) => p.copper && (p.type === 'smd' || p.type === 'thru_hole'));
    if (isTht && copper.length === 1 && copper[0].type === 'thru_hole' && MOUNTING_NAME.test(name)) continue;
    const ref = footprintRef(fp);
    if (notMounted.has(ref) || NOT_MOUNTED.test(footprintValue(fp).trim())) continue;
    r.mounted++;
    if (isSmd) r.smd++; else r.tht++;
    const side = /\(layer\s+"?([^")\s]+)"?\)/.exec(fp)?.[1] === 'B.Cu' ? 'bottom' : 'top';
    r[side]++;
    if (isSmd) r.smd_refs![side].push(ref);
    const soldered = pads.filter((p) => p.copper && (p.type === 'smd' || p.type === 'thru_hole'));
    for (const p of soldered) {
      r.solder_joints++;
      if (p.type === 'smd') r.smd_joints++; else r.tht_joints++;
    }
    const smdPads = soldered.filter((p) => p.type === 'smd');
    const balls = smdPads.filter((p) => p.shape === 'circle' && /^[A-Z]{1,2}\d{1,2}$/.test(p.num));
    if (BGA_NAME.test(name) || (balls.length >= 9 && balls.length >= smdPads.length * 0.8)) r.bga_refs.push(ref);
    else if (QFN_NAME.test(name)) r.qfn_refs.push(ref);
    if (smdPads.length >= 4) {
      let min = Infinity;
      for (let i = 0; i < smdPads.length; i++) {
        for (let j = i + 1; j < smdPads.length; j++) {
          const a = smdPads[i], b = smdPads[j];
          // Pitch is measured between two identical pads (a row of pins), not between a pin and a
          // thermal pad, a shield tab or the sense pad of a current shunt.
          if (a.num === b.num || !sameSize(a, b)) continue;
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d > 0.05 && d < min) min = d;
        }
      }
      if (Number.isFinite(min) && (r.finest_pitch_mm === null || min < r.finest_pitch_mm - 1e-6)) {
        r.finest_pitch_mm = Math.round(min * 100) / 100;
        r.finest_pitch_ref = ref;
      }
    }
  }
  return r;
}

export function kicadMajorFromVersion(v: string | null): string {
  const n = Number(v);
  if (!v || !Number.isFinite(n)) return 'inconnue';
  if (n >= 20260101) return '10';
  if (n >= 20241229) return '9';
  if (n >= 20240108) return '8';
  if (n >= 20221018) return '7';
  if (n >= 20211014) return '6';
  return '5';
}

const unquote = (s: string | undefined) => (s === undefined ? null : s.replace(/^"|"$/g, ''));

export function readFabNotes(src: string): FabNotes {
  const setup = findBlock(src, 'setup') ?? '';
  const stackup = findBlock(setup, 'stackup');
  const blk = stackup ?? '';
  const layerColor = (layer: string) => {
    const i = blk.search(new RegExp(`\\(layer "${layer.replace('.', '\\.')}"`));
    if (i < 0) return null;
    const layerBlk = blk.slice(i, blockEnd(blk, i));
    return unquote(/\(color "?([^")]+)"?\)/.exec(layerBlk)?.[1]);
  };
  const finish = unquote(/\(copper_finish "?([^")]+)"?\)/.exec(blk)?.[1]);
  return {
    stackup_declared: stackup !== null,
    copper_finish: finish && finish !== 'None' ? finish : null,
    mask_color: layerColor('F.Mask'),
    silkscreen_color: layerColor('F.SilkS'),
    impedance_controlled: /\(impedance_controlled yes\)/.test(blk),
    castellated_pads: /\(castellated_pads yes\)/.test(blk),
    edge_plating: /\(edge_plating yes\)/.test(blk),
  };
}

export function readKicadPcb(src: string, file = 'board.kicad_pcb', notMounted?: ReadonlySet<string>): BoardFacts {
  const head = src.slice(0, 400);
  const version = /\(version\s+(\d+)\)/.exec(head)?.[1] ?? null;
  const generatorVersion = /\(generator_version\s+"([^"]+)"\)/.exec(head)?.[1] ?? null;
  const children = topLevelChildren(src);

  const layersBlock = children.find((c) => c.startsWith('(layers'));
  const copper: string[] = [];
  if (layersBlock) {
    for (const m of layersBlock.matchAll(/\(\s*\d+\s+"?([A-Za-z0-9_.]+\.Cu)"?\s+(signal|power|mixed|jumper)/g)) copper.push(m[1]);
  }

  const fps = children.filter((c) => c.startsWith('(footprint') || c.startsWith('(module'));
  let smd = 0;
  let tht = 0;
  let bottom = 0;
  for (const fp of fps) {
    if (/\(attr\s+smd\b/.test(fp)) smd++;
    else if (/\(attr\s+through_hole\b/.test(fp)) tht++;
    // KiCad 5 writes no attr for through-hole parts.
    else if (!/\(attr\s/.test(fp) && /\(pad\s+\S+\s+thru_hole\b/.test(fp)) tht++;
    // The footprint's own layer is the first (layer …) of its block, before its pads.
    if (/\(layer\s+"?([^")\s]+)"?\)/.exec(fp)?.[1] === 'B.Cu') bottom++;
  }

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  let items = 0;
  const grow = (x: number, y: number) => {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  };
  for (const c of children) {
    if (!c.startsWith('(gr_')) continue;
    if (!/\(layer\s+"?Edge\.Cuts"?\)/.test(c)) continue;
    items++;
    if (c.startsWith('(gr_circle')) {
      const center = /\(center\s+(-?[\d.]+)\s+(-?[\d.]+)\)/.exec(c);
      const end = /\(end\s+(-?[\d.]+)\s+(-?[\d.]+)\)/.exec(c);
      if (center && end) {
        const cx = +center[1], cy = +center[2];
        const r = Math.hypot(+end[1] - cx, +end[2] - cy);
        grow(cx - r, cy - r); grow(cx + r, cy + r);
      }
      continue;
    }
    for (const m of c.matchAll(/\((?:start|end|mid|xy)\s+(-?[\d.]+)\s+(-?[\d.]+)\)/g)) grow(+m[1], +m[2]);
  }
  const round = (n: number) => Math.round(n * 100) / 100;
  const outline = items > 0 && Number.isFinite(minX) ? { width: round(maxX - minX), height: round(maxY - minY) } : null;

  const general = children.find((c) => c.startsWith('(general'));
  const t = general ? /\(thickness\s+([\d.]+)\)/.exec(general)?.[1] : undefined;
  const variantsBlock = children.find((c) => c.startsWith('(variants'));
  const variants = variantsBlock ? [...variantsBlock.matchAll(/\(name\s+"([^"]+)"\)/g)].map((m) => m[1]) : [];

  return {
    file,
    kicad_file_version: version,
    kicad_major: kicadMajorFromVersion(version),
    generator_version: generatorVersion,
    copper_layers: layersBlock ? copper.length : null,
    copper_layer_names: copper,
    footprints: fps.length,
    smd_footprints: smd,
    through_hole_footprints: tht,
    other_footprints: fps.length - smd - tht,
    bottom_footprints: bottom,
    outline_mm: outline,
    outline_items: items,
    thickness_mm: t === undefined ? null : Number.parseFloat(t),
    variants: [...new Set(variants)],
    fab: readFabNotes(src),
    assembly: readAssembly(fps, notMounted),
  };
}
