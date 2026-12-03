# Quote

Two tools give a price. Both call the AtomX service; neither orders anything.

## `estimate_price`: the price now, from the factories' grids

It sends AtomX only the price variables read in your board (size, layers, parts, solder joints, sides, through-hole parts, inspection, finish) and the BOM lines (quantity, value, footprint, part number). No file, no reference designator, no project name. The answer says what was sent (`sent_to_atomx`).

For each factory that gave AtomX its price grid, you get:

- `lines`: every amount, each naming the grid row it comes from (`source`) and how it was computed;
- `missing`: what the grid leaves blank, never guessed and not in the total;
- `excludes`: parts and VAT, never in an estimate;
- `mode`: `guaranteed` when the board is inside that factory's firm frame and every line is known; otherwise `firm_quote_24h`, an estimate followed by a firm quote within 24 business hours;
- `delivery_date`, and `valid_until` for a guaranteed price.

**Today no factory grid is connected**, so `estimate_price` answers `estimate_unavailable` with no price, and points to a firm quote. AtomX never makes up a price.

## `request_firm_quote`: a firm price and date within 24 business hours

A person at AtomX answers with a firm price and delivery date within 24 business hours: Monday to Friday, Paris time, French public holidays excluded. The price includes the bare board, parts, assembly, stencil, optical inspection, shipping and duties, excluding VAT. It is valid 7 days. Parts are bought from the manufacturer or its franchised distributors only.

Before calling it, your agent asks for your consent, word for word: "I agree that my files are sent to the factories selected for this quote, under NDA." Without it, nothing is sent and no request is recorded.

What it needs:

- the `check_id` of your check (recommended: it carries the project and the questions), or a `github_url`, an `archive_url` (.zip, reviewed by hand) or a `local_path`;
- `quantity`, `delivery_country` (and `delivery_region` for Ukraine), `contact_name`;
- optionally `contact_email`, `company`, `target_delivery_date`, `notes`, and the `answers` to the questions.

What leaves your machine: for a local folder, its KiCad files only (project, board, schematics, libraries, rules, 3D models, licence), zipped; for a GitHub project, its link only. The answer lists it (`files_sent`).

It returns a `quote_request_id` (such as `AQ-20261202-P3RGGMUF4G`) and the `response_target`. Follow it with `order_status` ([order](order.md)).

## Delivery countries

- **Open:** the EU, the United Kingdom, Switzerland, Norway, the United States and Canada. Shipping and duties are in the quote.
- **On request:** every other country that is not excluded. Firm quote within 24 business hours, no immediate guaranteed price.
- **Excluded:** countries and territories under EU or US sanctions on boards and electronic parts. The request is refused, nothing is recorded, and what was already read of the project is deleted.

The lists are in [`specs/frame.json`](../specs/frame.json) (`delivery_countries`). The name and company of each request are screened against the EU and US sanctions lists; a possible match puts the request on hold for a person at AtomX.

## The guaranteed-price frame

A board fits the frame when it is SMD only, 2 to 4 copper layers, up to 100 boards, at most 60 different parts, all in stock, with optical inspection of every board (X-ray for BGA). Two-sided assembly and X-ray of QFN, DFN and LGA are still undecided. The frame is a hypothesis of 3 Dec. 2026 (`guaranteed_price_frame` in [`specs/frame.json`](../specs/frame.json)). Outside it, the quote is firm within 24 business hours.

Full terms: [`specs/quote-terms.md`](../specs/quote-terms.md).
