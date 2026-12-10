// Assembly rules: what makes an assembly line stop or a joint fail, as a contract assembler (EMS) described it, read in
// the board file and the BOM. Pure functions: the .kicad_pcb text, the board facts and the BOM lines in, findings out.
//
// Source of every rule: the podcast "Dans les coulisses du PCB" (France CAO), an EMS methods engineer interviewed in two
// parts, public on YouTube: part 1 https://www.youtube.com/watch?v=GuQbYrL0QB0 and part 2
// https://www.youtube.com/watch?v=fIgjWudmXRo. Notes and transcripts: 4-sources/2025-05-28-france-cao-defis-ems-partie-1.md
// and 4-sources/2025-06-06-france-cao-contraintes-ems-partie-2.md. Each rule below cites its timestamp.
//
// The assembler says himself that most of these have no absolute rule ("il y a pas de règle absolue", part 2, 0:35:20;
// "il y a pas vraiment de règle", 0:11:50) and that a trial run teaches more than anticipation (0:05:44). So every
// finding is a warning that names a risk, never an error that blocks: the designer or the factory decides. No threshold
// is made up: where the assembler gave no figure, the rule detects the configuration itself (a via under paste, silk
// inside a ball field), not a size. No value of the AFNOR SPEC 2212 is used.
import { FRAME } from './assembly.ts';
import type { BomLine } from './bom.ts';
import type { CheckFinding } from './checks.ts';
import { discTouchesPad, inBox, readBoardGeometry, segmentInBox, type BoardFootprint, type BoardGeometry, type BoardPad, type Box, type Point } from './board-geometry.ts';
import { BGA_NAME, QFN_NAME, type BoardFacts } from './pcb.ts';

export interface AssemblyRulesInput {
  /** The .kicad_pcb as text, or null when there is no board. */
  pcb: string | null;
  /** Board facts already read (finish, pitch, BGA), or null. */
  board: Pick<BoardFacts, 'fab' | 'assembly'> | null;
  bom: BomLine[] | null;
}

/** The rules, by id prefix, for the documentation and the tests. */
export const ASSEMBLY_RULES = [
  'assembly-via-in-paste',
  'assembly-thermal-pad-paste',
  'assembly-silk-under-bga',
  'assembly-bga-mask-open',
  'assembly-dual-footprint',
  'assembly-second-source',
  'assembly-finish-fine-pitch',
  'assembly-connector-second-reflow',
] as const;

const list = (xs: string[], max = 6) => (xs.length > max ? `${xs.slice(0, max).join(', ')}…` : xs.join(', '));
const plural = (k: number, one: string, many: string) => `${k} ${k > 1 ? many : one}`;
const pluralFr = plural;

function finding(id: string, refs: string[], fr: { title: string; reason: string }, en: { title: string; reason: string }): CheckFinding {
  return { id, topic: 'assembly', severity: 'warning', level: 'verified', source: 'atomx', title: fr.title, reason: fr.reason, en, refs, nets: [] };
}

// ---------- Helpers on the geometry ----------

type Side = 'top' | 'bottom';
const pasteOn = (p: BoardPad, s: Side) => (s === 'top' ? p.paste_top : p.paste_bottom);
const copperOn = (p: BoardPad, s: Side) => (s === 'top' ? p.top : p.bottom);
const outer = (s: Side) => (s === 'top' ? 'F.Cu' : 'B.Cu');

/** Paste opening of a pad, per side of it: pad, then footprint, then board margin and ratio (KiCad's order). */
function pasteGrow(p: BoardPad, fp: BoardFootprint, g: BoardGeometry) {
  const m = p.paste_margin ?? fp.paste_margin ?? g.setup.pad_to_paste_clearance;
  const r = p.paste_ratio ?? fp.paste_ratio ?? g.setup.pad_to_paste_clearance_ratio;
  return { x: m + r * p.w, y: m + r * p.h, reduced: m < 0 || r < 0 };
}

const maskGrow = (p: BoardPad, fp: BoardFootprint, g: BoardGeometry) => p.mask_margin ?? fp.mask_margin ?? g.setup.pad_to_mask_clearance;

