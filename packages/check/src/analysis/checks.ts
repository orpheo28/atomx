// Pre-order checks: what KiCad's own rules do not see, built on the outputs of kicad-happy (MIT, Andrew Klofas),
// run as a separate program (kicad-happy.ts). Pure functions: the JSON of kicad-happy in, the checks out.
//
// Every finding has a reason, a source (kicad-happy, KiCad or an AtomX rule) and a level:
// - verified: read in the design files as they are (a net, a pin, a count), no hypothesis;
// - calculated: deduced from the design with a table (a divider and a reference voltage, a part number);
// - assumed: taken from a name (the name of a rail) or from a guess (a reference voltage kicad-happy does not know).
// Nothing is shown as verified without that proof. No board has been measured: a calculated value is what to
// expect at the multimeter, not a measurement.
import { i2cAddressOf } from './i2c-addresses.ts';
import { voltageFromReference } from './part-voltage.ts';
import { parseResistance } from './prefill.ts';

export type CheckLevel = 'verified' | 'calculated' | 'assumed';
export type CheckSource = 'kicad-happy' | 'kicad' | 'atomx';
export type CheckTopic = 'rail_voltage' | 'rail_access' | 'i2c' | 'sequencing' | 'fab_gate' | 'tool' | 'assembly';
export type Provenance = 'calculated' | 'reference' | 'name';

export interface CheckFinding {
  id: string;
  topic: CheckTopic;
  severity: 'error' | 'warning' | 'info';
  level: CheckLevel;
  source: CheckSource;
  title: string;
  reason: string;
  /** The same in English, for the bring-up plan, the MCP and the reports to authors. */
  en: { title: string; reason: string };
  refs: string[];
  nets: string[];
}

export interface Probe {
  ref: string;
  kind: 'test_point' | 'connector';
  pin: string | null;
  dnp: boolean;
}

export interface RailCheck {
  /** Net name as in the schematic. */
  net: string;
  /** Name to show (hierarchical path removed; an unnamed net is named by its regulator). */
  name: string;
  regulator: { ref: string; value: string; topology: string | null; input_rail: string | null; internal: boolean } | null;
  /** Other regulators whose output is on the same rail (a second source, an alternative, or an error). */
  also_from?: { ref: string; value: string; input_rail: string | null; expected_v: number | null; dnp: boolean }[];
  expected_v: number | null;
  /** Acceptance window proposed by AtomX (not the accuracy of the datasheet): see TOLERANCE_PCT. */
  tolerance_pct: number | null;
  provenance: Provenance | null;
  level: CheckLevel | null;
  /** How the value was obtained: `how` is the original French text, `how_en` the English one (page, MCP, bring-up plan). */
  how: string;
  how_en: string;
  name_v: number | null;
  /** (expected - name) / name, in %, when both exist and the value does not come from the name. */
  gap_pct: number | null;
  probes: Probe[];
  enabled_by: string | null;
  enable_type: string | null;
  /** A rail fed from another one through a ferrite bead, an inductor or a 0 Ω resistor (+1V8_A from +1V8). */
  derived_from: { net: string; via: string } | null;
  /** Power-up order: 0 for supplies from outside the board, then 1, 2… down the power tree. */
  order: number;
}

export interface I2cDevice {
  ref: string;
  value: string;
  role: 'controller' | 'target';
  /** "0x76", or null when unknown. */
  address: string | null;
  /** Every address it answers on (a 24LC02B takes 0x50 to 0x57). */
  occupies: string[];
  note: string;
  note_en: string;
  level: CheckLevel | null;
}

export interface I2cPullup {
  line: 'SDA' | 'SCL';
  net: string;
  refs: string[];
  /** Resulting value (resistors in parallel), null when none or unreadable. */
  ohms: number | null;
  rail: string | null;
  /** Resistors to ground on the line (a pull-down, not a pull-up). */
  pulldowns: string[];
}

export interface I2cBusCheck {
  name: string;
  sda: string | null;
  scl: string | null;
  devices: I2cDevice[];
  pullups: I2cPullup[];
  on_connector: boolean;
}

export interface GateCheck {
  category: string;
  id: string;
  status: 'pass' | 'warn' | 'fail' | 'skip';
  message: string;
  /** False when AtomX does not show it (the page already does it, or kicad-happy did not run it). */
  kept: boolean;
  note: string | null;
}

export interface ProgrammingPort {
  ref: string;
  value: string;
  interface: string;
  nets: string[];
}

export interface PreOrderChecks {
  format: 1;
  tool: { name: 'kicad-happy'; repo: string; commit: string | null; license: 'MIT'; copyright: string; ran: boolean; ms: number; errors: string[] };
  regulators_found: number;
  rails: RailCheck[];
  i2c: I2cBusCheck[];
  sequencing: { issues: { type: string; ref: string | null; rail: string | null; text: string; text_en: string }[] };
  gate: { status: string | null; checks: GateCheck[] } | null;
  programming: ProgrammingPort[];
  findings: CheckFinding[];
  limits: string[];
}

/** Acceptance window proposed by AtomX for the bring-up plan: ±5 % when deduced, ±10 % when only assumed. */
export const TOLERANCE_PCT = { deduced: 5, assumed: 10 } as const;
/** A gap between the deduced voltage and the rail name above 1 % is shown; above 5 % it is to be checked. */
export const GAP_PCT = { show: 1, check: 5 } as const;

// ---------- Small readers (kicad-happy JSON is read defensively) ----------

