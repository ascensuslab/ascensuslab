// Workflows runner golden — docs/WORKFLOWS.md §4 EC: the sections §D–G of `workflows:golden` (2026-10-07). Its own
// file for now (slice EB's scripts/workflows-golden.mts was not there when this was written) — Fable merges it after
// EB's §C. Offline, free, NO network (every fetch fails the test), no real database (an in-memory fake that runs the
// conditional updates the runner writes: .eq/.in/.is/.lt/.lte/.or/.contains, JSON paths, projections, upserts), no
// money (FAKE nodes, kinds t.*). REAL: the runner, the settle hook, the tick, cancel / continue, EB's pure core (ids,
// graph, resolve) and store.createRun, and in §G the two settle functions (their failed / completed paths, which
// reach no provider). The definitions: scripts/fixtures/workflows/runner/definitions.json.
//   D  the runner: a 3-step chain, a map fan-out + join (instant; paid with concurrency 2; an empty list), `when`,
//      `onError: skip`, a failure (the rest cancelled), a required field left empty, a retry and its backoff,
//      transient-only vs any, `refused` never retried, a throw's words scrubbed, a paid node that made its row never
//      retried, the 45 s paid rule (and the run's place in the queue), ≤ 8 PAID starts per advance (instant ones free),
//      the run's note on every row
//   E  double calls: two advances at once → one lease; a double start → one row (the 409 re-entry; a lease lost
//      mid-start); lease expiry; a claim lost to another caller
//   F  a batch of 5 with concurrency 2 (never more than 2 items in flight), a queued item nudged → its parent; cancel
//      (the words; a paid step left to settle; nothing sent; a batch; twice; not yours); stop_after + continue (a run,
//      a batch)
//   G  the settle hook (a row completes → onSettle → the next step; a replay; an unrelated row; a stale attempt), a
//      carousel's 3 slides (onSettle only after the third), a row settled before its link, the REAL wanSettle /
//      swapSettle calling the hook (the webhook, the poll's 0 budget), check-after-unlock; the tick (due runs oldest
//      first; leased / not due / another user's left alone; the budget share and the head's 50 s; expired claims:
//      server stopped, a retry, a paid step past its timeout; (a) the run's in-flight rows settled; (d) a missed hook;
//      `runId`; no time → nothing)
//   H  RB2 (2026-10-07 night): `retry: { on: "declined" }` — a paid step whose row the provider's content filter declined
//      is sent again ONCE (its own new row; the made-row rule waived for that alone), declined twice → failed, a
//      declined failure under on transient / any is not retried, another failure under on declined is not, a decline at
//      the submit is; and the paid gate's gap: while a paid step runs the run wakes within 60 s (its claim stays the
//      node's timeout), so the tick polls a row whose webhook never came and settles it
//   npx tsx scripts/workflows-runner-golden.mts        exit 0 = all passed; otherwise the failures, exit 1
import { readFileSync } from "node:fs";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { NodeDef, NodeRegistry, NodeStartResult, SettledRow, WorkflowDefinition } from "@/lib/workflows/types";

// no network: whatever reaches fetch fails the test
globalThis.fetch = (async (input: RequestInfo | URL) => {
  throw new Error(`unstubbed fetch: ${String(input)}`);
}) as typeof fetch;
delete process.env.CLOUDFLARE_R2_PUBLIC_URL; // own storage = https://storage.realstagram.ai

const runner = await import("@/lib/workflows/runner");
const { onGenerationSettled } = await import("@/lib/workflows/settleHook");
const { advanceDueRuns } = await import("@/lib/workflows/tick");
const { cancelRun, continueRun } = await import("@/lib/workflows/cancel");
const { createRun } = await import("@/lib/workflows/store");
const ids = await import("@/lib/workflows/ids");
const { WORKFLOW_LIMITS, WORKFLOW_WORDS } = await import("@/lib/workflows/types");
const { settleWanGeneration } = await import("@/lib/wanSettle");
const { settleSwapGeneration } = await import("@/lib/swapSettle");
const { isDeclinedReason } = await import("@/lib/carousel/types");
/** the provider's content-filter words (carousel/types.ts isDeclinedReason matches them) */
const DECLINED = "Content violates platform security policy and has been blocked";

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

// ── the fake database ───────────────────────────────────────────────────────────────────────────────────────
type Hook = (q: { table: string; op: string; payload: Any; eqs: [string, unknown][] }) => void;

/** a column, or a JSON path ("params->workflow->>runId"), of a row (missing = null; a last `->>` reads TEXT — a number
 *  1 is "1" — as Postgres does) */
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
/** a select's columns: "*", "a, b", "alias:params->x->y" */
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
/** one condition of an .or() string ("lease_until.is.null", "lease_until.lt.2026-…") */
function cond(expr: string): (r: Row) => boolean {
  const i = expr.indexOf(".");
  const j = expr.indexOf(".", i + 1);
  const col = expr.slice(0, i);
  const op = expr.slice(i + 1, j);
  const raw = expr.slice(j + 1);
  const val = raw.length > 1 && raw.startsWith('"') && raw.endsWith('"') ? raw.slice(1, -1) : raw; // PostgREST's quoting
  switch (op) {
    case "is":
      return (r) => (val === "null" ? colOf(r, col) === null : String(colOf(r, col)) === val);
    case "eq":
      return (r) => String(colOf(r, col)) === val;
    case "lt":
      return (r) => colOf(r, col) !== null && colOf(r, col) < val;
    case "lte":
      return (r) => colOf(r, col) !== null && colOf(r, col) <= val;
    case "gt":
      return (r) => colOf(r, col) !== null && colOf(r, col) > val;
    default:
      throw new Error(`fake db: or() operator ${op}`);
  }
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
  writes: { table: string; op: string; patch?: Any; matched: number }[] = [];
  /** every .or() string as sent (the wire PostgREST parses) */
  ors: string[] = [];
  before: Hook | null = null;
  after: Hook | null = null;
  from(table: string) {
    return new FakeQuery(this, table);
  }
}
class FakeQuery implements PromiseLike<{ data: Any; error: Any }> {
  private op: "select" | "insert" | "upsert" | "update" | "delete" = "select";
  private cols: string | null = "*";
  private returning = false;
  private filters: ((r: Row) => boolean)[] = [];
  private eqs: [string, unknown][] = [];
  private payload: Any = null;
  private want: "many" | "single" | "maybe" = "many";
  private ords: { col: string; asc: boolean }[] = [];
  private skip = 0;
  private lim = Infinity;
  constructor(private db: FakeDb, private table: string) {}
  select(cols = "*") {
    if (this.op !== "select") this.returning = true;
    this.cols = cols;
    return this;
  }
  eq(c: string, v: unknown) { this.eqs.push([c, v]); this.filters.push((r) => colOf(r, c) === v); return this; }
  neq(c: string, v: unknown) { this.filters.push((r) => colOf(r, c) !== v); return this; }
  in(c: string, vs: unknown[]) { this.filters.push((r) => vs.includes(colOf(r, c))); return this; }
  is(c: string, v: unknown) { this.filters.push((r) => colOf(r, c) === v); return this; }
  lt(c: string, v: Any) { this.filters.push((r) => colOf(r, c) !== null && colOf(r, c) < v); return this; }
  lte(c: string, v: Any) { this.filters.push((r) => colOf(r, c) !== null && colOf(r, c) <= v); return this; }
  gt(c: string, v: Any) { this.filters.push((r) => colOf(r, c) !== null && colOf(r, c) > v); return this; }
  gte(c: string, v: Any) { this.filters.push((r) => colOf(r, c) !== null && colOf(r, c) >= v); return this; }
  not(c: string, op: string, v: unknown) {
    if (op !== "is" || v !== null) throw new Error("fake db: not() only takes is null");
    this.filters.push((r) => colOf(r, c) !== null);
    return this;
  }
  contains(c: string, vs: unknown[]) {
    this.filters.push((r) => Array.isArray(colOf(r, c)) && vs.every((v) => (colOf(r, c) as unknown[]).includes(v)));
    return this;
  }
  or(expr: string) { this.db.ors.push(expr); const cs = expr.split(",").map(cond); this.filters.push((r) => cs.some((f) => f(r))); return this; }
  order(col: string, o?: { ascending?: boolean }) { this.ords.push({ col, asc: o?.ascending !== false }); return this; }
  limit(n: number) { this.lim = n; return this; }
  range(a: number, b: number) { this.skip = a; this.lim = b - a + 1; return this; }
  single() { this.want = "single"; return this; }
  maybeSingle() { this.want = "maybe"; return this; }
  insert(rows: Any) { this.op = "insert"; this.payload = rows; return this; }
  upsert(rows: Any, o?: { onConflict?: string; ignoreDuplicates?: boolean }) {
    if (!o?.ignoreDuplicates) throw new Error("fake db: only upsert … ignoreDuplicates");
    this.op = "upsert";
    this.payload = rows;
    return this;
  }
  update(patch: Any) { this.op = "update"; this.payload = patch; return this; }
  delete() { this.op = "delete"; return this; }
  then<A = { data: Any; error: Any }, B = never>(
    ok?: ((v: { data: Any; error: Any }) => A | PromiseLike<A>) | null,
    no?: ((e: unknown) => B | PromiseLike<B>) | null,
  ): PromiseLike<A | B> {
    return new Promise<{ data: Any; error: Any }>((res) => setImmediate(() => res(this.run()))).then(ok, no);
  }
  private shape(rows: Row[]) {
    const out = rows.map((r) => project(r, this.cols));
    if (this.want === "many") return { data: out, error: null };
    if (this.want === "single" && out.length !== 1) return { data: null, error: { message: `${out.length} rows` } };
    return { data: out[0] ?? null, error: null };
  }
  private run(): { data: Any; error: Any } {
    const t = (this.db.tables[this.table] ??= []);
    const q = { table: this.table, op: this.op, payload: this.payload, eqs: this.eqs };
    this.db.before?.(q);
    if (this.op === "insert" || this.op === "upsert") {
      const list: Row[] = (Array.isArray(this.payload) ? this.payload : [this.payload]).map((r: Row) => ({ ...clone(DEFAULTS[this.table] ?? {}), ...clone(r) }));
      if (this.op === "insert" && list.some((r) => t.some((x) => x.id === r.id))) {
        return { data: null, error: { code: "23505", message: "duplicate key value violates unique constraint" } };
      }
      const fresh = list.filter((r) => !t.some((x) => x.id === r.id));
      t.push(...fresh);
      this.db.writes.push({ table: this.table, op: this.op, matched: fresh.length });
      this.db.after?.(q);
      return this.returning ? this.shape(fresh) : { data: null, error: null };
    }
    const hit = t.filter((r) => this.filters.every((f) => f(r)));
    if (this.op === "update") {
      for (const r of hit) Object.assign(r, clone(this.payload));
      this.db.writes.push({ table: this.table, op: "update", patch: this.payload, matched: hit.length });
      this.db.after?.(q);
      return this.returning ? this.shape(hit) : { data: null, error: null };
    }
    if (this.op === "delete") {
      this.db.tables[this.table] = t.filter((r) => !hit.includes(r));
      return { data: null, error: null };
    }
    let rows = [...hit];
    for (const o of [...this.ords].reverse()) {
      rows.sort((a, b) => {
        const x = colOf(a, o.col) ?? "";
        const y = colOf(b, o.col) ?? "";
        return (x < y ? -1 : x > y ? 1 : 0) * (o.asc ? 1 : -1);
      });
    }
    rows = rows.slice(this.skip, this.skip + this.lim);
    return this.shape(rows);
  }
}
const admin = (db: FakeDb) => db as unknown as SupabaseClient;
const until = async (f: () => boolean, n = 2000) => {
  for (let i = 0; i < n && !f(); i++) await new Promise((r) => setImmediate(r));
  return f();
};

// ── the clock, the ids, the definitions ───────────────────────────────────────────────────────────────────────
const T0 = Date.parse("2026-10-07T10:00:00.000Z");
const clock = { t: T0 };
const iso = (ms: number) => new Date(ms).toISOString();
const UID = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const OWN = "https://storage.realstagram.ai/generations/golden";
const VIA = { token: "33333333-3333-4333-8333-333333333333", tokenName: "golden agent", at: "2026-10-07T09:59:00.000Z" };
const DEFS = JSON.parse(readFileSync(new URL("./fixtures/workflows/runner/definitions.json", import.meta.url), "utf8")) as Record<string, WorkflowDefinition>;

