// The AtomX MCP server: the four verbs of the AtomX specification, check, quote, order and track, to get a circuit
// board made. The five tools of 0.3 (check_manufacturability, estimate_price, request_firm_quote, place_order,
// order_status) stay as deprecated aliases until 0.5.0: the same handlers, registered twice.
//
// Two modes:
// - local (`npx atomx-mcp`, stdio, with `service`): check reads the project on the user's machine with the user's
//   KiCad, and its files stay there. quote, order and track call the AtomX service (ATOMX_API_URL), sending only what
//   each needs: the price variables and the BOM lines for a price; the files only for a firm request, with the user's
//   explicit consent.
// - hosted (with `hosted`): the AtomX service runs this server itself and gives it its own functions (pricing from the
//   factories' grids, quote requests, orders). That code is not part of this repository.
// Prices come only from the factories' grids; without one, no price is given.
import { rmSync } from 'node:fs';
import { McpServer, type ToolCallback } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ZodRawShapeCompat } from '@modelcontextprotocol/sdk/server/zod-compat.js';
import type { CallToolResult, ToolAnnotations } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import {
  ASSEMBLY_OPTIONS, CONSENT_TEXT_EN, RETENTION_TEXT_EN, QUOTE_TERMS_EN, KICAD_DOWNLOAD_URL,
  settleStaleCheck, startCheck, ID_PATTERN, bringupUrl, webUrl, analysisDir, checkResultOf,
  statusOf, deliveryStatus, priceBom, priceVariables, ServiceInputError,
  findKicad, kicadVersion, findKicadHappy, findIbom,
  ORDER_CONSENT_TEXT_EN, FIRM_REQUEST_STATUSES, CHECK_STATUSES,
  type CheckEnvironment, type CheckInput, type CheckPayload, type EstimateAnswer, type FirmQuoteAnswer, type FirmQuoteFields,
  type LegacyOrderAnswer, type LegacyOrderFields, type OrderAnswer, type OrderFields, type RequestRow, type RequestSource,
  type FactoryAnswerFields, type FactoryAnswerResult, MAX_FACTORY_ANSWER_CHARS,
  type SpecOrder, type Store,
} from '@atomx/check';
import { ServiceError, zipProject, type AtomxService } from './remote.ts';

export { webUrl, bringupUrl };

export const VERSION = '0.4.4';

export interface ServerOptions {
  store: Store;
  transport: 'stdio' | 'http';
  /** Local folders can be read only when the server runs on the user's own machine (stdio). */
  allowLocalPaths: boolean;
  /** Public address of the AtomX quote page, to give links to the same request (ATOMX_PUBLIC_URL). */
  publicUrl?: string | null;
  /** How long check waits for the analysis before answering "analyzing". */
  checkWaitMs?: number;
  /**
   * Local mode: the AtomX service that quote, order and track call (remote.ts).
   */
  service?: AtomxService | null;
  /** Hosted mode: the service's own functions, given by the AtomX service when it runs this server itself. */
  hosted?: HostedBackend | null;
  /**
   * Hosted mode: sandbox when the caller sent an atx_test_ key (the store is then the sandbox's, and nothing leaves),
   * live otherwise. Said in the answer of quote, order and track ("mode"). Local mode: the service's (ATOMX_API_KEY).
   */
  mode?: 'live' | 'sandbox';
  /** Hosted mode: the id of the API key the call was made with (never the key), kept with the requests it makes, so
   * that only the same key answers a factory's question on them. Null without a key. */
  keyId?: string | null;
}

/** What the AtomX service does itself when it hosts this server (closed code, not in this repository). */
export interface HostedBackend {
  /** The price of a check of the service's store, from the factories' grids; with `source` (quote), the quotes of
   * the specification are recorded and returned in `quotes`. */
  estimateForCheck(checkId: string, quantity: number, country: string | null, source?: RequestSource | null, factory?: string | null): Promise<EstimateAnswer>;
  /** Refuses an excluded destination (throws ServiceInputError) and deletes the files of the check. */
  screenDestination(country: string, region: string | null | undefined, checkId: string | null, channel: string, project: string | null): Promise<unknown>;
  requestFirmQuote(fields: FirmQuoteFields, source: RequestSource, publicUrl: string | null | undefined): Promise<FirmQuoteAnswer>;
  /** order: the order of a quote, awaiting the user's approval on its link. */
  placeOrder(fields: OrderFields, source: RequestSource, publicUrl: string | null | undefined): Promise<OrderAnswer>;
  /** The deprecated alias place_order of 0.3: the same path as order, refused on a quote without a price. */
  placeOrderIntent(args: LegacyOrderFields, source: RequestSource, publicUrl: string | null | undefined): Promise<LegacyOrderAnswer>;
  /** The order of the specification for track (its link while it waits for approval). */
  orderOf(row: RequestRow, publicUrl: string | null | undefined): Promise<SpecOrder | null>;
  /** What is due on an order before track reads it (a payment to read back, a simulated step); the row as it stands. */
  settleOrder?(row: RequestRow): Promise<RequestRow>;
  /** How many connected factories can build the board of a finished check (null: not known). check's next_step
   * points to a firm request only when one can. */
  factoriesForCheck?(row: RequestRow): Promise<number | null>;
  /** quote, answering the factory's question on a firm request: for its requester only. */
  answerFactoryQuestion(fields: FactoryAnswerFields, source: RequestSource): Promise<FactoryAnswerResult>;
  /** The factories listed with their own agreement (the registry's status "listed"): who they are. quote names them
   * beside its prices and prices none of them. */
  listedFactories?(): Promise<ListedFactory[]>;
}

