# Examples

Three public KiCad projects, each at a pinned commit, with the result `check_manufacturability` gives for it.

| Project | Commit | Licence read by the check |
| --- | --- | --- |
| [Olimex UEXT-CH390](https://github.com/OLIMEX/UEXT-CH390/tree/3482be5431e20c475a6c3001b68c04df6a78bc60/HARDWARE/UEXT-CH390_Rev.A) (Ethernet module, Rev. A) | `3482be5` | MIT |
| [open-ambient-sensor](https://github.com/hubertciebiada/open-ambient-sensor/tree/0dc4ba3e15b7ca3c501d51521c54ee53f4cef2f1) | `0dc4ba3` | GPL-3.0 |
| [MLAB DRV10987V01](https://github.com/mlab-modules/DRV10987V01/tree/14b91fe28b9e17e4d5cdd061c51c0d766386c3e1) (BLDC motor driver module) | `14b91fe` | none found in the repository |

Each folder holds `project.json` (the link) and `expected-check.json`: what does not change from one run to the next (board facts, BOM lines with their status and reason, questions, DRC and ERC counts, frame verdict, rails found by the pre-order checks), with the KiCad version it was recorded with. The projects' files are not copied here; each project keeps its own licence. The BOM lines and facts are AtomX's reading of the published files.

```bash
npm run examples              # check the three again and compare (needs the network and KiCad)
npm run examples -- --write   # record the current result
```

Recorded on 3 Dec. 2026 with KiCad 10.0.8 and kicad-happy at commit `6b9767e`. Another KiCad version may read a project differently: the comparison then says which part differs.

These results are not a verdict on the projects: they show what AtomX asks before ordering each board as published.
