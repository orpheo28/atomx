// Minimal helpers for KiCad s-expression files (KiCad 5 to 10). Facts only: no geometry engine.

/** Index just after the parenthesis that closes the list opened at `start`. */
export function blockEnd(txt: string, start: number): number {
  let depth = 0;
  let inStr = false;
  for (let i = start; i < txt.length; i++) {
    const c = txt[i];
    if (inStr) {
      if (c === '\\') i++;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === '(') depth++;
    else if (c === ')') {
      depth--;
      if (depth === 0) return i + 1;
    }
  }
  return txt.length;
}

/** First block starting with `(name` (e.g. "(stackup"), or null. */
export function findBlock(txt: string, name: string, from = 0): string | null {
  const re = new RegExp(`\\(${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s)]`, 'g');
  re.lastIndex = from;
  const m = re.exec(txt);
  if (!m) return null;
  return txt.slice(m.index, blockEnd(txt, m.index));
}

/** Top-level children of the root list, as raw text. */
export function topLevelChildren(src: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let inString = false;
  let start = -1;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inString) {
      if (c === '\\') i++;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') inString = true;
    else if (c === '(') {
      depth++;
      if (depth === 2) start = i;
    } else if (c === ')') {
      if (depth === 2 && start >= 0) {
        out.push(src.slice(start, i + 1));
        start = -1;
      }
      depth--;
    }
  }
  return out;
}
