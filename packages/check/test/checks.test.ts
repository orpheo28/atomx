// Pre-order checks on kicad-happy's outputs, the part-number table, the I²C addresses and the bring-up plan
// (3 Dec. 2026). The kicad-happy JSON below is a reduced copy of what it writes, with the same keys.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildPreOrderChecks, displayNet, parseOhms, voltageFromName } from '../src/analysis/checks.ts';
import { buildBringupPlan, bringupMarkdown } from '../src/analysis/bringup.ts';
import { voltageFromReference } from '../src/analysis/part-voltage.ts';
import { i2cAddressOf, type PinLevel } from '../src/analysis/i2c-addresses.ts';
import { runKicadHappy } from '../src/analysis/kicad-happy.ts';

test('part-number table: fixed voltages read in the reference, adjustable codes left out', () => {
  const v = (s: string) => voltageFromReference(s)?.volts ?? null;
  // The 7 rails kicad-happy took from the name only on 3 Dec. (and the trap of the LMR16006YQ3).
  assert.equal(v('TLV75733PDRVR'), 3.3);
  assert.equal(v('TPS7A2018PDBVR'), 1.8);
  assert.equal(v('TPS7A0533PDBV'), 3.3);
  assert.equal(v('TPS62203DBVR'), 3.3);
  assert.equal(v('TPS61201DRCT'), 3.3);
  assert.equal(v('ISL91127IRNZ'), 3.3);
  assert.equal(v('LMR16006YQ3'), 3.3);
  assert.equal(v('TLV74318PDBVR'), 1.8);
  assert.equal(v('TLV76733DRVR'), 3.3);
  // Three-digit TI codes are hundredths of a volt.
  assert.equal(v('TPS7A20185PDQNR'), 1.85);
  assert.equal(v('TLV755185PDBVR'), 1.85);
  // Adjustable versions and out-of-range codes: nothing.
  for (const adj of ['TLV76701DRVR', 'TLV76780DBVR', 'TPS62200DBVR', 'TPS61200DRCR', 'LMR16006YDDCR', 'LMR16006XDDCR', 'LMR16006YQDDCR', 'ISL91127IRAZ', 'LD1117STR', 'NCP1117STAT3G', 'SPX3819M5-L/TR', 'AP7365-WG-7', 'TLV1117CDCYR', 'LMR54406DBVR']) assert.equal(v(adj), null, adj);
  // Other families, each with its own rule.
  assert.equal(v('MCP1700T-3302E/TT'), 3.3);
  assert.equal(v('MCP1702T-5002E/CB'), 5);
  assert.equal(v('LD1117S33TR'), 3.3);
  assert.equal(v('LD1117S12TR'), 1.2, 'ST: 12 means 1.2 V');
  assert.equal(v('NCP1117ST12T3G'), 12, 'onsemi: 12 means 12 V');
  assert.equal(v('NCP1117ST285T3G'), 2.85);
  assert.equal(v('SPX3819M5-L-3-3/TR'), 3.3);
  assert.equal(v('AP2112K-3.3TRG1'), 3.3);
  assert.equal(v('AP2127K-4.75TRG1'), 4.75);
  assert.equal(v('AP7361C-33E-13'), 3.3);
  assert.equal(v('AP7365-08WG-7'), 0.8);
  assert.equal(v('RT9193-2HGB'), 2.85);
  assert.equal(v('RT9193-33GB'), 3.3);
  assert.equal(v('TLV1117-33CDCYR'), 3.3);
  assert.equal(v('TLV1117LV33DCYR'), 3.3);
  // A symbol name with its library, spaces and lower case.
  assert.equal(v('Regulator_Linear:TLV74318PDBVR'), 1.8);
  assert.equal(v('tlv757 33 pdrvr'), 3.3);
  // Not regulators of the table.
  for (const other of ['LM358', 'TPS62933', 'XL7015', 'AMS1117-3.3', '100nF', '']) assert.equal(v(other), null, other);
  // Every answer says its family and datasheet table.
  const r = voltageFromReference('TPS7A2018PDBVR')!;
  assert.match(r.source, /TPS7A20.*Table 8-1/);
});

