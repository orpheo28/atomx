# AtomX specification 0.1 (draft)

Version 0.1-draft, revision 25, 14 Dec. 2026. Three objects (factory, quote, order) and four calls (`check`, `quote`, `order`, `track`). It says how an electronics factory becomes orderable by an AI agent, and what each side can rely on.

**Changes from the first draft (revision 1):** three levels of firmness (`guaranteed`, `to_confirm`, `estimate`); the factory answers within 24 calendar hours; two channels (`factory_link`, `network`); the factory's proven status, computed by the host (it replaces `track_record`); the `unknown` list; duties included or paid by the receiver; suggested changes in the order of the product; the MCP tools named after the four verbs. Details in [`CHANGELOG.md`](CHANGELOG.md).

**Status.** This is a draft. The live service (`app.getatomx.com`, MCP server 0.4.4) answers the four calls as MCP tools. No person at AtomX prices, reviews or routes a request: the price comes from a factory's formula, and it stays an `estimate` while the factory has not accepted its frame in writing; the factory answers a firm request on its own page; nothing is paid or made yet: without a key the service is live and stops before payment; with an `atx_test_` key the whole path runs in a sandbox. Section 9 says what is live and what is planned. A missing value is unknown, never zero.

Machine-readable: [`schemas/`](schemas) (JSON Schema 2020-12; the quote and order schemas refer to definitions of the factory schema) and [`examples/`](examples) (fictional values, each validated against its schema: a `guaranteed` quote on the network, a `to_confirm` quote on a factory link). The public frame and delivery rules stay in [`frame.json`](frame.json) and [`quote-terms.md`](quote-terms.md).

## 1. Rules of the specification

1. **The factory keeps its price.** A quote is the factory's own formula applied to a board. AtomX compares regions, not neighbouring factories, and runs no bidding.
2. **The formula never leaves its host.** Whoever hosts the factory (AtomX by default, or the factory itself) evaluates the formula and returns a price. No call returns a coefficient.
3. **A quote is exact and repeatable.** The same board, quantity, factory and delivery country give the same total until `valid_until`.
4. **An order names its expected total.** It is refused if the total has changed. The same idempotency key never creates two orders.
5. **The user approves every order.** An agent can prepare an order; it cannot approve one.
6. **Unknown is not zero.** A value the host does not know is `null`, and the object lists it in `unknown` with the reason (section 6). The caller treats it as unknown, never as zero.
7. **Files move only with consent.** `check` runs on the caller's machine, or on the host when the caller uses the hosted server or the HTTP API. A price needs numbers, not files. Files go to a factory only after the person agrees. On the AtomX host, a factory is sent a job as a summary only (size, layers, counts, quantity, delivery country, deadline), under a reference that is not the request's id; the files, the board's name and its renders open on the job's page once the factory has accepted the host's terms for factories, in one click that accepts no frame, no price and no listing. It confirms a firm price only after that; before, it can only ask the person a question or refuse, and nothing it writes by e-mail confirms a price. A new job asks for the versions in force, of those terms and of the quote terms the person consented under; a job already open and an approved order keep the versions they got. A firm request not yet sent, whose consent was given under earlier quote terms, waits (`factory_inbox_off`) until the person gives it again on the request page (`web_url`).

## 2. The factory

One record per factory. The public part is published in the registry; the private part stays with the host. Schema: [`schemas/factory.schema.json`](schemas/factory.schema.json). Example: [`examples/factory.example.json`](examples/factory.example.json).

### 2.1 Public record

| Field | Meaning |
| --- | --- |
| `id`, `name`, `country`, `region` | Identity. `region` is one of `europe`, `asia`, `north_america`. Until the factory agrees in writing to be named, `name` is a generic label ("Pilot factory"), `country` is `null` and listed in `unknown`, and only `region` is given |
| `processes` | What the factory does: `smt`, `tht`, `bare_board`, `programming`, `functional_test`, `box_build` |
| `bare_board` | `in_house` or `bought`, with the region it buys from when known |
| `capabilities` | Max copper layers, min and max board size, smallest package, finest pitch, BGA, double-sided SMT, through-hole method, max unique parts before retooling |
| `inspection` | AOI on every board, X-ray in house, electrical test |
| `finishes` | Surface finishes offered |
| `certifications` | As stated by the factory, with the date stated |
| `frame` | Where the price is firm at once (section 2.3) |
| `channels` | The channels the factory signed for: `factory_link`, `network` (section 2.4) |
| `typical_lead_time_days` | Working days from complete order to shipment, inside the frame |
| `proven_status` | What real quotes and orders have proven about the factory (section 2.5). Computed by the host, never declared by the factory |
| `quote_url` | The factory's instant quote link, for its own customers |
| `listing` | Only for a `listed` factory (section 2.5): what the factory declares, each value with where it comes from (`site`, with the page; `factory`; `input`), the date it accepted its record and the version of the host's terms |
| `endpoint` | Where the four calls are answered: the AtomX host, or the factory's own |
| `unknown` | The fields of this record the host does not know, with the reason (section 6) |
| `spec_version`, `updated_at` | Version of this specification, date of the record |

