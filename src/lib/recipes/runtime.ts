// Recipes: a content strategy written as code (docs/RECIPES.md). A recipe is an async function that calls its steps in
// order; this file is the runtime those calls go through. It runs inside the Trigger.dev task (src/trigger/workflowRun.ts)
// and writes the same tables the graph runner writes (workflow_runs + one workflow_steps row per step), so the Feed,
// History, the run view, cancel and costs read a recipe's run exactly like any other.
//
// Durability: a task may stop at any point (a deploy, a crash, a newer task taking the run). Every step is keyed, so the
// next task calls the recipe again from the top and each finished step answers from its row at once; the first
// unfinished step carries on where it stood (a paid job keeps settling; an instant step runs again). The step writes are
// conditional on the row's status and attempt, so two tasks on one run never both start a step.
//
// Step kinds:
//   node(key, fields)      a provider adapter from src/lib/workflows/nodes (model · llm · gpu · measure · character …):
//                          the same start / settle code the graph runner calls, so the request on the wire is the same.
//                          A paid node links its generations row and waits for it to settle (the webhook's settle hook,
//                          or this task polling the provider for a missed one).
//   code(key, fn, fields)  plain logic, run in-process: fields in (JSON), outputs out (JSON).
//   skip(key)              a step the recipe does not run this time (shown as skipped).
// Each step's kind, title, retry and timeout come from the run's definition snapshot (the outline History shows).
import type { SupabaseClient } from "@supabase/supabase-js";
import { cleanNote } from "@/lib/jobNotes";
import {
  costOf,
  ctxFor,
  failRunningStep,
  linkedIds,
  missingWords,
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
} from "@/lib/workflows/runner";
import { serviceRun } from "@/lib/workflows/tick";
import {
  isTerminalRun,
  WORKFLOW_WORDS,
  type NodeDef,
  type NodeStartResult,
  type RunStatus,
  type WorkflowRunRow,
  type WorkflowStepRow,
} from "@/lib/workflows/types";
import { claimRun, ownerOf, runAsWorker } from "@/lib/workflows/worker";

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
/** a step claimed by someone else, or backing off before a retry: look again this soon */
export const BUSY_WAIT_MS = 10_000;
/** the task's own life cap; past it the run is handed back (the minute tick wakes a new task once it is overdue) */
export const MAX_TASK_MS = 6 * 3600_000;

// ── what a recipe sees ───────────────────────────────────────────────────────────────────────────────────────────
export type RecipeCtx = {
  /** the run's inputs (defaults applied at creation); a missing key reads undefined (a node then gets null, as from a
   *  graph reference) */
  input: (key: string) => unknown;
  /** the run's id */
  runId: string;
  node: (key: string, fields: Obj) => Promise<Obj>;
  code: <I extends Obj, O extends Obj>(key: string, fn: (inputs: I) => O, fields: I) => Promise<O>;
  skip: (key: string) => Promise<void>;
};
export type Recipe = {
  slug: string;
  name: string;
  /** the built-in definition this recipe runs (its steps are the outline a run snapshots): slug + version */
  outline: { slug: string; version: number };
  run: (ctx: RecipeCtx) => Promise<Obj>;
};

// ── control flow (thrown through the recipe, caught by runRecipe) ─────────────────────────────────────────────────
class StepFailed extends Error {
  constructor(readonly key: string, readonly words: string) {
    super(words);
  }
}
class Stop extends Error {
  constructor(readonly why: "paused" | "ended" | "superseded" | "capped", readonly key?: string) {
    super(why);
  }
}

/** The fields as the graph runner resolves them: top-level missing → null, a missing key inside an object dropped, a
 *  missing entry of a list → null. So a node receives what it received from the graph definition, byte for byte. */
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
  /** the graph runner's deps (the node registry, ids, owner ids) — the goldens' fakes */
  runner?: Partial<RunnerDeps>;
  /** settle in-flight rows by asking the provider (a missed webhook) + expire claims — the goldens' fake */
  poll?: (admin: SupabaseClient, run: WorkflowRunRow) => Promise<void>;
  log?: (line: string) => void;
};
export type RecipeOutcome = "done" | "failed" | "paused" | "ended" | "superseded" | "capped" | "gone";

