// Local mode (`npx atomx-mcp`): what leaves the machine. A fake AtomX service records every call. A price sends the
// price variables and the BOM lines only (no reference designator, no path, no name); a firm quote sends the files only
// with the user's consent, and only the KiCad files of the folder; an excluded destination sends nothing; a check of
// this machine is answered here; the service's own errors reach the agent as they are.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { unzipSync } from 'fflate';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { SqliteStore, type BomLine } from '@atomx/check';
import { createAtomxServer } from '../src/server.ts';
import { apiUrl, DEFAULT_API_URL, httpService, ServiceError, zipProject, type AtomxService } from '../src/remote.ts';

type Call = { tool: string; body: unknown; zip?: Uint8Array | null };

function fakeService(fail: ServiceError | null = null): AtomxService & { calls: Call[] } {
  const calls: Call[] = [];
  const guard = () => { if (fail) throw fail; };
  return {
    url: 'https://atomx.test',
    calls,
    async estimate(body) { calls.push({ tool: 'estimate', body }); guard(); return { status: 'estimate_unavailable', estimates: [], reason: 'No factory price grid is connected to AtomX yet, so no instant estimate is given.', price: null, currency: null, firm_quote: 'terms', next_tool: 'quote' }; },
    async quote(fields, project) { calls.push({ tool: 'quote', body: fields, zip: project?.zip ?? null }); guard(); return { quote_request_id: 'AQ-20261203-ABCDEFGHJK', status: 'waiting_factory', delivery_status: 'open', response_target: '2026-12-04T17:00:00.000Z', factory_region: 'Asia', reason: null, terms: 'terms', consent_recorded: 'consent', project: 'p', web_url: null, bringup_plan_url: null, quote: null, message: 'ok', next_tool: 'track' }; },
    async order(fields) {
      calls.push({ tool: 'order', body: fields }); guard();
      const approval_url = 'https://atomx.test/commande/AO-20261210-ABCDEFGHJK.secret';
      return { order: { id: 'AO-20261210-ABCDEFGHJK', quote_id: fields.quote_id, channel: 'network', expected_total: fields.expected_total, idempotency_key: fields.idempotency_key, status: 'awaiting_approval', approval: { by: null, at: null, method: null }, approval_url, consent_files_to_factory: null, purchase_order_ref: null, steps: [], promised_delivery_date: null, actual_delivery_date: null, unknown: [], spec_version: '0.1-draft', _meta: { sandbox: true, executed: false, charged: false, factory_label: 'Pilot factory', quote_status: 'estimate', waiting_for: 'user' } }, approval_url, replayed: false, sandbox: true, executed: false, charged: false, message: 'ok' };
    },
    async answer(fields) {
      calls.push({ tool: 'answer', body: fields }); guard();
      return { quote_request_id: fields.quote_request_id, status: 'waiting_factory', factory_question: { asked_at: '2026-12-09T10:12:00.000Z', text: 'Can we use ENIG instead of HASL?', topics: ['finish'], proposed_answer: null, answer: fields.factory_question_answer ?? null, answered_at: '2026-12-09T11:00:00.000Z' }, response_target: '2026-12-10T11:00:00.000Z', quote: null, message: 'The answer is recorded and passed on to the factory as written.', next_tool: 'track', mode: 'live' } as never;
    },
    async orderLegacy(fields) { calls.push({ tool: 'place_order', body: fields }); guard(); return { order_intent_id: 'AO-20261203-ABCDEFGHJK', status: 'awaiting_approval', approval_url: 'https://atomx.test/commande/AO-20261203-ABCDEFGHJK.secret', executed: false, charged: false, quote_status: 'quoted', quote: null, delivery_status: 'open', message: 'ok' }; },
    async status(id) { calls.push({ tool: 'status', body: id }); guard(); return { id, kind: 'quote', status: 'received', status_meaning: '', created_at: '', updated_at: '', parent_id: null, web_url: null, quote: null, response_target: null, factory_question: null, terms: null, check: null, linked: [], history: [], steps: null, expected_delivery: null, delay: null }; },
  };
}

