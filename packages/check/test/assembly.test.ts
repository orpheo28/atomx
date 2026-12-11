// Assembly price variables read from the board, and the starting frame of the guaranteed price (synthetic boards).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readKicadPcb } from '../src/analysis/pcb.ts';
import { assemblyFacts, startingFrame, type AssemblyFacts } from '../src/analysis/assembly.ts';

const pad = (num: string, x: number, y: number, w = 0.25, h = 0.8, shape = 'roundrect', type = 'smd', layers = '"F.Cu" "F.Paste" "F.Mask"') =>
  `(pad "${num}" ${type} ${shape} (at ${x} ${y}) (size ${w} ${h}) (layers ${layers}))`;
const qfnPads = Array.from({ length: 8 }, (_, i) => pad(String(i + 1), -1.75 + i * 0.5, 2)).join(' ') + ' ' + pad('9', 0, 0, 2.6, 2.6, 'rect') + ' ' + pad('9', 0.6, 0.6, 1, 1, 'rect', 'smd', '"F.Paste"');
const balls = ['A1', 'A2', 'A3', 'B1', 'B2', 'B3', 'C1', 'C2', 'C3'].map((n, i) => pad(n, (i % 3) * 0.8, Math.floor(i / 3) * 0.8, 0.4, 0.4, 'circle')).join(' ');
const shunt = [pad('1', -1.5, 0, 1.2, 2), pad('2', 1.5, 0, 1.2, 2), pad('3', -0.9, 0.3, 0.3, 0.3), pad('4', 0.9, 0.3, 0.3, 0.3)].join(' ');

const BOARD = `(kicad_pcb (version 20260206) (generator "pcbnew")
  (layers (0 "F.Cu" signal) (2 "B.Cu" signal) (25 "Edge.Cuts" user))
  (footprint "Package_DFN_QFN:QFN-8_2x2mm_P0.5mm" (layer "F.Cu") (attr smd) (property "Reference" "U1") ${qfnPads})
  (footprint "Package_BGA:BGA-9_3x3" (layer "F.Cu") (attr smd) (property "Reference" "U2") ${balls})
  (footprint "Resistor_SMD:R_2512_Shunt" (layer "F.Cu") (attr smd) (property "Reference" "R9") ${shunt})
  (footprint "Resistor_SMD:R_0603" (layer "B.Cu") (attr smd) (property "Reference" "R1") ${pad('1', -0.8, 0, 0.8, 0.95)} ${pad('2', 0.8, 0, 0.8, 0.95)})
  (footprint "Resistor_SMD:R_0603" (layer "F.Cu") (attr smd dnp) (property "Reference" "R2") ${pad('1', -0.8, 0)} ${pad('2', 0.8, 0)})
  (footprint "Connector:Header_1x02" (layer "F.Cu") (attr through_hole) (property "Reference" "J1") ${pad('1', 0, 0, 1.7, 1.7, 'circle', 'thru_hole', '"*.Cu" "*.Mask"')} ${pad('2', 2.54, 0, 1.7, 1.7, 'circle', 'thru_hole', '"*.Cu" "*.Mask"')})
  (footprint "MountingHole:M3" (layer "F.Cu") (attr through_hole exclude_from_bom) (property "Reference" "H1") ${pad('', 0, 0, 3.2, 3.2, 'circle', 'np_thru_hole', '"*.Cu" "*.Mask"')})
  (footprint "TestPoint:Pad" (layer "F.Cu") (attr exclude_from_pos_files exclude_from_bom) (property "Reference" "TP1") ${pad('1', 0, 0, 1, 1, 'circle')})
  (gr_rect (start 0 0) (end 40 25) (layer "Edge.Cuts"))
)`;

