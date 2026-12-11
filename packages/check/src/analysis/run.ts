// Analysis of one KiCad project already on disk: what the quote page and the MCP server show.
// kicad-cli does the reading (BOM, statistics, DRC, renders, fabrication files); every produced file is
// checked, not only the exit code. Without kicad-cli, the board is still read from the file.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, sep } from 'node:path';
import { buildBom, type BomLine, type BomSummary } from './bom.ts';
import { buildBringupPlan, bringupMarkdown, type BringupPlan } from './bringup.ts';
import { assemblyRuleFindings } from './assembly-rules.ts';
import { buildPreOrderChecks, type PreOrderChecks } from './checks.ts';
import { summarizeDrc, summarizeErc, type DrcSummary, type ErcSummary } from './drc.ts';
import { findIbom, runIbom, type IbomInstall } from './ibom.ts';
import { runKicadHappy, type KicadHappyInstall, type KicadHappyOutput } from './kicad-happy.ts';
import { findKicad, kicadEnv, kicadVersion, runCli, type KicadInstall, type RunResult } from './kicad-cli.ts';
import { readKicadPcb, type BoardFacts } from './pcb.ts';
import { jlcpcbPlacement, parseKicadPositions } from './placement.ts';
import { buildQuestions, type Question } from './questions.ts';
import { readSchematics, type SchematicFacts } from './schematic.ts';

export type StepStatus = 'pending' | 'running' | 'done' | 'failed' | 'skipped';
export interface Step {
  id: StepId;
  label: string;
  status: StepStatus;
  ms?: number;
  detail?: string;
}
export type StepId = 'source' | 'project' | 'bom' | 'board' | 'drc' | 'erc' | 'renders' | 'fabrication' | 'checks' | 'questions';

export const STEP_LABELS: Record<StepId, string> = {
  source: 'Fetching the project',
  project: 'Reading the KiCad files',
  bom: 'BOM and colours',
  board: 'Board facts',
  drc: 'Design rules check (DRC)',
  erc: 'Schematic check (ERC)',
  renders: 'Board render',
  fabrication: 'Fabrication files',
  checks: 'Pre-order checks (kicad-happy)',
  questions: 'Questions for you',
};

export function initialSteps(): Step[] {
  return (Object.keys(STEP_LABELS) as StepId[]).map((id) => ({ id, label: STEP_LABELS[id], status: 'pending' }));
}

export interface BoardStats {
  width_mm: number | null;
  height_mm: number | null;
  thickness_mm: number | null;
  min_track_mm: number | null;
  min_clearance_mm: number | null;
  min_drill_mm: number | null;
  components: { smd: { front: number; back: number }; tht: { front: number; back: number }; total: number } | null;
}

export interface Analysis {
  format: 1;
  project: {
    name: string;
    /** Path of the .kicad_pro (or .kicad_pcb) relative to the project root. */
    file: string;
    kicad_major: string;
    has_schematic: boolean;
    has_board: boolean;
    sheets: number;
    other_projects: string[];
  };
  board: (BoardFacts & { stats: BoardStats | null }) | null;
  bom: { lines: BomLine[]; summary: BomSummary } | null;
  drc: DrcSummary;
  /** Absent from checks read before 3 Dec. 2026 (evening). */
  erc?: ErcSummary;
  renders: { top: string | null; bottom: string | null; width: number; height: number; tool: string | null };
  /**
   * Without server renders (ATOMX_SERVER_RENDERS=0): the board and schematic files copied to sorties/kicanvas, for
   * KiCanvas in the browser. Names only; they are deleted with the rest of the check.
   */
  viewer?: { tool: 'KiCanvas'; files: string[]; skipped: string[] } | null;
  fabrication: {
    ok: boolean; gerbers: number; drills: number; position_lines: number | null; copper_layers_plotted: number; folder: string | null;
    /** placement-jlcpcb.csv: KiCad's placement with JLCPCB's rotation corrections (placement.ts); KiCad's file is kept as is. */
    jlcpcb_placement?: { file: string; parts: number; corrected: { jlc_preview: number }; by_rule: Record<string, number> } | null;
  };
  /**
   * ibom.html: InteractiveHtmlBom's page (MIT, run as a separate program), the board and the BOM linked both ways.
   * Absent from older checks; null when it did not run (no KiCad Python, no board, or a failure listed in limits).
   */
  ibom?: { file: string; ms: number; bytes: number; fields: string[]; fields_from: 'schematic' | 'board'; commit: string | null } | null;
  questions: Question[];
  /** Pre-order checks on kicad-happy's outputs (absent from older checks). */
  checks?: PreOrderChecks | null;
  /** Bring-up plan built from the checks (bringup.json and bringup.md in the output folder). */
  bringup?: BringupPlan | null;
  kicad: { version: string | null } | null;
  /** What was not done or could not be read, in plain words. */
  limits: string[];
  steps: Step[];
  duration_ms: number;
  generated_at: string;
}

