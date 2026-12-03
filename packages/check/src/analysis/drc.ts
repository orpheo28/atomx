// Summary of the KiCad DRC report (JSON). Violations caused by libraries missing on the machine that
// reads the project are separated from design violations (lecture-kicad essai: they are not defects
// of the board). The DRC runs with the project's own rules, not yet with each factory's rules.

export interface DrcType {
  type: string;
  label: string;
  severity: 'error' | 'warning';
  count: number;
  examples: string[];
}

export interface DrcSummary {
  ran: boolean;
  /** Rules used: the project's own (kicad_dru or board setup). */
  rules: 'project';
  design_errors: number;
  design_warnings: number;
  library_related: number;
  unconnected: number;
  types: DrcType[];
}

const LIBRARY = /^(lib_footprint_issues|lib_footprint_mismatch|lib_symbol_issues|lib_symbol_mismatch|footprint_link_issues|footprint_symbol_mismatch)$/;

const LABELS: Record<string, string> = {
  clearance: 'Isolement insuffisant entre deux éléments de cuivre',
  shorting_items: 'Éléments de nets différents qui se touchent',
  tracks_crossing: 'Pistes qui se croisent',
  solder_mask_bridge: 'Pont de masque de soudure entre pastilles',
  footprint_type_mismatch: 'Type d’empreinte incohérent (CMS ou traversant)',
  courtyards_overlap: 'Encombrements de composants qui se chevauchent',
  missing_courtyard: 'Empreinte sans encombrement',
  starved_thermal: 'Pastille thermique incomplète',
  copper_edge_clearance: 'Cuivre trop près du bord de la carte',
  hole_clearance: 'Perçage trop près d’un autre élément',
  hole_to_hole: 'Perçages trop proches',
  holes_co_located: 'Perçages superposés',
  drill_out_of_range: 'Diamètre de perçage hors des règles',
  via_diameter: 'Diamètre de via hors des règles',
  annular_width: 'Couronne trop fine',
  track_width: 'Piste plus fine que la règle',
  track_dangling: 'Piste qui ne mène nulle part',
  via_dangling: 'Via non connecté',
  silk_overlap: 'Sérigraphie qui se chevauche',
  silk_over_copper: 'Sérigraphie sur une pastille',
  silk_edge_clearance: 'Sérigraphie trop près du bord',
  text_height: 'Texte de sérigraphie trop petit',
  text_thickness: 'Texte de sérigraphie trop fin',
  invalid_outline: 'Contour de carte invalide',
  malformed_courtyard: 'Encombrement mal formé',
  zones_intersect: 'Zones de cuivre qui se chevauchent',
  isolated_copper: 'Îlot de cuivre isolé',
  npth_inside_courtyard: 'Trou non métallisé dans un encombrement',
  pth_inside_courtyard: 'Trou métallisé dans un encombrement',
  item_on_disabled_layer: 'Élément sur une couche désactivée',
  padstack: 'Pastille mal définie',
  connection_width: 'Connexion plus étroite que la règle',
  lib_footprint_issues: 'Empreinte absente des bibliothèques de la machine qui lit',
  lib_footprint_mismatch: 'Empreinte différente de celle de la bibliothèque',
  footprint_symbol_mismatch: 'Empreinte et symbole qui ne correspondent pas',
};

interface RawViolation {
  type: string;
  severity: string;
  description?: string;
  items?: { description?: string }[];
}

export function summarizeDrc(report: { violations?: RawViolation[]; unconnected_items?: unknown[] } | null): DrcSummary {
  if (!report) return { ran: false, rules: 'project', design_errors: 0, design_warnings: 0, library_related: 0, unconnected: 0, types: [] };
  const byType = new Map<string, DrcType>();
  let errors = 0, warnings = 0, library = 0;
  for (const v of report.violations ?? []) {
    if (LIBRARY.test(v.type)) { library++; continue; }
    const severity = v.severity === 'error' ? 'error' : 'warning';
    if (severity === 'error') errors++; else warnings++;
    const key = `${v.type}|${severity}`;
    const t = byType.get(key) ?? { type: v.type, label: LABELS[v.type] ?? v.description ?? v.type, severity, count: 0, examples: [] };
    t.count++;
    if (t.examples.length < 3) {
      const items = (v.items ?? []).map((i) => i.description).filter(Boolean).join(' / ');
      if (items) t.examples.push(items.slice(0, 220));
    }
    byType.set(key, t);
  }
  const types = [...byType.values()].sort((a, b) => (a.severity === b.severity ? b.count - a.count : a.severity === 'error' ? -1 : 1));
  return { ran: true, rules: 'project', design_errors: errors, design_warnings: warnings, library_related: library, unconnected: (report.unconnected_items ?? []).length, types };
}