test('assembled parts, sides, solder joints, ball grid and QFN packages, finest pitch', () => {
  const a = readKicadPcb(BOARD).assembly;
  // DNP, mounting hole and test pad are not assembled.
  assert.deepEqual([a.mounted, a.top, a.bottom, a.smd, a.tht], [5, 4, 1, 4, 1]);
  // QFN: 8 pins + thermal pad (its paste-only window is not a joint); BGA 9 balls; shunt 4; resistor 2; header 2.
  assert.deepEqual([a.solder_joints, a.smd_joints, a.tht_joints], [9 + 9 + 4 + 2 + 2, 24, 2]);
  assert.deepEqual(a.bga_refs, ['U2']);
  assert.deepEqual(a.qfn_refs, ['U1']);
  // 0.5 mm between QFN pins; the shunt's sense pads (0.6 mm from its main pads) are not a pitch.
  assert.equal(a.finest_pitch_mm, 0.5);
  assert.equal(a.finest_pitch_ref, 'U1');
});

test('feeder positions: one per BOM line to buy and per side of its SMD parts; through-hole and DNP need none', () => {
  const board = readKicadPcb(BOARD);
  assert.deepEqual(board.assembly.smd_refs, { top: ['U1', 'U2', 'R9'], bottom: ['R1'] });
  const line = (refs: string[], status = 'ok', dnp = false) => ({ refs, status, dnp });
  const bom = { lines: [line(['R1', 'R9']), line(['U1']), line(['U2'], 'none'), line(['J1']), line(['R2'], 'ok', true)], summary: { purchased_lines: 4 } };
  // R1 and R9 share a line, placed on both sides: two positions; U1 one; U2 nothing to buy; J1 by hand; R2 not placed.
  assert.equal(assemblyFacts({ board, bom } as unknown as Parameters<typeof assemblyFacts>[0]).feeder_positions, 3);
  // An analysis made before the count (no smd_refs), or without a BOM: unknown, never guessed.
  const { smd_refs: _, ...old } = board.assembly;
  assert.equal(assemblyFacts({ board: { ...board, assembly: old }, bom } as unknown as Parameters<typeof assemblyFacts>[0]).feeder_positions, null);
  assert.equal(assemblyFacts({ board, bom: null } as unknown as Parameters<typeof assemblyFacts>[0]).feeder_positions, null);
});

test('a mounting hole is not a through-hole part, even without exclude_from_bom (moteus-c1, 10 Dec. 2026)', () => {
  const tht = (name: string, ref: string, pads: number) => `(footprint "${name}" (layer "F.Cu") (attr through_hole) (property "Reference" "${ref}") ${Array.from({ length: pads }, (_, i) => pad(String(i + 1), i * 2.54, 0, 1.7, 1.7, 'circle', 'thru_hole', '"*.Cu" "*.Mask"')).join(' ')})`;
  const a = readKicadPcb(`(kicad_pcb (version 20221018) (layers (0 "F.Cu" signal) (31 "B.Cu" signal))
  ${tht('moteus:M2.5_MOUNT', 'MOUNT1', 1)} ${tht('MountingHole:MountingHole_3.2mm_M3_Pad', 'H1', 1)}
  ${tht('moteus:AMASS_XT30PW-M', 'J1', 4)} ${tht('Connector_Wire:SolderWire-0.5sqmm_1x01', 'W1', 1)}
)`).assembly;
  // The two holes (one plated pad, a mounting name) are neither placed nor soldered; the connector and the wire pad are.
  assert.deepEqual([a.mounted, a.tht, a.tht_joints], [2, 2, 5]);
});

test('KiCad 5 boards: through-hole parts without attr, references in fp_text', () => {
  const a = readKicadPcb(`(kicad_pcb (version 20171130) (layers (0 F.Cu signal) (31 B.Cu signal))
  (module Header (layer F.Cu) (fp_text reference J1 (at 0 0)) (pad 1 thru_hole circle (at 0 0) (size 1.7 1.7) (layers *.Cu *.Mask)) (pad 2 thru_hole circle (at 2.54 0) (size 1.7 1.7) (layers *.Cu *.Mask)))
  (module Logo (layer F.Cu) (attr virtual) (fp_text reference G1 (at 0 0)))
)`).assembly;
  assert.deepEqual([a.mounted, a.tht, a.solder_joints, a.tht_joints], [1, 1, 2, 2]);
});

