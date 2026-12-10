// The local server's link to the AtomX service (ATOMX_API_URL, default https://app.getatomx.com). Only three verbs call
// it: quote (price variables and BOM lines, no file; with request_firm, the project's files, only with the user's
// explicit consent; with quote_request_id, the user's answer to a factory's question), order and track, and their deprecated aliases of 0.3. check never does: it reads the project on
// the user's machine with the user's own KiCad.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join, relative, resolve, sep } from 'node:path';
import { zipSync } from 'fflate';
import { LIMITS, type EstimateAnswer, type FactoryAnswerFields, type FactoryAnswerResult, type FirmQuoteAnswer, type FirmQuoteFields, type LegacyOrderAnswer, type LegacyOrderFields, type OrderAnswer, type OrderFields, type PriceBomLine, type PriceVariables, type StatusAnswer } from '@atomx/check';

export const DEFAULT_API_URL = 'https://app.getatomx.com';

/** The address of the service: ATOMX_API_URL, else the default. */
export function apiUrl(env = process.env): string {
  const u = env.ATOMX_API_URL?.trim();
  return (u && /^https?:\/\//.test(u) ? u : DEFAULT_API_URL).replace(/\/+$/, '');
}

export class ServiceError extends Error {
  readonly status: number | null;
  /** The error code of the service API (specs/openapi.yaml), when it gave one. */
  readonly code: string | null;
  constructor(message: string, status: number | null, code: string | null = null) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** An optional API key (ATOMX_API_KEY, atx_live_… or atx_test_…): never needed, it raises the limits or selects the sandbox. */
export function apiKey(env = process.env): string | null {
  const k = env.ATOMX_API_KEY?.trim();
  return k && /^atx_(live|test)_[A-Za-z0-9]{16,64}$/.test(k) ? k : null;
}

/** The message and code of an error answer: { error: { code, message } }, or the plain { error: "…" } of 0.3. */
export function errorOf(body: unknown, status: number): { message: string; code: string | null } {
  const e = (body as { error?: unknown } | null)?.error;
  if (typeof e === 'string') return { message: e, code: null };
  if (e && typeof e === 'object' && typeof (e as { message?: unknown }).message === 'string') {
    const o = e as { message: string; code?: unknown };
    return { message: o.message, code: typeof o.code === 'string' ? o.code : null };
  }
  return { message: `The AtomX service answered HTTP ${status}.`, code: null };
}

export interface AtomxService {
  readonly url: string;
  /** sandbox with an atx_test_ key (ATOMX_API_KEY), live otherwise: what quote's answer says in "mode". */
  readonly mode?: 'live' | 'sandbox';
  /** quote: the price variables and BOM lines, no file; `design_checked_at` (when the local check started) measures
   * the time to the first price. */
  estimate(body: { variables: PriceVariables; bom: PriceBomLine[]; quantity: number; delivery_country: string | null; design_checked_at?: string | null; factory?: string | null }, client?: string | null): Promise<EstimateAnswer>;
  quote(fields: FirmQuoteFields, project?: { name: string; zip: Uint8Array } | null, client?: string | null): Promise<FirmQuoteAnswer>;
  /** quote, answering the factory's question on a firm request (the same route, POST /api/v1/quotes). */
  answer(fields: FactoryAnswerFields, client?: string | null): Promise<FactoryAnswerResult>;
  order(fields: OrderFields, client?: string | null): Promise<OrderAnswer>;
  /** The deprecated alias place_order of 0.3 (until 0.5.0). */
  orderLegacy(fields: LegacyOrderFields, client?: string | null): Promise<LegacyOrderAnswer>;
  status(id: string, client?: string | null): Promise<StatusAnswer>;
}

/** HTTP client of the service API (/api/v1). Errors come back as ServiceError, in English. */
export function httpService(url = apiUrl(), version = '0', key = apiKey()): AtomxService {
  const call = async <T>(path: string, init: RequestInit & { client?: string | null; timeoutMs?: number }): Promise<T> => {
    const headers = new Headers(init.headers);
    headers.set('User-Agent', `atomx-mcp/${version}`);
    if (init.client) headers.set('X-AtomX-Client', init.client.slice(0, 120));
    if (key) headers.set('Authorization', `Bearer ${key}`);
    let res: Response;
    try {
      res = await fetch(`${url}${path}`, { ...init, headers, signal: AbortSignal.timeout(init.timeoutMs ?? 30_000) });
    } catch (e) {
      throw new ServiceError(`The AtomX service at ${url} could not be reached (${(e as Error).name}). Nothing was sent or recorded; no price is given without it. Retry later, or set ATOMX_API_URL.`, null);
    }
    const body = (await res.json().catch(() => null)) as T | null;
    if (!res.ok) {
      const { message, code } = errorOf(body, res.status);
      const wait = res.status === 429 ? res.headers.get('retry-after') : null;
      throw new ServiceError(wait ? `${message} (retry after ${wait} s)` : message, res.status, code);
    }
    if (!body) throw new ServiceError('The AtomX service gave an unreadable answer.', res.status);
    return body;
  };
  const json = (b: unknown) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
  return {
    url,
    mode: key?.startsWith('atx_test_') ? 'sandbox' : 'live',
    estimate: (body, client) => call('/api/v1/estimate', { ...json(body), client }),
    quote: (fields, project, client) => {
      if (!project) return call('/api/v1/quotes', { ...json(fields), client, timeoutMs: 200_000 });
      const form = new FormData();
      form.set('request', JSON.stringify(fields));
      form.set('project', new Blob([project.zip as Uint8Array<ArrayBuffer>], { type: 'application/zip' }), project.name);
      return call('/api/v1/quotes', { method: 'POST', body: form, client, timeoutMs: 200_000 });
    },
    answer: (fields, client) => call('/api/v1/quotes', { ...json(fields), client }),
    order: (fields, client) => call('/api/v1/orders', { ...json(fields), client }),
    orderLegacy: (fields, client) => call('/api/v1/orders', { ...json(fields), client }),
    status: (id, client) => call(`/api/v1/requests/${encodeURIComponent(id)}`, { method: 'GET', client }),
  };
}

/** Is the service there? (publication check) */
export async function serviceHealth(url: string): Promise<boolean> {
  try {
    const r = await fetch(`${url}/api/v1/health`, { signal: AbortSignal.timeout(10_000) });
    const j = (await r.json().catch(() => null)) as { service?: string } | null;
    return r.ok && j?.service === 'atomx';
  } catch {
    return false;
  }
}

/**
 * Files of a local folder that may leave the machine for a firm quote: what KiCad needs to read the project (project,
 * board, schematics, libraries, lib tables, design rules, 3D models) and its licence. Stricter than for a public
 * repository: no notes, CSV, JSON, Markdown or archives, which may be private.
 */
export function isLocalProjectFile(rel: string): boolean {
  const lower = rel.toLowerCase();
  const base = lower.split('/').pop() ?? '';
  if (/^(license|licence|copying|notice)(\.(txt|md))?$/.test(base)) return true;
  return /\.(kicad_pro|kicad_pcb|kicad_sch|kicad_prl|kicad_dru|kicad_sym|kicad_mod|kicad_wks|pro|sch|lib|dcm|step|stp|wrl)$/.test(lower) || /(^|\/)(fp|sym)-lib-table$/.test(lower);
}

/** Upload limit of the service (/api/v1/quotes). */
export const UPLOAD_MAX_BYTES = 50 * 1024 * 1024;

/**
 * The KiCad project of a local folder as one .zip: the files the reading needs (isLocalProjectFile); nothing else
 * leaves the machine. Read in place, never written.
 */
export function zipProject(folder: string): { name: string; zip: Uint8Array; files: number; bytes: number } {
  const root = resolve(folder);
  const files: Record<string, Uint8Array> = {};
  let bytes = 0;
  const walk = (dir: string, depth: number) => {
    if (depth > 8) return;
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.name.startsWith('.') || e.name === 'node_modules' || e.name.endsWith('-backups')) continue;
      const full = join(dir, e.name);
      if (e.isDirectory()) { walk(full, depth + 1); continue; }
      if (!e.isFile()) continue;
      const rel = relative(root, full).split(sep).join('/');
      if (!isLocalProjectFile(rel)) continue;
      const size = statSync(full).size;
      if (size > LIMITS.fileBytes) continue;
      bytes += size;
      if (bytes > UPLOAD_MAX_BYTES * 4) throw new ServiceError('The project folder is too large to send (over 200 MB of KiCad files).', null);
      files[rel] = readFileSync(full);
    }
  };
  walk(root, 0);
  const n = Object.keys(files).length;
  if (!n) throw new ServiceError(`No KiCad file found in ${root}.`, null);
  const zip = zipSync(files, { level: 6 });
  if (zip.length > UPLOAD_MAX_BYTES) throw new ServiceError(`The project is ${Math.round(zip.length / 1e6)} MB once compressed: over the 50 MB the service accepts.`, null);
  return { name: `${basename(root).replace(/[^\w.-]+/g, '_') || 'project'}.zip`, zip, files: n, bytes };
}
