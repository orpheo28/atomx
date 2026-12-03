// The pre-filled BOM and the grouped questions (3 Dec. 2026), on values read in open projects.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyLine, withPrefill, type BomLine } from '../src/analysis/bom.ts';
import { MARKER_CONFIRM, MARKER_STANDARD, parseCapacitance, parseResistance, type PrefillKind } from '../src/analysis/prefill.ts';
import { bomQuestions } from '../src/analysis/questions.ts';

function line(refs: string[], value: string, fp: string, extra: Partial<{ mpn: string; lcsc: string }> = {}): BomLine {
  const [lib, name] = fp.includes(':') ? [fp.slice(0, fp.indexOf(':')), fp.slice(fp.indexOf(':') + 1)] : [null, fp];
  const draft = {
    refs, qty: refs.length, value, footprint: name, footprint_lib: lib, dnp: false, excluded: false,
    mpn: extra.mpn ?? null, manufacturer: null, lcsc: extra.lcsc ?? null, distributors: [],
    package: /(0402|0603|0805|1206|1210|2010|2512)/.exec(name)?.[1] ?? /(0402|0603|0805|1206)/.exec(value)?.[1] ?? null,
  };
  const { excluded: _e, ...rest } = draft;
  return withPrefill({ ...rest, ...classifyLine(draft, { variantValues: {} }) });
}

test('resistance and capacitance values as written in schematics', () => {
  assert.equal(parseResistance('4k7'), 4700);
  assert.equal(parseResistance('49r9'), 49.9);
  assert.equal(parseResistance('100kΩ'), 100000);
  assert.equal(parseResistance('0R'), 0);
  assert.equal(parseResistance('470'), 470);
  assert.equal(parseResistance('TODO'), null);
  assert.ok(Math.abs(parseCapacitance('100n')! - 100e-9) < 1e-15);
  assert.ok(Math.abs(parseCapacitance('2u2')! - 2.2e-6) < 1e-12);
  assert.ok(Math.abs(parseCapacitance('10uF')! - 10e-6) < 1e-12);
  assert.equal(parseCapacitance('0.1'), null, 'a bare number is ambiguous');
});

