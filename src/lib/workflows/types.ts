// Workflows — the CONTRACT of a run's definition, rows and nodes (docs/WORKFLOWS.md). A definition is a LIST OF STEPS:
// declared inputs, steps whose fields reference the inputs or earlier steps' outputs ($inputs.x · $steps.k.outputs.y ·
// $item), fan-out (map), declared outputs. The built-ins (src/lib/workflows/builtins/) are the outlines the recipes run
// (src/lib/recipes/ — docs/RECIPES.md): a run snapshots its definition, gets one workflow_steps row per step, and is run
// by its recipe in a Trigger.dev task. The node adapters (src/lib/workflows/nodes/) are the recipes' provider calls.
// The providers are NAMED AS DATA, the prose stays clean (src/lib/providers.ts: a shape's `model.provider`, a run's
// `params.provider`; History and a run's details write the name, the engine's words and the node headers do not).
// Pure and client-safe (type-only imports + zod): the UI, the MCP and every golden import it freely.

import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { FieldSpec } from "@/lib/models/types";
import type { ProviderId } from "@/lib/providers";

// ── limits (the numbers Daniel can change; the goldens pin them) ─────────────────────────────────────────────
export const WORKFLOW_LIMITS = {
  maxInputs: 40,
  maxSteps: 40,
  maxOutputs: 20,
  /** a batch: items per run (one child run each) */
  maxItems: 100,
  maxConcurrency: 8,
  /** E1 (2026-10-12, docs/HAIRLINE_2026-10.md §5.5 (1) — the agent's batches ran 2 at a time): a batch runs this many
   *  items at once unless the run says otherwise */
  defaultConcurrency: 8,
  /** a `map` step: children per parent step */
  maxMapItems: 50,
  maxRetry: 3,
  /** a step's `timeoutS` ceiling (a node's own maxTimeoutS may be lower) */
  maxTimeoutS: 3 * 3600,
  defaultInstantTimeoutS: 120,
  retryBackoffMs: 15_000,
  /** sub-workflows: a `workflow` step inlined inside a `workflow` step, no deeper */
  maxWorkflowDepth: 2,
  nameMax: 80,
  slugMax: 60,
  descriptionMax: 600,
  keyMax: 40,
  noteMax: 500,
} as const;

/** a step / input / output key: an identifier, ≤ 40 chars (also the segment grammar of a reference) */
export const KEY_RE = /^[A-Za-z_][\w-]{0,39}$/;
/** a workflow slug (unique per user; built-ins are addressed as `builtin:<slug>`) */
export const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,59}$/;
/** slugs a saved workflow may not take: they are route segments under /api/workflows (the UI routes, 2026-10-07) */
export const RESERVED_SLUGS: readonly string[] = ["runs", "presets", "export", "import", "tick", "advance", "validate", "builtin", "new", "run-definition"];
export const BUILTIN_PREFIX = "builtin:";
/** SD1 (2026-10-15): + "seedance" (Video · Seedance 2.5 — builtins/seedance.ts); AR2 (2026-10-24): + "image-edit" (Image ·
 *  Edit — the Studio's Nano Banana 2 / Grok Imagine Image 2.0 / GPT Image 2, builtins/imageEdit.ts) */
export const BUILTIN_SLUGS = ["video", "image", "upscale", "carousel", "seedance", "image-edit"] as const;
export type BuiltinSlug = (typeof BUILTIN_SLUGS)[number];
export const isBuiltinRef = (s: string): boolean => s.startsWith(BUILTIN_PREFIX);
export const builtinSlugOf = (s: string): BuiltinSlug | null => {
  const slug = s.startsWith(BUILTIN_PREFIX) ? s.slice(BUILTIN_PREFIX.length) : "";
  return (BUILTIN_SLUGS as readonly string[]).includes(slug) ? (slug as BuiltinSlug) : null;
};

// ── references ($inputs.clip · $steps.read.outputs.plan · $steps.gen.outputs.urls[0] · $item · $item.url · $run.id) ──
export const REF_RE = /^\$(inputs|steps|item|run)(\.[A-Za-z_][\w-]*|\[\d+\])*$/;
export type RefRoot = "inputs" | "steps" | "item" | "run";
export type ParsedRef = { root: RefRoot; path: (string | number)[]; raw: string };

/** a string that IS a reference (a value starting with "$" that is not a reference is a validation error; a literal
 *  that must start with "$" is written `{ "$literal": "…" }`) */
export const isRef = (v: unknown): v is string => typeof v === "string" && REF_RE.test(v);
export const looksLikeRef = (v: unknown): v is string => typeof v === "string" && v.startsWith("$");
export type LiteralWrapper = { $literal: unknown };
export const isLiteralWrapper = (v: unknown): v is LiteralWrapper =>
  !!v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length === 1 && "$literal" in (v as object);
export const literal = (v: unknown): LiteralWrapper => ({ $literal: v });