const line = (o: Partial<BomLine>): BomLine => ({
  refs: ['R1'], qty: 1, value: '10k', footprint: 'R_0402_1005Metric', footprint_lib: 'Resistor_SMD', dnp: false, mpn: null, manufacturer: null, lcsc: null,
  distributors: [], package: '0402', status: 'ok', label: '', reason: '', cause: 'passive_standard', prefill: null as unknown as BomLine['prefill'], ...o,
});

/** A folder with a KiCad project and files that must never leave the machine. */
function projectFolder(): string {
  const dir = mkdtempSync(join(tmpdir(), 'atomx-local-projet-'));
  writeFileSync(join(dir, 'secret-board.kicad_pro'), '{}');
  writeFileSync(join(dir, 'secret-board.kicad_pcb'), '(kicad_pcb (version 20240108))');
  writeFileSync(join(dir, 'secret-board.kicad_sch'), '(kicad_sch (version 20231120))');
  writeFileSync(join(dir, '.env'), 'TOKEN=never');
  writeFileSync(join(dir, 'notes-privees.txt'), 'never');
  mkdirSync(join(dir, 'firmware'));
  writeFileSync(join(dir, 'firmware', 'main.c'), 'int main(){}');
  return dir;
}

async function connect(service: AtomxService) {
  const store = new SqliteStore(mkdtempSync(join(tmpdir(), 'atomx-local-')));
  const server = createAtomxServer({ store, transport: 'stdio', allowLocalPaths: true, publicUrl: null, service });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'local-test', version: '1' });
  await Promise.all([server.connect(a), client.connect(b)]);
  const folder = projectFolder();
  // A check made on this machine (the reading itself is covered by the core tests and the local run on real projects).
  const analysis = {
    project: { name: 'secret-board', kicad_major: '8', has_schematic: true },
    board: { copper_layers: 2, outline_mm: { width: 40, height: 30 }, thickness_mm: 1.6, fab: { copper_finish: null }, stats: null,
      assembly: { mounted: 3, top: 3, bottom: 0, smd: 3, tht: 0, solder_joints: 10, smd_joints: 10, tht_joints: 0, bga_refs: [], qfn_refs: [], finest_pitch_mm: 0.5, finest_pitch_ref: 'U1' } },
    bom: { lines: [line({ refs: ['R1', 'R2'], qty: 2 }), line({ refs: ['U1'], value: 'ESP32-C3', footprint: 'QFN-32', mpn: 'ESP32-C3', manufacturer: 'Espressif', status: 'warn' })], summary: { purchased_lines: 2, lines: 2, by_status: { bad: 0, warn: 1, ok: 1, none: 0 }, mpn_share: 0.5 } },
    questions: [], limits: [], fabrication: { ok: true }, drc: { ran: false, design_errors: 0, unconnected: 0, design_warnings: 0, types: [] },
  };
  const check = await store.create('check', 'checked', { input: { kind: 'local', path: folder }, steps: [], analysis, source: { kind: 'local', url: null, commit: null, license: null } });
  const call = (name: string, args: Record<string, unknown>) => client.callTool({ name, arguments: args });
  return { store, client, call, checkId: check.id, folder, close: async () => { await client.close(); await store.close(); } };
}

const quoteArgs = (checkId: string, o: Record<string, unknown> = {}) => ({ check_id: checkId, quantity: 10, delivery_country: 'fr', contact_name: 'Local Test', consent_files_to_factories: true, ...o });

test('the service address: ATOMX_API_URL, else https://app.getatomx.com', () => {
  assert.equal(DEFAULT_API_URL, 'https://app.getatomx.com');
  assert.equal(apiUrl({}), 'https://app.getatomx.com');
  assert.equal(apiUrl({ ATOMX_API_URL: 'http://localhost:3100/' }), 'http://localhost:3100');
  assert.equal(apiUrl({ ATOMX_API_URL: 'not a url' }), 'https://app.getatomx.com');
});

