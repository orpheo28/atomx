// Board facts, DRC summary, questions and the analysis without kicad-cli (synthetic snippets, not real boards).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readKicadPcb } from '../src/analysis/pcb.ts';
import { summarizeDrc } from '../src/analysis/drc.ts';
import { buildQuestions, type QuestionInput } from '../src/analysis/questions.ts';
import { analyzeProject, locateProject, AnalysisError } from '../src/analysis/run.ts';
import { readSchematics } from '../src/analysis/schematic.ts';

const KICAD10 = `(kicad_pcb (version 20260206) (generator "pcbnew") (generator_version "10.0")
  (general (thickness 1.6) (legacy_teardrops no))
  (layers (0 "F.Cu" signal) (2 "B.Cu" signal) (4 "In1.Cu" signal) (6 "In2.Cu" signal) (25 "Edge.Cuts" user))
  (setup (stackup (layer "F.Mask" (type "Top Solder Mask") (color "Black") (thickness 0.01)) (layer "F.Cu" (type "copper")) (copper_finish "ENIG") (impedance_controlled yes)))
  (variants (variant (name "16MB")) (variant (name "IND")))
  (net 0 "") (net 1 "GND") (net 2 "/USB_D+")
  (footprint "R:R_0402" (layer "F.Cu") (attr smd) (pad "1" smd rect (layers "F.Cu")))
  (footprint "C:Conn" locked (layer "B.Cu") (attr through_hole) (pad "1" thru_hole circle (layers "*.Cu")))
  (footprint "Logo" (layer "F.Cu") (attr board_only exclude_from_pos_files))
  (gr_rect (start 10 20) (end 60 50) (layer "Edge.Cuts"))
)`;

test('reads a KiCad 10 board: layers, footprints, sides, outline, variants, fabrication notes', () => {
  const b = readKicadPcb(KICAD10);
  assert.equal(b.kicad_major, '10');
  assert.equal(b.copper_layers, 4);
  assert.deepEqual([b.smd_footprints, b.through_hole_footprints, b.other_footprints, b.bottom_footprints], [1, 1, 1, 1]);
  assert.deepEqual(b.outline_mm, { width: 50, height: 30 });
  assert.equal(b.thickness_mm, 1.6);
  assert.deepEqual(b.variants, ['16MB', 'IND']);
  assert.deepEqual(b.fab, { stackup_declared: true, copper_finish: 'ENIG', mask_color: 'Black', silkscreen_color: null, impedance_controlled: true, castellated_pads: false, edge_plating: false, copper_thickness_mm: null });
});

test('reads a KiCad 5 board (no attr for through-hole parts)', () => {
  const b = readKicadPcb(`(kicad_pcb (version 20171130) (host pcbnew 5.1.9)
  (layers (0 F.Cu signal) (31 B.Cu signal) (44 Edge.Cuts user))
  (module R_0603 (layer F.Cu) (attr smd) (pad 1 smd rect (layers F.Cu)))
  (module Header (layer F.Cu) (pad 1 thru_hole circle (layers *.Cu)))
  (gr_line (start 0 0) (end 30 0) (layer Edge.Cuts)) (gr_line (start 30 0) (end 30 20) (layer Edge.Cuts)))`);
  assert.equal(b.kicad_major, '5');
  assert.equal(b.through_hole_footprints, 1);
  assert.equal(b.fab.copper_finish, null);
});

test('DRC: library violations are not design errors', () => {
  const d = summarizeDrc({
    violations: [
      { type: 'lib_footprint_issues', severity: 'warning' },
      { type: 'shorting_items', severity: 'error', items: [{ description: 'Pad 2 [GND] of R12' }, { description: 'Track [/SENSE]' }] },
      { type: 'shorting_items', severity: 'error' },
      { type: 'silk_overlap', severity: 'warning' },
    ],
    unconnected_items: [{}],
  });
  assert.equal(d.design_errors, 2);
  assert.equal(d.design_warnings, 1);
  assert.equal(d.library_related, 1);
  assert.equal(d.unconnected, 1);
  assert.equal(d.types[0].label, 'Items of different nets touching');
  assert.match(d.types[0].examples[0], /R12/);
  assert.equal(summarizeDrc(null).ran, false);
});

const base: QuestionInput = {
  projectKicadMajor: '7', hasSchematic: true, otherProjects: [], board: readKicadPcb(KICAD10), schematicVariants: [],
  bom: [], drc: summarizeDrc({ violations: [] }), bottomComponents: 0, netNames: [],
};

