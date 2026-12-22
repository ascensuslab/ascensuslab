// Workflows worker golden (docs/WORKER.md, docs/RECIPES.md; src/lib/workflows/worker.ts, stuck.ts, tick.ts, cancel.ts,
// settleHook.ts, store.ts createRun; src/lib/recipes/runtime.ts runTask). Offline, free, NO network (every fetch fails
// the test), no Trigger.dev (a FAKE `tasks.trigger` records every call), no real database (an in-memory fake), no money
// (fake nodes t.*).
//   A  wakeRun: one call per wake — the task id, the payload, `${runId}:${minute}` (one key per wake minute, a past
//      time = now's), TTL 1h, concurrencyKey = the user, delay only for a later time; a failed trigger → ok: false,
//      never a throw; inside the run's own task → "self" (no call), another run's wake from inside it → a call;
//      workerReady (the key, or inside a task)
//   B  the task (runTask): createRun stamps params.recipe, the `one` recipe runs a one-step run — claimed
//      (params.worker / workerTask), its paid step started, polled, settled, the run done with its outputs; a newer
//      task owns it → superseded; another user's / a missing run → gone; a batch item not admitted → ended
//   C  the old engine: a run with no params.recipe — runTask ends it (cancelled, WORKFLOW_WORDS.oldEngine, finished_at,
//      no wake), its open steps with nothing sent cancelled, a step whose job is out left to settle; a batch of the old
//      engine with its items; a batch whose items carry a recipe is NOT one; continueRun refuses a paused one;
//      the tick ends the live ones and leaves the recipe runs
//   D  the stuck query (past due by > 10 min, live, oldest first; userId / runId; a queued child never) and the tick:
//      a stuck run woken (never moved here), one not stuck left alone, the trending copy jobs on the sweep only
//   E  createRun: a built-in at its recipe's version → its recipe; an unsaved one-step definition → `one`; a saved
//      workflow, a stale built-in version, an unsaved multi-step definition → refused (WORKFLOW_WORDS.noRecipe),
//      nothing written; a batch's items inherit the stamp; no worker stamp until a task claims it
//   F  the settle hook: outside the task it settles the step and wakes the run (now, no delay); inside the run's own
//      task → "self", no call; a run that is not live gets its totals; pokeRun moves next_wake_at and wakes
//   G  the children map (store side): items' labels + the keys they gave → the children's params; runView's label
//      and inputs (an older child: the values that differ from the shared ones); readChildLinks → each item's jobs;
//      readJobBriefs → status, the first output, a video's still, the error, the references
//   H  the built-ins' retry specs: every llm and paid step retries once on transient (the Carousel's edits: declined +
//      transient; Seedance's submit never), no other step retries
//   npx tsx scripts/workflows-worker-golden.mts        exit 0 = all passed; otherwise the failures, exit 1
import type { SupabaseClient } from "@supabase/supabase-js";
import type { NodeDef, NodeRegistry, NodeStartResult, SettledRow, WorkflowDefinition, WorkflowRunRow } from "@/lib/workflows/types";

const fetched: string[] = [];
globalThis.fetch = (async (input: RequestInfo | URL) => {
  fetched.push(String(input));
  throw new Error(`unstubbed fetch: ${String(input)}`);
}) as typeof fetch;
delete process.env.TRIGGER_SECRET_KEY;
delete process.env.CLOUDFLARE_R2_PUBLIC_URL;

const worker = await import("@/lib/workflows/worker");
const rows = await import("@/lib/workflows/rows");
const { stuckRuns, STUCK_AFTER_MS } = await import("@/lib/workflows/stuck");
const { tickRuns } = await import("@/lib/workflows/tick");
const { onGenerationSettled } = await import("@/lib/workflows/settleHook");
const { continueRun, isOldEngineRun } = await import("@/lib/workflows/cancel");
const store = await import("@/lib/workflows/store");
const { runTask } = await import("@/lib/recipes/runtime");
const { WORKFLOW_WORDS } = await import("@/lib/workflows/types");
const { BUILTINS } = await import("@/lib/workflows/builtins");

type Obj = Record<string, unknown>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
type Row = Record<string, Any>;

