// The firm quote deadline: 24 business hours, Monday to Friday, Paris time (decision of 3 Dec. 2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addBusinessHours, defaultValidUntil, FRENCH_PUBLIC_HOLIDAYS, HOLIDAYS_KNOWN_UNTIL, isFrenchPublicHoliday, isParisBusinessDay, QUOTE_TERMS_EN, QUOTE_TERMS_FR, responseDeadline } from '../src/terms.ts';

const due = (iso: string) => responseDeadline(iso).toISOString();

test('a weekday request is due the next day at the same time', () => {
  // Wednesday 2 Dec. 2026, 10:00 in Paris (UTC+1).
  assert.equal(due('2026-12-02T09:00:00Z'), '2026-12-03T09:00:00.000Z');
});

test('the weekend does not count', () => {
  // Friday 15:00 → Monday 15:00.
  assert.equal(due('2026-12-04T14:00:00Z'), '2026-12-07T14:00:00.000Z');
  // Saturday 10:00 and Sunday 23:30 → all of Monday counts → Tuesday 00:00 in Paris.
  assert.equal(due('2026-12-05T09:00:00Z'), '2026-12-07T23:00:00.000Z');
  assert.equal(due('2026-12-06T22:30:00Z'), '2026-12-07T23:00:00.000Z');
  // Friday 23:30 in Paris (Friday 22:30 UTC): half an hour on Friday, 23 h 30 on Monday.
  assert.equal(due('2026-12-04T22:30:00Z'), '2026-12-07T22:30:00.000Z');
});

test('Paris time, not UTC: the day changes at midnight in Paris', () => {
  assert.equal(isParisBusinessDay(new Date('2026-12-05T00:30:00Z')), false, 'Saturday 01:30 in Paris');
  assert.equal(isParisBusinessDay(new Date('2026-12-04T23:30:00Z')), false, 'already Saturday 00:30 in Paris');
  assert.equal(isParisBusinessDay(new Date('2026-12-07T23:30:00Z')), true, 'Tuesday 00:30 in Paris');
});

test('clock changes: the due time stays at the same Paris hour across a weekend change', () => {
  // Summer time starts on Sunday 29 March 2026. Friday 27 March 12:00 (UTC+1) → Monday 30 March 12:00 (UTC+2).
  assert.equal(due('2026-03-27T11:00:00Z'), '2026-03-30T10:00:00.000Z');
  // Winter time starts on Sunday 25 October 2026. Friday 23 October 12:00 (UTC+2) → Monday 26 October 12:00 (UTC+1).
  assert.equal(due('2026-10-23T10:00:00Z'), '2026-10-26T11:00:00.000Z');
});

test('longer spans and validity', () => {
  // Monday 9:00 + 48 business hours → Wednesday 9:00; Thursday 9:00 + 48 → Monday 9:00.
  assert.equal(addBusinessHours(new Date('2026-12-07T08:00:00Z'), 48).toISOString(), '2026-12-09T08:00:00.000Z');
  assert.equal(addBusinessHours(new Date('2026-12-03T08:00:00Z'), 48).toISOString(), '2026-12-07T08:00:00.000Z');
  assert.equal(defaultValidUntil('2026-12-28'), '2027-01-04');
});

test('the terms are the decided ones, word for word', () => {
  assert.match(QUOTE_TERMS_FR, /^Devis ferme sous 24 heures ouvrées \(du lundi au vendredi, heure de Paris\)\. /);
  assert.match(QUOTE_TERMS_FR, /hors TVA ; il est valable 7 jours\. /);
  assert.match(QUOTE_TERMS_EN, /^Firm quote within 24 business hours \(Monday to Friday, Paris time\)\. .* only with your consent\.$/);
});

// ---------- French public holidays ----------

/** Easter Sunday (Gregorian, anonymous algorithm), to check the dates written in the list. */
function easter(y: number): Date {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(y, month - 1, day));
}
const plus = (d: Date, n: number) => new Date(d.getTime() + n * 86400_000).toISOString().slice(0, 10);

test('the written list holds the eleven national holidays of each year, Easter-based ones included', () => {
  for (const [year, days] of Object.entries(FRENCH_PUBLIC_HOLIDAYS)) {
    const y = Number(year);
    const e = easter(y);
    const expected = [
      `${y}-01-01`, plus(e, 1), `${y}-05-01`, `${y}-05-08`, plus(e, 39), plus(e, 50), `${y}-07-14`, `${y}-08-15`, `${y}-11-01`, `${y}-11-11`, `${y}-12-25`,
    ].sort();
    assert.deepEqual([...days].sort(), expected, `jours fériés ${y}`);
  }
  assert.equal(easter(2026).toISOString().slice(0, 10), '2026-04-05', 'Pâques 2026');
});

test('the list covers next year (extend it otherwise)', () => {
  assert.ok(HOLIDAYS_KNOWN_UNTIL >= new Date().getUTCFullYear() + 1, `liste des jours fériés à prolonger après ${HOLIDAYS_KNOWN_UNTIL}`);
});

test('public holidays do not count, in Paris time', () => {
  assert.equal(isFrenchPublicHoliday(new Date('2026-12-25T12:00:00Z')), true);
  assert.equal(isParisBusinessDay(new Date('2026-12-25T12:00:00Z')), false, 'Christmas, a Friday');
  assert.equal(isParisBusinessDay(new Date('2026-12-24T23:30:00Z')), false, 'already Christmas 00:30 in Paris');
  assert.equal(isParisBusinessDay(new Date('2026-12-24T22:30:00Z')), true, 'still 24 December 23:30 in Paris');
  // Thursday 24 Dec. 15:00 → Friday 25 (holiday) and the weekend skipped → Monday 28 Dec. 15:00.
  assert.equal(due('2026-12-24T14:00:00Z'), '2026-12-28T14:00:00.000Z');
  // Wednesday 30 Dec. 2026 10:00 → Thursday 31 Dec. 10:00 (New Year's Day comes after).
  assert.equal(due('2026-12-30T09:00:00Z'), '2026-12-31T09:00:00.000Z');
  // Thursday 31 Dec. 10:00 → 1 Jan. 2027 (Friday, holiday) and the weekend skipped → Monday 4 Jan. 10:00.
  assert.equal(due('2026-12-31T09:00:00Z'), '2027-01-04T09:00:00.000Z');
  // Wednesday 13 May 2026 9:00 → Ascension Thursday 14 May skipped → Friday 15 May 9:00 (UTC+2).
  assert.equal(due('2026-05-13T07:00:00Z'), '2026-05-15T07:00:00.000Z');
  // Friday 22 May 2026 9:00 → weekend and Whit Monday 25 May skipped → Tuesday 26 May 9:00.
  assert.equal(due('2026-05-22T07:00:00Z'), '2026-05-26T07:00:00.000Z');
  // Monday 13 July 2026 9:00 → Bastille Day skipped → Wednesday 15 July 9:00.
  assert.equal(due('2026-07-13T07:00:00Z'), '2026-07-15T07:00:00.000Z');
});
