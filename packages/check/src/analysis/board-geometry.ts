// The geometry of a .kicad_pcb that the assembly rules need (assembly-rules.ts): footprints with their pads in board
// coordinates, vias with their protection (filled, capped, plugged), tracks, silkscreen and solder mask graphics, and the
// board's own defaults. Read from the file only, without KiCad. Millimetres, KiCad's axes (y down).
//
// Positions: a pad's (at x y) is relative to its footprint, before the footprint's rotation; the board position is the
// footprint's position plus that offset turned by the footprint's angle, as KiCad does (RotatePoint). Checked against
// KiCad's own pad positions (pcbnew) on the five example boards. A pad's own angle in the file is absolute (it already
// includes the footprint's); no angle written means 0.
import { blockEnd, topLevelChildren } from './sexpr.ts';

export interface Point { x: number; y: number }

export interface BoardPad {
  num: string;
  type: 'smd' | 'thru_hole' | 'np_thru_hole' | 'connect' | string;
  shape: string;
  /** Centre on the board. */
  x: number;
  y: number;
  /** Absolute angle of the pad, in degrees. */
  angle: number;
  w: number;
  h: number;
  layers: string[];
  /** Copper on the top or bottom outer layer. */
  top: boolean;
  bottom: boolean;
  paste_top: boolean;
  paste_bottom: boolean;
  copper: boolean;
  /** Drill diameter (the smaller side of an oval hole), 0 for an SMD pad. */
  drill: number;
  paste_margin: number | null;
  paste_ratio: number | null;
  mask_margin: number | null;
}

export interface BoardFootprint {
  ref: string;
  /** Library and name, as in the file ("Package_BGA:BGA-64_…"). */
  name: string;
  side: 'top' | 'bottom';
  x: number;
  y: number;
  angle: number;
  attr: string;
  /** Assembled: SMD or through-hole, not DNP, board-only, excluded from the BOM or virtual (same rule as readAssembly). */
  mounted: boolean;
  smd: boolean;
  pads: BoardPad[];
  paste_margin: number | null;
  paste_ratio: number | null;
  mask_margin: number | null;
  /** Silkscreen and mask graphics of the footprint, in board coordinates. */
  graphics: Graphic[];
}

export interface Graphic {
  layer: string;
  /** Polyline in board coordinates (a closed shape repeats its first point); a text is its anchor alone. */
  points: Point[];
  filled: boolean;
  kind: 'line' | 'shape' | 'text';
}

export interface BoardVia {
  x: number;
  y: number;
  size: number;
  drill: number;
  layers: string[];
  kind: 'through' | 'blind' | 'micro';
  /** Filled, capped, or plugged on that side (IPC-4761 types III to VII), from the via or the board's defaults. */
  closed_top: boolean;
  closed_bottom: boolean;
}

export interface BoardTrack { start: Point; end: Point; width: number; layer: string }

export interface BoardSetup {
  pad_to_mask_clearance: number;
  solder_mask_min_width: number;
  pad_to_paste_clearance: number;
  pad_to_paste_clearance_ratio: number;
}

export interface BoardGeometry {
  footprints: BoardFootprint[];
  vias: BoardVia[];
  tracks: BoardTrack[];
  graphics: Graphic[];
  setup: BoardSetup;
}

const n = (s: string | undefined) => (s === undefined ? NaN : Number(s));
const numOf = (blk: string, key: string): number | null => {
  const m = new RegExp(`\\(${key}\\s+(-?[\\d.]+)\\)`).exec(blk);
  return m ? Number(m[1]) : null;
};
const first = (blk: string, re: RegExp) => re.exec(blk);

/** KiCad's rotation of a point by an angle in degrees (RotatePoint): counter-clockwise on screen, y down. */
export function rotate(p: Point, deg: number): Point {
  if (!deg) return p;
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a), s = Math.sin(a);
  return { x: p.x * c + p.y * s, y: -p.x * s + p.y * c };
}

/** Direct children of a list given as text: "(footprint … (pad …) (fp_line …))" → its "(pad …)", "(fp_line …)"… */
function children(blk: string): string[] {
  return topLevelChildren(blk);
}

