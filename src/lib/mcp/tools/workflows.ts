// MCP tools · workflows (2026-10-07, docs/WORKFLOWS.md §4 ED; opus5-changes/2026-10-07-workflows/ed) — Daniel: "agents
// through the MCP can access them and build them … our current setups can just be turned into workflows … save them and
// reuse them"; "Bulk just becomes running that specific workflow multiple times with different inputs". 17 tools over
// the engine (src/lib/workflows/types.ts is the contract). RAW (S5, 2026-10-07 — docs/WORKFLOWS_RAW.md; Daniel: "the point
// of this is to be able to see the exact prompt that goes into every LLM"; "that also gives the agent agency … the agent
// can actually manipulate these things"; "workflows I found working; a system library of workflows; a user can delete
// them; you can save your own"): every model call is ONE llm step whose fields are the request, every piece of logic
// around a call a script step whose code is in the open — the agent reads (get_workflow: the definition whole + `calls` + `scripts`),
// edits and runs the same thing a person sees, and reads every call back (get_run: an llm step's request / response, a
// script step's inputs / outputs).
//   list_workflows    the four SYSTEM workflows (builtin:<slug>; include_hidden: the ones the owner hid, marked) + the
//                     owner's saved ones, each with its steps (an llm step named "<title> · <model>") and its `line`
//                     (the calls in order, consecutive calls on one model folded: "Gemini 3.8 Flash × 2 → Wan 3.0 + 8
//                     free steps"); nodes: true adds every step kind with its fields and outputs (what an agent needs
//                     to write one; script: its rules in one sentence; llm: request / response); + model / worker
//                     (slice AD, 2026-10-08): the adaptive kinds' EXACT ports for that model / worker (NodeDef.shape)
//   get_workflow      one definition as stored, WHOLE (the engine's JSON — every text and script in full, no display
//                     annotations; it round-trips through save_workflow) + `calls` (every llm step: model, system, user /
//                     parts, response_format's name, temperature, reasoning — "<from step x>" where wired) + `scripts`
//                     (every script step: its ports and its length) + its inputs as a form + the steps + the estimate
//   validate_workflow free: every problem with its path ("steps[2].with.clip"), sample_inputs checked too; an adaptive
//                     step against its model's exact ports (resolveShapes — every validation here does it), notes for
//                     what could not be judged exactly
//   save_workflow     validate → saveWorkflow (new, or a new version of one of yours); a system workflow's id
//                     (builtin:<slug>) saves a COPY of the owner's (store.ts copyOf — copy-on-edit) → copiedFrom
//   delete_workflow   confirm: true — a system workflow → hidden for the owner (hideSystemWorkflow: a marker row,
//                     nothing deleted); one of the owner's → archived (archiveWorkflow; its runs stay). Without confirm:
//                     what would happen, nothing done
//   restore_workflow  a hidden system workflow shown again (restoreSystemWorkflow)
//   export_workflow   exportWorkflow: the definition as a file (no values, no ids) — system workflows too
//   import_workflow   importWorkflow (shape → validate) → saved as yours
//   run_workflow      THE ORDER (act.ts's rule, every paid tool): reads only — the workflow (a definition given or a saved
//                     one / a system workflow, validated either way: the run snapshots the EXPANDED definition), the preset, the
//                     character, the values (presetValuesFor: unknown keys refused, defaults filled; a batch per item) →
//                     estimateRun → dry_run answers here (nothing written) → the duplicate claim (claimIds over the
//                     workflow + the values; the run's id IS the claim, read back through getRun) →
//                     ctx.guard.assertSlot() + assertCanSpend(estimate.usd, "workflow run") → createRun (params { via:
//                     the guard's stamp, note, source: "mcp" }) → advanceRun ≤ 40 s → { id, status, steps, estimate, next }
//   get_run           while the run is live a nudge (advanceDueRuns for this user, ≤ 10 s), then the RunView — an llm
//                     step with its literal `request` / `response` (lifted out of its outputs), a script step with its
//                     `inputs` (the step row's, less `code` / `ports`) beside its outputs; a string over 20 000
//                     characters cut ("… (+N chars)") and said so. E1 (2026-10-12): a paid step also says `references`
//                     (the character pictures its job was sent with); a batch's children map each item to its source and
//                     its outputs { run_id, item_index, label, status, inputs (the item's own values), outputs
//                     [{ generation_id, url, poster_url, status, error }] } (readChildLinks + readJobBriefs; run_workflow's
//                     items[i].label)
//   wait_for_run      its FIRST advance gets the whole window (timeout − 2 s: with the default 50 s that is ≥ 45 s =
//                     paidStartMinLeftMs, so a waiting paid step starts right there — run_workflow's 40 s cannot start one),
//                     then short nudges + a re-read every 3 s until done / failed / cancelled / paused, or timeout_seconds (≤ 50)
//   list_runs         the owner's runs (a batch's children are inside get_run of the parent)
//   cancel_run        no confirm: what is in flight and what would stop — nothing cancelled; confirm: true → cancelRun
//   continue_run      a run paused by stop_after → the guard for the rest of its estimate → continueRun
//   save_preset / list_presets / run_preset   a workflow + saved values; run_preset = run_workflow with the preset
// PK1 (2026-10-30 — docs/PROVIDER_KEYS.md): before the claim and the token's guard (run_workflow / run_preset), every
// provider the run will bill needs the owner's own key (missingKeys over the EXPANDED steps — the refusal names each:
// no_key / no_openrouter_key / no_runpod_key); a dry run says `missing_keys`. H2's app budget is retired with the app keys.
// The engine's pieces are other slices' files (store, runner, tick, cancel, validate, estimate, nodes, the system
// workflows, presets, export) — every one injectable (WorkflowsDeps, like ModelsDeps): the golden runs fakes and never loads them; the server
// passes nothing and each is imported on first use. THE PROVIDER IS NEVER NAMED: the engine's words (errors, estimate
// texts, node titles and field descriptions) pass `clean` (read.ts noProvider + the LLM provider's and the GPU host's
// names); the agent's own definitions and values are echoed as given (data: URIs shortened, models.ts echoInputs).

import { createHash, randomUUID } from "node:crypto";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { withSavedLooks, type BodyLook } from "@/lib/bodyLook";
import { ownsCharacter, readBodyLooks } from "@/lib/charactersServer";
import { claimDecision, claimIds } from "@/lib/mcp/tools/act";
import { echoInputs, fieldView } from "@/lib/mcp/tools/models";
import { STATUS_WORD, answer, noProvider, wordsOf } from "@/lib/mcp/tools/read";
import { missingKeysWords } from "@/lib/mcp/keyWords";
import { NO_KEYS_TEXT_RE, providersOfRun, type ProviderId } from "@/lib/providers";
import { releasing } from "@/lib/mcp/guard";
import { findRunsByPrefix, IdError, resolveRunRef } from "@/lib/mcp/ids";
import { runShortId } from "@/lib/displayIds";
import { McpRefusal, type McpCtx } from "@/lib/mcp/types";
// pure and client-safe (two JSON files): an llm step's model named ("Gemini 3.8 Flash")
import { DEFAULT_LLM, getLlmModel } from "@/lib/workflows/llmCatalog";
// the system library's words (store.ts SYSTEM_WORDS — a value; the store's own chain is light: ids, expand, types)
import { ITEM_LABEL_MAX, SYSTEM_WORDS } from "@/lib/workflows/store";
import {
  BUILTIN_PREFIX,
  RUN_STATUSES,
  WORKFLOW_LIMITS,
  WORKFLOW_WORDS,
  WorkflowDefinitionSchema,
  builtinSlugOf,
  isBuiltinRef,
  isRef,
  isLiteralWrapper,
  isTerminalRun,
  type NodeRegistry,
  type NodeShape,
  type RunCost,
  type RunEstimate,
  type RunView,
  type StepView,
  type ValidationResult,
  type WorkflowDefinition,
  type WorkflowPresetRow,
  type WorkflowRow,
  type WorkflowRunRow,
} from "@/lib/workflows/types";
// the other slices' signatures (types only — nothing of theirs is loaded until a tool needs it)
import type * as Cancel from "@/lib/workflows/cancel";
import type * as Estimate from "@/lib/workflows/estimate";
import type * as ExportImport from "@/lib/workflows/exportImport";
import type * as Presets from "@/lib/workflows/presets";
import type * as Runner from "@/lib/workflows/runner";
import type * as Store from "@/lib/workflows/store";
import type * as Tick from "@/lib/workflows/tick";
import type * as Validate from "@/lib/workflows/validate";
import { actorOf } from "@/lib/team";
import { ownerSetOf } from "@/lib/storageOwners";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

export const WORKFLOW_TOOL_NAMES = [
  "list_workflows",
  "get_workflow",
  "validate_workflow",
  "save_workflow",
  "delete_workflow",
  "restore_workflow",
  "export_workflow",
  "import_workflow",
  "run_workflow",
  "get_run",
  "wait_for_run",
  "list_runs",
  "cancel_run",
  "continue_run",
  "save_preset",
  "list_presets",
  "run_preset",
  "list_recipes",
  "run_recipe",
] as const;

// ── the engine, injectable (docs/WORKFLOWS.md §4 EB / EC / NN / NB / PP; the signatures are the modules' own) ──────
/** resolveWorkflowRef's answer and createRun's `workflow` (a system workflow: id null, slug "builtin:<slug>") */
export type WorkflowRef = Store.ResolvedWorkflow;
/** builtins.ts `BUILTINS` (keyed by slug) */
export type BuiltinDefinitions = Store.BuiltinDefinitions;
/** a pure function of another slice, loaded on first use: its answer, or a promise of it */
type Lazy<F extends (...args: never[]) => unknown> = (...args: Parameters<F>) => ReturnType<F> | Promise<Awaited<ReturnType<F>>>;

export type WorkflowsDeps = {
  /** nodes/index.ts `registry` */
  registry: () => NodeRegistry | Promise<NodeRegistry>;
  /** builtins.ts `BUILTINS` */
  builtins: () => BuiltinDefinitions | Promise<BuiltinDefinitions>;
  validateDefinition: Lazy<typeof Validate.validateDefinition>;
  estimateRun: Lazy<typeof Estimate.estimateRun>;
  /** QP1 (2026-10-21): each paid model step quoted on the owner's key (workflows/quote.ts — never throws; no key → as it was) */
  quoteRun: (admin: SupabaseClient, userId: string, estimate: RunEstimate, ctx: { def: WorkflowDefinition; inputs: Obj; items: Obj[] }) => Promise<RunEstimate>;
  /** PK1 (2026-10-30): the providers among these the owner has no usable key for (providerKeyStore.missingProviderKey) */
  missingKeys: (admin: SupabaseClient, userId: string, providers: readonly ProviderId[]) => Promise<ProviderId[]>;
  createRun: typeof Store.createRun;
  advanceRun: typeof Runner.advanceRun;
  advanceDueRuns: typeof Tick.advanceDueRuns;
  cancelRun: typeof Cancel.cancelRun;
  continueRun: typeof Cancel.continueRun;
  getRun: typeof Store.getRun;
  listRuns: typeof Store.listRuns;
  getSteps: typeof Store.getSteps;
  listChildren: typeof Store.listChildren;
  /** E1: a batch's items → the jobs their steps linked; the jobs → status, first output, error, references */
  readChildLinks: typeof Store.readChildLinks;
  readJobBriefs: typeof Store.readJobBriefs;
  /** pure: loaded before a tool runs (withPure) */
  runView: typeof Store.runView;
  saveWorkflow: typeof Store.saveWorkflow;
  getWorkflow: typeof Store.getWorkflow;
  listWorkflows: typeof Store.listWorkflows;
  /** delete_workflow on one of the owner's */
  archiveWorkflow: typeof Store.archiveWorkflow;
  /** the system library (SL, 2026-10-07): which ones the owner hid, hide (delete_workflow), restore (restore_workflow) */
  hiddenSystemSlugs: typeof Store.hiddenSystemSlugs;
  hideSystemWorkflow: typeof Store.hideSystemWorkflow;
  restoreSystemWorkflow: typeof Store.restoreSystemWorkflow;
  resolveWorkflowRef: typeof Store.resolveWorkflowRef;
  savePreset: typeof Store.savePreset;
  getPreset: typeof Store.getPreset;
  listPresets: typeof Store.listPresets;
  /** (no tool deletes a preset — the session routes do) */
  deletePreset: typeof Store.deletePreset;
  /** pure: loaded before a tool runs (withPure). A run's values: { mode: "run" } (a required input must have a value,
   *  a picture input takes an id or a file on our storage); a preset's: the default mode (partial) */
  presetValuesFor: typeof Presets.presetValuesFor;
  /** pure: loaded before a tool runs (withPure) */
  exportWorkflow: typeof ExportImport.exportWorkflow;
  importWorkflow: Lazy<typeof ExportImport.importWorkflow>;
  ownsCharacter: (admin: SupabaseClient, userId: string, id: string) => Promise<boolean>;
  /** R1 (2026-10-15): a short id ("5e35", "5e35/c-005") → the run's uuid, scoped to the user (src/lib/mcp/ids.ts) —
   *  a refusal in words for no match / two matches (IdError) */
  resolveRunId: (admin: SupabaseClient, userId: string, raw: string) => Promise<string>;
  /** V1: the saved looks of these characters (charactersServer.readBodyLooks) — bodyLook.ts withSavedLooks' reader */
  savedLooks: (admin: SupabaseClient, userId: string, ids: string[]) => Promise<ReadonlyMap<string, BodyLook | null>>;
  now: () => number;
  freshId: () => string;
  sleep: (ms: number) => Promise<void>;
  /** wait_for_run's re-read interval */
  pollMs: number;
};

// the other slices' modules, loaded on the first call that needs them (the registry pulls every node and its cores;
// the rest of the server runs without them; the golden brings fakes)
const store = () => import("@/lib/workflows/store");
const runner = () => import("@/lib/workflows/runner");
const tick = () => import("@/lib/workflows/tick");
const cancel = () => import("@/lib/workflows/cancel");
const validate = () => import("@/lib/workflows/validate");
const estimate = () => import("@/lib/workflows/estimate");
const nodes = () => import("@/lib/workflows/nodes");
const presets = () => import("@/lib/workflows/presets");
const exportImport = () => import("@/lib/workflows/exportImport");
const builtinDefs = (): Promise<{ BUILTINS: BuiltinDefinitions }> => import("@/lib/workflows/builtins");