test('rail names, net names and resistor values', () => {
  assert.equal(voltageFromName('+3V3'), 3.3);
  assert.equal(voltageFromName('+1V8_RAD'), 1.8);
  assert.equal(voltageFromName('3V_SW'), 3);
  assert.equal(voltageFromName('+24V'), 24);
  assert.equal(voltageFromName('+3.3V'), 3.3);
  assert.equal(voltageFromName('P5V0'), 5);
  assert.equal(voltageFromName('VCC_3V3'), 3.3);
  assert.equal(voltageFromName('-12V'), -12);
  assert.equal(voltageFromName('/abc/+5V'), 5);
  for (const n of ['VDD', 'VBUS', 'GND', '+BATT', 'SDA']) assert.equal(voltageFromName(n), null, n);
  assert.equal(displayNet('/30fc7086-1657/I2C_SDA'), 'I2C_SDA');
  assert.equal(parseOhms('100k 1%'), 100000);
  assert.equal(parseOhms('4k7'), 4700);
  assert.equal(parseOhms('0R'), 0);
});

test('I²C addresses: fixed, set by a pin, unresolved, a whole span, a variant', () => {
  const pins = (m: Record<string, PinLevel>) => (p: string) => m[p] ?? null;
  assert.equal(i2cAddressOf('SHTC3', '', pins({}))?.address, '0x70');
  assert.equal(i2cAddressOf('BME280', '', pins({ SDO: 'gnd' }))?.address, '0x76');
  assert.equal(i2cAddressOf('BME280', '', pins({ SDO: 'vcc' }))?.address, '0x77');
  const open = i2cAddressOf('BME280', '', pins({}))!;
  assert.equal(open.address, null);
  assert.match(open.note, /0x76 ou 0x77/);
  assert.equal(i2cAddressOf('INA219', '', pins({ A1: 'vcc', A0: 'sda' }))?.address, '0x46', 'TI table: A1 = VS, A0 = SDA');
  assert.equal(i2cAddressOf('INA226', '', pins({ A1: 'scl', A0: 'scl' }))?.address, '0x4F');
  assert.equal(i2cAddressOf('ADS1115IDGSR', '', pins({ ADDR: 'scl' }))?.address, '0x4B');
  assert.equal(i2cAddressOf('24C02', 'M24C02-WMN6TP', pins({ E0: 'gnd', E1: 'gnd', E2: 'vcc' }))?.address, '0x54');
  assert.equal(i2cAddressOf('24LC02B', '', pins({}))?.occupies.length, 8, 'A0-A2 not connected: 0x50 to 0x57');
  assert.equal(i2cAddressOf('SHT40-BD1B', '', pins({}))?.address, '0x45');
  assert.equal(i2cAddressOf('SHT4x', '', pins({}))?.address, null, 'generic SHT4x: depends on the variant');
  assert.equal(i2cAddressOf('DRV10987DPWPR', '', pins({}))?.address, '0x52');
  assert.equal(i2cAddressOf('ESP32-C3-WROOM-02', '', pins({})), null, 'not in the table');
  assert.equal(i2cAddressOf('SSD1306', '', pins({})), null, 'not checked on a manufacturer datasheet: left out');
});

// ---------- A reduced kicad-happy schematic output ----------

const pin = (component: string, pin_name = '', pin_type = 'passive', pin_number = '1') => ({ component, pin_name, pin_type, pin_number });
const comp = (reference: string, type: string, value: string, extra: Record<string, unknown> = {}) => ({ reference, type, value, mpn: '', footprint: '', lib_id: '', dnp: false, ...extra });
const reg = (ref: string, value: string, input: string, output: string, extra: Record<string, unknown> = {}) => ({ rule_id: 'PR-DET', category: 'power_management', ref, value, topology: 'LDO', input_rail: input, output_rail: output, ...extra });

