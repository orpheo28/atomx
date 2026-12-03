// Bring-up plan of one board, from the pre-order checks (checks.ts): the order in which to power it, each rail with
// its expected voltage, tolerance and provenance, where to measure it, the I²C addresses to expect, the programming
// connectors. Markdown and JSON, in English (it goes to factories and to authors). It is attached to the quote
// request and will be the base of the factory test. Nothing in it has been measured on a real board.
import { displayNet, railNameEn, type CheckLevel, type PreOrderChecks, type Provenance, type RailCheck } from './checks.ts';

export interface BringupStep {
  step: number;
  /** 0: supplied from outside the board; 1, 2…: produced on the board, in power-up order. */
  order: number;
  net: string;
  name: string;
  expect_v: number | null;
  tol_pct: number | null;
  min_v: number | null;
  max_v: number | null;
  provenance: Provenance | null;
  level: CheckLevel | null;
  how: string;
  /** "TP3", "J2 pin 1", or "no test point: to add". */
  probe: string;
  regulator: string | null;
  enabled_by: string | null;
  if_out: string;
}

export interface BringupPlan {
  format: 1;
  board: string;
  generated_at: string;
  source: { url: string | null; commit: string | null } | null;
  tool: { name: 'kicad-happy'; commit: string | null; license: 'MIT' } ;
  warning: string;
  steps: BringupStep[];
  i2c: { bus: string; sda: string | null; scl: string | null; pullups: string; on_connector: boolean; devices: { ref: string; value: string; address: string | null; note: string }[] }[];
  programming: { ref: string; value: string; interface: string; nets: string[] }[];
  programming_note: string;
  not_deduced: string[];
}

const PROVENANCE_EN: Record<Provenance, string> = { calculated: 'calculated', reference: 'part number', name: 'rail name' };
const LEVEL_EN: Record<CheckLevel, string> = { verified: 'verified', calculated: 'calculated', assumed: 'assumed' };

function probeText(r: RailCheck): string {
  const p = r.probes[0];
  if (!p) return 'no test point: to add';
  const more = r.probes.length > 1 ? ` (also ${r.probes.slice(1, 4).map((x) => x.ref).join(', ')})` : '';
  return `${p.ref}${p.kind === 'connector' && p.pin ? ` pin ${p.pin}` : ''}${p.dnp ? ' (not mounted: on its pads)' : ''}${more}`;
}

export function buildBringupPlan(checks: PreOrderChecks, meta: { board: string; source: { url: string | null; commit: string | null } | null; now?: Date }): BringupPlan {
  const steps: BringupStep[] = checks.rails.map((r, i) => {
    const tied = r.enable_type === 'tied_to_rail' || r.enable_type === 'always_on' || r.enable_type === 'tied_to_ground';
    const en = !r.enabled_by ? '' : tied ? ` and its enable pin (tied to ${displayNet(r.enabled_by)})` : ` and its enable (${displayNet(r.enabled_by)})`;
    const tol = r.tolerance_pct;
    const v = r.expected_v;
    const reg = r.regulator;
    const ifOut = !reg
      ? 'check the bench supply and the input connector, fuse and protection'
      : r.provenance === 'calculated' && r.how.includes('/')
        ? `check ${reg.ref} and its feedback divider, then its input (${reg.input_rail ? displayNet(reg.input_rail) : 'input rail'})${en}`
        : `check ${reg.ref} (part, orientation, solder), its input (${reg.input_rail ? displayNet(reg.input_rail) : 'input rail'})${en}`;
    return {
      step: i + 1, order: r.order, net: r.net, name: railNameEn(r.name),
      expect_v: v, tol_pct: tol,
      min_v: v != null && tol != null ? Math.round(v * (1 - tol / 100) * 1000) / 1000 : null,
      max_v: v != null && tol != null ? Math.round(v * (1 + tol / 100) * 1000) / 1000 : null,
      provenance: r.provenance, level: r.level, how: r.how_en, probe: probeText(r),
      regulator: reg ? `${reg.ref} (${reg.value})${r.also_from?.length ? `, also ${r.also_from.map((x) => `${x.ref} (${x.value})${x.dnp ? ' not mounted' : ''}`).join(', ')}` : ''}` : null, enabled_by: r.enabled_by ? `${tied ? 'enable pin tied to' : 'enabled by'} ${displayNet(r.enabled_by)}` : null, if_out: ifOut,
    };
  });
  const i2c = checks.i2c.map((b) => ({
    bus: b.name, sda: b.sda ? displayNet(b.sda) : null, scl: b.scl ? displayNet(b.scl) : null, on_connector: b.on_connector,
    pullups: b.pullups.map((p) => `${p.line}: ${p.refs.length ? `${p.refs.join(' ∥ ')}${p.ohms ? ` = ${p.ohms >= 1000 ? `${Math.round(p.ohms / 10) / 100} kΩ` : `${Math.round(p.ohms)} Ω`}` : ''}${p.rail ? ` to ${displayNet(p.rail)}` : ''}` : p.pulldowns.length ? `no pull-up; pulled down to ground by ${p.pulldowns.join(', ')}` : 'none on this board'}`).join('; ') || 'not read',
    devices: b.devices.map((d) => ({ ref: d.ref, value: d.value, address: d.address, note: d.note_en })),
  }));
  const notDeduced = [
    ...checks.rails.filter((r) => r.expected_v == null).map((r) => `${railNameEn(r.name)}: expected voltage not deduced`),
    ...checks.rails.filter((r) => !r.probes.length).map((r) => `${railNameEn(r.name)}: no test point or connector on the rail`),
    ...checks.i2c.flatMap((b) => b.devices.filter((d) => d.role === 'target' && !d.address).map((d) => `${d.ref} (${d.value}): I²C address not in the AtomX table`)),
    'Delays between rails and currents: not deduced.',
    ...(checks.tool.errors.length ? ['kicad-happy did not run, or failed, on this design: the checks above are partial (the reason is in the analysis).'] : []),
  ];
  return {
    format: 1,
    board: meta.board,
    generated_at: (meta.now ?? new Date()).toISOString(),
    source: meta.source,
    tool: { name: 'kicad-happy', commit: checks.tool.commit, license: 'MIT' },
    warning: 'Deduced from the design files only: no board has been measured. Power the board from a current-limited bench supply and stop at the first value outside its window.',
    steps,
    i2c,
    programming: checks.programming.map((p) => ({ ...p })),
    programming_note: checks.programming.length ? 'Programming steps are not given by the project files: the connectors below are those kicad-happy recognised.' : 'Programming steps are not given by the project files, and no programming connector was recognised.',
    not_deduced: notDeduced,
  };
}

