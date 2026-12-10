// specs/openapi.yaml describes the service API exactly: the routes it lists are the routes the service serves (read from
// apps/web/src/app/api/v1, and the approval of /api/commande, in the service's repository; not in the public one), with their methods, and
// its error codes are API_ERROR_CODES with the same HTTP status. The full validation against the OpenAPI 3.1 schema
// runs with @seriousme/openapi-schema-validator (MIT, a dev dependency).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { Validator } from '@seriousme/openapi-schema-validator';
import { API_ERROR_CODES } from '../src/api.ts';

const SPECS = [join(import.meta.dirname, '../../../open/specs'), join(import.meta.dirname, '../../../specs')].find((d) => existsSync(join(d, 'openapi.yaml')));
const API = join(import.meta.dirname, '../../../apps/web/src/app/api');
const ROUTES = join(API, 'v1');
/** The documented routes outside /api/v1: the approval on the order's link, called by its page. */
const OTHER_ROUTES = ['commande'];
/** Internal routes under /api/v1, never documented: the e-mails pushed by the service's own e-mail worker. */
const INTERNAL_ROUTES = ['/api/v1/inbound-email'];

function yaml(): string {
  assert.ok(SPECS, 'specs/openapi.yaml introuvable');
  return readFileSync(join(SPECS, 'openapi.yaml'), 'utf8');
}

/** The paths and methods of the file: `  /api/…:` at two spaces, its methods at four. */
function documented(text: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  let current: string | null = null;
  let inPaths = false;
  for (const line of text.split('\n')) {
    if (/^\S/.test(line)) inPaths = line.startsWith('paths:');
    if (!inPaths) continue;
    const p = /^ {2}(\/\S+):\s*$/.exec(line);
    if (p) { current = p[1]; out.set(current, []); continue; }
    const m = /^ {4}(get|post|put|patch|delete):\s*$/.exec(line);
    if (m && current) out.get(current)!.push(m[1].toUpperCase());
  }
  return out;
}

test('openapi.yaml lists exactly the routes of the service, with their methods', { skip: !existsSync(ROUTES) && 'apps/web is not in the public repository' }, () => {
  const served = new Map<string, string[]>();
  const walk = (dir: string) => {
    for (const e of readdirSync(dir)) {
      const full = join(dir, e);
      if (statSync(full).isDirectory()) walk(full);
      else if (e === 'route.ts') {
        const path = `/api/${relative(API, dir).split(sep).join('/').replace(/\[(\w+)\]/g, '{$1}')}`;
        const methods = [...readFileSync(full, 'utf8').matchAll(/export (?:async )?function (GET|POST|PUT|PATCH|DELETE)\b/g)].map((m) => m[1]);
        served.set(path, methods.sort());
      }
    }
  };
  walk(ROUTES);
  for (const r of OTHER_ROUTES) walk(join(API, r));
  for (const r of INTERNAL_ROUTES) assert.ok(served.delete(r), `${r}: internal route served`);
  const doc = documented(yaml());
  assert.deepEqual([...doc.keys()].sort(), [...served.keys()].sort(), 'same routes');
  for (const [path, methods] of served) assert.deepEqual(doc.get(path)!.sort(), methods, `${path}: same methods`);
});

test('openapi.yaml lists the error codes of the API, with their HTTP status', () => {
  const text = yaml();
  const enumBlock = /ErrorCode:[\s\S]*?enum:\n((?: {8}- \w+\n)+)/.exec(text);
  assert.ok(enumBlock, 'ErrorCode enum');
  const codes = enumBlock[1].trim().split('\n').map((l) => l.replace(/^\s*- /, ''));
  assert.deepEqual(codes.sort(), Object.keys(API_ERROR_CODES).sort());
  for (const [code, status] of Object.entries(API_ERROR_CODES)) assert.match(text, new RegExp(`\\| \`${code}\` \\| ${status} \\|`), `${code}: ${status} in the table`);
  assert.doesNotMatch(text, /- outside_frame/, 'outside_frame is not an error');
});

test('the specification lists the same error codes', () => {
  assert.ok(SPECS);
  const spec = readFileSync(join(SPECS, 'atomx-spec.md'), 'utf8');
  for (const [code, status] of Object.entries(API_ERROR_CODES)) assert.match(spec, new RegExp(`\\| \`${code}\` \\| ${status} \\|`), `${code} in atomx-spec.md`);
  assert.match(spec, /\| `outside_frame` \| 200 \|/);
});

test('openapi.yaml is a valid OpenAPI 3.1 document', async () => {
  assert.ok(SPECS);
  const v = new Validator();
  const r = await v.validate(join(SPECS, 'openapi.yaml'));
  assert.equal(r.valid, true, JSON.stringify(r.errors, null, 2));
  assert.equal(v.version, '3.1', 'validated against the OpenAPI 3.1 schema');
});
