// The contract between the local MCP server (`npx atomx-mcp`) and the AtomX service (/api/v1): the shapes of what
// goes and comes back, the status of a request and the links to the service's pages. Open, so anyone can read what
// the local server sends and receives. How the service computes a price or records a request is not here.
import type { RequestRow, Store } from './store/types.ts';
import { LEGACY_AWAITING_STATUS, type FirmRequestStatus } from './store/types.ts';
import type { CheckPayload } from './analysis/service.ts';
import { CONSENT_RENEWAL_EN, needsConsentRenewal, QUOTE_TERMS_EN } from './terms.ts';

/** The version of the AtomX specification the quote, order and factory objects follow (open/specs/atomx-spec.md). */
export const SPEC_VERSION = '0.1-draft';

/**
 * The error codes of the service API (/api/v1), as listed in specs/atomx-spec.md and specs/openapi.yaml. Every error
 * answer is { "error": { "code", "message", "details"? } }. `outside_frame` is not here: it is not an error (the quote
 * comes back `to_confirm`, HTTP 200).
 */
export const API_ERROR_CODES = {
  invalid_request: 400,
  invalid_api_key: 401,
  country_excluded: 403,
  not_requester: 403,
  unknown_check: 404,
  unknown_quote: 404,
  unknown_request: 404,
  unknown_order: 404,
  unknown_factory: 404,
  check_not_finished: 409,
  quote_declined: 409,
  total_changed: 409,
  delivery_changed: 409,
  idempotency_conflict: 409,
  design_changed: 409,
  no_open_question: 409,
  question_already_answered: 409,
  no_proposed_answer: 409,
  quote_expired: 410,
  payload_too_large: 413,
  consent_missing: 422,
  quote_not_firm: 422,
  approval_missing: 422,
  rate_limited: 429,
  internal_error: 500,
} as const;
export type ApiErrorCode = keyof typeof API_ERROR_CODES;
/** The error codes of the specification (section 6, Errors): the same list. */
export type ErrorCode = ApiErrorCode;

/** The code of an error that names none: from its HTTP status. */
export function errorCodeFor(status: number): ApiErrorCode {
  const byStatus: Record<number, ApiErrorCode> = { 401: 'invalid_api_key', 403: 'country_excluded', 404: 'unknown_request', 410: 'quote_expired', 413: 'payload_too_large', 422: 'consent_missing', 429: 'rate_limited' };
  return status >= 500 ? 'internal_error' : (byStatus[status] ?? 'invalid_request');
}

/** The body of an error answer of the service API. */
export interface ApiErrorBody {
  error: { code: ApiErrorCode; message: string; details?: Record<string, unknown> };
}

/** An error to give back as it is (English, for the agent), with the HTTP status and code the API answers with. */
export class ServiceInputError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  constructor(message: string, status = 400, code?: ApiErrorCode) {
    super(message);
    this.status = status;
    this.code = code ?? errorCodeFor(status);
  }
}

/** An amount and its currency (ISO 4217). */
export interface Money {
  amount: number;
  currency: string;
}

/** A value the host does not know: the path of the field, with dots, and why (specification, section 6). */
export interface UnknownField {
  field: string;
  reason: string;
}

/** The page of a request on the AtomX site, when its address is known (a quote recorded by quote has none). */
export function webUrl(base: string | null | undefined, row: Pick<RequestRow, 'id' | 'kind'> & { payload?: Record<string, unknown> }): string | null {
  if (!base || row.payload?.type === 'priced') return null;
  const b = base.replace(/\/+$/, '');
  return row.kind === 'check' ? `${b}/analyse/${row.id}` : row.kind === 'quote' ? `${b}/devis/${row.id}` : null;
}

/** Where the bring-up plan of a check can be downloaded (the quote page links to the same files). */
export function bringupUrl(base: string | null | undefined, checkId: string, format: 'md' | 'json'): string | null {
  return base ? `${base.replace(/\/+$/, '')}/api/checks/${checkId}/bringup/${format}` : null;
}

export const ASSEMBLY_OPTIONS = ['assembled_and_tested', 'assembled', 'bare_pcb'] as const;
export type Assembly = (typeof ASSEMBLY_OPTIONS)[number];

// ---------- Estimate (POST /api/v1/estimate) ----------

export interface EstimateLine {
  id: string;
  label: string;
  amount: number;
  /** How the amount varies, without a number: "per board area", "per order", "per part placed" (PRD v10, § 9.2: never a
   * term or a coefficient of the factory's formula). Inside AtomX only (estimate option `internal`), the computation
   * itself, e.g. "0.02 × 412 joints × 10 boards". */
  computation: string;
  /** Where the number comes from: the factory's grid row (the factory by its public identity). */
  source: string;
}

export interface MissingLine {
  id: string;
  label: string;
  reason: string;
}

export interface FrameItemResult {
  id: string;
  label: string;
  ok: boolean | null;
  detail: string;
}

/** The proven status of a factory (PRD v10, § 10.4): computed by AtomX from what really happened, never declared. */
export const PROVEN_STATUSES = ['on_time_proven', 'order_proven', 'price_proven', 'connected', 'held_back'] as const;
export type ProvenStatus = (typeof PROVEN_STATUSES)[number];

/** The proven status with what it rests on, as the specification's factory record gives it (section 2.5). */
export interface ProvenRecord {
  level: ProvenStatus;
  evidence: {
    control_gap_pct: number | null;
    control_checked_at: string | null;
    orders_delivered: number | null;
    orders_on_time: number | null;
    on_time_share: number | null;
    period: { from: string | null; to: string | null } | null;
  };
  held_back_reason: 'refused_after_acceptance' | 'late_delivery' | 'price_gap' | null;
  computed_at: string | null;
}

