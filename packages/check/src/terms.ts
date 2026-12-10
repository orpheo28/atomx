// What a quote commits AtomX to (decided by AtomX on 3 Dec. 2026, changed on 8 Dec. 2026: two levels of firmness,
// 3 days of validity, no person in the loop; later on 8 Dec.: no confidentiality agreement is claimed while none is
// signed, and shipping and duties are estimates or unknown). The texts are shown word for word on the quote page (French) and in the
// MCP answers (English): change them only with a new decision.
//
// The price comes from the factory's formula at once. Inside the frame the factory accepted in writing, it is firm at
// once; elsewhere it becomes firm when the factory confirms its price and date, within 24 calendar hours. Without an
// answer, the request goes to the next factory that can build the board, or expires. Nobody at AtomX types a price.

export const TERMS_VERSION = '2026-12-10';

export const QUOTE_TERMS_FR =
  "Le prix de la formule de l'usine s'affiche tout de suite. Dans le cadre que l'usine a accepté par écrit, il est ferme tout de suite ; ailleurs, il devient ferme quand l'usine confirme son prix et sa date, sous 24 heures ; sans réponse, la demande passe à une autre usine qui sait faire la carte, ou elle expire. Le devis ferme dit ce que le prix comprend (carte nue, composants, assemblage, pochoir, livraison, droits de douane) et ce qui n'y est pas ; il est hors TVA et valable 3 jours. Le transport et les droits sont des estimations quand une source existe, et inconnus, avec la raison, sinon ; les droits ne sont compris dans le prix que si le classement douanier est sûr. Vos fichiers ne sont envoyés qu'aux usines retenues pour cette demande, l'une après l'autre, et seulement avec votre accord ; aucune usine n'a encore signé d'engagement de confidentialité.";

export const QUOTE_TERMS_EN =
  "The price from the factory's formula comes at once. Inside the frame the factory accepted in writing, it is firm at once; elsewhere it becomes firm when the factory confirms its price and date, within 24 hours; without an answer, the request goes to another factory that can build the board, or it expires. The firm quote says what the price includes (bare board, parts, assembly, stencil, shipping, duties) and what it leaves out; it excludes VAT and is valid for 3 days. Shipping and duties are estimates when a source exists, and unknown, with the reason, when none does; duties are in the price only when the customs classification is sure. Your files only go to the factories selected for this request, one at a time, each of which is bound by AtomX's terms for factories to use them only for that order, and only with your consent; no factory has signed a confidentiality agreement yet.";

/** The box the client ticks before a quote request (page). */
export const CONSENT_TEXT_FR = "J'accepte que mes fichiers soient envoyés aux usines retenues pour ce devis, l'une après l'autre. Je sais qu'aucune usine n'a encore signé d'engagement de confidentialité.";
/** The same consent, asked by an agent to its user (MCP). */
export const CONSENT_TEXT_EN = 'I agree that my files are sent to the factories selected for this quote, one at a time. I know that no factory has signed a confidentiality agreement yet.';

/** Client files are kept 30 days, then deleted by the AtomX service. Shown on the page. */
export const RETENTION_DAYS = 30;
export const RETENTION_TEXT_FR =
  'Vos fichiers sont gardés 30 jours puis supprimés automatiquement, sauf si une demande de devis ou une commande est en cours sur ce projet.';
export const RETENTION_TEXT_EN = 'Your files are kept 30 days and then deleted automatically, unless a quote request or an order on this project is in progress.';

/** What AtomX keeps from an order, besides the files' rule above (decided 10 Dec. 2026, for the shared price model). */
export const OUTCOME_TEXT_EN =
  "For its estimates, AtomX keeps the outcome of each order (price, promised and actual dates, the factory's questions, reported defects) without the customer's files and without the customer's name, to improve estimates for everyone.";

/** A firm quote is valid 3 calendar days (decided 8 Dec. 2026): the parts are bought at payment, so the window stays short. */
export const QUOTE_VALIDITY_DAYS = 3;
/** Calendar hours a factory has to answer a request before it goes to the next factory (decided 8 Dec. 2026). */
export const FACTORY_RESPONSE_HOURS = 24;

/** The consent recorded with a quote request. */
export interface Consent {
  accepted: true;
  /** ISO date-time of the request. */
  at: string;
  /** The text the client accepted, word for word. */
  text: string;
  lang: 'fr' | 'en';
  terms_version: string;
}

/** Whether a recorded consent was given under the quote terms in force. Unknown version, or none: no. */
export function consentIsCurrent(payload: Record<string, unknown>): boolean {
  const c = payload.consent as Partial<Consent> | null | undefined;
  return c?.accepted === true && c.terms_version === TERMS_VERSION;
}

/** The statuses of a quote request that has still to be sent to a factory: there, an earlier consent is renewed. */
const TO_BE_SENT = new Set(['received', 'factory_inbox_off', 'to_verify', 'in_review']);

/** A quote request whose files wait for the client's consent under the quote terms in force: never sent, or to be sent
 * again. A request already with a factory keeps the consent it was sent under (payload.factory_requests). */
export function needsConsentRenewal(row: { kind: string; status: string; payload: Record<string, unknown>; response?: Record<string, unknown> | null }): boolean {
  if (row.kind !== 'quote' || row.response?.sandbox === true || consentIsCurrent(row.payload)) return false;
  if (TO_BE_SENT.has(row.status)) return true;
  const jobs = Array.isArray(row.payload.factory_requests) ? (row.payload.factory_requests as { consent_terms_version?: unknown }[]) : [];
  // With a factory, sent before consents were noted on the job: renewed too.
  return row.status === 'waiting_factory' && !jobs.at(-1)?.consent_terms_version;
}

/** What is said of such a request, on its page and to the client's agent. */
export const CONSENT_RENEWAL_EN = `Your consent to send your files was given under earlier quote terms. Nothing goes to a factory until you give it again, under the terms in force (version ${TERMS_VERSION}), on the request page (web_url).`;

/** start + n calendar hours. */
export function addHours(start: Date | string, hours: number): Date {
  return new Date(new Date(start).getTime() + hours * 3600_000);
}

/** When the factory asked at `sentAt` must have answered: 24 calendar hours later, nights and weekends included. */
export function responseDeadline(sentAt: string | Date): Date {
  return addHours(sentAt, FACTORY_RESPONSE_HOURS);
}

/** End of validity of a firm quote computed on `day` (YYYY-MM-DD): 3 calendar days later. */
export function defaultValidUntil(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + QUOTE_VALIDITY_DAYS);
  return d.toISOString().slice(0, 10);
}
