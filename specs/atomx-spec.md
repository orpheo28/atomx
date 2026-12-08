# AtomX specification 0.1 (draft)

Version 0.1-draft, 8 Dec. 2026. Three objects (factory, quote, order) and four calls (`check`, `quote`, `order`, `track`). It says how an electronics factory becomes orderable by an AI agent, and what each side can rely on.

**Status.** This is a draft written by hand. The live service (`app.getatomx.com`, MCP server 0.3.0) already answers the four calls as MCP tools, but today a person at AtomX types every price and handles every order, and no factory formula is connected. Each section says what is live and what is planned. A missing value is unknown, never zero.

Machine-readable: [`schemas/`](schemas) (JSON Schema 2020-12) and [`examples/`](examples) (fictional values). The public frame and delivery rules stay in [`frame.json`](frame.json) and [`quote-terms.md`](quote-terms.md).

## 1. Rules of the specification

1. **The factory keeps its price.** A quote is the factory's own formula applied to a board. AtomX compares regions, not neighbouring factories, and runs no bidding.
2. **The formula never leaves its host.** Whoever hosts the factory (AtomX by default, or the factory itself) evaluates the formula and returns a price. No call returns a coefficient.
3. **A quote is exact and repeatable.** The same board, quantity, factory and delivery country give the same total until `valid_until`.
4. **An order names its expected total.** It is refused if the total has changed. The same idempotency key never creates two orders.
5. **A person approves every order.** An agent can prepare an order; it cannot approve one.
6. **Unknown is not zero.** A field the host does not know is `null`, and the caller must treat it as unknown.
7. **Files move only with consent.** `check` runs on the caller's machine. A price inside the frame needs numbers, not files. Files go to a factory only after the person agrees.

## 2. The factory

One record per factory. The public part is published in the registry; the private part stays with the host. Schema: [`schemas/factory.schema.json`](schemas/factory.schema.json). Example: [`examples/factory.example.json`](examples/factory.example.json).

### 2.1 Public record

| Field | Meaning |
| --- | --- |
| `id`, `name`, `country`, `region` | Identity. `region` is one of `europe`, `asia`, `north_america` |
| `processes` | What the factory does: `smt`, `tht`, `bare_board`, `programming`, `functional_test`, `box_build` |
| `bare_board` | `in_house` or `bought`, with the region it buys from when known |
| `capabilities` | Max copper layers, min and max board size, smallest package, finest pitch, BGA, double-sided SMT, through-hole method, max unique parts before retooling |
| `inspection` | AOI on every board, X-ray in house, electrical test |
| `finishes` | Surface finishes offered |
| `certifications` | As stated by the factory, with the date stated |
| `frame` | Where the price is automatic (section 2.3) |
| `typical_lead_time_days` | Working days from complete order to shipment, inside the frame |
| `track_record` | `orders_delivered`, `on_time_share`, `since`. Counted by the host from orders it carried, never declared by the factory. `null` until the first delivered order |
| `quote_url` | The factory's instant quote link, for its own customers |
| `endpoint` | Where the four calls are answered: the AtomX host, or the factory's own |
| `spec_version`, `updated_at` | Version of this specification, date of the record |

### 2.2 Private part

Never returned by any call, never shown to another factory, deleted on the factory's written request.

| Field | Meaning |
| --- | --- |
| `formula` | The price formula and its coefficients (section 3) |
| `free_weeks` | Weeks with free capacity, and the price change the factory accepts on those weeks |
| `stock` | Parts the factory holds and accepts to use or sell |
| `contacts`, `agreement` | Who answers, and the written agreement on the frame |

### 2.3 The frame

The frame says where the factory holds its price and date without engineering review. Inside it, a quote is `guaranteed`. Outside it, the factory reviews and the quote is `to_confirm`, answered within 24 business hours.

Starting frame, from [`frame.json`](frame.json) (`guaranteed_price_frame`, a hypothesis of 3 Dec. 2026): SMD only, 2 to 4 copper layers, up to 100 boards, at most 60 different parts, parts in stock. Each factory states its own limits; a factory's frame can be narrower or wider. No automatic price is given outside a frame the factory accepted in writing.

## 3. The price formula

The format of a formula is public, so that a factory can host it itself. Its values are private. Schema: [`schemas/formula.schema.json`](schemas/formula.schema.json). Example with fictional values: [`examples/formula.example.json`](examples/formula.example.json).

### 3.1 Inputs

The formula reads the price variables of the board (`PriceVariables` version 1 in [`packages/check/src/price-variables.ts`](../packages/check/src/price-variables.ts)), the quantity and the BOM lines. The eight variables are the ones a factory listed on 3 Dec. 2026:

| Variable | Read from |
| --- | --- |
| Single board or panel | The factory's choice: its formula says when it panels. The board gives its size |
| Size | `width_mm`, `height_mm`, `copper_layers`, `thickness_mm` |
| Solder joints | `smd_joints`, `tht_joints` |
| Parts | `placed_parts`, `smd_parts`, `distinct_parts` |
| One or two sides | `sides`, `top_parts`, `bottom_parts` |
| Through-hole parts | `through_hole_parts` |
| Inspection | AOI always; X-ray when `bga_count` is above zero; test when asked |
| Finish | `finish` (`HASL_LF` or `ENIG`) |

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

Each term belongs to one category of the total: `boards`, `parts`, `assembly`, `stencil`. Shipping and duties are added by the host for the delivery country.

### 3.3 Fitting

1. The factory fills its grid once (capabilities, terms, frame). The grid gives the coefficients.
2. The factory quotes real boards by hand. These quotes check the formula; they do not replace the grid: three quotes cannot determine a formula that has more terms than that.
3. The host records, for each quote, the factory's total and the formula's total. The formula is served only when the gap on every checked board is inside the tolerance the factory accepted in writing.
4. Every later real quote or order is added to the checks. A gap outside the tolerance takes the factory back to `to_confirm` until the formula is corrected.

The record `fit` (private) holds the number of quotes checked, the largest gap, and the date.

### 3.4 Execution

- Evaluation is a pure function of the formula, the price variables, the quantity and the delivery country. It runs on the host only.
- A quote returns the total and its categories, with the drivers of the price (section 4). It returns no term and no coefficient.
- The host limits the number of quotes per caller and per factory, and rounds amounts, so that coefficients cannot be recovered by asking for many boards. This limit is a known weak point; the factory is told so before it agrees.
- Formulas are not written to logs.

## 4. The quote

A quote is a firm price for one board, one quantity, one factory and one delivery country. Schema: [`schemas/quote.schema.json`](schemas/quote.schema.json). Example: [`examples/quote.example.json`](examples/quote.example.json).

| Field | Meaning |
| --- | --- |
| `id` | Quote id |
| `design_fingerprint` | Hash of the price variables and BOM lines the quote was computed from. A changed design is a new quote |
| `quantity`, `delivery_country` | As asked |
| `factory_id`, `region` | The factory, or the region when the factory is named after the order |
| `status` | `guaranteed` (inside the frame, held by the host) or `to_confirm` (outside the frame: the factory answers within 24 business hours) |
| `total` | Exact amount and currency |
| `breakdown` | `boards`, `parts`, `assembly`, `stencil`, `shipping`, `duties`. VAT excluded |
| `delivery_date` | Date the boards arrive |
| `valid_until` | End of validity |
| `drivers` | What moves this price: for example the number of different parts, the second side, an X-ray inspection |
| `suggested_changes` | Changes that lower the price or the lead time (below) |
| `outside_frame` | When `to_confirm`: the limits of the frame the board exceeds |
| `factory_snapshot` | The factory's track record at the time of the quote |

### Suggested changes

Each change says what to change, why, and what it saves. The caller applies it to the design and asks for a new quote; the new quote has a new fingerprint.

| Field | Meaning |
| --- | --- |
| `kind` | `use_stocked_part`, `reduce_distinct_parts`, `single_side`, `finish`, `panel`, `quantity_break`, `avoid_through_hole` |
| `target` | The BOM line or board property concerned |
| `proposal` | The change, in words, with the part number when a part is proposed |
| `saves` | Amount and days saved, `null` when the host cannot compute it |
| `evidence` | Where the proposal comes from: the factory's stock, its frame, its formula |

A proposed part is never stated as equivalent: it is a proposal, to be checked by the designer.

## 5. The order

Schema: [`schemas/order.schema.json`](schemas/order.schema.json). Example: [`examples/order.example.json`](examples/order.example.json).

| Field | Meaning |
| --- | --- |
| `id` | Order id |
| `quote_id` | The quote ordered |
| `expected_total` | The total the caller saw. The order is refused with `total_changed` if it differs from the quote's total |
| `idempotency_key` | Chosen by the caller. A second call with the same key returns the first order |
| `approval` | `by` (the person), `at` (date and time), `method` (`link`, `purchase_order`). Empty until the person approves |
| `status` | `awaiting_approval`, `approved`, `paid`, `accepted_by_factory`, `in_production`, `shipped`, `delivered`, `cancelled`, `refused` |
| `consent_files_to_factory` | The consent text recorded, word for word |
| `steps` | The track of the order (below) |
| `promised_delivery_date`, `actual_delivery_date` | The date of the quote, and the date the boards arrived |

### Steps

