// The AtomX MCP server: five tools to get a circuit board made.
//
// Two modes:
// - local (`npx atomx-mcp`, stdio, with `service`): check_manufacturability reads the project on the user's machine
//   with the user's KiCad, and its files stay there. estimate_price, request_firm_quote, place_order and order_status
//   call the AtomX service (ATOMX_API_URL), sending only what each needs: the price variables and the BOM lines for a
//   price; the files only for a firm quote, with the user's explicit consent.
// - hosted (with `hosted`): the AtomX service runs this server itself and gives it its own functions (pricing from the
//   factories' grids, quote requests, orders). That code is not part of this repository.
// Prices come only from the factories' grids; without one, no price is given.
import { rmSync } from 'node:fs';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  ASSEMBLY_OPTIONS, CONSENT_TEXT_EN, RETENTION_TEXT_EN, QUOTE_TERMS_EN, KICAD_DOWNLOAD_URL,
  assemblyFacts, settleStaleCheck, startCheck, startingFrame, ID_PATTERN, bringupUrl, webUrl, analysisDir,
  statusOf, deliveryStatus, priceBom, priceVariables, ServiceInputError,
  findKicad, kicadVersion, findKicadHappy, findIbom,
  railNameEn, type Analysis, type BomLine, type CheckInput, type CheckPayload, type EstimateAnswer, type FirmQuoteAnswer, type FirmQuoteFields,
  type OrderAnswer, type OrderFields, type PreOrderChecks, type RequestRow, type RequestSource, type Store,
} from '@atomx/check';
import { ServiceError, zipProject, type AtomxService } from './remote.ts';

export { webUrl, bringupUrl };

export const VERSION = '0.3.0';

export interface ServerOptions {
  store: Store;
  transport: 'stdio' | 'http';
  /** Local folders can be read only when the server runs on the user's own machine (stdio). */
  allowLocalPaths: boolean;
  /** Public address of the AtomX quote page, to give links to the same request (ATOMX_PUBLIC_URL). */
  publicUrl?: string | null;
  /** How long check_manufacturability waits for the analysis before answering "analyzing". */
  checkWaitMs?: number;
  /**
   * Local mode: the AtomX service that estimate_price, request_firm_quote, place_order and order_status call
   * (remote.ts).
   */
  service?: AtomxService | null;
  /** Hosted mode: the service's own functions, given by the AtomX service when it runs this server itself. */
  hosted?: HostedBackend | null;
}

/** What the AtomX service does itself when it hosts this server (closed code, not in this repository). */
export interface HostedBackend {
  /** The estimate of a check of the service's store, from the factories' grids. */
  estimateForCheck(checkId: string, quantity: number, country: string | null): Promise<EstimateAnswer>;
  /** Refuses an excluded destination (throws ServiceInputError) and deletes the files of the check. */
  screenDestination(country: string, region: string | null | undefined, checkId: string | null, channel: string, project: string | null): Promise<unknown>;
  requestFirmQuote(fields: FirmQuoteFields, source: RequestSource, publicUrl: string | null | undefined): Promise<FirmQuoteAnswer>;
  placeOrderIntent(args: OrderFields, source: RequestSource): Promise<OrderAnswer>;
}

/**
 * Local mode, a request towards an excluded destination: what this machine read of the project (the copy of a GitHub
 * project, KiCad's outputs) is deleted at once; the user's own folder is never touched.
 */
async function forgetLocalCheck(store: Store, checkId: string | null, place: string): Promise<void> {
  if (!checkId || !ID_PATTERN.test(checkId)) return;
  const row = await store.get(checkId);
  if (!row || row.kind !== 'check') return;
  rmSync(analysisDir(store, row.id), { recursive: true, force: true });
  await store.update(row.id, { payload: { ...row.payload, files_deleted_at: new Date().toISOString() }, note: `Excluded delivery destination (${place}): files of this check deleted.`, actor: 'mcp local', event: true });
}

const LOCAL_INSTRUCTIONS = `This server runs on the user's machine. check_manufacturability reads the KiCad project here, with the user's own KiCad: the files do not leave this machine. estimate_price sends AtomX only the price variables read in the board (size, layers, parts, joints, sides, through-hole, inspection, finish) and the BOM lines (value, footprint, part number), no file. request_firm_quote sends the project's files to AtomX, only after the user's explicit consent. place_order and order_status call AtomX too.`;

