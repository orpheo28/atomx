// The bill of materials in colours, each colour with its reason. Rules applied to what the files say;
// no distributor is queried, so "orange" means "stock not checked", never "low stock".
//   grey   (none) Nothing to buy: not mounted, fiducial, hole, test pad, solder jumper.
//   green  (ok)   Standard       : passive described by value and package; any of several makers fits.
//   orange (warn) To check: precise reference, stock and lead time to check; or reference to confirm.
//   red    (bad)  To specify: the files do not say what to buy; a decision is needed.

export type BomStatus = 'ok' | 'warn' | 'bad' | 'none';

export const STATUS_LABEL: Record<BomStatus, string> = {
  ok: 'Standard',
  warn: 'To check',
  bad: 'To specify',
  none: 'Nothing to buy',
};

export interface BomLine {
  refs: string[];
  qty: number;
  value: string;
  /** Footprint name without its library. */
  footprint: string;
  footprint_lib: string | null;
  dnp: boolean;
  mpn: string | null;
  /**
   * Other manufacturer part numbers given for the line: a second part number column ("MPN2", "Alt MPN", "Second source")
   * or a second filled part number column with another value. Absent from checks read before 9 Dec. 2026.
   */
  alt_mpns?: string[];
  manufacturer: string | null;
  lcsc: string | null;
  /** Distributor references found in fields or in the value, e.g. { name: 'Farnell', ref: '1281844' }. */
  distributors: { name: string; ref: string }[];
  /** Package read from the footprint or the value (0402, 0603…), for passives. */
  package: string | null;
  status: BomStatus;
  label: string;
  reason: string;
  /** Machine-readable cause, used to build the questions to the client. */
  cause: BomCause;
  /** What AtomX proposes from the value and the footprint (never a reference it made up). */
  prefill: Prefill;
}

export type BomCause =
  | 'not_mounted' | 'not_purchased'
  | 'variant_dependent' | 'alternatives' | 'generic_value'
  | 'mpn' | 'mpn_passive' | 'distributor_only' | 'value_as_reference' | 'passive_nonstandard' | 'led_no_color'
  | 'passive_standard' | 'capacitor_no_rating' | 'pin_header' | 'footprint_model';

export interface BomSummary {
  lines: number;
  purchased_lines: number;
  placed_parts: number;
  by_status: Record<BomStatus, number>;
  /** Share of purchased lines with a manufacturer part number field (0 to 1). */
  mpn_share: number;
  lcsc_share: number;
  columns: { mpn: string[]; manufacturer: string[]; lcsc: string[]; distributors: string[] };
  /** Lines by pre-fill kind (standard specification, named part, model read in the footprint, open question…). */
  prefill: PrefillCounts;
}

import { countPrefill, prefillLine, type Prefill, type PrefillCounts } from './prefill.ts';

// ---------- CSV ----------

