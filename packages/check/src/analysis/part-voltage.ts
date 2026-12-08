// Fixed output voltage read in a regulator's part number, when kicad-happy does not calculate it
// (TLV75733 → 3,3 V, TPS7A2018 → 1,8 V, LMR16006YQ3 → 3,3 V). Each family was checked on the manufacturer's own
// datasheet on 3 Dec. 2026 (ordering or nomenclature table named in `source`). A family read only on a copy of the
// datasheet (Torex XC6206, Holtek HT73xx/HT75xx, Richtek RT9013, Microne ME6211) is left out until checked on the
// manufacturer's site. Adjustable codes give null: the voltage then comes from the divider, or stays "à vérifier".
// Only used on parts kicad-happy already found as regulators.

export interface PartVoltage {
  volts: number;
  family: string;
  /** The rule, the original French text. */
  rule: string;
  /** Datasheet and table. */
  source: string;
}

interface Family {
  family: string;
  re: RegExp;
  decode: (m: RegExpExecArray) => number | null;
  rule: string;
  source: string;
}

/** Two digits: tenths of a volt (33 → 3,3 V); three digits: hundredths (185 → 1,85 V). TI LDO nomenclature. */
const tiCode = (d: string) => (d.length === 2 ? Number(d) / 10 : Number(d) / 100);
const ti = (part: string, source: string, max = 6.6, adjustable?: string): Family => ({
  family: `TI ${part}`,
  re: new RegExp(`^${part}(\\d{2,3})(?=[A-Z]|$)`),
  decode: (m) => (adjustable && m[1] === adjustable ? null : tiCode(m[1]) <= max ? tiCode(m[1]) : null),
  rule: `${part}xx : xx/10 V, ${part}xxx : xxx/100 V`,
  source,
});
const table = (codes: Record<string, number>) => (m: RegExpExecArray) => codes[m[1]] ?? null;

