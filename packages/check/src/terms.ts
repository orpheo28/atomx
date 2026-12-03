// What a firm quote commits AtomX to (decided by AtomX on 3 Dec. 2026). The texts are shown word for word
// on the quote page (French) and in the MCP answers (English): change them only with a new decision.
// The response deadline counts business hours: Monday to Friday, Paris time, French public holidays taken
// out (decided 3 Dec. 2026; the list is written below, year by year).

export const TERMS_VERSION = '2026-12-03';

export const QUOTE_TERMS_FR =
  "Devis ferme sous 24 heures ouvrées (du lundi au vendredi, heure de Paris). Le prix comprend la carte nue, les composants, l'assemblage, le pochoir, le contrôle optique, la livraison et les droits de douane, hors TVA ; il est valable 7 jours. Vos fichiers ne sont envoyés qu'aux usines retenues, sous accord de confidentialité, et seulement avec votre accord.";

export const QUOTE_TERMS_EN =
  'Firm quote within 24 business hours (Monday to Friday, Paris time). The price includes the bare board, parts, assembly, stencil, optical inspection, shipping and duties, excluding VAT; it is valid for 7 days. Your files only go to the factories we select, under NDA, and only with your consent.';

/** The box the client ticks before a quote request (page). */
export const CONSENT_TEXT_FR = "J'accepte que mes fichiers soient envoyés aux usines retenues pour ce devis, sous accord de confidentialité.";
/** The same consent, asked by an agent to its user (MCP). */
export const CONSENT_TEXT_EN = 'I agree that my files are sent to the factories selected for this quote, under NDA.';

/** Client files are kept 30 days, then deleted by the AtomX service. Shown on the page. */
export const RETENTION_DAYS = 30;
export const RETENTION_TEXT_FR =
  'Vos fichiers sont gardés 30 jours puis supprimés automatiquement, sauf si une demande de devis ou une commande est en cours sur ce projet.';
export const RETENTION_TEXT_EN = 'Your files are kept 30 days and then deleted automatically, unless a quote request or an order on this project is in progress.';

/** What the price covers, as the operator's default when typing a firm quote. */
export const PRICE_INCLUDES_FR = 'carte nue, composants, assemblage, pochoir, contrôle optique, livraison et droits de douane, hors TVA';
export const QUOTE_VALIDITY_DAYS = 7;
export const RESPONSE_BUSINESS_HOURS = 24;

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

// ---------- Business hours, Paris time ----------

const TZ = 'Europe/Paris';
const fmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short', hourCycle: 'h23',
});

interface Parts { y: number; m: number; d: number; h: number; mi: number; s: number; weekday: string }

function parisParts(t: number): Parts {
  const p = Object.fromEntries(fmt.formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, mi: +p.minute, s: +p.second, weekday: p.weekday };
}

/** Paris offset from UTC at instant t, in milliseconds (+1 h in winter, +2 h in summer). */
function parisOffset(t: number): number {
  const p = parisParts(t);
  return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - Math.floor(t / 1000) * 1000;
}

/** UTC instant of midnight, Paris time, at the start of the local day (y, m, d). Midnight always exists in Paris (changes happen at 2 or 3 am). */
function parisMidnight(y: number, m: number, d: number): number {
  const local = Date.UTC(y, m - 1, d);
  let t = local - parisOffset(local);
  const again = local - parisOffset(t);
  if (again !== t) t = again;
  return t;
}

// ---------- French public holidays ----------
// The eleven national public holidays (Code du travail, art. L3133-1), year by year. Easter Monday, Ascension
// Day and Whit Monday follow Easter (checked against the Easter computation in test/terms.test.ts). The two
// extra days of Alsace and Moselle (Good Friday, 26 December) are not national and are not taken out.
// Extend the list before it runs out: a test fails when it does not cover next year.
export const FRENCH_PUBLIC_HOLIDAYS: Readonly<Record<number, readonly string[]>> = {
  2026: ['2026-01-01', '2026-04-06', '2026-05-01', '2026-05-08', '2026-05-14', '2026-05-25', '2026-07-14', '2026-08-15', '2026-11-01', '2026-11-11', '2026-12-25'],
  2027: ['2027-01-01', '2027-03-29', '2027-05-01', '2027-05-06', '2027-05-08', '2027-05-17', '2027-07-14', '2027-08-15', '2027-11-01', '2027-11-11', '2027-12-25'],
  2028: ['2028-01-01', '2028-04-17', '2028-05-01', '2028-05-08', '2028-05-25', '2028-06-05', '2028-07-14', '2028-08-15', '2028-11-01', '2028-11-11', '2028-12-25'],
  2029: ['2029-01-01', '2029-04-02', '2029-05-01', '2029-05-08', '2029-05-10', '2029-05-21', '2029-07-14', '2029-08-15', '2029-11-01', '2029-11-11', '2029-12-25'],
  2030: ['2030-01-01', '2030-04-22', '2030-05-01', '2030-05-08', '2030-05-30', '2030-06-10', '2030-07-14', '2030-08-15', '2030-11-01', '2030-11-11', '2030-12-25'],
};
const HOLIDAYS = new Set(Object.values(FRENCH_PUBLIC_HOLIDAYS).flat());
/** Last year the list covers: after it, public holidays are no longer taken out. */
export const HOLIDAYS_KNOWN_UNTIL = Math.max(...Object.keys(FRENCH_PUBLIC_HOLIDAYS).map(Number));

const ymd = (p: Parts) => `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;

/** True on a French public holiday (Paris date). */
export function isFrenchPublicHoliday(t: Date | number): boolean {
  return HOLIDAYS.has(ymd(parisParts(typeof t === 'number' ? t : t.getTime())));
}

function businessDay(p: Parts): boolean {
  return p.weekday !== 'Sat' && p.weekday !== 'Sun' && !HOLIDAYS.has(ymd(p));
}

/** Monday to Friday, Paris time, and not a French public holiday. */
export function isParisBusinessDay(t: Date | number): boolean {
  return businessDay(parisParts(typeof t === 'number' ? t : t.getTime()));
}

/**
 * start + n business hours: only time on Monday to Friday, Paris time, outside French public holidays, counts.
 * A request on Friday at 15:00 is due on Monday at 15:00; one on Saturday is due on Tuesday at 00:00 (all of
 * Monday counts); one on Thursday 24 December at 15:00 is due on Monday 28 December at 15:00.
 * Real elapsed hours: a day with a clock change counts 23 or 25 hours.
 */
export function addBusinessHours(start: Date, hours: number): Date {
  let t = start.getTime();
  let left = hours * 3600_000;
  for (let i = 0; left > 0 && i < 400; i++) {
    const p = parisParts(t);
    const next = new Date(Date.UTC(p.y, p.m - 1, p.d + 1));
    const nextMidnight = parisMidnight(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate());
    if (!businessDay(p)) {
      t = nextMidnight;
      continue;
    }
    const available = nextMidnight - t;
    if (left <= available) {
      t += left;
      left = 0;
    } else {
      left -= available;
      t = nextMidnight;
    }
  }
  return new Date(t);
}

/** When AtomX must answer a quote request created at `createdAt`. */
export function responseDeadline(createdAt: string | Date): Date {
  return addBusinessHours(new Date(createdAt), RESPONSE_BUSINESS_HOURS);
}

/** Default end of validity of a firm quote typed on `day` (YYYY-MM-DD): 7 calendar days later. */
export function defaultValidUntil(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + QUOTE_VALIDITY_DAYS);
  return d.toISOString().slice(0, 10);
}