test('a price sends the price variables and the BOM lines only', async () => {
  const s = fakeService();
  const { call, checkId, folder, close } = await connect(s);
  const r = await call('estimate_price', { check_id: checkId, quantity: 10, delivery_country: 'de' });
  assert.ok(!r.isError, JSON.stringify(r.content));
  const out = r.structuredContent as { status: string; sent_to_atomx: string };
  assert.equal(out.status, 'estimate_unavailable');
  assert.match(out.sent_to_atomx, /^Price variables .* and 2 BOM line\(s\) .* No file\.$/);
  assert.equal(s.calls.length, 1);
  const body = s.calls[0].body as { variables: Record<string, unknown>; bom: Record<string, unknown>[]; quantity: number; delivery_country: string };
  assert.equal(body.quantity, 10);
  assert.equal(body.delivery_country, 'DE');
  assert.equal(body.variables.smd_joints, 10);
  assert.equal(body.variables.finish, 'ENIG', 'pitch of 0.5 mm: ENIG by the AtomX rule');
  assert.deepEqual(Object.keys(body.bom[0]).sort(), ['footprint', 'manufacturer', 'mpn', 'qty', 'status', 'value']);
  const sent = JSON.stringify(body);
  for (const secret of ['secret-board', folder, 'R1', 'U1']) assert.ok(!sent.includes(`"${secret}"`) && !sent.includes(folder), `${secret} must not leave the machine`);
  await close();
});

test('a firm quote: nothing without consent; with it, the KiCad files of the folder only', async () => {
  const s = fakeService();
  const { call, checkId, folder, close } = await connect(s);
  const no = await call('request_firm_quote', quoteArgs(checkId, { consent_files_to_factories: false }));
  assert.equal(no.isError, true);
  assert.match(JSON.stringify(no.content), /no file sent/);
  assert.equal(s.calls.length, 0, 'nothing reached AtomX');

  const r = await call('request_firm_quote', quoteArgs(checkId, { answers: { 'q-1': 'yes' } }));
  assert.ok(!r.isError, JSON.stringify(r.content));
  const out = r.structuredContent as { quote_request_id: string; files_sent: string };
  assert.equal(out.quote_request_id, 'AQ-20261203-ABCDEFGHJK');
  assert.match(out.files_sent, new RegExp(`^3 KiCad file\\(s\\) of the folder ${folder.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} .*with the user's consent\\.$`));
  const sentFields = s.calls[0].body as Record<string, unknown>;
  assert.equal(sentFields.check_id, null, 'a check id of this machine means nothing to AtomX');
  assert.equal(sentFields.consent_files_to_factories, true);
  assert.deepEqual(sentFields.answers, { 'q-1': 'yes' });
  assert.ok(!JSON.stringify(sentFields).includes(folder), 'the local path is not sent');
  const names = Object.keys(unzipSync(s.calls[0].zip!)).sort();
  assert.deepEqual(names, ['secret-board.kicad_pcb', 'secret-board.kicad_pro', 'secret-board.kicad_sch']);
  await close();
});

