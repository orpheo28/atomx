# AtomX

**Your agent designed the board. AtomX checks it, prices it, gets a firm quote and orders it.**

Works with Claude Code, Codex, Cursor, Gemini CLI, VS Code and any MCP client. Works on KiCad projects, whatever drew them: you, KiCad MCP servers, text-to-cad, atopile, tscircuit.

```bash
claude mcp add --transport stdio atomx -- npx -y atomx-mcp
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

The MCP server runs on your computer. It reads your KiCad project in place, with the `kicad-cli` of your own KiCad, and never modifies it.

| Tool | What leaves your machine |
| --- | --- |
| `check_manufacturability` | Nothing. |
| `estimate_price` | The price variables read in the board (size, layers, parts, solder joints, sides, through-hole parts, inspection, finish) and the BOM lines (quantity, value, footprint, part number). No file, no reference designator, no project name. |
| `request_firm_quote` | The project's KiCad files (project, board, schematics, libraries, 3D models, licence; no notes, no other file), **only after you agree** that they go to the factories selected for your quote, under NDA. For a public GitHub project, only its link. |
| `place_order`, `order_status` | The ids and the fields you give. |

These four tools call the AtomX service at `https://app.getatomx.com` (`ATOMX_API_URL` to change it). Each answer says what was sent (`sent_to_atomx`, `files_sent`). Details: [docs/privacy.md](docs/privacy.md).

## What it does

| Tool | What you get |
| --- | --- |
| `check_manufacturability` | Every BOM line in red, orange, green or grey, with the reason; the questions to settle before a firm quote, each with a proposed answer; board facts; DRC and ERC with your project's rules; fabrication files; pre-order checks (rail voltages, measuring points, I²C addresses and pull-ups, power-up order) and a bring-up plan |
| `estimate_price` | A price per factory, from the price grid each factory gave AtomX: every amount names its grid row, with the delivery date, shipping and duties when the grid has them. Inside a factory's firm frame the price is guaranteed; otherwise AtomX answers with a firm quote within 24 business hours. Parts and VAT are never in an estimate. Without a factory grid there is no estimate, never a made-up price |
| `request_firm_quote` | A firm price and delivery date from AtomX within 24 business hours (Monday to Friday, Paris time). The price includes the bare board, parts, assembly, stencil, optical inspection, shipping and duties, excluding VAT |
| `place_order` | Records your intent to order. Nothing is charged or made until AtomX confirms with you |
| `order_status` | Where your request is, with the firm quote once it is ready |

> **Status: v0.3.** A person at AtomX reviews every quote request and order. No factory price grid is connected yet: until one is, `estimate_price` returns no price and points to a firm quote.

Docs: [install](docs/install.md), [check](docs/check.md), [quote](docs/quote.md), [order](docs/order.md), [factories](docs/factories.md), [privacy](docs/privacy.md). The same pages are at https://app.getatomx.com/docs.

## Install