const facts = (patch: Partial<AssemblyFacts> = {}): AssemblyFacts => ({
  width_mm: 50, height_mm: 30, copper_layers: 4, thickness_mm: 1.6, sides: 1, top_parts: 40, bottom_parts: 0, placed_parts: 40, smd_parts: 40,
  through_hole_parts: 0, distinct_parts: 25, feeder_positions: 25, large_parts: 0, large_refs: [], solder_joints: 200, smd_joints: 200, tht_joints: 0, bga: [], qfn: [], finest_pitch_mm: 0.65, finest_pitch_ref: 'U1', sources: [], ...patch,
});

test('starting frame: in, with HASL, AOI, panel and stencil', () => {
  const f = startingFrame(facts(), 50);
  assert.equal(f.verdict, 'in');
  assert.match(f.headline, /if the parts are in stock/);
  assert.ok(f.includes.includes('Lead-free HASL finish.'));
  assert.ok(f.includes.includes('Stencil included.'));
});

test('starting frame: out, and why', () => {
  const f = startingFrame(facts({ copper_layers: 6, through_hole_parts: 3, distinct_parts: 75 }), 250);
  assert.equal(f.verdict, 'out');
  assert.match(f.headline, /6 copper layers/);
  assert.match(f.headline, /3 through-hole parts to solder/);
  assert.match(f.headline, /75 distinct parts/);
  assert.match(f.headline, /250 boards asked/);
});

test('starting frame: two sides and QFN X-ray are pending; BGA and fine pitch bring X-ray and ENIG', () => {
  const f = startingFrame(facts({ sides: 2, bottom_parts: 12, qfn: ['U3'], bga: ['U7'], finest_pitch_mm: 0.4, finest_pitch_ref: 'U3' }));
  assert.equal(f.verdict, 'pending');
  assert.match(f.headline, /both sides assembled and X-ray of QFNs/);
  assert.ok(f.includes.some((i) => /^X-ray of the ball grid array \(U7\)/.test(i)));
  assert.ok(f.includes.some((i) => /^ENIG finish/.test(i)));
  assert.equal(startingFrame(facts({ finest_pitch_mm: 0.5 })).includes.find((i) => i.startsWith('ENIG')), 'ENIG finish: 0.5 mm pitch (U1).');
});

test('starting frame: unknown without the board, and assemblyFacts on an analysis without assembly data', () => {
  const f = assemblyFacts({ board: null, bom: null });
  assert.equal(f.placed_parts, null);
  assert.equal(startingFrame(f).verdict, 'unknown');
});

test('starting frame: a board outside 15 to 90 cm² is out, as quote says it (one frame everywhere)', () => {
  assert.equal(startingFrame(facts({ width_mm: 100, height_mm: 90 }), 10).verdict, 'in');
  const out = startingFrame(facts({ width_mm: 100, height_mm: 100 }), 10);
  assert.equal(out.verdict, 'out');
  assert.match(out.headline, /Board of 100 cm²/);
  assert.equal(startingFrame(facts({ width_mm: 30, height_mm: 40 })).verdict, 'out');
  assert.equal(startingFrame(facts({ width_mm: 30, height_mm: 50 })).verdict, 'in');
  assert.equal(startingFrame(facts({ width_mm: null, height_mm: null })).verdict, 'unknown');
});

test('a part marked do-not-populate only in its value, or only in the schematic, is not placed', () => {
  const part = (ref: string, value: string) => `(footprint "Resistor_SMD:R_0603" (layer "F.Cu") (attr smd) (property "Reference" "${ref}") (property "Value" "${value}") ${pad('1', -0.8, 0)} ${pad('2', 0.8, 0)})`;
  const src = `(kicad_pcb (version 20260206) (layers (0 "F.Cu" signal) (2 "B.Cu" signal))
  ${part('R1', '10k')} ${part('R2', 'DNP')} ${part('R3', 'DNF 0R')} ${part('R4', 'NC')} ${part('R5', 'NC7SZ08')} ${part('R6', '4k7')}
  (module R (layer F.Cu) (attr smd) (fp_text reference R7 (at 0 0)) (fp_text value DNP (at 0 1)) (pad 1 smd rect (at 0 0) (size 1 1) (layers F.Cu)))
)`;
  const a = readKicadPcb(src).assembly;
  assert.deepEqual([a.mounted, a.solder_joints, a.smd_refs?.top], [3, 6, ['R1', 'R5', 'R6']]);
  // R6 is DNP in the schematic only (not carried over to the board).
  assert.deepEqual(readKicadPcb(src, 'b.kicad_pcb', new Set(['R6'])).assembly.smd_refs?.top, ['R1', 'R5']);
});