const INSTRUCTIONS = `AtomX gets printed circuit boards made and delivered: it buys the parts (from the manufacturer or its franchised distributors only), picks the factory (Europe, Asia, United States) and ships the assembled, tested board.
Typical flow: check_manufacturability (a KiCad project on GitHub, or a local folder) -> show the BOM colours and the questions to the user -> request_firm_quote with the answers -> order_status -> place_order -> order_status.
Version ${VERSION}: requests are reviewed by a person at AtomX. estimate_price gives a price only from the price grids of the factories (each amount names its grid row); without a grid, none. Inside a factory's firm frame the price is guaranteed; otherwise AtomX answers with a firm quote within 24 business hours. Nothing is charged and no order is placed without AtomX confirming it. Reasons and questions are written in French; the pre-order checks also give each finding in English, and the bring-up plan is in English.
What a firm quote commits AtomX to: ${QUOTE_TERMS_EN}
Delivery countries: open (EU, UK, Switzerland, Norway, US, Canada), on request (other countries: firm quote within 24 business hours, no immediate guaranteed price) or excluded (countries and territories under EU or US sanctions: no request is recorded). The list is in /specs/frame.json on the AtomX site. Names and companies are screened against the EU and US sanctions lists; a possible match puts the request on hold for a person at AtomX, it is not refused.
Before request_firm_quote, ask the user for this consent and pass consent_files_to_factories: true only if they agree: "${CONSENT_TEXT_EN}"
${RETENTION_TEXT_EN}`;

// ---------- Schemas ----------

const projectInput = {
  github_url: z.string().url().optional().describe('Public GitHub repository with the KiCad project; may point to a folder or a commit, e.g. https://github.com/owner/repo/tree/main/hardware'),
  local_path: z.string().optional().describe('Folder on this machine with the KiCad project (only when the server runs locally over stdio). Read in place, never modified.'),
};

const bomLine = z.object({
  status: z.enum(['bad', 'warn', 'ok', 'none']).describe('bad = red, to be specified; warn = orange, to check; ok = green, standard part; none = grey, nothing to buy'),
  refs: z.array(z.string()),
  qty: z.number(),
  value: z.string(),
  footprint: z.string(),
  mpn: z.string().nullable(),
  manufacturer: z.string().nullable(),
  reason: z.string(),
  proposal: z
    .object({
      kind: z.enum(['standard', 'named_part', 'footprint_model']),
      text: z.string().describe('What AtomX proposes, in French'),
      marker: z.string().describe('"proposée, pièce choisie par AtomX à l’achat" (standard specification) or "à confirmer"'),
      missing: z.array(z.string()).describe('What the user still has to say for this line'),
    })
    .nullable()
    .describe('A proposal read from the value and the footprint, never a fact: the user accepts it (one answer per bundle question) or changes it. No distributor price or stock.'),
});

const question = z.object({
  id: z.string(),
  topic: z.string(),
  blocking: z.boolean().describe('Must be settled before a firm price'),
  title: z.string(),
  detail: z.string(),
  options: z.array(z.string()).nullable(),
  proposed: z.string().describe('Proposed answer: a proposal, not a fact'),
  items: z
    .array(z.object({ refs: z.array(z.string()), qty: z.number(), value: z.string(), footprint: z.string(), proposal: z.string().nullable(), marker: z.string().nullable(), missing: z.array(z.string()) }))
    .nullable()
    .describe('The BOM lines the question covers, one per family, value and footprint (grouped questions and bundles of proposals)'),
});

