// 7-bit I²C addresses to expect at bring-up, read from a chip's value or part number and, for chips with address
// pins, from how those pins are wired in the netlist. Each entry was checked on the manufacturer's datasheet on
// 3 Dec. 2026 (`source`). A chip missing from the table is "à lire sur la fiche"; a pin that cannot be read leaves
// the address unresolved (the possible addresses are given), never guessed.

export type PinLevel = 'gnd' | 'vcc' | 'sda' | 'scl' | null;

interface Chip {
  chip: string;
  re: RegExp;
  base: number;
  /** Address pins: name(s) as on the symbol, weight, and how many states (2: GND/VDD; 4: GND/VDD/SDA/SCL). */
  pins: { names: string[]; weight: number; states: 2 | 4 }[];
  /** The chip answers on every address of this span (24LC02B: its A0-A2 are not connected). */
  span?: number;
  /** No single address: it depends on the part variant, said here. */
  variants?: string;
  source: string;
}

const A = (n: number) => ({ names: [`A${n}`, `E${n}`], weight: 1 << n, states: 2 as const });
const A3 = [A(0), A(1), A(2)];

/** Checked on the manufacturer's datasheet on 3 Dec. 2026. Left out (not checked): DS3231, MAX17048, SSD1306, MPU-6050. */
export const CHIPS: Chip[] = [
  { chip: 'SHTC3', re: /^SHTC3/, base: 0x70, pins: [], source: 'Sensirion SHTC3, 5.1 I2C Address' },
  { chip: 'SHT4x', re: /^SHT4[0-5]-?A/, base: 0x44, pins: [], source: 'Sensirion SHT4x, Table 11 (variant A)' },
  { chip: 'SHT4x', re: /^SHT4[0-5]-?B/, base: 0x45, pins: [], source: 'Sensirion SHT4x, Table 11 (variant B)' },
  { chip: 'SHT4x', re: /^SHT4[0-5]-?C/, base: 0x46, pins: [], source: 'Sensirion SHT4x, Table 11 (variant C)' },
  { chip: 'SHT4x', re: /^SHT4/, base: 0x44, pins: [], variants: '0x44, 0x45 ou 0x46 selon la variante (7e lettre de la référence : A, B ou C)', source: 'Sensirion SHT4x, Table 11' },
  { chip: 'SHT3x-DIS', re: /^SHT3[015]/, base: 0x44, pins: [{ names: ['ADDR'], weight: 1, states: 2 }], source: 'Sensirion SHT3x-DIS, 3.4 ADDR Pin' },
  { chip: 'BME280/BMP280/BME680/BME688', re: /^BM[EP]280|^BME68[08]/, base: 0x76, pins: [{ names: ['SDO'], weight: 1, states: 2 }], source: 'Bosch, I²C Interface section' },
  { chip: 'SGP40/SGP41', re: /^SGP4[01]/, base: 0x59, pins: [], source: 'Sensirion SGP40 and SGP41, 4.2 I2C Address' },
  { chip: 'SGP30', re: /^SGP30/, base: 0x58, pins: [], source: 'Sensirion SGP30, Table 8' },
  { chip: 'SCD4x', re: /^SCD4\d/, base: 0x62, pins: [], source: 'Sensirion SCD4x, 3.2 Sensor I2C Address' },
  { chip: 'SEN6x', re: /^SEN6(2|3C|5|6|8|9C)/, base: 0x6b, pins: [], source: 'Sensirion SEN6x, Table 26' },
  { chip: 'SEN5x', re: /^SEN5[45]/, base: 0x69, pins: [], source: 'Sensirion SEN5x, section 6' },
  { chip: 'AHT20', re: /^AHT20/, base: 0x38, pins: [], source: 'Aosong AHT20, 7.3 Send Command' },
  { chip: '24AA02/24LC02B', re: /^24(AA|LC)02/, base: 0x50, pins: [], span: 8, source: 'Microchip DS21709J, 5.0 Device Addressing (A0-A2 not connected)' },
  { chip: '24C02 (AT24C02C, M24C02)', re: /^(AT|M)?24C0?2/, base: 0x50, pins: A3, source: 'Microchip AT24C02C 6.1.1, ST M24C02 4.5' },
  { chip: 'TCA9535/PCA9535', re: /^[TP]CA9535/, base: 0x20, pins: A3, source: 'TI TCA9535 Table 6-2, NXP PCA9535 6.1' },
  { chip: 'TCA9548A', re: /^TCA9548/, base: 0x70, pins: A3, source: 'TI TCA9548A, Table 7-1' },
  { chip: 'PCF8574A', re: /^PCF8574A/, base: 0x38, pins: A3, source: 'NXP PCF8574A, Table 5' },
  { chip: 'PCF8574', re: /^PCF8574/, base: 0x20, pins: A3, source: 'NXP PCF8574, Table 4' },
  { chip: 'MCP23017', re: /^MCP23017/, base: 0x20, pins: A3, source: 'Microchip MCP23017, 3.3.1' },
  { chip: 'PCF8563', re: /^PCF8563/, base: 0x51, pins: [], source: 'NXP PCF8563, 9.5.1 Addressing' },
  { chip: 'INA219/INA226', re: /^INA2(19|26)/, base: 0x40, pins: [{ names: ['A0'], weight: 1, states: 4 }, { names: ['A1'], weight: 4, states: 4 }], source: 'TI INA219 Table 1, INA226 Table 6-2' },
  { chip: 'ADS1115/ADS1015', re: /^ADS1[01]15/, base: 0x48, pins: [{ names: ['ADDR'], weight: 1, states: 4 }], source: 'TI ADS1115 and ADS1015, Table 7-2' },
  { chip: 'ISM330DHCX/LSM6DSO', re: /^ISM330DHCX|^LSM6DSO/, base: 0x6a, pins: [{ names: ['SDO', 'SA0'], weight: 1, states: 2 }], source: 'ST, Table 10 (SDO/SA0)' },
  { chip: 'LIS3DH', re: /^LIS3DH/, base: 0x18, pins: [{ names: ['SA0', 'SDO'], weight: 1, states: 2 }], source: 'ST LIS3DH, Table 16' },
  { chip: 'VL53L0X', re: /^VL53L0X/, base: 0x29, pins: [], source: 'ST VL53L0X, Figure 14 (default address, programmable)' },
  { chip: 'TMP102', re: /^TMP102/, base: 0x48, pins: [{ names: ['ADD0', 'A0'], weight: 1, states: 4 }], source: 'TI TMP102, Table 6-4' },
  { chip: 'MCP9808', re: /^MCP9808/, base: 0x18, pins: A3, source: 'Microchip MCP9808, Table 3-2' },
  { chip: 'DRV10975/DRV10987', re: /^DRV109(75|87)/, base: 0x52, pins: [], source: 'TI DRV10975 and DRV10987, 8.5.1 I2C Serial Interface' },
];

