// Workflows retry golden — slice E1 of the Hairline build (opus5-changes/2026-10-12-hairline/e1/BRIEF.md; docs/HAIRLINE_2026-10.md
// §5.5: the automation agent's real failures — half of a 54-item Image batch died in the prompt writer with "Only 9 s
// were left for the model … the step starts again shortly", and it never started again; ~1 in 7 Wan runs died with "Ran
// out of time sending the files"). Offline, free, NO network (every fetch fails the test), an in-memory database (the
// runner golden's fake, copied: the conditional updates, JSON paths, projections, upserts), no money. REAL: the runner,
// the tick, store.createRun / runView / listChildren / readChildLinks / readJobBriefs, the llm node's own too-little-time
// answer (its start, before anything is fetched or sent), the four system workflows' definitions.
//   A  the defer-and-restart: the llm node's "Only 9 s were left" → the step back to pending at its attempt (never
//      failed, no retry spent, no backoff), the run due at once → the next tick starts it — alone, and as the agent saw it
//      in a batch (one item deferred, the others done, then the tick); the runner's own start floor (no claim at all);
//      a paid node that defers with no row; one that made a row is not deferred
//   B  the one transient retry: an unreachable / timed-out LLM → once more after the backoff, twice → failed; a paid
//      step whose row failed BEFORE the provider got it (the run core's "Ran out of time sending the files") → sent
//      again under its next attempt's ids, nothing billed twice (the first row failed and unsent, the run's cost counts
//      the second only); a row the provider took, or one still pending, is never sent again
//   C  no retry on a refusal or a decline under `on: "transient"`; the Carousel's list (declined + transient) once in
//      all; the four system workflows carry exactly that
//   D  the references on the row: a paid step's row records the character pictures it SENDS (the character step's
//      `references`, matched to the step's own fields) — face only, all of them, none; an instant step gets none
//   E  the children map (store side): items' labels + the keys they gave → the children's params; runView's label and
//      inputs (an item made before E1: the values that differ from the shared ones); readChildLinks → each item's jobs;
//      readJobBriefs → status, the first output, a video's still, the error, the references
//   npx tsx scripts/workflows-retry-golden.mts        exit 0 = all passed; otherwise the failures, exit 1
import type { SupabaseClient } from "@supabase/supabase-js";
import type { NodeDef, NodeRegistry, NodeStartResult, SettledRow, WorkflowDefinition } from "@/lib/workflows/types";

// no network: whatever reaches fetch fails the test
const fetched: string[] = [];
globalThis.fetch = (async (input: RequestInfo | URL) => {
  fetched.push(String(input));
  throw new Error(`unstubbed fetch: ${String(input)}`);
}) as typeof fetch;
delete process.env.CLOUDFLARE_R2_PUBLIC_URL; // own storage = https://storage.realstagram.ai

const runner = await import("@/lib/workflows/runner");
const { advanceDueRuns } = await import("@/lib/workflows/tick");
const { onGenerationSettled } = await import("@/lib/workflows/settleHook");
const store = await import("@/lib/workflows/store");
const ids = await import("@/lib/workflows/ids");
const { WORKFLOW_LIMITS, RetrySpecSchema } = await import("@/lib/workflows/types");
const { llmNode, LLM_DEADLINE_MARGIN_MS, LLM_MIN_CALL_MS } = await import("@/lib/workflows/nodes/llm");
const { RUN_WORDS } = await import("@/lib/models/run");
const { isDeclinedReason } = await import("@/lib/carousel/types");
const { rowSpendUsd } = await import("@/lib/mcp/guard");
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
  // E1: readChildLinks' "generation_id.not.is.null"
  if (op === "not" && raw === "is.null") return (r) => colOf(r, col) !== null;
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

// ── the clock, the ids ───────────────────────────────────────────────────────────────────────────────────────────
const T0 = Date.parse("2026-10-12T10:00:00.000Z");
const clock = { t: T0 };
const iso = (ms: number) => new Date(ms).toISOString();
const UID = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const OWN = "https://storage.realstagram.ai/characters/11111111-1111-4111-8111-111111111111/c0000000-0000-4000-8000-000000000001";
const FACE = `${OWN}/refs/face.jpg`;
const BODY = `${OWN}/refs/body.jpg`;
const EXPR = `${OWN}/refs/expr.jpg`;
const OUTFIT = "https://storage.realstagram.ai/wardrobe/11111111-1111-4111-8111-111111111111/outfit/red.jpg";
const PROP = "https://storage.realstagram.ai/wardrobe/11111111-1111-4111-8111-111111111111/misc/porsche.jpg";
const CLIP = "https://storage.realstagram.ai/uploads/11111111-1111-4111-8111-111111111111/clips/beach.mp4";
const REFS = {
  face: { assetId: "a0000000-0000-4000-8000-0000000000f1", url: FACE },
  body: { assetId: "a0000000-0000-4000-8000-0000000000b1", url: BODY },
  expressions: { assetId: "a0000000-0000-4000-8000-0000000000e1", url: EXPR },
  outfit: { id: "o0000000-0000-4000-8000-000000000001", name: "red dress", url: OUTFIT },
  props: [{ url: PROP, label: "the red Porsche" }],
};

