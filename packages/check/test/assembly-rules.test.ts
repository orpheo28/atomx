// The assembly rules of an EMS (assembly-rules.ts) on minimal synthetic boards: each rule once where it applies and once
// where it does not. The geometry reader is checked against KiCad's own pad positions on the example boards (see
// board-geometry.ts); here, only the configurations matter.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assemblyRuleFindings, ASSEMBLY_RULES } from '../src/analysis/assembly-rules.ts';
import { discTouchesPad, readBoardGeometry, rotate } from '../src/analysis/board-geometry.ts';
import { buildBom } from '../src/analysis/bom.ts';
import { readKicadPcb } from '../src/analysis/pcb.ts';

const pad = (num: string, x: number, y: number, w: number, h: number, o: { shape?: string; type?: string; layers?: string; extra?: string } = {}) =>
  `(pad "${num}" ${o.type ?? 'smd'} ${o.shape ?? 'rect'} (at ${x} ${y}) (size ${w} ${h}) (layers ${o.layers ?? '"F.Cu" "F.Paste" "F.Mask"'})${o.extra ?? ''})`;
const fp = (name: string, ref: string, x: number, y: number, body: string, o: { layer?: string; attr?: string; angle?: number } = {}) =>
  `(footprint "${name}" (layer "${o.layer ?? 'F.Cu'}") (at ${x} ${y}${o.angle ? ` ${o.angle}` : ''}) (attr ${o.attr ?? 'smd'}) (property "Reference" "${ref}" (at 0 -2 0) (layer "F.SilkS") (hide yes)) ${body})`;
const board = (body: string, setup = '') => `(kicad_pcb (version 20260206) (generator "pcbnew")
  (layers (0 "F.Cu" signal) (2 "B.Cu" signal) (25 "Edge.Cuts" user))
  (setup ${setup} (pcbplotparams (mode 1)))
  ${body}
  (gr_rect (start 0 0) (end 50 50) (layer "Edge.Cuts"))
)`;
const via = (x: number, y: number, extra = '') => `(via (at ${x} ${y}) (size 0.6) (drill 0.3) (layers "F.Cu" "B.Cu") ${extra} (net 1))`;
const run = (pcb: string) => assemblyRuleFindings({ pcb, board: readKicadPcb(pcb), bom: null });
const ids = (pcb: string) => run(pcb).map((f) => f.id);

const R0603 = (ref: string, x: number, y: number, o = {}) => fp('Resistor_SMD:R_0603_1608Metric', ref, x, y, pad('1', -0.8, 0, 0.8, 0.95) + pad('2', 0.8, 0, 0.8, 0.95), o);

// 3 × 3 balls, 0.8 mm pitch, 0.4 mm pads, centred on the footprint.
const BALLS = ['A1', 'A2', 'A3', 'B1', 'B2', 'B3', 'C1', 'C2', 'C3'];
const bga = (ref: string, x: number, y: number, extra = '', ball = (n: string, bx: number, by: number) => pad(n, bx, by, 0.4, 0.4, { shape: 'circle' })) =>
  fp('Package_BGA:BGA-9_2.4x2.4mm_Layout3x3_P0.8mm', ref, x, y, BALLS.map((n, i) => ball(n, -0.8 + (i % 3) * 0.8, -0.8 + Math.floor(i / 3) * 0.8)).join(' ') + extra);

// A QFN-16 (0.5 mm pitch) with a 1.7 mm exposed pad: `ep` is the exposed pad and its paste.
const qfnPins = Array.from({ length: 16 }, (_, i) => {
  const k = i % 4, side = Math.floor(i / 4);
  const t = -0.75 + k * 0.5;
  const [x, y] = [[-1.45, t], [t, 1.45], [1.45, -t], [-t, -1.45]][side];
  return pad(String(i + 1), x, y, side % 2 ? 0.25 : 0.7, side % 2 ? 0.7 : 0.25);
}).join(' ');
const qfn = (ref: string, x: number, y: number, ep: string) => fp('Package_DFN_QFN:QFN-16-1EP_3x3mm_P0.5mm_EP1.7x1.7mm', ref, x, y, qfnPins + ep);