function schematic() {
  return {
    components: [
      comp('J1', 'connector', 'Barrel jack'), comp('U1', 'ic', 'LM2596S-5.0'), comp('U2', 'ic', 'TPS62933'), comp('U3', 'ic', 'TLV75733PDRVR'),
      comp('U4', 'ic', 'XIAO-nRF52840'), comp('U5', 'ic', 'SHTC3'), comp('U6', 'ic', 'SHTC3'), comp('U7', 'ic', 'BME280'),
      comp('R1', 'resistor', '22k'), comp('R2', 'resistor', '22k'), comp('R3', 'resistor', '4.7k'), comp('R4', 'resistor', '4.7k'),
      comp('FB1', 'ferrite_bead', '600R'), comp('TP1', 'test_point', 'TP'), comp('J2', 'connector', 'Debug', { dnp: true }),
    ],
    nets: {
      '+12V': { pins: [pin('J1', '1'), pin('U1', 'VIN', 'power_in'), pin('#PWR1', '', 'power_in')] },
      __unnamed_4: { pins: [pin('U1', 'OUT', 'power_out')] },
      '+5V': { pins: [pin('U1', 'FB', 'input'), pin('U2', 'VIN', 'power_in'), pin('TP1')] },
      '+3V3': { pins: [pin('U2', 'SW', 'power_out'), pin('U3', 'VIN', 'power_in'), pin('U4', '3V3', 'power_in'), pin('R1', '', 'passive', '1'), pin('R2', '', 'passive', '1'), pin('FB1', '', 'passive', '1'), pin('J2', '1', 'passive', '1')] },
      '+3V3_A': { pins: [pin('FB1', '', 'passive', '2'), pin('U7', 'VDD', 'power_in'), pin('#PWR2', '', 'power_in')] },
      '+3V3_LDO': { pins: [pin('U3', 'OUT', 'power_out'), pin('U5', 'VDD', 'power_in')] },
      GND: { pins: [pin('U7', 'SDO', 'input'), pin('R3', '', 'passive', '2'), pin('R4', '', 'passive', '2')] },
      '/x/I2C_SDA': { pins: [pin('U4', 'SDA', 'bidirectional'), pin('U5', 'SDA', 'bidirectional'), pin('U6', 'SDA', 'bidirectional'), pin('U7', 'SDA', 'bidirectional'), pin('R1', '', 'passive', '2')] },
      '/x/I2C_SCL': { pins: [pin('U4', 'SCL', 'bidirectional'), pin('U5', 'SCL', 'bidirectional'), pin('U6', 'SCL', 'bidirectional'), pin('U7', 'SCL', 'bidirectional'), pin('R2', '', 'passive', '2')] },
      SDA2: { pins: [pin('U4', 'SDA2', 'bidirectional'), pin('R3', '', 'passive', '1')] },
      SCL2: { pins: [pin('U4', 'SCL2', 'bidirectional'), pin('R4', '', 'passive', '1')] },
    },
    power_symbols: [{ net_name: '+12V' }, { net_name: '+5V' }, { net_name: '+3V3' }, { net_name: '+3V3_A' }, { net_name: 'GND' }, { net_name: 'PCM_CLK_3V3' }],
    rail_voltages: { '+12V': 12, '+5V': 5, '+3V3': 3.389, GND: 0, PCM_CLK_3V3: 3.3 },
    findings: [
      reg('U1', 'LM2596S-5.0', '+12V', '__unnamed_4', { topology: 'switching', fb_net: '+5V', estimated_vout: 5, vref_source: 'fixed_suffix' }),
      reg('U2', 'TPS62933', '+5V', '+3V3', { topology: 'switching', estimated_vout: 3.389, vref_source: 'heuristic', assumed_vref: 0.8, feedback_divider: { r_top: { ref: 'R5', value: '100k 1%' }, r_bottom: { ref: 'R6', value: '30.9k 1%' } } }),
      reg('U3', 'TLV75733PDRVR', '+3V3', '+3V3_LDO'),
      { rule_id: 'PR-DET', ref: 'U9', value: 'AP3032', topology: 'switching', output_rail: null },
      { rule_id: 'PR-001', nets: [] },
    ],
    power_sequencing_validation: {
      power_tree: [{ source: 'U2', rail: '+3V3', enable_type: 'tied_to_rail', enabled_by: '+5V' }, { source: 'U3', rail: '+3V3_LDO', enable_type: 'floating', enabled_by: null }],
      issues: [{ type: 'floating_enable', ref: 'U3', rail: '+3V3_LDO', en_net: '__unnamed_9' }],
    },
    design_analysis: { bus_analysis: { i2c: [{ net: '/x/I2C_SDA', controller: 'U4', pull_ups: [{ ref: 'R1', ohms: 22000, to_rail: '+3V3' }] }] } },
    test_coverage: { debug_connectors: [{ ref: 'J2', value: 'Debug', interface: 'swd', connected_nets: ['+3V3', 'SWDIO', '__unnamed_3'] }] },
  };
}

