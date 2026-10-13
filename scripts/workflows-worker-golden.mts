// Workflows worker golden — slice E5 (docs/HAIRLINE_PLAN.md; docs/WORKER.md; src/lib/workflows/worker.ts, stuck.ts, the
// hooks in runner.ts / settleHook.ts / tick.ts / store.ts). Offline, free, NO network (every fetch fails the test), no
// Trigger.dev (a FAKE `tasks.trigger` records every call), no real database (the runner golden's in-memory fake), no
// money (fake nodes t.*).
//   A  wakeRun: tick mode is a no-op (no switch, the switch without the key, the key without the switch); trigger mode →
//      one call per wake: the task id, the payload, `${runId}:${minute}` (one key per wake minute, a past time = now's),
//      TTL 1h, concurrencyKey = the user, delay only for a later time; a failed trigger → ok: false, never a throw;
//      inside the run's own task → "self" (no call), another run's wake from inside it → a call, trigger mode with no env
//   B  the task's loop (runWorker, fake service / clock / wait): settled → one advance, no wait; a provider at work →
//      one wait AT next_wake_at, then settled; the lease held → the 15 s wait; nothing moved → 15 s (never spins); no
//      wake time → 60 s; the cap (passes, the task's life); superseded by a newer task; the claim (params.workerTask);
//      not the user's / gone; an advance that throws → 30 s, the fifth in a row fails the task; paused → returns
//   C  the stuck query: past due by > 10 min, no live lease, live, oldest first; userId / runId; a queued child never
//   D  the hooks in trigger mode on the REAL runner: the release wakes a run whose paid step runs (at its next_wake_at,
//      delayed); an instant chain that finishes wakes nothing; a batch parent admits its children as RUNNING + one wake
//      each (none advanced inline) and wakes itself at its heartbeat; a failed child wake → that child advanced inline;
//      the settle hook wakes the run and advances nothing inline (tick mode: it advances as before); inside the run's
//      own task the settle hook is "self"; pokeRun wakes; createRun stamps params.worker (trigger mode only) and the
//      run view says the worker; the tick in trigger mode: a due-but-not-stuck run untouched, a stuck one woken (no
//      advance), a stuck one whose wake fails → advanced inline; in tick mode the tick advances as before; both modes:
//      the sweep (no user, no run) runs E2's trending copy jobs' net once, bounded
//   npx tsx scripts/workflows-worker-golden.mts        exit 0 = all passed; otherwise the failures, exit 1
import type { SupabaseClient } from "@supabase/supabase-js";
import type { NodeDef, NodeRegistry, NodeStartResult, SettledRow, WorkflowDefinition, WorkflowRunRow } from "@/lib/workflows/types";

globalThis.fetch = (async (input: RequestInfo | URL) => {
  throw new Error(`unstubbed fetch: ${String(input)}`);
}) as typeof fetch;
delete process.env.WORKFLOWS_WORKER;
delete process.env.TRIGGER_SECRET_KEY;

const worker = await import("@/lib/workflows/worker");
const runner = await import("@/lib/workflows/runner");
const { stuckRuns, STUCK_AFTER_MS } = await import("@/lib/workflows/stuck");
const { advanceDueRuns } = await import("@/lib/workflows/tick");
const { onGenerationSettled } = await import("@/lib/workflows/settleHook");
const { createRun, runView } = await import("@/lib/workflows/store");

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

// ── the fake database (scripts/workflows-runner-golden.mts's, trimmed to what these paths send) ────────────────────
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

type Call = { taskId: string; payload: Obj; options: Any };
const calls: Call[] = [];
let failTrigger: ((p: Obj) => boolean) | null = null;
const TRIGGER = { WORKFLOWS_WORKER: "trigger", TRIGGER_SECRET_KEY: "tr_fake" };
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
    onSettle: async (rows: SettledRow[]) => (rows[0].status === "completed" ? { ok: true as const, outputs: { video: "v" } } : { ok: false as const, error: "failed" }),
  }),
];
const REGISTRY: NodeRegistry = Object.fromEntries(NODES.map((n) => [n.kind, n]));
let leaseN = 0;
runner.setRunnerDefaults({ registry: REGISTRY, now: () => clock.t, token: () => `lease-${++leaseN}` });

