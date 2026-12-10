// BOM colours on values read in real public projects (lecture-kicad essai, 2 Dec. 2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildBom, classifyLine, alternatives, looksLikePartNumber, parseCsv, type BomStatus, type BomCause } from '../src/analysis/bom.ts';

type Case = { refs: string[]; value: string; fp: string; mpn?: string; lcsc?: string; dnp?: boolean; status: BomStatus; cause: BomCause; from: string };

const CASES: Case[] = [
  { refs: ['D1'], value: '1N5822/SS34/SMA', fp: 'OLIMEX_Diodes-FP:SMA-KA', status: 'bad', cause: 'alternatives', from: 'ESP32-PoE' },
  { refs: ['LAN1'], value: 'RJLBC-060TC1(LPJ4013EDNL)', fp: 'OLIMEX_Connectors-FP:RJLBC-060TC1', status: 'bad', cause: 'alternatives', from: 'UEXT-CH390' },
  { refs: ['D8'], value: 'SMAJ58A/SMA', fp: 'OLIMEX_Diodes-FP:SMA-KA', status: 'warn', cause: 'value_as_reference', from: 'ESP32-PoE' },
  { refs: ['U7'], value: 'TPS62A02ADRLR(SOT-563-6)', fp: 'OLIMEX_IC-FP:SOT-563-6', status: 'warn', cause: 'value_as_reference', from: 'ESP32-PoE' },
  { refs: ['ACT1', 'CHRG1'], value: 'LED/YELLOW/0603', fp: 'OLIMEX_LEDs-FP:LED_0603_KA', status: 'ok', cause: 'passive_standard', from: 'ESP32-PoE (LED nommées par leur fonction)' },
  { refs: ['C25'], value: '470uF/10V/20%/Low_ESR/RM2.5/6.0x11mm', fp: 'OLIMEX_RLC-FP:CPE-RM2.5', status: 'warn', cause: 'passive_nonstandard', from: 'ESP32-PoE' },
  { refs: ['RM1', 'RM2'], value: 'RA1206_(4X0603)_4B8_2.2k', fp: 'OLIMEX_RLC-FP:R_MATRIX_4', status: 'warn', cause: 'passive_nonstandard', from: 'ESP32-PoE' },
  { refs: ['C4'], value: 'NA(100nF/10V/20%/X5R/C0402)', fp: 'OLIMEX_RLC-FP:C_0402_5MIL_DWS', status: 'none', cause: 'not_mounted', from: 'UEXT-CH390' },
  { refs: ['NC1'], value: 'NC7S04P5X', fp: 'Package_TO_SOT_SMD:SOT-353', status: 'warn', cause: 'value_as_reference', from: 'synthétique : NC7… est une pièce, pas « non connecté »' },
  { refs: ['H1', 'H2'], value: 'HOLE_3.2mm', fp: 'lib:HOLE_3.2mm', status: 'none', cause: 'not_purchased', from: 'BMP388' },
  { refs: ['JP2'], value: 'SMD_JUMPER', fp: 'lib:SMD_JUMPER', status: 'none', cause: 'not_purchased', from: 'BMP388' },
  { refs: ['BT1'], value: 'Breakaway Tabs', fp: 'lib:Breakaway_Tabs', status: 'none', cause: 'not_purchased', from: 'crkbd' },
  { refs: ['C1', 'C2'], value: '100n', fp: 'lib:0603C', status: 'ok', cause: 'capacitor_no_rating', from: 'BMP388' },
  { refs: ['C2', 'C6'], value: '100nF/10V/20%/X5R/C0402', fp: 'OLIMEX_RLC-FP:C_0402_5MIL_DWS', status: 'ok', cause: 'passive_standard', from: 'UEXT-CH390' },
  { refs: ['R1'], value: '2.2k/R0402', fp: 'OLIMEX_RLC-FP:R_0402_5MIL_DWS', status: 'ok', cause: 'passive_standard', from: 'UEXT-CH390' },
  { refs: ['C38'], value: '4.7uF 100V', fp: 'Capacitor_SMD:C_1206_3216Metric', mpn: 'GRJ31CC72A475KE01K', status: 'ok', cause: 'mpn_passive', from: 'moteus' },
  { refs: ['U3'], value: 'RP2040', fp: 'lib:RP2040-QFN-56', lcsc: 'C2040', status: 'warn', cause: 'value_as_reference', from: 'RP2040 guide' },
  { refs: ['J1'], value: 'USB_C_Receptacle_USB2.0', fp: 'lib:USB_C_Receptacle_HRO_TYPE-C-31-M-12', lcsc: 'C165948', status: 'warn', cause: 'distributor_only', from: 'RP2040 guide' },
  { refs: ['SW1'], value: 'SW_Push', fp: 'kbd:keyswitch_cherrymx_hotswap', status: 'bad', cause: 'generic_value', from: 'crkbd' },
  { refs: ['J4'], value: 'Conn_01x03', fp: 'Connector_PinHeader_2.54mm:PinHeader_1x03_P2.54mm_Vertical', status: 'ok', cause: 'pin_header', from: 'crkbd' },
  { refs: ['K2'], value: 'HEADER_MALE_4X1', fp: 'lib:HEADER_MALE_4X1', status: 'warn', cause: 'passive_nonstandard', from: 'BMP388' },
  { refs: ['Y1'], value: '8MHz', fp: 'Crystal:Crystal_SMD_3225-4Pin_3.2x2.5mm', status: 'bad', cause: 'generic_value', from: 'synthétique' },
  { refs: ['U5'], value: 'MCU', fp: 'Package_QFP:LQFP-48', mpn: 'STM32F103C8T6', status: 'warn', cause: 'mpn', from: 'synthétique' },
  { refs: ['R9'], value: '10k', fp: 'Resistor_SMD:R_0402_1005Metric', dnp: true, status: 'none', cause: 'not_mounted', from: 'synthétique' },
  // A Tag-Connect footprint is pads for a programming cable: nothing to buy, even with a value that reads like a part.
  { refs: ['J1'], value: 'Cortex_SWD_10P', fp: 'Connector:Tag-Connect_TC2050-IDC-NL_2x05_P1.27mm_Vertical', status: 'none', cause: 'not_purchased', from: 'neilpate/Drone v2' },
  { refs: ['J3'], value: 'TC2030', fp: 'Connector:Tag-Connect_TC2030-IDC-FP_2x03_P1.27mm_Vertical', mpn: 'TC2030-IDC', status: 'none', cause: 'not_purchased', from: 'synthétique : la référence du câble' },
  { refs: ['J4'], value: 'SWD', fp: 'lib:TC2050-IDC-NL', status: 'none', cause: 'not_purchased', from: 'synthétique : empreinte maison' },
  // Another part number on such a footprint is kept: the author says to buy it.
  { refs: ['J5'], value: 'Conn', fp: 'Connector:Tag-Connect_TC2050-IDC-NL_2x05_P1.27mm_Vertical', mpn: 'FTSH-105-01-F-DV-K', status: 'warn', cause: 'mpn', from: 'synthétique : ambigu, gardé' },
];

