// Recipes: a content strategy written as code (docs/RECIPES.md). A recipe is an async function that calls its steps in
// order; this file is the runtime those calls go through, and the only thing that moves a run. It runs inside the
// Trigger.dev task (src/trigger/workflowRun.ts → runTask) and writes workflow_runs + one workflow_steps row per step,
// so the Feed, History, the run view, cancel and costs read every run the same way.
//   runTask   the task's whole work for one run: a batch (its items admitted, its status derived — batch.ts), a
//             recipe's run (runRecipe), or a run of the old engine (no params.recipe) — ended (cancel.ts).
//
// Durability: a task may stop at any point (a deploy, a crash, a newer task taking the run). Every step is keyed, so the
// next task calls the recipe again from the top and each finished step answers from its row at once; the first
// unfinished step carries on where it stood (a paid job keeps settling; an instant step runs again). The step writes are
// conditional on the row's status and attempt, so two tasks on one run never both start a step.
//
// Step kinds:
//   node(key, fields)      a provider adapter from src/lib/workflows/nodes (model · llm · gpu · measure · character …):
//                          their start / settle code, so the request on the wire is the node's own.
//                          A paid node links its generations row and waits for it to settle (the webhook's settle hook,
//                          or this task polling the provider for a missed one).
//   map(key, items, fn)    one node per item (fn(item, i) = that item's fields), `concurrency` at a time; the outputs are
//                          one list per output key, in item order (an item skipped by `onError: skip` → null).
//   code(key, fn, fields)  plain logic, run in-process: fields in (JSON), outputs out (JSON). When the outline's step is
//                          a script with ports, only its declared inputs go in and its declared outputs come out.
//   skip(key)              a step the recipe does not run this time (shown as skipped).
// A step whose outline says `onError: "skip"` answers {} when it fails (what reads it gets nulls); any other failure
// ends the run with the step's words.
// Each step's kind, title, retry and timeout come from the run's definition snapshot (the outline History shows).
import type { RunMachine } from "@/lib/workflows/worker";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cleanNote } from "@/lib/jobNotes";
import {
  costOf,
  ctxFor,
  failRunningStep,
  insertChildren,
  linkedIds,
  mapOutputs,
  missingWords,
  pokeRun,
  readRun,
  readSteps,
  referencesFor,
  resolveRunnerDeps,
  rowsOfAttempt,
  runErrorOf,
  scopeOf,
  scrubWords,
  settleStep,
  specOf,
  stepCounts,
  timeoutSOf,
  writeStep,
  type RunnerDeps,
} from "@/lib/workflows/rows";
import { endOldEngineRun, isOldEngineRun } from "@/lib/workflows/cancel";
import { serviceRun } from "@/lib/workflows/tick";
import { readPorts } from "@/lib/workflows/ports";
import {
  isTerminalRun,
  isTerminalStep,
  WORKFLOW_LIMITS,
  WORKFLOW_WORDS,
  type NodeDef,
  type NodeStartResult,
  type RunStatus,
  type StepSpec,
  type WorkflowDefinition,
  type WorkflowRunRow,
  type WorkflowStepRow,
} from "@/lib/workflows/types";
import { claimRun, ownerOf, runAsWorker } from "@/lib/workflows/worker";
import { runBatch } from "./batch";
import { recipeOfRun } from "./index";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const iso = (ms: number) => new Date(ms).toISOString();
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const ERROR_MAX = 600;

/** how long one node start may take (uploads + submit): no clock in the task, but a bound for the node's own checks */
export const START_BUDGET_MS = 15 * 60_000;
/** a paid step in flight: look at its row (and poll the provider) this often */
export const PAID_POLL_MS = 60_000;
/** 12-02: how soon to look again at a paid step that has run `ms`: a quick model (a cut-out, a depth map, SAM 3) is
 *  done in seconds, and a missed or late webhook left it waiting out a whole PAID_POLL_MS (40–80 s for a 5 s job) —
 *  every 3 s for its first 30 s, every 10 s to 2 min, then every minute. Pure. */
export function paidPollMs(ms: number): number {
  return ms < 30_000 ? 3_000 : ms < 120_000 ? 10_000 : PAID_POLL_MS;
}
const runningMs = (row: { started_at: string | null }, at: number): number => (row.started_at ? Math.max(0, at - Date.parse(row.started_at)) : Infinity);
/** a step claimed by someone else, or backing off before a retry: look again this soon */
export const BUSY_WAIT_MS = 10_000;
/** the task's own life cap; past it the run is handed back (the minute tick wakes a new task once it is overdue) */
export const MAX_TASK_MS = 6 * 3600_000;

