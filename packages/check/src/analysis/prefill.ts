// The pre-filled bill of materials (lesson of the 375 open projects, 3 Dec. 2026): what the value and the
// footprint allow AtomX to propose, without ever inventing a reference.
//   standard        common SMD passives (and LEDs, pin headers, 6 mm push buttons): a full default
//                   specification, "proposée, pièce choisie par AtomX à l'achat", accepted in one click.
//                   No distributor price or stock is shown (distributor terms forbid it).
//   named_part      the value is a part name (AMS1117-3.3, 1N5819): that part, with the package read from
//                   the footprint, "à confirmer".
//   footprint_model the footprint names the model (JST, Molex, Phoenix…): that model, "à confirmer", and only
//                   what is missing is asked.
//   question        nothing to propose: one question per family, value and footprint.
//   excluded        nothing to buy (test points, solder jumpers, mounting holes, fiducials, logos): grey, no question.
//   identified      the file already gives a manufacturer or distributor reference.
// A reference is kept only with a proof (the file) or the client's agreement; a proposal is never a fact.

export type PrefillKind = 'standard' | 'named_part' | 'footprint_model' | 'question' | 'excluded' | 'identified';

export type Family =
  | 'resistor' | 'capacitor' | 'inductor' | 'ferrite' | 'led' | 'diode' | 'transistor' | 'ic'
  | 'connector' | 'switch' | 'crystal' | 'fuse' | 'other';

export const FAMILY_LABEL: Record<Family, string> = {
  resistor: 'Résistances', capacitor: 'Condensateurs', inductor: 'Inductances', ferrite: 'Ferrites', led: 'LED', diode: 'Diodes',
  transistor: 'Transistors', ic: 'Circuits intégrés', connector: 'Connecteurs', switch: 'Interrupteurs et boutons', crystal: 'Quartz et oscillateurs',
  fuse: 'Fusibles', other: 'Autres',
};

export const MARKER_STANDARD = 'proposée, pièce choisie par AtomX à l’achat';
export const MARKER_CONFIRM = 'à confirmer';

export interface Prefill {
  kind: PrefillKind;
  family: Family;
  /** What AtomX proposes, in words (null for question, excluded, identified). */
  proposal: string | null;
  marker: string | null;
  /** What the proposal is read from. */
  basis: string | null;
  /** What still has to be asked (footprint models, named parts without package). */
  missing: string[];
  /** Lines with the same key share one question or one proposal: family, value and footprint. */
  group: string;
}

export interface PrefillInput {
  refs: string[];
  value: string;
  /** Footprint name without its library. */
  footprint: string;
  footprint_lib: string | null;
  /** Something to buy is already named in the file (MPN, LCSC or distributor code). */
  identified: boolean;
  /** The line has nothing to buy (from the BOM colours). */
  nothing_to_buy: boolean;
}

// ---------- Families ----------

const PREFIX_FAMILY: Record<string, Family> = {
  R: 'resistor', RN: 'resistor', RA: 'resistor', RM: 'resistor', RP: 'resistor',
  C: 'capacitor', CP: 'capacitor', CS: 'capacitor', CE: 'capacitor',
  L: 'inductor', FB: 'ferrite', FL: 'ferrite',
  D: 'diode', CR: 'diode', ZD: 'diode', TVS: 'diode',
  LED: 'led',
  Q: 'transistor', T: 'transistor', M: 'transistor',
  U: 'ic', IC: 'ic', VR: 'ic',
  J: 'connector', P: 'connector', CN: 'connector', CON: 'connector', X: 'connector',
  SW: 'switch', S: 'switch', K: 'switch', BTN: 'switch',
  Y: 'crystal', XTAL: 'crystal', OSC: 'crystal',
  F: 'fuse', PTC: 'fuse',
};