/** The kinds of suggested change, in the order the host learns to compute them (specification, section 4). */
export const CHANGE_KINDS = ['use_stocked_part', 'quantity_break', 'single_side', 'reduce_distinct_parts', 'finish', 'panel', 'avoid_through_hole'] as const;
export type ChangeKind = (typeof CHANGE_KINDS)[number];

/**
 * A change proposed with a quote (specification, § 4) that would make the price firm, lower or sooner: the caller
 * applies it to the design and asks for a new quote. A proposal, to be checked by the designer: never an equivalence.
 */
export interface SuggestedChange {
  kind: ChangeKind;
  /** The BOM line or board property concerned. */
  target: string | null;
  /** The change, in words, with the part number when a part is proposed. */
  proposal: string;
  saves: { amount: Money | null; days: number | null } | null;
  /** Where the proposal comes from. */
  evidence: string | null;
}

/**
 * Shipping and duties to the delivery country (PRD v10, § 9.4). Both are estimates (`estimate: true`): shipping from
 * the factory's grid, duties from the grid or from an official, dated and cited rate. A null amount is unknown, with
 * its reason; never zero.
 */
export interface DeliveredCosts {
  country: string | null;
  shipping: { amount: number | null; estimate: true; source: string | null; reason: string | null };
  duties: {
    /** included: in the total (the grid says so, or the classification is sure); receiver_pays: left out of the total. */
    mode: 'included' | 'receiver_pays';
    amount: number | null;
    estimate: true;
    tariff_code: string | null;
    sources: string[];
    reason: string | null;
  };
}

/**
 * The control board of a factory's formula: one board × quantity the factory quoted, kept out of the calibration.
 * The formula prices it without having seen it; the gap says how far the formula is from the factory's real price.
 */
export interface ControlResult {
  /** The board's name; null in a public answer while the factory is not named (it may be another client's board). */
  board: string | null;
  /** The number of boards of the control quote; null in a public answer while the factory is not named. */
  quantity: number | null;
  currency: string;
  /** The formula's price for the control board (parts and shipping excluded, as in the real quote). Null: not computable,
   * or withheld while the factory is not named (with the gap, it would give the real price). */
  formula_price: number | null;
  /** The factory's real quote for it, parts and shipping taken out; null in a public answer while it is not named. */
  quoted_price: number | null;
  /** (formula − quote) / quote, in %, one decimal; null in a public answer while the factory is not named. */
  gap_pct: number | null;
  /** The gap the factory accepted in writing; null until it has, and in a public answer while it is not named. */
  tolerance_pct: number | null;
  /** Within the tolerance the factory accepted: true (yes), false (no), null (none accepted yet, or not computable). */
  within_tolerance: boolean | null;
  /** The date of the real quote; its month only (YYYY-MM) while the factory is not named. */
  quoted_at: string;
  /** The quote it comes from; "a real quote from this factory, <month>" while the factory is not named. */
  source: string;
}

/** The parts in stock, beside the price (FactoryEstimate.parts_in_stock). */
export interface PartsInStock {
  amount: number;
  currency: string;
  /** BOM lines priced in `amount`. */
  lines_priced: number;
  /** BOM lines that keep the parts out of the price, and their part numbers (or value and footprint). */
  lines_blocking: number;
  blocking: string[];
}

export interface FactoryEstimate {
  grid_id: string;
  factory: string;
  region: string | null;
  currency: string;
  /** False when the factory cannot build the board (capabilities): no price then. */
  can_build: boolean | null;
  cannot_build: string[];
  layout: 'single' | 'panel';
  layout_reason: string;
  lines: EstimateLine[];
  /** Sum of `lines`. Null when the factory cannot build it. */
  total: number | null;
  /** Lines the grid leaves blank and that the board needs: the total does not cover them. */
  missing: MissingLine[];
  /** What the total never covers (VAT; the parts too, unless the factory buys them and a "parts" line is computed). */
  excludes: string[];
  /** Whether every needed line is in the total. */
  complete: boolean;
  delivery_date: string | null;
  delivery_reason: string;
  /**
   * How the shipping time of delivery_date was found when the factory's grid gives none: `published`, a carrier's
   * public page (the date is estimated), or `measured`, AtomX's real shipments on the lane. Absent: the grid's own days,
   * or no date.
   */
  delivery_estimate?: { kind: 'published' | 'measured'; days: number; day_kind: 'business' | 'calendar'; source: string | null; read_at: string | null; shipments: number | null } | null;
  frame: { in_frame: boolean; items: FrameItemResult[]; conditions: string[] };
  /**
   * guaranteed: frame accepted in writing by the factory, board inside it, every line known, the control board
   * within the tolerance, and every part in stock beyond the quantity needed at an authorized source (checked when the
   * price is computed); to_confirm: the factory's formula is checked but this board is outside its frame, a line is
   * missing or a part's stock is not confirmed, so the factory confirms within 24 hours; estimate: the formula's
   * price, that nobody holds yet (no frame accepted in writing, no control board, or a control gap above the tolerance).
   */
  mode: 'guaranteed' | 'to_confirm' | 'estimate';
  mode_text: string;
  valid_until: string | null;
  /** The formula against the factory's real price on a board it did not see. Null: no control board yet. */
  control: ControlResult | null;
  /** Computed from the control board and the delivered orders (core factory-status.ts). */
  proven_status: ProvenStatus;
  /** The same, with what it rests on. */
  proven: ProvenRecord;
  /** Shipping and duties to the delivery country, both estimates. */
  delivered: DeliveredCosts;
  /** Changes that would make the price firm, lower or sooner (use_stocked_part, quantity_break); empty when none applies. */
  suggested_changes: SuggestedChange[];
  /**
   * Beside the price, never in it nor in a firm quote: the parts in stock at an authorized source with a price in the
   * factory's currency, while other lines keep the "parts" line out of the price; with the lines that block it. Null or
   * absent: the parts are in the price, the factory does not buy them, they were not checked, or no line is priced.
   */
  parts_in_stock?: PartsInStock | null;
  grid_date: string;
  grid_source: string;
}

