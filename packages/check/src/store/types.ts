// The shared store: the quote page and the MCP server read and write the same requests.
// Three kinds of request, linked by parent_id: a check (analysis of a project), a quote (a firm quote request sent on
// its own to the factories that can build the board, or a priced quote of the AtomX specification, recorded by
// quote), an order. The firm price is computed by the service from the factory's answer (core firm-quote.ts); nobody
// at AtomX types a price.

export type Kind = 'check' | 'quote' | 'order';

export const CHECK_STATUSES = ['queued', 'analyzing', 'checked', 'failed'] as const;
// received: recorded, being sent to a factory. waiting_factory: a factory has the request and 24 hours to answer (or the
// client has a question of the factory to answer). factory_inbox_off: no e-mail service is configured, so no factory
// can be asked; nothing is promised. quoted: the factory accepted and the firm quote is computed. no_factory: no
// connected factory can build the board, or every one declined. declined: refused (a match with a sanctions list).
// expired: no factory answered in time and none is left, or the firm quote is past its validity.
// sandbox: made with a sandbox key (atx_test_) by an earlier version, stored apart; no factory was asked. A sandbox
// request is now quoted at once (payload.sandbox_quote): at its formula's price as if the factory had accepted, or by the
// sandbox factory, which exists in the sandbox only.
// to_verify and in_review: statuses of requests recorded by earlier versions, read only; never set any more.
// guaranteed, to_confirm, estimate: a priced quote of the specification (payload.type "priced"), by its firmness.
/** What a firm quote request can be in: the answer of quote with request_firm, and track. */
export const FIRM_REQUEST_STATUSES = ['received', 'waiting_factory', 'factory_inbox_off', 'quoted', 'no_factory', 'declined', 'expired', 'sandbox'] as const;
export type FirmRequestStatus = (typeof FIRM_REQUEST_STATUSES)[number];
export const QUOTE_STATUSES = ['received', 'waiting_factory', 'factory_inbox_off', 'quoted', 'no_factory', 'declined', 'expired', 'sandbox', 'to_verify', 'in_review', 'guaranteed', 'to_confirm', 'estimate'] as const;
// The statuses of an order, as in the specification (section 5). awaiting_approval: recorded, the user has not
// approved it on its link yet; approved: the user approved it (in the sandbox it stays there: nothing is paid or
// made); paid; accepted_by_factory; in_production; shipped; delivered; cancelled; refused (sanctions lists, or the
// factory refused it).
export const ORDER_STATUSES = [
  'awaiting_approval',
  'approved',
  'paid',
  'accepted_by_factory',
  'in_production',
  'shipped',
  'delivered',
  'cancelled',
  'refused',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
/**
 * The 0.3 name of awaiting_approval ("waiting for AtomX's confirmation"). Never stored, and no longer answered: no
 * person at AtomX confirms an order. The migration 20261212000000_atomx_metrics.sql moved the orders recorded with it to
 * awaiting_approval; its meaning stays readable for the answers given before.
 */
export const LEGACY_AWAITING_STATUS = 'pending_atomx_confirmation';

export function statusesFor(kind: Kind): readonly string[] {
  return kind === 'check' ? CHECK_STATUSES : kind === 'quote' ? QUOTE_STATUSES : ORDER_STATUSES;
}

/** Where a request came from: the web page, an MCP client, the HTTP API (/api/v1), the operator. Used for attribution. */
export interface RequestSource {
  channel: 'web' | 'mcp' | 'api' | 'operator';
  /** MCP client name and version, or browser user agent (truncated). */
  client?: string | null;
  /** Value of ?ref= on the quote page (badge, README link, partner). */
  ref?: string | null;
  /** The id of the API key the request was made with (never the key itself): only the same key can answer a factory's
   * question on it through the API or MCP. Absent without a key; never shown. */
  key_id?: string | null;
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
  /** Merged into the current response (the firm quote computed from the factory's answer). */
  response?: Record<string, unknown>;
  actor?: string;
  /** Record an event even if the status does not change (default: only on status change or note). */
  event?: boolean;
}

/** One measure of the PRD (section 22): no personal data, only ids, amounts, durations and labels. */
export interface MetricInput {
  /** e.g. quote_priced, design_to_first_price_s, control_gap_pct, order_created, order_approved, order_delivered. */
  name: string;
  /** A number (seconds, percent, amount), or null when the event itself is the measure. */
  value?: number | null;
  /** The request it is about (a quote, an order) or a design fingerprint; never a name or an e-mail. */
  ref?: string | null;
  /** Labels: firmness, channel, currency, on_time… */
  dims?: Record<string, string | number | boolean | null>;
  at?: string;
}

export interface MetricRow {
  at: string;
  name: string;
  value: number | null;
  ref: string | null;
  dims: Record<string, string | number | boolean | null>;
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
  /** The request of this kind whose payload has this value at this top-level key (the order of an idempotency key). */
  findByPayload(kind: Kind, key: string, value: string): Promise<RequestRow | undefined>;
  /** Every request of a kind, oldest first (the proven status reads all the orders). */
  all(kind: Kind): Promise<RequestRow[]>;
  addMetric(m: MetricInput): Promise<void>;
  metrics(filter?: { name?: string; ref?: string }): Promise<MetricRow[]>;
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
