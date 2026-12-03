import { randomBytes } from 'node:crypto';
import type { Kind } from './types.ts';

const PREFIX: Record<Kind, string> = { check: 'AC', quote: 'AQ', order: 'AO' };
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Unguessable id: prefix + date + 10 random chars (~50 bits). Ids are the only access key without accounts. */
export function newId(kind: Kind, now = new Date()): string {
  const bytes = randomBytes(10);
  let rand = '';
  for (const b of bytes) rand += ALPHABET[b % ALPHABET.length];
  const day = now.toISOString().slice(0, 10).replaceAll('-', '');
  return `${PREFIX[kind]}-${day}-${rand}`;
}

export const ID_PATTERN = /^A[CQO]-\d{8}-[A-HJ-NP-Z2-9]{10}$/;

export function kindOfId(id: string): Kind | null {
  if (!ID_PATTERN.test(id)) return null;
  return id.startsWith('AC') ? 'check' : id.startsWith('AQ') ? 'quote' : 'order';
}
