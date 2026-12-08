<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/banner-dark.svg">
  <img src="assets/banner-light.svg" alt="AtomX. Electronics factories, orderable by AI agents. Four calls: check, quote, order, track." width="100%">
</picture>

### Your agent checks a KiCad board, gets a firm quote and orders assembled boards.

Works from Claude Code, Codex, Cursor, Gemini CLI, VS Code and any MCP client, on KiCad projects drawn by anyone:<br>
you, a KiCad MCP server, text-to-cad, atopile or tscircuit.

[![npm](https://img.shields.io/npm/v/atomx-mcp?style=flat-square&color=23408E&label=atomx-mcp)](https://www.npmjs.com/package/atomx-mcp)
[![CI](https://img.shields.io/github/actions/workflow/status/orpheo28/atomx/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/orpheo28/atomx/actions/workflows/ci.yml)
[![MIT license](https://img.shields.io/badge/license-MIT-23408E?style=flat-square)](LICENSE)
[![MCP](https://img.shields.io/badge/MCP-stdio%20%C2%B7%20Streamable%20HTTP-111726?style=flat-square)](#install)
[![KiCad 8, 9, 10](https://img.shields.io/badge/KiCad-8%20%C2%B7%209%20%C2%B7%2010-314CB0?style=flat-square)](https://www.kicad.org/download/)
[![Node.js 22.13+](https://img.shields.io/badge/node-%E2%89%A522.13-1D6F45?style=flat-square)](https://nodejs.org/)
[![Specification 0.1 draft](https://img.shields.io/badge/spec-0.1%20draft-93530A?style=flat-square)](specs/atomx-spec.md)
[![GitHub stars](https://img.shields.io/github/stars/orpheo28/atomx?style=flat-square&logo=github)](https://github.com/orpheo28/atomx/stargazers)

<a href="#quick-start"><img alt="Get started" src="https://img.shields.io/badge/Get%20started-23408E?style=for-the-badge" height="36"></a>
<a href="https://app.getatomx.com"><img alt="Try it in the browser" src="https://img.shields.io/badge/Try%20it%20in%20the%20browser-111726?style=for-the-badge" height="36"></a>
<a href="specs/atomx-spec.md"><img alt="Read the specification" src="https://img.shields.io/badge/Read%20the%20spec-EDF0F8?style=for-the-badge" height="36"></a>

<br><br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/check-dark.svg">
  <img src="assets/check-light.svg" alt="An agent checks the Olimex UEXT-CH390 board with AtomX. 16 BOM lines: 6 standard, 4 to check, 1 to specify, 5 with nothing to buy. DRC 0 errors, ERC 3 errors. 8 questions, 1 blocking: which part to buy for LAN1. Outside the automatic-price frame, so a firm price and date follow within 24 business hours." width="900">
</picture>

<sub>A real check of <a href="https://github.com/OLIMEX/UEXT-CH390/tree/3482be5431e20c475a6c3001b68c04df6a78bc60/HARDWARE/UEXT-CH390_Rev.A">Olimex UEXT-CH390 Rev. A</a> (MIT), recorded in <a href="examples/olimex-uext-ch390/expected-check.json"><code>examples/</code></a>. The reasons come back in French today; they are translated and shortened here.</sub>

<br><br>

[Quick start](#quick-start) · [What it does](#what-it-does) · [How it works](#how-it-works) · [Examples](#real-results) · [For AI agents](#for-ai-agents) · [For factories](#for-factories) · [Specification](#the-specification) · [Roadmap](#roadmap) · [FAQ](#faq)

</div>

> [!NOTE]
> **Status: v0.3, early.** Live today: the check (on your machine, or in the browser at [app.getatomx.com](https://app.getatomx.com)), firm quotes within 24 business hours typed by a person at AtomX, and orders recorded, then confirmed by a person. Not built yet: connected factory formulas, automatic prices, online payment, and steps entered by the factory. No order has been delivered through AtomX yet. Each section below says what is live and what is planned.

## Quick start

```bash
claude mcp add --transport stdio atomx -- npx -y atomx-mcp
```

Then ask your agent:

> Check `hardware/` with AtomX and get me 10 assembled boards delivered to France.

The agent runs the check on your machine, shows you what to fix and the questions to settle, and asks before anything leaves your computer. Other clients: [Install](#install). Nothing to install: paste a public GitHub link on [app.getatomx.com](https://app.getatomx.com).

## What it does

Four calls, the same in the MCP server, the web page and the [specification](specs/atomx-spec.md).

| | Call | MCP tool | What you get | Today |
| :-: | --- | --- | --- | --- |
| **1** | `check` | `check_manufacturability` | Every BOM line in green, orange, red or grey, with the reason. The questions to settle before a firm quote, each with a proposed answer. Board facts, DRC and ERC with your project's rules, fabrication files, pre-order checks (rail voltages, measuring points, I²C addresses and pull-ups, power-up order) and a bring-up plan. | ✅ Live, on your machine |
| **2** | `quote` | `estimate_price`<br>`request_firm_quote` | A price per factory from that factory's own grid, with each amount tied to its row. Or a firm price and delivery date within 24 business hours (Monday to Friday, Paris time). It includes the bare board, parts, assembly, stencil, optical inspection, shipping and duties, excluding VAT. | ✅ Firm quote<br>⏳ No factory grid connected yet: `estimate_price` returns no price and points to a firm quote |
| **3** | `order` | `place_order` | Your intent to order an accepted quote, recorded. Nothing is charged or made until AtomX confirms with you. | ✅ Live, confirmed by a person |
| **4** | `track` | `order_status` | Where your request is, with the firm quote once it is ready. | ✅ Live<br>⏳ Steps entered by the factory |

An estimate never contains a made-up price: without a factory grid, there is no estimate.

## Why

Agents can draw a schematic and route a board. What breaks is the physical part:

- a connector footprint drawn backwards, which the model keeps defending;
- a switch whose pins are joined inside the part, so the boot pin sits at ground;
- an SMD transistor with a different pinout from its through-hole twin;
- a part that goes out of stock after you paid;
- rotations that differ between KiCad and the factory.

ERC and DRC pass on all of these: they prove the rules, not the board. AtomX reads the board the way a factory will, and tells you what cannot be bought or built as drawn. We checked 375 public KiCad projects, and none could be verified ready to order as published ([MANIFESTO.md](MANIFESTO.md)).

## How it works

```mermaid
flowchart LR
    subgraph machine["Your machine"]
        agent["Your agent<br/>Claude Code · Codex · Cursor"]
        mcp["atomx-mcp"]
        project[("Your KiCad project")]
        agent -->|"MCP over stdio"| mcp
        mcp -->|"kicad-cli, read only"| project
    end
    service["AtomX service<br/>app.getatomx.com"]
    factory["Factory<br/>Europe · Asia · US"]
    mcp -->|"price variables and BOM lines"| service
    mcp -.->|"project files, only with your consent"| service
    service -->|"complete order"| factory
    factory -->|"assembled boards"| you(["You"])
```

```mermaid
sequenceDiagram
    autonumber
    actor You
    participant Agent as Your agent
    participant MCP as atomx-mcp (your machine)
    participant AtomX as AtomX service
    participant Factory
    You->>Agent: Check hardware/ and get me 10 boards
    Agent->>MCP: check_manufacturability
    MCP-->>Agent: BOM in colours, questions, DRC, ERC, files
    Agent->>You: What to fix, and the questions with proposed answers
    You->>Agent: Answers, and consent to send the files
    Agent->>AtomX: request_firm_quote
    AtomX->>Factory: Files, under NDA
    AtomX-->>Agent: Firm price and date, within 24 business hours
    You->>Agent: Yes, order it
    Agent->>AtomX: place_order
    AtomX->>You: Confirmation by a person, before anything is charged
    Agent->>AtomX: order_status
```

### What leaves your machine

The MCP server runs on your computer. It reads your KiCad project in place, with the `kicad-cli` of your own KiCad, and never modifies it.

| Tool | What leaves your machine |
| --- | --- |
| `check_manufacturability` | Nothing. |
| `estimate_price` | The price variables read from the board (size, layers, parts, solder joints, sides, through-hole parts, inspection, finish) and the BOM lines (quantity, value, footprint, part number). No file, no reference designator, no project name. |
| `request_firm_quote` | The project's KiCad files (project, board, schematics, libraries, 3D models, licence; no notes, no other file), **only after you agree** that they go to the factories selected for your quote, under NDA. For a public GitHub project, only its link. |
| `place_order`, `order_status` | The ids and the fields you give. |

These four tools call the AtomX service at `https://app.getatomx.com` (set `ATOMX_API_URL` to change it). Each answer says what was sent (`sent_to_atomx`, `files_sent`). Details: [docs/privacy.md](docs/privacy.md).

## Real results

Three public projects, each pinned to a commit, checked with KiCad 10.0.8 on 3 Dec. 2026. [`examples/`](examples/) holds the recorded result of each; `npm run examples` checks them again on your machine and compares.

| Project | BOM lines | 🟢 standard | 🟠 to check | 🔴 to specify | ⚪ nothing to buy | DRC errors | ERC errors | Questions |
| --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| [Olimex UEXT-CH390 Rev. A](examples/olimex-uext-ch390/expected-check.json) (Ethernet module) | 16 | 6 | 4 | 1 | 5 | 0 | 3 | 8 (1 blocking) |
| [open-ambient-sensor](examples/open-ambient-sensor/expected-check.json) | 29 | 14 | 15 | 0 | 0 | 0 | 0 | 5 |
| [MLAB DRV10987V01](examples/mlab-drv10987v01/expected-check.json) (BLDC motor driver) | 20 | 8 | 10 | 0 | 2 | 18 | 4 | 10 |

These are not verdicts on the projects: they show what AtomX asks before ordering each board as published.

<details>
<summary><b>What a BOM line and a question look like</b> (raw JSON)</summary>

```json
{ "status": "bad", "refs": ["LAN1"], "qty": 1, "value": "RJLBC-060TC1(LPJ4013EDNL)",
  "footprint": "RJLBC-060TC1", "mpn": null, "manufacturer": null,
  "reason": "Deux références possibles dans le fichier (RJLBC-060TC1 ou LPJ4013EDNL) : à trancher avant l’achat." }
```

```json
{ "id": "ligne-alt-1-LAN1", "topic": "nomenclature", "blocking": true,
  "title": "Quelle référence acheter pour LAN1 ?",
  "proposed": "Celle qui est disponible au moment de l’achat" }
```

`request_firm_quote` takes the `check_id`, your answers and your consent, and returns an id such as `AQ-20261202-P3RGGMUF4G` to follow with `order_status`. Reasons and questions are in French for now; the pre-order checks and the bring-up plan are also in English.

</details>

## Install

You need Node.js 22.13 or newer, and [KiCad](https://www.kicad.org/download/) 8, 9 or 10, which brings `kicad-cli`. Without KiCad, the server still answers, reads the board facts from the `.kicad_pcb` and tells you where to get KiCad.

<details open>
<summary><b>Claude Code</b></summary>

```bash
claude mcp add --transport stdio atomx -- npx -y atomx-mcp
```

</details>

<details>
<summary><b>Codex</b></summary>

```bash
codex mcp add atomx -- npx -y atomx-mcp
```

or in `~/.codex/config.toml`:

```toml
[mcp_servers.atomx]
command = "npx"
args = ["-y", "atomx-mcp"]
```

</details>

<details>
<summary><b>Gemini CLI</b></summary>

```bash
gemini mcp add -s user atomx npx -- -y atomx-mcp
```

</details>

<details>
<summary><b>VS Code (GitHub Copilot)</b></summary>

```bash
code --add-mcp '{"name":"atomx","type":"stdio","command":"npx","args":["-y","atomx-mcp"]}'
```

</details>

<details>
<summary><b>Cursor, Claude Desktop, Devin Desktop and other clients</b></summary>

Add this entry to the client's MCP configuration file (Cursor: `~/.cursor/mcp.json`; Claude Desktop: `claude_desktop_config.json`; Devin Desktop, formerly Windsurf: `~/.config/devin/mcp_config.json`):

```json
{ "mcpServers": { "atomx": { "command": "npx", "args": ["-y", "atomx-mcp"] } } }
```

</details>

<details>
<summary><b>Hosted server, nothing to install</b></summary>

`https://mcp.getatomx.com/mcp` (Streamable HTTP). It reads public GitHub projects only, never a folder on your machine. The same check runs at [app.getatomx.com](https://app.getatomx.com), which also reads Gerber, BOM and placement files from other tools (Altium, Eagle, Fusion).

</details>

<details>
<summary><b>Optional tools</b> (pre-order checks and interactive BOM)</summary>

The pre-order checks use [kicad-happy](https://github.com/aklofas/kicad-happy) (MIT, Python 3.10+), and the interactive BOM uses [InteractiveHtmlBom](https://github.com/openscopeproject/InteractiveHtmlBom) (MIT, KiCad's Python). Put them in `~/.atomx/vendor/kicad-happy` and `~/.atomx/vendor/InteractiveHtmlBom`, or point `ATOMX_KICAD_HAPPY_DIR` and `ATOMX_IBOM_DIR` at them. From a clone of this repository, `npm run vendor` fetches both at their pinned commits. Without them, the check goes on and says what it skipped (`environment` in its answer).

</details>

**Skills.** [`skills/atomx/`](skills/atomx/SKILL.md) tells any agent how to read a check, report it and request a quote. [`skills/text-to-cad/atomx/`](skills/text-to-cad/atomx/SKILL.md) is the same skill for [text-to-cad](https://github.com/earthtojake/text-to-cad), with its `cad` tool.

**Update and remove.** `atomx-mcp@0.3.0` pins a version; `atomx-mcp@latest` takes the newest each time the client starts it. To remove AtomX, delete the `atomx` entry from your client (`claude mcp remove atomx` in Claude Code) and the folder `~/.atomx`. More in [docs/install.md](docs/install.md).

### Settings

| Variable | Use |
| --- | --- |
| `ATOMX_API_URL` | The AtomX service (default `https://app.getatomx.com`) |
| `ATOMX_DATA_DIR` | Where the checks made on this machine are kept (default `~/.atomx`) |
| `ATOMX_KICAD_CLI` | Path to `kicad-cli` when KiCad is not in a standard place |
| `ATOMX_KICAD_HAPPY_DIR`, `ATOMX_IBOM_DIR` | The optional tools, when not in `~/.atomx/vendor` |
| `GITHUB_TOKEN` | Optional: raises GitHub's limit when you check a GitHub project (60 requests per hour without it) |

## For AI agents

If you are an AI agent reading this repository, this section is for you. The short version is in [`llms.txt`](llms.txt).

```yaml
name: atomx
what: checks a KiCad board, quotes it and orders assembled boards from a factory; it does not design boards
install: npx -y atomx-mcp                  # MCP server over stdio, runs on the user's machine
hosted: https://mcp.getatomx.com/mcp       # Streamable HTTP, public GitHub projects only
tools:
  check_manufacturability: reads a KiCad project (local folder or GitHub link); sends nothing
  estimate_price: price per factory from that factory's grid; no grid means no price
  request_firm_quote: firm price and date within 24 business hours; needs the user's consent to send files
  place_order: records the user's intent for an accepted quote; never charges
  order_status: where a request or an order is
machine_readable:
  - llms.txt
  - packages/mcp/server.json
  - specs/schemas/*.schema.json
  - skills/atomx/SKILL.md
  - examples/*/expected-check.json
```

**Rules.**

1. Run `check_manufacturability` first. Show the user the red and orange lines with their reasons, and the questions with their proposed answers.
2. Never invent a part number. A part AtomX cannot prove comes back as a question with a proposed answer: ask the user.
3. Ask the user before sending files for a firm quote, and before placing an order.
4. You can prepare an order; a person approves it. `place_order` never charges.
5. A `null` value is unknown, never zero.
6. Some countries and parties are excluded by sanctions, and defense-controlled boards are built in the EU only.

## For factories

AtomX makes a factory orderable by AI agents without exposing its prices. The [specification](specs/atomx-spec.md) says what each side can rely on:

- **The factory keeps its price.** A quote is the factory's own formula applied to a board. AtomX compares regions, not neighbouring factories, and runs no bidding.
- **The formula never leaves its host.** The host evaluates it and returns a price; no call returns a coefficient. The format is public, so a factory can host its own formula and answer the four calls itself.
- **Orders arrive complete.** Ready-to-build files (Gerber and drill files, the BOM with part numbers, placement with corrected rotations, the bring-up plan) and an exact expected total. A person approves every order.
- **The track record is counted, not declared.** On-time deliveries are counted from the orders the host carried.

Today no factory formula is connected, and a person at AtomX types every price. If you run an SMT line and want your price to be quotable by agents, [open an issue](https://github.com/orpheo28/atomx/issues/new). More in [docs/factories.md](docs/factories.md).

## The specification

[`specs/atomx-spec.md`](specs/atomx-spec.md), version 0.1, a draft of 8 Dec. 2026: how an electronics factory becomes orderable by an AI agent.

| Object | What it holds | Schema |
| --- | --- | --- |
| **Factory** | A public record (processes, capabilities, inspection, frame, lead time, track record, endpoint) and a private part that is never returned (formula, free weeks, stock) | [`factory.schema.json`](specs/schemas/factory.schema.json) |
| **Quote** | One board, one quantity, one factory, one delivery country: an exact total that stays the same until `valid_until` | [`quote.schema.json`](specs/schemas/quote.schema.json) |
| **Order** | An accepted quote with its expected total. It is refused if the total has changed, and the same idempotency key never creates two orders | [`order.schema.json`](specs/schemas/order.schema.json) |

Formula format: [`formula.schema.json`](specs/schemas/formula.schema.json). Examples with fictional values: [`specs/examples/`](specs/examples/). The public price frame and quote terms: [`frame.json`](specs/frame.json) and [`quote-terms.md`](specs/quote-terms.md).

## Add an "Order this board" button to your project

If your open hardware project is on GitHub, [app.getatomx.com/lien](https://app.getatomx.com/lien) makes a button for its README. It opens the quote page with your repository already read, and keeps your identifier with the request:

```markdown
[![Commander cette carte avec AtomX](https://app.getatomx.com/commander-avec-atomx.svg)](https://app.getatomx.com/?github=<your-repository-link>&ref=<your-id>)
```

The button's label is in French for now.

## Roadmap

- [x] The check on your machine (MCP over stdio) and in the browser
- [x] A hosted MCP server for public GitHub projects
- [x] A firm quote within 24 business hours; orders recorded and confirmed by a person
- [x] The "Order this board" button for open hardware READMEs
- [x] Specification 0.1 (draft): three objects, four calls, the formula format
- [ ] The first factory formula hosted, and an automatic price inside the frame (SMD only, 2 to 4 layers, up to 100 boards, at most 60 different parts)
- [ ] The changes that lower the price or the lead time, returned with each quote
- [ ] Approval by link and payment, for an exact total
- [ ] Steps entered by the factory, and a public on-time record per factory
- [ ] A public registry of factories
- [ ] Specification 0.2: customs, compliance, traceability
- [ ] Mechanical parts

## What is in this repository

```text
.
├── packages/
│   ├── mcp/         atomx-mcp, the MCP server published on npm
│   └── check/       AtomX Check: KiCad reading, BOM statuses and questions, DRC and ERC,
│                    pre-order checks, bring-up plan, files per factory with verified rotations
├── skills/          the AtomX skill, and its version for text-to-cad
├── specs/           specification 0.1 (draft), JSON Schemas, the public frame and quote terms
├── examples/        three public projects and their recorded check
├── docs/            install, check, quote, order, factories, privacy
├── assets/          the pictures of this README
├── llms.txt         this repository, summarised for language models
└── MANIFESTO.md     why we build AtomX
```

Not in this repository: the AtomX service itself (the factories' prices and grids, the pricing engine, the quote page, requests and orders, the factory workshop, sanctions screening, alerts and hosting). The tool is open; the data the work creates stays with AtomX.

## What is free

The MCP server, the check, the skills, the specification and the factory rules are open source (MIT) and free, and they stay free for factories too. You pay only when you order boards, at one price that includes the bare board, parts, assembly, stencil, optical inspection, shipping and duties, excluding VAT. No distributor price or stock is shown; the price you see is AtomX's.

## FAQ

<details>
<summary><b>Is this a PCB design tool?</b></summary>

No. Design with whatever you like. AtomX starts once the board is drawn.

</details>

<details>
<summary><b>Is AtomX a factory?</b></summary>

No. AtomX owns no factory. It has boards made by factories in Europe, Asia and the US, and answers for the order.

</details>

<details>
<summary><b>Why not order from JLCPCB directly?</b></summary>

You can, and JLCPCB is one of the factories AtomX can use. AtomX helps when you need more: a factory outside China, parts JLCPCB does not stock, one firm price and date, or a production run.

</details>

<details>
<summary><b>Can my agent order without me?</b></summary>

No. An agent can prepare an order; a person approves it, and nothing is charged or made until AtomX confirms with you.

</details>

<details>
<summary><b>Where do my files go?</b></summary>

Nowhere, for a check. For a firm quote, they go to AtomX and then only to the factories selected for your order, under NDA, and only with your consent. AtomX keeps them 30 days, then deletes them, unless a quote or an order on them is in progress.

</details>

<details>
<summary><b>My board is not in KiCad.</b></summary>

The MCP server reads KiCad projects (8, 9 and 10). In the browser, [app.getatomx.com](https://app.getatomx.com) also reads Gerber, BOM and placement files from Altium, Eagle, Fusion and other tools.

</details>

## Contributing

Add a part, a factory rule or a skill: [CONTRIBUTING.md](CONTRIBUTING.md). Each factory rule comes with its proof, such as the factory's preview or its published rules.

```bash
git clone https://github.com/orpheo28/atomx.git && cd atomx
npm ci && npm test        # Node.js 24 for development; the published package runs on 22.13+
```

Report a vulnerability privately: [SECURITY.md](SECURITY.md). Why we build this: [MANIFESTO.md](MANIFESTO.md).

## Licence and credits

MIT, see [LICENSE](LICENSE). AtomX runs [KiCad](https://www.kicad.org/) (GPL) as a separate program, which is not part of this repository. It also uses [kicad-happy](https://github.com/aklofas/kicad-happy), [InteractiveHtmlBom](https://github.com/openscopeproject/InteractiveHtmlBom), and the JLCPCB rotation rules of Fabrication-Toolkit and kicad-jlcpcb-tools: see [THIRD_PARTY.md](THIRD_PARTY.md).

<div align="center">
<br>
<sub>If AtomX saved you a respin, a ⭐ helps other hardware teams find it.</sub>
</div>