/** Ball pads of a ball grid array (copper SMD pads), or [] when the footprint is not one (same rule as readAssembly). */
function ballsOf(fp: BoardFootprint): BoardPad[] {
  const smd = fp.pads.filter((p) => p.type === 'smd' && p.copper);
  const balls = smd.filter((p) => p.shape === 'circle' && /^[A-Z]{1,2}\d{1,2}$/.test(p.num));
  return BGA_NAME.test(fp.name) || (balls.length >= 9 && balls.length >= smd.length * 0.8) ? smd : [];
}

/** The ball field: the box around the ball pads. */
function fieldOf(balls: BoardPad[]): Box {
  const b: Box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const p of balls) {
    const r = Math.max(p.w, p.h) / 2;
    b.minX = Math.min(b.minX, p.x - r); b.maxX = Math.max(b.maxX, p.x + r);
    b.minY = Math.min(b.minY, p.y - r); b.maxY = Math.max(b.maxY, p.y + r);
  }
  return b;
}

function pointInPolygon(p: Point, poly: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

const silkOf = (s: Side) => (l: string) => (s === 'top' ? /^F\.Silk/ : /^B\.Silk/).test(l);
const maskOf = (s: Side) => (l: string) => l === (s === 'top' ? 'F.Mask' : 'B.Mask');

const fmt = (v: number) => String(Math.round(v * 100) / 100);

/** The parts a board-wide finding names, the most affected first: "U8 (142), U7 (19), C16 (2)…". */
const partsText = (hits: Map<string, number>, max = 8) => {
  const sorted = [...hits].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'en', { numeric: true }));
  const shown = sorted.slice(0, max).map(([ref, k]) => (k > 1 ? `${ref} (${k})` : ref)).join(', ');
  return sorted.length > max ? `${shown}… (${sorted.length} parts)` : shown;
};
const partsTextFr = (hits: Map<string, number>, max = 8) => partsText(hits, max).replace(/ parts\)$/, ' composants)');
const refsOf = (hits: Map<string, number>) => [...hits.keys()].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));

// ---------- Rules ----------
// One finding per rule and per board, naming every part concerned: a board routed with vias in its pads would otherwise
// give hundreds of lines (one board of the test corpus has 330 such parts).

/**
 * Vias inside a solder paste opening, not filled, capped or plugged.
 * Part 2, 0:11:50 to 0:13:54: "si tes vias ne sont pas dans la pâte, c'est idéal" — paste is drawn into an open via,
 * the joint gets less solder, and a ball can form on the other side ("une bouloche", a defect under IPC-A-610). No
 * diameter rule ("il y a pas vraiment de règle", 0:11:50). Plugged vias cost more (0:13:54). Thermal pads need vias
 * (0:12:52): placed between the paste openings, not under them (0:11:50, 0:12:52). Under a BGA, little paste is printed
 * and a via that takes it can leave a ball without a joint, seen only by X-ray (0:14:55 to 0:15:56).
 * A via counts when its centre is inside the paste opening; one that only grazes the edge is left out.
 */
