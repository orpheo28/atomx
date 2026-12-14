# Quote

`quote` gives a price per factory at once, and asks for a firm price when you want one. It calls the AtomX service; it never orders anything. Nobody at AtomX types a price: it comes from each factory's own formula, run by code.

## The price now

`quote` sends AtomX only the price variables read in your board (size, layers, parts, feeder positions, solder joints, sides, through-hole parts, large parts, inspection, finish, copper) and the BOM lines (quantity, value, footprint, part number, manufacturer, status). No file, no reference designator, no project name. The answer says what was sent (`sent_to_atomx`).

For each factory connected to AtomX, the `estimate` part of the answer gives:

- `lines`: while the factory has not agreed in writing to be named, the categories of the specification (`boards`, `assembly`, `parts`, `shipping`, `duties`; the stencil counted in assembly, since alone its amount would be the factory's coefficient), each rounded to three significant digits; once named, every row of its formula. Each names where it comes from (`source`) and what makes it vary (`computation`: per board area, per order, per part placed). Never a term or a coefficient of the factory's formula;
- `factory`: the factory's name once it agreed in writing to be named; until then "Pilot factory" and its region;
- `control`: the formula against a real quote of the factory, on a board the formula never saw: its month and whether the formula is within the tolerance the factory accepted (`within_tolerance`: yes, no, or `null`, none yet). The board, its quantity, the gap, the formula's price on it and the real quote only once the factory is named;
- `missing`: what the factory's formula leaves blank, never guessed and not in the total;
- `excludes`: what the amount does not include;
- `parts_in_stock`: beside the price and never in it, what the BOM lines in stock come to, with the lines that keep the parts out of the price;
- `mode` and `mode_text`: how firm the price is (below);
- `delivery_date`, and `valid_until` for a guaranteed price.

Without a factory formula, there is no price: AtomX never makes one up.

### One price

With a delivery country, `quote` also records one quote of the [specification](../specs/atomx-spec.md#one-price) per factory (`estimate.quotes[]`), and the same amount appears everywhere:

- `quotes[].total` is the whole price. It stays `null` while a line is unknown, most often the parts before the factory's firm answer;
- `quotes[].partial_total` is then the price of what is known: `amount`, `currency`, `covers` (what is in it) and `excludes` (what is not, in words: a blank line of the factory's formula, the parts, duties paid by the receiver, VAT). It is never a total;
- `estimates[].total`, and `price` when one factory answers, are the same amount. On the network, AtomX's margin is one of the estimate's lines (`host_margin`, "AtomX margin"); on a factory's own link there is none. When `complete` is `false`, the price is partial, and `reason` says what it leaves out.

Show the user that one amount, and say "partial" with the list of what it leaves out while `total` is `null`. In the sandbox an agent can order it (`expected_total` is `total`, else `partial_total`'s `amount` and `currency`); outside the sandbox only a firm quote can be ordered.

## Two levels of firmness

The price is always computed at once. How firm it is depends on the frame the factory accepted in writing:

| Level | When | What it commits |
| --- | --- | --- |
| **Firm at once** (`guaranteed`) | The board is inside the frame the factory accepted in writing, every part is in stock beyond your quantity, and nothing is unknown | The price is held 3 days |
| **Firm within 24 hours** (`to_confirm`) | Outside the frame, including any quantity above the factory's ceiling | The same price at once, as the formula's estimate; the factory confirms the price and the date within 24 calendar hours. If it does not, the request goes to the next factory that can build the board, or the quote expires |
| Not firm (`estimate`) | The factory has not accepted a frame in writing yet | The formula's price, held by nobody. It cannot be ordered |

In the answer of `quote`, each factory's `mode` is one of these three values. **Today no factory has accepted its frame in writing**, so every price is an `estimate`.

## Two modes

| | On a factory's own quote link | On the AtomX network |
| --- | --- | --- |
| Who sells | The factory | AtomX |
| What you see | That factory's price | A price per region, then the factory chosen |
| The total | The factory's price, with nothing added: AtomX takes nothing | The factory's price plus AtomX's margin of 15 %, included in the guaranteed price, in one amount you pay |
| What the factory receives | Its price | Its full price |

On a factory's own link, your agent passes `factory` with the link's id (the end of `/f/<id>`): `quote` then prices with this factory only, and a firm request goes to it alone. An unknown id is refused with `unknown_factory`. See [the factory link](factory-link.md).

## A firm request: `request_firm: true`

With `request_firm: true`, `quote` also records a firm request for the factories that can build the board and deliver your country. It reaches them once AtomX's factory inbox is open; until then it stays at AtomX with the status `factory_inbox_off`, and no date is promised. Each factory answers on its own page: it accepts the price and the date, asks a question, or refuses. The firm price is then computed by code. A question from the factory comes back to you through `track`, and your agent answers it with `quote` (`quote_request_id` and `factory_question_answer`): see [answering the factory's question](track.md#answering-the-factorys-question).

Before it, your agent asks for your consent, word for word: "I agree that my files are sent to the factories selected for this quote, one at a time. I know that no factory has signed a confidentiality agreement yet." It passes `consent_files_to_factories: true` only if you agree. Without it, nothing is sent and no request is recorded.

What it needs:

- the `check_id` of your check (recommended: it carries the project and the questions; required on the hosted server), or, on the local server and over HTTP, a `github_url` or an `archive_url` (.zip), and on the local server a `local_path`;
- `quantity`, `delivery_country` (and `delivery_region` for Ukraine), `contact_name`;
- optionally `contact_email`, `company`, `target_delivery_date`, `notes`, and the `answers` to the questions.

What leaves your machine: for a local folder, its KiCad files only (project, board, schematics, libraries, rules, 3D models, licence), zipped; for a GitHub project, its link only. The answer lists it (`files_sent`).

The `firm_request` part of the answer holds a `quote_request_id` (such as `AQ-20261202-P3RGGMUF4G`). Follow it with `track` ([order](order.md)). Each firm quote says what its price includes (bare board, parts, assembly, stencil, optical inspection) and what it leaves out; VAT is always excluded. Shipping and duties follow the rule below. Parts are to be bought only from the manufacturer or its franchised distributors.

**When no connected factory can answer a firm request** (the factories connected on a given day are listed at [`/api/v1/factories`](https://app.getatomx.com/api/v1/factories)), a firm request ends with the status `no_factory` or `factory_inbox_off`, and promises no date.

## Shipping and duties

Shipping is an estimate when a source exists, with that source: the factory's own shipping rows, or a carrier's published tariff written in the factory's grid, priced on the estimated weight of the lot ([specification, section 3.5](../specs/atomx-spec.md#35-shipping-rows)). Otherwise it is `null`, with the reason.

When the customs classification of the board is sure (a published decision for a comparable board, and the official tariff that agrees), the duties are in the total. Otherwise the price is given without duties, with an estimate of what the receiver pays on delivery; the rest of the quote stays firm. This is in the [specification](../specs/atomx-spec.md#duties). The service does not classify boards with certainty yet: it uses a provisional classification (HS 8543.70), never sure, so the duties are paid by the receiver and estimated from the official rate, with its source: TARIC 8543 70 90 99 for the EU (3.7 %, on the goods and their shipping), HTS 8543.70.98 for the United States (2.6 %, plus 25 % under Section 301 for boards made in China, on the goods without shipping), rates read on 8 Dec. 2026. When the rate depends on an origin the factory's grid does not give, the amount is `null`, with the reason.

## Delivery countries

- **Open:** the EU, the United Kingdom, Switzerland, Norway, the United States and Canada. A quote can be asked; shipping and duties follow the rule above.
- **On request:** every other country that is not excluded. No immediate guaranteed price.
- **Excluded:** countries and territories under EU or US sanctions on boards and electronic parts. The request is refused, nothing is recorded, and what was already read of the project is deleted.

The lists are in [`specs/frame.json`](../specs/frame.json) (`delivery_countries`). The name and company of each request are screened against the EU and US sanctions lists; a match stops the request, with the reason, and you can correct a typing error.

## The guaranteed-price frame

A board fits the starting frame when it is SMD only, 2 to 4 copper layers, 15 to 90 cm², up to 100 boards, at most 60 different parts, all in stock beyond the quantity, with optical inspection of every board (X-ray for BGA). Two-sided assembly and X-ray of QFN, DFN and LGA are still undecided. The frame is a hypothesis of 3 Dec. 2026 (`guaranteed_price_frame` in [`specs/frame.json`](../specs/frame.json)); each factory accepts its own frame in writing. Outside it, the quote is `to_confirm`.

Full terms: [`specs/quote-terms.md`](../specs/quote-terms.md).

## Before 0.4.0

`estimate_price` (the price now) and `request_firm_quote` (the firm request) still answer, as deprecated aliases of `quote`, until 0.5.0.
