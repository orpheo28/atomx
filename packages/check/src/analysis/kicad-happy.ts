// kicad-happy (MIT, Copyright (c) 2025 Andrew Klofas, https://github.com/aklofas/kicad-happy) is run as a separate
// program, never imported: its schematic analyzer, its board analyzer, then its "fab release gate" on their two
// outputs. It is fetched at a pinned commit by packages/check/scripts/kicad-happy.ts (THIRD_PARTY.md).
//
// How it runs (code read before use, 3 Dec. 2026):
// - without network: --lifecycle (the only option that queries distributors) is never passed, and only the KiCad
//   analyzers are fetched (the distributor and datasheet skills are not on disk);
// - without keys: a clean environment (PATH, HOME, LANG only), never process.env; python -E -s -B;
// - in its own output folder, as the working directory: it writes there only (its JSON and capability_mode.json);
// - with the same limits as the KiCad reading: 240 s per command, and on Linux the 3 GB of the container as
//   address space; one analysis at a time in this process, like the KiCad reading of the AtomX service.
// When it fails or runs out of time, the reading goes on without its results and says so.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { homedir } from 'node:os';

export interface KicadHappyInstall {
  dir: string;
  python: string;
  commit: string | null;
}

export interface KicadHappyOutput {
  ran: boolean;
  commit: string | null;
  ms: number;
  /** Parsed outputs (null when the step did not run or failed). Raw files stay in the output folder. */
  schematic: Record<string, unknown> | null;
  pcb: Record<string, unknown> | null;
  gate: Record<string, unknown> | null;
  /** What failed, in plain words (French). */
  errors: string[];
}

const TIMEOUT_MS = 240_000;
/** Address space for the Python process on Linux: the 3 GB of the container (docker-compose.yml). */
const MEMORY_KB = 3 * 1024 * 1024;

function findUp(start: string, rel: string): string | null {
  let d = resolve(start);
  for (;;) {
    if (existsSync(join(d, rel))) return join(d, rel);
    const up = dirname(d);
    if (up === d) return null;
    d = up;
  }
}

let cached: KicadHappyInstall | null | undefined;
// A clean environment, never process.env (no key reaches Python). Cast because Next.js makes NODE_ENV required.
const clean = (e: Record<string, string>) => e as unknown as NodeJS.ProcessEnv;
const CLEAN_PATH = clean({ PATH: '/usr/bin:/bin' });

/** Where kicad-happy and Python are, or null (then the reading goes on without the pre-order checks). */
export function findKicadHappy(): KicadHappyInstall | null {
  if (cached !== undefined) return cached;
  const env = process.env.ATOMX_KICAD_HAPPY_DIR;
  const dir = env && existsSync(join(env, 'skills/kicad/scripts/analyze_schematic.py')) ? env : (() => {
    // The repository's vendor/ (from the sources), else ~/.atomx/vendor/ (a local install of atomx-mcp).
    const v = findUp(process.cwd(), 'vendor/kicad-happy/skills/kicad/scripts/analyze_schematic.py') ?? [join(homedir(), '.atomx/vendor/kicad-happy/skills/kicad/scripts/analyze_schematic.py')].find(existsSync);
    return v ? resolve(v, '../../../..') : null;
  })();
  // kicad-happy needs Python 3.10 or later (the macOS /usr/bin/python3 is 3.9; the KiCad 10 image has 3.13).
  const recent = (p: string) => spawnSync(p, ['-E', '-s', '-c', 'import sys; sys.exit(0 if sys.version_info >= (3, 10) else 1)'], { env: CLEAN_PATH, timeout: 10_000 }).status === 0;
  const python = [process.env.ATOMX_PYTHON, '/usr/bin/python3', '/opt/homebrew/bin/python3', '/usr/local/bin/python3'].find((p): p is string => !!p && existsSync(p) && recent(p));
  if (!dir || !python) return (cached = null);
  let commit: string | null = null;
  try {
    commit = (JSON.parse(readFileSync(join(dir, 'VERSION.json'), 'utf8')) as { commit?: string }).commit ?? null;
  } catch { /* fetched by hand: commit unknown */ }
  return (cached = { dir, python, commit });
}

/** Resets the cache (tests). */
export function resetKicadHappyCache(): void {
  cached = undefined;
}

