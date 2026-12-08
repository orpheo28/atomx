// Installs the package as a user would, from an empty folder: builds it, packs it (`npm pack`), installs the tarball in
// a new folder and starts `npx atomx-mcp` there with an MCP client over stdio. Checks the four verbs, the five deprecated
// aliases and a check on a folder with no KiCad file (answered on this machine, nothing sent). Nothing is published.
//
//   npm run pack-test -w atomx-mcp
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const run = (cmd: string, args: string[], cwd: string) => execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });

run(npm, ['run', 'build'], root);
const packs = mkdtempSync(join(tmpdir(), 'atomx-pack-'));
run(npm, ['pack', '--pack-destination', packs], root);
const tgz = readdirSync(packs).find((f) => f.endsWith('.tgz'));
assert.ok(tgz, 'npm pack wrote no tarball');
const files = run('tar', ['-tzf', join(packs, tgz)], packs).trim().split('\n');
console.log(`${tgz}: ${files.length} files (${files.join(', ')})`);
assert.ok(files.every((f) => /^package\/(dist\/.+\.js|README\.md|LICENSE|package\.json)$/.test(f)), 'unexpected file in the package');

// A new, empty folder: only the tarball is installed there.
const user = mkdtempSync(join(tmpdir(), 'atomx-user-'));
run(npm, ['init', '-y'], user);
run(npm, ['install', '--no-audit', '--no-fund', join(packs, tgz)], user);

const data = mkdtempSync(join(tmpdir(), 'atomx-user-data-'));
const empty = mkdtempSync(join(tmpdir(), 'atomx-user-project-'));
const transport = new StdioClientTransport({
  command: npx,
  args: ['atomx-mcp'],
  cwd: user,
  env: { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '', ATOMX_DATA_DIR: data, ATOMX_API_URL: 'http://127.0.0.1:9' },
  stderr: 'inherit',
});
const client = new Client({ name: 'atomx-pack-test', version: '1' });
await client.connect(transport);
const { tools } = await client.listTools();
const VERBS = ['check', 'order', 'quote', 'track'];
const ALIASES = ['check_manufacturability', 'estimate_price', 'order_status', 'place_order', 'request_firm_quote'];
assert.deepEqual(tools.map((t) => t.name).sort(), [...VERBS, ...ALIASES].sort());
for (const t of tools.filter((x) => ALIASES.includes(x.name))) assert.match(t.description ?? '', /^Deprecated alias of `(check|quote|order|track)`, kept until 0\.5\.0/, t.name);
const check = (await client.callTool({ name: 'check', arguments: { local_path: empty } })).structuredContent as Record<string, any>;
assert.equal(check.environment.files_left_this_machine, false);
assert.equal(check.status, 'failed', 'an empty folder has no KiCad project');
await client.close();
console.log(`npx atomx-mcp from an empty folder: ${VERBS.length} verbs + ${ALIASES.length} deprecated aliases, local check answered (${check.status}: ${check.error})`);