### 2.2 Private part

Never returned by any call, never shown to another factory, deleted on the factory's written request.

On the AtomX host, for the formula, the free weeks and the stock: AtomX uses them to compute the factory's price. It also uses them, aggregated and anonymised with other factories' data, to improve the price and lead-time estimates for every factory. It never shows one factory's formula or values to another factory or to a customer, nor its prices to another factory, and deletes the factory's own data on written request. For its estimates, AtomX keeps the outcome of each order (price, promised and actual dates, the factory's questions, reported defects) without the customer's files and without the customer's name, to improve estimates for everyone. No shared estimate model is built yet.

| Field | Meaning |
| --- | --- |
| `formula` | The price formula and its coefficients (section 3) |
| `free_weeks` | Weeks with free capacity, and the price change the factory accepts on those weeks |
| `stock` | Parts the factory holds and accepts to use or sell |
| `contacts`, `agreement` | Who answers, and the written agreement on the frame: each acceptance with the fingerprint of the frame accepted, its date and time, and its withdrawal (section 2.3) |

### 2.3 The frame

The frame says where the factory holds its price and date without engineering review. The price is always computed at once; the frame decides how firm it is:

- **Inside a frame the factory accepted in writing**, the quote is `guaranteed`: the host holds the price, valid 3 days.
- **Outside it**, the quote is `to_confirm`: the same computed price at once, then a firm price once the factory has confirmed the slot and the date and the parts have been priced. The factory answers within 24 calendar hours; if it does not, the host proposes another factory that accepts the board, or the quote expires.
- **While the factory has not accepted any frame in writing**, or when the formula missed the factory's price on a control board by more than the tolerance it accepted, every quote is an `estimate`.

Starting frame, from [`frame.json`](frame.json) (`guaranteed_price_frame`, a hypothesis of 3 Dec. 2026): SMD only, 2 to 4 copper layers, a board of 15 to 90 cm², up to 100 boards, at most 60 different parts, every part in stock beyond the quantity asked at an authorized source. A third-party seller on a distributor's marketplace (DigiKey's Marketplace) is not an authorized source, unless the seller is the manufacturer itself or the API cannot tell (then it is a third party): its offer counts as in stock and its price can enter the estimate, but it never makes a price `guaranteed`. Each factory states its own limits and the tolerance it accepts on a control board (`tolerance_pct`); a factory's frame can be narrower or wider. No guaranteed price is given outside a frame the factory accepted in writing.