// ── what a recipe sees ───────────────────────────────────────────────────────────────────────────────────────────
export type RecipeCtx = {
  /** the run's inputs (defaults applied at creation); a missing key reads undefined (a node then gets null) */
  input: (key: string) => unknown;
  /** the run's id */
  runId: string;
  node: (key: string, fields: Obj) => Promise<Obj>;
  map: <T>(key: string, items: unknown, fieldsOf: (item: T, index: number) => Obj) => Promise<Obj>;
  code: <I extends Obj, O extends Obj>(key: string, fn: (inputs: I) => O, fields: I) => Promise<O>;
  skip: (key: string) => Promise<void>;
  /** the run's definition snapshot (the outline History shows) */
  outline: WorkflowDefinition;
};
export type Recipe = {
  slug: string;
  name: string;
  /** the built-in definition this recipe runs (its steps are the outline a run snapshots): slug + version */
  outline: { slug: string; version: number };
  /** its SETTINGS block (the models and the values you change most) — list_recipes shows it */
  settings: Readonly<Record<string, unknown>>;
  /** FG1 (2026-12-03): the steps whose rows are its final generations — every other step's rows are steps on the way
   *  (a depth map, a mask, a cut-out), left out of the Feed (workflows/finalSteps.ts). Absent = read from the run's
   *  definition (the `one` recipe: its one step, when the outputs read it). */
  finals?: readonly string[];
  /** RL1: the Trigger.dev machine its task needs (worker.ts RUN_MACHINES); absent = the task's default (small-1x).
   *  OM1 (2026-12-14): or chosen from the run's inputs at createRun (a batch's item from its own) — Pose control asks for
   *  medium-1x only when its Control runs DWPose on the worker; undefined = the default */
  machine?: RunMachine | ((inputs: Readonly<Obj>) => RunMachine | undefined);
  /** PR1 (2026-12-03): why it may not run right now (null = it may) — the run then fails with these words before any
   *  step, whether it is new, continued, retried or woken from a pause */
  off?: () => string | null;
  run: (ctx: RecipeCtx) => Promise<Obj>;
};

// ── control flow (thrown through the recipe, caught by runRecipe) ─────────────────────────────────────────────────
class StepFailed extends Error {
  constructor(readonly key: string, readonly words: string) {
    super(words);
  }
}
class RecipeOffError extends Error {}
class Stop extends Error {
  /** types.ts isTaskStop: a node that catches around ctx.wait rethrows it */
  readonly taskStop = true;
  constructor(readonly why: "paused" | "ended" | "superseded" | "capped", readonly key?: string) {
    super(why);
  }
}

/** The fields as a node takes them: top-level missing → null, a missing key inside an object dropped, a missing entry
 *  of a list → null (the outline's reference rule, so a node receives the same bytes whichever way its fields were
 *  written). */
export function plainFields(fields: Obj): Obj {
  const deep = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map((x) => (x === undefined ? null : deep(x)));
    if (isObj(v)) {
      const out: Obj = {};
      for (const [k, x] of Object.entries(v)) if (x !== undefined) out[k] = deep(x);
      return out;
    }
    return v;
  };
  const out: Obj = {};
  for (const [k, v] of Object.entries(fields)) out[k] = v === undefined ? null : deep(v);
  return out;
}
const json = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null)) as T;

export type RecipeDeps = {
  admin: SupabaseClient;
  /** this task's run id on Trigger.dev — the ownership mark (the newest task owns the run) */
  taskId: string;
  /** Trigger.dev's wait (checkpointed; never inside a Promise.all) */
  wait: (ms: number) => Promise<void>;
  now?: () => number;
  /** the rows' deps (the node registry, ids, owner ids) — the goldens' fakes */
  runner?: Partial<RunnerDeps>;
  /** settle in-flight rows by asking the provider (a missed webhook) + expire claims — the goldens' fake */
  poll?: (admin: SupabaseClient, run: WorkflowRunRow) => Promise<void>;
  log?: (line: string) => void;
};
export type RecipeOutcome = "done" | "failed" | "paused" | "ended" | "superseded" | "capped" | "gone";

const defaultPoll = async (admin: SupabaseClient, run: WorkflowRunRow) => {
  // the run's in-flight net (tick.ts serviceRun): its rows polled at the provider, linked steps settled, claims expired
  await serviceRun(admin, run, { budgetMs: 90_000 });
};

