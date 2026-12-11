// The variables a factory's assembly price depends on (as a factory listed them, 3 Dec. 2026): single board
// or panel, size, solder joints, number of parts, one or two sides, through-hole parts, inspection, finish.
// The stencil is apart. AtomX reads what the files say, shows it on the board sheet and records it with the
// quote request, so that the factory sees them. The price is computed from them by the factories' formulas (core pricing).
//
// The starting frame of the guaranteed price is a hypothesis (3 Dec. 2026), shown as such: the page says
// whether the board fits and why. The price itself comes from the factories' formulas (core pricing), not from here.
import type { Analysis } from './run.ts';

export interface AssemblyFacts {
  width_mm: number | null;
  height_mm: number | null;
  copper_layers: number | null;
  thickness_mm: number | null;
  /** Sides with assembled parts: 1, 2, or null when the board was not read. */
  sides: 1 | 2 | null;
  top_parts: number | null;
  bottom_parts: number | null;
  /** Parts placed on one board (footprints actually assembled). */
  placed_parts: number | null;
  smd_parts: number | null;
  through_hole_parts: number | null;
  /** Different parts to buy (BOM lines with something to buy). */
  distinct_parts: number | null;
  /**
   * Feeder positions of the pick-and-place: one per BOM line to buy and per side where its SMD parts are placed (a line
   * placed on both sides counts two: a factory, 9 Dec. 2026, "usually yes"). Through-hole parts are placed by hand, with
   * no feeder. Null when the board or the BOM is not read, or the analysis is older than this count.
   */
  feeder_positions: number | null;
  /** Large parts placed and soldered by hand (courtyard of LARGE_PART_CM2 or more, pcb.ts). Null when the analysis is
   * older than this count. */
  large_parts: number | null;
  large_refs: string[];
  solder_joints: number | null;
  /** Joints of SMD pads and of through-hole pads (a factory prices them apart). */
  smd_joints: number | null;
  tht_joints: number | null;
  bga: string[];
  qfn: string[];
  finest_pitch_mm: number | null;
  finest_pitch_ref: string | null;
  /** Where each figure comes from, in plain words. */
  sources: string[];
}

export function assemblyFacts(a: Pick<Analysis, 'board' | 'bom'>): AssemblyFacts {
  const b = a.board;
  const st = b?.stats ?? null;
  const asm = b?.assembly ?? null;
  const w = st?.width_mm ?? b?.outline_mm?.width ?? null;
  const h = st?.height_mm ?? b?.outline_mm?.height ?? null;
  const sources: string[] = [];
  if (b) sources.push('Board (.kicad_pcb): size, layers, parts placed per side, pads to solder, packages and pitch.');
  if (a.bom) sources.push('BOM (schematic): number of distinct parts to buy.');
  return {
    width_mm: w == null ? null : Math.max(w, h ?? 0),
    height_mm: h == null ? null : Math.min(w ?? h, h),
    copper_layers: b?.copper_layers ?? null,
    thickness_mm: st?.thickness_mm ?? b?.thickness_mm ?? null,
    sides: asm ? (asm.top > 0 && asm.bottom > 0 ? 2 : 1) : null,
    top_parts: asm?.top ?? null,
    bottom_parts: asm?.bottom ?? null,
    placed_parts: asm?.mounted ?? null,
    smd_parts: asm?.smd ?? null,
    through_hole_parts: asm?.tht ?? null,
    distinct_parts: a.bom ? a.bom.summary.purchased_lines : null,
    feeder_positions: feederPositions(a),
    large_parts: asm?.large_refs ? asm.large_refs.length : null,
    large_refs: asm?.large_refs ?? [],
    solder_joints: asm?.solder_joints ?? null,
    smd_joints: asm?.smd_joints ?? null,
    tht_joints: asm?.tht_joints ?? null,
    bga: asm?.bga_refs ?? [],
    qfn: asm?.qfn_refs ?? [],
    finest_pitch_mm: asm?.finest_pitch_mm ?? null,
    finest_pitch_ref: asm?.finest_pitch_ref ?? null,
    sources,
  };
}

function feederPositions(a: Pick<Analysis, 'board' | 'bom'>): number | null {
  const sides = a.board?.assembly?.smd_refs;
  if (!sides || !a.bom) return null;
  const top = new Set(sides.top);
  const bottom = new Set(sides.bottom);
  return a.bom.lines
    .filter((l) => l.status !== 'none' && !l.dnp)
    .reduce((n, l) => n + (l.refs.some((r) => top.has(r)) ? 1 : 0) + (l.refs.some((r) => bottom.has(r)) ? 1 : 0), 0);
}

// ---------- Starting frame of the guaranteed price (hypothesis of 3 Dec. 2026) ----------

export const FRAME = {
  minLayers: 2,
  maxLayers: 4,
  maxBoards: 100,
  maxDistinctParts: 60,
  minAreaCm2: 15,
  maxAreaCm2: 90,
  /** Finest pitch at or below which ENIG is proposed instead of lead-free HASL. */
  enigPitchMm: 0.5,
} as const;

export const FRAME_SUMMARY =
  'Starting frame of the guaranteed price (hypothesis of 3 Dec. 2026, accepted by no factory yet): SMD only, 2 to 4 layers, 15 to 90 cm², up to 100 boards, parts in stock, at most 60 distinct parts; optical inspection (AOI) of each board, X-ray for ball grid arrays; lead-free HASL by default, ENIG when the pitch needs it; panel chosen by the factory; stencil included.';

export type FrameVerdict = 'in' | 'out' | 'pending' | 'unknown';