function layersOf(blk: string): string[] {
  const m = /\(layers\s+([^)]*)\)/.exec(blk);
  return m ? [...m[1].matchAll(/"([^"]+)"|(\S+)/g)].map((x) => x[1] ?? x[2]) : [];
}

const has = (layers: string[], side: 'F' | 'B', kind: 'Cu' | 'Paste' | 'Mask') =>
  layers.some((l) => l === `${side}.${kind}` || l === `*.${kind}` || (kind === 'Cu' && l === 'F&B.Cu'));

function readPad(blk: string, fp: { x: number; y: number; angle: number }): BoardPad | null {
  const head = /^\(pad\s+(?:"([^"]*)"|(\S+))\s+(\w+)\s+(\w+)/.exec(blk);
  const at = first(blk, /\(at\s+(-?[\d.]+)\s+(-?[\d.]+)(?:\s+(-?[\d.]+))?\)/);
  if (!head || !at) return null;
  const size = /\(size\s+([\d.]+)\s+([\d.]+)\)/.exec(blk);
  const drill = /\(drill\s+(?:oval\s+)?([\d.]+)(?:\s+([\d.]+))?/.exec(blk);
  const layers = layersOf(blk);
  const off = rotate({ x: n(at[1]), y: n(at[2]) }, fp.angle);
  return {
    num: head[1] ?? head[2],
    type: head[3],
    shape: head[4],
    x: fp.x + off.x,
    y: fp.y + off.y,
    angle: at[3] ? Number(at[3]) : 0,
    w: size ? Number(size[1]) : 0,
    h: size ? Number(size[2]) : 0,
    layers,
    top: has(layers, 'F', 'Cu'),
    bottom: has(layers, 'B', 'Cu'),
    paste_top: has(layers, 'F', 'Paste'),
    paste_bottom: has(layers, 'B', 'Paste'),
    copper: layers.some((l) => /\.Cu$/.test(l)),
    drill: drill ? Math.min(Number(drill[1]), drill[2] ? Number(drill[2]) : Infinity) : 0,
    paste_margin: numOf(blk, 'solder_paste_margin'),
    paste_ratio: numOf(blk, 'solder_paste_margin_ratio') ?? numOf(blk, 'solder_paste_ratio'),
    mask_margin: numOf(blk, 'solder_mask_margin'),
  };
}

const LAYER = /\(layer\s+"?([^")\s]+)"?/;