export function parseRef(s: string): ParsedRef | null {
  if (!REF_RE.test(s)) return null;
  const m = /^\$(inputs|steps|item|run)/.exec(s)!;
  const root = m[1] as RefRoot;
  const path: (string | number)[] = [];
  const rest = s.slice(m[0].length);
  const seg = /\.([A-Za-z_][\w-]*)|\[(\d+)\]/g;
  let x: RegExpExecArray | null;
  while ((x = seg.exec(rest))) path.push(x[1] !== undefined ? x[1] : Number(x[2]));
  return { root, path, raw: s };
}
/** the step a `$steps.<key>…` reference depends on, else null */
export const refStepKey = (s: string): string | null => {
  const r = parseRef(s);
  return r && r.root === "steps" && typeof r.path[0] === "string" ? r.path[0] : null;
};

// ── the definition ───────────────────────────────────────────────────────────────────────────────────────────
/** what an input holds; the runner picks the component from `widget` (the brief's table), the engine checks the type */
export const INPUT_TYPES = [
  "text", "number", "boolean", "select", "image", "video", "audio", "file",
  "character", "outfit", "background", "asset", "trending", "json", "list",
] as const;
export type InputType = (typeof INPUT_TYPES)[number];
/** the widget hints the runner understands (src/lib/workflows/ui/placement.ts; unknown hints land in the sheet) */
export const WIDGETS = [
  "clip", "photo", "character", "outfit", "background", "misc", "refs", "refs-grid", "face",
  "notes", "extra", "prompt", "enhance", "checkbox", "cells", "cycle", "seconds", "seed", "slider", "number",
  "text", "textarea", "select", "upload", "uploads", "json", "plan", "model-pick", "trending",
  /** a script node's code (RAW, 2026-10-07 — Daniel: "a node would also need to accept some sort of script") */
  "code",
] as const;
export type Widget = (typeof WIDGETS)[number];

const keyZ = z.string().regex(KEY_RE, "a key is an identifier of at most 40 characters");
const refZ = z.string().regex(REF_RE, "a reference looks like $inputs.x, $steps.k.outputs.y, $item or $run.id");

export const InputSpecSchema = z
  .object({
    key: keyZ,
    type: z.enum(INPUT_TYPES),
    label: z.string().max(80).optional(),
    description: z.string().max(300).optional(),
    required: z.boolean().optional(),
    default: z.unknown().optional(),
    /** select: the values (strings or numbers); list: the item type is `item` */
    options: z.array(z.union([z.string(), z.number()])).max(64).optional(),
    item: z.enum(INPUT_TYPES).optional(),
    min: z.number().optional(),
    max: z.number().optional(),
    step: z.number().positive().optional(),
    maxLength: z.number().int().positive().optional(),
    /** video inputs: the clip's length cap (the Video built-in: 14; Upscale: 60) */
    maxSeconds: z.number().positive().optional(),
    minItems: z.number().int().nonnegative().optional(),
    maxItems: z.number().int().positive().optional(),
    /** character inputs: the roles whose version the runner lets the user pick */
    roles: z.array(z.enum(["face", "body", "expressions", "head"])).optional(),
    widget: z.enum(WIDGETS).optional(),
    advanced: z.boolean().optional(),
    placeholder: z.string().max(120).optional(),
    /** a value the runner shows beside the input ("≈ $0.01 · app") */
    note: z.string().max(120).optional(),
  })
  .strict();
export type InputSpec = z.infer<typeof InputSpecSchema>;

/** `on`: transient — a network / 5xx failure (the default) · any — every failure but an LLM refusal · declined — the
 *  provider's content filter declined the job (the model node's `declined`, carousel/types.ts isDeclinedReason): sent
 *  again as today's carousel sends a declined slide once (RB2, 2026-10-07) — the one retry the engine allows on a paid
 *  step whose row failed AT the provider. A LIST of transient / declined (E1, 2026-10-12: the Carousel's edits retry a
 *  declined slide and a "Ran out of time" alike) = either; `times` counts every retry, whatever its cause. */
export const RETRY_ON = ["transient", "any", "declined"] as const;
export const RetrySpecSchema = z
  .object({
    on: z.union([z.enum(RETRY_ON), z.array(z.enum(["transient", "declined"])).min(1).max(2)]).default("transient"),
    times: z.number().int().min(1).max(WORKFLOW_LIMITS.maxRetry),
  })
  .strict();
export type RetryOn = z.infer<typeof RetrySpecSchema>["on"];
/** the causes a step's `on` names (a list, or the one word) */
export const retryCauses = (on: RetryOn | undefined): readonly string[] => (on === undefined ? ["transient"] : Array.isArray(on) ? on : [on]);