export const FAMILIES: Family[] = [
  ti('TLV757', 'TI TLV757P, Table 8-1 "Device Nomenclature"'),
  ti('TLV755', 'TI TLV755P, Table 8-1 "Device Nomenclature"'),
  ti('TLV733', 'TI TLV733P, Table 4 "Device Nomenclature"'),
  ti('TLV713', 'TI TLV713P, Table 4 "Ordering Information"'),
  ti('TLV702', 'TI TLV702, Table 3 "Ordering Information"'),
  ti('TLV743', 'TI TLV743P, Table 3 "Device Nomenclature"'),
  // TLV76701 is the adjustable version; TLV76780 decodes to 8 V, outside the 0,8 to 6,6 V of the datasheet: left out.
  ti('TLV767', 'TI TLV767 (SLVSE84D), Table 12-1 "Available Options"', 6.6, '01'),
  ti('TPS7A20', 'TI TPS7A20, Table 8-1 "Device Nomenclature"'),
  ti('TPS7A02', 'TI TPS7A02, Table 9-1 "Device Nomenclature"'),
  ti('TPS7A05', 'TI TPS7A05, Table 3 "Device Nomenclature"'),
  {
    family: 'TI TPS6220x',
    re: /^TPS6220([1-578])(?=[A-Z]|$)/,
    decode: table({ '1': 1.5, '2': 1.8, '3': 3.3, '4': 1.6, '5': 2.5, '7': 1.2, '8': 1.875 }),
    rule: 'table par référence (TPS62200 réglable)',
    source: 'TI TPS62200 (SLVS417F), "Electrical Characteristics" (fixed output voltage of each version)',
  },
  {
    family: 'TI TPS6120x',
    re: /^TPS6120([12])(?=[A-Z]|$)/,
    decode: table({ '1': 3.3, '2': 5 }),
    rule: 'TPS61201 : 3,3 V, TPS61202 : 5 V (TPS61200 réglable)',
    source: 'TI TPS61200, section 6 "Device Options"',
  },
  {
    family: 'TI LMR16006Y-Q1',
    re: /^LMR16006Y-?Q([35])(?=[A-Z]|$)/,
    decode: table({ '3': 3.3, '5': 5 }),
    rule: 'LMR16006YQ3 : 3,3 V fixe, YQ5 : 5 V fixe (YQ sans chiffre réglable)',
    source: 'TI LMR16006Y-Q1 (SNVSAC1), "Device Information" and "Electrical Characteristics"',
  },
  {
    family: 'Renesas ISL91127',
    re: /^ISL91127I(RN|IN|I2A)Z/,
    decode: table({ RN: 3.3, IN: 3.3, I2A: 3.5 }),
    rule: 'ISL91127IRNZ et IINZ : 3,3 V, II2AZ : 3,5 V (IRAZ et IIAZ réglables)',
    source: 'Renesas ISL91127IR and ISL91127, "Ordering Information"',
  },
  {
    family: 'Microchip MCP1700',
    re: /^MCP1700T?-(\d{3})\d/,
    decode: (m) => Number(m[1]) / 100,
    rule: 'MCP1700-xxx… : xxx/100 V (330 → 3,3 V)',
    source: 'Microchip MCP1700 (20001826E), "Product Identification System"',
  },
  {
    family: 'Microchip MCP1702/MCP1703',
    re: /^MCP170(?:2|3A?)T?-(\d{2})0\d/,
    decode: (m) => Number(m[1]) / 10,
    rule: 'MCP1702/1703-xx0… : xx/10 V',
    source: 'Microchip MCP1702 (22008E) and MCP1703 (22049F), "Product Identification System"',
  },
  {
    family: 'TI TLV1117',
    re: /^TLV1117-(15|18|25|33|50)(?=[A-Z]|$)/,
    decode: (m) => Number(m[1]) / 10,
    rule: 'TLV1117-xx : xx/10 V (sans code : réglable)',
    source: 'TI TLV1117, Table 8-1 "Available Options"',
  },
  {
    family: 'TI TLV1117LV',
    re: /^TLV1117LV(12|15|18|25|28|30|33)(?=[A-Z]|$)/,
    decode: (m) => Number(m[1]) / 10,
    rule: 'TLV1117LVxx : xx/10 V',
    source: 'TI TLV1117LV, Table 9-1 "Available Options"',
  },
  {
    family: 'ST LD1117',
    re: /^LD1117(?:S|D|DT|V)(12|18|25|33|50)(?=[A-Z]|$)/,
    decode: (m) => Number(m[1]) / 10,
    rule: 'LD1117 + boîtier + xx : xx/10 V (12 → 1,2 V ; sans chiffres : réglable)',
    source: 'ST LD1117 (Rev 38), Table 26 "Order codes"',
  },
  {
    family: 'onsemi NCP1117/NCV1117',
    re: /^NC[PV]1117I?(?:ST|DT|D)(285|15|18|19|20|25|33|50|12)(?=[A-Z]|$)/,
    decode: table({ '15': 1.5, '18': 1.8, '19': 1.9, '20': 2, '25': 2.5, '285': 2.85, '33': 3.3, '50': 5, '12': 12 }),
    rule: 'table onsemi (12 → 12 V, 285 → 2,85 V ; A : réglable)',
    source: 'onsemi NCP1117, "Ordering Information"',
  },
  {
    family: 'MaxLinear SPX3819',
    re: /^SPX3819[A-Z0-9]*-L-(\d)-(\d)(?=[/A-Z]|$)/,
    decode: (m) => Number(`${m[1]}.${m[2]}`),
    rule: 'SPX3819…-X-Y : X,Y V (sans suffixe : réglable)',
    source: 'MaxLinear SPX3819 (Rev 2.0.5), "Ordering Information"',
  },
  {
    family: 'Diodes AP2112',
    re: /^AP2112[A-Z]*-(\d\.\d)(?=[A-Z]|$)/,
    decode: (m) => Number(m[1]),
    rule: 'AP2112K-x.x : x,x V',
    source: 'Diodes AP2112, "Ordering Information"',
  },
  {
    family: 'Diodes AP2127',
    re: /^AP2127[A-Z]*-(\d\.\d{1,2})(?=[A-Z]|$)/,
    decode: (m) => Number(m[1]),
    rule: 'AP2127K-x.x : x,x V (ADJ : réglable)',
    source: 'Diodes AP2127, "Ordering Information"',
  },
  {
    family: 'Diodes AP7361C',
    re: /^AP7361C-(10|12|15|18|25|28|33)(?=[A-Z]|$)/,
    decode: (m) => Number(m[1]) / 10,
    rule: 'AP7361C-xx : xx/10 V (sans code : réglable)',
    source: 'Diodes AP7361C, "Ordering Information"',
  },
  {
    family: 'Diodes AP7365',
    re: /^AP7365-(08|10|12|15|18|20|25|28|30|33|39)(?=[A-Z]|$)/,
    decode: (m) => Number(m[1]) / 10,
    rule: 'AP7365-xx : xx/10 V (sans code : réglable)',
    source: 'Diodes AP7365, "Ordering Information"',
  },
  {
    family: 'Richtek RT9193',
    re: /^RT9193-(1H|2H|4G|\d{2})(?=[A-Z]|$)/,
    decode: (m) => ({ '1H': 1.85, '2H': 2.85, '4G': 4.75 } as Record<string, number>)[m[1]] ?? (/^\d{2}$/.test(m[1]) && Number(m[1]) >= 15 && Number(m[1]) <= 50 ? Number(m[1]) / 10 : null),
    rule: 'RT9193-xx : xx/10 V ; 1H : 1,85 V, 2H : 2,85 V, 4G : 4,75 V',
    source: 'Richtek RT9193 (DS9193-18), "Ordering Information"',
  },
];

/** Normalises a value, part number or symbol name: upper case, no spaces, the library prefix of a symbol removed. */
function normalise(s: string): string {
  return s.toUpperCase().replace(/^[^:]*:/, '').replace(/\s+/g, '');
}

/** The fixed voltage read in the first text that matches a family (value, then part number, then symbol), or null. */
export function voltageFromReference(...texts: (string | null | undefined)[]): PartVoltage | null {
  for (const t of texts) {
    if (!t) continue;
    const s = normalise(t);
    for (const f of FAMILIES) {
      const m = f.re.exec(s);
      if (!m) continue;
      const v = f.decode(m);
      if (v != null && Number.isFinite(v)) return { volts: Math.round(v * 1000) / 1000, family: f.family, rule: f.rule, source: f.source };
    }
  }
  return null;
}
