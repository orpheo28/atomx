// The one-line installs written in the public texts: every "Add to Cursor" link decodes to the configuration it
// claims (Cursor's format: cursor://anysphere.cursor-deeplink/mcp/install?name=<name>&config=<base64 of the server's
// entry, URL-encoded>), and the Claude Code line is the same everywhere.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..', '..', '..');
// The root of the public repository, or open/ in the service's repository, which exports it.
const OPEN = [join(ROOT, 'open'), ROOT].find((d) => existsSync(join(d, 'llms.txt')))!;
const FILES = [join(OPEN, 'README.md'), join(OPEN, 'llms.txt'), join(OPEN, 'docs', 'install.md'), join(ROOT, 'packages', 'mcp', 'README.md')];
const EXPECTED: Record<string, unknown> = {
  atomx: { command: 'npx', args: ['-y', 'atomx-mcp'] },
  'atomx-hosted': { url: 'https://mcp.getatomx.com/mcp' },
};

test('every Cursor install link decodes to the configuration of AtomX', () => {
  let n = 0;
  for (const f of FILES) {
    const text = readFileSync(f, 'utf8');
    for (const m of text.matchAll(/cursor:\/\/anysphere\.cursor-deeplink\/mcp\/install\?([^\s)"'`<>]+)/g)) {
      const q = new URLSearchParams(m[1]);
      const name = q.get('name')!;
      assert.ok(name in EXPECTED, `${f}: name ${name}`);
      const config = JSON.parse(Buffer.from(q.get('config')!, 'base64').toString('utf8'));
      assert.deepEqual(config, EXPECTED[name], `${f}: config of ${name}`);
      assert.match(m[1], /config=[A-Za-z0-9%]+$/, 'the base64 is URL-encoded (no raw + / =)');
      n++;
    }
  }
  assert.ok(n >= 4, `${n} links found`);
});

test('the Claude Code line is the same in every public text', () => {
  for (const f of FILES) {
    const text = readFileSync(f, 'utf8');
    assert.match(text, /claude mcp add atomx -- npx -y atomx-mcp/, f);
    assert.doesNotMatch(text, /claude mcp add --transport stdio atomx/, `${f}: the old line`);
  }
});
