#!/usr/bin/env node
// AtomX MCP server over stdio, on the user's machine (`npx atomx-mcp`): Claude Code, Codex, Cursor, Claude Desktop…
// check_manufacturability reads the KiCad project here, with the local kicad-cli; its files stay on this machine.
// estimate_price, request_firm_quote, place_order and order_status call the AtomX service (ATOMX_API_URL, default
// https://app.getatomx.com). The checks made here are kept in a SQLite file of ATOMX_DATA_DIR (default ~/.atomx).
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { openLocalStore } from '@atomx/check';
import { createAtomxServer, VERSION } from './server.ts';
import { apiUrl, httpService } from './remote.ts';

const store = openLocalStore();
const service = httpService(apiUrl(), VERSION);
const server = createAtomxServer({ store, transport: 'stdio', allowLocalPaths: true, publicUrl: null, service });
await server.connect(new StdioServerTransport());
console.error(`atomx-mcp ${VERSION} ready on stdio (AtomX service: ${service.url}; local checks in ${store.dataDir})`);
