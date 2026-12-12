# Report template

## Board
File, commit or archive checked; layers; size; sides used; parts placed; unique parts; through-hole parts; BGA and QFN packages; finest pitch. Where AtomX's `check` reads a different value, both, with their source.

## Order context
Quantity; delivery country, its region for Ukraine, and its status in `frame.json delivery_countries` (open, on request, or excluded: then stop); date wanted (if any); name and company for the request; whether the board is defense-controlled (if so: not accepted today, `frame.json controlled_boards.rule`; then stop).

## Sources
Each source with its URL, version and access date.

## Findings

| Status | Check | Measured (file) | Rule (source, field) | Recommendation |
| --- | --- | --- | --- | --- |
| ✅ / ❌ / ❓ | … | … | … | … |

Order: what blocks an order first, then what changes the price, then the rest.

## In the guaranteed-price frame?
`starting_frame.verdict` (in, out, pending or unknown) and its `headline`, the rows that decide it, and that the frame is a hypothesis.

## Questions for the designer
Grouped by family, value and footprint, each with a proposed answer the designer can accept.

## Price
From `quote` only: each factory's `total`, `currency` and `lines`, and how firm it is (guaranteed, to be confirmed by the factory within 24 hours, or an estimate held by nobody). No price of your own.

## Next step
The firm-quote request (if the person agreed to send the files to the selected factories): its id, `web_url` and `response_target`; or the edits to make first.
