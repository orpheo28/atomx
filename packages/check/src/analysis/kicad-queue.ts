// One KiCad reading at a time for the whole service (decided by AtomX, 3 Dec. 2026): the quote page and the MCP
// server are separate processes (and separate containers in docker-compose.yml), so the queue lives in the data
// folder they share, not in memory.
//
// Each reading waiting or running holds a ticket, a file in <dataDir>/file-lectures/ whose name starts with the time
// it joined: the oldest ticket runs, the others wait, first come first served whatever the process. A live ticket
// is touched every few seconds; one not touched for STALE_MS (its process died, or the container restarted) is
// removed by whoever sees it, so the queue never stays blocked.
import { mkdirSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { hostname } from 'node:os';
import { join } from 'node:path';

export const QUEUE_DIR = 'file-lectures';
const HEARTBEAT_MS = 5_000;
const STALE_MS = 60_000;

export interface QueueOptions {
  /** Called when the number of readings ahead changes, and at least every minute while waiting. */
  onWait?: (ahead: number) => void | Promise<void>;
  pollMs?: number;
  /** Tests only. */
  staleMs?: number;
  heartbeatMs?: number;
}

/** The readings waiting or running in the shared queue, oldest first (stale tickets left out). */
export function queueTickets(dataDir: string, staleMs = STALE_MS, now = Date.now()): string[] {
  const dir = join(dataDir, QUEUE_DIR);
  let names: string[];
  try { names = readdirSync(dir).filter((n) => n.endsWith('.ticket')); } catch { return []; }
  const live: string[] = [];
  for (const n of names) {
    try {
      if (now - statSync(join(dir, n)).mtimeMs > staleMs) rmSync(join(dir, n), { force: true });
      else live.push(n);
    } catch { /* removed meanwhile */ }
  }
  return live.sort();
}

/** Runs fn when this ticket is the oldest in the shared queue of dataDir, then frees the turn. */
export async function withKicadTurn<T>(dataDir: string, fn: () => Promise<T>, opts: QueueOptions = {}): Promise<T> {
  const dir = join(dataDir, QUEUE_DIR);
  mkdirSync(dir, { recursive: true });
  const staleMs = opts.staleMs ?? STALE_MS;
  const name = `${String(Date.now()).padStart(15, '0')}-${process.pid}-${randomBytes(4).toString('hex')}.ticket`;
  const file = join(dir, name);
  const write = () => writeFileSync(file, JSON.stringify({ pid: process.pid, host: hostname(), since: new Date().toISOString() }));
  write();
  // Touched while alive; written again if someone removed it (a pause longer than staleMs), at the same place.
  const beat = setInterval(() => {
    const t = new Date();
    try { utimesSync(file, t, t); } catch { try { write(); } catch { /* data folder gone: nothing to hold */ } }
  }, opts.heartbeatMs ?? HEARTBEAT_MS);
  beat.unref();
  try {
    let lastAhead = -1;
    let lastReport = 0;
    for (;;) {
      const tickets = queueTickets(dataDir, staleMs);
      if (!tickets.includes(name)) { write(); continue; }
      const ahead = tickets.indexOf(name);
      if (ahead === 0) break;
      if (ahead !== lastAhead || Date.now() - lastReport > 60_000) {
        lastAhead = ahead;
        lastReport = Date.now();
        await opts.onWait?.(ahead);
      }
      await new Promise((r) => setTimeout(r, opts.pollMs ?? 500));
    }
    return await fn();
  } finally {
    clearInterval(beat);
    rmSync(file, { force: true });
  }
}