for (const c of CASES) {
  test(`${c.from} : « ${c.value} » → ${c.status} (${c.cause})`, () => {
    const [lib, name] = c.fp.split(':');
    const r = classifyLine(
      { refs: c.refs, qty: c.refs.length, value: c.value, footprint: name, footprint_lib: lib, dnp: !!c.dnp, excluded: false, mpn: c.mpn ?? null, manufacturer: null, lcsc: c.lcsc ?? null, distributors: [], package: /(0402|0603|0805|1206)/.exec(name)?.[1] ?? /(0402|0603|0805|1206)/.exec(c.value)?.[1] ?? null },
      { variantValues: {} },
    );
    assert.equal(r.status, c.status, r.reason);
    assert.equal(r.cause, c.cause, r.reason);
    assert.ok(r.reason.length > 20);
  });
}

test('a part that changes with the variant is red (ESP32-PoE U6)', () => {
  const r = classifyLine(
    { refs: ['U6'], qty: 1, value: 'ESP32-WROOM-32E-N4', footprint: 'ESP32-WROOM', footprint_lib: 'x', dnp: false, excluded: false, mpn: null, manufacturer: null, lcsc: null, distributors: [], package: null },
    { variantValues: { U6: [{ variant: '16MB', value: 'ESP32-WROOM-32E-N16R8' }] } },
  );
  assert.equal(r.status, 'bad');
  assert.equal(r.cause, 'variant_dependent');
  assert.match(r.reason, /16MB/);
});

