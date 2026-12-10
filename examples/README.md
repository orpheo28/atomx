# Examples

Five public KiCad projects, each at a pinned commit, with the result `check` gives for it. The first three are outside the starting frame of the guaranteed price (through-hole parts); the load switch is inside it (`starting_frame.verdict: "in"`: SMD only, 2 layers, 6 distinct parts). The drone flight controller gives a manufacturer part number on 19 of its 20 BOM lines, so `quote` reads their stock; its frame verdict is `pending` (X-ray of its LGA part not decided yet).

| Project | Commit | Licence read by the check |
| --- | --- | --- |
| [Olimex UEXT-CH390](https://github.com/OLIMEX/UEXT-CH390/tree/3482be5431e20c475a6c3001b68c04df6a78bc60/HARDWARE/UEXT-CH390_Rev.A) (Ethernet module, Rev. A) | `3482be5` | MIT |
| [open-ambient-sensor](https://github.com/hubertciebiada/open-ambient-sensor/tree/0dc4ba3e15b7ca3c501d51521c54ee53f4cef2f1) | `0dc4ba3` | GPL-3.0 |
| [MLAB DRV10987V01](https://github.com/mlab-modules/DRV10987V01/tree/14b91fe28b9e17e4d5cdd061c51c0d766386c3e1) (BLDC motor driver module) | `14b91fe` | none found in the repository |
| [Drone flight controller v2](https://github.com/neilpate/Drone/tree/5b51143f559bf9df8b19d5b4366041a8988a8ecd/hardware/electrical/v2) (nRF5340 module, ICM-42688-P, 4 layers, KiCad 10) | `5b51143` | Apache-2.0 (the repository is dual-licensed MIT or Apache-2.0) |
| [Peripheral load switch](https://github.com/matthias-bs/peripheral-load-switch/tree/d4f118042c6afdb19eea287a631771f13c4472fc) (Vishay SiP32431, all SMD, KiCad 9) | `d4f1180` | none read: its `LICENSE` file gives the Solderpad Hardware License 2.1 (SPDX `Apache-2.0 WITH SHL-2.1`), which the check does not recognise yet |

Each folder holds `project.json` (the link) and `expected-check.json`: what does not change from one run to the next (board facts, BOM lines with their status and reason, questions, DRC and ERC counts, frame verdict, rails found by the pre-order checks), with the KiCad version it was recorded with. The projects' files are not copied here; each project keeps its own licence. The BOM lines and facts are AtomX's reading of the published files.

```bash
npm run examples              # check the five again and compare (needs the network and KiCad)
npm run examples -- --write   # record the current result
```

Recorded on 3 Dec. 2026 (the load switch on 8 Dec. 2026, the drone flight controller on 9 Dec. 2026) with KiCad 10.0.8 and kicad-happy at commit `6b9767e`. Another KiCad version may read a project differently: the comparison then says which part differs.

These results are not a verdict on the projects: they show what AtomX asks before ordering each board as published.
