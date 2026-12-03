# Third-party code run by AtomX

Programs that AtomX runs next to its own code, not merged into it, and data it took from other projects. The npm dependencies are listed in each `package.json`: `@modelcontextprotocol/sdk`, `zod` and `fflate`, all MIT.

## kicad-happy

- **Project:** https://github.com/aklofas/kicad-happy
- **Licence:** MIT (text below)
- **Copyright:** Copyright (c) 2025 Andrew Klofas
- **Pinned commit:** `6b9767e19979cdef91631573753b1547efdbeab9`
- **Fetched by:** `packages/check/scripts/kicad-happy.ts`. The script downloads the archive of that commit from GitHub. It keeps only the KiCad analyzers (`skills/kicad/scripts`, Python and Markdown files) and `LICENSE`, then checks the tree against a SHA-256 hash. If the hash differs, the build fails. The files go to `vendor/kicad-happy`, which git does not track. `npm run vendor` runs it.
- **Not fetched:** the rest of the repository, including the datasheet, distributor and EMC skills. The analyzers import those modules inside `try`/`except ImportError` and work without them.

### How AtomX runs it

kicad-happy runs as a separate program and is never imported into AtomX code (`packages/check/src/analysis/kicad-happy.ts`).

- **Scripts:** three scripts run in this order, each on the files of the project being read:
  1. `analyze_schematic.py`;
  2. `analyze_pcb.py`;
  3. `fab_release_gate.py`, on the two outputs above.

  Each script writes JSON, and AtomX reads that JSON.
- **No network:** `--lifecycle` is never passed. It is the only option that queries distributors (DigiKey, Mouser, LCSC, element14), and the only path that imports a module using the network (`lifecycle_engine.py`). Without it, `schematic/pipeline.py` skips that import. As a check, the 20 projects measured on 3 Dec. 2026 ran in a container with no network (`docker run --network none`) and all succeeded.
- **No keys:** Python is started with `-E -s -B` and a clean environment that holds only `PATH`, `HOME`, `XDG_CACHE_HOME` and the locale. It never receives `process.env`.
- **Folder:** the scripts run in the reading's own output folder and write only there.
- **Limits:** the same as the KiCad reading:
  - 240 s per script;
  - 3 GB of address space on Linux (`ulimit -v`);
  - one analysis at a time per process.
- **Failure:** if a script fails or runs out of time, the reading goes on without its results. The reason is listed in the reading's limits.
- **Python:** Python 3.10 or later is required. The KiCad 10 image ships Python 3.13.5 (`ATOMX_PYTHON=/usr/bin/python3`).

### Dependencies

The analyzers use only the Python standard library. `subprocess` appears only in `export_issues.py` and `what_if.py`, which AtomX does not run. No GPL or AGPL code is merged into AtomX: kicad-happy is MIT, and KiCad (GPL) stays a separate program, `kicad-cli`.

### Licence text

