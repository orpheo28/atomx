// next_step of check (audit G8): a firm request only when a connected factory can build the board.
import assert from 'node:assert/strict';
import test from 'node:test';
import { checkNextStep, CONSENT_TEXT_EN } from '../src/index.ts';

const base = { status: 'checked' as const, kicadMissing: null, blocking: 2, preOrderFindings: false };

test('next_step: no connected factory, an estimate only and no firm request', () => {
  const s = checkNextStep({ ...base, factoriesForBoard: 0 });
  assert.match(s, /No connected factory can build this board today/);
  assert.match(s, /estimate only/);
  assert.doesNotMatch(s, /request_firm: true/);
});

test('next_step: unknown factories, the firm request depends on what quote returns', () => {
  const s = checkNextStep({ ...base, factoriesForBoard: null });
  assert.match(s, /Only if quote returns at least one factory/);
  assert.ok(s.includes(CONSENT_TEXT_EN));
});

test('next_step: a connected factory, the firm path with the consent word for word', () => {
  const s = checkNextStep({ ...base, factoriesForBoard: 1 });
  assert.match(s, /request_firm: true/);
  assert.ok(s.includes(CONSENT_TEXT_EN));
  assert.doesNotMatch(s, /NDA/);
});

test('next_step: KiCad missing, failed, still running', () => {
  assert.match(checkNextStep({ ...base, kicadMissing: 'Install KiCad.', factoriesForBoard: 1 }), /^Tell the user that KiCad is not installed/);
  assert.match(checkNextStep({ ...base, status: 'failed', factoriesForBoard: 1 }), /could not be read/);
  assert.match(checkNextStep({ ...base, status: 'analyzing', factoriesForBoard: 1 }), /still running/);
});
