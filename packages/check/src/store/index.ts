// The local store: the checks made on this machine, in a SQLite file of the data folder (Node >= 22.13 has SQLite
// built in). The AtomX service uses the same interface over Postgres.
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SqliteStore } from './sqlite.ts';
import type { Store } from './types.ts';

export * from './types.ts';
export { newId, kindOfId, ID_PATTERN } from './ids.ts';
export { SqliteStore } from './sqlite.ts';
export { SQLITE_SCHEMA } from './schema.ts';

/** The repository root, when running from the sources (a package.json with workspaces). */
function findRepoRoot(start: string): string | null {
  let dir = start;
  for (let i = 0; i < 8; i++) {
    const pkg = join(dir, 'package.json');
    if (existsSync(pkg)) {
      try {
        const json = JSON.parse(readFileSync(pkg, 'utf8')) as { workspaces?: unknown };
        if (json.workspaces) return dir;
      } catch {
        // not a readable package.json: keep looking
      }
    }
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

/**
 * Data folder: ATOMX_DATA_DIR; else <repository>/data when running from the sources
 * (ignored by git); else ~/.atomx when installed from npm.
 */
export function defaultDataDir(): string {
  if (process.env.ATOMX_DATA_DIR) return resolve(process.env.ATOMX_DATA_DIR);
  const here = dirname(fileURLToPath(import.meta.url));
  if (!here.includes(`${'/'}node_modules${'/'}`)) {
    const root = findRepoRoot(here) ?? findRepoRoot(process.cwd());
    if (root) return join(root, 'data');
  }
  return join(homedir(), '.atomx');
}

/** The store of this machine: SQLite in the data folder. */
export function openLocalStore(opts: { dataDir?: string } = {}): Store {
  return new SqliteStore(opts.dataDir ?? defaultDataDir());
}
