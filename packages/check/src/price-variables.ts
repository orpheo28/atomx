// The variables a factory's price depends on, read from the board (as a factory listed them, 3 Dec. 2026): single
// board or panel, size, solder joints, number of parts, one or two sides, through-hole parts, inspection, finish;
// the stencil apart. This is all the local MCP server sends to AtomX for a price: numbers, no file, no name.
//
// "Single board or panel" is the factory's choice (its grid says when it panels): the board gives its size only.
import type { Analysis } from './analysis/run.ts';
import type { BomLine } from './analysis/bom.ts';
import { assemblyFacts, FRAME, type AssemblyFacts } from './analysis/assembly.ts';

export const PRICE_VARIABLES_VERSION = 1;

export type Finish = 'HASL_LF' | 'ENIG';

export interface PriceVariables {
  version: typeof PRICE_VARIABLES_VERSION;
  /** Size: long side and short side of the board outline, mm. */
  width_mm: number | null;
  height_mm: number | null;
  copper_layers: number | null;
  thickness_mm: number | null;
  /** Sides with assembled parts. */
  sides: 1 | 2 | null;
  top_parts: number | null;
  bottom_parts: number | null;
  /** Parts placed on one board, SMD and through-hole. */
  placed_parts: number | null;
  smd_parts: number | null;
  through_hole_parts: number | null;
  /** Different parts to buy (BOM lines with something to buy). */
  distinct_parts: number | null;
  /** Feeder positions: one per BOM line to buy and per side where its SMD parts are placed. Optional: clients before
   * 10 Dec. 2026 do not send it, and a price that needs it then lists it as missing. */
  feeder_positions?: number | null;
  /** Large parts a factory places and solders by hand (courtyard of 10 cm² or more). Optional: clients before 11 Dec.
   * 2026 do not send it. */
  large_parts?: number | null;
  smd_joints: number | null;
  tht_joints: number | null;
  /** Inspection: ball grid arrays call for X-ray; bottom-terminated packages (QFN, DFN, LGA) are counted too. */
  bga_count: number;
  qfn_count: number;
  finest_pitch_mm: number | null;
  /** Finish: the one written in the board file, else AtomX's rule (ENIG for balls or a pitch of 0.5 mm or less, HASL lead-free otherwise). */
  finish: Finish | null;
  finish_source: 'file' | 'atomx_rule' | null;
  /** Stencils: one per assembled side. */
  stencils: number | null;
  /** Copper of each layer, outer top first, in ounces (rounded to the nearest half ounce, 1 oz = 0.035 mm), as the
   * board's stackup gives it; null when the board does not declare it. Optional: clients before 11 Dec. 2026 do not
   * send it. */
  copper_oz?: number[] | null;
  /** Copper left bare by the solder mask, both sides, in cm²: what an ENIG finish plates with gold. Optional: clients
   * before 11 Dec. 2026 do not send it. */
  exposed_copper_cm2?: number | null;
}

/** Ounces of copper from a thickness in mm, to the nearest half ounce (half an ounce at least). */
const copperOz = (mm: number) => Math.max(0.5, Math.round((mm / 0.035) * 2) / 2);

/** One BOM line as sent for a price: no reference designator, no project name. */
export interface PriceBomLine {
  qty: number;
  value: string;
  footprint: string;
  mpn: string | null;
  manufacturer: string | null;
  status: 'bad' | 'warn' | 'ok' | 'none';
}

function finishOf(fileFinish: string | null, f: AssemblyFacts): { finish: Finish | null; source: PriceVariables['finish_source'] } {
  if (fileFinish) {
    if (/ENIG/i.test(fileFinish)) return { finish: 'ENIG', source: 'file' };
    if (/HAL|HASL/i.test(fileFinish) && /(lead.?free|LF|SnAgCu|pb.?free)/i.test(fileFinish)) return { finish: 'HASL_LF', source: 'file' };
  }
  if (f.placed_parts == null) return { finish: null, source: null };
  const enig = f.bga.length > 0 || (f.finest_pitch_mm != null && f.finest_pitch_mm <= FRAME.enigPitchMm);
  return { finish: enig ? 'ENIG' : 'HASL_LF', source: 'atomx_rule' };
}