**The acceptance is for one fingerprint of the frame.** The host computes the fingerprint of the frame it shows the factory (on the AtomX host: SHA-256 of the canonical JSON of the frame, keys sorted, blank values left out, without the acceptance's date) and records the acceptance with it, with the frame and the text shown, the date and time, and who accepted. The factory accepts in one click on a private page, and can withdraw on the same page; nothing is negotiated and no account is needed. The frame counts as accepted while the latest acceptance is not withdrawn and its fingerprint is the frame's today: when a value of the frame changes (layers, limits, packages excluded, tolerance, validity), the acceptance no longer holds, every quote of the factory is an `estimate` again, and the factory is asked again. No acceptance is deleted. In the public record, `frame.accepted_via` says how the frame was accepted: `link` (the factory's private page), `file` (a date the host recorded by hand before that page existed, read only while no acceptance is recorded for the factory) or `null`.

### 2.4 Two channels

A quote is made on one of two channels, named in its `channel` field.

| | `factory_link` | `network` |
| --- | --- | --- |
| Where the customer comes from | The factory's own link (`quote_url`), on its site or in its emails | An agent, a design tool, the host's page |
| What the customer sees | The price of this factory only | A price per region, then the factory chosen |
| Who sells | The factory; the host provides the software | The host |
| The total | The factory's price, with nothing added | The factory's price plus the host's margin, in one total paid by the customer |
| What the factory receives | Its price, on its own terms | Its full price |

The margin is a value of the host, not of this specification: a quote shows its amount (`host_margin`), never a rate. On `factory_link` it is zero.

### 2.5 Proven status

The host computes the status of each factory from what really happened, never from what the factory says. A value without proof stays `null`: unknown, not zero.

| `level` | What proves it |
| --- | --- |
| `listed` | Nothing: the factory accepted its public record, with what it declares. No formula, no frame, no price |
| `connected` | A public record and a formula, no proof yet |
| `price_proven` | The formula found the factory's real price, within the tolerance, on a control board it had not seen |
| `order_proven` | At least one paid order, accepted by the factory and delivered |
| `on_time_proven` | Orders delivered on the promised date, with their share and the period |
| `held_back` | An order refused after acceptance, a delivery later than the promised date, or a price gap outside the tolerance. The factory goes behind the others until the cause is fixed and a new order proves it |

`evidence` holds what the level rests on: `control_gap_pct` (the gap on the control board, in percent; `null` while the factory has not agreed in writing to be named, see section 3.4) and `control_checked_at`, `orders_delivered`, `orders_on_time`, `on_time_share` (from `promised_delivery_date` and `actual_delivery_date` of delivered orders, section 5) and the `period` they cover. `held_back_reason` is `refused_after_acceptance`, `late_delivery` or `price_gap`, and `null` otherwise. Quotes return the status of their factory at the time of the quote (`factory_snapshot`); at a comparable price, `on_time_proven` factories come first.

**A listed factory is declared, not proven.** A host may pre-fill a factory's record from the factory's own public site: each value keeps the page it was read on and the date, and what is not found stays unknown. The record is private until the factory accepts it; nothing is published in a factory's name before that. Once accepted, the record is in the registry with `level: listed` and `listing`; the factory can correct it or remove it at any time. `quote` never prices a listed factory and no request reaches it: `channels` is empty, `quote_url` is `null`, the frame is not accepted, and `unknown` says why. `listed` is not a step of the proven ladder: a factory becomes `connected` only with a formula.

## 3. The price formula

The format of a formula is public, so that a factory can host it itself. Its values are private. Schema: [`schemas/formula.schema.json`](schemas/formula.schema.json). Example with fictional values: [`examples/formula.example.json`](examples/formula.example.json).

### 3.1 Inputs

The formula reads the price variables of the board (`PriceVariables` version 1 in [`packages/check/src/price-variables.ts`](../packages/check/src/price-variables.ts)), the quantity and the BOM lines. The eight variables are the ones a factory listed on 3 Dec. 2026:

| Variable | Read from |
| --- | --- |
| Single board or panel | The factory's choice: its formula says when it panels. The board gives its size |
| Size | `width_mm`, `height_mm`, `copper_layers`, `thickness_mm`, `copper_oz` (optional: the copper of each layer, in ounces, from the stackup) |
| Solder joints | `smd_joints`, `tht_joints` |
| Parts | `placed_parts`, `smd_parts`, `distinct_parts`, `feeder_positions` (optional: one per BOM line and per side of its SMD parts), `large_parts` (optional: courtyard of 10 cm² or more, placed and soldered by hand) |
| One or two sides | `sides`, `top_parts`, `bottom_parts` |
| Through-hole parts | `through_hole_parts` |
| Inspection | AOI always; X-ray when `bga_count` is above zero; test when asked |
| Finish | `finish` (`HASL_LF` or `ENIG`), `exposed_copper_cm2` (optional: copper bare under the solder mask, both sides, what ENIG plates with gold) |

The stencil is priced apart (`stencils`: one per assembled side).

### 3.2 Terms

A formula is a list of terms. Each term has a `basis` and a `unit_price`, with optional quantity breaks.

| Basis | Multiplied by |
| --- | --- |
| `per_order` | 1 (setup, retooling above the unique-part limit) |
| `per_stencil` | Number of stencils |
| `per_board` | Quantity (AOI, X-ray, second side, finish, test, programming) |
| `per_placed_part` | Quantity × parts placed on one board |
| `per_smd_joint`, `per_tht_joint` | Quantity × joints on one board |
| `per_panel` | Number of panels, from the factory's panel rule |
| `parts_markup` | The cost of the parts, when the factory buys them |
| `bare_board` | A table by size, layers, finish and quantity, or the price of the board house the factory buys from |

Each term belongs to one category of the total: `boards`, `parts`, `assembly`, `stencil`. Shipping and duties are added by the host for the delivery country. A blank term stays unknown, and a quote that needs it cannot be `guaranteed`.

### 3.3 Fitting

1. The factory fills its grid once (capabilities, terms, frame). The grid gives the coefficients.
2. The factory's real quotes fit the terms the grid leaves blank. **At least one board, or one board × quantity line, is kept out of the fitting**: the formula must find its price without having seen it. Three quotes cannot determine a formula that has more terms than that; without a grid, the price stays an `estimate`.
3. The host records, for each control board, the factory's total and the formula's total. The formula gives `guaranteed` quotes only when the gap is inside the tolerance the factory accepted in writing.
4. Every later real quote or order becomes a new control board. A gap outside the tolerance takes the factory back to `to_confirm` until the formula is corrected, and its proven status to `held_back`.

The record `fit` (private) holds the number of quotes checked, the largest gap, and the date.

### 3.4 Execution

- Evaluation is a pure function of the formula, the price variables, the quantity and the delivery country. It runs on the host only. No language model sets a price.
- A quote returns the total and its categories, with the drivers of the price (section 4). It returns no term and no coefficient.
- The host limits the number of quotes per caller and per factory, and rounds amounts, so that coefficients cannot be recovered by asking for many boards. This limit is a known weak point; the factory is told so before it agrees.
- While the factory has not agreed in writing to be named, a quote or an estimate gives only the categories of section 4 (`boards`, `parts`, `assembly`, `shipping`, `duties`), each rounded to three significant digits, and the total of these: never a row of the formula, since a per-order row is its own coefficient and a per-board row gives it by division. The stencil is counted in `assembly` (`breakdown.stencil` is then `null`, with that reason in `unknown`, and the total does not wait for it): priced once per order and alone in its category, its amount would be its coefficient. Of its control board it gives the month, a neutral source and whether the formula is within the tolerance the factory accepted (yes, no, or none yet): never the board, the quantity, the gap or a price, since a control board can be a public design whose formula price anyone can ask. Once the factory is named, the rows of its formula (each with how it varies, never a coefficient) and its control board come back.
- Formulas are not written to logs.

### 3.5 Shipping rows

Shipping is not a term of the formula: the host adds it for the delivery country from the factory's shipping rows, or from a carrier's published tariff written in the same form. One row per group of countries:

| Field | Meaning |
| --- | --- |
| `countries` | ISO 3166-1 alpha-2 codes, or `EU` for the member states |
| `unit` | `per_order`, `per_board`, or `by_weight` |
| `price` | The price per order or per board; `null` for `by_weight` |
| `weight_bands` | `by_weight`: `[{ max_kg, price }]`, the price of a shipment up to each billing weight, rising; the lot's weight is rounded up to the next band |
| `per_kg_above` | `by_weight`, optional: `{ from_kg, to_kg, price_per_kg }` above the last band, the weight rounded up to the next kg |
| `surcharges` | Optional: `[{ label, pct, source, read_at }]`, in % of the transport price (a carrier's fuel surcharge of the week, for instance) |
| `days` | Calendar days from shipping to delivery; `null` when unknown (no delivery date is then given) |
| `carrier` | Optional: the carrier and service |
| `duties` | `included` (DDP), `receiver_pays` (DAP), `{ price, unit: "per_order" }`, or `null` |
| `source` | Optional: `{ kind: "published_tariff", url, read_at, note }` when the price is a carrier's published tariff and not the factory's own |
| `estimate` | `true` when the price is an estimate (a published tariff, an estimated weight) |

Without the factory's packed weight, the host estimates the lot's weight and says so: the board's outline × its thickness × the typical density of FR-4 (1.85 g/cm³), times 2 for parts, solder and bag, plus 1 kg of packing per shipment. The shipping amount is always marked as an estimate, with its source. While the factory is not named, the shipping and duties amounts are rounded like the categories and never equal a number of the factory's grid: they are raised by one step of their third significant digit when they would.

The factory's country (`factory.country` in its grid, ISO alpha-2) is the origin the duties read (section 4, Duties).

## 4. The quote

A quote is the price of one board, one quantity, one factory or region, and one delivery country, with how firm it is. Schema: [`schemas/quote.schema.json`](schemas/quote.schema.json). Example: [`examples/quote.example.json`](examples/quote.example.json).

| Field | Meaning |
| --- | --- |
| `id` | Quote id |
| `design_fingerprint` | Hash of the price variables and BOM lines the quote was computed from. A changed design is a new quote |
| `quantity`, `delivery_country` | As asked |
| `channel` | `factory_link` (the factory's own link) or `network` (section 2.4) |
| `factory_id`, `region` | The factory, or the region when the factory is named after the order |
| `status` | How firm the price is (below) |
| `total` | Exact amount and currency: what the customer pays, VAT excluded. `null` when a category is unknown |
| `partial_total` | While `total` is `null`: the price of what is known, `{ amount, currency, covers, excludes }` (below, One price). `null` when `total` is known |
| `breakdown` | Six categories: `boards`, `parts`, `assembly`, `stencil`, `shipping`, `duties`. VAT excluded |
| `host_margin` | The host's margin included in `total`. Zero on `factory_link` |
| `delivery_date` | Date the boards arrive |
| `created_at`, `valid_until` | When the quote was made, and the end of its validity |
| `answer_by` | For `to_confirm`: when the factory's answer is due, 24 calendar hours after `created_at` |
| `superseded_by` | For `to_confirm`: the quote that replaces this one, from the same factory once it confirmed, or from another factory when it did not answer. `null` otherwise |
| `drivers` | What moves this price: for example the number of different parts, the second side, an X-ray inspection |
| `suggested_changes` | Changes that lower the price or the lead time (below) |
| `outside_frame` | When `to_confirm`: the limits of the frame the board exceeds |
| `factory_snapshot` | The factory's proven status at the time of the quote (section 2.5), given also while only a region is named |
| `unknown` | The fields the host does not know, with the reason (section 6) |

On `network`, `total` is the sum of the categories counted in it plus `host_margin`; on `factory_link`, the sum of the categories. Duties paid by the receiver are not in `total`.

### One price

A quote gives one price, and says whether it is whole:

- `total` is the whole price. It is `null` as long as one category it counts is unknown (most often the parts, before the factory's firm answer), and only a quote with a `total` can be ordered outside the sandbox.
- `partial_total` is the price of what is known while `total` is `null`: the factory's known lines, the host's margin on them on `network`, and shipping and duties when they are in the price. `covers` lists what is in it, `excludes` what is not, in words (a blank line of the factory's formula, the parts, duties paid by the receiver, VAT). It is never presented as a total. It is `null` when `total` is known.

```json
"total": null,
"partial_total": { "amount": 613.2, "currency": "USD", "covers": ["Boards", "Assembly, stencil included", "Shipping to FR", "AtomX margin"], "excludes": ["AOI (blank in the grid)", "Parts: priced in the firm quote.", "VAT."] }
```

While some parts lines keep the parts out of the price, the AtomX host's estimate gives beside it `parts_in_stock`: what the lines in stock at an authorized source come to, with the lines that block. It is never in `total`, `partial_total` or a firm quote. A line absent or out of stock at every source asked is out of stock (`in_stock: false`), not unknown; it stays unknown while a source does not answer (a limit, an outage) or answers without a stock figure.

A host that also returns its own estimate next to the quote (the AtomX host's `estimates[]` and `price`) gives the same amount there, marked incomplete (`complete: false`, with its `missing` lines and `excludes`). On `network`, the host's margin is then one line of that estimate (`host_margin`).

### Firmness

| `status` | When | What it commits |
| --- | --- | --- |
| `guaranteed` | Inside the frame the factory accepted in writing, every part in stock beyond the quantity at an authorized source (a third-party marketplace seller does not count), nothing unknown; or a `to_confirm` quote the factory has confirmed | The host holds the total until `valid_until`, 3 days after `created_at` |
| `to_confirm` | Outside the frame, including any quantity above the factory's ceiling | The formula's price at once. The factory confirms within 24 calendar hours (`answer_by`); otherwise the host proposes another factory that accepts the board, or the quote expires |
| `estimate` | The factory has not accepted a frame in writing, or its formula missed a control board by more than the tolerance | The formula's price, that nobody holds yet. It cannot be ordered |

A quote with a category in `unknown` cannot be `guaranteed`.

### Duties

`breakdown.duties.mode` says who pays them, following the customs classification of the board:

- `included`: the classification is sure (a published binding decision for a comparable board and the official tariff agree). The amount is in `total` and is held like the rest of the quote.
- `receiver_pays`: the classification is uncertain. `amount` is an estimate of what the receiver pays on delivery, written on the quote and left out of `total`. The quote stays firm for everything else.

`tariff_code` and `sources` give the classification and the official tariff and published decisions it rests on.

Until a classification is sure, the host uses a provisional one, never sure, and cites it: the duties are `receiver_pays`, with an amount from the official rate of the delivery country (TARIC for the EU, HTS for the United States, with the additional duties for the board's origin) on the customs value: the goods and their shipping to the border for the EU (CIF), the goods without international shipping for the United States (FOB). A rate that depends on an origin the host does not know leaves the amount `null` with the reason. `sources` also lists the measures checked and found not to apply at the date.

### Suggested changes

Each change says what to change, why, and what it saves. The caller applies it to the design and asks for a new quote; the new quote has a new fingerprint. The kinds, in the order the host learns to compute them:

1. `use_stocked_part`: a part the factory holds;
2. `quantity_break`: a quantity threshold;
3. `single_side`: parts on one side only;
4. `reduce_distinct_parts`: fewer different parts, under the retooling threshold;
5. `finish`: the surface finish;
6. `panel`: the panel;
7. `avoid_through_hole`: no through-hole part to solder.

| Field | Meaning |
| --- | --- |
| `kind` | One of the kinds above |
| `target` | The BOM line or board property concerned |
| `proposal` | The change, in words, with the part number when a part is proposed |
| `saves` | Amount and days saved. `null`, or `null` amounts, when the host cannot compute it |
| `evidence` | Where the proposal comes from: the factory's stock, its frame, its formula |

A proposed part is never stated as equivalent: it is a proposal, to be checked by the designer.

## 5. The order

Schema: [`schemas/order.schema.json`](schemas/order.schema.json). Example: [`examples/order.example.json`](examples/order.example.json).

| Field | Meaning |
| --- | --- |
| `id` | Order id |
| `quote_id` | The quote ordered. It must be `guaranteed` |
| `channel` | The channel of the quote |
| `expected_total` | The total the caller saw. The order is refused with `total_changed` if it differs from the quote's total |
| `idempotency_key` | Chosen by the caller. A second call with the same key returns the first order |
| `approval` | `by` (the user), `at` (date and time), `method` (`link`, `purchase_order`). Empty until the user approves |
| `approval_url` | The one link of the order, from approval to delivery |
| `status` | `awaiting_approval`, `approved`, `paid`, `accepted_by_factory`, `in_production`, `shipped`, `delivered`, `cancelled`, `refused` |
| `consent_files_to_factory` | The consent text recorded, word for word |
| `steps` | The track of the order (below) |
| `promised_delivery_date`, `actual_delivery_date` | The date of the quote, and the date the boards arrived |
| `tracking` | The carrier and the tracking number the factory gave when it shipped; `null` before |
| `delivery_gap_days` | `actual_delivery_date` minus `promised_delivery_date`, in calendar days (positive: late); `null` before delivery, and in `unknown` without a promised date |
| `unknown` | The fields the host does not know, with the reason (section 6) |

### Steps

`accepted`, `in_production`, `parts_purchased`, `bare_board_received`, `assembled`, `tested`, `shipped`, `issue`, `delivered`. Each step has a date, who reported it (`factory`, `host`, `carrier`), an optional note and optional photos. The factory reports steps on its page or by replying to an email; it installs nothing. `issue` is a problem the factory reports, in its words, without changing the status. `delivered` is reported by the user on the order's link (`host`) or by the carrier.

The factory's `proven_status.evidence.on_time_share` is computed from `promised_delivery_date` and `actual_delivery_date` of delivered orders (their `delivery_gap_days`). An order played by a host's simulated factory, in a sandbox, is never evidence.

## 6. The four calls

The calls are defined here as HTTP requests. In MCP they are tools with the same names; the mapping to the tools of server 0.4.x is in section 9. The AtomX host serves them under `/api/v1`, described in [`openapi.yaml`](openapi.yaml): `quote` is `POST /api/v1/estimate` (which records the quotes) and `POST /api/v1/quotes`, `order` is `POST /api/v1/orders` (with the approval on `approval_url`), `track` is `GET /api/v1/orders/{id}` and `GET /api/v1/requests/{id}`, the registry is `GET /api/v1/factories`. It needs no key; an optional key raises its limits, and a sandbox key (`atx_test_`) keeps the requests apart, sent to no factory and never charged.

| Call | Request | Answer |
| --- | --- | --- |
| `check` | A design on the caller's machine, and optionally a factory or region | Ready or not; the exact list of what blocks, per factory; the price variables and BOM lines |
| `quote` — `POST /v1/quotes` | Price variables, BOM lines, quantity, delivery country, channel, factory or region; or the answer to a factory's question on a firm request (below) | One quote per factory or region, each with its firmness; or the question once answered |
| `order` — `POST /v1/orders` | `quote_id`, `expected_total`, `idempotency_key`, contact, consent | An order in `awaiting_approval`, with `approval_url` |
| `track` — `GET /v1/orders/{id}` | The order id, or nothing for the caller's orders | The order, its status and its steps |

On the caller's machine, `check` sends nothing. On the hosted server or over the HTTP API, the host reads the project. The registry of factories is a public file, read and not called: `GET /v1/factories` and `GET /v1/factories/{id}` return public records only.

### Unknown values

When the host does not know a value, it does not guess. It asks whoever knows (the factory, through its page or its inbox; the customer, through its agent or the link of the order), or it answers unknown: the value is `null`, and the object's `unknown` list names the field and the reason.

```json
"unknown": [
  { "field": "breakdown.parts", "reason": "Two BOM lines have no part number: no authorized source can price them." }
]
```

`field` is the path of the value in the object, with dots. A quote whose `unknown` list names a category of `breakdown` or `total` is `to_confirm` or `estimate`, never `guaranteed`.

### Questions from the factory

A factory may need a choice only the customer can make before it holds a price: the finish, a part to substitute, a missing file, the design, the quantity, a date. On the AtomX host, `track` of a firm quote request (`GET /api/v1/requests/{id}`) gives it in `factory_question`, whether the factory typed it on its page or wrote it in its e-mail (read by the host's agent, with an offer too):

```json
"factory_question": {
  "asked_at": "2026-12-09T10:12:00Z",
  "text": "Can we use ENIG instead of HASL?",
  "topics": ["finish"],
  "proposed_answer": "The board file specifies the lead-free HASL finish.",
  "answer": null,
  "answered_at": null
}
```

- `text` is the factory's own words, checked in its message, without the factory's name; never a paraphrase.
- `topics` is from a closed list: `finish`, `part_substitution`, `files`, `design`, `quantity`, `date`, `other`; empty for a question typed on the factory's page.
- `proposed_answer` is made by the host's code from the request's own facts only (the finish written in the board file, the quantity, the wanted date), or `null`. The user sends it or not; nothing goes to the factory without the user.
- While `answer` is `null`, the factory waits for it: no price is firm, and the factory cannot confirm one. Once the user answers, the factory has 24 hours again.

The user answers through `quote`, by their agent, or on the request's page (`web_url`): the same answer, with the same effect. On the AtomX host, `POST /api/v1/quotes` (or the MCP tool `quote`) with these fields and no other:

```json
{ "quote_request_id": "AQ-20261209-ABCDEFGHJK", "factory_question_answer": "Keep the lead-free HASL finish of the board file." }
```

- `quote_request_id` is the id of the firm request, as `quote` returned it; `factory_question_answer` is the answer, passed on to the factory as written, 4,000 characters at most. `use_proposed_answer: true` instead sends `proposed_answer` as it is, once the user agreed to it.
- The effect is the page's: `answer` and `answered_at` are filled, the factory has 24 calendar hours again from the answer (`response_target`), and the answer goes to the factory by e-mail and on its page. Nothing is computed or recorded besides.
- Only the requester answers: a request made with an API key takes the same key; a request made without a key (the quote page, a call without a key) is answered by whoever holds its id, as its page is. The agent passes on the user's answer; it does not answer in the user's place.
- Refused, and nothing recorded: `unknown_request` (no firm request has this id), `not_requester` (another key), `no_open_question` (no question waits), `question_already_answered` (an answer cannot be changed), `no_proposed_answer` (`use_proposed_answer` on a question without one), `invalid_request` (an empty answer, one over 4,000 characters, or other fields in the call).
- The answer is the question, answered, with the request's `status` (`waiting_factory`), `response_target` and `quote` (`null` until the factory confirms).

In the sandbox (an `atx_test_` key), a firm request with `sandbox_factory_question: true` is not quoted at once: the host's sandbox factory first asks a fixed question, whose text says it is a demonstration and not a factory's (`topics: ["finish"]`, `proposed_answer` from the board file when it writes a finish). Once the user answers it through `quote`, the sandbox factory quotes at once, as every sandbox request is quoted. Nothing is sent. Outside the sandbox the field is refused (`invalid_request`).

A question for the host itself (payment, invoicing, terms) is never passed to the customer.

### Approval and payment

1. `order` creates the order in `awaiting_approval` and returns `approval_url`.
2. The user opens the link, sees the factory, the total and the date, and approves. The consent to send the files is recorded word for word, with the date and time. The agent cannot do this step.
3. The names and the delivery country are screened against the EU and US sanctions lists. A match refuses the order, with the reason; the customer can correct a typing error.
4. Payment follows approval, in full: a payment link, or a purchase order and a bank transfer for companies. Payment is not part of this specification: it is handled by the host.
5. The order goes to the factory complete and paid. The factory accepts, asks a question or refuses. A refusal refunds the customer, or the host proposes another factory at the same total or less.

**On `factory_link`, the factory sells (revision 21).** The host may let the factory take the payment itself (the AtomX host: in the sandbox only, with a simulated factory, until it opens it; the order says so in `_meta.sale: "factory"`). The user gives the delivery address with the approval, and the order goes to the factory at once, before any payment. The factory sends its invoice or its own payment link, with its conditions and, when it buys the parts, their confirmed price: that is its acceptance (step `accepted`, `_meta.invoice`). The user pays the factory directly; the host takes nothing and never holds the money. The factory confirms it received the payment, and the order is `paid`; its steps follow as above. Until then the user may cancel (`cancelled`); a factory silent for 24 calendar hours is reported to the user, who decides. The host refunds nothing: it took nothing.

### Who can call what

| Caller | Without an account | With an identified person |
| --- | --- | --- |
| Agent or tool | `check`, `quote`, the whole path up to `awaiting_approval` (sandbox) | — |
| Person | — | Approve an order, pay, see its steps |
| Factory | — | See its own record and formula, confirm a `to_confirm` quote, report steps, answer orders (factory token) |

A delivery country under sanctions is refused before anything is recorded; see `frame.json`.

### Errors

Every error is one object, `{ "error": { "code": "…", "message": "…", "details": { … } } }`: `code` is one of the codes below, `message` says what to fix, in English, and `details` is optional (for `rate_limited`: `retry_after_s`, `limit`, `window_s`). A `429` also carries a `Retry-After` header, in seconds. The host's current API ([`openapi.yaml`](openapi.yaml)) answers in this format with the codes it can return.

| Code | HTTP | Meaning |
| --- | --- | --- |
| `outside_frame` | 200 | Not an error: the quote is `to_confirm`, with the limits exceeded |
| `total_changed` | 409 | `expected_total` differs from the quote's total |
| `delivery_changed` | 409 | The delivery country is not the quote's, or the region is not the one a firm request was confirmed for: nothing is recorded; quote again for that destination |
| `idempotency_conflict` | 409 | The `idempotency_key` already has an order on another quote: the same key replays only its own order |
| `quote_expired` | 410 | `valid_until` is past: ask for a new quote |
| `quote_not_firm` | 422 | The quote is `estimate` or `to_confirm`: it cannot be ordered yet |
| `design_changed` | 409 | The fingerprint differs from the quote's |
| `approval_missing` | 422 | An action that needs the person's approval |
| `consent_missing` | 422 | Files would go to a factory without recorded consent |
| `country_excluded` | 403 | Delivery country or party refused; nothing is recorded |
| `not_requester` | 403 | The answer to a factory's question comes from another key than the request's |
| `unknown_factory` | 404 | No factory has this id |
| `unknown_order` | 404 | No order has this id, or the order's link is wrong |
| `unknown_quote` | 404 | No quote has this id |
| `unknown_check` | 404 | No check has this id |
| `unknown_request` | 404 | No request (check, quote or order) has this id |
| `check_not_finished` | 409 | The check is still running: track it, then quote |
| `quote_declined` | 409 | The quote was declined: ask for a new quote |
| `no_open_question` | 409 | No question from the factory waits for an answer on this request |
| `question_already_answered` | 409 | The factory's question was already answered: an answer cannot be changed |
| `no_proposed_answer` | 409 | `use_proposed_answer` on a question without `proposed_answer` |
| `invalid_request` | 400 | The body is unreadable, or a field is missing or invalid; the message names it |
| `invalid_api_key` | 401 | An Authorization header that is not a known, active key. A key is never required |
| `payload_too_large` | 413 | The project sent is over the host's limit |
| `rate_limited` | 429 | Too many calls for this caller or this factory; wait `Retry-After` seconds |
| `internal_error` | 500 | An error at the host; nothing was recorded twice |

## 7. Bill of materials

The calls accept BOM lines in the AtomX line format: `qty`, `value`, `footprint`, `mpn`, `manufacturer`, `status` (`PriceBomLine`). No reference designator and no project name are sent for a price.

The target exchange format is CycloneDX (ECMA-424), with components of type `device`. The mapping of the line fields to CycloneDX is not fixed in 0.1; it is planned for 0.2.

## 8. Hosting it yourself

A factory can answer the four calls on its own server. It is conformant when:

- its public record validates against `schemas/factory.schema.json`;
- its quotes and orders validate against their schemas;
- it follows the seven rules of section 1, in particular rules 3, 4, 5 and 6.

Its registry entry then names its own `endpoint`. Its `proven_status` is still computed by the registry's host, from the orders it carried. By default AtomX hosts the record, the formula and the calls, and the factory installs nothing. A reference evaluator for formulas is planned, not published.

## 9. What is live on 12 Dec. 2026

The MCP server 0.4.x names its tools after the four calls (since 0.4.0). The five tools of 0.3.0 stay as deprecated aliases until 0.5.0: they take the same inputs and answer as the call they stand for (`place_order` follows `order`).

| Call | MCP tool (0.4.x) | Deprecated alias | Live | Not yet |
| --- | --- | --- | --- | --- |
| `check` | `check` | `check_manufacturability` | Reading of KiCad projects, BOM status, questions, DRC and ERC, fabrication files, pre-order checks | Rules per factory from its record |
| `quote` | `quote` | `estimate_price`, `request_firm_quote` | The formula's price per factory, at once, recorded as a quote of this specification (`estimate.quotes[]`) with `channel`, `factory_snapshot.proven_status`, `design_fingerprint` and `unknown`; shipping and duties as estimates (`null` with the reason without a grid row or an official rate); the suggested changes `use_stocked_part` (when the parts' stock is read at authorized distributors) and `quantity_break` (from the factory's grid). With `request_firm: true` and the user's consent, a firm request recorded for the factories that can build the board; it reaches them once the host's factory inbox is open (`factory_inbox_off` until then). In the sandbox it is quoted at once | Sending a firm request to a real factory; a `guaranteed` price (no frame accepted in writing yet); duties by classification; the other suggested changes |
| `order` | `order` | `place_order` | The order of a recorded quote, with `expected_total` and `idempotency_key`, in `awaiting_approval`, and its `approval_url`; the user approves on the link, then the order stays `approved`. Errors `total_changed`, `quote_expired`, `consent_missing`, `country_excluded`. Payment on the link, the purchase order to the factory, its steps, the receipt and `delivery_gap_days` are built and off on this host (revision 20); on `factory_link`, the factory's own invoice, payment and steps run in the sandbox only, with a simulated factory (revision 21) | Payment, sending to the factory, in production |
| `track` | `track` | `order_status` | Status and history of a check, a quote request or an order; for an order, the order of this specification (`GET /api/v1/orders/{id}`), the steps read from the factory's replies (`steps[].source`), `expected_delivery` and `delay` | Listing the caller's orders |

Nothing is paid: the path stops after approval, before payment, except in the sandbox on `factory_link`, where a simulated factory plays the invoice, the payment and the steps up to delivery. In the sandbox, an `estimate` can be ordered to try the path: `expected_total` is then its `total`, or its `partial_total` (`amount` and `currency`) while `total` is `null` (`_meta.orderable_total` gives the same amount, for the clients of server 0.4.0). The registry is live (`GET /api/v1/factories`, and the page `/usines`): it lists the factories connected on a given day, and none at all when no formula is loaded; a factory stays unnamed until it agrees in writing. After them it lists the factories that accepted their record (`listed`, section 2.5): declared capabilities with their source, no price. Each connected factory has its quote link (the page `/f/<id>`; listed as `quote_url` once the factory has accepted its frame in writing, `null` before), and `quote` takes `factory`, the link's id: this factory only, on `factory_link`, with `host_margin` zero; the order of such a quote carries `channel: factory_link`.

## 10. Not in this specification

The choice of factory for a board, the purchase and holding of parts, payment, the raw delivery data, and the values of every formula. These stay with the host.

## 11. Versions

- `spec_version` is `major.minor`, with `-draft` while the version is open to change (`0.1-draft`). Every object carries the version it follows.
- A minor version adds optional fields, values or calls; a caller ignores the fields it does not know. A major version can change or remove them. Within one version the schemas are closed (`additionalProperties: false`), so that a typing error in a field fails validation.
- 0.x versions can change without notice, but never without an entry in [`CHANGELOG.md`](CHANGELOG.md): the date, what changed, and what breaks for a host or a caller.
- Every example in [`examples/`](examples) validates against its schema; the repository's tests check it.
- Planned: 0.2 adds customs in the quote, the compliance report (returned by `check`), the traceability record (returned by `track`), the BOM in CycloneDX and a `/.well-known/atomx.json` file for a factory that answers itself. 1.0 is published when three implementations exist: the AtomX host, a factory that answers itself, and a design tool that calls. A change of a rule is discussed in public in the repository.