const DEFAULTS: WorkflowsDeps = {
  registry: async () => (await nodes()).registry,
  builtins: async () => (await builtinDefs()).BUILTINS,
  validateDefinition: async (...a) => (await validate()).validateDefinition(...a),
  estimateRun: async (...a) => (await estimate()).estimateRun(...a),
  quoteRun: async (...a) => (await import("@/lib/workflows/quote")).quoteRunEstimate(...a),
  missingKeys: async (...a) => (await import("@/lib/providerKeyStore")).missingProviderKey(...a),
  createRun: async (...a) => (await store()).createRun(...a),
  advanceRun: async (...a) => (await runner()).advanceRun(...a),
  advanceDueRuns: async (...a) => (await tick()).advanceDueRuns(...a),
  cancelRun: async (...a) => (await cancel()).cancelRun(...a),
  continueRun: async (...a) => (await cancel()).continueRun(...a),
  getRun: async (...a) => (await store()).getRun(...a),
  listRuns: async (...a) => (await store()).listRuns(...a),
  getSteps: async (...a) => (await store()).getSteps(...a),
  listChildren: async (...a) => (await store()).listChildren(...a),
  readChildLinks: async (...a) => (await store()).readChildLinks(...a),
  readJobBriefs: async (...a) => (await store()).readJobBriefs(...a),
  runView: () => {
    throw new Error("runView: the store is loaded first (withPure)");
  },
  saveWorkflow: async (...a) => (await store()).saveWorkflow(...a),
  getWorkflow: async (...a) => (await store()).getWorkflow(...a),
  listWorkflows: async (...a) => (await store()).listWorkflows(...a),
  archiveWorkflow: async (...a) => (await store()).archiveWorkflow(...a),
  hiddenSystemSlugs: async (...a) => (await store()).hiddenSystemSlugs(...a),
  hideSystemWorkflow: async (...a) => (await store()).hideSystemWorkflow(...a),
  restoreSystemWorkflow: async (...a) => (await store()).restoreSystemWorkflow(...a),
  resolveWorkflowRef: async (...a) => (await store()).resolveWorkflowRef(...a),
  savePreset: async (...a) => (await store()).savePreset(...a),
  getPreset: async (...a) => (await store()).getPreset(...a),
  listPresets: async (...a) => (await store()).listPresets(...a),
  deletePreset: async (...a) => (await store()).deletePreset(...a),
  presetValuesFor: () => {
    throw new Error("presetValuesFor: the presets module is loaded first (withPure)");
  },
  exportWorkflow: () => {
    throw new Error("exportWorkflow: the export module is loaded first (withPure)");
  },
  importWorkflow: async (...a) => (await exportImport()).importWorkflow(...a),
  ownsCharacter: (admin, userId, id) => ownsCharacter(admin, userId, id),
  resolveRunId: (admin, userId, raw) => resolveRunRef(admin, userId, raw, findRunsByPrefix),
  savedLooks: (admin, userId, ids) => readBodyLooks(admin, userId, ids),
  now: () => Date.now(),
  freshId: () => randomUUID(),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  pollMs: 3_000,
};

/** The pure (sync) parts of the other slices, loaded before a tool uses them: runView (store.ts), presetValuesFor
 *  (presets.ts), exportWorkflow (exportImport.ts). An injected dep is used as given. */
async function withPure(d: WorkflowsDeps, injected: Partial<WorkflowsDeps>): Promise<WorkflowsDeps> {
  const out = { ...d };
  if (!injected.runView) out.runView = (await store()).runView;
  if (!injected.presetValuesFor) out.presetValuesFor = (await presets()).presetValuesFor;
  if (!injected.exportWorkflow) out.exportWorkflow = (await exportImport()).exportWorkflow;
  return out;
}

/** ctx.deadlineMs absent: the route's own budget (maxDuration 300 less a margin) */
const DEFAULT_BUDGET_MS = 280_000;
/** run_workflow's own advance (docs/WORKFLOWS.md ED: "advanceRun bounded to 40 s") */
export const RUN_ADVANCE_MS = 40_000;
/** get_run's / wait_for_run's nudge */
export const NUDGE_MS = 10_000;
export const WAIT_RUN_MAX_SECONDS = 50;
/** wait_for_run's default — the longest, so its first advance can start a paid step (≥ paidStartMinLeftMs) */
export const WAIT_RUN_DEFAULT_SECONDS = WAIT_RUN_MAX_SECONDS;
/** wait_for_run's first advance = the whole window less this (the re-read and the answer) */
export const WAIT_FIRST_RESERVE_MS = 2_000;
const MARGIN_MS = 5_000;

// ── words ────────────────────────────────────────────────────────────────────────────────────────────────────
export const DEFINITION_HELP =
  "A definition is JSON: {name, version (1), slug?, description?, inputs: [{key, type (text · number · boolean · select · image · " +
  "video · audio · file · character · outfit · background · asset · trending · json · list), required?, default?, options?, min? / max?, " +
  "description?}], steps: [{key, kind (a node — list_workflows {nodes: true} lists them with their fields), title?, with: {field: a value " +
  'or a reference}, map?, when?, retry? {on? (transient — the default: a timeout, an unreachable model, a \"Ran out of time\" before anything was sent · declined · any · [transient, declined]), times ≤ 3}, timeoutS?, onError? fail | skip}], outputs: [{key, from}]}. A reference: "$inputs.clip", ' +
  '"$steps.<key>.outputs.<name>" (that step runs first), "$item" inside a map step, "$run.id"; a literal starting with $ is {"$literal": "…"}. ' +
  'A step of kind "workflow" with with.workflow = "builtin:video" (or one of yours) runs that workflow inside this one. RAW: every ' +
  "model call is ONE llm step whose fields are the request (model, system, user with {{blanks}} or parts, files, temperature, " +
  "response_format …); every piece of logic between calls is a script step — one synchronous JavaScript function (inputs) => ({…}) " +
  "with the ports it declares. get_workflow on a system workflow (builtin:video) shows a working definition.";
/** the next call after a run starts (2026-10-07, Fable: the paid steps start in wait_for_run's first advance) */
export const RUN_NEXT =
  "wait_for_run starts the paid steps and waits (≤ 50 s); a step that is still running is picked up by the server every minute";
export const RUN_HINT =
  "wait_for_run(id) follows it (again while timed_out); get_run(id) any time. A step's generation_id is a job: get_job(id) has its outputs.";
const LIVE_HINT =
  "Still running — call wait_for_run again (a video step takes a few minutes; the server keeps the run going without you).";
const DONE_HINT = "Done — outputs holds the results; each paid step's job is in History (get_job on its generation_id).";

// the LLM provider's and the GPU host's names (never in the product either — docs/WORKFLOWS.md): read.ts noProvider
// takes out the video provider's; the engine's words (a node's description, a core's refusal) lose these two here
const HOST_ON_RE = /[ \t]*\b(?:on|via|from|at|by|with|through|powered by)[ \t]+(?:the[ \t]+)?(?:open[ -]?router|run[-]?pod)(?:\.(?:ai|io))?\b/gi;
const HOST_RE = /\b(?:open[ -]?router|run[-]?pod)(?:\.(?:ai|io))?(?:'s)?\b[ \t]*/gi;
/** Words from the engine without any provider's name (noProvider + the LLM provider and the GPU host). */
export const clean = (text: string): string => {
  // PK1 (2026-10-30): the missing-key sentences name the provider on purpose (whose key to add) — kept through the scrub
  const kept: string[] = [];
  const held = text.replace(NO_KEYS_TEXT_RE, (m) => `\u0000${kept.push(m) - 1}\u0000`);
  const out = noProvider(held.replace(HOST_ON_RE, "").replace(HOST_RE, ""));
  return kept.length ? out.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => kept[Number(i)] ?? "") : out;
};

const r6 = (n: number) => Math.round((Number.isFinite(n) ? n : 0) * 1e6) / 1e6;
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** JSON with the keys sorted at every depth: the same values in another order are the same claim. */
export function canonicalJson(v: unknown): string {
  const canon = (x: unknown): unknown =>
    Array.isArray(x) ? x.map(canon) : isObj(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, canon(x[k])])) : x;
  return JSON.stringify(canon(v) ?? null);
}

/** A workflow as the agent addresses it: builtin:<slug> for a system workflow (no id), the id for a saved one, null for a
 *  definition run as is. */
export function refOf(w: { id: string | null; slug: string | null }): string | null {
  if (w.id) return w.id;
  if (!w.slug) return null;
  return isBuiltinRef(w.slug) ? w.slug : `${BUILTIN_PREFIX}${w.slug}`;
}

/** One problem as words: { path, message } (validateDefinition), { field, message }, or a string — the engine's words
 *  without the provider's name. */
export function problemText(e: unknown): string {
  if (typeof e === "string") return clean(e);
  if (isObj(e) && typeof e.message === "string") {
    const where = typeof e.path === "string" && e.path ? e.path : typeof e.field === "string" && e.field ? e.field : "";
    return clean(where ? `${where}: ${e.message}` : e.message);
  }
  return clean(JSON.stringify(e));
}
/** validateDefinition's errors as the agent reads them: [{path, message}] */
export function problemsView(errors: readonly unknown[]): { path: string; message: string }[] {
  return errors.map((e) =>
    isObj(e) && typeof e.message === "string"
      ? { path: typeof e.path === "string" ? e.path : typeof e.field === "string" ? e.field : "", message: clean(e.message) }
      : { path: "", message: problemText(e) },
  );
}
const problemLines = (errors: readonly unknown[], prefix = "") => errors.map((e) => `- ${prefix}${problemText(e)}`).join("\n");
const notValid = (errors: readonly unknown[]) => new McpRefusal(`${WORKFLOW_WORDS.notValid(errors.length)}\n${problemLines(errors)}`);

/** the estimate as the agent reads it (texts without the provider's name) */
export function estimateView(e: RunEstimate): Obj {
  return {
    usd: r6(e.usd),
    llm_usd: r6(e.llmUsd),
    paid_usd: r6(e.paidUsd),
    estimated: e.estimated === true,
    items: e.items,
    text: clean(String(e.text ?? "")),
    steps: (e.steps ?? []).map((s) => ({
      key: s.key, kind: s.kind, usd: r6(s.usd), paid_by: s.paidBy, text: clean(String(s.text ?? "")),
      // QP1: facts only — the figure is the provider's quote on the owner's key (partial: part of it not known yet)
      ...(s.quoted ? { quoted: true, ...(s.partial ? { partial: true } : {}), ...(s.discount !== undefined ? { discount: s.discount } : {}) } : {}),
    })),
    ...(e.quoted !== undefined ? { quoted: e.quoted } : {}),
  };
}
const costView = (c: RunCost | null | undefined): Obj => ({
  estimated_usd: r6(c?.estimatedUsd ?? 0),
  llm_usd: r6(c?.llmUsd ?? 0),
  paid_usd: r6(c?.paidUsd ?? 0),
});

// ── a run's steps (RAW: what went in, what came out) ─────────────────────────────────────────────────────────
/** a string longer than this is cut in a run's answer (the answer stays a size an agent can read) */
export const VIEW_STRING_MAX = 20_000;
/** `v` with every string over `max` characters cut to `max` + "… (+N chars)"; `cut.n` counts them. Pure. */
export function capStrings(v: unknown, cut: { n: number } = { n: 0 }, max = VIEW_STRING_MAX): unknown {
  if (typeof v === "string") {
    if (v.length <= max) return v;
    cut.n++;
    return `${v.slice(0, max)}… (+${v.length - max} chars)`;
  }
  if (Array.isArray(v)) return v.map((x) => capStrings(x, cut, max));
  if (isObj(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, capStrings(x, cut, max)]));
  return v;
}
/** a script's own fields — in the definition (get_workflow), not repeated in a run's step */
const SCRIPT_OWN_FIELDS = new Set(["code", "ports"]);
/** a step of a run as the store views it, + the step row's resolved fields (readView adds them for a script step —
 *  StepView itself carries none, docs: S5 NOTES §Glue) */
export type StepViewWithInputs = StepView & {
  inputs?: Record<string, unknown> | null;
  /** E1: a paid step — the character pictures its job was sent with (the row's params.references) */
  references?: Record<string, unknown> | null;
};
/** E1: a run view + what get_run's children map needs: each item's jobs (by child run id) and the jobs read */
export type RunViewPlus = RunView & { links?: Map<string, string[]>; jobs?: Map<string, Store.JobBrief> };

/** One step of a run (a map step's children carry map_index). RAW (S5): an llm step's `request` (the body as sent,
 *  each file as { file, bytes, mime, … }) and `response` ({ content, finish_reason, model, usage }) are lifted out of its
 *  outputs; a script step carries `inputs` (its declared inputs' values as it ran with them) beside its `outputs`. A
 *  string over VIEW_STRING_MAX characters is cut and the step says so (`cut`). */
export function stepView(s: StepViewWithInputs): Obj {
  const cut = { n: 0 };
  let outputs: unknown = s.outputs ?? null;
  const lifted: Obj = {};
  if (s.kind === "llm" && isObj(s.outputs) && ("request" in s.outputs || "response" in s.outputs)) {
    const { request, response, ...rest } = s.outputs;
    lifted.request = capStrings(request ?? null, cut);
    lifted.response = capStrings(response ?? null, cut);
    outputs = rest;
  }
  if (s.kind === "script" && s.inputs !== undefined) {
    lifted.inputs = isObj(s.inputs) ? capStrings(Object.fromEntries(Object.entries(s.inputs).filter(([k]) => !SCRIPT_OWN_FIELDS.has(k))), cut) : null;
  }
  outputs = capStrings(outputs, cut);
  return {
    key: s.key,
    kind: s.kind,
    title: clean(s.title ?? ""),
    status: s.status,
    attempt: s.attempt,
    ...(s.mapIndex !== null && s.mapIndex !== undefined ? { map_index: s.mapIndex } : {}),
    ...(s.generationId ? { generation_id: s.generationId } : {}),
    ...(s.generationIds?.length ? { generation_ids: s.generationIds } : {}),
    usd: r6(s.usd ?? 0),
    error: s.error ? clean(s.error) : null,
    ...(s.references ? { references: s.references } : {}),
    ...("inputs" in lifted ? { inputs: lifted.inputs } : {}),
    ...("request" in lifted ? { request: lifted.request, response: lifted.response } : {}),
    outputs,
    ...(cut.n
      ? { cut: `${cut.n} ${cut.n === 1 ? "string" : "strings"} over ${VIEW_STRING_MAX.toLocaleString("en-US").replace(",", " ")} characters shortened here ("… (+N chars)"); get_workflow has the definition's texts and scripts in full.` }
      : {}),
    started_at: s.startedAt ?? null,
    finished_at: s.finishedAt ?? null,
  };
}

/** What to do next with a run in this state. */
export function runHint(v: Pick<RunView, "status" | "stopAfter" | "error">): string | null {
  if (v.status === "paused") return WORKFLOW_WORDS.paused(v.stopAfter ?? "");
  if (v.status === "queued" || v.status === "running") return LIVE_HINT;
  if (v.status === "done") return DONE_HINT;
  if (v.status === "failed") return `Failed${v.error ? `: ${clean(v.error)}` : ""}. Fix what it says and run it again.`;
  return null;
}