const checkOutput = {
  check_id: z.string(),
  status: z.enum(['queued', 'analyzing', 'checked', 'failed']),
  web_url: z.string().nullable().describe('The same result on the AtomX quote page'),
  error: z.string().nullable(),
  source: z.object({ kind: z.string(), url: z.string().nullable(), commit: z.string().nullable(), license: z.string().nullable() }).nullable(),
  project: z.object({ name: z.string(), kicad_major: z.string(), has_schematic: z.boolean() }).nullable(),
  board: z
    .object({
      copper_layers: z.number().nullable(),
      width_mm: z.number().nullable(),
      height_mm: z.number().nullable(),
      thickness_mm: z.number().nullable(),
      components_placed: z.number().nullable(),
      bottom_side_components: z.number().nullable(),
      min_track_mm: z.number().nullable(),
      min_drill_mm: z.number().nullable(),
      copper_finish: z.string().nullable(),
    })
    .nullable(),
  bom: z
    .object({
      lines: z.number(),
      by_status: z.object({ bad: z.number(), warn: z.number(), ok: z.number(), none: z.number() }),
      manufacturer_part_number_share: z.number(),
      items: z.array(bomLine),
    })
    .nullable(),
  drc: z.object({ ran: z.boolean(), design_errors: z.number(), unconnected: z.number(), warnings: z.number(), main_errors: z.array(z.object({ label: z.string(), count: z.number() })) }).nullable(),
  erc: z
    .object({ ran: z.boolean(), errors: z.number(), warnings: z.number(), main_errors: z.array(z.object({ label: z.string(), count: z.number() })) })
    .nullable()
    .describe('Electrical rules check of the schematic (kicad-cli, project rules); absent from checks made before 3 Dec. 2026'),
  pre_order_checks: z
    .object({
      tool: z.object({ name: z.string(), repo: z.string(), commit: z.string().nullable(), license: z.string(), ran: z.boolean(), errors: z.array(z.string()) }),
      regulators_found: z.number(),
      rails: z.array(
        z.object({
          net: z.string(),
          name: z.string(),
          expected_v: z.number().nullable(),
          tolerance_pct: z.number().nullable(),
          provenance: z.enum(['calculated', 'reference', 'name']).nullable().describe('calculated: divider and reference voltage; reference: read in the part number; name: read in the rail name'),
          level: z.enum(['verified', 'calculated', 'assumed']).nullable(),
          how: z.string().describe('How the value was obtained (English)'),
          regulator: z.string().nullable(),
          order: z.number().describe('0: from outside the board; 1, 2…: power-up order'),
          probes: z.array(z.string()).describe('Test points or connector pins on the rail; empty: none, to add'),
        }),
      ),
      i2c: z.array(
        z.object({
          bus: z.string(),
          devices: z.array(z.object({ ref: z.string(), value: z.string(), role: z.enum(['controller', 'target']), address: z.string().nullable(), note: z.string() })),
          pullups: z.array(z.object({ line: z.string(), refs: z.array(z.string()), ohms: z.number().nullable(), rail: z.string().nullable() })),
        }),
      ),
      findings: z.array(
        z.object({
          id: z.string(),
          topic: z.string(),
          severity: z.enum(['error', 'warning', 'info']),
          level: z.enum(['verified', 'calculated', 'assumed']).describe('verified: read in the files; calculated: deduced with a table; assumed: from a name or a guessed value'),
          source: z.enum(['kicad-happy', 'kicad', 'atomx']),
          title: z.string().describe('French, as on the page'),
          reason: z.string().describe('French, as on the page'),
          title_en: z.string(),
          reason_en: z.string(),
          refs: z.array(z.string()),
        }),
      ),
      limits: z.array(z.string()),
    })
    .nullable()
    .describe('Pre-order checks on the schematic (kicad-happy, MIT, run as a separate program, plus AtomX rules): rail voltages, rails without a measuring point, I²C addresses and pull-ups, power-up order, the fab release gate. Nothing has been measured on a real board.'),
  bringup_plan: z
    .object({
      download_md: z.string().nullable(),
      download_json: z.string().nullable(),
      steps: z.array(
        z.object({
          step: z.number(),
          order: z.number(),
          name: z.string(),
          expect_v: z.number().nullable(),
          min_v: z.number().nullable(),
          max_v: z.number().nullable(),
          provenance: z.string().nullable(),
          level: z.string().nullable(),
          probe: z.string(),
          regulator: z.string().nullable(),
          if_out: z.string(),
        }),
      ),
      i2c: z.array(z.object({ bus: z.string(), pullups: z.string(), devices: z.array(z.object({ ref: z.string(), value: z.string(), address: z.string().nullable(), note: z.string() })) })),
      programming_note: z.string(),
      not_deduced: z.array(z.string()),
      warning: z.string(),
    })
    .nullable()
    .describe('Bring-up plan (English): power-up order, expected voltage and window per rail, where to measure, I²C addresses. Attached to the quote request.'),
  fabrication_files_ok: z.boolean(),
  assembly: z
    .object({
      sides: z.number().nullable().describe('Sides with assembled parts'),
      placed_parts: z.number().nullable(),
      through_hole_parts: z.number().nullable(),
      distinct_parts: z.number().nullable().describe('Different parts to buy'),
      solder_joints: z.number().nullable(),
      bga: z.array(z.string()).describe('References of ball grid arrays'),
      qfn: z.array(z.string()).describe('References of QFN, DFN and LGA packages'),
      finest_pitch_mm: z.number().nullable(),
    })
    .nullable()
    .describe('What a factory assembly price depends on, read from the files'),
  starting_frame: z
    .object({ verdict: z.enum(['in', 'out', 'pending', 'unknown']), headline: z.string(), hypothesis: z.string() })
    .nullable()
    .describe('Whether the board fits the starting frame of the guaranteed price (a hypothesis; French). No price is computed in any case.'),
  questions: z.array(question),
  limits: z.array(z.string()),
  environment: z
    .object({
      mode: z.enum(['local', 'hosted']),
      files_left_this_machine: z.boolean().describe('false: the project was read here and nothing was sent'),
      kicad: z.object({ found: z.boolean(), version: z.string().nullable(), install: z.string().nullable().describe('What to do when KiCad is missing') }),
      kicad_happy: z.object({ found: z.boolean(), note: z.string() }),
      interactive_bom: z.object({ found: z.boolean(), note: z.string() }),
    })
    .nullable()
    .describe('Local mode: the tools found on this machine. Without KiCad only the board facts are read; without kicad-happy or InteractiveHtmlBom the check goes on without them and says so.'),
  next_step: z.string(),
};

