// The shared queue of KiCad readings (src/analysis/kicad-queue.ts): one at a time for the page and the MCP together.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { QUEUE_DIR, queueTickets, withKicadTurn } from '../src/analysis/kicad-queue.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

test('one reading at a time, in the order they came, and the turn is freed after a failure', async () => {
  const data = mkdtempSync(join(tmpdir(), 'queue-'));
  const log: string[] = [];
  const job = (name: string, ms: number, fail = false) => withKicadTurn(data, async () => {
    log.push(`${name}+`);
    await sleep(ms);
    log.push(`${name}-`);
    if (fail) throw new Error('boom');
    return name;
  }, { pollMs: 20 });
  const a = job('a', 150, true);
  await sleep(5);
  const waits: number[] = [];
  const b = withKicadTurn(data, async () => { log.push('b+'); await sleep(50); log.push('b-'); }, { pollMs: 20, onWait: (n) => { waits.push(n); } });
  await sleep(5);
  const c = job('c', 10);
  await assert.rejects(a, /boom/);
  await Promise.all([b, c]);
  assert.deepEqual(log, ['a+', 'a-', 'b+', 'b-', 'c+', 'c-']);
  assert.equal(waits[0], 1, 'b had one reading ahead');
  assert.deepEqual(readdirSync(join(data, QUEUE_DIR)), [], 'no ticket left');
});

test('the queue is shared by two processes on the same data folder (page and MCP)', async () => {
  const data = mkdtempSync(join(tmpdir(), 'queue-'));
  const mod = resolve(import.meta.dirname, '../src/analysis/kicad-queue.ts');
  const marker = join(data, 'other-running');
  const script = `import { withKicadTurn } from ${JSON.stringify(mod)}; import { writeFileSync, rmSync } from 'node:fs';
await withKicadTurn(${JSON.stringify(data)}, async () => { writeFileSync(${JSON.stringify(marker)}, '1'); await new Promise((r) => setTimeout(r, 600)); rmSync(${JSON.stringify(marker)}); }, { pollMs: 20 });`;
  const child = spawn(process.execPath, ['--input-type=module', '-e', script], { stdio: 'inherit' });
  const exited = new Promise((r) => child.on('exit', r));
  for (let i = 0; i < 200 && !existsSync(marker); i++) await sleep(20);
  assert.ok(existsSync(marker), 'the other process holds the turn');
  let sawMarker = true;
  await withKicadTurn(data, async () => { sawMarker = existsSync(marker); }, { pollMs: 20 });
  assert.equal(sawMarker, false, 'this reading started only after the other process finished');
  assert.equal(await exited, 0);
});

test('a ticket left by a dead process is dropped, so the queue never stays blocked', async () => {
  const data = mkdtempSync(join(tmpdir(), 'queue-'));
  mkdirSync(join(data, QUEUE_DIR));
  const old = join(data, QUEUE_DIR, '000000000000001-99999-dead.ticket');
  writeFileSync(old, '{}');
  const past = new Date(Date.now() - 10_000);
  utimesSync(old, past, past);
  assert.deepEqual(queueTickets(data, 5_000), []);
  writeFileSync(old, '{}');
  utimesSync(old, past, past);
  const t0 = Date.now();
  assert.equal(await withKicadTurn(data, async () => 'ran', { pollMs: 20, staleMs: 5_000 }), 'ran');
  assert.ok(Date.now() - t0 < 2_000);
  assert.equal(existsSync(old), false);
});
