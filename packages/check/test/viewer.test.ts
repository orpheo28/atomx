// Files copied for KiCanvas when the server does not render the board (ATOMX_SERVER_RENDERS=0).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { copyViewerFiles, readSchematics, serverRendersDefault } from '../src/analysis/index.ts';

test('the board, the root schematic and its sheets are copied flat; a duplicate name is skipped', () => {
  const root = mkdtempSync(join(tmpdir(), 'viewer-'));
  mkdirSync(join(root, 'sub'));
  writeFileSync(join(root, 'b.kicad_pcb'), '(kicad_pcb (version 20240108))');
  writeFileSync(join(root, 'b.kicad_sch'), '(kicad_sch (sheet (property "Sheetfile" "power.kicad_sch")) (sheet (property "Sheetfile" "sub/power.kicad_sch")))');
  writeFileSync(join(root, 'power.kicad_sch'), '(kicad_sch)');
  writeFileSync(join(root, 'sub', 'power.kicad_sch'), '(kicad_sch)');
  writeFileSync(join(root, 'other.kicad_sch'), '(kicad_sch)'); // not reached from the root
  const sch = readSchematics(join(root, 'b.kicad_sch'));
  const out = join(root, 'out');
  const v = copyViewerFiles({ pcb: join(root, 'b.kicad_pcb'), sch: join(root, 'b.kicad_sch') }, sch.files ?? [], out);
  assert.deepEqual(v.files.sort(), ['b.kicad_pcb', 'b.kicad_sch', 'power.kicad_sch']);
  assert.deepEqual(v.skipped, ['power.kicad_sch']);
  assert.deepEqual(readdirSync(out).sort(), ['b.kicad_pcb', 'b.kicad_sch', 'power.kicad_sch']);
});

test('server renders stay on unless ATOMX_SERVER_RENDERS turns them off', () => {
  const before = process.env.ATOMX_SERVER_RENDERS;
  delete process.env.ATOMX_SERVER_RENDERS;
  assert.equal(serverRendersDefault(), true);
  for (const v of ['0', 'false', 'off']) { process.env.ATOMX_SERVER_RENDERS = v; assert.equal(serverRendersDefault(), false, v); }
  process.env.ATOMX_SERVER_RENDERS = '1';
  assert.equal(serverRendersDefault(), true);
  if (before === undefined) delete process.env.ATOMX_SERVER_RENDERS; else process.env.ATOMX_SERVER_RENDERS = before;
});
