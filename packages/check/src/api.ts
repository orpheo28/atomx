// The contract between the local MCP server (`npx atomx-mcp`) and the AtomX service (/api/v1): the shapes of what
// goes and comes back, the status of a request and the links to the service's pages. Open, so anyone can read what
// the local server sends and receives. How the service computes a price or records a request is not here.
import type { RequestRow, Store } from './store/types.ts';
import type { CheckPayload } from './analysis/service.ts';
import { QUOTE_TERMS_EN, responseDeadline } from './terms.ts';

/** An error to give back as it is (English, for the agent), with the HTTP status the API answers with. */
export class ServiceInputError extends Error {
  readonly status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

/** The page of a request on the AtomX site, when its address is known. */
export function webUrl(base: string | null | undefined, row: Pick<RequestRow, 'id' | 'kind'>): string | null {
  if (!base) return null;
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
  /** How it was computed, e.g. "0.02 × 412 joints × 10 boards". */
  computation: string;
  /** Where the number comes from: the factory's grid row. */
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
  /** What the total never covers (parts, VAT). */
  excludes: string[];
  /** Whether every needed line is in the total (parts aside). */
  complete: boolean;
  delivery_date: string | null;
  delivery_reason: string;
  frame: { in_frame: boolean; items: FrameItemResult[]; conditions: string[] };
  /** guaranteed: inside the factory's firm frame and complete; firm_quote_24h otherwise. */
  mode: 'guaranteed' | 'firm_quote_24h';
  mode_text: string;
  valid_until: string | null;
  grid_date: string;
  grid_source: string;
}

export interface EstimateResult {
  status: 'estimated' | 'estimate_unavailable';
  estimates: FactoryEstimate[];
  reason: string;
}

export interface EstimateAnswer extends EstimateResult {
  price: number | null;
  currency: string | null;
  firm_quote: string;
  next_tool: 'request_firm_quote';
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
}

export interface FirmQuoteAnswer {
  quote_request_id: string;
  status: 'received' | 'to_verify';
  delivery_status: 'open' | 'on_request';
  response_target: string;
  terms: string;
  consent_recorded: string;
  project: string;
  web_url: string | null;
  bringup_plan_url: string | null;
  message: string;
  next_tool: 'order_status';
}

/** The firm quote typed by AtomX, as stored in the response of a quote request. */
export interface FirmQuote {
  price: number | null;
  currency: string | null;
  price_includes: string | null;
  delivery_date: string | null;
  valid_until: string | null;
  factory_region: string | null;
  note: string | null;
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
  };
}

// ---------- Order intent (POST /api/v1/orders) ----------

export interface OrderFields {
  quote_request_id: string;
  quantity?: number;
  purchase_order_ref?: string;
  shipping_country: string;
  shipping_region?: string;
  contact_name: string;
  notes?: string;
}

export interface OrderAnswer {
  order_intent_id: string;
  status: 'pending_atomx_confirmation';
  executed: false;
  charged: false;
  quote_status: string;
  quote: FirmQuote | null;
  delivery_status: 'open' | 'on_request';
  message: string;
}

// ---------- Status (GET /api/v1/requests/<id>) ----------

export const STATUS_MEANING_EN: Record<string, string> = {
  queued: 'Waiting for a free KiCad reader: one reading at a time for the whole service. Call order_status with this id in a minute.',
  analyzing: 'AtomX is reading the project.',
  checked: 'Automatic check done; nothing requested yet.',
  failed: 'The project could not be read; see the history.',
  to_verify: 'Quote request received; AtomX runs a check before asking factories. A person answers within the stated deadline or contacts you.',
  received: 'Quote request received; a person at AtomX answers with a firm price and date within 24 business hours (Monday to Friday, Paris time, French public holidays excluded).',
  in_review: 'AtomX is reviewing the project and asking factories.',
  quoted: 'Firm price and date available in "quote". Call place_order to ask AtomX to proceed.',
  declined: 'AtomX cannot make this board as requested; see the note.',
  expired: 'The quote is no longer valid; request a new one.',
  pending_atomx_confirmation: 'Order intent recorded. Nothing is charged or produced until AtomX confirms with you.',
  confirmed: 'AtomX confirmed the order.',
  in_production: 'The board is being made.',
  shipped: 'The board has shipped.',
  delivered: 'The board was delivered.',
  cancelled: 'The order was cancelled.',
};

export const STATUS_MEANING_FR: Record<string, string> = {
  queued: 'En attente d’un lecteur KiCad libre (une lecture à la fois pour tout le service).',
  analyzing: 'Lecture du projet en cours.',
  checked: 'Projet lu ; aucun devis demandé.',
  failed: 'Le projet n’a pas pu être lu.',
  to_verify: 'Demande reçue : AtomX fait une vérification avant d’interroger les usines. Une personne vous répond dans le délai annoncé ou vous contacte.',
  received: 'Demande reçue : AtomX relit le projet et répond avec un prix et une date fermes.',
  in_review: 'AtomX relit le projet et interroge les usines.',
  quoted: 'Prix et date fermes disponibles.',
  declined: 'AtomX ne peut pas fabriquer cette carte telle que demandée (voir la note).',
  expired: 'Le devis n’est plus valable : demandez-en un nouveau.',
  pending_atomx_confirmation: 'Intention de commande enregistrée : rien n’est payé ni lancé avant la confirmation d’AtomX.',
  confirmed: 'Commande confirmée par AtomX.',
  in_production: 'Cartes en fabrication.',
  shipped: 'Cartes expédiées.',
  delivered: 'Cartes livrées.',
  cancelled: 'Commande annulée.',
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
  response_target: string | null;
  terms: string | null;
  check: { bom_by_status: { bad: number; warn: number; ok: number; none: number } | null; questions: number; blocking_questions: number; error: string | null } | null;
  linked: { id: string; kind: string; status: string }[];
  history: { at: string; status: string; note: string | null; actor: string }[];
}

/** The status of a request, without the full check result (the MCP server adds it for its own checks). */
export async function statusOf(store: Store, row: RequestRow, publicUrl?: string | null): Promise<StatusAnswer> {
  const parent = row.parent_id ? await store.get(row.parent_id) : null;
  const linked = [...(parent ? [parent] : []), ...(await store.children(row.id))].map((r) => ({ id: r.id, kind: r.kind, status: r.status }));
  const cp = row.kind === 'check' ? (row.payload as unknown as CheckPayload) : null;
  // Factory names and their answers stay with AtomX: only the operator's notes about the client are history here.
  const history = (await store.events(row.id)).filter((e) => !e.actor.startsWith('usine:') && !/^Dossier (préparé pour|de) l’usine/.test(e.note ?? ''));
  return {
    id: row.id,
    kind: row.kind,
    status: row.status,
    status_meaning: STATUS_MEANING_EN[row.status] ?? '',
    created_at: row.created_at,
    updated_at: row.updated_at,
    parent_id: row.parent_id,
    web_url: webUrl(publicUrl, row),
    quote: row.kind === 'quote' ? firmQuoteOf(row) : row.kind === 'order' ? firmQuoteOf(parent ?? undefined) : null,
    response_target: row.kind === 'quote' ? String(row.payload.response_target ?? responseDeadline(row.created_at).toISOString()) : null,
    terms: row.kind === 'quote' ? QUOTE_TERMS_EN : null,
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
  };
}
