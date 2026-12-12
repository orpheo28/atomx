<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/banner-dark.svg">
  <img src="assets/banner-light.svg" alt="AtomX. Electronics factories, orderable by AI agents. Four calls: check, quote, order, track." width="100%">
</picture>

## Let AI agents order hardware.

Your agent sends the board. It gets a firm price from the factory's own formula, and orders when you approve. The boards arrive on the date.<br>
**Pilot: one factory. Prices are estimates until it accepts its frame in writing.**

### AtomX connects electronics factories to AI agents.<br>Your team gets a firm price and its boards delivered; the factory gets a complete, paid order.

Works from Claude Code, Codex, Cursor, Gemini CLI, VS Code and any MCP client, on KiCad projects drawn by anyone:<br>
you, a KiCad MCP server, text-to-cad, atopile or tscircuit.

[![CI](https://img.shields.io/github/actions/workflow/status/orpheo28/atomx/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/orpheo28/atomx/actions/workflows/ci.yml)
[![MIT license](https://img.shields.io/badge/license-MIT-23408E?style=flat-square)](LICENSE)
[![MCP](https://img.shields.io/badge/MCP-stdio%20%C2%B7%20Streamable%20HTTP-111726?style=flat-square)](#install)
[![KiCad 8, 9, 10](https://img.shields.io/badge/KiCad-8%20%C2%B7%209%20%C2%B7%2010-314CB0?style=flat-square)](https://www.kicad.org/download/)
[![Node.js 24+](https://img.shields.io/badge/node-%E2%89%A524-1D6F45?style=flat-square)](https://nodejs.org/)
[![Specification 0.1 draft](https://img.shields.io/badge/spec-0.1%20draft-93530A?style=flat-square)](specs/atomx-spec.md)
[![GitHub stars](https://img.shields.io/github/stars/orpheo28/atomx?style=flat-square&logo=github)](https://github.com/orpheo28/atomx/stargazers)

<a href="#quick-start"><img alt="Get started" src="https://img.shields.io/badge/Get%20started-23408E?style=for-the-badge" height="36"></a>
<a href="https://app.getatomx.com"><img alt="Try it in the browser" src="https://img.shields.io/badge/Try%20it%20in%20the%20browser-111726?style=for-the-badge" height="36"></a>
<a href="specs/atomx-spec.md"><img alt="Read the specification" src="https://img.shields.io/badge/Read%20the%20spec-EDF0F8?style=for-the-badge" height="36"></a>

<br><br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/check-dark.svg">
  <img src="assets/check-light.svg" alt="An agent checks the Olimex UEXT-CH390 board with AtomX. 16 BOM lines: 6 standard, 4 to check, 1 to specify, 5 with nothing to buy. DRC 0 errors, ERC 3 errors. 8 questions, 1 blocking: which part to buy for LAN1. Outside the frame of the guaranteed price, so the price is to be confirmed by the factory within 24 hours." width="900">
</picture>

<sub>A real check of <a href="https://github.com/OLIMEX/UEXT-CH390/tree/3482be5431e20c475a6c3001b68c04df6a78bc60/HARDWARE/UEXT-CH390_Rev.A">Olimex UEXT-CH390 Rev. A</a> (MIT), recorded in <a href="examples/olimex-uext-ch390/expected-check.json"><code>examples/</code></a>. The reasons are shortened here.</sub>

<br><br>

[Quick start](#quick-start) · [What it does](#what-it-does) · [How it works](#how-it-works) · [Examples](#real-results) · [For AI agents](#for-ai-agents) · [For factories](#for-factories) · [Specification](#the-specification) · [Roadmap](#roadmap) · [FAQ](#faq)

</div>

> [!NOTE]
> **Status: v0.4, early.** Live today: the check (on your machine, or in the browser at [app.getatomx.com](https://app.getatomx.com)); the price from a factory's own formula, at once, as an `estimate`, once that formula is loaded; a firm request, recorded with your consent; orders in the sandbox, approved by link and never paid; an [HTTP API](docs/api.md) with a sandbox. **The factories connected on a given day are listed at [app.getatomx.com/usines](https://app.getatomx.com/usines) (JSON: [`/api/v1/factories`](https://app.getatomx.com/api/v1/factories))**; without one, the service returns no price. No person at AtomX prices or reviews a board: prices come from code. Not live yet: sending a firm request to a factory (until AtomX's factory inbox is open, it stays at AtomX with the status `factory_inbox_off`), a guaranteed price (it needs a factory that accepted its frame in writing), payment, and steps entered by a real factory. No order has been delivered through AtomX yet. Each section below says what is live and what is planned.

## Quick start

```bash
claude mcp add atomx -- npx -y atomx-mcp
```

[<img src="https://cursor.com/deeplink/mcp-install-dark.svg" alt="Add to Cursor" height="32">](cursor://anysphere.cursor-deeplink/mcp/install?name=atomx&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsImF0b214LW1jcCJdfQ%3D%3D) · Codex: `codex mcp add atomx -- npx -y atomx-mcp` · Any MCP client: the [JSON entry](#install)

Nothing to install: the hosted server, `claude mcp add --transport http atomx https://mcp.getatomx.com/mcp` (public GitHub projects only).

Then ask your agent:

> Check `hardware/` with AtomX and get me 10 assembled boards delivered to France.

The agent runs the check on your machine, shows you what to fix and the questions to settle, and asks before anything leaves your computer. Other clients: [Install](#install). Nothing to install: paste a public GitHub link on [app.getatomx.com](https://app.getatomx.com).

## What it does

Four calls, the same in the MCP server, the web page and the [specification](specs/atomx-spec.md). The MCP tools carry the same names.

| | Call | What you get | Today |
| :-: | --- | --- | --- |
| **1** | `check` | Every BOM line in green, orange, red or grey, with the reason. The questions to settle before a firm quote, each with a proposed answer. Board facts, DRC and ERC with your project's rules, fabrication files, pre-order checks (rail voltages, measuring points, I²C addresses and pull-ups, power-up order) and a bring-up plan. | ✅ Live, on your machine |
| **2** | `quote` | A price per factory, at once, from that factory's own formula, with each amount tied to its source, and how firm it is. With `request_firm: true` and your consent, the firm request is recorded for the factories that can build the board. Each firm quote says what its price includes; shipping and duties are estimates when a source exists, otherwise unknown; VAT is excluded. | ✅ The formula's price, as an `estimate`; the firm request, recorded<br>⏳ Sending it to a factory: AtomX's factory inbox is not open yet (`factory_inbox_off`)<br>⏳ A `guaranteed` price: no factory has accepted its frame in writing yet |
| **3** | `order` | The order of a quoted board, recorded with its one approval link. The user approves it; an agent cannot. | ✅ Live, in the sandbox: approval by link, nothing is charged or made<br>⏳ Payment |
| **4** | `track` | Where your request or order is, with the firm quote once the factory has confirmed it. | ✅ Live<br>⏳ Steps entered by the factory |

**Two levels of firmness.** The price is always computed at once, by code, from the factory's own formula. How firm it is depends on the factory's frame:

| | When | What you get |
| --- | --- | --- |
| **Firm at once** (`guaranteed`) | Inside the frame the factory accepted in writing: SMD, 2 to 4 layers, 15 to 90 cm², at most 60 different parts, up to the factory's ceiling (100 boards to start), every part in stock | A guaranteed price, held 3 days |
| **Firm within 24 hours** (`to_confirm`) | Outside the frame, including any quantity above the ceiling | The formula's price at once, marked as an estimate; the factory confirms within 24 calendar hours, or the request goes to the next factory that can build the board, or the quote expires |

While a factory has not accepted a frame in writing, which is the case of every factory today, its price is an `estimate` that nobody holds yet. A value nobody knows is unknown, never a made-up price: without a factory formula, there is no price.

**Two sides, two modes.**

| | On the factory's own link | On the AtomX network |
| --- | --- | --- |
| Who sells | The factory | AtomX |
| The price | The factory's price, with nothing added | The factory's price plus AtomX's margin of 15 %, included in the guaranteed price and paid by the customer, in one total |
| What AtomX takes | Nothing | The margin, from the customer. The factory receives its full price |

**Proven status.** Each factory's status (`connected`, `price_proven`, `order_proven`, `on_time_proven`, `held_back`) is computed by code from real quotes and deliveries, never declared by the factory. A `listed` factory is the exception: it accepted a public record of what it declares, and nothing is proven. The registry ([`/usines`](https://app.getatomx.com/usines)) and each quote show it. At a comparable price, factories that deliver on time come first.

The tools of version 0.3 (`check_manufacturability`, `estimate_price`, `request_firm_quote`, `place_order`, `order_status`) still answer, as deprecated aliases, until 0.5.0.

## Why

Agents can draw a schematic and route a board. What breaks is the physical part:

- a connector footprint drawn backwards, which the model keeps defending;
- a switch whose pins are joined inside the part, so the boot pin sits at ground;
- an SMD transistor with a different pinout from its through-hole twin;
- a part that goes out of stock after you paid;
- rotations that differ between KiCad and the factory.

ERC and DRC pass on all of these: they prove the rules, not the board. AtomX reads the board the way a factory will, and tells you what cannot be bought or built as drawn.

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
    factory["Factory"]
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
    Agent->>MCP: check
    MCP-->>Agent: BOM in colours, questions, DRC, ERC, files
    Agent->>You: What to fix, and the questions with proposed answers
    You->>Agent: Answers, and consent to send the files
    Agent->>AtomX: quote (request_firm)
    AtomX-->>Agent: The formula's price per factory, at once
    AtomX->>Factory: Files, with the user's consent
    Factory-->>AtomX: Confirms the price and the date, within 24 hours
    You->>Agent: Yes, order it
    Agent->>AtomX: order
    AtomX->>You: You approve the exact total, before anything is charged
    Agent->>AtomX: track
```

### What leaves your machine

The MCP server runs on your computer. It reads your KiCad project in place, with the `kicad-cli` of your own KiCad, and never modifies it.

| Tool | What leaves your machine |
| --- | --- |
| `check` | Nothing. |
| `quote` | The price variables read from the board (size, layers, parts, solder joints, sides, through-hole parts, inspection, finish) and the BOM lines (quantity, value, footprint, part number). No file, no reference designator, no project name. With `request_firm: true`, also the project's KiCad files (project, board, schematics, libraries, 3D models, licence; no notes, no other file), **only after you agree** that they go to the factories selected for your quote, one at a time (no factory has signed a confidentiality agreement yet). For a public GitHub project, only its link. |
| `order`, `track` | The ids and the fields you give. |

These three tools call the AtomX service at `https://app.getatomx.com` (set `ATOMX_API_URL` to change it). Each answer says what was sent (`sent_to_atomx`, `files_sent`). Details: [docs/privacy.md](docs/privacy.md).

## Real results

Five public projects, each pinned to a commit, checked with KiCad 10.0.8 on 12 Dec. 2026. [`examples/`](examples/) holds the recorded result of each; `npm run examples` checks them again on your machine and compares (run `npm run vendor` first, for the pre-order checks).

| Project | BOM lines | 🟢 standard | 🟠 to check | 🔴 to specify | ⚪ nothing to buy | DRC errors | ERC errors | Questions |
| --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| [Olimex UEXT-CH390 Rev. A](examples/olimex-uext-ch390/expected-check.json) (Ethernet module) | 16 | 6 | 4 | 1 | 5 | 0 | 3 | 8 (1 blocking) |
| [open-ambient-sensor](examples/open-ambient-sensor/expected-check.json) | 29 | 14 | 15 | 0 | 0 | 0 | 0 | 5 |
| [MLAB DRV10987V01](examples/mlab-drv10987v01/expected-check.json) (BLDC motor driver) | 20 | 8 | 10 | 0 | 2 | 18 | 4 | 10 |
| [Peripheral load switch](examples/peripheral-load-switch/expected-check.json) (all SMD, 3.6 cm²: below the starting frame's 15 cm²) | 6 | 4 | 1 | 1 | 0 | 5 | 1 | 8 (1 blocking) |
| [Drone flight controller v2](examples/drone-fc-nrf5340/expected-check.json) (all SMD, 4 layers, part numbers on all 19 lines to buy) | 20 | 10 | 9 | 0 | 1 | 0 | 0 | 4 |

These are not verdicts on the projects: they show what AtomX asks before ordering each board as published.

<details>
<summary><b>What a BOM line and a question look like</b> (raw JSON)</summary>

```json
{ "status": "bad", "refs": ["LAN1"], "qty": 1, "value": "RJLBC-060TC1(LPJ4013EDNL)",
  "footprint": "RJLBC-060TC1", "mpn": null, "manufacturer": null,
  "reason": "Two possible part numbers in the file (RJLBC-060TC1 or LPJ4013EDNL): to settle before buying." }
```

```json
{ "id": "ligne-alt-1-LAN1", "topic": "nomenclature", "blocking": true,
  "title": "Which part number to buy for LAN1?",
  "proposed": "Whichever is in stock when the parts are bought" }
```

`quote` with `request_firm: true` takes the `check_id`, your answers and your consent, and returns an id such as `AQ-20261202-P3RGGMUF4G` to follow with `track`. Reasons, questions, pre-order checks and the bring-up plan are in English.

</details>

## Install

You need Node.js 24 or newer, and [KiCad](https://www.kicad.org/download/) 8, 9 or 10, which brings `kicad-cli`. Without KiCad, the server still answers, reads the board facts from the `.kicad_pcb` and tells you where to get KiCad.

<details open>
<summary><b>Claude Code</b></summary>

```bash
claude mcp add atomx -- npx -y atomx-mcp
```

The hosted server: `claude mcp add --transport http atomx https://mcp.getatomx.com/mcp`

</details>

<details>
<summary><b>Cursor</b></summary>

[<img src="https://cursor.com/deeplink/mcp-install-dark.svg" alt="Add to Cursor" height="32">](cursor://anysphere.cursor-deeplink/mcp/install?name=atomx&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsImF0b214LW1jcCJdfQ%3D%3D)

The button opens `cursor://anysphere.cursor-deeplink/mcp/install?name=atomx&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsImF0b214LW1jcCJdfQ%3D%3D`. Its `config` is the base64 of `{"command":"npx","args":["-y","atomx-mcp"]}`. For the hosted server: [Add atomx-hosted to Cursor](cursor://anysphere.cursor-deeplink/mcp/install?name=atomx-hosted&config=eyJ1cmwiOiJodHRwczovL21jcC5nZXRhdG9teC5jb20vbWNwIn0%3D) (`{"url":"https://mcp.getatomx.com/mcp"}`). Or add the JSON entry below to `~/.cursor/mcp.json`.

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
<summary><b>Claude Desktop, Devin Desktop and other clients</b></summary>

Add this entry to the client's MCP configuration file (Cursor: `~/.cursor/mcp.json`; Claude Desktop: `claude_desktop_config.json`; Devin Desktop, formerly Windsurf: `~/.config/devin/mcp_config.json`):

```json
{ "mcpServers": { "atomx": { "command": "npx", "args": ["-y", "atomx-mcp"] } } }
```

A client that speaks Streamable HTTP can use the hosted server instead:

```json
{ "mcpServers": { "atomx": { "url": "https://mcp.getatomx.com/mcp" } } }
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

**Update and remove.** `atomx-mcp@0.4.3` pins a version; `atomx-mcp@latest` takes the newest each time the client starts it. To remove AtomX, delete the `atomx` entry from your client (`claude mcp remove atomx` in Claude Code) and the folder `~/.atomx`. More in [docs/install.md](docs/install.md).

### Settings

| Variable | Use |
| --- | --- |
| `ATOMX_API_URL` | The AtomX service (default `https://app.getatomx.com`) |
| `ATOMX_API_KEY` | Optional API key: `atx_live_…` raises the limits, `atx_test_…` uses the sandbox ([HTTP API](docs/api.md)) |
| `ATOMX_DATA_DIR` | Where the checks made on this machine are kept (default `~/.atomx`) |
| `ATOMX_KICAD_CLI` | Path to `kicad-cli` when KiCad is not in a standard place |
| `ATOMX_KICAD_HAPPY_DIR`, `ATOMX_IBOM_DIR` | The optional tools, when not in `~/.atomx/vendor` |
| `GITHUB_TOKEN` | Optional: raises GitHub's limit when you check a GitHub project (60 requests per hour without it) |

## For AI agents

If you are an AI agent reading this repository, this section is for you. The short version is in [`llms.txt`](llms.txt).

```yaml
name: atomx
what: checks a KiCad board and prices it from each factory's formula; orders are recorded in the sandbox only for now, never paid; it does not design boards
install: claude mcp add atomx -- npx -y atomx-mcp   # MCP server over stdio, on the user's machine
hosted: https://mcp.getatomx.com/mcp       # Streamable HTTP, public GitHub projects only
http_api: https://app.getatomx.com/specs/openapi.yaml   # no key needed; atx_test_ keys use the sandbox
docs: https://app.getatomx.com/docs
tools:
  check: reads a KiCad project (local folder or GitHub link); the local server sends nothing, the hosted server reads the project on AtomX's server
  quote: price per factory from that factory's formula, with its firmness (guaranteed at once inside the frame, to_confirm within 24 hours outside it, estimate while no frame is signed); with request_firm and the user's consent, records the firm request (it reaches a factory once AtomX's factory inbox is open; until then factory_inbox_off)
  order: records the order of a quoted board; the user approves it on its link; never charges
  track: where a request or an order is
deprecated_aliases: check_manufacturability, estimate_price, request_firm_quote, place_order, order_status   # until 0.5.0
machine_readable:
  - llms.txt
  - packages/mcp/server.json
  - specs/openapi.yaml
  - specs/schemas/*.schema.json
  - skills/atomx/SKILL.md
  - examples/*/expected-check.json
```

**Rules.**

1. Run `check` first. Show the user the red and orange lines with their reasons, and the questions with their proposed answers.
2. Never invent a part number. A part AtomX cannot prove comes back as a question with a proposed answer: ask the user.
3. Ask the user before sending files for a firm quote, and before placing an order.
4. You can prepare an order; the user approves it. `order` never charges.
5. A `null` value is unknown, never zero. An `estimate` is held by nobody: say so to the user.
6. Some countries and parties are excluded by sanctions. No defense-controlled board is accepted today.

## For factories

AtomX makes a factory orderable by AI agents without exposing its prices. The [specification](specs/atomx-spec.md) says what each side can rely on:

- **The factory keeps its price.** A quote is the factory's own formula applied to a board. AtomX compares regions, not neighbouring factories, and runs no bidding.
- **The formula never leaves its host.** The host evaluates it and returns a price; no call returns a coefficient. The format is public, so a factory can host its own formula and answer the four calls itself.
- **Orders arrive complete.** Ready-to-build files (Gerber and drill files, the BOM with part numbers, placement with corrected rotations, the bring-up plan) and an exact expected total. The user approves every order.
- **Two modes.** On your own quote link, you sell at your own price and AtomX takes nothing. On the network, AtomX sells: the customer pays your full price plus AtomX's margin of 15 %, in one total; you receive your full price.
- **The proven status is computed, not declared.** `connected`, `price_proven` (your formula found your real price on a control board it had not seen), `order_proven`, `on_time_proven` or `held_back`, from the quotes and orders the host carried.
- **Two levels of firmness.** Inside the frame you accept in writing, your price is firm at once. Outside it, you confirm the slot and the date within 24 calendar hours, on the page of the request; if you do not answer, another factory is proposed.

Today no factory has accepted its frame in writing: every price is an `estimate`, and no person at AtomX types a price. If you run an SMT line and want your price to be quotable by agents, [open a "Connect a factory" issue](https://github.com/orpheo28/atomx/issues/new/choose). More in [docs/factories.md](docs/factories.md).

## The specification

[`specs/atomx-spec.md`](specs/atomx-spec.md), version 0.1, a draft (revision 23, 11 Dec. 2026): how an electronics factory becomes orderable by an AI agent. Changes: [`specs/CHANGELOG.md`](specs/CHANGELOG.md).

| Object | What it holds | Schema |
| --- | --- | --- |
| **Factory** | A public record (processes, capabilities, inspection, frame, channels, lead time, proven status, endpoint) and a private part that is never returned (formula, free weeks, stock) | [`factory.schema.json`](specs/schemas/factory.schema.json) |
| **Quote** | One board, one quantity, one factory or region, one delivery country, one channel: a total, its six categories, and its firmness (`guaranteed`, `to_confirm`, `estimate`). A guaranteed total stays the same until `valid_until`; unknown values are listed in `unknown` | [`quote.schema.json`](specs/schemas/quote.schema.json) |
| **Order** | An accepted quote with its expected total. It is refused if the total has changed, and the same idempotency key never creates two orders | [`order.schema.json`](specs/schemas/order.schema.json) |

The HTTP API the AtomX service serves today: [`openapi.yaml`](specs/openapi.yaml) ([docs/api.md](docs/api.md)). Formula format: [`formula.schema.json`](specs/schemas/formula.schema.json). Examples with fictional values, each validated against its schema by the tests: [`specs/examples/`](specs/examples/). The public price frame and quote terms: [`frame.json`](specs/frame.json) and [`quote-terms.md`](specs/quote-terms.md).

## Add a "Check this board" button to your project

If your open hardware project is on GitHub, [app.getatomx.com/lien](https://app.getatomx.com/lien) makes a button for its README. It opens the quote page with your repository already read, and keeps your identifier with the request:

```markdown
[![Check this board with AtomX](https://app.getatomx.com/commander-avec-atomx.svg)](https://app.getatomx.com/?github=<your-repository-link>&ref=<your-id>)
```

## Roadmap

What comes next, in order and without dates: [ROADMAP.md](ROADMAP.md). What changed: [CHANGELOG.md](CHANGELOG.md).

- [x] The check on your machine (MCP over stdio) and in the browser
- [x] A hosted MCP server for public GitHub projects
- [x] A price from the factory's formula at once; a firm request recorded with consent; orders recorded in a sandbox
- [x] An HTTP API with an optional key, limits and a sandbox ([openapi.yaml](specs/openapi.yaml))
- [x] The "Check this board" button for open hardware READMEs
- [x] Specification 0.1 (draft): three objects, four calls, the formula format, two levels of firmness, two modes, the proven status
- [x] The MCP tools named after the four calls (0.4.0)
- [ ] The first factory frame accepted in writing, and a guaranteed price inside it (SMD only, 2 to 4 layers, 15 to 90 cm², up to 100 boards, at most 60 different parts, all parts in stock)
- [x] Shipping and duties to France and the United States, as estimates with their source when one exists
- [x] A quantity break returned with a quote, and a part the factory stocks when the parts' stock is read (`suggested_changes`)
- [ ] The other changes that lower the price or the lead time (one side, fewer different parts, the finish, the panel)
- [x] Approval by link, in the sandbox: one link per order, approved by the user, never by an agent
- [x] A public registry of factories, with the proven status computed by code (`/usines`, `/api/v1/factories`)
- [ ] Payment, for an exact total
- [ ] Steps entered by the factory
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
├── specs/           specification 0.1 (draft), JSON Schemas, openapi.yaml, the public frame and quote terms
├── examples/        five public projects and their recorded check
├── docs/            get started, check, quote, order, HTTP API, factories, privacy
├── assets/          the pictures of this README
├── llms.txt         this repository, summarised for language models
├── CHANGELOG.md     what changed in each version
├── ROADMAP.md       what comes next, without dates
└── MANIFESTO.md     why we build AtomX
```

Not in this repository: the AtomX service itself (the factories' prices and grids, the pricing engine, the quote page, requests and orders, the factory workshop, sanctions screening, alerts and hosting). The tool is open; the data the work creates stays with AtomX.

## What is free

The MCP server, the check, the skills, the specification and the factory rules are open source (MIT) and free, and they stay free for factories too. Checking and quoting are free. You will pay only when you order boards, at one total: what it includes is said by each firm quote, shipping and duties are estimates or unknown, duties are in it only when the customs classification is sure, and VAT is excluded. Payment does not exist yet. On a factory's own link, that total is the factory's price; on the AtomX network, it includes AtomX's margin. AtomX names no distributor and shows no distributor's price or stock figure: only whether a line is in stock, and one subtotal for the lines in stock.

## FAQ

<details>
<summary><b>Is this a PCB design tool?</b></summary>

No. Design with whatever you like. AtomX starts once the board is drawn.

</details>

<details>
<summary><b>Is AtomX a factory?</b></summary>

No. AtomX owns no factory. It is to have boards made by the factories connected to it, and to answer for the order. Which ones are connected on a given day: [app.getatomx.com/usines](https://app.getatomx.com/usines) (JSON: [`/api/v1/factories`](https://app.getatomx.com/api/v1/factories)).

</details>

<details>
<summary><b>Why not order from JLCPCB directly?</b></summary>

You can, and for many prototypes it is the right choice. AtomX is built for what one fab's checkout does not give you: the board checked before the order, one price and date per factory from its own formula, and the same four calls from any agent. No JLCPCB price is connected to AtomX.

</details>

<details>
<summary><b>Can my agent order without me?</b></summary>

No. An agent can prepare an order; the user approves its exact total, and nothing is charged or made before that. Today nothing is paid or made: payment is not open, and outside the sandbox only a firm quote can be ordered, which no factory has given yet. With an `atx_test_` key, the whole path runs in the sandbox.

</details>

<details>
<summary><b>Where do my files go?</b></summary>

Nowhere, for a check made by the local server (the hosted server and the browser read the project on AtomX's server, in Europe). For a firm quote, they go to AtomX and then only to the factories selected for your request, one at a time, and only with your consent. No factory has signed a confidentiality agreement yet. Today they stay at AtomX: no firm request reaches a factory until AtomX's factory inbox is open. AtomX keeps them 30 days, then deletes them, unless a quote or an order on them is in progress.

</details>

<details>
<summary><b>My board is not in KiCad.</b></summary>

The MCP server reads KiCad projects (8, 9 and 10). In the browser, [app.getatomx.com](https://app.getatomx.com) also reads Gerber, BOM and placement files from Altium, Eagle, Fusion and other tools.

</details>

## Contributing

Add a part, a factory rule or a skill: [CONTRIBUTING.md](CONTRIBUTING.md). Each factory rule comes with its proof, such as the factory's preview or its published rules.

```bash
git clone https://github.com/orpheo28/atomx.git && cd atomx
npm ci && npm test        # Node.js 24 or newer
```

Report a vulnerability privately: [SECURITY.md](SECURITY.md). Why we build this: [MANIFESTO.md](MANIFESTO.md).

## Licence and credits

MIT, see [LICENSE](LICENSE). AtomX runs [KiCad](https://www.kicad.org/) (GPL) as a separate program, which is not part of this repository. It also uses [kicad-happy](https://github.com/aklofas/kicad-happy), [InteractiveHtmlBom](https://github.com/openscopeproject/InteractiveHtmlBom), and the JLCPCB rotation rules of Fabrication-Toolkit and kicad-jlcpcb-tools: see [THIRD_PARTY.md](THIRD_PARTY.md).

<div align="center">
<br>
<sub>If AtomX saved you a respin, a ⭐ helps other hardware teams find it.</sub>
</div>
