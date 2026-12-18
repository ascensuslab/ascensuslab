// Workflows — the UI routes' handlers (docs/WORKFLOWS.md §4 EF, 2026-10-07 — Daniel: "a workflow tab … save them and
// reuse them"; "Bulk just becomes running that specific workflow multiple times with different inputs"). The route files
// under src/app/api/workflows/** are one-line wrappers around these: a route file may export only its methods and its
// config, so the handlers (and their injectable deps) live here, in a private folder Next never routes. Every handler:
// logged in (requireUser → 401 { error: "not signed in" }), JSON in and out, a refusal = { error, errors? } with the
// status the store / the cores give (WorkflowStoreError.status, a cancel / continue refusal's own), the words from
// WORKFLOW_WORDS. The engine's words (errors, estimate texts, node titles) pass the MCP's `clean` — never a provider's,
// the LLM provider's or the GPU host's name; the user's own definitions and values are echoed as written.
//
//   GET    /api/workflows                     the library: { builtins, workflows: [], presets, count, nodes? (?nodes=1) } — with
//                                             &model=<id> / &worker=<id> the adaptive kinds' EXACT ports for it; a card =
//                                             its inputs as declared, its steps (+ literal model / worker / workflow ids),
//                                             runs + lastRunAt (readRunStats). Built-ins only: saved workflows no longer run.
//   GET    /api/workflows/[id]                builtin:<slug> · an id · a slug → { ref, …, definition, steps, order, estimate, problems }
//                                             (a system one: + the note SYSTEM_WORDS.readOnly)
//   POST   /api/workflows/[id]/run            builtin:<slug> only (any other ref → 400 SAVED_NO_RUN); the order below →
//                                             { id, status, workflow, steps, counts, estimate, woken }; CB2: an
//                                             optional `studio` (the Image Studio's Carousel page) → params.studio
//   POST   /api/workflows/run-definition      PV1 (2026-10-30): { definition, inputs?, id?, note?, characterId?, dryRun?, stamp?:
//                                             { model, provider } } → the same order on an UNSAVED definition (no id, no
//                                             slug — the MCP's run_workflow { definition } recipe), params { source:
//                                             "playground", model, provider }: the Playground's Run (a one-step workflow)
//   POST   /api/studio/swap                   CSW1 (2026-12-01, runSystemRoute): { inputs, id?, note?, characterId?, dryRun?,
//                                             studio? } → the same order on a SYSTEM workflow (no row; its recipe by slug:
//                                             Character swap), params { source: "studio", model: <the engine's id>, studio }
//                                             OC1 (2026-12-07): runSystemFor = the same path for a body the server built
//                                             (the Library's Clean outfits), + the parent's / each item's own params
//   GET    /api/workflows/runs               ?status=running,queued &limit=20 → { runs, count } (a batch once)
//                                             FQ1 (2026-10-25): ?open=1 and / or &ids=<run ids> → the Feed's queued cards in
//                                             words { runs, defs, skip } (openRuns.ts; queuedRuns.ts OpenAnswer)
//   GET    /api/workflows/runs/[id]           a live run gets the tick's look (tickRuns, this run: stuck → woken), then its RunView
//   DELETE /api/workflows/runs/[id]           cancelRun → { id, cancelled, sent, message, run }
//   POST   /api/workflows/runs/[id]/continue  continueRun (the run's task woken) → { id, status, run }
//   GET    /api/workflows/presets             ?workflow=<ref> → { presets, count }
//   POST   /api/workflows/presets             { workflow, name, values, characterId?, id? } → the preset
//   DELETE /api/workflows/presets/[id]        → { id, deleted }
//
// THE RUN'S ORDER = the former MCP run_workflow's (runCore) less the duplicate claim and the guard (a
// session is not an agent token; a double click is the optional `id`, like /api/models/run → 409): reads only — the
// preset, the workflow (resolved and validated: the run snapshots the EXPANDED definition), the character, the values
// (presetValuesFor { mode: "run" }: the preset's, the body's over them; per item for a batch) → estimateRun → dryRun
// answers here (nothing written) → the worker's check (workerReady: no TRIGGER_SECRET_KEY → 503 WORKER_NOT_READY, nothing
// written) → createRun (params { source: "studio", note, characterId, recipe }; a workflow no recipe runs → 400
// WORKFLOW_WORDS.noRecipe) → the run's task woken (wakeRun; a wake that fails is logged — the minute tick wakes a stuck
// run) → the answer: the queued run. Nothing runs in the route.
// The keys (docs/PROVIDER_KEYS.md): after the estimate, every provider the run will bill (providersOfRun over the
// EXPANDED steps) must have the user's own key — the dry run names what is missing (`missing`), a run answers 428 {
// error, code, missing } before createRun. H2's app-budget check (402) is retired with the app keys.
// The team (docs/TEAM.md): `user.id` is the ACCOUNT (requireUser answers it); the person who starts a run is the
// actor (actorOf — the session's, also when an in-process caller hands a bare { id }: the Studio's Prepare, a Trending copy
// run, a review's queue). A MEMBER's run is checked against their daily cap after the key check (memberCap — 402 { error,
// code: "member_cap" }, nothing written; a dry run is never refused), and the run's rows carry started_by = the person.
// Deps: WorkflowRouteDeps, each injectable — setWorkflowRouteDeps (scripts/workflows-routes-golden.mts drives the real
// route files with fakes) or a handler's own `given`; the defaults import the engine's modules on first use.

import { NextResponse } from "next/server";
import { withSavedLooks, type BodyLook } from "@/lib/bodyLook";
import type { SupabaseClient } from "@supabase/supabase-js";
import { clean, isProviderUrl } from "@/lib/noProvider";
// H2: pure (the LLM catalog's two JSON files) — the run's curated-models check
import {
  BUILTIN_PREFIX,
  RUN_STATUSES,
  WORKFLOW_LIMITS,
  WORKFLOW_WORDS,
  builtinSlugOf,
  isBuiltinRef,
  isLiteralWrapper,
  isTerminalRun,
  type InputSpec,
  type NodeDef,
  type NodeInput,
  type NodeRegistry,
  type NodeShape,
  type RunEstimate,
  type RunStatus,
  type RunView,
  type ValidationError,
  type ValidationResult,
  type WorkflowDefinition,
  type WorkflowPresetRow,
  type WorkflowRow,
} from "@/lib/workflows/types";
// the system library's words (SL — store.ts's light chain: types / ids / expand; they move into WORKFLOW_WORDS when Fable
// takes the SL NOTES' §Glue, and this import goes)
import { SYSTEM_WORDS } from "@/lib/workflows/store";
import { withTrashReceipt } from "@/lib/trash/receipt";
// the engine's signatures (types only — nothing of theirs is loaded until a handler needs it)
import type * as Cancel from "@/lib/workflows/cancel";
import type * as Estimate from "@/lib/workflows/estimate";
import type * as Presets from "@/lib/workflows/presets";
import type * as Store from "@/lib/workflows/store";
import type * as Tick from "@/lib/workflows/tick";
import type * as Validate from "@/lib/workflows/validate";
import type * as Worker from "@/lib/workflows/worker";
import { WORKER_NOT_READY, runMachine, wakeTaken, workerReady } from "@/lib/workflows/worker";
import type * as OpenRuns from "@/lib/workflows/openRuns";
import { OPEN_IDS_MAX } from "@/components/feed/queuedRuns";
import { PROVIDERS, gpuWorkersOfRun, noKeysText, providerOf, providersOf, providersOfRun, type ProviderId } from "@/lib/providers";
import { GPU_DEFAULT_WORKER } from "@/lib/workflows/runpodWorkerList";
import { actorOf, type TeamRole } from "@/lib/team";
import type { CapRefusal } from "@/lib/memberCap";
import { MAX_ORIGINALS, agencyFilesOf, originalsOf, studioOfUse } from "@/lib/originals";
import { seedOfRows, type SavedSeed, type SeedRow } from "@/lib/saved/rowsOfFiles";
import { timedPart, timingOf, type Timings } from "@/lib/serverTiming";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);

// ── the knobs ──────────────────────────────────────────────────────────────────────────────────────────────────
/** the run route's maxDuration (its route.ts says the same literal — Next reads it statically; the golden pins both) */
export const RUN_MAX_DURATION_S = 300;
/** GET /api/workflows/runs/[id]: a live run's look (tickRuns for this run; that route's maxDuration is 30) */
export const RUN_NUDGE_MS = 10_000;
export const RUNS_LIST_DEFAULT = 20;
export const RUNS_LIST_MAX = 100;
/** SV-seed (2026-12-14): the views answer's Server-Timing parts, in this order (ms; `bytes` = the body's size) */
export const VIEWS_TIMING_PARTS = ["gate", "runs", "steps", "saved", "tick", "view", "json", "bytes"] as const;
type ViewsTimingPart = (typeof VIEWS_TIMING_PARTS)[number];

// ── the engine, injectable ─────────────────────────────────────────────────────────────────────────────────────
/** a function of another module, loaded on first use: its answer, or a promise of it */
type Lazy<F extends (...args: never[]) => unknown> = (...args: Parameters<F>) => ReturnType<F> | Promise<Awaited<ReturnType<F>>>;
/** the session's user: `id` = the ACCOUNT (the data owner); TM1's actor fields when the session gave them (absent = an
 *  in-process caller's bare { id } — actorOf asks the session) */
export type RouteUser = { id: string; actorId?: string; role?: TeamRole; actorColumns?: boolean };