/** E1 (2026-10-12, docs/HAIRLINE_2026-10.md §5.5 (4)): one item of a batch → its source and its outputs — run_id,
 *  item_index, label (run_workflow's items[i].label), status, inputs (the item's own values, as given), outputs (every
 *  job its steps sent: generation_id, url, poster_url (a video's still), status, error). `id` stays (= run_id). */
export function childView(c: NonNullable<RunView["children"]>[number], v: Pick<RunViewPlus, "links" | "jobs">): Obj {
  const out = (v.links?.get(c.id) ?? []).map((gid) => {
    const j = v.jobs?.get(gid);
    return {
      generation_id: gid,
      url: j?.url ?? null,
      poster_url: j?.posterUrl ?? null,
      status: j ? (STATUS_WORD[j.status] ?? j.status) : "gone",
      error: j?.error ? clean(j.error) : null,
    };
  });
  return {
    run_id: c.id,
    id: c.id,
    item_index: c.itemIndex,
    label: c.label ?? null,
    status: c.status,
    inputs: echoInputs(c.inputs ?? {}),
    outputs: out,
    error: c.error ? clean(c.error) : null,
    cost: costView(c.cost),
    counts: c.counts,
  };
}

/** A run as the agent reads it (get_run, wait_for_run, run_workflow, cancel_run, continue_run). */
export function runViewAnswer(v: RunViewPlus): Obj {
  const hint = runHint(v);
  return {
    id: v.id,
    status: v.status,
    workflow: { ref: refOf(v.workflow), name: v.workflow.name, version: v.workflow.version },
    ...(v.presetId ? { preset_id: v.presetId } : {}),
    ...(v.parentRunId ? { parent_run_id: v.parentRunId, item_index: v.itemIndex } : {}),
    counts: v.counts,
    cost: costView(v.cost),
    inputs: echoInputs(v.inputs ?? {}),
    outputs: v.outputs ?? null,
    error: v.error ? clean(v.error) : null,
    stop_after: v.stopAfter ?? null,
    steps: (v.steps ?? []).map(stepView),
    ...(v.children ? { children: v.children.map((c) => childView(c, v)) } : {}),
    note: v.note ?? null,
    // E5 (docs/WORKER.md): who advances the run — the worker task ("trigger") or the minute tick
    ...(v.worker ? { worker: v.worker } : {}),
    created_at: v.createdAt,
    started_at: v.startedAt ?? null,
    finished_at: v.finishedAt ?? null,
    ...(hint ? { hint } : {}),
  };
}