// ── the nodes: the REAL llm node's too-little-time answer, fakes for the rest ─────────────────────────────────────
type Seen = { kind: string; key: string; attempt: number; real?: boolean; res?: Any; extraParams: Any; inputs: Obj };
const seen: Seen[] = [];
const field = (name: string, kind: Any = "text", required = false) => ({ name, label: name, description: "", kind, required });
function mk(kind: string, over: Partial<NodeDef> & Pick<NodeDef, "start">): NodeDef {
  return {
    kind, title: kind, paid: false, timeoutS: 120, maxTimeoutS: 3600, retryable: true, inputs: [], outputs: [],
    estimate: () => ({ usd: 0, estimated: false, text: "free", paidBy: "none" }), ...over,
  };
}
/** the llm step's answer when it HAS the time (null = a prompt) — per test */
let llmPlan: (attempt: number) => NodeStartResult | null = () => null;
/** what a core inserts for a paid step: the deterministic id, the stamp + via + references in params (spend: atlasUsd 0.5) */
async function insertRow(ctx: Any, extra: Row = {}): Promise<{ id: string; error: Any }> {
  const id = ctx.generationId(0);
  const { error } = await ctx.admin.from("generations").insert({
    id, user_id: ctx.userId, status: "processing", mode: "video", provider_job_id: `atlas:p-${id.slice(0, 8)}`, r2_prefix: `generations/${ctx.userId}/${id}`,
    created_at: iso(clock.t), params: { ...ctx.extraParams, wan: true, atlasUsd: 0.5, creditCost: 0 }, ...extra,
  });
  return { id, error };
}
const videoSettle = (rows: SettledRow[]) => {
  const r = rows[0];
  if (r.status === "completed") return { ok: true as const, outputs: { video: r.image_urls?.[0] ?? null } };
  return isDeclinedReason(r.error) ? { ok: false as const, error: r.error ?? "", declined: true } : { ok: false as const, error: r.error ?? "The job failed." };
};
const PAID_FIELDS = ["prompt", "image", "image2", "image3", "outfit", "prop", "mode"].map((n) => field(n));
const NODES: NodeDef[] = [
  {
    ...llmNode,
    // the REAL node when the call would get less than LLM_MIN_CALL_MS (its own deferral, before anything is fetched);
    // with the time, a canned answer (no network) — or the test's plan
    start: async (ctx, w) => {
      const callLeft = ctx.deadlineMs - LLM_DEADLINE_MARGIN_MS - ctx.now();
      if (callLeft < LLM_MIN_CALL_MS) {
        const res = await llmNode.start(ctx, w);
        seen.push({ kind: "llm", key: ctx.stepKey, attempt: ctx.attempt, real: true, res, extraParams: clone(ctx.extraParams), inputs: clone(w) });
        return res;
      }
      const res = llmPlan(ctx.attempt) ?? { ok: true, outputs: { text: `prompt for ${String(w.user)}` }, usd: 0.001 };
      seen.push({ kind: "llm", key: ctx.stepKey, attempt: ctx.attempt, real: false, res, extraParams: clone(ctx.extraParams), inputs: clone(w) });
      return res;
    },
  },
  mk("character", {
    outputs: ["face", "body", "expressions", "outfit", "references"].map((key) => ({ key, type: "json" as const })),
    start: async (ctx, w) => {
      seen.push({ kind: "character", key: ctx.stepKey, attempt: ctx.attempt, extraParams: clone(ctx.extraParams), inputs: clone(w) });
      return { ok: true, outputs: { face: FACE, body: BODY, expressions: EXPR, outfit: OUTFIT, references: clone(REFS) } };
    },
  }),
  // a paid node (a model run): its row carries ctx.extraParams — the stamp, and (E1) the references
  mk("t.paid", {
    paid: true, timeoutS: 3600, inputs: PAID_FIELDS, outputs: [{ key: "video", type: "video" }], onSettle: videoSettle,
    start: async (ctx, w) => {
      seen.push({ kind: "t.paid", key: ctx.stepKey, attempt: ctx.attempt, extraParams: clone(ctx.extraParams), inputs: clone(w) });
      const { id, error } = await insertRow(ctx);
      if (error?.code === "23505") return { ok: false, status: 409, error: "that run was already sent" };
      return { ok: true, generationId: id };
    },
  }),
  // the run core's failures after its row: "late" = ran out of time before the provider got anything (failed, no
  // provider_job_id — RUN_WORDS.late, transient as the model node answers it); "sent" = the provider took it, then it
  // failed; "pending" = submitted, its stamp lost (pending, unstamped) — attempt 2+ sends normally
  mk("t.late", {
    paid: true, timeoutS: 3600, inputs: PAID_FIELDS, outputs: [{ key: "video", type: "video" }], onSettle: videoSettle,
    start: async (ctx, w) => {
      seen.push({ kind: "t.late", key: ctx.stepKey, attempt: ctx.attempt, extraParams: clone(ctx.extraParams), inputs: clone(w) });
      if (ctx.attempt === 1 || w.mode === "always") {
        if (w.mode === "late" || w.mode === "always") {
          await insertRow(ctx, { status: "failed", provider_job_id: null, error: RUN_WORDS.late, completed_at: iso(clock.t) });
          return { ok: false, status: 502, error: RUN_WORDS.late, transient: true };
        }
        if (w.mode === "sent") {
          await insertRow(ctx, { status: "failed", error: "The provider failed the run.", completed_at: iso(clock.t) });
          return { ok: false, status: 502, error: "The provider failed the run.", transient: true };
        }
        if (w.mode === "pending") {
          await insertRow(ctx, { status: "pending", provider_job_id: null });
          return { ok: false, status: 500, error: "The run was submitted but could not be recorded.", transient: true };
        }
      }
      const { id } = await insertRow(ctx);
      return { ok: true, generationId: id };
    },
  }),
  // a paid node that says "too little time" itself: with no row (deferred), or after making one (not deferred)
  mk("t.deferpaid", {
    paid: true, timeoutS: 3600, inputs: PAID_FIELDS, outputs: [{ key: "video", type: "video" }], onSettle: videoSettle,
    start: async (ctx, w) => {
      seen.push({ kind: "t.deferpaid", key: ctx.stepKey, attempt: ctx.attempt, extraParams: clone(ctx.extraParams), inputs: clone(w) });
      if (ctx.deadlineMs - ctx.now() < 60_000) {
        if (w.mode === "row") await insertRow(ctx, { status: "failed", provider_job_id: null, error: "x", completed_at: iso(clock.t) });
        return { ok: false, status: 503, error: "Too little time left to send it; nothing was sent.", transient: true, deferred: true };
      }
      const { id } = await insertRow(ctx);
      return { ok: true, generationId: id };
    },
  }),
];
const REGISTRY: NodeRegistry = Object.fromEntries(NODES.map((n) => [n.kind, n]));
let leaseN = 0;
runner.setRunnerDefaults({ registry: REGISTRY, now: () => clock.t, token: () => `lease-${++leaseN}` });
/** the tick, its settles stubbed (a row the test settles itself; nothing reaches a provider) */
const TICK_DEPS: Any = { settleWan: async () => "inflight", settleSwap: async () => "inflight", isWanRow: () => false, isSwapRow: () => false };
const tick = (db: FakeDb, budgetMs = 290_000) => advanceDueRuns(admin(db), { budgetMs, source: "tick", deps: TICK_DEPS });

