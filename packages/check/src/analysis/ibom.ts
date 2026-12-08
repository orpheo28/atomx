// InteractiveHtmlBom (MIT, Copyright (c) 2018 qu1ck, https://github.com/openscopeproject/InteractiveHtmlBom) run as
// a separate program with KiCad's Python (it needs the pcbnew module), never imported. It writes one self-contained
// HTML page: the board's footprints, pads and silkscreen, and the BOM, linked both ways. Fetched at a pinned commit by
// packages/check/scripts/ibom.ts (THIRD_PARTY.md).
//
// How it runs (code read before use, 3 Dec. 2026): no network in its Python code, and the page loads nothing from
// outside (its scripts are inlined; it holds only links). Clean environment (never process.env), python -I -B,
// INTERACTIVE_HTML_BOM_NO_DISPLAY=1 (no wxPython window), 240 s, and on Linux a cap on the address space.
//
// The cap and KiCad's threads (8 Dec. 2026, audit G6: "OSError: Resource temporarily unavailable" online on every
// project). pcbnew.LoadBoard starts one thread per processor the host has online (/sys, not the container's share:
// 10 threads on 10 processors, the same with --cpuset-cpus=0-1), and each thread reserves an 8 MB stack and a 64 MB
// malloc arena of address space: about 80 MB a thread, measured in the image. Under a fixed 3 GB cap, a host with more
// than about 30 processors cannot start them, and glibc gives EAGAIN, which pcbnew raises as that OSError. kicad-cli
// starts as many threads and works online, without a cap. So: MALLOC_ARENA_MAX=2 (about 21 MB a thread, measured), and
// the cap is 3 GB for the board plus 32 MB per processor for the threads.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { cpus, homedir } from 'node:os';

export interface IbomInstall { dir: string; python: string; commit: string | null }
export interface IbomOutput { ran: boolean; file: string | null; ms: number; bytes: number; commit: string | null; error: string | null }

const TIMEOUT_MS = 240_000;
/** The address space allowed on Linux: 3 GB for the board, and 32 MB per processor for KiCad's threads. */
export function ibomMemoryKb(processors = cpus().length): number {
  return 3 * 1024 * 1024 + Math.max(1, processors) * 32 * 1024;
}
const clean = (e: Record<string, string>) => e as unknown as NodeJS.ProcessEnv;
const SCRIPT = 'InteractiveHtmlBom/generate_interactive_bom.py';

function findUp(start: string, rel: string): string | null {
  let d = resolve(start);
  for (;;) {
    if (existsSync(join(d, rel))) return join(d, rel);
    const up = dirname(d);
    if (up === d) return null;
    d = up;
  }
}

let cached: IbomInstall | null | undefined;

/** Where InteractiveHtmlBom and a Python with KiCad's pcbnew are, or null. */
export function findIbom(): IbomInstall | null {
  if (cached !== undefined) return cached;
  const env = process.env.ATOMX_IBOM_DIR;
  const dir = env && existsSync(join(env, SCRIPT)) ? env : (() => {
    const v = findUp(process.cwd(), `vendor/InteractiveHtmlBom/${SCRIPT}`) ?? [join(homedir(), '.atomx/vendor/InteractiveHtmlBom', SCRIPT)].find(existsSync);
    return v ? resolve(v, '../..') : null;
  })();
  const hasPcbnew = (p: string) => spawnSync(p, ['-I', '-c', 'import pcbnew'], { env: clean({ PATH: '/usr/bin:/bin', HOME: '/tmp' }), timeout: 30_000 }).status === 0;
  const python = [
    process.env.ATOMX_KICAD_PYTHON,
    '/usr/bin/python3', // the kicad/kicad image
    '/Applications/KiCad/KiCad.app/Contents/Frameworks/Python.framework/Versions/Current/bin/python3',
  ].find((p): p is string => !!p && existsSync(p) && hasPcbnew(p));
  if (!dir || !python) return (cached = null);
  let commit: string | null = null;
  try { commit = (JSON.parse(readFileSync(join(dir, 'VERSION.json'), 'utf8')) as { commit?: string }).commit ?? null; } catch { /* fetched by hand */ }
  return (cached = { dir, python, commit });
}