let pass = 0;
const fails: string[] = [];
let section = "";
function check(name: string, ok: boolean, detail: unknown = ""): void {
  const label = `${section} ${name}`;
  const d = typeof detail === "string" ? detail : JSON.stringify(detail);
  if (ok) pass++;
  else fails.push(`${label}${d ? ` — ${d}` : ""}`);
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${!ok && d ? ` — ${d}` : ""}`);
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const clone = <T,>(v: T): T => (v === undefined ? v : (JSON.parse(JSON.stringify(v)) as T));

// ── the fake database (the paths these calls send: conditional updates, JSON paths, projections, upserts) ──────────
function colOf(r: Row, col: string): Any {
  const parts = col.split(/->>?/).map((s) => s.trim());
  let v: Any = r[parts[0]];
  for (const k of parts.slice(1)) {
    if (v === null || v === undefined || typeof v !== "object") return null;
    v = v[k];
  }
  if (v === undefined || v === null) return null;
  return /->>[^>]*$/.test(col) && typeof v !== "string" ? (typeof v === "object" ? JSON.stringify(v) : String(v)) : v;
}
function project(r: Row, cols: string | null): Row {
  if (!cols || cols.trim() === "*") return clone(r);
  const out: Row = {};
  for (const part of cols.split(",").map((s) => s.trim()).filter(Boolean)) {
    const m = /^(\w+):(.+)$/.exec(part);
    const alias = m ? m[1] : part.split(/->>?/).pop()!.trim();
    out[alias] = clone(colOf(r, m ? m[2] : part));
  }
  return out;
}
function cond(expr: string): (r: Row) => boolean {
  const i = expr.indexOf(".");
  const j = expr.indexOf(".", i + 1);
  const col = expr.slice(0, i);
  const op = expr.slice(i + 1, j);
  const raw = expr.slice(j + 1);
  const val = raw.length > 1 && raw.startsWith('"') && raw.endsWith('"') ? raw.slice(1, -1) : raw;
  if (op === "is") return (r) => (val === "null" ? colOf(r, col) === null : String(colOf(r, col)) === val);
  if (op === "lt") return (r) => colOf(r, col) !== null && colOf(r, col) < val;
  if (op === "not" && val === "is.null") return (r) => colOf(r, col) !== null;
  throw new Error(`fake db: or() operator ${op}`);
}
const DEFAULTS: Record<string, Row> = {
  generations: { provider_job_id: null, image_urls: null, error: null, completed_at: null, mode: null, r2_prefix: null },
  workflow_steps: {
    inputs: null, outputs: null, generation_id: null, generation_ids: null, usd: 0, via_token: null, error: null,
    claimed_until: null, claimed_by: null, started_at: null, finished_at: null,
  },
};
class FakeDb {
  tables: Record<string, Row[]> = { workflow_runs: [], workflow_steps: [], generations: [] };
  from(table: string) {
    return new FakeQuery(this, table);
  }
}
class FakeQuery implements PromiseLike<{ data: Any; error: Any }> {
  private op: "select" | "insert" | "upsert" | "update" | "delete" = "select";
  private cols: string | null = "*";
  private returning = false;
  private filters: ((r: Row) => boolean)[] = [];
  private payload: Any = null;
  private want: "many" | "single" | "maybe" = "many";
  private ords: { col: string; asc: boolean }[] = [];
  private lim = Infinity;
  constructor(private db: FakeDb, private table: string) {}
  select(cols = "*") {
    if (this.op !== "select") this.returning = true;
    this.cols = cols;
    return this;
  }
  eq(c: string, v: unknown) { this.filters.push((r) => colOf(r, c) === v); return this; }
  in(c: string, vs: unknown[]) { this.filters.push((r) => vs.includes(colOf(r, c))); return this; }
  is(c: string, v: unknown) { this.filters.push((r) => colOf(r, c) === v); return this; }
  lt(c: string, v: Any) { this.filters.push((r) => colOf(r, c) !== null && colOf(r, c) < v); return this; }
  lte(c: string, v: Any) { this.filters.push((r) => colOf(r, c) !== null && colOf(r, c) <= v); return this; }
  contains(c: string, vs: unknown[]) {
    this.filters.push((r) => Array.isArray(colOf(r, c)) && vs.every((v) => (colOf(r, c) as unknown[]).includes(v)));
    return this;
  }
  or(expr: string) { const cs = expr.split(",").map(cond); this.filters.push((r) => cs.some((f) => f(r))); return this; }
  order(col: string, o?: { ascending?: boolean }) { this.ords.push({ col, asc: o?.ascending !== false }); return this; }
  limit(n: number) { this.lim = n; return this; }
  maybeSingle() { this.want = "maybe"; return this; }
  insert(rows: Any) { this.op = "insert"; this.payload = rows; return this; }
  upsert(rows: Any) { this.op = "upsert"; this.payload = rows; return this; }
  update(patch: Any) { this.op = "update"; this.payload = patch; return this; }
  delete() { this.op = "delete"; return this; }
  single() { this.want = "single"; return this; }
  then<A = { data: Any; error: Any }, B = never>(
    ok?: ((v: { data: Any; error: Any }) => A | PromiseLike<A>) | null,
    no?: ((e: unknown) => B | PromiseLike<B>) | null,
  ): PromiseLike<A | B> {
    return new Promise<{ data: Any; error: Any }>((res) => setImmediate(() => res(this.run()))).then(ok, no);
  }
  private shape(rows: Row[]) {
    const out = rows.map((r) => project(r, this.cols));
    if (this.want === "many") return { data: out, error: null };
    return { data: out[0] ?? null, error: null };
  }
  private run(): { data: Any; error: Any } {
    const t = (this.db.tables[this.table] ??= []);
    if (this.op === "insert" || this.op === "upsert") {
      const list: Row[] = (Array.isArray(this.payload) ? this.payload : [this.payload]).map((r: Row) => ({ ...clone(DEFAULTS[this.table] ?? {}), ...clone(r) }));
      if (this.op === "insert" && list.some((r) => t.some((x) => x.id === r.id))) return { data: null, error: { code: "23505", message: "duplicate key" } };
      const fresh = list.filter((r) => !t.some((x) => x.id === r.id));
      t.push(...fresh);
      return this.returning ? this.shape(fresh) : { data: null, error: null };
    }
    const hit = t.filter((r) => this.filters.every((f) => f(r)));
    if (this.op === "delete") {
      this.db.tables[this.table] = t.filter((r) => !hit.includes(r));
      return this.returning ? this.shape(hit) : { data: null, error: null };
    }
    if (this.op === "update") {
      for (const r of hit) Object.assign(r, clone(this.payload));
      return this.returning ? this.shape(hit) : { data: null, error: null };
    }
    const rows = [...hit];
    for (const o of [...this.ords].reverse()) {
      rows.sort((a, b) => {
        const x = colOf(a, o.col) ?? "";
        const y = colOf(b, o.col) ?? "";
        return (x < y ? -1 : x > y ? 1 : 0) * (o.asc ? 1 : -1);
      });
    }
    return this.shape(rows.slice(0, this.lim));
  }
}
const admin = (db: FakeDb) => db as unknown as SupabaseClient;


// ── the clock, the fake trigger, the fake nodes ──────────────────────────────────────────────────────────────
const T0 = Date.parse("2026-10-12T10:00:30.000Z");
const clock = { t: T0 };
const iso = (ms: number) => new Date(ms).toISOString();
const MIN = Math.floor(T0 / 60_000);
const UID = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const RUN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const VID = `https://storage.realstagram.ai/generations/${UID}/x/output_0.mp4`;

type Call = { taskId: string; payload: Obj; options: Any };
const calls: Call[] = [];
let failTrigger: ((p: Obj) => boolean) | null = null;
function workerEnv(env: Record<string, string | undefined>): void {
  worker.setWorkerDeps({
    env,
    now: () => clock.t,
    trigger: async (taskId, payload, options) => {
      calls.push({ taskId, payload: clone(payload), options: { ...options, delay: options.delay ? options.delay.toISOString() : undefined } });
      if (failTrigger?.(payload)) throw new Error("trigger.dev is down");
      return { id: `run_${calls.length}` };
    },
  });
}

const field = (name: string, required = true) => ({ name, label: name, description: "", kind: "text" as const, required });
function mk(kind: string, over: Partial<NodeDef> & Pick<NodeDef, "start">): NodeDef {
  return {
    kind, title: kind, paid: false, timeoutS: 120, maxTimeoutS: 3600, retryable: true, inputs: [], outputs: [],
    estimate: () => ({ usd: 0, estimated: false, text: "free", paidBy: "none" }), ...over,
  } as NodeDef;
}
const started: string[] = [];
const NODES: NodeDef[] = [
  mk("t.echo", {
    inputs: [field("text")], outputs: [{ key: "text", type: "text" }],
    start: async (ctx, inp) => (started.push(`echo:${ctx.runId}`), { ok: true, outputs: { text: `${inp.text}+` } }),
  }),
  mk("t.paid", {
    paid: true, timeoutS: 3600, retryable: false, inputs: [field("text", false)], outputs: [{ key: "video", type: "video" }],
    start: async (ctx): Promise<NodeStartResult> => {
      started.push(`paid:${ctx.runId}`);
      const id = ctx.generationId(0);
      const { error } = await ctx.admin.from("generations").insert({
        id, user_id: ctx.userId, status: "processing", mode: "video", provider_job_id: `p-${id.slice(0, 8)}`, created_at: iso(clock.t),
        params: { ...ctx.extraParams, wan: true, atlasUsd: 0.5 },
      });
      if (error) return { ok: false, status: 500, error: "The job could not be saved." };
      return { ok: true, generationId: id };
    },
    onSettle: async (r: SettledRow[]) => (r[0].status === "completed" ? { ok: true as const, outputs: { video: r[0].image_urls?.[0] ?? "v" } } : { ok: false as const, error: "failed" }),
  }),
];
const REGISTRY: NodeRegistry = Object.fromEntries(NODES.map((n) => [n.kind, n]));
rows.setRunnerDefaults({ registry: REGISTRY, now: () => clock.t, ownerIds: async (_a, id) => [id] });

/** an unsaved one-step definition (the `one` recipe's): one step keyed "run" */
const ONE_PAID: WorkflowDefinition = {
  name: "One paid step", version: 1, inputs: [{ key: "text", type: "text" }],
  steps: [{ key: "run", kind: "t.paid", timeoutS: 600, with: { text: "$inputs.text" } }],
  outputs: [{ key: "video", from: "$steps.run.outputs.video" }],
} as unknown as WorkflowDefinition;
const ONE_ECHO: WorkflowDefinition = {
  name: "One echo", version: 1, inputs: [{ key: "text", type: "text" }],
  steps: [{ key: "run", kind: "t.echo", with: { text: "$inputs.text" } }],
  outputs: [{ key: "out", from: "$steps.run.outputs.text" }],
} as unknown as WorkflowDefinition;
const CHAIN: WorkflowDefinition = {
  name: "Chain", version: 1, inputs: [{ key: "text", type: "text" }],
  steps: [{ key: "a", kind: "t.echo", with: { text: "$inputs.text" } }, { key: "b", kind: "t.echo", with: { text: "$steps.a.outputs.text" } }],
  outputs: [{ key: "out", from: "$steps.b.outputs.text" }],
} as unknown as WorkflowDefinition;
const EST = { usd: 0, llmUsd: 0, paidUsd: 0, estimated: false, items: 1, steps: [], text: "" };

type Wf = { id: string | null; slug: string | null; name: string; version: number; definition: WorkflowDefinition };
const unsaved = (def: WorkflowDefinition): Wf => ({ id: null, slug: null, name: def.name, version: def.version, definition: def });
async function mkRun(db: FakeDb, wf: Wf, o: { items?: Obj[]; itemMeta?: Any; concurrency?: number; userId?: string; inputs?: Obj; stopAfter?: string } = {}): Promise<WorkflowRunRow> {
  return store.createRun(admin(db), {
    userId: o.userId ?? UID,
    workflow: wf,
    inputs: o.inputs ?? { text: "hi" },
    items: o.items ?? null,
    ...(o.itemMeta ? { itemMeta: o.itemMeta } : {}),
    concurrency: o.concurrency ?? null,
    characterId: null,
    params: { source: "golden" },
    stopAfter: o.stopAfter ?? null,
    estimate: EST,
    now: () => clock.t,
  });
}
/** a run row as the old engine left it: no params.recipe */
function oldRun(db: FakeDb, id: string, over: Row = {}): Row {
  const r: Row = {
    id, user_id: UID, workflow_id: null, workflow_slug: "golden", workflow_version: 1, definition: CHAIN, preset_id: null, concurrency: 1,
    status: "running", inputs: { text: "hi" }, items: null, outputs: null, error: null, params: { source: "golden" }, stop_after: null,
    cost: { estimatedUsd: 0, llmUsd: 0, paidUsd: 0 }, counts: {}, parent_run_id: null, item_index: null, lease_until: null, lease_token: null,
    lease_by: null, next_wake_at: iso(T0 - 60_000), created_at: iso(T0 - 3600_000), started_at: iso(T0 - 3600_000), finished_at: null,
    updated_at: iso(T0 - 60_000), ...over,
  };
  db.tables.workflow_runs.push(r);
  return r;
}
function oldStep(db: FakeDb, runId: string, key: string, status: string, over: Row = {}): Row {
  const s: Row = {
    ...clone(DEFAULTS.workflow_steps), id: `${runId}:${key}`, run_id: runId, user_id: UID, key, kind: "t.echo", map_index: null, status, attempt: status === "pending" ? 0 : 1,
    created_at: iso(T0 - 3600_000), updated_at: iso(T0 - 3600_000), ...over,
  };
  db.tables.workflow_steps.push(s);
  return s;
}
const runRow = (db: FakeDb, id: string) => db.tables.workflow_runs.find((r) => r.id === id)!;
const stepsOf = (db: FakeDb, id: string) => db.tables.workflow_steps.filter((s) => s.run_id === id);
/** the task's fakes: a wait that moves the clock, a poll that settles the run's rows as the provider would */
function taskDeps(db: FakeDb, taskId: string, o: { settle?: "completed" | "failed" } = {}) {
  const waits: number[] = [];
  return {
    waits,
    deps: {
      admin: admin(db),
      taskId,
      now: () => clock.t,
      wait: async (ms: number) => {
        waits.push(ms);
        clock.t += ms;
      },
      poll: async () => {
        for (const g of db.tables.generations) {
          if (g.status !== "processing") continue;
          g.status = o.settle ?? "completed";
          if (g.status === "completed") g.image_urls = [VID];
          else g.error = "The model could not render it.";
        }
      },
    },
  };
}
const reset = () => {
  calls.length = 0;
  started.length = 0;
  failTrigger = null;
  clock.t = T0;
};
const KEY = { TRIGGER_SECRET_KEY: "tr_fake" };

// ═══ A — wakeRun ═══════════════════════════════════════════════════════════════════════════════════════════════
section = "A";
reset();
workerEnv(KEY);
let w = await worker.wakeRun(RUN, UID);
const c0 = calls[0];
check("one call, the task id and the payload", calls.length === 1 && c0.taskId === "workflow-run" && eq(c0.payload, { runId: RUN, userId: UID }), calls);
check("the key = runId:minute of now, TTL 1h", c0.options.idempotencyKey === `${RUN}:${MIN}` && c0.options.idempotencyKeyTTL === "1h", c0.options);
check("concurrencyKey = the user, no delay for now, a run tag", c0.options.concurrencyKey === UID && c0.options.delay === undefined && eq(c0.options.tags, [`run_${RUN}`]), c0.options);
check("the answer: trigger, ok, the key, the task run id", w.mode === "trigger" && w.ok === true && w.key === `${RUN}:${MIN}` && w.id === "run_1", w);
clock.t = T0 + 20_000;
await worker.wakeRun(RUN, UID);
check("a second wake in the same minute → the same key (one task on Trigger.dev)", calls[1].options.idempotencyKey === calls[0].options.idempotencyKey);
await worker.wakeRun(RUN, UID, T0 - 5 * 60_000);
check("a wake time already past → now's minute, no delay", calls[2].options.idempotencyKey === `${RUN}:${MIN}` && calls[2].options.delay === undefined, calls[2].options);
const later = T0 + 10 * 60_000;
await worker.wakeRun(RUN, UID, later);
check("a later wake → its own minute's key + delay at that time", calls[3].options.idempotencyKey === `${RUN}:${Math.floor(later / 60_000)}` && calls[3].options.delay === iso(later), calls[3].options);
check("wakeBucket / wakeKey", worker.wakeBucket(T0 + 61_000, T0) === MIN + 1 && worker.wakeKey("r", null, T0) === `r:${MIN}`);
clock.t = T0 + 60_000;
await worker.wakeRun(RUN, UID);
check("the next minute → a new key", calls[4].options.idempotencyKey === `${RUN}:${MIN + 1}`);
check("RL1b: no machine → none asked (the task's default)", calls.every((c) => c.options.machine === undefined), calls.map((c) => c.options.machine));
await worker.wakeRun(RUN, UID, null, "small-2x");
check("RL1b: the run's machine → asked for on its wake", calls[5].options.machine === "small-2x", calls[5].options);
check("RL1b: runMachine = params.machine when it is a preset, else none", worker.runMachine({ machine: "small-2x" }) === "small-2x" && worker.runMachine({ machine: "huge" }) === undefined && worker.runMachine(null) === undefined && worker.runMachine({}) === undefined);
clock.t = T0;
failTrigger = () => true;
let threw = false;
try {
  w = await worker.wakeRun(RUN, UID);
} catch {
  threw = true;
}
check("a failed trigger → ok: false with words, never a throw", !threw && w.mode === "trigger" && w.ok === false && /down/.test(w.error), w);
check("wakeTaken: ok / self yes, failed no", worker.wakeTaken({ mode: "self" }) && worker.wakeTaken({ mode: "trigger", ok: true, key: "k", id: "i" }) && !worker.wakeTaken(w));
failTrigger = null;
calls.length = 0;
const inside = await worker.runAsWorker(RUN, async () => ({ self: await worker.wakeRun(RUN, UID), other: await worker.wakeRun(OTHER, UID), id: worker.workerRunId() }));
check("inside the run's own task → self, no call", inside.self.mode === "self" && calls.filter((c) => c.payload.runId === RUN).length === 0, inside);
check("inside it, another run's wake → a call (a child, the parent)", inside.other.mode === "trigger" && calls.length === 1 && calls[0].payload.runId === OTHER);
check("workerRunId inside / outside", inside.id === RUN && worker.workerRunId() === null);
check("workerReady: the key set → yes", worker.workerReady());
workerEnv({});
check("workerReady: no key → no; inside a task → yes (the platform gives the key)", !worker.workerReady() && (await worker.runAsWorker(RUN, async () => worker.workerReady())));
workerEnv({ TRIGGER_SECRET_KEY: "  " });
check("workerReady: a blank key → no", !worker.workerReady());
check("WORKER_NOT_READY names the setting and says nothing ran", /TRIGGER_SECRET_KEY/.test(worker.WORKER_NOT_READY) && /Nothing was run/.test(worker.WORKER_NOT_READY));

// ═══ B — the task: a recipe's run ═════════════════════════════════════════════════════════════════════════════
section = "B";
reset();
workerEnv(KEY);
{
  const db = new FakeDb();
  const run = await mkRun(db, unsaved(ONE_PAID));
  check("createRun stamps the recipe (an unsaved one-step run → one); no worker stamp yet", runRow(db, run.id).params.recipe === "one" && runRow(db, run.id).params.worker === undefined, runRow(db, run.id).params);
  const t = taskDeps(db, "task_1");
  const out = await runTask(run.id, UID, t.deps);
  const row = runRow(db, run.id);
  const step = stepsOf(db, run.id)[0];
  check("runTask → { recipe: one, outcome: done }", eq(out, { recipe: "one", outcome: "done" }), out);
  check("the task claimed it (params.worker trigger, params.workerTask its id)", row.params.worker === "trigger" && row.params.workerTask === "task_1" && typeof row.params.workerSince === "string", row.params);
  check("its paid step started once, linked, settled done with the job's output", eq(started, [`paid:${run.id}`]) && step.status === "done" && step.generation_id === db.tables.generations[0].id && step.outputs?.video === VID, step);
  check("the run done: outputs read from the step, counts, finished_at, no wake time", row.status === "done" && row.outputs?.video === VID && row.counts.done === 1 && !!row.finished_at && row.next_wake_at === null, row);
  check("the job's row carries the stamp (run, step)", db.tables.generations[0].params.workflow?.runId === run.id && db.tables.generations[0].params.workflow?.key === "run", db.tables.generations[0].params);
  check("the waits went through the task's wait (checkpointed), and nothing was woken (the task is on it)", t.waits.length >= 1 && calls.length === 0, { waits: t.waits, calls });
  check("runView says worker: trigger", store.runView(rows.normRun(row), [], undefined).worker === "trigger");
  const again = await runTask(run.id, UID, taskDeps(db, "task_2").deps);
  check("a task woken for a finished run ends at once", eq(again, { recipe: "one", outcome: "ended" }) && started.length === 1, again);
}
reset();
{
  const db = new FakeDb();
  const run = await mkRun(db, unsaved(ONE_PAID));
  // a newer task claims the run while this one waits on the provider: this one stops at its next look
  const t = taskDeps(db, "task_old");
  const out = await runTask(run.id, UID, { ...t.deps, wait: async (ms: number) => {
    clock.t += ms;
    runRow(db, run.id).params = { ...runRow(db, run.id).params, workerTask: "task_newer" };
  } });
  check("a newer task owns the run → the older one stops (superseded), the run left to the newer", eq(out, { recipe: "one", outcome: "superseded" }) && runRow(db, run.id).status === "running", out);
  const db2 = new FakeDb();
  const r2 = await mkRun(db2, unsaved(ONE_ECHO));
  check("another user's run → gone, nothing written", eq(await runTask(r2.id, OTHER, taskDeps(db2, "t").deps), { recipe: null, outcome: "gone" }) && runRow(db2, r2.id).status === "queued");
  check("a missing run → gone", eq(await runTask(RUN, UID, taskDeps(db2, "t").deps), { recipe: null, outcome: "gone" }));
  const parent = await mkRun(db2, unsaved(ONE_ECHO), { items: [{ text: "1" }, { text: "2" }] });
  const kid = db2.tables.workflow_runs.find((r) => r.parent_run_id === parent.id)!;
  const k = await runTask(kid.id, UID, taskDeps(db2, "t").deps);
  check("a batch item its batch has not admitted (queued) → ended, nothing run", eq(k, { recipe: "one", outcome: "ended" }) && kid.status === "queued" && !stepsOf(db2, kid.id).length, k);
}
reset();
{
  const db = new FakeDb();
  const run = await mkRun(db, unsaved(ONE_PAID));
  const out = await runTask(run.id, UID, taskDeps(db, "task_1", { settle: "failed" }).deps);
  const row = runRow(db, run.id);
  check("a job that fails → the step failed, the run failed with the step's words", out.outcome === "failed" && row.status === "failed" && stepsOf(db, run.id)[0].status === "failed" && typeof row.error === "string" && !!row.error, { out, row: [row.status, row.error] });
}

// ═══ C — the old engine ═══════════════════════════════════════════════════════════════════════════════════════
section = "C";
reset();
workerEnv(KEY);
{
  const db = new FakeDb();
  const r = oldRun(db, "old-1");
  oldStep(db, "old-1", "a", "done", { outputs: { text: "x" } });
  oldStep(db, "old-1", "b", "running"); // claimed, nothing sent
  oldStep(db, "old-1", "c", "running", { kind: "t.paid", generation_id: "gen-out" }); // a job out at the provider
  oldStep(db, "old-1", "d", "pending");
  check("isOldEngineRun: no params.recipe → yes", await isOldEngineRun(admin(db), rows.normRun(r)));
  const out = await runTask("old-1", UID, taskDeps(db, "t").deps);
  const row = runRow(db, "old-1");
  const st = Object.fromEntries(stepsOf(db, "old-1").map((s) => [s.key, s.status]));
  check("runTask on it → old-engine, nothing started", eq(out, { recipe: null, outcome: "old-engine" }) && started.length === 0, out);
  check("the run cancelled with the words, finished_at, no wake time", row.status === "cancelled" && row.error === WORKFLOW_WORDS.oldEngine && row.error === "This run used the old engine, which is gone." && !!row.finished_at && row.next_wake_at === null, row);
  check("its steps: done kept, the claimed and the pending ones cancelled, the one whose job is out left to settle", eq(st, { a: "done", b: "cancelled", c: "running", d: "cancelled" }), st);
  check("the counts written again", row.counts.done === 1 && row.counts.running === 1, row.counts);
  check("no task woken", calls.length === 0, calls);
}
reset();
{
  const db = new FakeDb();
  oldRun(db, "old-batch", { items: [{ text: "1" }, { text: "2" }], counts: { items: 2 } });
  oldRun(db, "old-k0", { parent_run_id: "old-batch", item_index: 0, status: "running" });
  oldRun(db, "old-k1", { parent_run_id: "old-batch", item_index: 1, status: "queued", next_wake_at: null });
  oldRun(db, "old-k2", { parent_run_id: "old-batch", item_index: 2, status: "done", finished_at: iso(T0 - 600_000) });
  oldStep(db, "old-k0", "a", "pending");
  const out = await runTask("old-batch", UID, taskDeps(db, "t").deps);
  check("a batch of the old engine → old-engine: the batch and its live items cancelled, a finished item kept",
    out.outcome === "old-engine" && ["old-batch", "old-k0", "old-k1"].every((id) => runRow(db, id).status === "cancelled" && runRow(db, id).error === WORKFLOW_WORDS.oldEngine) &&
      runRow(db, "old-k2").status === "done" && stepsOf(db, "old-k0")[0].status === "cancelled",
    db.tables.workflow_runs.map((x) => [x.id, x.status]));
}
reset();
{
  const db = new FakeDb();
  // a batch parent made before every run had a recipe, whose items each carry one: a recipe batch
  const parent = await mkRun(db, unsaved(ONE_ECHO), { items: [{ text: "1" }] });
  const p = runRow(db, parent.id);
  delete p.params.recipe;
  check("a batch with no stamp of its own whose items carry a recipe is NOT the old engine", !(await isOldEngineRun(admin(db), rows.normRun(p))));
  const t = await tickRuns(admin(db), { budgetMs: 10_000, runId: parent.id, deps: { copyJobs: async () => undefined, now: () => clock.t } });
  check("… and the tick leaves it live", p.status === "queued" && t.ended === 0, { status: p.status, t });
}
reset();
{
  const db = new FakeDb();
  oldRun(db, "old-paused", { status: "paused", stop_after: "a", next_wake_at: null });
  const r = await continueRun(admin(db), UID, "old-paused");
  check("continueRun refuses a paused run of the old engine (409, the same words), nothing changed, nothing woken",
    eq(r, { ok: false, status: 409, error: WORKFLOW_WORDS.oldEngine }) && runRow(db, "old-paused").status === "paused" && calls.length === 0, r);
  const fresh = await mkRun(db, unsaved(ONE_ECHO), { stopAfter: "run" });
  runRow(db, fresh.id).status = "paused";
  const ok = await continueRun(admin(db), UID, fresh.id, { now: () => clock.t });
  check("… a paused recipe run continues: running, stop_after cleared, due now, its task woken", ok.ok && runRow(db, fresh.id).status === "running" && runRow(db, fresh.id).stop_after === null &&
    runRow(db, fresh.id).next_wake_at === iso(T0) && calls.length === 1 && calls[0].payload.runId === fresh.id, { ok, calls });
}
reset();
{
  const db = new FakeDb();
  oldRun(db, "old-live");
  oldRun(db, "old-queued", { status: "queued" });
  oldRun(db, "old-theirs", { user_id: OTHER });
  const mine = await mkRun(db, unsaved(ONE_ECHO));
  const swept = await tickRuns(admin(db), { budgetMs: 20_000, userId: UID, deps: { copyJobs: async () => undefined, now: () => clock.t } });
  check("the tick (a user's) ends that user's live runs of the old engine, not another's",
    runRow(db, "old-live").status === "cancelled" && runRow(db, "old-queued").status === "cancelled" && runRow(db, "old-theirs").status === "running" && swept.ended === 2, { swept, s: db.tables.workflow_runs.map((x) => [x.id, x.status]) });
  check("… and leaves a recipe run alone (not woken: it is not stuck)", runRow(db, mine.id).status === "queued" && calls.length === 0, calls);
  const all = await tickRuns(admin(db), { budgetMs: 20_000, deps: { copyJobs: async () => undefined, now: () => clock.t } });
  check("the sweep ends the rest", runRow(db, "old-theirs").status === "cancelled" && all.ended === 1, all);
}

// ═══ D — the stuck query and the tick's wake ══════════════════════════════════════════════════════════════════
section = "D";
reset();
workerEnv(KEY);
{
  const db = new FakeDb();
  const base = { user_id: UID, status: "running", items: null, params: { recipe: "one" }, cost: {}, counts: {}, inputs: {} };
  db.tables.workflow_runs.push(
    { ...base, id: "r-old", next_wake_at: iso(T0 - 30 * 60_000) },
    { ...base, id: "r-stuck", next_wake_at: iso(T0 - 11 * 60_000) },
    { ...base, id: "r-recent", next_wake_at: iso(T0 - 5 * 60_000) },
    { ...base, id: "r-future", next_wake_at: iso(T0 + 60_000) },
    { ...base, id: "r-done", status: "done", next_wake_at: iso(T0 - 30 * 60_000) },
    { ...base, id: "r-paused", status: "paused", next_wake_at: iso(T0 - 30 * 60_000) },
    { ...base, id: "r-queued-child", status: "queued", next_wake_at: null, parent_run_id: "r-old" },
    { ...base, id: "r-other", user_id: OTHER, next_wake_at: iso(T0 - 20 * 60_000) },
  );
  const got = (await stuckRuns(admin(db), { now: T0 })).map((r) => r.id);
  check("past due by > 10 min, live — oldest first", eq(got, ["r-old", "r-other", "r-stuck"]), got);
  check("5 min overdue / ahead / finished / paused / a queued child → not stuck", !got.some((x) => ["r-recent", "r-future", "r-done", "r-paused", "r-queued-child"].includes(x)));
  check("STUCK_AFTER_MS = 10 min", STUCK_AFTER_MS === 600_000);
  const mine = (await stuckRuns(admin(db), { now: T0, userId: OTHER })).map((r) => r.id);
  const one = (await stuckRuns(admin(db), { now: T0, runId: "r-stuck" })).map((r) => r.id);
  check("userId / runId narrow it", eq(mine, ["r-other"]) && eq(one, ["r-stuck"]), { mine, one });

  failTrigger = (p) => p.runId === "r-stuck";
  const copies: number[] = [];
  const copyJobs = async (_a: SupabaseClient, o: { budgetMs: number }) => void copies.push(o.budgetMs);
  const out = await tickRuns(admin(db), { budgetMs: 290_000, deps: { copyJobs, now: () => clock.t } });
  check("the tick wakes each stuck run's task (a failed wake is counted out, tried again next minute)", eq(calls.map((c) => c.payload.runId).sort(), ["r-old", "r-other", "r-stuck"]) && out.woken === 2 && out.runs === 3, { out, calls: calls.map((c) => c.payload.runId) });
  check("… and moves none of them (no status change, no step)", ["r-old", "r-stuck", "r-other"].every((id) => runRow(db, id).status === "running") && db.tables.workflow_steps.length === 0);
  check("the sweep runs the trending copy jobs' net once, bounded (60 s of 290)", eq(copies, [60_000]), copies);
  await tickRuns(admin(db), { budgetMs: 20_000, userId: UID, deps: { copyJobs, now: () => clock.t } });
  await tickRuns(admin(db), { budgetMs: 10_000, runId: "r-old", deps: { copyJobs, now: () => clock.t } });
  check("… not on a user's look or one run's", copies.length === 1, copies);
  await tickRuns(admin(db), { budgetMs: 200_000, deps: { copyJobs, now: () => clock.t } });
  check("a smaller sweep gives the copy jobs a quarter of it", copies[1] === 50_000, copies);
}

// ═══ E — createRun: every run is a recipe's ═══════════════════════════════════════════════════════════════════
section = "E";
reset();
{
  const db = new FakeDb();
  const video = BUILTINS.video;
  const v = await mkRun(db, { id: null, slug: "builtin:video", name: video.name, version: video.version, definition: video }, { inputs: {} });
  check("a built-in at its recipe's version → its recipe", runRow(db, v.id).params.recipe === "video", runRow(db, v.id).params);
  const refused = async (wf: Wf): Promise<{ status: number; message: string } | null> => {
    const n = db.tables.workflow_runs.length;
    try {
      await mkRun(db, wf);
      return null;
    } catch (e) {
      return store.isWorkflowStoreError(e) && db.tables.workflow_runs.length === n ? { status: e.status, message: e.message } : { status: -1, message: String(e) };
    }
  };
  const want = { status: 400, message: WORKFLOW_WORDS.noRecipe };
  check("WORKFLOW_WORDS.noRecipe", WORKFLOW_WORDS.noRecipe === "This workflow has no recipe.");
  check("a saved workflow → refused, nothing written", eq(await refused({ id: "33333333-3333-4333-8333-333333333333", slug: "mine", name: "Mine", version: 1, definition: ONE_ECHO }), want));
  check("a built-in at another version → refused", eq(await refused({ id: null, slug: "builtin:video", name: video.name, version: video.version + 1, definition: video }), want));
  check("an unsaved definition of two steps → refused", eq(await refused(unsaved(CHAIN)), want));
  check("an unsaved one-step definition whose step is not keyed \"run\" → refused", eq(await refused(unsaved({ ...ONE_ECHO, steps: [{ ...ONE_ECHO.steps[0], key: "x" }] } as WorkflowDefinition)), want));
  const parent = await mkRun(db, unsaved(ONE_ECHO), { items: [{ text: "1" }, { text: "2" }] });
  const kids = db.tables.workflow_runs.filter((r) => r.parent_run_id === parent.id);
  check("a batch: the parent and every item carry the recipe; the items wait (next_wake_at null), the parent is due",
    runRow(db, parent.id).params.recipe === "one" && kids.length === 2 && kids.every((k) => k.params.recipe === "one" && k.next_wake_at === null) && runRow(db, parent.id).next_wake_at === iso(T0));
  check("no lease is written (lease_token null)", db.tables.workflow_runs.every((r) => r.lease_token === null));
}

// ═══ F — the settle hook and the poke ═════════════════════════════════════════════════════════════════════════
section = "F";
reset();
workerEnv(KEY);
{
  const db = new FakeDb();
  const run = await mkRun(db, unsaved(ONE_PAID));
  // the task starts the step and stops at its first wait (the job is out)
  const stopAt = new Error("stop");
  await runTask(run.id, UID, { ...taskDeps(db, "task_1").deps, poll: async () => undefined, wait: async () => { throw stopAt; } }).catch((e) => {
    if (e !== stopAt) throw e;
  });
  const gen = db.tables.generations[0];
  check("the task started the paid step and left it running (its job out)", !!gen && stepsOf(db, run.id)[0].status === "running", stepsOf(db, run.id)[0]?.status);
  calls.length = 0;
  gen.status = "completed";
  gen.image_urls = [VID];
  await onGenerationSettled(admin(db), { id: gen.id, user_id: UID, status: "completed", params: gen.params, image_urls: gen.image_urls, error: null }, { source: "wan:webhook" });
  const step = stepsOf(db, run.id)[0];
  check("the settle hook settles the step", step.status === "done" && step.outputs?.video === VID, step);
  check("… wakes the run's task now (no delay) and moves the run no further (the task derives it)", calls.length === 1 && calls[0].payload.runId === run.id && calls[0].options.delay === undefined && runRow(db, run.id).status === "running", { calls, status: runRow(db, run.id).status });
}
reset();
{
  const db = new FakeDb();
  const run = await mkRun(db, unsaved(ONE_PAID));
  const stopAt = new Error("stop");
  await runTask(run.id, UID, { ...taskDeps(db, "task_1").deps, poll: async () => undefined, wait: async () => { throw stopAt; } }).catch(() => undefined);
  calls.length = 0;
  const gen = db.tables.generations[0];
  gen.status = "completed";
  await worker.runAsWorker(run.id, () =>
    onGenerationSettled(admin(db), { id: gen.id, user_id: UID, status: "completed", params: gen.params, image_urls: null, error: null }, { source: "wan:reconcile" }),
  );
  check("inside the run's own task the settle hook settles and wakes nothing (\"self\")", calls.length === 0 && stepsOf(db, run.id)[0].status === "done", calls);
}
reset();
{
  const db = new FakeDb();
  const run = await mkRun(db, unsaved(ONE_PAID));
  const stopAt = new Error("stop");
  await runTask(run.id, UID, { ...taskDeps(db, "task_1").deps, poll: async () => undefined, wait: async () => { throw stopAt; } }).catch(() => undefined);
  const r = runRow(db, run.id);
  r.status = "cancelled";
  r.finished_at = iso(T0);
  calls.length = 0;
  const gen = db.tables.generations[0];
  gen.status = "completed";
  gen.params.atlasUsd = 0.5;
  await onGenerationSettled(admin(db), { id: gen.id, user_id: UID, status: "completed", params: gen.params, image_urls: [VID], error: null }, { source: "wan:webhook" });
  check("a cancelled run whose paid step settles later: no wake, its totals written again (the job's cost counted)", calls.length === 0 && runRow(db, run.id).cost.paidUsd > 0, { calls, cost: runRow(db, run.id).cost });
}
reset();
{
  const db = new FakeDb();
  const run = await mkRun(db, unsaved(ONE_ECHO));
  runRow(db, run.id).next_wake_at = iso(T0 + 3600_000);
  clock.t = T0 + 5_000;
  await rows.pokeRun(admin(db), run.id, clock.t);
  check("pokeRun: next_wake_at = now and the run's task woken", runRow(db, run.id).next_wake_at === iso(T0 + 5_000) && calls.length === 1 && calls[0].payload.runId === run.id && calls[0].payload.userId === UID, calls);
  runRow(db, run.id).status = "done";
  calls.length = 0;
  await rows.pokeRun(admin(db), run.id, clock.t);
  check("… a finished run is not poked", calls.length === 0);
}

// ═══ G — the children map (store side) ════════════════════════════════════════════════════════════════════════
section = "G";
reset();
{
  const db = new FakeDb();
  const parent = await mkRun(db, unsaved(ONE_PAID), {
    inputs: { text: "shared", clip: "https://storage.realstagram.ai/c.mp4" },
    items: [{ text: "beach" }, { text: "gym", clip: "https://storage.realstagram.ai/c2.mp4" }],
    itemMeta: [{ label: "  post 123   · beach ", keys: ["text"] }, { label: null, keys: ["text", "clip"] }],
  });
  const kids = db.tables.workflow_runs.filter((r) => r.parent_run_id === parent.id).sort((a, b) => a.item_index - b.item_index);
  check("createRun: an item's label (one line, trimmed) and the keys it gave → its child's params (params.label / params.itemKeys)",
    kids[0].params.label === "post 123 · beach" && eq(kids[0].params.itemKeys, ["text"]) && !("label" in kids[1].params) && eq(kids[1].params.itemKeys, ["text", "clip"]) &&
      kids.every((k) => k.params.source === "golden") && !("label" in runRow(db, parent.id).params), kids.map((k) => k.params));
  const REFS = { face: { assetId: "a1", url: "https://storage.realstagram.ai/f.jpg" } };
  const g = ["44444444-4444-4444-8444-444444444440", "44444444-4444-4444-8444-444444444441"];
  db.tables.generations.push(
    { ...clone(DEFAULTS.generations), id: g[0], user_id: UID, status: "completed", image_urls: [VID], params: { references: REFS }, created_at: iso(T0) },
    { ...clone(DEFAULTS.generations), id: g[1], user_id: UID, status: "failed", error: "The model could not render it.", params: { references: REFS }, created_at: iso(T0) },
  );
  oldStep(db, kids[0].id, "run", "done", { generation_id: g[0] });
  oldStep(db, kids[1].id, "run", "failed", { generation_id: g[1] });
  const view = store.runView(rows.normRun(runRow(db, parent.id)), [], await store.listChildren(admin(db), parent.id));
  check("runView: each child's label and its own inputs (the keys it gave), in item order",
    view.children?.length === 2 && view.children[0].label === "post 123 · beach" && eq(view.children[0].inputs, { text: "beach" }) &&
      view.children[1].label === null && eq(Object.keys(view.children[1].inputs ?? {}).sort(), ["clip", "text"]), view.children);
  const links = await store.readChildLinks(admin(db), kids.map((k) => k.id));
  check("readChildLinks: each item → the jobs its steps linked", eq(links.get(kids[0].id), [g[0]]) && eq(links.get(kids[1].id), [g[1]]), [...links.entries()]);
  const jobs = await store.readJobBriefs(admin(db), UID, [g[0], g[1], "not-a-uuid"]);
  check("readJobBriefs: status, the first output, a video's still beside it, the references; a failed one its words and no url",
    eq(jobs.get(g[0]), { id: g[0], status: "completed", url: VID, posterUrl: `${VID}.poster.jpg`, error: null, references: REFS }) &&
      eq(jobs.get(g[1]), { id: g[1], status: "failed", url: null, posterUrl: null, error: "The model could not render it.", references: REFS }) && jobs.size === 2,
    [...jobs.values()]);
  check("readJobBriefs: another user's jobs are not read", (await store.readJobBriefs(admin(db), OTHER, g)).size === 0);
  const older = (await store.listChildren(admin(db), parent.id)).map((c) => ({ ...c, params: { source: "golden" } }));
  const oldView = store.runView(rows.normRun(runRow(db, parent.id)), [], older as Any);
  check("an older child (no itemKeys, no label): its inputs = the values that differ from the shared ones",
    eq(oldView.children?.[0].inputs, { text: "beach" }) && eq(Object.keys(oldView.children?.[1].inputs ?? {}).sort(), ["clip", "text"]) && oldView.children?.[0].label === null, oldView.children);
}

// ═══ H — the built-ins' retry specs ═══════════════════════════════════════════════════════════════════════════
section = "H";
{
  const B = await import("@/lib/workflows/builtins");
  const { registry } = await import("@/lib/workflows/nodes");
  const want: string[] = [];
  const got: string[] = [];
  for (const [slug, def] of Object.entries(B.BUILTIN_SOURCES)) {
    for (const s of def.steps) {
      if (s.kind !== "llm" && !registry[s.kind]?.paid) {
        if (s.retry) got.push(`${slug}.${s.key}: an unexpected retry`);
        continue;
      }
      want.push(`${slug}.${s.key}`);
      // Seedance's submit is never retried (a lost answer can still be billed)
      // CB4: the Carousel's grid as its edits (a declined grid sent again once)
      const expect = slug === "carousel" && (s.key === "edit" || s.key === "grid") ? { on: ["declined", "transient"], times: 1 } : slug === "seedance" && s.key === "video" ? undefined : { on: "transient", times: 1 };
      if (!eq(s.retry, expect)) got.push(`${slug}.${s.key}: ${JSON.stringify(s.retry)}`);
    }
  }
  check("every llm and paid step retries once on transient (the Carousel's edits and CB4 grids: declined + transient; Seedance's submit never), no other step retries",
    got.length === 0 && eq(want, ["video.analysis", "video.video", "image.write", "image.swap", "upscale.upscale", "carousel.read", "carousel.edit", "carousel.gridRead", "carousel.grid",
      ...["describe", "transcribeA", "transcribeB", "transcribeTiebreak", "observe", "listen", "brief", "briefRepair", "write", "video"].map((k) => `seedance.${k}`),
      "image-edit.write", "image-edit.edit"]), { want, got });
  let err: unknown = null;
  try {
    B.assertBuiltinLimits();
  } catch (e) {
    err = e;
  }
  check("… and builtins.ts's own check pins it (assertBuiltinLimits passes)", err === null, String(err));
}

// ═══ VW — wave 4 A3 (2026-12-12): the Voice engine's waits are the task's (checkpointed), its jobs kept and resumed ═══
// The voice and lipsync nodes wait on ElevenLabs / WaveSpeed inside their start (up to 55 + 85 min). An in-process
// timer there is compute: the task's maxDuration (3600) killed a long dub + lip-sync mid-poll and the paid result was
// lost. Now every pause is the task's wait (Trigger.dev wait.for — not compute) with the run's heartbeat moved first,
// each node keeps the job it submitted on its step's row before its first wait, and a task that stops mid-wait is
// followed by one that looks at the SAME job: 0 more submits. The REAL nodes and recipe, through runTask; the app's
// signed step route (/api/webhooks/voice-step) is a fake here.
section = "VW";
reset();
workerEnv(KEY);
{
  const { voiceNode, lipsyncNode } = await import("@/lib/workflows/nodes/voice");
  const { voiceDefinition, VOICE_SLUG, VOICE_STEP } = await import("@/lib/voiceEngine/model");
  const { storageBase } = await import("@/lib/brand");
  const base = storageBase();
  const reel = `${base}/uploads/${UID}/reel.mp4`;
  const env0 = { url: process.env.ATLAS_WEBHOOK_BASE_URL, secret: process.env.ATLAS_KEY_SECRET };
  process.env.ATLAS_WEBHOOK_BASE_URL = "https://app.golden.test";
  process.env.ATLAS_KEY_SECRET = "golden-voice-step-secret-0123456789";
  const ops: Obj[] = [];
  let dubWorking = 0; // this many dub looks answer "working" first
  let lipRefusal = ""; // VE7: the lip-sync start refused with these words
  let busyDubs = 0; // VE7: this many dub starts answer "no slot free" first (its project made already from the second on)
  const fetch0 = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url !== "https://app.golden.test/api/webhooks/voice-step") return fetch0(input, init);
    const op = JSON.parse(String(init?.body ?? "{}")) as Obj;
    ops.push(op);
    if (op.op === "dubStart" && busyDubs > 0) return (busyDubs--, Response.json({ error: "Dub: busy", code: "busy", ...(busyDubs ? {} : { projectId: "proj-1" }) }, { status: 429 }));
    if (op.op === "lipStart" && lipRefusal) return Response.json({ error: lipRefusal, code: "wavespeed" }, { status: 502 });
    const answer: Obj =
      op.op === "dubStart" ? { projectId: "proj-1", languageId: "lang-1" }
        : op.op === "dubStatus" ? (dubWorking > 0 ? (dubWorking--, { state: "working" }) : { state: "done", audioUrl: `${base}/generations/${UID}/voice-engine/r/dub-lang-1.mp3` })
          : op.op === "lipStart" ? { job: "lip-1" }
            : op.op === "lipStatus" ? { state: "done", url: `${base}/generations/${UID}/voice-engine/r/lipsync-lip-1.mp4` }
              : op.op === "say" ? { audioUrl: `${base}/generations/${UID}/voice/line-1.mp3`, spoken: "hola" }
              : { error: "no such op" };
    return Response.json(answer, { status: answer.error ? 400 : 200 });
  }) as typeof fetch;
  const runner = { registry: { ...REGISTRY, voice: voiceNode, lipsync: lipsyncNode } };
  const voiceWf: Wf = { id: null, slug: VOICE_SLUG, name: voiceDefinition.name, version: voiceDefinition.version, definition: voiceDefinition };
  const count = (op: string) => ops.filter((o) => o.op === op).length;
  const stepOf = (db: FakeDb, runId: string, key: string) => stepsOf(db, runId).find((s) => s.key === key && s.map_index === null);
  const tick = () => new Promise((r) => setImmediate(r));
  try {
    // (a) one run, start to end: every pause through the task's wait, the job kept on the row before it
    {
      const db = new FakeDb();
      const run = await mkRun(db, voiceWf, { inputs: { video: reel, target: "es", similarity: 10 } });
      const seen: { ms: number; voiceJob: unknown; lipJob: unknown; wakeAhead: boolean }[] = [];
      const t = taskDeps(db, "task_vw");
      const out = await runTask(run.id, UID, { ...t.deps, runner, wait: async (ms: number) => {
        seen.push({ ms, voiceJob: clone(stepOf(db, run.id, VOICE_STEP.voice)?.outputs?.job ?? null), lipJob: clone(stepOf(db, run.id, VOICE_STEP.latentsync)?.outputs?.job ?? null), wakeAhead: Date.parse(runRow(db, run.id).next_wake_at ?? "") > clock.t + ms });
        clock.t += ms;
      } });
      const row = runRow(db, run.id);
      check("(a) the voice-engine run ends done with the lip-synced reel; one dub submitted, one lip-sync submitted",
        eq(out, { recipe: "voice-engine", outcome: "done" }) && row.status === "done" && /lipsync-lip-1\.mp4$/.test(String(row.outputs?.video ?? "")) && count("dubStart") === 1 && count("lipStart") === 1,
        { out, status: row.status, outputs: row.outputs, error: row.error, ops: ops.map((o) => o.op) });
      check("(a) the dub's and the lip-sync's pauses are the TASK's wait (10 s, 15 s — checkpointed, not compute), never an in-process timer",
        seen.some((s) => s.ms === 10_000) && seen.some((s) => s.ms === 15_000), seen.map((s) => s.ms));
      const dubWait = seen.find((s) => s.ms === 10_000);
      const lipWait = seen.find((s) => s.ms === 15_000);
      check("(a) before the first pause each node's job is on its step's row (outputs.job: the project + language, the LatentSync job)",
        eq(dubWait?.voiceJob, { projectId: "proj-1", languageId: "lang-1" }) && eq(lipWait?.lipJob, { job: "lip-1" }), { dubWait, lipWait });
      check("(a) each pause moves the run's heartbeat past it first (the minute tick wakes no second task while a node waits)",
        !!dubWait?.wakeAhead && !!lipWait?.wakeAhead, { dubWait, lipWait });
      check("(a) the steps' outputs are the nodes' answers once done (the kept job replaced)",
        !!stepOf(db, run.id, VOICE_STEP.voice)?.outputs?.audio && !stepOf(db, run.id, VOICE_STEP.voice)?.outputs?.job && stepOf(db, run.id, VOICE_STEP.latentsync)?.status === "done");
    }
    // (b) + (c) a task that stops in a node's wait (it never comes back), then a newer task on the run: the same job
    for (const [label, stopAt, key] of [["(b) the dub", 10_000, VOICE_STEP.voice], ["(c) the lip-sync", 15_000, VOICE_STEP.latentsync]] as const) {
      ops.length = 0;
      const db = new FakeDb();
      const run = await mkRun(db, voiceWf, { inputs: { video: reel, target: "es", similarity: 10 } });
      let stopped = false;
      const t1 = taskDeps(db, "task_dies");
      void runTask(run.id, UID, { ...t1.deps, runner, wait: async (ms: number) => {
        if (ms === stopAt) {
          stopped = true;
          return new Promise<void>(() => {}); // the task is gone here: nothing after this pause ever runs
        }
        clock.t += ms;
      } }).catch(() => undefined);
      for (let i = 0; i < 400 && !stopped; i++) await tick();
      const kept = clone(stepOf(db, run.id, key)?.outputs?.job ?? null);
      check(`${label}: the first task stops in the node's wait (the task's own, after the submit), the job kept on the running step`,
        stopped && stepOf(db, run.id, key)?.status === "running" && !!kept, { stopped, step: stepOf(db, run.id, key) });
      const submits = { dub: count("dubStart"), lip: count("lipStart") };
      clock.t += 60_000;
      let waits = 0;
      const t2 = taskDeps(db, "task_next");
      let out: unknown = null;
      try {
        out = await runTask(run.id, UID, { ...t2.deps, runner, wait: async (ms: number) => {
          if (++waits > 40) throw new Error("golden: the newer task never moved the step (it waits for the claim)");
          clock.t += ms;
        } });
      } catch (e) {
        out = String(e);
      }
      const row = runRow(db, run.id);
      const again = { dub: count("dubStart") - submits.dub, lip: count("lipStart") - submits.lip };
      const resumed = key === VOICE_STEP.voice ? again.dub === 0 && ops.some((o) => o.op === "dubStatus" && o.projectId === "proj-1" && o.languageId === "lang-1") : again.lip === 0 && ops.some((o) => o.op === "lipStatus" && o.job === "lip-1");
      check(`${label}: the newer task looks at the SAME job — 0 more submits — and the run ends done`,
        resumed && row.status === "done" && eq(out, { recipe: "voice-engine", outcome: "done" }) && stepOf(db, run.id, key)?.attempt === 1,
        { out, again, status: row.status, error: row.error, ops: ops.map((o) => `${o.op}${o.job ? `:${o.job}` : ""}${o.projectId ? `:${o.projectId}` : ""}`) });
    }
    const DONE = { recipe: "voice-engine", outcome: "done" };
    const opsLine = () => ops.map((o) => `${o.op}${o.job ? `:${o.job}` : ""}`);
    // (d) a long dub (26 looks = 4 min 20 s of pauses, past the 3 min the node loop's own heartbeat gives): at EVERY
    // pause the run's heartbeat sits past it — the minute tick (10 min past next_wake_at) never wakes a second task
    {
      ops.length = 0;
      dubWorking = 25;
      const db = new FakeDb();
      const run = await mkRun(db, voiceWf, { inputs: { video: reel, target: "es", similarity: 10 } });
      const behind: { ms: number; wake: string | null; at: string }[] = [];
      const out = await runTask(run.id, UID, { ...taskDeps(db, "task_long").deps, runner, wait: async (ms: number) => {
        const wake = runRow(db, run.id).next_wake_at ?? null;
        if (!(Date.parse(wake ?? "") > clock.t + ms)) behind.push({ ms, wake, at: iso(clock.t) });
        clock.t += ms;
      } });
      check("(d) a long dub: at every one of its 26 pauses the run's heartbeat is past the pause (no second task is woken)",
        eq(out, DONE) && behind.length === 0 && count("dubStatus") === 26, { out, behind: behind.slice(0, 3), looks: count("dubStatus") });
      dubWorking = 0;
    }
    // a run whose first task stops in the dub's first pause (it never comes back): the job kept on the running step
    const deadInDub = async (db: FakeDb, run: WorkflowRunRow) => {
      let stopped = false;
      void runTask(run.id, UID, { ...taskDeps(db, "task_dies").deps, runner, wait: async (ms: number) => {
        if (ms === 10_000) {
          stopped = true;
          return new Promise<void>(() => {});
        }
        clock.t += ms;
      } }).catch(() => undefined);
      for (let i = 0; i < 400 && !stopped; i++) await tick();
      return stopped;
    };
    // (e) the newer task's resume loses its claim (another task landed the step between the read and the claim): it
    // looks at nothing and lands nothing — the other task's answer stands
    {
      ops.length = 0;
      const db = new FakeDb();
      const run = await mkRun(db, voiceWf, { inputs: { video: reel, target: "es", similarity: 10 } });
      const stopped = await deadInDub(db, run);
      const looks = count("dubStatus");
      clock.t += 60_000;
      const theirs = `${base}/generations/${UID}/voice-engine/r/dub-theirs.mp3`;
      let raced = false;
      const racing = { from: (table: string) => {
        const q = db.from(table) as Any;
        if (table === "workflow_steps") {
          const update0 = q.update.bind(q);
          q.update = (patch: Any) => {
            if (!raced && patch?.claimed_by === "worker" && !("status" in patch)) {
              raced = true;
              Object.assign(stepOf(db, run.id, VOICE_STEP.voice)!, { status: "done", outputs: { audio: theirs, dubbedVideo: null }, claimed_until: null });
            }
            return update0(patch);
          };
        }
        return q;
      } } as unknown as SupabaseClient;
      const out = await runTask(run.id, UID, { ...taskDeps(db, "task_next").deps, admin: racing, runner });
      check("(e) a resume whose claim write is lost: 0 looks at the job, nothing landed over the other task's answer, the run done",
        stopped && raced && count("dubStatus") === looks && stepOf(db, run.id, VOICE_STEP.voice)?.outputs?.audio === theirs && count("dubStart") === 1 && eq(out, DONE),
        { stopped, raced, looks, now: count("dubStatus"), voice: stepOf(db, run.id, VOICE_STEP.voice), out, ops: opsLine() });
    }
    // (f) the lip-sync's task wrote the step's row and stopped before landing it; the newer task resumes the job, the
    // insert answers 23505 (the row is there) — that row is the answer: linked, done, 0 more lip-syncs (no attempt 2)
    {
      ops.length = 0;
      const db = new FakeDb();
      const run = await mkRun(db, voiceWf, { inputs: { video: reel, target: "es", similarity: 10 } });
      let inserted = false;
      const dying = { from: (table: string) => {
        const q = db.from(table) as Any;
        if (table === "generations") {
          const insert0 = q.insert.bind(q);
          q.insert = (rows: Any) => {
            const r = insert0(rows);
            if (rows?.endpoint !== "wavespeed") return r;
            return { then: (ok: Any, no: Any) => r.then(() => ((inserted = true), new Promise(() => {}))).then(ok, no) };
          };
        }
        return q;
      } } as unknown as SupabaseClient;
      void runTask(run.id, UID, { ...taskDeps(db, "task_dies").deps, admin: dying, runner }).catch(() => undefined);
      for (let i = 0; i < 400 && !inserted; i++) await tick();
      const lipRows = () => db.tables.generations.filter((g) => g.endpoint === "wavespeed");
      const lip0 = clone(stepOf(db, run.id, VOICE_STEP.latentsync) ?? null);
      check("(f) the first task wrote the lip-sync's row and stopped before landing it (the step running, unlinked, its job kept)",
        inserted && lipRows().length === 1 && lip0?.status === "running" && !lip0?.generation_id && eq(lip0?.outputs?.job, { job: "lip-1" }), { inserted, rows: lipRows().length, lip0 });
      const lips = count("lipStart");
      clock.t += 60_000;
      const out = await runTask(run.id, UID, { ...taskDeps(db, "task_next").deps, runner });
      const lip = stepOf(db, run.id, VOICE_STEP.latentsync);
      check("(f) the newer task resumes it: the row already there is the answer — linked, done, 0 more lip-syncs, still one row, attempt 1",
        count("lipStart") === lips && lipRows().length === 1 && lip?.status === "done" && lip?.attempt === 1 && lip?.generation_id === lipRows()[0]?.id && eq(out, DONE),
        { out, lip, rows: lipRows().length, ops: opsLine() });
    }
    // (g) a newer task takes the run while the dub waits (a wake's pokeRun — the newest task owns the run): the old task
    // stops after that pause — 0 more looks, nothing landed, the job left for the new owner. (h) the run cancelled
    // during the dub: the same, its polling ends at the next pause.
    for (const [label, change, outcome] of [
      ["(g) a newer task takes the run during the dub", (r: Row) => (r.params = { ...r.params, workerTask: "task_new" }), "superseded"],
      ["(h) the run cancelled during the dub", (r: Row) => (r.status = "cancelled"), "ended"],
    ] as const) {
      ops.length = 0;
      dubWorking = 3;
      const db = new FakeDb();
      const run = await mkRun(db, voiceWf, { inputs: { video: reel, target: "es", similarity: 10 } });
      let changed = false;
      const out = await runTask(run.id, UID, { ...taskDeps(db, "task_old").deps, runner, wait: async (ms: number) => {
        if (ms === 10_000 && !changed) {
          changed = true;
          change(runRow(db, run.id));
        }
        clock.t += ms;
      } });
      const step = stepOf(db, run.id, VOICE_STEP.voice);
      check(`${label}: the old task stops after that pause — 0 looks, nothing landed, the job kept`,
        changed && eq(out, { recipe: "voice-engine", outcome }) && count("dubStatus") === 0 && count("lipStart") === 0 && step?.status === "running" && eq(step?.outputs?.job, { projectId: "proj-1", languageId: "lang-1" }) && step?.attempt === 1,
        { out, looks: count("dubStatus"), step, ops: opsLine() });
      dubWorking = 0;
    }
    // (i) the same stop inside a RESUMED dub: the run cancelled during the newer task's pause — it stops there too
    {
      ops.length = 0;
      const db = new FakeDb();
      const run = await mkRun(db, voiceWf, { inputs: { video: reel, target: "es", similarity: 10 } });
      const stopped = await deadInDub(db, run);
      clock.t += 60_000;
      dubWorking = 3;
      let changed = false;
      const out = await runTask(run.id, UID, { ...taskDeps(db, "task_next").deps, runner, wait: async (ms: number) => {
        if (ms === 10_000 && !changed) {
          changed = true;
          runRow(db, run.id).status = "cancelled";
        }
        clock.t += ms;
      } });
      const step = stepOf(db, run.id, VOICE_STEP.voice);
      check("(i) a resumed dub's task stops at the pause after a cancel — 0 looks, nothing landed, no second submit",
        stopped && changed && eq(out, { recipe: "voice-engine", outcome: "ended" }) && count("dubStatus") === 0 && count("dubStart") === 1 && step?.status === "running" && step?.attempt === 1,
        { out, step, ops: opsLine() });
      dubWorking = 0;
    }
    // (k) the audit's read of d74c2cd: the LIP-SYNC's wait also stops on a newer owner — its catch rethrows the stop, so the
    // old task never writes "failed" over a job the new owner follows (the paid result kept)
    {
      ops.length = 0;
      const db = new FakeDb();
      const run = await mkRun(db, voiceWf, { inputs: { video: reel, target: "es", similarity: 10 } });
      let changed = false;
      const out = await runTask(run.id, UID, { ...taskDeps(db, "task_old").deps, runner, wait: async (ms: number) => {
        if (ms === 15_000 && !changed) {
          changed = true;
          const r = runRow(db, run.id);
          r.params = { ...r.params, workerTask: "task_new" };
        }
        clock.t += ms;
      } });
      const lip = stepOf(db, run.id, VOICE_STEP.latentsync);
      check("(k) a newer task takes the run during the lip-sync's wait: the old task stops — 0 looks, the step still running with its job, not failed",
        changed && eq(out, { recipe: "voice-engine", outcome: "superseded" }) && count("lipStatus") === 0 && lip?.status === "running" && eq(lip?.outputs?.job, { job: "lip-1" }) && lip?.attempt === 1 && !lip?.error,
        { out, lip, ops: opsLine() });
    }
    // (l) a run PAUSED mid-dub: the task stops at the next pause (0 more looks, the job kept); once it runs again the next
    // task follows the same job — 0 more submits, done
    {
      ops.length = 0;
      dubWorking = 3;
      const db = new FakeDb();
      const run = await mkRun(db, voiceWf, { inputs: { video: reel, target: "es", similarity: 10 } });
      let paused = false;
      const out1 = await runTask(run.id, UID, { ...taskDeps(db, "task_first").deps, runner, wait: async (ms: number) => {
        if (ms === 10_000 && !paused) {
          paused = true;
          runRow(db, run.id).status = "paused";
        }
        clock.t += ms;
      } });
      const looks = count("dubStatus");
      const voice1 = clone(stepOf(db, run.id, VOICE_STEP.voice) ?? null);
      runRow(db, run.id).status = "running"; // continued
      clock.t += 60_000;
      const out2 = await runTask(run.id, UID, { ...taskDeps(db, "task_again").deps, runner });
      check("(l) paused mid-dub: the task stops at that pause (0 looks, the job kept); continued, the next task follows the same job — 0 more submits, done",
        paused && eq(out1, { recipe: "voice-engine", outcome: "ended" }) && looks === 0 && voice1?.status === "running" && eq(voice1?.outputs?.job, { projectId: "proj-1", languageId: "lang-1" }) &&
          eq(out2, DONE) && count("dubStart") === 1 && count("lipStart") === 1 && stepOf(db, run.id, VOICE_STEP.voice)?.attempt === 1,
        { out1, out2, looks, voice1, ops: opsLine() });
      dubWorking = 0;
    }
    // (m) VE7: no dubbing slot free — the run waits its turn on the task's own waits; a task that stops there is followed by
    // one that goes on from the mark on the row: the project ElevenLabs made is handed back, one dub, the run done
    {
      ops.length = 0;
      busyDubs = 2;
      const db = new FakeDb();
      const run = await mkRun(db, voiceWf, { inputs: { video: reel, target: "es", similarity: 10 } });
      let pauses = 0;
      void runTask(run.id, UID, { ...taskDeps(db, "task_dies").deps, runner, wait: async (ms: number) => {
        if (++pauses === 2) return new Promise<void>(() => {});
        clock.t += ms;
      } }).catch(() => undefined);
      for (let i = 0; i < 400 && pauses < 2; i++) await tick();
      const kept = clone(stepOf(db, run.id, VOICE_STEP.voice)?.outputs?.job ?? null) as Obj | null;
      clock.t += 60_000;
      const out = await runTask(run.id, UID, { ...taskDeps(db, "task_next").deps, runner, wait: async (ms: number) => { clock.t += ms; } });
      const starts = ops.filter((o) => o.op === "dubStart").map((o) => o.projectId ?? null);
      check("(m) no slot free: the step waits with its mark (the project kept) and stays running; the next task goes on from it — the language asked on that project, one dub, one lip-sync, done",
        kept?.turn === "waiting" && kept?.projectId === "proj-1" && eq(starts, [null, null, "proj-1"]) && eq(out, DONE) && count("lipStart") === 1 && stepOf(db, run.id, VOICE_STEP.voice)?.attempt === 1,
        { kept, starts, out, ops: opsLine() });
      busyDubs = 0;
    }
    // (n) VE7: WaveSpeed out of credits (production, 12-14): the run fails at once, the paid dub stays on its own step
    {
      ops.length = 0;
      lipRefusal = "Lip-sync (LatentSync · WaveSpeed): WaveSpeed 400: Insufficient credits. Please top up your account to continue.";
      const db = new FakeDb();
      const run = await mkRun(db, voiceWf, { inputs: { video: reel, target: "es", similarity: 10 } });
      await runTask(run.id, UID, { ...taskDeps(db, "task_spent").deps, runner, wait: async (ms: number) => { clock.t += ms; } });
      const voice = stepOf(db, run.id, VOICE_STEP.voice);
      const lip = stepOf(db, run.id, VOICE_STEP.latentsync);
      check("(n) the lip-sync refused for credits: asked once, the run failed with its words, the dub's audio kept on the voice step (done)",
        count("lipStart") === 1 && runRow(db, run.id).status === "failed" && lip?.status === "failed" && /Insufficient credits/.test(String(lip?.error)) && voice?.status === "done" && /dub-lang-1\.mp3$/.test(String(voice?.outputs?.audio ?? "")),
        { run: runRow(db, run.id).status, lip, voice, ops: opsLine() });
      lipRefusal = "";
    }
    // (o)–(r) VE8 (2026-12-14): a failed run resumed at its lip-sync, with the dub it kept. The body is the server's own
    // (lib/voiceEngine/resume.ts) from the failed run's rows; the runs go through the real recipe
    {
      const { voiceResumeDefinition } = await import("@/lib/voiceEngine/model");
      const { isRefusal, resumeBodyOf } = await import("@/lib/voiceEngine/resume");
      const { scriptNode } = await import("@/lib/workflows/nodes/script");
      const { RECIPES } = await import("@/lib/recipes");
      const resumeWf: Wf = { ...voiceWf, definition: voiceResumeDefinition };
      const veedAsks: Obj[] = [];
      const model = mk("model", { inputs: [field("model"), field("video_url"), field("audio_url")], outputs: [{ key: "video", type: "video" }], start: async (_c, i) => (veedAsks.push(clone(i) as Obj), { ok: true, outputs: { video: `${base}/veed.mp4` } }) });
      const full = { registry: { ...runner.registry, script: scriptNode, model } };
      const go = (db: FakeDb, id: string, task: string) => runTask(id, UID, { ...taskDeps(db, task).deps, runner: full, wait: async (ms: number) => { clock.t += ms; } });
      const resume = async (db: FakeDb, of: string, lip: "latentsync") => {
        const b = resumeBodyOf(runRow(db, of) as unknown as WorkflowRunRow, stepsOf(db, of) as never, { lip, id: undefined, session: undefined });
        if (isRefusal(b)) throw new Error(b.error);
        return mkRun(db, resumeWf, { inputs: b.inputs as Obj });
      };
      const elevenLabs = () => count("dubStart") + count("dubStatus") + count("say");
      const failedRun = async (db: FakeDb) => {
        lipRefusal = "Lip-sync (LatentSync · WaveSpeed): WaveSpeed 400: Insufficient credits. Please top up your account to continue.";
        const run = await mkRun(db, voiceWf, { inputs: { video: reel, target: "es", similarity: 10 } });
        await go(db, run.id, "task_first");
        lipRefusal = "";
        ops.length = 0;
        return run;
      };
      const isDub = (u: unknown) => /dub-lang-1\.mp3$/.test(String(u ?? ""));
      {
        const db = new FakeDb();
        const first = await failedRun(db);
        const before = clone(stepsOf(db, first.id));
        const run = await resume(db, first.id, "latentsync");
        const out = await go(db, run.id, "task_resume");
        const lip = ops.find((o) => o.op === "lipStart");
        check("(o) resumed on LatentSync: ElevenLabs is never called, one lip-sync on the ORIGINAL reel with the kept dub, the run done; the failed run untouched",
          eq(out, DONE) && elevenLabs() === 0 && count("lipStart") === 1 && JSON.stringify(lip).includes(reel) && JSON.stringify(lip).includes("dub-lang-1.mp3")
            && /lipsync-lip-1\.mp4$/.test(String(runRow(db, run.id).outputs?.video ?? "")) && isDub(stepOf(db, run.id, VOICE_STEP.voice)?.outputs?.audio)
            && runRow(db, first.id).status === "failed" && eq(stepsOf(db, first.id), before),
          { out, ops: opsLine(), lip, row: runRow(db, run.id) });
      }
      {
        // VX1 (2026-12-17): VEED removed. A run made by the app before (its outline with the VEED step, `veed` picked) that
        // the updated worker runs: LatentSync, never VEED; the VEED step it never calls ends skipped
        const before: WorkflowDefinition = {
          ...voiceDefinition,
          inputs: [...voiceDefinition.inputs, { key: "veed", type: "boolean", widget: "checkbox", label: "Lip-sync with VEED (else LatentSync)", required: false }],
          steps: [...voiceDefinition.steps, { key: "lipsyncVeed", kind: "model", title: "Lip-sync · VEED", with: { model: "veed/lipsync", video_url: "$inputs.video", audio_url: `$steps.${VOICE_STEP.voice}.outputs.audio`, characterId: "$inputs.characterId" }, when: "$inputs.veed", retry: { on: "transient", times: 1 }, timeoutS: 5400 }],
        };
        const db = new FakeDb();
        ops.length = 0;
        const run = await mkRun(db, { ...voiceWf, definition: before }, { inputs: { video: reel, target: "es", similarity: 10, veed: true } });
        const out = await go(db, run.id, "task_old_app");
        check("(p) VX1: a run the app made with VEED picked, before VEED was removed: LatentSync lip-syncs it, no VEED ask, the VEED step skipped, done",
          eq(out, DONE) && veedAsks.length === 0 && count("lipStart") === 1 && stepOf(db, run.id, "lipsyncVeed")?.status === "skipped" && /lipsync-lip-1\.mp4$/.test(String(runRow(db, run.id).outputs?.video ?? "")),
          { out, ops: opsLine(), veedAsks, row: runRow(db, run.id), veedStep: stepOf(db, run.id, "lipsyncVeed") });
      }
      {
        const db = new FakeDb();
        const first = await failedRun(db);
        lipRefusal = "Lip-sync (LatentSync · WaveSpeed): WaveSpeed 500: the model crashed.";
        const second = await resume(db, first.id, "latentsync");
        await go(db, second.id, "task_again_1");
        const failed = runRow(db, second.id).status;
        lipRefusal = "";
        const third = await resume(db, second.id, "latentsync");
        const out = await go(db, third.id, "task_again_2");
        check("(q) a resumed run that fails is resumed in its turn with the same dub: still no ElevenLabs call",
          failed === "failed" && eq(out, DONE) && elevenLabs() === 0 && isDub(runRow(db, third.id).inputs?.audio), { failed, out, ops: opsLine() });
      }
      // (r) the app deployed before the worker: the recipe as it was before VE8 (its run, word for word but VEED's skip —
      // VX1: never reached, the voice step fails first) on a resumed run
      {
        const db = new FakeDb();
        const first = await failedRun(db);
        const now = RECIPES[VOICE_SLUG];
        const all = RECIPES as Record<string, typeof now>;
        all[VOICE_SLUG] = { ...now, async run({ input, node, skip }) {
          const video = input("video");
          const characterId = input("characterId") ?? null;
          const voice = await node(VOICE_STEP.voice, {
            video,
            text: input("text") ?? null,
            characterId,
            target: input("target") ?? null,
            similarity: input("similarity") ?? null,
            voiceId: input("voiceId") ?? null,
            spoken: input("spoken") ?? null,
            place: input("place") ?? null,
            preset: input("preset") ?? null,
          });
          const audio = typeof voice.audio === "string" ? voice.audio : "";
          if (!audio) throw new Error("The voice step gave no audio.");
          await skip("lipsyncVeed");
          const out = await node(VOICE_STEP.latentsync, { video, audio, characterId });
          return { video: out.video ?? null };
        } };
        let run: WorkflowRunRow;
        try {
          run = await resume(db, first.id, "latentsync");
          await go(db, run.id, "task_old_worker");
        } finally {
          all[VOICE_SLUG] = now;
        }
        const row = runRow(db, run.id);
        check("(r) a worker from before VE8 stops a resumed run at its first step: nothing asked of anyone, never a second dub",
          row.status === "failed" && ops.length === 0 && stepOf(db, run.id, VOICE_STEP.voice)?.status === "failed", { status: row.status, error: row.error, ops: opsLine() });
        const next = await resume(db, run.id, "latentsync");
        const out = await go(db, next.id, "task_new_worker");
        check("(r) … and that run resumes once the worker is up to date, with the same dub",
          eq(out, DONE) && elevenLabs() === 0 && count("lipStart") === 1, { out, ops: opsLine() });
      }
    }
    // (s) ELS1 (2026-12-22): a run made for Eleven Lipsync, on this worker and on one from before it
    {
      const { voiceElevenDefinition } = await import("@/lib/voiceEngine/model");
      const { RECIPES } = await import("@/lib/recipes");
      const elevenWf: Wf = { ...voiceWf, definition: voiceElevenDefinition };
      const inputs = { video: reel, target: "es", similarity: 10, lip: "eleven" };
      const go = (db: FakeDb, id: string, task: string) => runTask(id, UID, { ...taskDeps(db, task).deps, runner, wait: async (ms: number) => { clock.t += ms; } });
      const lips = () => ops.filter((o) => o.op === "lipStart" || o.op === "lipStatus");
      {
        const db = new FakeDb();
        ops.length = 0;
        const run = await mkRun(db, elevenWf, { inputs });
        const out = await go(db, run.id, "task_eleven");
        check("(s) ELS1: Eleven Lipsync picked: one dub, one lip-sync, every lip-sync ask names Eleven Lipsync, its own step done, LatentSync's not in the run",
          eq(out, DONE) && count("dubStart") === 1 && count("lipStart") === 1 && lips().every((o) => o.lip === "eleven") && stepOf(db, run.id, VOICE_STEP.eleven)?.status === "done" && !stepOf(db, run.id, VOICE_STEP.latentsync) && !!runRow(db, run.id).outputs?.video,
          { out, ops: opsLine(), lips: lips(), row: runRow(db, run.id) });
      }
      {
        const db = new FakeDb();
        ops.length = 0;
        const run = await mkRun(db, voiceWf, { inputs: { video: reel, target: "es", similarity: 10 } });
        await go(db, run.id, "task_latent");
        check("(s) ELS1: a LatentSync run asks what it always asked (no `lip`)", lips().length > 0 && lips().every((o) => !("lip" in o)), lips());
      }
      {
        const now = RECIPES[VOICE_SLUG];
        const all = RECIPES as Record<string, typeof now>;
        all[VOICE_SLUG] = { ...now, finals: [VOICE_STEP.latentsync], async run({ input, node }) {
          const video = input("video");
          const voice = await node(VOICE_STEP.voice, { video, text: null, characterId: null, target: input("target") ?? null, similarity: input("similarity") ?? null, voiceId: null, spoken: null, place: null, preset: null, dubModel: null });
          const out = await node(VOICE_STEP.latentsync, { video, audio: voice.audio, characterId: null });
          return { video: out.video ?? null };
        } };
        const db = new FakeDb();
        ops.length = 0;
        const run = await mkRun(db, elevenWf, { inputs });
        let old: unknown;
        try {
          old = await go(db, run.id, "task_eleven_old").catch((e: unknown) => String(e));
        } finally {
          all[VOICE_SLUG] = now;
        }
        const mid = runRow(db, run.id).status;
        const asked = lips().length;
        const again = await go(db, run.id, "task_eleven_old").catch((e: unknown) => String(e));
        check("(s) ELS1: a worker from before it never lip-syncs the run with LatentSync; the updated one takes it up with the same dub",
          asked === 0 && mid !== "done" && eq(again, DONE) && count("dubStart") === 1 && count("lipStart") === 1 && lips().every((o) => o.lip === "eleven"),
          { old, mid, asked, again, ops: opsLine(), row: runRow(db, run.id) });
      }
    }
    // (j) wave 4 A10: her line is said for the PERSON who pressed (the run's started_by), so the voice cap (50 a day) is
    // each person's — Daniel and Adam acting on the team account no longer share one; a run with no person = the account
    for (const [label, by, want] of [["a teammate's run", "22222222-2222-4222-8222-222222222222", "22222222-2222-4222-8222-222222222222"], ["a run with no person (older runs, the account's own)", null, UID]] as const) {
      ops.length = 0;
      const db = new FakeDb();
      const run = await mkRun(db, voiceWf, { inputs: { video: reel, text: "Hola, ¿qué tal?", characterId: "33333333-3333-4333-8333-333333333333" } });
      runRow(db, run.id).started_by = by;
      const out = await runTask(run.id, UID, { ...taskDeps(db, "task_say").deps, runner });
      const say = ops.find((o) => o.op === "say");
      check(`(j) her line, ${label}: the say step names the person (actorId ${want === UID ? "= the account" : "= started_by"}), the account stays the owner`,
        eq(out, DONE) && say?.actorId === want && say?.userId === UID, { out, say, ops: opsLine() });
    }
  } finally {
    globalThis.fetch = fetch0;
    if (env0.url === undefined) delete process.env.ATLAS_WEBHOOK_BASE_URL;
    else process.env.ATLAS_WEBHOOK_BASE_URL = env0.url;
    if (env0.secret === undefined) delete process.env.ATLAS_KEY_SECRET;
    else process.env.ATLAS_KEY_SECRET = env0.secret;
  }
}

worker.setWorkerDeps(null);
rows.setRunnerDefaults(null);
section = "Z";
check("no fetch went anywhere", fetched.length === 0, fetched);
console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) {
  for (const f of fails) console.log(`  FAIL ${f}`);
  process.exit(1);
}
process.exit(0);