// ── helpers ──────────────────────────────────────────────────────────────────────────────────────────────────
const D = (name: string, steps: Any[], outputs: Any[] = []): WorkflowDefinition =>
  ({ name, version: 1, inputs: [{ key: "topic", type: "text" }, { key: "clip", type: "text" }], steps, outputs }) as unknown as WorkflowDefinition;
async function mkRun(db: FakeDb, def: WorkflowDefinition, o: { inputs?: Obj; items?: Obj[]; itemMeta?: Any[]; concurrency?: number } = {}): Promise<string> {
  const run = await store.createRun(admin(db), {
    userId: UID,
    workflow: { id: null, slug: `golden-${def.name}`, name: def.name, version: 1, definition: def },
    inputs: o.inputs ?? {},
    items: o.items ?? null,
    ...(o.itemMeta ? { itemMeta: o.itemMeta } : {}),
    concurrency: o.concurrency ?? null,
    params: { source: "golden" },
    estimate: { usd: 0, llmUsd: 0, paidUsd: 0, estimated: false, items: Math.max(1, o.items?.length ?? 0), steps: [], text: "" },
    now: () => clock.t,
  });
  return run.id;
}
const runOf = (db: FakeDb, id: string) => db.tables.workflow_runs.find((r) => r.id === id)!;
const stepOf = (db: FakeDb, id: string, key: string) => db.tables.workflow_steps.find((s) => s.run_id === id && s.key === key && (s.map_index ?? null) === null)!;
const gensOf = (db: FakeDb, runId: string) => db.tables.generations.filter((g) => g.params?.workflow?.runId === runId);
const kidsOf = (db: FakeDb, pid: string) => db.tables.workflow_runs.filter((r) => r.parent_run_id === pid).sort((a, b) => a.item_index - b.item_index);
const adv = (db: FakeDb, id: string, budgetMs: number, source: "mcp" | "tick" | "ui" | "settle" = "settle") => runner.advanceRun(admin(db), id, { budgetMs, source });
/** a step as it is NOW (a copy: the fake's rows change under a reference) */
const brief = (s: Row) => s && { status: s.status, attempt: s.attempt, error: s.error, claimed_until: s.claimed_until, generation_id: s.generation_id };
/** equal whatever the key order (an item's values come merged over the shared ones) */
const sameKeys = (a: unknown, b: unknown) => {
  const sort = (v: unknown): unknown => (Array.isArray(v) ? v.map(sort) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v as Obj).sort().map((k) => [k, sort((v as Obj)[k])])) : v);
  return eq(sort(a), sort(b));
};
const runBrief = (r: Row) => r && { status: r.status, error: r.error, next_wake_at: r.next_wake_at, lease_token: r.lease_token };
const reset = () => {
  seen.length = 0;
  fetched.length = 0;
  llmPlan = () => null;
  clock.t = T0;
};
async function settleRow(db: FakeDb, rowId: string, o: { url: string } | { error: string }, budgetMs = 100_000): Promise<void> {
  const g = db.tables.generations.find((r) => r.id === rowId)!;
  if ("url" in o) Object.assign(g, { status: "completed", image_urls: [o.url], completed_at: iso(clock.t), error: null });
  else Object.assign(g, { status: "failed", error: o.error, completed_at: iso(clock.t) });
  await onGenerationSettled(admin(db), clone(g) as Any, { budgetMs, source: "golden" });
}
const WRITE = D("write", [{ key: "write", kind: "llm", title: "Write the prompt", with: { user: "$inputs.topic" } }], [{ key: "text", from: "$steps.write.outputs.text" }]);