const DEF_PAID: WorkflowDefinition = {
  name: "One paid step", version: 1, inputs: [{ key: "text", type: "text" }],
  steps: [{ key: "a", kind: "t.paid", timeoutS: 600, with: { text: "$inputs.text" } }],
  outputs: [{ key: "video", from: "$steps.a.outputs.video" }],
} as unknown as WorkflowDefinition;
const DEF_CHAIN: WorkflowDefinition = {
  name: "Chain", version: 1, inputs: [{ key: "text", type: "text" }],
  steps: [{ key: "a", kind: "t.echo", with: { text: "$inputs.text" } }, { key: "b", kind: "t.echo", with: { text: "$steps.a.outputs.text" } }],
  outputs: [{ key: "out", from: "$steps.b.outputs.text" }],
} as unknown as WorkflowDefinition;
async function mkRun(db: FakeDb, def: WorkflowDefinition, o: { items?: Obj[]; concurrency?: number; userId?: string } = {}): Promise<WorkflowRunRow> {
  return createRun(admin(db), {
    userId: o.userId ?? UID,
    workflow: { id: null, slug: "golden", name: def.name, version: 1, definition: def },
    inputs: { text: "hi" },
    items: o.items ?? null,
    concurrency: o.concurrency ?? null,
    characterId: null,
    params: { source: "golden" },
    stopAfter: null,
    estimate: { usd: 0, llmUsd: 0, paidUsd: 0, estimated: false, items: 1, steps: [], text: "" },
    now: () => clock.t,
  });
}
const runRow = (db: FakeDb, id: string) => db.tables.workflow_runs.find((r) => r.id === id)!;
const reset = () => {
  calls.length = 0;
  started.length = 0;
  failTrigger = null;
  clock.t = T0;
};

// ═══ A — wakeRun ═══════════════════════════════════════════════════════════════════════════════════════════════
section = "A";
reset();
workerEnv({});
check("no switch → tick mode, no call", worker.workerMode() === "tick" && eq(await worker.wakeRun(RUN, UID), { mode: "tick" }) && calls.length === 0);
workerEnv({ WORKFLOWS_WORKER: "trigger" });
check("the switch without TRIGGER_SECRET_KEY → tick (dev without the worker)", worker.workerMode() === "tick" && eq(await worker.wakeRun(RUN, UID), { mode: "tick" }) && calls.length === 0);
workerEnv({ TRIGGER_SECRET_KEY: "tr_fake" });
check("the key without the switch → tick", worker.workerMode() === "tick" && calls.length === 0);
workerEnv({ WORKFLOWS_WORKER: "tick", TRIGGER_SECRET_KEY: "tr_fake" });
check("WORKFLOWS_WORKER=tick → tick", worker.workerMode() === "tick");
workerEnv(TRIGGER);
check("both → trigger mode", worker.workerMode() === "trigger");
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
clock.t = T0;
failTrigger = () => true;
let threw = false;
try {
  w = await worker.wakeRun(RUN, UID);
} catch {
  threw = true;
}
check("a failed trigger → ok: false with words, never a throw", !threw && w.mode === "trigger" && w.ok === false && /down/.test(w.error), w);
check("wakeTaken: ok / self yes, tick / failed no", worker.wakeTaken({ mode: "self" }) && worker.wakeTaken({ mode: "trigger", ok: true, key: "k", id: "i" }) && !worker.wakeTaken({ mode: "tick" }) && !worker.wakeTaken(w));
failTrigger = null;
calls.length = 0;
const inside = await worker.runAsWorker(RUN, async () => ({ self: await worker.wakeRun(RUN, UID), other: await worker.wakeRun(OTHER, UID), id: worker.workerRunId() }));
check("inside the run's own task → self, no call", inside.self.mode === "self" && calls.filter((c) => c.payload.runId === RUN).length === 0, inside);
check("inside it, another run's wake → a call (a child, the parent)", inside.other.mode === "trigger" && calls.length === 1 && calls[0].payload.runId === OTHER);
check("workerRunId inside / outside", inside.id === RUN && worker.workerRunId() === null);
workerEnv({});
const insideNoEnv = await worker.runAsWorker(RUN, async () => worker.workerMode());
check("inside the task the engine is in trigger mode with no env of its own", insideNoEnv === "trigger" && worker.workerMode() === "tick");