function viaInPaste(g: BoardGeometry): CheckFinding[] {
  // Only the vias the designer placed on the board. Holes drawn inside a footprint belong to its land pattern, chosen by
  // its author: a connector's pegs soldered through the paste, a library's thermal vias (KiCad's own *_ThermalVias QFN
  // footprints print paste over theirs). Reporting them would flag sound boards for their library, not their design.
  const holes = g.vias.map((v) => ({ x: v.x, y: v.y, top: v.layers.includes('F.Cu'), bottom: v.layers.includes('B.Cu'), closedTop: v.closed_top, closedBottom: v.closed_bottom })).sort((a, b) => a.x - b.x);
  type Hole = (typeof holes)[number];
  // The vias whose x is within reach of a pad (sorted by x: a board has thousands of vias and pads).
  const near = (p: BoardPad, grow: { x: number; y: number }) => {
    const reach = Math.hypot(p.w, p.h) / 2 + Math.max(0, grow.x, grow.y);
    let lo = 0, hi = holes.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (holes[mid].x < p.x - reach) lo = mid + 1; else hi = mid; }
    const out: Hole[] = [];
    for (let i = lo; i < holes.length && holes[i].x <= p.x + reach; i++) out.push(holes[i]);
    return out;
  };
  const parts = new Map<string, number>();
  let vias = 0, inBalls = 0, inThermal = 0;
  for (const fp of g.footprints) {
    if (!fp.mounted) continue;
    const balls = new Set(ballsOf(fp));
    const ep = exposedPad(fp);
    const found = new Set<Hole>();
    for (const s of ['top', 'bottom'] as Side[]) {
      // Paste openings: SMD pads with paste on this side, and paste-only windows (a thermal pad cut in squares).
      for (const p of fp.pads.filter((q) => q.type === 'smd' && pasteOn(q, s) && (copperOn(q, s) || !q.copper))) {
        const grow = pasteGrow(p, fp, g);
        for (const h of near(p, grow)) {
          if (found.has(h) || !(s === 'top' ? h.top : h.bottom) || (s === 'top' ? h.closedTop : h.closedBottom)) continue;
          if (!discTouchesPad(p, h, 0, grow)) continue;
          found.add(h);
          vias++;
          if (balls.has(p)) inBalls++;
          if (!p.copper || p === ep) inThermal++;
        }
      }
    }
    if (found.size) parts.set(fp.ref, found.size);
  }
  if (!parts.size) return [];
  const total = vias;
  const what = plural(vias, 'via', 'vias');
  const whatFr = pluralFr(vias, 'via', 'vias');
  const s = total > 1 ? 's' : '';
  return [finding(
    'assembly-via-in-paste', refsOf(parts),
    {
      title: `${whatFr} dans la pâte à braser, non bouché${s}`,
      reason: `${whatFr} ${total > 1 ? 'sont' : 'est'} dans une ouverture de pâte sans être rempli${s}, coiffé${s} ou bouché${s} dans le fichier : ${partsTextFr(parts)}. La pâte peut partir dans le trou : le joint s’appauvrit et une boule de soudure peut se former de l’autre côté (défaut au sens de l’IPC-A-610).${inBalls ? ` ${pluralFr(inBalls, 'via est', 'vias sont')} sous des billes : peu de pâte y est déposée, une bille peut rester sans joint, visible seulement aux rayons X.` : ''} Aucun diamètre ne l’évite à coup sûr. Soit des vias remplis ou bouchés (plus chers ; à marquer dans les propriétés des vias de KiCad pour que l’usine le voie), soit des vias hors des ouvertures de pâte${inThermal ? ' (un pad thermique garde ses vias, entre les carrés de pâte)' : ''}.`,
    },
    {
      title: `${what} in the solder paste, not filled`,
      reason: `${what} ${total > 1 ? 'sit' : 'sits'} inside a paste opening without being filled, capped or plugged in the file: ${partsText(parts)}. Paste can be drawn into an open hole: the joint gets less solder, and a ball of solder can form on the other side (a defect under IPC-A-610).${inBalls ? ` ${plural(inBalls, 'via is', 'vias are')} under balls: little paste is printed there, and a ball can be left without a joint, seen only by X-ray.` : ''} No hole size is known to prevent it. Either filled or capped vias (they cost more; set them in KiCad's via properties so the factory sees it), or vias moved out of the paste openings${inThermal ? ' (a thermal pad keeps its vias, between the squares of paste)' : ''}.`,
    },
  )];
}

/** The exposed pad of a package: the largest copper pad, larger than every other, inside the ring of the others. */
function exposedPad(fp: BoardFootprint): BoardPad | null {
  const copper = fp.pads.filter((p) => p.type === 'smd' && p.copper);
  if (copper.length < 4) return null;
  const area = (p: BoardPad) => p.w * p.h;
  const ep = [...copper].sort((a, b) => area(b) - area(a))[0];
  const others = copper.filter((p) => p.num !== ep.num);
  if (!others.length || others.some((p) => area(p) >= area(ep))) return null;
  const box = { minX: Math.min(...others.map((p) => p.x)), maxX: Math.max(...others.map((p) => p.x)), minY: Math.min(...others.map((p) => p.y)), maxY: Math.max(...others.map((p) => p.y)) };
  return inBox(box, ep) ? ep : null;
}