const quoteResponse = z.object({
  price: z.number().nullable().describe('Firm price entered by AtomX, null until quoted'),
  currency: z.string().nullable(),
  price_includes: z.string().nullable().describe('What the price covers, as written by AtomX'),
  delivery_date: z.string().nullable().describe('Promised delivery date (YYYY-MM-DD), null until quoted'),
  valid_until: z.string().nullable(),
  factory_region: z.string().nullable(),
  note: z.string().nullable(),
});

const statusOutput = {
  id: z.string(),
  kind: z.enum(['check', 'quote', 'order']),
  status: z.string(),
  status_meaning: z.string(),
  created_at: z.string(),
  updated_at: z.string(),
  parent_id: z.string().nullable(),
  web_url: z.string().nullable(),
  quote: quoteResponse.nullable(),
  response_target: z.string().nullable().describe('For a quote request: ISO date-time by which AtomX answers (24 business hours: Monday to Friday, Paris time, French public holidays excluded)'),
  terms: z.string().nullable().describe('For a quote request: what the firm quote commits AtomX to'),
  check: z
    .object({ bom_by_status: z.object({ bad: z.number(), warn: z.number(), ok: z.number(), none: z.number() }).nullable(), questions: z.number(), blocking_questions: z.number(), error: z.string().nullable() })
    .nullable(),
  check_result: z
    .object(checkOutput)
    .nullable()
    .describe('For a check: the full result, the same as check_manufacturability returns (BOM lines, questions, board facts, frame). Use it when check_manufacturability answered "analyzing".'),
  linked: z.array(z.object({ id: z.string(), kind: z.string(), status: z.string() })),
  history: z.array(z.object({ at: z.string(), status: z.string(), note: z.string().nullable(), actor: z.string() })),
};

// ---------- Helpers ----------

function text(obj: unknown): { type: 'text'; text: string }[] {
  return [{ type: 'text', text: JSON.stringify(obj, null, 2) }];
}

function errorResult(message: string) {
  return { isError: true, content: [{ type: 'text' as const, text: message }] };
}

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

/** The check as the agent sees it: the facts, the colours with their reasons, the questions. */
/** The tools found where the server runs (local mode). */
export interface CheckEnvironment {
  mode: 'local' | 'hosted';
  files_left_this_machine: boolean;
  kicad: { found: boolean; version: string | null; install: string | null };
  kicad_happy: { found: boolean; note: string };
  interactive_bom: { found: boolean; note: string };
}

/** What this machine has: KiCad (required for the BOM and the files), kicad-happy and InteractiveHtmlBom (optional). */
export async function localEnvironment(): Promise<CheckEnvironment> {
  const k = findKicad();
  const os = process.platform === 'darwin' ? 'macOS' : process.platform === 'win32' ? 'Windows' : 'Linux';
  return {
    mode: 'local',
    files_left_this_machine: false,
    kicad: k
      ? { found: true, version: await kicadVersion(k), install: null }
      : { found: false, version: null, install: `Install KiCad 8, 9 or 10 for ${os} from ${KICAD_DOWNLOAD_URL} (kicad-cli comes with it), or set ATOMX_KICAD_CLI to the path of kicad-cli.` },
    kicad_happy: findKicadHappy()
      ? { found: true, note: 'Pre-order checks run here (kicad-happy, MIT).' }
      : { found: false, note: 'kicad-happy (with Python 3.10+) not found: the pre-order checks and the bring-up plan are skipped. Optional: put it in ~/.atomx/vendor/kicad-happy or set ATOMX_KICAD_HAPPY_DIR.' },
    interactive_bom: k && findIbom()
      ? { found: true, note: 'Interactive BOM made here (InteractiveHtmlBom, MIT).' }
      : { found: false, note: 'InteractiveHtmlBom (with KiCad\'s Python) not found: no interactive BOM. Optional: put it in ~/.atomx/vendor/InteractiveHtmlBom or set ATOMX_IBOM_DIR.' },
  };
}

export function checkView(row: RequestRow, publicUrl?: string | null, environment: CheckEnvironment | null = null) {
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
    next_step:
      environment && !environment.kicad.found
        ? `Tell the user that KiCad is not installed where this server runs: ${environment.kicad.install} Then call check_manufacturability again.`
        : status === 'checked'
        ? `Show the user the red and orange lines and the questions${blocking ? ` (${blocking} blocking)` : ''}${a?.checks?.findings.some((f) => f.severity !== 'info') ? ', and the pre-order checks of severity error or warning (each says its source and whether it is verified, calculated or assumed)' : ''}. Then ask the user for the consent to send the files to the selected factories, under NDA, and call request_firm_quote with this check_id, the quantity, the delivery country, the answers (question id -> answer; the proposed answer when the user accepts it) and consent_files_to_factories.`
        : status === 'failed'
          ? 'The project could not be read: see error. Fix it and call check_manufacturability again.'
          : 'The analysis is still running: call order_status with this check_id in a few seconds; once its status is checked, its check_result field holds this full result.',
  };
}