test('bare board: copper of each layer from the stackup, copper bare under the mask, large parts by hand (11 Dec. 2026)', () => {
  const layer = (name: string, t: number | null) => `(layer "${name}" (type "copper")${t == null ? '' : ` (thickness ${t})`})`;
  const stack = (cu: string, extra = '') => `(setup (stackup (layer "F.Mask" (type "Top Solder Mask") (thickness 0.01)) ${cu} (copper_finish "ENIG")) ${extra})`;
  const four = [layer('F.Cu', 0.035), '(layer "dielectric 1" (type "prepreg") (thickness 0.2))', layer('In1.Cu', 0.0152), layer('In2.Cu', 0.0152), layer('B.Cu', 0.035)].join(' ');
  const courtyard = (w: number, h: number) => `(fp_rect (start ${-w / 2} ${-h / 2}) (end ${w / 2} ${h / 2}) (layer "F.CrtYd"))`;
  const board = (setup: string) => `(kicad_pcb (version 20260206) (generator "pcbnew")
  (layers (0 "F.Cu" signal) (4 "In1.Cu" signal) (6 "In2.Cu" signal) (2 "B.Cu" signal))
  ${setup}
  (footprint "Resistor_SMD:R_1206" (layer "F.Cu") (attr smd) (property "Reference" "R1") ${courtyard(4, 2)} ${pad('1', -1.5, 0, 2, 1, 'rect')} ${pad('2', 1.5, 0, 2, 1, 'rect')})
  (footprint "Module:PoE" (layer "B.Cu") (at 20 10 90) (attr smd) (property "Reference" "IC9") ${courtyard(50, 34)} ${pad('1', 0, 0, 2, 2, 'rect', 'smd', '"B.Cu" "B.Paste" "B.Mask"')})
  (footprint "Module:CM" (layer "F.Cu") (attr smd) (property "Reference" "M1") ${courtyard(40, 21)} ${pad('1', 0, 0, 1, 1, 'rect', 'smd', '"F.Cu" "F.Paste"')})
  (footprint "Connector:Pin" (layer "F.Cu") (attr through_hole) (property "Reference" "J1") ${pad('1', 0, 0, 2, 2, 'circle', 'thru_hole', '"*.Cu" "*.Mask"')})
  (via (at 5 5) (size 2) (drill 1) (layers "F.Cu" "B.Cu"))
)`;
  const b = readKicadPcb(board(stack(four)));
  assert.deepEqual(b.fab.copper_thickness_mm, [0.035, 0.0152, 0.0152, 0.035]);
  // R1: two pads of 2 mm² on top; IC9: 4 mm² on the bottom; M1: no mask opening (covered); J1: a disc of 2 mm on both
  // sides (no drill given here). The via is tented. In mm², rounded to the mm².
  const pads = 2 + 2 + 4 + 2 * Math.PI;
  assert.equal(b.exposed_copper_cm2, Math.round(pads) / 100);
  // Vias not tented: their rings (2 mm, hole of 1 mm) count on both sides.
  assert.equal(readKicadPcb(board(stack(four, '(tenting (front no) (back no))'))).exposed_copper_cm2, Math.round(pads + 2 * ((Math.PI * (4 - 1)) / 4)) / 100);
  // IC9 covers 17 cm² (rotated or not), M1 8.4 cm²: only IC9 is a large part.
  assert.deepEqual(b.assembly.large_refs, ['IC9']);
  // No stackup, or a copper layer without its thickness: not declared.
  assert.equal(readKicadPcb(board('(setup)')).fab.copper_thickness_mm, null);
  assert.equal(readKicadPcb(board(stack(four.replace('(thickness 0.0152)', '')))).fab.copper_thickness_mm, null);
});