test('every rule has an id prefix, and every finding is an AtomX warning on the assembly topic', () => {
  assert.equal(new Set(ASSEMBLY_RULES).size, 8);
  const all = run(board(R0603('R1', 10, 10) + via(9.2, 10)));
  assert.ok(all.length > 0);
  for (const f of all) {
    assert.ok(ASSEMBLY_RULES.some((r) => f.id.startsWith(r)), f.id);
    assert.deepEqual([f.topic, f.severity, f.level, f.source], ['assembly', 'warning', 'verified', 'atomx']);
    assert.ok(f.en.title && f.en.reason && f.title && f.reason);
  }
});

test('geometry: pads turn with their footprint as in KiCad, and a point inside a pad is inside', () => {
  assert.deepEqual(rotate({ x: 1, y: 0 }, 90), { x: 6.123233995736766e-17, y: -1 });
  const g = readBoardGeometry(board(R0603('R1', 10, 10, { angle: 90 })));
  const p1 = g.footprints[0].pads.find((p) => p.num === '1')!;
  // KiCad: (−0.8, 0) turned by 90° → (0, +0.8).
  assert.ok(Math.abs(p1.x - 10) < 1e-9 && Math.abs(p1.y - 10.8) < 1e-9);
  assert.equal(discTouchesPad(p1, { x: p1.x, y: p1.y }, 0), true);
  assert.equal(discTouchesPad(p1, { x: p1.x + 2, y: p1.y }, 0), false);
});

test('via in the paste: an open via inside a pad is reported; beside the pad, or filled, it is not', () => {
  const inPad = run(board(R0603('R1', 10, 10) + via(9.2, 10)));
  const f = inPad.find((x) => x.id === 'assembly-via-in-paste')!;
  assert.deepEqual(f.refs, ['R1']);
  assert.match(f.en.reason, /1 via sits inside a paste opening.*R1/);
  // Dog-bone: the via beside the pad.
  assert.ok(!ids(board(R0603('R1', 10, 10) + via(9.2, 11.2))).includes('assembly-via-in-paste'));
  // Filled, capped, plugged on the pad's side, or filled by the board's default: not reported.
  for (const extra of ['(filling yes)', '(capping yes)', '(plugging (front yes) (back none))']) {
    assert.ok(!ids(board(R0603('R1', 10, 10) + via(9.2, 10, extra))).includes('assembly-via-in-paste'), extra);
  }
  assert.ok(!ids(board(R0603('R1', 10, 10) + via(9.2, 10), '(filling yes)')).includes('assembly-via-in-paste'));
  // Plugged on the other side only: still open on the pad's side.
  assert.ok(ids(board(R0603('R1', 10, 10) + via(9.2, 10, '(plugging (front no) (back yes))'))).includes('assembly-via-in-paste'));
  // A part not mounted (DNP) gets no paste.
  assert.ok(!ids(board(R0603('R1', 10, 10, { attr: 'smd dnp' }) + via(9.2, 10))).includes('assembly-via-in-paste'));
});

test('via in the paste: under a ball, the X-ray risk is said; between the squares of a thermal pad, nothing', () => {
  const f = run(board(bga('U1', 20, 20) + via(20, 20))).find((x) => x.id === 'assembly-via-in-paste')!;
  assert.match(f.en.reason, /under balls/);
  // Exposed pad without paste, four paste squares, a via in the middle between them (as the assembler advises).
  const squares = [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]].map(([x, y]) => pad('', x, y, 0.6, 0.6, { layers: '"F.Paste"' })).join(' ');
  const between = board(qfn('U2', 30, 30, pad('17', 0, 0, 1.7, 1.7, { layers: '"F.Cu" "F.Mask"' }) + squares) + via(30, 30));
  assert.deepEqual(ids(between), []);
  // The same via under a square.
  const under = run(board(qfn('U2', 30, 30, pad('17', 0, 0, 1.7, 1.7, { layers: '"F.Cu" "F.Mask"' }) + squares) + via(30.45, 30.45)));
  assert.match(under.find((x) => x.id === 'assembly-via-in-paste')!.en.reason, /thermal pad keeps its vias/);
});