// ══ A — the defer-and-restart ═══════════════════════════════════════════════════════════════════════════════════
section = "A";
{
  // the agent's case: the step started with 16 s left (the runner's floor for an llm step is 15 s) — the node itself
  // finds 9 s for the call. The step has NO `retry` (the system Image's writer had none): until E1 it FAILED here.
  reset();
  const db = new FakeDb();
  const id = await mkRun(db, WRITE, { inputs: { topic: "gym" } });
  const r = await adv(db, id, 16_000);
  const real = seen.find((x) => x.real)?.res;
  check("A1 the llm node answers it itself: 16 s left → 9 s for the call (16 − the runner's 1.5 − its own 5) → its words, deferred, nothing fetched",
    !!real && real.ok === false && real.deferred === true && /^Only 9 s were left for the model, too little to answer — nothing was sent/.test(real.error) && fetched.length === 0, real);
  const s = stepOf(db, id, "write");
  check("A1 the step: back to pending AT ITS ATTEMPT (0) — never failed, no error, no claim, no backoff (no `retry` on it)",
    s.status === "pending" && s.attempt === 0 && s.error === null && s.claimed_until === null && s.started_at === null && !WRITE.steps[0].retry, brief(s));
  const run = runOf(db, id);
  check("A1 the run: still running, due now (next_wake_at ≤ now), its lease released; the deferral is not counted as a start",
    run.status === "running" && !!run.next_wake_at && Date.parse(run.next_wake_at) <= clock.t && run.lease_token === null && r.started === 0 && r.status === "running", { run: runBrief(run), r });
  clock.t += 60_000;
  const t = await tick(db);
  check("A1 the next tick starts it (the head's share): done at attempt 1, the run done with its output",
    stepOf(db, id, "write").status === "done" && stepOf(db, id, "write").attempt === 1 && runOf(db, id).status === "done" &&
      eq(runOf(db, id).outputs, { text: "prompt for gym" }) && t.runs === 1 && t.started === 1, { step: brief(stepOf(db, id, "write")), run: runBrief(runOf(db, id)), t });
}
{
  // a batch as the agent ran it: the parent admits its items with an even share of a webhook's budget
  reset();
  const db = new FakeDb();
  const def = D("batch", [{ key: "who", kind: "character", with: {} }, { key: "write", kind: "llm", with: { user: "$inputs.topic" } }], [{ key: "text", from: "$steps.write.outputs.text" }]);
  const id = await mkRun(db, def, { items: [{ topic: "a" }, { topic: "b" }, { topic: "c" }] });
  check("A2 a batch with no concurrency given runs 8 at a time (WORKFLOW_LIMITS.defaultConcurrency, E1) — every item admitted at once",
    runOf(db, id).concurrency === 8 && WORKFLOW_LIMITS.defaultConcurrency === 8 && kidsOf(db, id).every((k) => k.concurrency === 8), runOf(db, id).concurrency);
  await adv(db, id, 50_000); // the parent: (50 − 2) s shared → item 1 gets 16 s, the others what is left
  const kids = kidsOf(db, id);
  const w = (k: Row) => stepOf(db, k.id, "write");
  check("A2 one item deferred (its writer pending at attempt 0, its run running and due now), the other two done — no item failed",
    w(kids[0]).status === "pending" && w(kids[0]).attempt === 0 && kids[0].status === "running" && Date.parse(kids[0].next_wake_at) <= clock.t &&
      kids[1].status === "done" && kids[2].status === "done" && !kids.some((k) => k.status === "failed") && runOf(db, id).status === "running",
    kids.map((k) => ({ ...runBrief(k), write: brief(w(k)) })));
  clock.t += 60_000;
  await tick(db);
  const after = kidsOf(db, id);
  check("A2 the next tick: the deferred item done (attempt 1), the batch done with every item's output",
    after.every((k) => k.status === "done") && w(after[0]).attempt === 1 && runOf(db, id).status === "done" &&
      eq(runOf(db, id).outputs, { items: [{ text: "prompt for a" }, { text: "prompt for b" }, { text: "prompt for c" }] }), { parent: runBrief(runOf(db, id)), outputs: runOf(db, id).outputs });
}
{
  // the runner's own floor: less than the step needs → never claimed (the same "time" stop), the run due now
  reset();
  const db = new FakeDb();
  const id = await mkRun(db, WRITE, { inputs: { topic: "beach" } });
  await adv(db, id, 10_000);
  const s = stepOf(db, id, "write");
  check("A3 the runner's floor (10 s < the llm step's 15 s): not claimed at all, the node never called, the run due now",
    s.status === "pending" && s.attempt === 0 && s.started_at === null && seen.length === 0 && Date.parse(runOf(db, id).next_wake_at) <= clock.t && runOf(db, id).status === "running", brief(s));
  clock.t += 60_000;
  await tick(db);
  check("A3 … the next tick starts it", stepOf(db, id, "write").status === "done" && runOf(db, id).status === "done", brief(stepOf(db, id, "write")));
}
{
  // a paid node that defers with no row, and one that made a row first
  reset();
  const db = new FakeDb();
  const id = await mkRun(db, D("deferpaid", [{ key: "gen", kind: "t.deferpaid", with: { prompt: "x" } }]));
  const r = await adv(db, id, 50_000);
  const s = stepOf(db, id, "gen");
  check("A4 a paid node that defers with no row: pending at attempt 0, no row, the run due now, not counted as a (paid) start",
    s.status === "pending" && s.attempt === 0 && gensOf(db, id).length === 0 && r.started === 0 && Date.parse(runOf(db, id).next_wake_at) <= clock.t, { s: brief(s), r });
  clock.t += 60_000;
  await tick(db);
  const s2 = stepOf(db, id, "gen");
  check("A4 … the next tick (120 s for the head) sends it under attempt 1's id", s2.status === "running" && s2.attempt === 1 && s2.generation_id === ids.generationIdFor(s2.id, 1, 0) && gensOf(db, id).length === 1, brief(s2));
  const db2 = new FakeDb();
  const id2 = await mkRun(db2, D("deferpaidrow", [{ key: "gen", kind: "t.deferpaid", with: { prompt: "x", mode: "row" } }]));
  await adv(db2, id2, 50_000);
  check("A4 a paid node that made a row and then says \"deferred\" is NOT deferred: the made-row rule (no retry) → failed",
    stepOf(db2, id2, "gen").status === "failed" && runOf(db2, id2).status === "failed" && gensOf(db2, id2).length === 1, brief(stepOf(db2, id2, "gen")));
}
{
  // a deferral spends no retry: deferred twice, then a transient failure still gets its one retry
  reset();
  const db = new FakeDb();
  const def = D("deferretry", [{ key: "write", kind: "llm", with: { user: "$inputs.topic" }, retry: { on: "transient", times: 1 } }], [{ key: "text", from: "$steps.write.outputs.text" }]);
  const id = await mkRun(db, def, { inputs: { topic: "gym" } });
  await adv(db, id, 16_000);
  await adv(db, id, 16_000);
  const twice = brief(stepOf(db, id, "write"));
  llmPlan = (attempt) => (attempt === 1 ? { ok: false, status: 502, error: "The LLM could not be reached: The operation was aborted due to timeout", transient: true } : null);
  clock.t += 60_000;
  await tick(db);
  const backoff = brief(stepOf(db, id, "write"));
  clock.t += WORKFLOW_LIMITS.retryBackoffMs;
  await tick(db);
  check("A5 deferred twice (still attempt 0), then a timeout at attempt 1 → its one retry → done at attempt 2",
    twice.status === "pending" && twice.attempt === 0 && seen.filter((x) => x.real).length === 2 && backoff.status === "pending" && backoff.attempt === 1 &&
      stepOf(db, id, "write").status === "done" && stepOf(db, id, "write").attempt === 2, { twice, backoff, end: brief(stepOf(db, id, "write")) });
}