export type WorkflowRouteDeps = {
  /** the session's user (apiRoute.ts) */
  requireUser: () => Promise<RouteUser | null>;
  /** the service-role client (taken only after the session check) */
  admin: () => SupabaseClient | Promise<SupabaseClient>;
  /** nodes/index.ts `registry` */
  registry: () => NodeRegistry | Promise<NodeRegistry>;
  /** builtins.ts `BUILTINS` (keyed by slug) */
  builtins: () => Store.BuiltinDefinitions | Promise<Store.BuiltinDefinitions>;
  validateDefinition: Lazy<typeof Validate.validateDefinition>;
  estimateRun: Lazy<typeof Estimate.estimateRun>;
  /** QP1 (2026-10-21): the dry run's quote pass on the user's own key (workflows/quote.ts quoteRunEstimate — never throws;
   *  no key → the estimate as it was) */
  quoteRun: (admin: SupabaseClient, userId: string, estimate: RunEstimate, ctx: { def: WorkflowDefinition; inputs: Obj; items: Obj[] }) => Promise<RunEstimate>;
  /** CM1b (2026-12-12): the definition the estimate and its quote price — the built-in Carousel (builtin:carousel) with
   *  picked models is priced as its recipe calls them (lib/carousel/makers.ts carouselPricedDefinition); any other = `def`. Absent = `def`. */
  pricedDefinition?: (found: { id: string | null; slug: string | null; system?: true }, def: WorkflowDefinition, values: Obj) => WorkflowDefinition | Promise<WorkflowDefinition>;
  /** PK1 (2026-10-30): the providers among these the user has no usable key for (providerKeyStore.missingProviderKey) */
  missingKeys: (admin: SupabaseClient, userId: string, providers: readonly ProviderId[], opts?: { workers?: readonly string[] }) => Promise<ProviderId[]>;
  presetValuesFor: Lazy<typeof Presets.presetValuesFor>;
  getWorkflow: typeof Store.getWorkflow;
  resolveWorkflowRef: typeof Store.resolveWorkflowRef;
  loadWorkflowResolver: typeof Store.loadWorkflowResolver;
  createRun: typeof Store.createRun;
  /** OG1c: the Trending originals these agency files (`trends/…`) are, as "<item id>#<n>" (originalsServer.ts — never throws) */
  originalsOfFiles: (admin: SupabaseClient, urls: readonly string[]) => Promise<string[]>;
  getRun: typeof Store.getRun;
  listRuns: typeof Store.listRuns;
  getSteps: typeof Store.getSteps;
  listChildren: typeof Store.listChildren;
  runView: Lazy<typeof Store.runView>;
  savePreset: typeof Store.savePreset;
  getPreset: typeof Store.getPreset;
  listPresets: typeof Store.listPresets;
  deletePreset: typeof Store.deletePreset;
  tickRuns: typeof Tick.tickRuns;
  cancelRun: typeof Cancel.cancelRun;
  continueRun: typeof Cancel.continueRun;
  /** the run's task woken on Trigger.dev (worker.ts) */
  wakeRun: typeof Worker.wakeRun;
  /** whether a run can be handed to its task (worker.ts workerReady: TRIGGER_SECRET_KEY set) */
  workerReady: () => boolean;
  ownsCharacter: (admin: SupabaseClient, userId: string, id: string) => Promise<boolean>;
  /** V1: the saved looks of these characters (charactersServer.readBodyLooks) — bodyLook.ts withSavedLooks' reader */
  savedLooks: (admin: SupabaseClient, userId: string, ids: string[]) => Promise<ReadonlyMap<string, BodyLook | null>>;
  /** the library's run count + last run per workflow (readRunStats below) */
  runStats: (admin: SupabaseClient, userId: string) => Promise<RunStats>;
  /** FQ1: the Feed's open runs in words (openRuns.ts readOpenRuns — GET /api/workflows/runs?open=1 / &ids=) */
  openRuns: typeof OpenRuns.readOpenRuns;
  getRunsByIds: typeof Store.getRunsByIds;
  getStepsByRunIds: typeof Store.getStepsByRunIds;
  /** SV-seed (2026-12-14; b): the rows these runs wrote with their folders, ONE read by run id (lib/saved/rowsOfFiles.ts
   *  readSeedRows), with the server's SESSION client — row security decides, as in the browser; never the service role */
  savedSeed: (runIds: readonly string[]) => Promise<SeedRow[]>;
  /** TM1: who starts the run — the user as given when it names its actor, else the session's person when the session is
   *  this account's (apiRoute.currentActor), else the user as given (an owner) */
  actorOf: (user: RouteUser) => Promise<RouteUser>;
  /** TM1: a member's daily cap (memberCap.checkMemberCap) — null = go */
  memberCap: (admin: SupabaseClient, user: RouteUser, estUsd: number) => Promise<CapRefusal | null>;
  now: () => number;
};

const store = () => import("@/lib/workflows/store");
const tick = () => import("@/lib/workflows/tick");
const cancel = () => import("@/lib/workflows/cancel");
const validate = () => import("@/lib/workflows/validate");
const estimate = () => import("@/lib/workflows/estimate");
const presets = () => import("@/lib/workflows/presets");
const builtinsModule = (): Promise<{ BUILTINS: Store.BuiltinDefinitions }> => import("@/lib/workflows/builtins");

const DEFAULTS: WorkflowRouteDeps = {
  requireUser: async () => (await import("@/lib/apiRoute")).requireUser(),
  admin: async () => (await import("@/lib/supabase/server")).createAdminClient(),
  registry: async () => (await import("@/lib/workflows/nodes")).registry,
  builtins: async () => (await builtinsModule()).BUILTINS,
  validateDefinition: async (...a) => (await validate()).validateDefinition(...a),
  estimateRun: async (...a) => (await estimate()).estimateRun(...a),
  quoteRun: async (...a) => (await import("@/lib/workflows/quote")).quoteRunEstimate(...a),
  pricedDefinition: async (found, def, values) => {
    // a built-in resolves as "builtin:<slug>" (store.ts resolveWorkflowRef): the Carousel is builtin:carousel, never
    // a bare "carousel" (wave 4, 12-12 — the picked models were never priced; workflows-routes-golden CP)
    if (found.id || found.system || !found.slug || builtinSlugOf(found.slug) !== "carousel") return def;
    const [{ carouselPricedDefinition }, { getLlmModel }] = await Promise.all([import("@/lib/carousel/makers"), import("@/lib/workflows/llmCatalog")]);
    return carouselPricedDefinition(def, values, getLlmModel);
  },
  missingKeys: async (...a) => (await import("@/lib/providerKeyStore")).missingProviderKey(...a),
  presetValuesFor: async (...a) => (await presets()).presetValuesFor(...a),
  getWorkflow: async (...a) => (await store()).getWorkflow(...a),
  resolveWorkflowRef: async (...a) => (await store()).resolveWorkflowRef(...a),
  loadWorkflowResolver: async (...a) => (await store()).loadWorkflowResolver(...a),
  createRun: async (...a) => (await store()).createRun(...a),
  originalsOfFiles: async (...a) => (await import("@/lib/originalsServer")).originalsOfFiles(...a),
  getRun: async (...a) => (await store()).getRun(...a),
  listRuns: async (...a) => (await store()).listRuns(...a),
  getSteps: async (...a) => (await store()).getSteps(...a),
  listChildren: async (...a) => (await store()).listChildren(...a),
  runView: async (...a) => (await store()).runView(...a),
  savePreset: async (...a) => (await store()).savePreset(...a),
  getPreset: async (...a) => (await store()).getPreset(...a),
  listPresets: async (...a) => (await store()).listPresets(...a),
  deletePreset: async (...a) => (await store()).deletePreset(...a),
  tickRuns: async (...a) => (await tick()).tickRuns(...a),
  cancelRun: async (...a) => (await cancel()).cancelRun(...a),
  continueRun: async (...a) => (await cancel()).continueRun(...a),
  wakeRun: async (...a) => (await import("@/lib/workflows/worker")).wakeRun(...a),
  workerReady: () => workerReady(),
  ownsCharacter: async (...a) => (await import("@/lib/charactersServer")).ownsCharacter(...a),
  savedLooks: async (...a) => (await import("@/lib/charactersServer")).readBodyLooks(...a),
  runStats: (...a) => readRunStats(...a),
  openRuns: async (...a) => (await import("@/lib/workflows/openRuns")).readOpenRuns(...a),
  getRunsByIds: async (...a) => (await store()).getRunsByIds(...a),
  getStepsByRunIds: async (...a) => (await store()).getStepsByRunIds(...a),
  savedSeed: async (runIds) => {
    const [{ createClient }, { readSeedRows }] = await Promise.all([import("@/lib/supabase/server"), import("@/lib/saved/rowsOfFiles")]);
    return readSeedRows((await createClient()) as unknown as Parameters<typeof readSeedRows>[0], runIds);
  },
  actorOf: async (user) => {
    if (user.actorId) return user;
    const me = await (await import("@/lib/apiRoute")).currentActor();
    return me && me.id === user.id ? { id: user.id, actorId: me.actorId, role: me.role, actorColumns: me.actorColumns } : user;
  },
  memberCap: async (admin, user, estUsd) => (await import("@/lib/memberCap")).checkMemberCap(admin, user, estUsd),
  now: () => Date.now(),
};

let overrides: Partial<WorkflowRouteDeps> | null = null;
/** The golden: deps every handler takes unless the call brings its own. null = back to the real modules. */
export function setWorkflowRouteDeps(d: Partial<WorkflowRouteDeps> | null): void {
  overrides = d;
}

// ── answers ────────────────────────────────────────────────────────────────────────────────────────────────────
/** any ref but builtin:<slug> on the run route */
const SAVED_NO_RUN = "Saved workflows no longer run. Use a Studio mode or a recipe.";
const NO_STORE = { "Cache-Control": "no-store" };
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  NextResponse.json(body, { status, headers: { ...NO_STORE, ...headers } });
/** a refusal: the engine's words without any provider's name (+ the problems with their paths) */
const refuse = (status: number, error: string, more: Obj = {}, headers: Record<string, string> = {}) =>
  json({ error: clean(error), ...more }, status, headers);

