// Fetches kicad-happy (MIT, Copyright (c) 2025 Andrew Klofas, https://github.com/aklofas/kicad-happy) at a pinned
// commit into vendor/kicad-happy: only its KiCad analyzers (skills/kicad/scripts) and its LICENSE. Nothing else of
// the repository is kept: neither the distributor skills (network, API keys) nor the datasheet tools.
// The extracted files are checked against a pinned SHA-256 of the whole tree: a different content is refused.
// AtomX runs these scripts as a separate program (packages/check/src/analysis/kicad-happy.ts), never imports them.
//
//   node packages/check/scripts/kicad-happy.ts            fetch (once; again if the folder does not match)
//   node packages/check/scripts/kicad-happy.ts --hash     print the tree hash of the fetched folder
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';

export const KICAD_HAPPY = {
  repo: 'https://github.com/aklofas/kicad-happy',
  /** v3.0.2 (15 Nov. 2026), the commit tested on 20 projects on 3 Dec. 2026. */
  commit: '6b9767e19979cdef91631573753b1547efdbeab9',
  /** SHA-256 of the sorted list "path\0sha256(file)\n" of every kept file (see treeHash). */
  treeSha256: '37069a6a57362636877d1e0ae3bc24317a0e2374efe83e365dc466eefb69e0f0',
  license: 'MIT',
  copyright: 'Copyright (c) 2025 Andrew Klofas',
} as const;

const KEEP = /^skills\/kicad\/scripts\/.+\.(py|md)$|^LICENSE$/;

export function treeHash(dir: string): string {
  const files: string[] = [];
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (e.name === '__pycache__' || e.name === 'VERSION.json') continue;
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile()) files.push(p);
    }
  };
  walk(dir);
  const lines = files
    .map((f) => relative(dir, f).split('\\').join('/'))
    .sort()
    .map((rel) => `${rel}\0${createHash('sha256').update(readFileSync(join(dir, rel))).digest('hex')}\n`);
  return createHash('sha256').update(lines.join('')).digest('hex');
}

export function vendorDir(): string {
  return resolve(dirname(fileURLToPath(import.meta.url)), '../../../vendor/kicad-happy');
}

async function fetchTree(dest: string): Promise<void> {
  const url = `${KICAD_HAPPY.repo}/archive/${KICAD_HAPPY.commit}.zip`;
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) throw new Error(`kicad-happy: ${url} answered ${res.status}`);
  const zip = new Uint8Array(await res.arrayBuffer());
  const prefix = `kicad-happy-${KICAD_HAPPY.commit}/`;
  const files = unzipSync(zip, { filter: (f) => f.name.startsWith(prefix) && KEEP.test(f.name.slice(prefix.length)) });
  rmSync(dest, { recursive: true, force: true });
  for (const [name, data] of Object.entries(files)) {
    const rel = name.slice(prefix.length);
    if (rel.includes('..')) continue;
    const out = join(dest, rel);
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, data);
  }
}

export async function ensureKicadHappy(dest = vendorDir()): Promise<{ dir: string; fetched: boolean }> {
  let fetched = false;
  if (!(existsSync(join(dest, 'LICENSE')) && treeHash(dest) === KICAD_HAPPY.treeSha256)) {
    await fetchTree(dest);
    fetched = true;
    const got = treeHash(dest);
    if (got !== KICAD_HAPPY.treeSha256) {
      rmSync(dest, { recursive: true, force: true });
      throw new Error(`kicad-happy: the files of commit ${KICAD_HAPPY.commit.slice(0, 7)} do not match the pinned hash (got ${got}). Nothing kept.`);
    }
  }
  // Read by the analysis (packages/check/src/analysis/kicad-happy.ts) to say which commit ran.
  writeFileSync(join(dest, 'VERSION.json'), JSON.stringify({ repo: KICAD_HAPPY.repo, commit: KICAD_HAPPY.commit, tree_sha256: KICAD_HAPPY.treeSha256, license: KICAD_HAPPY.license, copyright: KICAD_HAPPY.copyright }, null, 2) + '\n');
  return { dir: dest, fetched };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dest = vendorDir();
  if (process.argv.includes('--hash')) {
    if (!existsSync(dest)) {
      await fetchTree(dest);
    }
    console.log(treeHash(dest));
  } else {
    const r = await ensureKicadHappy(dest);
    const n = (d: string): number => readdirSync(d, { withFileTypes: true }).reduce((s, e) => s + (e.isDirectory() ? n(join(d, e.name)) : statSync(join(d, e.name)).isFile() ? 1 : 0), 0);
    console.log(`kicad-happy ${KICAD_HAPPY.commit.slice(0, 7)} ${r.fetched ? 'fetched' : 'already there'}: ${n(dest)} files in ${dest}`);
  }
}