export function familyOf(ref: string, value: string, lib: string | null, name: string): Family {
  const fp = `${lib ?? ''}:${name}`;
  if (/(^|[:_])LED[_-]|^LED_|:LED/i.test(fp) || /^LED\d|^LED$/i.test(ref) || /^LED([/_ -]|$)/i.test(value)) return 'led';
  if (/ferrite|^\d+\s*R?\s*@\s*\d+\s*MHz/i.test(value) || /Ferrite/i.test(fp)) return 'ferrite';
  if (/^Resistor_/i.test(lib ?? '') || /^R_(\d{4}|Axial|Array|Pack)/i.test(name)) return 'resistor';
  if (/^Capacitor_/i.test(lib ?? '') || /^C(P)?_(\d{4}|Disc|Rect|Radial|Axial|Elec|Tantal)/i.test(name)) return 'capacitor';
  if (/^Inductor_/i.test(lib ?? '') || /^L_\d{4}/i.test(name)) return 'inductor';
  if (/^(Crystal|Oscillator)/i.test(lib ?? '')) return 'crystal';
  if (/^Fuse/i.test(lib ?? '')) return 'fuse';
  if (/^(Connector|TerminalBlock)/i.test(lib ?? '') || /^(PinHeader|PinSocket|TerminalBlock|USB_|JST_|Molex_)/i.test(name)) return 'connector';
  if (/^Button_Switch/i.test(lib ?? '') || /^SW_/i.test(name)) return 'switch';
  if (/^Diode_/i.test(lib ?? '')) return 'diode';
  const prefix = (/^[A-Za-z]+/.exec(ref)?.[0] ?? '').toUpperCase();
  return PREFIX_FAMILY[prefix] ?? (/^Package_/i.test(lib ?? '') ? 'ic' : 'other');
}

// ---------- Values ----------

const SMD_PACKAGE = /(?:^|[^0-9])(01005|0201|0402|0603|0805|1008|1206|1210|1812|2010|2512)(?:[^0-9]|$)/;
/** Packages for which AtomX proposes a default specification (0402 to 2512). */
const STANDARD_PACKAGES = new Set(['0402', '0603', '0805', '1206', '1210', '1812', '2010', '2512']);

export function packageOf(value: string, footprint: string): string | null {
  return SMD_PACKAGE.exec(footprint)?.[1] ?? SMD_PACKAGE.exec(value)?.[1] ?? null;
}

const MULT: Record<string, number> = { p: 1e-12, n: 1e-9, u: 1e-6, µ: 1e-6, μ: 1e-6, m: 1e-3, k: 1e3, K: 1e3, M: 1e6, G: 1e9, R: 1, r: 1, 'Ω': 1 };

/** "4k7" → 4700, "49r9" → 49.9, "100kΩ" → 100000, "470" → 470, "0R" → 0. Null when not a plain resistance. */
export function parseResistance(token: string): number | null {
  const t = token.trim().replace(/ohms?$/i, 'Ω').replace(/\s+/g, '');
  const m = /^(\d+)(?:[.,](\d+))?(R|r|k|K|M|Ω|mΩ|mR)?(\d+)?(Ω|R)?$/.exec(t);
  if (!m) return null;
  const [, int, frac, unit, after, tail] = m;
  if (frac && after) return null;
  if (tail && unit && unit !== 'k' && unit !== 'K' && unit !== 'M') return null;
  const mult = unit === 'mΩ' || unit === 'mR' ? 1e-3 : unit ? MULT[unit] : 1;
  const n = Number(`${int}.${frac ?? after ?? '0'}`);
  return Number.isFinite(n) ? n * mult : null;
}

/** "100n", "100nF", "0.1uF", "2u2", "10uf", "4,7µF" → farads. A bare number ("0.1", "1") is ambiguous: null. */
export function parseCapacitance(token: string): number | null {
  const t = token.trim().replace(/\s+/g, '');
  const m = /^(\d+)(?:[.,](\d+))?([pnuµμ])(\d+)?F?$/i.exec(t);
  if (!m) return null;
  const [, int, frac, unit, after] = m;
  if (frac && after) return null;
  const n = Number(`${int}.${frac ?? after ?? '0'}`);
  const k = unit.toLowerCase();
  return Number.isFinite(n) ? n * (k === 'p' ? 1e-12 : k === 'n' ? 1e-9 : 1e-6) : null;
}

const num = (x: number) => String(Math.round(x * 1000) / 1000).replace('.', ',');

export function formatOhms(v: number): string {
  if (v === 0) return '0 Ω';
  if (v >= 1e6) return `${num(v / 1e6)} MΩ`;
  if (v >= 1e3) return `${num(v / 1e3)} kΩ`;
  if (v < 1) return `${num(v * 1e3)} mΩ`;
  return `${num(v)} Ω`;
}

