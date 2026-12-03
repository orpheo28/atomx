// The check service: one request of kind "check" per analysis, in the shared store.
// Status: queued → analyzing → checked | failed. Progress and result live in the payload, so the
// quote page (polling) and the MCP server (waiting) read the same record.
// Files go to <dataDir>/analyses/<id>/ (project as received, outputs). Client files are confidential:
// that folder is ignored by git and is never served except the renders.
import { existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { RequestRow, RequestSource, Store } from '../store/types.ts';
import { fetchGithub, fetchUpload, SourceError, type FetchedSource } from './source.ts';
import { withKicadTurn } from './kicad-queue.ts';
import { analyzeProject, AnalysisError, initialSteps, type Analysis, type Step } from './run.ts';

export type CheckInput =
  | { kind: 'github'; url: string }
  | { kind: 'upload'; name: string; data: Uint8Array }
  /** A folder on the machine running the service (MCP over stdio only): read in place, never written. */
  | { kind: 'local'; path: string };

export interface CheckPayload {
  input: { kind: 'github'; url: string } | { kind: 'upload'; name: string; bytes: number } | { kind: 'local'; path: string };
  steps: Step[];
  source?: Omit<FetchedSource, 'dir'>;
  analysis?: Analysis;
  error?: string;
  /** While queued: KiCad readings ahead of this one in the shared queue (kicad-queue.ts). */
  queue_ahead?: number;
}

/**
 * One KiCad reading at a time for the whole service, page and MCP together (decided 3 Dec. 2026): the queue is in the
 * shared data folder (kicad-queue.ts). One heavy board peaks at 3.8 GB, under the 6 GB of the service's host.
 * While a check waits, the number of readings ahead is written in its payload, which also keeps it from looking
 * abandoned (settleStaleCheck).
 */
function inQueue<T>(store: Store, id: string, fn: () => Promise<T>): Promise<T> {
  return withKicadTurn(store.dataDir, fn, {
    onWait: async (ahead) => {
      const row = await store.get(id);
      if (!row || row.status !== 'queued') return;
      await store.update(id, { payload: { ...row.payload, queue_ahead: ahead } });
    },
  });
}

function localSource(path: string): FetchedSource {
  const dir = resolve(path);
  if (!existsSync(dir) || !statSync(dir).isDirectory()) throw new SourceError(`Dossier introuvable : ${path}`);
  return { kind: 'local', label: dir, url: null, commit: null, ref: null, subpath: '', dir, files: 0, bytes: 0, fetched_at: new Date().toISOString(), license: null, warnings: [] };
}

export function analysisDir(store: Store, id: string): string {
  return join(store.dataDir, 'analyses', id);
}

/** Creates the check request and starts the analysis in the background. Returns at once. */
export async function startCheck(store: Store, input: CheckInput, source: RequestSource): Promise<{ row: RequestRow; done: Promise<RequestRow> }> {
  const payload: CheckPayload = {
    input: input.kind === 'upload' ? { kind: 'upload', name: input.name, bytes: input.data.length } : input,
    steps: initialSteps(),
  };
  const row = await store.create('check', 'queued', payload as unknown as Record<string, unknown>, { source });
  const done = inQueue(store, row.id, () => runCheck(store, row.id, input));
  done.catch(() => undefined);
  return { row, done };
}

/** Runs a check to the end (used directly by the MCP server, which waits for the result). */
export async function runCheck(store: Store, id: string, input: CheckInput): Promise<RequestRow> {
  const dir = analysisDir(store, id);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const current = (await store.get(id))!;
  const payload = current.payload as unknown as CheckPayload;
  delete payload.queue_ahead;
  let last = 0;
  const save = async (patch: Partial<CheckPayload>, force = false) => {
    Object.assign(payload, patch);
    // Progress is written at most every 400 ms, except the final state.
    if (!force && Date.now() - last < 400) return;
    last = Date.now();
    await store.update(id, { payload: payload as unknown as Record<string, unknown> });
  };
  try {
    await store.update(id, { status: 'analyzing', actor: 'atomx-check' });
    payload.steps = payload.steps.map((s) => (s.id === 'source' ? { ...s, status: 'running' } : s));
    await save({}, true);
    const t = Date.now();
    const fetched = input.kind === 'github' ? await fetchGithub(input.url, dir) : input.kind === 'upload' ? await fetchUpload(input.name, input.data, dir) : localSource(input.path);
    const { dir: projectDir, ...source } = fetched;
    payload.steps = payload.steps.map((s) => (s.id === 'source' ? { ...s, status: 'done', ms: Date.now() - t, detail: `${fetched.files} fichiers${fetched.commit ? `, commit ${fetched.commit.slice(0, 7)}` : ''}` } : s));
    await save({ source }, true);
    const analysis = await analyzeProject({
      root: projectDir,
      subpath: fetched.subpath,
      outDir: join(dir, 'sorties'),
      dataDir: store.dataDir,
      source: { url: fetched.url, commit: fetched.commit },
      onProgress: (steps) => save({ steps: [payload.steps[0], ...steps.slice(1)] }),
    });
    analysis.steps[0] = payload.steps[0];
    await save({ analysis, steps: analysis.steps }, true);
    const s = analysis.bom?.summary;
    const note = s ? `${s.lines} lignes (${s.by_status.bad} rouges, ${s.by_status.warn} orange), ${analysis.questions.length} questions` : `${analysis.questions.length} questions`;
    return await store.update(id, { status: 'checked', note, actor: 'atomx-check' });
  } catch (e) {
    const known = e instanceof SourceError || e instanceof AnalysisError;
    const message = known ? (e as Error).message : 'Erreur inattendue pendant la lecture du projet ; elle est enregistrée dans le journal d’AtomX. Vous pouvez relancer la lecture.';
    if (!known) console.error(`[atomx-check] ${id} failed:`, e);
    payload.steps = payload.steps.map((s) => (s.status === 'running' ? { ...s, status: 'failed' } : s));
    await save({ error: message }, true);
    return await store.update(id, { status: 'failed', note: message, actor: 'atomx-check' });
  }
}

/** A check still queued or analyzing long after its last write was cut by a restart: it is marked failed. */
export const STALE_CHECK_MS = 15 * 60 * 1000;

export async function settleStaleCheck(store: Store, row: RequestRow, now = Date.now()): Promise<RequestRow> {
  if (row.kind !== 'check' || (row.status !== 'queued' && row.status !== 'analyzing')) return row;
  if (now - new Date(row.updated_at).getTime() < STALE_CHECK_MS) return row;
  const payload = row.payload as unknown as CheckPayload;
  const message = 'La lecture a été interrompue (redémarrage du service). Relancez-la avec le même lien ou le même fichier.';
  payload.steps = (payload.steps ?? []).map((s) => (s.status === 'running' ? { ...s, status: 'failed' } : s));
  payload.error = message;
  await store.update(row.id, { payload: payload as unknown as Record<string, unknown> });
  return store.update(row.id, { status: 'failed', note: message, actor: 'atomx-check' });
}

/** Waits until a check is finished (checked or failed), polling the store. */
export async function waitForCheck(store: Store, id: string, timeoutMs = 180_000): Promise<RequestRow> {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const row = await store.get(id);
    if (!row) throw new Error(`Unknown id: ${id}`);
    if (row.status === 'checked' || row.status === 'failed' || Date.now() > end) return row;
    await new Promise((r) => setTimeout(r, 500));
  }
}