// ── the fake nodes (t.*) ─────────────────────────────────────────────────────────────────────────────────────
const calls: { kind: string; key: string; stepId: string; attempt: number; inputs: Obj; ctx: Obj }[] = [];
/** OF1: every start's ctx.ownerIds (kept apart from `calls` — its ctx pins stay as they were) */
const ownerSeen: { key: string; ownerIds: unknown }[] = [];
const settles: { kind: string; ids: string[] }[] = [];
const flakyLeft = new Map<string, number>();
const newGate = () => {
  let open = () => {};
  const promise = new Promise<void>((r) => (open = r));
  return { promise, open };
};
let gate = newGate();
const field = (name: string, kind: Any = "text", required = true) => ({ name, label: name, description: "", kind, required });
function mk(kind: string, over: Partial<NodeDef> & Pick<NodeDef, "start">): NodeDef {
  return {
    kind, title: kind, paid: false, timeoutS: 120, maxTimeoutS: 3600, retryable: true, inputs: [], outputs: [],
    estimate: () => ({ usd: 0, estimated: false, text: "free", paidBy: "none" }), ...over,
  };
}
function seen(kind: string, ctx: Any, inputs: Obj): void {
  ownerSeen.push({ key: ctx.stepKey, ownerIds: clone(ctx.ownerIds) });
  calls.push({
    kind, key: ctx.stepKey, stepId: ctx.stepId, attempt: ctx.attempt, inputs: clone(inputs),
    ctx: { extraParams: clone(ctx.extraParams), itemIndex: ctx.itemIndex, characterId: ctx.characterId, deadlineMs: ctx.deadlineMs, gen0: ctx.generationId() },
  });
}
/** what a core inserts for a paid step: the deterministic id, the stamp + via in params (spend: atlasUsd 0.5) */
async function insertRow(ctx: Any, i: number, extra: Row = {}): Promise<{ id: string; error: Any }> {
  const id = ctx.generationId(i);
  const { error } = await ctx.admin.from("generations").insert({
    id, user_id: ctx.userId, status: "processing", mode: "video", provider_job_id: `atlas:p-${id.slice(0, 8)}`,
    r2_prefix: `generations/${ctx.userId}/${id}`, created_at: iso(clock.t),
    params: { ...ctx.extraParams, wan: true, atlasUsd: 0.5, creditCost: 0 }, ...extra,
  });
  return { id, error };
}
const videoSettle = (kind: string) => (rows: SettledRow[]) => {
  settles.push({ kind, ids: rows.map((r) => r.id) });
  const r = rows[0];
  return r.status === "completed" ? { ok: true as const, outputs: { video: r.image_urls?.[0] ?? null } } : { ok: false as const, error: r.error ?? "The job failed." };
};
const paidStart = (kind: string) => async (ctx: Any, inputs: Obj): Promise<NodeStartResult> => {
  seen(kind, ctx, inputs);
  if (kind === "t.gated") await gate.promise;
  const { id, error } = await insertRow(ctx, 0);
  if (error?.code === "23505") return { ok: false, status: 409, error: "This job was already sent." };
  if (error) return { ok: false, status: 500, error: "The job could not be saved." };
  return { ok: true, generationId: id };
};
const NODES: NodeDef[] = [
  mk("t.echo", {
    inputs: [field("text")], outputs: [{ key: "text", type: "text" }],
    start: async (ctx, inp) => (seen("t.echo", ctx, inp), { ok: true, outputs: { text: `${inp.text}+` }, usd: 0.002 }),
  }),
  mk("t.opt", {
    inputs: [field("text", "text", false)], outputs: [{ key: "text", type: "text" }],
    start: async (ctx, inp) => (seen("t.opt", ctx, inp), { ok: true, outputs: { text: inp.text == null ? "(none)" : `${inp.text}?` } }),
  }),
  mk("t.list", {
    inputs: [field("n", "integer")], outputs: [{ key: "items", type: "json" }],
    start: async (ctx, inp) => (seen("t.list", ctx, inp), { ok: true, outputs: { items: Array.from({ length: Number(inp.n) }, (_, i) => `x${i}`) } }),
  }),
  mk("t.join", {
    inputs: [field("texts", "json")], outputs: [{ key: "text", type: "text" }],
    start: async (ctx, inp) => (seen("t.join", ctx, inp), { ok: true, outputs: { text: (inp.texts as string[]).join(",") } }),
  }),
  mk("t.flaky", {
    inputs: [field("fails", "integer")], outputs: [{ key: "text", type: "text" }],
    start: async (ctx, inp) => {
      seen("t.flaky", ctx, inp);
      const left = flakyLeft.get(ctx.stepId) ?? Number(inp.fails);
      if (left > 0) {
        flakyLeft.set(ctx.stepId, left - 1);
        return { ok: false, status: 502, error: "The model is busy — try again.", transient: true };
      }
      return { ok: true, outputs: { text: `ok after ${ctx.attempt}` } };
    },
  }),
  mk("t.fail", { outputs: [{ key: "text", type: "text" }], start: async (ctx, inp) => (seen("t.fail", ctx, inp), { ok: false, status: 400, error: "The prompt is too long for this model." }) }),
  mk("t.refuse", { start: async (ctx, inp) => (seen("t.refuse", ctx, inp), { ok: false, status: 400, error: "The model declined this request.", refused: true }) }),
  mk("t.boom", {
    start: async (ctx, inp) => {
      seen("t.boom", ctx, inp);
      throw new Error("Atlas Cloud answered 500; RunPod too");
    },
  }),
  mk("t.paid", { paid: true, timeoutS: 3600, retryable: false, inputs: [field("text", "text", false)], outputs: [{ key: "video", type: "video" }], start: paidStart("t.paid"), onSettle: videoSettle("t.paid") }),
  mk("t.gated", { paid: true, timeoutS: 3600, retryable: false, outputs: [{ key: "video", type: "video" }], start: paidStart("t.gated"), onSettle: videoSettle("t.gated") }),
  // RB2: a paid node whose rows the provider's content filter may decline (the model node's rule: isDeclinedReason)
  mk("t.decl", {
    paid: true, timeoutS: 3600, retryable: true, inputs: [field("text", "text", false)], outputs: [{ key: "video", type: "video" }], start: paidStart("t.decl"),
    onSettle: (rows) => {
      settles.push({ kind: "t.decl", ids: rows.map((r) => r.id) });
      const r = rows[0];
      if (r.status === "completed") return { ok: true, outputs: { video: r.image_urls?.[0] ?? null } };
      return isDeclinedReason(r.error) ? { ok: false, error: r.error ?? "", declined: true } : { ok: false, error: r.error ?? "The job failed." };
    },
  }),
  // RB2: declined at the submit (its row made and failed with the filter's words) on the first attempt, sent on the second
  mk("t.declstart", {
    paid: true, timeoutS: 3600, retryable: true, outputs: [{ key: "video", type: "video" }],
    start: async (ctx, inp) => {
      seen("t.declstart", ctx, inp);
      if (ctx.attempt === 1) {
        await insertRow(ctx, 0, { status: "failed", error: DECLINED });
        return { ok: false, status: 502, error: DECLINED, declined: true };
      }
      const { id } = await insertRow(ctx, 0);
      return { ok: true, generationId: id };
    },
    onSettle: videoSettle("t.declstart"),
  }),
  mk("t.paidfail", {
    paid: true, timeoutS: 3600, retryable: true,
    start: async (ctx, inp) => {
      seen("t.paidfail", ctx, inp);
      await insertRow(ctx, 0, { status: "failed", error: "The key was refused." });
      return { ok: false, status: 502, error: "The key was refused — check it on the Keys page.", transient: true };
    },
  }),
  mk("t.fastpaid", {
    paid: true, timeoutS: 3600, retryable: false, outputs: [{ key: "video", type: "video" }],
    start: async (ctx, inp) => {
      seen("t.fastpaid", ctx, inp);
      const { id } = await insertRow(ctx, 0, { status: "completed", image_urls: [`${OWN}/fast.mp4`], completed_at: iso(clock.t) });
      return { ok: true, generationId: id };
    },
    onSettle: videoSettle("t.fastpaid"),
  }),
  mk("t.swap", {
    paid: true, timeoutS: 3600, retryable: false, outputs: [{ key: "graded", type: "image" }],
    start: async (ctx, inp) => {
      seen("t.swap", ctx, inp);
      const id = ctx.generationId();
      await ctx.admin.from("generations").insert({
        id, user_id: ctx.userId, status: "processing", mode: "swap", provider_job_id: "ep-swap:job-1", r2_prefix: `generations/${ctx.userId}/swaps/${id}`,
        created_at: iso(clock.t), params: { ...ctx.extraParams, swap: { batch: 1, steps: 80 }, creditCost: 0 },
      });
      return { ok: true, generationId: id };
    },
    onSettle: (rows) => {
      settles.push({ kind: "t.swap", ids: rows.map((r) => r.id) });
      const r = rows[0];
      return r.status === "completed" ? { ok: true, outputs: { graded: r.image_urls?.[0] ?? null } } : { ok: false, error: r.error ?? "The swap failed." };
    },
  }),
  mk("t.carousel", {
    paid: true, timeoutS: 3600, retryable: false, outputs: [{ key: "slides", type: "images" }],
    start: async (ctx, inp) => {
      seen("t.carousel", ctx, inp);
      const got: string[] = [];
      for (let i = 0; i < 3; i++) {
        const r = await insertRow(ctx, i, { mode: "carousel" });
        if (r.error?.code === "23505") return { ok: false, status: 409, error: "This carousel was already sent." };
        got.push(r.id);
      }
      return { ok: true, generationIds: got };
    },
    onSettle: (rows) => {
      settles.push({ kind: "t.carousel", ids: rows.map((r) => r.id) });
      if (rows.some((r) => r.status !== "completed" && r.status !== "failed")) return { pending: true };
      return { ok: true, outputs: { slides: rows.filter((r) => r.status === "completed").map((r) => r.image_urls?.[0] ?? null), failed: rows.filter((r) => r.status === "failed").length } };
    },
  }),
  // a double start of a carousel whose slides exist under any ids: always the core's 409 — the runner finds them by stamp
  mk("t.carousel409", {
    paid: true, timeoutS: 3600, retryable: false, outputs: [{ key: "slides", type: "images" }],
    start: async (ctx, inp) => (seen("t.carousel409", ctx, inp), { ok: false, status: 409, error: "This carousel was already sent." }),
    onSettle: (rows) => {
      settles.push({ kind: "t.carousel409", ids: rows.map((r) => r.id) });
      return { ok: true, outputs: { slides: rows.map((r) => r.image_urls?.[0] ?? null) } };
    },
  }),
  // core.upscale's link: the same source already upscaling (maybe the bar's row, no stamp) → the step follows that row
  mk("t.follow", {
    paid: true, timeoutS: 3600, retryable: false, inputs: [field("rowId")], outputs: [{ key: "video", type: "video" }],
    start: async (ctx, inp) => (seen("t.follow", ctx, inp), { ok: true, generationId: String(inp.rowId) }),
    onSettle: videoSettle("t.follow"),
  }),
  // a slow instant node that says how long it needs: `secs` × 1000 when given (a function of the RESOLVED inputs), else
  // 60 s; a nonsense answer → the default rule
  mk("t.slowread", {
    inputs: [field("secs", "number", false)], outputs: [{ key: "text", type: "text" }],
    minStartLeftMs: (inp) => (inp.secs === -1 ? Number.NaN : typeof inp.secs === "number" ? inp.secs * 1000 : 60_000),
    start: async (ctx, inp) => (seen("t.slowread", ctx, inp), { ok: true, outputs: { text: "read" } }),
  }),
  // a model-like paid node that takes a `note` (startModelRun's: params.run.note) beside the extraParams it spreads
  mk("t.model", {
    paid: true, timeoutS: 3600, retryable: false, outputs: [{ key: "video", type: "video" }],
    inputs: [field("prompt"), field("note", "textarea", false)],
    start: async (ctx, inp) => {
      seen("t.model", ctx, inp);
      const { id } = await insertRow(ctx, 0, { mode: "model", params: { ...ctx.extraParams, run: { note: typeof inp.note === "string" ? inp.note : null }, atlasUsd: 0.1 } });
      return { ok: true, generationId: id };
    },
    onSettle: videoSettle("t.model"),
  }),
  // an LLM call (kind `llm`): instant, but slow — the runner gives it WORKFLOW_LIMITS.instantStartMinLeftMs
  mk("llm", {
    inputs: [field("prompt")], outputs: [{ key: "text", type: "text" }],
    start: async (ctx, inp) => (seen("llm", ctx, inp), { ok: true, outputs: { text: `read: ${inp.prompt}` }, usd: 0.01 }),
  }),
];
const REGISTRY: NodeRegistry = Object.fromEntries(NODES.map((n) => [n.kind, n]));
let leaseN = 0;
runner.setRunnerDefaults({ registry: REGISTRY, now: () => clock.t, token: () => `lease-${++leaseN}` });