// One analysis at a time in this process.
const g = globalThis as unknown as { __atomxKhQueue?: { busy: boolean; waiting: (() => void)[] } };
const queue = (g.__atomxKhQueue ??= { busy: false, waiting: [] });
async function oneAtATime<T>(fn: () => Promise<T>): Promise<T> {
  if (queue.busy) await new Promise<void>((r) => queue.waiting.push(r));
  queue.busy = true;
  try {
    return await fn();
  } finally {
    queue.busy = false;
    queue.waiting.shift()?.();
  }
}

interface Ran { code: number | null; timedOut: boolean; stderr: string }

function runPython(k: KicadHappyInstall, script: string, args: string[], cwd: string): Promise<Ran> {
  const py = [k.python, '-E', '-s', '-B', join(k.dir, 'skills/kicad/scripts', script), ...args];
  // Linux: the address space is capped by the shell before Python starts (ulimit -v, in KB).
  const [cmd, argv] = process.platform === 'linux'
    ? ['/bin/sh', ['-c', `ulimit -v ${MEMORY_KB} 2>/dev/null; exec "$@"`, 'kicad-happy', ...py]]
    : [py[0], py.slice(1)];
  const env: Record<string, string> = { PATH: '/usr/bin:/bin', HOME: cwd, XDG_CACHE_HOME: join(cwd, '.cache'), LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8', PYTHONDONTWRITEBYTECODE: '1', PYTHONHASHSEED: '0' };
  return new Promise((done) => {
    const child = spawn(cmd as string, argv as string[], { cwd, env: clean(env), stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    let timedOut = false;
    child.stderr.on('data', (d: Buffer) => { if (stderr.length < 200_000) stderr += d.toString(); });
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, TIMEOUT_MS);
    child.on('error', (e) => { clearTimeout(timer); done({ code: null, timedOut, stderr: stderr + String(e) }); });
    child.on('close', (code) => { clearTimeout(timer); done({ code, timedOut, stderr }); });
  });
}

const lastLine = (s: string) => s.split('\n').map((l) => l.trim()).filter(Boolean).slice(-1)[0]?.slice(0, 240) ?? '';

function readJson(path: string): Record<string, unknown> | null {
  try {
    const j = JSON.parse(readFileSync(path, 'utf8')) as unknown;
    return j && typeof j === 'object' && !Array.isArray(j) ? (j as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * Runs the schematic analyzer (if a .kicad_sch is given), the board analyzer (if a .kicad_pcb is given) and the
 * fab release gate (if both succeeded). Never throws: failures are listed in `errors`.
 */
export async function runKicadHappy(opts: { sch: string | null; pcb: string | null; outDir: string; install?: KicadHappyInstall | null }): Promise<KicadHappyOutput> {
  const k = opts.install === undefined ? findKicadHappy() : opts.install;
  const t0 = Date.now();
  const empty: KicadHappyOutput = { ran: false, commit: k?.commit ?? null, ms: 0, schematic: null, pcb: null, gate: null, errors: [] };
  if (!k) return { ...empty, errors: ['kicad-happy ou Python 3.10+ n’est pas installé là où tourne ce service : contrôles avant commande non faits.'] };
  if (!opts.sch) return { ...empty, errors: ['Pas de schéma KiCad 6 à 10 : kicad-happy n’a pas été lancé.'] };
  return oneAtATime(async () => {
    const dir = resolve(opts.outDir);
    mkdirSync(dir, { recursive: true });
    const out: KicadHappyOutput = { ...empty, ran: true };
    const step = async (label: string, script: string, args: string[], file: string) => {
      const r = await runPython(k, script, args, dir);
      const j = readJson(join(dir, file));
      if (r.timedOut) out.errors.push(`kicad-happy (${label}) a dépassé ${TIMEOUT_MS / 1000} s : arrêté, résultats absents.`);
      else if (!j) out.errors.push(`kicad-happy (${label}) a échoué${r.code != null ? ` (code ${r.code})` : ''} : ${lastLine(r.stderr) || 'aucun message'}.`);
      return r.timedOut ? null : j;
    };
    out.schematic = await step('schéma', 'analyze_schematic.py', [resolve(opts.sch!), '--output', 'schematic.json'], 'schematic.json');
    if (opts.pcb) out.pcb = await step('carte', 'analyze_pcb.py', [resolve(opts.pcb), '--output', 'pcb.json'], 'pcb.json');
    if (out.schematic && out.pcb) out.gate = await step('porte avant commande', 'fab_release_gate.py', ['--schematic', 'schematic.json', '--pcb', 'pcb.json', '--output', 'gate.json'], 'gate.json');
    out.ms = Date.now() - t0;
    return out;
  });
}