/**
 * The stock of one BOM line, checked live at the manufacturer's authorized distributors when the price is computed.
 * Internal use of their data: only yes, no or unknown is given, never a quantity, a distributor's price or its name.
 */
export interface PartsStockLine {
  /** The part number of the line; null when the line has none (then its stock cannot be checked). */
  mpn: string | null;
  /** The part number, or the value and footprint of a line without one. */
  line: string;
  /** Quantity per board × number of boards. The factory's attrition is not known, so not added. */
  needed: number;
  in_stock: boolean | null;
  /**
   * Why the stock is not confirmed at an authorized source, e.g. "stock not confirmed at an authorized source". Null
   * when it is. A line in stock only through a third-party marketplace seller is in stock, with a reason.
   */
  reason: string | null;
}

export interface PartsStockCheck {
  /** ISO date-time of the check. */
  checked_at: string;
  /** Every line to buy is in stock at one authorized source at least: a condition of a guaranteed price. */
  all_in_stock: boolean;
  lines: PartsStockLine[];
}

/**
 * A quote of the AtomX specification (section 4; schema open/specs/schemas/quote.schema.json), recorded by quote so
 * that order can name it. What the specification does not have goes in `_meta`.
 */
/** A price that leaves something out (specification, section 4, One price): its amount, what it covers, what it leaves out. */
export interface PartialTotal extends Money {
  covers: string[];
  excludes: string[];
}

export interface SpecQuote {
  id: string;
  design_fingerprint: string;
  quantity: number;
  delivery_country: string;
  channel: 'factory_link' | 'network';
  /** The factory, when it agreed in writing to be named; null otherwise (its region only). */
  factory_id: string | null;
  region: 'europe' | 'asia' | 'north_america' | null;
  status: 'guaranteed' | 'to_confirm' | 'estimate';
  /** The whole price, only when every category it counts is known; null otherwise, and partial_total gives the price. */
  total: Money | null;
  /**
   * While `total` is null: the one price there is, the sum of what is known (the factory's known lines, AtomX's margin
   * on them on the network, shipping and duties included in the price), with what it covers and what it leaves out.
   * Null when `total` is known. Never a total: an order in the sandbox may take it, a live order needs `total`.
   */
  partial_total: PartialTotal | null;
  breakdown: {
    boards: Money | null;
    parts: Money | null;
    assembly: Money | null;
    stencil: Money | null;
    shipping: Money | null;
    duties: { mode: 'included' | 'receiver_pays'; amount: Money | null; tariff_code: string | null; sources: string[] };
  };
  host_margin: Money | null;
  delivery_date: string | null;
  created_at: string;
  valid_until: string;
  answer_by: string | null;
  superseded_by: string | null;
  drivers: string[];
  suggested_changes: SuggestedChange[];
  outside_frame: string[];
  factory_snapshot: { proven_status: ProvenRecord } | null;
  unknown: UnknownField[];
  spec_version: string;
  _meta: {
    /** The whole path stops before payment. */
    sandbox: true;
    /** The factory's name when it may be shown, else "Pilot factory" or "Factory in <region>". */
    factory_label: string;
    /** The fields that are estimates whatever the firmness: shipping and duties. */
    estimates: string[];
    /** Kept for atomx-mcp 0.4.0: `total`, else `partial_total` as { amount, currency }. Read total and partial_total. */
    orderable_total: Money | null;
    mode_text: string;
    /** delivery_date's shipping time when the grid gives none (FactoryEstimate.delivery_estimate). */
    delivery_estimate?: FactoryEstimate['delivery_estimate'];
  };
}

export interface EstimateResult {
  status: 'estimated' | 'estimate_unavailable';
  estimates: FactoryEstimate[];
  reason: string;
  /** The stock of the parts, checked once for every factory; null when not checked (no BOM line sent, or no estimate). */
  parts_check?: PartsStockCheck | null;
}

export interface EstimateAnswer extends EstimateResult {
  price: number | null;
  currency: string | null;
  firm_quote: string;
  /** The tool to call next: quote again, with request_firm: true, for a firm price. */
  next_tool: 'quote';
  /** The quotes recorded by quote, one per factory that can build the board: their id is what order takes. Empty when
   * nothing was recorded (the price shown on a page). */
  quotes?: SpecQuote[];
  /** factory_link: asked on a factory's own link (`factory`), this factory only, its price with no AtomX margin;
   * network: every connected factory, AtomX's margin in the quotes' total (specification, section 2.4). */
  channel?: 'factory_link' | 'network';
  /** The public id of the factory link, on factory_link; null on the network. */
  factory_link?: string | null;
}

// ---------- Firm quote (POST /api/v1/quotes) ----------

export interface FirmQuoteFields {
  check_id?: string | null;
  github_url?: string | null;
  archive_url?: string | null;
  /** Label of a project sent as a file (the local server's folder name, never its path). */
  project_label?: string | null;
  quantity: number;
  assembly?: Assembly;
  delivery_country: string;
  delivery_region?: string | null;
  target_delivery_date?: string | null;
  contact_email?: string | null;
  contact_name: string;
  company?: string | null;
  notes?: string | null;
  answers?: Record<string, string>;
  consent_files_to_factories: boolean;
  /** The public id of a factory's quote link: the request goes to this factory only, on factory_link (its price with
   * no AtomX margin). Absent: the network. */
  factory?: string | null;
  /** Sandbox only (an atx_test_ key): the sandbox factory asks the client a fixed demonstration question before it
   * quotes, so that the answer through quote can be tried. Refused outside the sandbox. */
  sandbox_factory_question?: boolean;
}