test('part number heuristics', () => {
  for (const pn of ['1N5822', 'SS34', 'BC817-40', 'NE555', 'ESP32-WROOM-32E', 'AMS1117-3.3', 'SMAJ58A']) assert.ok(looksLikePartNumber(pn), pn);
  for (const v of ['100n', '4k7', '2R2', '8MHz', '10uF', 'C0603', 'SOT-23-5', 'SMA', 'RM2.5', '6.0x11mm', 'Conn_01x04', 'X5R']) assert.ok(!looksLikePartNumber(v), v);
  assert.deepEqual(alternatives('1N5822/SS34/SMA'), ['1N5822', 'SS34']);
  assert.equal(alternatives('TPS62A02ADRLR(SOT-563-6)'), null);
  assert.equal(alternatives('15uF/100V/20%/RM2.5/6.3x11mm(Farnell:1281844)'), null);
  // One Phoenix Contact part, its own slash included.
  assert.equal(alternatives('Phoenix_MSTBA_2,5/3-G-5,08'), null);
  assert.equal(alternatives('MSTBA 2,5/2-G-5,08'), null);
});

test('buildBom reads kicad-cli CSV, detects columns and sorts red first', () => {
  const csv = [
    '"Refs","Value","Footprint","Qty","DNP","Excluded","MFR.Part #","Manufacturer","LCSC Part","Mouser URL"',
    '"R1,R2","10k","Resistor_SMD:R_0402_1005Metric","2","","","","","C25744","https://x"',
    '"U1","Conn_01x04","Connector:Generic","1","","","","","",""',
    '"U2","LDO","Package_TO_SOT_SMD:SOT-23-5","1","","","AP2112K-3.3TRG1","Diodes Inc.","",""',
    '"FID1","Fiducial","Fiducial:Fiducial_1mm","1","","","","","",""',
  ].join('\n');
  const { lines, summary } = buildBom(csv, { variantValues: {} });
  assert.deepEqual(lines.map((l) => l.status), ['bad', 'warn', 'ok', 'none']);
  assert.equal(lines[1].mpn, 'AP2112K-3.3TRG1');
  assert.equal(lines[1].manufacturer, 'Diodes Inc.');
  assert.equal(lines[2].lcsc, 'C25744');
  assert.deepEqual(summary.columns.mpn, ['MFR.Part #']);
  assert.deepEqual(summary.columns.distributors, [], 'a URL column is not a reference');
  assert.equal(summary.purchased_lines, 3);
  assert.equal(summary.placed_parts, 4);
  assert.equal(summary.mpn_share, 0.333);
});

test('part numbers are read under the field names found on 20 open projects', () => {
  // wisweep "Manf#"/"Manuf#", moco "MFR. Part#", SnapEDA "MP" (Cogless, ZEReader); store ids (MLAB UST_ID, SparkFun PROD_ID) are not.
  for (const h of ['Manf#', 'Manuf#', 'MFR. Part#', 'MP', 'Mfr. #', 'MPN', 'Manufacturer PartNo', 'Manufacturer_Part_Number', 'Part Number']) {
    const csv = [`"Refs","Value","Footprint","Qty","DNP","Excluded","${h}","Manuf","UST_ID","PROD_ID"`, '"C1","1u","Capacitor_SMD:C_0603_1608Metric","1","","","CL10A105KO8NNNC","Samsung","5c70984712875079b91f8b53","CONN-13694"'].join('\n');
    const { lines, summary } = buildBom(csv, { variantValues: {} });
    assert.equal(lines[0].mpn, 'CL10A105KO8NNNC', h);
    assert.deepEqual(summary.columns.mpn, [h]);
    assert.deepEqual(summary.columns.manufacturer, ['Manuf']);
    assert.deepEqual(summary.columns.distributors, []);
  }
  for (const h of ['Manf', 'Manuf', 'MPN URL', 'Mpn.Var(*)', 'UST_ID', 'PROD_ID', 'MAXIMUM_PACKAGE_HEIGHT']) {
    const csv = [`"Refs","Value","Footprint","Qty","DNP","Excluded","${h}"`, '"U1","X","Package_SO:SOIC-8","1","","","ABC123"'].join('\n');
    assert.equal(buildBom(csv, { variantValues: {} }).lines[0].mpn, null, h);
  }
});

test('parseCsv handles quotes, commas and empty lines', () => {
  assert.deepEqual(parseCsv('"a","b, c"\n\n"d ""e""",f\n'), [['a', 'b, c'], ['d "e"', 'f']]);
});
