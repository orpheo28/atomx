// Builds dist/ for npm: one file per entry, @atomx/check bundled in (it is not published on its own),
// the published dependencies left as imports. Node 22.13+ runs the output without TypeScript support.
import { build } from 'esbuild';
import { readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { dependencies: Record<string, string> };
rmSync(join(root, 'dist'), { recursive: true, force: true });
await build({
  absWorkingDir: root,
  entryPoints: ['src/stdio.ts', 'src/server.ts'],
  outdir: 'dist',
  bundle: true,
  splitting: true,
  format: 'esm',
  platform: 'node',
  target: 'node22.13',
  external: Object.keys(pkg.dependencies),
  legalComments: 'inline',
  logLevel: 'info',
});