// ---------- Estimate schema ----------

const estimateLine = z.object({ id: z.string(), label: z.string(), amount: z.number(), computation: z.string(), source: z.string().describe('The grid row the amount comes from') });
const factoryEstimate = z.object({
  grid_id: z.string(),
  factory: z.string(),
  region: z.string().nullable(),
  currency: z.string(),
  can_build: z.boolean().nullable(),
  cannot_build: z.array(z.string()),
  layout: z.enum(['single', 'panel']),
  layout_reason: z.string(),
  lines: z.array(estimateLine),
  total: z.number().nullable().describe('Sum of the lines; parts and VAT excluded'),
  missing: z.array(z.object({ id: z.string(), label: z.string(), reason: z.string() })).describe('Lines blank in the grid: not in the total, never guessed'),
  excludes: z.array(z.string()),
  complete: z.boolean(),
  delivery_date: z.string().nullable(),
  delivery_reason: z.string(),
  frame: z.object({ in_frame: z.boolean(), items: z.array(z.object({ id: z.string(), label: z.string(), ok: z.boolean().nullable(), detail: z.string() })), conditions: z.array(z.string()) }),
  mode: z.enum(['guaranteed', 'firm_quote_24h']).describe('guaranteed: inside the factory\'s firm frame; firm_quote_24h: estimate only, AtomX answers with a firm quote within 24 business hours'),
  mode_text: z.string(),
  valid_until: z.string().nullable(),
  grid_date: z.string(),
  grid_source: z.string(),
});

// ---------- Server ----------

