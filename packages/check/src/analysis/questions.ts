// The questions to the client, each with the facts that raise it and a proposed answer
// ("les questions à trancher, avec une réponse proposée pour chacune").
// A proposed answer is a proposal, never a fact: the client accepts or changes it.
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
      title: 'Pouvez-vous ouvrir et enregistrer le projet dans KiCad 6 ou plus récent ?',
      detail: 'Le projet est au format KiCad 5 : la nomenclature ne peut pas être lue automatiquement dans ce format.',
      options: ['Je renvoie le projet enregistré dans KiCad 6 ou plus', 'J’envoie la nomenclature à part (CSV ou tableur)'],
      proposed: 'Je renvoie le projet enregistré dans KiCad 6 ou plus',
    });
  }
  if (!q.hasSchematic) {
    add({
      id: 'projet-schema', topic: 'projet', blocking: true,
      title: 'Pouvez-vous envoyer le schéma ou la nomenclature ?',
      detail: 'Seule la carte (.kicad_pcb) a été trouvée : sans schéma, AtomX ne sait pas quelles pièces acheter.',
      options: ['J’envoie le projet complet (.zip avec le schéma)', 'J’envoie la nomenclature (CSV ou tableur)'],
      proposed: 'J’envoie le projet complet (.zip avec le schéma)',
    });
  }
  if (q.otherProjects.length) {
    add({
      id: 'projet-choix', topic: 'projet', blocking: false,
      title: 'Est-ce bien cette carte que vous voulez fabriquer ?',
      detail: `Le dépôt contient ${plural(q.otherProjects.length + 1, 'projet KiCad', 'projets KiCad')} ; AtomX a lu le premier. Autres : ${q.otherProjects.slice(0, 5).join(', ')}${q.otherProjects.length > 5 ? '…' : ''}.`,
      proposed: 'Oui, cette carte',
    });
  }
  const variants = [...new Set([...(q.board?.variants ?? []), ...q.schematicVariants])];
  const variantLines = (q.bom ?? []).filter((l) => l.cause === 'variant_dependent');
  if (variants.length) {
    add({
      id: 'projet-variante', topic: 'projet', blocking: variantLines.length > 0,
      title: 'Quelle variante de la carte fabriquer ?',
      detail: `Le projet déclare ${plural(variants.length, 'variante', 'variantes')} (${variants.join(', ')})${variantLines.length ? ` ; ${plural(variantLines.length, 'ligne change', 'lignes changent')} de pièce selon la variante (${refsText(variantLines.flatMap((l) => l.refs))})` : ''}. La nomenclature affichée est celle de la variante par défaut.`,
      options: ['Variante par défaut', ...variants],
      proposed: 'Variante par défaut',
    });
  }

  // ---------- Bill of materials ----------
  for (const x of bomQuestions(q.bom ?? [])) add(x);

  // ---------- DRC ----------
  if (q.drc.ran && q.drc.unconnected > 0) {
    add({
      id: 'drc-non-routees', topic: 'drc', blocking: true,
      title: `${plural(q.drc.unconnected, 'connexion n’est pas routée', 'connexions ne sont pas routées')} : la carte est-elle terminée ?`,
      detail: 'Le contrôle des règles de KiCad (DRC, zones remplies) trouve des connexions du schéma absentes de la carte.',
      options: ['Je termine le routage et je renvoie le projet', 'Ces connexions sont voulues (à relire par AtomX)'],
      proposed: 'Je termine le routage et je renvoie le projet',
    });
  }
  if (q.drc.ran && q.drc.design_errors > 0) {
    const top = q.drc.types.filter((t) => t.severity === 'error').slice(0, 4).map((t) => `${t.label.toLowerCase()} (${t.count})`);
    add({
      id: 'drc-erreurs', topic: 'drc', blocking: false,
      title: `Les ${plural(q.drc.design_errors, 'erreur', 'erreurs')} du contrôle des règles (DRC) sont-elles voulues ?`,
      detail: `Avec les règles du projet : ${top.join(', ')}. Certaines sont souvent voulues (prises de mesure sur un shunt, ponts de masque sous un composant à pas fin).`,
      options: ['À relire par l’électronicien d’AtomX', 'Elles sont voulues : fabriquer tel quel', 'Je corrige et je renvoie le projet'],
      proposed: 'À relire par l’électronicien d’AtomX',
    });
  }

  // ---------- Fabrication ----------
  const b = q.board;
  if (b) {
    const finePitch = (q.bom ?? []).some((l) => /(BGA|WLCSP|CSP|LGA|QFN|DFN|0201|01005|P0\.4)/i.test(l.footprint));
    if (!b.fab.copper_finish) {
      add({
        id: 'fab-finition', topic: 'fabrication', blocking: false,
        title: 'Quelle finition du cuivre ?',
        detail: `Le fichier ne la précise pas.${finePitch ? ' La carte a des boîtiers à pas fin (QFN, BGA ou 0201) : une finition plane est préférable.' : ''}`,
        options: ['HASL sans plomb', 'ENIG', 'OSP'],
        proposed: finePitch ? 'ENIG' : 'HASL sans plomb',
      });
    }
    if (!b.fab.mask_color) {
      add({
        id: 'fab-masque', topic: 'fabrication', blocking: false,
        title: 'Quelle couleur de vernis (masque de soudure) ?',
        detail: 'Le fichier ne la précise pas.',
        options: ['Vert', 'Noir', 'Bleu', 'Rouge', 'Blanc'],
        proposed: 'Vert',
      });
    }
    const t = b.thickness_mm;
    add({
      id: 'fab-epaisseur', topic: 'fabrication', blocking: false,
      title: `Épaisseur de la carte : ${t ? `${String(t).replace('.', ',')} mm` : 'non précisée'} ?`,
      detail: t === 1.6 ? '1,6 mm est la valeur du fichier, et aussi la valeur par défaut de KiCad : à confirmer.' : t ? 'Valeur lue dans le fichier.' : 'Le fichier ne la précise pas.',
      options: ['1,6 mm', '1,2 mm', '1,0 mm', '0,8 mm', 'Autre'],
      proposed: t ? `${String(t).replace('.', ',')} mm` : '1,6 mm',
    });
    if (!b.fab.impedance_controlled) {
      const hs = [...new Set(q.netNames.filter((n) => HIGH_SPEED.test(n)).map((n) => n.replace(/^\//, '').split('/').pop()!))];
      add({
        id: 'fab-impedance', topic: 'fabrication', blocking: false,
        title: 'Des pistes demandent-elles une impédance contrôlée ?',
        detail: hs.length
          ? `Aucune impédance déclarée dans l’empilage, mais la carte a des signaux qui en demandent souvent une : ${hs.slice(0, 6).join(', ')}${hs.length > 6 ? '…' : ''}.`
          : 'Aucune impédance déclarée dans l’empilage, ce qui ne prouve pas que la carte n’en a pas besoin.',
        options: ['Non', 'Oui, je précise les pistes et les valeurs'],
        proposed: hs.length ? 'Oui, je précise les pistes et les valeurs' : 'Non',
      });
    }
  }

  // ---------- Assembly ----------
  if (q.bottomComponents && q.bottomComponents > 0) {
    add({
      id: 'assemblage-faces', topic: 'assemblage', blocking: false,
      title: 'Assembler les composants des deux faces ?',
      detail: `${plural(q.bottomComponents, 'composant est placé', 'composants sont placés')} sur la face inférieure.`,
      options: ['Oui, les deux faces', 'Face supérieure seulement'],
      proposed: 'Oui, les deux faces',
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
    title: (n, g) => `Accepter les spécifications proposées pour ${plural(n, 'ligne courante', 'lignes courantes')} (${plural(g, 'pièce', 'pièces')}) ?`,
    detail: `Passifs CMS, LED et barrettes décrits par leur valeur et leur empreinte : AtomX propose une spécification complète (${MARKER_STANDARD}). La pièce est achetée chez le fabricant ou un distributeur franchisé ; aucun prix ni stock de distributeur n’est affiché ici.`,
    accept: 'J’accepte ces spécifications',
  },
  {
    kind: 'named_part', id: 'propositions-pieces',
    title: (n, g) => `Les pièces nommées dans le champ Valeur sont-elles celles à acheter (${plural(g, 'pièce', 'pièces')}, ${plural(n, 'ligne', 'lignes')}) ?`,
    detail: `Le schéma n’a pas de champ « référence fabricant » pour ces lignes ; la pièce est lue dans la valeur et son boîtier dans l’empreinte (${MARKER_CONFIRM}).`,
    accept: 'Oui, acheter ces pièces',
  },
  {
    kind: 'footprint_model', id: 'propositions-modeles',
    title: (n, g) => `Les modèles lus dans les empreintes sont-ils ceux à acheter (${plural(g, 'modèle', 'modèles')}, ${plural(n, 'ligne', 'lignes')}) ?`,
    detail: `Connecteurs et boutons sans référence dans le schéma : l’empreinte nomme le fabricant et le modèle (${MARKER_CONFIRM}).`,
    accept: 'Oui, acheter ces modèles',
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
    const choices = l.reason.match(/\(([^)]+)\)/)?.[1].split(' ou ') ?? [];
    out.push({
      id: `ligne-alt-${i + 1}-${l.refs[0]}`, topic: 'nomenclature', blocking: true,
      title: `Quelle référence acheter pour ${refsText(l.refs)} ?`,
      detail: `Le fichier donne « ${l.value} » : deux références possibles.`,
      refs: l.refs, options: choices.length ? [...choices, 'Celle qui est disponible au moment de l’achat'] : undefined,
      proposed: 'Celle qui est disponible au moment de l’achat',
    });
  }

  // Nothing to propose, red: one blocking question per family, value and footprint.
  const open = groupLines(bom.filter((l) => l.status === 'bad' && l.prefill.kind === 'question' && l.cause !== 'variant_dependent' && l.cause !== 'alternatives'));
  for (const [i, g] of open.slice(0, maxOpen).entries()) {
    out.push({
      id: `ligne-${i + 1}-${g.refs[0]}`, topic: 'nomenclature', blocking: true,
      title: `Quelle pièce acheter pour ${refsText(g.refs)} (« ${g.value || 'valeur vide'} », ${g.footprint || 'sans empreinte'}) ?`,
      detail: `${g.family} : ni référence fabricant ni valeur assez précise dans le schéma${g.refs.length > 1 ? ` ; une seule réponse pour les ${g.refs.length} repères de même valeur et même empreinte` : ''}.`,
      refs: g.refs, items: [g],
      proposed: 'AtomX propose une référence compatible avec la valeur et l’empreinte, relue par un électronicien ; vous la validez avant l’achat.',
    });
  }
  if (open.length > maxOpen) {
    const rest = open.slice(maxOpen);
    out.push({
      id: 'lignes-autres', topic: 'nomenclature', blocking: true,
      title: `Et pour les ${plural(rest.length, 'autre pièce', 'autres pièces')} sans référence (${refsText(allRefs(rest))}) ?`,
      detail: 'Même situation : la pièce à acheter n’est pas dite dans le schéma.',
      refs: allRefs(rest), items: rest,
      proposed: 'AtomX propose une référence pour chacune, relue par un électronicien ; vous les validez avant l’achat.',
    });
  }

  // Nothing to propose, orange (inductors, polarised capacitors, arrays, LEDs without colour…): one bundle, grouped.
  const toChoose = groupLines(bom.filter((l) => l.status === 'warn' && l.prefill.kind === 'question'));
  if (toChoose.length) {
    out.push({
      id: 'lignes-passifs', topic: 'nomenclature', blocking: false,
      title: `Pouvons-nous choisir ${toChoose.length > 1 ? `les ${toChoose.length} pièces` : 'la pièce'} sans référence ni spécification complète ?`,
      detail: `Inductances, condensateurs polarisés, réseaux de résistances, LED sans couleur ou barrettes sans pas, sans référence fabricant (${refsText(allRefs(toChoose))}).`,
      refs: allRefs(toChoose), items: toChoose,
      proposed: 'AtomX propose une référence pour chacune, relue par un électronicien ; vous les validez avant l’achat.',
    });
  }

  // A distributor code only: the manufacturer reference is found from it.
  const dist = bom.filter((l) => l.cause === 'distributor_only');
  if (dist.length) {
    out.push({
      id: 'lignes-distributeur', topic: 'nomenclature', blocking: false,
      title: `Acheter les références distributeur indiquées (${plural(dist.length, 'ligne', 'lignes')}) ?`,
      detail: `Seule une référence de distributeur est donnée, sans référence fabricant. AtomX achète uniquement chez le fabricant ou ses distributeurs franchisés : la référence fabricant sera retrouvée à partir de ce code. (${refsText(dist.flatMap((l) => l.refs))})`,
      refs: [...new Set(dist.flatMap((l) => l.refs))],
      options: ['Oui : retrouver la référence fabricant et l’acheter chez le fabricant ou un distributeur franchisé', 'Non, je donne les références fabricant'],
      proposed: 'Oui : retrouver la référence fabricant et l’acheter chez le fabricant ou un distributeur franchisé',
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
      detail: `${b.detail}${toSay ? ` ${plural(toSay, 'proposition laisse', 'propositions laissent')} un point à préciser, indiqué sur la ligne.` : ''}`,
      refs: allRefs(items), items,
      options: [b.accept, 'Je précise ligne par ligne'],
      proposed: b.accept,
    });
  }
  return out;
}