// ── helpers ──────────────────────────────────────────────────────────────────────────────────────────────────
async function mkRun(
  db: FakeDb,
  def: string,
  o: { inputs?: Obj; items?: Obj[]; concurrency?: number; stopAfter?: string; via?: boolean; userId?: string; characterId?: string; note?: string } = {},
): Promise<string> {
  const d = DEFS[def];
  if (!d) throw new Error(`no fixture definition ${def}`);
  const run = await createRun(admin(db), {
    userId: o.userId ?? UID,
    workflow: { id: null, slug: `golden-${def.toLowerCase()}`, name: d.name, version: 1, definition: d },
    inputs: o.inputs ?? {},
    items: o.items ?? null,
    concurrency: o.concurrency ?? null,
    characterId: o.characterId ?? null,
    params: { source: "golden", ...(o.via ? { via: VIA } : {}), ...(o.note !== undefined ? { note: o.note } : {}) },
    stopAfter: o.stopAfter ?? null,
    estimate: { usd: 0, llmUsd: 0, paidUsd: 0, estimated: false, items: Math.max(1, o.items?.length ?? 0), steps: [], text: "" },
    now: () => clock.t,
  });
  return run.id;
}
const runOf = (db: FakeDb, id: string) => db.tables.workflow_runs.find((r) => r.id === id)!;
const stepsOf = (db: FakeDb, id: string) => db.tables.workflow_steps.filter((s) => s.run_id === id);
const stepOf = (db: FakeDb, id: string, key: string, mapIndex: number | null = null) =>
  stepsOf(db, id).find((s) => s.key === key && (s.map_index ?? null) === mapIndex)!;
const gensOf = (db: FakeDb, runId: string) => db.tables.generations.filter((g) => g.params?.workflow?.runId === runId);
const kidsOf = (db: FakeDb, pid: string) => db.tables.workflow_runs.filter((r) => r.parent_run_id === pid).sort((a, b) => a.item_index - b.item_index);
const adv = (db: FakeDb, id: string, budgetMs = 60_000, source: "mcp" | "tick" | "ui" = "mcp") => runner.advanceRun(admin(db), id, { budgetMs, source });
const kinds = (k: string) => calls.filter((c) => c.kind === k).length;
const wfWrites = (db: FakeDb) => db.writes.filter((w) => w.table.startsWith("workflow_")).length;
const reset = () => {
  ownerSeen.length = 0;
  calls.length = 0;
  settles.length = 0;
  flakyLeft.clear();
  clock.t = T0;
  gate = newGate();
};
/** what a settle writes on a row (completed with a URL, or failed with words), then the hook as the settle files call it */
async function settleRow(db: FakeDb, rowId: string, o: { url: string } | { error: string }, budgetMs = 60_000): Promise<void> {
  const g = db.tables.generations.find((r) => r.id === rowId)!;
  if ("url" in o) Object.assign(g, { status: "completed", image_urls: [o.url], completed_at: iso(clock.t), error: null });
  else Object.assign(g, { status: "failed", error: o.error, completed_at: iso(clock.t) });
  await onGenerationSettled(admin(db), clone(g) as Any, { budgetMs, source: "golden" });
}

