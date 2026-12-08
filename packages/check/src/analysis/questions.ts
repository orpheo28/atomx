// The questions to the client, each with the facts that raise it and a proposed answer.
// A proposed answer is a proposal, never a fact: the client accepts or changes it. No person at AtomX reviews a
// board: where the code cannot propose anything, it says so, and the client answers.
import type { BomLine } from './bom.ts';
import { FAMILY_LABEL, MARKER_CONFIRM, MARKER_STANDARD, type PrefillKind } from './prefill.ts';
import type { BoardFacts } from './pcb.ts';
import type { DrcSummary } from './drc.ts';

export interface Question {
  id: string;
  topic: 'projet' | 'nomenclature' | 'drc' | 'fabrication' | 'assemblage';
  /** Must be settled before AtomX can give a firm price. */
  blocking: boolean;
  title: string;
  /** The facts read in the files that raise the question. */
  detail: string;
  refs?: string[];
  options?: string[];
  proposed: string;
  /** The lines a grouped question or a bundle of proposals covers, one item per family, value and footprint. */
  items?: QuestionItem[];
}

export interface QuestionItem {
  refs: string[];
  qty: number;
  value: string;
  footprint: string;
  family: string;
  /** What AtomX proposes for these lines (null: nothing to propose). */
  proposal: string | null;
  marker: string | null;
  /** What still has to be said (a package, an ordering suffix…). */
  missing: string[];
}

export interface QuestionInput {
  projectKicadMajor: string;
  hasSchematic: boolean;
  otherProjects: string[];
  board: BoardFacts | null;
  schematicVariants: string[];
  bom: BomLine[] | null;
  drc: DrcSummary;
  /** Components on the bottom side, from kicad-cli statistics (SMD + through-hole). */
  bottomComponents: number | null;
  /** Net names of the board, to spot signals that usually need controlled impedance. */
  netNames: string[];
}

const MAX_OPEN_GROUPS = 12;
const refsText = (all: string[]) => { const refs = [...new Set(all)]; return refs.length > 6 ? `${refs.slice(0, 6).join(', ')}…` : refs.join(', '); };
const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

const HIGH_SPEED = /(USB|ETH|MDI|RGMII|RMII|HDMI|LVDS|MIPI|DDR|PCIE|SATA|SERDES|ANT|RF_|_RF|SMA|CAN_?[HL]$)/i;