// ══ B — the one transient retry ═════════════════════════════════════════════════════════════════════════════════
section = "B";
const RETRY1 = { on: "transient", times: 1 };
const TIMEOUT: NodeStartResult = { ok: false, status: 502, error: "The LLM could not be reached: The operation was aborted due to timeout", transient: true };
{
  reset();
  const db = new FakeDb();
  const id = await mkRun(db, D("b1", [{ key: "write", kind: "llm", with: { user: "$inputs.topic" }, retry: RETRY1 }], [{ key: "text", from: "$steps.write.outputs.text" }]), { inputs: { topic: "gym" } });
  llmPlan = (attempt) => (attempt === 1 ? TIMEOUT : null);
  await adv(db, id, 60_000);
  const s = stepOf(db, id, "write");
  check("B1 an LLM timeout (transient) under retry once: pending at attempt 1, its words kept, not before now + retryBackoffMs; the run wakes then",
    s.status === "pending" && s.attempt === 1 && s.error === TIMEOUT.error && s.claimed_until === iso(clock.t + WORKFLOW_LIMITS.retryBackoffMs) &&
      runOf(db, id).next_wake_at === s.claimed_until && runOf(db, id).status === "running", { s: brief(s), run: runBrief(runOf(db, id)) });
  await tick(db);
  check("B1 … a tick inside the backoff leaves it", stepOf(db, id, "write").status === "pending" && stepOf(db, id, "write").attempt === 1);
  clock.t += WORKFLOW_LIMITS.retryBackoffMs;
  await tick(db);
  check("B1 … after it: sent again, done at attempt 2", stepOf(db, id, "write").status === "done" && stepOf(db, id, "write").attempt === 2 && runOf(db, id).status === "done", brief(stepOf(db, id, "write")));
  // twice → failed (once only)
  reset();
  const db2 = new FakeDb();
  const id2 = await mkRun(db2, D("b2", [{ key: "write", kind: "llm", with: { user: "$inputs.topic" }, retry: RETRY1 }]), { inputs: { topic: "gym" } });
  llmPlan = () => TIMEOUT;
  await adv(db2, id2, 60_000);
  clock.t += WORKFLOW_LIMITS.retryBackoffMs;
  await tick(db2);
  check("B2 the same failure twice → failed at attempt 2 (once only), the run failed in the step's words",
    stepOf(db2, id2, "write").status === "failed" && stepOf(db2, id2, "write").attempt === 2 && runOf(db2, id2).status === "failed" &&
      runOf(db2, id2).error === `Step "write": ${TIMEOUT.error}`, { s: brief(stepOf(db2, id2, "write")), run: runBrief(runOf(db2, id2)) });
}
{
  // a paid step whose row failed BEFORE the provider got it (the run core's "Ran out of time sending the files")
  reset();
  const db = new FakeDb();
  const id = await mkRun(db, D("b3", [{ key: "gen", kind: "t.late", with: { prompt: "x", mode: "late" }, retry: RETRY1 }], [{ key: "video", from: "$steps.gen.outputs.video" }]));
  await adv(db, id, 60_000);
  const s1 = stepOf(db, id, "gen");
  const row1 = db.tables.generations.find((g) => g.id === ids.generationIdFor(s1.id, 1, 0));
  check("B3 \"Ran out of time sending the files\": the row failed and never reached the provider (no provider_job_id) → the step retried (pending at attempt 1)",
    s1.status === "pending" && s1.attempt === 1 && s1.error === RUN_WORDS.late && row1?.status === "failed" && !row1?.provider_job_id, { s: brief(s1), row1: row1 && { status: row1.status, p: row1.provider_job_id } });
  clock.t += WORKFLOW_LIMITS.retryBackoffMs;
  await tick(db);
  const s2 = stepOf(db, id, "gen");
  const row2Id = ids.generationIdFor(s2.id, 2, 0);
  check("B3 … attempt 2 sends it under ITS OWN id (generationIdFor(step, 2)) — a second row, not the first one again",
    s2.status === "running" && s2.attempt === 2 && s2.generation_id === row2Id && row2Id !== row1?.id && gensOf(db, id).length === 2, { s: brief(s2), rows: gensOf(db, id).map((g) => g.id) });
  await tick(db);
  await adv(db, id, 60_000, "mcp");
  check("B3 … more passes while it runs make no third row (the deterministic id; the step is running)", gensOf(db, id).length === 2 && stepOf(db, id, "gen").attempt === 2, gensOf(db, id).length);
  await settleRow(db, row2Id, { url: "https://storage.realstagram.ai/generations/x/v.mp4" });
  const run = runOf(db, id);
  const spend = gensOf(db, id).map((g) => rowSpendUsd({ status: g.status, mode: g.mode, wan: g.params?.wan, atlasUsd: g.params?.atlasUsd } as Any));
  check("B3 … the run done; nothing billed twice: the unsent row counts 0, the run's paid cost = the second row's alone",
    run.status === "done" && eq(spend.sort(), [0, 0.5]) && run.cost.paidUsd === 0.5, { run: runBrief(run), cost: run.cost, spend });
}
for (const [mode, words] of [["sent", "the provider took the row (provider_job_id), then it failed"], ["pending", "the row is still pending (submitted, its stamp lost)"]] as const) {
  reset();
  const db = new FakeDb();
  const id = await mkRun(db, D(`b4-${mode}`, [{ key: "gen", kind: "t.late", with: { prompt: "x", mode }, retry: RETRY1 }]));
  await adv(db, id, 60_000);
  check(`B4 a transient failure whose ${words}: never sent again (the made-row rule) → failed, one row`,
    stepOf(db, id, "gen").status === "failed" && stepOf(db, id, "gen").attempt === 1 && gensOf(db, id).length === 1 && runOf(db, id).status === "failed", brief(stepOf(db, id, "gen")));
}
{
  reset();
  const db = new FakeDb();
  const id = await mkRun(db, D("b5", [{ key: "gen", kind: "t.late", with: { prompt: "x", mode: "always" }, retry: RETRY1 }]));
  await adv(db, id, 60_000);
  clock.t += WORKFLOW_LIMITS.retryBackoffMs;
  await tick(db);
  check("B5 out of time twice → failed at attempt 2; two failed rows, neither sent (nothing billed)",
    stepOf(db, id, "gen").status === "failed" && stepOf(db, id, "gen").attempt === 2 && gensOf(db, id).length === 2 && gensOf(db, id).every((g) => g.status === "failed" && !g.provider_job_id),
    brief(stepOf(db, id, "gen")));
}