export function formatFarads(v: number): string {
  if (v < 1e-9 * 0.9995) return `${num(v / 1e-12)} pF`;
  if (v < 1e-6 * 0.9995) return `${num(v / 1e-9)} nF`;
  return `${num(v / 1e-6)} µF`;
}

interface Extras { voltage: string | null; tolerance: string | null; dielectric: string | null; power: string | null; unknown: string[] }

/** The tokens after the value: "10uF/16V/X5R", "49r9 1%", "100nF 50V", "4.7k 0603". */
function extras(tokens: string[], pkg: string | null): Extras {
  const e: Extras = { voltage: null, tolerance: null, dielectric: null, power: null, unknown: [] };
  for (const raw of tokens) {
    const t = raw.trim();
    if (!t) continue;
    let m: RegExpExecArray | null;
    if ((m = /^(\d+(?:[.,]\d+)?)\s*[Vv]$/.exec(t))) e.voltage = m[1].replace('.', ',');
    else if ((m = /^±?(\d+(?:[.,]\d+)?)\s*%$/.exec(t))) e.tolerance = m[1].replace('.', ',');
    else if (/^(X7R|X5R|X7S|X6S|X8R|C0G|NP0|COG|Y5V|Z5U)$/i.test(t)) e.dielectric = t.toUpperCase().replace('COG', 'C0G').replace('NP0', 'C0G');
    else if ((m = /^(\d+\/\d+|\d+(?:[.,]\d+)?)\s*W$/i.exec(t))) e.power = m[1].replace('.', ',');
    else if (pkg && new RegExp(`^[RCL]?_?${pkg}$`, 'i').test(t)) continue;
    else if (/^(SMD|CMS|MLCC|ceramic|céramique|thick|film)$/i.test(t)) continue;
    else e.unknown.push(t);
  }
  return e;
}

// ---------- Default specifications (proposals, standard practice) ----------

/** Thick-film resistor power by package (common catalogue ratings). */
const RESISTOR_POWER: Record<string, string> = { '0402': '1/16', '0603': '1/10', '0805': '1/8', '1206': '1/4', '1210': '1/2', '2010': '3/4', '2512': '1' };

/** Largest multilayer ceramic capacitance proposed by default per package, in farads. */
const MLCC_MAX: Record<string, number> = { '0402': 2.2e-6, '0603': 10e-6, '0805': 22e-6, '1206': 47e-6, '1210': 100e-6, '1812': 100e-6 };

function capacitorDefaults(c: number, pkg: string): { dielectric: string; voltage: string } {
  if (c <= 1e-9 * 1.0001) return { dielectric: 'C0G', voltage: '50' };
  if (c <= 1e-6 * 1.0001) return { dielectric: pkg === '0402' && c > 100e-9 * 1.0001 ? 'X5R' : 'X7R', voltage: '16' };
  if (c <= 10e-6 * 1.0001) return { dielectric: 'X5R', voltage: '10' };
  return { dielectric: 'X5R', voltage: '6,3' };
}

const COLOR_FR: [RegExp, string][] = [
  [/red|rouge/i, 'rouge'], [/green|vert/i, 'verte'], [/blue|bleu/i, 'bleue'], [/yellow|jaune/i, 'jaune'], [/white|blanc/i, 'blanche'],
  [/orange/i, 'orange'], [/amber|ambre/i, 'ambre'], [/\bIR\b|infra/i, 'infrarouge'], [/\bUV\b/i, 'ultraviolette'], [/RGB/i, 'RVB'],
];

