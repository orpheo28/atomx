# Connect your factory

AtomX makes an electronics assembly factory orderable by AI agents. Your price formula is hosted without being shown, and agents get your price in one call. Each order is to reach you complete and paid. You install nothing: you answer on the page of each request today, and by replying to an email once the factory inbox is built.

**The state of the day** is at [app.getatomx.com/usines](https://app.getatomx.com/usines) (JSON: [`/api/v1/factories`](https://app.getatomx.com/api/v1/factories)): which factories are connected, and whether one has accepted its frame in writing. Until a factory has, its prices are `estimate`. Each connected factory has its own quote link ([the factory link](factory-link.md)); while the factory has not agreed in writing to be named, the link shows "Pilot factory" and its region. Payment does not exist yet. Nothing is put online in a factory's name without its written agreement.

## Two modes, two contracts

| | Your own link (`factory_link`) | The AtomX network (`network`) |
| --- | --- | --- |
| Where the customer comes from | Your site, your signature, your emails | Agents, design tools, repositories, AtomX |
| What the customer sees | Your price only | A price per region, then the factory chosen |
| Who sells | You; AtomX provides the software | AtomX |
| The price | Your price, with nothing added | Your price plus AtomX's margin, in one total paid by the customer |
| What you receive | Your price, on your own terms | Your full price: AtomX takes no commission from you |
| What AtomX receives | Nothing | 15 % of your price, paid by the customer inside the total |
| Guarantee | Yours | AtomX's: the price, remake or refund, the margin given back if the date is missed |

On your own link, AtomX takes nothing, and your price does not rise for your customers. A customer of the network can still come to you directly. The link, its button and the sentence for an agent: [the factory link](factory-link.md).

## Two levels of firmness

The price is always computed at once. Your frame decides how firm it is:

- **Firm at once**, inside the frame you accept in writing. The starting frame is SMD only, 2 to 4 layers, under 60 different parts, up to the quantity you accept (100 to start), and every part in stock beyond the quantity asked. The price is guaranteed for 3 days.
- **Firm within 24 hours**, outside it, including any quantity above your ceiling. The customer sees the formula's price at once, marked as an estimate. You confirm the slot and the date within 24 calendar hours. If you do not answer, another factory that accepts the board is proposed, or the quote expires.

## Setup, in one week

1. You receive three boards to price and a one-page grid.
2. You return your prices and your grid, even incomplete.
3. AtomX fits your formula and shows you your own price on a control board kept out of the fitting, with the gap.
4. You accept your frame in writing: processes, ceiling, tolerance on the control board (5 % proposed), lead time, and the terms on your data.
5. You receive your page and your link (`/f/<id>`, [the factory link](factory-link.md)), to put on your site.

## Your record

- **Public:** country and region; processes; bare board made or bought; capabilities (layers, sizes, smallest package, finest pitch, BGA, double side, through-hole, retooling threshold); inspection and finishes; certifications as you state them; your frame and typical lead time; the history counted by AtomX; your proven status.
- **Private:** your formula, your free weeks and their price, your stock, your contacts, your written agreement. They are never returned by any call, never shown to another factory, and deleted on your written request. AtomX uses your formula, your free weeks and your stock to compute your price. It also uses them, aggregated and anonymised with other factories' data, to improve the price and lead-time estimates for every factory. It never shows one factory's formula or values to another factory or to a customer, nor its prices to another factory.

The formula is a list of terms (per order, per stencil, per board, per placed part, per solder joint, per panel, parts markup, bare board). It runs as a pure function on the host and returns a total and its categories, never a term or a coefficient. Its format is public, in [section 3 of the specification](../specs/atomx-spec.md#3-the-price-formula), so that you can also host it yourself.

**Its known weak point:** many quotes on neighbouring boards can approach the coefficients. The host limits the quotes per caller and per factory, rounds amounts, and shows the categories without the detail. This protection is not complete.

## Proven status

Each factory has a public status, computed from what really happened, never declared by the factory:

| Status | What proves it |
| --- | --- |
| `listed` | Nothing yet: you accepted your public record, with what you declare. No formula, no price |
| `connected` | A record and a formula, no proof yet |
| `price_proven` | The formula found your real price, within your tolerance, on a control board it had not seen |
| `order_proven` | At least one paid order, accepted and delivered |
| `on_time_proven` | Orders delivered on the promised date, with their share and period |
| `held_back` | An order refused after acceptance, a late delivery, or a price gap outside the tolerance. The factory goes behind the others until a new order proves the cause is fixed |

At a comparable price, `on_time_proven` factories come first. A status without proof stays empty: unknown, not zero. It is defined in [the specification](../specs/atomx-spec.md#25-proven-status); no status is published yet.

## What you receive for an order

One link to a dossier ready to build: Gerber and drill files, the BOM with the part numbers, the placement file with corrected rotations, the bring-up plan, and the request. On that page you ask a question or refuse, and, once you have accepted the terms and the files are open, you confirm your price. A reply by e-mail confirms nothing. Your question goes to the customer as it is. A question for AtomX itself (payment, invoicing, terms) never goes to the customer: the reply links to [AtomX's terms for factories](https://app.getatomx.com/usines/terms), and a question they do not answer reaches the AtomX team. You get a job with its summary (size, layers, counts, quantity, country, deadline). Its files open on its page once you accept [AtomX's terms for factories](https://app.getatomx.com/usines/terms), in one click that accepts no frame, no price and no listing, and they reach you only with the customer's consent. You confirm a price only after that. No confidentiality agreement is signed with a factory yet: what you may do with the files is part of the terms on your data that you accept in writing (step 4 of the setup).

## The rules that are public

[`specs/frame.json`](../specs/frame.json) holds what AtomX applies and an agent can check:

- **`guaranteed_price_frame`**: the starting frame above, a hypothesis of 3 Dec. 2026; undecided cases are listed in `pending`.
- **`factories.rotation_offsets`**: the rotation a factory applies to a footprint family, so that parts are placed the right way. Only JLCPCB is listed, with three rules (`^SOT-23(?!-6)` 180°, `^SOIC-` 270°, `^SOT-223` 180°), each confirmed in JLCPCB's own placement preview. For any other factory no rotation is published: unknown, not zero.
- **`controlled_boards`**: no controlled defense board is accepted today, as no EU factory is connected. Once one is, such a board is to be made in an EU factory only, with its files kept in the EU.
- **`accepted_files`**: what AtomX reads.

## Answer for yourself

A factory can answer the four calls on its own server ([section 8 of the specification](../specs/atomx-spec.md#8-hosting-it-yourself)): its record, quotes and orders validate against the [schemas](../specs/schemas), and it follows the seven rules. Its proven status is still computed from the orders it carried.

## Get connected

Open an issue with the ["Connect a factory" form](https://github.com/orpheo28/atomx/issues/new?template=connect-a-factory.yml) ([`.github/ISSUE_TEMPLATE/connect-a-factory.yml`](../.github/ISSUE_TEMPLATE/connect-a-factory.yml)). A rotation rule, a capability or a correction with its proof: see [CONTRIBUTING.md](../CONTRIBUTING.md#add-a-factory-rule).