test('via in the paste: holes drawn inside a footprint (connector pegs, a library\'s thermal vias) are not reported', () => {
  const peg = fp('Connector:USB_Micro-B', 'J1', 10, 10, pad('6', 0, 0, 2, 2) + pad('6', 0, 0, 1.2, 1.2, { type: 'thru_hole', shape: 'circle', layers: '"*.Cu" "*.Mask"', extra: ' (drill 0.7)' }) + pad('1', 3, 0, 0.4, 1.4) + pad('2', 3.65, 0, 0.4, 1.4));
  assert.deepEqual(ids(board(peg)), []);
});

test('thermal pad: one paste opening of its full size is reported; squares or a reduced opening are not', () => {
  const full = run(board(qfn('U2', 30, 30, pad('17', 0, 0, 1.7, 1.7))));
  const f = full.find((x) => x.id === 'assembly-thermal-pad-paste')!;
  assert.deepEqual(f.refs, ['U2']);
  assert.match(f.en.reason, /leadless package \(QFN, DFN\)/);
  const squares = [[-0.45, -0.45], [0.45, 0.45]].map(([x, y]) => pad('', x, y, 0.6, 0.6, { layers: '"F.Paste"' })).join(' ');
  assert.ok(!ids(board(qfn('U2', 30, 30, pad('17', 0, 0, 1.7, 1.7, { layers: '"F.Cu" "F.Mask"' }) + squares))).includes('assembly-thermal-pad-paste'));
  assert.ok(!ids(board(qfn('U2', 30, 30, pad('17', 0, 0, 1.7, 1.7, { extra: ' (solder_paste_margin_ratio -0.2)' })))).includes('assembly-thermal-pad-paste'));
  // A resistor has no centre pad.
  assert.deepEqual(ids(board(R0603('R1', 10, 10))), []);
});

test('silkscreen under a BGA: a line across the ball field is reported; an outline around the body is not', () => {
  const across = board(bga('U1', 20, 20, '(fp_line (start -1 0) (end 1 0) (stroke (width 0.12) (type solid)) (layer "F.SilkS"))'));
  const f = run(across).find((x) => x.id === 'assembly-silk-under-bga')!;
  assert.deepEqual(f.refs, ['U1']);
  // The ball field is about 2 mm wide: an outline at 1.6 mm from the centre stays outside it.
  const outline = board(bga('U1', 20, 20, '(fp_rect (start -1.6 -1.6) (end 1.6 1.6) (stroke (width 0.12) (type solid)) (fill no) (layer "F.SilkS"))'));
  assert.ok(!ids(outline).includes('assembly-silk-under-bga'));
  // Board text on the silkscreen in the middle of the field, and the same on the fabrication layer.
  assert.ok(ids(board(bga('U1', 20, 20) + '(gr_text "X" (at 20.2 20.1) (layer "F.SilkS") (effects (font (size 1 1))))')).includes('assembly-silk-under-bga'));
  assert.ok(!ids(board(bga('U1', 20, 20) + '(gr_text "X" (at 20.2 20.1) (layer "F.Fab") (effects (font (size 1 1))))')).includes('assembly-silk-under-bga'));
});

