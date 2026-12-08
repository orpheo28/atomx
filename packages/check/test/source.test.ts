// Getting a project onto disk: GitHub links, and untrusted archives.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { zipSync, strToU8 } from 'fflate';
import { parseGithubUrl, safeRelative, extractZip, fetchUpload, isProjectFile, SourceError, LIMITS } from '../src/analysis/source.ts';

const tmp = () => mkdtempSync(join(tmpdir(), 'atomx-src-'));

test('GitHub links', () => {
  assert.deepEqual(parseGithubUrl('https://github.com/OLIMEX/ESP32-POE'), { owner: 'OLIMEX', repo: 'ESP32-POE', ref: null, path: '' });
  assert.deepEqual(parseGithubUrl('github.com/mjbots/moteus/tree/main/hw/c1'), { owner: 'mjbots', repo: 'moteus', ref: 'main', path: 'hw/c1' });
  assert.deepEqual(parseGithubUrl('https://github.com/a/b/blob/v2/hw/board.kicad_pcb'), { owner: 'a', repo: 'b', ref: 'v2', path: 'hw' });
  assert.deepEqual(parseGithubUrl('https://github.com/a/b/tree/abc123/.'), { owner: 'a', repo: 'b', ref: 'abc123', path: '' });
  assert.deepEqual(parseGithubUrl('https://github.com/a/b.git'), { owner: 'a', repo: 'b', ref: null, path: '' });
  assert.equal(parseGithubUrl('https://gitlab.com/a/b'), null);
  assert.equal(parseGithubUrl('https://github.com/a'), null);
});

test('archive paths that escape or hide are refused', () => {
  for (const bad of ['../x', 'a/../../x', '/etc/passwd', 'C:/x', 'a\\b', '.git/config', '__MACOSX/a', 'a/']) assert.equal(safeRelative(bad), null, bad);
  assert.equal(safeRelative('hw/board.kicad_pcb'), 'hw/board.kicad_pcb');
});

test('extractZip keeps safe entries only, and strips the GitHub folder', async () => {
  const zip = zipSync({
    'repo-abc/hw/board.kicad_pcb': strToU8('(kicad_pcb)'),
    'repo-abc/hw/../../evil.txt': strToU8('x'),
    'repo-abc/README.md': strToU8('# r'),
    'repo-abc/firmware/main.c': strToU8('int main;'),
  });
  const dir = tmp();
  const r = await extractZip(zip, dir, { strip: true, keep: (p) => isProjectFile(p, '') });
  assert.equal(r.files, 2);
  assert.ok(existsSync(join(dir, 'hw/board.kicad_pcb')));
  assert.ok(!existsSync(join(dir, '..', 'evil.txt')));
  assert.ok(!existsSync(join(dir, 'firmware/main.c')), 'source code is not a fabrication file');
});

test('a declared size above the limit is refused before decompression', async () => {
  const big = new Uint8Array(LIMITS.fileBytes + 1);
  const zip = zipSync({ 'a.kicad_pcb': big }, { level: 9 });
  const r = await extractZip(zip, tmp());
  assert.equal(r.files, 0);
  assert.equal(r.skipped, 1);
});

test('uploads: zip, lone board, other formats', async () => {
  const zip = zipSync({ 'p/p.kicad_pro': strToU8('{}'), 'p/p.kicad_pcb': strToU8('(kicad_pcb)') });
  const a = await fetchUpload('projet.zip', zip, tmp());
  assert.equal(a.files, 2);
  assert.deepEqual(readdirSync(join(a.dir, 'p')).sort(), ['p.kicad_pcb', 'p.kicad_pro']);
  const b = await fetchUpload('carte.kicad_pcb', strToU8('(kicad_pcb)'), tmp());
  assert.equal(readFileSync(join(b.dir, 'carte.kicad_pcb'), 'utf8'), '(kicad_pcb)');
  assert.match(b.warnings[0], /schematic/);
  await assert.rejects(fetchUpload('carte.brd', strToU8('x'), tmp()), SourceError);
  await assert.rejects(fetchUpload('x.zip', strToU8('pas un zip'), tmp()), /Unreadable/);
});

test('files kept from a repository', () => {
  assert.ok(isProjectFile('hw/c1/board.kicad_pcb', 'hw/c1'));
  assert.ok(isProjectFile('common/left.kicad_sch', 'pcbs/corne/hotswap'), 'shared sheets outside the project folder (crkbd)');
  assert.ok(isProjectFile('lib/parts.pretty/x.kicad_mod', 'hw/c1'));
  assert.ok(!isProjectFile('docs/manual.pdf', 'hw/c1'));
  assert.ok(!isProjectFile('firmware/main.c', ''));
});