const gate = {
  overall_status: 'FAIL',
  checks: [
    { category: 'routing', check_id: 'routing_completeness', status: 'fail', message: '2 unrouted net(s) out of 40' },
    { category: 'bom', check_id: 'mpn_coverage', status: 'fail', message: '7 component(s) missing MPN' },
    { category: 'consistency', check_id: 'component_count', status: 'fail', message: 'Component count mismatch', details: { schematic_placeable: 70, pcb_footprints: 58, difference: 12 } },
    { category: 'documentation', check_id: 'revision_marking', status: 'pass', message: 'Revision marking found' },
    { category: 'thermal', check_id: 'thermal_risk', status: 'skip', message: 'Thermal analysis not provided' },
  ],
};

function build(drcRan = true) {
  return buildPreOrderChecks({ schematic: schematic(), pcb: { footprints: [] }, gate, tool: { commit: '6b9767e', ran: true, ms: 300, errors: [] }, drcRan });
}

test('rails: calculated, read in the reference, assumed, filtered through a ferrite, and their order', () => {
  const c = build();
  const rail = (n: string) => c.rails.find((r) => r.net === n)!;
  assert.equal(c.regulators_found, 4, 'the AP3032 (no output) is counted as found, not measured');
  assert.ok(!c.rails.some((r) => r.net === 'PCM_CLK_3V3'), 'a power symbol on a signal net is not a rail');
  // LM2596: its OUT pin is the switch node, the rail is the named net on FB.
  assert.equal(rail('+5V').expected_v, 5);
  assert.equal(rail('+5V').provenance, 'reference');
  assert.equal(rail('+5V').level, 'calculated');
  assert.match(rail('+5V').how, /broche FB/);
  // TPS62933: kicad-happy's Vref is a guess, so the value is assumed, and the gap to the name is shown.
  assert.equal(rail('+3V3').expected_v, 3.389);
  assert.equal(rail('+3V3').level, 'assumed');
  assert.ok(Math.abs(rail('+3V3').gap_pct! - 2.697) < 0.01);
  // TLV75733: kicad-happy gives nothing, the part-number table gives 3.3 V.
  assert.equal(rail('+3V3_LDO').expected_v, 3.3);
  assert.equal(rail('+3V3_LDO').provenance, 'reference');
  assert.match(rail('+3V3_LDO').how, /TLV757P/);
  // +3V3_A comes from +3V3 through FB1.
  assert.deepEqual(rail('+3V3_A').derived_from, { net: '+3V3', via: 'FB1' });
  assert.equal(rail('+3V3_A').expected_v, 3.389);
  // External supply first, then down the tree (U2 is enabled by +5V and fed by it).
  assert.equal(rail('+12V').order, 0);
  assert.equal(rail('+5V').order, 1);
  assert.equal(rail('+3V3').order, 2);
  assert.equal(rail('+3V3_LDO').order, 3);
  assert.equal(rail('+3V3_A').order, 2);
  assert.deepEqual(c.rails.map((r) => r.order), [...c.rails.map((r) => r.order)].sort((a, b) => a - b));
  // Tolerances: ±5 % deduced, ±10 % assumed.
  assert.equal(rail('+5V').tolerance_pct, 5);
  assert.equal(rail('+3V3').tolerance_pct, 10);
});