// ══ §D — the runner ══════════════════════════════════════════════════════════════════════════════════════════
section = "§D";
{
  // a 3-step chain: one advance, three starts, the declared outputs, the stamp, via on every step
  reset();
  const db = new FakeDb();
  const id = await mkRun(db, "chain", { inputs: { text: "hi" }, via: true, characterId: "44444444-4444-4444-8444-444444444444" });
  const r = await adv(db, id);
  const run = runOf(db, id);
  const steps = stepsOf(db, id);
  check("chain: leased, done in one advance, 3 starts", r.leased && r.status === "done" && r.started === 3 && run.status === "done", r);
  check("chain: the declared output", eq(run.outputs, { out: "hi+++" }), run.outputs);
  check("chain: counts", eq(run.counts, { steps: 3, done: 3, running: 0, failed: 0, skipped: 0, pending: 0 }), run.counts);
  check("chain: cost — llmUsd = Σ step usd, paidUsd 0, the estimate kept", run.cost.llmUsd === 0.006 && run.cost.paidUsd === 0 && run.cost.estimatedUsd === 0, run.cost);
  check("chain: step rows by deterministic id", steps.length === 3 && steps.every((s) => s.id === ids.stepId(id, s.key) && s.map_index === null));
  check("chain: what each step ran with (references resolved at the claim)", eq(steps.map((s) => s.inputs), [{ text: "hi" }, { text: "hi+" }, { text: "hi++" }]), steps.map((s) => s.inputs));
  check("chain: every step done at attempt 1 with its usd and the token (the guard's second sum)",
    steps.every((s) => s.status === "done" && s.attempt === 1 && s.usd === 0.002 && s.via_token === VIA.token && s.claimed_until === null && s.finished_at));
  check("chain: the lease released, no wake, started_at + finished_at",
    run.lease_token === null && run.lease_until === null && run.lease_by === null && run.next_wake_at === null && !!run.started_at && !!run.finished_at, run);
  const a = calls[0];
  check("chain: NodeCtx — the stamp + via in extraParams, the character, the deterministic generation id",
    eq(a.ctx.extraParams, { via: VIA, workflow: { runId: id, stepId: ids.stepId(id, "a"), key: "a", attempt: 1 } }) &&
    a.ctx.characterId === "44444444-4444-4444-8444-444444444444" && a.ctx.gen0 === ids.generationIdFor(ids.stepId(id, "a"), 1, 0) &&
    a.ctx.deadlineMs === T0 + 60_000 - 1_500, a.ctx);
  const again = await adv(db, id);
  check("chain: a finished run is not leased again", !again.leased && again.status === "done" && calls.length === 3, again);
}
{
  // OF1 (2026-11-05 — storageOwners.ts): NodeCtx.ownerIds = the run's ACCOUNT's owner-id set, read at most ONCE per advance call
  // (before the first claim — never per step, never at a settle)
  const ownerReads = (db: FakeDb) => {
    const seenReads: [string, unknown][][] = [];
    db.before = (q) => {
      if (q.table === "account_file_owners") seenReads.push(clone(q.eqs));
    };
    return seenReads;
  };
  reset();
  let db = new FakeDb();
  let reads = ownerReads(db);
  let id = await mkRun(db, "chain", { inputs: { text: "hi" } });
  await adv(db, id);
  check("OF1 chain, no allowlist rows: every step's ctx.ownerIds = [the account]; ONE read of account_file_owners for the 3 starts, by account_id",
    ownerSeen.length === 3 && ownerSeen.every((o) => eq(o.ownerIds, [UID])) && reads.length === 1 && eq(reads[0], [["account_id", UID]]), { ownerSeen, reads });
  reset();
  db = new FakeDb();
  db.tables.account_file_owners = [{ account_id: UID, owner_id: OTHER, note: "moved in" }, { account_id: OTHER, owner_id: VIA.token, note: "another account's" }];
  reads = ownerReads(db);
  id = await mkRun(db, "map");
  await adv(db, id);
  check("OF1 a map run with an allowlist row: every start — the children too — sees [the account, the former owner]; still ONE read per advance",
    ownerSeen.length >= 4 && ownerSeen.every((o) => eq(o.ownerIds, [UID, OTHER])) && reads.length === 1, { ownerSeen, reads });
  // a deps override (as `now` / `token`) reaches the nodes
  reset();
  db = new FakeDb();
  id = await mkRun(db, "chain", { inputs: { text: "hi" } });
  let asked = 0;
  await runner.advanceRun(admin(db), id, { budgetMs: 60_000, source: "mcp", deps: { ownerIds: async (_a, acc) => (asked++, [acc, OTHER]) } });
  check("OF1 RunnerDeps.ownerIds (injectable): asked once for the advance; every node sees its answer", asked === 1 && ownerSeen.length === 3 && ownerSeen.every((o) => eq(o.ownerIds, [UID, OTHER])), { asked, ownerSeen });
  // a paid step: one read at its start; its settle (the hook → settleStep → the run done) reads none
  reset();
  db = new FakeDb();
  reads = ownerReads(db);
  id = await mkRun(db, "paidOne");
  await adv(db, id);
  const atStart = reads.length;
  const row = gensOf(db, id)[0];
  await settleRow(db, row.id, { url: `${OWN}/x.mp4` });
  check("OF1 a paid step: ONE read at its start, NONE at its settle (no node checks files there); the run done",
    atStart === 1 && reads.length === 1 && runOf(db, id).status === "done", { atStart, reads: reads.length, status: runOf(db, id).status });
  // the set unread → the step waits at its attempt (nothing claimed, nothing started), the run is due again in 30 s — never failed
  reset();
  db = new FakeDb();
  id = await mkRun(db, "chain", { inputs: { text: "hi" } });
  const { OwnerIdsUnread } = await import("@/lib/storageOwners");
  const errs = console.error;
  const logged: string[] = [];
  console.error = (...a: unknown[]) => void logged.push(a.map(String).join(" "));
  const down = await runner.advanceRun(admin(db), id, { budgetMs: 60_000, source: "mcp", deps: { ownerIds: async () => { throw new OwnerIdsUnread("timeout"); } } });
  console.error = errs;
  const runDown = runOf(db, id);
  const stepsDown = stepsOf(db, id);
  check("OF1 the owner ids unread → nothing started, every step pending at attempt 0, the run running (not failed), due again in 30 s, the lease released; one 'storageOwners:' line",
    down.leased && down.started === 0 && calls.length === 0 && runDown.status === "running" && runDown.error === null && runDown.next_wake_at === iso(T0 + 30_000) &&
      runDown.lease_token === null && stepsDown.every((s) => s.status === "pending" && s.attempt === 0) && logged.length === 1 && logged[0].startsWith("storageOwners:"),
    { down, run: { status: runDown.status, error: runDown.error, wake: runDown.next_wake_at }, steps: stepsDown.map((s) => [s.key, s.status, s.attempt]), logged });
  clock.t = T0 + 30_000;
  const back = await adv(db, id);
  check("OF1 … and the next advance (the read answers) runs it to the end", back.status === "done" && runOf(db, id).status === "done" && calls.length === 3, back);
  clock.t = T0;
}
{
  // a map fan-out (concurrency 2) + the join
  reset();
  const db = new FakeDb();
  const id = await mkRun(db, "map");
  const r = await adv(db, id);
  const run = runOf(db, id);
  const parent = stepOf(db, id, "each");
  const kids = [0, 1, 2].map((i) => stepOf(db, id, "each", i));
  check("map: done in one advance — list, 3 items, the join (5 starts)", r.status === "done" && r.started === 5 && run.status === "done", r);
  check("map: the parent keeps the list on inputs.items, its outputs one list per key in item order",
    eq(parent.inputs, { items: ["x0", "x1", "x2"] }) && eq(parent.outputs, { text: ["x0+", "x1+", "x2+"] }) && parent.status === "done", parent);
  check("map: one child per item — deterministic ids, $item resolved",
    kids.every((k, i) => k && k.id === ids.stepId(id, "each", i) && k.status === "done" && eq(k.inputs, { text: `x${i}` })), kids.map((k) => k?.inputs));
  check("map: the join waited for the whole step", eq(run.outputs, { out: "x0+,x1+,x2+", each: ["x0+", "x1+", "x2+"] }), run.outputs);
  check("map: counts are the definition's steps (children inside), llmUsd counts the children", run.counts.steps === 3 && run.counts.done === 3 && run.cost.llmUsd === 0.006, run);
}
{
  // a map over a PAID node, concurrency 2: two in flight, the third starts when one settles
  reset();
  const db = new FakeDb();
  const id = await mkRun(db, "mapPaid");
  let maxBusy = 0;
  db.after = () => (maxBusy = Math.max(maxBusy, stepsOf(db, id).filter((s) => s.key === "gen" && s.map_index !== null && s.status === "running").length));
  await adv(db, id, 120_000);
  const kid = (i: number) => stepOf(db, id, "gen", i);
  check("map paid: two items started (concurrency 2), the third waits", kid(0).status === "running" && kid(1).status === "running" && kid(2).status === "pending" && gensOf(db, id).length === 2);
  check("map paid: the claims are the node's timeout; the run looks again within a minute while paid items run (RB2: a webhook may never come)",
    runOf(db, id).status === "running" && kid(0).claimed_until === iso(T0 + 3600_000) && runOf(db, id).next_wake_at === iso(T0 + 60_000), runOf(db, id).next_wake_at);
  await settleRow(db, kid(0).generation_id, { url: `${OWN}/m0.mp4` }, 120_000);
  check("map paid: one settled → the third started", kid(0).status === "done" && kid(2).status === "running" && gensOf(db, id).length === 3);
  await settleRow(db, kid(1).generation_id, { url: `${OWN}/m1.mp4` }, 120_000);
  await settleRow(db, kid(2).generation_id, { url: `${OWN}/m2.mp4` }, 120_000);
  const run = runOf(db, id);
  check("map paid: never more than 2 items in flight", maxBusy === 2, maxBusy);
  check("map paid: done — the videos in item order, paidUsd = Σ the rows' spend",
    run.status === "done" && eq(run.outputs, { videos: [`${OWN}/m0.mp4`, `${OWN}/m1.mp4`, `${OWN}/m2.mp4`] }) && run.cost.paidUsd === 1.5, run);
}
{
  // a map over an empty list: done at once, every output an empty list
  reset();
  const db = new FakeDb();
  const id = await mkRun(db, "mapEmpty");
  const r = await adv(db, id);
  check("map empty: done, the outputs empty lists, no child rows",
    r.status === "done" && eq(runOf(db, id).outputs, { each: [] }) && stepsOf(db, id).length === 2 && eq(stepOf(db, id, "each").outputs, { text: [] }), runOf(db, id).outputs);
}
{
  // when: false → skipped; a skipped dep counts as passed (its outputs null)
  reset();
  const db = new FakeDb();
  const off = await mkRun(db, "when", { inputs: { go: false } });
  await adv(db, off);
  const on = await mkRun(db, "when", { inputs: { go: true } });
  await adv(db, on);
  check("when: $inputs.go false → skipped, outputs null; a literal false → skipped",
    stepOf(db, off, "a").status === "skipped" && stepOf(db, off, "a").outputs === null && stepOf(db, off, "c").status === "skipped" && stepOf(db, on, "c").status === "skipped");
  check("when: the step reading a skipped one runs with null (an optional field)", runOf(db, off).status === "done" && eq(runOf(db, off).outputs, { out: "(none)" }), runOf(db, off).outputs);
  check("when: true → it runs", runOf(db, on).status === "done" && eq(runOf(db, on).outputs, { out: "x+?" }) && stepOf(db, on, "a").status === "done");
  check("when: a skipped step is never started", calls.filter((c) => c.key === "c").length === 0 && calls.filter((c) => c.key === "a").length === 1);
}
{
  // onError: skip → skipped with its words, the run goes on; without it the run fails and the rest is cancelled
  reset();
  const db = new FakeDb();
  const skip = await mkRun(db, "skipOnError");
  await adv(db, skip);
  check("onError skip: the step skipped with the node's words, the run done",
    stepOf(db, skip, "a").status === "skipped" && stepOf(db, skip, "a").error === "The prompt is too long for this model." &&
    runOf(db, skip).status === "done" && eq(runOf(db, skip).outputs, { out: "(none)" }) && runOf(db, skip).error === null, runOf(db, skip));
  const hard = await mkRun(db, "failFast");
  const r = await adv(db, hard);
  check("a failure: the run failed with the step's words, the rest cancelled, nothing to wake for",
    r.status === "failed" && runOf(db, hard).error === 'Step "a": The prompt is too long for this model.' && stepOf(db, hard, "b").status === "cancelled" &&
    runOf(db, hard).next_wake_at === null && !!runOf(db, hard).finished_at && eq(runOf(db, hard).counts, { steps: 2, done: 0, running: 0, failed: 1, skipped: 0, pending: 0 }), runOf(db, hard));
  const miss = await mkRun(db, "missing");
  await adv(db, miss);
  check("a required field left empty: the step fails before it starts, the words name the field",
    stepOf(db, miss, "b").status === "failed" && /"text" came out empty/.test(stepOf(db, miss, "b").error) && runOf(db, miss).status === "failed" &&
    calls.filter((c) => c.kind === "t.echo").length === 0, stepOf(db, miss, "b").error);
}
{
  // a retry: transient failures back off retryBackoffMs × attempt, the step's claimed_until holds the not-before
  reset();
  const db = new FakeDb();
  const id = await mkRun(db, "retry");
  const r1 = await adv(db, id);
  const a = () => stepOf(db, id, "a");
  check("retry: attempt 1 failed → pending again, not before +15 s, the run wakes then",
    r1.status === "running" && a().status === "pending" && a().attempt === 1 && a().claimed_until === iso(T0 + 15_000) &&
    a().error === "The model is busy — try again." && runOf(db, id).next_wake_at === iso(T0 + 15_000), a());
  const r2 = await adv(db, id);
  check("retry: an advance during the backoff starts nothing", r2.started === 0 && a().attempt === 1, r2);
  clock.t = T0 + 15_000;
  await adv(db, id);
  check("retry: attempt 2 failed → not before +30 s more", a().attempt === 2 && a().claimed_until === iso(T0 + 45_000), a());
  clock.t = T0 + 45_000;
  const r4 = await adv(db, id);
  check("retry: attempt 3 succeeds — the run done", r4.status === "done" && a().status === "done" && a().attempt === 3 && eq(runOf(db, id).outputs, { out: "ok after 3" }) && kinds("t.flaky") === 3, r4);

  const only = await mkRun(db, "retryTransientOnly");
  await adv(db, only);
  check("retry on transient: a non-transient failure is not retried", stepOf(db, only, "a").status === "failed" && stepOf(db, only, "a").attempt === 1);
  const any = await mkRun(db, "retryAny");
  await adv(db, any);
  clock.t += 15_000;
  await adv(db, any);
  check("retry on any: retried `times` times, then failed", stepOf(db, any, "a").status === "failed" && stepOf(db, any, "a").attempt === 2 && runOf(db, any).status === "failed");
}
{
  // refused is never retried; a throw's words never name a transport; a paid node that made its row is never retried
  reset();
  const db = new FakeDb();
  const ref = await mkRun(db, "refuse");
  await adv(db, ref);
  check("refused: failed at attempt 1 whatever `retry` says", stepOf(db, ref, "a").status === "failed" && stepOf(db, ref, "a").attempt === 1 &&
    kinds("t.refuse") === 1 && runOf(db, ref).error === 'Step "a": The model declined this request.', runOf(db, ref).error);
  const boom = await mkRun(db, "boom");
  await adv(db, boom);
  const words = `${stepOf(db, boom, "a").error} | ${runOf(db, boom).error}`;
  check("a throw: the step failed, its words scrubbed of the transports' names", stepOf(db, boom, "a").status === "failed" &&
    !/atlas|runpod|openrouter/i.test(words) && words.includes("the provider answered 500"), words);
  const pf = await mkRun(db, "paidFails");
  await adv(db, pf, 120_000);
  check("a paid node that made its row: never retried by the engine", stepOf(db, pf, "a").status === "failed" && kinds("t.paidfail") === 1 && gensOf(db, pf).length === 1);
}
{
  // the 45 s rule: a paid node is not started with less left; the run keeps its place in the queue
  reset();
  const db = new FakeDb();
  const id = await mkRun(db, "paidChain", { inputs: { text: "p" }, via: true });
  runOf(db, id).next_wake_at = iso(T0 - 60_000);
  const r1 = await adv(db, id, 30_000);
  check("45 s rule: the instant step ran, the paid one did not (30 s left)",
    r1.started === 1 && stepOf(db, id, "a").status === "done" && stepOf(db, id, "gen").status === "pending" && gensOf(db, id).length === 0, r1);
  check("45 s rule: the run stays due with its EARLIER due time (the tick serves oldest first)", runOf(db, id).status === "running" && runOf(db, id).next_wake_at === iso(T0 - 60_000), runOf(db, id).next_wake_at);
  const r2 = await adv(db, id, 60_000);
  const gen = stepOf(db, id, "gen");
  const row = gensOf(db, id)[0];
  check("45 s rule: with 60 s it starts — linked to the deterministic row", r2.started === 1 && gen.status === "running" &&
    gen.generation_id === ids.generationIdFor(gen.id, 1, 0) && row?.id === gen.generation_id && gen.usd === 0, gen);
  check("paid: the row carries the stamp + via (the cores' extraParams)", eq(row?.params?.workflow, { runId: id, stepId: gen.id, key: "gen", attempt: 1 }) && eq(row?.params?.via, VIA), row?.params);
  check("paid: the claim = the node's timeout; the run looks again within a minute (RB2: the tick polls the row — its webhook may never come)",
    gen.claimed_until === iso(T0 + 3600_000) && runOf(db, id).next_wake_at === iso(T0 + 60_000), runOf(db, id).next_wake_at);
  await settleRow(db, row.id, { url: `${OWN}/p.mp4` });
  const run = runOf(db, id);
  check("paid: settled → the next step → done; paidUsd from the row, llmUsd from the steps",
    run.status === "done" && eq(run.outputs, { video: `${OWN}/p.mp4`, post: `${OWN}/p.mp4+` }) && run.cost.paidUsd === 0.5 && run.cost.llmUsd === 0.004, run);
}
{
  // ≤ 8 PAID starts per advance; instant steps (template, measure, character, llm) start freely within the budget
  reset();
  const db = new FakeDb();
  const id = await mkRun(db, "wide");
  const r1 = await adv(db, id);
  check("the start cap: ten instant steps all start in one advance (the cap counts paid starts only)", r1.started === 10 && r1.status === "done", r1);
  const paid = await mkRun(db, "widePaid");
  const p1 = await adv(db, paid, 120_000);
  check("the start cap: ten paid steps → 8 started, 2 pending, the run due again now", p1.started === 8 && p1.status === "running" &&
    stepsOf(db, paid).filter((s) => s.status === "pending").length === 2 && runOf(db, paid).next_wake_at === iso(T0) && gensOf(db, paid).length === 8, p1);
  const p2 = await adv(db, paid, 120_000);
  check("the start cap: the next advance starts the other 2", p2.started === 2 && stepsOf(db, paid).every((s) => s.status === "running") && gensOf(db, paid).length === 10, p2);
  const mixed = await mkRun(db, "mixed");
  const m1 = await adv(db, mixed, 120_000);
  check("the start cap: 9 instant + 9 paid → all 9 instant and 8 paid in one advance, 1 paid left", m1.started === 17 &&
    stepsOf(db, mixed).filter((s) => s.kind === "t.echo" && s.status === "done").length === 9 &&
    stepsOf(db, mixed).filter((s) => s.kind === "t.paid" && s.status === "pending").length === 1, m1);
  const m2 = await adv(db, mixed, 120_000);
  check("the start cap: the last paid one next", m2.started === 1 && stepsOf(db, mixed).filter((s) => s.kind === "t.paid" && s.status === "running").length === 9, m2);
}
{
  // an LLM step needs instantStartMinLeftMs (15 s): not started with less, the run keeps its due time; other
  // instant kinds only need the loop's reserve
  reset();
  const db = new FakeDb();
  check("start minimums: paid 45 s, llm 15 s (the typed limits), any other instant node the loop's 2 s",
    WORKFLOW_LIMITS.paidStartMinLeftMs === 45_000 && WORKFLOW_LIMITS.instantStartMinLeftMs === 15_000 &&
    runner.startMinLeftMs(REGISTRY["t.paid"]) === 45_000 && runner.startMinLeftMs(REGISTRY.llm) === 15_000 && runner.startMinLeftMs(REGISTRY["t.echo"]) === 2_000);
  check("start minimums: the node's own minStartLeftMs wins — a number, a function of the resolved inputs; nonsense → the rule",
    runner.startMinLeftMs({ ...REGISTRY["t.paid"], minStartLeftMs: 90_000 }) === 90_000 &&
    runner.startMinLeftMs({ ...REGISTRY.llm, minStartLeftMs: (i) => (i.video ? 30_000 : 15_000) }, { video: "x" }) === 30_000 &&
    runner.startMinLeftMs(REGISTRY["t.slowread"], {}) === 60_000 && runner.startMinLeftMs(REGISTRY["t.slowread"], { secs: -1 }) === 2_000 &&
    runner.startMinLeftMs({ ...REGISTRY.llm, minStartLeftMs: () => { throw new Error("x"); } }) === 15_000);
  const id = await mkRun(db, "llmThen");
  runOf(db, id).next_wake_at = iso(T0 - 20_000);
  const r1 = await adv(db, id, 10_000);
  check("llm with 10 s left: not started, the run due with its earlier due time", r1.started === 0 && stepOf(db, id, "read").status === "pending" &&
    runOf(db, id).status === "running" && runOf(db, id).next_wake_at === iso(T0 - 20_000) && kinds("llm") === 0, { r1, wake: runOf(db, id).next_wake_at });
  const r2 = await adv(db, id, 20_000);
  check("llm with 20 s left: started (its deadline = the advance's less 1.5 s), the template after it too",
    r2.started === 2 && r2.status === "done" && eq(runOf(db, id).outputs, { out: "read: describe it+" }) && calls.find((c) => c.kind === "llm")?.ctx.deadlineMs === T0 + 20_000 - 1_500, r2);
  const plain = await mkRun(db, "single");
  const r3 = await adv(db, plain, 10_000);
  check("a template-like instant step with 10 s left: started", r3.started === 1 && r3.status === "done", r3);
  // a node asking 60 s (its minStartLeftMs): not started with 50 s left, started with 70 s
  const slow = await mkRun(db, "needs60");
  const r4 = await adv(db, slow, 50_000);
  check("a node asking 60 s, 50 s left: not started, the run due now", r4.started === 0 && stepOf(db, slow, "read").status === "pending" &&
    kinds("t.slowread") === 0 && runOf(db, slow).status === "running" && runOf(db, slow).next_wake_at === iso(T0), { r4, wake: runOf(db, slow).next_wake_at });
  const r5 = await adv(db, slow, 70_000);
  check("a node asking 60 s, 70 s left: started, done", r5.started === 1 && r5.status === "done" && eq(runOf(db, slow).outputs, { out: "read" }), r5);
  // the minimum is read on the RESOLVED inputs: the same node asked for 5 s by its input starts with 10 s
  const quick = await mkRun(db, "needs60", { inputs: { secs: 5 } });
  const r6 = await adv(db, quick, 10_000);
  check("a node's minimum from its resolved inputs (5 s): started with 10 s left", r6.started === 1 && r6.status === "done", r6);
}