/** The longest answer to a factory's question, in characters: the same on the request's page and through quote. */
export const MAX_FACTORY_ANSWER_CHARS = 4000;

/**
 * quote, answering the factory's question on a firm quote request (POST /api/v1/quotes with these fields, or the MCP
 * tool quote): the answer is passed on to the factory as written, as on the request's page. Only the requester can
 * answer: with the API key the request was made with, or, for a request made without a key, whoever holds its id.
 */
export interface FactoryAnswerFields {
  quote_request_id: string;
  /** The answer, as the factory reads it (MAX_FACTORY_ANSWER_CHARS at most). */
  factory_question_answer?: string | null;
  /** Send factory_question.proposed_answer as it is, instead of a written answer. */
  use_proposed_answer?: boolean;
}

/** What quote answers once the factory's question is answered. */
export interface FactoryAnswerResult {
  quote_request_id: string;
  /** The request's status after the answer: waiting_factory (the factory has 24 hours again), or quoted in the
   * sandbox, where the sandbox factory confirms at once. */
  status: string;
  factory_question: FactoryQuestion;
  /** By when the factory answers again (24 calendar hours from the answer); null once quoted. */
  response_target: string | null;
  /** The firm quote, once quoted (in the sandbox, at once, marked sandbox); null until then. */
  quote: FirmQuote | null;
  message: string;
  next_tool: 'track';
}

/** Whether a body of POST /api/v1/quotes (or the tool quote) answers a factory's question rather than asking a price. */
export function isFactoryAnswer(b: unknown): boolean {
  const o = (b ?? {}) as Record<string, unknown>;
  return typeof o === 'object' && ('quote_request_id' in o || 'factory_question_answer' in o || 'use_proposed_answer' in o);
}

export interface FirmQuoteAnswer {
  quote_request_id: string;
  /** waiting_factory: sent to a factory, which answers by response_target; received: the project is still being read,
   * sent once read; factory_inbox_off: no e-mail service, no factory asked; no_factory: no connected factory can build
   * it; declined: refused (sanctions lists); quoted: the firm quote is there (in the sandbox at once, see quote);
   * expired, sandbox: statuses track can show later, or for a request recorded by an earlier version. */
  status: FirmRequestStatus;
  delivery_status: 'open' | 'on_request';
  /** ISO date-time by which the factory asked answers (24 calendar hours); null when nothing is promised. */
  response_target: string | null;
  /** Region of the factory asked (its name stays with AtomX); null when none is. */
  factory_region: string | null;
  /** Why no factory is asked, or why the request is refused. */
  reason: string | null;
  terms: string;
  consent_recorded: string;
  project: string;
  web_url: string | null;
  bringup_plan_url: string | null;
  /** The firm quote once quoted (in the sandbox: at once, marked sandbox); null until then. */
  quote: FirmQuote | null;
  message: string;
  /** The tool to call next: track, with quote_request_id. */
  next_tool: 'track';
  /** factory_link: sent to the factory of the link only, its price with no AtomX margin; network otherwise. */
  channel?: 'factory_link' | 'network';
}

/** The firm quote computed from the factory's answer (core firm-quote.ts): one total for the client. */
export interface FirmQuote {
  price: number | null;
  currency: string | null;
  price_includes: string | null;
  delivery_date: string | null;
  valid_until: string | null;
  factory_region: string | null;
  note: string | null;
  /** Present, and true, on a firm quote of the sandbox: computed as if the factory had accepted, held by nobody. */
  sandbox?: true;
}

export function firmQuoteOf(row: RequestRow | undefined): FirmQuote | null {
  if (!row || row.kind !== 'quote') return null;
  const r = row.response ?? {};
  const pick = <T>(k: string) => (r[k] === undefined ? null : (r[k] as T));
  return {
    price: pick<number>('price'),
    currency: pick<string>('currency'),
    price_includes: pick<string>('price_includes'),
    delivery_date: pick<string>('delivery_date'),
    valid_until: pick<string>('valid_until'),
    factory_region: pick<string>('factory_region'),
    note: pick<string>('note'),
    ...(r.sandbox === true ? { sandbox: true as const } : {}),
  };
}

// ---------- Order (POST /api/v1/orders) ----------

/** The consent the user approves on the order's link, recorded word for word with the approval. */
export const ORDER_CONSENT_TEXT_EN = 'I approve this order for the total shown, and I agree that the files of the project (fabrication files, bill of materials, placement) are sent to the factory that makes it, for this order only. I know that no factory has signed a confidentiality agreement yet.';

/** order (specification, section 5): a quote, the total the caller saw, a key of its own, the contact, the consent. */
export interface OrderFields {
  /** The id of a quote recorded by quote (AQ-…), or of a firm quote request once quoted. */
  quote_id: string;
  expected_total: Money;
  /** Chosen by the caller, 8 to 200 characters: a second call with the same key returns the first order. */
  idempotency_key: string;
  contact_name: string;
  contact_email?: string | null;
  company?: string | null;
  shipping_country: string;
  shipping_region?: string | null;
  purchase_order_ref?: string | null;
  /** True only if the user agreed that the files go to the factory once they approve; the text is shown on the link. */
  consent_files_to_factory: boolean;
  notes?: string | null;
}