/** A factory listed with its agreement, as quote names it: declared capabilities on the registry, no price. */
export interface ListedFactory {
  id: string;
  name: string;
  country: string | null;
  region: string | null;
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

const LOCAL_INSTRUCTIONS = `This server runs on the user's machine. check reads the KiCad project here, with the user's own KiCad: the files do not leave this machine. quote sends AtomX only the price variables read in the board (size, layers, parts, feeder positions, joints, sides, through-hole, inspection, finish, copper) and the BOM lines (quantity, value, footprint, part number, manufacturer, status), no file; with request_firm it also sends the project's files, only after the user's explicit consent. order and track call AtomX too. ATOMX_API_KEY chooses the mode: an atx_test_ key, the sandbox; none, or an atx_live_ key, the live service, where nothing is made or paid yet.`;

const INSTRUCTIONS = `AtomX connects electronics factories to AI agents: it checks a board, prices it from each factory's own formula, records the order the user approves, and tracks it. Nothing is made, bought or shipped yet. Parts are to come only from the manufacturer or its franchised distributors.
Four tools, the four verbs of the AtomX specification. Typical flow: check (a KiCad project on GitHub, or a local folder) -> show the BOM colours and the questions to the user -> quote with delivery_country (the price per factory at once, each a recorded quote with its id; with the user's answers and consent, quote with request_firm: true for a firm price) -> order (a quote id, the total the user saw, an idempotency key) -> give the user approval_url: they approve there, never the agent -> track.
Version ${VERSION}. No person at AtomX prices, reviews or routes a request: a price comes only from a factory's own formula, run by code, and each amount names its source; without a formula, no price. A price is guaranteed inside the frame the factory accepted in writing (held 3 days); to_confirm outside it (the factory confirms within 24 hours, otherwise the next factory is asked or the request expires); an estimate while the factory has not accepted a frame in writing, held by nobody. A firm request goes on its own to the connected factory that can build the board, most proven first; the factory's question reaches the user as written (track, factory_question), and the user's answer goes back through quote (quote_request_id and factory_question_answer): the factory then has 24 hours again. A factory's own quote link (/f/<id>) has the same call: quote with factory: "<id>" prices this factory only, with no AtomX margin. A null value is unknown, never zero. Nothing is charged: payment is not open yet, and only the user approves an order, never an agent.
Two modes; in neither is anything made or paid yet. Without a key, or with a live key (atx_live_), the live service: prices come from the factories' own formulas and are recorded there; a firm request reaches a factory only once AtomX's factory inbox is open (until then quote says factory_inbox_off and nothing leaves AtomX); only a firm quote can be ordered, and an approved order is neither charged nor sent to a factory for production. With a sandbox key (atx_test_, free: POST https://app.getatomx.com/api/v1/keys, then send it as "Authorization: Bearer atx_test_…"), the whole path runs apart from the real one: a firm request is quoted at once (the formula's price as if the factory had accepted, or a demonstration amount of the "Sandbox factory" in XTS, never a price), order and the approval link work, and track then shows the order waiting for the factory or, on a factory's own link, played to delivery by a simulated factory; nothing is sent to a factory and nothing is paid. Every answer of quote, order and track says which ("mode"). Reasons, questions and the bring-up plan are in English; each pre-order finding is given in English (title_en, reason_en) and in its original French (title, reason).
What a firm quote commits AtomX to: ${QUOTE_TERMS_EN}
Delivery countries: open (EU, UK, Switzerland, Norway, US, Canada), on request (other countries: no immediate guaranteed price) or excluded (countries and territories under EU or US sanctions: no request is recorded). The list is in /specs/frame.json on the AtomX site. Names and companies are screened against the EU and US sanctions lists; a match stops the request, with the reason.
Before quote with request_firm, ask the user for this consent and pass consent_files_to_factories: true only if they agree: "${CONSENT_TEXT_EN}"
The tools of 0.3 (check_manufacturability, estimate_price, request_firm_quote, place_order, order_status) still answer, as deprecated aliases, until 0.5.0.
${RETENTION_TEXT_EN}`;

// ---------- Schemas ----------

/** The id of a factory's quote link: the price of this factory only, on its own link (factory_link). */
const factoryInput = z.string().max(40).optional().describe("A factory's quote link id (/f/<id>): that factory only, at its own price, no AtomX margin. Omit for the network. Unknown id: unknown_factory");

const projectInput = {
  github_url: z.string().url().optional().describe('Public GitHub repository of the KiCad project, or a folder or a commit in it (…/tree/<ref>/<folder>)'),
  local_path: z.string().optional().describe('Local folder of the KiCad project (stdio only). Read in place, never modified.'),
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
      text: z.string().describe('The specification the check proposes from the value and the footprint: a proposal for the user to approve, never a fact'),
      marker: z.string().describe('"proposed specification, for you to approve" (standard specification) or "to confirm"'),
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
          title: z.string().describe('The original French text; title_en is the English one'),
          reason: z.string().describe('The original French text; reason_en is the English one'),
          title_en: z.string(),
          reason_en: z.string(),
          refs: z.array(z.string()),
        }),
      ),
      limits: z.array(z.string()),
    })
    .nullable()
    .describe('Pre-order checks on the schematic (kicad-happy and AtomX rules): rail voltages, rails without a measuring point, I²C addresses and pull-ups, power-up order, the fab release gate. Nothing has been measured on a real board.'),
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
    .describe('Whether the board fits the starting frame of the guaranteed price (a hypothesis). No price is computed in any case.'),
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
    .describe('Local mode: the tools found here. Without KiCad only the board facts are read; without kicad-happy or InteractiveHtmlBom the check says so and goes on.'),
  next_step: z.string(),
};

const quoteResponse = z.object({
  price: z.number().nullable().describe('Firm price, computed by code from the factory\'s answer; null until quoted'),
  currency: z.string().nullable().describe('ISO 4217; XTS (the code reserved for tests) for the sandbox factory\'s demonstration amount, never a price'),
  price_includes: z.string().nullable().describe('What the price covers'),
  delivery_date: z.string().nullable().describe('Promised delivery date (YYYY-MM-DD), null until quoted'),
  valid_until: z.string().nullable(),
  factory_region: z.string().nullable(),
  note: z.string().nullable(),
  sandbox: z.literal(true).optional().describe('A firm quote of the sandbox: as if the factory had accepted, held by nobody'),
});

/** A factory's question for the user, as track and quote give it. */
const factoryQuestion = z.object({
  asked_at: z.string(),
  text: z.string(),
  topics: z.array(z.string()).optional(),
  proposed_answer: z.string().nullable().optional(),
  answer: z.string().nullable(),
  answered_at: z.string().nullable(),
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
  response_target: z.string().nullable().describe('For a quote request sent to a factory: ISO date-time by which it answers (24 calendar hours)'),
  factory_question: factoryQuestion
    .nullable()
    .optional()
    .describe("For a quote request: the factory's question, as written (no factory name). Until answered, no price is firm. Show it with proposed_answer, if any; answer with quote (quote_request_id) or on web_url"),
  terms: z.string().nullable().describe('For a quote request: what the firm quote commits AtomX to'),
  check: z
    .object({ bom_by_status: z.object({ bad: z.number(), warn: z.number(), ok: z.number(), none: z.number() }).nullable(), questions: z.number(), blocking_questions: z.number(), error: z.string().nullable() })
    .nullable(),
  check_result: z
    .object({ check_id: z.string(), status: z.enum(CHECK_STATUSES) })
    .passthrough()
    .nullable()
    .describe('For a check: exactly the object check returns. Use it when check answered "analyzing".'),
  order: z
    .object({ id: z.string(), status: z.string(), approval_url: z.string().nullable(), steps: z.array(z.unknown()), promised_delivery_date: z.string().nullable() })
    .passthrough()
    .nullable()
    .optional()
    .describe('For an order: its steps, its promised date and, while it waits for the user\'s approval, approval_url; _meta.waiting_for says what it waits for (user, factory, payment, delivery)'),
  mode: z.enum(['live', 'sandbox']).describe('sandbox with an atx_test_ key: stored apart, sent to no factory'),
  linked: z.array(z.object({ id: z.string(), kind: z.string(), status: z.string() })),
  history: z.array(z.object({ at: z.string(), status: z.string(), note: z.string().nullable(), actor: z.string() })),
  steps: z
    .array(z.object({ step: z.string(), at: z.string(), reported_by: z.string(), note: z.string().nullable(), photos: z.array(z.string()), source: z.object({ kind: z.string(), at_from: z.string() }).nullable() }))
    .nullable()
    .optional()
    .describe('For an order: the steps of the build the factory reported, oldest first; source says when a step was read from its e-mail'),
  expected_delivery: z
    .object({ date: z.string(), announced_at: z.string(), source: z.object({ kind: z.string() }) })
    .nullable()
    .optional()
    .describe('For an order: the delivery date the factory last announced (the promised date does not change)'),
  delay: z
    .object({ announced_at: z.string(), date: z.string().nullable(), label: z.string(), source: z.object({ kind: z.string() }) })
    .nullable()
    .optional()
    .describe('For an order: a delay the factory announced; date null when it gave none'),
};

// ---------- Helpers ----------

function text(obj: unknown): { type: 'text'; text: string }[] {
  return [{ type: 'text', text: JSON.stringify(obj, null, 2) }];
}

function errorResult(message: string) {
  return { isError: true, content: [{ type: 'text' as const, text: message }] };
}

/** The tools found where the server runs (local mode): the shared check result (@atomx/check, check-view.ts). */
export type { CheckEnvironment };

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
      : { found: false, note: 'kicad-happy (with Python 3.10+) not found: the schematic checks and the bring-up plan are skipped (the assembly checks still run). Optional: put it in ~/.atomx/vendor/kicad-happy or set ATOMX_KICAD_HAPPY_DIR.' },
    interactive_bom: k && findIbom()
      ? { found: true, note: 'Interactive BOM made here (InteractiveHtmlBom, MIT).' }
      : { found: false, note: 'InteractiveHtmlBom (with KiCad\'s Python) not found: no interactive BOM. Optional: put it in ~/.atomx/vendor/InteractiveHtmlBom or set ATOMX_IBOM_DIR.' },
  };
}