const defaultPoll = async (admin: SupabaseClient, run: WorkflowRunRow) => {
  // the tick's own service of one run (in-flight rows polled at the provider, linked steps settled, claims expired),
  // without its advance: the recipe is the one that moves the run on
  await serviceRun(admin, run, { budgetMs: 90_000, source: "worker", deps: { advance: async () => ({ leased: false, status: run.status, started: 0, settled: 0 }) } });
};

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
            if (again.status === "running") await d.wait(PAID_POLL_MS);
          }
          continue;
        }
        // claimed and not linked: a start in another task, or one this task lost when it stopped. Its rows (a paid
        // node's) are linked by the claim expiry; an instant one is retried or failed by it (the tick's own rule).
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

  /** one start of a node step (the graph runner's startNode + afterStart, with no time budget) */
  const start = async (r: WorkflowRunRow, row: WorkflowStepRow, nd: NodeDef, fields0: Obj): Promise<void> => {
    const spec = specOf(def, row.key);
    const missing = nd.inputs.filter((f) => f.required === true && f.default === undefined && f.forced === undefined && fields0[f.name] === null).map((f) => f.name);
    if (missing.length) await fail(row, scrubWords(missingWords(missing)), ["pending", "ready"]);
    // the note the step's rows carry: its own when its node takes one, else the run's (the graph runner's rule)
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
    const ctx = ctxFor(admin, r, step, attempt, deps, now() + START_BUDGET_MS, note, owners);
    if (nd.paid) {
      const references = referencesFor(def, scopeOf(r, await readSteps(admin, r.id)), fields);
      if (references) ctx.extraParams = { ...ctx.extraParams, references };
    }
    let res: NodeStartResult;
    try {
      res = await nd.start(ctx, fields);
    } catch (e) {
      console.error(`recipe step ${row.id} (${row.kind}) threw:`, errText(e));
      res = { ok: false, status: 500, error: scrubWords(errText(e)), transient: true };
    }
    const via = r.params.via?.token ?? null;
    const done = now();
    if (!res.ok && res.deferred === true && (!nd.paid || !(await rowsOfAttempt(admin, r, step.id, attempt, deps)).length)) {
      // the node asked for more time and sent nothing: as if never claimed
      await writeStep(admin, step, ["running"], {
        status: "pending", attempt: row.attempt, inputs: row.inputs ?? null, claimed_until: null, claimed_by: null, started_at: null, finished_at: null, error: null,
      }, done);
      await d.wait(BUSY_WAIT_MS);
      return;
    }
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
    const o = await failRunningStep(admin, r, step, spec, nd, { error: res.error, transient: res.transient, refused: res.refused, declined: res.declined }, deps);
    if (o === "failed" || o === "skipped") throw new StepFailed(row.key, res.error);
  };

  // ── code(key, fn, fields) ──────────────────────────────────────────────────────────────────────────────────────
  const code = async <I extends Obj, O extends Obj>(key: string, fn: (inputs: I) => O, given: I): Promise<O> => {
    const fields = json(plainFields(given)) as I;
    const r = await live(PAID_POLL_MS * 3);
    const row = await rowOf(key);
    if (row.status === "done") {
      finished(r, key);
      return (row.outputs ?? {}) as O;
    }
    if (row.status === "failed") throw new StepFailed(key, row.error ?? "failed");
    if (row.status === "skipped" || row.status === "cancelled") throw new StepFailed(key, row.error ?? `Step "${key}" did not run.`);
    // pending, or running (a task that stopped in the middle — the code is pure, so it simply runs again)
    const t = now();
    const attempt = row.attempt + 1;
    const claimed = await writeStep(admin, row, ["pending", "ready", "running"], {
      status: "running", attempt, inputs: fields, claimed_until: iso(t + 60_000), claimed_by: "worker",
      started_at: iso(t), finished_at: null, error: null, outputs: null, usd: 0,
    }, t);
    if (!claimed) return code(key, fn, given);
    const step = { ...row, status: "running" as const, attempt };
    let outputs: O;
    try {
      outputs = json(fn(json(fields)));
    } catch (e) {
      return fail(step, scrubWords(errText(e)), ["running"]);
    }
    const t2 = now();
    await writeStep(admin, step, ["running"], { status: "done", outputs, finished_at: iso(t2), claimed_until: null }, t2);
    finished(r, key);
    return outputs;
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
    code,
    skip,
  };

  // ── run it, then write the outcome ──────────────────────────────────────────────────────────────────────────────
  let status: RunStatus;
  let error: string | null = null;
  let outputs: Obj | null = null;
  try {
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
  if (terminal && typeof (run.params as { note?: unknown } | null)?.note === "string") {
    await (await import("@/lib/trending/copies")).settleTrendingCopy(admin, run, status);
  }
  if (terminal) {
    try {
      await (await import("@/lib/reviews/store")).afterRunSettled(admin, run.user_id, runId);
    } catch (e) {
      console.error(`recipe run ${runId}: reviews after the run:`, errText(e));
    }
  }
  log(`recipe ${recipe.slug} run ${runId}: ${status}${error ? ` — ${error}` : ""}`);
  return status === "done" ? "done" : status === "failed" ? "failed" : "paused";
}