/** An order of the specification (section 5; schema open/specs/schemas/order.schema.json). */
export interface SpecOrder {
  id: string;
  quote_id: string;
  channel: 'factory_link' | 'network';
  expected_total: Money;
  idempotency_key: string;
  status: 'awaiting_approval' | 'approved' | 'paid' | 'accepted_by_factory' | 'in_production' | 'shipped' | 'delivered' | 'cancelled' | 'refused';
  approval: { by: string | null; at: string | null; method: 'link' | 'purchase_order' | null };
  /** The one link of the order; given while the order waits for approval. */
  approval_url: string | null;
  consent_files_to_factory: string | null;
  purchase_order_ref: string | null;
  /** The steps the factory reported, as track shows them (orderTrackingOf): no message reference, no journal id. */
  steps: OrderStepView[];
  promised_delivery_date: string | null;
  actual_delivery_date: string | null;
  /** The carrier and tracking number the factory gave when it shipped; null before. */
  tracking?: { carrier: string | null; number: string } | null;
  /** actual_delivery_date minus promised_delivery_date, in calendar days (positive: late); null until delivered, or
   * without a promised date (listed in unknown). */
  delivery_gap_days?: number | null;
  unknown: UnknownField[];
  spec_version: string;
  _meta: {
    /** True for an order made with a sandbox key (atx_test_): stored apart, sent to no real factory. */
    sandbox: boolean;
    /** True once the order went to its factory (in the sandbox: the simulated factory). */
    executed: boolean;
    /** True while the order is paid and not refunded (in the sandbox or in Stripe's test mode: no money moved). */
    charged: boolean;
    factory_label: string | null;
    /** The firmness of the quote: guaranteed, to_confirm, estimate; simulated for a firm quote of the sandbox, which no factory holds. */
    quote_status: string | null;
    /** Who the order waits for now: the user (approval), payment (approved, paid on the same link when the host
     * opened payment), the factory (paid; or approved in the sandbox without payment: no factory receives it),
     * delivery (shipped: the client confirms receipt); null once delivered or closed. */
    waiting_for: 'user' | 'factory' | 'payment' | 'delivery' | null;
    /** The payment, when one was opened: test is true in the sandbox and in Stripe's test mode (no money). */
    payment?: { status: 'open' | 'paid' | 'refunded' | 'refund_failed'; method: 'stripe' | 'simulated' | 'factory'; test: boolean; paid_at: string | null; refunded_at: string | null } | null;
    /** factory: the factory mode (ordered on the factory's own link): the factory sells, invoices and is paid directly;
     * AtomX takes nothing. Absent: sold as before. */
    sale?: 'factory';
    /** How the promised date's shipping time was found when the grid gave none (FactoryEstimate.delivery_estimate). */
    delivery_estimate?: FactoryEstimate['delivery_estimate'];
    /** The factory mode: the factory's invoice, once sent (the client pays the factory directly). */
    invoice?: { amount: number; currency: string; parts: number | null; payment_url: string | null; has_file: boolean; terms: string | null; at: string } | null;
    /** True when the steps after payment are played by the sandbox's simulated factory: nothing is made. */
    simulated?: boolean;
    /** Sandbox only: the page of the simulated factory, to see the order from its side. */
    factory_page_url?: string | null;
  };
}

export interface OrderAnswer {
  order: SpecOrder;
  /** The link the user opens to approve: the agent cannot approve. */
  approval_url: string | null;
  /** True when this idempotency key already had an order: that first order is returned, nothing new is recorded. */
  replayed: boolean;
  /** True in the sandbox (an atx_test_ key). Nothing is paid in either mode: payment is not open yet. */
  sandbox: boolean;
  executed: false;
  charged: false;
  message: string;
}

/** The inputs of the deprecated alias place_order (0.3), kept until 0.5.0. */
export interface LegacyOrderFields {
  quote_request_id: string;
  quantity?: number;
  purchase_order_ref?: string;
  shipping_country: string;
  shipping_region?: string;
  contact_name: string;
  notes?: string;
}

/**
 * The answer of the deprecated alias place_order (0.3), kept until 0.5.0. It takes the same path as order: a quote request without a price is refused (quote_not_firm), and the order waits for the user's approval on
 * approval_url, like any order (never for AtomX).
 */
export interface LegacyOrderAnswer {
  order_intent_id: string;
  status: 'awaiting_approval' | 'refused';
  approval_url: string | null;
  executed: false;
  charged: false;
  quote_status: string;
  quote: FirmQuote | null;
  delivery_status: 'open' | 'on_request';
  message: string;
}

// ---------- Status (GET /api/v1/requests/<id>) ----------

export const STATUS_MEANING_EN: Record<string, string> = {
  queued: 'Waiting for a free KiCad reader: one reading at a time for the whole service. Call track with this id in a minute.',
  analyzing: 'AtomX is reading the project.',
  checked: 'Automatic check done; nothing requested yet.',
  failed: 'The project could not be read; see the history.',
  received: 'Quote request recorded; being sent to a factory that can build the board.',
  waiting_factory: 'A factory has the request and answers by response_target (24 hours); without an answer it goes to the next factory, or expires. If factory_question has no answer, the factory waits for the user (no firm price before it): show it to the user, then answer it with quote (quote_request_id and factory_question_answer, or use_proposed_answer: true), or on the request page (web_url).',
  factory_inbox_off: 'Quote request recorded, but no factory can be asked: the service has no e-mail set up yet. No date is promised.',
  quoted: 'Firm price and date available in "quote", computed from the factory\'s answer; valid until quote.valid_until. Call order with this id as quote_id and quote.price as expected_total; nothing is charged or made without the user\'s approval.',
  no_factory: 'No connected factory can take this board yet; see the note for the reason. No date is promised.',
  declined: 'The request is refused; see the note. A typing error can be corrected in a new request.',
  expired: 'No factory answered in time and none is left, or the firm quote is past its validity: request a new quote.',
  sandbox: 'Sandbox request (atx_test_ key) recorded by an earlier version of the service: stored apart, no factory was asked, nothing was sent or charged. A sandbox request made now is quoted at once.',
  to_verify: 'Request recorded by an earlier version of the service (see created_at), kept as it was; no status is set to this one any more.',
  in_review: 'Request recorded by an earlier version of the service (see created_at), kept as it was; no status is set to this one any more.',
  guaranteed: 'Quote held until valid_until, inside the frame the factory accepted in writing. order takes its id.',
  to_confirm: 'Quote of the factory\'s checked formula, outside its frame: the factory confirms it within 24 hours.',
  estimate: 'Estimate of the formula, held by nobody. Only in the sandbox (atx_test_ key) can order take its id, to try the approval link; outside it, order refuses it (quote_not_firm).',
  awaiting_approval: 'Order recorded, waiting for the user\'s approval on its link (approval_url); the agent cannot approve it. Nothing is charged or made.',
  approved: 'The user approved the order on its link. Payment is not open yet: the order waits for it, and nothing is sent to the factory before. Nothing is charged.',
  paid: 'The order is paid.',
  accepted_by_factory: 'The factory accepted the order.',
  in_production: 'The board is being made.',
  shipped: 'The board has shipped.',
  delivered: 'The board was delivered.',
  cancelled: 'The order was cancelled.',
  refused: 'The order is refused; see the history for the reason.',
  [LEGACY_AWAITING_STATUS]: 'The 0.3 name of awaiting_approval, given by earlier versions of the service only: the order waits for the user\'s approval on its link, never for AtomX.',
  confirmed: 'Order recorded by an earlier version of the service (see created_at), kept as it was.',
};

