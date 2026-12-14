# Changelog

All notable changes to this repository are written here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the npm package `atomx-mcp` follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html); before 1.0.0, a minor version can break things, and says so here.

**Two numbers.** This file follows the package `atomx-mcp` (0.4.4). The [specification](specs/atomx-spec.md) has its own number, 0.1-draft, and its own [changelog](specs/CHANGELOG.md): a new package does not change the specification, and the other way round.

## [0.4.4] - 2026-12-14

Texts that say what runs today, one fixed schema, and an order that keeps to its quote's destination. The tools, their inputs and what they send are those of 0.4.3.

### Fixed
- `quote.schema.json` accepts a quote on a factory's own link while the factory has not agreed to be named (`factory_id: null`); it refused it. Specification 0.1-draft, revision 24.
- `order` refuses a delivery country that is not the quote's (`delivery_changed`, 409), on the AtomX network and on a factory's own link; so does a region other than the one a firm request gave. Quote again for that destination: the total, its shipping and its duties were for the first one. Specification 0.1-draft, revision 25.
- In the sandbox, an order on a firm quote says that its price is simulated and that no factory holds it, in the answers of `order` and `track` (`_meta.quote_status: "simulated"`) and on its page. It read `guaranteed`.
- `track`, for an order on a factory's own link: `status_meaning` says that the factory invoices and is paid directly. It spoke of an order that stays at AtomX and of a refund by AtomX.
- The proposals quoted in the package's README and in the skills are in English, as the server gives them.

### Changed
- The server's instructions no longer say that AtomX buys the parts and ships the boards: nothing is made, bought or shipped yet. `quote` and its `request_firm` say that a firm request is recorded, and reaches a factory only once AtomX's factory inbox is open. `order` and `track` say that, on a factory's own link, the sandbox's simulated factory plays the order to delivery.
- On the hosted server, `quote` without a `check_id` says to call `check` first. `estimate_price` (deprecated) says that it records a quote when a delivery country is given.
- What `quote` sends is listed in full: feeder positions, large parts and copper among the price variables; manufacturer and status in the BOM lines. Nothing more is sent than in 0.4.3.
- The skills accept no defense or controlled board, and no longer promise a factory outside China.
- The package's README says that payment does not exist yet, and what a firm quote includes.
- The repository's README promises no firm price and no delivery date today, and no longer says that the browser reads Altium, Eagle, Fusion or Gerber files: KiCad only for now.

## [0.4.3] - 2026-12-11

### Added
- `check` reads the copper of each layer from the board's stackup (`copper_oz`), the copper left bare by the solder mask (`exposed_copper_cm2`, what ENIG plates with gold) and the large parts a factory places and solders by hand (`large_parts`, courtyard of 10 cm² or more), and sends them with the price variables. Specification 0.1-draft, revision 23.

### Changed
- The server's instructions and the `mode` field say what the live service does, without a key or with an `atx_live_` key: prices come from the factories' own formulas; a firm request reaches a factory only once AtomX's factory inbox is open (until then `quote` says `factory_inbox_off` and nothing leaves AtomX); nothing is made or paid yet. They no longer say that a firm request goes to real factories. In the registry, a factory with a formula and no frame accepted in writing reads "Formula on file, frame not accepted".
- The package's README no longer calls the whole service a sandbox: the sandbox is what an `atx_test_` key gives.

## [0.4.2] - 2026-12-11

### Added
- `check` applies the board area of the starting frame (15 to 90 cm²), as `quote` does; the registry gives each frame's `area_cm2` and the 3 days a quote holds. Specification 0.1-draft, revision 22.
- Prices computed are limited per UTC day, per address, per API key and per factory (`429 rate_limited`), so that a factory's formula stays private.
- `quote`: beside the price, never in it, the parts in stock with the lines that block them (`parts_in_stock`); a part absent or out of stock at every distributor asked is out of stock, no longer unknown; a distributor that does not answer leaves it unknown. Specification 0.1-draft, revision 19.
- `check` reads the feeder positions of a board (`feeder_positions`: one per BOM line to buy and per side of its SMD parts) and sends them with the price variables. Specification 0.1-draft, revision 17.
- `order` and `track` describe the whole order loop: `tracking`, `delivery_gap_days`, `_meta.payment`, `_meta.simulated`, `waiting_for: delivery`, and on the factory's own link the factory mode (`_meta.sale: factory`, `_meta.invoice`: the factory invoices and is paid directly, the host takes nothing). On the AtomX host, payment stays off and the factory mode runs in the sandbox only. Specification 0.1-draft, revisions 20 and 21.

### Fixed
- `check` no longer counts as placed a part marked do-not-populate only in its value (DNP, DNF, NC) or only in the schematic.
- `check` no longer counts a mounting hole drawn as a footprint (one plated pad, a mounting name) as a through-hole part placed, even when the file does not exclude it from the BOM.