const fmt = (v: number | null) => (v == null ? '—' : `${Math.round(v * 1000) / 1000} V`);

export function bringupMarkdown(plan: BringupPlan): string {
  const L: string[] = [];
  L.push(`# Bring-up plan: ${plan.board}`, '');
  if (plan.source?.url) L.push(`Source: ${plan.source.url}${plan.source.commit ? ` at commit \`${plan.source.commit.slice(0, 7)}\`` : ''}  `);
  L.push(`Generated ${plan.generated_at.slice(0, 10)} by AtomX from the KiCad files, with kicad-happy${plan.tool.commit ? ` \`${plan.tool.commit.slice(0, 7)}\`` : ''} (MIT, Andrew Klofas).`, '');
  L.push(`> ${plan.warning}`, '');
  L.push('## Power-up order', '');
  if (!plan.steps.length) L.push('No supply rail was recognised in the schematic: no regulator, and no power symbol on a power pin.', '');
  else {
    L.push('| Step | Order | Rail | Expected | Window | Provenance | Level | Measure at | From | If out of window |', '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
    for (const s of plan.steps) {
      L.push(`| ${s.step} | ${s.order === 0 ? 'external' : s.order} | ${s.name} | ${fmt(s.expect_v)} | ${s.min_v != null ? `${s.min_v} to ${s.max_v} V (±${s.tol_pct} %)` : '—'} | ${s.provenance ? PROVENANCE_EN[s.provenance] : 'none'} | ${s.level ? LEVEL_EN[s.level] : '—'} | ${s.probe} | ${s.regulator ?? 'outside the board'}${s.enabled_by ? `, ${s.enabled_by}` : ''} | ${s.if_out} |`);
    }
    L.push('', 'How each value was obtained:', '');
    for (const s of plan.steps) L.push(`- **${s.name}**: ${s.how}.`);
    L.push('', 'The window is the acceptance range proposed by AtomX (±5 % when calculated or read from the part number, ±10 % when assumed), not the accuracy of the datasheet.', '');
  }
  L.push('## I²C addresses to expect', '');
  if (!plan.i2c.length) L.push('No I²C bus with a chip was found.', '');
  for (const b of plan.i2c) {
    L.push(`**${b.bus}** — pull-ups: ${b.pullups}`, '');
    if (!b.devices.length) L.push(b.on_connector ? '- No I²C chip on this board: the bus goes to a connector, so the chips are on another board or module.' : '- No I²C chip was found on the bus.');
    for (const d of b.devices) L.push(`- ${d.ref} (${d.value}): ${d.address ?? '—'}${d.note ? `, ${d.note}` : ''}`);
    L.push('');
  }
  L.push('## Programming', '', plan.programming_note, '');
  for (const p of plan.programming) L.push(`- ${p.ref} (${p.value}): ${p.interface.toUpperCase()}${p.nets.length ? `, nets ${p.nets.slice(0, 10).join(', ')}` : ''}`);
  if (plan.programming.length) L.push('');
  L.push('## Not deduced', '');
  for (const n of plan.not_deduced) L.push(`- ${n}`);
  L.push('');
  return L.join('\n');
}