/** The check as the agent sees it: the one shared function (checkResultOf, @atomx/check), also behind GET
 * /api/v1/checks/{id}. `factoriesForBoard`: connected factories that can build the board (null: not known here). */
export function checkView(row: RequestRow, publicUrl?: string | null, environment: CheckEnvironment | null = null, factoriesForBoard: number | null = null) {
  return checkResultOf(row, publicUrl, { environment, factoriesForBoard });
}

// ---------- Estimate schema ----------

const money = z.object({ amount: z.number(), currency: z.string() });
const suggestedChange = z.object({
  kind: z.enum(['use_stocked_part', 'quantity_break', 'single_side', 'reduce_distinct_parts', 'finish', 'panel', 'avoid_through_hole']),
  target: z.string().nullable(),
  proposal: z.string().describe('A proposal to be validated by the user, never an equivalence'),
  saves: z.object({ amount: money.nullable(), days: z.number().nullable() }).nullable(),
  evidence: z.string().nullable(),
});
/** A quote of the AtomX specification (open/specs/schemas/quote.schema.json); the main fields, the rest passed as is. */
const specQuote = z
  .object({
    id: z.string().describe('What order takes as quote_id'),
    status: z.enum(['guaranteed', 'to_confirm', 'estimate']),
    total: money.nullable().describe('The whole price. Null while a category is unknown (parts are not priced before the factory\'s firm answer): partial_total then gives the price'),
    partial_total: money
      .extend({ covers: z.array(z.string()).describe('What the amount covers'), excludes: z.array(z.string()).describe('What it leaves out, in words: blank lines of the factory\'s formula, parts, duties paid by the receiver, VAT') })
      .nullable()
      .optional()
      .describe('While total is null, the one price of this quote: the known lines, AtomX\'s margin on them on the network, shipping and duties. Same amount as estimates[].total and price. Null when total is known. Say "partial" and what it leaves out'),
    valid_until: z.string(),
    delivery_date: z.string().nullable(),
    suggested_changes: z.array(suggestedChange),
    unknown: z.array(z.object({ field: z.string(), reason: z.string() })),
    _meta: z.object({ orderable_total: money.nullable().describe('Kept for 0.4.0: total, else partial_total as { amount, currency }') }).passthrough(),
  })
  .passthrough();

const estimateLine = z.object({ id: z.string().describe('While the factory is unnamed, a category (boards, assembly with the stencil, parts, shipping, duties), rounded to three significant digits; once named, its formula\'s row; host_margin: AtomX\'s margin, network only'), label: z.string(), amount: z.number(), computation: z.string().describe('How the amount varies, e.g. "per board area", "per order": never a term or coefficient of the factory\'s formula'), source: z.string().describe('The grid row the amount comes from') });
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
  total: z.number().nullable().describe('The price the client pays, VAT excluded: the sum of the lines, AtomX\'s margin included on the network (host_margin), the parts only as the "parts" line; its quote\'s total, or partial_total while complete is false'),
  missing: z.array(z.object({ id: z.string(), label: z.string(), reason: z.string() })).describe('Lines blank in the grid: not in the total, never guessed'),
  excludes: z.array(z.string()),
  complete: z.boolean().describe('false: total is a partial price, which leaves out the missing lines and what excludes lists'),
  delivery_date: z.string().nullable(),
  delivery_reason: z.string(),
  frame: z.object({ in_frame: z.boolean(), items: z.array(z.object({ id: z.string(), label: z.string(), ok: z.boolean().nullable(), detail: z.string() })), conditions: z.array(z.string()) }),
  mode: z.enum(['guaranteed', 'to_confirm', 'estimate']).describe("guaranteed: inside the factory's written frame, every line known, control board within tolerance: holds at once; to_confirm: outside the frame, the factory answers a firm request (request_firm: true) within 24 hours; estimate: formula not checked yet (mode_text says why), an indication only"),
  mode_text: z.string(),
  valid_until: z.string().nullable(),
  grid_date: z.string(),
  grid_source: z.string(),
  control: z
    .object({
      board: z.string().nullable().describe('Null while the factory is not named'),
      quantity: z.number().nullable().describe('Null while the factory is not named'),
      currency: z.string(),
      formula_price: z.number().nullable().describe('The formula on the control board, parts and shipping excluded'),
      quoted_price: z.number().nullable().describe("The factory's real quote for it, parts and shipping excluded"),
      gap_pct: z.number().nullable().describe('(formula - quote) / quote, in %'),
      tolerance_pct: z.number().nullable().describe('The gap the factory accepted in writing; null until it has'),
      within_tolerance: z.boolean().nullable().describe('Within the tolerance the factory accepted: true (yes), false (no), null (none yet)'),
      quoted_at: z.string().describe('Date of the real quote; its month (YYYY-MM) while the factory is not named'),
      source: z.string(),
    })
    .nullable()
    .describe('The formula against the factory\'s real price on one board it quoted and the formula never saw. While the factory is not named, only within_tolerance and the month of quoted_at are given. Null: no control board yet'),
  proven_status: z.enum(['on_time_proven', 'order_proven', 'price_proven', 'connected', 'held_back']).describe('What the factory has proven, computed from the control board and its delivered orders'),
  proven: z.object({ level: z.string(), evidence: z.record(z.string(), z.unknown()), held_back_reason: z.string().nullable(), computed_at: z.string().nullable() }).passthrough().optional().describe('The proven status with what it rests on'),
  delivered: z
    .object({
      country: z.string().nullable(),
      shipping: z.object({ amount: z.number().nullable(), estimate: z.literal(true), source: z.string().nullable(), reason: z.string().nullable() }),
      duties: z.object({ mode: z.enum(['included', 'receiver_pays']), amount: z.number().nullable(), estimate: z.literal(true), tariff_code: z.string().nullable(), sources: z.array(z.string()), reason: z.string().nullable() }),
    })
    .optional()
    .describe('Shipping and duties to the delivery country, both estimates: from the factory\'s grid, duties from an official cited rate; a null amount is unknown, with its reason'),
  suggested_changes: z.array(suggestedChange).optional().describe('Changes the user may apply before a new quote (use_stocked_part, quantity_break): proposals for the user to validate, never equivalences'),
  parts_in_stock: z
    .object({ amount: z.number(), currency: z.string(), lines_priced: z.number(), lines_blocking: z.number(), blocking: z.array(z.string()) })
    .nullable()
    .optional()
    .describe('Beside the price, never in it nor in a firm quote: what the BOM lines in stock come to, and the lines that keep the parts out of the price'),
});

