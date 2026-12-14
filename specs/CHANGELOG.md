# Changelog of the AtomX specification

Each version of [`atomx-spec.md`](atomx-spec.md), its [schemas](schemas) and its [examples](examples). The rule of versions is in section 11 of the specification: a 0.x draft can change without notice, never without an entry here.

## 0.1-draft, revision 25, 14 Dec. 2026

**Added:** section 6, the error `delivery_changed` (409). A quote's total holds for its `delivery_country`: shipping and duties depend on it. An order to another country is refused and nothing is recorded, on `factory_link` as on `network`; so is an order to another region than the one a firm request gave, since the factory confirmed its price for that place. The caller quotes again for the new destination. Before, the order was taken at the first quote's total.

**Fixed:** in `openapi.yaml`, the order's host field `_meta.quote_status` is `simulated` for a firm quote of the sandbox, which no factory holds; it read `guaranteed`.

**Breaking:** for a caller that ordered a quote to another country than the quote's.

## 0.1-draft, revision 24, 14 Dec. 2026

**Fixed:** [`quote.schema.json`](schemas/quote.schema.json): on `factory_link`, `factory_id` may be `null`, as in the rest of the specification, while the factory has not agreed in writing to be named (the schema refused such a quote). Texts aligned with what the host does: `quote_url` is `null` until the factory has accepted its frame; `factory_snapshot` is given also for an unnamed factory; the deprecated aliases answer as the call they stand for; the host's margin rate is public (15 %, [`frame.json`](frame.json)); in `openapi.yaml`, the language of the check's texts, `unknown_check` and `approval_missing`.

**Breaking:** none.

## 0.1-draft, revision 23, 11 Dec. 2026