/**
 * A thermal pad (the large pad in the middle of a package: QFN, DFN, PowerPAD…) printed as one opening of its full size.
 * Part 2, 0:08:55 to 0:09:57: for the large pads under power parts, small squares rather than one large paste area,
 * "c'est un truc qu'on voit habituellement": less solder, so that a QFN or DFN (no leads) is not lifted off its pins, and
 * a stencil that stays rigid (a cross in the middle). No size is given: the rule looks only for one opening as large as
 * the pad. A reduced opening (negative paste margin) is the designer's choice and is not reported.
 */
function thermalPadPaste(g: BoardGeometry): CheckFinding[] {
  const parts = new Map<string, number>();
  let leadless = false;
  for (const fp of g.footprints) {
    if (!fp.mounted) continue;
    const ep = exposedPad(fp);
    if (!ep) continue;
    const s: Side = ep.top ? 'top' : 'bottom';
    if (!pasteOn(ep, s)) continue; // no paste on the pad itself: windows of its own, or none
    if (fp.pads.some((p) => !p.copper && pasteOn(p, s))) continue; // paste-only windows next to it
    if (pasteGrow(ep, fp, g).reduced) continue;
    parts.set(fp.ref, 1);
    if (QFN_NAME.test(fp.name)) leadless = true;
  }
  if (!parts.size) return [];
  const k = parts.size;
  return [finding(
    'assembly-thermal-pad-paste', refsOf(parts),
    {
      title: `${pluralFr(k, 'pad thermique imprimé', 'pads thermiques imprimés')} d’une seule ouverture de pâte`,
      reason: `Le pad central de ${partsTextFr(parts)} reçoit la pâte sur toute sa surface. Un assembleur conseille plutôt de petits carrés : moins de matière${leadless ? ', pour qu’un boîtier sans pattes (QFN, DFN) ne soit pas soulevé de ses broches' : ''}, et un pochoir plus rigide ; les vias passent alors entre les carrés. Le bon découpage dépend de la puce : à voir avec sa fiche ou l’usine.`,
    },
    {
      title: `${plural(k, 'thermal pad', 'thermal pads')} printed as one paste opening`,
      reason: `The centre pad of ${partsText(parts)} gets paste on its full area. An assembler advises small squares instead: less solder${leadless ? ', so that a leadless package (QFN, DFN) is not lifted off its pins' : ''}, and a stencil that stays rigid; vias then sit between the squares. The right split depends on the chip: see its datasheet or ask the factory.`,
    },
  )];
}

/**
 * Silkscreen inside the ball field of a BGA.
 * Part 2, 0:16:57 to 0:18:58: "tout ce qui est de petit CMS ou BGA, zéro sérigraphie en dessous" — the ink is too thick
 * and too irregular, the part can rest on it instead of its balls, and the stencil does not seal around it. Only the BGA
 * is checked: "petit CMS" has no size. A text counts by its anchor only.
 */