### Changed
- `atomx-mcp` asks for Node.js 24 or newer, the one version AtomX develops and tests with.
- Terms for factories, version 2026-12-11-1: an e-mail confirms nothing, only the click does; on its own link the factory sells at its own price and AtomX takes nothing.
- A factory now gets a job before it has accepted anything, as a summary only (size, layers, counts, quantity, country, deadline), under a reference that is not the request's id. Its page takes the acceptance of the terms for factories in one click (no frame, no price, no listing), then gives the files. A factory confirms a firm price only after that; before, it can only ask a question or refuse. A job and an approved order keep the versions they got. This replaces, in the entry below on files and factories, the closing of a request as `no_factory` for want of an acceptance. Specification 0.1-draft, revision 18.
- A client's files reach a factory only once that factory has accepted the terms for factories in force, and only under a consent given on the quote terms in force. A request recorded under earlier terms waits until the person gives their consent again on its page; with no factory that has accepted the terms, a firm request closes as `no_factory` and nothing is sent. Specification 0.1-draft, revision 16.
- Terms, for factories and clients ([app.getatomx.com/usines/terms](https://app.getatomx.com/usines/terms), [privacy](docs/privacy.md), [quote terms](specs/quote-terms.md), version 2026-12-10): a factory's data is used to compute its price and also, aggregated and anonymised with other factories' data, to improve the price and lead-time estimates for every factory; it is no longer used for its own price only. For its estimates, AtomX keeps the outcome of each order (price, promised and actual dates, the factory's questions, reported defects) without the customer's files and without the customer's name. A client's files go only to the factories selected, each bound by AtomX's terms for factories to use them only for that order; the terms for factories now say that a factory uses a customer's files only to quote and make that customer's order, and deletes them on request. The skills' consent sentence no longer says "under NDA": it is the service's own consent text. Specification 0.1-draft, revision 15.

## [0.4.1] - 2026-12-10

One price per quote. 0.4.0 keeps working with the service as it is (its output schemas accept the new answers, checked with the published package).

### Added
- Listed factories: a factory can accept, on a private link, a public record AtomX pre-filled from its own site. It is then in the registry ([app.getatomx.com/usines](https://app.getatomx.com/usines), `GET /api/v1/factories`) with `proven_status.level: listed` and `listing` (what it declares, each value with its source); nothing is published before it accepts. On the hosted server, `quote` names them in `listed_factories` (id, name, country, region) and prices none of them. Specification, revision 14.
- `quote` answers the factory's question: with `quote_request_id` and `factory_question_answer` (or `use_proposed_answer: true`, to send `proposed_answer` as it is), and nothing else, the user's agent answers the question a factory asked on a firm request, with the same effect as the request's page: the answer is passed on to the factory, which has 24 hours again. Only the requester answers (the same API key, when the request was made with one). New error codes: `not_requester` (403), `no_open_question`, `question_already_answered` and `no_proposed_answer` (409). In HTTP, the same call on `POST /api/v1/quotes` (answered `200`). In the sandbox, `sandbox_factory_question: true` on a firm request makes the sandbox factory ask a fixed demonstration question, quoted at once after the answer. Specification 0.1-draft, revision 12.
- A public page of AtomX's terms for factories, [app.getatomx.com/usines/terms](https://app.getatomx.com/usines/terms): the two modes, orders, the 24 hours, quality, the factory's data, the proven status, and what is still to be agreed. When a factory's e-mail asks AtomX something (payment, invoicing, terms), the factory agent's fixed reply links to it, written by the code; such a question never reaches the user.
- `track`: `factory_question` has `topics` (what the factory's question is about: `finish`, `part_substitution`, `files`, `design`, `quantity`, `date`, `other`) and `proposed_answer` (an answer the service proposes from the request's own facts, such as the finish written in the board file, or `null`). A question the factory writes in its e-mail now reaches the user too, in its own words, also when the e-mail carries an offer; while it is unanswered, no price is firm. A question for AtomX (payment, terms) never reaches the user. Specification 0.1-draft, revision 10.
- `check`: eight assembly checks in `pre_order_checks.findings` (`topic: "assembly"`), read in the board file and the BOM from what an assembler says goes wrong at assembly, with or without kicad-happy: an open via in a pad's paste, a thermal pad printed as one paste opening, silkscreen under a BGA, a BGA without mask between its balls next to dog-bone vias, one footprint for two packages, a second source in the BOM (a second part number column such as `MPN2` is now read into `alt_mpns`), HASL with a BGA or a 0.5 mm pitch, SMD connectors on the bottom of a board assembled on both sides. Each is a warning, never blocking, one per rule and per board; see [the check](docs/check.md#assembly-checks). On the examples: one on the ambient sensor (HASL at 0.5 mm), one on the Olimex UEXT-CH390 (second source of LAN1), one on the MLAB DRV10987 (thermal pad), none on the drone and the load switch.

### Changed
- `quote`: a recorded quote gives one price. `total` stays `null` while a line is unknown (most often the parts), and `partial_total` (`amount`, `currency`, `covers`, `excludes`) is then the price of what is known, with what it leaves out. `estimates[].total`, and `price` when one factory answers, are the same amount: on the AtomX network, AtomX's margin is one line of the estimate (`host_margin`), so the price the agent shows is the one the order takes; `complete: false` and `reason` say the price is partial. Specification 0.1-draft, revision 9.
- `order`: `expected_total` is the quote's `total`, else (sandbox) its `partial_total`'s `amount` and `currency`. `_meta.orderable_total` still gives the same amount, for 0.4.0.
- `quantity_break` says its amounts are the factory's: parts, shipping, duties and AtomX's margin are not in them.

- `check`: a Tag-Connect footprint (TC2030, TC2050, TC2070) is a line with nothing to buy (grey, `not_purchased`): its pads take a programming cable that stays on the bench. A part number other than Tag-Connect's own on such a footprint keeps the line to buy. The drone example's J1 is now grey: 19 lines to buy, 4 questions.
- `quote`: an offer of a third-party seller on DigiKey's Marketplace (`MarketPlace: true` on the product's packaging, Product Information API v4) counts as in stock and its price can enter the estimate, but it is not an authorized source: a price is `guaranteed` only when every line is in stock at an authorized source other than such a seller. A Marketplace seller that is the manufacturer itself counts as authorized; when the API does not say, the seller is a third party. Such a line keeps `in_stock: true` in `parts_check`, with the reason `stock not confirmed at an authorized source: in stock only through a third-party seller`, and `all_in_stock` is then `false`; the quote is `to_confirm` and says which line. No seller's name, price or stock is given. Specification 0.1-draft, revision 10.
- `quote`: when a factory buys the parts, the stock and prices are read in the currency of its grid where the distributor allows it, so that the parts can enter the price (no currency is converted). When they still cannot, `missing` names each line that blocks the parts, with its cause: no manufacturer part number, out of stock for the quantity needed, stock unknown, or no price in the grid's currency. A line whose part number is a generic code without a manufacturer (such as `MF-RES-0402-100`) is not asked at any distributor and stays unknown. In `parts_check`, a line every source answered on says `stock not confirmed at an authorized source: out of stock for the quantity needed at every source asked`.

### Added
- A fifth example, [`examples/drone-fc-nrf5340`](examples/drone-fc-nrf5340/expected-check.json): a drone flight controller (4 layers, all SMD) whose schematic gives a manufacturer part number on 19 of its 20 BOM lines (the 20th, J1, is a Tag-Connect footprint: nothing to buy), so `quote` reads the stock of its parts.

- `quote` (hosted service): the parts' stock and prices can also be read at TME (API v2, public prices only, an exact match on the manufacturer part number, else unknown; nothing cached). At Farnell, calls are spread at 2 a second and stop at 950 a day; a 403 with `retry-after` is waited for and asked again instead of reading as a refused key; nothing is cached by default. No change to the answers' format: no distributor's name, price or stock is given.

### Removed
- `_meta.priced_subtotal` of a quote: read `partial_total`.

## [0.4.0] - 2026-12-08

The first public release. No earlier version was published on npm.

**What works.** `check` reads a KiCad project on your machine (or a public GitHub project, on the hosted server and in the browser) and returns the BOM in colours, the questions, DRC and ERC, fabrication files and pre-order checks. `quote` returns each connected factory's price from its own formula, at once, as an `estimate`, with shipping and duties as estimates when a source exists; with the user's consent, it sends the firm request to the factories that can build the board. `track` follows a check, a request or an order.

**In the sandbox only.** `order` records the order of a quoted board with one approval link; the user approves the exact total on that link, never an agent. Nothing is paid and nothing is sent to a factory. With an `atx_test_` key, the whole path runs apart from the real service.

**Not there yet.** A `guaranteed` price (no factory has accepted its frame in writing), payment, steps entered by the factory, and any delivered order. The factories connected on a given day are listed at [app.getatomx.com/usines](https://app.getatomx.com/usines); with none, `quote` returns no price.

### Added
- The four verbs as MCP tools: `check`, `quote`, `order` and `track`, the four calls of the specification.
- `quote` gives the price per factory at once and, with `request_firm: true` and the person's consent, records the firm request in the same call. Each quote says its firmness (`guaranteed`, `to_confirm`, `estimate`), its channel, the factory's proven status, shipping and duties to the delivery country (estimates with their source, or `null` with the reason), and `suggested_changes` (`quantity_break`, and `use_stocked_part` when the parts' stock is read).
- `order` takes `quote_id`, `expected_total` and `idempotency_key`, refuses a total that changed (`total_changed`), an expired quote, a missing consent or an excluded country, and returns the order with its `approval_url`. The user approves it on that link. Nothing is charged.
- The service's HTTP API, described in [`specs/openapi.yaml`](specs/openapi.yaml) (OpenAPI 3.1) and [`docs/api.md`](docs/api.md), under `/api/v1`: `keys`, `health`, `checks` and `checks/{id}`, `estimate`, `quotes`, `orders` and `orders/{id}`, `factories`, `requests/{id}`.
  - An optional API key: `atx_live_…` raises the limits, `atx_test_…` uses the sandbox. The key is never required. `POST /api/v1/keys` gives a sandbox key without an account.
  - Limits per key or per address, with `429` and `Retry-After`.
  - A sandbox: requests are stored apart, reach no factory, are never charged, and every answer says `"mode": "sandbox"`. A firm request there is `quoted` at once, priced by a connected factory's formula when one can price the board, otherwise by the sandbox factory at 10 XTS per board (the ISO code reserved for tests, never a price).
- `check` over HTTP: `POST /api/v1/checks` takes a public GitHub link or a `.zip`, and `GET /api/v1/checks/{id}` returns the same result as the `check` tool.
- The public registry of connected factories (`GET /api/v1/factories`, the page `/usines`), with each factory's proven status computed by code.
- A fourth example, [`examples/peripheral-load-switch`](examples/peripheral-load-switch/expected-check.json): an all-SMD, two-layer board inside the starting frame.
- `ATOMX_API_KEY`: the local server sends the key when it is set.
- One-line installs: Claude Code, Cursor ("Add to Cursor" link), Codex, and any MCP client; the hosted server `https://mcp.getatomx.com/mcp` in `server.json` (`remotes`).
- Specification 0.1 (draft), its JSON Schemas and validated examples; the docs: [get started](docs/install.md), [HTTP API](docs/api.md), [connect your factory](docs/factories.md).
- [`ROADMAP.md`](ROADMAP.md), and issue forms for a bug, a factory that wants to connect ([`connect-a-factory.yml`](.github/ISSUE_TEMPLATE/connect-a-factory.yml)), and a feature request.
- `quote` takes `factory`, the id of a factory's own quote link (`/f/<id>`): only this factory answers, at its price with nothing added (`channel: factory_link`); an unknown id is `unknown_factory`. See [the factory link](docs/factory-link.md).
- `checkNextStep` in the check: the `next_step` of `check` points to a firm request only when a connected factory can build the board; otherwise it says so and points to `quote` for an estimate.

### Changed
- Errors of the service have one shape, `{ "error": { "code", "message", "details" } }`, with the codes listed in the specification and in `openapi.yaml`. The local server reads both this shape and the plain `{ "error": "…" }` of 0.3.
- `check` answers in English: the reasons of the BOM lines, the questions and their proposed answers, the starting frame, the limits and the errors. Where the files give nothing to propose, the answer says unknown and asks for the part number; no answer promises a review by a person.
- The consent texts and the quote terms no longer claim a non-disclosure agreement: no factory has signed a confidentiality agreement yet. Shipping and duties are estimates when a source exists, otherwise unknown with the reason; duties are in the price only when the customs classification is sure. Terms version `2026-12-08`.
- The texts say the product as it is decided: two levels of firmness (firm at once inside the factory's frame, firm within 24 calendar hours outside it), two modes (the factory's own link, where AtomX takes nothing, and the AtomX network, where a margin of 15 % of the factory's price is included in the total), and the proven status of each factory.

### Deprecated
- The five tools of 0.3 still answer, as aliases, until 0.5.0: `check_manufacturability` (use `check`), `estimate_price` and `request_firm_quote` (use `quote`), `place_order` (use `order`), `order_status` (use `track`).

## [0.3.0] - Not published

The state of the repository when it became public, on 8 Dec. 2026: the MCP server running on the user's machine, with five tools (`check_manufacturability`, `estimate_price`, `request_firm_quote`, `place_order`, `order_status`), AtomX Check, the skills, and the public frame and quote terms.

[0.4.4]: https://github.com/orpheo28/atomx/releases/tag/v0.4.4
[0.4.3]: https://github.com/orpheo28/atomx/releases/tag/v0.4.3
[0.4.2]: https://www.npmjs.com/package/atomx-mcp/v/0.4.2
[0.4.1]: https://github.com/orpheo28/atomx/releases/tag/v0.4.1
[0.4.0]: https://github.com/orpheo28/atomx/releases/tag/v0.4.0