type J = Record<string, unknown>;
const obj = (v: unknown): J => (v && typeof v === 'object' && !Array.isArray(v) ? (v as J) : {});
const arr = (v: unknown): J[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') as J[] : []);
const str = (v: unknown): string | null => (typeof v === 'string' && v.length ? v : null);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Name to show: the last part of a hierarchical net name ("/uuid/I2C_SDA" → "I2C_SDA"). */
export function displayNet(net: string): string {
  if (!net.startsWith('/')) return net;
  const parts = net.split('/').filter(Boolean);
  return parts[parts.length - 1] ?? net;
}

const isUnnamed = (net: string) => /^__unnamed|^Net-\(|^unconnected-/i.test(net);
const GROUND = /^(GND|AGND|DGND|PGND|SGND|GNDA|GNDD|GNDPWR|VSS|0V|EARTH|CHASSIS|GND_?\w*)$/i;
/** A rail name in English (`name` keeps the original French name of an unnamed output). */
export const railNameEn = (name: string) => name.replace(/^réseau sans nom \(sortie de (.+)\)$/, 'unnamed net (output of $1)');
export const isGroundNet = (net: string) => GROUND.test(displayNet(net).replace(/^[-+]/, ''));

/**
 * Voltage written in a rail name, or null: +3V3 → 3.3, +1V8_RAD → 1.8, 3V_SW → 3, +24V → 24, +3.3V → 3.3,
 * P5V0 → 5, VCC_3V3 → 3.3. Names without a number (VDD, VBUS, VCC) give null.
 */
export function voltageFromName(net: string): number | null {
  const name = displayNet(net);
  const sign = /^-/.test(name) ? -1 : 1;
  const tokens = name.toUpperCase().split(/[^A-Z0-9.,]+/).filter(Boolean);
  for (const t of tokens) {
    let m = /^[PVN]?(\d{1,2})V(\d{1,3})$/.exec(t);
    if (m) return sign * Number(`${m[1]}.${m[2]}`);
    m = /^[PVN]?(\d{1,2}(?:[.,]\d{1,3})?)V$/.exec(t);
    if (m) return sign * Number(m[1].replace(',', '.'));
  }
  return null;
}

/** Ohms from a resistor value as written (4k7, 10K, 100R, "100k 1%"): the first word, read by the BOM reader. */
export function parseOhms(value: string): number | null {
  return parseResistance(value.trim().split(/\s+/)[0] ?? '');
}

const fmtV = (v: number) => `${String(Math.round(v * 1000) / 1000).replace('.', ',')} V`;
const fmtPct = (p: number) => `${p > 0 ? '+' : ''}${String(Math.round(p * 10) / 10).replace('.', ',')} %`;
const fmtOhms = (o: number) => (o >= 1000 ? `${String(Math.round(o / 10) / 100).replace('.', ',')} kΩ` : `${Math.round(o)} Ω`);
const enV = (v: number) => `${Math.round(v * 1000) / 1000} V`;
const enPct = (p: number) => `${p > 0 ? '+' : ''}${Math.round(p * 10) / 10} %`;
const enOhms = (o: number) => (o >= 1000 ? `${Math.round(o / 10) / 100} kΩ` : `${Math.round(o)} Ω`);

// ---------- The board as kicad-happy read it ----------

interface Comp { ref: string; type: string; value: string; mpn: string; footprint: string; dnp: boolean; lib_id: string }

function components(sch: J): Map<string, Comp> {
  const m = new Map<string, Comp>();
  for (const c of arr(sch.components)) {
    const ref = str(c.reference);
    if (!ref || ref.startsWith('#')) continue;
    if (!m.has(ref)) m.set(ref, { ref, type: str(c.type) ?? 'other', value: str(c.value) ?? '', mpn: str(c.mpn) ?? '', footprint: str(c.footprint) ?? '', dnp: c.dnp === true, lib_id: str(c.lib_id) ?? '' });
  }
  return m;
}

interface Pin { component: string; pin_name: string; pin_number: string; pin_type: string }

function netPins(sch: J): Map<string, Pin[]> {
  const m = new Map<string, Pin[]>();
  for (const [name, n] of Object.entries(obj(sch.nets))) {
    m.set(name, arr(obj(n).pins).map((p) => ({ component: str(p.component) ?? '', pin_name: str(p.pin_name) ?? '', pin_number: str(p.pin_number) ?? '', pin_type: str(p.pin_type) ?? '' })).filter((p) => p.component && !p.component.startsWith('#')));
  }
  return m;
}

/** Test points and connectors on a net: from the schematic, plus test points drawn only on the board. */
function probesOn(net: string, pins: Map<string, Pin[]>, comps: Map<string, Comp>, boardTps: Map<string, { ref: string; nets: string[] }>): Probe[] {
  const out: Probe[] = [];
  const seen = new Set<string>();
  for (const p of pins.get(net) ?? []) {
    const c = comps.get(p.component);
    if (!c || seen.has(c.ref)) continue;
    const kind = c.type === 'test_point' ? 'test_point' : c.type === 'connector' ? 'connector' : null;
    if (!kind) continue;
    seen.add(c.ref);
    out.push({ ref: c.ref, kind, pin: kind === 'connector' ? p.pin_number || null : null, dnp: c.dnp });
  }
  for (const tp of boardTps.values()) if (!seen.has(tp.ref) && tp.nets.includes(net)) { seen.add(tp.ref); out.push({ ref: tp.ref, kind: 'test_point', pin: null, dnp: false }); }
  // Test points first, then connectors; mounted parts before parts not mounted (DNP).
  return out.sort((a, b) => Number(a.dnp) - Number(b.dnp) || (a.kind === b.kind ? a.ref.localeCompare(b.ref, 'en', { numeric: true }) : a.kind === 'test_point' ? -1 : 1));
}

function boardTestPoints(pcb: J | null): Map<string, { ref: string; nets: string[] }> {
  const m = new Map<string, { ref: string; nets: string[] }>();
  for (const f of arr(pcb?.footprints)) {
    const ref = str(f.reference);
    const lib = `${str(f.library) ?? ''} ${str(f.footprint) ?? ''}`;
    if (!ref || !(f.board_only === true) || !(/^TP\d/i.test(ref) || /TestPoint/i.test(lib))) continue;
    m.set(ref, { ref, nets: (Array.isArray(f.connected_nets) ? f.connected_nets : []).filter((x): x is string => typeof x === 'string') });
  }
  return m;
}

// ---------- Rails ----------

interface Reg { ref: string; value: string; topology: string | null; input: string | null; output: string | null; fb: string | null; vout: number | null; vrefSource: string | null; vref: number | null; divider: J | null; internal: boolean }

function regulators(sch: J): Reg[] {
  const out: Reg[] = [];
  const seen = new Set<string>();
  for (const f of arr(sch.findings)) {
    if (f.rule_id !== 'PR-DET') continue;
    const ref = str(f.ref) ?? str(f.component);
    if (!ref || seen.has(ref)) continue;
    seen.add(ref);
    const topology = str(f.topology);
    out.push({
      ref, value: str(f.value) ?? '', topology,
      input: str(f.input_rail), output: str(f.output_rail), fb: str(f.fb_net),
      vout: num(f.estimated_vout), vrefSource: str(f.vref_source), vref: num(f.assumed_vref),
      divider: f.feedback_divider && typeof f.feedback_divider === 'object' ? (f.feedback_divider as J) : null,
      internal: topology === 'ic_with_internal_regulator',
    });
  }
  return out;
}

function dividerText(d: J | null, lang: 'fr' | 'en' = 'fr'): string {
  if (!d) return lang === 'fr' ? 'pont de contre-réaction' : 'feedback divider';
  const t = obj(d.r_top), b = obj(d.r_bottom);
  return `${lang === 'fr' ? 'pont' : 'divider'} ${str(t.ref) ?? '?'} = ${str(t.value) ?? '?'} / ${str(b.ref) ?? '?'} = ${str(b.value) ?? '?'}`;
}

/** Expected voltage of a regulator's output and where it comes from (see the order in the header). */
function expectedOf(r: Reg, comps: Map<string, Comp>, rail: string): Pick<RailCheck, 'expected_v' | 'provenance' | 'level' | 'how' | 'how_en'> & { conflict: string | null; conflict_en?: string | null } {
  const c = comps.get(r.ref);
  const ref = voltageFromReference(r.value, c?.mpn, c?.lib_id);
  const nameV = voltageFromName(rail);
  const agree = (a: number, b: number) => Math.abs(a - b) / b <= 0.02;
  if (r.vout != null && (r.vrefSource === 'lookup' || r.vrefSource === 'fixed_suffix')) {
    const fromKh = r.vrefSource === 'fixed_suffix'
      ? { provenance: 'reference' as const, how: `suffixe de la référence ${r.value} (kicad-happy)`, how_en: `part number suffix of ${r.value} (kicad-happy)` }
      : { provenance: 'calculated' as const, how: `${dividerText(r.divider)}, Vref ${r.vref != null ? fmtV(r.vref) : '?'} (table de kicad-happy)`, how_en: `${dividerText(r.divider, 'en')}, Vref ${r.vref ?? '?'} V (kicad-happy table)` };
    const conflict = ref && !agree(r.vout, ref.volts) ? `kicad-happy donne ${fmtV(r.vout)}, la référence ${r.value} indique ${fmtV(ref.volts)} (${ref.family}).` : null;
    const conflict_en = conflict && ref ? `kicad-happy gives ${enV(r.vout)}, the part number ${r.value} says ${enV(ref.volts)} (${ref.family}).` : null;
    return { expected_v: r.vout, level: 'calculated', ...fromKh, conflict_en, how: fromKh.how + (ref && !conflict ? ` ; confirmé par la référence (${ref.family})` : ''), how_en: fromKh.how_en + (ref && !conflict ? `; confirmed by the part number (${ref.family})` : ''), conflict };
  }
  if (ref) {
    const note = r.vout != null ? ` ; kicad-happy calculait ${fmtV(r.vout)} avec une Vref supposée` : '';
    return { expected_v: ref.volts, provenance: 'reference', level: 'calculated', how: `référence ${r.value} : ${ref.rule} (${ref.source})${note}`, how_en: `part number ${r.value}: ${ref.family}, ${ref.source}${r.vout != null ? `; kicad-happy calculated ${r.vout} V with an assumed Vref` : ''}`, conflict: null };
  }
  if (r.vout != null) {
    return { expected_v: r.vout, provenance: 'calculated', level: 'assumed', how: `${dividerText(r.divider)}, Vref ${r.vref != null ? fmtV(r.vref) : '?'} supposée par kicad-happy (référence absente de sa table)`, how_en: `${dividerText(r.divider, 'en')}, Vref ${r.vref ?? '?'} V assumed by kicad-happy (part not in its table)`, conflict: null };
  }
  if (nameV != null) return { expected_v: nameV, provenance: 'name', level: 'assumed', how: `nom du rail ${displayNet(rail)} ; ni kicad-happy ni la table AtomX ne lisent ${r.value || r.ref}`, how_en: `from the rail name ${displayNet(rail)} only; neither kicad-happy nor the AtomX table reads ${r.value || r.ref}`, conflict: null };
  return { expected_v: null, provenance: null, level: null, how: `à vérifier : ni le calcul, ni la référence ${r.value || r.ref}, ni le nom du rail ne donnent la tension`, how_en: `to check: no calculation, part number (${r.value || r.ref}) or rail name gives the voltage`, conflict: null };
}

// ---------- Build ----------

export interface ChecksInput {
  schematic: J | null;
  pcb: J | null;
  gate: J | null;
  tool: { commit: string | null; ran: boolean; ms: number; errors: string[] };
  /** The DRC of kicad-cli ran on this board (then kicad-happy's routing check is not repeated). */
  drcRan: boolean;
}

const OUT_PIN = /^(V_?OUT|VO|OUT(PUT)?|VREG_?V?OUT|LDO_?OUT|VREGOUT)\d?$/i;
const IN_PIN = /^(V_?IN|IN(PUT)?|VREG_?V?IN|VREG_?IN|LDO_?IN|VDD_?IN)\d?$/i;

export function buildPreOrderChecks(input: ChecksInput): PreOrderChecks {
  const tool = { name: 'kicad-happy' as const, repo: 'https://github.com/aklofas/kicad-happy', commit: input.tool.commit, license: 'MIT' as const, copyright: 'Copyright (c) 2025 Andrew Klofas', ran: input.tool.ran, ms: input.tool.ms, errors: input.tool.errors };
  const findings: CheckFinding[] = [];
  const limits: string[] = [...input.tool.errors];
  const sch = input.schematic;
  if (!sch) {
    if (!limits.length) limits.push('kicad-happy did not read the schematic: pre-order checks not done.');
    return { format: 1, tool, regulators_found: 0, rails: [], i2c: [], sequencing: { issues: [] }, gate: null, programming: [], findings, limits };
  }
  const comps = components(sch);
  const pins = netPins(sch);
  const boardTps = boardTestPoints(input.pcb);
  const railVoltages = obj(sch.rail_voltages);
  const tree = arr(obj(sch.power_sequencing_validation).power_tree);
  const regs = regulators(sch);

  // 1. Rails: one per regulator output, plus the named supplies of the board (inputs, connector rails).
  const rails: RailCheck[] = [];
  const byNet = new Map<string, RailCheck>();
  for (const r of regs) {
    if (!r.output) continue; // no output found (an LED driver, a part kicad-happy is not sure of): nothing to measure
    // A buck whose OUT pin is the switch node (LM2596): the regulated rail is the named net on FB.
    let net = r.output;
    let note = '';
    if (isUnnamed(net) && r.fb && !isUnnamed(r.fb) && r.topology === 'switching' && railVoltages[r.fb] != null) {
      note = ` ; rail lu sur la broche FB (${displayNet(r.fb)}), la sortie de ${r.ref} étant le nœud de commutation`;
      net = r.fb;
    }
    const e = expectedOf(r, comps, net);
    const first = byNet.get(net);
    if (first?.regulator) {
      // Two regulator outputs on one rail: kept on the rail and said, never dropped.
      const a = first.regulator;
      const aDnp = comps.get(a.ref)?.dnp === true;
      const bDnp = comps.get(r.ref)?.dnp === true;
      (first.also_from ??= []).push({ ref: r.ref, value: r.value, input_rail: r.input, expected_v: e.expected_v, dnp: bDnp });
      if (first.expected_v == null && e.expected_v != null) Object.assign(first, { expected_v: e.expected_v, provenance: e.provenance, level: e.level, how: `${e.how} (${r.ref})`, how_en: `${e.how_en} (${r.ref})`, tolerance_pct: e.level === 'assumed' ? TOLERANCE_PCT.assumed : TOLERANCE_PCT.deduced });
      const differ = first.expected_v != null && e.expected_v != null && Math.abs(first.expected_v - e.expected_v) > 0.02 * first.expected_v;
      const fromFr = (ref: string, value: string, input: string | null, dnp: boolean) => `${ref} (${value || '?'}${input ? `, depuis ${displayNet(input)}` : ''}${dnp ? ', non monté' : ''})`;
      const fromEn = (ref: string, value: string, input: string | null, dnp: boolean) => `${ref} (${value || '?'}${input ? `, from ${displayNet(input)}` : ''}${dnp ? ', not mounted' : ''})`;
      findings.push({
        id: `rail-two-regulators:${net}:${r.ref}`, topic: 'rail_voltage', severity: aDnp || bDnp ? 'info' : 'warning', level: 'verified', source: 'kicad-happy',
        title: `${first.name} : deux régulateurs sur le même rail`,
        reason: `${fromFr(a.ref, a.value, a.input_rail, aDnp)} et ${fromFr(r.ref, r.value, r.input, bDnp)} sortent tous deux sur ${first.name}${differ ? ` (tensions attendues ${fmtV(first.expected_v!)} et ${fmtV(e.expected_v!)})` : ''}. ${aDnp || bDnp ? 'L’un n’est pas monté : variante d’assemblage.' : 'Voulu seulement si l’un n’est pas monté ou si les sorties sont isolées (diodes, interrupteur) : à vérifier avant la mise sous tension.'}`,
        en: {
          title: `${railNameEn(first.name)}: two regulators on one rail`,
          reason: `${fromEn(a.ref, a.value, a.input_rail, aDnp)} and ${fromEn(r.ref, r.value, r.input, bDnp)} both output on ${railNameEn(first.name)}${differ ? ` (expected ${enV(first.expected_v!)} and ${enV(e.expected_v!)})` : ''}. ${aDnp || bDnp ? 'One is not mounted: an assembly option.' : 'Intended only if one is not mounted or the outputs are isolated (diodes, switch): check before power-up.'}`,
        },
        refs: [a.ref, r.ref], nets: [net],
      });
      continue;
    }
    if (first) continue;
    const nameV = voltageFromName(net);
    const t = tree.find((x) => x.source === r.ref);
    const rail: RailCheck = {
      net,
      name: isUnnamed(net) ? `réseau sans nom (sortie de ${r.ref})` : displayNet(net),
      regulator: { ref: r.ref, value: r.value, topology: r.topology, input_rail: r.input, internal: r.internal },
      expected_v: e.expected_v,
      tolerance_pct: e.expected_v == null ? null : e.level === 'assumed' ? TOLERANCE_PCT.assumed : TOLERANCE_PCT.deduced,
      provenance: e.provenance,
      level: e.level,
      how: e.how + note + (r.internal ? ' ; puce avec régulateur intégré selon kicad-happy (à vérifier sur sa fiche)' : ''),
      how_en: e.how_en + (note ? `; rail read on the FB pin (${displayNet(net)}), the OUT pin of ${r.ref} being the switch node` : '') + (r.internal ? '; chip with an internal regulator according to kicad-happy (check its datasheet)' : ''),
      name_v: nameV,
      gap_pct: e.expected_v != null && nameV != null && e.provenance !== 'name' ? ((e.expected_v - nameV) / nameV) * 100 : null,
      probes: probesOn(net, pins, comps, boardTps),
      enabled_by: str(t?.enabled_by),
      enable_type: str(t?.enable_type),
      derived_from: null,
      order: 0,
    };
    rails.push(rail);
    byNet.set(net, rail);
    if (e.conflict) findings.push({ id: `rail-conflict:${net}`, topic: 'rail_voltage', severity: 'warning', level: 'calculated', source: 'atomx', title: `${rail.name} : deux sources en désaccord`, reason: `${e.conflict} À vérifier sur la fiche de ${r.ref} avant la mise sous tension.`, en: { title: `${railNameEn(rail.name)}: two sources disagree`, reason: `${e.conflict_en ?? ''} Check the datasheet of ${r.ref} before power-up.` }, refs: [r.ref], nets: [net] });
  }
  // Other supply rails: power symbols of the schematic and regulator inputs (not signals named after their level,
  // such as PCM_CLK_3V3, that kicad-happy also gives a voltage to).
  // A power symbol used as a plain label (a signal net with no power pin) is not a rail.
  const powerPins = (net: string) => arr(obj(obj(sch.nets)[net]).pins).some((p) => !String(p.component ?? '#').startsWith('#') && (p.pin_type === 'power_in' || p.pin_type === 'power_out'));
  const powerNets = new Set(arr(sch.power_symbols).map((p) => str(p.net_name)).filter((x): x is string => !!x && x !== 'PWR_FLAG' && !isGroundNet(x) && powerPins(x)));
  const supplies = new Set<string>([...regs.map((r) => r.input).filter((x): x is string => !!x), ...powerNets]);
  const netsOf = new Map<string, string[]>();
  for (const [net, list] of pins) for (const p of list) netsOf.set(p.component, [...new Set([...(netsOf.get(p.component) ?? []), net])]);
  // A supply fed from a known rail through a ferrite bead, an inductor or a 0 Ω resistor is that rail, filtered.
  const bridgeOf = (net: string): { net: string; via: string } | null => {
    for (const p of pins.get(net) ?? []) {
      const c = comps.get(p.component);
      if (!c || c.dnp) continue;
      const passes = c.type === 'ferrite_bead' || c.type === 'inductor' || (c.type === 'resistor' && parseOhms(c.value) === 0) || c.type === 'jumper';
      const nets = netsOf.get(c.ref) ?? [];
      if (!passes || nets.length !== 2) continue;
      const other = nets.find((n) => n !== net)!;
      if (byNet.has(other)) return { net: other, via: c.ref };
    }
    return null;
  };
  const pending = [...supplies].filter((net) => !byNet.has(net) && !isGroundNet(net) && !isUnnamed(net) && num(railVoltages[net]) !== 0);
  for (let changed = true; changed;) {
    changed = false;
    for (const net of pending) {
      if (byNet.has(net)) continue;
      const from = bridgeOf(net);
      if (!from) continue;
      const parent = byNet.get(from.net)!;
      const viaC = comps.get(from.via);
      const rail: RailCheck = {
        ...parent, net, name: displayNet(net), regulator: parent.regulator, name_v: voltageFromName(net),
        how: `${parent.how} ; relié à ${parent.name} par ${from.via} (${viaC?.type === 'ferrite_bead' ? 'ferrite' : viaC?.type === 'inductor' ? 'inductance' : viaC?.type === 'jumper' ? 'cavalier' : 'résistance de 0 Ω'})`,
        how_en: `fed from ${railNameEn(parent.name)} through ${from.via} (${viaC?.type === 'ferrite_bead' ? 'ferrite bead' : viaC?.type === 'inductor' ? 'inductor' : viaC?.type === 'jumper' ? 'jumper' : '0 Ω resistor'}): ${parent.how_en}`,
        gap_pct: parent.expected_v != null && voltageFromName(net) != null && parent.provenance !== 'name' ? ((parent.expected_v - voltageFromName(net)!) / voltageFromName(net)!) * 100 : null,
        probes: probesOn(net, pins, comps, boardTps), derived_from: from, enabled_by: null, enable_type: null,
      };
      rails.push(rail);
      byNet.set(net, rail);
      changed = true;
    }
  }
  for (const net of pending) {
    if (byNet.has(net)) continue;
    const kv = num(railVoltages[net]);
    const nameV = voltageFromName(net);
    // A chip output pin on the rail (named OUT, VOUT, VREG_VOUT…; a power_out type alone is not enough: battery pads have it): a regulator kicad-happy did not recognise
    // (RT9013 on siderakb/rp-micro) or a regulator inside a chip (RP2040 VREG_VOUT).
    const out = (pins.get(net) ?? []).find((p) => {
      const c = comps.get(p.component);
      return !!c && !c.dnp && c.type === 'ic' && !!c.value && OUT_PIN.test(p.pin_name);
    });
    const outC = out ? comps.get(out.component)! : null;
    const fromRef = outC ? voltageFromReference(outC.value, outC.mpn) : null;
    const v = fromRef ? fromRef.volts : nameV ?? kv;
    const inNet = out ? [...pins.entries()].find(([n, ps]) => n !== net && !isGroundNet(n) && ps.some((p) => p.component === out.component && IN_PIN.test(p.pin_name)))?.[0] ?? null : null;
    const made = out && outC
      ? /VREG/i.test(out.pin_name)
        ? { fr: ` ; produit par le régulateur intégré de ${outC.ref} (${outC.value || '?'}), broche ${out.pin_name}`, en: `; made by the regulator inside ${outC.ref} (${outC.value || '?'}), pin ${out.pin_name}` }
        : { fr: ` ; produit sur la carte par ${outC.ref} (${outC.value || '?'}), broche ${out.pin_name}, que kicad-happy ne reconnaît pas comme régulateur`, en: `; made on the board by ${outC.ref} (${outC.value || '?'}), pin ${out.pin_name}, which kicad-happy does not recognise as a regulator` }
      : { fr: ' ; ni kicad-happy ni une broche de sortie de puce ne le produisent sur la carte (alimentation extérieure ou rail d’entrée)', en: '; neither kicad-happy nor a chip output pin makes it on the board (external supply or input rail)' };
    const rail: RailCheck = {
      net, name: displayNet(net),
      regulator: out && outC ? { ref: outC.ref, value: outC.value, topology: 'unrecognised', input_rail: inNet, internal: /VREG/i.test(out.pin_name) } : null,
      expected_v: v,
      tolerance_pct: v == null ? null : fromRef ? TOLERANCE_PCT.deduced : TOLERANCE_PCT.assumed,
      provenance: v == null ? null : fromRef ? 'reference' : 'name',
      level: v == null ? null : fromRef ? 'calculated' : 'assumed',
      how: fromRef ? `référence ${outC!.value} : ${fromRef.rule} (${fromRef.source})${made.fr}` : v == null ? `à vérifier : son nom ne donne pas de tension${made.fr}` : `nom du rail ${displayNet(net)}${made.fr}`,
      how_en: fromRef ? `part number ${outC!.value}: ${fromRef.family}, ${fromRef.source}${made.en}` : v == null ? `to check: its name gives no voltage${made.en}` : `from the rail name ${displayNet(net)}${made.en}`,
      name_v: nameV, gap_pct: fromRef && nameV != null ? Math.round(Math.abs(fromRef.volts - nameV) / nameV * 1000) / 10 : null,
      probes: probesOn(net, pins, comps, boardTps),
      enabled_by: null, enable_type: null, derived_from: null, order: 0,
    };
    rails.push(rail);
    byNet.set(net, rail);
  }

  // 2. Power-up order: a regulator's rail comes after its input and after the rail that enables it.
  const issues: PreOrderChecks['sequencing']['issues'] = [];
  const outputOf = new Map(regs.filter((r) => r.output).map((r) => [r.ref, byNet.has(r.output!) ? r.output! : r.fb ?? r.output!]));
  const deps = new Map<string, string[]>();
  for (const rail of rails) {
    if (!rail.regulator || rail.derived_from) continue;
    const d: string[] = [];
    if (rail.regulator.input_rail && byNet.has(rail.regulator.input_rail)) d.push(rail.regulator.input_rail);
    if (rail.enable_type === 'tied_to_rail' && rail.enabled_by && byNet.has(rail.enabled_by)) d.push(rail.enabled_by);
    if (rail.enable_type === 'pg_daisy_chain' && rail.enabled_by && outputOf.has(rail.enabled_by)) d.push(outputOf.get(rail.enabled_by)!);
    deps.set(rail.net, d.filter((x) => x !== rail.net));
  }
  const memo = new Map<string, number>();
  const visiting = new Set<string>();
  const orderOf = (net: string): number => {
    if (memo.has(net)) return memo.get(net)!;
    if (visiting.has(net)) {
      issues.push({ type: 'cycle', ref: byNet.get(net)?.regulator?.ref ?? null, rail: net, text: `${displayNet(net)} dépend de lui-même (entrée ou validation reliée en boucle) : l’ordre de mise sous tension ne peut pas être déduit.`, text_en: `${displayNet(net)} depends on itself (input or enable connected in a loop): the power-up order cannot be deduced.` });
      return 0;
    }
    visiting.add(net);
    const d = deps.get(net) ?? [];
    const r = byNet.get(net);
    const o = r?.derived_from ? orderOf(r.derived_from.net) : r?.regulator ? 1 + Math.max(0, ...d.map(orderOf)) : 0;
    visiting.delete(net);
    memo.set(net, o);
    return o;
  };
  for (const rail of rails) rail.order = orderOf(rail.net);
  rails.sort((a, b) => a.order - b.order || (a.regulator ? 1 : 0) - (b.regulator ? 1 : 0) || a.name.localeCompare(b.name, 'en', { numeric: true }));

  for (const i of arr(obj(sch.power_sequencing_validation).issues)) {
    const type = str(i.type) ?? 'issue';
    const ref = str(i.ref);
    const rail = str(i.rail) ?? str(i.monitored_rail);
    const text = type === 'floating_enable'
      ? `La broche de validation de ${ref} (réseau ${displayNet(str(i.en_net) ?? '?')}) n’est reliée à rien d’autre : ${rail ? displayNet(rail) : 'son rail'} peut ne jamais s’allumer, ou s’allumer au hasard.`
      : type === 'supervisor_threshold_above_nominal'
        ? `Le seuil du superviseur ${ref} est au-dessus de la tension nominale de ${rail ? displayNet(rail) : 'son rail'} : la carte resterait en remise à zéro.`
        : `kicad-happy signale « ${type} » sur ${ref ?? 'un régulateur'}.`;
    const text_en = type === 'floating_enable'
      ? `The enable pin of ${ref} (net ${displayNet(str(i.en_net) ?? '?')}) is connected to nothing else: ${rail ? displayNet(rail) : 'its rail'} may never turn on, or turn on at random.`
      : type === 'supervisor_threshold_above_nominal'
        ? `The threshold of supervisor ${ref} is above the nominal voltage of ${rail ? displayNet(rail) : 'its rail'}: the board would stay in reset.`
        : `kicad-happy reports "${type}" on ${ref ?? 'a regulator'}.`;
    issues.push({ type, ref, rail, text, text_en });
  }
  for (const i of issues) {
    findings.push({ id: `sequencing:${i.type}:${i.ref ?? i.rail ?? ''}`, topic: 'sequencing', severity: 'warning', level: 'verified', source: i.type === 'cycle' ? 'atomx' : 'kicad-happy', title: 'Ordre de mise sous tension incohérent', reason: i.text, en: { title: 'Inconsistent power-up order', reason: i.text_en }, refs: i.ref ? [i.ref] : [], nets: i.rail ? [i.rail] : [] });
  }

  // 3. Rail findings: gap between the deduced voltage and the name; rails without a measuring point.
  for (const rail of rails) {
    if (rail.gap_pct != null && Math.abs(rail.gap_pct) >= GAP_PCT.show && !rail.derived_from) {
      const check = Math.abs(rail.gap_pct) >= GAP_PCT.check;
      findings.push({
        id: `rail-gap:${rail.net}`, topic: 'rail_voltage', severity: check ? 'warning' : 'info', level: rail.level!, source: rail.provenance === 'reference' && !rail.how.includes('kicad-happy') ? 'atomx' : 'kicad-happy',
        title: `${rail.name} attendu à ${fmtV(rail.expected_v!)} (${fmtPct(rail.gap_pct)} par rapport à son nom)`,
        reason: `${rail.how}. Ce n’est pas forcément une erreur : c’est la valeur à attendre au multimètre${check ? ' ; l’écart dépasse 5 %, à vérifier sur la fiche avant de brancher les charges' : ''}.`,
        en: {
          title: `${railNameEn(rail.name)} expected at ${enV(rail.expected_v!)} (${enPct(rail.gap_pct)} from its name)`,
          reason: `${rail.how_en}. Not necessarily an error: it is the value to expect on the multimeter${check ? '; the gap is above 5 %, check the datasheet before connecting loads' : ''}.`,
        },
        refs: rail.regulator ? [rail.regulator.ref] : [], nets: [rail.net],
      });
    }
    if (rail.level === 'assumed' && rail.provenance === 'name' && rail.regulator && !rail.derived_from) {
      findings.push({ id: `rail-assumed:${rail.net}`, topic: 'rail_voltage', severity: 'info', level: 'assumed', source: 'atomx', title: `${rail.name} : tension supposée d’après son nom`, reason: `${rail.how}. La valeur ${fmtV(rail.expected_v!)} n’est pas déduite du circuit : à confirmer sur la fiche de ${rail.regulator.ref}.`, en: { title: `${railNameEn(rail.name)}: voltage assumed from its name`, reason: `${rail.how_en}. The value ${enV(rail.expected_v!)} is not deduced from the circuit: confirm it in the datasheet of ${rail.regulator.ref}.` }, refs: [rail.regulator.ref], nets: [rail.net] });
    }
    if (!rail.probes.length) {
      findings.push({
        id: `rail-access:${rail.net}`, topic: 'rail_access', severity: rail.derived_from || rail.regulator?.internal ? 'info' : 'warning', level: 'verified', source: 'atomx',
        title: `${rail.name} : aucun point de mesure`,
        reason: `Le rail n’arrive sur aucun point de test ni connecteur (lu dans la netlist${input.pcb ? ' et sur la carte' : ''}) : à la mise sous tension, il faudra piquer une pastille de composant. Un point de test est conseillé avant la commande.`,
        en: { title: `${railNameEn(rail.name)}: no measuring point`, reason: `The rail reaches no test point or connector (read in the netlist${input.pcb ? ' and on the board' : ''}): at power-up it must be probed on a component pad. A test point is worth adding before ordering.` },
        refs: rail.regulator ? [rail.regulator.ref] : [], nets: [rail.net],
      });
    } else if (rail.probes.every((p) => p.dnp)) {
      findings.push({ id: `rail-access-dnp:${rail.net}`, topic: 'rail_access', severity: 'info', level: 'verified', source: 'atomx', title: `${rail.name} : mesurable seulement sur un connecteur non monté`, reason: `Seuls ${rail.probes.map((p) => p.ref).join(', ')} (non montés) touchent ce rail : la mesure se fera sur leurs pastilles.`, en: { title: `${railNameEn(rail.name)}: measurable only on a connector that is not mounted`, reason: `Only ${rail.probes.map((p) => p.ref).join(', ')} (not mounted) reach this rail: measure on their pads.` }, refs: rail.probes.map((p) => p.ref), nets: [rail.net] });
    }
  }

  // 4. I²C buses: lines named SDA/SCL with at least one chip (kicad-happy), paired by name.
  const i2c = i2cBuses(sch, comps, pins, railVoltages, findings);

  // 5. kicad-happy's fab release gate, without what the page already does.
  let gate: PreOrderChecks['gate'] = null;
  if (input.gate) {
    const DROP: Record<string, string> = {
      bom: 'la nomenclature en couleurs de la page le fait déjà',
      gerbers: 'les fichiers de fabrication sont produits et comptés par la page',
      thermal: 'analyse thermique non lancée',
      emc: 'analyse CEM non lancée',
    };
    const checks: GateCheck[] = arr(input.gate.checks).map((c) => {
      const category = str(c.category) ?? '';
      const id = str(c.check_id) ?? '';
      const status = (['pass', 'warn', 'fail', 'skip'].includes(String(c.status)) ? c.status : 'skip') as GateCheck['status'];
      const dropped = DROP[category] ?? (category === 'routing' && input.drcRan ? 'la DRC de KiCad compte déjà les connexions manquantes' : null);
      return { category, id, status, message: str(c.message) ?? '', kept: !dropped && status !== 'skip', note: dropped ?? (status === 'skip' ? 'non lancé par kicad-happy' : null) };
    });
    gate = { status: str(input.gate.overall_status), checks };
    for (const c of checks) {
      if (!c.kept || c.status === 'pass') continue;
      const raw = arr(input.gate.checks).find((x) => x.check_id === c.id);
      findings.push({ id: `gate:${c.category}:${c.id}`, topic: 'fab_gate', severity: c.status === 'fail' ? 'warning' : 'info', level: 'verified', source: 'kicad-happy', title: GATE_LABELS[c.id] ?? `${c.category} : ${c.id}`, reason: gateReason(c.id, c.message, obj(raw?.details)), en: { title: GATE_LABELS_EN[c.id] ?? `${c.category}: ${c.id} (kicad-happy)`, reason: gateReasonEn(c.id, c.message, obj(raw?.details)) }, refs: [], nets: [] });
    }
  }

  // 6. Programming and debug connectors kicad-happy recognised (no procedure is made up).
  const programming: ProgrammingPort[] = arr(obj(sch.test_coverage).debug_connectors).map((d) => ({
    ref: str(d.ref) ?? '?', value: str(d.value) ?? '', interface: str(d.interface) ?? 'inconnue',
    nets: [...new Set((Array.isArray(d.connected_nets) ? d.connected_nets : []).filter((x): x is string => typeof x === 'string' && !isUnnamed(x)).map(displayNet))],
  }));

  const assumed = rails.filter((r) => r.regulator && r.provenance === 'name').length;
  if (assumed) limits.push(`${assumed} rail voltage${assumed > 1 ? 's' : ''} only assumed from the rail name: neither kicad-happy nor the AtomX table reads the part number.`);
  limits.push('No board measured: the voltages are deduced from the files (calculation, part number or name), not read on a real board.');
  limits.push('Delays between rails and currents are not deduced.');

  const order = { error: 0, warning: 1, info: 2 } as const;
  findings.sort((a, b) => order[a.severity] - order[b.severity]);
  return { format: 1, tool, regulators_found: regs.length, rails, i2c, sequencing: { issues }, gate, programming, findings, limits };
}

const DFM_PARAMS: Record<string, string> = {
  annular_ring: 'couronne des pastilles', annular_ring_via: 'couronne des vias', track_spacing: 'isolement entre pistes', track_width: 'largeur de piste',
  drill_size: 'diamètre de perçage', via_drill: 'perçage des vias', via_diameter: 'diamètre des vias', board_thickness: 'épaisseur',
};
const mm = (v: unknown) => (typeof v === 'number' ? `${String(Math.round(v * 1000) / 1000).replace('.', ',')} mm` : '?');

/** kicad-happy's gate message, the original French text with its figures (`en` has the English one); its own words follow in brackets. */
function gateReason(id: string, message: string, d: J): string {
  const tail = ` (kicad-happy : « ${message} »)`;
  if (id === 'component_count' && num(d.schematic_placeable) != null) return `Schéma : ${d.schematic_placeable} composants à placer ; carte : ${d.pcb_footprints} empreintes (écart ${d.difference}). La carte n’est peut-être pas à jour du schéma, ou des pièces n’existent que d’un côté (logos, trous, pièces non montées) : à vérifier avant d’envoyer les fichiers.${tail}`;
  if (id === 'net_count' && num(d.schematic_nets) != null) return `Schéma : ${d.schematic_nets} réseaux ; carte : ${d.pcb_nets}. L’écart peut venir de réseaux à une seule broche ; sinon la carte n’est pas à jour du schéma (mise à jour du PCB depuis le schéma).${tail}`;
  if (id === 'fab_capability') {
    const v = arr(d.violations).filter((x) => DFM_PARAMS[String(x.parameter)] && num(x.actual_mm) != null);
    if (v.length) return `Au-delà des capacités standard : ${v.map((x) => `${DFM_PARAMS[String(x.parameter)]} ${mm(x.actual_mm)}${num(x.limit_mm) != null ? ` (standard : ${mm(x.limit_mm)} au moins)` : ''}`).join(' ; ')}. Possible chez beaucoup d’usines en option « fine », souvent plus cher : à confirmer avec l’usine.${tail}`;
  }
  if (id === 'revision_marking') return `Aucun texte de révision (« Rev A », « v1.0 »…) trouvé sur la sérigraphie : il aide à distinguer les lots à la réception et à la mise sous tension.${tail}`;
  if (id === 'board_name') return `Aucun nom de carte trouvé sur la sérigraphie.${tail}`;
  return message;
}

const DFM_PARAMS_EN: Record<string, string> = {
  annular_ring: 'pad annular ring', annular_ring_via: 'via annular ring', track_spacing: 'track spacing', track_width: 'track width',
  drill_size: 'drill diameter', via_drill: 'via drill', via_diameter: 'via diameter', board_thickness: 'thickness',
};
const mmEn = (v: unknown) => (typeof v === 'number' ? `${Math.round(v * 1000) / 1000} mm` : '?');

/** kicad-happy's gate message with its figures, in English; its own words follow in brackets. */
function gateReasonEn(id: string, message: string, d: J): string {
  const tail = ` (kicad-happy: "${message}")`;
  if (id === 'component_count' && num(d.schematic_placeable) != null) return `Schematic: ${d.schematic_placeable} components to place; board: ${d.pcb_footprints} footprints (difference ${d.difference}). The board may not be updated from the schematic, or some parts exist on one side only (logos, holes, parts not mounted): worth checking before sending the files.${tail}`;
  if (id === 'net_count' && num(d.schematic_nets) != null) return `Schematic: ${d.schematic_nets} nets; board: ${d.pcb_nets}. The difference may come from single-pin nets; otherwise the board is not updated from the schematic.${tail}`;
  if (id === 'fab_capability') {
    const v = arr(d.violations).filter((x) => DFM_PARAMS_EN[String(x.parameter)] && num(x.actual_mm) != null);
    if (v.length) return `Beyond standard capabilities: ${v.map((x) => `${DFM_PARAMS_EN[String(x.parameter)]} ${mmEn(x.actual_mm)}${num(x.limit_mm) != null ? ` (standard: ${mmEn(x.limit_mm)} or more)` : ''}`).join('; ')}. Many factories offer it as an "advanced" option, often at a higher price: confirm with the factory.${tail}`;
  }
  if (id === 'revision_marking') return `No revision text ("Rev A", "v1.0"…) found on the silkscreen: it helps tell batches apart at reception and bring-up.${tail}`;
  if (id === 'board_name') return `No board name found on the silkscreen.${tail}`;
  return message;
}

const GATE_LABELS_EN: Record<string, string> = {
  routing_completeness: 'Routing incomplete (kicad-happy)',
  fab_capability: 'Beyond standard factory capabilities (kicad-happy)',
  revision_marking: 'No revision written on the board',
  board_name: 'No board name on the silkscreen',
  component_count: 'Component count differs between schematic and board',
  net_count: 'Net count differs between schematic and board',
};

const GATE_LABELS: Record<string, string> = {
  routing_completeness: 'Routage incomplet (kicad-happy)',
  fab_capability: 'Hors des capacités standard des usines (kicad-happy)',
  revision_marking: 'Pas de révision écrite sur la carte',
  board_name: 'Pas de nom de carte sur la sérigraphie',
  component_count: 'Nombre de composants différent entre schéma et carte',
  net_count: 'Nombre de réseaux différent entre schéma et carte',
};

// ---------- I²C ----------

/** I²C rule (NXP UM10204): low level 0,4 V at 3 mA at most, so Rp ≥ (V − 0,4) / 3 mA. */
function minPullup(v: number): number {
  return (v - 0.4) / 0.003;
}
/** Above 10 kΩ the rise time exceeds 1 µs (100 kHz limit) from about 120 pF of bus (tr = 0,8473 × Rp × Cb). */
export const WEAK_PULLUP_OHMS = 10_000;

function i2cBuses(sch: J, comps: Map<string, Comp>, pins: Map<string, Pin[]>, railVoltages: J, findings: CheckFinding[]): I2cBusCheck[] {
  const analysis = new Map(arr(obj(obj(sch.design_analysis).bus_analysis).i2c).map((b) => [str(b.net) ?? '', b]));
  const controllers = new Set(arr(obj(obj(sch.design_analysis).bus_analysis).i2c).map((b) => str(b.controller)).filter((x): x is string => !!x));
  const khMissing = new Set(arr(sch.findings).filter((f) => f.rule_id === 'PR-001').flatMap((f) => (Array.isArray(f.nets) ? f.nets : [])).filter((x): x is string => typeof x === 'string'));
  // Power nets: power symbols (not ground) and rails kicad-happy gives a voltage above 0.
  const power = new Set<string>([
    ...arr(sch.power_symbols).map((p) => str(p.net_name)).filter((x): x is string => !!x && !isGroundNet(x) && x !== 'PWR_FLAG'),
    ...Object.entries(railVoltages).filter(([, v]) => typeof v === 'number' && v > 0).map(([k]) => k),
  ]);
  const netsOf = new Map<string, string[]>();
  for (const [net, list] of pins) for (const p of list) netsOf.set(p.component, [...(netsOf.get(p.component) ?? []), net]);
  // Lines: nets named like an I²C line (the rule of kicad-happy: SDA but not SDAT; SCL but not SCLK/SCK; no SPI),
  // with at least one chip or connector on them. Paired by name (I2C_SDA with I2C_SCL).
  const lineOf = (net: string): 'SDA' | 'SCL' | null => {
    const n = displayNet(net).toUpperCase();
    if (/SPI|MOSI|MISO/.test(n) || isGroundNet(net) || power.has(net)) return null;
    if (/(^|[^A-Z])SDA($|[^A-Z])/.test(n) || /I2C.*SDA/.test(n)) return 'SDA';
    if (/SCLK|SCK/.test(n)) return null;
    if (/(^|[^A-Z])SCL($|[^A-Z])/.test(n) || /I2C.*SCL/.test(n)) return 'SCL';
    return null;
  };
  const key = (net: string) => net.toUpperCase().replace(/SDA|SCL/g, 'X');
  const buses = new Map<string, { sda: string | null; scl: string | null }>();
  for (const [net, list] of pins) {
    const line = lineOf(net);
    if (!line || !list.some((p) => ['ic', 'connector'].includes(comps.get(p.component)?.type ?? ''))) continue;
    const b = buses.get(key(net)) ?? { sda: null, scl: null };
    if (line === 'SDA') b.sda = net; else b.scl = net;
    buses.set(key(net), b);
  }
  // One SDA and one SCL left alone whose names do not pair (A4(SDA) and A5(SCL) on an Arduino shield): one bus.
  const loneSda = [...buses].filter(([, b]) => b.sda && !b.scl);
  const loneScl = [...buses].filter(([, b]) => b.scl && !b.sda);
  if (loneSda.length === 1 && loneScl.length === 1) {
    loneSda[0][1].scl = loneScl[0][1].scl;
    buses.delete(loneScl[0][0]);
  }
  const out: I2cBusCheck[] = [];
  for (const [k, b] of buses) {
    const { sda, scl } = b;
    const name = sda && scl ? `${displayNet(sda)} / ${displayNet(scl)}` : displayNet(sda ?? scl ?? k);
    const on = (n: string | null) => (n ? pins.get(n) ?? [] : []);
    const refs = [...new Set([...on(sda), ...on(scl)].map((p) => p.component).filter((r) => comps.get(r)?.type === 'ic'))].sort((x, y) => x.localeCompare(y, 'en', { numeric: true }));
    const onConnector = [...on(sda), ...on(scl)].some((p) => comps.get(p.component)?.type === 'connector');
    const pullups: I2cPullup[] = [];
    for (const [line, net] of [['SDA', sda], ['SCL', scl]] as const) {
      if (!net) continue;
      const resistors = [...new Set(on(net).map((p) => p.component).filter((r) => comps.get(r)?.type === 'resistor'))];
      const other = (r: string) => (netsOf.get(r) ?? []).find((n) => n !== net) ?? null;
      const ups = resistors.filter((r) => { const o = other(r); return !!o && power.has(o); });
      const downs = resistors.filter((r) => { const o = other(r); return !!o && isGroundNet(o); });
      const fromKh = arr(analysis.get(net)?.pull_ups);
      const ohmsOf = (r: string) => num(fromKh.find((p) => p.ref === r)?.ohms) ?? parseOhms(comps.get(r)?.value ?? '');
      const values = ups.map(ohmsOf);
      const ohms = ups.length && values.every((x): x is number => x != null && x > 0) ? 1 / (values as number[]).reduce((sum, x) => sum + 1 / x, 0) : null;
      const rail = ups.length ? other(ups[0]) : null;
      pullups.push({ line, net, refs: ups, ohms, rail, pulldowns: downs });
      const where = `${line} (${displayNet(net)})`;
      if (downs.length && !ups.length) {
        findings.push({ id: `i2c-pullup-ground:${net}`, topic: 'i2c', severity: 'warning', level: 'verified', source: 'atomx', title: `Bus I²C : ${where} tiré vers la masse`, reason: `${downs.join(', ')} relie ${where} à ${displayNet(other(downs[0])!)} : c’est un tirage vers le bas, pas vers l’alimentation (kicad-happy le compte comme un tirage). Sans tirage vers le haut, le bus reste à 0.`, en: { title: `I²C bus: ${where} pulled to ground`, reason: `${downs.join(', ')} connects ${where} to ${displayNet(other(downs[0])!)}: a pull-down, not a pull-up to the supply (kicad-happy counts it as a pull-up). Without a pull-up the bus stays low.` }, refs: downs, nets: [net] });
      } else if (!ups.length) {
        findings.push({ id: `i2c-pullup-missing:${net}`, topic: 'i2c', severity: onConnector ? 'info' : 'warning', level: 'verified', source: khMissing.has(net) ? 'kicad-happy' : 'atomx', title: `Bus I²C : pas de résistance de tirage sur ${where}`, reason: `Aucune résistance ne relie ${where} à une alimentation dans le schéma${onConnector ? ' ; le bus sort sur un connecteur, les tirages peuvent être sur l’autre carte ou le module : à confirmer' : ' ; sans tirage, le bus ne monte pas (les tirages internes d’un microcontrôleur sont en général trop faibles)'}.`, en: { title: `I²C bus: no pull-up resistor on ${where}`, reason: `No resistor connects ${where} to a supply in the schematic${onConnector ? '; the bus goes to a connector, so the pull-ups may be on the other board or module: to confirm' : '; without a pull-up the bus does not rise (the internal pull-ups of a microcontroller are usually too weak)'}.` }, refs, nets: [net] });
      } else if (ohms != null) {
        const v = rail ? (num(railVoltages[rail]) ?? voltageFromName(rail)) : null;
        if (ohms > WEAK_PULLUP_OHMS) {
          findings.push({ id: `i2c-pullup-weak:${net}`, topic: 'i2c', severity: 'warning', level: 'calculated', source: 'atomx', title: `Bus I²C : tirage faible sur ${where} (${fmtOhms(ohms)})`, reason: `Au-dessus de 10 kΩ, le front monte en plus de 1 µs (limite à 100 kHz) dès environ 120 pF de bus (règle AtomX d’après la norme I²C NXP UM10204 : tr = 0,8473 × Rp × Cb). À 400 kHz, viser 2,2 à 4,7 kΩ.`, en: { title: `I²C bus: weak pull-up on ${where} (${enOhms(ohms)})`, reason: 'Above 10 kΩ the rise time exceeds 1 µs (the 100 kHz limit) from about 120 pF of bus (AtomX rule from the NXP UM10204 I²C specification: tr = 0.8473 × Rp × Cb). At 400 kHz, 2.2 to 4.7 kΩ is usual.' }, refs: ups, nets: [net] });
        } else if (v != null && v > 0 && ohms < minPullup(v)) {
          findings.push({ id: `i2c-pullup-strong:${net}`, topic: 'i2c', severity: 'warning', level: 'calculated', source: 'atomx', title: `Bus I²C : tirage trop fort sur ${where} (${fmtOhms(ohms)})`, reason: `À ${fmtV(v)}, un tirage sous ${fmtOhms(minPullup(v))} demande plus de 3 mA pour tenir 0,4 V au niveau bas (norme I²C NXP UM10204).`, en: { title: `I²C bus: pull-up too strong on ${where} (${enOhms(ohms)})`, reason: `At ${enV(v)}, a pull-up below ${enOhms(minPullup(v))} needs more than 3 mA to hold 0.4 V at the low level (NXP UM10204 I²C specification).` }, refs: ups, nets: [net] });
        }
      }
    }
    // Addresses: from the AtomX table, with the address pins read in the netlist.
    const devices: I2cDevice[] = refs.map((ref) => {
      const c = comps.get(ref);
      if (controllers.has(ref)) return { ref, value: c?.value ?? '', role: 'controller' as const, address: null, occupies: [], note: 'contrôleur du bus', note_en: 'bus controller', level: null };
      const a = i2cAddressOf(c?.value ?? '', c?.mpn ?? '', (pin) => pinLevel(ref, pin, pins, railVoltages, sda, scl));
      return a
        ? { ref, value: c?.value ?? '', role: 'target' as const, address: a.address, occupies: a.occupies, note: a.note, note_en: a.note_en, level: a.address ? ('calculated' as const) : null }
        : { ref, value: c?.value ?? '', role: 'target' as const, address: null, occupies: [], note: 'absente de la table AtomX : à lire sur la fiche', note_en: 'not in the AtomX table: read it in the datasheet', level: null };
    });
    const byAddr = new Map<string, string[]>();
    for (const d of devices) for (const a of d.occupies) byAddr.set(a, [...(byAddr.get(a) ?? []), d.ref]);
    for (const [addr, group] of byAddr) {
      if (group.length < 2) continue;
      findings.push({ id: `i2c-conflict:${k}:${addr}`, topic: 'i2c', severity: 'error', level: 'calculated', source: 'atomx', title: `Bus I²C : conflit d’adresse ${addr}`, reason: `${group.join(', ')} répondent à la même adresse ${addr} sur ${displayNet(sda ?? '')}/${displayNet(scl ?? '')} (table AtomX et broches d’adresse lues dans la netlist).`, en: { title: `I²C bus: address conflict ${addr}`, reason: `${group.join(', ')} answer on the same address ${addr} on ${displayNet(sda ?? '')}/${displayNet(scl ?? '')} (AtomX table and address pins read in the netlist).` }, refs: group, nets: [sda, scl].filter((x): x is string => !!x) });
    }
    out.push({ name, sda, scl, devices, pullups, on_connector: onConnector });
  }
  // Conflicts kicad-happy itself resolved (its own table), when AtomX did not already report them.
  for (const f of arr(sch.findings)) {
    if (f.rule_id !== 'IA-001' || f.severity !== 'error') continue;
    const refs = (Array.isArray(f.components) ? f.components : []).filter((x): x is string => typeof x === 'string');
    if (findings.some((x) => x.id.startsWith('i2c-conflict:') && refs.every((r) => x.refs.includes(r)))) continue;
    findings.push({ id: `i2c-conflict-kh:${refs.join(',')}`, topic: 'i2c', severity: 'error', level: 'calculated', source: 'kicad-happy', title: 'Bus I²C : conflit d’adresse', reason: str(f.description) ?? str(f.summary) ?? '', en: { title: 'I²C bus: address conflict (kicad-happy)', reason: str(f.description) ?? str(f.summary) ?? '' }, refs, nets: (Array.isArray(f.nets) ? f.nets : []).filter((x): x is string => typeof x === 'string') });
  }
  return out;
}

/** Level of a chip's pin as wired: 'gnd', 'vcc', 'sda', 'scl', or null when not readable. */
function pinLevel(ref: string, pin: string, pins: Map<string, Pin[]>, railVoltages: J, sda: string | null, scl: string | null): 'gnd' | 'vcc' | 'sda' | 'scl' | null {
  const want = pin.toUpperCase();
  for (const [net, list] of pins) {
    if (!list.some((p) => p.component === ref && p.pin_name.replace(/~\{|\}/g, '').toUpperCase().split('/').includes(want))) continue;
    if (net === sda) return 'sda';
    if (net === scl) return 'scl';
    if (isGroundNet(net) || num(railVoltages[net]) === 0) return 'gnd';
    const v = num(railVoltages[net]) ?? voltageFromName(net);
    if (v != null && v > 0) return 'vcc';
    return null;
  }
  return null;
}