export function parseCsv(txt: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < txt.length; i++) {
    const c = txt[i];
    if (q) {
      if (c === '"' && txt[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim() !== ''));
}

// ---------- Column detection (lecture-kicad essai: each author names them differently) ----------

// Names found on 20 open projects (3 Dec. 2026): "Manf#", "Manuf#", "MFR. Part#" and SnapEDA's "MP" are part numbers too.
const RE_MPN = /^(mpn|mp|(mfr|mfg|manf|manuf)\.?[ _.-]?(pn|p\/n|#|no\.?|part.*)|manufacturer[ _.-]?(part|p\/?n|pn|number).*|manufacturer_part_number|part[ _-]?(number|no\.?|#)|partnumber|pn|p\/n|mf[ _]?pn)$/i;
/** A column for a second source: "MPN2", "MPN_alt", "Alt MPN", "Alternate part number", "Second source", "2nd source MPN". */
const RE_ALT_MPN = /^((alt(ernat(e|ive))?|second(ary)?|2nd|backup|substitute)[ _.-]*(source|src)?[ _.-]*(mpn|mfr[ _.-]?(pn|p\/n|#)|manufacturer[ _.-]?part[ _.-]?(number|no\.?)|part[ _-]?(number|no\.?|#)|pn|p\/n)?|(mpn|mfr[ _.-]?pn|manufacturer[ _.-]?part[ _.-]?number|part[ _-]?number)[ _.-]*(2|alt|b|second|backup))$/i;
const RE_FAB = /^(manufacturer|mfr|mfg|manf|manuf|manufacturer[ _]name|mf)$/i;
const RE_LCSC = /(lcsc|jlc)/i;
const RE_DISTRIB = /(digi-?key|mouser|farnell|newark|tme|arrow|rs[ _-]?(components|pro)?|octopart|supplier|distributor|vendor)/i;
const RE_NOT_A_REF = /(url|link|price|prix|cost|stock|qty|quantity|datasheet)/i;

export const isEmpty = (v: string | undefined | null) => !v || /^(|~|-|n\/?a|none|dnp|nc|tbd|\?|0)$/i.test(v.trim());

function distributorName(col: string): string {
  const m = RE_DISTRIB.exec(col)?.[1] ?? col;
  const k = m.toLowerCase().replace(/[^a-z]/g, '');
  return ({ digikey: 'DigiKey', mouser: 'Mouser', farnell: 'Farnell', newark: 'Newark', tme: 'TME', arrow: 'Arrow', rs: 'RS', rscomponents: 'RS', rspro: 'RS', octopart: 'Octopart' } as Record<string, string>)[k] ?? col;
}

// ---------- Value helpers ----------

export const NOT_MOUNTED = /^(NA|NS|DNP|DNF|DNI|NC|NP|NM|N\/A|N\/F|NOT ?(MOUNTED|FITTED)|NO ?POP)(?=$|[(/\s_])/i;
const NOT_PURCHASED_PREFIX = /^(FID|MH|NT|TP|LOGO|G|REF\*\*|#)/i;
const NOT_PURCHASED_FP = /(Fiducial|MountingHole|Mounting_Hole|^:?HOLE[_-]|:HOLE[_-]|TestPoint|Test_Point|SolderJumper|Solder_Jumper|SMD[_-]?JUMPER|NetTie|Net_Tie|Logo|Symbol:|Jumper.*(Bridged|Open)|Pad_|Breakaway|Mouse_?Bites?|Wire_?Pad|SolderWire)/i;
const NOT_PURCHASED_VALUE = /^(Fiducial|Mounting[_ ]?Hole|MountingHole|Hole[_ ]|TestPoint|Test[_ ]?Point|Opened|Closed|SolderJumper|Solder[_ ]Jumper|SMD[_-]?JUMPER|Logo|NetTie|Breakaway|Mouse[_ ]?Bites?|Wire[_ ]?Pad)/i;
/**
 * Tag-Connect footprints (TC2030, TC2050, TC2070, with or without legs): pads and holes for a programming cable pressed
 * against the board. The cable is a tool of the bench, not a part of the board: nothing to buy or place.
 */
const TAG_CONNECT_FP = /Tag-?Connect|(^|[:_])TC20[3-7]0[-_](IDC|CTX|MCP)/i;
const PACKAGE = /(?:^|[^0-9])(01005|0201|0402|0603|0805|1008|1206|1210|1812|2010|2512)(?:[^0-9]|$)/;
const IC_PACKAGE = /^(SOT|SOD|SOIC|SSOP|TSSOP|MSOP|VSSOP|QFN|VQFN|WQFN|DFN|QFP|LQFP|TQFP|BGA|SMA|SMB|SMC|DO|TO|SC|USON|WSON|LGA|ESOIC|HSOIC|DPAK|D2PAK|PowerPAK|UDFN|VSON|X2SON|SON|CSP|HTSSOP|PDIP|DIP)(-?\d+([.-]\d+)*)?[A-Z]{0,2}$/i;
/** Pitch (RM2.5) or dimensions (6.3x11mm): descriptions, not references. */
const DIMENSION = /^(RM\d+([.,]\d+)?|P\d+([.,]\d+)?mm|\d+([.,]\d+)?(mm)?x\d+([.,]\d+)?(x\d+([.,]\d+)?)?(mm)?)$/i;
// 100n, 4k7, 2R2, 8MHz, 10uF, 0.1µF, 600R@100MHz. At most two digits after the multiplier: 1N5822 is a diode, not 1n5822.
const QUANTITY = /^~?\d+([.,]\d+)?\s*(p|n|u|µ|m|k|M|G|R)?\d{0,2}\s*(Hz|F|H|R|Ω|ohm|ohms|V|A|W|mA|mW)?(\s*[@±].*)?$/i;
const GENERIC = /^(Conn|Connector|USB|SW|Switch|Crystal|Resonator|Oscillator|LED|D|Q|Fuse|Polyfuse|Buzzer|Speaker|Battery|Jumper|Screw_?Terminal|TerminalBlock|Terminal|AudioJack|Jack|Barrel|DC_?Jack|RJ45|RJ11|HDMI|SD_?Card|Micro_?SD|SIM|Antenna|Ferrite|Thermistor|Varistor|Transformer|Relay|Opamp|Op-?Amp|MOSFET|NMOS|PMOS|NPN|PNP|Diode|Zener|Schottky|TVS|Button|Header|Pin_?Header|PinHeader|Socket|Mounting|Hole|Speaker|Microphone|Mic|Motor|Inductor|Capacitor|Resistor|R|C|L|CP|Polarized|POT|Potentiometer|Trimmer|Thermocouple|Heatsink|Shield)([_ \-.:].*)?$/i;
const COLOR = /(red|green|blue|yellow|white|orange|amber|rgb|warm|cool|rouge|vert|bleu|jaune|blanc|ir\b|uv\b|\d{3}\s?nm)/i;

/** Splits "TPS62A02ADRLR(SOT-563-6)" or "X/3225" into the part and what follows. */
function coreToken(value: string): string {
  return value.trim().split(/\s+/)[0].replace(/\([^)]*\)\s*$/, '').split('/')[0];
}

export function looksLikePartNumber(token: string): boolean {
  const t = token.trim();
  if (t.length < 4 || !/^[A-Z0-9][A-Z0-9.+\-_#,]*$/i.test(t)) return false;
  if (!/[A-Z]/i.test(t) || !/[0-9]/.test(t)) return false;
  if (QUANTITY.test(t) || GENERIC.test(t)) return false;
  if (/^[RCL]\d{4}$/i.test(t)) return false; // C0603: a package, not a part
  if (IC_PACKAGE.test(t) || DIMENSION.test(t)) return false;
  return true;
}

/** Two part numbers where one is expected: "1N5822/SS34" or "RJLBC-060TC1(LPJ4013EDNL)". */
export function alternatives(value: string): string[] | null {
  const v = value.trim();
  const paren = /^([^()]+)\(([^()]+)\)\s*$/.exec(v);
  if (paren) {
    const a = paren[1].trim().split('/')[0];
    const b = paren[2].trim();
    if (looksLikePartNumber(a) && looksLikePartNumber(b) && !IC_PACKAGE.test(b) && !/^\d+(\.\d+)?x\d/i.test(b) && !/^(Farnell|Mouser|DigiKey|Digi-Key|LCSC|TME)\b/i.test(b)) return [a, b];
  }
  // Phoenix Contact names carry a slash of their own: "MSTBA 2,5/3-G-5,08" (cross-section 2,5, 3 poles) is one part.
  if (/\d,\d+\s*\/\s*\d+-[A-Z]/i.test(v)) return null;
  const parts = v.replace(/\([^)]*\)/g, '').split('/').map((s) => s.trim()).filter(looksLikePartNumber);
  return parts.length >= 2 ? parts : null;
}

function distributorInValue(value: string): { name: string; ref: string } | null {
  const m = /(Farnell|Mouser|Digi-?Key|LCSC|TME|RS)\s*[:#]\s*([\w-]+)/i.exec(value);
  return m ? { name: distributorName(m[1]), ref: m[2] } : null;
}

const prefixOf = (ref: string) => ref.replace(/\d.*$/, '').toUpperCase();

// ---------- Classification ----------

export interface ClassifyContext {
  /** Reference → values that change with a variant. */
  variantValues: Record<string, { variant: string; value: string }[]>;
}

type Draft = Omit<BomLine, 'status' | 'label' | 'reason' | 'cause' | 'prefill'> & { excluded: boolean };

function result(status: BomStatus, cause: BomCause, reason: string) {
  return { status, label: STATUS_LABEL[status], reason, cause };
}

export function classifyLine(l: Draft, ctx: ClassifyContext): Pick<BomLine, 'status' | 'label' | 'reason' | 'cause'> {
  const prefix = prefixOf(l.refs[0] ?? '');
  const value = l.value.trim();
  const fp = `${l.footprint_lib ?? ''}:${l.footprint}`;

  // 1. Nothing to buy.
  if (l.dnp || l.excluded) return result('none', 'not_mounted', l.dnp ? 'Marked “do not populate” (DNP) in the schematic: nothing to buy for this variant.' : 'Excluded from the BOM in the schematic: nothing to buy.');
  // A part number other than Tag-Connect's own (TC20x0…) on such a footprint is kept: the author may have put a real
  // part there, and the BOM says to buy it.
  if (TAG_CONNECT_FP.test(fp) && (!l.mpn || /^TC20[3-7]0/i.test(l.mpn))) {
    return result('none', 'not_purchased', 'Tag-Connect footprint: pads for a programming cable, which stays on the bench; nothing to buy or place.');
  }
  if (NOT_MOUNTED.test(value)) return result('none', 'not_mounted', `Value “${value}”: marked not populated by the author (convention to confirm); nothing to buy.`);
  if (NOT_PURCHASED_VALUE.test(value) || NOT_PURCHASED_FP.test(fp) || (NOT_PURCHASED_PREFIX.test(prefix) && !/[A-Z]{2,}\d/.test(value) && !l.mpn)) {
    return result('none', 'not_purchased', 'Fiducial, mounting hole, test point or solder jumper: nothing to buy.');
  }

  // 2. The value changes with the variant.
  const variants = l.refs.flatMap((r) => (ctx.variantValues[r] ?? []).map((v) => ({ ref: r, ...v })));
  if (variants.length) {
    const names = [...new Set(variants.map((v) => v.variant))];
    return result('bad', 'variant_dependent', `The part changes with the variant (${names.slice(0, 4).join(', ')}${names.length > 4 ? '…' : ''}): which variant to build?`);
  }

  const isResistor = prefix === 'R' || /^Resistor_/i.test(l.footprint_lib ?? '');
  const isCapacitor = prefix === 'C' || /^Capacitor_/i.test(l.footprint_lib ?? '');
  const isInductor = prefix === 'L' || /^Inductor_/i.test(l.footprint_lib ?? '');
  const isFerrite = prefix === 'FB' || /ferrite|^FB\d/i.test(value) || /Ferrite/i.test(fp);
  // Olimex names LEDs by function (PWR1, CHRG1, LNK1): the footprint tells.
  const isLed = prefix === 'LED' || /(^|[:_])LED[_-]/i.test(fp) || /^LED([/_ -]|$)/i.test(value);
  const isArray = /^(RN|RM|RA|RP)$/.test(prefix) || /(R_?Array|R_?Pack|R_MATRIX|Resistor.?Array)/i.test(fp) || /^RA\d{4}/i.test(value);
  const isElectrolytic = isCapacitor && /(CP_|Elec|Tantal|Radial|Axial|THT|_TH\b)/i.test(fp);
  const pkg = l.package;
  const standardPassive = !!pkg && (isResistor || isFerrite || (isCapacitor && !isElectrolytic));

  // 3. A manufacturer part number field.
  if (l.mpn) {
    if (standardPassive) return result('ok', 'mpn_passive', `${pkg} passive with its manufacturer part number (${l.mpn}); an equivalent of the same value and package also fits.`);
    return result('warn', 'mpn', `Manufacturer part number ${l.mpn}${l.manufacturer ? ` (${l.manufacturer})` : ''}: stock and lead time to check (no distributor queried).`);
  }

  // 4. Only a distributor reference.
  const distInValue = distributorInValue(value);
  const dists = [...l.distributors, ...(distInValue ? [distInValue] : [])];
  if (l.lcsc || dists.length) {
    const what = l.lcsc ? `LCSC ${l.lcsc}` : `${dists[0].name} ${dists[0].ref}`;
    if (standardPassive) return result('ok', 'passive_standard', `${pkg} passive described by its value; distributor code given (${what}).`);
    const t = coreToken(value);
    if (looksLikePartNumber(t)) return result('warn', 'value_as_reference', `Part number read in the Value field (${t}) and distributor code ${what}, without a manufacturer field: to confirm; stock and lead time to check.`);
    return result('warn', 'distributor_only', `Only a distributor code is given (${what}), without a manufacturer part number: to confirm.`);
  }

  // 5. Two part numbers where one is expected (not for passives, whose values hold ratings and sizes).
  const alts = isResistor || isCapacitor || isInductor || isFerrite || isLed || isArray ? null : alternatives(value);
  if (alts) return result('bad', 'alternatives', `Two possible part numbers in the file (${alts.slice(0, 3).join(' or ')}): to settle before buying.`);

  // 6. Passives.
  if (standardPassive) {
    if (isCapacitor && !/\d\s*V\b/i.test(value)) {
      return result('ok', 'capacitor_no_rating', `${pkg} capacitor described by its value; voltage and dielectric not given: proposed for you to approve.`);
    }
    return result('ok', 'passive_standard', `Passive described by its value and package (${pkg}): an equivalent from several manufacturers fits.`);
  }
  if (isLed && pkg) {
    if (COLOR.test(value)) return result('ok', 'passive_standard', `${pkg} LED, colour given (“${value}”): a common model from several manufacturers.`);
    return result('warn', 'led_no_color', `${pkg} LED without a colour or a part number: colour and intensity to specify.`);
  }
  if (/(PinHeader|PinSocket|Pin_Header|Pin_Socket)_\d+x\d+_P2\.54/i.test(fp)) {
    return result('ok', 'pin_header', '2.54 mm pin header described by its footprint: a common model from several manufacturers.');
  }
  if (/(PinHeader|PinSocket|Pin_?Header|HEADER[_-](MALE|FEMALE))/i.test(fp + ' ' + value)) {
    return result('warn', 'passive_nonstandard', 'Pin header without a pitch or a part number in the file: model to confirm.');
  }
  if (isResistor || isCapacitor || isInductor || isFerrite || isArray) {
    const why = isArray ? 'resistor array: model to confirm' : isInductor ? 'inductor: current rating and series resistance not given' : isElectrolytic ? 'polarised or through-hole capacitor: series, voltage and lifetime to choose' : 'passive outside the common SMD packages';
    return result('warn', 'passive_nonstandard', `No manufacturer part number; ${why}.`);
  }

  // 7. Everything else: a part number in the value, or a generic value.
  const token = coreToken(value);
  if (looksLikePartNumber(token)) {
    return result('warn', 'value_as_reference', `Part number read in the Value field (${token}), without a manufacturer field: to confirm; stock and lead time to check.`);
  }
  return result('bad', 'generic_value', `Generic value (“${value || 'empty'}”): the file does not say which part to buy.`);
}

/** Builds the coloured BOM from the CSV exported by kicad-cli (header: Refs, Value, Footprint, Qty, DNP, Excluded, then the schematic fields). */
export function buildBom(csv: string, ctx: ClassifyContext): { lines: BomLine[]; summary: BomSummary } {
  const [header, ...rows] = parseCsv(csv);
  if (!header) return { lines: [], summary: summarize([], { mpn: [], manufacturer: [], lcsc: [], distributors: [] }) };
  const col = (name: string) => header.indexOf(name);
  const iRefs = col('Refs'), iVal = col('Value'), iFp = col('Footprint'), iQty = col('Qty'), iDnp = col('DNP'), iExcl = col('Excluded');
  const fixed = new Set([iRefs, iVal, iFp, iQty, iDnp, iExcl]);
  const userCols = header.map((h, i) => ({ h: h.trim(), i })).filter(({ i }) => !fixed.has(i));
  const mpnCols = userCols.filter(({ h }) => RE_MPN.test(h) && !RE_NOT_A_REF.test(h));
  const altCols = userCols.filter(({ h }) => RE_ALT_MPN.test(h) && !RE_MPN.test(h) && !RE_NOT_A_REF.test(h));
  const fabCols = userCols.filter(({ h }) => RE_FAB.test(h));
  const lcscCols = userCols.filter(({ h }) => RE_LCSC.test(h) && !RE_NOT_A_REF.test(h));
  const distCols = userCols.filter(({ h }) => RE_DISTRIB.test(h) && !RE_LCSC.test(h) && !RE_NOT_A_REF.test(h) && !RE_FAB.test(h) && !RE_MPN.test(h) && !RE_ALT_MPN.test(h));
  const first = (r: string[], cols: { i: number }[]) => cols.map(({ i }) => r[i]?.trim()).find((v) => !isEmpty(v)) ?? null;

  const lines: BomLine[] = rows.map((r) => {
    const refs = (r[iRefs] ?? '').split(/[,\s]+/).map((s) => s.trim()).filter(Boolean);
    const fpFull = (r[iFp] ?? '').trim();
    const [lib, name] = fpFull.includes(':') ? [fpFull.slice(0, fpFull.indexOf(':')), fpFull.slice(fpFull.indexOf(':') + 1)] : [null, fpFull];
    const value = (r[iVal] ?? '').trim();
    const mpn = first(r, mpnCols);
    // Every other part number of the line, once each (a second source to qualify, see assembly-rules.ts).
    const others = [...mpnCols, ...altCols].map(({ i }) => r[i]?.trim() ?? '').filter((v) => !isEmpty(v) && looksLikePartNumber(v));
    const alt_mpns = [...new Map(others.filter((v) => v.toUpperCase() !== mpn?.toUpperCase()).map((v) => [v.toUpperCase(), v])).values()];
    const draft: Draft = {
      refs,
      qty: Number(r[iQty]) || refs.length,
      value,
      footprint: name,
      footprint_lib: lib,
      dnp: iDnp >= 0 && /dnp|yes|true|1/i.test(r[iDnp] ?? ''),
      excluded: iExcl >= 0 && /yes|true|1|excluded/i.test(r[iExcl] ?? ''),
      mpn,
      alt_mpns,
      manufacturer: first(r, fabCols),
      lcsc: first(r, lcscCols),
      distributors: distCols.map(({ h, i }) => ({ name: distributorName(h), ref: r[i]?.trim() ?? '' })).filter((d) => !isEmpty(d.ref)),
      package: PACKAGE.exec(name)?.[1] ?? PACKAGE.exec(value)?.[1] ?? null,
    };
    const { excluded: _excluded, ...line } = draft;
    return withPrefill({ ...line, ...classifyLine(draft, ctx) });
  });
  const order: Record<BomStatus, number> = { bad: 0, warn: 1, ok: 2, none: 3 };
  lines.sort((a, b) => order[a.status] - order[b.status] || b.qty - a.qty || a.refs[0].localeCompare(b.refs[0], 'en', { numeric: true }));
  return {
    lines,
    summary: summarize(lines, {
      mpn: mpnCols.map((c) => c.h), manufacturer: fabCols.map((c) => c.h), lcsc: lcscCols.map((c) => c.h), distributors: distCols.map((c) => c.h),
    }),
  };
}

/**
 * Adds the pre-fill to a classified line. A model read in the footprint (JST, Molex…) turns a red
 * "generic value" line orange: what to buy is known, to be confirmed.
 */
export function withPrefill(line: Omit<BomLine, 'prefill'>): BomLine {
  const prefill = prefillLine({
    refs: line.refs, value: line.value, footprint: line.footprint, footprint_lib: line.footprint_lib,
    identified: !!(line.mpn || line.lcsc || line.distributors.length),
    // Lines whose part depends on the variant or has two candidates stay questions of their own.
    nothing_to_buy: line.status === 'none',
  }, looksLikePartNumber);
  if (line.cause === 'variant_dependent' || line.cause === 'alternatives') return { ...line, prefill: { ...prefill, kind: 'question', proposal: null, marker: null, basis: null, missing: [] } };
  if (prefill.kind === 'footprint_model' && line.status === 'bad') {
    return { ...line, status: 'warn', label: STATUS_LABEL.warn, cause: 'footprint_model', reason: `Model read in the footprint: ${prefill.proposal}; to confirm.`, prefill };
  }
  // Green from its footprint, but the value cannot be read as a common value ("TODO", "R", "0,1", 4.7 µF in 0402).
  if (prefill.kind === 'question' && line.status === 'ok' && (line.cause === 'passive_standard' || line.cause === 'capacitor_no_rating')) {
    if (!/\d/.test(line.value)) {
      return { ...line, status: 'bad', label: STATUS_LABEL.bad, cause: 'generic_value', reason: `Value “${line.value || 'empty'}”: the schematic does not give the part's value.`, prefill };
    }
    return { ...line, status: 'warn', label: STATUS_LABEL.warn, cause: 'passive_nonstandard', reason: `Value “${line.value}”${line.package ? ` in ${line.package}` : ''}: not read as a common value (unit, range or package); specification to give.`, prefill };
  }
  if (prefill.kind === 'named_part' && line.status === 'bad') {
    return { ...line, status: 'warn', label: STATUS_LABEL.warn, cause: 'value_as_reference', reason: `Part read in the value: ${prefill.proposal}; to confirm; stock and lead time to check.`, prefill };
  }
  return { ...line, prefill };
}

export function summarize(lines: BomLine[], columns: BomSummary['columns']): BomSummary {
  const by: Record<BomStatus, number> = { ok: 0, warn: 0, bad: 0, none: 0 };
  for (const l of lines) by[l.status]++;
  const purchased = lines.filter((l) => l.status !== 'none');
  const share = (n: number) => (purchased.length ? Math.round((n / purchased.length) * 1000) / 1000 : 0);
  return {
    lines: lines.length,
    purchased_lines: purchased.length,
    placed_parts: purchased.reduce((n, l) => n + l.qty, 0),
    by_status: by,
    mpn_share: share(purchased.filter((l) => l.mpn).length),
    lcsc_share: share(purchased.filter((l) => l.lcsc).length),
    columns,
    prefill: countPrefill(lines.map((l) => l.prefill.kind)),
  };
}