/** The task's whole work for one run (the header). Throws only when the database cannot be reached. */
export async function runTask(runId: string, userId: string, d: RecipeDeps): Promise<{ recipe: string | null; outcome: RecipeOutcome | "old-engine" }> {
  const { admin } = d;
  const now = d.now ?? (() => Date.now());
  const run = await readRun(admin, runId);
  if (!run || run.user_id !== userId) return { recipe: null, outcome: "gone" };
  const recipe = recipeOfRun(run);
  if (!recipe && (await isOldEngineRun(admin, run))) {
    await endOldEngineRun(admin, run, now());
    return { recipe: null, outcome: "old-engine" };
  }
  if (run.items) {
    if (isTerminalRun(run.status) || run.status === "paused") return { recipe: run.params.recipe ?? null, outcome: "ended" };
    const b = await runBatch(run, { admin, taskId: d.taskId, wait: d.wait, now, maxTaskMs: MAX_TASK_MS, log: d.log ?? (() => undefined) });
    return { recipe: run.params.recipe ?? null, outcome: b === "cancelled" ? "ended" : b };
  }
  if (!recipe) {
    // a slug no recipe answers to any more: nothing can run it
    await endOldEngineRun(admin, run, now());
    return { recipe: null, outcome: "old-engine" };
  }
  return { recipe: recipe.slug, outcome: await runRecipe(recipe, runId, d) };
}

/** Run `recipe` for the run `runId` until it ends, pauses, or another task takes it over. Never throws for a step's
 *  failure (the run is failed with the step's words); throws only when the database cannot be reached. */