function standardPassive(family: Family, value: string, footprint: string, lib: string | null, refs: string[]): Omit<Prefill, 'group'> & { key: string } | null {
  if (family !== 'resistor' && family !== 'capacitor') return null;
  const fp = `${lib ?? ''}:${footprint}`;
  if (/(CP_|Elec|Tantal|T491|T495|Radial|Axial|THT|Disc|_TH\b|Array|Pack|Concave|Convex|Network)/i.test(fp)) return null;
  if (refs.some((r) => /^(RN|RA|RM|RP|CP)\d/i.test(r))) return null;
  const pkg = packageOf(value, footprint);
  if (!pkg || !STANDARD_PACKAGES.has(pkg)) return null;
  const tokens = value.trim().split(/[\s/;_]+|,(?=\s)/).filter(Boolean);
  if (!tokens.length || /^[~*?]/.test(value.trim())) return null;
  const basis = `valeur « ${value} » et empreinte ${footprint}`;
  if (family === 'resistor') {
    if (pkg === '1812') return null;
    const r = parseResistance(tokens[0]);
    if (r === null) return null;
    const e = extras(tokens.slice(1), pkg);
    const spec = r === 0
      ? `0 Ω (pont), ${pkg}, couche épaisse`
      : `${formatOhms(r)}, ${pkg}, ${e.tolerance ?? '1'} %, ${e.power ?? RESISTOR_POWER[pkg]} W, couche épaisse`;
    return { kind: 'standard', family, proposal: spec, marker: MARKER_STANDARD, basis: basis + ignored(e), missing: [], key: `resistor|${spec}` };
  }
  if (pkg === '2010' || pkg === '2512') return null;
  const c = parseCapacitance(tokens[0]);
  if (c === null || c <= 0) return null;
  const e = extras(tokens.slice(1), pkg);
  // The default range per package bounds what AtomX chooses; a value with its voltage and dielectric is the author's.
  if (c > MLCC_MAX[pkg] * 1.0001 && !(e.voltage && e.dielectric)) return null;
  const d = capacitorDefaults(c, pkg);
  const spec = `${formatFarads(c)}, ${pkg}, ${e.dielectric ?? d.dielectric}, ${e.voltage ?? d.voltage} V${e.tolerance ? `, ${e.tolerance} %` : ''}`;
  return { kind: 'standard', family, proposal: spec, marker: MARKER_STANDARD, basis: basis + ignored(e), missing: [], key: `capacitor|${spec}` };
}

const ignored = (e: Extras) => (e.unknown.length ? ` (non utilisé : ${e.unknown.map((u) => `« ${u} »`).join(', ')})` : '');

function standardLed(family: Family, value: string, footprint: string): (Omit<Prefill, 'group'> & { key: string }) | null {
  if (family !== 'led') return null;
  const pkg = packageOf(value, footprint);
  if (!pkg || !['0402', '0603', '0805', '1206'].includes(pkg)) return null;
  const color = COLOR_FR.find(([re]) => re.test(value))?.[1];
  if (!color) return null;
  const spec = `LED ${color}, ${pkg}`;
  return { kind: 'standard', family, proposal: spec, marker: MARKER_STANDARD, basis: `valeur « ${value} » et empreinte ${footprint}`, missing: [], key: `led|${spec}` };
}

// ---------- Models read in the footprint ----------

const MAKERS = 'JST|Molex|Hirose|TE|Amphenol|GCT|Wuerth|Wurth|Würth|Samtec|Phoenix|PhoenixContact|CUI|Kycon|Harwin|Lumberg|Switchcraft|Neutrik|XKB|HRO|Palconn|Xinya|Keystone|Mill-Max|Omron|Alps|C&K|E-Switch|Kailh|Degson|Metz|Wago|Dinkle|Kyocera|JAE|Korean_Hroparts|Ckmtw|CnK|Same_Sky|Adam_Tech|4UCON|4Ucon';
const MAKER_RE = new RegExp(`(?:^|_)(${MAKERS})(?:_|$)`, 'i');
const MAKER_NAME: Record<string, string> = { wuerth: 'Würth', wurth: 'Würth', phoenixcontact: 'Phoenix Contact', phoenix: 'Phoenix Contact', korean_hroparts: 'HRO', hro: 'HRO', cnk: 'C&K', same_sky: 'Same Sky' };

const fr = (s: string) => s.replace('.', ',');

function geometry(name: string): { pins: string | null; pitch: string | null; orientation: string | null } {
  const g = /(?:^|_)(\d+)x(\d+)(?:[-_]\d+MP)?(?:_|$)/.exec(name);
  const p = /_P(\d+(?:\.\d+)?)mm/.exec(name);
  const o = /_(Vertical|Horizontal)/i.exec(name);
  const pins = g ? (g[1] === '1' ? g[2].replace(/^0+/, '') : `${g[1].replace(/^0+/, '')} × ${g[2].replace(/^0+/, '')}`) : null;
  return { pins, pitch: p ? fr(String(Number(p[1]).toFixed(2))) : null, orientation: o ? (/^v/i.test(o[1]) ? 'vertical' : 'horizontal') : null };
}

