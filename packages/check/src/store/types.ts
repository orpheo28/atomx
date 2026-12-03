// The shared store: the quote page and the MCP server read and write the same requests.
// Three kinds of request, linked by parent_id: a check (analysis of a project), a quote request
// (firm price and date asked to AtomX), an order intent. Prices and dates are typed by a person
// at AtomX from real factory answers; nothing in the store computes a price.

export type Kind = 'check' | 'quote' | 'order';

export const CHECK_STATUSES = ['queued', 'analyzing', 'checked', 'failed'] as const;
// to_verify: a possible match with a sanctions list; a person decides (back to received, or declined).
export const QUOTE_STATUSES = ['to_verify', 'received', 'in_review', 'quoted', 'declined', 'expired'] as const;
export const ORDER_STATUSES = [
  'pending_atomx_confirmation',
  'confirmed',
  'in_production',
  'shipped',
  'delivered',
  'cancelled',
] as const;

export function statusesFor(kind: Kind): readonly string[] {
  return kind === 'check' ? CHECK_STATUSES : kind === 'quote' ? QUOTE_STATUSES : ORDER_STATUSES;
}

/** Where a request came from: the web page, an MCP client, the operator. Used for attribution. */
export interface RequestSource {
  channel: 'web' | 'mcp' | 'operator';
  /** MCP client name and version, or browser user agent (truncated). */
  client?: string | null;
  /** Value of ?ref= on the quote page (badge, README link, partner). */
  ref?: string | null;
}

export interface RequestRow {
  id: string;
  kind: Kind;
  status: string;
  created_at: string;
  updated_at: string;
  parent_id: string | null;
  source: RequestSource | null;
  payload: Record<string, unknown>;
  response: Record<string, unknown> | null;
}

export interface EventRow {
  at: string;
  status: string;
  note: string | null;
  actor: string;
}

export interface CreateOptions {
  parentId?: string | null;
  response?: Record<string, unknown> | null;
  source?: RequestSource | null;
  actor?: string;
}

export interface UpdateOptions {
  status?: string;
  note?: string | null;
  /** Replaces the payload (used to store analysis progress and results). */
  payload?: Record<string, unknown>;
  /** Merged into the current response (the firm quote typed by AtomX). */
  response?: Record<string, unknown>;
  actor?: string;
  /** Record an event even if the status does not change (default: only on status change or note). */
  event?: boolean;
}

export interface Store {
  readonly backend: 'sqlite' | 'postgres';
  /** Folder for files that do not go in the database (analysis outputs, downloaded projects). */
  readonly dataDir: string;
  create(kind: Kind, status: string, payload: Record<string, unknown>, opts?: CreateOptions): Promise<RequestRow>;
  get(id: string): Promise<RequestRow | undefined>;
  list(kind?: Kind, limit?: number): Promise<RequestRow[]>;
  children(parentId: string): Promise<RequestRow[]>;
  events(id: string): Promise<EventRow[]>;
  update(id: string, opts: UpdateOptions): Promise<RequestRow>;
  logCall(tool: string, transport: string, client: string | null): Promise<void>;
  callStats(): Promise<{ tool: string; n: number }[]>;
  /** A light read of the requests table: keeps the service's hosted database from pausing. Returns the latest request date, or null. */
  ping(): Promise<string | null>;
  close(): Promise<void>;
}

export class UnknownIdError extends Error {
  constructor(id: string) {
    super(`Unknown id: ${id}`);
  }
}