// ═══ B — the task's loop ═══════════════════════════════════════════════════════════════════════════════════════
section = "B";
type FakeRun = Partial<WorkflowRunRow> & { id: string };
function loopRig(script: { service?: (n: number) => Partial<WorkflowRunRow> | "throw" | { leased: false } }, first: Partial<WorkflowRunRow> = {}) {
  const db = { run: { id: RUN, user_id: UID, status: "running", params: {}, lease_until: null, next_wake_at: null, ...first } as FakeRun };
  const waits: number[] = [];
  const logs: Any[] = [];
  const claims: Obj[] = [];
  let n = 0;
  const fakeAdmin = {
    from: () => ({
      update: (patch: Obj) => ({
        eq: async () => {
          claims.push(clone(patch));
          db.run = { ...db.run, ...(patch as Partial<WorkflowRunRow>) };
          return { error: null };
        },
      }),
    }),
  } as unknown as SupabaseClient;
  const deps: Parameters<typeof worker.runWorker>[1] = {
    admin: fakeAdmin,
    taskId: "run_task_1",
    waitUntil: async (date) => {
      waits.push(date.getTime() - clock.t);
      clock.t = Math.max(clock.t, date.getTime());
    },
    service: async () => {
      n++;
      const s = script.service?.(n) ?? { status: "done" };
      if (s === "throw") throw new Error("boom");
      if ("leased" in s) return { leased: false, started: 0, settled: 0 };
      db.run = { ...db.run, ...s };
      clock.t += 1_000;
      return { leased: true, started: s.status === "running" && s.next_wake_at === undefined ? 0 : 1, settled: 0 };
    },
    readRun: async () => clone(db.run) as WorkflowRunRow,
    log: (l) => logs.push(l),
    now: () => clock.t,
  };
  return { db, waits, logs, claims, deps, calls: () => n };
}
reset();
let rig = loopRig({ service: () => ({ status: "done" }) }, { next_wake_at: iso(T0) });
let sum = await worker.runWorker({ runId: RUN, userId: UID }, rig.deps);
check("settled → returns done after one advance, no wait", sum.outcome === "done" && sum.advances === 1 && rig.waits.length === 0, sum);
check("the claim: params.worker trigger + workerTask = the task's id", rig.claims.length === 1 && (rig.claims[0].params as Obj).worker === "trigger" && (rig.claims[0].params as Obj).workerTask === "run_task_1", rig.claims);
const advLine = rig.logs.find((l) => "pass" in l);
check("one log line per advance (runId, started / settled, status, the budget used)", !!advLine && advLine.runId === RUN && advLine.status === "done" && advLine.usedMs === 1_000 && "started" in advLine && "settled" in advLine, advLine);

reset();
const wakeAt = T0 + 60_000 + 1_000;
rig = loopRig({ service: (n) => (n === 1 ? { status: "running", next_wake_at: iso(wakeAt) } : { status: "done" }) }, { next_wake_at: iso(T0) });
sum = await worker.runWorker({ runId: RUN, userId: UID }, rig.deps);
check("a provider at work → ONE wait, until next_wake_at exactly, then settled", sum.outcome === "done" && sum.advances === 2 && rig.waits.length === 1 && rig.waits[0] === wakeAt - (T0 + 1_000), { sum, waits: rig.waits });

