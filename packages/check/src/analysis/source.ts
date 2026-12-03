// Getting a project onto disk: a public GitHub repository (zip of one commit, read from codeload)
// or an uploaded .zip / .kicad_pcb. Archives are untrusted: paths are checked (no absolute path,
// no "..") and sizes are capped before anything is decompressed.
import { unzipSync, type Unzipped } from 'fflate';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, normalize, sep } from 'node:path';

export const LIMITS = {
  /** Compressed archive (upload or GitHub zip). */
  archiveBytes: 150 * 1024 * 1024,
  /** Sum of the files kept after filtering. */
  extractedBytes: 400 * 1024 * 1024,
  /** One file. */
  fileBytes: 60 * 1024 * 1024,
  files: 20000,
};

export interface GithubRef {
  owner: string;
  repo: string;
  ref: string | null;
  path: string;
}

/** https://github.com/<owner>/<repo>[/tree|blob/<ref>/<path>] → its parts. Also accepts "github.com/…" without scheme. */
export function parseGithubUrl(input: string): GithubRef | null {
  const s = input.trim().replace(/^(?!https?:\/\/)/, 'https://');
  const m = /^https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?(?:\/(?:tree|blob)\/([^/\s?#]+)(?:\/([^\s#?]*))?)?\/?(?:[#?].*)?$/.exec(s);
  if (!m) return null;
  let path = decodeURIComponent(m[4] ?? '').split('/').filter((p) => p && p !== '.').join('/');
  // A link to a file (blob/…/board.kicad_pcb) means its folder.
  if (/\.(kicad_pro|kicad_pcb|kicad_sch|pro)$/i.test(path)) path = path.split('/').slice(0, -1).join('/');
  return { owner: m[1], repo: m[2], ref: m[3] ?? null, path };
}

export interface FetchedSource {
  kind: 'github' | 'upload' | 'local';
  /** Human-readable origin, e.g. https://github.com/owner/repo/tree/<sha>/path or the file name. */
  label: string;
  url: string | null;
  /** Exact commit read (GitHub), for traceability. */
  commit: string | null;
  ref: string | null;
  /** Folder of the project inside dir ('' = root). */
  subpath: string;
  dir: string;
  files: number;
  bytes: number;
  fetched_at: string;
  license: string | null;
  warnings: string[];
}

async function gh<T>(path: string): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/vnd.github+json', 'User-Agent': 'atomx-check' };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const res = await fetch(`https://api.github.com${path}`, { headers, signal: AbortSignal.timeout(20000) });
  if (res.status === 404) throw new SourceError('Dépôt introuvable ou privé : seuls les dépôts GitHub publics sont lus pour l’instant.');
  if (res.status === 403 || res.status === 429) throw new SourceError('Limite d’appels à GitHub atteinte (60 par heure sans jeton) : réessayez plus tard.');
  if (!res.ok) throw new SourceError(`GitHub a répondu ${res.status}.`);
  return (await res.json()) as T;
}

/** An error whose message can be shown to the client as is (in French). */
export class SourceError extends Error {}

async function download(url: string, maxBytes: number): Promise<Uint8Array> {
  const res = await fetch(url, { signal: AbortSignal.timeout(180000), headers: { 'User-Agent': 'atomx-check' } });
  if (!res.ok || !res.body) throw new SourceError(`Téléchargement impossible (${res.status}).`);
  const declared = Number(res.headers.get('content-length') ?? 0);
  if (declared > maxBytes) throw new SourceError(`Archive trop lourde (${Math.round(declared / 1e6)} Mo, ${Math.round(maxBytes / 1e6)} Mo au plus).`);
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.length;
    if (size > maxBytes) throw new SourceError(`Archive trop lourde (plus de ${Math.round(maxBytes / 1e6)} Mo).`);
    chunks.push(chunk);
  }
  const out = new Uint8Array(size);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

/** Path inside an archive → safe relative path, or null if it must be skipped. */
export function safeRelative(name: string): string | null {
  if (!name || name.endsWith('/')) return null;
  if (name.includes('\0') || name.startsWith('/') || /^[A-Za-z]:/.test(name) || name.includes('\\')) return null;
  const n = normalize(name);
  if (n.startsWith('..') || n.split(sep).includes('..')) return null;
  if (n.split(sep).some((p) => p === '.git' || p === '__MACOSX')) return null;
  return n;
}

/**
 * Extracts an archive into dir. `keep(path)` filters entries; `strip` removes a leading folder
 * (GitHub zips put everything under <repo>-<sha>/). Sizes are checked from the zip headers before
 * decompression, and again after.
 */
export async function extractZip(data: Uint8Array, dir: string, opts: { strip?: boolean; keep?: (path: string) => boolean } = {}): Promise<{ files: number; bytes: number; skipped: number }> {
  let declared = 0;
  let count = 0;
  let skipped = 0;
  let tooBig: string | null = null;
  const prefix = opts.strip ? firstFolder(data) : null;
  // unzipSync, not the asynchronous unzip: unzip starts one worker per file at once, which took 11 GB and 5 s
  // on the ESP32-PoE repository (68 MB zip) against 0.5 GB and 0.7 s here (3 Dec. 2026). Only the kept files
  // are inflated, one after the other.
  let unzipped: Unzipped;
  try {
    unzipped = unzipSync(data, {
      filter: (f) => {
        let rel = f.name;
        if (prefix) {
          if (!rel.startsWith(prefix)) { skipped++; return false; }
          rel = rel.slice(prefix.length);
        }
        const safe = safeRelative(rel);
        if (!safe || (opts.keep && !opts.keep(safe.split(sep).join('/')))) { skipped++; return false; }
        if (f.originalSize > LIMITS.fileBytes) { skipped++; return false; }
        declared += f.originalSize;
        count++;
        if (declared > LIMITS.extractedBytes || count > LIMITS.files) tooBig ??= 'Archive trop volumineuse une fois décompressée.';
        return !tooBig;
      },
    });
  } catch {
    throw new SourceError('Archive illisible : ce n’est pas un .zip valide.');
  }
  if (tooBig) throw new SourceError(tooBig);
  let bytes = 0;
  let files = 0;
  for (const [name, content] of Object.entries(unzipped)) {
    const rel = safeRelative(prefix ? name.slice(prefix.length) : name);
    if (!rel) continue;
    bytes += content.length;
    if (bytes > LIMITS.extractedBytes) throw new SourceError('Archive trop volumineuse une fois décompressée.');
    const dest = join(/*turbopackIgnore: true*/ dir, rel);
    if (!dest.startsWith(dir + sep)) continue;
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, content);
    files++;
  }
  return { files, bytes, skipped };
}

/** Name of the single top-level folder of a zip (with trailing slash), read from its central directory. */
function firstFolder(data: Uint8Array): string | null {
  // End of central directory record: signature 0x06054b50 within the last 64 KiB.
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  for (let i = data.length - 22; i >= Math.max(0, data.length - 65557); i--) {
    if (view.getUint32(i, true) !== 0x06054b50) continue;
    const cdOffset = view.getUint32(i + 16, true);
    if (cdOffset + 46 > data.length || view.getUint32(cdOffset, true) !== 0x02014b50) return null;
    const nameLen = view.getUint16(cdOffset + 28, true);
    const name = new TextDecoder().decode(data.subarray(cdOffset + 46, cdOffset + 46 + nameLen));
    const slash = name.indexOf('/');
    return slash > 0 ? name.slice(0, slash + 1) : null;
  }
  return null;
}

/** Files AtomX needs from a repository: KiCad files, libraries and 3D models of the project, BOM and fab files, licences. */
export function isProjectFile(path: string, subpath: string): boolean {
  const lower = path.toLowerCase();
  const base = lower.split('/').pop() ?? '';
  if (/^(license|licence|copying|notice)(\.|$)/.test(base)) return true;
  if (subpath && !(path === subpath || path.startsWith(subpath + '/'))) {
    // Libraries and shared sheets often live next to the hardware folder (../lib, ../../common):
    // keep schematic sheets and KiCad library files anywhere.
    return /\.(kicad_sch|kicad_sym|kicad_mod|lib|dcm|step|stp|wrl)$/.test(lower) || /(^|\/)(fp|sym)-lib-table$/.test(lower);
  }
  return /\.(kicad_pro|kicad_pcb|kicad_sch|kicad_prl|kicad_dru|kicad_sym|kicad_mod|kicad_wks|pro|sch|lib|dcm|net|step|stp|wrl|csv|xlsx|ods|tsv|pos|gbr|drl|zip|json|md|txt)$/.test(lower)
    || /(^|\/)(fp|sym)-lib-table$/.test(lower)
    || /\.g[a-z0-9]{1,3}$/.test(lower);
}

export async function fetchGithub(url: string, workDir: string): Promise<FetchedSource> {
  const parsed = parseGithubUrl(url);
  if (!parsed) throw new SourceError('Ce lien n’est pas un dépôt GitHub (attendu : github.com/organisation/projet).');
  const { owner, repo, path } = parsed;
  const meta = await gh<{ default_branch: string; private: boolean; license: { spdx_id: string | null } | null }>(`/repos/${owner}/${repo}`);
  const ref = parsed.ref ?? meta.default_branch;
  const commit = await gh<{ sha: string }>(`/repos/${owner}/${repo}/commits/${encodeURIComponent(ref)}`);
  const zip = await download(`https://codeload.github.com/${owner}/${repo}/zip/${commit.sha}`, LIMITS.archiveBytes);
  const dir = join(workDir, 'projet');
  mkdirSync(dir, { recursive: true });
  const { files, bytes, skipped } = await extractZip(zip, dir, { strip: true, keep: (p) => isProjectFile(p, path) });
  const warnings: string[] = [];
  if (skipped) warnings.push(`${skipped} fichiers du dépôt ignorés (hors du projet, trop lourds ou inutiles à la fabrication).`);
  return {
    kind: 'github',
    label: `github.com/${owner}/${repo}${path ? '/' + path : ''}`,
    url: `https://github.com/${owner}/${repo}/tree/${commit.sha}${path ? '/' + path : ''}`,
    commit: commit.sha,
    ref,
    subpath: path,
    dir,
    files,
    bytes,
    fetched_at: new Date().toISOString(),
    license: meta.license?.spdx_id && meta.license.spdx_id !== 'NOASSERTION' ? meta.license.spdx_id : null,
    warnings,
  };
}

/** An uploaded file: a .zip of the project, or a lone .kicad_pcb. */
export async function fetchUpload(name: string, data: Uint8Array, workDir: string): Promise<FetchedSource> {
  if (data.length > LIMITS.archiveBytes) throw new SourceError(`Fichier trop lourd (${Math.round(LIMITS.archiveBytes / 1e6)} Mo au plus).`);
  const dir = join(workDir, 'projet');
  mkdirSync(dir, { recursive: true });
  const lower = name.toLowerCase();
  const base = { kind: 'upload' as const, label: name, url: null, commit: null, ref: null, subpath: '', dir, fetched_at: new Date().toISOString(), license: null };
  if (lower.endsWith('.zip')) {
    const { files, bytes, skipped } = await extractZip(data, dir, { keep: (p) => isProjectFile(p, '') });
    return { ...base, files, bytes, warnings: skipped ? [`${skipped} fichiers de l’archive ignorés (inutiles à la fabrication ou chemins refusés).`] : [] };
  }
  if (lower.endsWith('.kicad_pcb')) {
    const safe = safeRelative(name.split(/[\\/]/).pop() ?? 'carte.kicad_pcb') ?? 'carte.kicad_pcb';
    writeFileSync(join(dir, safe), data);
    return { ...base, files: 1, bytes: data.length, warnings: ['Seule la carte a été envoyée : sans le schéma, la nomenclature ne peut pas être lue.'] };
  }
  throw new SourceError('Formats acceptés : .zip du projet KiCad, ou .kicad_pcb.');
}