function footprintModel(family: Family, value: string, footprint: string): (Omit<Prefill, 'group'> & { key: string }) | null {
  const basis = `empreinte ${footprint}`;
  // Pin headers and sockets: a commodity described by its footprint.
  const h = /^(PinHeader|PinSocket)_(\d+)x(\d+)_P(\d+(?:\.\d+)?)mm_(Vertical|Horizontal)(_SMD)?/i.exec(footprint);
  if (h) {
    const rows = Number(h[2]), cols = Number(h[3]);
    const spec = `Barrette ${/Socket/i.test(h[1]) ? 'femelle' : 'mâle'} ${rows} × ${cols}, pas ${fr(Number(h[4]).toFixed(2))} mm, ${/^V/i.test(h[5]) ? 'droite' : 'coudée'}${h[6] ? ', CMS' : ''}`;
    return { kind: 'standard', family: 'connector', proposal: spec, marker: MARKER_STANDARD, basis, missing: [], key: `connector|${spec}` };
  }
  // 6 x 6 mm through-hole push buttons (KiCad standard library).
  const b = /^SW_PUSH_6mm(?:_H(\d+(?:\.\d+)?)mm)?$/i.exec(footprint);
  if (b) {
    const spec = `Bouton poussoir 6 × 6 mm, traversant${b[1] ? `, hauteur ${fr(b[1])} mm` : ''}`;
    return { kind: 'footprint_model', family: 'switch', proposal: spec, marker: MARKER_STANDARD, basis, missing: b[1] ? [] : ['hauteur du bouton (5 mm par défaut)'], key: `switch|${spec}` };
  }
  // A maker named in the footprint, followed by its reference (KiCad library convention: Maker_Series_MPN_…).
  if (family !== 'connector' && family !== 'switch' && family !== 'other' && family !== 'crystal') return null;
  const mk = MAKER_RE.exec(footprint);
  if (!mk) return null;
  const maker = MAKER_NAME[mk[1].toLowerCase()] ?? mk[1];
  const after = footprint.slice(mk.index + mk[0].length).split('_').filter(Boolean);
  const series: string[] = [];
  let mpn: string | null = null;
  for (const t of after) {
    if (/^\d+x\d+/.test(t) || /^P\d/.test(t) || /^(Vertical|Horizontal|Horizontal\w*|Vertical\w*|SMD|THT|TopEntry|SideEntry)$/i.test(t)) break;
    if (/\d/.test(t) && /[A-Z]/i.test(t) && t.length >= 4 && !/^\d+(\.\d+)?mm$/i.test(t)) { mpn = t; break; }
    if (/\d/.test(t) && t.length >= 5 && /^[\d,.-]+$/.test(t) && t.includes('-')) { mpn = t; break; }
    series.push(t);
  }
  const { pins, pitch, orientation } = geometry(footprint);
  const desc = [pins ? `${pins} contact${pins === '1' ? '' : 's'}` : null, pitch ? `pas ${pitch} mm` : null, orientation].filter(Boolean).join(', ');
  const seriesText = series.length ? ` ${series.join(' ')}` : '';
  if (mpn) {
    const spec = `${maker}${seriesText} ${mpn} (lu dans l’empreinte)${desc ? `, ${desc}` : ''}`;
    return { kind: 'footprint_model', family, proposal: spec, marker: MARKER_CONFIRM, basis, missing: [], key: `${family}|${maker}|${mpn}` };
  }
  return null;
}

// ---------- Part named in the value ----------

const IC_PACKAGE_IN_FP = /(?:^|[_:-])((?:SOT|TSOT)-\d+(?:-\d+)?|SOD-\d+[A-Z]*|SOIC-\d+|SO-\d+|SSOP-\d+|TSSOP-\d+|HTSSOP-\d+|MSOP-\d+|VSSOP-\d+|[VWU]?QFN-\d+|DFN-\d+|[LT]?QFP-\d+|PDIP-\d+|DIP-\d+|TO-\d+(?:-\d+)?|SMA|SMB|SMC|DO-\d+[A-Z]*|SC-\d+(?:-\d+)?|TDSON-\d+|D2?PAK|LGA-\d+|BGA-\d+|[VWUX]?SON-\d+|DSBGA-\d+|SOT-\d+)(?=$|[_-])/i;