// ── R1 (2026-10-15): the compact run — the default answer of get_run / wait_for_run / run_workflow / cancel_run /
//    continue_run (the review of Daniel's session: "the run call returns 50–140 KB of JSON; Claude parsed it with Python
//    to find the video links"). The run's ids, workflow, status, cost, and per item {id, label, status, outputs [{url,
//    poster, status, error, job_id}], cost, error}; every step's request / response only with full: true. ──
const pad3 = (n: number) => String(Math.max(1, Math.floor(n))).padStart(3, "0");
const VIDEO_URL_RE = /\.(mp4|mov|webm|m4v)(\?|#|$)/i;
type JobOut = { job_id: string; url: string | null; poster: string | null; status: string; error: string | null };
function jobOuts(ids: readonly string[], jobs: RunViewPlus["jobs"]): JobOut[] {
  return ids.map((gid) => {
    const j = jobs?.get(gid);
    return {
      job_id: gid,
      url: j?.url ?? null,
      poster: j?.posterUrl ?? null,
      status: j ? (STATUS_WORD[j.status] ?? j.status) : "gone",
      error: j?.error ? clean(j.error) : null,
    };
  });
}
const spentOf = (c: RunCost | null | undefined) => r6((c?.llmUsd ?? 0) + (c?.paidUsd ?? 0));
/** the hint of the full view, said once in the compact one */
export const FULL_HINT = "full: true adds every step (an llm step's request / response, a script's inputs, a paid step's references) and each item's inputs.";

/** A run as the agent reads it by default (compact). An item's id is the app's output id ("5e35/c-005"; a single run:
 *  "5e35") — get_job takes it. */
export function compactRunView(v: RunViewPlus): Obj {
  const short = runShortId(v.parentRunId ?? v.id);
  const items = v.children
    ? v.children.map((c) => {
        const outs = jobOuts(v.links?.get(c.id) ?? [], v.jobs);
        const letter = outs.some((o) => o.url && !VIDEO_URL_RE.test(o.url)) && !outs.some((o) => o.url && VIDEO_URL_RE.test(o.url)) ? "p" : "c";
        return {
          id: `${short}/${letter}-${pad3((c.itemIndex ?? 0) + 1)}`,
          run_id: c.id,
          label: c.label ?? null,
          status: c.status,
          outputs: outs,
          cost_usd: spentOf(c.cost),
          error: c.error ? clean(c.error) : null,
        };
      })
    : [
        {
          id: v.parentRunId ? `${short}/c-${pad3((v.itemIndex ?? 0) + 1)}` : short,
          run_id: v.id,
          label: null,
          status: v.status,
          outputs: jobOuts(
            [...new Set((v.steps ?? []).flatMap((st) => [...(st.generationId ? [st.generationId] : []), ...(st.generationIds ?? [])]))],
            v.jobs,
          ),
          cost_usd: spentOf(v.cost),
          error: v.error ? clean(v.error) : null,
        },
      ];
  const hint = runHint(v);
  const failedStep = (v.steps ?? []).find((st) => st.status === "failed");
  return {
    id: v.id,
    short_id: runShortId(v.id),
    status: v.status,
    workflow: { ref: refOf(v.workflow), name: v.workflow.name },
    ...(v.parentRunId ? { parent_run_id: v.parentRunId, item_index: v.itemIndex } : {}),
    counts: v.counts,
    cost: costView(v.cost),
    items,
    ...(v.status === "paused" ? { stop_after: v.stopAfter ?? null } : {}),
    ...(failedStep ? { failed_step: { key: failedStep.key, error: failedStep.error ? clean(failedStep.error) : null } } : {}),
    error: v.error ? clean(v.error) : null,
    note: v.note ?? null,
    created_at: v.createdAt,
    finished_at: v.finishedAt ?? null,
    ...(hint ? { hint } : {}),
    full: FULL_HINT,
  };
}
/** the compact view, or the whole one with full: true */
export const runAnswer = (v: RunViewPlus, full: boolean | undefined): Obj => (full ? runViewAnswer(v) : compactRunView(v));

/** One list_runs line (the store's summary: no definition, no steps). */
export function runSummary(r: Store.WorkflowRunSummary): Obj {
  return {
    id: r.id,
    short_id: runShortId(r.id),
    status: r.status,
    workflow: { ref: refOf({ id: r.workflow_id, slug: r.workflow_slug }), name: r.name ?? null, version: r.workflow_version },
    ...(r.itemCount !== null && r.itemCount !== undefined ? { items: r.itemCount } : {}),
    ...(r.preset_id ? { preset_id: r.preset_id } : {}),
    counts: r.counts,
    cost: costView(r.cost),
    error: r.error ? clean(r.error) : null,
    note: r.params?.note ?? null,
    created_at: r.created_at,
    finished_at: r.finished_at,
  };
}

// ── a definition's steps in words (RAW, S5 — the Words: "<title> · <model name>"; consecutive calls on one model fold
//    to "<model name> × 2"; Daniel 2026-10-07: every step names its model) ────────────────────────────────────────
/** a field's value as written: `{ $literal }` unwrapped */
const plain = (v: unknown): unknown => (isLiteralWrapper(v) ? v.$literal : v);
/** an llm step's model id as written (absent = the node's default); a reference stays the reference */
const llmModelOf = (s: WorkflowDefinition["steps"][number]): string => {
  const m = plain(s.with?.model);
  return typeof m === "string" && m.trim() ? m.trim() : DEFAULT_LLM;
};
/** a model id → its own name ("google/gemini-3.8-flash" → "Gemini 3.8 Flash"); a reference / an unknown id → null */
export const llmModelName = (id: string): string | null => (isRef(id) ? null : (getLlmModel(id)?.name ?? null));
/** an llm step in words: "<title> · <model name>" (no title: the model's name; an unnamed model: its id) */
const llmStepName = (s: WorkflowDefinition["steps"][number]): string => {
  const id = llmModelOf(s);
  const model = clean(llmModelName(id) ?? id);
  return s.title ? `${s.title} · ${model}` : model;
};

/** The steps of a definition in a line each (list_workflows / get_workflow); `paid` from the registry; an llm step
 *  also carries its `model` (the id as written) and `name` ("Who is who · Gemini 3.8 Flash"). */
const stepsLine = (def: WorkflowDefinition, reg: NodeRegistry | null) =>
  def.steps.map((s) => ({
    key: s.key,
    kind: s.kind,
    ...(s.title ? { title: s.title } : {}),
    ...(s.kind === "llm" ? { model: llmModelOf(s), name: llmStepName(s) } : {}),
    ...(reg?.[s.kind] ? { paid: reg[s.kind].paid === true } : {}),
    ...(s.map ? { map: s.map } : {}),
    ...(s.when !== undefined ? { when: s.when } : {}),
  }));

/** The calls of a definition in one line: every step that calls a model, in order — an llm step "<title> · <model
 *  name>", consecutive llm steps on one model folded to "<model name> × N", a model / gpu / workflow step by its title
 *  (a fan-out "× n") — then "+ N free steps" (script, template, measure, character). "Gemini 3.8 Flash × 2 → Wan 3.0 +
 *  8 free steps". Pure. */
export function callsLine(def: WorkflowDefinition, reg: NodeRegistry | null): string {
  type Chip = { llm: string | null; text: string };
  const chips: Chip[] = [];
  let free = 0;
  for (const s of def.steps) {
    const n = reg?.[s.kind];
    if (s.kind !== "llm" && s.kind !== "workflow" && n && n.paid !== true) {
      free++;
      continue;
    }
    if (s.kind === "llm") {
      const id = llmModelOf(s);
      chips.push({ llm: clean(llmModelName(id) ?? id), text: llmStepName(s) });
      continue;
    }
    const name = clean(s.title ?? n?.title ?? s.kind);
    chips.push({ llm: null, text: s.map ? `${name} × n` : name });
  }
  const words: string[] = [];
  for (let i = 0; i < chips.length; ) {
    let j = i + 1;
    while (chips[i].llm && j < chips.length && chips[j].llm === chips[i].llm) j++;
    words.push(j - i > 1 ? `${chips[i].llm} × ${j - i}` : chips[i].text);
    i = j;
  }
  const freeLine = free ? `+ ${free} free step${free === 1 ? "" : "s"}` : "";
  return [words.join(" → "), freeLine].filter(Boolean).join(" ");
}

/** a field's value as get_workflow's `calls` shows it: a reference in words ("<from step whoMessage>", "<from input
 *  notes>", "<the map's item>"), anything else as written */
export function wiredOrValue(v: unknown): unknown {
  const x = plain(v);
  if (!isRef(x) || isLiteralWrapper(v)) return x;
  const m = /^\$(inputs|steps|item|run)(?:\.([A-Za-z_][\w-]*))?/.exec(x);
  if (!m) return x;
  if (m[1] === "steps") return `<from step ${m[2] ?? "?"}>`;
  if (m[1] === "inputs") return `<from input ${m[2] ?? "?"}>`;
  if (m[1] === "item") return "<the map's item>";
  return "<the run's id>";
}
/** response_format as `calls` shows it: { name } of a literal json_schema, the reference in words, null when absent */
function responseFormatView(v: unknown): unknown {
  const x = plain(v);
  if (x === undefined || x === null) return null;
  if (isRef(x)) return wiredOrValue(v);
  const js = isObj(x) && isObj(x.json_schema) ? x.json_schema : null;
  return js && typeof js.name === "string" ? { name: js.name } : x;
}
const LLM_FILE_FIELDS = ["images", "video", "audio"] as const;
/** get_workflow's `calls`: every llm step — the request as its fields write it, the texts in full */
export function callsView(def: WorkflowDefinition, reg: NodeRegistry | null): Obj[] {
  const temperatureDefault = reg?.llm?.inputs.find((f) => f.name === "temperature")?.default;
  return def.steps
    .filter((s) => s.kind === "llm")
    .map((s) => {
      const w = s.with ?? {};
      const id = llmModelOf(s);
      const has = (k: string) => Object.prototype.hasOwnProperty.call(w, k) && w[k] !== undefined && w[k] !== null;
      const files = Object.fromEntries(LLM_FILE_FIELDS.filter(has).map((k) => [k, wiredOrValue(w[k])]));
      return {
        key: s.key,
        title: s.title ?? null,
        kind: "llm",
        model: id,
        model_name: llmModelName(id) ? clean(llmModelName(id)!) : null,
        system: has("system") ? wiredOrValue(w.system) : null,
        ...(has("parts") ? { parts: wiredOrValue(w.parts) } : { user: has("user") ? wiredOrValue(w.user) : null }),
        ...(Object.keys(files).length ? { files } : {}),
        response_format: responseFormatView(w.response_format),
        temperature: has("temperature") ? wiredOrValue(w.temperature) : (temperatureDefault ?? null),
        reasoning: has("reasoning") ? wiredOrValue(w.reasoning) : false,
        ...(has("max_tokens") ? { max_tokens: wiredOrValue(w.max_tokens) } : {}),
        ...(has("seed") ? { seed: wiredOrValue(w.seed) } : {}),
        ...(s.map ? { map: s.map } : {}),
        ...(s.when !== undefined ? { when: s.when } : {}),
      };
    });
}
/** get_workflow's `scripts`: every script step — its declared ports by key and its length (the code is in
 *  `definition`, whole) */
export function scriptsView(def: WorkflowDefinition): Obj[] {
  const keys = (v: unknown): string[] => (Array.isArray(v) ? v.flatMap((p) => (isObj(p) && typeof p.key === "string" ? [p.key] : [])) : []);
  return def.steps
    .filter((s) => s.kind === "script")
    .map((s) => {
      const code = plain(s.with?.code);
      const ports = plain(s.with?.ports);
      return {
        key: s.key,
        title: s.title ?? null,
        inputs: isObj(ports) ? keys(ports.inputs) : [],
        outputs: isObj(ports) ? keys(ports.outputs) : [],
        lines: typeof code === "string" ? code.split("\n").length : 0,
        ...(typeof code === "string" ? {} : { code: wiredOrValue(s.with?.code) }),
        ...(s.when !== undefined ? { when: s.when } : {}),
      };
    });
}

/** How the agent gives a value of each input type. */
const HOW: Record<string, string> = {
  text: "a string",
  number: "a number",
  boolean: "true or false",
  select: "one of options",
  image: "a picture on our storage: presign_upload → public_url, or an output_url of an earlier job",
  video: "a clip on our storage: presign_upload → public_url, a copy_trending_media url or an output_url",
  audio: "an audio file on our storage: presign_upload → public_url",
  file: "a file on our storage: presign_upload → public_url",
  character: "a character's id (list_characters)",
  outfit: "an outfit's id (list_wardrobe kind outfit)",
  background: "a background's id (list_wardrobe kind background)",
  asset: "a picture's id (a character's — list_characters — or the wardrobe's — list_wardrobe)",
  trending: "a trending item's id (list_trending)",
  json: "any JSON value",
  list: "a list",
};
/** A definition's inputs as a form: what to send in run_workflow's `inputs`, by key. */
export function formView(def: WorkflowDefinition): Obj[] {
  return def.inputs.map((i) => ({
    key: i.key,
    type: i.type,
    ...(i.label ? { label: i.label } : {}),
    required: i.required === true,
    ...(i.default !== undefined ? { default: i.default } : {}),
    ...(i.options?.length ? { options: i.options } : {}),
    ...(i.item ? { item: i.item } : {}),
    ...(i.min !== undefined ? { min: i.min } : {}),
    ...(i.max !== undefined ? { max: i.max } : {}),
    ...(i.step !== undefined ? { step: i.step } : {}),
    ...(i.maxLength !== undefined ? { maxLength: i.maxLength } : {}),
    ...(i.maxSeconds !== undefined ? { maxSeconds: i.maxSeconds } : {}),
    ...(i.minItems !== undefined ? { minItems: i.minItems } : {}),
    ...(i.maxItems !== undefined ? { maxItems: i.maxItems } : {}),
    ...(i.roles?.length ? { roles: i.roles } : {}),
    ...(i.advanced ? { advanced: true } : {}),
    how: i.type === "list" && i.item ? `a list of ${HOW[i.item] ?? i.item}` : (HOW[i.type] ?? i.type),
    description: clean(i.description || i.label || i.key),
  }));
}

/** the script node's rules for the agent, in one sentence (S5 — the sandbox's contract, src/lib/workflows/sandbox.ts:
 *  SCRIPT_GLOBALS + SCRIPT_LIMITS; the golden compares the globals named here with the sandbox's list) */
export const SCRIPT_RULES =
  "Rules: `code` is ONE synchronous JavaScript function, (inputs) => { … return { … } }, that gets the inputs `ports` " +
  "declares and returns a plain object with the outputs it declares (missing → null) — no async / await / promises, no " +
  "network, no clock (no Date: pass a time in as an input), no timers, no require / import; its globals are only JSON, Math, " +
  "String, Number, Boolean, Array, Object, RegExp, Map, Set, Symbol, parseInt, parseFloat, isNaN, isFinite, " +
  "encodeURIComponent, decodeURIComponent, Error, TypeError and RangeError; JSON in and out, at most 5 s and a 16 MiB " +
  'result; a throw fails the step as "Script: <message> (line N)", never retried; its ports are exactly the ones `ports` ' +
  'declares ({ "inputs": [{ key, type, label?, optional? }], "outputs": [{ key, type, label? }] }).';
/** the llm node's literal call, for the agent (S5; S2's outputs `request` / `response`) */
export const LLM_RULES =
  "RAW: the fields ARE the request — model, system, user (with {{blanks}}) and its files (images / video / audio) OR parts " +
  '(an ordered list of { "text" } / { "file", "kind"?, "image"? }, built by a script), temperature, max_tokens, seed, reasoning, ' +
  "response_format (the request field as is: { type: json_schema, json_schema: { name, strict, schema } }). What went in and " +
  "what came out are stored on the step: outputs.request (the body as sent, each file as { file, bytes, mime, … }) and " +
  "outputs.response ({ content, finish_reason, model, usage }) — get_run shows them as the step's request / response. Wire " +
  "`usd` into a paid step's analysisUsd, never response.usage.cost.";
const AGENT_RULES: Record<string, string> = { script: SCRIPT_RULES, llm: LLM_RULES };

/** One node (a step kind) as list_workflows {nodes: true} shows it (the script and llm kinds + their rules). */
export function nodeView(n: NodeRegistry[string]): Obj {
  const description = [n.description ? clean(n.description) : "", AGENT_RULES[n.kind] ?? ""].filter(Boolean).join(" ");
  return {
    kind: n.kind,
    title: clean(n.title),
    ...(description ? { description } : {}),
    paid: n.paid === true,
    fields: n.inputs
      .filter((f) => !f.hidden)
      .map((f) =>
        fieldView({
          ...f,
          label: clean(f.label ?? ""),
          description: clean(f.description || f.label || f.name),
          ...(f.options ? { options: f.options.map((o) => ({ value: o.value, label: clean(String(o.label ?? o.value)) })) } : {}),
        }),
      ),
    outputs: n.outputs.map((o) => ({ key: o.key, type: o.type, ...(o.description ? { description: clean(o.description) } : {}) })),
    ...(n.shape ? { adaptive: true, ports: adaptiveSentence(n) } : {}),
  };
}

/** the listing's selector parameters (slice AD) and the adaptive kinds they shape */
export const NODE_SELECTORS = ["model", "worker"] as const;
const selectorOf = (n: NodeRegistry[string]): string => (n.shapeBy ?? []).find((k) => (NODE_SELECTORS as readonly string[]).includes(k)) ?? "model";
/** "Its ports depend on the model: list_workflows {nodes: true, model: "<id>"} answers its exact ports." — a node whose
 *  `shapeBy` holds no listing selector (script: ["ports"]) declares its own ports (handlers.ts's rule, Fable's glue) */
function adaptiveSentence(n: NodeRegistry[string]): string {
  if (!(n.shapeBy ?? []).some((k) => (NODE_SELECTORS as readonly string[]).includes(k))) {
    return `Its ports are the ones its \`${n.shapeBy?.[0] ?? "ports"}\` field declares — validate the step for its exact ports.`;
  }
  const k = selectorOf(n);
  return `Its ports depend on the ${k} — these are the kind's base. Pass ${k}=<id> (list_workflows {nodes: true, ${k}: "<id>"}) for its exact ports.`;
}

/** One adaptive node's EXACT ports for a model / worker (slice AD) — what the canvas redraws after a pick: { kind,
 *  title, paid, model, inputs (the fields to draw: kind, accept, options, default, label …; hidden ones left out),
 *  outputs, problems? (the id is not one of its models), note? }. Every engine text scrubbed. */
export function shapeView(n: NodeRegistry[string], shape: NodeShape): Obj {
  return {
    kind: n.kind,
    title: clean(n.title),
    paid: n.paid === true,
    adaptive: true,
    model: shape.model ? { id: clean(shape.model.id), name: clean(shape.model.name), ...(shape.model.vendor ? { vendor: clean(shape.model.vendor) } : {}) } : null,
    inputs: shape.inputs
      .filter((f) => !f.hidden)
      .map((f) => ({
        ...fieldView({
          ...f,
          description: clean(f.description || f.label || f.name),
          ...(f.options ? { options: f.options.map((o) => ({ value: o.value, label: clean(String(o.label ?? o.value)) })) } : {}),
        }),
        ...(f.label ? { label: clean(f.label) } : {}),
        ...(f.advanced ? { advanced: true } : {}),
      })),
    outputs: shape.outputs.map((o) => ({ key: o.key, type: o.type, ...(o.description ? { description: clean(o.description) } : {}) })),
    ...(shape.problems?.length ? { problems: shape.problems.map((p) => clean(p)) } : {}),
    ...(shape.note ? { note: clean(shape.note) } : {}),
  };
}

/** list_workflows {nodes: true}: every kind's base (adaptive ones flagged); with model / worker: the adaptive kinds that
 *  take that selector, each with its exact ports for it (the ones whose catalog lacks the id say so in `problems`). */
export async function nodesListing(registry: NodeRegistry, sel: { model?: string; worker?: string } = {}): Promise<Obj[]> {
  const given = NODE_SELECTORS.flatMap((k) => (typeof sel[k] === "string" && sel[k]!.trim() ? [[k, sel[k]!.trim()] as const] : []));
  if (!given.length) return Object.values(registry).map(nodeView);
  const out: Obj[] = [];
  for (const n of Object.values(registry)) {
    if (!n.shape) continue;
    const hit = given.filter(([k]) => (n.shapeBy ?? []).includes(k));
    if (!hit.length) continue;
    try {
      out.push(shapeView(n, await n.shape(Object.fromEntries(hit))));
    } catch (e) {
      out.push({ kind: n.kind, title: clean(n.title), paid: n.paid === true, adaptive: true, model: null, inputs: [], outputs: [], problems: [clean(wordsOf(e))] });
    }
  }
  // the kinds the id fits first
  return [...out.filter((x) => !x.problems), ...out.filter((x) => x.problems)];
}

/** A preset as the agent reads it. */
export function presetView(p: WorkflowPresetRow): Obj {
  return {
    id: p.id,
    name: p.name,
    workflow: p.workflow_id ?? p.workflow_slug,
    values: echoInputs(p.values ?? {}),
    character_id: p.character_id,
    updated_at: p.updated_at,
  };
}

// ── the input schemas ──────────────────────────────────────────────────────────────────────────────────────────
const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const uuid = (what: string) => z.string().regex(UUID_RE, `${what} must be a UUID`);
const workflowRefZ = z.string().trim().min(1).max(100);
const definitionZ = z
  .record(z.unknown())
  .describe(`The workflow's definition (JSON). ${DEFINITION_HELP}`);
const valuesZ = (what: string) =>
  z
    .record(z.unknown())
    .describe(
      `${what} — by input key, as get_workflow's form lists them (leave out what you do not set: the defaults apply; unknown keys are refused). ` +
        "Pictures and clips: your files on our storage (presign_upload → public_url, an output_url, a copy_trending_media url); characters, outfits, backgrounds: their ids.",
    );
const itemsZ = z
  .array(z.record(z.unknown()))
  .max(WORKFLOW_LIMITS.maxItems, WORKFLOW_WORDS.tooManyItems)
  .describe(
    `A batch: one run per item (≤ ${WORKFLOW_LIMITS.maxItems}), each item's values merged over inputs — e.g. [{clip: "<url 1>", label: "post 123"}, {clip: "<url 2>"}]. builtin:video items run up to 8 at once (concurrency), each with its own outfit — a characters entry is { characterId, outfitId?, refAssets? } (refAssets = the picked face / body / expressions picture ids). ` +
      `An item may carry label (≤ ${ITEM_LABEL_MAX} characters: a post id, a file name — not an input; get_run's items show it beside the item's outputs). ` +
      "builtin:video's body (sizes \"use sizes\" | \"picture only\", bust / waist / hips / butt, the switches fitLine · naturalButt · clingyFabric · skinLine · handsLine): left out, each item gets its character's saved look (none saved = picture only). " +
      "The estimate and the daily budget count every item.",
  );
const noteZ = z
  .string()
  .max(WORKFLOW_LIMITS.noteMax)
  .optional()
  .describe(`Why you are running this, in a few words — kept on the run (get_run / list_runs show it). ≤ ${WORKFLOW_LIMITS.noteMax} characters.`);
const dryRunZ = z
  .boolean()
  .optional()
  .describe("true = check and price only (free): the values as they would run, every step with its estimate, the total — nothing is run or written.");
const allowRepeatZ = z
  .boolean()
  .optional()
  .describe("true = run even if the same workflow with the same values was started in the last ~2 minutes (a deliberate second run). Default false: a repeat is answered { skipped: true } with the first run's id.");
/** R1: a run's uuid, its short id ("5e35" — 4+ hex) or a batch item's output id ("5e35/c-005") */
const runIdZ = z
  .string()
  .trim()
  .min(4)
  .max(64)
  .describe('The run: its id, the app\'s short id ("5e35" — 4 or more hex of it) or a batch item\'s output id ("5e35/c-005" = item 5).');
/** R1: the compact answer by default; full: true = every step (request / response) */
const fullZ = z
  .boolean()
  .optional()
  .describe("true = the whole run: every step with its outputs (an llm step's request / response, a script's inputs, a paid step's references), each item's inputs. Default: the compact view.");

export const WORKFLOW_SHAPES = {
  run_recipe: {
    recipe: z
      .enum(["video", "seedance", "image", "image-edit", "carousel", "upscale"])
      .describe("Which recipe (list_recipes): video · seedance · image · image-edit · carousel · upscale."),
    inputs: valuesZ("The values").optional(),
    items: itemsZ.optional(),
    concurrency: z
      .number()
      .int()
      .min(1)
      .max(WORKFLOW_LIMITS.maxConcurrency)
      .optional()
      .describe(`A batch: how many items run at once. Default ${WORKFLOW_LIMITS.defaultConcurrency}, at most ${WORKFLOW_LIMITS.maxConcurrency}.`),
    character_id: uuid("character_id").optional().describe("The character this run is for (an id from list_characters) — recorded on the run and its jobs; it does not change the inputs."),
    note: noteZ,
    stop_after: z.string().max(80).optional().describe('Pause the run once this step is done (its key — list_recipes lists them, e.g. "prompt"); continue_run starts the rest.'),
    dry_run: dryRunZ,
    allow_repeat: allowRepeatZ,
    full: fullZ,
  },
  list_workflows: {
    nodes: z
      .boolean()
      .optional()
      .describe("true = also every step kind (node) a definition can use: its fields (name, kind, required, options, min / max …), its outputs and whether it is paid — what you need to write a workflow."),
    model: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .optional()
      .describe("With nodes: true — a model id (an LLM's for the llm kind, list_models' for the model kind): those kinds answer their EXACT ports for it (an llm takes images / video / audio only when the model reads them; a model step's fields are the model's own) instead of the base."),
    worker: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .optional()
      .describe("With nodes: true — a GPU worker id (qwen21-bfs): the gpu kind answers that worker's exact ports."),
    include_hidden: z
      .boolean()
      .optional()
      .describe("true = also the system workflows the owner hid (delete_workflow), each marked hidden: true — restore_workflow shows one again. Default false: hidden ones are left out (the summary counts them)."),
  },
  get_workflow: {
    id: workflowRefZ.optional().describe('The workflow: "builtin:video" (or builtin:image / builtin:upscale / builtin:carousel) for a system workflow, else the id list_workflows answers.'),
    slug: workflowRefZ.optional().describe("Or one of your workflows by its slug (e.g. \"trending-elena\"); builtin:<slug> works here too."),
  },
  validate_workflow: {
    definition: definitionZ,
    sample_inputs: z
      .record(z.unknown())
      .optional()
      .describe("Optional values by input key, checked against each step's fields too (the same check a run does) — still free, nothing is run."),
  },
  save_workflow: {
    definition: definitionZ,
    id: workflowRefZ
      .optional()
      .describe("The id of one of YOUR workflows to save a new version of it (its version goes up). Absent = a new workflow. A system workflow's id (builtin:<slug>) saves a COPY of it as the owner's (version 1, the answer's copiedFrom) — edit the copy (its id) from then on; the system one never changes."),
  },
  delete_workflow: {
    id: workflowRefZ.describe('A system workflow ("builtin:video" …) — hidden for the owner — or the id (or slug) of one of the owner\'s — archived.'),
    confirm: z
      .boolean()
      .optional()
      .describe("true = do it. Without it nothing changes: the answer says what would happen."),
  },
  restore_workflow: {
    ref: workflowRefZ.describe('The hidden system workflow to show again: "builtin:video" (builtin:image / builtin:upscale / builtin:carousel).'),
  },
  export_workflow: {
    id: workflowRefZ.optional().describe('The workflow to export: "builtin:<slug>" or the id list_workflows answers.'),
    slug: workflowRefZ.optional().describe("Or one of your workflows by its slug."),
  },
  import_workflow: {
    file: z
      .union([z.record(z.unknown()), z.string().max(400_000)])
      .describe("An exported workflow file — the object export_workflow answered as `file` ({schema: 1, app, exportedAt, definition}), or its JSON text. It is checked like validate_workflow, then saved as a new workflow of yours."),
  },
  run_workflow: {
    id: workflowRefZ.optional().describe('Which workflow: "builtin:video" (builtin:image / builtin:upscale / builtin:carousel) or the id of one of yours. Give exactly one of id, slug, definition — or only preset_id.'),
    slug: workflowRefZ.optional().describe("Or one of your workflows by its slug."),
    definition: z
      .record(z.unknown())
      .optional()
      .describe("Or a definition to run as is, without saving it (validated first; validate_workflow shows the same problems for free)."),
    inputs: valuesZ("The values").optional(),
    items: itemsZ.optional(),
    concurrency: z
      .number()
      .int()
      .min(1)
      .max(WORKFLOW_LIMITS.maxConcurrency)
      .optional()
      .describe(
        `A batch: how many items run at once. Default ${WORKFLOW_LIMITS.defaultConcurrency} (${WORKFLOW_LIMITS.defaultConcurrency} at a time when you leave it out), ` +
          `at most ${WORKFLOW_LIMITS.maxConcurrency}, at least 1.`,
      ),
    preset_id: uuid("preset_id").optional().describe("Start from a saved preset's values (list_presets); `inputs` override them. Alone it names the workflow too."),
    character_id: uuid("character_id").optional().describe("The character this run is for (an id from list_characters) — recorded on the run and its jobs; it does not change the inputs."),
    note: noteZ,
    stop_after: z
      .string()
      .max(80)
      .optional()
      .describe('Pause the run once this step is done (its key, e.g. "prompt" — the system Video\'s "Assemble the Wan prompt") — to read the prompts and every LLM request / response before anything paid starts; continue_run starts the rest.'),
    dry_run: dryRunZ,
    allow_repeat: allowRepeatZ,
    full: fullZ,
  },
  get_run: {
    id: runIdZ,
    full: fullZ,
  },
  wait_for_run: {
    id: runIdZ,
    full: fullZ,
    timeout_seconds: z
      .number()
      .int()
      .min(1)
      .max(WAIT_RUN_MAX_SECONDS)
      .default(WAIT_RUN_DEFAULT_SECONDS)
      .describe(
        `How long to wait at most (1–${WAIT_RUN_MAX_SECONDS} s, default ${WAIT_RUN_DEFAULT_SECONDS}). With 47 s or more a paid step that is waiting starts ` +
          "in this call; with less the server starts it within a minute. While timed_out is true, call again.",
      ),
  },
  list_runs: {
    status: z
      .enum(RUN_STATUSES)
      .optional()
      .describe("Only runs in this state: queued, running, paused (waiting for continue_run), done, failed or cancelled."),
    limit: z.number().int().min(1).max(100).default(20).describe("How many (newest first), 1–100, default 20."),
  },
  cancel_run: {
    id: runIdZ,
    full: fullZ,
    confirm: z
      .boolean()
      .optional()
      .describe("Required to cancel: pass confirm: true. Without it nothing is cancelled — the answer says what is in flight (jobs already sent finish and are billed), what would stop, and the exact call to make."),
  },
  continue_run: {
    id: runIdZ,
    full: fullZ,
  },
  save_preset: {
    workflow: workflowRefZ.describe('The workflow the values are for: "builtin:<slug>" or the id (or slug) of one of yours.'),
    name: z.string().trim().min(1).max(WORKFLOW_LIMITS.nameMax).describe('The preset\'s name, e.g. "Elena · beach reels 480p".'),
    values: valuesZ("The values to keep"),
    character_id: uuid("character_id").optional().describe("The character these values are for (list_characters) — runs of the preset record it."),
  },
  list_presets: {
    workflow: workflowRefZ.optional().describe('Only the presets of this workflow ("builtin:<slug>" or one of yours). Absent = every preset.'),
  },
  run_preset: {
    id: uuid("id").describe("The preset's id (list_presets)."),
    overrides: valuesZ("Values that replace the preset's for this run").optional(),
    items: itemsZ.optional(),
    note: noteZ,
    dry_run: dryRunZ,
    allow_repeat: allowRepeatZ,
    full: fullZ,
  },
} as const;

// ── shared reads ─────────────────────────────────────────────────────────────────────────────────────────────
type RunArgs = {
  ref?: string;
  definition?: Obj;
  inputs?: Obj;
  items?: Obj[];
  concurrency?: number;
  presetId?: string;
  characterId?: string;
  note?: string;
  stopAfter?: string;
  dryRun?: boolean;
  allowRepeat?: boolean;
  /** R1: the answer's every step (full) instead of the compact one */
  full?: boolean;
};

const skipped = (row: { id: string; status: string }): Obj => ({
  skipped: true,
  id: row.id,
  status: row.status,
  reason:
    `The same workflow with the same values was started moments ago (run ${row.id}, ${row.status}); nothing new was started. ` +
    "Follow that one with wait_for_run / get_run; pass allow_repeat: true for a deliberate second run.",
  next: RUN_NEXT,
});
/** the store's 409 on a run id taken at the insert (code 23505), or the database's own words for it */
const isDuplicateError = (e: unknown) =>
  (!!e && typeof e === "object" && (e as { code?: unknown }).code === "23505") || /duplicate key|23505|exists already|already exists/i.test(wordsOf(e));

/** read.ts answer() with the engine's errors in words: the store's caller errors (WorkflowStoreError 400 / 404 / 409 —
 *  "You have a workflow with the slug …") are refusals like ours, not server failures; every error's words lose any
 *  provider's name. */
function answerW(tool: string, work: () => Promise<Obj>) {
  return answer(tool, async () => {
    try {
      return await work();
    } catch (e) {
      if (e instanceof McpRefusal) throw e;
      const status = !!e && typeof e === "object" ? (e as { status?: unknown }).status : undefined;
      if (typeof status === "number" && status >= 400 && status < 500) throw new McpRefusal(clean(wordsOf(e)));
      throw new Error(clean(wordsOf(e)));
    }
  });
}

export function registerWorkflows(server: McpServer, ctx: McpCtx, deps: Partial<WorkflowsDeps> = {}): void {
  /** answerW() + the guard's claims closed when the call ends (phase-aw, Hairline E3 — guard.ts releasing; Fable's glue
   *  2026-10-13): continue_run's claim has no row to cover it, and a deleted run un-covers run_workflow's — without this
   *  each held a job slot for 6 min. */
  const paidW = releasing(ctx.guard, answerW);
  const base: WorkflowsDeps = { ...DEFAULTS, ...deps };
  let loaded: WorkflowsDeps | null = null;
  /** the deps with the pure parts loaded (once per request) */
  const D = async (): Promise<WorkflowsDeps> => (loaded ??= await withPure(base, deps));
  const deadlineOf = (started: number) => ctx.deadlineMs ?? started + DEFAULT_BUDGET_MS;

  async function resolveRef(d: WorkflowsDeps, ref: string): Promise<WorkflowRef> {
    const r = await d.resolveWorkflowRef(ctx.admin, ctx.userId, ref.trim(), await d.builtins());
    if (!r) throw new McpRefusal(WORKFLOW_WORDS.noSuchWorkflow(ref.trim()));
    return r;
  }

  /** the sub-workflows a definition names (steps of kind "workflow"), read ahead so validateDefinition's resolver is sync */
  async function subWorkflows(d: WorkflowsDeps, def: unknown): Promise<(ref: string) => WorkflowDefinition | null> {
    const found = new Map<string, WorkflowDefinition | null>();
    const b = await d.builtins();
    const visit = async (x: unknown, depth: number): Promise<void> => {
      if (depth > WORKFLOW_LIMITS.maxWorkflowDepth || !isObj(x) || !Array.isArray(x.steps)) return;
      for (const s of x.steps) {
        if (!isObj(s) || s.kind !== "workflow" || !isObj(s.with) || typeof s.with.workflow !== "string") continue;
        const ref = s.with.workflow;
        if (found.has(ref)) continue;
        const r = await d.resolveWorkflowRef(ctx.admin, ctx.userId, ref, b);
        found.set(ref, r?.definition ?? null);
        if (r) await visit(r.definition, depth + 1);
      }
    };
    await visit(def, 0);
    return (ref) => found.get(ref) ?? null;
  }

  async function validated(d: WorkflowsDeps, def: unknown, registry: NodeRegistry, sampleInputs?: Obj): Promise<ValidationResult> {
    const resolveWorkflow = await subWorkflows(d, def);
    // resolveShapes (slice AD): an adaptive step is checked against its model's exact ports (the model node reads the
    // model's schema — cached in-process)
    return d.validateDefinition(def, registry, { ...(sampleInputs ? { sampleInputs } : {}), resolveWorkflow, userId: ctx.userId, ownerIds: ownerSetOf(ctx), resolveShapes: true });
  }

  async function requireCharacter(d: WorkflowsDeps, id: string): Promise<string> {
    const cid = id.toLowerCase();
    if (!(await d.ownsCharacter(ctx.admin, ctx.userId, cid))) {
      throw new McpRefusal("Refused: no character with that id in your account (list_characters has the ids). Nothing was run or saved.");
    }
    return cid;
  }

  async function readView(d: WorkflowsDeps, id: string): Promise<RunViewPlus | null> {
    const run = await d.getRun(ctx.admin, ctx.userId, id);
    if (!run) return null;
    const [steps, children] = await Promise.all([
      d.getSteps(ctx.admin, run.id),
      run.items ? d.listChildren(ctx.admin, run.id) : Promise.resolve(undefined),
    ]);
    const view = d.runView(run, steps, children);
    // RAW (S5): a script step's inputs as it ran with them — the step row's resolved fields (StepView has none)
    const rowInputs = new Map(steps.map((r) => [`${r.key}#${r.map_index ?? ""}`, r.inputs ?? null]));
    // E1: the jobs — the paid steps' (their references) and, for a batch, every item's (the children map); a read
    // that fails leaves them out (the run itself still answers)
    let links = new Map<string, string[]>();
    let jobs = new Map<string, Store.JobBrief>();
    try {
      if (children?.length) links = await d.readChildLinks(ctx.admin, children.map((c) => c.id));
      const ids = [...steps.flatMap((r) => [...(r.generation_id ? [r.generation_id] : []), ...(r.generation_ids ?? [])]), ...[...links.values()].flat()];
      if (ids.length) jobs = await d.readJobBriefs(ctx.admin, ctx.userId, ids);
    } catch (e) {
      console.error(`mcp workflows: the run's jobs were not read: ${wordsOf(e)}`);
    }
    const refsOf = (sv: StepView): Record<string, unknown> | null => {
      const first = sv.generationId ?? sv.generationIds?.[0] ?? null;
      return first ? (jobs.get(first)?.references ?? null) : null;
    };
    return {
      ...view,
      links,
      jobs,
      steps: (view.steps ?? []).map((sv): StepViewWithInputs => {
        const withInputs: StepViewWithInputs = sv.kind === "script" && !("inputs" in sv) ? { ...sv, inputs: rowInputs.get(`${sv.key}#${sv.mapIndex ?? ""}`) ?? null } : sv;
        const references = refsOf(sv);
        return references ? { ...withInputs, references } : withInputs;
      }),
    };
  }
  /** R1: the run a short id names (a uuid as given) — no match / two matches refused in words */
  async function runIdOf(d: WorkflowsDeps, raw: string): Promise<string> {
    try {
      return await d.resolveRunId(ctx.admin, ctx.userId, raw);
    } catch (e) {
      if (e instanceof IdError) throw new McpRefusal(e.message);
      throw e;
    }
  }
  async function requireView(d: WorkflowsDeps, id: string): Promise<RunViewPlus> {
    const v = await readView(d, id);
    if (!v) throw new McpRefusal(`No run "${id}" in this account (list_runs has yours).`);
    return v;
  }

  /** a nudge for this run (due or not — tick.ts's runId) and this user's due runs: the settles and the minute tick keep
   *  runs going on their own, this only speeds them up — a failure is logged, never the answer */
  async function nudge(d: WorkflowsDeps, runId: string, budgetMs: number): Promise<void> {
    if (budgetMs < 1_000) return;
    try {
      await d.advanceDueRuns(ctx.admin, { userId: ctx.userId, runId, budgetMs, source: "mcp" });
    } catch (e) {
      console.error(`mcp workflows: advanceDueRuns failed: ${wordsOf(e)}`);
    }
  }

  // ── run_workflow / run_preset: THE ORDER ──
  async function runCore(a: RunArgs): Promise<Obj> {
    const d = await D();
    const started = d.now();
    // ── 1. reads only ──
    const preset = a.presetId ? await d.getPreset(ctx.admin, ctx.userId, a.presetId) : null;
    if (a.presetId && !preset) throw new McpRefusal(`No preset "${a.presetId}" in this account (list_presets has yours).`);
    const presetRef = preset ? (preset.workflow_id ?? preset.workflow_slug) : null;
    if (a.ref && a.definition) throw new McpRefusal("Give one of id, slug or definition — not both. Nothing was run.");
    if (!a.ref && !a.definition && !presetRef) {
      throw new McpRefusal('Say which workflow: id or slug ("builtin:video" …; list_workflows has them), a definition, or a preset_id. Nothing was run.');
    }
    if (preset && a.definition) throw new McpRefusal("A preset runs its own workflow — give preset_id without a definition. Nothing was run.");
    const registry = await d.registry();
    let wf: WorkflowRef;
    let checked: ValidationResult;
    if (a.definition) {
      checked = await validated(d, a.definition, registry);
      if (!checked.ok) throw notValid(checked.errors);
      wf = { id: null, slug: null, name: checked.definition.name, version: checked.definition.version, definition: checked.definition };
    } else {
      const found = await resolveRef(d, (a.ref ?? presetRef)!);
      if (preset && a.ref) {
        const fromPreset = await resolveRef(d, presetRef!);
        if (refOf(fromPreset) !== refOf(found)) {
          throw new McpRefusal(`Preset "${preset.name}" is for ${refOf(fromPreset)}, not ${refOf(found)}. Nothing was run.`);
        }
      }
      checked = await validated(d, found.definition, registry);
      if (!checked.ok) throw notValid(checked.errors);
      wf = { ...found, definition: checked.definition };
    }
    const def = checked.definition;
    const characterId = a.characterId ? await requireCharacter(d, a.characterId) : (preset?.character_id ?? null);

    // the values: the preset's, then the agent's over them; unknown keys refused, defaults filled (a batch: per item)
    const merged: Obj = { ...(preset?.values ?? {}), ...(a.inputs ?? {}) };
    const given = a.items ?? [];
    if (given.length > WORKFLOW_LIMITS.maxItems) throw new McpRefusal(WORKFLOW_WORDS.tooManyItems);
    // E1: an item's `label` (not an input of the workflow) names the item — kept on its run (params.label), not a value
    const keys = new Set(def.inputs.map((i) => i.key));
    const labelBad: string[] = [];
    const itemMeta: { label: string | null; keys: string[] }[] = [];
    const items = given.map((it, i) => {
      if (keys.has("label") || !("label" in it)) {
        itemMeta.push({ label: null, keys: Object.keys(it) });
        return it;
      }
      const { label, ...rest } = it;
      if (label !== null && label !== undefined && (typeof label !== "string" || label.length > ITEM_LABEL_MAX)) {
        labelBad.push(`items[${i}].label: a short text (≤ ${ITEM_LABEL_MAX} characters)`);
      }
      itemMeta.push({ label: typeof label === "string" && label.trim() ? label.trim() : null, keys: Object.keys(rest) });
      return rest;
    });
    if (labelBad.length) throw new McpRefusal(`Not run — fix these:\n${problemLines(labelBad)}`);
    // V1 (2026-10-14): the one-call Video's body — an item (or the run) whose own values give no body input gets its
    // character's saved look, else picture only (src/lib/bodyLook.ts withSavedLooks — the run route calls the same)
    const looked = await withSavedLooks({
      inputs: def.inputs, values: a.inputs ?? {}, items, base: preset?.values ?? null, characterId,
      read: (ids) => d.savedLooks(ctx.admin, ctx.userId, ids),
    });
    Object.assign(merged, looked.values);
    items.splice(0, items.length, ...looked.items);
    let values: Obj;
    const itemValues: Obj[] = [];
    if (items.length) {
      const unknown = items.flatMap((it, i) => Object.keys(it).filter((k) => !keys.has(k)).map((k) => `items[${i}].${k}: not an input of this workflow`));
      if (unknown.length) throw new McpRefusal(`Not run — fix these:\n${problemLines(unknown)}`);
      const problems: string[] = [];
      items.forEach((it, i) => {
        const pv = d.presetValuesFor(def, { ...merged, ...it }, { mode: "run" });
        if (pv.ok) itemValues.push(pv.values);
        else problems.push(...pv.errors.map((e) => `items[${i}] ${problemText(e)}`));
      });
      if (problems.length) throw new McpRefusal(`Not run — fix these:\n${problemLines(problems)}`);
      values = merged;
    } else {
      const pv = d.presetValuesFor(def, merged, { mode: "run" });
      if (!pv.ok) throw new McpRefusal(`Not run — fix these:\n${problemLines(pv.errors)}\n(get_workflow lists the inputs.)`);
      values = pv.values;
    }
    if (a.stopAfter && !def.steps.some((s) => s.key === a.stopAfter)) {
      throw new McpRefusal(`Not run: stop_after "${a.stopAfter}" is not a step of this workflow (its steps: ${def.steps.map((s) => s.key).join(", ")}).`);
    }
    // QP1: the price list's estimate, each paid model step then quoted on the owner's key — the dry run, the cap check
    // and the stamped cost.estimatedUsd all take the quoted sum
    const est = await d.quoteRun(ctx.admin, ctx.userId, await d.estimateRun(def, values, itemValues, registry), { def, inputs: values, items: itemValues });
    const ref = refOf(wf);
    // PK1: every provider the run will bill needs the owner's own key — named in a dry run, refused before any row
    const missing = await d.missingKeys(ctx.admin, ctx.userId, providersOfRun(def.steps, values, itemValues));
    if (a.dryRun) {
      return {
        dry_run: true,
        ...(missing.length ? { missing_keys: missing, ready: false } : {}),
        workflow: { ref, name: wf.name, version: wf.version },
        inputs: echoInputs(values),
        ...(itemValues.length ? { items: itemValues.map((v) => echoInputs(v)) } : {}),
        ...(preset ? { preset_id: preset.id } : {}),
        character_id: characterId,
        order: checked.order,
        steps: stepsLine(def, registry),
        estimate: estimateView(est),
        ...(a.stopAfter ? { stop_after: a.stopAfter } : {}),
        note: "Nothing was run.",
      };
    }
    if (missing.length) throw new McpRefusal(`${missingKeysWords(missing)}\nNothing was run.`);
    let id = d.freshId();
    if (!a.allowRepeat) {
      const claimRef = ref ?? `def:${sha256(canonicalJson(def))}`;
      const ids = claimIds(["workflow", ctx.userId, claimRef, sha256(canonicalJson({ inputs: values, items: itemValues }))], started);
      const rows = (await Promise.all([d.getRun(ctx.admin, ctx.userId, ids.current), d.getRun(ctx.admin, ctx.userId, ids.previous)])).filter(
        (r): r is WorkflowRunRow => !!r,
      );
      // a cancelled run is over like a failed one: the same values may run again (under a fresh id)
      const decided = claimDecision(
        rows.map((r) => ({ id: r.id, status: r.status === "cancelled" ? "failed" : r.status, created_at: r.created_at })),
        ids,
        d.freshId,
      );
      if ("skip" in decided) return skipped(rows.find((r) => r.id === decided.skip.id) ?? decided.skip);
      id = decided.id;
    }

    // ── 2. the token's guard ──
    await ctx.guard.assertSlot();
    await ctx.guard.assertCanSpend(est.usd, "workflow run");

    // ── 3. the run (its row is the first write), then up to 40 s of it here ──
    let run: WorkflowRunRow;
    try {
      run = await d.createRun(ctx.admin, {
        id,
        userId: ctx.userId,
        workflow: wf,
        inputs: values,
        ...(itemValues.length ? { items: itemValues, itemMeta } : {}),
        ...(a.concurrency ? { concurrency: a.concurrency } : {}),
        presetId: preset?.id ?? null,
        characterId,
        params: { via: ctx.guard.stamp().via, note: a.note ?? null, source: "mcp" },
        stopAfter: a.stopAfter ?? null,
        estimate: est,
        // TM1: the token's person (team.ts actorOf — null before phase-by)
        ...(actorOf(ctx) ? { startedBy: actorOf(ctx) } : {}),
      });
    } catch (e) {
      if (!a.allowRepeat && isDuplicateError(e)) return skipped({ id, status: "running" });
      throw e;
    }
    const budgetMs = Math.min(RUN_ADVANCE_MS, deadlineOf(started) - d.now() - MARGIN_MS);
    let advanced = false;
    if (budgetMs >= 2_000) {
      try {
        await d.advanceRun(ctx.admin, run.id, { budgetMs, source: "mcp" });
        advanced = true;
      } catch (e) {
        console.error(`mcp run_workflow: advanceRun failed: ${wordsOf(e)}`); // the run exists; the tick takes it
      }
    }
    const view = (await readView(d, run.id)) ?? d.runView(run, [], run.items ? [] : undefined);
    return {
      id: view.id,
      // R1: the app's short id (get_run / wait_for_run / get_job take it) and the steps only with full: true
      short_id: runShortId(view.id),
      status: view.status,
      workflow: { ref, name: wf.name, version: wf.version },
      ...(a.full ? { steps: (view.steps ?? []).map(stepView) } : {}),
      ...(view.children ? { children: view.children.length } : {}),
      counts: view.counts,
      estimate: estimateView(est),
      ...(a.note ? { note: a.note } : {}),
      ...(a.stopAfter ? { stop_after: a.stopAfter } : {}),
      next: RUN_NEXT,
      hint: advanced ? RUN_HINT : `The run is created; the server starts it within a minute. ${RUN_HINT}`,
    };
  }

  // ── the tools ──
  server.registerTool(
    "list_workflows",
    {
      title: "List workflows",
      description:
        "The workflows you can run for the owner: the four SYSTEM workflows — builtin:video (a Wan 3.0 Prime video of a character from a clip, the " +
        "Studio's Video), builtin:image (a character into a photo), builtin:upscale, builtin:carousel; read-only originals: your first edit " +
        "saves a copy of the owner's — and the owner's saved ones. Each: ref (what get_workflow / run_workflow take), name, description, version, " +
        "read_only, inputs (keys), steps [{key, kind, title, paid; an llm step: model + name \"<title> · <model>\"}], line (the calls in order: " +
        "\"Who is who · Gemini 3.8 Flash → Wan 3.0 Prime + 7 free steps\"). include_hidden: true adds the system workflows the owner hid (hidden: true). " +
        "nodes: true also lists every step kind with its fields and outputs (to write your own — the script kind with its rules, the llm " +
        "kind with its request / response); nodes: true + model: \"<id>\" (or worker) answers " +
        "the adaptive kinds' exact ports for that model — an llm step has an images / video / audio port only when its model reads them. " +
        "Free, reads only. Next: get_workflow(ref) " +
        "for the definition whole (every prompt and script) and its inputs as a form, then run_workflow (dry_run: true prices it, free).",
      inputSchema: WORKFLOW_SHAPES.list_workflows,
      annotations: { readOnlyHint: true },
    },
    async (args) =>
      answerW("list_workflows", async () => {
        const d = await D();
        const [b, registry, saved, hiddenSlugs] = await Promise.all([
          d.builtins(),
          d.registry(),
          d.listWorkflows(ctx.admin, ctx.userId),
          d.hiddenSystemSlugs(ctx.admin, ctx.userId),
        ]);
        const line = (def: WorkflowDefinition) => ({
          inputs: def.inputs.map((i) => i.key),
          steps: stepsLine(def, registry),
          line: callsLine(def, registry),
        });
        const hiddenSet = new Set<string>(hiddenSlugs);
        const system = Object.entries(b).map(([slug, def]) => ({ slug, def, hidden: hiddenSet.has(slug) }));
        const hiddenCount = system.filter((x) => x.hidden).length;
        const builtins = system
          .filter((x) => args.include_hidden === true || !x.hidden)
          .map(({ slug, def, hidden }) => ({
            ref: `${BUILTIN_PREFIX}${slug}`,
            name: def.name,
            ...(def.description ? { description: clean(def.description) } : {}),
            version: def.version,
            system: true,
            read_only: true,
            ...(hidden ? { hidden: true } : {}),
            ...line(def),
          }));
        const mine = saved
          .filter((w) => !w.archived_at)
          .map((w) => ({
            ref: w.id,
            id: w.id,
            slug: w.slug,
            name: w.name,
            ...(w.definition?.description ? { description: w.definition.description } : {}),
            version: w.version,
            read_only: false,
            created_by: w.created_by,
            updated_at: w.updated_at,
            ...line(w.definition),
          }));
        const systemWords =
          `${builtins.length} system workflow${builtins.length === 1 ? "" : "s"}` +
          (hiddenCount
            ? args.include_hidden === true
              ? ` (${hiddenCount} hidden)`
              : ` (+ ${hiddenCount} hidden — include_hidden: true lists ${hiddenCount === 1 ? "it" : "them"}, restore_workflow shows ${hiddenCount === 1 ? "it" : "them"} again)`
            : "");
        return {
          builtins,
          workflows: mine,
          count: builtins.length + mine.length,
          hidden: hiddenCount,
          ...(args.nodes ? { nodes: await nodesListing(registry, { model: args.model, worker: args.worker }) } : {}),
          note:
            `${systemWords} and ${mine.length} of the owner's. A system workflow is read-only: save_workflow with its id saves a copy of the owner's. ` +
            "get_workflow(ref) shows a definition whole (every prompt and script) and its inputs; run_workflow runs one (dry_run: true prices it, free)." +
            (!args.nodes
              ? " nodes: true lists the step kinds you can use in your own."
              : args.model || args.worker
                ? ` nodes: the adaptive kinds' exact ports for ${[args.model ? `model ${clean(args.model)}` : "", args.worker ? `worker ${args.worker}` : ""].filter(Boolean).join(" and ")} (problems where it is not one of a kind's).`
                : " The adaptive kinds (llm, model, gpu) show their base ports — pass model / worker for a model's exact ones."),
        };
      }),
  );

  server.registerTool(
    "get_workflow",
    {
      title: "Get workflow",
      description:
        "One workflow: definition (the engine's JSON exactly as stored and WHOLE — every system text, user text and script in full; edit it " +
        "and save_workflow it), calls (every llm step — model, system, user or parts, files, response_format's name, temperature, reasoning; " +
        "\"<from step x>\" where a field is wired to an earlier step), scripts (every script step — its input and output keys and its length; " +
        "the code is in definition), form (its inputs: key, type, required, default, options, min / max, how to give a value, description — " +
        "what run_workflow's `inputs` take), steps, line, outputs, estimate (with the defaults; dry_run prices your values). System " +
        "workflows: id \"builtin:video\" etc. — save_workflow with that id saves a copy of the owner's. Free, reads only.",
      inputSchema: WORKFLOW_SHAPES.get_workflow,
      annotations: { readOnlyHint: true },
    },
    async (args) =>
      answerW("get_workflow", async () => {
        const ref = args.id ?? args.slug;
        if (!ref || (args.id && args.slug)) throw new McpRefusal('Give one of id or slug ("builtin:video", or one of yours from list_workflows).');
        const d = await D();
        const [wf, registry] = await Promise.all([resolveRef(d, ref), d.registry()]);
        const systemSlug = wf.id === null && wf.slug ? builtinSlugOf(wf.slug) : null;
        const hidden = systemSlug ? (await d.hiddenSystemSlugs(ctx.admin, ctx.userId)).includes(systemSlug) : false;
        let estimate: Obj | null = null;
        try {
          const v = await validated(d, wf.definition, registry);
          if (v.ok) {
            const defaults = d.presetValuesFor(v.definition, {});
            estimate = estimateView(await d.estimateRun(v.definition, defaults.ok ? defaults.values : {}, [], registry));
          }
        } catch {
          estimate = null; // the price is a convenience: the definition still answers
        }
        return {
          ref: refOf(wf),
          id: wf.id,
          slug: wf.slug,
          name: wf.name,
          version: wf.version,
          ...(systemSlug ? { system: true } : {}),
          read_only: wf.id === null,
          ...(hidden ? { hidden: true } : {}),
          definition: wf.definition,
          calls: callsView(wf.definition, registry),
          scripts: scriptsView(wf.definition),
          form: formView(wf.definition),
          steps: stepsLine(wf.definition, registry),
          line: callsLine(wf.definition, registry),
          outputs: wf.definition.outputs.map((o) => ({ key: o.key, from: o.from, ...(o.type ? { type: o.type } : {}) })),
          estimate,
          note:
            (wf.id === null
              ? `${WORKFLOW_WORDS.builtinReadOnly} save_workflow {id: "${refOf(wf)}", definition} saves it (your edit) as a copy of the owner's. ` +
                (hidden ? "The owner hid it (restore_workflow shows it again); it still runs. " : "")
              : "") +
            "run_workflow {id, inputs} runs it — dry_run: true first prices your values, free.",
        };
      }),
  );

  server.registerTool(
    "validate_workflow",
    {
      title: "Validate workflow",
      description:
        "Check a workflow definition without saving or running it (free): valid true with the steps in the order they run and the estimate, " +
        "or valid false with EVERY problem and where it is ({path: \"steps[2].with.clip\", message}). sample_inputs checks values too. " +
        DEFINITION_HELP,
      inputSchema: WORKFLOW_SHAPES.validate_workflow,
      annotations: { readOnlyHint: true },
    },
    async (args) =>
      answerW("validate_workflow", async () => {
        const d = await D();
        const registry = await d.registry();
        const v = await validated(d, args.definition, registry, args.sample_inputs as Obj | undefined);
        const notes = v.notes?.length ? { notes: problemsView(v.notes) } : {};
        if (!v.ok) {
          return { valid: false, errors: problemsView(v.errors), ...notes, note: WORKFLOW_WORDS.notValid(v.errors.length).replace("; nothing was run", "") };
        }
        let estimate: Obj | null = null;
        try {
          const pv = d.presetValuesFor(v.definition, (args.sample_inputs as Obj | undefined) ?? {});
          estimate = estimateView(await d.estimateRun(v.definition, pv.ok ? pv.values : {}, [], registry));
        } catch {
          estimate = null;
        }
        return {
          valid: true,
          order: v.order,
          steps: v.definition.steps.length,
          estimate,
          ...notes,
          note: "Valid. save_workflow keeps it; run_workflow {definition} runs it as is (dry_run: true prices it, free).",
        };
      }),
  );

  server.registerTool(
    "save_workflow",
    {
      title: "Save workflow",
      description:
        "Save a workflow definition as the owner's (checked first: every problem with its path, nothing saved). Without id a new workflow; " +
        "with the id of one of the owner's, a new version of it (its runs keep the version they ran). A system workflow's id " +
        "(builtin:<slug>) saves a COPY of it as the owner's — get_workflow builtin:<slug> → edit the definition → save_workflow {id: " +
        "\"builtin:<slug>\", definition} → {id, slug, name, version: 1, copiedFrom, note}; edit the copy (its id) from then on — the system " +
        "one never changes. Answers {id, slug, name, version}. Free.",
      inputSchema: WORKFLOW_SHAPES.save_workflow,
      annotations: { destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async (args) =>
      answerW("save_workflow", async () => {
        const d = await D();
        // copy-on-edit (SL, 2026-10-07 — Daniel: "a system library … you can save your own"): a system workflow's id
        // saves the definition as a NEW workflow of the owner's; the system one never changes
        const copyOf = args.id && isBuiltinRef(args.id.trim()) ? args.id.trim() : null;
        if (copyOf) {
          const slug = builtinSlugOf(copyOf);
          if (!slug || !(await d.builtins())[slug]) throw new McpRefusal(WORKFLOW_WORDS.noSuchWorkflow(copyOf));
        }
        const registry = await d.registry();
        const v = await validated(d, args.definition, registry);
        if (!v.ok) throw new McpRefusal(`Not saved — ${v.errors.length} ${v.errors.length === 1 ? "problem" : "problems"}:\n${problemLines(v.errors)}`);
        const parsed = WorkflowDefinitionSchema.safeParse(args.definition);
        if (!parsed.success) throw new McpRefusal(`Not saved: ${clean(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "))}`);
        if (copyOf) {
          const ref = `${BUILTIN_PREFIX}${builtinSlugOf(copyOf)}`;
          const row = await d.saveWorkflow(ctx.admin, { userId: ctx.userId, definition: parsed.data, createdBy: "agent", copyOf: ref });
          return {
            id: row.id,
            ref: row.id,
            slug: row.slug,
            name: row.name,
            version: row.version,
            saved: "copy",
            copiedFrom: ref,
            note: `${SYSTEM_WORDS.copied(row.name)} Edit the copy (id ${row.id}) from now on; ${ref} stays as it was.`,
            next: "run_workflow {id} (dry_run: true prices it, free); save_preset keeps values for it.",
          };
        }
        let existing: WorkflowRow | null = null;
        if (args.id) {
          existing = await d.getWorkflow(ctx.admin, ctx.userId, args.id.trim());
          if (!existing || existing.archived_at) throw new McpRefusal(WORKFLOW_WORDS.noSuchWorkflow(args.id.trim()));
        }
        // a taken slug / a save racing another: the store's words (409) come back as they are
        const row = await d.saveWorkflow(ctx.admin, {
          userId: ctx.userId,
          ...(existing ? { id: existing.id } : {}),
          definition: parsed.data,
          createdBy: "agent",
        });
        return {
          id: row.id,
          ref: row.id,
          slug: row.slug,
          name: row.name,
          version: row.version,
          saved: existing ? "new version" : "new workflow",
          next: "run_workflow {id} (dry_run: true prices it, free); save_preset keeps values for it.",
        };
      }),
  );

  server.registerTool(
    "delete_workflow",
    {
      title: "Delete workflow",
      description:
        "Take a workflow out of the owner's library. A system workflow (builtin:<slug>) is HIDDEN for the owner — nothing is deleted; " +
        "restore_workflow brings it back (it still runs by its ref, its presets stay). One of the owner's own is ARCHIVED — it leaves the " +
        "list, its runs stay (get_run reads them), its slug is free again. Without confirm: true nothing changes: the answer says what " +
        "would happen. Free.",
      inputSchema: WORKFLOW_SHAPES.delete_workflow,
      annotations: { destructiveHint: true, idempotentHint: true, openWorldHint: false },
    },
    async (args) =>
      answerW("delete_workflow", async () => {
        const d = await D();
        const ref = args.id.trim();
        if (isBuiltinRef(ref)) {
          const slug = builtinSlugOf(ref);
          const def = slug ? (await d.builtins())[slug] : undefined;
          if (!slug || !def) throw new McpRefusal(WORKFLOW_WORDS.noSuchWorkflow(ref));
          const sysRef = `${BUILTIN_PREFIX}${slug}`;
          const name = clean(def.name);
          if (args.confirm !== true) {
            return {
              ref: sysRef,
              name,
              hidden: false,
              confirm_needed: true,
              note:
                `Nothing was hidden. delete_workflow {id: "${sysRef}", confirm: true} hides ${name} for the owner — nothing is deleted: ` +
                "restore_workflow brings it back, it still runs by its ref and its presets stay.",
            };
          }
          await d.hideSystemWorkflow(ctx.admin, ctx.userId, slug, def, d.now);
          return {
            ref: sysRef,
            name,
            hidden: true,
            note: `${name} is hidden for the owner; restore_workflow {ref: "${sysRef}"} brings it back; nothing is deleted.`,
          };
        }
        const row = await d.getWorkflow(ctx.admin, ctx.userId, ref);
        if (!row || row.archived_at) throw new McpRefusal(WORKFLOW_WORDS.noSuchWorkflow(ref));
        if (args.confirm !== true) {
          return {
            id: row.id,
            name: row.name,
            archived: false,
            confirm_needed: true,
            note:
              `Nothing was deleted. delete_workflow {id: "${row.id}", confirm: true} archives "${row.name}": it leaves the owner's list, ` +
              "its runs stay (get_run reads them), its presets stay but no longer run it, and its slug is free again.",
          };
        }
        if (!(await d.archiveWorkflow(ctx.admin, ctx.userId, row.id))) throw new McpRefusal(WORKFLOW_WORDS.noSuchWorkflow(ref));
        return { id: row.id, name: row.name, archived: true, note: `"${row.name}" is archived; its runs stay.` };
      }),
  );

  server.registerTool(
    "restore_workflow",
    {
      title: "Restore workflow",
      description:
        "Show a system workflow the owner hid (delete_workflow) again: ref \"builtin:<slug>\". Answers {ref, name, restored} — restored " +
        "false when it was not hidden. Only system workflows are restored. Free.",
      inputSchema: WORKFLOW_SHAPES.restore_workflow,
      annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) =>
      answerW("restore_workflow", async () => {
        const d = await D();
        const ref = args.ref.trim();
        if (!isBuiltinRef(ref)) {
          throw new McpRefusal(`Only a system workflow (builtin:<slug>) is restored — "${ref}" is not one. Nothing changed.`);
        }
        const slug = builtinSlugOf(ref);
        const def = slug ? (await d.builtins())[slug] : undefined;
        if (!slug || !def) throw new McpRefusal(WORKFLOW_WORDS.noSuchWorkflow(ref));
        const r = await d.restoreSystemWorkflow(ctx.admin, ctx.userId, slug);
        const name = clean(def.name);
        return {
          ref: `${BUILTIN_PREFIX}${slug}`,
          name,
          restored: r.restored,
          note: r.restored ? `${name} is back in the owner's library.` : `${name} was not hidden — nothing changed.`,
        };
      }),
  );

  server.registerTool(
    "export_workflow",
    {
      title: "Export workflow",
      description:
        "A workflow as a file to keep or share: {schema: 1, app, exportedAt, definition} — the definition only (no values, no ids). " +
        "System workflows export too. import_workflow brings it back (here or in another account). Free, reads only.",
      inputSchema: WORKFLOW_SHAPES.export_workflow,
      annotations: { readOnlyHint: true },
    },
    async (args) =>
      answerW("export_workflow", async () => {
        const ref = args.id ?? args.slug;
        if (!ref || (args.id && args.slug)) throw new McpRefusal('Give one of id or slug ("builtin:video", or one of yours from list_workflows).');
        const d = await D();
        const wf = await resolveRef(d, ref);
        const file = d.exportWorkflow(wf.definition);
        const base = wf.slug ? wf.slug.replace(BUILTIN_PREFIX, "") : (file.definition.slug ?? "workflow");
        return {
          file: file as unknown as Obj,
          filename: `${base}.workflow.json`,
          note: "No values and no ids are in the file. import_workflow {file} saves it as a new workflow.",
        };
      }),
  );

  server.registerTool(
    "import_workflow",
    {
      title: "Import workflow",
      description:
        "Save an exported workflow file (export_workflow's `file`, or its JSON text) as a new workflow of the owner's — checked first like " +
        "validate_workflow (every problem with its path; nothing saved). Answers {id, slug, name, version}. Free.",
      inputSchema: WORKFLOW_SHAPES.import_workflow,
      annotations: { destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async (args) =>
      answerW("import_workflow", async () => {
        let json: unknown = args.file;
        if (typeof json === "string") {
          try {
            json = JSON.parse(json);
          } catch {
            throw new McpRefusal("Not imported: the file is not JSON (pass export_workflow's `file` object, or its text unchanged).");
          }
        }
        const d = await D();
        const registry = await d.registry();
        const own = isObj(json) && isObj(json.definition) ? json.definition : null;
        const v = await d.importWorkflow(json, registry, undefined, { resolveWorkflow: await subWorkflows(d, own), userId: ctx.userId });
        if (!v.ok) throw new McpRefusal(`Not imported — ${v.errors.length} ${v.errors.length === 1 ? "problem" : "problems"}:\n${problemLines(v.errors)}`);
        // the file's own definition is kept (not the expanded copy validation answers): a sub-workflow stays a
        // reference, as save_workflow keeps it
        const parsed = WorkflowDefinitionSchema.safeParse(own);
        const definition = parsed.success ? parsed.data : v.definition;
        const row = await d.saveWorkflow(ctx.admin, { userId: ctx.userId, definition, createdBy: "agent" });
        return {
          id: row.id,
          ref: row.id,
          slug: row.slug,
          name: row.name,
          version: row.version,
          imported: true,
          next: "get_workflow {id} shows its inputs; run_workflow {id} runs it (dry_run: true prices it, free).",
        };
      }),
  );

  server.registerTool(
    "run_workflow",
    {
      title: "Run a workflow",
      description:
        "Run a workflow for the owner — a system workflow (builtin:video …), one of the owner's, a definition as is, or a saved preset. Paid steps " +
        "(videos, pictures, upscales, carousels, models) bill the owner's key; LLM steps ≈ cents. dry_run: true answers the values as they would " +
        "run, every step with its estimate and the total — free, nothing written. The server checks the workflow and the values first (every " +
        "problem listed, nothing run), then the duplicate check, the daily budget (the whole estimate) and the jobs-in-flight limit; then it " +
        "creates the run and starts it. items = a batch (one run per item, ≤ 100). stop_after pauses after a step (continue_run goes on). " +
        "builtin:video reads the clip with ONE Gemini call (who is who); the body is an input, filled from the character's saved look unless the values give it. " +
        "Answers {id, short_id, status, estimate, counts, next} (full: true adds the steps). A created run's paid steps start in " +
        "wait_for_run's first call, else on the server within a minute; the run goes on without you (get_run any time).",
      inputSchema: WORKFLOW_SHAPES.run_workflow,
      annotations: { destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async (args) =>
      paidW("run_workflow", async () => {
        const given = [args.id, args.slug, args.definition].filter((x) => x !== undefined).length;
        if (given > 1) throw new McpRefusal("Give one of id, slug or definition — not both. Nothing was run.");
        return runCore({
          ref: args.id ?? args.slug,
          definition: args.definition as Obj | undefined,
          inputs: args.inputs as Obj | undefined,
          items: args.items as Obj[] | undefined,
          concurrency: args.concurrency,
          presetId: args.preset_id,
          characterId: args.character_id,
          note: args.note,
          stopAfter: args.stop_after,
          dryRun: args.dry_run,
          allowRepeat: args.allow_repeat,
          full: args.full,
        });
      }),
  );

  server.registerTool(
    "get_run",
    {
      title: "Get run",
      description:
        "One run. id = its uuid, its short id (\"5e35\") or a batch item's output id (\"5e35/c-005\"). Compact by default: {id, short_id, " +
        "status (queued · running · paused · done · failed · cancelled), workflow, counts, cost {estimated_usd, llm_usd, paid_usd}, items " +
        "[{id (the output id get_job takes), run_id, label, status, outputs [{url, poster, status, error, job_id}], cost_usd, error}], " +
        "failed_step, error, hint}. full: true = every step {key, kind, status, generation_id, usd, error, outputs; an llm step's request " +
        "and response; a script step's inputs; a paid step's references} and each item's inputs (a string over 20 000 characters is cut). " +
        "While the run is live it first gives it a moment on the server (≤ 10 s). Free.",
      inputSchema: WORKFLOW_SHAPES.get_run,
      annotations: { readOnlyHint: true },
    },
    async (args) =>
      answerW("get_run", async () => {
        const d = await D();
        const started = d.now();
        const id = await runIdOf(d, args.id);
        const first = await d.getRun(ctx.admin, ctx.userId, id);
        if (!first) throw new McpRefusal(`No run "${args.id}" in this account (list_runs has yours).`);
        if (!isTerminalRun(first.status) && first.status !== "paused") {
          await nudge(d, first.id, Math.min(NUDGE_MS, deadlineOf(started) - d.now() - MARGIN_MS));
        }
        return runAnswer(await requireView(d, id), args.full);
      }),
  );

  server.registerTool(
    "wait_for_run",
    {
      title: "Wait for run",
      description:
        "Wait for a run to finish: first it runs the run's next steps on the server — a paid step that is waiting starts here (with the " +
        `default ${WAIT_RUN_DEFAULT_SECONDS} s) — then it re-reads the run every 3 s until it is done, failed, cancelled or paused, or ` +
        `timeout_seconds (≤ ${WAIT_RUN_MAX_SECONDS}) pass. Answers like get_run (compact; full: true for every step) + elapsed_seconds + ` +
        "timed_out. A video step takes a few minutes; timed_out true = still going on the server (call again to keep waiting). Free; the " +
        "steps' cost was checked when the run started.",
      inputSchema: WORKFLOW_SHAPES.wait_for_run,
      annotations: { readOnlyHint: true },
    },
    async (args) =>
      answerW("wait_for_run", async () => {
        const d = await D();
        const started = d.now();
        const timeoutMs = Math.min(WAIT_RUN_MAX_SECONDS, Math.max(1, args.timeout_seconds ?? WAIT_RUN_DEFAULT_SECONDS)) * 1000;
        const until = Math.min(started + timeoutMs, deadlineOf(started) - MARGIN_MS);
        const settled = (s: string) => isTerminalRun(s) || s === "paused";
        const id = await runIdOf(d, args.id);
        let run = await d.getRun(ctx.admin, ctx.userId, id);
        if (!run) throw new McpRefusal(`No run "${args.id}" in this account (list_runs has yours).`);
        let first = true;
        while (!settled(run.status) && d.now() < until) {
          // the first advance gets the whole window (a paid step starts only with ≥ paidStartMinLeftMs left); then short ones
          await nudge(d, run.id, first ? Math.min(timeoutMs - WAIT_FIRST_RESERVE_MS, until - d.now()) : Math.min(NUDGE_MS, until - d.now()));
          first = false;
          run = (await d.getRun(ctx.admin, ctx.userId, id)) ?? run;
          if (settled(run.status) || d.now() + d.pollMs > until) break;
          await d.sleep(d.pollMs);
          run = (await d.getRun(ctx.admin, ctx.userId, id)) ?? run;
        }
        const view = await requireView(d, id);
        const done = settled(view.status);
        return {
          ...runAnswer(view, args.full),
          elapsed_seconds: Math.round((d.now() - started) / 100) / 10,
          timed_out: !done,
        };
      }),
  );

  server.registerTool(
    "list_runs",
    {
      title: "List runs",
      description:
        "The owner's workflow runs, newest first — History's rows: {id, short_id, status, workflow {ref, name, version}, items (a batch), " +
        "counts, cost, error, note, created_at, finished_at}. A batch shows once; get_run has its items and their outputs. Free, reads only.",
      inputSchema: WORKFLOW_SHAPES.list_runs,
      annotations: { readOnlyHint: true },
    },
    async (args) =>
      answerW("list_runs", async () => {
        const d = await D();
        const rows = await d.listRuns(ctx.admin, ctx.userId, {
          limit: args.limit ?? 20,
          ...(args.status ? { status: args.status } : {}),
          parentsOnly: true,
        });
        return { runs: rows.map(runSummary), count: rows.length };
      }),
  );

  server.registerTool(
    "cancel_run",
    {
      title: "Cancel run",
      description:
        "Cancel a run (a batch: every item not finished). Pass confirm: true to cancel — without it nothing is cancelled and the answer says what is in flight, " +
        "what would stop and the exact call to make. Steps not started never run; jobs already sent finish and are billed (their outputs stay in History).",
      inputSchema: WORKFLOW_SHAPES.cancel_run,
      annotations: { destructiveHint: true, idempotentHint: true, openWorldHint: false },
    },
    async (args) =>
      answerW("cancel_run", async () => {
        const d = await D();
        const v = await requireView(d, await runIdOf(d, args.id));
        if (isTerminalRun(v.status)) {
          return { id: v.id, status: v.status, cancelled: false, note: `Nothing to cancel: the run is ${v.status}.` };
        }
        if (args.confirm !== true) {
          const steps = v.steps ?? [];
          const running = steps.filter((s) => s.status === "running");
          const sentJobs = running.filter((s) => s.generationId || s.generationIds?.length).length;
          const notStarted = steps.filter((s) => s.status === "pending" || s.status === "ready").length;
          const children = v.children ?? [];
          const liveItems = children.filter((c) => c.status === "running").length;
          const queuedItems = children.filter((c) => c.status === "queued" || c.status === "paused").length;
          const spent = r6((v.cost?.llmUsd ?? 0) + (v.cost?.paidUsd ?? 0));
          const est = r6(v.cost?.estimatedUsd ?? 0);
          return {
            id: v.id,
            status: v.status,
            cancelled: false,
            confirm_needed: true,
            in_flight: {
              running_steps: running.length,
              sent_jobs: sentJobs,
              not_started_steps: notStarted,
              ...(children.length ? { running_items: liveItems, queued_items: queuedItems } : {}),
            },
            spent_usd: spent,
            estimated_usd: est,
            saves_up_to_usd: r6(Math.max(0, est - spent)),
            note:
              `Nothing was cancelled — pass confirm: true to cancel it: cancel_run {"id": "${v.id}", "confirm": true}. That call cancels it: ` +
              (children.length
                ? `${queuedItems} item${queuedItems === 1 ? "" : "s"} not started never run; ${liveItems} running stop after the jobs they already sent`
                : `${notStarted} step${notStarted === 1 ? "" : "s"} not started never run`) +
              `; ${sentJobs} job${sentJobs === 1 ? "" : "s"} already sent finish and ${sentJobs === 1 ? "is" : "are"} billed.`,
          };
        }
        const r = await d.cancelRun(ctx.admin, ctx.userId, v.id);
        if (!r.ok) throw new McpRefusal(`Not cancelled: ${clean(r.error)}`);
        const after = (await readView(d, v.id)) ?? v;
        return { ...runAnswer(after, args.full), cancelled: true, sent: r.sent, line: WORKFLOW_WORDS.cancelled(r.sent) };
      }),
  );

  server.registerTool(
    "continue_run",
    {
      title: "Continue run",
      description:
        "Start the rest of a run that stop_after paused (get_run full: true shows what its steps wrote). The rest is paid like a new run: the " +
        "daily budget and the jobs-in-flight limit are checked for what is left of its estimate. Answers like get_run.",
      inputSchema: WORKFLOW_SHAPES.continue_run,
      annotations: { destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async (args) =>
      paidW("continue_run", async () => {
        const d = await D();
        const started = d.now();
        const v = await requireView(d, await runIdOf(d, args.id));
        if (v.status !== "paused") {
          throw new McpRefusal(`Not continued: the run is ${v.status}, not paused (continue_run starts the rest of a run stopped by stop_after).`);
        }
        const left = r6(Math.max(0, (v.cost?.estimatedUsd ?? 0) - (v.cost?.llmUsd ?? 0) - (v.cost?.paidUsd ?? 0)));
        await ctx.guard.assertSlot();
        await ctx.guard.assertCanSpend(left, "workflow run");
        const budgetMs = Math.min(RUN_ADVANCE_MS, deadlineOf(started) - d.now() - MARGIN_MS);
        const r = await d.continueRun(ctx.admin, ctx.userId, v.id, { budgetMs: Math.max(1_000, budgetMs), source: "mcp" });
        if (!r.ok) throw new McpRefusal(`Not continued: ${clean(r.error)}`);
        return { ...runAnswer((await readView(d, v.id)) ?? v, args.full), continued: true, next: RUN_NEXT };
      }),
  );

  server.registerTool(
    "save_preset",
    {
      title: "Save preset",
      description:
        "Keep values for a workflow under a name (a preset: the workflow + its values — e.g. Elena's character, her outfit, 480p). The values are " +
        "checked against the workflow's inputs (unknown keys refused). run_preset runs it with overrides; list_presets lists them. Free.",
      inputSchema: WORKFLOW_SHAPES.save_preset,
      annotations: { destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async (args) =>
      answerW("save_preset", async () => {
        const d = await D();
        const wf = await resolveRef(d, args.workflow);
        const pv = d.presetValuesFor(wf.definition, args.values as Obj);
        if (!pv.ok) throw new McpRefusal(`Not saved — fix these:\n${problemLines(pv.errors)}\n(get_workflow lists the inputs.)`);
        const characterId = args.character_id ? await requireCharacter(d, args.character_id) : null;
        const ref = refOf(wf);
        // the values as checked (ids lowercased, a file as its URL) — only the ones given: a default stays the
        // workflow's (a later version's default applies), a preset may be partial
        const given = new Set(Object.keys(args.values));
        const row = await d.savePreset(ctx.admin, {
          userId: ctx.userId,
          workflowId: wf.id,
          workflowSlug: wf.id ? null : ref,
          name: args.name,
          values: Object.fromEntries(Object.entries(pv.values).filter(([k]) => given.has(k))),
          characterId,
        });
        return { ...presetView(row), next: "run_preset {id} (dry_run: true prices it, free; overrides change values for one run)." };
      }),
  );

  server.registerTool(
    "list_presets",
    {
      title: "List presets",
      description:
        "The owner's presets (a workflow + saved values): {id, name, workflow (builtin:<slug> or a workflow id), values, character_id, " +
        "updated_at}. workflow narrows the list. Free, reads only. run_preset {id} runs one.",
      inputSchema: WORKFLOW_SHAPES.list_presets,
      annotations: { readOnlyHint: true },
    },
    async (args) =>
      answerW("list_presets", async () => {
        const d = await D();
        const wf = args.workflow ? await resolveRef(d, args.workflow) : null;
        const rows = await d.listPresets(ctx.admin, ctx.userId, wf ? (wf.id ? { workflowId: wf.id } : { workflowSlug: refOf(wf) }) : {});
        return { presets: rows.map(presetView), count: rows.length };
      }),
  );

  server.registerTool(
    "run_preset",
    {
      title: "Run a preset",
      description:
        "Run a saved preset: its workflow with its values, `overrides` replacing some for this run (e.g. a new clip), items = a batch (one run " +
        "per item over the preset's values). Exactly like run_workflow — paid steps bill the owner's key; dry_run: true prices it free; the " +
        "duplicate check, the daily budget and the jobs-in-flight limit apply. Answers like run_workflow.",
      inputSchema: WORKFLOW_SHAPES.run_preset,
      annotations: { destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async (args) =>
      paidW("run_preset", () =>
        runCore({
          presetId: args.id,
          inputs: args.overrides as Obj | undefined,
          items: args.items as Obj[] | undefined,
          note: args.note,
          dryRun: args.dry_run,
          allowRepeat: args.allow_repeat,
          full: args.full,
        }),
      ),
  );

  // ── the recipes (docs/RECIPES.md): the Studio's modes as code — the same runs as run_workflow builtin:<slug> ──
  server.registerTool(
    "list_recipes",
    {
      title: "List recipes",
      description:
        "The recipes — each Studio mode as code (src/lib/recipes/<file>.ts): video (Wan 3.0 Prime), seedance (Seedance 2.5), image (Qwen 2.1 swap), " +
        "image-edit, carousel, upscale. Each: recipe (what run_recipe takes), ref (the same run as run_workflow), name, version, settings (the " +
        "models and values the recipe's SETTINGS block holds — what changes when the strategy is tuned), steps [{key, kind, title}] in order, " +
        "inputs [{key, type, required, default}]. Free, reads only. Next: run_recipe (dry_run: true prices it, free).",
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async () =>
      answerW("list_recipes", async () => {
        const [{ RECIPES, recipesOff }, b] = await Promise.all([import("@/lib/recipes"), (await D()).builtins()]);
        const off = recipesOff();
        const recipes = Object.values(RECIPES)
          .filter((r) => r.slug !== "one")
          .map((r) => {
            const def = (b as Record<string, WorkflowDefinition>)[r.outline.slug];
            return {
              recipe: r.slug,
              ref: `${BUILTIN_PREFIX}${r.slug}`,
              name: r.name,
              version: r.outline.version,
              ...(off.has("all") || off.has(r.slug) ? { off: true } : {}),
              settings: r.settings,
              steps: (def?.steps ?? []).map((st) => ({ key: st.key, kind: st.kind, ...(st.title ? { title: st.title } : {}) })),
              inputs: (def?.inputs ?? []).map((i) => ({ key: i.key, type: i.type, ...(i.required ? { required: true } : {}), ...(i.default !== undefined ? { default: i.default } : {}) })),
            };
          });
        return {
          recipes,
          count: recipes.length,
          note:
            "run_recipe {recipe, inputs} runs one (items = a batch; dry_run: true prices it). run_workflow builtin:<recipe> is the same run. " +
            "A recipe marked off runs on the old graph runner for now (RECIPES_OFF).",
        };
      }),
  );

  server.registerTool(
    "run_recipe",
    {
      title: "Run a recipe",
      description:
        "Run a recipe (list_recipes) for the owner — exactly run_workflow with ref builtin:<recipe>: the same values, checks, estimate, budget and " +
        "answer. Paid steps bill the owner's key; dry_run: true answers the values and the estimate, free, nothing written. items = a batch " +
        "(one run per item, ≤ 100); stop_after pauses after a step (continue_run goes on).",
      inputSchema: WORKFLOW_SHAPES.run_recipe,
      annotations: { destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    async (args) =>
      paidW("run_recipe", () =>
        runCore({
          ref: `${BUILTIN_PREFIX}${args.recipe}`,
          inputs: args.inputs as Obj | undefined,
          items: args.items as Obj[] | undefined,
          concurrency: args.concurrency,
          characterId: args.character_id,
          note: args.note,
          stopAfter: args.stop_after,
          dryRun: args.dry_run,
          allowRepeat: args.allow_repeat,
          full: args.full,
        }),
      ),
  );
}