reset();
rig = loopRig({ service: () => ({ status: "done" }) }, { lease_until: iso(T0 + 40_000), next_wake_at: iso(T0) });
let leaseReads = 0;
const baseRead = rig.deps.readRun;
rig.deps.readRun = async (a, id) => {
  const r = await baseRead(a, id);
  if (r && ++leaseReads > 3) r.lease_until = null; // the other caller let go
  return r;
};
sum = await worker.runWorker({ runId: RUN, userId: UID }, rig.deps);
check("the lease held by another caller → 15 s waits, then the advance", sum.outcome === "done" && rig.waits.length >= 1 && rig.waits.every((x) => x === 15_000) && sum.advances === 1, { sum, waits: rig.waits });

reset();
rig = loopRig({ service: (n) => (n === 1 ? { leased: false } : { status: "done" }) }, { next_wake_at: iso(T0) });
sum = await worker.runWorker({ runId: RUN, userId: UID }, rig.deps);
check("advanceRun answered not leased → the 15 s wait, then again", sum.outcome === "done" && rig.waits[0] === 15_000, { sum, waits: rig.waits });

reset();
rig = loopRig({ service: (n) => (n < 3 ? { status: "running", next_wake_at: iso(clock.t) } : { status: "done" }) }, { next_wake_at: iso(T0) });
let spins = 0;
rig.deps.service = async () => {
  spins++;
  rig.db.run = { ...rig.db.run, status: spins >= 3 ? "done" : "running", next_wake_at: iso(clock.t) };
  return { leased: true, started: 0, settled: 0 };
};
sum = await worker.runWorker({ runId: RUN, userId: UID }, rig.deps);
check("due again with nothing moved → a 15 s wait each time (never spins)", sum.outcome === "done" && rig.waits.length === 2 && rig.waits.every((x) => x === 15_000), { sum, waits: rig.waits });

reset();
rig = loopRig({}, { next_wake_at: iso(T0) });
let idle = 0;
rig.deps.service = async () => {
  idle++;
  rig.db.run = { ...rig.db.run, status: idle >= 2 ? "done" : "running", next_wake_at: null };
  return { leased: true, started: 0, settled: 0 };
};
sum = await worker.runWorker({ runId: RUN, userId: UID }, rig.deps);
check("live with no wake time and nothing moved → 60 s (next_wake_at ?? now + 60 s)", sum.outcome === "done" && eq(rig.waits, [60_000]), { sum, waits: rig.waits });

reset();
rig = loopRig({}, { next_wake_at: iso(T0) });
rig.deps.service = async () => {
  rig.db.run = { ...rig.db.run, status: "running", next_wake_at: iso(clock.t + 60_000) };
  return { leased: true, started: 1, settled: 0 };
};
sum = await worker.runWorker({ runId: RUN, userId: UID }, rig.deps);
check("the cap: the task's life (6 h) → capped, never an endless loop", sum.outcome === "capped" && clock.t - T0 >= worker.MAX_TASK_MS && sum.waits > 0, sum);

reset();
rig = loopRig({}, { next_wake_at: iso(T0) });
rig.deps.service = async () => {
  rig.db.run = { ...rig.db.run, status: "running", next_wake_at: iso(clock.t) };
  return { leased: true, started: 1, settled: 0 }; // moved every time, always due again
};
sum = await worker.runWorker({ runId: RUN, userId: UID }, rig.deps);
check("the cap: MAX_PASSES passes → capped", sum.outcome === "capped" && sum.advances === worker.MAX_PASSES, { advances: sum.advances });