export const StepSpecSchema = z
  .object({
    key: keyZ,
    /** a node kind of the registry (llm · template · measure · character · model · gpu · workflow; `gpu` = a
     *  self-hosted worker on our own GPU — the kind never names a host; RB2, 2026-10-07 night: the built-ins are raw,
     *  the core.* wrappers are gone); unknown = a validation error */
    kind: z.string().min(1).max(40),
    title: z.string().max(80).optional(),
    /** the node's fields: literal values, references, or `{ $literal }`; everything node-specific lives here
     *  (an llm's `model` / `system` / `user` / `parts` / `response_format`, a script's `code` + `ports`, a workflow
     *  step's `workflow`) — RAW (2026-10-07): the fields ARE the request; nothing hides behind a recipe name */
    with: z.record(z.string(), z.unknown()).default({}),
    /** fan-out: a reference to a list → one child per item, `$item` inside `with` */
    map: refZ.optional(),
    /** run only when true (a reference to a boolean, or a literal) — false = the step is `skipped` */
    when: z.union([refZ, z.boolean()]).optional(),
    retry: RetrySpecSchema.optional(),
    /** seconds a running step may take before the tick fails it; a node caps it at its maxTimeoutS */
    timeoutS: z.number().int().positive().max(WORKFLOW_LIMITS.maxTimeoutS).optional(),
    /** fail (default): the run fails · skip: the step's outputs are null and the run goes on */
    onError: z.enum(["fail", "skip"]).optional(),
    /** a map step: children running at once (default the run's concurrency); up to maxMapItems — a map's children run
     *  inside the one task (no Trigger.dev slot each), so all of them can be in flight (CP1, 2026-11-29: the Carousel) */
    concurrency: z.number().int().min(1).max(WORKFLOW_LIMITS.maxMapItems).optional(),
    /** a map step over a STEP's output: how many items to expect — for the ESTIMATE only (the list is not known before
     *  the run; the runner ignores it). A number, or "$inputs.<key>" of a list input (its length), a number input (its
     *  value) or a `plan`-widget input (its slide count); unknown → 1 item, marked estimated (estimate.ts). Additive,
     *  2026-10-07 (EB): the raw Carousel's `slides` / `edit` maps over the reading's slides set "$inputs.plan". */
    expect: z
      .union([
        z.number().int().min(0).max(WORKFLOW_LIMITS.maxMapItems),
        z.string().regex(/^\$inputs\.[A-Za-z_][\w-]{0,39}$/, 'expect is a number or "$inputs.<key>"'),
      ])
      .optional(),
  })
  .strict();
export type StepSpec = z.infer<typeof StepSpecSchema>;

export const OutputSpecSchema = z
  .object({ key: keyZ, from: refZ, type: z.string().max(20).optional(), label: z.string().max(80).optional() })
  .strict();
export type OutputSpec = z.infer<typeof OutputSpecSchema>;

/** the board (the editor's canvas): a node's position and size per key — inputs and steps by their key, the outputs
 *  node as "$outputs" — saved WITH the workflow, ignored by the engine (the designer's handoff, 2026-10-07: "positions and
 *  sizes are saved with the workflow's board, not with its logic") */
export const BoardNodeSchema = z
  .object({ x: z.number(), y: z.number(), w: z.number().positive().optional(), h: z.number().positive().optional() })
  .strict();
export const BoardSchema = z.object({ nodes: z.record(z.string(), BoardNodeSchema) }).strict();
export type Board = z.infer<typeof BoardSchema>;
export const OUTPUTS_NODE_KEY = "$outputs";

export const WorkflowDefinitionSchema = z
  .object({
    name: z.string().min(1).max(WORKFLOW_LIMITS.nameMax),
    slug: z.string().regex(SLUG_RE).optional(),
    version: z.number().int().min(1),
    description: z.string().max(WORKFLOW_LIMITS.descriptionMax).optional(),
    inputs: z.array(InputSpecSchema).max(WORKFLOW_LIMITS.maxInputs),
    steps: z.array(StepSpecSchema).min(1).max(WORKFLOW_LIMITS.maxSteps),
    outputs: z.array(OutputSpecSchema).max(WORKFLOW_LIMITS.maxOutputs),
    /** the editor's board; absent = the editor lays the graph out (Tidy) */
    board: BoardSchema.optional(),
  })
  .strict();
export type WorkflowDefinition = z.infer<typeof WorkflowDefinitionSchema>;

/** validateDefinition's answer (validate.ts): the errors carry a JSON-pointer-like path ("steps[2].with.clip") */
export type ValidationError = { path: string; message: string };
/** `notes` (slice AD, 2026-10-08): what the check could not judge exactly — an adaptive node whose selector is a
 *  reference (checked against the kind's base ports), a model whose schema could not be read right now; never a refusal */
export type ValidationResult =
  | { ok: true; order: string[]; definition: WorkflowDefinition; notes?: ValidationError[] }
  | { ok: false; errors: ValidationError[]; notes?: ValidationError[] };