test('quote: the price sends no file; with request_firm and consent, the same files as request_firm_quote', async () => {
  const s = fakeService();
  const { call, checkId, close } = await connect(s);
  const price = await call('quote', { check_id: checkId, quantity: 10, delivery_country: 'de' });
  assert.ok(!price.isError, JSON.stringify(price.content));
  const p = price.structuredContent as { estimate: { sent_to_atomx: string }; firm_request: null };
  assert.match(p.estimate.sent_to_atomx, /No file\.$/);
  assert.equal(p.firm_request, null);
  assert.deepEqual(s.calls.map((c) => c.tool), ['estimate']);

  const no = (await call('quote', { ...quoteArgs(checkId, { consent_files_to_factories: false }), request_firm: true })).structuredContent as { firm_request: null; firm_request_error: string };
  assert.equal(no.firm_request, null);
  assert.match(no.firm_request_error, /no file sent/);
  assert.deepEqual(s.calls.map((c) => c.tool), ['estimate', 'estimate'], 'no file without consent');

  const yes = (await call('quote', { ...quoteArgs(checkId), request_firm: true })).structuredContent as { estimate: unknown; firm_request: { quote_request_id: string; files_sent: string } };
  assert.ok(yes.estimate);
  assert.equal(yes.firm_request.quote_request_id, 'AQ-20261203-ABCDEFGHJK');
  assert.match(yes.firm_request.files_sent, /^3 KiCad file\(s\) of the folder /);
  assert.deepEqual(Object.keys(unzipSync(s.calls.at(-1)!.zip!)).sort(), ['secret-board.kicad_pcb', 'secret-board.kicad_pro', 'secret-board.kicad_sch']);

  const ru = await call('quote', { ...quoteArgs(checkId, { delivery_country: 'RU' }), request_firm: true });
  assert.equal(ru.isError, true);
  assert.match(JSON.stringify(ru.content), /Nothing was sent to AtomX/);
  assert.equal(s.calls.length, 4, 'an excluded destination: no price asked, nothing sent');
  await close();
});

test('quote answers the factory\'s question: the answer only goes to AtomX, nothing else; mixed calls are refused', async () => {
  const service = fakeService();
  const t = await connect(service);
  try {
    const r = await t.call('quote', { quote_request_id: 'AQ-20261203-ABCDEFGHJK', factory_question_answer: 'Keep lead-free HASL.' });
    assert.equal(r.isError, undefined, JSON.stringify(r.content));
    const out = r.structuredContent as { estimate: unknown; firm_request: unknown; factory_answer: { status: string; factory_question: { answer: string }; next_tool: string } };
    assert.deepEqual([out.estimate, out.firm_request], [null, null], 'no price is computed and no request recorded');
    assert.equal(out.factory_answer.status, 'waiting_factory');
    assert.equal(out.factory_answer.factory_question.answer, 'Keep lead-free HASL.');
    assert.deepEqual(service.calls, [{ tool: 'answer', body: { quote_request_id: 'AQ-20261203-ABCDEFGHJK', factory_question_answer: 'Keep lead-free HASL.' } }], 'only the id and the answer leave the machine');
    // With a price or a firm request in the same call: refused, nothing sent.
    const mixed = await t.call('quote', { quote_request_id: 'AQ-20261203-ABCDEFGHJK', factory_question_answer: 'x', quantity: 10 });
    assert.equal(mixed.isError, true);
    assert.match(JSON.stringify(mixed.content), /quantity is not part of it/);
    assert.equal(service.calls.length, 1);
    // Without a quantity and without an answer: quote says what it needs.
    const none = await t.call('quote', { check_id: t.checkId });
    assert.equal(none.isError, true);
    assert.match(JSON.stringify(none.content), /quantity is required/);
  } finally {
    await t.close();
  }
});

test('a GitHub project is not uploaded: AtomX reads the same commit', async () => {
  const s = fakeService();
  const { store, call, close } = await connect(s);
  const gh = await store.create('check', 'checked', { input: { kind: 'github', url: 'https://github.com/o/r' }, steps: [], source: { kind: 'github', url: 'https://github.com/o/r/tree/0123456789abcdef0123456789abcdef01234567', commit: '0123456789abcdef0123456789abcdef01234567' } });
  const r = await call('request_firm_quote', quoteArgs(gh.id));
  assert.match((r.structuredContent as { files_sent: string }).files_sent, /^No file from this machine/);
  assert.equal((s.calls[0].body as { github_url: string }).github_url, 'https://github.com/o/r/tree/0123456789abcdef0123456789abcdef01234567');
  assert.equal(s.calls[0].zip, null);
  await close();
});