reset();
rig = loopRig({ service: () => ({ status: "running", next_wake_at: iso(clock.t + 30_000) }) }, { next_wake_at: iso(T0) });
const wait0 = rig.deps.waitUntil;
rig.deps.waitUntil = async (d) => {
  rig.db.run = { ...rig.db.run, params: { worker: "trigger", workerTask: "run_task_2" } } as FakeRun; // a newer task took it
  await wait0(d);
};
sum = await worker.runWorker({ runId: RUN, userId: UID }, rig.deps);
check("a newer task took the run → this one exits (superseded), one loop per run", sum.outcome === "superseded" && sum.advances === 1, sum);

reset();
rig = loopRig({ service: () => ({ status: "done" }) }, { user_id: OTHER });
sum = await worker.runWorker({ runId: RUN, userId: UID }, rig.deps);
check("not the payload's user → gone, nothing advanced, no claim", sum.outcome === "gone" && rig.calls() === 0 && rig.claims.length === 0, sum);
rig = loopRig({});
rig.deps.readRun = async () => null;
sum = await worker.runWorker({ runId: RUN, userId: UID }, rig.deps);
check("the run is gone → gone", sum.outcome === "gone", sum);
rig = loopRig({}, { status: "paused" });
sum = await worker.runWorker({ runId: RUN, userId: UID }, rig.deps);
check("already paused / finished → returns at once, no claim", sum.outcome === "paused" && rig.claims.length === 0 && rig.calls() === 0, sum);
rig = loopRig({ service: () => ({ status: "paused" }) }, { next_wake_at: iso(T0) });
sum = await worker.runWorker({ runId: RUN, userId: UID }, rig.deps);
check("paused by its stop_after → returns paused (continue wakes a new task)", sum.outcome === "paused", sum);

reset();
rig = loopRig({ service: (n) => (n < 3 ? "throw" : { status: "done" }) }, { next_wake_at: iso(T0) });
sum = await worker.runWorker({ runId: RUN, userId: UID }, rig.deps);
check("an advance that throws → 30 s, then again", sum.outcome === "done" && eq(rig.waits, [30_000, 30_000]), { sum, waits: rig.waits });
reset();
rig = loopRig({ service: () => "throw" }, { next_wake_at: iso(T0) });
threw = false;
try {
  await worker.runWorker({ runId: RUN, userId: UID }, rig.deps);
} catch (e) {
  threw = /5 times/.test(String(e));
}
check("five throws in a row → the task fails (Trigger.dev's retries, then the tick's stuck query)", threw && rig.calls() === 5);

// ═══ C — the stuck query ═══════════════════════════════════════════════════════════════════════════════════════
section = "C";
reset();
{
  const db = new FakeDb();
  const base = { user_id: UID, status: "running", lease_until: null, items: null, params: {}, cost: {}, counts: {}, inputs: {} };
  db.tables.workflow_runs.push(
    { ...base, id: "r-old", next_wake_at: iso(T0 - 30 * 60_000) },
    { ...base, id: "r-stuck", next_wake_at: iso(T0 - 11 * 60_000) },
    { ...base, id: "r-recent", next_wake_at: iso(T0 - 5 * 60_000) },
    { ...base, id: "r-future", next_wake_at: iso(T0 + 60_000) },
    { ...base, id: "r-leased", next_wake_at: iso(T0 - 30 * 60_000), lease_until: iso(T0 + 60_000) },
    { ...base, id: "r-lease-gone", next_wake_at: iso(T0 - 30 * 60_000), lease_until: iso(T0 - 60_000) },
    { ...base, id: "r-done", status: "done", next_wake_at: iso(T0 - 30 * 60_000) },
    { ...base, id: "r-paused", status: "paused", next_wake_at: iso(T0 - 30 * 60_000) },
    { ...base, id: "r-queued-child", status: "queued", next_wake_at: null, parent_run_id: "r-old" },
    { ...base, id: "r-other", user_id: OTHER, next_wake_at: iso(T0 - 20 * 60_000) },
  );
  const got = (await stuckRuns(admin(db), { now: T0 })).map((r) => r.id);
  check("past due by > 10 min, no live lease, live — oldest first", eq(got, ["r-old", "r-lease-gone", "r-other", "r-stuck"]), got);
  check("5 min overdue / ahead / leased / finished / paused / a queued child → not stuck", !got.some((x) => ["r-recent", "r-future", "r-leased", "r-done", "r-paused", "r-queued-child"].includes(x)));
  check("STUCK_AFTER_MS = 10 min", STUCK_AFTER_MS === 600_000);
  const mine = (await stuckRuns(admin(db), { now: T0, userId: OTHER })).map((r) => r.id);
  const one = (await stuckRuns(admin(db), { now: T0, runId: "r-stuck" })).map((r) => r.id);
  check("userId / runId narrow it", eq(mine, ["r-other"]) && eq(one, ["r-stuck"]), { mine, one });
}