// ── the rows (supabase/phase-ao-workflows.sql) ──────────────────────────────────────────────────────────────
export const RUN_STATUSES = ["queued", "running", "paused", "done", "failed", "cancelled"] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];
export const STEP_STATUSES = ["pending", "ready", "running", "done", "failed", "skipped", "cancelled"] as const;
export type StepStatus = (typeof STEP_STATUSES)[number];
export const TERMINAL_RUN: readonly RunStatus[] = ["done", "failed", "cancelled"];
export const TERMINAL_STEP: readonly StepStatus[] = ["done", "failed", "skipped", "cancelled"];
export const isTerminalRun = (s: string): boolean => (TERMINAL_RUN as readonly string[]).includes(s);
export const isTerminalStep = (s: string): boolean => (TERMINAL_STEP as readonly string[]).includes(s);

export type WorkflowRow = {
  id: string;
  /** null = a seeded built-in (v1 writes none; built-ins live in code) */
  user_id: string | null;
  slug: string;
  name: string;
  version: number;
  definition: WorkflowDefinition;
  created_by: "user" | "agent" | "system";
  created_at: string;
  updated_at: string;
  archived_at: string | null;
};

export type WorkflowPresetRow = {
  id: string;
  user_id: string;
  /** one of the two: a saved workflow's id, or `builtin:<slug>` */
  workflow_id: string | null;
  workflow_slug: string | null;
  name: string;
  /** keyed by the definition's input keys; pictures by asset id where the widget is asset-backed, by URL otherwise */
  values: Record<string, unknown>;
  character_id: string | null;
  created_at: string;
  updated_at: string;
};

export type RunCost = { estimatedUsd: number; llmUsd: number; paidUsd: number };
export type RunCounts = {
  steps: number;
  done: number;
  running: number;
  failed: number;
  skipped: number;
  pending: number;
  /** a batch parent only */
  items?: number;
  itemsDone?: number;
  itemsRunning?: number;
  itemsFailed?: number;
  itemsQueued?: number;
};
/** `workflow_runs.params` */
export type RunParamsMeta = {
  via?: { token: string; tokenName: string; at: string };
  note?: string | null;
  /** "mcp" · "studio" · "api" · "preset" · "playground" · "blueprint" (BP9: a Blueprints try — it opens in Blueprints) — "studio" with `studio` set = a try of the Studio page (ST1) */
  source?: string;
  /** the run's character (a preset's), kept here — the runs table has no column for it (store.ts runCharacterId) */
  characterId?: string | null;
  /** E1 (2026-10-12): a batch CHILD — the item's label as the caller gave it (run_workflow items[i].label; the runs
   *  table has no name / label column, so it lives here) and the input keys the item itself gave (get_run's children
   *  map shows those values, not the batch's shared ones) */
  label?: string | null;
  itemKeys?: string[];
  /** the host that ran the run — "trigger" once a Trigger.dev task took it (worker.ts claimRun); the task's own id
   *  (the newest task owns the run) and since when. "tick" only on runs of the old engine. */
  worker?: "trigger" | "tick";
  workerTask?: string;
  workerSince?: string;
  /** the recipe that runs this run (src/lib/recipes/), e.g. "video" — set at createRun on every run; absent = a run
   *  of the old engine (ended: WORKFLOW_WORDS.oldEngine) */
  recipe?: string;
  /** RL1 (2026-11-30): the Trigger.dev machine the run's task needs, when its recipe says one (Recipe.machine — the reel
   *  recipe's ffmpeg encodes outgrow the task's default small-1x); every wake asks for it (worker.ts runMachine) */
  machine?: string;
  /** BP9 (2026-11-26): a Blueprints try — the step as it was set (blueprint, step, reel, frame, character, outfit, the
   *  pictures ticked, the settings, the earlier steps' tries in use), so the page can open it again as it was. Opaque
   *  here; src/lib/blueprints/model.ts reads it. */
  blueprint?: Record<string, unknown>;
  /** ST1 (2026-11-26): a Studio try — the page as it was set (model, prompt, pictures, settings, character), so the
   *  Studio can open it again. Opaque here; src/lib/studio/play.ts reads it. */
  studio?: Record<string, unknown>;
};

export type WorkflowRunRow = {
  id: string;
  user_id: string;
  workflow_id: string | null;
  workflow_slug: string | null;
  workflow_version: number;
  /** the definition as validated (sub-workflows expanded) at creation — a later edit never changes a run */
  definition: WorkflowDefinition;
  preset_id: string | null;
  parent_run_id: string | null;
  item_index: number | null;
  inputs: Record<string, unknown>;
  /** a batch parent: the per-item input values (merged over `inputs` for each child) */
  items: Record<string, unknown>[] | null;
  concurrency: number;
  status: RunStatus;
  outputs: Record<string, unknown> | null;
  error: string | null;
  cost: RunCost;
  counts: RunCounts;
  params: RunParamsMeta;
  /** TM1: the person who started it (workflow_runs.started_by; null / absent = the account itself, or a run made before) */
  started_by?: string | null;
  /** the run pauses (status paused) once this step is done — "see the prompts first"; continue_run clears it */
  stop_after: string | null;
  lease_until: string | null;
  lease_token: string | null;
  lease_by: string | null;
  next_wake_at: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  updated_at: string;
};