function silkUnderBga(g: BoardGeometry): CheckFinding[] {
  const parts = new Map<string, number>();
  const all = [...g.graphics, ...g.footprints.flatMap((f) => f.graphics)];
  for (const fp of g.footprints) {
    if (!fp.mounted) continue;
    const balls = ballsOf(fp);
    if (!balls.length) continue;
    const box = fieldOf(balls);
    const centre = { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 };
    const silk = all.filter((gr) => silkOf(fp.side)(gr.layer)).filter((gr) => {
      if (gr.kind === 'text') return inBox(box, gr.points[0]);
      for (let i = 1; i < gr.points.length; i++) if (segmentInBox(box, gr.points[i - 1], gr.points[i])) return true;
      return gr.filled && pointInPolygon(centre, gr.points);
    });
    if (silk.length) parts.set(fp.ref, silk.length);
  }
  if (!parts.size) return [];
  return [finding(
    'assembly-silk-under-bga', refsOf(parts),
    {
      title: 'Sérigraphie sous une puce à billes',
      reason: `Des tracés de sérigraphie passent dans la zone des billes de ${partsTextFr(parts)} (nombre de tracés entre parenthèses). Un assembleur demande zéro sérigraphie sous une puce à billes : l’encre est trop épaisse et trop irrégulière, la puce peut reposer dessus plutôt que sur ses billes, et le pochoir porte mal autour.`,
    },
    {
      title: 'Silkscreen under a ball grid array',
      reason: `Silkscreen crosses the ball field of ${partsText(parts)} (items in brackets). An assembler asks for no silkscreen at all under a ball grid array: the ink is too thick and too uneven, the part can rest on it instead of on its balls, and the stencil does not seal around it.`,
    },
  )];
}

/**
 * Solder mask removed between the balls of a BGA while tracks or vias beside the pads (dog-bone) leave them.
 * Part 2, 0:20:00 to 0:21:01: without mask the paste migrates along the tracks to the offset via, so "si on veut enlever le
 * vernis il faut que ce soit du viapad, faut pas que ce soit via déporté". The mask is taken as removed between two balls
 * when their openings touch, or are closer than the board's minimum mask web (KiCad merges them then), or when a mask
 * shape covers the field. Mask openings are the least precise step of the board (0:22:02): a track that reaches a pad
 * makes it larger (0:21:01, 0:23:04).
 */
function bgaMaskOpen(g: BoardGeometry): CheckFinding[] {
  const parts = new Map<string, number>();
  const masks = [...g.graphics, ...g.footprints.flatMap((f) => f.graphics)];
  let dogbones = 0, leaving = 0;
  for (const fp of g.footprints) {
    if (!fp.mounted) continue;
    const balls = ballsOf(fp);
    if (balls.length < 2) continue;
    const box = fieldOf(balls);
    const centre = { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 };
    let pitch = Infinity;
    for (let i = 0; i < balls.length; i++) for (let j = i + 1; j < balls.length; j++) pitch = Math.min(pitch, Math.hypot(balls[i].x - balls[j].x, balls[i].y - balls[j].y));
    const opening = Math.min(...balls.map((p) => Math.min(p.w, p.h) + 2 * maskGrow(p, fp, g)));
    const merged = pitch - opening <= Math.max(0, g.setup.solder_mask_min_width);
    const shape = masks.some((m) => maskOf(fp.side)(m.layer) && m.kind === 'shape' && m.filled && pointInPolygon(centre, m.points));
    if (!merged && !shape) continue;
    const layer = outer(fp.side);
    const inPad = (p: Point) => balls.some((b) => discTouchesPad(b, p, 0));
    const dogbone = g.vias.filter((v) => inBox(box, v) && !inPad(v) && v.layers.includes(layer)).length;
    const tracks = g.tracks.filter((t) => t.layer === layer && (inPad(t.start) || inPad(t.end))).length;
    if (!dogbone && !tracks) continue;
    parts.set(fp.ref, 1);
    dogbones += dogbone;
    leaving += tracks;
  }
  if (!parts.size) return [];
  const out = [dogbones ? plural(dogbones, 'via beside the pads', 'vias beside the pads') : '', leaving ? plural(leaving, 'track leaves the balls', 'tracks leave the balls') : ''].filter(Boolean).join(' and ');
  const outFr = [dogbones ? pluralFr(dogbones, 'via à côté des pastilles', 'vias à côté des pastilles') : '', leaving ? pluralFr(leaving, 'piste part des billes', 'pistes partent des billes') : ''].filter(Boolean).join(' et ');
  return [finding(
    'assembly-bga-mask-open', refsOf(parts),
    {
      title: 'Pas de vernis entre les billes d’une puce à billes routée par pistes',
      reason: `Sur ${partsTextFr(parts)}, les ouvertures de vernis des billes se touchent (ou une ouverture couvre la zone des billes), et ${outFr}. Sans vernis, la pâte peut glisser le long des pistes vers les vias : moins de soudure sous la bille. Un assembleur le dit : pour retirer le vernis, il faut des vias dans les pastilles, pas des vias déportés ; sinon, garder un pont de vernis entre les billes.`,
    },
    {
      title: 'No solder mask between the balls of a ball grid array routed with tracks',
      reason: `On ${partsText(parts)}, the mask openings of the balls touch (or one opening covers the ball field), and ${out}. Without mask, the paste can run along the tracks towards the vias, leaving less solder under the ball. An assembler puts it this way: to remove the mask, the vias must be in the pads, not beside them; otherwise keep a mask web between the balls.`,
    },
  )];
}

