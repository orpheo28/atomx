// Refuses to publish atomx-mcp while the service it calls is not real: the default address (https://app.getatomx.com,
// remote.ts) must answer as the AtomX service on /api/v1/health, and no placeholder may be left in the published
// files. The service is not online yet (3 Dec. 2026): this check fails until it is.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_API_URL, serviceHealth } from '../src/remote.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PENDING = ['<REPO_URL>', '<ATOMX_MCP_URL>', '<DOMAINE>'];
const left: string[] = [];
for (const f of ['package.json', 'LICENSE', 'README.md']) {
  const txt = readFileSync(join(root, f), 'utf8');
  for (const p of PENDING) if (txt.includes(p)) left.push(`${f} : ${p}`);
}
// The official MCP registry reads server.json: same name as mcpName, same version as the package.
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version: string; mcpName?: string };
const server = JSON.parse(readFileSync(join(root, 'server.json'), 'utf8')) as { name: string; version: string; description?: string; packages: { version?: string }[] };
if (server.name !== pkg.mcpName) left.push(`server.json : name ${server.name} ≠ mcpName ${pkg.mcpName}`);
// The registry refuses a description over 100 characters (server.schema.json 2025-12-11).
if ((server.description ?? '').length > 100) left.push('server.json : description de plus de 100 caractères');
if (server.version !== pkg.version || server.packages.some((p) => p.version !== pkg.version)) left.push(`server.json : version ≠ ${pkg.version} (package.json)`);
if (!(await serviceHealth(DEFAULT_API_URL))) left.push(`${DEFAULT_API_URL}/api/v1/health ne répond pas comme le service AtomX : le paquet appellerait une adresse qui n’est pas la nôtre.`);
if (left.length) {
  console.error(`Publication refusée :\n  ${left.join('\n  ')}`);
  process.exit(1);
}
console.log(`Service ${DEFAULT_API_URL} en ligne, aucune valeur en attente.`);
