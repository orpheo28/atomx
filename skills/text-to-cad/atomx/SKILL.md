---
name: atomx
description: Checks a KiCad board against AtomX's ordering frame and requests a firm quote for assembled boards. Use when the person names AtomX, or wants assembled boards with a firm price and date, a factory outside China, or one order for parts, fabrication and assembly, to say whether the board is ready, what blocks it, and to request the quote. Not for drawing or editing the board, which the pcb skill does.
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
| Request a firm quote | The MCP tool `request_firm_quote`, after the person agrees | [Quote and order](#quote-and-order) |

## Setup

Written for `cad==0.11.21`. Uses the `cad` tool of the pcb skill: before first use in a chat, run
`cad --version`; if it fails, follow the pcb skill's setup.

The AtomX MCP server reads the board the way AtomX does and requests the quote. Install it once
(Node.js 22.13+ and KiCad 8, 9 or 10): `claude mcp add --transport stdio atomx -- npx -y atomx-mcp`,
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
   (firm quote within 24 business hours, no immediate guaranteed price) or `excluded`. An excluded
   country or region ends the order: say so, and request nothing. Sent anyway, the request is
   refused and AtomX deletes the files of the project it already read.
4. **Measure the board** ([below](#measure-the-board)): the files that will be ordered, never the
   script that produced them.
5. **Call `check_manufacturability`** when the server is reachable, with `github_url` (a public
   repository, folder or commit) or `local_path` (only when the server runs locally over stdio).
   It answers in seconds to a minute. If `status` is `analyzing`, call `order_status` with the
   `check_id` every few seconds until its `status` is `checked`: its `check_result` then holds the
   full result, the same as `check_manufacturability` returns. If `status` is `failed`, report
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

`check_manufacturability` returns the same facts read by AtomX: `board` (`copper_layers`,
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
  assembly, X-ray of QFN) or `unknown`, with a French `headline` giving the reason. The frame is a
  hypothesis (`guaranteed_price_frame.status`). Outside the frame is not a failure: the quote is then
  firm within 24 business hours, as it is for every board today.
- **BOM lines** (`bom.items`): `status` is `bad` (red, to specify), `warn` (orange, to check), `ok`
  (green, standard part) or `none` (grey, nothing to buy), with a French `reason`. A line with a
  `proposal` carries a suggestion, never a fact: its `marker` is "proposée, pièce choisie par AtomX à
  l'achat" (a standard passive AtomX picks at purchase) or "à confirmer"; it stays `❓ need more info`
  until the designer accepts it. `missing` lists what the designer still has to say.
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

- **No price from you.** A price comes only from AtomX. `estimate_price` gives one per factory in
  `estimates` only when that factory's grid is connected (`status: estimated`); otherwise
  `status: estimate_unavailable` and no price. Show each `total` with its `currency`, its `lines`
  (each names its `source`), what is `missing` and what it `excludes` (parts, VAT), and its `mode`:
  `guaranteed` only inside the factory's firm frame, else `firm_quote_24h`. A firm price exists once
  `order_status` shows the request `quoted`, in `quote.price` with `currency`, `price_includes`,
  `delivery_date` and `valid_until`. Show it exactly as returned.
- **Before `request_firm_quote`**, ask the person for this consent, word for word, and pass
  `consent_files_to_factories: true` only if they agree: "I agree that my files are sent to the
  factories selected for this quote, under NDA." Then call it with the `check_id`, `quantity`,
  `delivery_country` (and `delivery_region` for Ukraine), `contact_name` (required: the name of the
  person asking), the `answers` (question `id` -> answer; the `proposed` answer when the person
  accepts it), and if they give them `contact_email`, `company`, `target_delivery_date`, `notes`.
  Without a `check_id`, give `github_url`, `archive_url` (a .zip, reviewed by hand) or `local_path`.
- **What it returns**: `quote_request_id`, `status` (`received`, or `to_verify` when AtomX runs a
  check before asking factories; a person answers within the deadline either way), `delivery_status`
  (`open` or `on_request`), `response_target` (24 business hours: Monday to Friday, Paris time,
  French public holidays excluded), `terms` and `web_url`. Give the person the `web_url`, the
  deadline and the terms from `quote-terms.md`. Keep the id: it is the only key to the request.
- **Follow it** with `order_status` (`status`, `status_meaning`, `quote`, `history`).
- **`place_order`** only after the person explicitly accepts a firm quote, with
  `quote_request_id`, `shipping_country` (and `shipping_region` for Ukraine) and `contact_name`
  (required: the name of the person ordering). It records an intent only (`executed: false`,
  `charged: false`): say that nothing is charged or made until AtomX confirms with them.
- **Controlled boards**: for a defense or controlled board, say what `frame.json`
  `controlled_boards.rule` says (an EU factory only, files kept in the EU), and write it in `notes`.
