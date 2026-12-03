# Check

`check_manufacturability` reads a KiCad project the way a factory will and says what cannot be bought or built as drawn. It runs on your machine, with your KiCad: nothing is sent anywhere, and no distributor or factory is queried.

## Input

One of:

- `local_path`: a folder of your machine with the KiCad project (read in place, never modified);
- `github_url`: a public GitHub repository, a folder of it or a commit, such as `https://github.com/OLIMEX/UEXT-CH390/tree/3482be5/HARDWARE/UEXT-CH390_Rev.A`.

KiCad 6 to 10 projects are read (with a KiCad 5 schematic, the BOM is not). Eagle, Altium, EasyEDA and Fritzing files are not read.

It takes a few seconds to a minute. If the answer says `analyzing`, call `order_status` with the `check_id`: its `check_result` holds the full result once the status is `checked`.

## What you get

| Field | What it says |
| --- | --- |
| `bom.items` | Every BOM line with a `status`: `bad` (red, to specify), `warn` (orange, to check), `ok` (green, standard part) or `none` (grey, nothing to buy), and a `reason`. A `proposal` is a suggestion read from the value and the footprint, never a fact: you accept it or change it |
| `questions` | What to settle before a firm quote, each with a `proposed` answer; `blocking` ones must be answered. Grouped by family, value and footprint |
| `board` | Layers, size, thickness, parts placed, parts on the bottom side, finest track and drill, copper finish |
| `assembly`, `starting_frame` | The facts the price depends on (sides, parts, through-hole parts, distinct parts, solder joints, BGA, QFN, finest pitch) and whether the board fits the guaranteed-price frame (`in`, `out`, `pending`, `unknown`) |
| `drc`, `erc` | KiCad's design rules check and electrical rules check, with your project's own rules |
| `fabrication_files_ok` | Whether KiCad wrote the Gerber, drill and placement files; a second placement file carries JLCPCB's verified rotations |
| `pre_order_checks` | With kicad-happy: regulators and the voltage of each rail (`verified`, `calculated` or `assumed`, with where it comes from), measuring points, I²C addresses and pull-ups, power-up order. Each finding is also given in English (`title_en`, `reason_en`) |
| `bringup_plan` | The power-up order, the voltage window of each rail and where to measure it, the I²C addresses to expect. Nothing in it was measured on a real board |
| `environment` | Which KiCad ran, whether kicad-happy and InteractiveHtmlBom were found, and `files_left_this_machine: false` |
| `limits` | What could not be read, and why |

Reasons and questions are in French for now.

## Rules it applies

- **Nothing is guessed.** A part AtomX cannot prove is a question with a proposed answer. A value AtomX does not know is absent, never zero.
- **Part numbers come from your files only**: manufacturer part number or LCSC code, under the field names KiCad projects commonly use. AtomX never invents one.
- **Rotations per factory** are applied only where they were confirmed in the factory's own placement preview ([factories](factories.md)).
- The rules, the frame and the delivery countries it uses are public in [`specs/frame.json`](../specs/frame.json).

## Examples

Three public projects, with the result of `check` for each, are in [`examples/`](../examples). `npm run examples` checks them again on your machine and compares.