export function buildQuestions(q: QuestionInput): Question[] {
  const out: Question[] = [];
  const add = (x: Question) => out.push(x);

  // ---------- Project ----------
  if (q.projectKicadMajor === '5') {
    add({
      id: 'projet-kicad5', topic: 'projet', blocking: true,
      title: 'Can you open the project in KiCad 6 or later and save it?',
      detail: 'The project is in KiCad 5 format: its BOM cannot be read automatically in that format.',
      options: ['I send the project again, saved in KiCad 6 or later', 'I send the BOM separately (CSV or spreadsheet)'],
      proposed: 'I send the project again, saved in KiCad 6 or later',
    });
  }
  if (!q.hasSchematic) {
    add({
      id: 'projet-schema', topic: 'projet', blocking: true,
      title: 'Can you send the schematic or the BOM?',
      detail: 'Only the board (.kicad_pcb) was found: without a schematic, AtomX does not know which parts to buy.',
      options: ['I send the full project (.zip with the schematic)', 'I send the BOM (CSV or spreadsheet)'],
      proposed: 'I send the full project (.zip with the schematic)',
    });
  }
  if (q.otherProjects.length) {
    add({
      id: 'projet-choix', topic: 'projet', blocking: false,
      title: 'Is this the board you want built?',
      detail: `The repository holds ${plural(q.otherProjects.length + 1, 'KiCad project', 'KiCad projects')}; AtomX read the first one. Others: ${q.otherProjects.slice(0, 5).join(', ')}${q.otherProjects.length > 5 ? '…' : ''}.`,
      proposed: 'Yes, this board',
    });
  }
  const variants = [...new Set([...(q.board?.variants ?? []), ...q.schematicVariants])];
  const variantLines = (q.bom ?? []).filter((l) => l.cause === 'variant_dependent');
  if (variants.length) {
    add({
      id: 'projet-variante', topic: 'projet', blocking: variantLines.length > 0,
      title: 'Which variant of the board to build?',
      detail: `The project declares ${plural(variants.length, 'variant', 'variants')} (${variants.join(', ')})${variantLines.length ? `; ${plural(variantLines.length, 'line changes', 'lines change')} part with the variant (${refsText(variantLines.flatMap((l) => l.refs))})` : ''}. The BOM shown is the default variant's.`,
      options: ['Default variant', ...variants],
      proposed: 'Default variant',
    });
  }

  // ---------- Bill of materials ----------
  for (const x of bomQuestions(q.bom ?? [])) add(x);

  // ---------- DRC ----------
  if (q.drc.ran && q.drc.unconnected > 0) {
    add({
      id: 'drc-non-routees', topic: 'drc', blocking: true,
      title: `${plural(q.drc.unconnected, 'connection is not routed', 'connections are not routed')}: is the board finished?`,
      detail: 'KiCad’s design rules check (DRC, zones filled) finds connections of the schematic that are missing on the board.',
      options: ['I finish the routing and send the project again', 'These connections are intended: build as drawn'],
      proposed: 'I finish the routing and send the project again',
    });
  }
  if (q.drc.ran && q.drc.design_errors > 0) {
    const top = q.drc.types.filter((t) => t.severity === 'error').slice(0, 4).map((t) => `${t.label.toLowerCase()} (${t.count})`);
    add({
      id: 'drc-erreurs', topic: 'drc', blocking: false,
      title: `Are the ${plural(q.drc.design_errors, 'error', 'errors')} of the design rules check (DRC) intended?`,
      detail: `With the project’s own rules: ${top.join(', ')}. Some are often intended (sense connections on a shunt, mask bridges under a fine-pitch part). AtomX cannot tell which: you decide.`,
      options: ['They are intended: build as drawn', 'I fix them and send the project again'],
      proposed: 'I fix them and send the project again',
    });
  }

  // ---------- Fabrication ----------
  const b = q.board;
  if (b) {
    const finePitch = (q.bom ?? []).some((l) => /(BGA|WLCSP|CSP|LGA|QFN|DFN|0201|01005|P0\.4)/i.test(l.footprint));
    if (!b.fab.copper_finish) {
      add({
        id: 'fab-finition', topic: 'fabrication', blocking: false,
        title: 'Which copper finish?',
        detail: `The file does not say.${finePitch ? ' The board has fine-pitch packages (QFN, BGA or 0201): a flat finish is better.' : ''}`,
        options: ['Lead-free HASL', 'ENIG', 'OSP'],
        proposed: finePitch ? 'ENIG' : 'Lead-free HASL',
      });
    }
    if (!b.fab.mask_color) {
      add({
        id: 'fab-masque', topic: 'fabrication', blocking: false,
        title: 'Which solder mask colour?',
        detail: 'The file does not say.',
        options: ['Green', 'Black', 'Blue', 'Red', 'White'],
        proposed: 'Green',
      });
    }
    const t = b.thickness_mm;
    add({
      id: 'fab-epaisseur', topic: 'fabrication', blocking: false,
      title: `Board thickness: ${t ? `${t} mm` : 'not given'}?`,
      detail: t === 1.6 ? '1.6 mm is the value in the file, and also KiCad’s default: to confirm.' : t ? 'Value read in the file.' : 'The file does not say.',
      options: ['1.6 mm', '1.2 mm', '1.0 mm', '0.8 mm', 'Other'],
      proposed: t ? `${t} mm` : '1.6 mm',
    });
    if (!b.fab.impedance_controlled) {
      const hs = [...new Set(q.netNames.filter((n) => HIGH_SPEED.test(n)).map((n) => n.replace(/^\//, '').split('/').pop()!))];
      add({
        id: 'fab-impedance', topic: 'fabrication', blocking: false,
        title: 'Do any tracks need controlled impedance?',
        detail: hs.length
          ? `No impedance is declared in the stackup, but the board has signals that often need one: ${hs.slice(0, 6).join(', ')}${hs.length > 6 ? '…' : ''}.`
          : 'No impedance is declared in the stackup, which does not prove the board needs none.',
        options: ['No', 'Yes, I give the tracks and the values'],
        proposed: hs.length ? 'Yes, I give the tracks and the values' : 'No',
      });
    }
  }

  // ---------- Assembly ----------
  if (q.bottomComponents && q.bottomComponents > 0) {
    add({
      id: 'assemblage-faces', topic: 'assemblage', blocking: false,
      title: 'Assemble the parts on both sides?',
      detail: `${plural(q.bottomComponents, 'part is placed', 'parts are placed')} on the bottom side.`,
      options: ['Yes, both sides', 'Top side only'],
      proposed: 'Yes, both sides',
    });
  }
  return out;
}

// ---------- Bill of materials: grouped questions and one-click proposals ----------

function groupLines(lines: BomLine[]): QuestionItem[] {
  const groups = new Map<string, BomLine[]>();
  for (const l of lines) (groups.get(l.prefill.group) ?? groups.set(l.prefill.group, []).get(l.prefill.group)!).push(l);
  return [...groups.values()].map((ls) => {
    const first = ls[0];
    return {
      refs: ls.flatMap((l) => l.refs), qty: ls.reduce((n, l) => n + l.qty, 0), value: first.value, footprint: first.footprint,
      family: FAMILY_LABEL[first.prefill.family], proposal: first.prefill.proposal, marker: first.prefill.marker,
      missing: [...new Set(ls.flatMap((l) => l.prefill.missing))],
    };
  });
}

const allRefs = (items: QuestionItem[]) => [...new Set(items.flatMap((i) => i.refs))];

const BUNDLES: { kind: PrefillKind; id: string; title: (lines: number, groups: number) => string; detail: string; accept: string }[] = [
  {
    kind: 'standard', id: 'propositions-standard',
    title: (n, g) => `Accept the proposed specifications for ${plural(n, 'common line', 'common lines')} (${plural(g, 'part', 'parts')})?`,
    detail: `SMD passives, LEDs and pin headers described by their value and footprint: the check proposes a full specification read from them (${MARKER_STANDARD}). A part that meets it is to be bought only from the manufacturer or a franchised distributor; no distributor price or stock is shown here.`,
    accept: 'I accept these specifications',
  },
  {
    kind: 'named_part', id: 'propositions-pieces',
    title: (n, g) => `Are the parts named in the Value field the ones to buy (${plural(g, 'part', 'parts')}, ${plural(n, 'line', 'lines')})?`,
    detail: `The schematic has no manufacturer part number field for these lines; the part is read in the value and its package in the footprint (${MARKER_CONFIRM}).`,
    accept: 'Yes, buy these parts',
  },
  {
    kind: 'footprint_model', id: 'propositions-modeles',
    title: (n, g) => `Are the models read in the footprints the ones to buy (${plural(g, 'model', 'models')}, ${plural(n, 'line', 'lines')})?`,
    detail: `Connectors and buttons without a part number in the schematic: the footprint names the maker and the model (${MARKER_CONFIRM}).`,
    accept: 'Yes, buy these models',
  },
];

/**
 * The BOM questions: lines with nothing to buy are set aside; proposals are accepted in one click per kind;
 * the lines AtomX cannot propose anything for are asked once per family, value and footprint.
 */
export function bomQuestions(bom: BomLine[], maxOpen = MAX_OPEN_GROUPS): Question[] {
  const out: Question[] = [];
  // Two candidate references: one question per line.
  const alts = bom.filter((l) => l.cause === 'alternatives');
  for (const [i, l] of alts.entries()) {
    const choices = l.reason.match(/\(([^)]+)\)/)?.[1].split(' or ') ?? [];
    out.push({
      id: `ligne-alt-${i + 1}-${l.refs[0]}`, topic: 'nomenclature', blocking: true,
      title: `Which part number to buy for ${refsText(l.refs)}?`,
      detail: `The file gives “${l.value}”: two possible part numbers.`,
      refs: l.refs, options: choices.length ? [...choices, 'Whichever is in stock when the parts are bought'] : undefined,
      proposed: 'Whichever is in stock when the parts are bought',
    });
  }

  // Nothing to propose, red: one blocking question per family, value and footprint.
  const open = groupLines(bom.filter((l) => l.status === 'bad' && l.prefill.kind === 'question' && l.cause !== 'variant_dependent' && l.cause !== 'alternatives'));
  for (const [i, g] of open.slice(0, maxOpen).entries()) {
    out.push({
      id: `ligne-${i + 1}-${g.refs[0]}`, topic: 'nomenclature', blocking: true,
      title: `Which part to buy for ${refsText(g.refs)} (“${g.value || 'empty value'}”, ${g.footprint || 'no footprint'})?`,
      detail: `${g.family}: no manufacturer part number and no value precise enough in the schematic${g.refs.length > 1 ? `; one answer for the ${g.refs.length} references with the same value and footprint` : ''}. The check has no part to propose: unknown.`,
      refs: g.refs, items: [g],
      proposed: 'I give the manufacturer part number.',
    });
  }
  if (open.length > maxOpen) {
    const rest = open.slice(maxOpen);
    out.push({
      id: 'lignes-autres', topic: 'nomenclature', blocking: true,
      title: `And for the ${plural(rest.length, 'other part', 'other parts')} without a part number (${refsText(allRefs(rest))})?`,
      detail: 'Same case: the schematic does not say which part to buy, and the check has no part to propose: unknown.',
      refs: allRefs(rest), items: rest,
      proposed: 'I give the manufacturer part number for each.',
    });
  }

  // Nothing to propose, orange (inductors, polarised capacitors, arrays, LEDs without colour…): one bundle, grouped.
  const toChoose = groupLines(bom.filter((l) => l.status === 'warn' && l.prefill.kind === 'question'));
  if (toChoose.length) {
    out.push({
      id: 'lignes-passifs', topic: 'nomenclature', blocking: false,
      title: `Which ${toChoose.length > 1 ? `${toChoose.length} parts` : 'part'} to buy where the schematic gives neither a part number nor a full specification?`,
      detail: `Inductors, polarised capacitors, resistor arrays, LEDs without a colour or pin headers without a pitch, with no manufacturer part number (${refsText(allRefs(toChoose))}). The check cannot propose a part for these: unknown.`,
      refs: allRefs(toChoose), items: toChoose,
      proposed: 'I give the manufacturer part number for each.',
    });
  }

  // A distributor code only: the manufacturer reference is found from it.
  const dist = bom.filter((l) => l.cause === 'distributor_only');
  if (dist.length) {
    out.push({
      id: 'lignes-distributeur', topic: 'nomenclature', blocking: false,
      title: `Which manufacturer part numbers go with the distributor codes given (${plural(dist.length, 'line', 'lines')})?`,
      detail: `Only a distributor code is given, without a manufacturer part number. Parts are to be bought only from the manufacturer or its franchised distributors, so the manufacturer part number is needed; the check does not look it up. (${refsText(dist.flatMap((l) => l.refs))})`,
      refs: [...new Set(dist.flatMap((l) => l.refs))],
      options: ['I give the manufacturer part numbers', 'Buy the part the distributor code names, from the manufacturer or a franchised distributor'],
      proposed: 'I give the manufacturer part numbers',
    });
  }

  // Proposals, accepted in one click per kind.
  for (const b of BUNDLES) {
    const lines = bom.filter((l) => l.status !== 'none' && l.prefill.kind === b.kind);
    if (!lines.length) continue;
    const items = groupLines(lines);
    const toSay = items.filter((i) => i.missing.length).length;
    out.push({
      id: b.id, topic: 'nomenclature', blocking: false,
      title: b.title(lines.length, items.length),
      detail: `${b.detail}${toSay ? ` ${plural(toSay, 'proposal leaves', 'proposals leave')} a point to give, shown on the line.` : ''}`,
      refs: allRefs(items), items,
      options: [b.accept, 'I give them line by line'],
      proposed: b.accept,
    });
  }
  return out;
}