export type WorkflowStepRow = {
  /** deterministic: uuidFrom("wf-step", runId, key, mapIndex ?? "") */
  id: string;
  run_id: string;
  user_id: string;
  key: string;
  kind: string;
  /** null = a plain step or a map PARENT; n = the n-th child of a map step */
  map_index: number | null;
  status: StepStatus;
  attempt: number;
  /** the fields as resolved at the claim (references replaced) — what the step ran with */
  inputs: Record<string, unknown> | null;
  /** small values only; media = OUR storage URLs */
  outputs: Record<string, unknown> | null;
  generation_id: string | null;
  /** a carousel step's slides, a map parent's nothing (its children carry theirs) */
  generation_ids: string[] | null;
  /** what the step itself spent (an LLM call); 0 for a paid step — its row carries the money */
  usd: number;
  via_token: string | null;
  error: string | null;
  claimed_until: string | null;
  claimed_by: string | null;
  started_at: string | null;
  finished_at: string | null;
  created_at: string;
  updated_at: string;
};

/** `params.workflow` on every generations row a step makes (merged at the insert through the cores' extraParams;
 *  the cores' own keys win; the runner never updates a row's params — state lives on the steps) */
/** `final` (FG1, 2026-12-03): the step makes the run's final outputs (finalSteps.ts) — false = a step on the way (a depth
 *  map, a mask, a tool's try): the Feed leaves its rows out; absent = a row stamped before FG1 */
export type WorkflowStamp = { runId: string; stepId: string; key: string; attempt: number; itemIndex?: number; final?: boolean };

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

export function readWorkflowParams(params: unknown): WorkflowStamp | null {
  if (!isObj(params)) return null;
  const w = params.workflow;
  if (!isObj(w)) return null;
  if (typeof w.runId !== "string" || typeof w.stepId !== "string" || typeof w.key !== "string") return null;
  const attempt = typeof w.attempt === "number" ? w.attempt : 1;
  const out: WorkflowStamp = { runId: w.runId, stepId: w.stepId, key: w.key, attempt };
  if (typeof w.itemIndex === "number") out.itemIndex = w.itemIndex;
  if (typeof w.final === "boolean") out.final = w.final;
  return out;
}
export const isWorkflowRow = (row: { params?: unknown }): boolean => readWorkflowParams(row.params) !== null;

// ── the node interface (nodes/*.ts; the registry maps kind → NodeDef) ────────────────────────────────────────
/** what a node's output holds (the editor's type check: a video output feeds a video input …) */
export const OUTPUT_TYPES = ["text", "json", "number", "boolean", "image", "images", "video", "videos", "audio", "file", "files", "job", "any"] as const;
export type OutputType = (typeof OUTPUT_TYPES)[number];
export type NodeOutput = { key: string; type: OutputType; description?: string };
/** a node's field: the models layer's FieldSpec (the form + validateInputs already handle it) + the runner's hint */
export type NodeInput = FieldSpec & { widget?: Widget; dependsOn?: string[] };
/** who pays: the user's own key (every paid step since PK1, 2026-10-30 — the media models, the LLM calls, the GPU worker),
 *  the app (no node answers it any more; kept for old estimates), nobody (pure) */
export type PaidBy = "key" | "app" | "none";
export type NodeEstimate = {
  usd: number;
  estimated: boolean;
  text: string;
  paidBy: PaidBy;
};

/** wave 4 A3: the stop ctx.wait throws when the run ended, paused or passed to a newer task — the recipe task's own
 *  control flow (recipes/runtime.ts Stop). A node that catches around its waits rethrows it. */
export const isTaskStop = (e: unknown): boolean => !!e && typeof e === "object" && (e as { taskStop?: unknown }).taskStop === true;