{
  // the run's note reaches every row a step makes: params.note (extraParams); a node that takes `note` gets it when
  // the step gives none (→ params.run.note, the two in step); the step's own note wins for its rows
  reset();
  const db = new FakeDb();
  const NOTE = "  For the launch post on Friday.  ";
  const id = await mkRun(db, "noted", { note: NOTE, via: true });
  await adv(db, id, 120_000);
  const rowOf = (key: string) => gensOf(db, id).find((g) => g.params?.workflow?.key === key)!;
  const aParams = calls.find((c) => c.key === "a")?.ctx.extraParams as Obj | undefined;
  check("note: an instant step's ctx carries it (extraParams.note, trimmed)", aParams?.note === NOTE.trim() &&
    eq(Object.keys(calls.find((c) => c.key === "a")!.ctx.extraParams as Obj), ["via", "note", "workflow"]), calls.find((c) => c.key === "a")?.ctx.extraParams);
  check("note: a paid step's row carries params.note beside via and the stamp", rowOf("gen")?.params?.note === NOTE.trim() && eq(rowOf("gen")?.params?.via, VIA), rowOf("gen")?.params);
  check("note: a node taking `note` got the run's (its resolved inputs, kept on the step) → params.run.note = params.note",
    stepOf(db, id, "m").inputs?.note === NOTE.trim() && rowOf("m")?.params?.run?.note === NOTE.trim() && rowOf("m")?.params?.note === NOTE.trim(), { inputs: stepOf(db, id, "m").inputs, params: rowOf("m")?.params });
  check("note: the step's own note wins for its rows (both places)", rowOf("own")?.params?.run?.note === "the step's own reason" &&
    rowOf("own")?.params?.note === "the step's own reason" && stepOf(db, id, "own").inputs?.note === "the step's own reason", rowOf("own")?.params);
  const plain = await mkRun(db, "noted");
  await adv(db, plain, 120_000);
  const gens = gensOf(db, plain);
  check("note: a run without one → no params.note key (but the step with its own), the node's note null", gens.length === 3 &&
    stepOf(db, plain, "m").inputs?.note == null && gens.find((g) => g.params.workflow.key === "own")?.params?.note === "the step's own reason" &&
    gens.filter((g) => g.params.workflow.key !== "own").every((g) => !("note" in g.params)), gens.map((g) => g.params));
}

// ══ §E — double calls ════════════════════════════════════════════════════════════════════════════════════════
section = "§E";
{
  reset();
  const db = new FakeDb();
  const id = await mkRun(db, "chain", { inputs: { text: "x" } });
  const [r1, r2] = await Promise.all([adv(db, id), adv(db, id)]);
  check("two advances at once: one lease", [r1.leased, r2.leased].filter(Boolean).length === 1, [r1, r2]);
  check("two advances at once: every step started once", calls.length === 3 && runOf(db, id).status === "done");
  check("the lease's or() on the wire: the timestamp double-quoted (PostgREST reserves . and :)",
    db.ors.length >= 2 && db.ors.every((o) => /^lease_until\.is\.null,lease_until\.lt\."\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z"$/.test(o)), db.ors);
}
{
  // a double start → one row: the deterministic id is taken → the core's 409 → the runner links that row
  reset();
  const db = new FakeDb();
  const id = await mkRun(db, "paidOne", { inputs: { text: "x" } });
  const sid = ids.stepId(id, "a");
  const gid = ids.generationIdFor(sid, 1, 0);
  db.tables.generations.push({ ...DEFAULTS.generations, id: gid, user_id: UID, status: "processing", mode: "video", created_at: iso(T0),
    params: { workflow: { runId: id, stepId: sid, key: "a", attempt: 1 }, wan: true, atlasUsd: 0.5 } });
  const r = await adv(db, id, 120_000);
  check("409 re-entry: the existing row linked, still ONE row", r.started === 1 && stepOf(db, id, "a").generation_id === gid &&
    stepOf(db, id, "a").status === "running" && db.tables.generations.length === 1, stepOf(db, id, "a"));
}
{
  // a carousel started twice: its 3 slides exist (this attempt's ids, written in reverse) → the core's 409 → the runner
  // links ALL of them as generation_ids, in slide order; nothing new is inserted
  reset();
  const db = new FakeDb();
  const id = await mkRun(db, "carousel");
  const sid = ids.stepId(id, "slides");
  const slideIds = [0, 1, 2].map((i) => ids.generationIdFor(sid, 1, i));
  for (const i of [2, 1, 0]) {
    db.tables.generations.push({ ...DEFAULTS.generations, id: slideIds[i], user_id: UID, status: "processing", mode: "carousel", created_at: iso(T0 + (2 - i)),
      params: { workflow: { runId: id, stepId: sid, key: "slides", attempt: 1 }, atlasUsd: 0.028 } });
  }
  const r = await adv(db, id, 120_000);
  const s = stepOf(db, id, "slides");
  check("carousel 409: every slide re-linked as generation_ids, in slide order; still 3 rows",
    r.started === 1 && s.status === "running" && eq(s.generation_ids, slideIds) && s.generation_id === null && db.tables.generations.length === 3, s);
  for (const [i, g] of slideIds.entries()) await settleRow(db, g, { url: `${OWN}/re${i}.jpg` });
  check("carousel 409: the re-linked slides settle the step once, all three", settles.length === 1 && settles[0].ids.length === 3 && s.status === "done" &&
    eq(s.outputs?.slides, [0, 1, 2].map((i) => `${OWN}/re${i}.jpg`)), s.outputs);
}
{
  // the rows found by their STAMP, not by one id: slides under other ids are linked; another attempt's or another
  // step's rows are not
  reset();
  const db = new FakeDb();
  const id = await mkRun(db, "carousel409");
  const sid = ids.stepId(id, "slides");
  const mine = ["aaaaaaaa-0000-4000-8000-000000000001", "aaaaaaaa-0000-4000-8000-000000000002", "aaaaaaaa-0000-4000-8000-000000000003"];
  const row = (gid: string, at: number, stamp: Obj) =>
    db.tables.generations.push({ ...DEFAULTS.generations, id: gid, user_id: UID, status: "processing", mode: "carousel", created_at: iso(T0 + at), params: { workflow: stamp } });
  mine.forEach((g, i) => row(g, i, { runId: id, stepId: sid, key: "slides", attempt: 1 }));
  row("bbbbbbbb-0000-4000-8000-000000000001", 5, { runId: id, stepId: sid, key: "slides", attempt: 2 });
  row("bbbbbbbb-0000-4000-8000-000000000002", 6, { runId: id, stepId: ids.stepId(id, "other"), key: "other", attempt: 1 });
  await adv(db, id, 120_000);
  check("carousel 409 by stamp: the attempt's 3 rows linked (created order), the other attempt's / step's not",
    eq(stepOf(db, id, "slides").generation_ids, mine) && stepOf(db, id, "slides").status === "running", stepOf(db, id, "slides").generation_ids);
}
{
  // a lease lost mid-start: another advance takes the expired lease but cannot start the claimed step
  reset();
  const db = new FakeDb();
  const id = await mkRun(db, "gated");
  const A = adv(db, id, 100_000);
  await until(() => calls.length === 1);
  clock.t = T0 + 200_000; // past A's lease (budget + 10 s)
  const rB = await adv(db, id, 100_000);
  check("lease lost: the second advance leases (the first's lease expired) and starts nothing", rB.leased && rB.started === 0 && calls.length === 1, rB);
  gate.open();
  const rA = await A;
  check("lease lost: the first finishes its start — one node call, ONE row, linked", rA.started === 1 && calls.length === 1 &&
    gensOf(db, id).length === 1 && stepOf(db, id, "a").generation_id === gensOf(db, id)[0].id, rA);
  check("lease lost: the stale holder's release changed nothing (lease free)", runOf(db, id).lease_token === null && runOf(db, id).status === "running");
}
{
  // lease expiry: a live lease blocks, an expired one is taken over
  reset();
  const db = new FakeDb();
  const id = await mkRun(db, "single");
  Object.assign(runOf(db, id), { lease_until: iso(T0 + 60_000), lease_token: "someone", lease_by: "tick" });
  const r1 = await adv(db, id);
  check("lease: a live lease → not leased, nothing run", !r1.leased && calls.length === 0 && runOf(db, id).lease_token === "someone", r1);
  runOf(db, id).lease_until = iso(T0 - 1);
  const r2 = await adv(db, id);
  check("lease: an expired lease is taken over", r2.leased && r2.status === "done" && runOf(db, id).lease_token === null, r2);
}
{
  // a claim lost: another caller claimed the step between the read and the claim
  reset();
  const db = new FakeDb();
  const id = await mkRun(db, "single");
  let stolen = false;
  db.before = (q) => {
    if (stolen || q.table !== "workflow_steps" || q.op !== "update" || q.payload?.status !== "running") return;
    stolen = true;
    const sid = q.eqs.find(([c]) => c === "id")?.[1];
    Object.assign(db.tables.workflow_steps.find((s) => s.id === sid)!, { status: "running", attempt: 1, claimed_by: "another caller", claimed_until: iso(T0 + 120_000) });
  };
  const r = await adv(db, id);
  db.before = null;
  check("a lost claim: the node is not started", stolen && r.started === 0 && calls.length === 0 && stepOf(db, id, "a").claimed_by === "another caller", r);
  check("a lost claim: the run waits for the other caller's claim", runOf(db, id).status === "running" && runOf(db, id).next_wake_at === iso(T0 + 120_000), runOf(db, id).next_wake_at);
}