// ══ C — no retry on a refusal or a decline; the system workflows ════════════════════════════════════════════════
section = "C";
{
  reset();
  const db = new FakeDb();
  const id = await mkRun(db, D("c1", [{ key: "write", kind: "llm", with: { user: "$inputs.topic" }, retry: RETRY1 }]), { inputs: { topic: "x" } });
  llmPlan = () => ({ ok: false, status: 422, error: "google/gemini-3.8-flash declined this input", refused: true });
  await adv(db, id, 60_000);
  check("C1 an LLM refusal under retry on transient → failed at attempt 1, never sent again", stepOf(db, id, "write").status === "failed" && stepOf(db, id, "write").attempt === 1 && runOf(db, id).status === "failed", brief(stepOf(db, id, "write")));
}
{
  reset();
  const db = new FakeDb();
  const id = await mkRun(db, D("c2", [{ key: "gen", kind: "t.paid", with: { prompt: "x" }, retry: RETRY1 }]));
  await adv(db, id, 60_000);
  await settleRow(db, stepOf(db, id, "gen").generation_id, { error: DECLINED });
  check("C2 a provider decline under retry on transient → failed, no second row", stepOf(db, id, "gen").status === "failed" && gensOf(db, id).length === 1 && runOf(db, id).status === "failed", brief(stepOf(db, id, "gen")));
}
{
  // the Carousel's edits: on: ["declined", "transient"], times 1 — a decline once more, an "out of time" once more, once in all
  reset();
  const db = new FakeDb();
  const LIST = { on: ["declined", "transient"], times: 1 };
  const id = await mkRun(db, D("c3", [{ key: "gen", kind: "t.paid", with: { prompt: "x" }, retry: LIST }]));
  await adv(db, id, 60_000);
  await settleRow(db, stepOf(db, id, "gen").generation_id, { error: DECLINED });
  const after1 = brief(stepOf(db, id, "gen"));
  clock.t += WORKFLOW_LIMITS.retryBackoffMs;
  await tick(db);
  const row2 = stepOf(db, id, "gen").generation_id;
  await settleRow(db, row2, { error: DECLINED });
  check("C3 the list: declined → sent again once (its own row), declined again → failed (once in all)",
    after1.status === "pending" && after1.attempt === 1 && !!row2 && row2 !== gensOf(db, id)[0].id && stepOf(db, id, "gen").status === "failed" && gensOf(db, id).length === 2,
    { after1, end: brief(stepOf(db, id, "gen")) });
  const db2 = new FakeDb();
  const id2 = await mkRun(db2, D("c3b", [{ key: "gen", kind: "t.late", with: { prompt: "x", mode: "late" }, retry: LIST }]));
  await adv(db2, id2, 60_000);
  clock.t += WORKFLOW_LIMITS.retryBackoffMs;
  await tick(db2);
  check("C3 the list: out of time before sending → sent again once", stepOf(db2, id2, "gen").status === "running" && stepOf(db2, id2, "gen").attempt === 2, brief(stepOf(db2, id2, "gen")));
  const ok = RetrySpecSchema.safeParse(LIST).success && RetrySpecSchema.safeParse({ on: "transient", times: 1 }).success;
  const bad = [{ on: [], times: 1 }, { on: ["any"], times: 1 }, { on: ["transient", "declined", "transient"], times: 1 }, { on: "sometimes", times: 1 }].every((x) => !RetrySpecSchema.safeParse(x).success);
  check("C3 RetrySpecSchema: a list of transient / declined (1–2) or one word; an empty list, \"any\" in a list, a longer one, another word → refused", ok && bad);
}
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
      // SD1 (2026-10-15): Seedance's submit is never retried (docs/SEEDANCE25_HANDOFF.md §3 — a lost answer can still be billed)
      const expect = slug === "carousel" && s.key === "edit" ? { on: ["declined", "transient"], times: 1 } : slug === "seedance" && s.key === "video" ? undefined : { on: "transient", times: 1 };
      if (!eq(s.retry, expect)) got.push(`${slug}.${s.key}: ${JSON.stringify(s.retry)}`);
    }
  }
  check("C4 the six system workflows (AR2: + Image · Edit): every llm and paid step retries once on transient (the Carousel's edits: declined + transient; Seedance's submit never), no other step retries",
    got.length === 0 && eq(want, ["video.analysis", "video.video", "image.write", "image.swap", "upscale.upscale", "carousel.read", "carousel.edit",
      ...["describe", "transcribeA", "transcribeB", "transcribeTiebreak", "observe", "listen", "brief", "briefRepair", "write", "video"].map((k) => `seedance.${k}`),
      // AR2 (2026-10-24): Image · Edit — the writer and the edit, once more on transient
      "image-edit.write", "image-edit.edit"]), { want, got });
  let threw: unknown = null;
  try {
    B.assertBuiltinLimits();
  } catch (e) {
    threw = e;
  }
  check("C4 … and builtins.ts's own check pins it (assertBuiltinLimits passes)", threw === null, String(threw));
}