test('BGA without mask between the balls: reported with dog-bone vias, not with vias in the pads or with a mask web', () => {
  // A mask margin of 0.25 mm makes 0.9 mm openings at a 0.8 mm pitch: they overlap.
  const open = (n: string, bx: number, by: number) => pad(n, bx, by, 0.4, 0.4, { shape: 'circle', extra: ' (solder_mask_margin 0.25)' });
  const dogbone = run(board(bga('U1', 20, 20, '', open) + via(20.4, 20.4)));
  const f = dogbone.find((x) => x.id === 'assembly-bga-mask-open')!;
  assert.deepEqual(f.refs, ['U1']);
  assert.match(f.en.reason, /1 via beside the pads/);
  // Vias in the pads (and filled, so that the via rule is quiet too): what the assembler asks for.
  assert.deepEqual(ids(board(bga('U1', 20, 20, '', open) + via(20, 20, '(filling yes)'))), []);
  // A mask web between the balls (no margin): the dog-bone via is fine.
  assert.ok(!ids(board(bga('U1', 20, 20) + via(20.4, 20.4))).includes('assembly-bga-mask-open'));
  // A track leaving a ball, mask removed.
  const track = '(segment (start 20.8 20.8) (end 23 23) (width 0.1) (layer "F.Cu") (net 1))';
  assert.match(run(board(bga('U1', 20, 20, '', open) + track)).find((x) => x.id === 'assembly-bga-mask-open')!.en.reason, /1 track leaves the balls/);
});

test('one footprint for two packages: stacked pads with paste or two chip sizes in the name; not copper shapes or metric codes', () => {
  // A 0603/0805 combination: each pin drawn twice, both with paste.
  const combo = fp('Lib:R_combo', 'R5', 10, 10, pad('1', -0.8, 0, 0.8, 0.95) + pad('1', -0.95, 0, 1.0, 1.3) + pad('2', 0.8, 0, 0.8, 0.95) + pad('2', 0.95, 0, 1.0, 1.3));
  const f = run(board(combo)).find((x) => x.id === 'assembly-dual-footprint')!;
  assert.deepEqual(f.refs, ['R5']);
  assert.match(f.en.reason, /R5 \(R_combo: each pin drawn twice\)/);
  // Copper added under a pad without paste (OLIMEX's SMA-KA): one package.
  const shaped = fp('Lib:SMA-KA', 'D3', 10, 10, pad('1', -2.5, 0, 2, 1.7) + pad('1', -2.37, 0, 1.75, 1.19, { layers: '"F.Cu"' }) + pad('2', 2.5, 0, 2, 1.7) + pad('2', 2.37, 0, 1.75, 1.19, { layers: '"F.Cu"' }));
  assert.ok(!ids(board(shaped)).includes('assembly-dual-footprint'));
  // A tactile switch: four pads, two per pin, apart from each other.
  const sw = fp('Button_Switch_SMD:SW_SPST_TL3342', 'SW1', 10, 10, pad('1', -2, -1.5, 1, 1) + pad('1', 2, -1.5, 1, 1) + pad('2', -2, 1.5, 1, 1) + pad('2', 2, 1.5, 1, 1));
  assert.ok(!ids(board(sw)).includes('assembly-dual-footprint'));
  // Names: two chip sizes, against KiCad's imperial and metric codes of one size.
  const named = (name: string) => ids(board(fp(name, 'C1', 10, 10, pad('1', -0.8, 0, 0.8, 0.95) + pad('2', 0.8, 0, 0.8, 0.95))));
  assert.ok(named('Lib:C_0603_0805').includes('assembly-dual-footprint'));
  assert.ok(!named('Resistor_SMD:R_0201_0603Metric').includes('assembly-dual-footprint'));
  assert.ok(!named('Capacitor_SMD:C_0805_2012Metric').includes('assembly-dual-footprint'));
});