/** What a status means for this request: the sandbox has its own words for a quoted request and an approved order. */
export function statusMeaningOf(row: RequestRow): string {
  if (needsConsentRenewal(row)) return CONSENT_RENEWAL_EN;
  if (row.kind === 'quote' && row.status === 'quoted' && row.response?.sandbox === true) return SANDBOX_MEANING_EN.quoted;
  // On a factory's own link, the factory sells and is paid directly (core payments.ts factorySells): its own words.
  if (row.kind === 'order' && row.payload.sale === 'factory' && row.status in FACTORY_SALE_MEANING_EN) {
    const key = row.status === 'approved' && row.payload.invoice != null ? 'invoiced' : (row.status as keyof typeof FACTORY_SALE_MEANING_EN);
    return row.payload.sandbox === true ? `Sandbox, played by a simulated factory: ${FACTORY_SALE_MEANING_EN[key]} No money moved and nothing is made.` : FACTORY_SALE_MEANING_EN[key];
  }
  // Payment opened by the host (ATOMX_PAYMENTS, core payments.ts): the approved order is paid on the same link.
  if (row.kind === 'order' && row.status === 'approved' && row.payload.payment_open === true) return PAYMENT_MEANING_EN.approved;
  if (row.kind === 'order' && row.status === 'awaiting_approval' && row.payload.sandbox === true && row.payload.quote_status === 'guaranteed') return `${STATUS_MEANING_EN.awaiting_approval} ${SIMULATED_PRICE_EN}`;
  if (row.kind === 'order' && row.status === 'approved' && row.payload.sandbox === true) return SANDBOX_MEANING_EN.approved;
  if (row.kind === 'order' && row.payload.simulated === true && row.status in PAYMENT_MEANING_EN) return `Sandbox, simulated: ${PAYMENT_MEANING_EN[row.status as keyof typeof PAYMENT_MEANING_EN]} No money moved and nothing is made.`;
  if (row.kind === 'order' && row.status in PAYMENT_MEANING_EN && row.payload.payment != null) return PAYMENT_MEANING_EN[row.status as keyof typeof PAYMENT_MEANING_EN];
  return STATUS_MEANING_EN[row.status] ?? '';
}

/** The meanings once the host opened payment (core order-loop.ts). */
export const PAYMENT_MEANING_EN = {
  approved: 'The user approved the order on its link; they pay it there, in full (the total approved). Nothing goes to the factory before payment.',
  paid: 'Paid in full. The purchase order went to the factory, which accepts or declines within 24 hours; a decline, or no answer, refunds the user in full.',
  accepted_by_factory: 'The factory accepted the paid order. Steps follow in steps[] as it reports them.',
  in_production: 'The factory reports the boards in production.',
  shipped: 'The factory shipped the boards: tracking holds the carrier and the number. The user confirms receipt on the order\'s link.',
  delivered: 'Delivered: actual_delivery_date is the date of receipt, delivery_gap_days its gap with the promised date.',
  refused: 'The order is closed: see the history for the reason (sanctions lists, or the factory declined it). A paid order was refunded in full.',
  cancelled: 'The order is cancelled: see the history (the factory did not answer within 24 hours, or none could be reached). A paid order was refunded in full.',
} as const;

/** The meanings when the factory sells, on its own link: it invoices and is paid directly; the host takes and refunds nothing. */
export const FACTORY_SALE_MEANING_EN = {
  approved: 'The user approved the order on its link. It goes to the factory, which sells it: the factory accepts it and sends its invoice there.',
  invoiced: 'The factory accepted the order and sent its invoice: the user pays the factory directly, from the order\'s link.',
  paid: 'The factory confirmed the payment, made to it directly. Steps follow in steps[] as it reports them.',
  accepted_by_factory: 'The factory accepted the order. Steps follow in steps[] as it reports them.',
  in_production: 'The factory reports the boards in production.',
  shipped: 'The factory shipped the boards: tracking holds the carrier and the number. The user confirms receipt on the order\'s link.',
  delivered: 'Delivered: actual_delivery_date is the date of receipt, delivery_gap_days its gap with the promised date.',
  refused: 'The order is closed: see the history for the reason (sanctions lists, or the factory declined it). AtomX took no money, so it refunds none.',
  cancelled: 'The order is cancelled: see the history for the reason. AtomX took no money, so it refunds none.',
} as const;

/** A firm quote of the sandbox, wherever its order shows it. */
export const SIMULATED_PRICE_EN = 'Sandbox: this firm price is simulated, no factory holds it.';