// ══ §F — batches, cancel, stop_after ═════════════════════════════════════════════════════════════════════════
section = "§F";
{
  // a batch of 5, concurrency 2: never more than 2 items in flight
  reset();
  const db = new FakeDb();
  const pid = await mkRun(db, "paidOne", { items: [0, 1, 2, 3, 4].map((i) => ({ text: `i${i}` })), concurrency: 2 });
  let maxRunning = 0;
  db.after = (q) => {
    if (q.table === "workflow_runs") maxRunning = Math.max(maxRunning, kidsOf(db, pid).filter((k) => k.status === "running").length);
  };
  const r = await adv(db, pid, 120_000);
  const kids = () => kidsOf(db, pid);
  check("batch: the parent admits 2 items, each starts its paid step", r.leased && r.started === 2 &&
    eq(kids().map((k) => k.status), ["running", "running", "queued", "queued", "queued"]) && db.tables.generations.length === 2, kids().map((k) => k.status));
  const p = runOf(db, pid);
  check("batch: the parent running, item counts, a heartbeat wake (10 min)", p.status === "running" && p.counts.items === 5 && p.counts.itemsRunning === 2 &&
    p.counts.itemsQueued === 3 && p.next_wake_at === iso(T0 + 600_000) && p.lease_token === null, p);
  check("batch: each child's inputs = inputs + its item", kids()[1].inputs.text === "i1" && calls[1].inputs.text === "i1");
  for (let k = 0; k < 10; k++) {
    const live = db.tables.generations.filter((g) => g.status === "processing").sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
    if (!live.length) break;
    await settleRow(db, live[0].id, { url: `${OWN}/b${k}.mp4` }, 120_000);
  }
  const done = runOf(db, pid);
  check("batch: never more than 2 items in flight", maxRunning === 2, maxRunning);
  check("batch: every item done, the parent done", kids().every((k) => k.status === "done") && done.status === "done" && !!done.finished_at, kids().map((k) => k.status));
  check("batch: the parent's counts + cost = Σ the items", done.counts.items === 5 && done.counts.itemsDone === 5 && done.counts.done === 5 && done.cost.paidUsd === 2.5, done);
  check("batch: the parent's outputs = the items' in order", eq(done.outputs?.items?.map((o: Obj) => o.video), [0, 1, 2, 3, 4].map((k) => `${OWN}/b${k}.mp4`)), done.outputs);
}
{
  // a queued item nudged directly (the tick, a stray call) → its parent, which admits in order
  reset();
  const db = new FakeDb();
  const pid = await mkRun(db, "paidOne", { items: [{ text: "a" }, { text: "b" }, { text: "c" }], concurrency: 1 });
  const third = kidsOf(db, pid)[2];
  const r = await adv(db, third.id, 120_000);
  check("a queued item nudged: not leased, the parent admitted the FIRST item",
    !r.leased && r.status === "queued" && eq(kidsOf(db, pid).map((k) => k.status), ["running", "queued", "queued"]) && runOf(db, third.id).next_wake_at === null, kidsOf(db, pid).map((k) => k.status));
}
{
  // cancel: what never started → cancelled, a paid step in flight left to settle, the words
  reset();
  const db = new FakeDb();
  const id = await mkRun(db, "paidThen", { inputs: { text: "c" } });
  await adv(db, id);
  const c = await cancelRun(admin(db), UID, id);
  const run = runOf(db, id);
  check("cancel: ok, 1 sent, the words", c.ok && c.sent === 1 && run.status === "cancelled" && run.error === WORKFLOW_WORDS.cancelled(1) &&
    run.error === "Cancelled. 1 job already sent will finish and is billed; the outputs stay in History.", { c, error: run.error });
  check("cancel: the pending step cancelled, the paid one left running, no wake", stepOf(db, id, "b").status === "cancelled" && stepOf(db, id, "a").status === "running" &&
    run.next_wake_at === null && !!run.finished_at);
  await settleRow(db, stepOf(db, id, "a").generation_id, { url: `${OWN}/c.mp4` });
  check("cancel: the paid step's row settles onto its step; nothing new starts; the totals follow",
    stepOf(db, id, "a").status === "done" && runOf(db, id).status === "cancelled" && kinds("t.echo") === 0 && runOf(db, id).cost.paidUsd === 0.5 &&
    runOf(db, id).counts.done === 1, runOf(db, id));
  const twice = await cancelRun(admin(db), UID, id);
  check("cancel: twice → 409 with words", !twice.ok && twice.status === 409 && /already cancelled/.test(twice.error), twice);
  const fresh = await mkRun(db, "chain", { inputs: { text: "n" } });
  const none = await cancelRun(admin(db), UID, fresh);
  check("cancel: nothing sent → its own words", none.ok && none.sent === 0 && runOf(db, fresh).error === "Cancelled — nothing was sent.", runOf(db, fresh).error);
  const theirs = await cancelRun(admin(db), OTHER, fresh);
  check("cancel: someone else's run → 404", !theirs.ok && theirs.status === 404, theirs);
}
{
  // cancel a batch: every unfinished item, `sent` = theirs
  reset();
  const db = new FakeDb();
  const pid = await mkRun(db, "paidOne", { items: [{ text: "a" }, { text: "b" }, { text: "c" }, { text: "d" }], concurrency: 2 });
  await adv(db, pid, 120_000);
  const c = await cancelRun(admin(db), UID, pid);
  check("cancel a batch: 2 sent, every item cancelled, the parent's words", c.ok && c.sent === 2 && kidsOf(db, pid).every((k) => k.status === "cancelled") &&
    runOf(db, pid).status === "cancelled" && runOf(db, pid).error === WORKFLOW_WORDS.cancelled(2), { c, kids: kidsOf(db, pid).map((k) => k.status) });
}
{
  // stop_after: paused after the step ("see the prompts first"), continue runs the rest
  reset();
  const db = new FakeDb();
  const id = await mkRun(db, "chain", { inputs: { text: "s" }, stopAfter: "a" });
  const r = await adv(db, id);
  const run = runOf(db, id);
  check("stop_after: paused once the step is done, the words, nothing to wake for",
    r.status === "paused" && run.status === "paused" && run.error === WORKFLOW_WORDS.paused("a") && stepOf(db, id, "a").status === "done" &&
    stepOf(db, id, "b").status === "pending" && run.next_wake_at === null && run.lease_token === null && calls.length === 1, run);
  const again = await adv(db, id);
  check("stop_after: a paused run is not advanced", !again.leased && again.status === "paused" && calls.length === 1, again);
  const go = await continueRun(admin(db), UID, id, { budgetMs: 20_000 });
  check("continue: the rest ran, done, stop_after cleared, the words gone", go.ok && go.status === "done" && go.started === 2 &&
    runOf(db, id).status === "done" && runOf(db, id).stop_after === null && runOf(db, id).error === null && eq(runOf(db, id).outputs, { out: "s+++" }), go);
  const no = await continueRun(admin(db), UID, id);
  check("continue: a run that is not paused → 409", !no.ok && no.status === 409, no);
}
{
  // stop_after on a batch: every item pauses, the parent is paused; continue runs every item on
  reset();
  const db = new FakeDb();
  const pid = await mkRun(db, "chain", { items: [{ text: "p" }, { text: "q" }], concurrency: 2, stopAfter: "a" });
  await adv(db, pid, 60_000);
  check("batch stop_after: both items paused → the parent paused", kidsOf(db, pid).every((k) => k.status === "paused") && runOf(db, pid).status === "paused", kidsOf(db, pid).map((k) => k.status));
  const go = await continueRun(admin(db), UID, pid, { budgetMs: 30_000 });
  check("batch continue: both items done, the parent done", go.ok && go.status === "done" && kidsOf(db, pid).every((k) => k.status === "done") &&
    runOf(db, pid).status === "done" && eq(runOf(db, pid).outputs?.items, [{ out: "p+++" }, { out: "q+++" }]), { go, parent: runOf(db, pid).status });
}

