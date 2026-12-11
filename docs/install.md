# Get started

AtomX connects electronics factories to AI agents. Your agent calls four verbs: `check`, `quote`, `order` and `track`. Install the MCP server in one line, then ask your agent: "Check `hardware/` with AtomX and quote 10 boards delivered to Paris".

The local server (`atomx-mcp` on npm) runs on your machine and reads your KiCad project where it is. Nothing to install: the hosted server, `https://mcp.getatomx.com/mcp`, reads public GitHub projects only.

## First: the hosted server with a sandbox key

The fastest way to try the whole path (check, quote, a firm request, order, approval, track) without anything reaching a factory or being paid. Take a test key, with no account:

```
curl -s -X POST https://app.getatomx.com/api/v1/keys
```

Keep the `key` it returns (`atx_test_…`, shown once, valid 30 days). Then add the hosted server with it:

```
claude mcp add --transport http atomx-sandbox https://mcp.getatomx.com/mcp --header "Authorization: Bearer atx_test_…"
```

Or, in any client that speaks Streamable HTTP:

```json
{ "mcpServers": { "atomx-sandbox": { "url": "https://mcp.getatomx.com/mcp", "headers": { "Authorization": "Bearer atx_test_…" } } } }
```

Then ask your agent: "Check https://github.com/OLIMEX/UEXT-CH390 with AtomX, quote 10 boards delivered to Paris with a firm request, and order them". Every answer carries `"mode": "sandbox"`. The firm request is quoted at once, as if the factory had accepted; without a factory grid for the board, the sandbox factory answers in XTS, the ISO code reserved for tests, which is not a price. The order's link (`approval_url`) is where you approve; the agent cannot. See [Order](order.md#try-the-whole-path-in-the-sandbox-first).

Without the header, the hosted server is the live service: prices come from the factories' own formulas, a firm request reaches a factory only once AtomX's factory inbox is open (until then the answer says `factory_inbox_off`), and nothing is made or paid yet.

## Claude Code

```
claude mcp add atomx -- npx -y atomx-mcp
```

The hosted server, with nothing to install (the live service; add `--header "Authorization: Bearer atx_test_…"` for the sandbox):

```
claude mcp add --transport http atomx https://mcp.getatomx.com/mcp
```

## Cursor

[Add to Cursor](cursor://anysphere.cursor-deeplink/mcp/install?name=atomx&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsImF0b214LW1jcCJdfQ%3D%3D) installs the local server. The link carries `{"command":"npx","args":["-y","atomx-mcp"]}`, base64-encoded.

[Add the hosted server to Cursor](cursor://anysphere.cursor-deeplink/mcp/install?name=atomx-hosted&config=eyJ1cmwiOiJodHRwczovL21jcC5nZXRhdG9teC5jb20vbWNwIn0%3D) carries `{"url":"https://mcp.getatomx.com/mcp"}`.

Or add the entry yourself in `~/.cursor/mcp.json`, as for the other clients below.

## Codex

```
codex mcp add atomx -- npx -y atomx-mcp
```

Or in `~/.codex/config.toml`:

```
[mcp_servers.atomx]
command = "npx"
args = ["-y", "atomx-mcp"]
```

## Any other MCP client

Claude Desktop, Cursor, VS Code, Gemini CLI, Devin Desktop and the others take this entry in their MCP configuration file:

```json
{ "mcpServers": { "atomx": { "command": "npx", "args": ["-y", "atomx-mcp"] } } }
```

A client that speaks Streamable HTTP can use the hosted server instead:

```json
{ "mcpServers": { "atomx": { "url": "https://mcp.getatomx.com/mcp" } } }
```

| Client | One line |
| --- | --- |
| VS Code (GitHub Copilot) | `code --add-mcp '{"name":"atomx","type":"stdio","command":"npx","args":["-y","atomx-mcp"]}'` |
| Gemini CLI | `gemini mcp add -s user atomx npx -- -y atomx-mcp` |

No agent? Paste a public GitHub link on https://app.getatomx.com: the same check runs on AtomX's server. A program can call the [HTTP API](api.md) directly.

## What you need

- **Node.js 24 or newer.** `npx` comes with it.
- **KiCad 8, 9 or 10** from https://www.kicad.org/download/. It brings `kicad-cli`, which reads the BOM, runs DRC and ERC and writes the fabrication files. AtomX looks for it in the usual places on macOS, Linux and Windows, then in your `PATH`; set `ATOMX_KICAD_CLI` if it is elsewhere. Without KiCad the server still answers with the board facts read from the `.kicad_pcb`, and says where to get KiCad.

## The four verbs

| Verb | What it does | What it sends to AtomX |
| --- | --- | --- |
| `check` | Reads the project: BOM with a status per line, questions with a proposed answer, DRC and ERC, pre-order checks, fabrication files | Nothing |
| `quote` | The price per factory at once, with how firm it is; with `request_firm: true` and your consent, the firm request | Numbers and BOM lines; files only with your consent ([Privacy](privacy.md)) |
| `order` | Records the order of a quote. A person approves it; nothing is charged | The quote id and your fields |
| `track` | Where a check, a quote request or an order is ([Track](track.md)) | The id |

They are the four calls of the [specification](../specs/atomx-spec.md). The names of 0.3 (`check_manufacturability`, `estimate_price`, `request_firm_quote`, `place_order`, `order_status`) still answer as deprecated aliases until 0.5.0: update your prompts and scripts before then.

## Optional tools

| Tool | What it adds | Where AtomX looks |
| --- | --- | --- |
| [kicad-happy](https://github.com/aklofas/kicad-happy) (MIT, Python 3.10+) | Pre-order checks: regulators and rail voltages, I²C, power-up order; the bring-up plan | `~/.atomx/vendor/kicad-happy`, or `ATOMX_KICAD_HAPPY_DIR` |
| [InteractiveHtmlBom](https://github.com/openscopeproject/InteractiveHtmlBom) (MIT, KiCad's Python) | An interactive BOM page | `~/.atomx/vendor/InteractiveHtmlBom`, or `ATOMX_IBOM_DIR` |

From a clone of the repository, `npm run vendor` fetches both at the commits AtomX pins and checks their hash. Without them the check goes on and lists what it skipped in its `environment` field.

## Settings

| Variable | Use |
| --- | --- |
| `ATOMX_API_URL` | The AtomX service called by `quote`, `order` and `track` (default `https://app.getatomx.com`) |
| `ATOMX_API_KEY` | Optional. An AtomX API key: `atx_test_…` (free, `POST /api/v1/keys`) uses the sandbox, `atx_live_…` raises the limits ([HTTP API](api.md)). Without it, the live service: a firm request is recorded, and reaches a factory only once AtomX's factory inbox is open (`factory_inbox_off` until then) |
| `ATOMX_DATA_DIR` | Where the checks made on this machine are kept (default `~/.atomx`) |
| `ATOMX_KICAD_CLI` | Path to `kicad-cli` |
| `ATOMX_KICAD_HAPPY_DIR`, `ATOMX_IBOM_DIR` | The optional tools |
| `GITHUB_TOKEN` | Optional, to check GitHub projects beyond GitHub's 60 requests per hour |

## Update and remove

To pin a version, write `atomx-mcp@0.4.3` in the client's entry; `atomx-mcp@latest` asks npm for the newest one each time the client starts it. To remove it, delete the `atomx` entry from your client (`claude mcp remove atomx` in Claude Code) and the folder `~/.atomx`.