/** A graphic item (fp_* or gr_*) as a polyline; `local` turns footprint coordinates into board ones. */
function readGraphic(blk: string, local: (p: Point) => Point): Graphic | null {
  const kind = /^\((?:fp|gr)_(\w+)/.exec(blk)?.[1];
  const layer = LAYER.exec(blk)?.[1] ?? '';
  const filled = /\(fill\s+(yes|solid)\)/.test(blk);
  const pt = (key: string) => {
    const m = new RegExp(`\\(${key}\\s+(-?[\\d.]+)\\s+(-?[\\d.]+)`).exec(blk);
    return m ? local({ x: Number(m[1]), y: Number(m[2]) }) : null;
  };
  if (kind === 'line') {
    const a = pt('start'), b = pt('end');
    return a && b ? { layer, points: [a, b], filled: false, kind: 'line' } : null;
  }
  if (kind === 'rect') {
    const sm = /\(start\s+(-?[\d.]+)\s+(-?[\d.]+)/.exec(blk), em = /\(end\s+(-?[\d.]+)\s+(-?[\d.]+)/.exec(blk);
    if (!sm || !em) return null;
    const [x1, y1, x2, y2] = [n(sm[1]), n(sm[2]), n(em[1]), n(em[2])];
    const pts = [{ x: x1, y: y1 }, { x: x2, y: y1 }, { x: x2, y: y2 }, { x: x1, y: y2 }, { x: x1, y: y1 }].map(local);
    return { layer, points: pts, filled, kind: 'shape' };
  }
  if (kind === 'circle') {
    const c = /\(center\s+(-?[\d.]+)\s+(-?[\d.]+)/.exec(blk), e = /\(end\s+(-?[\d.]+)\s+(-?[\d.]+)/.exec(blk);
    if (!c || !e) return null;
    const cx = n(c[1]), cy = n(c[2]);
    const r = Math.hypot(n(e[1]) - cx, n(e[2]) - cy);
    const pts = Array.from({ length: 17 }, (_, i) => local({ x: cx + r * Math.cos((i / 16) * 2 * Math.PI), y: cy + r * Math.sin((i / 16) * 2 * Math.PI) }));
    return { layer, points: pts, filled, kind: 'shape' };
  }
  if (kind === 'arc') {
    const a = pt('start'), m = pt('mid'), b = pt('end');
    return a && b ? { layer, points: m ? [a, m, b] : [a, b], filled: false, kind: 'line' } : null;
  }
  if (kind === 'poly' || kind === 'curve') {
    const pts = [...(/\(pts\s/.test(blk) ? blk.slice(blk.indexOf('(pts')) : '').matchAll(/\(xy\s+(-?[\d.]+)\s+(-?[\d.]+)\)/g)].map((m) => local({ x: Number(m[1]), y: Number(m[2]) }));
    if (pts.length < 2) return null;
    if (kind === 'poly') pts.push(pts[0]);
    return { layer, points: pts, filled: kind === 'poly' && (filled || !/\(fill\s+(no|none)\)/.test(blk)), kind: 'shape' };
  }
  if (kind === 'text') {
    // Hidden: "(hide yes)" (KiCad 8 and later) or a bare "hide" word (KiCad 5 to 7).
    if (/\(hide(\s+yes)?\)/.test(blk) || /[\s)]hide[\s)]/.test(blk)) return null;
    const at = /\(at\s+(-?[\d.]+)\s+(-?[\d.]+)/.exec(blk);
    return at ? { layer, points: [local({ x: n(at[1]), y: n(at[2]) })], filled: false, kind: 'text' } : null;
  }
  return null;
}

/** A footprint property drawn on a layer (KiCad 8 and later): its anchor, unless hidden. */
function readProperty(blk: string, local: (p: Point) => Point): Graphic | null {
  if (/\(hide\s+yes\)/.test(blk) || !LAYER.test(blk)) return null;
  const at = /\(at\s+(-?[\d.]+)\s+(-?[\d.]+)/.exec(blk);
  return at ? { layer: LAYER.exec(blk)![1], points: [local({ x: n(at[1]), y: n(at[2]) })], filled: false, kind: 'text' } : null;
}

function footprintRef(fp: string): string {
  return /\(property\s+"Reference"\s+"([^"]*)"/.exec(fp)?.[1] ?? /\(fp_text\s+reference\s+"?([^"\s)]+)"?/.exec(fp)?.[1] ?? '?';
}

function readFootprint(blk: string): BoardFootprint {
  const name = /^\((?:footprint|module)\s+"?([^"\s)]+)"?/.exec(blk)?.[1] ?? '';
  const layer = LAYER.exec(blk)?.[1] ?? 'F.Cu';
  const at = /\(at\s+(-?[\d.]+)\s+(-?[\d.]+)(?:\s+(-?[\d.]+))?\)/.exec(blk);
  const pos = { x: at ? n(at[1]) : 0, y: at ? n(at[2]) : 0, angle: at?.[3] ? Number(at[3]) : 0 };
  const local = (p: Point) => { const r = rotate(p, pos.angle); return { x: pos.x + r.x, y: pos.y + r.y }; };
  const attr = /\(attr\s+([^)]*)\)/.exec(blk)?.[1] ?? '';
  const pads: BoardPad[] = [];
  const graphics: Graphic[] = [];
  // Footprint-level margins are direct children; pads carry their own.
  let paste_margin: number | null = null, paste_ratio: number | null = null, mask_margin: number | null = null;
  for (const c of children(blk)) {
    if (c.startsWith('(pad ') || c.startsWith('(pad\t') || c.startsWith('(pad\n')) {
      const p = readPad(c, pos);
      if (p) pads.push(p);
    } else if (/^\(fp_(line|rect|circle|arc|poly|curve|text)\b/.test(c)) {
      const g = readGraphic(c, local);
      if (g) graphics.push(g);
    } else if (c.startsWith('(property')) {
      const g = readProperty(c, local);
      if (g) graphics.push(g);
    } else if (c.startsWith('(solder_paste_margin ')) paste_margin = numOf(c, 'solder_paste_margin');
    else if (c.startsWith('(solder_paste_ratio ') || c.startsWith('(solder_paste_margin_ratio ')) paste_ratio = numOf(c, 'solder_paste_ratio') ?? numOf(c, 'solder_paste_margin_ratio');
    else if (c.startsWith('(solder_mask_margin ')) mask_margin = numOf(c, 'solder_mask_margin');
  }
  const smd = /\bsmd\b/.test(attr);
  const tht = /\bthrough_hole\b/.test(attr) || (!attr && pads.some((p) => p.type === 'thru_hole'));
  const excluded = /\b(dnp|board_only|exclude_from_bom|virtual)\b/.test(attr) || /\(dnp(\s+yes)?\)/.test(blk);
  return {
    ref: footprintRef(blk), name, side: layer === 'B.Cu' ? 'bottom' : 'top', x: pos.x, y: pos.y, angle: pos.angle, attr,
    mounted: (smd || tht) && !excluded, smd, pads, paste_margin, paste_ratio, mask_margin, graphics,
  };
}

/** "(tenting (front yes) (back none))" or "(tenting front back)" → the value per side: true, false, or null (board default). */
function sides(blk: string, key: string): { front: boolean | null; back: boolean | null } {
  const i = blk.search(new RegExp(`\\(${key}[\\s)]`));
  if (i < 0) return { front: null, back: null };
  const b = blk.slice(i, blockEnd(blk, i));
  const side = (s: 'front' | 'back') => {
    const m = new RegExp(`\\(${s}\\s+(yes|no|none)\\)`).exec(b);
    if (m) return m[1] === 'yes' ? true : m[1] === 'no' ? false : null;
    return new RegExp(`\\s${s}[\\s)]`).test(b) ? true : null;
  };
  return { front: side('front'), back: side('back') };
}
const flag = (blk: string, key: string): boolean | null => {
  const m = new RegExp(`\\(${key}\\s+(yes|no)\\)`).exec(blk);
  return m ? m[1] === 'yes' : null;
};

export function readBoardGeometry(src: string): BoardGeometry {
  const top = topLevelChildren(src);
  const setupBlk = top.find((c) => c.startsWith('(setup')) ?? '';
  const setup: BoardSetup = {
    pad_to_mask_clearance: numOf(setupBlk, 'pad_to_mask_clearance') ?? 0,
    solder_mask_min_width: numOf(setupBlk, 'solder_mask_min_width') ?? 0,
    pad_to_paste_clearance: numOf(setupBlk, 'pad_to_paste_clearance') ?? 0,
    pad_to_paste_clearance_ratio: numOf(setupBlk, 'pad_to_paste_clearance_ratio') ?? 0,
  };
  // The board's defaults for via protection (KiCad 9 and later), before the pcbplotparams block.
  const setupHead = setupBlk.split('(pcbplotparams')[0];
  const boardPlug = sides(setupHead, 'plugging');
  const boardFill = flag(setupHead, 'filling') ?? false;
  const boardCap = flag(setupHead, 'capping') ?? false;

  const footprints: BoardFootprint[] = [];
  const vias: BoardVia[] = [];
  const tracks: BoardTrack[] = [];
  const graphics: Graphic[] = [];
  const id = (p: Point) => p;
  for (const c of top) {
    if (c.startsWith('(footprint') || c.startsWith('(module')) footprints.push(readFootprint(c));
    else if (c.startsWith('(via')) {
      const at = /\(at\s+(-?[\d.]+)\s+(-?[\d.]+)/.exec(c);
      if (!at) continue;
      const kind = /^\(via\s+micro\b/.test(c) ? 'micro' : /^\(via\s+blind\b/.test(c) ? 'blind' : 'through';
      const plug = sides(c, 'plugging');
      const fill = flag(c, 'filling') ?? boardFill;
      const cap = flag(c, 'capping') ?? boardCap;
      vias.push({
        x: n(at[1]), y: n(at[2]), size: numOf(c, 'size') ?? 0, drill: numOf(c, 'drill') ?? 0, layers: layersOf(c), kind,
        closed_top: fill || cap || (plug.front ?? boardPlug.front ?? false),
        closed_bottom: fill || cap || (plug.back ?? boardPlug.back ?? false),
      });
    } else if (c.startsWith('(segment')) {
      const s = /\(start\s+(-?[\d.]+)\s+(-?[\d.]+)/.exec(c), e = /\(end\s+(-?[\d.]+)\s+(-?[\d.]+)/.exec(c);
      if (s && e) tracks.push({ start: { x: n(s[1]), y: n(s[2]) }, end: { x: n(e[1]), y: n(e[2]) }, width: numOf(c, 'width') ?? 0, layer: LAYER.exec(c)?.[1] ?? '' });
    } else if (/^\(gr_(line|rect|circle|arc|poly|curve|text)\b/.test(c)) {
      const g = readGraphic(c, id);
      if (g) graphics.push(g);
    }
  }
  return { footprints, vias, tracks, graphics, setup };
}

// ---------- Shapes ----------

/** The point in the pad's own frame (its centre at 0, its sides along the axes). */
function inPadFrame(pad: Pick<BoardPad, 'x' | 'y' | 'angle'>, p: Point): Point {
  const d = { x: p.x - pad.x, y: p.y - pad.y };
  // The inverse of rotate(…, angle).
  return rotate(d, -pad.angle);
}

/**
 * Whether a disc of radius r centred on p touches the pad's shape grown by `grow` on each side (negative: shrunk).
 * Rectangles, rounded rectangles, trapezoids and custom pads are taken as their rectangle; ovals as a stadium.
 */
export function discTouchesPad(pad: Pick<BoardPad, 'x' | 'y' | 'angle' | 'w' | 'h' | 'shape'>, p: Point, r: number, grow = { x: 0, y: 0 }): boolean {
  const q = inPadFrame(pad, p);
  const hw = pad.w / 2 + grow.x, hh = pad.h / 2 + grow.y;
  if (hw <= 0 || hh <= 0) return false;
  if (pad.shape === 'circle') return Math.hypot(q.x, q.y) < Math.min(hw, hh) + r;
  if (pad.shape === 'oval') {
    const rad = Math.min(hw, hh);
    const cx = Math.max(-(hw - rad), Math.min(hw - rad, q.x));
    const cy = Math.max(-(hh - rad), Math.min(hh - rad, q.y));
    return Math.hypot(q.x - cx, q.y - cy) < rad + r;
  }
  const dx = Math.max(0, Math.abs(q.x) - hw), dy = Math.max(0, Math.abs(q.y) - hh);
  return (dx === 0 && dy === 0) || Math.hypot(dx, dy) < r;
}

export interface Box { minX: number; minY: number; maxX: number; maxY: number }

export const inBox = (b: Box, p: Point) => p.x > b.minX && p.x < b.maxX && p.y > b.minY && p.y < b.maxY;

/** Whether the segment a-b crosses the inside of the box (Liang-Barsky clipping). */
export function segmentInBox(b: Box, a: Point, c: Point): boolean {
  if (inBox(b, a) || inBox(b, c)) return true;
  let t0 = 0, t1 = 1;
  const dx = c.x - a.x, dy = c.y - a.y;
  const clip = (p: number, q: number) => {
    if (p === 0) return q > 0;
    const t = q / p;
    if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; }
    else { if (t < t0) return false; if (t < t1) t1 = t; }
    return true;
  };
  return clip(-dx, a.x - b.minX) && clip(dx, b.maxX - a.x) && clip(-dy, a.y - b.minY) && clip(dy, b.maxY - a.y) && t1 - t0 > 1e-9;
}
