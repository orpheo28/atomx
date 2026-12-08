// The result of a check, the one function every surface gives it through: the check tool of the MCP server (local and
// hosted, packages/mcp/src/server.ts) and the service API (GET /api/v1/checks/{id}). Kept in this open package so that
// the web app reads it without the MCP SDK; a test of the service checks that both give the same object on the same
// check. next_step comes from checkNextStep: a firm request only when a connected factory can build the
// board. MIT.
import { assemblyFacts, startingFrame } from './analysis/assembly.ts';
import { railNameEn, type PreOrderChecks } from './analysis/checks.ts';
import type { BomLine } from './analysis/bom.ts';
import type { Analysis } from './analysis/run.ts';
import type { CheckPayload } from './analysis/service.ts';
import type { RequestRow } from './store/types.ts';
import { bringupUrl, webUrl } from './api.ts';
import { checkNextStep } from './next-step.ts';

/** The proposal of a BOM line (absent from checks read before the pre-fill, 3 Dec. 2026). */
function proposalOf(l: BomLine) {
  const p = l.prefill;
  if (!p || !p.proposal || !p.marker || (p.kind !== 'standard' && p.kind !== 'named_part' && p.kind !== 'footprint_model')) return null;
  return { kind: p.kind, text: p.proposal, marker: p.marker, missing: p.missing };
}

function preOrderView(c: PreOrderChecks) {
  return {
    tool: { name: c.tool.name, repo: c.tool.repo, commit: c.tool.commit, license: c.tool.license, ran: c.tool.ran, errors: c.tool.errors },
    regulators_found: c.regulators_found,
    rails: c.rails.map((r) => ({
      net: r.net, name: railNameEn(r.name), expected_v: r.expected_v, tolerance_pct: r.tolerance_pct, provenance: r.provenance, level: r.level,
      how: r.how_en ?? r.how, regulator: r.regulator ? `${r.regulator.ref} (${r.regulator.value})` : null, order: r.order,
      probes: r.probes.map((p) => `${p.ref}${p.pin ? ` pin ${p.pin}` : ''}${p.dnp ? ' (not mounted)' : ''}`),
    })),
    i2c: c.i2c.map((b) => ({
      bus: b.name,
      devices: b.devices.map((d) => ({ ref: d.ref, value: d.value, role: d.role, address: d.address, note: d.note_en ?? d.note })),
      pullups: b.pullups.map((p) => ({ line: p.line, refs: p.refs, ohms: p.ohms, rail: p.rail })),
    })),
    findings: c.findings.map((f) => ({ id: f.id, topic: f.topic, severity: f.severity, level: f.level, source: f.source, title: f.title, reason: f.reason, title_en: f.en?.title ?? f.title, reason_en: f.en?.reason ?? f.reason, refs: f.refs })),
    limits: c.limits,
  };
}

/** The tools found where the server runs (local mode). */
export interface CheckEnvironment {
  mode: 'local' | 'hosted';
  files_left_this_machine: boolean;
  kicad: { found: boolean; version: string | null; install: string | null };
  kicad_happy: { found: boolean; note: string };
  interactive_bom: { found: boolean; note: string };
}

export interface CheckResultOptions {
  /** Local mode: the tools of this machine; null on the service. */
  environment?: CheckEnvironment | null;
  /** Connected factories that can build this board: 0 none, a number, or null when the server does not know. */
  factoriesForBoard?: number | null;
}