// ═══ D — the hooks in trigger mode, on the real runner ════════════════════════════════════════════════════════
section = "D";
reset();
workerEnv(TRIGGER);
{
  const db = new FakeDb();
  const run = await mkRun(db, DEF_PAID);
  check("createRun in trigger mode stamps params.worker = trigger", runRow(db, run.id).params.worker === "trigger", runRow(db, run.id).params);
  const r = await runner.advanceRun(admin(db), run.id, { budgetMs: 120_000, source: "mcp" });
  const row = runRow(db, run.id);
  const wake = calls.filter((c) => c.payload.runId === run.id);
  check("an outside advance starts the paid step and releases", r.started === 1 && row.status === "running" && row.lease_token === null, { r, row: row.status });
  check("the release wakes the run's task once, at its next_wake_at (now + 60 s, delayed)", wake.length === 1 && wake[0].options.delay === row.next_wake_at && wake[0].options.idempotencyKey === `${run.id}:${Math.floor(Date.parse(row.next_wake_at) / 60_000)}`, { wake, next: row.next_wake_at });
  const v = runView(runner.normRun(row), [], undefined);
  check("the run view says worker: trigger", v.worker === "trigger", v.worker);

  // the settle hook: the row completes → the step settles, the run is woken, nothing advanced inline
  calls.length = 0;
  const gen = db.tables.generations[0];
  gen.status = "completed";
  gen.image_urls = ["https://storage.realstagram.ai/x.mp4"];
  await onGenerationSettled(admin(db), { id: gen.id, user_id: UID, status: "completed", params: gen.params, image_urls: gen.image_urls, error: null }, { budgetMs: 110_000, source: "wan:webhook" });
  const step = db.tables.workflow_steps.find((s) => s.run_id === run.id)!;
  check("the settle hook settles the step", step.status === "done", step.status);
  check("… wakes the run now (no delay) and advances nothing inline (the run's derive is the task's)", calls.length === 1 && calls[0].payload.runId === run.id && calls[0].options.delay === undefined && runRow(db, run.id).status === "running", { calls, status: runRow(db, run.id).status });
}
reset();
workerEnv(TRIGGER);
{
  // inside the run's own task the settle hook is "self": no wake, no inline advance (the loop advances next)
  const db = new FakeDb();
  const run = await mkRun(db, DEF_PAID);
  await runner.advanceRun(admin(db), run.id, { budgetMs: 120_000, source: "mcp" });
  calls.length = 0;
  const gen = db.tables.generations[0];
  gen.status = "completed";
  await worker.runAsWorker(run.id, () =>
    onGenerationSettled(admin(db), { id: gen.id, user_id: UID, status: "completed", params: gen.params, image_urls: null, error: null }, { budgetMs: 0, source: "wan:reconcile" }),
  );
  check("inside the run's task the settle hook neither wakes nor advances", calls.length === 0 && runRow(db, run.id).status === "running", calls);
  // and the task's own advance: no wake of itself, the run finishes
  await worker.runAsWorker(run.id, () => runner.advanceRun(admin(db), run.id, { budgetMs: worker.NO_CLOCK_MS, source: "worker" }));
  check("the task's own advance with NO_CLOCK finishes the run and wakes nothing", runRow(db, run.id).status === "done" && calls.length === 0, { status: runRow(db, run.id).status, calls });
  check("the worker's advance holds the lease no longer than NO_CLOCK + 10 s", worker.NO_CLOCK_MS + 10_000 <= 16 * 60_000);
}
reset();
workerEnv(TRIGGER);
{
  const db = new FakeDb();
  const run = await mkRun(db, DEF_CHAIN);
  await runner.advanceRun(admin(db), run.id, { budgetMs: 60_000, source: "ui" });
  check("an instant chain that finishes in the advance wakes nothing", runRow(db, run.id).status === "done" && calls.length === 0, { status: runRow(db, run.id).status, calls });
}
reset();
workerEnv(TRIGGER);
{
  const db = new FakeDb();
  const parent = await mkRun(db, DEF_PAID, { items: [{ text: "1" }, { text: "2" }, { text: "3" }], concurrency: 2 });
  await runner.advanceRun(admin(db), parent.id, { budgetMs: 120_000, source: "mcp" });
  const kids = db.tables.workflow_runs.filter((r) => r.parent_run_id === parent.id).sort((a, b) => a.item_index - b.item_index);
  check("a batch parent admits its children as RUNNING, due now (concurrency 2)", eq(kids.map((k) => k.status), ["running", "running", "queued"]) && kids[0].next_wake_at === iso(T0), kids.map((k) => [k.status, k.next_wake_at]));
  const kidWakes = calls.filter((c) => c.payload.runId !== parent.id).map((c) => c.payload.runId);
  check("one wake per admitted child (each its own task)", eq(kidWakes, [kids[0].id, kids[1].id]), kidWakes);
  check("no child advanced inline (no step started, no step row)", started.length === 0 && db.tables.workflow_steps.length === 0, started);
  const pw = calls.filter((c) => c.payload.runId === parent.id);
  check("the parent wakes itself at its heartbeat (10 min, delayed)", pw.length === 1 && pw[0].options.delay === runRow(db, parent.id).next_wake_at && Date.parse(pw[0].options.delay) === T0 + 10 * 60_000, pw);
  // a child's task: the child advances, then its parent (whose wake is another run's: a call)
  calls.length = 0;
  await worker.runAsWorker(kids[0].id, () => runner.advanceRun(admin(db), kids[0].id, { budgetMs: worker.NO_CLOCK_MS, source: "worker" }));
  check("the child's task starts its paid step (status running → no redirect to the parent)", started.includes(`paid:${kids[0].id}`), started);
  check("… wakes nothing of its own, but its parent (another run) yes", !calls.some((c) => c.payload.runId === kids[0].id) && calls.some((c) => c.payload.runId === parent.id), calls.map((c) => c.payload.runId));
}
reset();
workerEnv(TRIGGER);
{
  const db = new FakeDb();
  const parent = await mkRun(db, DEF_CHAIN, { items: [{ text: "1" }, { text: "2" }], concurrency: 2 });
  failTrigger = (p) => p.runId !== parent.id;
  await runner.advanceRun(admin(db), parent.id, { budgetMs: 120_000, source: "mcp" });
  const kids = db.tables.workflow_runs.filter((r) => r.parent_run_id === parent.id);
  check("a child whose wake fails is advanced inline as in tick mode (the net)", kids.every((k) => k.status === "done") && started.length === 4, { kids: kids.map((k) => k.status), started });
}
reset();
workerEnv(TRIGGER);
{
  const db = new FakeDb();
  const run = await mkRun(db, DEF_CHAIN);
  await runner.pokeRun(admin(db), run.id, T0);
  check("pokeRun wakes the run's task", calls.length === 1 && calls[0].payload.runId === run.id && calls[0].payload.userId === UID, calls);
}
reset();
workerEnv(TRIGGER);
{
  // the tick in trigger mode: the net only
  const db = new FakeDb();
  const due = await mkRun(db, DEF_CHAIN);
  const stuck = await mkRun(db, DEF_CHAIN);
  const stuckFail = await mkRun(db, DEF_CHAIN);
  runRow(db, due.id).next_wake_at = iso(T0 - 60_000);
  runRow(db, stuck.id).next_wake_at = iso(T0 - 20 * 60_000);
  runRow(db, stuckFail.id).next_wake_at = iso(T0 - 15 * 60_000);
  failTrigger = (p) => p.runId === stuckFail.id;
  const copies: number[] = [];
  const copyJobs = async (_a: SupabaseClient, o: { budgetMs: number }) => void copies.push(o.budgetMs);
  const out = await advanceDueRuns(admin(db), { budgetMs: 290_000, source: "tick", deps: { copyJobs } });
  check("the sweep runs the trending copy jobs' net once, bounded (60 s of 290)", eq(copies, [60_000]), copies);
  await advanceDueRuns(admin(db), { budgetMs: 20_000, userId: UID, source: "ui", deps: { copyJobs } });
  await advanceDueRuns(admin(db), { budgetMs: 10_000, runId: due.id, source: "ui", deps: { copyJobs } });
  check("… not on a user's nudge or one run's", copies.length === 1, copies);
  check("a due run that is not stuck is left to its task (no wake, no advance)", !calls.some((c) => c.payload.runId === due.id) && runRow(db, due.id).status === "queued", runRow(db, due.id).status);
  check("a stuck run is woken — and NOT advanced here", calls.some((c) => c.payload.runId === stuck.id) && runRow(db, stuck.id).status === "queued" && !started.includes(`echo:${stuck.id}`), runRow(db, stuck.id).status);
  check("a stuck run whose wake fails is advanced inline (the net)", runRow(db, stuckFail.id).status === "done" && out.started === 2 && out.runs === 2, { out, status: runRow(db, stuckFail.id).status });
}
reset();
workerEnv({});
{
  // tick mode: the same calls behave as before E5
  const db = new FakeDb();
  const run = await mkRun(db, DEF_PAID);
  check("tick mode: createRun stamps nothing", runRow(db, run.id).params.worker === undefined && runView(runner.normRun(runRow(db, run.id)), [], undefined).worker === "tick");
  const parent = await mkRun(db, DEF_CHAIN, { items: [{ text: "1" }, { text: "2" }], concurrency: 2 });
  await runner.advanceRun(admin(db), parent.id, { budgetMs: 120_000, source: "mcp" });
  check("tick mode: a batch parent advances its children inline, no trigger call", db.tables.workflow_runs.filter((r) => r.parent_run_id === parent.id).every((k) => k.status === "done") && calls.length === 0);
  runRow(db, run.id).next_wake_at = iso(T0 - 60_000);
  const copies: number[] = [];
  await advanceDueRuns(admin(db), { budgetMs: 200_000, source: "tick", deps: { copyJobs: async (_a, o) => void copies.push(o.budgetMs) } });
  check("tick mode: the copy jobs' net too (a quarter of a smaller budget)", eq(copies, [50_000]), copies);
  check("tick mode: the tick advances a due run itself (its paid step started)", started.includes(`paid:${run.id}`) && calls.length === 0, started);
  const gen = db.tables.generations.find((g) => g.params?.workflow?.runId === run.id)!;
  gen.status = "completed";
  await onGenerationSettled(admin(db), { id: gen.id, user_id: UID, status: "completed", params: gen.params, image_urls: null, error: null }, { budgetMs: 110_000, source: "wan:webhook" });
  check("tick mode: the settle hook advances inline as before (the run done)", runRow(db, run.id).status === "done" && calls.length === 0, runRow(db, run.id).status);
}
worker.setWorkerDeps(null);
runner.setRunnerDefaults(null);

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) {
  for (const f of fails) console.log(`  FAIL ${f}`);
  process.exit(1);
}
