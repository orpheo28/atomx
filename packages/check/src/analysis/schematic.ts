// What the schematic files say, read directly: sheets reached from the root, names of the
// symbol fields (to export them all in the BOM), and per-reference values that change with
// a variant (Olimex style: fields "Value <VARIANT>"; KiCad 10: (variants …) blocks).
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { blockEnd } from './sexpr.ts';

export interface SchematicFacts {
  sheets: number;
  /** The schematic files read: the root and the sheets reached from it. */
  files?: string[];
  /** Field name → number of symbol instances that carry it (built-in fields excluded). */
  fields: Record<string, number>;
  /** Variant names found in the schematic. */
  variants: string[];
  /** Reference → values that differ from the base value in a variant. */
  variant_values: Record<string, { variant: string; value: string }[]>;
}

const BUILT_IN = /^(Reference|Value|Footprint|Datasheet|Description|Sheetname|Sheetfile|Sheet name|Sheet file|ki_.*|Intersheet.*|Sim\..*)$/i;

export function readSchematics(root: string): SchematicFacts {
  const seen = new Set<string>();
  const fields = new Map<string, number>();
  const variants = new Set<string>();
  const variantValues: SchematicFacts['variant_values'] = {};
  const stack = [root];
  while (stack.length) {
    const f = stack.pop()!;
    if (seen.has(f) || !existsSync(f)) continue;
    seen.add(f);
    const txt = readFileSync(f, 'utf8');
    // Only symbol instances count (after lib_symbols, which holds the library definitions).
    const libStart = txt.indexOf('(lib_symbols');
    const body = libStart >= 0 ? txt.slice(blockEnd(txt, libStart)) : txt;
    for (const m of body.matchAll(/\(property "([^"]+)"/g)) {
      if (!BUILT_IN.test(m[1]) && !/^Value .+/.test(m[1])) fields.set(m[1], (fields.get(m[1]) ?? 0) + 1);
    }
    for (const chunk of body.split(/\(symbol\s*\(lib_id/).slice(1)) {
      const ref = /\(property "Reference" "([^"]*)"/.exec(chunk)?.[1];
      const base = /\(property "Value" "([^"]*)"/.exec(chunk)?.[1];
      if (!ref) continue;
      for (const [, name, val] of chunk.matchAll(/\(property "Value ([^"]+)" "([^"]*)"/g)) {
        variants.add(name);
        if (val && val !== base) (variantValues[ref] ??= []).push({ variant: name, value: val });
      }
    }
    const vb = /\(variants\s/.exec(txt);
    if (vb) for (const m of txt.slice(vb.index, blockEnd(txt, vb.index)).matchAll(/\(name\s+"([^"]+)"\)/g)) variants.add(m[1]);
    for (const m of txt.matchAll(/\(property "Sheet ?[Ff]ile" "([^"]+)"/g)) stack.push(join(dirname(f), m[1]));
  }
  return {
    sheets: seen.size,
    files: [...seen].filter((f) => existsSync(f)),
    fields: Object.fromEntries([...fields.entries()].sort((a, b) => b[1] - a[1])),
    variants: [...variants].sort(),
    variant_values: variantValues,
  };
}
