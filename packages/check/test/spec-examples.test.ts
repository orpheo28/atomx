// Every example of the AtomX specification validates against its schema: specs/examples/<name>[-variant].example.json
// against specs/schemas/<name>.schema.json. The specs are in open/specs/ in the service's repository and in specs/ at
// the root of the public repository, which the export copies from open/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormatsModule from 'ajv-formats';

const addFormats = addFormatsModule as unknown as (ajv: Ajv2020) => Ajv2020;

const CANDIDATES = [join(import.meta.dirname, '../../../open/specs'), join(import.meta.dirname, '../../../specs')];
const SPECS = CANDIDATES.find((d) => existsSync(join(d, 'schemas')) && existsSync(join(d, 'examples')));

const readJson = (path: string) => JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;

function validator() {
  assert.ok(SPECS, `specs introuvables : ni ${CANDIDATES.join(' ni ')}`);
  const ajv = new Ajv2020({ strict: true, strictTypes: false, allErrors: true });
  addFormats(ajv);
  const schemas = readdirSync(join(SPECS, 'schemas')).filter((f) => f.endsWith('.schema.json'));
  for (const f of schemas) ajv.addSchema(readJson(join(SPECS, 'schemas', f)));
  return { ajv, dir: SPECS, schemas };
}

test('the specs folder exists (open/specs here, specs/ in the public repository)', () => {
  assert.ok(SPECS, `specs introuvables : ni ${CANDIDATES.join(' ni ')}`);
});

test('every example validates against its schema', () => {
  const { ajv, dir, schemas } = validator();
  const examples = readdirSync(join(dir, 'examples')).filter((f) => f.endsWith('.example.json'));
  assert.ok(examples.length >= 4, `${examples.length} exemple(s) seulement`);
  const covered = new Set<string>();
  for (const file of examples) {
    const name = file.replace(/\.example\.json$/, '').split('-')[0];
    const schemaFile = `${name}.schema.json`;
    assert.ok(schemas.includes(schemaFile), `${file} : pas de schéma ${schemaFile}`);
    const id = readJson(join(dir, 'schemas', schemaFile)).$id as string;
    const validate = ajv.getSchema(id);
    assert.ok(validate, `${schemaFile} : schéma non compilé`);
    const example = readJson(join(dir, 'examples', file));
    const ok = validate(example);
    assert.ok(ok, `${file} ne respecte pas ${schemaFile} : ${ajv.errorsText(validate.errors, { separator: '\n  ' })}`);
    assert.equal((example._meta as { fictional?: boolean } | undefined)?.fictional, true, `${file} : un exemple dit qu'il est fictif (_meta.fictional)`);
    covered.add(schemaFile);
  }
  assert.deepEqual([...covered].sort(), [...schemas].sort(), 'chaque schéma a au moins un exemple');
});

test('the schemas refuse what the specification forbids', () => {
  const { ajv, dir } = validator();
  const quoteId = readJson(join(dir, 'schemas', 'quote.schema.json')).$id as string;
  const factoryId = readJson(join(dir, 'schemas', 'factory.schema.json')).$id as string;
  const quote = ajv.getSchema(quoteId)!;
  const factory = ajv.getSchema(factoryId)!;
  const base = readJson(join(dir, 'examples', 'quote.example.json'));
  const clone = () => structuredClone(base) as Record<string, any>;

  // A guaranteed quote with an unknown value.
  const unknownParts = clone();
  unknownParts.breakdown.parts = null;
  unknownParts.unknown = [{ field: 'breakdown.parts', reason: 'no part number' }];
  assert.equal(quote(unknownParts), false, 'a guaranteed quote cannot have an unknown category');
  const listed = clone();
  listed.unknown = [{ field: 'delivery_date', reason: 'not confirmed' }];
  assert.equal(quote(listed), false, 'a guaranteed quote has an empty unknown list');

  // Nothing is added on the factory's own link.
  const link = clone();
  link.channel = 'factory_link';
  assert.equal(quote(link), false, 'host_margin is zero on factory_link');
  link.host_margin = { amount: 0, currency: 'EUR' };
  assert.equal(quote(link), true, ajv.errorsText(quote.errors));
  link.factory_id = null;
  assert.equal(quote(link), true, 'a factory that has not agreed to be named: factory_id is null on its link too');

  // A to_confirm quote says when the factory answers; the old track record is gone.
  const toConfirm = clone();
  toConfirm.status = 'to_confirm';
  assert.equal(quote(toConfirm), false, 'to_confirm needs answer_by');
  assert.equal(quote({ ...clone(), status: 'firm_quote_24h' }), false, 'only guaranteed, to_confirm, estimate');

  const f = readJson(join(dir, 'examples', 'factory.example.json')) as Record<string, any>;
  assert.equal(factory({ ...f, track_record: { orders_delivered: null, on_time_share: null, since: null } }), false, 'track_record is replaced by proven_status');
  const held = structuredClone(f);
  held.proven_status.level = 'held_back';
  assert.equal(factory(held), false, 'held_back needs its reason');
  held.proven_status.held_back_reason = 'late_delivery';
  assert.equal(factory(held), true, ajv.errorsText(factory.errors));
});
