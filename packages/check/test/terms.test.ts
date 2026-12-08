// The factory's answer deadline: 24 calendar hours (decision of 8 Dec. 2026: no business hours, nobody at AtomX
// answers), and the validity of a firm quote: 3 calendar days.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addHours, CONSENT_TEXT_EN, CONSENT_TEXT_FR, defaultValidUntil, FACTORY_RESPONSE_HOURS, QUOTE_TERMS_EN, QUOTE_TERMS_FR, QUOTE_VALIDITY_DAYS, responseDeadline } from '../src/terms.ts';

const due = (iso: string) => responseDeadline(iso).toISOString();

test('the factory has 24 calendar hours: nights, weekends and public holidays count', () => {
  assert.equal(FACTORY_RESPONSE_HOURS, 24);
  // Wednesday 2 Dec. 2026, 10:00 in Paris.
  assert.equal(due('2026-12-02T09:00:00Z'), '2026-12-03T09:00:00.000Z');
  // Friday 15:00 → Saturday 15:00 (no weekend skipped).
  assert.equal(due('2026-12-04T14:00:00Z'), '2026-12-05T14:00:00.000Z');
  // Christmas Eve 15:00 → Christmas Day 15:00 (no public holiday skipped).
  assert.equal(due('2026-12-24T14:00:00Z'), '2026-12-25T14:00:00.000Z');
  // A clock change does not move it: 24 real hours.
  assert.equal(due('2026-03-28T11:00:00Z'), '2026-03-29T11:00:00.000Z');
  assert.equal(addHours('2026-12-07T08:00:00Z', 48).toISOString(), '2026-12-09T08:00:00.000Z');
});

test('a firm quote is valid 3 calendar days', () => {
  assert.equal(QUOTE_VALIDITY_DAYS, 3);
  assert.equal(defaultValidUntil('2026-12-09'), '2026-12-12');
  assert.equal(defaultValidUntil('2026-12-30'), '2027-01-02');
});

test('the terms are the decided ones: no person, no business hours', () => {
  assert.match(QUOTE_TERMS_FR, /^Le prix de la formule de l'usine s'affiche tout de suite\. /);
  assert.match(QUOTE_TERMS_FR, /hors TVA et valable 3 jours\. /);
  assert.match(QUOTE_TERMS_EN, /^The price from the factory's formula comes at once\. .* only with your consent; no factory has signed a confidentiality agreement yet\.$/);
  for (const t of [QUOTE_TERMS_FR, QUOTE_TERMS_EN, CONSENT_TEXT_FR, CONSENT_TEXT_EN]) {
    assert.doesNotMatch(t, /ouvrées|business hours|personne|person|AtomX vous envoie/i);
    // No confidentiality agreement is signed with a factory (8 Dec. 2026): none is claimed.
    assert.doesNotMatch(t, /under NDA|sous accord de confidentialit/i);
  }
});