// ══ D — the references on the row ═══════════════════════════════════════════════════════════════════════════════
section = "D";
{
  reset();
  const db = new FakeDb();
  const def = D("d1", [
    { key: "who", kind: "character", with: {} },
    { key: "read", kind: "llm", with: { user: "$steps.who.outputs.face" } },
    { key: "faceOnly", kind: "t.paid", with: { prompt: "x", image: "$steps.who.outputs.face" } },
    { key: "all", kind: "t.paid", with: { prompt: "x", image: "$steps.who.outputs.face", image2: "$steps.who.outputs.body", image3: "$steps.who.outputs.expressions", outfit: "$steps.who.outputs.outfit", prop: PROP } },
    { key: "none", kind: "t.paid", with: { prompt: "x", image: "$inputs.clip" } },
  ]);
  const id = await mkRun(db, def, { inputs: { clip: CLIP } });
  await adv(db, id, 200_000);
  const rowOf = (key: string) => db.tables.generations.find((g) => g.id === stepOf(db, id, key).generation_id);
  check("D1 a paid step that sends the face alone: params.references = { face: { assetId, url } } and nothing else", eq(rowOf("faceOnly")?.params?.references, { face: REFS.face }), rowOf("faceOnly")?.params?.references);
  check("D1 one that sends every picture: face / body / expressions, the outfit { id, name, url }, the props", eq(rowOf("all")?.params?.references, REFS), rowOf("all")?.params?.references);
  check("D1 one that sends none of the character's pictures: no references on its row", !!rowOf("none") && !("references" in rowOf("none")!.params), rowOf("none")?.params);
  check("D1 an instant step (llm) is not given any (its ctx carries the stamp only)", seen.some((x) => x.key === "read") && seen.filter((x) => x.key === "read").every((x) => !("references" in (x.extraParams ?? {}))));
  check("D1 the stamp is still there beside them", rowOf("all")?.params?.workflow?.key === "all" && rowOf("all")?.params?.workflow?.runId === id);
}