export class AnalysisError extends Error {}

// ---------- Locating the project ----------

function walk(dir: string, depth = 0, out: string[] = []): string[] {
  if (depth > 8 || out.length > 20000) return out;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.') || e.name === 'node_modules' || e.name.endsWith('-backups')) continue;
    const full = join(dir, e.name);
    if (e.isDirectory()) walk(full, depth + 1, out);
    else if (e.isFile()) out.push(full);
  }
  return out;
}

export interface LocatedProject {
  pro: string | null;
  pcb: string | null;
  sch: string | null;
  base: string;
  dir: string;
  others: string[];
}

/** Finds the KiCad project(s) under root (or under root/subpath). The shallowest complete one comes first. */
export function locateProject(root: string, subpath = ''): LocatedProject {
  const start = subpath && existsSync(join(root, subpath)) ? join(root, subpath) : root;
  const files = walk(start);
  const set = new Set(files);
  const projects = files.filter((f) => f.endsWith('.kicad_pro') || (f.endsWith('.pro') && set.has(f.slice(0, -4) + '.kicad_pcb')));
  const boards = files.filter((f) => f.endsWith('.kicad_pcb') && !/[-_]panel|panelized|panneau/i.test(basename(f)));
  const entries = (projects.length ? projects : boards).map((f) => {
    const base = basename(f).replace(/\.(kicad_pro|pro|kicad_pcb)$/, '');
    const dir = dirname(f);
    const pcb = join(dir, base + '.kicad_pcb');
    const sch = [join(dir, base + '.kicad_sch'), join(dir, base + '.sch')].find((p) => set.has(p)) ?? null;
    return { pro: projects.length ? f : null, pcb: set.has(pcb) ? pcb : null, sch, base, dir, depth: relative(start, f).split(sep).length };
  });
  if (!entries.length) {
    throw new AnalysisError(files.some((f) => /\.(brd|pcbdoc|schdoc|epro|fzz)$/i.test(f))
      ? 'No KiCad project found: the repository seems to come from another tool (Eagle, Altium, EasyEDA, Fritzing). AtomX reads KiCad 6 to 10 for now.'
      : 'No KiCad project (.kicad_pro or .kicad_pcb) found in this repository or archive.');
  }
  entries.sort((a, b) => Number(!!b.pcb && !!b.sch) - Number(!!a.pcb && !!a.sch) || a.depth - b.depth || a.base.localeCompare(b.base));
  const [main, ...rest] = entries;
  return { ...main, others: rest.map((e) => relative(root, e.pro ?? e.pcb ?? e.dir)) };
}

// ---------- kicad-cli steps ----------

function num(v: unknown): number | null {
  if (typeof v === 'number') return v;
  if (typeof v !== 'string') return null;
  const n = Number.parseFloat(v);
  return Number.isFinite(n) ? n : null;
}

function countFiles(dir: string, re: RegExp): number {
  if (!existsSync(dir)) return 0;
  return readdirSync(dir).filter((f) => re.test(f) && statSync(join(dir, f)).size > 0).length;
}

const tail = (r: RunResult) => (r.stderr + '\n' + r.stdout).split('\n').map((l) => l.trim()).filter((l) => l && !/^Fontconfig/.test(l)).slice(-3).join(' | ').slice(0, 400);

/** Above this, KiCanvas is not offered (the browser would download it all). */
export const VIEWER_MAX_BYTES = 30 * 1024 * 1024;

/**
 * The board, the root schematic and the sheets reached from it, copied flat under `dir` for KiCanvas, which finds sheets by
 * file name. A second file with the same name, or a file past the size limit, is skipped and listed.
 */