const STATE: Record<Exclude<PinLevel, null>, number> = { gnd: 0, vcc: 1, sda: 2, scl: 3 };
const hex = (n: number) => `0x${n.toString(16).toUpperCase().padStart(2, '0')}`;

export interface I2cAddress {
  /** "0x76", or null when an address pin could not be read. */
  address: string | null;
  /** Every address the chip answers on (one, or the span of a 24LC02B). */
  occupies: string[];
  /** In French: "adresse fixe (…)" or "selon SDO à la masse (…)" or the possible addresses. */
  note: string;
  /** The same in English, for the bring-up plan. */
  note_en: string;
  chip: string;
}

export function i2cAddressOf(value: string, mpn: string, level: (pin: string) => PinLevel): I2cAddress | null {
  const texts = [value, mpn].map((t) => t.toUpperCase().replace(/\s+/g, '')).filter(Boolean);
  const chip = CHIPS.find((c) => texts.some((t) => c.re.test(t)));
  if (!chip) return null;
  if (chip.variants) return { address: null, occupies: [], note: `${chip.variants} (${chip.source})`, note_en: `depends on the part variant (${chip.source})`, chip: chip.chip };
  if (chip.span) {
    const all = Array.from({ length: chip.span }, (_, i) => hex(chip.base + i));
    return { address: hex(chip.base), occupies: all, note: `répond sur toute la plage ${all[0]} à ${all[all.length - 1]} (${chip.source})`, note_en: `answers on the whole range ${all[0]} to ${all[all.length - 1]} (${chip.source})`, chip: chip.chip };
  }
  if (!chip.pins.length) return { address: hex(chip.base), occupies: [hex(chip.base)], note: `adresse fixe (${chip.source})`, note_en: `fixed address (${chip.source})`, chip: chip.chip };
  let addr = chip.base;
  const read: string[] = [];
  const readEn: string[] = [];
  for (const p of chip.pins) {
    const name = p.names.find((n) => level(n) != null);
    const l = name ? level(name) : null;
    if (l == null || STATE[l] >= p.states) {
      const all: number[] = [];
      const span = chip.pins.reduce((s, q) => s * q.states, 1);
      for (let i = 0; i < span; i++) {
        let a = chip.base, rest = i;
        for (const q of chip.pins) { a += (rest % q.states) * q.weight; rest = Math.floor(rest / q.states); }
        all.push(a);
      }
      const list = [...new Set(all)].sort((x, y) => x - y);
      const range = list.length <= 4 ? list.map(hex) : [hex(list[0]), hex(list[list.length - 1])];
      return {
        address: null, occupies: [], chip: chip.chip,
        note: `broche ${p.names.join('/')} non reliée à la masse ni à l’alimentation dans la netlist : ${list.length <= 4 ? range.join(' ou ') : range.join(' à ')} (${chip.source})`,
        note_en: `pin ${p.names.join('/')} not tied to ground or supply in the netlist: ${list.length <= 4 ? range.join(' or ') : range.join(' to ')} (${chip.source})`,
      };
    }
    addr += STATE[l] * p.weight;
    read.push(`${name} ${l === 'gnd' ? 'à la masse' : l === 'vcc' ? 'à l’alimentation' : `sur ${l.toUpperCase()}`}`);
    readEn.push(`${name} ${l === 'gnd' ? 'to ground' : l === 'vcc' ? 'to supply' : `to ${l.toUpperCase()}`}`);
  }
  return { address: hex(addr), occupies: [hex(addr)], note: `selon ${read.join(', ')} (${chip.source})`, note_en: `${readEn.join(', ')} (${chip.source})`, chip: chip.chip };
}
