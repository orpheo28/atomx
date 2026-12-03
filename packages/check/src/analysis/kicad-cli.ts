// kicad-cli (KiCad 10, GPL) is called as a separate program, never linked.
// Lessons from the lecture-kicad essai: use an isolated configuration (as in a fresh container),
// copy the standard library tables, force English (otherwise messages and JSON keys are translated),
// define the old 3D model variables, and never trust the exit code alone.
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';

export interface KicadInstall {
  cli: string;
  version: string | null;
  /** Folder of the standard 3D models shipped with KiCad (null if not found). */
  models3d: string | null;
  /** Folder with the template fp-lib-table and sym-lib-table. */
  templates: string | null;
}

/** Where to install KiCad, given when it is missing (local MCP server). */
export const KICAD_DOWNLOAD_URL = 'https://www.kicad.org/download/';

/** kicad-cli in the folders of PATH (KiCad installed by a package manager, or added to PATH by hand). */
function onPath(): { cli: string; share: string }[] {
  const exe = process.platform === 'win32' ? 'kicad-cli.exe' : 'kicad-cli';
  return (process.env.PATH ?? '').split(delimiter).filter(Boolean).map((d) => ({ cli: join(d, exe), share: join(d, '..', 'share', 'kicad') }));
}

function candidates(): { cli: string; share: string }[] {
  const mac = (app: string) => ({ cli: join(app, 'Contents/MacOS/kicad-cli'), share: join(app, 'Contents/SharedSupport') });
  // Windows: the installer's default folders, newest version first (kicad-cli.exe in bin, libraries in share\kicad).
  const win = (root: string) => ['10.0', '9.0', '8.0', '7.0'].map((v) => ({ cli: join(root, 'KiCad', v, 'bin', 'kicad-cli.exe'), share: join(root, 'KiCad', v, 'share', 'kicad') }));
  const list = [
    mac(join(homedir(), 'Applications/KiCad/KiCad.app')),
    mac('/Applications/KiCad/KiCad.app'),
    { cli: '/usr/bin/kicad-cli', share: '/usr/share/kicad' },
    { cli: '/usr/local/bin/kicad-cli', share: '/usr/local/share/kicad' },
    ...(process.platform === 'win32'
      ? [process.env.ProgramFiles, process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Programs')].filter((x): x is string => !!x).flatMap(win)
      : []),
    ...onPath(),
  ];
  const env = process.env.ATOMX_KICAD_CLI ?? process.env.KICAD_CLI;
  if (env) {
    const app = env.includes('.app/') ? env.slice(0, env.indexOf('.app/') + 4) : null;
    list.unshift({ cli: env, share: app ? join(app, 'Contents/SharedSupport') : process.platform === 'win32' ? join(dirname(env), '..', 'share', 'kicad') : '/usr/share/kicad' });
  }
  return list;
}

let cached: KicadInstall | null | undefined;

/** Where kicad-cli is, or null when KiCad is not installed where this code runs. */
export function findKicad(): KicadInstall | null {
  if (cached !== undefined) return cached;
  const c = candidates().find((x) => existsSync(x.cli));
  if (!c) return (cached = null);
  const models = [join(c.share, '3dmodels')].find(existsSync) ?? null;
  const templates = [join(c.share, 'template')].find((d) => existsSync(join(d, 'fp-lib-table'))) ?? null;
  cached = { cli: c.cli, version: null, models3d: models, templates };
  return cached;
}

/** Resets the cache (tests). */
export function resetKicadCache(): void {
  cached = undefined;
}

/** Isolated KiCad configuration in <dataDir>/kicad-config: standard libraries only, English. */
export function prepareConfig(dataDir: string, k: KicadInstall): string {
  const home = join(dataDir, 'kicad-config');
  const d = join(home, '10.0');
  mkdirSync(d, { recursive: true });
  if (k.templates) {
    for (const t of ['fp-lib-table', 'sym-lib-table']) {
      const dest = join(d, t);
      if (!existsSync(dest)) copyFileSync(join(/*turbopackIgnore: true*/ k.templates, t), dest);
    }
  }
  const common = join(d, 'kicad_common.json');
  if (!existsSync(common)) writeFileSync(common, JSON.stringify({ system: { language: 'English' } }));
  return home;
}

export interface RunResult {
  code: number | null;
  ms: number;
  stdout: string;
  stderr: string;
  timedOut: boolean;
}

export function kicadEnv(dataDir: string, k: KicadInstall): Record<string, string> {
  const env: Record<string, string> = {
    KICAD_CONFIG_HOME: prepareConfig(dataDir, k),
    LANG: 'en_US.UTF-8',
    LC_ALL: 'en_US.UTF-8',
  };
  if (k.models3d) {
    for (const v of ['KISYS3DMOD', 'KICAD6_3DMODEL_DIR', 'KICAD7_3DMODEL_DIR', 'KICAD8_3DMODEL_DIR', 'KICAD9_3DMODEL_DIR']) env[v] = k.models3d;
  }
  return env;
}

export function runCli(k: KicadInstall, args: string[], opts: { cwd: string; env: Record<string, string>; timeoutMs?: number }): Promise<RunResult> {
  const t0 = Date.now();
  return new Promise((resolveP) => {
    const child = spawn(k.cli, args, { cwd: opts.cwd, env: { ...process.env, ...opts.env }, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const cap = (s: string, add: string) => (s.length > 2_000_000 ? s : s + add);
    child.stdout.on('data', (d: Buffer) => { stdout = cap(stdout, d.toString()); });
    child.stderr.on('data', (d: Buffer) => { stderr = cap(stderr, d.toString()); });
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, opts.timeoutMs ?? 180_000);
    child.on('error', (e) => { clearTimeout(timer); resolveP({ code: null, ms: Date.now() - t0, stdout, stderr: stderr + String(e), timedOut }); });
    child.on('close', (code) => { clearTimeout(timer); resolveP({ code, ms: Date.now() - t0, stdout, stderr, timedOut }); });
  });
}

export async function kicadVersion(k: KicadInstall): Promise<string | null> {
  if (k.version) return k.version;
  const r = await runCli(k, ['version'], { cwd: homedir(), env: {}, timeoutMs: 20_000 });
  k.version = r.code === 0 ? r.stdout.trim() : null;
  return k.version;
}