export async function runRecipe(recipe: Recipe, runId: string, d: RecipeDeps): Promise<RecipeOutcome> {
  const { admin } = d;
  const now = d.now ?? (() => Date.now());
  const deps = await resolveRunnerDeps({ ...(d.runner ?? {}), now });
  const poll = d.poll ?? defaultPoll;
  const log = d.log ?? (() => undefined);
  const t0 = now();

  let run = await readRun(admin, runId);
  if (!run) return "gone";
  if (isTerminalRun(run.status) || run.status === "paused") return "ended";
  // a batch item waits for its batch to admit it (the parent flips it to running, then wakes this task)
  if (run.status === "queued" && run.parent_run_id) return "ended";
  if (run.items) throw new Error(`recipe "${recipe.slug}": run ${runId} is a batch — runTask runs it`);
  await claimRun(admin, run, d.taskId, now());
  run = (await readRun(admin, runId))!;
  const def = run.definition;

  // one row per step (the outline), then queued → running
  if (!(await readSteps(admin, run.id)).length) {
    const at = iso(now());
    const fresh = def.steps.map((s) => ({
      id: deps.stepId(run!.id, s.key, null), run_id: run!.id, user_id: run!.user_id, key: s.key, kind: s.kind, map_index: null,
      status: "pending", attempt: 0, usd: 0, created_at: at, updated_at: at,
    }));
    const { error } = await admin.from("workflow_steps").upsert(fresh, { onConflict: "id", ignoreDuplicates: true });
    if (error) throw new Error(`recipe steps insert: ${error.message}`);
  }
  if (run.status === "queued") {
    const at = iso(now());
    await admin.from("workflow_runs").update({ status: "running", started_at: run.started_at ?? at, updated_at: at }).eq("id", run.id).eq("status", "queued");
  }

  let owners: readonly string[] | null = null;

  /** the run as it stands: still ours and still live, else Stop; `heartbeat` = the wake time the minute tick reads
   *  (a run whose task died is woken again once it is 10 min past it) */
  const live = async (heartbeatMs: number): Promise<WorkflowRunRow> => {
    const r = await readRun(admin, runId);
    if (!r || isTerminalRun(r.status) || r.status === "paused") throw new Stop("ended");
    const owner = ownerOf(r);
    if (owner && owner !== d.taskId) throw new Stop("superseded");
    if (now() - t0 > MAX_TASK_MS) throw new Stop("capped");
    await admin.from("workflow_runs").update({ next_wake_at: iso(now() + heartbeatMs) }).eq("id", runId).in("status", ["queued", "running"]);
    run = r;
    return r;
  };
  const rowOf = async (key: string): Promise<WorkflowStepRow> => {
    const row = (await readSteps(admin, runId)).find((s) => s.key === key && s.map_index === null);
    if (!row) throw new Error(`recipe "${recipe.slug}": the run's outline has no step "${key}"`);
    return row;
  };
  /** a finished step: pause here when the run was asked to stop after it */
  const finished = (r: WorkflowRunRow, key: string) => {
    if (r.stop_after === key) throw new Stop("paused", key);
  };
  const fail = async (row: WorkflowStepRow, words: string, from: readonly string[]): Promise<never> => {
    const t = now();
    await writeStep(admin, row, from, { status: "failed", outputs: null, error: words.slice(0, ERROR_MAX), finished_at: iso(t), claimed_until: null }, t);
    throw new StepFailed(row.key, words);
  };
  /** a step that fails before it was claimed (its fields cannot go): skipped (`onError: skip`) or failed — the loop
   *  that called it reads the row again */
  const failPending = async (row: WorkflowStepRow, spec: StepSpec | undefined, words: string): Promise<void> => {
    const t = now();
    const skipIt = spec?.onError === "skip";
    await writeStep(admin, row, ["pending", "ready"], { status: skipIt ? "skipped" : "failed", outputs: null, error: words.slice(0, ERROR_MAX), finished_at: iso(t), claimed_until: null }, t);
  };
  const backingOff = (row: WorkflowStepRow) => !!row.claimed_until && Date.parse(row.claimed_until) > now();

  // ── node(key, fields) ──────────────────────────────────────────────────────────────────────────────────────────
  const node = async (key: string, given: Obj): Promise<Obj> => {
    const fields = plainFields(given);
    for (;;) {
      const r = await live(PAID_POLL_MS * 3);
      const row = await rowOf(key);
      const def0 = deps.registry[row.kind];
      if (!def0) return fail(row, `Step "${key}": there is no node "${row.kind}".`, ["pending", "ready", "running"]);
      if (row.status === "done") {
        finished(r, key);
        return row.outputs ?? {};
      }
      if (row.status === "failed") throw new StepFailed(key, row.error ?? "failed");
      if (row.status === "skipped") {
        finished(r, key);
        return {}; // its `onError: skip` — what reads it gets nulls
      }
      if (row.status === "cancelled") throw new StepFailed(key, row.error ?? `Step "${key}" did not run.`);
      if (row.status === "running") {
        if (linkedIds(row).length) {
          const o = await settleStep(admin, r, row, deps);
          if (o === "pending" || o === "noop") {
            await poll(admin, r);
            const again = await rowOf(key);
            if (again.status === "running") await d.wait(paidPollMs(runningMs(again, now())));
          }
          continue;
        }
        // wave 4 A3: a node that kept its submitted job on the row (voice, lipsync — ctx.saveJob) and whose task stopped
        // mid-wait: this task looks at the SAME job (NodeDef.resume) — never a second submit
        const job = def0.resume && isObj(row.outputs) && isObj(row.outputs.job) ? row.outputs.job : null;
        if (job) {
          await resume(r, row, def0, job);
          continue;
        }
        // claimed and not linked: a start in another task, or one this task lost when it stopped. Its rows (a paid
        // node's) are linked by the claim expiry; an instant one is retried or failed by it (rows.ts expireClaims).
        await poll(admin, r);
        await d.wait(BUSY_WAIT_MS);
        continue;
      }
      // pending / ready
      if (backingOff(row)) {
        await d.wait(Math.min(BUSY_WAIT_MS * 3, Math.max(1_000, Date.parse(row.claimed_until!) - now())));
        continue;
      }
      await start(r, row, def0, fields);
    }
  };

  /** one start of a node step (no time budget: the task has no clock) */
  const start = async (r: WorkflowRunRow, row: WorkflowStepRow, nd: NodeDef, fields0: Obj): Promise<void> => {
    const spec = specOf(def, row.key);
    const missing = nd.inputs.filter((f) => f.required === true && f.default === undefined && f.forced === undefined && fields0[f.name] === null).map((f) => f.name);
    if (missing.length) return failPending(row, spec, scrubWords(missingWords(missing)));
    // the note the step's rows carry: its own when its node takes one, else the run's
    const takesNote = nd.inputs.some((f) => f.name === "note");
    const note = (takesNote ? cleanNote(fields0.note) : null) ?? cleanNote(r.params.note);
    const fields = takesNote && note && !cleanNote(fields0.note) ? { ...fields0, note } : fields0;
    owners ??= await deps.ownerIds(admin, r.user_id);
    const t = now();
    const attempt = row.attempt + 1;
    const claimed = await writeStep(admin, row, ["pending", "ready"], {
      status: "running", attempt, inputs: fields, claimed_until: iso(t + timeoutSOf(spec, nd) * 1000), claimed_by: "worker",
      started_at: iso(t), finished_at: null, error: null, outputs: null, generation_id: null, generation_ids: null, usd: 0,
    }, t);
    if (!claimed) return; // another task took it: the loop reads it again
    const step: WorkflowStepRow = { ...row, status: "running", attempt, inputs: fields };
    const ctx = await nodeCtx(r, step, nd, fields, note);
    let res: NodeStartResult;
    try {
      res = await nd.start(ctx, fields);
    } catch (e) {
      if (e instanceof Stop) throw e; // ctx.wait: the run ended or passed to a newer task — the step stays as it is
      console.error(`recipe step ${row.id} (${row.kind}) threw:`, errText(e));
      res = { ok: false, status: 500, error: scrubWords(errText(e)), transient: true };
    }
    if (!res.ok && res.deferred === true && (!nd.paid || !(await rowsOfAttempt(admin, r, step.id, attempt, deps)).length)) {
      // the node asked for more time and sent nothing: as if never claimed
      await writeStep(admin, step, ["running"], {
        status: "pending", attempt: row.attempt, inputs: row.inputs ?? null, claimed_until: null, claimed_by: null, started_at: null, finished_at: null, error: null,
      }, now());
      await d.wait(BUSY_WAIT_MS);
      return;
    }
    await land(r, step, nd, spec, res);
  };

  /** the ctx a node's start (or resume) gets: the run's, its references (a paid node), and the task's waits — a wait
   *  moves the run's heartbeat first (the minute tick wakes no second task while a node waits on its job), and after it
   *  reads the run: ended, paused or taken by a newer task (a wake's pokeRun) → this task stops there, so two tasks
   *  never follow one job and a cancelled run is not polled on */
  const nodeCtx = async (r: WorkflowRunRow, step: WorkflowStepRow, nd: NodeDef, fields: Obj, note: string | null) => {
    const ctx = ctxFor(admin, r, step, step.attempt, deps, now() + START_BUDGET_MS, note, owners ?? undefined, recipe.finals);
    if (nd.paid) {
      const references = referencesFor(def, scopeOf(r, await readSteps(admin, r.id)), fields);
      if (references) ctx.extraParams = { ...ctx.extraParams, references };
    }
    ctx.wait = async (ms: number) => {
      await admin.from("workflow_runs").update({ next_wake_at: iso(now() + ms + PAID_POLL_MS * 3) }).eq("id", runId).in("status", ["queued", "running"]);
      await d.wait(ms);
      const now1 = await readRun(admin, runId);
      if (!now1 || isTerminalRun(now1.status) || now1.status === "paused") throw new Stop("ended");
      const owner = ownerOf(now1);
      if (owner && owner !== d.taskId) throw new Stop("superseded");
    };
    ctx.saveJob = async (job: Obj) => {
      try {
        return await writeStep(admin, step, ["running"], { outputs: { job: json(job) } }, now());
      } catch (e) {
        console.error(`recipe step ${step.id} (${step.kind}): its job could not be kept:`, errText(e));
        return false;
      }
    };
    return ctx;
  };

  /** a node step that kept its job and whose task stopped mid-wait (wave 4 A3): claimed again at the SAME attempt (its
   *  job is that attempt's), then the node looks at the job (NodeDef.resume — it never submits) and lands as a start */
  const resume = async (r: WorkflowRunRow, row: WorkflowStepRow, nd: NodeDef, job: Obj): Promise<void> => {
    const spec = specOf(def, row.key);
    owners ??= await deps.ownerIds(admin, r.user_id);
    const t = now();
    const claimed = await writeStep(admin, row, ["running"], { claimed_until: iso(t + timeoutSOf(spec, nd) * 1000), claimed_by: "worker" }, t);
    if (!claimed) return; // settled or moved meanwhile: the loop reads it again
    const fields = isObj(row.inputs) ? row.inputs : {};
    const ctx = await nodeCtx(r, row, nd, fields, cleanNote(r.params.note));
    let res: NodeStartResult;
    try {
      res = await nd.resume!(ctx, fields, job);
    } catch (e) {
      if (e instanceof Stop) throw e;
      console.error(`recipe step ${row.id} (${row.kind}) threw on resume:`, errText(e));
      res = { ok: false, status: 500, error: scrubWords(errText(e)), transient: true };
    }
    await land(r, row, nd, spec, res);
  };

  /** a start's (or a resume's) answer written: done · linked · retry / skipped / failed */
  const land = async (r: WorkflowRunRow, step: WorkflowStepRow, nd: NodeDef, spec: StepSpec | undefined, res: NodeStartResult): Promise<void> => {
    const attempt = step.attempt;
    const via = r.params.via?.token ?? null;
    const done = now();
    let link: { one: string | null; many: string[] | null } | null = null;
    if (res.ok) {
      const many = res.generationIds?.length ? res.generationIds : null;
      const one = res.generationId ?? null;
      if (one || many) link = { one, many };
      else {
        await writeStep(admin, step, ["running"], {
          status: "done", outputs: isObj(res.outputs) ? res.outputs : {}, usd: Math.max(0, num(res.usd)), via_token: via, finished_at: iso(done), claimed_until: null,
        }, done);
        return;
      }
    } else if (res.status === 409 && nd.paid) {
      // the deterministic id is taken: this attempt's row(s) exist already (a start that stopped half way) — link them
      const found = await rowsOfAttempt(admin, r, step.id, attempt, deps);
      if (found.length) link = found.length === 1 ? { one: found[0], many: null } : { one: null, many: found };
    }
    if (link) {
      await writeStep(admin, step, ["running"], { generation_id: link.one, generation_ids: link.many, usd: 0, via_token: via }, done);
      return; // the loop settles it (a row that settled before this link included)
    }
    if (res.ok) return;
    // retry (pending, backing off) · skipped (`onError: skip`) · failed — the loop reads the row again
    await failRunningStep(admin, r, step, spec, nd, { error: res.error, transient: res.transient, refused: res.refused, declined: res.declined }, deps);
  };

  // ── map(key, items, fieldsOf) ──────────────────────────────────────────────────────────────────────────────────
  // A map step: the parent claimed with the list on `inputs.items`, one child row per item, at most
  // `concurrency` children in flight (the step's, else the run's); a child that fails without `onError: skip` fails the
  // parent ("Item N: …"); all children terminal → the parent done with one list per output key.
  const map = async <T,>(key: string, list: unknown, fieldsOf: (item: T, index: number) => Obj): Promise<Obj> => {
    for (;;) {
      const r = await live(PAID_POLL_MS * 3);
      const rows = await readSteps(admin, runId);
      const p = rows.find((s) => s.key === key && s.map_index === null);
      if (!p) throw new Error(`recipe "${recipe.slug}": the run's outline has no step "${key}"`);
      const spec = specOf(def, key);
      const nd = deps.registry[p.kind];
      if (!nd) return fail(p, `Step "${key}": there is no node "${p.kind}".`, ["pending", "ready", "running"]);
      if (p.status === "done") {
        finished(r, key);
        return p.outputs ?? {};
      }
      if (p.status === "skipped") {
        finished(r, key);
        return {};
      }
      if (p.status === "failed" || p.status === "cancelled") throw new StepFailed(key, p.error ?? `Step "${key}" did not run.`);
      if (p.status === "pending" || p.status === "ready") {
        const words = !Array.isArray(list)
          ? `"map" needs a list; this one is ${list === null || list === undefined ? "empty" : `a ${typeof list}`}.`
          : list.length > WORKFLOW_LIMITS.maxMapItems ? `"map" takes at most ${WORKFLOW_LIMITS.maxMapItems} items; this list has ${list.length}.` : null;
        if (words) {
          await failPending(p, spec, words);
          continue;
        }
        const items = json(list as unknown[]);
        const t = now();
        const claimed = await writeStep(admin, p, ["pending", "ready"], {
          status: "running", attempt: p.attempt + 1, inputs: { items }, claimed_by: "worker", claimed_until: null, started_at: iso(t),
          finished_at: null, error: null, outputs: null,
        }, t);
        if (!claimed) continue;
        const parent = { ...p, attempt: p.attempt + 1, status: "running" as const, inputs: { items } };
        if (!items.length) await writeStep(admin, parent, ["running"], { status: "done", outputs: mapOutputs([], nd), finished_at: iso(t) }, t);
        else await insertChildren(admin, r, parent, items.length, deps);
        continue;
      }
      // running: its children
      const items = isObj(p.inputs) && Array.isArray(p.inputs.items) ? (p.inputs.items as T[]) : [];
      const kids = rows.filter((s) => s.key === key && s.map_index !== null).sort((a, b) => (a.map_index ?? 0) - (b.map_index ?? 0));
      if (!kids.length && items.length) {
        await insertChildren(admin, r, p, items.length, deps); // claimed, the children never written (a stop in between)
        continue;
      }
      const failedKid = kids.find((k) => k.status === "failed");
      if (failedKid) {
        const n = (failedKid.map_index ?? 0) + 1;
        const t = now();
        await writeStep(admin, p, ["running"], { status: "failed", error: `Item ${n}: ${failedKid.error ?? "failed"}`.slice(0, ERROR_MAX), finished_at: iso(t) }, t);
        throw new StepFailed(key, `item ${n}: ${failedKid.error ?? "failed"}`);
      }
      if (kids.every((k) => isTerminalStep(k.status))) {
        const t = now();
        await writeStep(admin, p, ["running"], { status: "done", outputs: mapOutputs(kids, nd), finished_at: iso(t), claimed_until: null }, t);
        continue;
      }
      let moved = false;
      for (const k of kids.filter((x) => x.status === "running" && linkedIds(x).length)) {
        const o = await settleStep(admin, r, k, deps);
        if (o !== "pending" && o !== "noop") moved = true;
      }
      if (moved) continue;
      const limit = spec?.concurrency ?? r.concurrency;
      const busy = kids.filter((k) => k.status === "running").length;
      const free = kids.filter((k) => (k.status === "pending" || k.status === "ready") && !backingOff(k)).slice(0, Math.max(0, limit - busy));
      for (const k of free) {
        const i = k.map_index ?? 0;
        await start(r, k, nd, plainFields(fieldsOf(items[i], i)));
      }
      if (free.length) continue;
      // in flight or backing off: the provider's answer (the hook wakes a task; this one polls for a missed one)
      await poll(admin, r);
      const again = await readSteps(admin, runId);
      const inFlight = again.filter((s) => s.key === key && s.map_index !== null && s.status === "running");
      if (inFlight.length) await d.wait(kids.some((k) => linkedIds(k).length) ? paidPollMs(Math.min(...inFlight.map((s) => runningMs(s, now())))) : BUSY_WAIT_MS);
      else await d.wait(BUSY_WAIT_MS);
    }
  };

  // ── code(key, fn, fields) ──────────────────────────────────────────────────────────────────────────────────────
  // A script step of the outline (`ports`) takes its declared inputs (a missing optional one → null, a missing required
  // one fails the step in the script node's words) and keeps its declared outputs (a missing one → null).
  const portsOf = (key: string) => {
    const spec = specOf(def, key);
    const w = spec && isObj(spec.with) ? spec.with : null;
    const ports = w && w.ports !== undefined ? readPorts(w.ports) : null;
    return { spec, ports: ports && ports.ok ? ports : null };
  };
  const code = async <I extends Obj, O extends Obj>(key: string, fn: (inputs: I) => O, given: I): Promise<O> => {
    const { spec, ports } = portsOf(key);
    let fields = json(plainFields(given)) as Obj;
    if (ports) fields = Object.fromEntries(ports.inputs.map((p) => [p.key, fields[p.key] ?? null]));
    const r = await live(PAID_POLL_MS * 3);
    const row = await rowOf(key);
    if (row.status === "done") {
      finished(r, key);
      return (row.outputs ?? {}) as O;
    }
    if (row.status === "skipped") {
      finished(r, key);
      return {} as O;
    }
    if (row.status === "failed" || row.status === "cancelled") throw new StepFailed(key, row.error ?? `Step "${key}" did not run.`);
    // pending, or running (a task that stopped in the middle — the code is pure, so it simply runs again)
    const t = now();
    const attempt = row.attempt + 1;
    const claimed = await writeStep(admin, row, ["pending", "ready", "running"], {
      status: "running", attempt, inputs: fields, claimed_until: iso(t + 60_000), claimed_by: "worker",
      started_at: iso(t), finished_at: null, error: null, outputs: null, usd: 0,
    }, t);
    if (!claimed) return code(key, fn, given);
    const step = { ...row, status: "running" as const, attempt };
    let outputs: Obj;
    try {
      const missing = (ports?.inputs ?? []).find((p) => fields[p.key] === null && !p.optional);
      if (missing) throw new Error(`"${missing.key}" is missing — the script's ports declare it as a required input.`);
      outputs = json(fn(json(fields) as I)) as Obj;
      if (!isObj(outputs)) throw new Error("the step gave no object");
      if (ports) outputs = Object.fromEntries(ports.outputs.map((p) => [p.key, outputs[p.key] ?? null]));
    } catch (e) {
      const words = scrubWords(errText(e));
      const t2 = now();
      const skipIt = spec?.onError === "skip";
      await writeStep(admin, step, ["running"], { status: skipIt ? "skipped" : "failed", outputs: null, error: words.slice(0, ERROR_MAX), finished_at: iso(t2), claimed_until: null }, t2);
      if (!skipIt) throw new StepFailed(key, words);
      finished(r, key);
      return {} as O;
    }
    const t2 = now();
    await writeStep(admin, step, ["running"], { status: "done", outputs, finished_at: iso(t2), claimed_until: null }, t2);
    finished(r, key);
    return outputs as O;
  };

  // ── skip(key) ──────────────────────────────────────────────────────────────────────────────────────────────────
  const skip = async (key: string): Promise<void> => {
    const r = await live(PAID_POLL_MS * 3);
    const row = await rowOf(key);
    if (row.status === "pending" || row.status === "ready") {
      const t = now();
      await writeStep(admin, row, ["pending", "ready"], { status: "skipped", outputs: null, finished_at: iso(t) }, t);
    }
    finished(r, key);
  };

  const ctx: RecipeCtx = {
    runId,
    input: (k) => (Object.prototype.hasOwnProperty.call(run!.inputs ?? {}, k) ? run!.inputs[k] : undefined),
    node,
    map,
    code,
    skip,
    outline: def,
  };

  // ── run it, then write the outcome ──────────────────────────────────────────────────────────────────────────────
  let status: RunStatus;
  let error: string | null = null;
  let outputs: Obj | null = null;
  const off = recipe.off?.() ?? null;
  try {
    if (off) throw new RecipeOffError(off);
    outputs = json(await runAsWorker(runId, () => recipe.run(ctx)));
    status = "done";
  } catch (e) {
    if (e instanceof Stop) {
      if (e.why !== "paused") {
        log(`recipe ${recipe.slug} run ${runId}: ${e.why}`);
        return e.why;
      }
      status = "paused";
      error = WORKFLOW_WORDS.paused(e.key ?? "");
    } else if (e instanceof StepFailed) {
      status = "failed";
      error = runErrorOf(e.key, e.words);
    } else if (e instanceof RecipeOffError) {
      status = "failed";
      error = e.message;
    } else throw e;
  }
  const end = now();
  if (status === "failed") {
    // what never started is cancelled, and what was claimed with nothing sent; paid steps in flight settle into History
    const stopped = { status: "cancelled", finished_at: iso(end), claimed_until: null, updated_at: iso(end) };
    await admin.from("workflow_steps").update(stopped).eq("run_id", runId).in("status", ["pending", "ready"]);
    await admin.from("workflow_steps").update(stopped).eq("run_id", runId).eq("status", "running").is("generation_id", null).is("generation_ids", null);
  }
  if (status === "done") {
    // the steps the recipe never called (none in a straight recipe) are skipped, so the counts add up
    await admin.from("workflow_steps").update({ status: "skipped", finished_at: iso(end), updated_at: iso(end) }).eq("run_id", runId).in("status", ["pending", "ready"]);
  }
  const rows = await readSteps(admin, runId);
  const cost = await costOf(admin, run, rows);
  const terminal = status === "done" || status === "failed";
  const { data, error: wErr } = await admin
    .from("workflow_runs")
    .update({
      status, error, outputs, counts: stepCounts(rows), cost,
      next_wake_at: null, finished_at: terminal ? iso(end) : null, updated_at: iso(end),
    })
    .eq("id", runId)
    .in("status", ["queued", "running"])
    .select("id");
  if (wErr) throw new Error(`recipe run write: ${wErr.message}`);
  if (!(data ?? []).length) return "ended"; // cancelled under us
  if (terminal && run.parent_run_id) await pokeRun(admin, run.parent_run_id, now()); // its batch derives, admits the next item
  if (terminal && typeof (run.params as { note?: unknown } | null)?.note === "string") {
    await (await import("@/lib/trending/copies")).settleTrendingCopy(admin, run, status);
  }
  log(`recipe ${recipe.slug} run ${runId}: ${status}${error ? ` — ${error}` : ""}`);
  return status === "done" ? "done" : status === "failed" ? "failed" : "paused";
}