test('findings: each with a source and a level, nothing verified without proof', () => {
  const c = build();
  const f = (id: string) => c.findings.find((x) => x.id === id);
  for (const x of c.findings) {
    assert.ok(['kicad-happy', 'kicad', 'atomx'].includes(x.source), x.id);
    assert.ok(['verified', 'calculated', 'assumed'].includes(x.level), x.id);
    assert.ok(x.reason.length > 10, x.id);
    // The English version exists and is English (for the plan, the MCP and the reports to authors).
    assert.ok(x.en.title && x.en.reason.length > 10, x.id);
    assert.doesNotMatch(x.en.title + x.en.reason, /[àâçéèêîôùû«»]/, x.id);
  }
  for (const r of c.rails) assert.doesNotMatch(r.how_en, /[àâçéèêîôùû«»]/, r.net);
  // Gap to the name: shown, not an error.
  assert.equal(f('rail-gap:+3V3')?.severity, 'info');
  assert.equal(f('rail-gap:+3V3')?.level, 'assumed');
  // Rails without a measuring point: +12V reaches J1, +5V reaches TP1, +3V3 only a DNP connector.
  assert.equal(f('rail-access:+12V'), undefined);
  assert.equal(f('rail-access:+5V'), undefined);
  assert.equal(f('rail-access-dnp:+3V3')?.severity, 'info');
  assert.equal(f('rail-access:+3V3_LDO')?.severity, 'warning');
  assert.equal(f('rail-access:+3V3_LDO')?.level, 'verified');
  // Sequencing: kicad-happy's floating enable.
  assert.equal(f('sequencing:floating_enable:U3')?.source, 'kicad-happy');
  // I²C: two SHTC3 on one bus, weak pull-ups, a bus pulled to ground, the BME280 address read from SDO.
  assert.equal(f('i2c-conflict:/X/I2C_X:0x70')?.severity, 'error');
  assert.equal(f('i2c-pullup-weak:/x/I2C_SDA')?.severity, 'warning');
  assert.equal(f('i2c-pullup-ground:SDA2')?.severity, 'warning');
  const bus = c.i2c.find((b) => b.sda === '/x/I2C_SDA')!;
  assert.equal(bus.name, 'I2C_SDA / I2C_SCL');
  assert.equal(bus.devices.find((d) => d.ref === 'U4')?.role, 'controller');
  assert.equal(bus.devices.find((d) => d.ref === 'U7')?.address, '0x76');
  assert.equal(bus.pullups.find((p) => p.line === 'SDA')?.ohms, 22000);
  // Gate: the BOM part and the routing (the DRC counts it) are not repeated; skipped checks are not shown.
  const kept = c.gate!.checks.filter((x) => x.kept).map((x) => x.id);
  assert.deepEqual(kept, ['component_count', 'revision_marking']);
  assert.match(f('gate:consistency:component_count')!.reason, /70 composants.*58 empreintes/);
  assert.ok(build(false).gate!.checks.find((x) => x.id === 'routing_completeness')!.kept, 'without DRC, the routing check is kept');
  // Never shown as verified: a value taken from a name or from a guessed reference voltage.
  for (const r of c.rails) if (r.provenance === 'name' || r.how.includes('supposée')) assert.equal(r.level, 'assumed', r.net);
  assert.ok(c.limits.some((l) => /Aucune carte mesurée/.test(l)));
});

test('no schematic output: no checks, and the reason', () => {
  const c = buildPreOrderChecks({ schematic: null, pcb: null, gate: null, tool: { commit: null, ran: true, ms: 10, errors: ['kicad-happy (schéma) a échoué (code 1) : boom.'] }, drcRan: false });
  assert.equal(c.rails.length, 0);
  assert.deepEqual(c.limits, ['kicad-happy (schéma) a échoué (code 1) : boom.']);
});

