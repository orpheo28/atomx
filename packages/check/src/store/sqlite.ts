// SQLite backend (built into Node >= 22.13): one file shared by the quote page and the MCP server
// on the same machine. WAL mode and a busy timeout let both processes write.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { newId } from './ids.ts';
import { SQLITE_SCHEMA } from './schema.ts';
import { UnknownIdError, type CreateOptions, type EventRow, type Kind, type MetricInput, type MetricRow, type RequestRow, type Store, type UpdateOptions } from './types.ts';

type Raw = Record<string, string | null>;

export class SqliteStore implements Store {
  readonly backend = 'sqlite' as const;
  readonly dataDir: string;
  readonly file: string;
  private readonly db: DatabaseSync;

  constructor(dataDir: string, file = join(dataDir, 'atomx.sqlite')) {
    this.dataDir = dataDir;
    this.file = file;
    mkdirSync(dataDir, { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec(SQLITE_SCHEMA);
  }

  async create(kind: Kind, status: string, payload: Record<string, unknown>, opts: CreateOptions = {}): Promise<RequestRow> {
    const now = new Date().toISOString();
    const id = newId(kind);
    this.db
      .prepare('INSERT INTO requests (id, kind, status, created_at, updated_at, parent_id, source, payload, response) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, kind, status, now, now, opts.parentId ?? null, opts.source ? JSON.stringify(opts.source) : null, JSON.stringify(payload), opts.response ? JSON.stringify(opts.response) : null);
    this.addEvent(id, status, null, opts.actor ?? opts.source?.channel ?? 'client', now);
    return (await this.get(id))!;
  }

  async get(id: string): Promise<RequestRow | undefined> {
    const row = this.db.prepare('SELECT * FROM requests WHERE id = ?').get(id) as Raw | undefined;
    return row ? toRow(row) : undefined;
  }

  async list(kind?: Kind, limit = 50): Promise<RequestRow[]> {
    const rows = kind
      ? this.db.prepare('SELECT * FROM requests WHERE kind = ? ORDER BY created_at DESC LIMIT ?').all(kind, limit)
      : this.db.prepare('SELECT * FROM requests ORDER BY created_at DESC LIMIT ?').all(limit);
    return (rows as Raw[]).map(toRow);
  }

  async children(parentId: string): Promise<RequestRow[]> {
    const rows = this.db.prepare('SELECT * FROM requests WHERE parent_id = ? ORDER BY created_at').all(parentId);
    return (rows as Raw[]).map(toRow);
  }

  async events(id: string): Promise<EventRow[]> {
    return this.db.prepare('SELECT at, status, note, actor FROM events WHERE request_id = ? ORDER BY at, rowid').all(id) as unknown as EventRow[];
  }

  async update(id: string, opts: UpdateOptions): Promise<RequestRow> {
    const current = await this.get(id);
    if (!current) throw new UnknownIdError(id);
    const status = opts.status ?? current.status;
    const payload = opts.payload ?? current.payload;
    const response = opts.response ? { ...(current.response ?? {}), ...opts.response } : current.response;
    const now = new Date().toISOString();
    this.db
      .prepare('UPDATE requests SET status = ?, updated_at = ?, payload = ?, response = ? WHERE id = ?')
      .run(status, now, JSON.stringify(payload), response ? JSON.stringify(response) : null, id);
    if (opts.event || status !== current.status || opts.note) this.addEvent(id, status, opts.note ?? null, opts.actor ?? 'atomx', now);
    return (await this.get(id))!;
  }

  async findByPayload(kind: Kind, key: string, value: string): Promise<RequestRow | undefined> {
    if (!/^[a-z_]{1,40}$/.test(key)) throw new Error(`findByPayload: bad key ${key}`);
    const row = this.db.prepare(`SELECT * FROM requests WHERE kind = ? AND json_extract(payload, '$.${key}') = ? ORDER BY created_at LIMIT 1`).get(kind, value) as Raw | undefined;
    return row ? toRow(row) : undefined;
  }

  async all(kind: Kind): Promise<RequestRow[]> {
    return (this.db.prepare('SELECT * FROM requests WHERE kind = ? ORDER BY created_at').all(kind) as Raw[]).map(toRow);
  }

  async addMetric(m: MetricInput): Promise<void> {
    this.db.prepare('INSERT INTO metrics (at, name, value, ref, dims) VALUES (?, ?, ?, ?, ?)').run(m.at ?? new Date().toISOString(), m.name, m.value ?? null, m.ref ?? null, JSON.stringify(m.dims ?? {}));
  }

  async metrics(filter: { name?: string; ref?: string } = {}): Promise<MetricRow[]> {
    const where: string[] = [];
    const args: string[] = [];
    if (filter.name) { where.push('name = ?'); args.push(filter.name); }
    if (filter.ref) { where.push('ref = ?'); args.push(filter.ref); }
    const rows = this.db.prepare(`SELECT at, name, value, ref, dims FROM metrics${where.length ? ` WHERE ${where.join(' AND ')}` : ''} ORDER BY at, rowid`).all(...args);
    return rows.map((r) => ({ at: String(r.at), name: String(r.name), value: r.value == null ? null : Number(r.value), ref: r.ref == null ? null : String(r.ref), dims: JSON.parse(String(r.dims)) }));
  }

  private addEvent(id: string, status: string, note: string | null, actor: string, at: string): void {
    this.db.prepare('INSERT INTO events (request_id, at, status, note, actor) VALUES (?, ?, ?, ?, ?)').run(id, at, status, note, actor);
  }

  async logCall(tool: string, transport: string, client: string | null): Promise<void> {
    this.db.prepare('INSERT INTO tool_calls (at, tool, transport, client) VALUES (?, ?, ?, ?)').run(new Date().toISOString(), tool, transport, client);
  }

  async callStats(): Promise<{ tool: string; n: number }[]> {
    const rows = this.db.prepare('SELECT tool, COUNT(*) AS n FROM tool_calls GROUP BY tool ORDER BY n DESC').all();
    return rows.map((r) => ({ tool: String(r.tool), n: Number(r.n) }));
  }

  async ping(): Promise<string | null> {
    const r = this.db.prepare('SELECT created_at FROM requests ORDER BY created_at DESC LIMIT 1').get();
    return r ? String(r.created_at) : null;
  }

  async close(): Promise<void> {
    if (this.db.isOpen) this.db.close();
  }
}

function toRow(r: Raw): RequestRow {
  return {
    id: r.id!,
    kind: r.kind as Kind,
    status: r.status!,
    created_at: r.created_at!,
    updated_at: r.updated_at!,
    parent_id: r.parent_id,
    source: r.source ? JSON.parse(r.source) : null,
    payload: JSON.parse(r.payload!),
    response: r.response ? JSON.parse(r.response) : null,
  };
}
