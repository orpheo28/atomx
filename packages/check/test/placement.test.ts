// JLCPCB placement: rotation rules and the CPL written from kicad-cli's placement file (src/analysis/placement.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JLCPCB_ROTATIONS, JLCPCB_ROTATIONS_LEFT_OUT, jlcpcbPlacement, jlcpcbRotationRule, parseKicadPositions } from '../src/analysis/placement.ts';

test('the rule of a footprint: longest match, library ignored, only rules seen in JLCPCB\'s preview', () => {
  const rot = (fp: string) => jlcpcbRotationRule(fp)?.rotation ?? null;
  assert.equal(rot('SOT-23'), 180);
  assert.equal(rot('Package_TO_SOT_SMD:SOT-23-5'), 180);
  assert.equal(rot('SOT-23-6'), null, 'JLCPCB preview: 270, the table says 180: left out');
  assert.equal(rot('SOT-223-3_TabPin2'), 180);
  assert.equal(rot('SOIC-8_3.9x4.9mm_P1.27mm'), 270);
  // Table rules not seen in the preview are withdrawn (3 Dec. 2026): no correction, listed as left out.
  for (const fp of ['SOP-8_3.9x4.9mm_P1.27mm', 'TSSOP-20_4.4x6.5mm_P0.65mm', 'LQFP-48_7x7mm_P0.5mm', 'TSOT-23-5', 'SOT-89-3', 'VSSOP-8_3.0x3.0mm_P0.65mm']) {
    assert.equal(rot(fp), null, fp);
    assert.ok(JLCPCB_ROTATIONS_LEFT_OUT.some((l) => new RegExp(l.pattern.split(', ')[0]).test(fp)), `${fp} listed as left out`);
  }
  for (const fp of ['QFN-16-1EP_3x3mm_P0.5mm_EP1.75x1.75mm', 'CP_Elec_6.3x7.7', 'CP_EIA-3216-18_Kemet-A', 'C_0603_1608Metric', 'R_0402_1005Metric']) assert.equal(rot(fp), null, fp);
  assert.equal(jlcpcbRotationRule('SOT-23')?.evidence, 'jlc_preview');
});

test('every rule is a valid expression, a quarter turn, and observed in JLCPCB\'s preview', () => {
  for (const r of JLCPCB_ROTATIONS) {
    assert.doesNotThrow(() => new RegExp(r.pattern), r.pattern);
    assert.ok([0, 90, 180, 270].includes(r.rotation), r.pattern);
    assert.ok(r.evidence === 'jlc_preview' && r.observations > 0, r.pattern);
  }
  assert.equal(new Set(JLCPCB_ROTATIONS.map((r) => r.pattern)).size, JLCPCB_ROTATIONS.length, 'no duplicate');
});

test('the CPL matches JLCPCB preview on both sides (kicad-jlcpcb-tools truth, corner_case board)', () => {
  // Ref, Package, Rot, Side as kicad-cli writes them; the angle JLCPCB settled on in its preview.
  const csv = [
    'Ref,Val,Package,PosX,PosY,Rot,Side',
    'Q2,BSS138,SOT-23,10,-5,90.000000,top',
    'Q4,BSS138,SOT-23,12,-5,-90.000000,top',
    'U5,AP2112K,SOT-23-5,14,-5,0.000000,top',
    'U2,NE555,SOIC-8_3.9x4.9mm_P1.27mm,16,-5,90.000000,top',
    'Q6,BSS138,SOT-23,18,-5,90.000000,bottom',
    'U3,NE555,SOIC-8_3.9x4.9mm_P1.27mm,20,-5,0.000000,bottom',
    'D2,SS14,D_SMA,22,-5,90.000000,bottom',
    'R3,"10k, 1%",R_0603_1608Metric,24.12345,-5,90.000000,top',
  ].join('\n');
  const observed: Record<string, number> = { Q2: 270, Q4: 90, U5: 180, U2: 0, Q6: 270, U3: 90, D2: 90, R3: 90 };
  const p = jlcpcbPlacement(parseKicadPositions(csv));
  for (const r of p.rows) assert.equal(r.rotation, observed[r.ref], r.ref);
  assert.deepEqual(p.corrected, { jlc_preview: 6 });
  assert.deepEqual(p.by_rule, { '^SOT-23(?!-6)': 4, '^SOIC-': 2 });
  const lines = p.csv.trim().split('\n');
  assert.equal(lines[0], 'Designator,Mid X,Mid Y,Layer,Rotation');
  assert.equal(lines[5], 'Q6,18.000000,-5.000000,Bottom,270');
  assert.equal(lines[8], 'R3,24.123450,-5.000000,Top,90');
});

test('a placement file without the expected columns gives no part', () => {
  assert.deepEqual(parseKicadPositions('Designator,X,Y\nR1,1,2\n'), []);
  assert.deepEqual(parseKicadPositions(''), []);
});