// ══ §G — the settle hook, the tick ═══════════════════════════════════════════════════════════════════════════
section = "§G";
{
  // a row completes → the step's onSettle → the next step starts → done
  reset();
  const db = new FakeDb();
  const id = await mkRun(db, "paidThen", { inputs: { text: "h" } });
  await adv(db, id);
  const rowId = stepOf(db, id, "a").generation_id;
  await settleRow(db, rowId, { url: `${OWN}/h.mp4` });
  check("hook: the step done with onSettle's outputs, the next step ran, the run done",
    stepOf(db, id, "a").status === "done" && eq(stepOf(db, id, "a").outputs, { video: `${OWN}/h.mp4` }) && stepOf(db, id, "b").status === "done" &&
    runOf(db, id).status === "done" && eq(runOf(db, id).outputs, { out: `${OWN}/h.mp4+` }) && settles.length === 1, runOf(db, id));
  await onGenerationSettled(admin(db), clone(db.tables.generations[0]) as Any, { budgetMs: 10_000, source: "golden" });
  check("hook: a replay changes nothing (onSettle once)", settles.length === 1 && kinds("t.echo") === 1);
  const before = wfWrites(db);
  await onGenerationSettled(admin(db), { id: "55555555-5555-4555-8555-555555555555", user_id: UID, status: "completed", params: null, image_urls: [], error: null }, { budgetMs: 1, source: "golden" });
  await onGenerationSettled(admin(db), {
    id: "66666666-6666-4666-8666-666666666666", user_id: UID, status: "completed", image_urls: [], error: null,
    params: { workflow: { runId: id, stepId: stepOf(db, id, "a").id, key: "a", attempt: 9 } },
  }, { budgetMs: 1, source: "golden" });
  check("hook: an unrelated row / a row the step is not linked to → nothing, no throw", wfWrites(db) === before);
}
{
  // a carousel's 3 slides: onSettle only after the third; one failed slide does not fail the step
  reset();
  const db = new FakeDb();
  const id = await mkRun(db, "carousel");
  await adv(db, id, 120_000);
  const s = () => stepOf(db, id, "slides");
  const slides = s().generation_ids as string[];
  check("carousel: three rows linked as generation_ids", slides?.length === 3 && slides.every((g: string, i: number) => g === ids.generationIdFor(s().id, 1, i)) && s().generation_id === null, s());
  await settleRow(db, slides[0], { url: `${OWN}/s0.jpg` });
  await settleRow(db, slides[1], { error: "The content filter blocked this slide." });
  check("carousel: two of three settled → the step still running, onSettle not asked", s().status === "running" && settles.length === 0, s().status);
  await settleRow(db, slides[2], { url: `${OWN}/s2.jpg` });
  check("carousel: the third → onSettle once with all three, done", settles.length === 1 && settles[0].ids.length === 3 && s().status === "done" &&
    eq(s().outputs, { slides: [`${OWN}/s0.jpg`, `${OWN}/s2.jpg`], failed: 1 }) && runOf(db, id).status === "done", s());
}
{
  // a row that settled before the link (its hook found nothing linked): settled right after the link
  reset();
  const db = new FakeDb();
  const id = await mkRun(db, "fast");
  const r = await adv(db, id, 120_000);
  check("settled before the link: done in the same advance (settled 1)", r.settled === 1 && r.status === "done" && eq(runOf(db, id).outputs, { video: `${OWN}/fast.mp4` }), r);
}
{
  // the REAL wanSettle: a webhook's failed prediction on a workflow step's row → the hook → the step, the run
  reset();
  const db = new FakeDb();
  const id = await mkRun(db, "paidOne", { inputs: { text: "w" } });
  await adv(db, id, 120_000);
  const row = clone(gensOf(db, id)[0]);
  const out = await settleWanGeneration(admin(db), row as Any, { state: "failed", error: "The content filter blocked it." }, { source: "webhook" });
  const g = gensOf(db, id)[0];
  check("wanSettle: the row failed by the settle (its stamp)", out === "failed" && g.status === "failed" && g.params.settledBy === "webhook", g);
  check("wanSettle → hook: the step failed with the row's words, the run failed",
    stepOf(db, id, "a").status === "failed" && stepOf(db, id, "a").error === "The content filter blocked it." &&
    runOf(db, id).status === "failed" && runOf(db, id).error === 'Step "a": The content filter blocked it.', runOf(db, id));
  const writes = wfWrites(db);
  await settleWanGeneration(admin(db), clone(g) as Any, { state: "failed", error: "again" }, { source: "reconcile" });
  const plain = { id: "77777777-7777-4777-8777-777777777777", user_id: UID, provider_job_id: "atlas:plain", status: "processing", r2_prefix: null, created_at: iso(T0), params: { wan: true } };
  db.tables.generations.push(clone(plain));
  await settleWanGeneration(admin(db), plain as Any, { state: "failed", error: "nope" }, { source: "webhook" });
  check("wanSettle: an already-settled row and an ordinary row never reach the hook", wfWrites(db) === writes);
}
{
  // the REAL swapSettle: the RunPod webhook's COMPLETED payload → complete() → the hook; the poll (0 budget) still settles the step
  reset();
  const db = new FakeDb();
  const id = await mkRun(db, "swap");
  await adv(db, id, 120_000);
  const row = clone(gensOf(db, id)[0]);
  const url = `https://storage.realstagram.ai/generations/${UID}/swaps/${row.id}/output_0.png`;
  const out = await settleSwapGeneration(admin(db), row as Any, { id: "job-1", status: "COMPLETED", output: { images: [url], seconds: 12 } }, { source: "webhook" });
  check("swapSettle → hook: completed, the step's outputs, the run done", out === "completed" && stepOf(db, id, "img").status === "done" &&
    eq(runOf(db, id).outputs, { graded: url }) && runOf(db, id).status === "done", runOf(db, id));
  const id2 = await mkRun(db, "swap");
  await adv(db, id2, 120_000);
  const row2 = clone(gensOf(db, id2)[0]);
  const out2 = await settleSwapGeneration(admin(db), row2 as Any, { id: "job-1", status: "FAILED", error: "CUDA out of memory" }, { source: "poll" });
  check("swapSettle (the poll, budget 0): the step failed and the run derived anyway", out2 === "failed" && stepOf(db, id2, "img").status === "failed" &&
    runOf(db, id2).status === "failed" && runOf(db, id2).error === 'Step "img": CUDA out of memory', runOf(db, id2));
}
{
  // check-after-unlock: a step settled while an advance derived (its hook found the lease taken) → advanced again
  reset();
  const db = new FakeDb();
  const id = await mkRun(db, "paidThen", { inputs: { text: "u" } });
  await adv(db, id);
  let fired = false;
  db.before = (q) => {
    if (fired || q.table !== "workflow_runs" || q.op !== "update" || !q.payload || q.payload.lease_token !== null || !q.payload.status) return;
    fired = true;
    const a = stepOf(db, id, "a");
    Object.assign(db.tables.generations.find((g) => g.id === a.generation_id)!, { status: "completed", image_urls: [`${OWN}/u.mp4`] });
    Object.assign(a, { status: "done", outputs: { video: `${OWN}/u.mp4` }, claimed_until: null, finished_at: iso(T0) });
  };
  const r = await adv(db, id);
  db.before = null;
  check("check-after-unlock: the change seen after the release → advanced again, the run done", fired && r.status === "done" && r.started === 1 &&
    stepOf(db, id, "b").status === "done" && runOf(db, id).status === "done", r);
}
{
  // the tick: due runs, oldest due first; a leased / not-due / other user's run left alone
  reset();
  const db = new FakeDb();
  const r1 = await mkRun(db, "single");
  const r2 = await mkRun(db, "single");
  const r3 = await mkRun(db, "single");
  const r4 = await mkRun(db, "single");
  const r5 = await mkRun(db, "single", { userId: OTHER });
  Object.assign(runOf(db, r1), { next_wake_at: iso(T0 - 30_000) });
  Object.assign(runOf(db, r2), { next_wake_at: iso(T0 - 90_000) });
  Object.assign(runOf(db, r3), { next_wake_at: iso(T0 + 60_000) });
  Object.assign(runOf(db, r4), { next_wake_at: iso(T0 - 10_000), lease_until: iso(T0 + 30_000), lease_token: "busy" });
  Object.assign(runOf(db, r5), { next_wake_at: iso(T0 - 5_000) });
  const order: string[] = [];
  const advance: typeof runner.advanceRun = (a, rid, o) => (order.push(rid), runner.advanceRun(a, rid, o));
  const t = await advanceDueRuns(admin(db), { userId: UID, budgetMs: 50_000, source: "tick", deps: { advance } });
  check("tick: the user's two due runs, oldest due first", t.runs === 2 && eq(order, [r2, r1]) && t.started === 2, { t, order });
  check("tick: both advanced; the not-due, the leased and the other user's untouched", runOf(db, r1).status === "done" && runOf(db, r2).status === "done" &&
    runOf(db, r3).status === "queued" && runOf(db, r4).status === "queued" && runOf(db, r5).status === "queued" && stepsOf(db, r4).length === 0);
  const all = await advanceDueRuns(admin(db), { budgetMs: 50_000, source: "cron" });
  check("tick: without a user → every user's due runs", all.runs === 1 && runOf(db, r5).status === "done", all);
  const none = await advanceDueRuns(admin(db), { budgetMs: 1_000, source: "tick" });
  check("tick: no time → nothing", none.runs === 0, none);
}
{
  // the budget share: the first in line gets enough for a paid start (45 s + 5 s), the rest an even share of what is left
  reset();
  const db = new FakeDb();
  for (let i = 0; i < 3; i++) await mkRun(db, "single");
  const budgets: number[] = [];
  const advance: typeof runner.advanceRun = async (_a, _id, o) => {
    budgets.push(o.budgetMs);
    clock.t += Math.floor(o.budgetMs * 0.4);
    return { leased: true, status: "running", started: 0, settled: 0 };
  };
  await advanceDueRuns(admin(db), { budgetMs: 290_000, source: "tick", deps: { advance } });
  check("tick shares (290 s, three due): the head 120 s (tickHeadShareMs), then even shares of what is left",
    WORKFLOW_LIMITS.tickHeadShareMs === 120_000 && eq(budgets, [120_000, 121_000, 193_600]), budgets);
  budgets.length = 0;
  clock.t = T0;
  await advanceDueRuns(admin(db), { budgetMs: 20_000, source: "mcp", deps: { advance } });
  check("tick shares (20 s, three due): the head ≤ 20 s — the caller's budget bounds every share", budgets[0] <= 20_000 && budgets[0] === 20_000 &&
    budgets.reduce((a, b) => a + b * 0.4, 0) <= 20_000, budgets);
  budgets.length = 0;
  clock.t = T0;
  await advanceDueRuns(admin(db), { budgetMs: 290_000, source: "tick", deps: { advance }, runId: (await mkRun(db, "single")) });
  check("tick shares: a lone due run (runId) gets the head's 120 s, not the whole budget", eq(budgets, [120_000]), budgets);
}
{
  // nothing due → the answer at once (the due read is the only work; nothing heavy loads)
  reset();
  const db = new FakeDb();
  const started = Date.now();
  const t = await advanceDueRuns(admin(db), { budgetMs: 290_000, source: "tick" });
  check("tick: nothing due → { runs 0 } within a second", t.runs === 0 && Date.now() - started < 1_000, Date.now() - started);
}
{
  // expired claims: an instant step whose server stopped → failed with the words; with a retry → pending, backing off
  reset();
  const db = new FakeDb();
  const id = await mkRun(db, "single");
  await adv(db, id, 0); // materialised, nothing started
  Object.assign(stepOf(db, id, "a"), { status: "running", attempt: 1, claimed_until: iso(T0 - 1_000), claimed_by: "a crashed advance" });
  Object.assign(runOf(db, id), { next_wake_at: iso(T0 - 1_000) });
  await advanceDueRuns(admin(db), { budgetMs: 30_000, source: "tick" });
  check("expired claim: the step failed with serverStopped, the run failed", stepOf(db, id, "a").status === "failed" &&
    stepOf(db, id, "a").error === WORKFLOW_WORDS.serverStopped && runOf(db, id).status === "failed" && runOf(db, id).error === `Step "a": ${WORKFLOW_WORDS.serverStopped}`, runOf(db, id).error);
  const rid = await mkRun(db, "singleRetry");
  await adv(db, rid, 0);
  Object.assign(stepOf(db, rid, "a"), { status: "running", attempt: 1, claimed_until: iso(T0 - 1_000), claimed_by: "a crashed advance" });
  Object.assign(runOf(db, rid), { next_wake_at: iso(T0 - 1_000) });
  await advanceDueRuns(admin(db), { budgetMs: 30_000, source: "tick", runId: rid });
  check("expired claim + retry: pending again, not before +15 s, the run waits", stepOf(db, rid, "a").status === "pending" &&
    stepOf(db, rid, "a").claimed_until === iso(T0 + 15_000) && runOf(db, rid).status === "running" && runOf(db, rid).next_wake_at === iso(T0 + 15_000), stepOf(db, rid, "a"));
  clock.t = T0 + 15_000;
  await advanceDueRuns(admin(db), { budgetMs: 30_000, source: "tick" });
  check("expired claim + retry: the next tick runs it", stepOf(db, rid, "a").status === "done" && stepOf(db, rid, "a").attempt === 2 && runOf(db, rid).status === "done");
}
{
  // a paid step past its timeout: its row settled first (still in flight), then failed with timedOut; the row untouched
  reset();
  const db = new FakeDb();
  const id = await mkRun(db, "paidOne", { inputs: { text: "t" } });
  await adv(db, id, 120_000);
  clock.t = T0 + 61_000;
  const asked: Obj[] = [];
  const t = await advanceDueRuns(admin(db), {
    budgetMs: 30_000, source: "tick",
    deps: { settleWan: async (_a, row, o) => (asked.push({ id: row.id, ...o }), "inflight") },
  });
  check("paid timeout: (a) its in-flight row was settled first (reconcile, the hook's 0)", eq(asked, [{ id: gensOf(db, id)[0].id, source: "reconcile", hookBudgetMs: 0 }]), asked);
  check("paid timeout: failed with timedOut, the run failed, the row still in flight",
    stepOf(db, id, "a").status === "failed" && stepOf(db, id, "a").error === WORKFLOW_WORDS.timedOut("a", 60) &&
    runOf(db, id).status === "failed" && runOf(db, id).error === WORKFLOW_WORDS.timedOut("a", 60) && gensOf(db, id)[0].status === "processing" && t.runs === 1, runOf(db, id).error);
}
{
  // (a) a webhook that never came: the tick settles the run's in-flight row, the hook settles the step, the run moves
  reset();
  const db = new FakeDb();
  const id = await mkRun(db, "paidThen", { inputs: { text: "a" } });
  await adv(db, id);
  runOf(db, id).next_wake_at = iso(T0);
  const t = await advanceDueRuns(admin(db), {
    budgetMs: 30_000, source: "tick",
    deps: {
      settleWan: async (a, row, o) => {
        const g = db.tables.generations.find((x) => x.id === row.id)!;
        Object.assign(g, { status: "completed", image_urls: [`${OWN}/late.mp4`] });
        await onGenerationSettled(a, clone(g) as Any, { budgetMs: o.hookBudgetMs, source: "wan:reconcile" });
        return "completed";
      },
    },
  });
  check("tick (a): the row settled, the step done, the next step ran, the run done", t.settled >= 1 && stepOf(db, id, "a").status === "done" &&
    stepOf(db, id, "b").status === "done" && runOf(db, id).status === "done", { t, run: runOf(db, id).status });
}
{
  // (d) a missed hook: the row is terminal but its step never heard → the tick settles it; `runId` = that run, due or not
  reset();
  const db = new FakeDb();
  const id = await mkRun(db, "paidThen", { inputs: { text: "d" } });
  await adv(db, id);
  Object.assign(gensOf(db, id)[0], { status: "completed", image_urls: [`${OWN}/d.mp4`] });
  check("tick (d): the run is not due yet (it looks again in a minute — not at its 1 h claim)", runOf(db, id).next_wake_at === iso(T0 + 60_000));
  const t = await advanceDueRuns(admin(db), { budgetMs: 30_000, source: "mcp", userId: UID, runId: id });
  check("tick (d) + runId: the step settled, the run done", t.runs === 1 && stepOf(db, id, "a").status === "done" && runOf(db, id).status === "done" &&
    eq(runOf(db, id).outputs, { out: `${OWN}/d.mp4+` }), runOf(db, id));
}