/** The sandbox's meanings (atx_test_ key): the whole path runs, nothing is sent to a factory, nothing is paid. */
export const SANDBOX_MEANING_EN = {
  quoted: 'Sandbox: quoted at once, as if the factory had accepted (see quote.note); no factory was asked and nobody holds this price. Call order with this id as quote_id and quote.price as expected_total to try the approval link.',
  approved: 'Sandbox: approved by the user on its link; payment is skipped, and the order now waits for the factory to accept it. No factory receives a sandbox order: it stays here, and nothing is made or charged.',
} as const;

export const STATUS_MEANING_FR: Record<string, string> = {
  queued: 'En attente d’un lecteur KiCad libre (une lecture à la fois pour tout le service).',
  analyzing: 'Lecture du projet en cours.',
  checked: 'Projet lu ; aucun devis demandé.',
  failed: 'Le projet n’a pas pu être lu.',
  received: 'Demande enregistrée : elle part vers une usine qui sait faire la carte.',
  waiting_factory: 'Une usine a la demande et répond sous 24 heures ; sans réponse, la demande passe à l’usine suivante, ou elle expire.',
  factory_inbox_off: 'Demande enregistrée, mais aucune usine ne peut être interrogée : le service n’a pas encore d’envoi d’e-mails. Aucune date n’est promise.',
  quoted: 'Prix et date fermes, calculés à partir de la réponse de l’usine.',
  no_factory: 'Aucune usine branchée ne sait faire cette carte pour l’instant (voir la raison). Aucune date n’est promise.',
  declined: 'Demande refusée (voir la raison). Une faute de frappe se corrige dans une nouvelle demande.',
  expired: 'Aucune usine n’a répondu à temps et il n’en reste pas, ou le devis ferme n’est plus valable : demandez-en un nouveau.',
  sandbox: 'Demande du bac à sable (clé atx_test_) : rangée à part, aucune usine interrogée, rien n’est envoyé ni payé.',
  to_verify: 'Demande enregistrée par une version antérieure du service (voir created_at), gardée telle quelle.',
  in_review: 'Demande enregistrée par une version antérieure du service (voir created_at), gardée telle quelle.',
  guaranteed: 'Prix garanti jusqu’à la fin de sa validité.',
  to_confirm: 'Prix de la formule, ferme quand l’usine le confirme sous 24 heures.',
  estimate: 'Estimation de la formule : personne ne tient encore ce prix.',
  awaiting_approval: 'Commande enregistrée, en attente de votre approbation sur son lien. Rien n’est payé ni lancé.',
  approved: 'Commande approuvée. Bac à sable : rien n’est payé ni fabriqué.',
  paid: 'Commande payée.',
  accepted_by_factory: 'Commande acceptée par l’usine.',
  in_production: 'Cartes en fabrication.',
  shipped: 'Cartes expédiées.',
  delivered: 'Cartes livrées.',
  cancelled: 'Commande annulée.',
  refused: 'Commande refusée (voir la raison).',
  [LEGACY_AWAITING_STATUS]: 'Intention de commande enregistrée : rien n’est payé ni lancé sans votre accord.',
  confirmed: 'Commande enregistrée par une version antérieure du service (voir created_at), gardée telle quelle.',
};

export interface StatusAnswer {
  id: string;
  kind: 'check' | 'quote' | 'order';
  status: string;
  status_meaning: string;
  created_at: string;
  updated_at: string;
  parent_id: string | null;
  web_url: string | null;
  quote: FirmQuote | null;
  /** For a quote request waiting for a factory: ISO date-time by which it answers (24 calendar hours). */
  response_target: string | null;
  terms: string | null;
  /** A question of the factory for the client, passed on as it is, without the factory's name; null when none. */
  factory_question: FactoryQuestion | null;
  check: { bom_by_status: { bad: number; warn: number; ok: number; none: number } | null; questions: number; blocking_questions: number; error: string | null } | null;
  /** For an order: the order of the specification, with its steps, its promised date and, while it waits for the
   * user's approval, its link. Null for a check or a quote. */
  order?: SpecOrder | null;
  linked: { id: string; kind: string; status: string }[];
  history: { at: string; status: string; note: string | null; actor: string }[];
  /** For an order: the steps of the build the factory reported (specs/schemas/order.schema.json, $defs.step), oldest first; null otherwise. */
  steps: OrderStepView[] | null;
  /** For an order: the delivery date the factory last announced, with where it was read; null when none. Never the promised date. */
  expected_delivery: { date: string; announced_at: string; source: { kind: 'email' } } | null;
  /** For an order: a delay the factory announced; its date is null when the factory gave none. */
  delay: { announced_at: string; date: string | null; label: string; source: { kind: 'email' } } | null;
}

/** A step of the build as track shows it. `source`: where it was read (a factory's e-mail, by the tracking agent) and
 * where its date comes from (written in the message, or the message's own date). */
export interface OrderStepView {
  step: string;
  at: string;
  reported_by: 'factory' | 'host' | 'carrier';
  note: string | null;
  photos: string[];
  source: { kind: 'email'; at_from: 'message_text' | 'message_date' } | null;
}

type Rec = Record<string, unknown>;
const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);

/** The order's tracking fields, read from its payload (written by the tracking agent, core agents/tracking-agent.ts).
 * The reference of the message and the journal's id stay with AtomX. */