export type NodeCtx = {
  admin: SupabaseClient;
  userId: string;
  /** wave 4 A10 (2026-12-12): the PERSON who started the run (workflow_runs.started_by — a teammate acting on the team
   *  account), absent when the account itself started it. What counts per person reads it (the voice cap). */
  actorId?: string;
  /** OF1 (2026-11-05): the ids whose files this run may read — the run's account + its former owners (runner.ctxFor fills
   *  it from RunnerDeps.ownerIds, read at most once per advance call — storageOwners.ts). Read it through
   *  storageOwners.ownerSetOf(ctx): absent = [userId] (a golden's ctx, a settle's ctx). */
  ownerIds?: readonly string[];
  runId: string;
  /** SC1 (2026-12-12): the run's system workflow / built-in slug (null = a saved or an unsaved definition) — the llm
   *  node lets Neon watch a clip only in the workflows the owner turned it back on for (reels/definition.ts) */
  workflowSlug?: string | null;
  stepId: string;
  stepKey: string;
  attempt: number;
  itemIndex?: number;
  /** the deterministic id for the row(s) this step makes: uuidFrom("wf-gen", stepId, attempt, i) */
  generationId: (i?: number) => string;
  /** absolute, ms since the epoch — the cores take it as is; the swap node converts to startSwapJob's relative one */
  deadlineMs: number;
  /** spread into every core's extraParams: the guard's via stamp (when the run came through the MCP) + the workflow stamp */
  extraParams: {
    via?: RunParamsMeta["via"];
    workflow: WorkflowStamp;
    /** the run's (or the step's) note → params.note */
    note?: string;
    /** E1: a PAID step — the character's pictures it sends (the run's character step, matched to the step's own files) →
     *  params.references (get_job / get_run show them) */
    references?: JobReferences;
  };
  /** the run's character (a preset's), if any */
  characterId?: string | null;
  now: () => number;
  /** wave 4 A3 (2026-12-12): the run task's wait for a node that waits on a job in its start (voice, lipsync) —
   *  recipes/runtime.ts: Trigger.dev's wait.for (checkpointed: not compute, so the task's maxDuration is not spent) with
   *  the run's heartbeat moved first. Absent (a golden's ctx, an in-process caller) = a timer. After each pause it reads
   *  the run: ended, paused, or taken by a newer task → it throws the task's stop (isTaskStop) — the node rethrows it,
   *  never a failure (the step and its kept job stay for the run's owner). */
  wait?: (ms: number) => Promise<void>;
  /** wave 4 A3: keep the job a node submitted on its step's row (`outputs.job` while the step runs), BEFORE its first
   *  wait: a task that stops mid-wait is followed by one that looks at the SAME job (NodeDef.resume), never a second
   *  submit. false = it could not be kept (the node goes on). Absent outside the recipe task. */
  saveJob?: (job: Record<string, unknown>) => Promise<boolean>;
};

export type NodeStartResult =
  | {
      ok: true;
      /** an instant node: its outputs, done */
      outputs?: Record<string, unknown>;
      /** a paid node: the row it made (the step stays running until the settle hook calls onSettle) */
      generationId?: string;
      /** a carousel: every slide's row */
      generationIds?: string[];
      /** what the node itself spent (an LLM call) — added to the daily cap's sum */
      usd?: number;
    }
  | {
      ok: false;
      /** the core's HTTP-ish status (400 / 404 / 409 / 428 / 500 / 502) */
      status: number;
      /** today's words, verbatim (never the provider's name) */
      error: string;
      /** an LLM declined (a content refusal): never retried, whatever `retry` says */
      refused?: boolean;
      /** a network / 5xx: `retry: { on: "transient" }` may try again */
      transient?: boolean;
      /** the provider's content filter declined it (isDeclinedReason): only `retry: { on: "declined" }` sends it again */
      declined?: boolean;
      /** E1 (2026-10-12): too little time was left to do it and NOTHING was sent or written (the llm node's "Only N s were
       *  left") — the runner puts the step back to pending at the same attempt (never failed, no retry spent) and the run
       *  is due at once: the next pass (the tick, the worker) starts it with a fresh budget */
      deferred?: boolean;
    };

/** E1 (2026-10-12, docs/HAIRLINE_2026-10.md §5.5 (3)): the character pictures a paid job was sent with — on the row as
 *  params.references (the character node → the model / gpu step, through the runner; wanJobBuild.ts for the MCP's
 *  generate_video). Subject 1's; a role the job did not send is absent. `assetId` null = a picture given by URL that is
 *  not one of the character's saved versions; an outfit's `id` null = a picture given by URL, not a wardrobe item. */
export type JobReferencePicture = {
  assetId: string | null;
  url: string;
  /** E2 (2026-10-12): the use the picture was picked for, and by which picker rule — absent on older rows */
  for_use?: string;
  rule?: "model" | "kind" | "default" | "picked";
};
export type JobReferences = {
  face?: JobReferencePicture;
  body?: JobReferencePicture;
  expressions?: JobReferencePicture;
  outfit?: { id: string | null; name: string | null; url: string };
  props?: { url: string; label: string }[];
  /** EX1 (2026-10-25): her extras the job sent, in order (the character node's `extras`) */
  extras?: { assetId: string; url: string; label: string }[];
};

/** the rows a paid step is linked to, as the settle hook reads them (jobs.ts GenRow's columns) */
export type SettledRow = {
  id: string;
  status: string;
  params: Record<string, unknown> | null;
  image_urls: string[] | null;
  error: string | null;
  completed_at?: string | null;
  mode?: string | null;
  /** the shipped prompt (a node's onSettle may read it; selected by the hook when present) */
  prompt?: string | null;
};
export type NodeSettleResult =
  | { ok: true; outputs: Record<string, unknown> }
  /** `declined`: the provider's content filter failed the row (isDeclinedReason) — `retry: { on: "declined" }` sends it again */
  | { ok: false; error: string; retry?: boolean; declined?: boolean }
  /** some linked rows are still in flight (a carousel's slides) */
  | { pending: true };