const COMBO_NAME = /(combo|dual[_ -]?(footprint|fp|pkg|package)|multi[_ -]?footprint)/i;
const CHIP = /(?:^|[^0-9])(0201|0402|0603|0805|1206|1210|1812|2010|2512)(?=[^0-9]|$)/g;

/** The chip sizes a footprint name gives, KiCad's metric code aside ("0603Metric" in R_0201_0603Metric). */
function chipCodes(name: string): string[] {
  const n = name.slice(name.indexOf(':') + 1).replace(/\d{4}Metric/gi, '');
  return [...new Set([...n.matchAll(CHIP)].map((m) => m[1]))];
}

function boxesOverlap(a: BoardPad, b: BoardPad): boolean {
  const ext = (p: BoardPad) => {
    const t = (p.angle * Math.PI) / 180;
    const c = Math.abs(Math.cos(t)), s = Math.abs(Math.sin(t));
    return { hw: (p.w * c + p.h * s) / 2, hh: (p.w * s + p.h * c) / 2 };
  };
  const ea = ext(a), eb = ext(b);
  return Math.abs(a.x - b.x) < ea.hw + eb.hw - 1e-6 && Math.abs(a.y - b.y) < ea.hh + eb.hh - 1e-6;
}

/**
 * One footprint drawn for two packages: every pin drawn twice as two different overlapping pads that both get paste, or a
 * name that gives two packages. Copper-only shapes added to a pad (no paste) are not a second package.
 * Part 2, 0:03:41 to 0:04:42: "l'empreinte c'est 50 % de notre métier" — a double footprint changes the paste printed,
 * corrected by another stencil (it costs); for close packages an average land pattern, otherwise "deux empreintes séparées
 * quand c'est possible, quand la place le permet", or a qualification run.
 */
function dualFootprint(g: BoardGeometry): CheckFinding[] {
  const parts = new Map<string, number>();
  const how = new Map<string, { en: string; fr: string }>();
  for (const fp of g.footprints) {
    if (!fp.mounted || !fp.smd) continue;
    const printed = fp.pads.filter((p) => p.type === 'smd' && p.copper && p.num !== '' && (p.paste_top || p.paste_bottom));
    const byNum = new Map<string, BoardPad[]>();
    for (const p of printed) byNum.set(p.num, [...(byNum.get(p.num) ?? []), p]);
    const stacked = byNum.size >= 2 && [...byNum.values()].every((ps) => ps.some((a, i) => ps.some((b, j) => i < j && (a.w !== b.w || a.h !== b.h || a.x !== b.x || a.y !== b.y) && boxesOverlap(a, b))));
    const codes = chipCodes(fp.name);
    if (!stacked && !COMBO_NAME.test(fp.name) && codes.length < 2) continue;
    parts.set(fp.ref, 1);
    const name = fp.name.slice(fp.name.indexOf(':') + 1);
    how.set(fp.ref, stacked
      ? { en: `${name}: each pin drawn twice`, fr: `${name} : chaque broche dessinée deux fois` }
      : codes.length >= 2 ? { en: `${name}: ${codes.join(' and ')}`, fr: `${name} : ${codes.join(' et ')}` } : { en: name, fr: name });
  }
  if (!parts.size) return [];
  const refs = refsOf(parts);
  const detail = (k: 'en' | 'fr') => list(refs.map((r) => `${r} (${how.get(r)![k]})`), 6);
  return [finding(
    'assembly-dual-footprint', refs,
    {
      title: `${pluralFr(refs.length, 'empreinte faite', 'empreintes faites')} pour deux boîtiers`,
      reason: `${detail('fr')}. La pâte déposée ne convient alors exactement à aucun des deux boîtiers ; l’usine corrige par un autre pochoir (un coût) ou par un essai. Un assembleur préfère deux empreintes séparées quand la place le permet. Dire quel boîtier sera monté.`,
    },
    {
      title: `${plural(refs.length, 'footprint made', 'footprints made')} for two packages`,
      reason: `${detail('en')}. The paste printed then fits neither package exactly; the factory corrects it with another stencil (a cost) or a trial run. An assembler prefers two separate footprints when there is room. Say which package will be mounted.`,
    },
  )];
}

