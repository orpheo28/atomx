# Factories

AtomX picks the factory for each quote, in Europe, Asia or the United States. You order once; AtomX buys the parts, sends the factory its files and follows the build.

## The rules that are public

[`specs/frame.json`](../specs/frame.json) holds what AtomX applies and an agent can check:

- **`guaranteed_price_frame`**: the boards a factory can price on the spot (SMD only, 2 to 4 layers, up to 100 boards, at most 60 different parts in stock, optical inspection of every board). A hypothesis of 3 Dec. 2026; undecided cases are listed in `pending`.
- **`factories.rotation_offsets`**: the rotation a factory applies to a footprint family, so that parts are placed the right way. Only JLCPCB is listed, with three rules (`^SOT-23(?!-6)` 180°, `^SOIC-` 270°, `^SOT-223` 180°), each confirmed in JLCPCB's own placement preview (`evidence: jlc_preview`, with the number of observations). The rules that were not confirmed are listed as `left_out`. For any other factory no rotation is published: unknown, not zero.
- **`controlled_boards`**: a controlled defense board is made in an EU factory only, and its files stay in the EU.
- **`accepted_files`**: what AtomX reads.

`check_manufacturability` writes `placement-jlcpcb.csv` with these rotations applied, and says which parts were corrected.

## What stays with AtomX

Each factory's price grid, its capacity and its commitments are not public. `estimate_price` uses the grids on the AtomX service and shows, for every amount, the grid row it comes from, never the grid itself.

## What a factory receives

Once a quote is accepted, the factory gets one link (valid 30 days) to a dossier ready to build: Gerber and drill files, the BOM with the part numbers, the placement file with corrected rotations, the bring-up plan, and the order. It answers on that page in one click: Accept, Ask a question, or Refuse. It installs nothing; AtomX passes its questions on to you. The files go only to the factory AtomX selects, under NDA, and only with your consent.

## Connect a factory (draft)

[`specs/atomx-spec.md`](../specs/atomx-spec.md) is the draft specification, version 0.1: three objects (factory, quote, order) and four calls (`check`, `quote`, `order`, `track`). It says what a factory's public record holds, how its price formula is fitted and run without being exposed, and what a quote and an order commit each side to. The schemas are in [`specs/schemas`](../specs/schemas) and fictional examples in [`specs/examples`](../specs/examples). No factory is connected yet: today a person at AtomX types every price.

## Add a factory rule

A rotation rule, a capability or a correction with its proof (the factory's preview, its published rules): see [CONTRIBUTING.md](../CONTRIBUTING.md#add-a-factory-rule).