test('second source: two part numbers in the value or a second part number column; not one part number', () => {
  const csv = [
    'Refs,Value,Footprint,Qty,DNP,Excluded,MPN,MPN2',
    'D1,1N5822/SS34,Diode_SMD:D_SMA,1,,,,',
    'U1,LM1117,Package_TO_SOT_SMD:SOT-223-3_TabPin2,1,,,LM1117IMP-3.3/NOPB,AMS1117-3.3',
    'U2,TPS7A02,Package_SON:X2SON-4,1,,,TPS7A0233PDQNR,TPS7A0233PDQNR',
    'R1,10k,Resistor_SMD:R_0603_1608Metric,1,,,RC0603FR-0710KL,',
  ].join('\n');
  const bom = buildBom(csv, { variantValues: {} }).lines;
  assert.deepEqual(bom.find((l) => l.refs[0] === 'U1')!.alt_mpns, ['AMS1117-3.3']);
  assert.deepEqual(bom.find((l) => l.refs[0] === 'U2')!.alt_mpns, []);
  const f = assemblyRuleFindings({ pcb: null, board: null, bom }).filter((x) => x.id.startsWith('assembly-second-source'));
  assert.deepEqual(f.map((x) => x.refs[0]).sort(), ['D1', 'U1']);
  assert.match(f.find((x) => x.refs[0] === 'U1')!.en.reason, /LM1117IMP-3\.3\/NOPB, AMS1117-3\.3.*SOT-223-3_TabPin2/);
  // An alternate column alone does not move the line's own part number or colour.
  const u1 = bom.find((l) => l.refs[0] === 'U1')!;
  assert.equal(u1.mpn, 'LM1117IMP-3.3/NOPB');
  assert.equal(u1.status, 'warn');
});

test('finish: HASL written in the file with a BGA or a 0.5 mm pitch is reported; ENIG, a wider pitch or no finish are not', () => {
  const facts = (finish: string | null, pitch: number | null, bgas: string[] = []) => ({
    fab: { stackup_declared: true, copper_finish: finish, mask_color: null, silkscreen_color: null, impedance_controlled: false, castellated_pads: false, edge_plating: false },
    assembly: { mounted: 1, top: 1, bottom: 0, smd: 1, tht: 0, solder_joints: 1, smd_joints: 1, tht_joints: 0, bga_refs: bgas, qfn_refs: [], finest_pitch_mm: pitch, finest_pitch_ref: pitch ? 'U2' : null },
  });
  const one = (b: ReturnType<typeof facts>) => assemblyRuleFindings({ pcb: null, board: b, bom: null }).filter((f) => f.id === 'assembly-finish-fine-pitch');
  assert.match(one(facts('HAL lead-free', 0.5))[0].en.reason, /0\.5 mm pitch on U2/);
  assert.match(one(facts('HAL SnPb', 0.8, ['U1']))[0].en.reason, /ball grid array U1/);
  assert.equal(one(facts('ENIG', 0.4, ['U1'])).length, 0);
  assert.equal(one(facts('HAL lead-free', 0.65)).length, 0);
  // No finish in the file: the question "Which copper finish?" asks it (questions.ts).
  assert.equal(one(facts(null, 0.4)).length, 0);
});

test('SMD connector on the bottom side of a board assembled on both sides: reported; one side only: not', () => {
  const conn = (layer: string) => fp('Connector_JST:JST_SH_SM04B-SRSS-TB_1x04-1MP_P1.00mm_Horizontal', 'J3', 30, 30, [0, 1, 2, 3].map((i) => pad(String(i + 1), -1.5 + i, 0, 0.6, 1.55, { layers: layer === 'B.Cu' ? '"B.Cu" "B.Paste" "B.Mask"' : undefined })).join(' '), { layer });
  const f = run(board(R0603('R1', 10, 10) + conn('B.Cu'))).find((x) => x.id === 'assembly-connector-second-reflow')!;
  assert.deepEqual(f.refs, ['J3']);
  assert.match(f.en.reason, /factory's choice/);
  assert.ok(!ids(board(conn('B.Cu'))).includes('assembly-connector-second-reflow'));
  assert.ok(!ids(board(R0603('R1', 10, 10) + conn('F.Cu'))).includes('assembly-connector-second-reflow'));
});

test('one finding per rule and per board, naming every part', () => {
  const many = board(Array.from({ length: 12 }, (_, i) => R0603(`R${i + 1}`, 5 + i * 3, 10) + via(5 + i * 3 - 0.8, 10)).join(' '));
  const f = run(many).filter((x) => x.id === 'assembly-via-in-paste');
  assert.equal(f.length, 1);
  assert.equal(f[0].refs.length, 12);
  assert.match(f[0].en.reason, /12 vias.*\(12 parts\)/);
});
