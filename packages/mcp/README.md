# AtomX

**AtomX connects electronics factories to AI agents. Your team gets a firm price and its boards delivered; the factory gets a complete, paid order.** Four verbs: `check`, `quote`, `order`, `track`.

Works with Claude Code, Codex, Cursor, Gemini CLI, VS Code and any MCP client. Works on KiCad projects, whatever drew them: you, KiCad MCP servers, text-to-cad, atopile, tscircuit.

```bash
claude mcp add atomx -- npx -y atomx-mcp
```

Then ask your agent:

> Check `hardware/` and get me 10 assembled boards.

## Why

Agents can draw a schematic and route a board. What breaks is the physical part:

- a connector footprint drawn backwards, that the model keeps defending;
- a switch whose pins are joined inside the part, so the boot pin sits at ground;
- an SMD transistor with a different pinout than its through-hole twin;
- a part that is out of stock after you paid;
- rotations that differ between KiCad and the factory.

ERC and DRC pass on all of these. They prove the rules, not the board. AtomX reads the board the way a factory will, and tells you what it cannot buy or build as drawn.

## Your files stay on your machine

The server runs on your computer. It reads your KiCad project in place, with the `kicad-cli` of your own KiCad, and never modifies it.

| Tool | What leaves your machine |
| --- | --- |
| `check` | Nothing. |
| `quote` | The price variables read in the board (size, layers, parts, feeder positions, solder joints, sides, through-hole parts, large parts, inspection, finish, copper) and the BOM lines (quantity, value, footprint, part number, manufacturer, status). No file, no reference designator, no project name. With `request_firm: true`, also the project's KiCad files (project, board, schematics, libraries, 3D models, licence; no notes, no other file), **only after you agree** that they go to the factories selected for your quote, one at a time (no factory has signed a confidentiality agreement yet). For a public GitHub project, only its link. |
| `order`, `track` | The ids and the fields you give. |

These three tools call the AtomX service at `https://app.getatomx.com` (`ATOMX_API_URL` to change it). Each answer says what was sent (`sent_to_atomx`, `files_sent`).

## What it does

Four tools, named after the four calls of the [AtomX specification](https://github.com/orpheo28/atomx/blob/main/specs/atomx-spec.md).

| Tool | What you get |
| --- | --- |
| `check` | Every BOM line in red, orange, green or grey, with the reason; the questions to settle before a firm quote, each with a proposed answer; board facts; DRC and ERC with your project's rules; fabrication files; pre-order checks (rail voltages, measuring points, I²C addresses and pull-ups, power-up order) and a bring-up plan |
| `quote` | A price per factory at once, from each factory's own formula: every amount names its source. Each price says how firm it is: `guaranteed` (inside the frame the factory accepted in writing; held 3 days), `to_confirm` (outside it: the factory confirms within 24 hours, otherwise the request goes to the next factory or the quote expires) or `estimate` (the formula's price, held by nobody yet). With `request_firm: true` and your consent, it also records the firm request; it reaches a factory once AtomX's factory inbox is open. Without a factory formula there is no price, never a made-up one |
| `order` | Records the order of a quoted board. You approve it, never an agent; nothing is charged or made yet |
| `track` | Where your check, request or order is, with the firm quote once the factory has confirmed it |

On a factory's own quote link, the price is the factory's, with nothing added; on the AtomX network, the total includes AtomX's margin and the factory receives its full price. Each factory's proven status (`connected`, `price_proven`, `order_proven`, `on_time_proven`, `held_back`) is computed from real orders, never declared.

> **Status: v0.4, early.** No person at AtomX prices, reviews or routes a request. No factory has accepted its frame in writing yet, so every price is an `estimate`. Without a key, the live service: a firm request reaches a factory only once AtomX's factory inbox is open (until then `quote` says `factory_inbox_off`), and nothing is made or paid yet. With an `atx_test_` key, the whole path runs in the sandbox, apart from the live service.
>
> **Renamed in 0.4.0.** The tools of 0.3 (`check_manufacturability`, `estimate_price`, `request_firm_quote`, `place_order`, `order_status`) still answer, as deprecated aliases, until 0.5.0.

## Install