test('questions: each has a proposed answer and a unique id', () => {
  const qs = buildQuestions({ ...base, projectKicadMajor: '5', hasSchematic: false, otherProjects: ['b/b.kicad_pro'], bottomComponents: 3, drc: summarizeDrc({ violations: [{ type: 'clearance', severity: 'error' }], unconnected_items: [{}, {}] }) });
  const ids = qs.map((q) => q.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const q of qs) assert.ok(q.proposed.length > 0, q.id);
  assert.ok(qs.find((q) => q.id === 'projet-kicad5')?.blocking);
  assert.ok(qs.find((q) => q.id === 'projet-schema')?.blocking);
  assert.ok(qs.find((q) => q.id === 'drc-non-routees')?.blocking);
  assert.equal(qs.find((q) => q.id === 'drc-erreurs')?.blocking, false, 'DRC errors never block a quote (lecture-kicad essai)');
  assert.ok(qs.find((q) => q.id === 'assemblage-faces'));
  assert.ok(qs.find((q) => q.id === 'projet-variante'), 'variants declared in the board');
});

test('questions: what the file already says is not asked again', () => {
  const qs = buildQuestions(base);
  assert.ok(!qs.find((q) => q.id === 'fab-finition'), 'ENIG declared');
  assert.ok(!qs.find((q) => q.id === 'fab-masque'), 'black declared');
  assert.ok(!qs.find((q) => q.id === 'fab-impedance'), 'impedance declared');
});

test('questions: impedance is proposed when the board has USB or Ethernet nets', () => {
  const board = readKicadPcb(KICAD10.replace('(impedance_controlled yes)', ''));
  const q = buildQuestions({ ...base, board, netNames: ['/USB_D+', 'GND'] }).find((x) => x.id === 'fab-impedance');
  assert.equal(q?.proposed, 'Yes, I give the tracks and the values');
  assert.match(q!.detail, /USB_D\+/);
});

function project(files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), 'atomx-proj-'));
  for (const [p, c] of Object.entries(files)) {
    mkdirSync(join(root, p, '..'), { recursive: true });
    writeFileSync(join(root, p), c);
  }
  return root;
}

test('locateProject prefers the shallowest complete project and lists the others', () => {
  const root = project({ 'hw/main/main.kicad_pro': '{}', 'hw/main/main.kicad_pcb': KICAD10, 'hw/main/main.kicad_sch': '(kicad_sch)', 'hw/old/old.kicad_pro': '{}', 'hw/old/old.kicad_pcb': KICAD10 });
  const loc = locateProject(root);
  assert.equal(loc.base, 'main');
  assert.deepEqual(loc.others, ['hw/old/old.kicad_pro']);
  assert.throws(() => locateProject(project({ 'a/board.brd': 'x' })), (e: Error) => e instanceof AnalysisError && /Eagle/.test(e.message));
});

test('schematic: sheets, fields and Olimex-style variant values', () => {
  const root = project({
    'p.kicad_sch': `(kicad_sch (lib_symbols (symbol "x" (property "MPN" "")))
      (symbol (lib_id "R") (property "Reference" "U6") (property "Value" "ESP32-WROOM-32E-N4") (property "Value 16MB" "ESP32-WROOM-32E-N16") (property "MPN" "A"))
      (sheet (property "Sheetname" "s") (property "Sheetfile" "sub/s.kicad_sch")))`,
    'sub/s.kicad_sch': '(kicad_sch (symbol (lib_id "C") (property "Reference" "C1") (property "Value" "100n") (property "Manufacturer" "Murata")))',
  });
  const s = readSchematics(join(root, 'p.kicad_sch'));
  assert.equal(s.sheets, 2);
  assert.deepEqual(s.fields, { MPN: 1, Manufacturer: 1 });
  assert.deepEqual(s.variants, ['16MB']);
  assert.deepEqual(s.variant_values.U6, [{ variant: '16MB', value: 'ESP32-WROOM-32E-N16' }]);
});

test('analysis without kicad-cli still reads the board and asks for the schematic', async () => {
  const root = project({ 'carte.kicad_pcb': KICAD10 });
  const steps: string[] = [];
  const a = await analyzeProject({ root, outDir: join(root, 'out'), dataDir: root, kicad: null, onProgress: (s) => { steps.push(s.map((x) => x.status[0]).join('')); } });
  assert.equal(a.board?.copper_layers, 4);
  assert.equal(a.bom, null);
  assert.equal(a.kicad, null);
  assert.ok(a.limits.some((l) => /kicad-cli/.test(l)));
  assert.ok(a.questions.find((q) => q.id === 'projet-schema')?.blocking);
  assert.ok(steps.length > 3, 'progress is reported');
});