export function resetIbomCache(): void { cached = undefined; }

/**
 * Writes `<outDir>/<name>.html` from a .kicad_pcb. `fields` are the BOM columns shown after the reference (Value and
 * Footprint first, then the part-number columns the BOM reading found). `extraData`: the schematic's netlist
 * (kicad-cli, kicadxml), where those fields are read instead of the board's footprints. Never throws.
 */
export async function runIbom(opts: { pcb: string; outDir: string; name: string; fields: string[]; extraData?: string | null; install?: IbomInstall | null }): Promise<IbomOutput> {
  const k = opts.install === undefined ? findIbom() : opts.install;
  const t0 = Date.now();
  const none = (error: string): IbomOutput => ({ ran: false, file: null, ms: Date.now() - t0, bytes: 0, commit: k?.commit ?? null, error });
  if (!k) return none('InteractiveHtmlBom or KiCad’s Python (pcbnew) is not installed here: no interactive BOM.');
  const out = resolve(opts.outDir);
  mkdirSync(out, { recursive: true });
  const fields = opts.fields.filter((f) => !/[,"]/.test(f));
  const py = [k.python, '-I', '-B', join(k.dir, SCRIPT), '--no-browser', '--dest-dir', out, '--name-format', opts.name,
    '--show-fields', fields.join(','), '--group-fields', fields.join(','), '--highlight-pin1', 'selected',
    ...(opts.extraData ? ['--extra-data-file', resolve(opts.extraData)] : []), resolve(opts.pcb)];
  const [cmd, argv] = process.platform === 'linux'
    ? ['/bin/sh', ['-c', `ulimit -v ${ibomMemoryKb()} 2>/dev/null; exec "$@"`, 'ibom', ...py]]
    : [py[0], py.slice(1)];
  const env = { PATH: '/usr/bin:/bin', HOME: out, XDG_CACHE_HOME: join(out, '.cache'), XDG_CONFIG_HOME: join(out, '.config'), LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8', INTERACTIVE_HTML_BOM_NO_DISPLAY: '1', PYTHONDONTWRITEBYTECODE: '1', MALLOC_ARENA_MAX: '2' };
  const r = await new Promise<{ code: number | null; timedOut: boolean; stderr: string }>((done) => {
    const child = spawn(cmd as string, argv as string[], { cwd: out, env: clean(env), stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    let timedOut = false;
    child.stderr.on('data', (d: Buffer) => { if (stderr.length < 100_000) stderr += d.toString(); });
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, TIMEOUT_MS);
    child.on('error', (e) => { clearTimeout(timer); done({ code: null, timedOut, stderr: stderr + String(e) }); });
    child.on('close', (code) => { clearTimeout(timer); done({ code, timedOut, stderr }); });
  });
  const file = join(out, `${opts.name}.html`);
  if (r.timedOut) return none(`InteractiveHtmlBom went over ${TIMEOUT_MS / 1000} s: stopped.`);
  if (r.code !== 0 || !existsSync(file)) {
    const last = r.stderr.split('\n').map((l) => l.trim()).filter(Boolean).slice(-1)[0]?.slice(0, 240) ?? '';
    if (/Resource temporarily unavailable|EAGAIN|can't start new thread/i.test(r.stderr)) {
      return none(`InteractiveHtmlBom could not start KiCad's threads (EAGAIN: process or memory limit of the machine, ${cpus().length} CPUs seen): no interactive BOM. The rest of the check does not depend on it.`);
    }
    return none(`InteractiveHtmlBom failed (code ${r.code}): ${last}`);
  }
  return { ran: true, file: basename(file), ms: Date.now() - t0, bytes: statSync(file).size, commit: k.commit, error: null };
}