{
  // a step that follows a row it did not stamp (core.upscale's link to the bar's identical upscale): no hook ever fires
  // for that row → the run wakes every minute; the tick settles the row (a), then the step through onSettle (d)
  reset();
  const db = new FakeDb();
  const BAR = "cccccccc-0000-4000-8000-000000000001";
  const barRow = (gid: string) => ({ ...DEFAULTS.generations, id: gid, user_id: UID, status: "processing", mode: "upscale", provider_job_id: `atlas:${gid.slice(0, 8)}`,
    r2_prefix: `generations/${UID}/${gid}`, created_at: iso(T0 - 30_000), params: { upscale: { resolution: "720p", fps: 60 }, atlasUsd: 0.2 } });
  db.tables.generations.push(barRow(BAR));
  const id = await mkRun(db, "follow", { inputs: { rowId: BAR } });
  await adv(db, id);
  check("follow: linked to the bar's row; the run looks again within a minute (not at its 1 h claim)",
    stepOf(db, id, "up").status === "running" && stepOf(db, id, "up").generation_id === BAR && runOf(db, id).next_wake_at === iso(T0 + 60_000), runOf(db, id).next_wake_at);
  check("follow: the row's spend counts (paidUsd)", runOf(db, id).cost.paidUsd === 0.2, runOf(db, id).cost);
  clock.t = T0 + 60_000;
  const asked: string[] = [];
  const t = await advanceDueRuns(admin(db), {
    budgetMs: 30_000, source: "tick",
    deps: {
      settleWan: async (_a, row) => {
        asked.push(row.id);
        Object.assign(db.tables.generations.find((x) => x.id === row.id)!, { status: "completed", image_urls: [`${OWN}/bar.mp4`] });
        return "completed"; // the real wrapper calls no hook: the row carries no stamp
      },
    },
  });
  check("follow + tick: (a) settled the followed row, (d) settled the step with onSettle, the run done",
    eq(asked, [BAR]) && t.settled >= 1 && stepOf(db, id, "up").status === "done" && settles.length === 1 && runOf(db, id).status === "done" &&
    eq(runOf(db, id).outputs, { post: `${OWN}/bar.mp4+` }), { asked, t, run: runOf(db, id).status });

  // the REAL wanSettle fails a followed row: no hook (no stamp) — the step waits; the tick's (d) takes the hook's path
  const BAR2 = "cccccccc-0000-4000-8000-000000000002";
  db.tables.generations.push(barRow(BAR2));
  const id2 = await mkRun(db, "follow", { inputs: { rowId: BAR2 } });
  await adv(db, id2);
  const writes = wfWrites(db);
  const out = await settleWanGeneration(admin(db), clone(db.tables.generations.find((g) => g.id === BAR2)) as Any, { state: "failed", error: "The upscaler could not read the video." }, { source: "webhook" });
  check("follow + wanSettle: the row failed, no hook fired (the step still running)", out === "failed" && wfWrites(db) === writes && stepOf(db, id2, "up").status === "running");
  clock.t += 60_000;
  await advanceDueRuns(admin(db), { budgetMs: 30_000, source: "tick" });
  check("follow + tick (d): the step failed with the row's words, the run failed", stepOf(db, id2, "up").status === "failed" &&
    stepOf(db, id2, "up").error === "The upscaler could not read the video." && runOf(db, id2).error === 'Step "up": The upscaler could not read the video.', runOf(db, id2).error);
}

// ── the routes and the glue (source-level, as models-run-golden checks next.config) ─────────────────────────
// ══ §H — RB2: the declined retry; a paid step's run wakes within a minute ════════════════════════════════════════
section = "§H";
{
  // a declined row → once more, on its own new row; then made → the run goes on
  reset();
  const db = new FakeDb();
  const id = await mkRun(db, "declined", { inputs: { text: "d" } });
  await adv(db, id);
  const a = () => stepOf(db, id, "a");
  const row1 = gensOf(db, id)[0];
  row1.params.analysisUsd = 0.01; // the LLM step's cost, on the step's first row (the model node's rule)
  await settleRow(db, row1.id, { error: DECLINED });
  check("declined: the step goes back to pending (attempt 1, the filter's words kept), backing off 15 s; the run wakes then",
    a().status === "pending" && a().attempt === 1 && a().error === DECLINED && a().claimed_until === iso(T0 + WORKFLOW_LIMITS.retryBackoffMs) &&
    runOf(db, id).status === "running" && runOf(db, id).next_wake_at === iso(T0 + WORKFLOW_LIMITS.retryBackoffMs), { a: a(), wake: runOf(db, id).next_wake_at });
  clock.t = T0 + 16_000;
  await adv(db, id);
  const rows = gensOf(db, id);
  check("declined: the second attempt sends it again — its OWN row (the made-row rule waived for a decline alone), the first left failed",
    a().status === "running" && a().attempt === 2 && rows.length === 2 && rows[0].status === "failed" && rows[1].id === ids.generationIdFor(a().id, 2, 0) &&
    a().generation_id === rows[1].id && kinds("t.decl") === 2, { a: a(), rows: rows.map((r) => [r.id, r.status]) });
  await settleRow(db, rows[1].id, { url: `${OWN}/second.mp4` });
  check("declined once, then made: the step done with the second row's output, the run done; paidUsd = BOTH rows' spend (the made row's 0.5 + the first row's LLM cost — an earlier attempt's row still counts)",
    a().status === "done" && runOf(db, id).status === "done" && eq(runOf(db, id).outputs, { out: `${OWN}/second.mp4+` }) && runOf(db, id).cost.paidUsd === 0.51,
    runOf(db, id).cost);
}
{
  // declined twice → no third try: the step fails with the filter's words
  reset();
  const db = new FakeDb();
  const id = await mkRun(db, "declined", { inputs: { text: "d" } });
  await adv(db, id);
  await settleRow(db, gensOf(db, id)[0].id, { error: DECLINED });
  clock.t = T0 + 16_000;
  await adv(db, id);
  await settleRow(db, gensOf(db, id)[1].id, { error: DECLINED });
  check("declined twice: failed (times 1 — no third try), the run failed in the filter's words",
    stepOf(db, id, "a").status === "failed" && stepOf(db, id, "a").attempt === 2 && kinds("t.decl") === 2 && gensOf(db, id).length === 2 &&
    runOf(db, id).status === "failed" && runOf(db, id).error === `Step "a": ${DECLINED}`, runOf(db, id).error);
}
{
  // another failure under on: "declined" is not retried
  reset();
  const db = new FakeDb();
  const id = await mkRun(db, "declined", { inputs: { text: "d" } });
  await adv(db, id);
  await settleRow(db, gensOf(db, id)[0].id, { error: "The model failed to render." });
  check("on declined: a failure that is not a decline → failed at once", stepOf(db, id, "a").status === "failed" && kinds("t.decl") === 1 && runOf(db, id).status === "failed");
}
for (const [def, on] of [["declinedTransientOnly", "transient"], ["declinedAny", "any"]] as const) {
  reset();
  const db = new FakeDb();
  const id = await mkRun(db, def);
  await adv(db, id);
  await settleRow(db, gensOf(db, id)[0].id, { error: DECLINED });
  check(`on ${on}: a declined paid row is NOT sent again (only on: "declined" waives the made-row rule)`,
    stepOf(db, id, "a").status === "failed" && kinds("t.decl") === 1 && gensOf(db, id).length === 1, stepOf(db, id, "a"));
}
{
  // declined at the submit (the row made, failed in the filter's words) → once more
  reset();
  const db = new FakeDb();
  const id = await mkRun(db, "declinedAtStart");
  await adv(db, id);
  const a = () => stepOf(db, id, "a");
  check("declined at the submit: pending again (its failed row kept)", a().status === "pending" && a().attempt === 1 && gensOf(db, id).length === 1 && gensOf(db, id)[0].status === "failed", a());
  clock.t = T0 + 16_000;
  await adv(db, id);
  await settleRow(db, a().generation_id, { url: `${OWN}/ok.mp4` });
  check("declined at the submit: the second attempt sent, made, the run done", a().status === "done" && a().attempt === 2 && kinds("t.declstart") === 2 &&
    runOf(db, id).status === "done" && eq(runOf(db, id).outputs, { video: `${OWN}/ok.mp4` }), runOf(db, id));
}
{
  // the paid gate's gap (Fable, 2026-10-07 night): a webhook that never reaches the server that settles — the run must
  // not sleep until the step's 1 h claim; it wakes within a minute and the tick polls the row
  reset();
  const db = new FakeDb();
  const id = await mkRun(db, "paidThen", { inputs: { text: "w" } });
  await adv(db, id);
  const row = gensOf(db, id)[0];
  check("a running paid step: its claim is the node's timeout (1 h), the run's next_wake_at within 60 s",
    stepOf(db, id, "a").status === "running" && stepOf(db, id, "a").claimed_until === iso(T0 + 3600_000) && runOf(db, id).next_wake_at === iso(T0 + 60_000), runOf(db, id).next_wake_at);
  const asked: string[] = [];
  const poll = {
    settleWan: async (a: Any, r: Any, o: Any) => {
      asked.push(r.id);
      if (clock.t < T0 + 90_000) return "inflight"; // the provider: still working
      const g = db.tables.generations.find((x) => x.id === r.id)!;
      Object.assign(g, { status: "completed", image_urls: [`${OWN}/nohook.mp4`], completed_at: iso(clock.t) });
      await onGenerationSettled(a, clone(g) as Any, { budgetMs: o.hookBudgetMs, source: "wan:reconcile" });
      return "completed";
    },
  };
  clock.t = T0 + 30_000;
  const t0 = await advanceDueRuns(admin(db), { budgetMs: 30_000, source: "tick", deps: poll });
  check("30 s on: not due yet — the tick leaves it", t0.runs === 0 && asked.length === 0, t0);
  clock.t = T0 + 61_000;
  const t1 = await advanceDueRuns(admin(db), { budgetMs: 30_000, source: "tick", deps: poll });
  check("61 s on: due — the tick polls the row (one read), still in flight; the run wakes again within a minute",
    t1.runs === 1 && eq(asked, [row.id]) && stepOf(db, id, "a").status === "running" && runOf(db, id).next_wake_at === iso(T0 + 61_000 + 60_000), { t1, wake: runOf(db, id).next_wake_at });
  clock.t = T0 + 122_000;
  const t2 = await advanceDueRuns(admin(db), { budgetMs: 30_000, source: "tick", deps: poll });
  check("the next minute: the provider says done — the tick settles the row whose webhook never came, the step, the run",
    t2.settled >= 1 && eq(asked, [row.id, row.id]) && stepOf(db, id, "a").status === "done" && runOf(db, id).status === "done" &&
    eq(runOf(db, id).outputs, { out: `${OWN}/nohook.mp4+` }) && runOf(db, id).next_wake_at === null, { t2, run: runOf(db, id).status });
}

section = "§G routes";
{
  const { NextRequest } = await import("next/server");
  const tickRoute = await import("@/app/api/workflows/tick/route");
  const post = (auth?: string) =>
    tickRoute.POST(new NextRequest("https://www.realstagram.ai/api/workflows/tick", { method: "POST", headers: auth ? { authorization: auth } : {}, body: '{"source":"cron"}' }));
  delete process.env.WORKFLOWS_TICK_SECRET;
  const unset = await post("Bearer anything");
  process.env.WORKFLOWS_TICK_SECRET = "golden-tick-secret";
  const none = await post();
  const wrong = await post("Bearer golden-tick-secreT");
  const short = await post("Bearer golden");
  process.env.NEXT_PUBLIC_SUPABASE_URL ??= "https://golden.supabase.invalid";
  process.env.SUPABASE_SERVICE_ROLE_KEY ??= "golden-service-key";
  const right = await post("Bearer golden-tick-secret");
  check("tick route: 401 without the env secret, without a bearer, with a wrong one, with a short one",
    [unset, none, wrong, short].every((r) => r.status === 401), [unset, none, wrong, short].map((r) => r.status));
  check("tick route: the right bearer passes the check (here the stubbed network then fails → 500 with words, no detail)",
    right.status === 500 && eq(await right.json(), { error: "the tick failed" }), right.status);
  check("tick route: maxDuration 300 (Fluid compute, as /api/video and the MCP route)", tickRoute.maxDuration === 300);
  const advRoute = await import("@/app/api/workflows/advance/route");
  check("advance route: maxDuration 30 (a 20 s advance)", advRoute.maxDuration === 30);
  const mw = readFileSync(new URL("../src/middleware.ts", import.meta.url), "utf8");
  check("middleware: /api/workflows/tick allow-listed (exactly that path, like /api/cron)", /pathname === "\/api\/workflows\/tick"/.test(mw) && !/startsWith\("\/api\/workflows"\)/.test(mw));
  const cfg = readFileSync(new URL("../next.config.ts", import.meta.url), "utf8");
  check("next.config: ffmpeg + sharp traced for /api/workflows (every route under it), the RunPod webhook, the swap poll",
    ['"/api/workflows"', '"/api/webhooks/runpod"', '"/api/swap/status"'].every((k) => new RegExp(`${k.replace(/[/]/g, "\\/")}: \\["\\.\\/node_modules\\/ffmpeg-static\\/ffmpeg", \\.\\.\\.SHARP_LINUX\\]`).test(cfg)));
  const wan = readFileSync(new URL("../src/lib/wanSettle.ts", import.meta.url), "utf8");
  const swap = readFileSync(new URL("../src/lib/swapSettle.ts", import.meta.url), "utf8");
  check("the settle files: the hook is a DYNAMIC import (no workflow code loads for an ordinary row)",
    [wan, swap].every((f) => f.includes('await import("@/lib/workflows/settleHook")') && !/from "@\/lib\/workflows\/(settleHook|runner)"/.test(f)));
}

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) {
  console.log(fails.map((f) => `  ✗ ${f}`).join("\n"));
  process.exit(1);
}
process.exit(0);