/** The check as the agent sees it: the facts, the colours with their reasons, the questions, what to do next. */
export function checkResultOf(row: RequestRow, publicUrl?: string | null, o: CheckResultOptions = {}) {
  const environment = o.environment ?? null;
  const p = row.payload as unknown as CheckPayload;
  const a: Analysis | undefined = p.analysis;
  const st = a?.board?.stats;
  const status = row.status as 'queued' | 'analyzing' | 'checked' | 'failed';
  const blocking = a?.questions.filter((q) => q.blocking).length ?? 0;
  return {
    check_id: row.id,
    status,
    web_url: webUrl(publicUrl, row),
    error: p.error ?? null,
    source: p.source ? { kind: p.source.kind, url: p.source.url, commit: p.source.commit, license: p.source.license } : null,
    project: a ? { name: a.project.name, kicad_major: a.project.kicad_major, has_schematic: a.project.has_schematic } : null,
    board: a?.board
      ? {
          copper_layers: a.board.copper_layers,
          width_mm: st?.width_mm ?? a.board.outline_mm?.width ?? null,
          height_mm: st?.height_mm ?? a.board.outline_mm?.height ?? null,
          thickness_mm: st?.thickness_mm ?? a.board.thickness_mm,
          components_placed: a.bom?.summary.placed_parts ?? st?.components?.total ?? null,
          bottom_side_components: st?.components ? st.components.smd.back + st.components.tht.back : null,
          min_track_mm: st?.min_track_mm ?? null,
          min_drill_mm: st?.min_drill_mm ?? null,
          copper_finish: a.board.fab.copper_finish,
        }
      : null,
    bom: a?.bom
      ? {
          lines: a.bom.summary.lines,
          by_status: a.bom.summary.by_status,
          manufacturer_part_number_share: a.bom.summary.mpn_share,
          items: a.bom.lines.map((l) => ({ status: l.status, refs: l.refs, qty: l.qty, value: l.value, footprint: l.footprint, mpn: l.mpn, manufacturer: l.manufacturer, reason: l.reason, proposal: proposalOf(l) })),
        }
      : null,
    drc: a
      ? {
          ran: a.drc.ran,
          design_errors: a.drc.design_errors,
          unconnected: a.drc.unconnected,
          warnings: a.drc.design_warnings,
          main_errors: a.drc.types.filter((t) => t.severity === 'error').slice(0, 5).map((t) => ({ label: t.label, count: t.count })),
        }
      : null,
    erc: a?.erc
      ? { ran: a.erc.ran, errors: a.erc.errors, warnings: a.erc.warnings, main_errors: a.erc.types.filter((t) => t.severity === 'error').slice(0, 5).map((t) => ({ label: t.label, count: t.count })) }
      : null,
    pre_order_checks: a?.checks ? preOrderView(a.checks) : null,
    bringup_plan: a?.bringup
      ? {
          download_md: bringupUrl(publicUrl, row.id, 'md'),
          download_json: bringupUrl(publicUrl, row.id, 'json'),
          steps: a.bringup.steps.map((x) => ({ step: x.step, order: x.order, name: x.name, expect_v: x.expect_v, min_v: x.min_v, max_v: x.max_v, provenance: x.provenance, level: x.level, probe: x.probe, regulator: x.regulator, if_out: x.if_out })),
          i2c: a.bringup.i2c.map((b) => ({ bus: b.bus, pullups: b.pullups, devices: b.devices })),
          programming_note: a.bringup.programming_note,
          not_deduced: a.bringup.not_deduced,
          warning: a.bringup.warning,
        }
      : null,
    fabrication_files_ok: a?.fabrication.ok ?? false,
    ...(() => {
      if (!a) return { assembly: null, starting_frame: null };
      const f = assemblyFacts(a);
      const fr = startingFrame(f);
      return {
        assembly: { sides: f.sides, placed_parts: f.placed_parts, through_hole_parts: f.through_hole_parts, distinct_parts: f.distinct_parts, solder_joints: f.solder_joints, bga: f.bga, qfn: f.qfn, finest_pitch_mm: f.finest_pitch_mm },
        starting_frame: { verdict: fr.verdict, headline: fr.headline, hypothesis: fr.hypothesis },
      };
    })(),
    questions: (a?.questions ?? []).map((q) => ({ id: q.id, topic: q.topic, blocking: q.blocking, title: q.title, detail: q.detail, options: q.options ?? null, proposed: q.proposed, items: q.items?.map((i) => ({ refs: i.refs, qty: i.qty, value: i.value, footprint: i.footprint, proposal: i.proposal, marker: i.marker, missing: i.missing })) ?? null })),
    limits: [...(environment && !environment.kicad.found ? [`KiCad was not found on this machine: only the board facts were read (no BOM, DRC, ERC or fabrication files). ${environment.kicad.install}`] : []), ...(p.source?.warnings ?? []), ...(a?.limits ?? [])],
    environment,
    next_step: checkNextStep({
      status,
      kicadMissing: environment && !environment.kicad.found ? environment.kicad.install ?? 'install KiCad.' : null,
      blocking,
      preOrderFindings: !!a?.checks?.findings.some((f) => f.severity !== 'info'),
      factoriesForBoard: o.factoriesForBoard ?? null,
    }),
  };
}

export type CheckResult = ReturnType<typeof checkResultOf>;