/**
 * A BOM line with a second source: two part numbers in the value, or an alternate part number column.
 * Part 2, 0:00:44 to 0:02:46: a second source chosen on its part number alone and "qui n'a pas été qualifié par des
 * essais", the risks remain; 0:25:56 to 0:28:58: after a change of second source, a power package came with longer leads,
 * the footprint was made for the short ones, and it was not seen early.
 */
function secondSource(bom: BomLine[]): CheckFinding[] {
  const out: CheckFinding[] = [];
  for (const l of bom) {
    if (l.status === 'none') continue;
    const alts = l.cause === 'alternatives' ? (l.reason.match(/\(([^)]+)\)/)?.[1].split(' or ') ?? []) : l.mpn && l.alt_mpns?.length ? [l.mpn, ...l.alt_mpns] : [];
    if (alts.length < 2) continue;
    const refs = l.refs;
    out.push(finding(
      `assembly-second-source:${refs[0]}`, refs,
      {
        title: `${list(refs, 3)} : seconde source dans la nomenclature`,
        reason: `La ligne donne ${alts.length} références (${list(alts, 4)}) pour l’empreinte ${l.footprint || '(sans empreinte)'}. Une seconde source choisie sur sa seule référence, sans essai, peut ne pas se monter pareil : un assembleur a vu un boîtier de puissance arriver avec des pattes plus longues que celles prévues par l’empreinte. Vérifier que chaque boîtier tient sur l’empreinte, ou garder une seule référence.`,
      },
      {
        title: `${list(refs, 3)}: second source in the BOM`,
        reason: `The line gives ${alts.length} part numbers (${list(alts, 4)}) for footprint ${l.footprint || '(none)'}. A second source chosen on its part number alone, without a trial, may not mount the same way: an assembler saw a power package arrive with longer leads than the footprint was drawn for. Check that each package fits the footprint, or keep one part number.`,
      },
    ));
  }
  return out;
}

/**
 * A HASL finish written in the board file while it carries a BGA or a pitch at or under the frame's ENIG pitch.
 * Part 2, 0:32:16 to 0:35:20: nickel-gold "quasiment obligé" for BGA and fine-pitch QFN, around 0.5 mm in the exchange
 * (0:34:18), but "il y a pas de règle absolue" (0:35:20). The pitch is the one the starting frame already uses (FRAME).
 */
