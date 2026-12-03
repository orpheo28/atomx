// SQLite schema of the local store (the checks made on this machine). The service's Postgres schema mirrors it
// (in the AtomX service, not in this repository).

export const SQLITE_SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA busy_timeout = 5000;
CREATE TABLE IF NOT EXISTS requests (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  parent_id TEXT,
  source TEXT,
  payload TEXT NOT NULL,
  response TEXT
);
CREATE INDEX IF NOT EXISTS requests_kind_created ON requests (kind, created_at);
CREATE INDEX IF NOT EXISTS requests_parent ON requests (parent_id);
CREATE TABLE IF NOT EXISTS events (
  request_id TEXT NOT NULL,
  at TEXT NOT NULL,
  status TEXT NOT NULL,
  note TEXT,
  actor TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS events_request ON events (request_id, at);
CREATE TABLE IF NOT EXISTS tool_calls (
  at TEXT NOT NULL,
  tool TEXT NOT NULL,
  transport TEXT NOT NULL,
  client TEXT
);
`;