test('an excluded destination sends nothing', async () => {
  const s = fakeService();
  const { call, checkId, close } = await connect(s);
  const r = await call('request_firm_quote', quoteArgs(checkId, { delivery_country: 'RU' }));
  assert.equal(r.isError, true);
  assert.match(JSON.stringify(r.content), /Nothing was sent to AtomX/);
  assert.equal(s.calls.length, 0);
  await close();
});

test('order and status: a check of this machine is answered here, the rest by AtomX', async () => {
  const s = fakeService();
  const { call, checkId, close } = await connect(s);
  const local = await call('order_status', { id: checkId });
  assert.ok(!local.isError, JSON.stringify(local.content));
  assert.equal((local.structuredContent as { kind: string }).kind, 'check');
  assert.equal(s.calls.length, 0);
  const remote = await call('order_status', { id: 'AQ-20261203-ABCDEFGHJK' });
  assert.equal((remote.structuredContent as { status: string }).status, 'received');
  const o = await call('place_order', { quote_request_id: 'AQ-20261203-ABCDEFGHJK', shipping_country: 'FR', contact_name: 'Local Test' });
  assert.equal((o.structuredContent as { charged: boolean }).charged, false);
  assert.equal((o.structuredContent as { status: string }).status, 'awaiting_approval', 'no order waits for AtomX: the alias answers as order');
  assert.match((o.structuredContent as { approval_url: string }).approval_url, /\/commande\//);
  // order (0.4): the agent gets the approval link; it cannot approve in the person's place.
  const spec = await call('order', { quote_id: 'AQ-20261210-ABCDEFGHJK', expected_total: { amount: 412.5, currency: 'EUR' }, idempotency_key: 'local-test-1', contact_name: 'Local Test', shipping_country: 'FR', consent_files_to_factory: true });
  assert.ok(!spec.isError, JSON.stringify(spec.content));
  const so = spec.structuredContent as { order: { status: string }; approval_url: string; charged: boolean };
  assert.equal(so.order.status, 'awaiting_approval');
  assert.match(so.approval_url, /\/commande\//);
  assert.equal(so.charged, false);
  assert.deepEqual(s.calls.map((c) => c.tool), ['status', 'place_order', 'order']);
  await close();
});

test('the service unreachable or refusing: the agent gets the reason, no price is made up', async () => {
  const { call, checkId, close } = await connect(fakeService(new ServiceError('The AtomX service at https://atomx.test could not be reached (TypeError). Nothing was sent or recorded; no price is given without it.', null)));
  const r = await call('estimate_price', { check_id: checkId, quantity: 10 });
  assert.equal(r.isError, true);
  assert.match(JSON.stringify(r.content), /no price is given without it/);
  await close();
  // The real client against an address where nothing listens.
  const http = httpService('http://127.0.0.1:9', 'test');
  await assert.rejects(http.status('AQ-20261203-ABCDEFGHJK'), /could not be reached/);
});

test('zipProject keeps the KiCad files and refuses an empty folder', () => {
  const z = zipProject(projectFolder());
  assert.equal(z.files, 3);
  assert.throws(() => zipProject(mkdtempSync(join(tmpdir(), 'atomx-vide-'))), /No KiCad file/);
});

test('service errors: { error: { code, message } } since 0.4, the plain { error } of 0.3 still read; the key is optional', async () => {
  const { errorOf, apiKey } = await import('../src/remote.ts');
  assert.deepEqual(errorOf({ error: { code: 'rate_limited', message: 'Too many calls.' } }, 429), { message: 'Too many calls.', code: 'rate_limited' });
  assert.deepEqual(errorOf({ error: 'Unknown id' }, 404), { message: 'Unknown id', code: null });
  assert.deepEqual(errorOf(null, 502), { message: 'The AtomX service answered HTTP 502.', code: null });
  assert.equal(apiKey({}), null);
  assert.equal(apiKey({ ATOMX_API_KEY: 'sk-other' }), null);
  assert.equal(apiKey({ ATOMX_API_KEY: ` atx_test_${'a'.repeat(32)} ` }), `atx_test_${'a'.repeat(32)}`);
});