export function orderTrackingOf(row: RequestRow): Pick<StatusAnswer, 'steps' | 'expected_delivery' | 'delay'> {
  if (row.kind !== 'order') return { steps: null, expected_delivery: null, delay: null };
  const p = row.payload as Rec;
  const steps = (Array.isArray(p.steps) ? (p.steps as Rec[]) : [])
    .filter((s) => typeof s.step === 'string' && typeof s.at === 'string')
    .map((s): OrderStepView => {
      const src = s.source as Rec | undefined;
      return {
        step: s.step as string,
        at: s.at as string,
        reported_by: s.reported_by === 'host' || s.reported_by === 'carrier' ? s.reported_by : 'factory',
        note: str(s.note),
        photos: Array.isArray(s.photos) ? s.photos.filter((x): x is string => typeof x === 'string') : [],
        source: src?.kind === 'email' ? { kind: 'email', at_from: src.at_from === 'message_text' ? 'message_text' : 'message_date' } : null,
      };
    });
  const e = p.expected_delivery as Rec | null | undefined;
  const d = p.delay as Rec | null | undefined;
  return {
    steps,
    expected_delivery: e && str(e.date) && str(e.announced_at) ? { date: e.date as string, announced_at: e.announced_at as string, source: { kind: 'email' } } : null,
    delay: d && str(d.announced_at) ? { announced_at: d.announced_at as string, date: str(d.date), label: str(d.label) ?? 'delay announced', source: { kind: 'email' } } : null,
  };
}

/** Actor of the events that name a factory (routing, dossier): never shown to the client. */
export const FACTORY_ROUTING_ACTOR = 'routage-usine';

/**
 * The events of a request a client may see (track, GET /api/v1/requests/{id}, the request's page, an order's refusal):
 * without those a factory wrote (actor usine:<name>) or that name a factory (FACTORY_ROUTING_ACTOR, a dossier). The
 * notes written for the client name no factory (routing.ts, factory.ts); the dossier notes of earlier versions did.
 */
export function clientEvents<T extends { actor: string; note: string | null }>(events: T[]): T[] {
  return events.filter((e) => !e.actor.startsWith('usine:') && e.actor !== FACTORY_ROUTING_ACTOR && !/^(Dossier (préparé pour|de) l’usine|Dossier prepared for the factory)/.test(e.note ?? ''));
}

/** What a factory's question for the client is about (read by the factory agent; empty for a question typed on the
 * factory's page): a closed list. */
export const CLIENT_QUESTION_TOPICS = ['finish', 'part_substitution', 'files', 'design', 'quantity', 'date', 'other'] as const;
export type ClientQuestionTopic = (typeof CLIENT_QUESTION_TOPICS)[number];

/**
 * A question a factory asked about a quote request, shown to the client without review (core factory.ts, and the
 * factory agent for a question read in its e-mail). While `answer` is null, the factory waits for it: no firm price.
 */
export interface FactoryQuestion {
  asked_at: string;
  /** The factory's own words, without its name. */
  text: string;
  /** What it is about; empty when not read (a question typed on the factory's page). */
  topics: ClientQuestionTopic[];
  /** An answer proposed by AtomX's code from the request's own facts (the finish written in the board file, the
   * quantity, the wanted date), for the client to send or not; null when the request does not hold the answer. */
  proposed_answer: string | null;
  answer: string | null;
  answered_at: string | null;
}

export function factoryQuestionOf(row: RequestRow): FactoryQuestion | null {
  const q = row.payload.factory_question as Partial<FactoryQuestion> | undefined;
  if (!q || typeof q.text !== 'string') return null;
  const topics = Array.isArray(q.topics) ? q.topics.filter((t): t is ClientQuestionTopic => (CLIENT_QUESTION_TOPICS as readonly string[]).includes(t)) : [];
  return { asked_at: q.asked_at as string, text: q.text, topics, proposed_answer: typeof q.proposed_answer === 'string' ? q.proposed_answer : null, answer: q.answer ?? null, answered_at: q.answered_at ?? null };
}

/**
 * The status of a request, without the full check result (the MCP server adds it for its own checks). `orderOf`: how
 * the service reads an order of the specification (its link is computed there); without it, `order` is null.
 */
export async function statusOf(store: Store, row: RequestRow, publicUrl?: string | null, orderOf?: ((row: RequestRow) => Promise<SpecOrder | null>) | null): Promise<StatusAnswer> {
  const parent = row.parent_id ? await store.get(row.parent_id) : null;
  const linked = [...(parent ? [parent] : []), ...(await store.children(row.id))].map((r) => ({ id: r.id, kind: r.kind, status: r.status }));
  const cp = row.kind === 'check' ? (row.payload as unknown as CheckPayload) : null;
  // Factory names and their answers stay with AtomX: the events written by a factory or by the routing to a named
  // factory are left out; the client sees the neutral steps (sent to a factory of a region, quoted, expired).
  const history = clientEvents(await store.events(row.id));
  return {
    id: row.id,
    kind: row.kind,
    status: row.status,
    status_meaning: statusMeaningOf(row),
    created_at: row.created_at,
    updated_at: row.updated_at,
    parent_id: row.parent_id,
    web_url: webUrl(publicUrl, row),
    quote: row.kind === 'quote' ? (row.payload.type === 'priced' ? null : firmQuoteOf(row)) : row.kind === 'order' && parent?.payload.type !== 'priced' ? firmQuoteOf(parent ?? undefined) : null,
    order: row.kind === 'order' && orderOf ? await orderOf(row) : null,
    response_target: row.kind === 'quote' && row.status === 'waiting_factory' && typeof row.payload.response_target === 'string' ? row.payload.response_target : null,
    terms: row.kind === 'quote' ? QUOTE_TERMS_EN : null,
    factory_question: row.kind === 'quote' ? factoryQuestionOf(row) : null,
    check: cp
      ? {
          bom_by_status: cp.analysis?.bom?.summary.by_status ?? null,
          questions: cp.analysis?.questions.length ?? 0,
          blocking_questions: cp.analysis?.questions.filter((q) => q.blocking).length ?? 0,
          error: cp.error ?? null,
        }
      : null,
    linked,
    history,
    ...orderTrackingOf(row),
  };
}
