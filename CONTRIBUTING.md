# Contributing

Thank you for helping. AtomX's rule applies to every contribution: **nothing is invented**. A value comes with its source (a datasheet and its table, a factory's preview or published rule); a value that is not known stays unknown, never zero or guessed.

## Set up

Node.js 24 or newer: it runs the TypeScript sources directly, and the published package asks for it too.

```bash
git clone https://github.com/orpheo28/atomx.git
cd atomx
npm install
npm run typecheck
npm test
```

With KiCad 8, 9 or 10 installed, `npm run examples` checks the three example projects and compares them with the recorded result; `npm run vendor` fetches kicad-happy and InteractiveHtmlBom at their pinned commits for the pre-order checks.

Run the server from the sources in your client: `node packages/mcp/src/stdio.ts` instead of `npx -y atomx-mcp`.

## Add a part

The check knows some parts by their part number. Each table cites the manufacturer's datasheet for every entry:

- **I²C addresses** (`packages/check/src/analysis/i2c-addresses.ts`): the chip, a pattern on its part number or value, its 7-bit base address, its address pins, and the datasheet section (`source`).
- **Fixed regulator voltages** (`packages/check/src/analysis/part-voltage.ts`): how the part number encodes the output voltage, and the ordering table of the manufacturer's datasheet. A family read only on a copy of the datasheet is not accepted.
- **Standard parts AtomX can propose** (`packages/check/src/analysis/prefill.ts`): the passives whose value and footprint are enough to buy them.

Add a test next to the existing ones (`packages/check/test/`), with the datasheet's link in the pull request.

## Add a factory rule

Factory rules are in `packages/check/src/analysis/placement.ts` (rotations per footprint family) and `packages/check/src/analysis/assembly.ts` (the guaranteed-price frame). A rotation rule is accepted only with its proof: the factory's own placement preview showing the angle (`evidence`, `observations`). A rule without proof goes in the list of rules left out, with its reason.

The public specs in `specs/` are written from this code by the AtomX service; a change of rule changes them in the next release.

## Add a skill

Skills are in `skills/`, one folder each, with a `SKILL.md` (YAML front matter with `name`, `description`, `license: MIT`) and its `references/`. `skills/atomx/` is for any agent with the MCP server; `skills/text-to-cad/atomx/` is the same for text-to-cad.

A test (`packages/mcp/test/skill.test.ts`) checks that every tool, field and value a skill names in `code` really exists in the server's schemas or in `specs/frame.json`. Add your skill's files to its list.

## Pull requests

- One change per pull request, with its source.
- `npm run typecheck` and `npm test` pass (the CI runs them).
- MIT or Apache-2.0 code only. GPL and AGPL programs may be called as separate programs, never copied in. Say in `THIRD_PARTY.md` what a new third-party program is and how it runs.
- No distributor price or stock, no data scraped from a site whose terms forbid it, no key or personal data in the repository.

By contributing, you agree that your contribution is licensed under the MIT licence of this repository.
