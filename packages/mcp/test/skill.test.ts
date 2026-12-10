// The skills (skills/atomx/ for any agent, skills/text-to-cad/atomx/ for text-to-cad) must name only what the server
// really returns: every field written in `code` is a tool name, a property of a tool's input or output schema, a key
// of specs/frame.json, or a value the server sends. Fails when a tool or a field is renamed without the skills.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { CHECK_STATUSES, ORDER_STATUSES, QUOTE_STATUSES, SqliteStore } from '@atomx/check';
import { createAtomxServer } from '../src/server.ts';
import { httpService } from '../src/remote.ts';

const ROOT = join(import.meta.dirname, '..', '..', '..');
// specs/ at the root of the public repository; open/specs/ in the service's repository, which exports it.
const SPECS = [join(ROOT, 'specs'), join(ROOT, 'open', 'specs')].find((d) => existsSync(join(d, 'frame.json')))!;
const SKILLS = ['skills/atomx', 'skills/text-to-cad/atomx'];

/** Every key and every enum or literal value of a JSON schema, or of a JSON value. */
function collect(node: unknown, keys: Set<string>, values: Set<string>): void {
  if (Array.isArray(node)) {
    for (const n of node) collect(n, keys, values);
    return;
  }
  if (typeof node === 'string') return void values.add(node);
  if (!node || typeof node !== 'object') return;
  for (const [k, v] of Object.entries(node)) {
    keys.add(k);
    if (k === 'enum' && Array.isArray(v)) for (const x of v) values.add(String(x));
    if (k === 'const') values.add(String(v));
    collect(v, keys, values);
  }
}

test('SKILL.md and official-sources.md name only real tools, fields and values', async () => {
  const store = new SqliteStore(mkdtempSync(join(tmpdir(), 'atomx-skill-')));
  const server = createAtomxServer({ store, transport: 'stdio', allowLocalPaths: true, service: httpService('http://127.0.0.1:9') });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'skill-test', version: '1' });
  await Promise.all([server.connect(a), client.connect(b)]);
  const { tools } = await client.listTools();
  const keys = new Set<string>();
  const values = new Set<string>();
  for (const t of tools) {
    keys.add(t.name);
    collect(t.inputSchema, keys, values);
    collect(t.outputSchema, keys, values);
  }
  const frame = JSON.parse(readFileSync(join(SPECS, 'frame.json'), 'utf8')) as Record<string, unknown>;
  collect(frame, keys, values);
  // Statuses returned by order_status (a string in its schema).
  for (const st of [...CHECK_STATUSES, ...QUOTE_STATUSES, ...ORDER_STATUSES]) values.add(st);
  await client.close();
  await store.close();

  // Words in `code` that are not server names: commands (text-to-cad's cad, the install line), file names, placeholders, report marks.
  const outside = /^(cad|cad .*|cad==[\d.]+|claude .*|atomx-mcp|https:\/\/.*|frame\.json.*|quote-terms\.md|<.*|\/mcp|✅ pass|❌ fail|❓ need more info|\.\.\.)$/;
  for (const file of SKILLS.flatMap((d) => [`${d}/SKILL.md`, `${d}/references/official-sources.md`, `${d}/references/report-template.md`])) {
    const md = readFileSync(join(ROOT, file), 'utf8').replace(/```[\s\S]*?```/g, '');
    const named = [...md.matchAll(/`([^`\n]+)`/g)].map((m) => m[1]);
    for (const n of named) {
      if (outside.test(n)) continue;
      // "consent_files_to_factories: true", "executed: false": a field and a value.
      const [field] = n.split(/[:\s]/);
      const known = values.has(n) || values.has(field) || field.split('.').every((seg) => keys.has(seg));
      assert.ok(known, `${file} : « ${n} » n'est ni un outil, ni un champ, ni une valeur du serveur`);
    }
    // Field paths given in frame.json: each segment exists.
    for (const m of md.matchAll(/`frame\.json ([a-z_.]+)`/g)) {
      let node: unknown = frame;
      for (const seg of m[1].split('.')) {
        assert.ok(node && typeof node === 'object' && seg in node, `${file} : chemin frame.json absent : ${m[1]}`);
        node = (node as Record<string, unknown>)[seg];
      }
    }
  }
});