**Added:** section 3.1, three optional price variables read by `check`: `copper_oz` (the copper of each layer from the board's stackup, in ounces, null when the board does not declare it), `exposed_copper_cm2` (the copper left bare by the solder mask, both sides: what ENIG plates with gold) and `large_parts` (parts whose courtyard covers 10 cm² or more, which a factory places and solders by hand). A factory may price its bare board by its copper and its gold area, and a large module apart; without the variable, that line of its price is listed as missing.

**Breaking:** none.

## 0.1-draft, revision 22, 11 Dec. 2026

**Added:** `frame.area_cm2` (`min`, `max`, in cm²) in [`factory.schema.json`](schemas/factory.schema.json), the factory example and the registry: the board area a frame takes, which a third party could not say before. The host's starting frame is 15 to 90 cm² ([`frame.json`](frame.json), `guaranteed_price_frame.area_cm2`), and `check` now applies it like `quote`. On the AtomX host, `frame.price_validity_days` is 3 on every connected factory; the prices computed are limited per UTC day (per address, per API key, per factory: `429 rate_limited`).

**Changed:** section 3, the table of the two modes no longer says anything about a commission on the network.

**Breaking:** none.

## 0.1-draft, revision 21, 11 Dec. 2026

**Added:** section 5, *On `factory_link`, the factory sells*: a host may let the factory of the factory's own link take the payment itself. The order then goes to the factory once approved (the delivery address is given with the approval), the factory sends its invoice or its payment link with its conditions and, when it buys the parts, their confirmed price (step `accepted`), the user pays the factory directly, the factory confirms the payment (`paid`), and the steps follow. In `openapi.yaml`, the host's `_meta.sale` (`factory`) and `_meta.invoice` (amount, currency, parts, payment link, whether a PDF is attached, conditions, date), `_meta.payment.method` gains `factory`, `_meta.charged` stays `false` for such an order, `address` in the approval request, and two routes of the AtomX host on the order's link: the cancellation before payment (`/api/commande/{token}/annulation`) and the factory's invoice (`/api/commande/{token}/facture`). A factory silent 24 hours after the sending is reported to the user, who may cancel; the host refunds nothing, having taken nothing.

**Breaking:** none (optional fields and values; the order's statuses are unchanged). Off on the AtomX host until it is opened.

## 0.1-draft, revision 20, 11 Dec. 2026

**Added:** section 5, on the order: `tracking` (the carrier and the tracking number the factory gave when it shipped) and `delivery_gap_days` (the actual delivery date minus the promised one, in calendar days; `null` before delivery, and in `unknown` without a promised date). The steps `accepted`, `in_production` and `issue` (a problem the factory reports in its words, the status unchanged). In `openapi.yaml`, the host's `_meta.executed` and `_meta.charged` become booleans (true once the order went to its factory, and while it is paid and not refunded), `_meta.waiting_for` gains `delivery` (shipped: the user confirms receipt), and `_meta.payment`, `_meta.simulated` and `_meta.factory_page_url` describe the host's payment and its sandbox's simulated factory. Two routes of the AtomX host, on the order's link: the payment (`/api/commande/{token}/paiement`) and the receipt (`/api/commande/{token}/reception`). An order played by a simulated factory is never a factory's evidence.

**Breaking:** none (optional fields and new values; `executed` and `charged` stay `false` in the answer of `order`, which neither executes nor charges anything). Payment stays off on the AtomX host until it is opened.

## 0.1-draft, revision 19, 10 Dec. 2026

**Added:** section 4, `parts_in_stock` on the AtomX host's estimate: beside the price, never in it nor in a firm quote, what the BOM lines in stock at an authorized source come to, with the number and the part numbers of the lines that keep the parts out of the price.

**Changed:** a BOM line absent or out of stock at every source asked is out of stock (`in_stock: false`), no longer unknown; it stays unknown while a source does not answer (a limit, an outage, an error) or answers without a stock figure.

**Breaking:** none (an optional field; a line that was unknown can now be out of stock).

## 0.1-draft, revision 18, 10 Dec. 2026

**Changed:** section 1, rule 7; it replaces what revision 16 said of a factory that had not accepted the terms. The AtomX host sends such a factory the job, as a summary only (size, layers, counts, quantity, delivery country, deadline), under a reference that is not the request's id; the files open on the job's page once it accepts the terms for factories, in one click that accepts no frame, no price and no listing. It confirms a firm price only after that: before, it can only ask a question or refuse. A job and an approved order keep the versions of the terms and of the consent they got. A request no longer closes in `no_factory` for want of an acceptance. No call, field or status is added.

**Breaking:** none for a caller.

## 0.1-draft, revision 17, 10 Dec. 2026

**Added:** section 3.1, the optional price variable `feeder_positions`: one feeder position per BOM line to buy and per side where its SMD parts are placed (a line placed on both sides counts two). A factory may price its setup per feeder position; without the variable, that line of its price is listed as missing.

**Breaking:** none (an optional field; a client that does not send it gets a price with that line missing when the factory uses it).

## 0.1-draft, revision 16, 10 Dec. 2026

**Changed:** section 1, rule 7. The AtomX host sends a client's files, and serves a job's files, only to a factory that has accepted its terms for factories in force, under a consent given on the quote terms in force. A firm request with an earlier consent waits in `factory_inbox_off` until the person gives it again on the request page; when no factory that can build the board has accepted the terms, the request closes in `no_factory`. No call, field or status is added.

**Breaking:** none for a caller. A request that was waiting can now need the person's consent again, and a factory that has not accepted the terms is sent nothing.

## 0.1-draft, revision 15, 10 Dec. 2026

**Changed:** section 2.2. The AtomX host uses a factory's formula, free weeks and stock to compute its price and also, aggregated and anonymised with other factories' data, to improve the price and lead-time estimates for every factory; it never shows one factory's formula or values to another factory or to a customer, nor its prices to another factory, and deletes the factory's own data on written request. For its estimates, it keeps the outcome of each order (price, promised and actual dates, the factory's questions, reported defects) without the customer's files and without the customer's name. No call, object or field changes, and no shared estimate model is built yet.

**Breaking:** none for a caller. The host's terms change: a factory's data is no longer used for its own price only.

## 0.1-draft, revision 14, 9 Dec. 2026

**Added:** section 2.5, the status `listed`. A factory that accepted its public record, pre-filled by the host from the factory's own site, is in the registry with `proven_status.level: listed` and a `listing` object (section 2.1): what it declares, each value with where it comes from (`site` with the page, `factory`, `input`), the date of its acceptance and the version of the host's terms. Nothing is published before the factory accepts; it can correct or remove its record at any time. `quote` never prices a listed factory: `channels` is empty, `quote_url` is `null`, the frame is not accepted. `region` can be `null` for a listed factory (listed in `unknown`). `connected` and the four proven levels are unchanged.

**Breaking:** none (a level and an optional field added to the factory record; a caller that reads the registry sees records with `level: listed`, which it must not take for priced factories).

## 0.1-draft, revision 13, 9 Dec. 2026

**Added:** section 2.3, the acceptance of the frame is for one fingerprint of the frame. The factory accepts in one click on a private page, and can withdraw there; a frame changed since its acceptance is not accepted, and every quote of the factory is an `estimate` again until it accepts the new frame. The factory record has `frame.accepted_via` (`link`, `file` or `null`): on the AtomX host, `link` is a click on the factory's private page, `file` a date recorded by hand before that page existed. Section 2.2: the agreement keeps each acceptance with its fingerprint, date and withdrawal.

**Breaking:** none (a field added to the factory record; a factory whose frame changes after its acceptance gives estimates until it accepts again).

## 0.1-draft, revision 12, 9 Dec. 2026

**Added:** section 6, Questions from the factory. The user's agent answers the factory's question through `quote`: on the AtomX host, `POST /api/v1/quotes` (or the MCP tool `quote`) with `quote_request_id` and `factory_question_answer`, or `use_proposed_answer: true` to send `proposed_answer` as it is. The effect is the request page's: `answer` and `answered_at` filled, the factory's 24 hours restarted from the answer, the answer e-mailed to the factory. Only the requester answers (the same API key; without a key, whoever holds the id, as on the page). Four error codes: `not_requester` (403), `no_open_question`, `question_already_answered`, `no_proposed_answer` (409). In the sandbox, `sandbox_factory_question: true` on a firm request makes the sandbox factory ask a fixed demonstration question before it quotes; refused outside the sandbox.

**Breaking:** none (a variant of an existing call, four codes and an optional field added).

## 0.1-draft, revision 11, 9 Dec. 2026

**Changed:** section 2.3 and Firmness, section 4. "In stock" for a `guaranteed` price means at an authorized source: a third-party seller on a distributor's marketplace (DigiKey's Marketplace) is not one, unless it is the manufacturer itself; when the API cannot tell, it is a third party. Its offer still counts as in stock, and its price can enter the estimate. On the AtomX host, such a line in `parts_check` keeps `in_stock: true` with a `reason`, and `all_in_stock` is `false`.

**Breaking:** none (a quote that was `guaranteed` only through a marketplace seller is now `to_confirm`).

## 0.1-draft, revision 10, 9 Dec. 2026

**Added:** section 6, Questions from the factory. On the AtomX host, `factory_question` (in `track` of a firm quote request) has `topics` (`finish`, `part_substitution`, `files`, `design`, `quantity`, `date`, `other`; empty for a question typed on the factory's page) and `proposed_answer` (made by the host's code from the request's own facts, or `null`). A question the factory writes in its e-mail, with an offer too, reaches the user in the factory's own words; while it is unanswered, no price is firm and the factory cannot confirm one. A question for the host (payment, terms) never reaches the user.

**Breaking:** none (two fields added to an object of the host's answer).

## 0.1-draft, revision 9, 9 Dec. 2026

**Added:** section 4, One price. A quote has `partial_total` (`amount`, `currency`, `covers`, `excludes`): while `total` is `null`, the price of what is known, with what it covers and what it leaves out; `null` once `total` is known. It replaces the host's `_meta.priced_subtotal`. On the AtomX host, the estimate returned next to the quotes (`estimates[].total`, and `price` when one factory answers) is the same amount: on `network`, the host's margin is one of its lines (`host_margin`), and an estimate with a line unknown says so (`complete: false`, `missing`, `excludes`). In the sandbox, an order takes `total`, or `partial_total` while `total` is `null`.

**Changed:** `_meta.orderable_total` is kept, equal to `total` or to `partial_total`, for the clients of server 0.4.0. `_meta.priced_subtotal` is removed.

**Breaking:** for a caller that read `_meta.priced_subtotal` (read `partial_total`); for a caller that compared the AtomX host's `price` with the factory's price on `network` (it now includes the margin, as the order does).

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
