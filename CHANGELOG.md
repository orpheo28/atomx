# Changelog

All notable changes to this repository are written here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the npm package `atomx-mcp` follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html); before 1.0.0, a minor version can break things, and says so here.

**Two numbers.** This file follows the package `atomx-mcp` (0.4.0). The [specification](specs/atomx-spec.md) has its own number, 0.1-draft, and its own [changelog](specs/CHANGELOG.md): a new package does not change the specification, and the other way round.

## [0.4.0] - Unreleased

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

[0.4.0]: https://github.com/orpheo28/atomx/releases/tag/v0.4.0
