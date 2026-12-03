// Runs `check_manufacturability` on the example projects (public repositories, pinned commits) through the MCP server
// as a client starts it, and compares the result with the one recorded in examples/<name>/expected-check.json.
//
//   npm run examples              compare (exit 1 on a difference)
//   npm run examples -- --write   record the current result
//
// Needs the network (GitHub) and KiCad for the BOM, DRC and ERC; kicad-happy for the pre-order checks. Nothing is sent
// to AtomX: a check runs on this machine only. The comparison keeps what does not change from one run to the next
// (board facts, BOM lines, questions, DRC and ERC counts, frame verdict); ids, dates and paths are left out.
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const here = import.meta.dirname;
const write = process.argv.includes('--write');

/** The MCP server's entry, from the sources (this repository, or the service's repository that exports it). */
function serverEntry(): string {
  for (let dir = here; dir !== dirname(dir); dir = dirname(dir)) {
    const p = join(dir, 'packages', 'mcp', 'src', 'stdio.ts');
    if (existsSync(p)) return p;
  }
  throw new Error('packages/mcp/src/stdio.ts not found');
}

type Result = Record<string, any>;

/** The part of a check result that is the same on every run with the same KiCad. */
export function stable(r: Result): Result {
  return {
    status: r.status,
    error: r.error,
    source: r.source && { kind: r.source.kind, url: r.source.url, commit: r.source.commit, license: r.source.license },
    project: r.project,
    board: r.board,
    assembly: r.assembly,
    starting_frame: r.starting_frame && { verdict: r.starting_frame.verdict },
    drc: r.drc && { ran: r.drc.ran, design_errors: r.drc.design_errors, unconnected: r.drc.unconnected, warnings: r.drc.warnings },
    erc: r.erc && { ran: r.erc.ran, errors: r.erc.errors, warnings: r.erc.warnings },
    fabrication_files_ok: r.fabrication_files_ok,
    bom: r.bom && {
      lines: r.bom.lines,
      by_status: r.bom.by_status,
      items: r.bom.items.map((i: Result) => ({ status: i.status, refs: i.refs, qty: i.qty, value: i.value, footprint: i.footprint, mpn: i.mpn, manufacturer: i.manufacturer, reason: i.reason })),
    },
    questions: (r.questions ?? []).map((q: Result) => ({ id: q.id, topic: q.topic, blocking: q.blocking, title: q.title, proposed: q.proposed })),
    pre_order_checks: r.pre_order_checks && { ran: r.pre_order_checks.tool.ran, regulators_found: r.pre_order_checks.regulators_found, rails: r.pre_order_checks.rails.map((x: Result) => ({ net: x.net, expected_v: x.expected_v, level: x.level })) },
  };
}

const dirs = readdirSync(here, { withFileTypes: true }).filter((d) => d.isDirectory() && existsSync(join(here, d.name, 'project.json'))).map((d) => d.name).sort();
const transport = new StdioClientTransport({
  command: process.execPath,
  args: [serverEntry()],
  // A throwaway data folder; ATOMX_API_URL is never called by a check.
  env: { ...process.env, ATOMX_DATA_DIR: mkdtempSync(join(tmpdir(), 'atomx-examples-')) } as Record<string, string>,
  stderr: 'inherit',
});
const client = new Client({ name: 'atomx-examples', version: '1' });
await client.connect(transport);

let differ = 0;
for (const name of dirs) {
  const project = JSON.parse(readFileSync(join(here, name, 'project.json'), 'utf8')) as { github_url: string };
  const t0 = Date.now();
  let r = (await client.callTool({ name: 'check_manufacturability', arguments: { github_url: project.github_url } }, undefined, { timeout: 600_000 })).structuredContent as Result;
  while (r.status === 'queued' || r.status === 'analyzing') {
    await new Promise((ok) => setTimeout(ok, 2000));
    r = ((await client.callTool({ name: 'order_status', arguments: { id: r.check_id } })).structuredContent as Result).check_result;
  }
  const env = r.environment as Result;
  const got = { kicad: env?.kicad?.version ?? null, kicad_happy: env?.kicad_happy?.found ?? false, result: stable(r) };
  const file = join(here, name, 'expected-check.json');
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  if (write) {
    writeFileSync(file, `${JSON.stringify(got, null, 2)}\n`);
    console.log(`${name}: recorded (${secs} s, KiCad ${got.kicad})`);
    continue;
  }
  const want = JSON.parse(readFileSync(file, 'utf8')) as typeof got;
  if (isDeepStrictEqual(want.result, got.result)) console.log(`${name}: same as recorded (${secs} s)`);
  else {
    differ++;
    console.log(`${name}: DIFFERENT from the record (recorded with KiCad ${want.kicad}, kicad-happy ${want.kicad_happy ? 'found' : 'absent'}; this run: KiCad ${got.kicad}, kicad-happy ${got.kicad_happy ? 'found' : 'absent'})`);
    for (const k of Object.keys(want.result)) if (!isDeepStrictEqual(want.result[k], got.result[k])) console.log(`  differs: ${k}`);
  }
}
await client.close();
process.exit(differ ? 1 : 0);