`parts_purchased`, `bare_board_received`, `assembled`, `tested`, `shipped`, `delivered`. Each step has a date, who reported it (`factory`, `host`, `carrier`), an optional note and optional photos. The factory reports steps on its page or by replying to an email; it installs nothing.

`on_time_share` in the factory's public record is computed from `promised_delivery_date` and `actual_delivery_date` of delivered orders.

## 6. The four calls

The calls are defined here as HTTP requests. In MCP they are tools; the mapping to the tools of server 0.3.0 is in section 9. The HTTP API is planned, not open yet.

| Call | Request | Answer |
| --- | --- | --- |
| `check` | A design on the caller's machine, and optionally a factory or region | Ready or not; the exact list of what blocks, per factory; the price variables and BOM lines |
| `quote` — `POST /v1/quotes` | Price variables, BOM lines, quantity, delivery country, factory or region | One quote per factory or region |
| `order` — `POST /v1/orders` | `quote_id`, `expected_total`, `idempotency_key`, contact, consent | An order in `awaiting_approval`, with `approval_url` |
| `track` — `GET /v1/orders/{id}` | The order id | The order, its status and its steps |

`check` sends nothing: it runs where the design is. The registry of factories is a public file, read and not called: `GET /v1/factories` and `GET /v1/factories/{id}` return public records only.

### Approval and payment

1. `order` creates the order in `awaiting_approval` and returns `approval_url`.
2. The person opens the link, sees the factory, the total and the date, and approves. The agent cannot do this step.
3. Payment follows approval: a payment link, or a purchase order and a bank transfer for companies. Payment is not part of this specification: it is handled by the host.
4. The order goes to the factory complete and paid. The factory accepts, asks a question or refuses.

### Who can call what

| Caller | Without an account | With an identified person |
| --- | --- | --- |
| Agent or tool | `check`, `quote` inside the frame, the whole path up to `awaiting_approval` (sandbox) | — |
| Person | — | Approve an order, pay, see its steps |
| Factory | — | See its own record and formula, report steps, answer orders (factory token) |

A delivery country under sanctions is refused before anything is recorded; see `frame.json`.

### Errors

| Code | HTTP | Meaning |
| --- | --- | --- |
| `outside_frame` | 200 | Not an error: the quote is `to_confirm`, with the limits exceeded |
| `total_changed` | 409 | `expected_total` differs from the quote's total |
| `quote_expired` | 410 | `valid_until` is past: ask for a new quote |
| `design_changed` | 409 | The fingerprint differs from the quote's |
| `approval_missing` | 422 | An action that needs the person's approval |
| `consent_missing` | 422 | Files would go to a factory without recorded consent |
| `country_excluded` | 403 | Delivery country or party refused; nothing is recorded |
| `unknown_factory`, `unknown_quote`, `unknown_order` | 404 | — |
| `rate_limited` | 429 | Too many quotes for this caller or this factory |

## 7. Bill of materials

The calls accept BOM lines in the AtomX line format: `qty`, `value`, `footprint`, `mpn`, `manufacturer`, `status` (`PriceBomLine`). No reference designator and no project name are sent for a price.

The target exchange format is CycloneDX (ECMA-424), with components of type `device`. The mapping of the line fields to CycloneDX is not fixed in 0.1; it is planned for 0.2.

## 8. Hosting it yourself

A factory can answer the four calls on its own server. It is conformant when:

- its public record validates against `schemas/factory.schema.json`;
- its quotes and orders validate against their schemas;
- it follows the seven rules of section 1, in particular rules 3, 4 and 5.

Its registry entry then names its own `endpoint`. By default AtomX hosts the record, the formula and the calls, and the factory installs nothing. A reference evaluator for formulas is planned, not published.

## 9. What is live on 8 Dec. 2026

| Call | MCP tool (0.3.0) | Live | Not yet |
| --- | --- | --- | --- |
| `check` | `check_manufacturability` | Reading of KiCad projects, BOM status, questions, DRC and ERC, fabrication files, pre-order checks | Rules per factory from its record |
| `quote` | `estimate_price`, `request_firm_quote` | A firm quote typed by a person within 24 business hours | Any automatic price; suggested changes; `design_fingerprint` |
| `order` | `place_order` | An order intent, confirmed by a person | `expected_total`, `idempotency_key`, `approval_url`, payment |
| `track` | `order_status` | Status and history of a request | Steps reported by the factory |

No factory record, formula or quote link is live. The registry is empty.

## 10. Not in this specification

The choice of factory for a board, the purchase and holding of parts, payment, the raw delivery data, and the values of every formula. These stay with the host.

## 11. Versions

`spec_version` follows `major.minor`. A minor version adds fields; a major version can change or remove them. 0.x versions can change without notice.