Node.js 22.13 or newer, and [KiCad](https://www.kicad.org/download/) 8, 9 or 10 (it brings `kicad-cli`). Without KiCad the server still answers, reads the board facts from the `.kicad_pcb`, and tells you where to get KiCad.

**Claude Code**

```bash
claude mcp add --transport stdio atomx -- npx -y atomx-mcp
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

**Cursor, Claude Desktop, Devin Desktop (formerly Windsurf) and other clients:** add the usual `mcpServers` entry to the client's MCP configuration file (Claude Desktop: `claude_desktop_config.json`; Cursor: `~/.cursor/mcp.json`; Devin Desktop: `~/.config/devin/mcp_config.json`).

```json
{ "mcpServers": { "atomx": { "command": "npx", "args": ["-y", "atomx-mcp"] } } }
```

**Optional tools.** The pre-order checks use [kicad-happy](https://github.com/aklofas/kicad-happy) (MIT, Python 3.10+) and the interactive BOM uses [InteractiveHtmlBom](https://github.com/openscopeproject/InteractiveHtmlBom) (MIT, KiCad's Python). Put them in `~/.atomx/vendor/kicad-happy` and `~/.atomx/vendor/InteractiveHtmlBom`, or point `ATOMX_KICAD_HAPPY_DIR` and `ATOMX_IBOM_DIR` at them; from a clone of this repository, `npm run vendor` fetches both at their pinned commits. Without them the check goes on and says what it skipped (`environment` in its answer).

**Skills.** [`skills/atomx/`](skills/atomx/SKILL.md) tells any agent how to read a check, report it and request a quote. [`skills/text-to-cad/atomx/`](skills/text-to-cad/atomx/SKILL.md) is the same skill for [text-to-cad](https://github.com/earthtojake/text-to-cad), with its `cad` tool.

## Example

> Check https://github.com/OLIMEX/UEXT-CH390/tree/3482be5431e20c475a6c3001b68c04df6a78bc60/HARDWARE/UEXT-CH390_Rev.A with AtomX, then request a firm quote for 25 assembled boards delivered to France.

`check_manufacturability` reads the project with KiCad in a few seconds and returns its BOM lines with a colour and a reason each, for example:

```json
{ "status": "bad", "refs": ["LAN1"], "value": "RJLBC-060TC1(LPJ4013EDNL)",
  "reason": "Deux références possibles dans le fichier (RJLBC-060TC1 ou LPJ4013EDNL) : à trancher avant l’achat." }
```

and the questions to settle, each with a proposed answer. `request_firm_quote` takes the `check_id`, the answers and your consent, and returns an id such as `AQ-20261202-P3RGGMUF4G` to follow with `order_status`. Reasons and questions are in French for now; the pre-order checks and the bring-up plan are also in English.

[`examples/`](examples/) holds three public projects at a pinned commit with the result `check` gives for each; `npm run examples` checks them again on your machine and compares.

## Settings

| Variable | Use |
| --- | --- |
| `ATOMX_API_URL` | The AtomX service (default `https://app.getatomx.com`) |
| `ATOMX_DATA_DIR` | Where the local checks are kept (default `~/.atomx`) |
| `ATOMX_KICAD_CLI` | Path to `kicad-cli` when KiCad is not in a standard place |
| `ATOMX_KICAD_HAPPY_DIR`, `ATOMX_IBOM_DIR` | The optional tools, when not in `~/.atomx/vendor` |
| `GITHUB_TOKEN` | Optional: raises GitHub's limit when you check a GitHub project (60 requests per hour without it) |

## What is in this repository

| Folder | What |
| --- | --- |
| [`packages/mcp`](packages/mcp) | The MCP server published on npm as `atomx-mcp` |
| [`packages/check`](packages/check) | AtomX Check: the KiCad reading, BOM statuses and questions, DRC and ERC, pre-order checks with kicad-happy, bring-up plan, files per factory with verified rotations, the local store of checks, and the contract of the AtomX service API |
| [`skills`](skills) | The AtomX skill, and its version for text-to-cad |
| [`specs`](specs) | The public frame and rules: guaranteed-price frame, factory rules, delivery countries, quote terms (also at https://app.getatomx.com/specs/frame.json); and the draft specification 0.1, [`specs/atomx-spec.md`](specs/atomx-spec.md): three objects (factory, quote, order), four calls, schemas and examples |
| [`examples`](examples) | Three public projects and the expected result of `check` |
| [`docs`](docs) | Install, check, quote, order, factories, privacy |

Not in this repository: the AtomX service itself (the factories' prices and grids, the pricing engine, the quote page, the requests and orders, the factory workshop, sanctions screening, alerts, hosting). The tool is open; the data the work creates stays with AtomX.

## Not built yet

These are planned and do not exist in this repository today: a registry of parts and circuit blocks with their proof, a public page and an "Order this board" badge for your README, step-by-step tracking after the order is confirmed. They will be listed here when they ship.

## What is free and what is not

The MCP server, the check, the skills and the factory rules are open source (MIT) and free. You pay only when you order boards: the price includes the bare board, parts, assembly, stencil, optical inspection, shipping and duties, excluding VAT. No distributor price or stock is shown; the price you see is AtomX's.

## Built with it

A gallery of boards people received, with their files. Empty until the first boards arrive.

## FAQ

**Is this a PCB design tool?** No. Design with whatever you like. AtomX starts when the board is drawn.

**Why not order from JLCPCB directly?** You can, and JLCPCB is one of the factories AtomX can use. AtomX helps when you need more: a factory outside China, parts JLCPCB does not stock, one firm price and date, a series.

**Where do my files go?** Nowhere for a check. For a firm quote, to AtomX and then only to the factories selected for your order, under NDA, and only with your consent. AtomX keeps them 30 days, then deletes them, unless a quote or an order on them is in progress.

## Contributing, security, licence

Add a part, a factory rule or a skill: [CONTRIBUTING.md](CONTRIBUTING.md). Report a vulnerability privately: [SECURITY.md](SECURITY.md). Why we build this: [MANIFESTO.md](MANIFESTO.md).

MIT, see [LICENSE](LICENSE). KiCad (GPL) is called as a separate program and is not part of this repository; the other programs AtomX runs are in [THIRD_PARTY.md](THIRD_PARTY.md).
