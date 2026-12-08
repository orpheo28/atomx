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
  clearance: 'Clearance too small between two copper items',
  shorting_items: 'Items of different nets touching',
  tracks_crossing: 'Tracks crossing',
  solder_mask_bridge: 'Solder mask bridge between pads',
  footprint_type_mismatch: 'Footprint type mismatch (SMD or through-hole)',
  courtyards_overlap: 'Part courtyards overlapping',
  missing_courtyard: 'Footprint without a courtyard',
  starved_thermal: 'Starved thermal relief',
  copper_edge_clearance: 'Copper too close to the board edge',
  hole_clearance: 'Hole too close to another item',
  hole_to_hole: 'Holes too close',
  holes_co_located: 'Holes on top of each other',
  drill_out_of_range: 'Drill diameter outside the rules',
  via_diameter: 'Via diameter outside the rules',
  annular_width: 'Annular ring too thin',
  track_width: 'Track thinner than the rule',
  track_dangling: 'Track leading nowhere',
  via_dangling: 'Via not connected',
  silk_overlap: 'Silkscreen overlapping',
  silk_over_copper: 'Silkscreen on a pad',
  silk_edge_clearance: 'Silkscreen too close to the edge',
  text_height: 'Silkscreen text too small',
  text_thickness: 'Silkscreen text too thin',
  invalid_outline: 'Invalid board outline',
  malformed_courtyard: 'Malformed courtyard',
  zones_intersect: 'Copper zones overlapping',
  isolated_copper: 'Isolated copper island',
  npth_inside_courtyard: 'Non-plated hole inside a courtyard',
  pth_inside_courtyard: 'Plated hole inside a courtyard',
  item_on_disabled_layer: 'Item on a disabled layer',
  padstack: 'Badly defined pad',
  connection_width: 'Connection narrower than the rule',
  lib_footprint_issues: 'Footprint missing from the libraries of the machine that reads',
  lib_footprint_mismatch: 'Footprint differs from the library one',
  footprint_symbol_mismatch: 'Footprint and symbol do not match',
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
  pin_not_connected: 'Pin not connected',
  pin_not_driven: 'Input not driven',
  power_pin_not_driven: 'Power pin not driven (often a missing PWR_FLAG)',
  pin_to_pin: 'Two incompatible pins on the same net',
  label_dangling: 'Label connected to nothing',
  global_label_dangling: 'Global label connected to nothing',
  wire_dangling: 'Wire connected to nothing',
  unconnected_wire_endpoint: 'Wire end not connected',
  multiple_net_names: 'Net with several names',
  similar_labels: 'Nearly identical labels',
  similar_power: 'Nearly identical power symbols',
  duplicate_reference: 'Duplicate reference',
  unannotated: 'Symbol not annotated',
  missing_unit: 'Symbol unit missing',
  different_unit_footprint: 'Different footprints between the units of a symbol',
  different_unit_net: 'Different nets between the units of a symbol',
  hier_label_mismatch: 'Hierarchical label without a match',
  no_connect_connected: '“No connect” mark on a connected pin',
  no_connect_dangling: 'Isolated “no connect” mark',
  net_not_bus_member: 'Net missing from the bus',
  bus_to_net_conflict: 'Bus connected to a single net',
  endpoint_off_grid: 'Point off the grid',
  unresolved_variable: 'Unresolved text variable',
  ground_pin_not_ground: 'Ground pin on a net that is not ground',
  stacked_pin_name: 'Stacked pins with different names',
  four_way_junction: 'Junction of four wires',
  label_multiple_wires: 'Label on several wires',
  footprint_filter: 'Footprint outside the symbol’s filters',
  conflicting_netclasses: 'Conflicting net classes',
  single_global_label: 'Global label used only once',
  lib_symbol_issues: 'Symbol missing from the libraries of the machine that reads',
  lib_symbol_mismatch: 'Symbol differs from the library one',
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