export function priceVariables(a: Pick<Analysis, 'board' | 'bom'>): PriceVariables {
  const f = assemblyFacts(a);
  const { finish, source } = finishOf(a.board?.fab.copper_finish ?? null, f);
  return {
    version: PRICE_VARIABLES_VERSION,
    width_mm: f.width_mm,
    height_mm: f.height_mm,
    copper_layers: f.copper_layers,
    thickness_mm: f.thickness_mm,
    sides: f.sides,
    top_parts: f.top_parts,
    bottom_parts: f.bottom_parts,
    placed_parts: f.placed_parts,
    smd_parts: f.smd_parts,
    through_hole_parts: f.through_hole_parts,
    distinct_parts: f.distinct_parts,
    feeder_positions: f.feeder_positions,
    smd_joints: f.smd_joints,
    tht_joints: f.tht_joints,
    bga_count: f.bga.length,
    qfn_count: f.qfn.length,
    finest_pitch_mm: f.finest_pitch_mm,
    finish,
    finish_source: source,
    stencils: f.sides,
    // Absent from analyses made before 11 Dec. 2026: left out, never guessed (a price that needs them lists them missing).
    ...(f.large_parts == null ? {} : { large_parts: f.large_parts }),
    ...(a.board?.fab.copper_thickness_mm === undefined ? {} : { copper_oz: a.board.fab.copper_thickness_mm?.map(copperOz) ?? null }),
    ...(a.board?.exposed_copper_cm2 === undefined ? {} : { exposed_copper_cm2: a.board.exposed_copper_cm2 }),
  };
}

export function priceBom(lines: BomLine[] | null | undefined): PriceBomLine[] {
  return (lines ?? []).filter((l) => !l.dnp).map((l) => ({ qty: l.qty, value: l.value, footprint: l.footprint, mpn: l.mpn, manufacturer: l.manufacturer, status: l.status }));
}

const nn = (v: unknown): v is number | null => v === null || (typeof v === 'number' && Number.isFinite(v) && v >= 0);

/** Validates variables received from a client (the service never trusts them blindly). Returns an error or null. */
export function checkPriceVariables(v: unknown): string | null {
  if (!v || typeof v !== 'object') return 'variables missing';
  const o = v as Record<string, unknown>;
  if (o.version !== PRICE_VARIABLES_VERSION) return `variables version ${String(o.version)} not supported`;
  for (const k of ['width_mm', 'height_mm', 'copper_layers', 'thickness_mm', 'top_parts', 'bottom_parts', 'placed_parts', 'smd_parts', 'through_hole_parts', 'distinct_parts', 'smd_joints', 'tht_joints', 'finest_pitch_mm', 'stencils']) {
    if (!nn(o[k])) return `${k}: a number or null`;
    if (typeof o[k] === 'number' && (o[k] as number) > 1e7) return `${k}: out of range`;
  }
  for (const k of ['feeder_positions', 'large_parts', 'exposed_copper_cm2']) {
    if (o[k] !== undefined && !nn(o[k])) return `${k}: a number or null`;
    if (typeof o[k] === 'number' && (o[k] as number) > 1e7) return `${k}: out of range`;
  }
  if (o.copper_oz != null && (!Array.isArray(o.copper_oz) || o.copper_oz.length > 64 || !o.copper_oz.every((x) => typeof x === 'number' && Number.isFinite(x) && x > 0 && x <= 20))) return 'copper_oz: ounces per copper layer, or null';
  for (const k of ['bga_count', 'qfn_count']) if (typeof o[k] !== 'number' || !Number.isInteger(o[k]) || (o[k] as number) < 0) return `${k}: an integer`;
  if (![1, 2, null].includes(o.sides as number | null)) return 'sides: 1, 2 or null';
  if (![null, 'HASL_LF', 'ENIG'].includes(o.finish as string | null)) return 'finish: HASL_LF, ENIG or null';
  return null;
}

export function checkPriceBom(b: unknown): string | null {
  if (b == null) return null;
  if (!Array.isArray(b) || b.length > 2000) return 'bom: an array of 2000 lines at most';
  for (const l of b) {
    if (!l || typeof l !== 'object') return 'bom: lines must be objects';
    const o = l as Record<string, unknown>;
    if (typeof o.qty !== 'number' || typeof o.value !== 'string' || typeof o.footprint !== 'string') return 'bom: qty, value and footprint per line';
    if (o.value.length > 300 || o.footprint.length > 300) return 'bom: value or footprint too long';
  }
  return null;
}