const CASES: { refs: string[]; value: string; fp: string; kind: PrefillKind; proposal?: string | RegExp; missing?: RegExp }[] = [
  // Standard specifications: full, marked as proposed, no reference.
  { refs: ['R1'], value: '10k', fp: 'Resistor_SMD:R_0603_1608Metric', kind: 'standard', proposal: '10 kΩ, 0603, 1 %, 1/10 W, couche épaisse' },
  { refs: ['R2'], value: '49r9 0.1%', fp: 'Resistor_SMD:R_0402_1005Metric', kind: 'standard', proposal: '49,9 Ω, 0402, 0,1 %, 1/16 W, couche épaisse' },
  { refs: ['R3'], value: '0R', fp: 'Resistor_SMD:R_0805_2012Metric', kind: 'standard', proposal: '0 Ω (pont), 0805, couche épaisse' },
  { refs: ['C1'], value: '100n', fp: 'Capacitor_SMD:C_0603_1608Metric', kind: 'standard', proposal: '100 nF, 0603, X7R, 16 V' },
  { refs: ['C2'], value: '22pF', fp: 'Capacitor_SMD:C_0402_1005Metric', kind: 'standard', proposal: '22 pF, 0402, C0G, 50 V' },
  { refs: ['C3'], value: '10uF/25V', fp: 'Capacitor_SMD:C_0805_2012Metric', kind: 'standard', proposal: '10 µF, 0805, X5R, 25 V' },
  { refs: ['D1'], value: 'LED green', fp: 'LED_SMD:LED_0603_1608Metric', kind: 'standard', proposal: 'LED verte, 0603' },
  { refs: ['J1'], value: 'Conn_01x04', fp: 'Connector_PinHeader_2.54mm:PinHeader_1x04_P2.54mm_Vertical', kind: 'standard', proposal: 'Barrette mâle 1 × 4, pas 2,54 mm, droite' },
  // Not standard: electrolytic, too large for the package, unreadable value.
  { refs: ['C4'], value: '470uF', fp: 'Capacitor_SMD:CP_Elec_8x10', kind: 'question' },
  { refs: ['C5'], value: '4.7u', fp: 'Capacitor_SMD:C_0402_1005Metric', kind: 'question' },
  { refs: ['C5'], value: '10uF/6.3V/20%/X5R/C0402', fp: 'OLIMEX_RLC-FP:C_0402_5MIL_DWS', kind: 'standard', proposal: '10 µF, 0402, X5R, 6,3 V, 20 %' },
  { refs: ['R4'], value: 'TODO', fp: 'Resistor_SMD:R_0402_1005Metric', kind: 'question' },
  // A part named in the value, with the package from the footprint, to confirm.
  { refs: ['U1'], value: 'AMS1117-3.3', fp: 'Package_TO_SOT_SMD:SOT-223-3_TabPin2', kind: 'named_part', proposal: 'AMS1117-3.3, boîtier SOT-223-3' },
  { refs: ['U2'], value: 'IC_ETH_PHY_LAN8742A', fp: 'Package_DFN_QFN:QFN-24-1EP_4x4mm_P0.5mm', kind: 'named_part', proposal: 'LAN8742A, boîtier QFN-24' },
  { refs: ['U3'], value: 'STM32F103C8Tx', fp: 'Package_QFP:LQFP-48_7x7mm_P0.5mm', kind: 'named_part', missing: /suffixe/ },
  { refs: ['D7'], value: 'D7_LED', fp: 'lib:custom', kind: 'question' },
  // A model read in the footprint.
  { refs: ['J2'], value: 'Conn_01x02', fp: 'Connector_JST:JST_PH_B2B-PH-K_1x02_P2.00mm_Vertical', kind: 'footprint_model', proposal: /^JST PH B2B-PH-K \(lu dans l’empreinte\), 2 contacts, pas 2,00 mm, vertical$/ },
  // Nothing to buy.
  { refs: ['TP1'], value: 'TestPoint', fp: 'TestPoint:TestPoint_Pad_D1.0mm', kind: 'excluded' },
  { refs: ['H1'], value: 'MountingHole', fp: 'MountingHole:MountingHole_3.2mm_M3', kind: 'excluded' },
  // Already identified in the file.
  { refs: ['U4'], value: 'MCU', fp: 'Package_QFP:LQFP-48', kind: 'identified' },
];

for (const c of CASES) {
  test(`pre-fill: « ${c.value} » (${c.fp.split(':')[1]}) → ${c.kind}`, () => {
    const l = line(c.refs, c.value, c.fp, c.kind === 'identified' ? { mpn: 'STM32F103C8T6' } : {});
    assert.equal(l.prefill.kind, c.kind, JSON.stringify(l.prefill));
    if (typeof c.proposal === 'string') assert.equal(l.prefill.proposal, c.proposal);
    if (c.proposal instanceof RegExp) assert.match(l.prefill.proposal ?? '', c.proposal);
    if (c.missing) assert.ok(l.prefill.missing.some((m) => c.missing!.test(m)), l.prefill.missing.join(' ; '));
    if (c.kind === 'standard') assert.equal(l.prefill.marker, MARKER_STANDARD);
    if (c.kind === 'named_part' || c.kind === 'footprint_model') assert.equal(l.prefill.marker, MARKER_CONFIRM);
  });
}

test('no reference is made up: a standard proposal names no manufacturer part number', () => {
  for (const c of CASES.filter((x) => x.kind === 'standard')) {
    const l = line(c.refs, c.value, c.fp);
    assert.equal(l.mpn, null);
    assert.doesNotMatch(l.prefill.proposal ?? '', /\b[A-Z]{2,}\d{3,}[A-Z0-9-]*\b/, 'no part number in a default specification');
  }
});

