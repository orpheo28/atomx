# Install

AtomX is an MCP server that runs on your machine (`atomx-mcp` on npm). Your agent calls it; it reads your KiCad project where it is.

## What you need

- **Node.js 22.13 or newer.** `npx` comes with it.
- **KiCad 8, 9 or 10** from https://www.kicad.org/download/. It brings `kicad-cli`, which reads the BOM, runs DRC and ERC and writes the fabrication files. AtomX looks for it in the usual places on macOS, Linux and Windows, then in your `PATH`; set `ATOMX_KICAD_CLI` if it is elsewhere. Without KiCad the server still answers with the board facts read from the `.kicad_pcb`, and says where to get KiCad.

## One line per client

| Client | Install |
| --- | --- |
| Claude Code | `claude mcp add --transport stdio atomx -- npx -y atomx-mcp` |
| Codex | `codex mcp add atomx -- npx -y atomx-mcp` |
| Gemini CLI | `gemini mcp add -s user atomx npx -- -y atomx-mcp` |
| VS Code (GitHub Copilot) | `code --add-mcp '{"name":"atomx","type":"stdio","command":"npx","args":["-y","atomx-mcp"]}'` |
| Claude Desktop, Cursor (`~/.cursor/mcp.json`), Devin Desktop (`~/.config/devin/mcp_config.json`) and others | the `mcpServers` entry below in the client's MCP configuration file |

```json
{ "mcpServers": { "atomx": { "command": "npx", "args": ["-y", "atomx-mcp"] } } }
```

Then ask your agent: "Check `hardware/` with AtomX".

## Optional tools

| Tool | What it adds | Where AtomX looks |
| --- | --- | --- |
| [kicad-happy](https://github.com/aklofas/kicad-happy) (MIT, Python 3.10+) | Pre-order checks: regulators and rail voltages, I²C, power-up order; the bring-up plan | `~/.atomx/vendor/kicad-happy`, or `ATOMX_KICAD_HAPPY_DIR` |
| [InteractiveHtmlBom](https://github.com/openscopeproject/InteractiveHtmlBom) (MIT, KiCad's Python) | An interactive BOM page | `~/.atomx/vendor/InteractiveHtmlBom`, or `ATOMX_IBOM_DIR` |

From a clone of the repository, `npm run vendor` fetches both at the commits AtomX pins and checks their hash. Without them the check goes on and lists what it skipped in its `environment` field.

## Settings

| Variable | Use |
| --- | --- |
| `ATOMX_API_URL` | The AtomX service called by `estimate_price`, `request_firm_quote`, `place_order` and `order_status` (default `https://app.getatomx.com`) |
| `ATOMX_DATA_DIR` | Where the checks made on this machine are kept (default `~/.atomx`) |
| `ATOMX_KICAD_CLI` | Path to `kicad-cli` |
| `ATOMX_KICAD_HAPPY_DIR`, `ATOMX_IBOM_DIR` | The optional tools |
| `GITHUB_TOKEN` | Optional, to check GitHub projects beyond GitHub's 60 requests per hour |

## Without installing anything

Paste a public GitHub link on https://app.getatomx.com: the same check runs on AtomX's server. A hosted MCP server is also at `https://mcp.getatomx.com/mcp` (Streamable HTTP); it reads public GitHub projects only, never a folder of your machine.

## Update and remove

To pin a version, write `atomx-mcp@0.3.0` in the client's entry; `atomx-mcp@latest` asks npm for the newest one each time the client starts it. To remove it, delete the `atomx` entry from your client (`claude mcp remove atomx` in Claude Code) and the folder `~/.atomx`.