/** A node's EXACT ports given its own selector fields (slice AD, 2026-10-08 — Daniel: "the node should be adaptable,
 *  so it can't even accept images if the model can't take images — it doesn't have an image input in the node"; like
 *  ComfyUI, a node's ports are a function of the model it holds). `NodeDef.shape(with)` answers it: the llm's ports
 *  for its model (images only when the model reads pictures, video when it watches video, audio when it hears audio,
 *  schema when it answers to one), the model node's = the chosen model's own schema fields, the gpu node's = its
 *  worker's inputs. A selector absent with no default, or unknown: the selector field(s) only, `problems` saying why.
 *  The validator (validate.ts, `resolveShapes: true`), the MCP's and the routes' node listings and the canvas read it. */
export type NodeShape = {
  inputs: NodeInput[];
  outputs: NodeOutput[];
  /** the model / worker the shape is for (its own name — "Gemini 3.8 Flash", "Wan 3.0 Prime …"; vendor when known);
   *  PV1 (2026-10-30): `provider` = who serves it (src/lib/providers.ts — llm → openrouter · model → atlas · gpu →
   *  runpod), named as data: History's and a run's details write its name, the node headers do not */
  model?: { id: string; name: string; vendor?: string; provider?: ProviderId } | null;
  /** why the shape is the selector only (an unknown model, a script that does not compile, …) — validation errors */
  problems?: string[];
  /** the field the problems are about (default: the node's first selector) — the errors' path */
  problemAt?: string;
  /** the words for `with` keys this shape does not take, by key ("Claude Sonnet 5.5 does not take `audio` …") —
   *  the validator says these instead of its generic "not a field" */
  refused?: Record<string, string>;
  /** a remark that is not an error (the schema could not be read right now: the shape is the base, open) */
  note?: string;
};

export type NodeDef = {
  kind: string;
  title: string;
  description?: string;
  /** makes a generations row the user's key pays for */
  paid: boolean;
  /** the default `timeoutS` and its ceiling for steps of this kind */
  timeoutS: number;
  maxTimeoutS: number;
  /** a throw / transient failure may be retried by the engine (never a paid node that already made a row) */
  retryable: boolean;
  /** how much time a node's start wants left (ms): a number, or a function of the resolved inputs (the llm node: 45 s
   *  with a clip, 15 s otherwise). The recipe task gives every start START_BUDGET_MS, so it always has it. */
  minStartLeftMs?: number | ((inputs: Record<string, unknown>) => number);
  /** the node's fields; a node whose `with` may carry keys it does not declare (the llm's {{key}} values, a model's
   *  own fields) declares ONE extra input named "*" (validate.ts ANY_FIELD) — an output keyed "*" says the same of
   *  its outputs (the model node's per-model outputs) */
  inputs: NodeInput[];
  outputs: NodeOutput[];
  /** ADAPTIVE nodes (slice AD): the exact ports given the step's own selector fields (`shapeBy`) — the static
   *  `inputs` / `outputs` above stay the kind's BASE (the selectors + the fields every model shares, "*" where the node
   *  is open), what a listing shows without a selector and what a definition is checked against when a selector is a
   *  reference. May be async (the model node reads the model's schema). */
  shape?: (withFields: Record<string, unknown>) => Promise<NodeShape> | NodeShape;
  /** the selector fields `shape` reads (llm: model · model: model · gpu: worker · script: ports) — one of them written as a
   *  reference = the shape is unknown before the run (the validator checks the base and says so in a note) */
  shapeBy?: string[];
  /** what a definition can already be told is wrong with this step's LITERAL fields (a reference is never judged) — the
   *  field and the words; validate.ts reports each at `steps[i].with.<field>` (RAW, 2026-10-07: the llm node's user-or-
   *  parts rule, its `response_format` shape, its numbers — checked at Validate, not first at the run) */
  fieldProblems?: (withFields: Record<string, unknown>) => { field: string; message: string }[];
  /** free, pure: from the fields as written (references unresolved → the estimate is "estimated") */
  estimate: (inputs: Record<string, unknown>) => NodeEstimate;
  start: (ctx: NodeCtx, inputs: Record<string, unknown>) => Promise<NodeStartResult>;
  /** wave 4 A3: a node that keeps its submitted job (ctx.saveJob) picks it up here — the step still running at the same
   *  attempt, its row's `outputs.job` = what start kept, `inputs` = the fields start was given. Never submits. */
  resume?: (ctx: NodeCtx, inputs: Record<string, unknown>, job: Record<string, unknown>) => Promise<NodeStartResult>;
  /** paid nodes: the linked rows are terminal (or some are) → the step's outputs */
  onSettle?: (rows: SettledRow[], ctx: NodeCtx) => Promise<NodeSettleResult> | NodeSettleResult;
};
export type NodeRegistry = Readonly<Record<string, NodeDef>>;