export interface FrameItem {
  id: string;
  label: string;
  /** true: within the frame; false: outside; null: cannot be told from the files (or still undecided). */
  ok: boolean | null;
  detail: string;
}

export interface FrameCheck {
  verdict: FrameVerdict;
  /** One sentence for the page. */
  headline: string;
  items: FrameItem[];
  /** What the frame includes for this board (inspection, finish, panel, stencil). */
  includes: string[];
  hypothesis: string;
}

const n = (x: number) => new Intl.NumberFormat('en-US').format(x);
const refs = (r: string[]) => (r.length > 5 ? `${r.slice(0, 5).join(', ')}…` : r.join(', '));

/** Whether the board fits the starting frame, and why. `quantity` is known once a quote is asked. */
export function startingFrame(f: AssemblyFacts, quantity: number | null = null): FrameCheck {
  const items: FrameItem[] = [];
  const L = f.copper_layers;
  items.push({
    id: 'couches', label: '2 to 4 layers',
    ok: L == null ? null : L >= FRAME.minLayers && L <= FRAME.maxLayers,
    detail: L == null ? 'Number of layers absent (no .kicad_pcb read).' : `${n(L)} copper layer${L > 1 ? 's' : ''}.`,
  });
  const tht = f.through_hole_parts;
  items.push({
    id: 'cms', label: 'SMD parts only',
    ok: tht == null ? null : tht === 0,
    detail: tht == null ? 'Placed parts absent (no .kicad_pcb read).' : tht === 0 ? 'No through-hole part to solder.' : `${n(tht)} through-hole part${tht > 1 ? 's' : ''} to solder: outside the SMD frame.`,
  });
  const cm2 = f.width_mm == null || f.height_mm == null ? null : Math.round(f.width_mm * f.height_mm) / 100;
  items.push({
    id: 'surface', label: `${FRAME.minAreaCm2} to ${FRAME.maxAreaCm2} cm²`,
    ok: cm2 == null ? null : cm2 >= FRAME.minAreaCm2 && cm2 <= FRAME.maxAreaCm2,
    detail: cm2 == null ? 'Board size absent (no .kicad_pcb read).' : `Board of ${n(cm2)} cm².`,
  });
  const D = f.distinct_parts;
  items.push({
    id: 'references', label: `At most ${FRAME.maxDistinctParts} distinct parts`,
    ok: D == null ? null : D <= FRAME.maxDistinctParts,
    detail: D == null ? 'BOM absent: number of distinct parts unknown.' : `${n(D)} distinct part${D > 1 ? 's' : ''} to buy.`,
  });
  items.push({
    id: 'quantite', label: `Up to ${FRAME.maxBoards} boards`,
    ok: quantity == null ? null : quantity <= FRAME.maxBoards,
    detail: quantity == null ? 'Depends on the quantity asked.' : `${n(quantity)} board${quantity > 1 ? 's' : ''} asked.`,
  });
  items.push({
    id: 'stock', label: 'Parts in stock', ok: null,
    detail: 'Unknown here: the check queries no distributor.',
  });
  if (f.sides === 2) {
    items.push({ id: 'deux-faces', label: 'Both sides assembled', ok: null, detail: `${n(f.top_parts ?? 0)} parts on top and ${n(f.bottom_parts ?? 0)} on the bottom: a case still undecided in the frame.` });
  }
  if (f.qfn.length) {
    items.push({ id: 'qfn-rayons-x', label: 'X-ray of QFNs', ok: null, detail: `${n(f.qfn.length)} leadless package${f.qfn.length > 1 ? 's' : ''} (QFN, DFN, LGA: ${refs(f.qfn)}): X-ray inspection still undecided.` });
  }

  const includes = ['Optical inspection (AOI) of each board.'];
  if (f.bga.length) includes.push(`X-ray of the ${f.bga.length > 1 ? `${n(f.bga.length)} ball grid arrays` : 'ball grid array'} (${refs(f.bga)}).`);
  const enig = f.bga.length > 0 || (f.finest_pitch_mm != null && f.finest_pitch_mm <= FRAME.enigPitchMm);
  includes.push(enig
    ? `ENIG finish: ${f.bga.length ? 'ball grid arrays' : `${f.finest_pitch_mm} mm pitch (${f.finest_pitch_ref})`}.`
    : 'Lead-free HASL finish.');
  includes.push('Panel chosen by the factory.', 'Stencil included.');

  const out = items.filter((i) => i.ok === false);
  const pending = items.filter((i) => i.ok === null && i.id !== 'stock' && i.id !== 'quantite');
  const unknownFacts = items.filter((i) => i.ok === null && ['couches', 'cms', 'surface', 'references'].includes(i.id));
  let verdict: FrameVerdict;
  let headline: string;
  if (out.length) {
    verdict = 'out';
    headline = `Outside the starting frame: ${out.map((i) => i.detail.replace(/\.$/, '').replace(/: outside the SMD frame$/, '')).join('; ')}.`;
  } else if (unknownFacts.length) {
    verdict = 'unknown';
    headline = 'Cannot tell whether the board is in the frame: the files do not give everything.';
  } else if (pending.length) {
    verdict = 'pending';
    headline = `In the frame otherwise, but ${pending.map((i) => (/^[A-Z][a-z]/.test(i.label) ? i.label.charAt(0).toLowerCase() + i.label.slice(1) : i.label)).join(' and ')}: undecided.`;
  } else {
    verdict = 'in';
    headline = 'In the starting frame, if the parts are in stock.';
  }
  return { verdict, headline, items, includes, hypothesis: FRAME_SUMMARY };
}