function packageInFootprint(footprint: string): string | null {
  const m = IC_PACKAGE_IN_FP.exec(footprint);
  return m ? m[1].toUpperCase() : null;
}

/** Part numbers: letters and digits, not a quantity, not a generic word (same test as the BOM colours). */
function partToken(value: string): string | null {
  const first = value.trim().split(/\s+/)[0]?.replace(/\([^)]*\)\s*$/, '').split('/')[0] ?? '';
  // "TLV70018_SOT23-5": the package written after the part is not part of it.
  const token = first.replace(/_(SOT|SOD|SOIC|SO|TSSOP|SSOP|MSOP|QFN|DFN|DIP|TO|SMA|SMB|SMC)[\w.-]*$/i, '');
  if (!token.includes('_')) return token || null;
  // "IC_ETH_PHY_LAN8742A": words joined by underscores around one part number; "D7_LED", "Arduino_Nano_v3.x": none.
  const parts = token.split('_').filter((p) => p.length >= 5 && /\d/.test(p) && /[A-Z]/i.test(p));
  return parts.length === 1 ? parts[0] : null;
}

function namedPart(family: Family, value: string, footprint: string, isPartNumber: (t: string) => boolean): (Omit<Prefill, 'group'> & { key: string }) | null {
  const token = partToken(value);
  if (!token || !isPartNumber(token)) return null;
  const pkg = packageInFootprint(footprint) ?? packageInFootprint(value) ?? SMD_PACKAGE.exec(footprint)?.[1] ?? null;
  // A module or a connector drawn with its own footprint (RF_Module:ESP32-WROOM-32D): the footprint is the package.
  const own = !pkg && !!footprint && footprint.toUpperCase().replace(/[^A-Z0-9]/g, '').includes(token.toUpperCase().replace(/[^A-Z0-9]/g, ''));
  const missing: string[] = [];
  if (!pkg && !own) missing.push(footprint ? `boîtier (empreinte « ${footprint} » non reconnue)` : 'boîtier (pas d’empreinte)');
  // KiCad symbols write "x" where the ordering code has a letter to choose (STM32F103C8Tx).
  if (/[A-Z0-9]x{1,2}$/.test(token)) missing.push('suffixe « x » du code de commande (température, conditionnement)');
  const spec = `${token}${pkg ? `, boîtier ${pkg}` : own ? ', empreinte dédiée' : ''}`;
  return { kind: 'named_part', family, proposal: spec, marker: MARKER_CONFIRM, basis: `valeur « ${value} »${footprint ? ` et empreinte ${footprint}` : ''}`, missing, key: `${family}|${token.toUpperCase()}|${pkg ?? footprint.toLowerCase()}` };
}

// ---------- One line ----------

export function prefillLine(l: PrefillInput, isPartNumber: (t: string) => boolean): Prefill {
  const family = familyOf(l.refs[0] ?? '', l.value, l.footprint_lib, l.footprint);
  const openKey = `${family}|${l.value.trim().toLowerCase()}|${l.footprint.toLowerCase()}`;
  const none = (kind: PrefillKind): Prefill => ({ kind, family, proposal: null, marker: null, basis: null, missing: [], group: openKey });
  if (l.nothing_to_buy) return none('excluded');
  if (l.identified) return none('identified');
  const found =
    standardPassive(family, l.value, l.footprint, l.footprint_lib, l.refs) ??
    standardLed(family, l.value, l.footprint) ??
    footprintModel(family, l.value, l.footprint) ??
    namedPart(family, l.value, l.footprint, isPartNumber);
  if (!found) return none('question');
  const { key, ...rest } = found;
  return { ...rest, group: key };
}

/** Prefill counts, for the BOM summary and the measure on open projects. */
export type PrefillCounts = Record<PrefillKind, number>;

export function countPrefill(kinds: PrefillKind[]): PrefillCounts {
  const c: PrefillCounts = { standard: 0, named_part: 0, footprint_model: 0, question: 0, excluded: 0, identified: 0 };
  for (const k of kinds) c[k]++;
  return c;
}