test('bring-up plan: order, windows, probes, addresses, programming, what is not deduced', () => {
  const c = build();
  const plan = buildBringupPlan(c, { board: 'demo', source: { url: 'https://github.com/a/b', commit: 'abcdef1234' }, now: new Date('2026-12-03T12:00:00Z') });
  assert.deepEqual(plan.steps.map((s) => s.name), c.rails.map((r) => r.name));
  const s5 = plan.steps.find((s) => s.net === '+5V')!;
  assert.equal(s5.expect_v, 5);
  assert.equal(s5.min_v, 4.75);
  assert.equal(s5.max_v, 5.25);
  assert.equal(s5.probe, 'TP1');
  assert.equal(plan.steps.find((s) => s.net === '+3V3_LDO')!.probe, 'no test point: to add');
  assert.match(plan.steps.find((s) => s.net === '+3V3')!.probe, /^J2 pin 1 \(not mounted/);
  assert.match(plan.steps.find((s) => s.net === '+3V3')!.how, /assumed by kicad-happy/);
  assert.equal(plan.i2c[0].devices.find((d) => d.ref === 'U5')?.address, '0x70');
  assert.equal(plan.programming[0].interface, 'swd');
  assert.ok(plan.not_deduced.some((n) => /\+3V3_LDO: no test point/.test(n)));
  const md = bringupMarkdown(plan);
  assert.match(md, /^# Bring-up plan: demo/);
  assert.match(md, /\| Step \| Order \| Rail \| Expected \| Window/);
  assert.match(md, /kicad-happy `6b9767e` \(MIT, Andrew Klofas\)/);
  assert.match(md, /no board has been measured/);
  assert.doesNotMatch(md, /[àéèù]/, 'the plan is in English');
});

test('kicad-happy that cannot run or fails: no exception, the reason in plain words', async () => {
  const none = await runKicadHappy({ sch: '/x.kicad_sch', pcb: null, outDir: mkdtempSync(join(tmpdir(), 'kh-')), install: null });
  assert.equal(none.ran, false);
  assert.match(none.errors[0], /pas installé/);
  const dir = mkdtempSync(join(tmpdir(), 'kh-'));
  writeFileSync(join(dir, 'x.kicad_sch'), '(kicad_sch)');
  const failing = await runKicadHappy({ sch: join(dir, 'x.kicad_sch'), pcb: join(dir, 'x.kicad_pcb'), outDir: join(dir, 'out'), install: { dir, python: '/usr/bin/false', commit: null } });
  assert.equal(failing.ran, true);
  assert.equal(failing.schematic, null);
  assert.equal(failing.gate, null);
  assert.match(failing.errors[0], /kicad-happy \(schéma\) a échoué/);
});

test('two regulators on one rail: both kept, said, and an assembly option when one is not mounted', () => {
  const sch = {
    findings: [
      { rule_id: 'PR-DET', ref: 'U1', value: 'LMR16006YQ3', topology: 'switching', input_rail: 'VM', output_rail: '+3V3' },
      { rule_id: 'PR-DET', ref: 'U2', value: 'AMS1117-3.3', topology: 'LDO', input_rail: '+5V', output_rail: '+3V3', estimated_vout: 3.3, vref_source: 'fixed_suffix' },
    ],
    components: [
      { reference: 'U1', type: 'ic', value: 'LMR16006YQ3' },
      { reference: 'U2', type: 'ic', value: 'AMS1117-3.3', dnp: true },
    ],
    nets: { '+3V3': { pins: [{ component: 'U1', pin_name: 'SW', pin_number: '1', pin_type: 'power_out' }, { component: 'U2', pin_name: 'VO', pin_number: '2', pin_type: 'power_out' }] } },
    power_symbols: [{ net_name: '+3V3' }],
  };
  const c = buildPreOrderChecks({ schematic: sch, pcb: null, gate: null, tool: { commit: null, ran: true, ms: 0, errors: [] }, drcRan: false });
  const rails = c.rails.filter((r) => r.net === '+3V3');
  assert.equal(rails.length, 1);
  assert.equal(rails[0].regulator?.ref, 'U1');
  assert.deepEqual(rails[0].also_from?.map((x) => [x.ref, x.dnp]), [['U2', true]]);
  const f = c.findings.find((x) => x.id.startsWith('rail-two-regulators:+3V3'));
  assert.equal(f?.severity, 'info', 'U2 is not mounted: an assembly option');
  assert.match(f!.en.reason, /U2 \(AMS1117-3\.3, from \+5V, not mounted\)/);
  sch.components[1].dnp = false;
  const both = buildPreOrderChecks({ schematic: sch, pcb: null, gate: null, tool: { commit: null, ran: true, ms: 0, errors: [] }, drcRan: false });
  assert.equal(both.findings.find((x) => x.id.startsWith('rail-two-regulators:'))?.severity, 'warning', 'two mounted outputs tied: to check');
});