test('a value that is not a value is red, not green: « TODO » on a 0402 resistor', () => {
  const l = line(['R8'], 'TODO', 'Resistor_SMD:R_0402_1005Metric');
  assert.equal(l.status, 'bad');
  assert.equal(l.cause, 'generic_value');
  const odd = line(['C6'], '4.7u', 'Capacitor_SMD:C_0402_1005Metric');
  assert.equal(odd.status, 'warn', '4,7 µF does not fit the default 0402 range: to specify');
});

test('a model read in the footprint turns a red line orange', () => {
  const l = line(['J2'], 'Conn_01x02', 'Connector_JST:JST_PH_B2B-PH-K_1x02_P2.00mm_Vertical');
  assert.equal(l.status, 'warn');
  assert.equal(l.cause, 'footprint_model');
});

test('questions are grouped by family, value and footprint; proposals are one click per kind', () => {
  const bom = [
    line(['SW1'], 'SW_Push', 'kbd:keyswitch_cherrymx_hotswap'),
    line(['SW2'], 'SW_Push', 'kbd:keyswitch_cherrymx_hotswap'),
    line(['SW3'], 'SW_Push', 'kbd:keyswitch_cherrymx_hotswap'),
    line(['Y1'], '8MHz', 'Crystal:Crystal_SMD_3225-4Pin_3.2x2.5mm'),
    line(['R1'], '10k', 'Resistor_SMD:R_0603_1608Metric'),
    line(['R2'], '10k', 'Resistor_SMD:R_0603_1608Metric'),
    line(['R3'], '4k7', 'Resistor_SMD:R_0603_1608Metric'),
    line(['C1'], '100n', 'Capacitor_SMD:C_0603_1608Metric'),
    line(['U1'], 'AMS1117-3.3', 'Package_TO_SOT_SMD:SOT-223-3_TabPin2'),
    line(['J2'], 'Conn_01x02', 'Connector_JST:JST_PH_B2B-PH-K_1x02_P2.00mm_Vertical'),
    line(['L1'], '4.7uH', 'Inductor_SMD:L_1210_3225Metric'),
    line(['TP1'], 'TestPoint', 'TestPoint:TestPoint_Pad_D1.0mm'),
  ];
  const qs = bomQuestions(bom);
  const ids = qs.map((q) => q.id);
  // Three switches of the same value and footprint: one blocking question, not three.
  const sw = qs.filter((q) => q.refs?.includes('SW1'));
  assert.equal(sw.length, 1);
  assert.deepEqual(sw[0].refs, ['SW1', 'SW2', 'SW3']);
  assert.ok(sw[0].blocking && sw[0].id.startsWith('ligne-'));
  assert.ok(qs.some((q) => q.refs?.includes('Y1') && q.blocking));
  // Proposals: one question per kind, with one item per distinct part.
  const std = qs.find((q) => q.id === 'propositions-standard')!;
  assert.equal(std.blocking, false);
  assert.equal(std.items?.length, 3, '10k 0603 (R1, R2), 4k7 0603, 100n 0603');
  assert.deepEqual(std.items?.find((i) => i.value === '10k')?.refs, ['R1', 'R2']);
  assert.equal(std.proposed, std.options?.[0]);
  assert.ok(ids.includes('propositions-pieces'));
  assert.ok(ids.includes('propositions-modeles'));
  // The inductor has nothing to propose: asked in the "to choose" bundle, not blocking.
  assert.ok(qs.find((q) => q.id === 'lignes-passifs')?.refs?.includes('L1'));
  // The test point is set aside: no question mentions it.
  assert.ok(!qs.some((q) => q.refs?.includes('TP1')));
  // 12 lines with something to buy → 2 blocking questions and 4 one-click bundles.
  assert.equal(qs.filter((q) => q.blocking).length, 2);
  assert.equal(qs.length, 6);
});

test('beyond 12 open groups, the rest is asked once', () => {
  const bom = Array.from({ length: 15 }, (_, i) => line([`U${i + 1}`], `Module ${i + 1}`, `lib:custom_${i + 1}`));
  const qs = bomQuestions(bom);
  assert.equal(qs.filter((q) => q.id.startsWith('ligne-')).length, 12);
  assert.equal(qs.find((q) => q.id === 'lignes-autres')?.items?.length, 3);
});