/** an error thrown by the engine → its status (WorkflowStoreError's 400 / 404 / 409 …), else 500, in clean words */
const statusOf = (e: unknown): number | null => {
  const s = !!e && typeof e === "object" ? (e as { status?: unknown }).status : undefined;
  return typeof s === "number" && s >= 400 && s < 600 ? s : null;
};
function failure(e: unknown): Response {
  const status = statusOf(e) ?? 500;
  const words = clean(e instanceof Error ? e.message : String(e)) || "Something went wrong.";
  if (status >= 500) console.error(`workflows route: ${words}`);
  return json({ error: words }, status);
}

type ParamsCtx = { params: Promise<Record<string, string | string[] | undefined>> };
type Given = Partial<WorkflowRouteDeps> | undefined;
type Work = (d: WorkflowRouteDeps, user: RouteUser, admin: SupabaseClient) => Promise<Response>;

/** the session first (nothing else is touched without one), then the work; anything thrown → failure() */
async function session(given: Given, work: Work): Promise<Response> {
  const d: WorkflowRouteDeps = { ...DEFAULTS, ...(overrides ?? {}), ...(given ?? {}) };
  try {
    const user = await d.requireUser();
    if (!user) return json({ error: "not signed in" }, 401);
    return await work(d, user, await d.admin());
  } catch (e) {
    return failure(e);
  }
}

