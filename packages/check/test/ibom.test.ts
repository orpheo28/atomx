// InteractiveHtmlBom run as a separate program (src/analysis/ibom.ts). The real run is skipped where KiCad's Python
// (pcbnew) or vendor/InteractiveHtmlBom is missing (node packages/check/scripts/ibom.ts fetches it).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import { analyzeProject, findIbom, runIbom } from '../src/analysis/index.ts';

const fp = (ref: string, x: number, mpn: string) => `  (footprint "Resistor_SMD:R_0603_1608Metric" (layer "F.Cu") (uuid "00000000-0000-0000-0000-00000000000${ref.slice(1)}") (at ${x} 10)
    (property "Reference" "${ref}" (at 0 -1.5 0) (layer "F.SilkS") (effects (font (size 1 1) (thickness 0.15))))
    (property "Value" "10k" (at 0 1.5 0) (layer "F.Fab") (effects (font (size 1 1) (thickness 0.15))))
    (property "MPN" "${mpn}" (at 0 0 0) (layer "F.Fab") (hide yes) (effects (font (size 1 1) (thickness 0.15))))
    (attr smd)
    (pad "1" smd roundrect (at -0.8 0) (size 0.8 0.95) (layers "F.Cu" "F.Paste" "F.Mask") (roundrect_rratio 0.25))
    (pad "2" smd roundrect (at 0.8 0) (size 0.8 0.95) (layers "F.Cu" "F.Paste" "F.Mask") (roundrect_rratio 0.25))
  )`;
const BOARD = `(kicad_pcb (version 20240108) (generator "pcbnew") (generator_version "8.0")
  (general (thickness 1.6) (legacy_teardrops no))
  (paper "A4")
  (title_block (title "AtomX test") (rev "A"))
  (layers (0 "F.Cu" signal) (31 "B.Cu" signal) (34 "B.Paste" user) (35 "F.Paste" user) (36 "B.SilkS" user "B.Silkscreen") (37 "F.SilkS" user "F.Silkscreen") (38 "B.Mask" user) (39 "F.Mask" user) (44 "Edge.Cuts" user) (48 "B.Fab" user) (49 "F.Fab" user))
  (setup (pad_to_mask_clearance 0))
  (net 0 "")
${fp('R1', 10, 'RC0603FR-0710KL')}
${fp('R2', 14, 'RC0603FR-0710KL')}
  (gr_rect (start 5 5) (end 20 15) (stroke (width 0.1) (type default)) (fill none) (layer "Edge.Cuts") (uuid "00000000-0000-0000-0000-0000000000aa"))
)
`;

/** The data the page embeds (LZ-String, base64), decoded with the page's own decoder. */
function pageData(html: string): { bom: { fields: Record<string, string[]> }; metadata: Record<string, string> } {
  const lz = html.match(/var LZString=function\(\)[\s\S]*?\}\(\);/);
  const data = html.match(/LZString\.decompressFromBase64\("([^"]+)"\)/);
  assert.ok(lz && data, 'LZ-String decoder and data in the page');
  const ctx: { out?: string } = {};
  vm.createContext(ctx);
  vm.runInContext(`${lz[0]};this.out=LZString.decompressFromBase64(${JSON.stringify(data[1])})`, ctx);
  return JSON.parse(ctx.out!);
}

test('without InteractiveHtmlBom or KiCad Python: no page, a reason, no exception', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ibom-'));
  const r = await runIbom({ pcb: join(dir, 'none.kicad_pcb'), outDir: join(dir, 'out'), name: 'ibom', fields: ['Value'], install: null });
  assert.equal(r.ran, false);
  assert.equal(r.file, null);
  assert.match(r.error ?? '', /pas de nomenclature interactive/);
});

test('without kicad-cli the reading makes no interactive BOM', async () => {
  const root = mkdtempSync(join(tmpdir(), 'ibom-'));
  writeFileSync(join(root, 'carte.kicad_pcb'), BOARD);
  const a = await analyzeProject({ root, outDir: join(root, 'out'), dataDir: root, kicad: null, kicadHappy: null });
  assert.equal(a.ibom, null);
});

test('a real run: one page, its columns, no local path, nothing loaded from outside', { skip: findIbom() ? false : 'KiCad Python (pcbnew) or vendor/InteractiveHtmlBom missing' }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ibom-'));
  writeFileSync(join(dir, 't.kicad_pcb'), BOARD);
  const r = await runIbom({ pcb: join(dir, 't.kicad_pcb'), outDir: join(dir, 'out'), name: 'ibom', fields: ['Value', 'Footprint', 'MPN', 'bad,name'] });
  assert.equal(r.error, null);
  assert.equal(r.file, 'ibom.html');
  const html = readFileSync(join(dir, 'out', 'ibom.html'), 'utf8');
  assert.doesNotMatch(html, /<script[^>]+src=|<link[^>]+href=["']https?:|@import|url\(["']?https?:/i, 'scripts and styles inlined');
  const d = pageData(html);
  assert.equal(d.metadata.title, 'AtomX test');
  assert.deepEqual(Object.values(d.bom.fields).map((v) => v.map((x) => x.trim())), [['10k', 'R_0603_1608Metric', 'RC0603FR-0710KL'], ['10k', 'R_0603_1608Metric', 'RC0603FR-0710KL']]);
  assert.ok(!html.includes(dir) && !JSON.stringify(d).includes(dir), 'no path of this machine');
});
