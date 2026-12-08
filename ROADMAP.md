# Roadmap

What comes next for AtomX, in the order it is built. **No date is promised.** An item moves when the one before it is proven by real orders, not by the calendar. What is done is in [CHANGELOG.md](CHANGELOG.md).

**Today (v0.4):** the check on your machine and in the browser; the price from a factory's formula, at once, as an `estimate`, once that formula is loaded; a firm request recorded with consent; orders in the sandbox, each with one approval link, never paid; the four verbs as MCP tools; an HTTP API with a sandbox; shipping and duties to France and the United States, as estimates with their source when one exists; a quantity break returned with a quote, and a part the factory stocks when the parts' stock is read; the proven status of each factory, computed by code, in the public registry. Which factories are connected, and whether one has accepted its frame in writing, is listed at [app.getatomx.com/usines](https://app.getatomx.com/usines) (JSON: `/api/v1/factories`). No order has been delivered through AtomX.

## Next

- **The first factory orderable.** A factory's formula fitted on its real quotes, and checked on a control board kept out of the fitting; its frame accepted in writing; a guaranteed price inside it.
- **The package on npm and in the official MCP registry.**

## Then

- **Payment** in full at the order, then the order sent to the factory, complete and paid.
- **The factory's inbox by email**: the factory receives the order, accepts, refuses or asks a question by replying, and reports its steps and photos the same way.
- **Agents that work within coded limits**: confirming `to_confirm` quotes with the factory within 24 hours, pricing parts at authorized distributors, following the build. When they are unsure, they ask the factory or the customer, or answer unknown.
- **Specification 0.2**: customs in the quote, the compliance report (returned by `check`), the traceability record (returned by `track`), the BOM in CycloneDX, and a `/.well-known/atomx.json` file for a factory that answers itself.

## Later

- **The factory's page and quote link** (the factory's own mode), with nothing put online in a factory's name without its written agreement.
- **The other changes that lower the price or the lead time**, returned with each quote: one side, fewer different parts, the finish, the panel.
- **Critical parts reserved** for production runs: priced by `quote`, paid by `order`, bought at authorized distributors and delivered to the factory.
- **The HTTP API of the specification** (`/v1/quotes`, `/v1/orders`, `/v1/factories`), documented and open.
- **Specification 1.0**, once three implementations exist: the AtomX host, a factory that answers itself, and a design tool that calls.

## Not planned

Board design, bidding between factories, procurement software for large companies, and displaying distributor data without a written agreement.

Ideas and requests: open an issue with the [feature request form](https://github.com/orpheo28/atomx/issues/new/choose).
