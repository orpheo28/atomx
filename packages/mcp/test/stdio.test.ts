// The server as an MCP client starts it (`npx atomx-mcp` runs dist/stdio.js; here src/stdio.ts): local mode, five
// tools, a throwaway data folder, and a service address that answers nothing. A check of a folder with no KiCad file
// fails here without calling the service; a price without a check sends nothing either.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

test('stdio: local mode, five tools, nothing sent without a check', async () => {
  const data = mkdtempSync(join(tmpdir(), 'atomx-stdio-'));
  const empty = mkdtempSync(join(tmpdir(), 'atomx-stdio-empty-'));
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [join(import.meta.dirname, '..', 'src', 'stdio.ts')],
    env: { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '', ATOMX_DATA_DIR: data, ATOMX_API_URL: 'http://127.0.0.1:9' },
    stderr: 'pipe',
  });
  let stderr = '';
  transport.stderr?.on('data', (b: Buffer) => (stderr += b.toString()));
  const client = new Client({ name: 'stdio-test', version: '1' });
  await client.connect(transport);
  try {
    assert.match(client.getInstructions() ?? '', /This server runs on the user's machine/);
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map((t) => t.name).sort(), ['check_manufacturability', 'estimate_price', 'order_status', 'place_order', 'request_firm_quote']);

    const check = (await client.callTool({ name: 'check_manufacturability', arguments: { local_path: empty } })).structuredContent as Record<string, any>;
    assert.equal(check.status, 'failed');
    assert.equal(check.environment.files_left_this_machine, false);

    const est = await client.callTool({ name: 'estimate_price', arguments: { check_id: check.check_id, quantity: 5 } });
    assert.equal(est.isError, true);
    assert.match(JSON.stringify(est.content), /not finished|check_id/);
    assert.match(stderr, /AtomX service: http:\/\/127\.0\.0\.1:9; local checks in /);
  } finally {
    await client.close();
  }
});