export function copyViewerFiles(loc: Pick<LocatedProject, 'pcb' | 'sch'>, sheets: string[], dir: string): NonNullable<Analysis['viewer']> {
  const files: string[] = [];
  const skipped: string[] = [];
  const candidates = [loc.pcb, loc.sch, ...sheets].filter((f): f is string => !!f && /\.kicad_(pcb|sch)$/.test(f));
  let bytes = 0;
  mkdirSync(dir, { recursive: true });
  for (const f of [...new Set(candidates)]) {
    const name = basename(f);
    const size = statSync(f).size;
    if (files.includes(name) || !/^[\w .+-]+\.kicad_(pcb|sch)$/.test(name) || bytes + size > VIEWER_MAX_BYTES) { skipped.push(name); continue; }
    copyFileSync(f, join(dir, name));
    files.push(name);
    bytes += size;
  }
  return { tool: 'KiCanvas', files, skipped };
}

export interface AnalyzeOptions {
  /** Root folder of the fetched project. */
  root: string;
  subpath?: string;
  /** Where outputs go (renders, bom.csv, drc.json, fabrication files). */
  outDir: string;
  /** Data folder, for the isolated KiCad configuration. */
  dataDir: string;
  onProgress?: (steps: Step[]) => void | Promise<void>;
  /** Force "no kicad-cli" (tests). */
  kicad?: KicadInstall | null;
  /** Force "no kicad-happy" (tests). */
  kicadHappy?: KicadHappyInstall | null;
  /** Where the project comes from, written in the bring-up plan. */
  source?: { url: string | null; commit: string | null } | null;
  /**
   * 3D renders by kicad-cli on the server (the heaviest step). Default: on, unless
   * ATOMX_SERVER_RENDERS=0, when the page shows the board and schematic in the browser with KiCanvas instead.
   */
  serverRenders?: boolean;
  /** Force "no InteractiveHtmlBom" (tests). Without kicad-cli it does not run either. */
  ibom?: IbomInstall | null;
}

/** Server renders on unless ATOMX_SERVER_RENDERS is 0, false or off. */
export const serverRendersDefault = () => !/^(0|false|off|no)$/i.test(process.env.ATOMX_SERVER_RENDERS ?? '');

