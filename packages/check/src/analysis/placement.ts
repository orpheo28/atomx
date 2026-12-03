// JLCPCB placement (CPL) from KiCad's placement file, with JLCPCB's rotation corrections.
//
// JLCPCB places each part by the footprint of the part number in its own library, not by the KiCad footprint, so
// some packages need a fixed extra rotation. Only the rules confirmed by JLCPCB's own placement preview are applied
// (decided by AtomX, 3 Dec. 2026): the preview angles recorded by kicad-jlcpcb-tools (MIT, Bouni, test fixtures
// truth.csv and truth_pin_functions_and_marks.csv at c33806d), 60 parts on two boards. The patterns are those of
// Fabrication-Toolkit (Apache-2.0, Benny Megidish and contributors, plugins/transformations.csv at 7f627b6, see
// THIRD_PARTY.md), narrowed where the preview requires it (^SOT-23 becomes ^SOT-23(?!-6)).
//
// The other rules of that table are withdrawn until the origin of the table is clear (it came from an earlier
// "jlcpcba" plugin whose licence was not found): JLCPCB_ROTATIONS_LEFT_OUT lists them. JLCKicadTools' table (GPL-3.0),
// which kicad-jlcpcb-tools downloads, is not used.
//
// Conventions, the same in Fabrication-Toolkit and kicad-jlcpcb-tools: KiCad's angle as is on the top side,
// 180 minus it on the bottom side (JLCPCB reads the bottom as seen from above), then the correction, modulo 360;
// the most specific (longest) match wins. No position offset is published: none holds for a whole footprint family
// (the preview shows offsets that depend on the part). Positions are KiCad's footprint anchors, which KiCad's library
// puts at the centre of SMD footprints.
import { parseCsv } from './bom.ts';

export type RotationEvidence = 'jlc_preview';

export interface RotationRule {
  /** Regular expression on the footprint name without its library. */
  pattern: string;
  /** Degrees counter-clockwise, added after the side conversion. */
  rotation: number;
  /** jlc_preview: confirmed by JLCPCB's placement preview, the only level applied. */
  evidence: RotationEvidence;
  /** Parts of the preview record that this rule explains. */
  observations: number;
}

export const JLCPCB_ROTATION_SOURCE = {
  rules: 'JLCPCB placement preview recorded by kicad-jlcpcb-tools (MIT), tests/fixtures/jlcfootprint, commit c33806dd54d8ec7d5e0fa6ddfc9cc19ab731d979',
  patterns: 'Fabrication-Toolkit transformations.csv (Apache-2.0), commit 7f627b6be76081b962161b9eb9fe3a326a18c915',
  checked_at: '2026-12-03',
};

export const JLCPCB_ROTATIONS: RotationRule[] = [
  { pattern: '^SOT-23(?!-6)', rotation: 180, evidence: 'jlc_preview', observations: 7 },
  { pattern: '^SOIC-', rotation: 270, evidence: 'jlc_preview', observations: 3 },
  { pattern: '^SOT-223', rotation: 180, evidence: 'jlc_preview', observations: 1 },
];

/** The table rules not confirmed by the preview, withdrawn until the origin of Fabrication-Toolkit's table is clear. */
const WITHDRAWN: [string, number][] = [
  ['^Bosch_LGA-', 90], ['^DFN-', 270], ['^D_SOT-23', 180], ['^HTSSOP-', 270],
  ['^JST_GH_SM', 180], ['^JST_PH_S', 180], ['^LQFP-', 270], ['^MSOP-', 270],
  ['^PowerPAK_SO-8_Single', 270], ['^R_Array_Concave_', 90], ['^R_Array_Convex_', 90], ['^SC-74-6', 180],
  ['^SOIC127P798X216-8N', 270], ['^SOP-(?!18_)', 270], ['^SOP-18_', 0], ['^SOP-4_', 0],
  ['^SOT-143', 180], ['^SOT-353', 180], ['^SOT-363', 180], ['^SOT-89', 180],
  ['^SSOP-', 270], ['^SW_SPST_B3', 90], ['^TDSON-8-1', 270], ['^TO-277', 90],
  ['^TQFP-', 270], ['^TSOT-23', 180], ['^TSSOP-', 270], ['^UDFN-10', 270],
  ['^USON-10', 270], ['^VSON-8_', 270], ['^VSSOP-10_-', 270], ['^VSSOP-8_3.0x3.0mm_P0.65mm', 270],
];

