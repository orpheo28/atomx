// SQLite schema of the local store (the checks made on this machine). The service's Postgres schema mirrors it
// (in the AtomX service, not in this repository). The last statement is the migration 20261212000000_atomx_metrics.sql: the orders
// recorded as pending_atomx_confirmation are awaiting_approval (the statuses of the specification).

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
CREATE TABLE IF NOT EXISTS metrics (
  at TEXT NOT NULL,
  name TEXT NOT NULL,
  value REAL,
  ref TEXT,
  dims TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS metrics_name_at ON metrics (name, at);
CREATE UNIQUE INDEX IF NOT EXISTS requests_order_idempotency ON requests (json_extract(payload, '$.idempotency_key')) WHERE kind = 'order' AND json_extract(payload, '$.idempotency_key') IS NOT NULL;
UPDATE requests SET status = 'awaiting_approval' WHERE kind = 'order' AND status = 'pending_atomx_confirmation';
`;