// ── the views (the API, the MCP and the UI share them) ──────────────────────────────────────────────────────
export type StepView = {
  key: string;
  kind: string;
  title: string;
  status: StepStatus;
  attempt: number;
  mapIndex: number | null;
  generationId: string | null;
  generationIds: string[] | null;
  usd: number;
  error: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  /** the step's resolved fields as claimed (RAW, 2026-10-07 — "what went in" for a script step; a script's `code` and
   *  `ports` are left out: the definition holds them); null before the claim */
  inputs?: Record<string, unknown> | null;
  outputs: Record<string, unknown> | null;
};
export type ChildRunView = {
  id: string;
  itemIndex: number;
  status: RunStatus;
  error: string | null;
  cost: RunCost;
  counts: RunCounts;
  /** E1: the item's label (params.label), null when none was given */
  label?: string | null;
  /** E1: the item's own values (params.itemKeys of the child's inputs; without them, the inputs that differ from the
   *  batch's shared ones) */
  inputs?: Record<string, unknown>;
};
export type RunView = {
  id: string;
  status: RunStatus;
  workflow: { id: string | null; slug: string | null; name: string; version: number };
  presetId: string | null;
  parentRunId: string | null;
  itemIndex: number | null;
  counts: RunCounts;
  cost: RunCost;
  inputs: Record<string, unknown>;
  outputs: Record<string, unknown> | null;
  error: string | null;
  stopAfter: string | null;
  steps: StepView[];
  /** a batch parent: its children in item order */
  children?: ChildRunView[];
  note: string | null;
  /** BP9: a Blueprints try's step context (params.blueprint) */
  blueprint?: Record<string, unknown>;
  /** ST1: a Studio try's page (params.studio) */
  studio?: Record<string, unknown>;
  /** the host that ran the run (params.worker) */
  worker?: "trigger" | "tick";
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
};

/** `estimateRun`'s answer (estimate.ts): per step, then × items */
export type RunEstimate = {
  usd: number;
  llmUsd: number;
  paidUsd: number;
  estimated: boolean;
  items: number;
  /** QP1 (2026-10-21, src/lib/workflows/quote.ts): a model step `quoted` = its figure is the provider's quote on the
   *  user's own key (`partial` = part of it is not known yet — "estimated from the clip"; `discount` = the fraction of
   *  the list price the account pays) — absent on the pure estimate */
  steps: { key: string; kind: string; usd: number; paidBy: PaidBy; text: string; quoted?: boolean; partial?: boolean; discount?: number }[];
  text: string;
  /** QP1: every paid model step was quoted on the user's key — absent on the pure estimate */
  quoted?: boolean;
};

/** the words every surface uses (the MCP, the routes, the UI) — never the provider's name */
export const WORKFLOW_WORDS = {
  noSuchWorkflow: (ref: string) => `No workflow "${ref}". list_workflows shows the system workflows and yours.`,
  notValid: (n: number) => `The workflow is not valid — ${n} ${n === 1 ? "problem" : "problems"}; nothing was run.`,
  /** the run routes' refusal (2026-12-01, the owner: say what the problems are, not how many): the first three, each
   *  "where: what", then how many more */
  notValidSaid: (problems: readonly { where: string; message: string }[]) => {
    const shown = problems.slice(0, 3).map((p) => (p.where ? `${p.where}: ${p.message}` : p.message));
    const more = problems.length - shown.length;
    return `The workflow is not valid, so nothing was run. ${shown.join(" · ")}${more > 0 ? ` · and ${more} more` : ""}`;
  },
  tooManyItems: `A run takes at most ${WORKFLOW_LIMITS.maxItems} items.`,
  cancelled: (sent: number) =>
    sent === 0
      ? "Cancelled — nothing was sent."
      : `Cancelled. ${sent} ${sent === 1 ? "job" : "jobs"} already sent will finish and ${sent === 1 ? "is" : "are"} billed; the outputs stay in History.`,
  serverStopped: "The server stopped while this step was running. Run it again.",
  timedOut: (key: string, s: number) => `Step "${key}" took longer than ${s} s and was given up; its job keeps settling into History.`,
  paused: (key: string) => `Paused after "${key}" — continue_run starts the rest.`,
  /** a run made before every run had a recipe: nothing runs it any more */
  oldEngine: "This run used the old engine, which is gone.",
  /** createRun: a workflow no recipe runs (src/lib/recipes recipeForNewRun) */
  noRecipe: "This workflow has no recipe.",
  /** RAW (2026-10-07 — Daniel: "a system library of workflows; a user can delete them; you can save your own"): the
   *  four ship as SYSTEM workflows; an edit saves a copy of the user's (store.ts copy-on-edit) */
  builtinReadOnly: "A system workflow (read-only).",
} as const;
