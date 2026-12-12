# Check

`check` reads a KiCad project the way a factory will and says what cannot be bought or built as drawn. No distributor or factory is queried.

Where it runs depends on how you call it:

- **The local server** (`npx atomx-mcp`): `check` runs on your machine, with your KiCad, and your files stay there. For a GitHub project, your machine downloads it from GitHub; AtomX is not called.
- **The hosted server** (`https://mcp.getatomx.com/mcp`) **and the browser** ([app.getatomx.com](https://app.getatomx.com)): the project is read on AtomX's server, in Europe. Your files are kept 30 days and then deleted, as [privacy](privacy.md) says.

## Input

One of:

- `local_path`: a folder of your machine with the KiCad project (read in place, never modified; local server only);
- `github_url`: a public GitHub repository, a folder of it or a commit, such as `https://github.com/OLIMEX/UEXT-CH390/tree/3482be5/HARDWARE/UEXT-CH390_Rev.A`.

KiCad 6 to 10 projects are read (with a KiCad 5 schematic, the BOM is not). Eagle, Altium, EasyEDA and Fritzing files are not read.

It takes a few seconds to a minute. If the answer says `analyzing`, call `track` with the `check_id`: its `check_result` holds the full result once the status is `checked`.

## What you get

| Field | What it says |
| --- | --- |
| `bom.items` | Every BOM line with a `status`: `bad` (red, to specify), `warn` (orange, to check), `ok` (green, standard part) or `none` (grey, nothing to buy), and a `reason`. A `proposal` is a suggestion read from the value and the footprint, never a fact: you accept it or change it |
| `questions` | What to settle before a firm quote, each with a `proposed` answer; `blocking` ones must be answered. Grouped by family, value and footprint |
| `board` | Layers, size, thickness, parts placed, parts on the bottom side, finest track and drill, copper finish |
| `assembly`, `starting_frame` | The facts the price depends on (sides, parts, through-hole parts, distinct parts, solder joints, BGA, QFN, finest pitch) and whether the board fits the guaranteed-price frame (`in`, `out`, `pending`, `unknown`) |
| `drc`, `erc` | KiCad's design rules check and electrical rules check, with your project's own rules |
| `fabrication_files_ok` | Whether KiCad wrote the Gerber, drill and placement files; a second placement file carries JLCPCB's verified rotations |
| `pre_order_checks` | With kicad-happy: regulators and the voltage of each rail (`verified`, `calculated` or `assumed`, with where it comes from), measuring points, I²C addresses and pull-ups, power-up order. Always, with or without kicad-happy: the assembly checks below (`topic: "assembly"`). Each finding is also given in English (`title_en`, `reason_en`) |
| `bringup_plan` | The power-up order, the voltage window of each rail and where to measure it, the I²C addresses to expect. Nothing in it was measured on a real board |
| `environment` | Which KiCad ran, whether kicad-happy and InteractiveHtmlBom were found, and, on the local server, `files_left_this_machine: false` |
| `limits` | What could not be read, and why |

## Rules it applies

- **Nothing is guessed.** A part the check cannot prove is a question. Where the value and the footprint allow it, the question carries a proposed specification for you to approve; where they do not, the answer is unknown and you give the part number. No person at AtomX reviews the result. A value AtomX does not know is absent, never zero.
- **Part numbers come from your files only**: manufacturer part number or LCSC code, under the field names KiCad projects commonly use. AtomX never invents one.
- **Rotations per factory** are applied only where they were confirmed in the factory's own placement preview ([factories](factories.md)).
- The rules, the frame and the delivery countries it uses are public in [`specs/frame.json`](../specs/frame.json).

## Assembly checks

What an assembler (EMS) says goes wrong at assembly, read in the board file and the BOM. Each one is a `warning` (`topic: "assembly"`, `source: "atomx"`): a risk to look at with the factory, never a blocking error, and never a reason to refuse a quote. One finding per rule and per board, naming the parts. Each says why in plain words; none uses a figure the assembler did not give.

| `id` | Fires when | Does not fire when |
| --- | --- | --- |
| `assembly-via-in-paste` | A board via has its centre inside the paste opening of a mounted SMD pad (a ball, a thermal pad, a chip pad) and is not filled, capped or plugged on that side in the board file (KiCad 9 and later, per via or the board's default) | The via is beside the pad (dog-bone), or sits between the paste squares of a thermal pad, or is a hole drawn inside the footprint itself |
| `assembly-thermal-pad-paste` | The centre pad of a package (QFN, DFN, PowerPAD) gets paste on its full area, as one opening | The paste is split into squares (paste-only pads), or reduced by a negative paste margin |
| `assembly-silk-under-bga` | Silkscreen lines or text fall inside a BGA's ball field | The silkscreen stays around the body |
| `assembly-bga-mask-open` | The solder mask openings of a BGA's balls merge (no mask between them) and vias or tracks leave the balls beside them | A mask web stays between the balls, or the vias are in the pads |
| `assembly-dual-footprint` | One footprint carries two packages: every pin drawn twice with paste, or two chip sizes in its name (`0603_0805`) | Copper added under a pad without paste, or KiCad's imperial and metric code of one size (`0603_1608Metric`) |
| `assembly-second-source` | A BOM line gives two part numbers (in its value, or in a second part number column such as `MPN2` or `Alt MPN`): check that each package fits the footprint | One part number |
| `assembly-finish-fine-pitch` | The board file asks for HASL and the board has a BGA or a pitch of 0.5 mm or less (the frame's `enigPitchMm`): ENIG is advised | ENIG, a wider pitch, or no finish written (then a question asks which finish) |
| `assembly-connector-second-reflow` | SMD connectors sit on the bottom side of a board with SMD parts on top: they would go through a second reflow upside down | One side only |

Left aside, because the files do not show it or the assembler gave no figure: copper thickness against BGA pitch, silkscreen under small parts, tombstoning and thermal reliefs, a tiny part next to a big one, Tg, panel size, copper balance, reel orientation, moisture sensitivity, finish shelf life, voltage clearances. Via plugging is often written in the fabrication notes rather than in KiCad: a via the board file leaves open may be plugged by the factory.

Before 0.4.0 this tool was named `check_manufacturability`; that name still answers, as a deprecated alias, until 0.5.0.

## Examples

Five public projects, with the result of `check` for each, are in [`examples/`](../examples); all five are outside the starting frame today. `npm run examples` checks them again on your machine and compares (run `npm run vendor` first, for the pre-order checks).

## Over HTTP

`check` is also a call of the [HTTP API](api.md), for a program without MCP or for a private repository you cannot put on GitHub. It runs on the AtomX service, not on your machine: the project goes to AtomX.

```bash
# A public GitHub repository
curl -s https://app.getatomx.com/api/v1/checks -H 'Content-Type: application/json' \
  -d '{"github_url":"https://github.com/owner/repo/tree/main/hardware"}'

# Or the KiCad project as one .zip (50 MB at most): for a private repository
curl -s https://app.getatomx.com/api/v1/checks -F project=@board.zip
```

The answer comes at once, `202` with `"status": "queued"`, the `check_id` and the address of the result in `Location`. Read `GET /api/v1/checks/{check_id}` every few seconds (it says `Retry-After`) until `status` is `checked` or `failed`. The result has the same fields as the MCP `check` above; `environment` is `null`, since nothing ran on your machine. A key is optional, as for every route: without one, 12 checks per hour per address; with an `atx_test_` key, the check stays in the sandbox.

Only the KiCad files in the `.zip` are extracted and read; the archive itself is not kept, and nothing of it goes in a log. The files are kept 30 days, for the check's page and a firm quote, then deleted ([privacy](privacy.md)). The routes and their schemas are in [`specs/openapi.yaml`](../specs/openapi.yaml).