const partsCheck = z
  .object({
    checked_at: z.string(),
    all_in_stock: z.boolean().describe('Every part to buy in stock at one authorized distributor at least: a condition of a guaranteed price'),
    lines: z.array(z.object({ mpn: z.string().nullable(), line: z.string(), needed: z.number(), in_stock: z.boolean().nullable(), reason: z.string().nullable() })),
  })
  .nullable()
  .optional()
  .describe('The stock of each BOM line, checked live when the price is computed: yes, no or unknown only');

// ---------- Server ----------

/**
 * A tool of 0.3, kept under its old name until 0.5.0: same inputs, same answer. To keep tools/list light (the verb it
 * stands for has both), it has no output schema and a short description, `use`, instead of the verb's: the answer is
 * the same JSON, in the text and in structuredContent.
 */
function deprecated<C extends { description: string; outputSchema?: unknown }>(verb: string, config: C, use: string): Omit<C, 'outputSchema'> {
  const { outputSchema: _o, ...rest } = config;
  return { ...rest, description: `Deprecated alias of \`${verb}\`, kept until 0.5.0. ${use}` };
}

interface ToolConfig<I extends ZodRawShapeCompat, O extends ZodRawShapeCompat> {
  title: string;
  description: string;
  inputSchema: I;
  outputSchema?: O;
  annotations: ToolAnnotations;
}

/** The text of a tool's answer (its message when isError). */
function textOf(r: CallToolResult): string {
  return r.content.map((c) => (c.type === 'text' ? c.text : '')).join('\n');
}

