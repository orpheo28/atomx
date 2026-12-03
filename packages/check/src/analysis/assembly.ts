// The variables a factory's assembly price depends on (as a factory listed them, 3 Dec. 2026): single board
// or panel, size, solder joints, number of parts, one or two sides, through-hole parts, inspection, finish.
// The stencil is apart. AtomX reads what the files say, shows it on the board sheet and records it with the
// quote request, so that the operator can ask the factory. No price is computed from them.
//
// The starting frame of the guaranteed price is a hypothesis (3 Dec. 2026), shown as such: the page says
// whether the board fits and why. The price stays "firm quote within 24 business hours" in every case.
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
  if (b) sources.push('Carte (.kicad_pcb) : taille, couches, composants posés par face, pastilles à souder, boîtiers et pas.');
  if (a.bom) sources.push('Nomenclature (schéma) : nombre de références différentes à acheter.');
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

// ---------- Starting frame of the guaranteed price (hypothesis of 3 Dec. 2026) ----------

export const FRAME = {
  minLayers: 2,
  maxLayers: 4,
  maxBoards: 100,
  maxDistinctParts: 60,
  /** Finest pitch at or below which ENIG is proposed instead of lead-free HASL. */
  enigPitchMm: 0.5,
} as const;

export const FRAME_SUMMARY =
  'Cadre de départ du prix garanti (hypothèse du 3 déc. 2026) : CMS de 2 à 4 couches, jusqu’à 100 cartes, pièces en stock, au plus 60 références différentes ; contrôle optique (AOI) de chaque carte, rayons X pour les boîtiers à billes ; HASL sans plomb par défaut, ENIG si le pas l’exige ; panneau au choix de l’usine ; pochoir compris.';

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

const n = (x: number) => new Intl.NumberFormat('fr-FR').format(x);
const refs = (r: string[]) => (r.length > 5 ? `${r.slice(0, 5).join(', ')}…` : r.join(', '));

/** Whether the board fits the starting frame, and why. `quantity` is known once a quote is asked. */
export function startingFrame(f: AssemblyFacts, quantity: number | null = null): FrameCheck {
  const items: FrameItem[] = [];
  const L = f.copper_layers;
  items.push({
    id: 'couches', label: 'De 2 à 4 couches',
    ok: L == null ? null : L >= FRAME.minLayers && L <= FRAME.maxLayers,
    detail: L == null ? 'Nombre de couches absent (pas de .kicad_pcb lu).' : `${n(L)} couche${L > 1 ? 's' : ''} de cuivre.`,
  });
  const tht = f.through_hole_parts;
  items.push({
    id: 'cms', label: 'Composants CMS seulement',
    ok: tht == null ? null : tht === 0,
    detail: tht == null ? 'Composants posés absents (pas de .kicad_pcb lu).' : tht === 0 ? 'Aucun composant traversant à souder.' : `${n(tht)} composant${tht > 1 ? 's' : ''} traversant${tht > 1 ? 's' : ''} à souder : hors du cadre CMS.`,
  });
  const D = f.distinct_parts;
  items.push({
    id: 'references', label: `Au plus ${FRAME.maxDistinctParts} références différentes`,
    ok: D == null ? null : D <= FRAME.maxDistinctParts,
    detail: D == null ? 'Nomenclature absente : nombre de références inconnu.' : `${n(D)} référence${D > 1 ? 's' : ''} différente${D > 1 ? 's' : ''} à acheter.`,
  });
  items.push({
    id: 'quantite', label: `Jusqu’à ${FRAME.maxBoards} cartes`,
    ok: quantity == null ? null : quantity <= FRAME.maxBoards,
    detail: quantity == null ? 'Selon la quantité demandée.' : `${n(quantity)} carte${quantity > 1 ? 's' : ''} demandée${quantity > 1 ? 's' : ''}.`,
  });
  items.push({
    id: 'stock', label: 'Pièces en stock', ok: null,
    detail: 'Vérifié par AtomX à la demande : aucun distributeur n’est interrogé par la lecture.',
  });
  if (f.sides === 2) {
    items.push({ id: 'deux-faces', label: 'Deux faces assemblées', ok: null, detail: `${n(f.top_parts ?? 0)} composants dessus et ${n(f.bottom_parts ?? 0)} dessous : cas encore en suspens dans le cadre.` });
  }
  if (f.qfn.length) {
    items.push({ id: 'qfn-rayons-x', label: 'Rayons X des QFN', ok: null, detail: `${n(f.qfn.length)} boîtier${f.qfn.length > 1 ? 's' : ''} sans pattes (QFN, DFN, LGA : ${refs(f.qfn)}) : contrôle aux rayons X encore en suspens.` });
  }

  const includes = ['Contrôle optique (AOI) de chaque carte.'];
  if (f.bga.length) includes.push(`Rayons X pour ${f.bga.length > 1 ? `les ${n(f.bga.length)} boîtiers` : 'le boîtier'} à billes (${refs(f.bga)}).`);
  const enig = f.bga.length > 0 || (f.finest_pitch_mm != null && f.finest_pitch_mm <= FRAME.enigPitchMm);
  includes.push(enig
    ? `Finition ENIG : ${f.bga.length ? 'boîtiers à billes' : `pas de ${String(f.finest_pitch_mm).replace('.', ',')} mm (${f.finest_pitch_ref})`}.`
    : 'Finition HASL sans plomb.');
  includes.push('Panneau au choix de l’usine.', 'Pochoir compris.');

  const out = items.filter((i) => i.ok === false);
  const pending = items.filter((i) => i.ok === null && i.id !== 'stock' && i.id !== 'quantite');
  const unknownFacts = items.filter((i) => i.ok === null && ['couches', 'cms', 'references'].includes(i.id));
  let verdict: FrameVerdict;
  let headline: string;
  if (out.length) {
    verdict = 'out';
    headline = `Hors du cadre de départ : ${out.map((i) => i.detail.replace(/\.$/, '').replace(/ : hors du cadre CMS$/, '')).join(' ; ')}.`;
  } else if (unknownFacts.length) {
    verdict = 'unknown';
    headline = 'Impossible de dire si la carte est dans le cadre : les fichiers ne donnent pas tout.';
  } else if (pending.length) {
    verdict = 'pending';
    headline = `Dans le cadre pour le reste, mais ${pending.map((i) => i.label.charAt(0).toLowerCase() + i.label.slice(1)).join(' et ')} : cas en suspens.`;
  } else {
    verdict = 'in';
    headline = 'Dans le cadre de départ, sous réserve du stock des pièces.';
  }
  return { verdict, headline, items, includes, hypothesis: FRAME_SUMMARY };
}
