---
name: atomx
description: AtomX connects electronics factories to AI agents, in four verbs (check, quote, order, track). Checks a KiCad board against AtomX's ordering frame, prices it and requests a firm quote for assembled boards. Use when the person names AtomX, or wants assembled boards with a firm price and date, or one order for parts, fabrication and assembly, to say whether the board is ready, what blocks it, and to request the quote. Not for drawing or editing the board, which the pcb skill does.
license: MIT
metadata:
  repository: earthtojake/text-to-cad
---

# AtomX

A readiness report says whether the board the person will order meets AtomX's published frame,
and what the designer must decide first. Every verdict compares two pieces of evidence: a fact
measured from the board's own files, and a requirement cited from AtomX's sources. Where either is
missing or uncertain, the row says so instead of passing or failing. Nothing is ordered or paid
without the person's explicit yes.

## Start with the task

| Task | Start with | Reference |
| --- | --- | --- |
| Check a board | The order's intent, then the sources, then the files | [Workflow](#workflow) |
| Find the current frame and terms | `frame.json` and `quote-terms.md`, fetched now | [Official sources](references/official-sources.md) |
| Measure the board | `cad kicad_pcb inspect`, `cad kicad_pcb drc`, `cad kicad_sch erc`, `cad kicad_pcb export` | [Measure the board](#measure-the-board) |
| Write the report | Rows of status, check, evidence, rule source, recommendation | [Report template](references/report-template.md) |
| Price the board, request a firm quote | The MCP tool `quote`; with `request_firm`, only after the person agrees | [Quote and order](#quote-and-order) |

## Setup

Written for `cad==0.11.21`. Uses the `cad` tool of the pcb skill: before first use in a chat, run
`cad --version`; if it fails, follow the pcb skill's setup.

The AtomX MCP server reads the board the way AtomX does and requests the quote. Install it once
(Node.js 24+ and KiCad 8, 9 or 10): `claude mcp add atomx -- npx -y atomx-mcp` (or the hosted server, for public GitHub projects:
`claude mcp add --transport http atomx https://mcp.getatomx.com/mcp`),
or the entry for another client in https://github.com/orpheo28/atomx#install. It runs on the person's
machine and sends nothing for a check. Without it, the skill still writes the report and gives the
quote page's link (`https://app.getatomx.com/?github=<encoded GitHub URL>&ref=<source>`).

## Workflow

1. **Collect the order's intent**: quantity, delivery country (and region for Ukraine), a date if
   the person has one, the files to order (the KiCad project, or Gerbers with BOM and placement), the
   name and company to put on the request, and whether the board is for a defense or controlled
   product. Where intent is missing, ask before giving a verdict that depends on it.
2. **Fetch the sources now** from [official sources](references/official-sources.md). If a source
   cannot be fetched, say so and give no verdict that depends on it.
3. **Check the delivery country** against `frame.json` `delivery_countries`: `open`, `on_request`
   (no immediate guaranteed price) or `excluded`. An excluded
   country or region ends the order: say so, and request nothing. Sent anyway, the request is
   refused and AtomX deletes the files of the project it already read.
4. **Measure the board** ([below](#measure-the-board)): the files that will be ordered, never the
   script that produced them.
5. **Call `check`** when the server is reachable, with `github_url` (a public
   repository, folder or commit) or `local_path` (only when the server runs locally over stdio).
   It answers in seconds to a minute. If `status` is `analyzing`, call `track` with the
   `check_id` every few seconds until its `status` is `checked`: its `check_result` then holds the
   full result, the same as `check` returns. If `status` is `failed`, report
   `error`.
6. **Compare and report** ([below](#compare-and-report)).

## Measure the board

```bash
cad kicad_pcb inspect board.kicad_pcb
cad kicad_pcb drc board.kicad_pcb --json
cad kicad_sch erc board.kicad_sch --json
cad kicad_pcb export board.kicad_pcb ...     # BOM and placement, as the pcb skill's manufacturing reference says
```

Measure what the price depends on: layers, board size, sides with parts, parts placed, unique parts
(same value and footprint count once), through-hole parts, solder points if available, BGA and QFN
packages, finest pitch, surface finish if declared. For a fact no command gives, write a small check
script and run it with `cad run`. A helper reports measurements, never a verdict.

`check` returns the same facts read by AtomX: `board` (`copper_layers`,
`width_mm`, `height_mm`, `thickness_mm`, `components_placed`, `bottom_side_components`, …) and
`assembly` (`sides`, `placed_parts`, `through_hole_parts`, `distinct_parts`, `solder_joints`, `bga`,
`qfn`, `finest_pitch_mm`). Where your measure and the server's differ, show both and say which file
each comes from.

For each BOM line, record the manufacturer part number or LCSC code when the files give one. Where
they do not, never invent one: a part is identified only by the files or by the designer's
confirmation. Group lines by family, value and footprint before asking. Lines that are not purchased
(test points, solder jumpers, mounting holes, fiducials, logos) are listed apart, without a question.

## Compare and report

A row compares a measured fact with a cited requirement, and only when both are trustworthy:

- **Cite both sides**: the source and its field path (for example
  `frame.json guaranteed_price_frame.max_unique_parts`), and the measured value.
- **Frame**: `starting_frame.verdict` is `in`, `out`, `pending` (a case still undecided: two-sided
  assembly, X-ray of QFN) or `unknown`, with a `headline` giving the reason. The frame is a
  hypothesis (`guaranteed_price_frame.status`). Outside the frame is not a failure: the price is then
  to be confirmed by the factory within 24 hours.
- **BOM lines** (`bom.items`): `status` is `bad` (red, to specify), `warn` (orange, to check), `ok`
  (green, standard part) or `none` (grey, nothing to buy), with a `reason`. A line with a
  `proposal` carries a suggestion, never a fact: its `marker` is "proposed specification, for
  you to approve" (a standard passive) or "to confirm"; it stays `❓ need more info` until the
  designer accepts it. `missing` lists what the designer still has to say.
- **Questions** (`questions`): each has an `id`, `blocking`, a `title`, a `detail`, `options` and a
  `proposed` answer; `items` lists the BOM lines a grouped question covers. A blocking question
  unanswered is `❓ need more info`.
- **Availability**: AtomX queries no distributor when reading a board, so stock, lifecycle and price
  of parts stay `❓ need more info`. Never show distributor prices or stock.
- **Rotations**: `frame.json` `factories.rotation_offsets` lists JLCPCB's rotation rules, all confirmed
  in JLCPCB's placement preview (`evidence: jlc_preview`), and the families `left_out`. A part matched by
  a rule is a pass once its rotation is applied; a family left out, a package with no rule, or any other
  factory is `❓ need more info` (check the factory's preview), never a pass or a fail.
- **DRC, ERC and fabrication**: `drc.design_errors`, `drc.unconnected`, `erc.errors` and
  `fabrication_files_ok` from the server, next to your own DRC and ERC.
- **Pre-order checks** (`pre_order_checks.findings`): each has a `severity`, a `source` (`kicad-happy`,
  `kicad` or `atomx`) and a `level`: `verified` (read in the files), `calculated` (deduced with a table)
  or `assumed` (from a rail name or a guessed reference voltage). An `assumed` value is never a pass:
  it is `❓ need more info` until the datasheet confirms it. A rail voltage that differs from its name is
  shown, not failed. Use `title_en` and `reason_en` in an English report.
- **Bring-up plan** (`bringup_plan`): power-up order, expected voltage and window per rail, where to
  measure, I²C addresses; nothing in it was measured on a real board. Link `download_md` rather than
  copying it.

Each row is one of `✅ pass`, `❌ fail` or `❓ need more info`. Call a board ready for AtomX only when
every required check passes and every blocking question is answered.

## Quote and order

Four verbs: `check`, `quote`, `order`, `track`. The tools of 0.3 (`check_manufacturability`,
`estimate_price`, `request_firm_quote`, `place_order`, `order_status`) still answer, as deprecated
aliases, until 0.5.0; use the verbs.

- **No price from you.** A price comes only from a factory's own formula, run by AtomX's code; no
  person at AtomX types one. `quote` with the `check_id` and the `quantity` (and `delivery_country`
  for shipping and duties) returns the price now in `estimate`: one entry per connected factory in
  `estimates` (`status: estimated`), or `status: estimate_unavailable` and no price. Show each `total`
  with its `currency`, its `lines` (each names its `source`), what is `missing` and what it
  `excludes`, and its `mode` with `mode_text`. One price: with a `delivery_country`, the recorded
  quote (in `quotes`) has the same amount, in `total`, or in `partial_total` while `total` is `null`;
  when `complete` is `false`, say "partial" and list what it leaves out.
- **Two levels of firmness.** The price is always computed at once; the factory's frame decides how
  firm it is. Firm at once (`guaranteed`): inside the frame the factory accepted in writing, every
  part in stock, nothing unknown; the price is held 3 days. Firm within 24 hours (`to_confirm`):
  outside the frame, including any quantity above the factory's ceiling; the factory confirms the
  price and the date within 24 calendar hours, otherwise the request goes to the next factory that can
  build the board, or the request expires. While a factory has not accepted a frame in writing, its price is only an estimate, held by
  nobody. Say which one the person is looking at: today no factory has accepted its frame in writing,
  so every price is an estimate.
- **Two modes.** On a factory's own quote link, the factory sells: the price is the factory's, with
  nothing added, and AtomX takes nothing. On the AtomX network, AtomX sells: the total includes
  AtomX's margin of 15 % of the factory's price, in one amount paid by the customer, and the factory
  receives its full price. Report the amounts as the server returns them.
- **Proven status.** A factory's status (connected, price proven, order proven, on time proven, held
  back) is computed by AtomX from real quotes and deliveries, never declared by the factory. Report it
  only as the server returns it; absent means unknown, never zero.
- **Before a firm request**, ask the person for this consent, word for word, and pass
  `consent_files_to_factories: true` only if they agree: "I agree that my files are sent to the
  factories selected for this quote, one at a time. I know that no factory has signed a
  confidentiality agreement yet." Then call `quote` with `request_firm: true`, the
  `check_id`, `quantity`, `delivery_country` (and `delivery_region` for Ukraine), `contact_name`
  (required: the name of the person asking), the `answers` (question `id` -> answer; the `proposed`
  answer when the person accepts it), and if they give them `contact_email`, `company`,
  `target_delivery_date`, `notes`. Without a `check_id`, give `github_url`, `archive_url` (a .zip) or
  `local_path`; on the hosted server, call `check` first: it needs the `check_id`.
- **What it returns**: the price now in `estimate` and, beside it, `firm_request`: `quote_request_id`,
  `status` (`received`, `waiting_factory`, or `factory_inbox_off` while AtomX's factory inbox is closed:
  the request is recorded, no factory has it and no date is promised),
  `delivery_status` (`open` or `on_request`), `response_target`, `terms` and `web_url`. When no request
  was recorded, `firm_request_error` says why (no consent, no name, no country), and `next_step` says
  what to do. Give the person the `web_url` and the terms from `quote-terms.md`. Keep the id: it is the
  only key to the request.
- **Follow it** with `track` (`status`, `status_meaning`, `quote`, `history`). A firm price exists once
  the request is `quoted`, in `quote.price` with `currency`, `price_includes`, `delivery_date` and
  `valid_until`. Show it exactly as returned.
- **`order`** only after the person explicitly accepts a quote, with `quote_id` (the `id` of a quote
  in `quotes`, or a quoted `quote_request_id`), `expected_total` (the total the person saw: the
  quote's `total`, else in the sandbox its `partial_total`, `amount` and `currency` only), a new `idempotency_key` (retry with the same key, never a new
  one), `contact_name` (the name of the person ordering), `shipping_country` (and `shipping_region`
  for Ukraine) and `consent_files_to_factory: true` only if the person agreed. It records the order
  (`executed: false`, `charged: false`) and returns `approval_url`: give the person that
  link; they approve there. Say that nothing is charged or made, and that the user approves every
  order, never an agent. If the total changed or the quote expired, the error says so: quote again,
  then order again.
- **Controlled boards**: no defense or controlled board is accepted today
  (`frame.json controlled_boards.rule`). Say so and stop: request no quote and send no file.