Node.js 24 or newer, and [KiCad](https://www.kicad.org/download/) 8, 9 or 10 (it brings `kicad-cli`). Without KiCad the server still answers, reads the board facts from the `.kicad_pcb`, and tells you where to get KiCad.

**Claude Code**

```bash
claude mcp add atomx -- npx -y atomx-mcp
```

**Codex**

```bash
codex mcp add atomx -- npx -y atomx-mcp
```

or in `~/.codex/config.toml`:

```toml
[mcp_servers.atomx]
command = "npx"
args = ["-y", "atomx-mcp"]
```

**Gemini CLI**

```bash
gemini mcp add -s user atomx npx -- -y atomx-mcp
```

**VS Code (GitHub Copilot)**

```bash
code --add-mcp '{"name":"atomx","type":"stdio","command":"npx","args":["-y","atomx-mcp"]}'
```

**Cursor:** [Add to Cursor](cursor://anysphere.cursor-deeplink/mcp/install?name=atomx&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsImF0b214LW1jcCJdfQ%3D%3D) (the link carries `{"command":"npx","args":["-y","atomx-mcp"]}` in base64), or the entry below in `~/.cursor/mcp.json`.

**Claude Desktop, Devin Desktop (formerly Windsurf) and other clients:** add the usual `mcpServers` entry to the client's MCP configuration file (Claude Desktop: `claude_desktop_config.json`; Cursor: `~/.cursor/mcp.json`; Devin Desktop: `~/.config/devin/mcp_config.json`).

```json
{ "mcpServers": { "atomx": { "command": "npx", "args": ["-y", "atomx-mcp"] } } }
```

**Optional tools.** The pre-order checks use [kicad-happy](https://github.com/aklofas/kicad-happy) (MIT, Python 3.10+) and the interactive BOM uses [InteractiveHtmlBom](https://github.com/openscopeproject/InteractiveHtmlBom) (MIT, KiCad's Python). Put them in `~/.atomx/vendor/kicad-happy` and `~/.atomx/vendor/InteractiveHtmlBom`, or point `ATOMX_KICAD_HAPPY_DIR` and `ATOMX_IBOM_DIR` at them. Without them the check goes on and says what it skipped (`environment` in its answer).

## Example

> Check https://github.com/OLIMEX/UEXT-CH390/tree/3482be5431e20c475a6c3001b68c04df6a78bc60/HARDWARE/UEXT-CH390_Rev.A with AtomX, then request a firm quote for 25 assembled boards delivered to France.

`check` reads the project with KiCad in a few seconds and returns its BOM lines with a colour and a reason each, for example:

```json
{ "status": "bad", "refs": ["LAN1"], "value": "RJLBC-060TC1(LPJ4013EDNL)",
  "reason": "Two possible part numbers in the file (RJLBC-060TC1 or LPJ4013EDNL): to settle before buying." }
```

and the questions to settle, each with a proposed answer. `quote` with `request_firm: true` takes the `check_id`, the answers and your consent, and returns an id such as `AQ-20261202-P3RGGMUF4G` to follow with `track`. Reasons, questions, pre-order checks and the bring-up plan are in English.

## Settings

| Variable | Use |
| --- | --- |
| `ATOMX_API_URL` | The AtomX service (default `https://app.getatomx.com`) |
| `ATOMX_API_KEY` | Optional API key: `atx_live_…` raises the limits, `atx_test_…` uses the sandbox |
| `ATOMX_DATA_DIR` | Where the local checks are kept (default `~/.atomx`) |
| `ATOMX_KICAD_CLI` | Path to `kicad-cli` when KiCad is not in a standard place |
| `ATOMX_KICAD_HAPPY_DIR`, `ATOMX_IBOM_DIR` | The optional tools, when not in `~/.atomx/vendor` |
| `GITHUB_TOKEN` | Optional: raises GitHub's limit when you check a GitHub project (60 requests per hour without it) |

## What is free and what is not

The MCP server is open source (MIT) and free. Checking and quoting are free. You will pay only when you order boards, at one total: what it includes is said by each firm quote, shipping and duties are estimates or unknown, duties are in it only when the customs classification is sure, and VAT is excluded. Payment does not exist yet. On a factory's own link, that total is the factory's price; on the AtomX network, it includes AtomX's margin. AtomX names no distributor and shows no distributor's price or stock figure: only whether a line is in stock, and one subtotal for the lines in stock.

## FAQ

**Is this a PCB design tool?** No. Design with whatever you like. AtomX starts when the board is drawn.

**Why not order from JLCPCB directly?** You can, and for many prototypes it is the right choice. AtomX is built for what one fab's checkout does not give you: the board checked before the order, one price and date per factory from its own formula, and the same four calls from any agent. No JLCPCB price is connected to AtomX.

**Where do my files go?** Nowhere for a check made by this local server. For a firm quote, to AtomX and then only to the factories selected for your request, one at a time, and only with your consent. No factory has signed a confidentiality agreement yet. AtomX keeps them 30 days, then deletes them, unless a quote or an order on them is in progress.

## Source, docs and skills

https://github.com/orpheo28/atomx: the source of this package and of the check, the AtomX skills (for any agent, and for text-to-cad), the public factory rules and examples. Docs: https://app.getatomx.com/docs.

## Licence

MIT, see [LICENSE](LICENSE). KiCad (GPL) is called as a separate program and is not part of this package.