async function paramOf(ctx: ParamsCtx | undefined, key: string): Promise<string> {
  const p = ctx ? await ctx.params : {};
  const raw = p?.[key];
  const s = (Array.isArray(raw) ? raw.join("/") : (raw ?? "")).trim();
  if (!s.includes("%")) return s;
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** a JSON body: {} when empty, null when it is not an object */
async function readBody(req: Request): Promise<Obj | null> {
  const raw = await req.text().catch(() => "");
  if (!raw.trim()) return {};
  try {
    const v: unknown = JSON.parse(raw);
    return isObj(v) ? v : null;
  } catch {
    return null;
  }
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** One problem as words: { path, message } (validateDefinition), { field, message }, or a string — the engine's words
 *  without the provider's name. */
function problemText(e: unknown): string {
  if (typeof e === "string") return clean(e);
  if (isObj(e) && typeof e.message === "string") {
    const where = typeof e.path === "string" && e.path ? e.path : typeof e.field === "string" && e.field ? e.field : "";
    return clean(where ? `${where}: ${e.message}` : e.message);
  }
  return clean(JSON.stringify(e));
}
/** validateDefinition's errors as the body reads them: [{path, message}] */
function problemsView(errors: readonly unknown[]): { path: string; message: string }[] {
  return errors.map((e) =>
    isObj(e) && typeof e.message === "string"
      ? { path: typeof e.path === "string" ? e.path : typeof e.field === "string" ? e.field : "", message: clean(e.message) }
      : { path: "", message: problemText(e) },
  );
}

/** presetValuesFor's paths ("values.clip") as the body names them ("inputs.clip", "items[2].clip") */
const valueProblems = (errors: readonly ValidationError[], prefix: string) =>
  problemsView(errors).map((e) => ({ ...e, path: e.path.replace(/^values(?=\.|$)/, prefix) }));

// ── views ──────────────────────────────────────────────────────────────────────────────────────────────────────
const cleanEstimate = (e: RunEstimate): RunEstimate => ({
  ...e,
  text: clean(String(e.text ?? "")),
  steps: (e.steps ?? []).map((s) => ({ ...s, text: clean(String(s.text ?? "")) })),
});

/** a RunView with the engine's error words cleaned (titles and outputs are the user's / the steps' own) */
function cleanView(v: RunView): RunView {
  return {
    ...v,
    error: v.error ? clean(v.error) : null,
    steps: (v.steps ?? []).map((s) => ({ ...s, error: s.error ? clean(s.error) : null })),
    ...(v.children ? { children: v.children.map((c) => ({ ...c, error: c.error ? clean(c.error) : null })) } : {}),
  };
}

/** the steps in a line each; `paid` from the registry (a sub-workflow step has none) */
/** a field's literal id (a `{ $literal }` unwrapped); a reference ("$inputs.model") or anything else = null */
function literalId(v: unknown): string | null {
  const wrapped = isLiteralWrapper(v);
  const x = wrapped ? v.$literal : v;
  if (typeof x !== "string") return null;
  const t = x.trim();
  return t && t.length <= 200 && (wrapped || !t.startsWith("$")) ? t : null;
}
/** the ids a step names as literals — what the library's chips and prices read without the definition: the catalog
 *  model (`model`, the llm's too), the GPU worker (`worker`), the sub-workflow (`workflow`). As written: a catalog id is
 *  the catalog's (the Models page's lookups take it as is) */
const STEP_IDS = ["model", "worker", "workflow"] as const;

const stepsLine = (def: WorkflowDefinition, reg: NodeRegistry) =>
  def.steps.map((s) => ({
    key: s.key,
    kind: s.kind,
    ...(s.title ? { title: s.title } : {}),
    ...(reg[s.kind] ? { paid: reg[s.kind].paid === true } : {}),
    ...(s.map ? { map: s.map } : {}),
    ...(s.when !== undefined ? { when: s.when } : {}),
    ...Object.fromEntries(STEP_IDS.flatMap((k) => {
      const id = literalId((s.with ?? {})[k]);
      return id ? [[k, id]] : [];
    })),
  }));

/** `system`: a system workflow's outline (src/lib/workflows/system.ts — the Studio's Character swap, the Blueprints' reel):
 *  its recipe fills the model steps' fields when the run reaches them, so it is checked as written (no exact model
 *  ports: the outline's steps name their model and nothing else) */
type Found = { ref: string; id: string | null; slug: string | null; name: string; version: number; definition: WorkflowDefinition; row: WorkflowRow | null; system?: true };

/** an input as declared (the whole InputSpec — the Run sheet and "Run with…" read item / default / options / min / max /
 *  maxItems / roles / widget / advanced), `required` always a boolean; a built-in's words cleaned */
function inputView(i: InputSpec, builtin: boolean) {
  const out: InputSpec & { required: boolean } = { ...i, required: i.required === true };
  if (builtin) for (const k of ["label", "description", "placeholder", "note"] as const) if (typeof out[k] === "string") out[k] = clean(out[k]);
  return out;
}

/** the runs of a card (readRunStats): none known (the read failed, or it stopped short and never saw this one) → no
 *  fields — the library counts its runs list instead; an incomplete count → runs null */
function runFields(ref: string, stats: RunStats | null): { runs?: number | null; lastRunAt?: string | null } {
  if (!stats) return {};
  const s = stats.byRef.get(ref);
  if (s) return { runs: stats.complete ? s.runs : null, lastRunAt: s.lastRunAt };
  return stats.complete ? { runs: 0, lastRunAt: null } : {};
}

/** a library card: the workflow without its steps' fields (GET /api/workflows/[id] has the definition). `createdBy`:
 *  the row's (user · agent), "system" for a built-in. The agent token that wrote one is not known — the workflows table
 *  keeps no token (EF NOTES §Glue: a schema delta) */
function card(f: Found, reg: NodeRegistry, stats: RunStats | null = null) {
  const def = f.definition;
  const builtin = f.id === null;
  return {
    ref: f.ref,
    id: f.id,
    slug: f.slug,
    name: builtin ? clean(def.name) : f.name,
    description: def.description ? (builtin ? clean(def.description) : def.description) : null,
    version: f.version,
    readOnly: builtin,
    createdBy: f.row ? f.row.created_by : ("system" as const),
    ...(f.row ? { createdAt: f.row.created_at, updatedAt: f.row.updated_at } : {}),
    ...runFields(f.ref, stats),
    inputs: def.inputs.map((i) => inputView(i, builtin)),
    steps: stepsLine(def, reg),
    outputs: def.outputs.map((o) => ({ key: o.key, ...(o.type ? { type: o.type } : {}), ...(o.label ? { label: o.label } : {}) })),
  };
}

/** one field as ?nodes=1 lists it: the FieldSpec + widget, the words cleaned, a default that links the provider dropped */
function portView(f: NodeInput) {
  const { default: d, ...rest } = f;
  const keepDefault = d !== undefined && !(typeof d === "string" && isProviderUrl(d));
  return {
    ...rest,
    ...(keepDefault ? { default: typeof d === "string" ? clean(d) : d } : {}),
    label: clean(f.label ?? ""),
    description: clean(f.description ?? ""),
    ...(f.options ? { options: f.options.map((o) => ({ value: o.value, label: clean(String(o.label ?? o.value)) })) } : {}),
  };
}

/** one step kind as ?nodes=1 lists it: its fields (FieldSpec + widget, the hidden ones left out) and outputs — the
 *  adaptive kinds (slice AD: llm, model, gpu) flagged, their ports here the kind's base */
function nodeShape(n: NodeDef) {
  return {
    kind: n.kind,
    title: clean(n.title),
    ...(n.description ? { description: clean(n.description) } : {}),
    paid: n.paid === true,
    timeoutS: n.timeoutS,
    maxTimeoutS: n.maxTimeoutS,
    inputs: n.inputs.filter((f) => !f.hidden).map(portView),
    outputs: n.outputs.map((o) => ({ key: o.key, type: o.type, ...(o.description ? { description: clean(o.description) } : {}) })),
    ...(n.shape ? { adaptive: true, ports: adaptiveSentence(n) } : {}),
  };
}

/** the listing's selector parameters (slice AD) */
export const NODE_SELECTORS = ["model", "worker"] as const;
const selectorOf = (n: NodeDef): string => (n.shapeBy ?? []).find((k) => (NODE_SELECTORS as readonly string[]).includes(k)) ?? "model";
const adaptiveSentence = (n: NodeDef): string => {
  // a script's ports are its own declaration (`ports`), not a model's (S1, 2026-10-07 — Fable glue)
  if (!(n.shapeBy ?? []).some((k) => (NODE_SELECTORS as readonly string[]).includes(k))) {
    return `Its ports are the ones its \`${n.shapeBy?.[0] ?? "ports"}\` field declares — these are the kind's base.`;
  }
  const k = selectorOf(n);
  return `Its ports depend on the ${k} — these are the kind's base. Pass ${k}=<id> (GET /api/workflows?nodes=1&${k}=<id>) for its exact ports.`;
};

/** an adaptive kind's EXACT ports for a model / worker (slice AD) — what the canvas redraws after a pick */
function shapedNode(n: NodeDef, shape: NodeShape) {
  return {
    kind: n.kind,
    title: clean(n.title),
    ...(n.description ? { description: clean(n.description) } : {}),
    paid: n.paid === true,
    timeoutS: n.timeoutS,
    maxTimeoutS: n.maxTimeoutS,
    adaptive: true,
    // PV1: the provider is data (its id — never cleaned: the scrub would empty "atlas")
    model: shape.model
      ? { id: clean(shape.model.id), name: clean(shape.model.name), ...(shape.model.vendor ? { vendor: clean(shape.model.vendor) } : {}), ...(shape.model.provider ? { provider: shape.model.provider } : {}) }
      : null,
    inputs: shape.inputs.filter((f) => !f.hidden).map(portView),
    outputs: shape.outputs.map((o) => ({ key: o.key, type: o.type, ...(o.description ? { description: clean(o.description) } : {}) })),
    ...(shape.problems?.length ? { problems: shape.problems.map((p) => clean(p)) } : {}),
    ...(shape.note ? { note: clean(shape.note) } : {}),
  };
}

/** ?nodes=1: every kind's base; + &model= / &worker=: the adaptive kinds that take it, shaped (problems where the id is
 *  not one of a kind's — those listed last) */
export async function nodesListing(registry: NodeRegistry, sel: Partial<Record<(typeof NODE_SELECTORS)[number], string>> = {}) {
  const given = NODE_SELECTORS.flatMap((k) => (sel[k] ? [[k, sel[k]!] as const] : []));
  if (!given.length) return Object.values(registry).map(nodeShape);
  const out: Obj[] = [];
  for (const n of Object.values(registry)) {
    if (!n.shape) continue;
    const hit = given.filter(([k]) => (n.shapeBy ?? []).includes(k));
    if (!hit.length) continue;
    try {
      out.push(shapedNode(n, await n.shape(Object.fromEntries(hit))));
    } catch (e) {
      out.push({ kind: n.kind, title: clean(n.title), paid: n.paid === true, adaptive: true, model: null, inputs: [], outputs: [], problems: [clean(e instanceof Error ? e.message : String(e))] });
    }
  }
  return [...out.filter((x) => !x.problems), ...out.filter((x) => x.problems)];
}

function presetView(p: WorkflowPresetRow) {
  return {
    id: p.id,
    name: p.name,
    /** the workflow's ref: a saved one's id, or builtin:<slug> */
    workflow: p.workflow_id ?? p.workflow_slug,
    workflowId: p.workflow_id,
    workflowSlug: p.workflow_slug,
    values: p.values ?? {},
    characterId: p.character_id,
    createdAt: p.created_at,
    updatedAt: p.updated_at,
  };
}

function runSummaryView(r: Store.WorkflowRunSummary) {
  const p = isObj(r.params) ? r.params : {};
  return {
    id: r.id,
    status: r.status,
    workflow: { ref: r.workflow_id ?? r.workflow_slug, id: r.workflow_id, slug: r.workflow_slug, name: r.name ?? "", version: r.workflow_version },
    itemCount: r.itemCount ?? null,
    presetId: r.preset_id,
    counts: r.counts,
    cost: r.cost,
    error: r.error ? clean(r.error) : null,
    note: typeof p.note === "string" ? p.note : null,
    source: typeof p.source === "string" ? p.source : null,
    characterId: typeof p.characterId === "string" ? p.characterId : null,
    stopAfter: r.stop_after,
    createdAt: r.created_at,
    startedAt: r.started_at,
    finishedAt: r.finished_at,
    updatedAt: r.updated_at,
  };
}

// ── shared reads ───────────────────────────────────────────────────────────────────────────────────────────────
/** builtin:<slug> → the built-in (id null); else one of the user's live workflows by id or slug */
async function findWorkflow(d: WorkflowRouteDeps, admin: SupabaseClient, userId: string, ref: string): Promise<Found | null> {
  if (!ref) return null;
  if (isBuiltinRef(ref)) {
    const r = await d.resolveWorkflowRef(admin, userId, ref, await d.builtins());
    return r ? { ...r, ref: r.slug ?? ref, row: null } : null;
  }
  const row = await d.getWorkflow(admin, userId, ref);
  return row ? { ref: row.id, id: row.id, slug: row.slug, name: row.name, version: row.version, definition: row.definition, row } : null;
}

/** validateDefinition with every sub-workflow the definition names read ahead (the validator's resolver is sync).
 *  `shaped` false = the static check (a system workflow's outline — Found.system) */
async function checkDefinition(
  d: WorkflowRouteDeps,
  admin: SupabaseClient,
  userId: string,
  def: unknown,
  registry: NodeRegistry,
  builtins: Store.BuiltinDefinitions,
  shaped = true,
): Promise<ValidationResult> {
  const steps = isObj(def) && Array.isArray(def.steps) ? def.steps.filter(isObj) : [];
  const resolveWorkflow = steps.length
    ? await d.loadWorkflowResolver(admin, userId, { steps } as unknown as Pick<WorkflowDefinition, "steps">, builtins)
    : () => null;
  // resolveShapes (slice AD): an adaptive step is checked against its model's / worker's exact ports
  return shaped ? d.validateDefinition(def, registry, { resolveWorkflow, userId, resolveShapes: true }) : d.validateDefinition(def, registry, { resolveWorkflow, userId });
}

/** a problem's place in words: steps[6].with.prompt → "Seedream 5.5 Edit (prompt)" (the step's title, else its key) */
export function problemWhere(def: WorkflowDefinition, path: string): string {
  const m = /^steps\[(\d+)\](?:\.with)?\.?(.*)$/.exec(path);
  const step = m ? def.steps[Number(m[1])] : undefined;
  if (!m || !step) return path;
  const name = step.title || step.key;
  return m[2] ? `${name} (${m[2]})` : name;
}

async function readViewOfRow(d: WorkflowRouteDeps, admin: SupabaseClient, run: NonNullable<Awaited<ReturnType<WorkflowRouteDeps["getRun"]>>>): Promise<RunView> {
  const [steps, children] = await Promise.all([d.getSteps(admin, run.id), run.items ? d.listChildren(admin, run.id) : Promise.resolve(undefined)]);
  return cleanView(await d.runView(run, steps, children));
}

async function readView(d: WorkflowRouteDeps, admin: SupabaseClient, userId: string, id: string): Promise<RunView | null> {
  const run = await d.getRun(admin, userId, id);
  if (!run) return null;
  return readViewOfRow(d, admin, run);
}

/** the run count and the last run per workflow ref (a saved workflow's id, builtin:<slug>) — batches once (parents only),
 *  a definition run as is (no ref) not counted; `complete` false = the read stopped at maxRows (the counts are a floor) */
export type RunStats = { byRef: Map<string, { runs: number; lastRunAt: string }>; complete: boolean };
export const RUN_STATS_PAGE = 1_000;
export const RUN_STATS_MAX_ROWS = 20_000;

/** The user's top-level runs, newest first, three narrow columns a page at a time (workflow_runs_user_idx: user_id,
 *  created_at desc) → RunStats. The store has no aggregate and PostgREST's are off; at 20 000 runs it stops. */
export async function readRunStats(
  admin: SupabaseClient,
  userId: string,
  opts: { pageSize?: number; maxRows?: number } = {},
): Promise<RunStats> {
  const page = Math.max(1, opts.pageSize ?? RUN_STATS_PAGE);
  const max = Math.max(1, opts.maxRows ?? RUN_STATS_MAX_ROWS);
  const byRef = new Map<string, { runs: number; lastRunAt: string }>();
  for (let from = 0; from < max; from += page) {
    const want = Math.min(page, max - from);
    const { data, error } = await admin
      .from("workflow_runs")
      .select("workflow_id, workflow_slug, created_at")
      .eq("user_id", userId)
      .is("parent_run_id", null)
      .order("created_at", { ascending: false })
      .range(from, from + want - 1);
    if (error) throw new Error(`workflow runs read: ${error.message}`);
    const rows = (data ?? []) as { workflow_id: string | null; workflow_slug: string | null; created_at: string }[];
    for (const r of rows) {
      const ref = r.workflow_id ?? r.workflow_slug;
      if (!ref) continue;
      const s = byRef.get(ref);
      if (s) s.runs++;
      else byRef.set(ref, { runs: 1, lastRunAt: r.created_at });
    }
    if (rows.length < want) return { byRef, complete: true };
  }
  return { byRef, complete: false };
}

const NO_RUN = "No run with that id.";
const noPreset = (id: string) => `No preset "${id}".`;
const NO_CHARACTER = "No character with that id in your account.";

// ── /api/workflows ─────────────────────────────────────────────────────────────────────────────────────────────
/** GET: the built-ins and the user's presets (+ every step kind with ?nodes=1). Saved workflows no longer run, so the
 *  listing has none (`workflows` stays, empty, for the readers that expect it). */
export function listLibrary(req: Request, given?: Given): Promise<Response> {
  return session(given, async (d, user, admin) => {
    const sp = new URL(req.url).searchParams;
    const withNodes = ["1", "true", "yes"].includes((sp.get("nodes") ?? "").toLowerCase());
    const selectors = Object.fromEntries(
      NODE_SELECTORS.flatMap((k) => {
        const v = (sp.get(k) ?? "").trim();
        return v ? [[k, v.slice(0, 200)]] : [];
      }),
    ) as Partial<Record<(typeof NODE_SELECTORS)[number], string>>;
    const [b, registry, presetRows, stats] = await Promise.all([
      d.builtins(),
      d.registry(),
      d.listPresets(admin, user.id),
      // a convenience: without it the cards carry no runs / lastRunAt and the library counts its runs list
      d.runStats(admin, user.id).catch((e: unknown) => {
        console.error(`workflows library: the run stats read failed: ${clean(e instanceof Error ? e.message : String(e))}`);
        return null;
      }),
    ]);
    const builtins = Object.entries(b).map(([slug, def]) =>
      card({ ref: `${BUILTIN_PREFIX}${slug}`, id: null, slug: `${BUILTIN_PREFIX}${slug}`, name: def.name, version: def.version, definition: def, row: null }, registry, stats),
    );
    const presetList = presetRows.map(presetView);
    return json({
      builtins,
      workflows: [],
      presets: presetList,
      count: { builtins: builtins.length, hiddenBuiltins: 0, workflows: 0, presets: presetList.length },
      ...(withNodes ? { nodes: await nodesListing(registry, selectors) } : {}),
    });
  });
}

// ── /api/workflows/[id] ────────────────────────────────────────────────────────────────────────────────────────
/** GET: one workflow — the definition as stored, its steps, and (when it validates) the order + the estimate with the
 *  defaults; a stored definition that no longer validates answers its problems instead */
export function getWorkflowRoute(_req: Request, ctx?: ParamsCtx, given?: Given): Promise<Response> {
  return session(given, async (d, user, admin) => {
    const ref = await paramOf(ctx, "id");
    const found = await findWorkflow(d, admin, user.id, ref);
    if (!found) return refuse(404, WORKFLOW_WORDS.noSuchWorkflow(ref));
    const [registry, builtins] = await Promise.all([d.registry(), d.builtins()]);
    let order: string[] | null = null;
    let estimateOut: RunEstimate | null = null;
    let problems: { path: string; message: string }[] | null = null;
    try {
      const v = await checkDefinition(d, admin, user.id, found.definition, registry, builtins);
      if (v.ok) {
        order = v.order;
        const defaults = await d.presetValuesFor(v.definition, {});
        estimateOut = cleanEstimate(await d.estimateRun(v.definition, defaults.ok ? defaults.values : {}, [], registry));
      } else problems = problemsView(v.errors);
    } catch (e) {
      // the price is a convenience: the definition still answers
      console.error(`workflows route: ${found.ref} did not validate: ${clean(e instanceof Error ? e.message : String(e))}`);
    }
    const readOnly = found.id === null;
    return json({
      ref: found.ref,
      id: found.id,
      slug: found.slug,
      name: found.name,
      version: found.version,
      readOnly,
      ...(found.row ? { createdBy: found.row.created_by, createdAt: found.row.created_at, updatedAt: found.row.updated_at } : {}),
      definition: found.definition,
      steps: stepsLine(found.definition, registry),
      order,
      estimate: estimateOut,
      problems,
      ...(readOnly ? { note: SYSTEM_WORDS.readOnly } : {}),
    });
  });
}

// ── /api/workflows/[id]/run ────────────────────────────────────────────────────────────────────────────────────
const RUN_SHAPE = "Send the run as { inputs?, items?, concurrency?, presetId?, characterId?, note?, stopAfter?, dryRun?, id? }.";

/** what a run row's params say about who started it (RunParamsMeta): the run route's "studio"; PV1 (2026-10-30) — an
 *  unsaved definition from the Playground: "playground" + the model it stands for and the provider that serves it (the
 *  Playground's LLM strip reads its runs by them; History and a run's details name the provider) */
export type RunStartMeta = {
  source: string; model?: string; provider?: ProviderId; blueprint?: Record<string, unknown>; studio?: Record<string, unknown>; batch?: Record<string, unknown>;
  /** RD2a (server callers only — never read from a body): more of the run's params (the parent's, which every child
   *  starts from), and per item its OWN params over them (a child's Studio stamp, its character, its autoClean) */
  extraParams?: Record<string, unknown>;
  itemParams?: (Record<string, unknown> | null)[];
  /** OC2b (server callers only): what the member's daily cap counts for this run, from its (quoted) estimate — absent =
   *  the estimate's usd. The Library's « Clean outfits » counts each photo's worst case (wardrobeCleanBatch.ts cleanCapOf). */
  capUsdOf?: (estimate: RunEstimate) => number;
  /** AG1 (2026-12-16, server callers only — the connector's run tool, src/lib/mcp/appRun.ts): the caller's own gate on
   *  the (quoted) estimate, asked once every other check passed and right before the run's row is written — its `params`
   *  go on the run (the token's guard stamp, `via`, so the row covers the claim and each paid step claims under the
   *  token); `refuse` answers in words with `status` (402 when absent) and nothing is written. Absent = no gate. */
  gate?: (estimate: RunEstimate) => Promise<{ params?: Record<string, unknown> } | { refuse: string; status?: number }>;
};
/** BP9: a Blueprints try's step context, kept on the run (params.blueprint) — an object of at most this many characters;
 *  ST1: a Studio try's page (params.studio) likewise */
const BLUEPRINT_MAX = 24_000;

/** POST: run a built-in workflow (THE ORDER — the header); any other ref → 400 SAVED_NO_RUN */
export function runWorkflowRoute(req: Request, ctx?: ParamsCtx, given?: Given): Promise<Response> {
  return session(given, async (d, user, admin) => {
    const ref = await paramOf(ctx, "id");
    if (!isBuiltinRef(ref)) return refuse(400, SAVED_NO_RUN);
    const body = await readBody(req);
    if (!body) return refuse(400, RUN_SHAPE);
    // CB2 (2026-12-01): the Image Studio's Carousel engine sends its page (`studio`, as run-definition and the swap route
    // take it): kept on the run as params.studio, so the run is a try of the Studio. Without it, as before.
    const stCtx = body.studio;
    if (stCtx !== undefined && stCtx !== null && (!isObj(stCtx) || JSON.stringify(stCtx).length > BLUEPRINT_MAX)) {
      return refuse(400, `studio is the Studio page as it was set: an object of at most ${BLUEPRINT_MAX} characters. Nothing was run.`);
    }
    const meta: RunStartMeta = { source: "studio", ...(isObj(stCtx) ? { studio: stCtx } : {}) };
    return startRun(d, user, admin, { body, ref, find: () => findWorkflow(d, admin, user.id, ref), meta });
  });
}

// ── /api/workflows/run-definition (PV1) ────────────────────────────────────────────────────────────────────────────
const DEF_SHAPE = "Send { definition, inputs?, id?, note?, characterId?, dryRun?, stamp?, blueprint?, studio? } — the workflow's JSON and its values.";
const STAMP_SHAPE = "stamp is { model, provider? } — the model the run stands for (≤ 200 characters) and who serves it (atlas, openrouter or runpod).";

/** the body's `stamp` → { model?, provider? }; absent = {}; a bad one = null (the 400) */
function readStamp(v: unknown): { model?: string; provider?: ProviderId } | null {
  if (v === undefined || v === null) return {};
  if (!isObj(v)) return null;
  const model = typeof v.model === "string" ? v.model.trim() : v.model === undefined || v.model === null ? "" : null;
  if (model === null || model.length > 200) return null;
  const provider = v.provider === undefined || v.provider === null ? undefined : providerOf(v.provider);
  if (provider === null) return null;
  return { ...(model ? { model } : {}), ...(provider ? { provider } : {}) };
}

/** POST /api/workflows/run-definition (PV1, 2026-10-30 — Daniel: "everything needs to be reproducible with workflows"):
 *  an UNSAVED definition run as is — the Playground's Run (a one-step workflow: src/lib/workflows/oneStep.ts) — through
 *  THE ORDER of the run route (startRun; the MCP's run_workflow { definition } recipe: no id, no slug), params { source:
 *  "playground", model, provider } (the stamp; a provider not given = the one the steps bill, when they bill one). A
 *  preset is refused (it runs its own workflow). Named so no user slug can shadow it (RESERVED_SLUGS). */
export function runDefinitionRoute(req: Request, given?: Given): Promise<Response> {
  return session(given, async (d, user, admin) => definitionRun(d, user, admin, await readBody(req)));
}

/** RD2a (2026-12-07): a run-definition body BUILT BY THE SERVER (the Library's "Clean outfits" — one Studio try per raw
 *  photo, as items of one batch) through the very same order as runDefinitionRoute, with `extra` = the parent's extra
 *  params and each item's own params (RunStartMeta.extraParams / itemParams — never taken from a request body). */
export function runDefinitionFor(body: Obj, extra: Pick<RunStartMeta, "extraParams" | "itemParams" | "gate">, given?: Given): Promise<Response> {
  return session(given, async (d, user, admin) => definitionRun(d, user, admin, body, extra));
}

async function definitionRun(d: WorkflowRouteDeps, user: RouteUser, admin: SupabaseClient, body: Obj | null, extra?: Pick<RunStartMeta, "extraParams" | "itemParams" | "gate">): Promise<Response> {
  if (!body || !isObj(body.definition)) return refuse(400, DEF_SHAPE);
  if (body.presetId !== undefined && body.presetId !== null) return refuse(400, "A preset runs its own workflow — send the definition's values as inputs. Nothing was run.");
  const stamp = readStamp(body.stamp);
  if (!stamp) return refuse(400, STAMP_SHAPE);
  const raw = body.definition;
  const steps = Array.isArray(raw.steps) ? raw.steps.filter(isObj).map((s) => ({ kind: String(s.kind ?? "") })) : [];
  const billed = providersOf(steps);
  const provider = stamp.provider ?? (billed.length === 1 ? billed[0] : undefined);
  const found: Found = {
    ref: "",
    id: null,
    slug: null,
    name: typeof raw.name === "string" ? raw.name : "",
    version: typeof raw.version === "number" ? raw.version : 1,
    definition: raw as unknown as WorkflowDefinition,
    row: null,
  };
  const bpCtx = body.blueprint;
  if (bpCtx !== undefined && bpCtx !== null && (!isObj(bpCtx) || JSON.stringify(bpCtx).length > BLUEPRINT_MAX)) {
    return refuse(400, `blueprint is the step's context: an object of at most ${BLUEPRINT_MAX} characters. Nothing was run.`);
  }
  const stCtx = body.studio;
  if (stCtx !== undefined && stCtx !== null && (!isObj(stCtx) || JSON.stringify(stCtx).length > BLUEPRINT_MAX || isObj(bpCtx))) {
    return refuse(400, `studio is the Studio page as it was set: an object of at most ${BLUEPRINT_MAX} characters, not with blueprint. Nothing was run.`);
  }
  // BP9: a Blueprints try says so (params.source "blueprint" + its step context): it opens again in Blueprints; ST1: a
  // Studio try likewise (params.source "studio" + the page): it opens again in the Studio. The Playground's tries leave
  // both out.
  const meta: RunStartMeta = {
    source: isObj(bpCtx) ? "blueprint" : isObj(stCtx) ? "studio" : "playground",
    ...(stamp.model ? { model: stamp.model } : {}),
    ...(provider ? { provider } : {}),
    ...(isObj(bpCtx) ? { blueprint: bpCtx } : {}),
    ...(isObj(stCtx) ? { studio: stCtx } : {}),
    ...(extra?.extraParams ? { extraParams: extra.extraParams } : {}),
    ...(extra?.itemParams ? { itemParams: extra.itemParams } : {}),
    ...(extra?.gate ? { gate: extra.gate } : {}),
  };
  return startRun(d, user, admin, { body, ref: "", find: async () => found, meta });
}

/** POST a SYSTEM workflow (an outline written as code — src/lib/workflows/system.ts; CSW1: the Studio's Character swap)
 *  through THE ORDER: { inputs, id?, note?, characterId?, dryRun?, studio? } → as run-definition, the workflow { id: null,
 *  slug } (its recipe by slug), params { source: "studio", model: <the engine's id>, studio } with a Studio page, else
 *  "playground". The route that calls it names the workflow; nothing in the body can. */
type SystemWorkflowRef = { slug: string; name: string; version: number; definition: WorkflowDefinition };
export function runSystemRoute(req: Request, workflow: SystemWorkflowRef, engine: string, given?: Given): Promise<Response> {
  return session(given, async (d, user, admin) => {
    const body = await readBody(req);
    if (!body) return refuse(400, `Send { inputs, id?, note?, characterId?, dryRun?, studio? } — the ${workflow.name} values.`);
    return systemRun(d, user, admin, workflow, engine, body);
  });
}

/** OC1 (2026-12-07): a SYSTEM workflow's body BUILT BY THE SERVER (the Library's "Clean outfits" — one Clean outfit run per
 *  raw photo, as items of one batch) through runSystemRoute's very path, with `extra` = the parent's extra params and
 *  each item's own params, as runDefinitionFor takes them (never from a request body). */
export function runSystemFor(workflow: SystemWorkflowRef, engine: string, body: Obj, extra: Pick<RunStartMeta, "extraParams" | "itemParams" | "capUsdOf" | "gate">, given?: Given): Promise<Response> {
  return session(given, async (d, user, admin) => systemRun(d, user, admin, workflow, engine, body, extra));
}

async function systemRun(d: WorkflowRouteDeps, user: RouteUser, admin: SupabaseClient, workflow: SystemWorkflowRef, engine: string, body: Obj, extra?: Pick<RunStartMeta, "extraParams" | "itemParams" | "capUsdOf" | "gate">): Promise<Response> {
  if (body.definition !== undefined || body.presetId !== undefined) return refuse(400, `${workflow.name} runs its own workflow: send its values as inputs. Nothing was run.`);
  const stCtx = body.studio;
  if (stCtx !== undefined && stCtx !== null && (!isObj(stCtx) || JSON.stringify(stCtx).length > BLUEPRINT_MAX)) {
    return refuse(400, `studio is the Studio page as it was set: an object of at most ${BLUEPRINT_MAX} characters. Nothing was run.`);
  }
  const found: Found = { ref: workflow.slug, id: null, slug: workflow.slug, name: workflow.name, version: workflow.version, definition: workflow.definition, row: null, system: true };
  const meta: RunStartMeta = {
    source: isObj(stCtx) ? "studio" : "playground", model: engine, ...(isObj(stCtx) ? { studio: stCtx } : {}),
    ...(extra?.extraParams ? { extraParams: extra.extraParams } : {}),
    ...(extra?.itemParams ? { itemParams: extra.itemParams } : {}),
    ...(extra?.capUsdOf ? { capUsdOf: extra.capUsdOf } : {}),
    ...(extra?.gate ? { gate: extra.gate } : {}),
  };
  return startRun(d, user, admin, { body, ref: workflow.slug, find: async () => found, meta });
}

/** THE ORDER after the route read its body (the header): the run route's and run-definition's one path — `find` = the
 *  workflow (a saved one, a built-in, or the unsaved definition as given), `meta` = the run row's source stamp */
/** SP-W5 8: a read started ahead of where its answer is needed, kept settled (never an unhandled rejection when the
 *  route answers before it is read); valueOf gives its value or throws its error where the answer was read before */
type Settled<T> = { ok: true; value: T } | { ok: false; error: unknown };
const settled = <T>(p: Promise<T>): Promise<Settled<T>> => p.then((value) => ({ ok: true as const, value }), (error: unknown) => ({ ok: false as const, error }));
function valueOf<T>(s: Settled<T>): T {
  if (!s.ok) throw s.error;
  return s.value;
}

async function startRun(
  d: WorkflowRouteDeps,
  user: RouteUser,
  admin: SupabaseClient,
  { body, ref, find, meta }: { body: Obj; ref: string; find: () => Promise<Found | null>; meta: RunStartMeta },
): Promise<Response> {
  // ── the body's shape (nothing read yet) ──
  const inputs = body.inputs ?? {};
  if (!isObj(inputs)) return refuse(400, "inputs is an object: { <input key>: value, … }");
  const items = body.items ?? [];
  if (!Array.isArray(items)) return refuse(400, "items is a list of objects: [{ <input key>: value, … }, …]");
  if (items.length > WORKFLOW_LIMITS.maxItems) return refuse(400, WORKFLOW_WORDS.tooManyItems);
  if (items.some((x) => !isObj(x))) return refuse(400, "every item is an object of input values: { <input key>: value, … }");
  // an item's label (a reel's post id and account): the child's params.label
  const itemLabels = body.itemLabels ?? [];
  if (!Array.isArray(itemLabels) || itemLabels.length > items.length || itemLabels.some((l) => typeof l !== "string")) return refuse(400, "itemLabels is a list of words, one per item.");
  const c = body.concurrency;
  if (c !== undefined && c !== null && !(Number.isInteger(c) && (c as number) >= 1 && (c as number) <= WORKFLOW_LIMITS.maxConcurrency)) {
    return refuse(400, `concurrency is a whole number from 1 to ${WORKFLOW_LIMITS.maxConcurrency}.`);
  }
  for (const k of ["presetId", "characterId", "id"] as const) {
    if (body[k] !== undefined && body[k] !== null && !isUuid(body[k])) return refuse(400, `${k} is a UUID.`);
  }
  const note = typeof body.note === "string" ? body.note.trim() : body.note === undefined || body.note === null ? "" : null;
  if (note === null || note.length > WORKFLOW_LIMITS.noteMax) return refuse(400, `note is text of at most ${WORKFLOW_LIMITS.noteMax} characters.`);
  const stopAfter = typeof body.stopAfter === "string" && body.stopAfter.trim() ? body.stopAfter.trim() : null;
  if (body.stopAfter !== undefined && body.stopAfter !== null && typeof body.stopAfter !== "string") return refuse(400, "stopAfter is a step's key.");
  if (body.dryRun !== undefined && typeof body.dryRun !== "boolean") return refuse(400, "dryRun is true or false.");

  // ── 1. reads only ──
  const presetId = isUuid(body.presetId) ? body.presetId.toLowerCase() : null;
  const preset = presetId ? await d.getPreset(admin, user.id, presetId) : null;
  if (presetId && !preset) return refuse(404, `${noPreset(presetId)} Nothing was run.`);
  const found = await find();
  if (!found) return refuse(404, WORKFLOW_WORDS.noSuchWorkflow(ref));
  if (preset && (preset.workflow_id ?? preset.workflow_slug) !== (found.id ?? found.slug)) {
    return refuse(400, `Preset "${preset.name}" is for another workflow — nothing was run.`);
  }
  const [registry, builtins] = await Promise.all([d.registry(), d.builtins()]);
  const checked = await checkDefinition(d, admin, user.id, found.definition, registry, builtins, !found.system);
  if (!checked.ok) {
    const errors = problemsView(checked.errors);
    return refuse(400, WORKFLOW_WORDS.notValidSaid(errors.map((e) => ({ where: problemWhere(found.definition, e.path), message: e.message }))), { errors });
  }
  const def = checked.definition;
  const askedCharacter = isUuid(body.characterId) ? body.characterId.toLowerCase() : null;
  // SP-W5 8 (2026-12-12): the character check and the saved-look read go out together. The look read is the user's own
  // rows (an id not theirs reads nothing) and its answer is used only once the check passed; the check's answer (or its
  // failure) still comes first, so every refusal is as before.
  const owns = askedCharacter ? settled(d.ownsCharacter(admin, user.id, askedCharacter)) : null;
  // V1 (2026-10-14): the one-call Video's body — an item (or the run) whose own values give no body input gets its
  // character's saved look, else picture only (src/lib/bodyLook.ts withSavedLooks: the rule's one place; MCP
  // run_workflow calls the same). The look wins over the preset's values; the request's own values win over the look.
  const lookedP = settled(withSavedLooks({
    inputs: def.inputs, values: inputs, items: items as Obj[], base: preset?.values ?? null, characterId: askedCharacter ?? preset?.character_id ?? null,
    read: (ids) => d.savedLooks(admin, user.id, ids),
  }));
  let characterId = preset?.character_id ?? null;
  if (owns) {
    if (!valueOf(await owns)) return refuse(404, `${NO_CHARACTER} Nothing was run.`);
    characterId = askedCharacter;
  }
  const looked = valueOf(await lookedP);
  const lookedItems = looked.items;
  // the values: the preset's, the body's over them; unknown keys refused, defaults filled (a batch: per item)
  const merged: Obj = { ...(preset?.values ?? {}), ...looked.values };
  const itemValues: Obj[] = [];
  let values: Obj;
  const problems: { path: string; message: string }[] = [];
  if (lookedItems.length) {
    for (const [i, it] of lookedItems.entries()) {
      const pv = await d.presetValuesFor(def, { ...merged, ...it }, { mode: "run" });
      if (pv.ok) itemValues.push(pv.values);
      else problems.push(...valueProblems(pv.errors, `items[${i}]`));
    }
    // the children's inputs = { ...inputs, ...items[i] }: the items are complete, `inputs` is what they share
    values = merged;
  } else {
    const pv = await d.presetValuesFor(def, merged, { mode: "run" });
    if (pv.ok) values = pv.values;
    else {
      problems.push(...valueProblems(pv.errors, "inputs"));
      values = merged;
    }
  }
  if (problems.length) {
    return refuse(400, problems.length === 1 ? `Not run: ${problems[0].path ? `${problems[0].path}: ` : ""}${problems[0].message}` : `Not run — ${plural(problems.length, "problem")} with the values.`, { errors: problems });
  }
  if (stopAfter && !def.steps.some((s) => s.key === stopAfter)) {
    return refuse(400, `stopAfter: no step "${stopAfter}" — the steps: ${def.steps.map((s) => s.key).join(", ")}.`);
  }
  // QP1: the price list's estimate, then each paid model step quoted on the user's own key (the stamped
  // cost.estimatedUsd is the quoted sum); CM1b: the Carousel's picked models priced as they are called
  // PK1 (2026-10-30): every provider the run will bill (the EXPANDED steps that surely run — providersOfRun) needs the
  // user's own key: the dry run names what is missing, a run answers 428 before any row exists
  // ST-5 (OP5a): a RunPod key needs an endpoint for EACH worker the run's gpu steps use (getRunpodAuth's test), so a key
  // set up for one worker never lets a run pay its LLM steps and then answer 428 at the swap
  // SP-W5 8: the pre-check needs only the steps and the values, so it goes out with the quote pass; its answer is read
  // after the estimate, as before (an estimate that fails still answers first)
  const missingP = settled(d.missingKeys(admin, user.id, providersOfRun(def.steps, values, itemValues), {
    workers: gpuWorkersOfRun(def.steps, GPU_DEFAULT_WORKER, values, itemValues),
  }));
  const priced = d.pricedDefinition ? await d.pricedDefinition(found, def, values) : def;
  const est = await d.quoteRun(admin, user.id, await d.estimateRun(priced, values, itemValues, registry), { def: priced, inputs: values, items: itemValues });
  const workflow = { ref: found.id ?? found.slug, name: found.name, version: found.version };
  const missing = valueOf(await missingP);
  if (body.dryRun === true) {
    return json({
      ...(missing.length ? { missing } : {}),
      dryRun: true,
      workflow,
      inputs: values,
      ...(itemValues.length ? { items: itemValues } : {}),
      presetId: preset?.id ?? null,
      characterId,
      order: checked.order,
      steps: stepsLine(def, registry),
      estimate: cleanEstimate(est),
      stopAfter,
      note: "Nothing was run.",
    });
  }

  if (missing.length) {
    return refuse(428, `${noKeysText(missing)} Nothing was run.`, { code: PROVIDERS[missing[0]].noKey, missing });
  }
  // TM1: a member's daily cap (the run's estimate counted) — 402 in words, nothing written; an owner is never capped
  const who = await d.actorOf(user);
  const capped = await d.memberCap(admin, who, meta.capUsdOf ? meta.capUsdOf(est) : est.usd);
  if (capped) return refuse(capped.status, capped.error, capped.code ? { code: capped.code } : {});
  const startedBy = actorOf(who);
  // the worker takes every run: without it nothing could run this one
  if (!d.workerReady()) return refuse(503, WORKER_NOT_READY);
  // AG1: the server caller's own gate (the connector's token guard), last before the row
  const gated = meta.gate ? await meta.gate(est) : null;
  if (gated && "refuse" in gated) return refuse(gated.status ?? 402, gated.refuse);

  // ── 2. the run (its row is the first write) ──
  // OG1: the Trending originals it was given (its inputs' copies, its Studio page's pictures) — the tiles' use counts
  // (TB1: an Enhance's bar as pressed is not counted: studioOfUse)
  const usedPage = studioOfUse(meta.studio);
  const originals = [...new Set([...originalsOf(values, itemValues, usedPage), ...(await d.originalsOfFiles(admin, agencyFilesOf(values, itemValues, usedPage)))])].slice(0, MAX_ORIGINALS);
  const run = await d.createRun(admin, {
    ...(isUuid(body.id) ? { id: body.id.toLowerCase() } : {}),
    ...(startedBy ? { startedBy } : {}),
    userId: user.id,
    workflow: { id: found.id, slug: found.slug, name: found.name, version: found.version, definition: def },
    inputs: values,
    ...(itemValues.length ? { items: itemValues } : {}),
    ...(itemValues.length && itemLabels.length ? { itemMeta: itemValues.map((it, i) => ({ label: (itemLabels[i] as string | undefined) ?? null, keys: Object.keys((items as Obj[])[i] ?? {}) })) } : {}),
    ...(typeof c === "number" ? { concurrency: c } : {}),
    presetId: preset?.id ?? null,
    characterId,
    // PV1: a Playground run also says the model it stands for and who serves it
    params: {
      source: meta.source, note: note || null, characterId,
      ...(meta.model ? { model: meta.model } : {}), ...(meta.provider ? { provider: meta.provider } : {}), ...(meta.blueprint ? { blueprint: meta.blueprint } : {}), ...(meta.studio ? { studio: meta.studio } : {}),
      ...(meta.batch ? { batch: meta.batch } : {}),
      ...(originals.length ? { originals } : {}),
      ...(meta.extraParams ?? {}),
      ...(gated?.params ?? {}),
    },
    ...(meta.itemParams?.length ? { itemParams: meta.itemParams } : {}),
    stopAfter,
    estimate: est,
  });

  // ── 3. the run's task takes it; a wake that failed is logged (the run is due: the minute tick wakes it) ──
  const woke = await d.wakeRun(run.id, user.id, null, runMachine(run.params));
  const woken = wakeTaken(woke);
  if (!woken) console.error(`workflows run ${run.id}: the wake failed: ${clean(woke.mode === "trigger" && !woke.ok ? woke.error : "no task")}`);
  const view = (await readView(d, admin, user.id, run.id)) ?? cleanView(await d.runView(run, [], run.items ? [] : undefined));
  return json({
    id: view.id,
    status: view.status,
    workflow,
    steps: view.steps,
    counts: view.counts,
    ...(view.children ? { children: view.children.length } : {}),
    estimate: cleanEstimate(est),
    woken,
  });
}

// ── /api/workflows/runs ────────────────────────────────────────────────────────────────────────────────────────
/** GET ?status=running,queued &limit=20: the user's runs, newest first (a batch once — its children are in its view) */
export function listRunsRoute(req: Request, given?: Given): Promise<Response> {
  const start = performance.now();
  return session(given, async (d, user, admin) => {
    const sp = new URL(req.url).searchParams;
    // FQ1: the Feed's open runs (the user's queued · running · paused runs a card stands for, + `ids` whatever their
    // status) — its own answer, never mixed with the list below
    const open = ["1", "true", "yes"].includes((sp.get("open") ?? "").toLowerCase());
    const viewsMode = ["1", "true", "yes"].includes((sp.get("views") ?? "").toLowerCase());
    const ids = (sp.get("ids") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    // Batch RunView read (Studio swap/carousel/krea2 views): 1 HTTP + 2 DB queries instead of 40× GET /runs/[id]
    if (viewsMode && ids.length) {
      if (ids.length > OPEN_IDS_MAX) return refuse(400, `ids: at most ${OPEN_IDS_MAX} run ids.`);
      const t: Timings<ViewsTimingPart> = { gate: performance.now() - start };
      // SV-seed (2026-12-14): `saved=1` = a Studio views hook's FIRST read (never a poll): the steps read and the Saved
      // seed (b: ONE read of the asked runs' rows with their folders, by run id, the SESSION client) start beside the
      // runs read — the answer waits for the longest of the three, not their sum
      const seeded = ["1", "true", "yes"].includes((sp.get("saved") ?? "").toLowerCase());
      const early = seeded ? timedPart(t, "steps", () => d.getStepsByRunIds(admin, ids)) : null;
      early?.catch(() => undefined); // met where it is awaited
      const seed = seeded
        ? timedPart(t, "saved", () => d.savedSeed(ids)).catch((e) => {
            console.error(`workflows views: the Saved seed read failed: ${clean(e instanceof Error ? e.message : String(e))}`);
            return null;
          })
        : null;
      const runs = await timedPart(t, "runs", () => d.getRunsByIds(admin, user.id, ids));
      // Nudge any live runs once (bounded to at most 4 in parallel so a poll stays fast)
      const liveIds = runs.filter((r) => !isTerminalRun(r.status) && r.status !== "paused").map((r) => r.id);
      if (liveIds.length) {
        await timedPart(t, "tick", () =>
          Promise.all(
            liveIds.slice(0, 4).map((runId) =>
              d.tickRuns(admin, { userId: user.id, runId, budgetMs: RUN_NUDGE_MS }).catch((e) => {
                console.error(`workflows run ${runId}: the look failed: ${clean(e instanceof Error ? e.message : String(e))}`);
              }),
            ),
          ),
        );
      }
      const freshRuns = liveIds.length ? await d.getRunsByIds(admin, user.id, runs.map((r) => r.id)) : runs;
      let stepsByRun: Awaited<ReturnType<typeof Store.getStepsByRunIds>>;
      if (early) {
        // only the steps of runs the runs read returned for THIS account stay (an asked id of another account's run
        // never leaves the server); a live run's steps are read again after its tick, as before
        const own = new Set(runs.map((r) => r.id));
        const live = new Set(liveIds);
        stepsByRun = new Map([...(await early)].filter(([id]) => own.has(id) && !live.has(id)));
        if (liveIds.length) for (const [id, list] of await d.getStepsByRunIds(admin, liveIds)) if (own.has(id)) stepsByRun.set(id, list);
      } else {
        stepsByRun = await timedPart(t, "steps", () => d.getStepsByRunIds(admin, freshRuns.map((r) => r.id)));
      }
      const out: Record<string, RunView> = {};
      await timedPart(t, "view", () =>
        Promise.all(
          freshRuns.map(async (r) => {
            const children = r.items ? await d.listChildren(admin, r.id) : undefined;
            out[r.id] = cleanView(await d.runView(r, stepsByRun.get(r.id) ?? [], children));
          }),
        ),
      );
      // the seed keeps only the rows of runs this account's runs read returned DONE (a live run's partial rows never seed)
      const seedRows = seed ? await seed : null;
      const saved: SavedSeed | null = seedRows ? seedOfRows(seedRows, new Set(runs.filter((r) => r.status === "done").map((r) => r.id.toLowerCase()))) : null;
      const j0 = performance.now();
      const body = JSON.stringify(saved ? { views: out, saved } : { views: out });
      t.json = performance.now() - j0;
      t.bytes = Buffer.byteLength(body);
      return new NextResponse(body, { headers: { "Content-Type": "application/json", ...NO_STORE, "Server-Timing": timingOf(VIEWS_TIMING_PARTS, t) } });
    }
    if (open || ids.length) {
      if (ids.length > OPEN_IDS_MAX) return refuse(400, `ids: at most ${OPEN_IDS_MAX} run ids.`);
      return json(await d.openRuns(admin, user.id, { open, ids }));
    }
    const raw = (sp.get("status") ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
    const bad = raw.filter((s) => !(RUN_STATUSES as readonly string[]).includes(s));
    if (bad.length) return refuse(400, `status is one of ${RUN_STATUSES.join(", ")} (a comma list for several).`);
    const limitRaw = sp.get("limit");
    const limitN = limitRaw === null || limitRaw === "" ? RUNS_LIST_DEFAULT : Number(limitRaw);
    if (!Number.isFinite(limitN)) return refuse(400, `limit is a number from 1 to ${RUNS_LIST_MAX}.`);
    const limit = Math.min(RUNS_LIST_MAX, Math.max(1, Math.round(limitN)));
    const status = raw.length === 0 ? undefined : raw.length === 1 ? (raw[0] as RunStatus) : (raw as RunStatus[]);
    const rows = await d.listRuns(admin, user.id, { limit, ...(status ? { status } : {}), parentsOnly: true });
    return json({ runs: rows.map(runSummaryView), count: rows.length });
  });
}

// ── /api/workflows/runs/[id] ───────────────────────────────────────────────────────────────────────────────────
/** GET: a live run first gets the tick's look (a stuck one woken, one of the old engine ended), then its RunView (a
 *  batch: its children in item order) */
export function getRunRoute(_req: Request, ctx?: ParamsCtx, given?: Given): Promise<Response> {
  return session(given, async (d, user, admin) => {
    const id = (await paramOf(ctx, "id")).toLowerCase();
    if (!isUuid(id)) return refuse(404, NO_RUN);
    const first = await d.getRun(admin, user.id, id);
    if (!first) return refuse(404, NO_RUN);
    let ticked = false;
    if (!isTerminalRun(first.status) && first.status !== "paused") {
      ticked = true;
      try {
        await d.tickRuns(admin, { userId: user.id, runId: id, budgetMs: RUN_NUDGE_MS });
      } catch (e) {
        console.error(`workflows run ${id}: the look failed: ${clean(e instanceof Error ? e.message : String(e))}`);
      }
    }
    const view = ticked ? await readView(d, admin, user.id, id) : await readViewOfRow(d, admin, first);
    return view ? json(view) : refuse(404, NO_RUN);
  });
}

/** DELETE: cancel — what never started never runs; jobs already sent finish and are billed (the words say so) */
export function cancelRunRoute(_req: Request, ctx?: ParamsCtx, given?: Given): Promise<Response> {
  return session(given, async (d, user, admin) => {
    const id = (await paramOf(ctx, "id")).toLowerCase();
    if (!isUuid(id)) return refuse(404, NO_RUN);
    const r = await d.cancelRun(admin, user.id, id);
    if (!r.ok) return refuse(r.status, r.error);
    const view = await readView(d, admin, user.id, id);
    return json({ id, cancelled: true, sent: r.sent, message: WORKFLOW_WORDS.cancelled(r.sent), run: view });
  });
}

/** POST …/continue: a run paused by stopAfter → the rest (its task woken; a run of the old engine → 409) */
export function continueRunRoute(_req: Request, ctx?: ParamsCtx, given?: Given): Promise<Response> {
  return session(given, async (d, user, admin) => {
    const id = (await paramOf(ctx, "id")).toLowerCase();
    if (!isUuid(id)) return refuse(404, NO_RUN);
    const r = await d.continueRun(admin, user.id, id);
    if (!r.ok) return refuse(r.status, r.error);
    const view = await readView(d, admin, user.id, id);
    return json({ id, status: r.status, run: view });
  });
}

// ── /api/workflows/presets ─────────────────────────────────────────────────────────────────────────────────────
/** GET ?workflow=<ref>: the user's presets, last edited first (one workflow's when given) */
export function listPresetsRoute(req: Request, given?: Given): Promise<Response> {
  return session(given, async (d, user, admin) => {
    const ref = (new URL(req.url).searchParams.get("workflow") ?? "").trim();
    let filter: { workflowId?: string | null; workflowSlug?: string | null } = {};
    if (ref) {
      const found = await findWorkflow(d, admin, user.id, ref);
      if (!found) return refuse(404, WORKFLOW_WORDS.noSuchWorkflow(ref));
      filter = found.id ? { workflowId: found.id } : { workflowSlug: found.slug };
    }
    const rows = await d.listPresets(admin, user.id, filter);
    return json({ presets: rows.map(presetView), count: rows.length });
  });
}

/** POST { workflow, name, values, characterId?, id? }: keep values for a workflow (id = update that preset) */
export function savePresetRoute(req: Request, given?: Given): Promise<Response> {
  return session(given, async (d, user, admin) => {
    const body = await readBody(req);
    if (!body) return refuse(400, "Send the preset as { workflow, name, values, characterId?, id? }.");
    const ref = typeof body.workflow === "string" ? body.workflow.trim() : "";
    if (!ref) return refuse(400, 'Say which workflow the preset is for: { workflow: "builtin:video" or a workflow\'s id, name, values }.');
    const values = body.values ?? {};
    if (!isObj(values)) return refuse(400, "values is an object: { <input key>: value, … }");
    for (const k of ["characterId", "id"] as const) {
      if (body[k] !== undefined && body[k] !== null && !isUuid(body[k])) return refuse(400, `${k} is a UUID.`);
    }
    const found = await findWorkflow(d, admin, user.id, ref);
    if (!found) return refuse(404, WORKFLOW_WORDS.noSuchWorkflow(ref));
    const pv = await d.presetValuesFor(found.definition, values);
    if (!pv.ok) {
      const errors = problemsView(pv.errors);
      return refuse(400, errors.length === 1 ? `Not saved: ${errors[0].path ? `${errors[0].path}: ` : ""}${errors[0].message}` : `Not saved — ${plural(errors.length, "problem")} with the values.`, { errors });
    }
    let characterId: string | null = null;
    if (isUuid(body.characterId)) {
      characterId = body.characterId.toLowerCase();
      if (!(await d.ownsCharacter(admin, user.id, characterId))) return refuse(404, NO_CHARACTER);
    }
    // the values as checked (ids lowercased, a file as its URL) — only the ones given: a default stays the workflow's
    const givenKeys = new Set(Object.keys(values));
    const row = await d.savePreset(admin, {
      userId: user.id,
      ...(isUuid(body.id) ? { id: body.id.toLowerCase() } : {}),
      workflowId: found.id,
      workflowSlug: found.id ? null : found.slug,
      name: typeof body.name === "string" ? body.name : "",
      values: Object.fromEntries(Object.entries(pv.values).filter(([k]) => givenKeys.has(k))),
      characterId,
    });
    // the preset itself (client.ts savePreset → PresetCard: the Run sheet and the library read its id / name)
    return json(presetView(row));
  });
}

/** DELETE /presets/[id] */
export function deletePresetRoute(_req: Request, ctx?: ParamsCtx, given?: Given): Promise<Response> {
  return session(given, async (d, user, admin) => {
    const id = (await paramOf(ctx, "id")).toLowerCase();
    if (!isUuid(id)) return refuse(404, noPreset(id));
    const { value: gone, trash } = await withTrashReceipt(() => d.deletePreset(admin, user.id, id));
    if (!gone) return refuse(404, noPreset(id));
    return json({ id, deleted: true, trash });
  });
}
