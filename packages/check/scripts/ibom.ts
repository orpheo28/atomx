// Fetches InteractiveHtmlBom (MIT, Copyright (c) 2018 qu1ck, https://github.com/openscopeproject/InteractiveHtmlBom)
// at a pinned commit into vendor/InteractiveHtmlBom: its InteractiveHtmlBom/ package (Python, and the web files it
// inlines into the page) and its LICENSE. Checked against a pinned SHA-256 of the whole tree.
// AtomX runs it as a separate program with KiCad's Python (packages/check/src/analysis/ibom.ts), never imports it.
//
//   node packages/check/scripts/ibom.ts            fetch (once; again if the folder does not match)
//   node packages/check/scripts/ibom.ts --hash     print the tree hash of the fetched folder
import { existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';
import { treeHash } from './kicad-happy.ts';

export const IBOM = {
  repo: 'https://github.com/openscopeproject/InteractiveHtmlBom',
  /** master of 13 Nov. 2026, tested on the 5 author reports on 3 Dec. 2026. */
  commit: '363d5df487cb7d9ed34d2e4b3288683835f00dce',
  treeSha256: 'ede7ff9df76f805d2c4ce664af2d0394c7b6c2be6851c4728f55da2c3d08490f',
  license: 'MIT',
  copyright: 'Copyright (c) 2018 qu1ck',
} as const;

const KEEP = /^InteractiveHtmlBom\/.+\.(py|js|css|html|json)$|^LICENSE$/;

export function ibomVendorDir(): string {
  return resolve(dirname(fileURLToPath(import.meta.url)), '../../../vendor/InteractiveHtmlBom');
}

async function fetchTree(dest: string): Promise<void> {
  const url = `${IBOM.repo}/archive/${IBOM.commit}.zip`;
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) throw new Error(`InteractiveHtmlBom: ${url} answered ${res.status}`);
  const zip = new Uint8Array(await res.arrayBuffer());
  const prefix = `InteractiveHtmlBom-${IBOM.commit}/`;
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

export async function ensureIbom(dest = ibomVendorDir()): Promise<{ dir: string; fetched: boolean }> {
  let fetched = false;
  if (!(existsSync(join(dest, 'LICENSE')) && treeHash(dest) === IBOM.treeSha256)) {
    await fetchTree(dest);
    fetched = true;
    const got = treeHash(dest);
    if (got !== IBOM.treeSha256) {
      rmSync(dest, { recursive: true, force: true });
      throw new Error(`InteractiveHtmlBom: the files of commit ${IBOM.commit.slice(0, 7)} do not match the pinned hash (got ${got}). Nothing kept.`);
    }
  }
  writeFileSync(join(dest, 'VERSION.json'), JSON.stringify({ repo: IBOM.repo, commit: IBOM.commit, tree_sha256: IBOM.treeSha256, license: IBOM.license, copyright: IBOM.copyright }, null, 2) + '\n');
  return { dir: dest, fetched };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dest = ibomVendorDir();
  if (process.argv.includes('--hash')) {
    if (!existsSync(dest)) await fetchTree(dest);
    console.log(treeHash(dest));
  } else {
    const r = await ensureIbom(dest);
    const n = (d: string): number => readdirSync(d, { withFileTypes: true }).reduce((s, e) => s + (e.isDirectory() ? n(join(d, e.name)) : statSync(join(d, e.name)).isFile() ? 1 : 0), 0);
    console.log(`InteractiveHtmlBom ${IBOM.commit.slice(0, 7)} ${r.fetched ? 'fetched' : 'already there'}: ${n(dest)} files in ${dest}`);
  }
}