/** Families with no rule. Check them in JLCPCB's preview before ordering. */
export const JLCPCB_ROTATIONS_LEFT_OUT: { pattern: string; table: string; why: string }[] = [
  { pattern: '^QFN-', table: '90', why: 'JLCPCB preview: a QFN-16 needs 270 (1 part)' },
  { pattern: '^SOT-23-6', table: '180 (through ^SOT-23)', why: 'JLCPCB preview: a SOT-23-6 needs 270 (1 part)' },
  { pattern: '^CP_Elec_, ^C_Elec_, ^CP_EIA-', table: '180', why: 'JLCPCB preview: 0 or 180 on the same footprint, depending on the part (17 parts)' },
  { pattern: '^VSSOP-8_', table: '180 and 270', why: 'given twice with two values in the table' },
  ...WITHDRAWN.map(([pattern, deg]) => ({ pattern, table: String(deg), why: 'not observed in JLCPCB\'s preview: withdrawn until the origin of the table is clear (3 Dec. 2026)' })),
];

const compiled = JLCPCB_ROTATIONS.map((r) => ({ rule: r, re: new RegExp(r.pattern) }));

/** The rule for a footprint name (library prefix ignored): the one whose match is longest, as kicad-jlcpcb-tools does. */
export function jlcpcbRotationRule(footprint: string): RotationRule | null {
  const name = footprint.includes(':') ? footprint.slice(footprint.indexOf(':') + 1) : footprint;
  let best: RotationRule | null = null;
  let len = -1;
  for (const { rule, re } of compiled) {
    const m = re.exec(name);
    if (m && m[0].length > len) { best = rule; len = m[0].length; }
  }
  return best;
}

export interface KicadPosition { ref: string; value: string; footprint: string; x: number; y: number; rotation: number; side: 'top' | 'bottom' }

/** Reads `kicad-cli pcb export pos --format csv --units mm` (Ref, Val, Package, PosX, PosY, Rot, Side; Y up). */
export function parseKicadPositions(csv: string): KicadPosition[] {
  const [header, ...rows] = parseCsv(csv);
  if (!header) return [];
  const i = (n: string) => header.findIndex((h) => h.trim().toLowerCase() === n);
  const [iRef, iVal, iPkg, iX, iY, iRot, iSide] = ['ref', 'val', 'package', 'posx', 'posy', 'rot', 'side'].map(i);
  if ([iRef, iPkg, iX, iY, iRot, iSide].some((n) => n < 0)) return [];
  return rows.map((r) => ({
    ref: r[iRef].trim(), value: iVal >= 0 ? r[iVal].trim() : '', footprint: r[iPkg].trim(),
    x: Number(r[iX]), y: Number(r[iY]), rotation: Number(r[iRot]), side: /bottom/i.test(r[iSide]) ? 'bottom' as const : 'top' as const,
  })).filter((p) => p.ref && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.rotation));
}

const norm = (deg: number) => { const d = ((deg % 360) + 360) % 360; return Math.round(d * 1000) / 1000 % 360; };
const mm = (v: number) => v.toFixed(6);

export interface JlcpcbPlacementRow { ref: string; footprint: string; side: 'top' | 'bottom'; kicad_rotation: number; rotation: number; rule: RotationRule | null }
export interface JlcpcbPlacement {
  csv: string;
  rows: JlcpcbPlacementRow[];
  /** Parts turned by a rule, by its evidence. */
  corrected: { jlc_preview: number };
  by_rule: Record<string, number>;
}

/** JLCPCB's CPL (Designator, Mid X, Mid Y, Layer, Rotation) from KiCad's placement, with the rotation corrections. */
export function jlcpcbPlacement(positions: KicadPosition[]): JlcpcbPlacement {
  const rows: JlcpcbPlacementRow[] = positions.map((p) => {
    const rule = jlcpcbRotationRule(p.footprint);
    const base = p.side === 'bottom' ? 180 - p.rotation : p.rotation;
    return { ref: p.ref, footprint: p.footprint, side: p.side, kicad_rotation: p.rotation, rotation: norm(base + (rule?.rotation ?? 0)), rule };
  });
  const corrected = { jlc_preview: 0 };
  const by_rule: Record<string, number> = {};
  for (const r of rows) if (r.rule) { corrected[r.rule.evidence]++; by_rule[r.rule.pattern] = (by_rule[r.rule.pattern] ?? 0) + 1; }
  const q = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const lines = ['Designator,Mid X,Mid Y,Layer,Rotation', ...positions.map((p, k) => [q(p.ref), mm(p.x), mm(p.y), p.side === 'bottom' ? 'Bottom' : 'Top', String(rows[k].rotation)].join(','))];
  return { csv: lines.join('\n') + '\n', rows, corrected, by_rule };
}