// ---------- ERC (schematic) ----------
// Same principle as the DRC: kicad-cli sch erc with the project's own settings; violations that come from
// libraries missing on the machine that reads are counted apart.

export interface ErcSummary {
  ran: boolean;
  rules: 'project';
  errors: number;
  warnings: number;
  library_related: number;
  types: DrcType[];
}

const ERC_LIBRARY = /^(lib_symbol_issues|lib_symbol_mismatch|footprint_link_issues|simulation_model_issue)$/;

const ERC_LABELS: Record<string, string> = {
  pin_not_connected: 'Broche non connectée',
  pin_not_driven: 'Entrée non pilotée',
  power_pin_not_driven: 'Broche d’alimentation non alimentée (souvent un drapeau PWR_FLAG manquant)',
  pin_to_pin: 'Deux broches incompatibles sur le même réseau',
  label_dangling: 'Étiquette reliée à rien',
  global_label_dangling: 'Étiquette globale reliée à rien',
  wire_dangling: 'Fil relié à rien',
  unconnected_wire_endpoint: 'Bout de fil non connecté',
  multiple_net_names: 'Réseau avec plusieurs noms',
  similar_labels: 'Étiquettes presque identiques',
  similar_power: 'Symboles d’alimentation presque identiques',
  duplicate_reference: 'Référence en double',
  unannotated: 'Symbole non annoté',
  missing_unit: 'Unité de symbole manquante',
  different_unit_footprint: 'Empreintes différentes entre les unités d’un symbole',
  different_unit_net: 'Réseaux différents entre les unités d’un symbole',
  hier_label_mismatch: 'Étiquette hiérarchique sans correspondance',
  no_connect_connected: 'Marque « non connecté » sur une broche connectée',
  no_connect_dangling: 'Marque « non connecté » isolée',
  net_not_bus_member: 'Réseau absent du bus',
  bus_to_net_conflict: 'Bus relié à un réseau simple',
  endpoint_off_grid: 'Point hors grille',
  unresolved_variable: 'Variable de texte non résolue',
  ground_pin_not_ground: 'Broche de masse sur un réseau qui n’est pas la masse',
  stacked_pin_name: 'Broches empilées aux noms différents',
  four_way_junction: 'Jonction de quatre fils',
  label_multiple_wires: 'Étiquette sur plusieurs fils',
  footprint_filter: 'Empreinte hors des filtres du symbole',
  conflicting_netclasses: 'Classes de réseau en conflit',
  single_global_label: 'Étiquette globale utilisée une seule fois',
  lib_symbol_issues: 'Symbole absent des bibliothèques de la machine qui lit',
  lib_symbol_mismatch: 'Symbole différent de celui de la bibliothèque',
};

export function summarizeErc(report: { sheets?: { violations?: RawViolation[] }[] } | null): ErcSummary {
  if (!report) return { ran: false, rules: 'project', errors: 0, warnings: 0, library_related: 0, types: [] };
  const byType = new Map<string, DrcType>();
  let errors = 0, warnings = 0, library = 0;
  for (const sheet of report.sheets ?? []) {
    for (const v of sheet.violations ?? []) {
      if (ERC_LIBRARY.test(v.type)) { library++; continue; }
      const severity = v.severity === 'error' ? 'error' : 'warning';
      if (severity === 'error') errors++; else warnings++;
      const key = `${v.type}|${severity}`;
      const t = byType.get(key) ?? { type: v.type, label: ERC_LABELS[v.type] ?? v.description ?? v.type, severity, count: 0, examples: [] };
      t.count++;
      if (t.examples.length < 3) {
        const items = (v.items ?? []).map((i) => i.description).filter(Boolean).join(' / ');
        if (items) t.examples.push(items.slice(0, 220));
      }
      byType.set(key, t);
    }
  }
  const types = [...byType.values()].sort((a, b) => (a.severity === b.severity ? b.count - a.count : a.severity === 'error' ? -1 : 1));
  return { ran: true, rules: 'project', errors, warnings, library_related: library, types };
}