export function createAtomxServer(opts: ServerOptions): McpServer {
  const { store } = opts;
  const service = opts.service ?? null;
  const hosted = opts.hosted ?? null;
  /** The connected factories that can build a checked board, from the service (hosted); null when not known here. */
  const factoriesFor = async (row: RequestRow): Promise<number | null> =>
    row.kind === 'check' && row.status === 'checked' && hosted?.factoriesForCheck ? hosted.factoriesForCheck(row).catch(() => null) : null;
  if (!service === !hosted) throw new Error('createAtomxServer: give exactly one of service (local mode) or hosted (the AtomX service).');
  const mode: 'live' | 'sandbox' = opts.mode ?? service?.mode ?? 'live';
  // The site's pages read the service's requests only: a sandbox request has no page (its order's link works).
  const pageUrl = hosted && mode === 'sandbox' ? null : opts.publicUrl;
  const server = new McpServer({ name: 'atomx', version: VERSION, title: 'AtomX: get your circuit board made' }, { instructions: service ? `${LOCAL_INSTRUCTIONS}\n${INSTRUCTIONS}` : INSTRUCTIONS });
  // Which client calls (no personal data). Over stateless HTTP the initialize handshake is a separate request,
  // so the client name comes from the User-Agent header instead.
  const clientName = (extra?: { requestInfo?: { headers: Record<string, string | string[] | undefined> } }): string | null => {
    const client = server.server.getClientVersion();
    const ua = extra?.requestInfo?.headers['user-agent'];
    return client ? `${client.name}/${client.version}`.slice(0, 120) : typeof ua === 'string' ? ua.slice(0, 120) : null;
  };
  /** The source of a call, logged under the name of the tool called (null: a step of a tool already logged). */
  const begin = (tool: string | null, extra?: Parameters<typeof clientName>[0]): RequestSource => {
    const client = clientName(extra);
    if (tool) store.logCall(tool, opts.transport, client).catch(() => undefined);
    const key = opts.keyId ? { key_id: opts.keyId } : {};
    return client ? { channel: 'mcp', client, ...key } : { channel: 'mcp', ...key };
  };
  /** Registers a tool; its handler is made for the name it answers to. */
  const register = <I extends ZodRawShapeCompat, O extends ZodRawShapeCompat>(name: string, config: ToolConfig<I, O>, handler: (tool: string | null) => ToolCallback<I>) =>
    server.registerTool(name, config, handler(name));
  /** The known errors of the service, for the agent; anything else is a bug and is thrown. */
  const known = (e: unknown) => {
    if (e instanceof ServiceInputError || e instanceof ServiceError) return errorResult(e.code ? `${e.message} (${e.code})` : e.message);
    throw e;
  };
  /** A check of this machine's store, read to the end (local mode: a price on a project without check_id). */
  const runLocalCheck = async (input: CheckInput, source: RequestSource) => {
    const { done } = await startCheck(store, input, source);
    return done;
  };

  // 1. check (deprecated alias: check_manufacturability)
  const checkTool = {
    title: 'check: is the board ready to order',
    description:
      `Check whether a board is ready to order. Reads a KiCad project (public GitHub repository, or a local folder over stdio) with KiCad and returns the BOM with a colour and a reason per line, the questions to settle before a firm price (each with a proposed answer), board facts, DRC and ERC with the project rules, fabrication files, pre-order checks (rail voltages, measuring points, I²C addresses and pull-ups, power-up order, with kicad-happy) and a bring-up plan. A few seconds to a minute. No distributor or factory is queried and no price is given.${service ? ' Runs on this machine: nothing is sent to AtomX.' : ' Runs on the AtomX service, on a public GitHub project.'}`,
    inputSchema: projectInput,
    outputSchema: checkOutput,
    annotations: { readOnlyHint: false, openWorldHint: true, idempotentHint: false },
  };
  const runCheck = (tool: string | null): ToolCallback<typeof checkTool.inputSchema> => async ({ github_url, local_path }, extra) => {
    const source = begin(tool, extra);
    if ([github_url, local_path].filter(Boolean).length !== 1) return errorResult('Give exactly one of github_url or local_path.');
    if (local_path && !opts.allowLocalPaths) return errorResult('local_path is only accepted when the server runs on your own machine (stdio). Use github_url.');
    const input: CheckInput = github_url ? { kind: 'github', url: github_url } : { kind: 'local', path: local_path! };
    const env = service ? await localEnvironment() : null;
    const { row, done } = await startCheck(store, input, source);
    const wait = opts.checkWaitMs ?? 150_000;
    const end = await Promise.race([done, new Promise<null>((r) => setTimeout(() => r(null), wait).unref())]);
    const last = end ?? (await store.get(row.id)) ?? row;
    const out = checkView(last, pageUrl, env, await factoriesFor(last));
    return { content: text(out), structuredContent: out };
  };
  register('check', checkTool, runCheck);
  register('check_manufacturability', deprecated('check', checkTool, 'Same inputs and answer as check: use check.'), runCheck);

  // 2. estimate_price (deprecated alias of quote: the price now)
  const estimateTool = {
    title: 'Estimate the price',
    description: `Instant price per factory, from the price formula each factory gave AtomX: each amount names its grid row and what makes it vary (never a term or coefficient of the formula), and the date says how it is counted. A factory that has not agreed in writing to be named appears as "Pilot factory" and its region. mode says how firm it is: guaranteed (frame accepted in writing by the factory and its formula checked on a control board), to_confirm (outside the frame: the factory confirms within 24 hours after a firm request) or estimate (formula not checked yet; control gives the gap on the control board). VAT is never in the estimate; the parts are only as one "parts" line, when the factory buys them. While no factory grid is connected, it returns no price and says so: AtomX never makes up a price.${service ? ' Sends AtomX only the price variables read in the board and the BOM lines (quantity, value, footprint, part number, manufacturer, status): no file.' : ''} Use quote with request_firm: true for a firm price and date.`,
    inputSchema: {
      ...projectInput,
      check_id: z.string().optional().describe('Id returned by check (recommended)'),
      quantity: z.number().int().positive().max(100000).describe('Number of boards'),
      delivery_country: z.string().length(2).optional().describe('ISO 3166-1 alpha-2 country code, e.g. FR, DE, US: for shipping, duties and the date'),
      factory: factoryInput,
    },
    outputSchema: {
      status: z.enum(['estimated', 'estimate_unavailable']),
      price: z.number().nullable().describe('One factory: its total, VAT excluded (partial when complete is false: reason says what it leaves out), as quotes[0].total or partial_total; several: null, read estimates'),
      currency: z.string().nullable(),
      estimates: z.array(factoryEstimate),
      parts_check: partsCheck,
      reason: z.string(),
      firm_quote: z.string().describe('What a firm quote commits AtomX to, word for word'),
      sent_to_atomx: z.string().nullable().describe('Local mode: what left this machine for the estimate'),
      next_tool: z.literal('quote').describe('quote again, with request_firm: true, for a firm price'),
      quotes: z.array(specQuote).optional().describe('One recorded quote per factory that can price the board (needs delivery_country): order takes its id and its _meta.orderable_total'),
      channel: z.enum(['factory_link', 'network']).optional().describe("factory_link: with factory, this factory only, its price with no AtomX margin; network: every connected factory, AtomX's margin in each quote's total"),
      factory_link: z.string().nullable().optional(),
    },
    annotations: { readOnlyHint: true, openWorldHint: !!service },
  };
  const runEstimate = (tool: string | null): ToolCallback<typeof estimateTool.inputSchema> => async (args, extra) => {
    const source = begin(tool, extra);
    const country = args.delivery_country?.toUpperCase() ?? null;
    try {
      if (service) {
        let row = args.check_id && ID_PATTERN.test(args.check_id.trim()) ? await store.get(args.check_id.trim()) : undefined;
        if (!row && (args.github_url || args.local_path)) row = await runLocalCheck(args.github_url ? { kind: 'github', url: args.github_url } : { kind: 'local', path: args.local_path! }, source);
        if (!row || row.kind !== 'check') return errorResult('Give the check_id of check (run on this machine), or the project (github_url or local_path).');
        if (row.status !== 'checked') return errorResult('The check is not finished: call track with its id, then quote.');
        const a = (row.payload as unknown as CheckPayload).analysis!;
        const bom = priceBom(a.bom?.lines);
        const r = await service.estimate({ variables: priceVariables(a), bom, quantity: args.quantity, delivery_country: country, design_checked_at: row.created_at, factory: args.factory ?? null }, source.client);
        const out = { ...r, sent_to_atomx: `Price variables (size, layers, parts, feeder positions, joints, sides, through-hole, inspection, finish, copper) and ${bom.length} BOM line(s) (quantity, value, footprint, part number, manufacturer, status), to ${service.url}. No file.` };
        return { content: text(out), structuredContent: out };
      }
      // Hosted: the grids of this service.
      const none = { status: 'estimate_unavailable' as const, price: null, currency: null, estimates: [], reason: 'No factory price grid is connected to AtomX yet, so no instant estimate is given.', firm_quote: QUOTE_TERMS_EN, sent_to_atomx: null, next_tool: 'quote' as const };
      if (!args.check_id) {
        const r = { ...none, reason: 'No estimate without the check_id of check on this server: call check with the project first, then quote with its check_id.' };
        return { content: text(r), structuredContent: r };
      }
      const out = { ...(await hosted!.estimateForCheck(args.check_id.trim(), args.quantity, country, source, args.factory ?? null)), sent_to_atomx: null };
      return { content: text(out), structuredContent: out };
    } catch (e) {
      return known(e);
    }
  };
  register('estimate_price', deprecated('quote', estimateTool, 'The price per factory now, as quote without request_firm: use quote. One quote per factory is recorded when a delivery country is given; nothing is ordered or charged.'), runEstimate);

  // 3. request_firm_quote (deprecated alias of quote with request_firm: true)
  const firmTool = {
    title: 'Request a firm quote',
    description: `Ask for a firm price and delivery date for a board. AtomX sends the request on its own to the connected factory that can build it (most proven first, then lowest formula price) and returns the request id; follow it with track. With a sandbox key (atx_test_) it is quoted at once, marked sandbox, and nothing is sent. When no connected factory can build it, the answer says so and why, and promises no date. Nothing is ordered or charged. ${QUOTE_TERMS_EN} Ask the user for consent first: "${CONSENT_TEXT_EN}"${service ? ' This is the only tool that sends the project\'s files to AtomX (a local folder is zipped: KiCad files and libraries only), and only with that consent.' : ''}`,
    inputSchema: {
      check_id: z.string().optional().describe('Id returned by check (recommended: reuses its project and questions)'),
      github_url: projectInput.github_url,
      archive_url: z.string().url().optional().describe('Link to a .zip of the project or of its fabrication files (not read by AtomX: without a KiCad reading, no factory can be sent its files)'),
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
      answers: z.record(z.string(), z.string().max(1000)).optional().describe('Answers to the questions of check: question id -> answer'),
      consent_files_to_factories: z.boolean().describe(`Required, and true only if the user agreed: "${CONSENT_TEXT_EN}" Without it AtomX cannot ask factories for a firm price${service ? ', and no file leaves this machine' : ''}.`),
      factory: factoryInput,
    },
    outputSchema: {
      quote_request_id: z.string(),
      status: z.enum(FIRM_REQUEST_STATUSES).describe('waiting_factory: a factory has it and answers by response_target (or waits for the user: track, factory_question); received: being read, sent once read; factory_inbox_off: no factory can be e-mailed yet, nothing promised; no_factory: none can build it (reason); declined: refused by the sanctions lists (reason; fix a typo and send again); quoted: the firm quote is in quote (sandbox: at once); expired, sandbox: as track may show them'),
      delivery_status: z.enum(['open', 'on_request']).describe('open: open country; on_request: firm once the factory confirms its price, no immediate guaranteed price'),
      response_target: z.string().nullable().describe('ISO date-time by which the factory asked answers: 24 calendar hours after it was asked; past it, the next factory is asked. Null when nothing is promised'),
      factory_region: z.string().nullable().describe('Region of the factory asked; its name stays with AtomX'),
      reason: z.string().nullable().describe('Why no factory is asked, or why the request is refused'),
      terms: z.string().describe('What the firm quote commits AtomX to, word for word'),
      consent_recorded: z.string().describe('The consent text recorded with the request'),
      project: z.string(),
      web_url: z.string().nullable(),
      bringup_plan_url: z.string().nullable().describe('The bring-up plan attached to the request (Markdown, English), when the check made one'),
      files_sent: z.string().nullable().describe('Local mode: the files that left this machine for AtomX'),
      quote: quoteResponse.nullable().optional().describe('The firm quote once quoted: order takes quote_request_id as quote_id and quote.price as expected_total'),
      message: z.string(),
      next_tool: z.literal('track'),
      channel: z.enum(['factory_link', 'network']).optional(),
    },
    annotations: { readOnlyHint: false, openWorldHint: !!service, idempotentHint: false },
  };
  const runFirmQuote = (tool: string | null): ToolCallback<typeof firmTool.inputSchema> => async (args, extra) => {
    const source = begin(tool, extra);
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
      factory: args.factory ?? null,
      // quote only (not the 0.3 alias): the sandbox factory's demonstration question.
      ...((args as { sandbox_factory_question?: boolean }).sandbox_factory_question === true ? { sandbox_factory_question: true } : {}),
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
        const out = { ...(await hosted!.requestFirmQuote(fields, source, pageUrl)), files_sent: null };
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
  };
  register('request_firm_quote', deprecated('quote', firmTool, 'Asks for a firm price and date, as quote with request_firm: true: use quote. Nothing is ordered or charged. Ask the user for consent first (consent_files_to_factories gives its words).'), runFirmQuote);

  // 2+3. quote: the price now (estimate_price), and with request_firm the firm request (request_firm_quote), side by side.
  const quoteTool = {
    title: 'quote: the price per factory, and a firm request',
    description: `Price a board per factory, at once, from each factory's own formula: every amount names its source; no formula, no price. Each price says how firm it is (mode: guaranteed, held 3 days; to_confirm, the factory confirms within 24 hours; estimate, held by nobody). Each part's stock is checked live at authorized distributors (parts_check); a guaranteed price needs every part in stock. With request_firm: true, contact_name, delivery_country and consent_files_to_factories: true, it also records the firm request for a connected factory that can build the board (factory_inbox_off while AtomX's factory inbox is closed: nothing leaves AtomX); when none can, firm_request says why and promises no date. Follow its quote_request_id with track. Nothing is ordered or charged.${service ? ' Sends AtomX the price variables read in the board and the BOM lines (quantity, value, footprint, part number, manufacturer, status), no file; with request_firm, the project\'s files (a local folder is zipped: KiCad files and libraries only), only with the user\'s consent.' : ''} Ask the user for consent first (consent_files_to_factories gives its words).`,
    inputSchema: {
      ...estimateTool.inputSchema,
      ...firmTool.inputSchema,
      check_id: z.string().optional().describe('Id returned by check (recommended: reuses its project and questions)'),
      delivery_country: estimateTool.inputSchema.delivery_country.describe('ISO 3166-1 alpha-2 code (FR, DE, US): shipping, duties and the date. Required with request_firm; excluded countries (sanctions) are refused, nothing recorded (/specs/frame.json)'),
      contact_name: firmTool.inputSchema.contact_name.optional().describe('Required with request_firm. Name of the person asking: screened with the company against the EU and US sanctions lists'),
      consent_files_to_factories: firmTool.inputSchema.consent_files_to_factories.optional().describe(`With request_firm, true only if the user agreed: "${CONSENT_TEXT_EN}" Without it no firm request is recorded${service ? ' and no file leaves this machine' : ''}.`),
      request_firm: z.boolean().default(false).describe('Also record the firm request for the factories (needs contact_name, delivery_country and consent_files_to_factories: true). Default false: the price now, recorded as a quote when a delivery country is given; no firm request'),
      quantity: estimateTool.inputSchema.quantity.optional(),
      sandbox_factory_question: z.boolean().optional().describe('Sandbox, with request_firm: the sandbox factory first asks a demonstration question'),
      quote_request_id: z.string().optional().describe('Answer the factory_question of this firm request (with factory_question_answer or use_proposed_answer only)'),
      factory_question_answer: z.string().optional().describe(`The user's answer, sent as written (${MAX_FACTORY_ANSWER_CHARS} characters at most)`),
      use_proposed_answer: z.boolean().optional().describe('Send factory_question.proposed_answer as it is, once the user agreed'),
    },
    outputSchema: {
      estimate: z.object(estimateTool.outputSchema).nullable().describe('The price per factory now; null when it could not be computed: see estimate_error'),
      estimate_error: z.string().nullable(),
      firm_request: z.object(firmTool.outputSchema).nullable().describe('With request_firm: the firm request recorded; follow its quote_request_id with track'),
      firm_request_error: z.string().nullable().describe('With request_firm: why no firm request was recorded'),
      factory_answer: z
        .object({ quote_request_id: z.string(), status: z.string(), factory_question: z.object({}).passthrough(), response_target: z.string().nullable(), quote: z.object({}).passthrough().nullable(), message: z.string() })
        .passthrough()
        .nullable()
        .optional()
        .describe('With quote_request_id: status waiting_factory (24 hours again) or, in the sandbox, quoted'),
      listed_factories: z
        .array(z.object({ id: z.string(), name: z.string(), country: z.string().nullable(), region: z.string().nullable() }))
        .optional()
        .describe('Factories listed with their agreement (registry: /usines): never priced by quote'),
      next_step: z.string(),
      mode: z.enum(['live', 'sandbox']).describe('live: the live service (no key, or atx_live_; nothing made or paid yet); sandbox: an atx_test_ key, nothing sent to a factory'),
    },
    annotations: { readOnlyHint: false, openWorldHint: !!service, idempotentHint: false },
  };
  const runQuote = (tool: string | null): ToolCallback<typeof quoteTool.inputSchema> => async (args, extra) => {
    const source = begin(tool, extra);
    const { request_firm, quote_request_id, factory_question_answer, use_proposed_answer, ...rest } = args;
    // Answering the factory's question on a firm request: the answer only, no price and no new request.
    if (quote_request_id !== undefined || factory_question_answer !== undefined || use_proposed_answer !== undefined) {
      const others = [...(request_firm ? ['request_firm'] : []), ...Object.entries(rest).filter(([k, v]) => v !== undefined && k !== 'assembly').map(([k]) => k)];
      if (others.length) return errorResult(`To answer the factory's question, call quote with quote_request_id and factory_question_answer (or use_proposed_answer: true) only; ${others.join(', ')} ${others.length > 1 ? 'are' : 'is'} not part of it. Nothing recorded.`);
      if (!quote_request_id) return errorResult('quote_request_id is required to answer the factory\'s question. Nothing recorded.');
      const fields: FactoryAnswerFields = { quote_request_id: quote_request_id.trim(), ...(factory_question_answer !== undefined ? { factory_question_answer } : {}), ...(use_proposed_answer !== undefined ? { use_proposed_answer } : {}) };
      try {
        const r = service ? await service.answer(fields, source.client) : await hosted!.answerFactoryQuestion(fields, source);
        const { mode: _m, ...factory_answer } = r as FactoryAnswerResult & { mode?: unknown };
        const out = { estimate: null, estimate_error: null, firm_request: null, firm_request_error: null, factory_answer, next_step: r.message, mode };
        return { content: text(out), structuredContent: out };
      } catch (e) {
        return known(e);
      }
    }
    if (rest.quantity === undefined) return errorResult('quantity is required to price a board (or give quote_request_id and factory_question_answer to answer a factory\'s question).');
    const quantity = rest.quantity;
    const firmArgs = () => ({ ...rest, quantity, delivery_country: rest.delivery_country!, contact_name: rest.contact_name!, consent_files_to_factories: rest.consent_files_to_factories === true });
    // A firm request towards an excluded destination is refused at once, before any price (its files are deleted).
    if (request_firm && rest.delivery_country && rest.contact_name && deliveryStatus(rest.delivery_country, rest.delivery_region).status === 'excluded') return runFirmQuote(null)(firmArgs(), extra);
    const est = await runEstimate(null)({ github_url: rest.github_url, local_path: rest.local_path, check_id: rest.check_id, quantity, delivery_country: rest.delivery_country, factory: rest.factory }, extra);
    let firm: CallToolResult | null = null;
    let firmError: string | null = null;
    if (request_firm) {
      const missing = [!rest.delivery_country && 'delivery_country', !rest.contact_name && 'contact_name'].filter(Boolean);
      if (missing.length) firmError = `request_firm needs ${missing.join(' and ')}. No quote request recorded${service ? ' and no file sent' : ''}.`;
      else {
        firm = await runFirmQuote(null)(firmArgs(), extra);
        if (firm.isError) firmError = textOf(firm);
      }
    }
    const estimate = est.isError ? null : (est.structuredContent ?? null);
    const estimateError = est.isError ? textOf(est) : null;
    const firmRequest = firm && !firm.isError ? (firm.structuredContent ?? null) : null;
    if (!estimate && !firmRequest) return errorResult([estimateError, firmError].filter(Boolean).join('\n'));
    const firmQuote = firmRequest?.quote as { price?: number | null; currency?: string | null } | null | undefined;
    const next_step = firmRequest
      ? firmRequest.status === 'quoted' && firmQuote?.price != null
        ? `The firm request ${String(firmRequest.quote_request_id)} is quoted: ${firmQuote.price} ${firmQuote.currency}${mode === 'sandbox' ? ' (sandbox: not a price anyone holds)' : ''}. Show it to the user and ask their explicit yes, then call order with quote_id ${String(firmRequest.quote_request_id)}, expected_total { amount: ${firmQuote.price}, currency: ${firmQuote.currency} } and a new idempotency_key.`
        : `The firm request ${String(firmRequest.quote_request_id)} is recorded. Follow it with track; once its firm quote is there, ask the user's explicit yes before order.`
      : firmError
        ? `No firm request was recorded: ${firmError} Settle it with the user, then call quote again with request_firm: true.`
        : `Show the user each factory's price and how firm it is (mode), shipping and duties as estimates, and the suggested changes (a proposal: apply one, then quote again). An estimate is held by nobody. Give one price per factory: the quote's total, or while it is null its partial_total, said to be partial with what it leaves out (excludes). To order a recorded quote (estimate.quotes[].id), ask the user's explicit yes, then call order with its id, its total (else its partial_total's amount and currency) as expected_total and a new idempotency_key: the user approves on the link it returns, never you. For a firm price and date, ask the user's consent ("${CONSENT_TEXT_EN}") and call quote again with request_firm: true, contact_name, delivery_country and consent_files_to_factories: true.`;
    // Hosted: the factories listed with their agreement, named beside the prices; a failure there never costs the price.
    const listed = (await hosted?.listedFactories?.().catch(() => [])) ?? [];
    const out = { estimate, estimate_error: estimateError, firm_request: firmRequest, firm_request_error: firmError, factory_answer: null, ...(listed.length ? { listed_factories: listed } : {}), next_step, mode };
    return { content: text(out), structuredContent: out };
  };
  register('quote', quoteTool, runQuote);

  // 4. order
  const orderTool = {
    title: 'order: order a quoted board, for the user to approve',
    description: `Order a quoted board: records the order of a quote (quotes[].id of quote, or the quote_request_id of a firm request once quoted) at the total the user saw, and returns it in awaiting_approval with approval_url. You cannot approve it: give the user approval_url, where they see the factory, the exact total and the date, and approve it themselves. Call it only after the user's explicit yes. Refused, and nothing recorded, when the total changed (total_changed: show the new total), the delivery is not the quote's (delivery_changed: quote again for that country), the quote expired (quote_expired: quote again), the consent is missing (consent_missing) or the country is excluded (country_excluded). Outside the sandbox only a firm quote can be ordered (quote_not_firm otherwise). Nothing is paid or made (executed: false, charged: false): payment is not open yet. With a sandbox key (atx_test_) any recorded quote can be ordered, to try the path; once approved, the order waits for the factory, which no sandbox order reaches, or, on a factory's own link, is played to delivery by a simulated factory. The name is screened against the EU and US sanctions lists. Before calling, ask the user to agree to the words of consent_files_to_factory, shown again on the link.`,
    inputSchema: {
      quote_id: z.string().describe('The id of a quote returned by quote (quotes[].id), or of a firm quote request once quoted'),
      expected_total: money.describe('The price the user saw: the quote\'s total, else (sandbox) its partial_total as { amount, currency }. A different amount or currency is refused with total_changed'),
      idempotency_key: z.string().min(8).max(200).describe('Chosen by you, 8 to 200 characters, one per order: a retry with the same key returns the same order'),
      contact_name: z.string().trim().min(1).max(200).describe('The person who orders: screened against the EU and US sanctions lists'),
      contact_email: z.string().email().optional(),
      company: z.string().max(200).optional(),
      shipping_country: z.string().length(2).describe('ISO 3166-1 alpha-2 code of the delivery: the quote\'s delivery_country, else refused with delivery_changed; excluded countries (sanctions) are refused and nothing is recorded'),
      shipping_region: z.string().max(6).optional().describe('ISO 3166-2 region code, required for Ukraine (e.g. UA-30)'),
      purchase_order_ref: z.string().max(100).optional(),
      consent_files_to_factory: z.boolean().describe(`True only if the user agreed: "${ORDER_CONSENT_TEXT_EN}"`),
      notes: z.string().max(4000).optional(),
    },
    outputSchema: {
      order: z
        .object({ id: z.string(), status: z.string(), approval_url: z.string().nullable(), expected_total: money, promised_delivery_date: z.string().nullable(), steps: z.array(z.unknown()) })
        .passthrough()
        .describe('The order of the AtomX specification'),
      approval_url: z.string().nullable().describe('The link the user opens to approve the order; you cannot approve it'),
      replayed: z.boolean().describe('True when this idempotency_key already had an order: it is returned, nothing new recorded'),
      sandbox: z.boolean().describe('True with an atx_test_ key: stored apart, sent to no factory'),
      executed: z.literal(false),
      charged: z.literal(false),
      message: z.string(),
      mode: z.enum(['live', 'sandbox']),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: !!service, idempotentHint: true },
  };
  const runOrder = (tool: string | null): ToolCallback<typeof orderTool.inputSchema> => async (args, extra) => {
    const source = begin(tool, extra);
    try {
      const fields: OrderFields = { ...args, shipping_country: args.shipping_country.toUpperCase() };
      const out = { ...(service ? await service.order(fields, source.client) : await hosted!.placeOrder(fields, source, opts.publicUrl)), mode };
      return { content: text(out), structuredContent: out };
    } catch (e) {
      return known(e);
    }
  };
  register('order', orderTool, runOrder);

  // 4'. place_order: the deprecated alias of 0.3, its own inputs and outputs until 0.5.0.
  const legacyOrderTool = {
    title: 'order: order a quoted board',
    description: `Order a quoted board: records the order of a quote request (the quote_request_id of quote with request_firm) once it is quoted, at its total, and returns it in awaiting_approval with approval_url, like order. A request without a price yet is refused (quote_not_firm): follow it with track, or call quote. Nothing is paid or made (executed: false, charged: false), and only the user approves an order, on approval_url, never an agent: call it only after the user's explicit yes. The name is screened against the EU and US sanctions lists; an excluded country is refused and nothing is recorded.`,
    inputSchema: {
      quote_request_id: z.string().describe('Id returned by quote with request_firm (or by request_firm_quote)'),
      quantity: z.number().int().positive().max(100000).optional().describe('Defaults to the quoted quantity'),
      purchase_order_ref: z.string().max(100).optional(),
      shipping_country: z.string().length(2).describe('Required. ISO 3166-1 alpha-2 country code of the delivery; see /specs/frame.json for open, on-request and excluded countries'),
      shipping_region: z.string().max(6).optional().describe('ISO 3166-2 region code, required for Ukraine (e.g. UA-30)'),
      contact_name: z.string().trim().min(1).max(200).describe('Required. Name of the person placing the order: screened with the company of the quote request against the EU and US sanctions lists'),
      notes: z.string().max(4000).optional(),
    },
    outputSchema: {
      order_intent_id: z.string(),
      status: z.enum(['awaiting_approval', 'refused']),
      approval_url: z.string().nullable(),
      executed: z.literal(false),
      charged: z.literal(false),
      quote_status: z.string(),
      quote: quoteResponse.nullable(),
      delivery_status: z.enum(['open', 'on_request']),
      message: z.string(),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: !!service, idempotentHint: false },
  };
  const runLegacyOrder = (tool: string | null): ToolCallback<typeof legacyOrderTool.inputSchema> => async (args, extra) => {
    const source = begin(tool, extra);
    try {
      const out = { ...(service ? await service.orderLegacy(args as LegacyOrderFields, source.client) : await hosted!.placeOrderIntent(args as LegacyOrderFields, source, opts.publicUrl)), mode };
      return { content: text(out), structuredContent: out };
    } catch (e) {
      return known(e);
    }
  };
  register('place_order', deprecated('order', legacyOrderTool, 'Orders a firm quote request once quoted (quote_request_id), like order: use order. Nothing is paid or made; only the user approves, on approval_url: call it only after their explicit yes.'), runLegacyOrder);

  // 5. track (deprecated alias: order_status)
  const trackTool = {
    title: 'track: where a request or an order is',
    description: `Where a check, a quote or an order is (also those made on the AtomX quote page): its status and what it means, the firm quote once the factory has confirmed it, the linked requests and the history. For an order, order holds its status (awaiting_approval until the user approves it on approval_url, then approved: waiting for payment, not open yet; a sandbox order reaches no real factory, and on a factory's own link a simulated one plays it to delivery), its steps and its promised date. For a check, check_result is the object check returns: use it when check answered "queued" or "analyzing". Sends only the id${service ? '; a check made on this machine is answered here' : ''}.`,
    inputSchema: { id: z.string().describe('An id starting with AC-, AQ- or AO-') },
    outputSchema: statusOutput,
    annotations: { readOnlyHint: true, openWorldHint: !!service },
  };
  const runTrack = (tool: string | null): ToolCallback<typeof trackTool.inputSchema> => async ({ id }, extra) => {
    const source = begin(tool, extra);
    const key = id.trim();
    if (!ID_PATTERN.test(key)) return errorResult(`Unknown id: ${id}`);
    // The deprecated alias order_status answers as track does (its 0.3 name of awaiting_approval, "waiting for
    // AtomX's confirmation", is not given any more: no person at AtomX confirms an order).
    const answer = <T extends object>(out: T) => ({ ...out, mode });
    try {
      const found = await store.get(key);
      // Local mode: a check made on this machine is answered here; quote requests and orders are at AtomX.
      if (!found) {
        if (!service) return errorResult(`Unknown id: ${id}`);
        const out = answer({ ...(await service.status(key, source.client)), check_result: null });
        return { content: text(out), structuredContent: out };
      }
      const settled = await settleStaleCheck(store, found);
      const row = hosted?.settleOrder ? await hosted.settleOrder(settled) : settled;
      const out = answer({ ...(await statusOf(store, row, pageUrl, hosted ? (r) => hosted.orderOf(r, opts.publicUrl) : null)), check_result: row.kind === 'check' ? checkView(row, pageUrl, null, await factoriesFor(row)) : null });
      return { content: text(out), structuredContent: out };
    } catch (e) {
      if (e instanceof ServiceError && e.status === 404) return errorResult(`Unknown id: ${id}`);
      return known(e);
    }
  };
  register('track', trackTool, runTrack);
  register('order_status', deprecated('track', trackTool, 'Same input and answer as track: use track.'), runTrack);

  return server;
}
