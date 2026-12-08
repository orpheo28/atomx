# Changelog of the AtomX specification

Each version of [`atomx-spec.md`](atomx-spec.md), its [schemas](schemas) and its [examples](examples). The rule of versions is in section 11 of the specification: a 0.x draft can change without notice, never without an entry here.

## 0.1-draft, revision 8, 8 Dec. 2026

**Added, on the host:** the factory's quote link. `factory.quote_url` is `https://app.getatomx.com/f/<id>`, with an opaque and stable id, and `factory.channels` lists `factory_link` and `network`. `quote` (`POST /api/v1/estimate`, `POST /api/v1/quotes`, the MCP tool) takes `factory`, the link's id: only this factory answers, the quotes are on `factory_link` with `host_margin` zero, and a firm request goes to this factory alone (no other factory is asked if it does not answer). The answer of `estimate` gives `channel` and `factory_link`. An order keeps the `channel` of its quote. `unknown_factory` (404) is now returned, for an unknown `factory`.

**Breaking:** none.

## 0.1-draft, revision 7, 8 Dec. 2026

**Changed:**
- Section 9: the registry lists the factories connected on a given day, and none when no formula is loaded; it no longer says that one pilot factory is listed.

**Added:**
- Section 3.5: the shipping rows of a grid, with `by_weight` (`weight_bands`, `per_kg_above`), `surcharges`, `source` (a carrier's published tariff, its URL and date) and `estimate`; how the host estimates a lot's weight without the factory's packed weight; shipping and duties amounts never equal a number of the grid while the factory is not named. `factory.country` in a grid is the origin the duties read.
- Section 4, Duties: the provisional classification, the customs value (CIF for the EU, FOB for the United States), the additional duties by origin, and the measures checked and not applied, in `sources`.

## 0.1-draft, revision 6, 8 Dec. 2026

**Changed:**
- Section 3.4: while the factory has not agreed in writing to be named, the host gives only the categories, each rounded to three significant digits, never a row of the formula, the stencil counted in `assembly` (`breakdown.stencil` `null` with that reason); of the control board, the month, a neutral source and whether the formula is within the tolerance (no board, quantity, gap or price). `proven_status.evidence.control_gap_pct` is `null` in that case.

## 0.1-draft, revision 5, 8 Dec. 2026

**Breaking, for a caller of the host:**
- `order` takes `quote_id`, `expected_total`, `idempotency_key`, `contact_name`, `shipping_country` and `consent_files_to_factory`, and returns the order of this specification with its `approval_url`. The statuses of an order are those of section 5 (`awaiting_approval`, `approved`, …); `pending_atomx_confirmation` remains only in the answers of the aliases `place_order` and `order_status`, until 0.5.0.

**Changed:**
- `factory.country` can be `null`: a factory that has not agreed in writing to be named gives its region only.
- Principle 5 reads "The user approves every order".

**Added:**
- Error codes on the host: `total_changed` (409), `quote_not_firm` (422), `unknown_order` (404), as in section 6.
- [`openapi.yaml`](openapi.yaml): `order` with `approval_url`, `GET /api/v1/orders/{id}`, the approval on the order's link (`POST /api/commande/{token}`), `GET /api/v1/factories`, and the quotes of the specification in the answer of `estimate` (`quotes`, with `delivered` and `suggested_changes`).

**Live:** section 9 lists what the host answers on 8 Dec. 2026: the order and its link in the sandbox, shipping and duties as estimates, `use_stocked_part` and `quantity_break`, the proven status in `factory_snapshot`, the registry.

## 0.1-draft, revision 4, 8 Dec. 2026

**Added:** an order step may carry `source` (optional): where it was read (`email`, a factory's reply read by the host's tracking agent) and where its date comes from (`message_text` or `message_date`). [`openapi.yaml`](openapi.yaml): `track` gives, for an order, `steps`, `expected_delivery` (the date the factory last announced; the promised date does not change) and `delay` (its date `null` when the factory gave none).

**Breaking:** none.

## 0.1-draft, revision 3, 8 Dec. 2026

The version stays 0.1-draft: nothing already written changes meaning. The npm package `atomx-mcp` has its own number (0.4.0): the two are not tied.

**Added:**
- The format of every error: `{ "error": { "code", "message", "details"? } }`, and `Retry-After` on `429` (section 6).
- Error codes: `invalid_request`, `invalid_api_key`, `unknown_check`, `unknown_request`, `check_not_finished`, `quote_declined`, `payload_too_large`, `internal_error`. `unknown_quote` has its own row. The codes of 9 Dec. keep their meaning; `outside_frame` is still not an error.
- [`openapi.yaml`](openapi.yaml): the API the AtomX host serves today (`/api/v1`), with its optional key, its limits and its sandbox. The routes of section 6 stay planned.

**Breaking:** none for a host. A caller that read the host's errors as `{ "error": "…" }` reads `error.message` now.

## 0.1-draft, revision 2, 8 Dec. 2026

Aligned with the product decisions of 8 Dec. 2026. No person at the host prices, reviews or routes a request.

**Breaking, for a host or a caller of the 8 Dec. draft:**
- `quote.status` has three values: `guaranteed` (inside the frame accepted in writing, or confirmed by the factory; held 3 days), `to_confirm` (outside the frame; the factory answers within 24 calendar hours, else the host proposes another factory or the quote expires) and `estimate` (the formula's price, that nobody holds yet; it cannot be ordered). The 24 business hours are gone.
- `factory.track_record` is removed. Its values move to `factory.proven_status.evidence` (`orders_delivered`, `on_time_share`, and `period` for `since`).
- `quote.factory_snapshot` holds `proven_status` instead of `orders_delivered` and `on_time_share`.
- `quote.breakdown.duties` is an object: `mode` (`included` or `receiver_pays`), `amount`, `tariff_code`, `sources`. The six categories of `breakdown` are required, `null` when unknown.
- Required in a quote: `channel`, `host_margin`, `created_at`, `unknown`. Required in an order: `channel`.
- `suggested_changes[].kind` values are listed in the order of the product: `use_stocked_part`, `quantity_break`, `single_side`, `reduce_distinct_parts`, `finish`, `panel`, then `avoid_through_hole`. `saves` can be `null`.

**Added:**
- `channel`: `factory_link` (the factory's own link, its price with nothing added) or `network` (the host sells; its margin is added to the factory's full price, in one total). `factory.channels` says which ones a factory signed for. No rate is part of the specification.
- `factory.proven_status`: `level` (`connected`, `price_proven`, `order_proven`, `on_time_proven`, `held_back`), `evidence`, `held_back_reason`, `computed_at`. Computed by the host, never declared by the factory; `null` without proof.
- `unknown`: the fields the host does not know, with the reason. Required in a quote, optional in a factory record and an order. A quote with an unknown category cannot be `guaranteed`.
- `quote.superseded_by`, `quote.created_at`, `factory.frame.tolerance_pct`.
- The error `quote_not_firm` (422).
- Section 11: the rule of versions, and this file.
- A second quote example, `quote-to-confirm.example.json`. Every example is validated against its schema by the repository's tests.

**MCP server 0.4.0:** the tools are named after the four calls, `check`, `quote`, `order`, `track`. The tools of 0.3.0 (`check_manufacturability`, `estimate_price`, `request_firm_quote`, `place_order`, `order_status`) stay as deprecated aliases until 0.5.0.

## 0.1-draft, revision 1, 8 Dec. 2026

First draft: three objects (factory, quote, order), four calls, the format of a price formula.