export function createAtomxServer(opts: ServerOptions): McpServer {
  const { store } = opts;
  const service = opts.service ?? null;
  const hosted = opts.hosted ?? null;
  if (!service === !hosted) throw new Error('createAtomxServer: give exactly one of service (local mode) or hosted (the AtomX service).');
  const server = new McpServer({ name: 'atomx', version: VERSION, title: 'AtomX: get your circuit board made' }, { instructions: service ? `${LOCAL_INSTRUCTIONS}\n${INSTRUCTIONS}` : INSTRUCTIONS });
  // Which client calls (no personal data). Over stateless HTTP the initialize handshake is a separate request,
  // so the client name comes from the User-Agent header instead.
  const clientName = (extra?: { requestInfo?: { headers: Record<string, string | string[] | undefined> } }): string | null => {
    const client = server.server.getClientVersion();
    const ua = extra?.requestInfo?.headers['user-agent'];
    return client ? `${client.name}/${client.version}`.slice(0, 120) : typeof ua === 'string' ? ua.slice(0, 120) : null;
  };
  const begin = (tool: string, extra?: Parameters<typeof clientName>[0]): RequestSource => {
    const client = clientName(extra);
    store.logCall(tool, opts.transport, client).catch(() => undefined);
    return client ? { channel: 'mcp', client } : { channel: 'mcp' };
  };
  /** The known errors of the service, for the agent; anything else is a bug and is thrown. */
  const known = (e: unknown) => {
    if (e instanceof ServiceError || e instanceof ServiceInputError) return errorResult(e.message);
    throw e;
  };
  /** A check of this machine's store, read to the end (local mode: estimate_price on a project without check_id). */
  const runLocalCheck = async (input: CheckInput, source: RequestSource) => {
    const { done } = await startCheck(store, input, source);
    return done;
  };

  // 1. check_manufacturability
  server.registerTool(
    'check_manufacturability',
    {
      title: 'Check a board project',
      description:
        `Read a KiCad project (public GitHub repository, or a local folder over stdio) with KiCad: BOM with a colour and a reason per line (red: to specify, orange: to check, green: standard, grey: nothing to buy), questions to settle before a firm quote (each with a proposed answer), board facts, DRC and ERC with the project rules, fabrication files, pre-order checks (rail voltages, measuring points, I²C addresses and pull-ups, power-up order, with kicad-happy) and a bring-up plan. Takes a few seconds to a minute. No distributor or factory is queried and no price is given.${service ? ' Runs on this machine: the files are not sent anywhere.' : ''}`,
      inputSchema: projectInput,
      outputSchema: checkOutput,
      annotations: { readOnlyHint: false, openWorldHint: true, idempotentHint: false },
    },
    async ({ github_url, local_path }, extra) => {
      const source = begin('check_manufacturability', extra);
      if ([github_url, local_path].filter(Boolean).length !== 1) return errorResult('Give exactly one of github_url or local_path.');
      if (local_path && !opts.allowLocalPaths) return errorResult('local_path is only accepted when the server runs on your own machine (stdio). Use github_url.');
      const input: CheckInput = github_url ? { kind: 'github', url: github_url } : { kind: 'local', path: local_path! };
      const env = service ? await localEnvironment() : null;
      const { row, done } = await startCheck(store, input, source);
      const wait = opts.checkWaitMs ?? 150_000;
      const end = await Promise.race([done, new Promise<null>((r) => setTimeout(() => r(null), wait).unref())]);
      const out = checkView(end ?? (await store.get(row.id)) ?? row, opts.publicUrl, env);
      return { content: text(out), structuredContent: out };
    },
  );

  // 2. estimate_price
  server.registerTool(
    'estimate_price',
    {
      title: 'Estimate the price',
      description: `Instant price per factory, from the price grids the factories gave AtomX: each amount names its grid row, the date says how it is counted, and the board is said to be inside the factory's firm frame (guaranteed price) or not (firm quote within 24 business hours). Parts and VAT are never in the estimate. While no factory grid is connected, it returns no price and says so: AtomX never makes up a price.${service ? ' Sends AtomX only the price variables read in the board and the BOM lines (value, footprint, part number): no file.' : ''} Use request_firm_quote for a firm price and date.`,
      inputSchema: {
        ...projectInput,
        check_id: z.string().optional().describe('Id returned by check_manufacturability (recommended)'),
        quantity: z.number().int().positive().max(100000).describe('Number of boards'),
        delivery_country: z.string().length(2).optional().describe('ISO 3166-1 alpha-2 country code, e.g. FR, DE, US: for shipping, duties and the date'),
      },
      outputSchema: {
        status: z.enum(['estimated', 'estimate_unavailable']),
        price: z.number().nullable().describe('One factory only: its total (parts and VAT excluded). Several factories: null, read estimates'),
        currency: z.string().nullable(),
        estimates: z.array(factoryEstimate),
        reason: z.string(),
        firm_quote: z.string().describe('What a firm quote commits AtomX to, word for word'),
        sent_to_atomx: z.string().nullable().describe('Local mode: what left this machine for the estimate'),
        next_tool: z.literal('request_firm_quote'),
      },
      annotations: { readOnlyHint: true, openWorldHint: !!service },
    },
    async (args, extra) => {
      const source = begin('estimate_price', extra);
      const country = args.delivery_country?.toUpperCase() ?? null;
      try {
        if (service) {
          let row = args.check_id && ID_PATTERN.test(args.check_id.trim()) ? await store.get(args.check_id.trim()) : undefined;
          if (!row && (args.github_url || args.local_path)) row = await runLocalCheck(args.github_url ? { kind: 'github', url: args.github_url } : { kind: 'local', path: args.local_path! }, source);
          if (!row || row.kind !== 'check') return errorResult('Give the check_id of check_manufacturability (run on this machine), or the project (github_url or local_path).');
          if (row.status !== 'checked') return errorResult('The check is not finished: call order_status with its id, then estimate_price.');
          const a = (row.payload as unknown as CheckPayload).analysis!;
          const bom = priceBom(a.bom?.lines);
          const r = await service.estimate({ variables: priceVariables(a), bom, quantity: args.quantity, delivery_country: country }, source.client);
          const out = { ...r, sent_to_atomx: `Price variables (size, layers, parts, joints, sides, through-hole, inspection, finish) and ${bom.length} BOM line(s) (quantity, value, footprint, part number), to ${service.url}. No file.` };
          return { content: text(out), structuredContent: out };
        }
        // Hosted: the grids of this service.
        const none = { status: 'estimate_unavailable' as const, price: null, currency: null, estimates: [], reason: 'No factory price grid is connected to AtomX yet, so no instant estimate is given.', firm_quote: QUOTE_TERMS_EN, sent_to_atomx: null, next_tool: 'request_firm_quote' as const };
        if (!args.check_id) {
          const r = { ...none, reason: `${none.reason} An estimate needs the check_id of check_manufacturability.` };
          return { content: text(r), structuredContent: r };
        }
        const out = { ...(await hosted!.estimateForCheck(args.check_id.trim(), args.quantity, country)), sent_to_atomx: null };
        return { content: text(out), structuredContent: out };
      } catch (e) {
        return known(e);
      }
    },
  );

  // 3. request_firm_quote
  server.registerTool(
    'request_firm_quote',
    {
      title: 'Request a firm quote',
      description: `Ask AtomX for a firm price and delivery date for a board. Creates a quote request and returns its id; follow it with order_status. Nothing is ordered or charged. ${QUOTE_TERMS_EN} Ask the user for consent first: "${CONSENT_TEXT_EN}"${service ? ' This is the only tool that sends the project\'s files to AtomX (a local folder is zipped: KiCad files and libraries only), and only with that consent.' : ''}`,
      inputSchema: {
        check_id: z.string().optional().describe('Id returned by check_manufacturability (recommended: reuses its project and questions)'),
        github_url: projectInput.github_url,
        archive_url: z.string().url().optional().describe('Link to a .zip of the project or of its fabrication files (reviewed by hand)'),
        local_path: projectInput.local_path,
        quantity: z.number().int().positive().max(100000).describe('Number of boards'),
        assembly: z.enum(ASSEMBLY_OPTIONS).default('assembled_and_tested'),
        delivery_country: z.string().length(2).describe('Required. ISO 3166-1 alpha-2 country code, e.g. FR, DE, US. Excluded countries (sanctions) are refused and nothing is recorded; see /specs/frame.json'),
        delivery_region: z.string().max(6).optional().describe('ISO 3166-2 region code, required for Ukraine (e.g. UA-30): Crimea, Sevastopol and the occupied oblasts are excluded'),
        target_delivery_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe('Wished delivery date, YYYY-MM-DD'),
        contact_email: z.string().email().optional().describe('Where AtomX sends the quote (recommended)'),
        contact_name: z.string().trim().min(1).max(200).describe('Required. Name of the person asking (as on the quote page): screened with the company against the EU and US sanctions lists'),
        company: z.string().max(200).optional(),
        notes: z.string().max(4000).optional().describe('Constraints: parts to keep, origin requirements, test needs, budget'),
        answers: z.record(z.string(), z.string().max(1000)).optional().describe('Answers to the questions of check_manufacturability: question id -> answer'),
        consent_files_to_factories: z.boolean().describe(`Required, and true only if the user agreed: "${CONSENT_TEXT_EN}" Without it AtomX cannot ask factories for a firm price${service ? ', and no file leaves this machine' : ''}.`),
      },
      outputSchema: {
        quote_request_id: z.string(),
        status: z.enum(['received', 'to_verify']).describe('to_verify: AtomX runs a check before asking factories; a person answers within the deadline or contacts the user'),
        delivery_status: z.enum(['open', 'on_request']).describe('open: open country; on_request: firm quote within 24 business hours, no immediate guaranteed price'),
        response_target: z.string().describe('ISO date-time by which AtomX answers: 24 business hours, Monday to Friday, Paris time, French public holidays excluded'),
        terms: z.string().describe('What the firm quote commits AtomX to, word for word'),
        consent_recorded: z.string().describe('The consent text recorded with the request'),
        project: z.string(),
        web_url: z.string().nullable(),
        bringup_plan_url: z.string().nullable().describe('The bring-up plan attached to the request (Markdown, English), when the check made one'),
        files_sent: z.string().nullable().describe('Local mode: the files that left this machine for AtomX'),
        message: z.string(),
        next_tool: z.literal('order_status'),
      },
      annotations: { readOnlyHint: false, openWorldHint: !!service, idempotentHint: false },
    },
    async (args, extra) => {
      const source = begin('request_firm_quote', extra);
      if (args.local_path && !opts.allowLocalPaths) return errorResult('local_path is only accepted over stdio.');
      const fields: FirmQuoteFields = {
        check_id: args.check_id?.trim() || null,
        github_url: args.github_url ?? null,
        archive_url: args.archive_url ?? null,
        quantity: args.quantity,
        assembly: args.assembly,
        delivery_country: args.delivery_country.toUpperCase(),
        delivery_region: args.delivery_region ?? null,
        target_delivery_date: args.target_delivery_date ?? null,
        contact_email: args.contact_email ?? null,
        contact_name: args.contact_name,
        company: args.company ?? null,
        notes: args.notes ?? null,
        answers: args.answers,
        consent_files_to_factories: args.consent_files_to_factories === true,
      };
      const noConsent = `No quote request recorded${service ? ' and no file sent' : ''}: ask the user first and pass consent_files_to_factories: true only if they agree: "${CONSENT_TEXT_EN}" AtomX needs it to ask factories for a firm price. ${QUOTE_TERMS_EN}`;
      try {
        if (!service) {
          if (args.consent_files_to_factories !== true) {
            // The destination is still screened first: an excluded one deletes the files even without consent.
            await hosted!.screenDestination(fields.delivery_country, fields.delivery_region, fields.check_id ?? null, source.client ? `mcp (${source.client})` : 'mcp', fields.github_url ?? fields.archive_url ?? null);
            return errorResult(noConsent);
          }
          if (args.local_path) fields.project_label = `dossier local : ${args.local_path}`;
          const out = { ...(await hosted!.requestFirmQuote(fields, source, opts.publicUrl)), files_sent: null };
          if (args.local_path) out.project = `dossier local : ${args.local_path}`;
          return { content: text(out), structuredContent: out };
        }
        // Local mode. The destination first, here: an excluded one stops everything and nothing is sent.
        const dest = deliveryStatus(fields.delivery_country, fields.delivery_region);
        if (dest.status === 'excluded') {
          await forgetLocalCheck(store, fields.check_id && ID_PATTERN.test(fields.check_id) ? fields.check_id : null, dest.region ?? dest.country);
          return errorResult(`${dest.message_en} Nothing was sent to AtomX.`);
        }
        if (dest.status !== 'open' && dest.status !== 'on_request') return errorResult(dest.message_en);
        if (args.consent_files_to_factories !== true) return errorResult(noConsent);
        // Which project: the check of this machine (its GitHub commit, or its folder), else the arguments.
        let folder = args.local_path ?? null;
        const local = fields.check_id && ID_PATTERN.test(fields.check_id) ? await store.get(fields.check_id) : undefined;
        if (local?.kind === 'check') {
          const p = local.payload as unknown as CheckPayload;
          fields.check_id = null;
          if (p.input.kind === 'github') fields.github_url = p.source?.url ?? p.input.url;
          else if (p.input.kind === 'local') folder = p.input.path;
        }
        let project: { name: string; zip: Uint8Array } | null = null;
        let filesSent: string | null = null;
        if (folder && !fields.github_url) {
          const z = zipProject(folder);
          project = { name: z.name, zip: z.zip };
          fields.project_label = z.name.replace(/\.zip$/, '');
          filesSent = `${z.files} KiCad file(s) of the folder ${folder} (${Math.round(z.bytes / 1024)} kB, ${Math.round(z.zip.length / 1024)} kB compressed), sent to ${service.url} with the user's consent.`;
        } else if (fields.github_url) filesSent = `No file from this machine: AtomX reads the public repository ${fields.github_url}.`;
        const r = await service.quote(fields, project, source.client);
        const out = { ...r, files_sent: filesSent };
        return { content: text(out), structuredContent: out };
      } catch (e) {
        return known(e);
      }
    },
  );

  // 4. place_order
  server.registerTool(
    'place_order',
    {
      title: 'Place an order (intent)',
      description: 'Record the intent to order a quoted board. Executes nothing: no payment, no production. AtomX confirms the order with the customer (price, date, invoice) before anything starts. The shipping country is required; excluded countries (sanctions) are refused and nothing is recorded.',
      inputSchema: {
        quote_request_id: z.string().describe('Id returned by request_firm_quote'),
        quantity: z.number().int().positive().max(100000).optional().describe('Defaults to the quoted quantity'),
        purchase_order_ref: z.string().max(100).optional(),
        shipping_country: z.string().length(2).describe('Required. ISO 3166-1 alpha-2 country code of the delivery; see /specs/frame.json for open, on-request and excluded countries'),
        shipping_region: z.string().max(6).optional().describe('ISO 3166-2 region code, required for Ukraine (e.g. UA-30)'),
        contact_name: z.string().trim().min(1).max(200).describe('Required. Name of the person placing the order: screened with the company of the quote request against the EU and US sanctions lists'),
        notes: z.string().max(4000).optional(),
      },
      outputSchema: {
        order_intent_id: z.string(),
        status: z.literal('pending_atomx_confirmation'),
        executed: z.literal(false),
        charged: z.literal(false),
        quote_status: z.string(),
        quote: quoteResponse.nullable(),
        delivery_status: z.enum(['open', 'on_request']),
        message: z.string(),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: !!service, idempotentHint: false },
    },
    async (args, extra) => {
      const source = begin('place_order', extra);
      try {
        const out = { ...(service ? await service.order(args, source.client) : await hosted!.placeOrderIntent(args, source)) };
        return { content: text(out), structuredContent: out };
      } catch (e) {
        return known(e);
      }
    },
  );

  // 5. order_status
  server.registerTool(
    'order_status',
    {
      title: 'Status of a request',
      description: 'Status of a check, quote request or order intent (also those made on the AtomX quote page), with the firm quote once AtomX has entered it, and the history. For a check, check_result holds the full result (BOM lines, questions, board facts), the same as check_manufacturability returns: use it when that tool answered "queued" or "analyzing".',
      inputSchema: { id: z.string().describe('An id starting with AC-, AQ- or AO-') },
      outputSchema: statusOutput,
      annotations: { readOnlyHint: true, openWorldHint: !!service },
    },
    async ({ id }, extra) => {
      const source = begin('order_status', extra);
      const key = id.trim();
      if (!ID_PATTERN.test(key)) return errorResult(`Unknown id: ${id}`);
      try {
        const found = await store.get(key);
        // Local mode: a check made on this machine is answered here; quote requests and orders are at AtomX.
        if (!found) {
          if (!service) return errorResult(`Unknown id: ${id}`);
          const out = { ...(await service.status(key, source.client)), check_result: null };
          return { content: text(out), structuredContent: out };
        }
        const row = await settleStaleCheck(store, found);
        const out = { ...(await statusOf(store, row, opts.publicUrl)), check_result: row.kind === 'check' ? checkView(row, opts.publicUrl) : null };
        return { content: text(out), structuredContent: out };
      } catch (e) {
        if (e instanceof ServiceError && e.status === 404) return errorResult(`Unknown id: ${id}`);
        return known(e);
      }
    },
  );

  return server;
}