// ══ E — the children map (store side) ═══════════════════════════════════════════════════════════════════════════
section = "E";
{
  reset();
  const db = new FakeDb();
  const def = D("e1", [{ key: "who", kind: "character", with: {} }, { key: "gen", kind: "t.paid", with: { prompt: "$inputs.topic", image: "$steps.who.outputs.face" } }]);
  const id = await mkRun(db, def, {
    inputs: { clip: CLIP },
    items: [{ topic: "beach" }, { topic: "gym", clip: `${CLIP}?2` }],
    itemMeta: [{ label: "  post 123   · beach ", keys: ["topic"] }, { label: null, keys: ["topic", "clip"] }],
  });
  const kids = kidsOf(db, id);
  check("E1 createRun: an item's label (one line, trimmed) and the keys it gave → its child's params (no label column — params.label / params.itemKeys)",
    kids[0].params.label === "post 123 · beach" && eq(kids[0].params.itemKeys, ["topic"]) && !("label" in kids[1].params) && eq(kids[1].params.itemKeys, ["topic", "clip"]) &&
      kids.every((k) => k.params.source === "golden") && !("label" in runOf(db, id).params), kids.map((k) => k.params));
  await adv(db, id, 200_000);
  const g0 = stepOf(db, kids[0].id, "gen").generation_id;
  const g1 = stepOf(db, kids[1].id, "gen").generation_id;
  const VID = "https://storage.realstagram.ai/generations/11111111-1111-4111-8111-111111111111/x/output_0.mp4";
  await settleRow(db, g0, { url: VID });
  await settleRow(db, g1, { error: "The model could not render it." });
  const view = store.runView(runOf(db, id) as Any, [], await store.listChildren(admin(db), id));
  check("E1 runView: each child's label and its own inputs (the keys it gave), in item order",
    view.children?.length === 2 && view.children[0].label === "post 123 · beach" && eq(view.children[0].inputs, { topic: "beach" }) &&
      view.children[1].label === null && sameKeys(view.children[1].inputs, { topic: "gym", clip: `${CLIP}?2` }), view.children);
  const links = await store.readChildLinks(admin(db), kids.map((k) => k.id));
  check("E1 readChildLinks: each item → the jobs its steps linked", eq(links.get(kids[0].id), [g0]) && eq(links.get(kids[1].id), [g1]), [...links.entries()]);
  const jobs = await store.readJobBriefs(admin(db), UID, [g0, g1, "not-a-uuid"]);
  check("E1 readJobBriefs: status, the first output, a video's still beside it, the references; a failed one its words and no url",
    eq(jobs.get(g0), { id: g0, status: "completed", url: VID, posterUrl: `${VID}.poster.jpg`, error: null, references: { face: REFS.face } }) &&
      eq(jobs.get(g1), { id: g1, status: "failed", url: null, posterUrl: null, error: "The model could not render it.", references: { face: REFS.face } }) && jobs.size === 2,
    [...jobs.values()]);
  const theirs = await store.readJobBriefs(admin(db), OTHER, [g0, g1]);
  check("E1 readJobBriefs: another user's jobs are not read", theirs.size === 0);
  // a child made before E1 (no itemKeys): the values that differ from the batch's shared ones
  const old = (await store.listChildren(admin(db), id)).map((c) => ({ ...c, params: { source: "golden" } }));
  const oldView = store.runView(runOf(db, id) as Any, [], old as Any);
  check("E2 a child made before E1 (no itemKeys, no label): its inputs = the values that differ from the shared ones",
    eq(oldView.children?.[0].inputs, { topic: "beach" }) && sameKeys(oldView.children?.[1].inputs, { topic: "gym", clip: `${CLIP}?2` }) && oldView.children?.[0].label === null, oldView.children);
}

check("Z no fetch went anywhere", fetched.length === 0, fetched);
console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) {
  for (const f of fails) console.log(`  FAIL ${f}`);
  process.exit(1);
}
process.exit(0);