export async function analyzeProject(opts: AnalyzeOptions): Promise<Analysis> {
  const t0 = Date.now();
  const steps = initialSteps();
  steps[0] = { ...steps[0], status: 'done' };
  const limits: string[] = [];
  const set = async (id: StepId, patch: Partial<Step>) => {
    const i = steps.findIndex((s) => s.id === id);
    steps[i] = { ...steps[i], ...patch };
    await opts.onProgress?.(steps.map((s) => ({ ...s })));
  };
  const timed = async <T>(id: StepId, fn: () => Promise<T>): Promise<T | null> => {
    const s = Date.now();
    await set(id, { status: 'running' });
    try {
      const r = await fn();
      await set(id, { status: 'done', ms: Date.now() - s });
      return r;
    } catch (e) {
      await set(id, { status: 'failed', ms: Date.now() - s, detail: (e as Error).message.slice(0, 300) });
      return null;
    }
  };

  // 1. Project files.
  await set('project', { status: 'running' });
  const loc = locateProject(opts.root, opts.subpath);
  const pcbText = loc.pcb ? readFileSync(loc.pcb, 'utf8') : null;
  const board = loc.pcb && pcbText ? readKicadPcb(pcbText, relative(opts.root, loc.pcb)) : null;
  const schematic: SchematicFacts | null = loc.sch && loc.sch.endsWith('.kicad_sch') ? readSchematics(loc.sch) : null;
  const netNames = pcbText ? [...new Set([...pcbText.matchAll(/\(net\s+(?:\d+\s+)?"([^"]*)"\)/g)].map((m) => m[1]).filter(Boolean))] : [];
  const kicadMajor = board?.kicad_major ?? (loc.pro?.endsWith('.pro') ? '5' : 'inconnue');
  await set('project', { status: 'done', detail: `${relative(opts.root, loc.pro ?? loc.pcb ?? loc.dir)}, KiCad ${kicadMajor}` });
  if (!loc.pcb) limits.push('No .kicad_pcb file: the board itself was not read.');
  if (!loc.sch) limits.push('No schematic: the BOM could not be read.');
  if (loc.sch?.endsWith('.sch')) limits.push('Schematic in KiCad 5 format: the BOM is not read automatically in that format.');

  const kicad = opts.kicad === undefined ? findKicad() : opts.kicad;
  mkdirSync(opts.outDir, { recursive: true });
  const outRel = (p: string) => relative(opts.outDir, p);
  let bom: Analysis['bom'] = null;
  let stats: BoardStats | null = null;
  let drcReport: Parameters<typeof summarizeDrc>[0] = null;
  let ercReport: Parameters<typeof summarizeErc>[0] = null;
  let khOut: KicadHappyOutput | null = null;
  const renders: Analysis['renders'] = { top: null, bottom: null, width: 0, height: 0, tool: null };
  let viewer: Analysis['viewer'] = null;
  const ibomInstall = !kicad || !loc.pcb ? null : opts.ibom !== undefined ? opts.ibom : findIbom();
  let ibomNetlist: string | null = null;
  const fabrication: Analysis['fabrication'] = { ok: false, gerbers: 0, drills: 0, position_lines: null, copper_layers_plotted: 0, folder: null };
  let version: string | null = null;

  // kicad-happy, as a separate program, alongside the kicad-cli steps (it needs only Python).
  const khJob = (async () => {
    const s = Date.now();
    await set('checks', { status: 'running' });
    const sch = loc.sch && loc.sch.endsWith('.kicad_sch') ? loc.sch : null;
    khOut = await runKicadHappy({ sch, pcb: loc.pcb, outDir: join(opts.outDir, 'kicad-happy'), install: opts.kicadHappy });
    const k = khOut as KicadHappyOutput;
    await set('checks', k.schematic
      ? { status: 'done', ms: Date.now() - s, detail: k.errors.length ? k.errors[0] : undefined }
      : { status: k.ran ? 'failed' : 'skipped', ms: Date.now() - s, detail: k.errors[0] });
  })();

  if (!kicad) {
    limits.push('kicad-cli is not installed where this service runs: no BOM, DRC, render or fabrication files.');
    for (const id of ['bom', 'drc', 'erc', 'renders', 'fabrication'] as StepId[]) await set(id, { status: 'skipped', detail: 'kicad-cli absent' });
  } else {
    version = await kicadVersion(kicad);
    const env = kicadEnv(opts.dataDir, kicad);
    const cli = (args: string[], timeoutMs = 240_000) => runCli(kicad, args, { cwd: loc.dir, env, timeoutMs });
    const jobs: Promise<unknown>[] = [];

    // BOM (default variant), with every field found in the schematic.
    if (loc.sch && loc.sch.endsWith('.kicad_sch') && schematic) {
      jobs.push(timed('bom', async () => {
        const userFields = Object.keys(schematic.fields).filter((f) => !/[,"]/.test(f));
        const fields = ['Reference', 'Value', 'Footprint', '${QUANTITY}', '${DNP}', '${EXCLUDE_FROM_BOM}', ...userFields];
        const labels = ['Refs', 'Value', 'Footprint', 'Qty', 'DNP', 'Excluded', ...userFields];
        const out = join(opts.outDir, 'bom.csv');
        const r = await cli(['sch', 'export', 'bom', '-o', out, '--fields', fields.join(','), '--labels', labels.join(','), '--group-by', ['Value', 'Footprint', '${DNP}', ...userFields].join(','), '--ref-range-delimiter', '', loc.sch!]);
        if (r.code !== 0 || !existsSync(out)) throw new Error(`kicad-cli failed: ${tail(r)}`);
        bom = buildBom(readFileSync(out, 'utf8'), { variantValues: schematic.variant_values });
        if (!bom.lines.length) throw new Error('Empty BOM (0 lines) although kicad-cli succeeded.');
        await set('bom', { detail: `${bom.summary.lines} lignes : ${bom.summary.by_status.bad} rouges, ${bom.summary.by_status.warn} orange, ${bom.summary.by_status.ok} vertes, ${bom.summary.by_status.none} grises` });
      }));
      // ERC with the project's own settings.
      jobs.push(timed('erc', async () => {
        const out = join(opts.outDir, 'erc.json');
        const r = await cli(['sch', 'erc', '--format', 'json', '--severity-error', '--severity-warning', '--units', 'mm', '-o', out, loc.sch!]);
        if (!existsSync(out)) throw new Error(`kicad-cli failed: ${tail(r)}`);
        ercReport = JSON.parse(readFileSync(out, 'utf8'));
        const e = summarizeErc(ercReport);
        await set('erc', { detail: `${e.errors} erreurs, ${e.warnings} avertissements` });
      }));
    } else {
      await set('bom', { status: 'skipped', detail: loc.sch ? 'KiCad 5 schematic' : 'no schematic' });
      await set('erc', { status: 'skipped', detail: loc.sch ? 'KiCad 5 schematic' : 'no schematic' });
    }

    if (loc.pcb) {
      const pcb = loc.pcb;
      // Statistics: size, thickness, components per side.
      jobs.push(timed('board', async () => {
        const out = join(opts.outDir, 'stats.json');
        const r = await cli(['pcb', 'export', 'stats', '--format', 'json', '--units', 'mm', '-o', out, pcb]);
        if (r.code !== 0 || !existsSync(out)) throw new Error(`kicad-cli failed: ${tail(r)}`);
        const j = JSON.parse(readFileSync(out, 'utf8')) as { board?: Record<string, unknown>; components?: Record<string, { front: number; back: number; total: number }> };
        const c = j.components;
        stats = {
          width_mm: num(j.board?.width), height_mm: num(j.board?.height), thickness_mm: num(j.board?.board_thickness),
          min_track_mm: num(j.board?.min_track_width), min_clearance_mm: num(j.board?.min_track_clearance), min_drill_mm: num(j.board?.min_drill_diameter),
          components: c?.smd && c?.tht ? { smd: { front: c.smd.front, back: c.smd.back }, tht: { front: c.tht.front, back: c.tht.back }, total: c.total?.total ?? 0 } : null,
        };
      }));
      // DRC with zones filled, project rules.
      jobs.push(timed('drc', async () => {
        const out = join(opts.outDir, 'drc.json');
        const r = await cli(['pcb', 'drc', '--refill-zones', '--format', 'json', '--severity-error', '--severity-warning', '--units', 'mm', '-o', out, pcb]);
        if (!existsSync(out)) throw new Error(`kicad-cli failed: ${tail(r)}`);
        drcReport = JSON.parse(readFileSync(out, 'utf8'));
      }));
      // Renders, long side horizontal (unless the browser draws the board, see serverRenders).
      if (!(opts.serverRenders ?? serverRendersDefault())) {
        viewer = copyViewerFiles(loc, schematic?.files ?? [], join(opts.outDir, 'kicanvas'));
        await set('renders', { status: 'skipped', detail: 'board and schematic shown in the browser (KiCanvas)' });
      } else jobs.push(timed('renders', async () => {
        const w = board?.outline_mm?.width ?? 1, h = board?.outline_mm?.height ?? 1;
        const portrait = h > w;
        const ratio = Math.min(w, h) / Math.max(w, h);
        renders.width = 1600;
        renders.height = Math.round(Math.min(1100, Math.max(420, 1600 * ratio * 1.18)));
        // At zoom 1 kicad-cli fits the board to the image height with a wide margin (54 % of a 1600 x 900 image).
        // Measured on UEXT-CH390 and ESP32-PoE: the long side fills about 85 % of the width with zoom = 1415 / height.
        const zoom = String(Math.round(Math.min(2.2, Math.max(1, 1415 / renders.height)) * 100) / 100);
        const render = async (side: 'top' | 'bottom') => {
          const out = join(opts.outDir, `rendu-${side === 'top' ? 'dessus' : 'dessous'}.png`);
          const r = await cli(['pcb', 'render', '-o', out, '--side', side, '--quality', 'basic', '--background', 'transparent', '-w', String(renders.width), '-h', String(renders.height), '--zoom', zoom, ...(portrait ? ['--rotate', side === 'top' ? '0,0,90' : '0,0,-90'] : []), pcb]);
          if (r.code !== 0 || !existsSync(out) || statSync(out).size < 1000) throw new Error(`rendu ${side} : ${tail(r)}`);
          return outRel(out);
        };
        renders.top = await render('top');
        renders.bottom = await render('bottom').catch(() => null);
        renders.tool = `kicad-cli ${version ?? ''} (pcb render)`.trim();
      }));
      // Fabrication files: Gerber, drill, placement. Checked file by file.
      jobs.push(timed('fabrication', async () => {
        const dir = join(opts.outDir, 'fabrication');
        mkdirSync(dir, { recursive: true });
        const copper = board?.copper_layer_names.length ? board.copper_layer_names : ['F.Cu', 'B.Cu'];
        const layers = [...copper, 'F.Mask', 'B.Mask', 'F.Paste', 'B.Paste', 'F.Silkscreen', 'B.Silkscreen', 'Edge.Cuts'];
        const g = await cli(['pcb', 'export', 'gerbers', '--check-zones', '-l', layers.join(','), '-o', dir + sep, pcb]);
        const d = await cli(['pcb', 'export', 'drill', '--format', 'excellon', '--excellon-separate-th', '-o', dir + sep, pcb]);
        const posFile = join(dir, 'placement.csv');
        const p = await cli(['pcb', 'export', 'pos', '--format', 'csv', '--units', 'mm', '--side', 'both', '-o', posFile, pcb]);
        fabrication.gerbers = countFiles(dir, /\.(g[a-z0-9]{1,3}|gbr)$/i);
        fabrication.drills = countFiles(dir, /\.drl$/i);
        fabrication.position_lines = p.code === 0 && existsSync(posFile) ? Math.max(0, readFileSync(posFile, 'utf8').trim().split('\n').length - 1) : null;
        if (fabrication.position_lines != null) {
          const jlc = jlcpcbPlacement(parseKicadPositions(readFileSync(posFile, 'utf8')));
          const jlcFile = join(dir, 'placement-jlcpcb.csv');
          writeFileSync(jlcFile, jlc.csv);
          fabrication.jlcpcb_placement = { file: outRel(jlcFile), parts: jlc.rows.length, corrected: jlc.corrected, by_rule: jlc.by_rule };
        }
        // Copper layers are recognised by their Gerber X2 attribute, not their name (HackRF renames them C1F, C2…).
        fabrication.copper_layers_plotted = readdirSync(dir).filter((f) => /\.(gbr|g[a-z0-9]{1,3})$/i.test(f) && /%TF\.FileFunction,Copper|TF\.FileFunction,Copper/.test(readFileSync(join(dir, f), 'latin1').slice(0, 2000))).length;
        fabrication.folder = outRel(dir);
        fabrication.ok = g.code === 0 && d.code === 0 && fabrication.gerbers >= layers.length && fabrication.drills >= 1 && fabrication.copper_layers_plotted >= copper.length;
        if (!fabrication.ok) throw new Error(`incomplete files: ${fabrication.gerbers} Gerber of ${layers.length}, ${fabrication.drills} drill file(s), ${fabrication.copper_layers_plotted} copper layer(s) of ${copper.length}. ${tail(g)}`);
        await set('fabrication', { detail: `${fabrication.gerbers} Gerber, ${fabrication.drills} drill files, ${fabrication.position_lines ?? 0} placement lines` });
      }));
    } else {
      for (const id of ['board', 'drc', 'renders', 'fabrication'] as StepId[]) await set(id, { status: 'skipped', detail: 'pas de .kicad_pcb' });
    }
    await Promise.all(jobs);
    // The schematic's fields for InteractiveHtmlBom (a board's footprints do not always carry them), after the jobs.
    if (ibomInstall && loc.sch?.endsWith('.kicad_sch')) {
      const out = join(opts.outDir, 'ibom-netlist.xml');
      const r = await cli(['sch', 'export', 'netlist', '--format', 'kicadxml', '-o', out, loc.sch]);
      if (r.code === 0 && existsSync(out)) ibomNetlist = out;
    }
  }
  if (!kicad && loc.pcb) await set('board', { status: 'done', detail: 'lue dans le fichier, sans kicad-cli' });
  await khJob;
  // Parts the schematic marks DNP but the board does not: neither placed nor soldered.
  const dnpRefs = new Set(((bom as Analysis['bom'])?.lines ?? []).filter((l) => l.dnp).flatMap((l) => l.refs));
  if (board && pcbText && dnpRefs.size) board.assembly = readKicadPcb(pcbText, board.file, dnpRefs).assembly;

  // InteractiveHtmlBom, after the other jobs so that its memory (about 0.2 GB) does not add to their peak.
  let ibom: Analysis['ibom'] = null;
  if (ibomInstall && loc.pcb) {
    const cols = (bom as Analysis['bom'])?.summary.columns;
    const fields = [...new Set(['Value', 'Footprint', ...(cols?.manufacturer ?? []), ...(cols?.mpn ?? []), ...(cols?.lcsc ?? [])])];
    const r = await runIbom({ pcb: loc.pcb, outDir: opts.outDir, name: 'ibom', fields, extraData: ibomNetlist, install: ibomInstall });
    if (r.ran && r.file) ibom = { file: r.file, ms: r.ms, bytes: r.bytes, fields, fields_from: ibomNetlist ? 'schematic' : 'board', commit: r.commit };
    else if (r.error) limits.push(r.error);
  }

  // Questions.
  await set('questions', { status: 'running' });
  const drc = summarizeDrc(drcReport);
  const erc = summarizeErc(ercReport);
  const kh = khOut as KicadHappyOutput | null;
  const checks = kh ? buildPreOrderChecks({ schematic: kh.schematic, pcb: kh.pcb, gate: kh.gate, tool: { commit: kh.commit, ran: kh.ran, ms: kh.ms, errors: kh.errors }, drcRan: drc.ran }) : null;
  // The assembly rules (an assembler's, read in the board and the BOM): warnings only, with the other findings.
  if (checks) {
    const order = { error: 0, warning: 1, info: 2 } as const;
    checks.findings.push(...assemblyRuleFindings({ pcb: pcbText, board, bom: (bom as Analysis['bom'])?.lines ?? null }));
    checks.findings.sort((a, b) => order[a.severity] - order[b.severity]);
  }
  const bringup = checks?.tool.ran && kh?.schematic ? buildBringupPlan(checks, { board: loc.base, source: opts.source ?? null }) : null;
  if (bringup) {
    writeFileSync(join(opts.outDir, 'bringup.json'), JSON.stringify(bringup, null, 2));
    writeFileSync(join(opts.outDir, 'bringup.md'), bringupMarkdown(bringup));
  }
  // What kicad-happy could not do: the reading went on without it.
  if (kh) limits.push(...kh.errors);
  const finalStats = stats as BoardStats | null;
  const finalBom = bom as Analysis['bom'];
  // Two sides only when parts are assembled on both (a board can be assembled on its bottom side alone).
  const sideCounts = board?.assembly ?? (finalStats?.components ? { top: finalStats.components.smd.front + finalStats.components.tht.front, bottom: finalStats.components.smd.back + finalStats.components.tht.back } : null);
  const bottom = sideCounts ? (sideCounts.top > 0 && sideCounts.bottom > 0 ? sideCounts.bottom : 0) : null;
  const questions = buildQuestions({
    projectKicadMajor: kicadMajor,
    hasSchematic: !!loc.sch,
    otherProjects: loc.others,
    board,
    schematicVariants: schematic?.variants ?? [],
    bom: finalBom?.lines ?? null,
    drc,
    bottomComponents: bottom,
    netNames,
  });
  await set('questions', { status: 'done', detail: `${questions.length} questions, dont ${questions.filter((q) => q.blocking).length} bloquantes` });
  if (drc.ran) limits.push('DRC run with the rules saved in the project, not yet with each factory’s rules.');
  if (finalBom) limits.push('No distributor queried: the colours say what the file allows to buy, not the stock.');

  const analysis: Analysis = {
    format: 1,
    project: {
      name: loc.base,
      file: relative(opts.root, loc.pro ?? loc.pcb ?? loc.dir),
      kicad_major: kicadMajor,
      has_schematic: !!loc.sch,
      has_board: !!loc.pcb,
      sheets: schematic?.sheets ?? (loc.sch ? 1 : 0),
      other_projects: loc.others,
    },
    board: board ? { ...board, stats: finalStats } : null,
    bom: finalBom,
    drc,
    erc,
    renders,
    viewer,
    fabrication,
    ibom,
    questions,
    checks,
    bringup,
    kicad: kicad ? { version } : null,
    limits,
    steps,
    duration_ms: Date.now() - t0,
    generated_at: new Date().toISOString(),
  };
  writeFileSync(join(opts.outDir, 'analyse.json'), JSON.stringify(analysis, null, 2));
  return analysis;
}