```
MIT License

Copyright (c) 2025 Andrew Klofas

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## JLCPCB rotation rules: Fabrication-Toolkit and kicad-jlcpcb-tools

`packages/check/src/analysis/placement.ts` holds JLCPCB's rotation rules, which are also published in `/specs/frame.json`. They are applied to `placement-jlcpcb.csv`. They are data: no code from these projects is copied or run.

**Only the 3 rules confirmed by JLCPCB's placement preview are published and applied** (`^SOT-23(?!-6)`, `^SOIC-`, `^SOT-223`; AtomX's decision of 3 Dec. 2026). The other rules of Fabrication-Toolkit's table are withdrawn until the origin of that table is clear (see below); `JLCPCB_ROTATIONS_LEFT_OUT` lists them, with their value in the table.

### Fabrication-Toolkit (the patterns)

- **Project:** https://github.com/bennymeg/Fabrication-Toolkit
- **Licence:** Apache-2.0 (full text in `licenses/Apache-2.0-Fabrication-Toolkit.txt`)
- **Copyright:** Copyright 2022 Benny Megidish (and contributors)
- **Commit read:** `7f627b6be76081b962161b9eb9fe3a326a18c915`, file `plugins/transformations.csv`
- **Changes made by AtomX** (Apache-2.0, section 4(b)):
  - only the rules confirmed by JLCPCB's placement preview are kept (3); all the others are withdrawn;
  - `^SOT-23` becomes `^SOT-23(?!-6)`, since the preview shows a SOT-23-6 needs another angle;
  - `-90` is written `270`;
  - the most specific match wins instead of the first.

  The list of what was left out, and why, is in `JLCPCB_ROTATIONS_LEFT_OUT`.
- **Provenance not clear, hence the withdrawal:** the table entered Fabrication-Toolkit on 21 Oct. 2022 (commit `17b3c10`, "Add rotation DB") as `rotations.cf`. Its header is that of an earlier "jlcpcba" plugin, whose licence I did not find. The 3 rules kept rest on the angles observed in JLCPCB's preview (kicad-jlcpcb-tools' fixtures, below), not on that table.

### kicad-jlcpcb-tools (the check)

- **Project:** https://github.com/Bouni/kicad-jlcpcb-tools
- **Licence:** MIT. Copyright (c) 2022 bouni. The MIT text is the same as kicad-happy's above, with this copyright line.
- **Commit read:** `c33806dd54d8ec7d5e0fa6ddfc9cc19ab731d979`
- **Used:** the JLCPCB placement-preview angles recorded in its test fixtures (`tests/fixtures/jlcfootprint/truth.csv` and `truth_pin_functions_and_marks.csv`). They give 60 parts, each with the angle JLCPCB settled on, and they set the `evidence` and `observations` of each rule. Its conventions are followed too: the bottom-side angle is 180 minus KiCad's, and the longest match wins (`CORRECTIONS.md`).
- **Not used:** its correction database, which it downloads from matthewlai/JLCKicadTools (`cpl_rotations_db.csv`). **That table is GPL-3.0.** It was read only to compare it, and nothing from it is in AtomX.

## InteractiveHtmlBom

- **Project:** https://github.com/openscopeproject/InteractiveHtmlBom
- **Licence:** MIT. Copyright (c) 2018 qu1ck. The MIT text is the same as kicad-happy's above, with this copyright line.
- **Pinned commit:** `363d5df487cb7d9ed34d2e4b3288683835f00dce` (version v2.12.0 in the pages it writes)
- **Fetched by:** `packages/check/scripts/ibom.ts`, the same way as kicad-happy: the archive of that commit, of which only `InteractiveHtmlBom/` (Python, JavaScript, CSS, HTML and JSON files) and `LICENSE` are kept, checked against a SHA-256 hash (`ede7ff9d…`, in the script), into `vendor/InteractiveHtmlBom`, which git does not track. `npm run vendor` runs it.

### How AtomX runs it

It runs as a separate program and is never imported (`packages/check/src/analysis/ibom.ts`):

- **Python:** the one that has KiCad's `pcbnew` module (`/usr/bin/python3` in the KiCad 10 image, KiCad.app's on a Mac), started with `-I -B` and a clean environment (`PATH`, `HOME`, the locale and `INTERACTIVE_HTML_BOM_NO_DISPLAY=1`, which keeps it from opening a window). It never receives `process.env`.
- **Input:** the board file, and the schematic's netlist exported by `kicad-cli sch export netlist --format kicadxml` (`--extra-data-file`), so that the part-number columns come from the schematic, as in AtomX's own BOM.
- **No network:** none in its Python code. Checked on 3 Dec. 2026 in the KiCad 10 image with `docker run --network none`.
- **Limits:** 240 s and, on Linux, 3 GB of address space; it runs after the other steps of a reading. If it fails, the reading goes on without it and the reason is listed in the reading's limits.
- **Output:** one self-contained HTML page (`ibom.html`), whose scripts and styles are inlined and which loads nothing from outside. The AtomX service serves it in a sandbox (an opaque origin, no cookie, no network).

### What the page bundles

Inlined in each page, with their notices: LZ-String (Copyright (c) 2013 Pieroxy, WTFPL version 2), PEP (jQuery Foundation and contributors, under the jQuery licence, MIT), Split.js (Nathan Cahill, MIT), and InteractiveHtmlBom's own code (MIT). No GPL or AGPL code.

**WTFPL accepted** (AtomX's decision, 3 Dec. 2026): LZ-String's WTFPL version 2 is not MIT or Apache, the licences AtomX accepts in its own code, but it is a permissive licence, and LZ-String is only inside the pages InteractiveHtmlBom writes, run as a separate program, not in AtomX's code.

## KiCad

KiCad (`kicad-cli`, GPL-3.0-or-later) is the user's own installation (the AtomX service uses the official `kicad/kicad` image). It runs as a separate program, for the BOM, DRC, ERC, renders and fabrication files. None of its code is merged into AtomX.