function finishFinePitch(board: AssemblyRulesInput['board']): CheckFinding[] {
  const finish = board?.fab.copper_finish ?? null;
  if (!board || !finish || !/HAL|HASL/i.test(finish)) return [];
  const a = board.assembly;
  const fine = a.finest_pitch_mm != null && a.finest_pitch_mm <= FRAME.enigPitchMm;
  if (!a.bga_refs.length && !fine) return [];
  const why = a.bga_refs.length ? `ball grid array${a.bga_refs.length > 1 ? 's' : ''} ${list(a.bga_refs, 4)}` : `${a.finest_pitch_mm} mm pitch on ${a.finest_pitch_ref}`;
  const whyFr = a.bga_refs.length ? `puce${a.bga_refs.length > 1 ? 's' : ''} à billes ${list(a.bga_refs, 4)}` : `pas de ${String(a.finest_pitch_mm).replace('.', ',')} mm sur ${a.finest_pitch_ref}`;
  return [finding(
    'assembly-finish-fine-pitch', a.bga_refs.length ? a.bga_refs : a.finest_pitch_ref ? [a.finest_pitch_ref] : [],
    {
      title: `Finition ${finish} avec un pas fin`,
      reason: `Le fichier demande une finition ${finish}, et la carte porte ${whyFr}. Un assembleur dit le nickel-or (ENIG) quasiment obligé pour les puces à billes et les pas fins, autour de 0,5 mm, faute de surface assez plane, tout en disant qu’il n’y a pas de règle absolue ; il coûte un peu plus. À confirmer avec l’usine.`,
    },
    {
      title: `${finish} finish with a fine pitch`,
      reason: `The file asks for a ${finish} finish, and the board carries ${why}. An assembler calls nickel-gold (ENIG) almost required for ball grid arrays and fine pitches, around 0.5 mm, because the surface must be flat, while saying there is no absolute rule; it costs a little more. Confirm with the factory.`,
    },
  )];
}

const CONNECTOR = /^(J|P|CN|CON|X|XS|USB)\d/i;

/**
 * SMD connectors on the bottom side of a board with SMD parts on both sides.
 * Part 2, 0:05:44 to 0:08:47: a connector on the side that goes through the second reflow upside down; the datasheet says
 * nothing, the assembler does not know whether it will hold, and glues it "de manière préventive. Mais là on charge le
 * prix". Part 1, 0:36:16 to 0:37:16: connectors on both sides that may fall at the second reflow, glue or a support tool.
 * Which side is reflowed first is the factory's choice: the rule says so.
 */
function connectorSecondReflow(g: BoardGeometry): CheckFinding[] {
  const smd = g.footprints.filter((f) => f.mounted && f.smd);
  if (!smd.some((f) => f.side === 'top')) return [];
  const bottom = smd.filter((f) => f.side === 'bottom' && (CONNECTOR.test(f.ref) || /^Connector/i.test(f.name)));
  if (!bottom.length) return [];
  const refs = bottom.map((f) => f.ref);
  return [finding(
    'assembly-connector-second-reflow', refs,
    {
      title: `${plural(refs.length, 'connecteur CMS', 'connecteurs CMS')} sur la face du dessous`,
      reason: `${list(refs)} ${refs.length > 1 ? 'sont' : 'est'} sur la face du dessous, et la carte porte des CMS sur les deux faces. Si cette face passe au four la première, ${refs.length > 1 ? 'ces connecteurs repassent' : 'ce connecteur repasse'} tête en bas à la seconde refusion ; la fiche du composant ne dit pas s’il tiendra. Un assembleur le colle alors par précaution, ce qui augmente le prix. L’ordre des faces est le choix de l’usine.`,
    },
    {
      title: `${plural(refs.length, 'SMD connector', 'SMD connectors')} on the bottom side`,
      reason: `${list(refs)} ${refs.length > 1 ? 'are' : 'is'} on the bottom side, and the board has SMD parts on both sides. If this side is reflowed first, ${refs.length > 1 ? 'they go' : 'it goes'} through the second reflow upside down; the datasheet does not say whether ${refs.length > 1 ? 'they hold' : 'it holds'}. An assembler then glues ${refs.length > 1 ? 'them' : 'it'} as a precaution, which raises the price. Which side goes first is the factory's choice.`,
    },
  )];
}

// ---------- All of them ----------

export function assemblyRuleFindings(input: AssemblyRulesInput): CheckFinding[] {
  const out: CheckFinding[] = [];
  if (input.pcb) {
    const g = readBoardGeometry(input.pcb);
    out.push(...viaInPaste(g), ...thermalPadPaste(g), ...silkUnderBga(g), ...bgaMaskOpen(g), ...dualFootprint(g), ...connectorSecondReflow(g));
  }
  out.push(...finishFinePitch(input.board));
  if (input.bom) out.push(...secondSource(input.bom));
  return out;
}
