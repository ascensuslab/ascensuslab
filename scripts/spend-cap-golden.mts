// Spend caps golden — hardening H2 (2026-10-24; opus5-changes/2026-10-24-hardening/h2/NOTES.md; docs/WORKFLOWS.md
// "Spend caps (H2)", docs/MCP_CHEATSHEET.md). ONE per-user daily cap on what the APP's keys spend (LLM, GPU, the prompt writer), session and MCP alike. Offline, free, NO network (every fetch
// fails the test), no real database (fakes; the runner's in-memory one, copied from workflows-runner-golden.mts).
//   A  every model runs (Daniel, 2026-10-25: the curated-only rule removed): the catalog has no gate; max_tokens up to
//      200,000 again (the step's bound and the field's)
//   B  the worst case: the llm estimate's worstUsd (no max_tokens → 32,000; given → it; a reference → the priciest curated
//      model) while the shown usd keeps its 1,024; estimateAppWorstUsd (items × steps, an unknown map × 50, key-paid steps
//      out, a skipped step out); estimateRun's answer unchanged
//   C  the arithmetic and the words (pure): appRowUsd (the user's key never counted; a workflow row's writer money left to
//      its step), appStepUsd (usdOnRow on or off: the same cost), appCapRefusal (what was asked, what is left, the reset),
//      appCapWaits, untilReset
//   D  the database: claimAppSpend over claim_app_spend (ok · cap → the words · cap only because of open claims → defer · an
//      error → defer · no rpc → unchecked · $0 → no call); before the migration (the function missing): the soft cap read,
//      the rows' and steps' queries, the decision; readAppCap; appRoomRefusal (the worst asked only once read; fails
//      open); release / settle
//   E  the claim lifecycle through the REAL runner: an llm step claims its worst case on its RESOLVED inputs, starts, its row
//      carries the real usd (usdOnRow on: outputs.usd; off: usd) and only then is the claim released; refused → never
//      started, failed with the words (not retried); deferred → back to pending at its attempt; a free step claims nothing;
//      the run route answers 402 with the words before createRun; run_workflow refuses before the token's guard
//   F  write_video_prompt: both claims (the token's, the app's) CHARGED at the call's real cost — settle_spend +
//      settle_app_spend; the estimate when the call throws; the app cap refusing → nothing analysed, the token's claim freed
//   npx tsx scripts/spend-cap-golden.mts        exit 0 = all passed; otherwise the failures, exit 1
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { NodeDef, NodeRegistry, WorkflowDefinition } from "@/lib/workflows/types";
import type { WanJob } from "@/lib/wan/types";

// no network: whatever reaches fetch fails the test
globalThis.fetch = (async (input: RequestInfo | URL) => {
  throw new Error(`unstubbed fetch: ${String(input)}`);
}) as typeof fetch;
delete process.env.CLOUDFLARE_R2_PUBLIC_URL; // own storage = https://storage.realstagram.ai
process.env.OPENROUTER_API_KEY ??= "golden-not-a-key"; // the llm node's "not configured" check must not be what refuses

const cat = await import("@/lib/workflows/llmCatalog");
const app = await import("@/lib/appSpend");
const est = await import("@/lib/workflows/estimate");
const { llmNode, llmFieldProblems } = await import("@/lib/workflows/nodes/llm");
const { registry } = await import("@/lib/workflows/nodes");
const { BUILTINS } = await import("@/lib/workflows/builtins");
const runner = await import("@/lib/workflows/runner");
const { createRun } = await import("@/lib/workflows/store");
const { validateDefinition } = await import("@/lib/workflows/validate");
const { presetValuesFor } = await import("@/lib/workflows/presets");
const handlers = await import("@/app/api/workflows/_lib/handlers");
const guardLib = await import("@/lib/mcp/guard");
const { writeVideoPrompt, PROMPT_EST_USD } = await import("@/lib/mcp/tools/prompt");
const { registerWorkflows } = await import("@/lib/mcp/tools/workflows");
const { McpRefusal } = await import("@/lib/mcp/types");
const { estSwapUsd, gpuUsd } = await import("@/lib/pricing");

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
const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;

const UID = "11111111-1111-4111-8111-111111111111";
const TID = "33333333-3333-4333-8333-333333333333";
const NOW = new Date("2026-10-24T20:48:00.000Z"); // 3 h 12 min before 00:00 UTC
const T0 = NOW.getTime();
const clock = { t: T0 };
const iso = (ms: number) => new Date(ms).toISOString();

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

const DEFAULT = cat.DEFAULT_LLM;
const OWN = `https://storage.realstagram.ai/uploads/${UID}`;
const WORDS_RE = {
  asked: /needs up to \$/,
  left: /is left today/,
  reset: /It resets at 00:00 UTC \(in /,
};

// ── A. every model runs ─────────────────────────────────────────────────────────────────────────────────────────
section = "A";
{
  const c = cat as Obj;
  check("A1 the catalog has no run gate (Daniel, 2026-10-25: \"any model can be run\")",
    ["isRunnableLlm", "isCuratedLlm", "llmNotRunnable", "runnableLlmProblems", "SYSTEM_PINNED_LLMS"].every((k) => !(k in c)));
  check("A2 max_tokens: 200,000 passes, 200,001 is refused in words (the bound before H2)",
    llmFieldProblems({ user: "x", max_tokens: 200000 }).length === 0 &&
      llmFieldProblems({ user: "x", max_tokens: 200001 }).some((p) => p.field === "max_tokens" && p.message === "max_tokens must be a whole number from 1 to 200000."),
    llmFieldProblems({ user: "x", max_tokens: 200001 }));
  const mt = llmNode.inputs.find((f) => f.name === "max_tokens");
  check("A3 the field's bound is 200,000", mt?.max === 200000, mt);
}

// ── B. the worst case ───────────────────────────────────────────────────────────────────────────────────────────
section = "B";
{
  const L = (w: Obj) => llmNode.estimate(w);
  const e1 = L({ user: "x".repeat(400) });
  check("B1 no max_tokens: the SHOWN usd still at 1,024 out (unchanged), worstUsd at the 32,000 ceiling",
    e1.usd === cat.estimateLlmUsd(DEFAULT, { promptChars: 400 }).usd && near(e1.worstUsd!, cat.estimateLlmUsd(DEFAULT, { promptChars: 400, maxTokens: 32000 }).usd) && e1.worstUsd! > e1.usd, e1);
  const e2 = L({ user: "x".repeat(400), max_tokens: 8192 });
  check("B2 max_tokens given: shown and worst both at it", e2.usd === e2.worstUsd && e2.usd === cat.estimateLlmUsd(DEFAULT, { promptChars: 400, maxTokens: 8192 }).usd, e2);
  const top = Math.max(...cat.listLlmModels().map((m) => cat.worstLlmUsd(m, { promptChars: 1 })));
  const e3 = L({ model: "$inputs.model", user: "x" });
  check("B3 a model given as a reference: worstUsd = the priciest curated model's (Claude Opus 5.5: $20 / M out)",
    near(e3.worstUsd!, top) && near(top, cat.worstLlmUsd("anthropic/claude-opus-5.5", { promptChars: 1 })) && near(cat.worstAnyCuratedLlmUsd({ promptChars: 1 }), top), { e3, top });
  check("B4 the default's ceiling: 32,000 × $3.75 / M = $0.12 out", near(cat.worstLlmUsd(DEFAULT, {}), 0.12), cat.worstLlmUsd(DEFAULT, {}));
  check("B5 a step with a reference text: the worst still prices the completion", near(L({ user: "$steps.a.outputs.text" }).worstUsd!, 0.12));

  // a run: items × steps; an unknown map × 50; a skipped step and a key-paid step out
  const WAN = "alibaba/wan-3.0-prime/reference-to-video";
  const def = {
    name: "W", version: 1, inputs: [{ key: "q", type: "text", required: false }],
    steps: [
      { key: "a", kind: "llm", with: { user: "hi" } },
      { key: "g", kind: "gpu", with: { worker: "qwen21-bfs", canvas: "$inputs.q", steps: 80, batch: 1 } },
      { key: "skip", kind: "llm", when: false, with: { user: "never" } },
      { key: "m", kind: "llm", map: "$steps.a.outputs.json", with: { user: "$item" } },
      { key: "v", kind: "model", with: { model: WAN, prompt: "x", resolution: "720p", duration: 5 } },
    ],
    outputs: [],
  } as unknown as WorkflowDefinition;
  const items = [{ q: "1" }, { q: "2" }, { q: "3" }];
  const wa = cat.worstLlmUsd(DEFAULT, { promptChars: 2 });
  const wm = cat.worstLlmUsd(DEFAULT, { promptChars: 0 });
  const g = registry.gpu.estimate({ worker: "qwen21-bfs", canvas: null, steps: 80, batch: 1 });
  const v = registry.model.estimate({ model: WAN, prompt: "x", resolution: "720p", duration: 5 });
  const worst = est.estimateAppWorstUsd(def, {}, items, registry);
  check("B6 the GPU step is app-paid ($0.064 at 80 steps), the Wan step the user's key", g.paidBy === "app" && near(g.usd, estSwapUsd(80, 1)) && v.paidBy === "key" && v.usd > 0, { g, v });
  check("B7 estimateAppWorstUsd = 3 items × (llm worst + GPU + 50 × the map's llm worst); the skipped step and the key-paid step out",
    near(worst, Math.round(3 * (wa + g.usd + 50 * wm) * 1e6) / 1e6), { worst, want: 3 * (wa + g.usd + 50 * wm) });
  const shown = est.estimateRun(def, {}, items, registry);
  const ea = cat.estimateLlmUsd(DEFAULT, { promptChars: 2 }).usd;
  const em = cat.estimateLlmUsd(DEFAULT, { promptChars: 0 }).usd;
  check("B8 estimateRun unchanged: its app figure = 3 × (llm at 1,024 + GPU + 1 × the map's llm), no worst-case key in its answer",
    near(shown.llmUsd, Math.round(3 * (ea + g.usd + em) * 1e6) / 1e6) && !("appWorstUsd" in shown) && shown.steps.every((s) => !("worstUsd" in s)), shown);
  check("B9 a run with no app-paid step: worst 0", est.estimateAppWorstUsd({ ...def, steps: [def.steps[4]] } as WorkflowDefinition, {}, [], registry) === 0);
  const vid = BUILTINS.video as WorkflowDefinition;
  const vw = est.estimateAppWorstUsd(vid, {}, [], registry);
  check("B10 builtin:video's worst case (its analysis at the ceiling): ≈ $0.12 — 100 items fit a $25 day", vw > 0.1 && vw < 0.2 && vw * 100 < 25, vw);
  const iw = est.estimateAppWorstUsd(BUILTINS.image as WorkflowDefinition, {}, [], registry);
  check("B11 builtin:image's: the writer at its 8,192 + the GPU's $0.064 ≈ $0.095 — 100 items fit too", iw > 0.08 && iw < 0.12 && iw * 100 < 25, iw);
}

// ── C. the arithmetic and the words (pure) ──────────────────────────────────────────────────────────────────────
section = "C";
{
  const R = (o: Obj) => app.appRowUsd(o as Any);
  const ROWS: [string, Obj, number][] = [
    ["a swap settled: GPU 150 s + its writer (an MCP swap: no workflow)", { status: "completed", mode: "swap", gpuSeconds: 150, swapSteps: 80, swapBatch: 1, promptUsd: 0.004 }, gpuUsd(150) + 0.004],
    ["a swap a WORKFLOW made: the GPU only (its llm step counts the writer)", { status: "completed", mode: "swap", gpuSeconds: 150, swapSteps: 80, swapBatch: 1, promptUsd: 0.004, wfRun: "run-1" }, gpuUsd(150)],
    ["a swap in flight: estSwapUsd(80, 2)", { status: "processing", mode: "swap", swapSteps: 80, swapBatch: 2 }, estSwapUsd(80, 2)],
    ["a swap failed before the GPU: its writer only", { status: "failed", mode: "swap", swapSteps: 40, swapBatch: 1, promptUsd: 0.003 }, 0.003],
    ["a swap heard by params.swap alone", { status: "pending", mode: null, swapSteps: 40, swapBatch: 1 }, estSwapUsd(40, 1)],
    ["a Wan video (MCP): the analysis only — the Atlas money is the user's key", { status: "completed", mode: "video", atlasUsd: 1.26, analysisUsd: 0.0123 }, 0.0123],
    ["a Wan video a workflow made: 0 (the analysis is its llm step's)", { status: "completed", mode: "model", atlasUsd: 1.26, analysisUsd: 0.0123, wfRun: "run-2" }, 0],
    ["an upscale: 0 (the user's key)", { status: "completed", mode: "upscale", upscale: { engine: "byteplus" }, atlasUsd: 0.03 }, 0],
    ["a row with GPU seconds (any mode)", { status: "completed", mode: "model", gpuSeconds: 10 }, gpuUsd(10)],
    ["numbers as strings", { status: "completed", mode: "video", analysisUsd: "0.01", gpuSeconds: "5" }, 0.01 + gpuUsd(5)],
    ["garbage → 0", { status: "completed", mode: "video", analysisUsd: -1, gpuSeconds: "x", promptUsd: {} }, 0],
  ];
  for (const [i, [name, row, want]] of ROWS.entries()) check(`C${i + 1} appRowUsd: ${name} = ${want.toFixed(5)}`, near(R(row), want), R(row));
  const S = (o: Obj) => app.appStepUsd(o as Any);
  check("C12 appStepUsd: an llm step with usdOnRow (usd 0, outputs.usd 0.0042) = 0.0042 — usdOnRow does not hide it", near(S({ usd: 0, kind: "llm", outUsd: 0.0042 }), 0.0042));
  check("C13 … without usdOnRow (usd 0.0042, outputs.usd 0) = 0.0042 — the same cost", near(S({ usd: 0.0042, kind: "llm", outUsd: 0 }), 0.0042));
  check("C14 a map parent (outputs.usd a list) = 0; another kind's outputs.usd is not read; its usd is", S({ usd: 0, kind: "llm", outUsd: [0.1, 0.2] }) === 0 && S({ usd: 0, kind: "script", outUsd: 5 }) === 0 && near(S({ usd: "0.5", kind: "script" }), 0.5));

  const st = (capUsd: number, spentUsd: number, openUsd = 0) => ({ capUsd, spentUsd, openUsd });
  check("C15 fits: under, and exactly up to the cap (float dust too)", app.appCapRefusal(st(25, 10), 1, "LLM step", NOW) === null && app.appCapRefusal(st(25, 24.88, 0), 0.12, "LLM step", NOW) === null &&
    app.appCapRefusal(st(0.3, 0.1 + 0.2), 0, "x", NOW) === null);
  const w = app.appCapRefusal(st(25, 24.95), 0.12, "LLM step", NOW);
  check("C16 over: the words — what was asked, what is left, the cap, what is spent, the reset, nothing sent",
    w === "This LLM step needs up to $0.120 of the app's LLM and GPU budget, and $0.050 is left today: the budget is $25.00 a day and $24.95 is spent or committed since 00:00 UTC. It resets at 00:00 UTC (in 3 h 12 min). Nothing was sent.", w);
  const w2 = app.appCapRefusal(st(25, 24.8, 0.15), 0.12, "GPU job", NOW);
  check("C17 open claims are named (\"in steps still running\") and counted as committed", !!w2 && /\$24\.95 is spent or committed since 00:00 UTC \(\$0\.150 of it in steps still running\)/.test(w2) && /This GPU job needs up to \$0\.120/.test(w2), w2);
  const w3 = app.appCapRefusal(st(25, 30), 1, "run", NOW, app.RUN_REFUSED_TAIL);
  check("C18 already over: $0 left; a run's tail", !!w3 && /and \$0 is left today/.test(w3) && w3.endsWith("Nothing was run — run fewer items, or after the reset."), w3);
  check("C19 a $0 cap refuses any spend, allows $0", !!app.appCapRefusal(st(0, 0), 0.01, "prompt", NOW) && app.appCapRefusal(st(0, 0), 0, "prompt", NOW) === null);
  check("C20 a bad ask → refused in words (NaN, negative, Infinity)", [NaN, -1, Infinity].every((x) => /^Could not price this LLM step/.test(app.appCapRefusal(st(25, 0), x, "LLM step", NOW) ?? "")));
  check("C21 appCapWaits: refused only because of open claims → wait; over on settled spend alone → not; fits → not",
    app.appCapWaits(st(25, 24.8, 0.15), 0.12) && !app.appCapWaits(st(25, 24.95, 0.15), 0.12) && !app.appCapWaits(st(25, 1, 0), 0.12) && !app.appCapWaits(st(25, 24.95, 0), 0.12));
  check("C22 appLeftUsd: cap − spent − open, never below 0", app.appLeftUsd(st(25, 20, 1)) === 4 && app.appLeftUsd(st(1, 2, 0)) === 0);
  const u = (s: string) => app.untilReset(new Date(s));
  check("C23 untilReset: 20:48 → 3 h 12 min · 21:00 → 3 h · 23:59:30 → 1 min · 00:00 → 24 h · 23:15 → 45 min",
    u("2026-10-24T20:48:00Z") === "3 h 12 min" && u("2026-10-24T21:00:00Z") === "3 h" && u("2026-10-24T23:59:30Z") === "1 min" && u("2026-10-24T00:00:00Z") === "24 h" && u("2026-10-24T23:15:00Z") === "45 min",
    [u("2026-10-24T20:48:00Z"), u("2026-10-24T21:00:00Z"), u("2026-10-24T23:59:30Z"), u("2026-10-24T00:00:00Z"), u("2026-10-24T23:15:00Z")]);
  check("C24 the select reads JSON paths only (never the whole params / outputs)", !/(^|[ ,])(params|outputs)([ ,]|$)/.test(app.APP_SPEND_SELECT + "," + app.APP_STEP_SELECT) &&
    app.APP_SPEND_SELECT.includes("wfRun:params->workflow->>runId") && app.APP_STEP_SELECT.includes("outUsd:outputs->usd"));
  // the migration file: the SQL mirrors the TS's constants
  const sql = readFileSync(fileURLToPath(new URL("../supabase/phase-bo-app-spend-cap.sql", import.meta.url)), "utf8");
  check("C25 phase-bo: the header, the default $25 (= DEFAULT_APP_CAP_USD), the GPU rate (= gpuUsd(1)), the app's TTL ask in range",
    sql.includes("FOR DANIEL TO REVIEW AND RUN") && sql.includes("app_daily_cap_usd numeric not null default 25.00") && app.DEFAULT_APP_CAP_USD === 25 &&
      sql.includes("coalesce(cap, 25.00)") && near(gpuUsd(1), 0.00044) && (sql.match(/\* 0\.00044/g) ?? []).length >= 2 &&
      app.APP_CLAIM_TTL_MS / 1000 >= 60 && app.APP_CLAIM_TTL_MS / 1000 <= 3600 && sql.includes("create index concurrently if not exists workflow_steps_app_spend_idx"));
}

// ── D. the database ─────────────────────────────────────────────────────────────────────────────────────────────
section = "D";
type RpcLog = [string, Obj][];
function rpcDb(answers: Record<string, (args: Obj) => { data: unknown; error: unknown }>, base: Any = {}): { db: Any; log: RpcLog } {
  const log: RpcLog = [];
  base.rpc = async (fn: string, args: Obj) => {
    log.push([fn, clone(args)]);
    const a = answers[fn];
    return a ? a(args) : { data: null, error: { code: "PGRST202", message: `Could not find the function public.${fn}` } };
  };
  return { db: base, log };
}
const capAnswer = (cap: number, spent: number, open: number) => () => ({ data: { ok: false, reason: "cap", cap_usd: cap, spent_usd: spent, open_usd: open }, error: null });
{
  const ok = rpcDb({ claim_app_spend: () => ({ data: { ok: true, reason: null, claim_id: "claim-1", cap_usd: 25, spent_usd: 1, open_usd: 0.12 }, error: null }) });
  const a1 = await app.claimAppSpend(ok.db, UID, 0.12, "LLM step", "step-1", NOW);
  check("D1 a claim that fits → its id; the call: user, the ask, what, the step, a 600 s TTL", eq(a1, { ok: true, claimId: "claim-1" }) &&
    eq(ok.log, [["claim_app_spend", { p_user: UID, p_usd: 0.12, p_what: "LLM step", p_ref: "step-1", p_ttl_seconds: 600 }]]), { a1, log: ok.log });
  const capd = rpcDb({ claim_app_spend: capAnswer(25, 24.95, 0) });
  const a2 = await app.claimAppSpend(capd.db, UID, 0.12, "LLM step", "step-1", NOW);
  check("D2 over the cap → refused, not deferred, the words (the figures without this claim)", !a2.ok && !a2.defer && a2.error === app.appCapRefusal({ capUsd: 25, spentUsd: 24.95, openUsd: 0 }, 0.12, "LLM step", NOW), a2);
  const a3 = await app.claimAppSpend(rpcDb({ claim_app_spend: capAnswer(25, 24.8, 0.15) }).db, UID, 0.12, "LLM step", null, NOW);
  check("D3 over only because of other starts' open claims → deferred (wait for them)", !a3.ok && a3.defer && /in steps still running/.test(a3.error), a3);
  const a4 = await app.claimAppSpend(rpcDb({ claim_app_spend: () => ({ data: null, error: { code: "XX000", message: "the database is down" } }) }).db, UID, 0.12, "LLM step", null, NOW);
  check("D4 an error → deferred, nothing sent, the words", !a4.ok && a4.defer && /could not be checked \(the database is down\), so nothing was sent/.test(a4.error), a4);
  const thrower = rpcDb({}, {});
  thrower.db.rpc = async () => { throw new Error("socket hang up"); };
  const a4b = await app.claimAppSpend(thrower.db, UID, 0.12, "LLM step", null, NOW);
  check("D5 a throw → deferred too (never thrown on)", !a4b.ok && a4b.defer && /socket hang up/.test(a4b.error), a4b);
  const noRpc = await app.claimAppSpend({} as SupabaseClient, UID, 0.12, "LLM step", null, NOW);
  const proxy = new Proxy({}, { get: () => { throw new Error("golden: touched"); } }) as SupabaseClient;
  check("D6 a client without rpc (a golden's fake, a Proxy that throws) → not checked", eq(noRpc, { ok: true, claimId: null }) && eq(await app.claimAppSpend(proxy, UID, 0.12, "x", null, NOW), { ok: true, claimId: null }));
  const zero = rpcDb({});
  const bad = await app.claimAppSpend(zero.db, UID, NaN, "x", null, NOW);
  check("D7 $0 → no call at all; a bad ask → refused, not deferred", eq(await app.claimAppSpend(zero.db, UID, 0, "x", null, NOW), { ok: true, claimId: null }) && zero.log.length === 0 &&
    !bad.ok && !bad.defer && zero.log.length === 0, bad);

  // before the migration: the function missing → the best-effort read (no claim)
  const seed = (cap: unknown) => {
    const db = new FakeDb();
    db.tables.profiles = cap === undefined ? [] : [{ id: UID, app_daily_cap_usd: cap }];
    db.tables.generations = [
      { id: "g1", user_id: UID, status: "completed", mode: "swap", created_at: "2026-10-24T10:00:00.000Z", params: { swap: { steps: 80, batch: 1 }, gpuSeconds: 100, promptMeta: { usd: 0.004 }, workflow: { runId: "r1" } } },
      { id: "g2", user_id: UID, status: "completed", mode: "video", created_at: "2026-10-24T11:00:00.000Z", params: { wan: {}, atlasUsd: 1.0, analysisUsd: 0.01 } },
      { id: "g3", user_id: UID, status: "completed", mode: "video", created_at: "2026-10-23T23:00:00.000Z", params: { analysisUsd: 5 } }, // yesterday
      { id: "g4", user_id: "someone-else", status: "completed", mode: "video", created_at: "2026-10-24T11:00:00.000Z", params: { analysisUsd: 5 } },
    ];
    db.tables.workflow_steps = [
      { id: "s1", user_id: UID, kind: "llm", usd: 0, outputs: { usd: 0.004, text: "…" }, generation_id: null, finished_at: "2026-10-24T10:00:00.000Z" },
      { id: "s2", user_id: UID, kind: "llm", usd: 0.003, outputs: { usd: 0 }, generation_id: null, finished_at: "2026-10-24T10:01:00.000Z" },
      { id: "s3", user_id: UID, kind: "script", usd: 0, outputs: { usd: 9 }, generation_id: null, finished_at: "2026-10-24T10:02:00.000Z" },
      { id: "s4", user_id: UID, kind: "llm", usd: 0.5, outputs: null, generation_id: null, finished_at: "2026-10-23T22:00:00.000Z" }, // yesterday
      { id: "s5", user_id: UID, kind: "gpu", usd: 0, outputs: null, generation_id: "g1", finished_at: "2026-10-24T10:03:00.000Z" },
      { id: "s6", user_id: UID, kind: "llm", usd: 0, outputs: null, generation_id: null, finished_at: null }, // running
    ];
    return db;
  };
  const want = gpuUsd(100) + 0.01 + 0.004 + 0.003;
  const spent = await app.readAppSpentToday(admin(seed(null)), UID, NOW);
  check("D8 the best-effort sum: today's rows (app part; the workflow swap's writer left to its step) + today's steps without a row (usd + an llm step's outputs.usd); yesterday, another user, a script's outputs.usd, a running step out",
    near(spent, want), { spent, want });
  const sq = seed(0.1);
  const { db: miss, log: missLog } = rpcDb({}, sq);
  const f1 = await app.claimAppSpend(miss, UID, 0.05, "LLM step", "s", NOW);
  check("D9 the function missing: the soft cap (0.1) + the sum decide → refused with the words, no claim recorded",
    !f1.ok && !f1.defer && f1.error === app.appCapRefusal({ capUsd: 0.1, spentUsd: Math.round(want * 1e6) / 1e6, openUsd: 0 }, 0.05, "LLM step", NOW) && eq(missLog.map((x) => x[0]), ["claim_app_spend"]), f1);
  const f2 = await app.claimAppSpend(rpcDb({}, seed(0.1)).db, UID, 0.03, "LLM step", "s", NOW);
  check("D10 … a smaller ask fits → allowed, claimId null (nothing to release)", eq(f2, { ok: true, claimId: null }), f2);
  check("D11 the steps' query: finished since 00:00 UTC, no row, llm or usd > 0", sq.ors.includes("kind.eq.llm,usd.gt.0"));
  check("D12 readAppCap: none / null / garbage → $25; 40 → 40; \"12.5\" → 12.5; 0 → 0",
    (await app.readAppCap(admin(seed(undefined)), UID)) === 25 && (await app.readAppCap(admin(seed(null)), UID)) === 25 && (await app.readAppCap(admin(seed("x")), UID)) === 25 &&
      (await app.readAppCap(admin(seed(40)), UID)) === 40 && (await app.readAppCap(admin(seed("12.5")), UID)) === 12.5 && (await app.readAppCap(admin(seed(0)), UID)) === 0);
  const noColumn = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: { code: "42703", message: "column profiles.app_daily_cap_usd does not exist" } }) }) }) }) } as unknown as SupabaseClient;
  check("D13 readAppCap before the migration (no column) → the default $25, never a throw", (await app.readAppCap(noColumn, UID)) === 25);

  // the run's check
  let asked = 0;
  const worst = () => (asked++, 0.12);
  check("D14 appRoomRefusal without rpc → null, the worst never computed", (await app.appRoomRefusal({} as SupabaseClient, UID, worst, "run", NOW)) === null && asked === 0);
  const over = rpcDb({ app_spend_status: () => ({ data: { spent_usd: 24.95, open_usd: 0, cap_usd: 25 }, error: null }) });
  const r1 = await app.appRoomRefusal(over.db, UID, worst, "run", NOW);
  check("D15 the run's worst case over what is left → the words with the run's tail; one read (app_spend_status), no claim",
    r1 === app.appCapRefusal({ capUsd: 25, spentUsd: 24.95, openUsd: 0 }, 0.12, "run", NOW, app.RUN_REFUSED_TAIL) && asked === 1 && eq(over.log, [["app_spend_status", { p_user: UID }]]), r1);
  const fits = rpcDb({ app_spend_status: () => ({ data: { spent_usd: 1, open_usd: 0.5, cap_usd: 25 }, error: null }) });
  check("D16 … that fits → null", (await app.appRoomRefusal(fits.db, UID, 0.12, "run", NOW)) === null);
  const down = rpcDb({ app_spend_status: () => ({ data: null, error: { code: "XX000", message: "down" } }) });
  check("D17 the budget unreadable → null (fails open: each step's claim still decides); a worst that throws → null",
    (await app.appRoomRefusal(down.db, UID, 0.12, "run", NOW)) === null && (await app.appRoomRefusal(fits.db, UID, () => { throw new Error("x"); }, "run", NOW)) === null);
  const missStatus = rpcDb({}, seed(0.1));
  const r2 = await app.appRoomRefusal(missStatus.db, UID, 0.05, "run", NOW);
  check("D18 the function missing → the best-effort figures decide", !!r2 && WORDS_RE.asked.test(r2) && WORDS_RE.reset.test(r2), r2);

  // release / settle
  const rs = rpcDb({ release_app_spend: () => ({ data: { released: true }, error: null }), settle_app_spend: () => ({ data: { settled: true }, error: null }) });
  const rel = await app.releaseAppSpend(rs.db, UID, "c1");
  const set = await app.settleAppSpend(rs.db, UID, "c2", 0.0123);
  check("D19 release / settle: their calls and answers", rel && set && eq(rs.log, [["release_app_spend", { p_user: UID, p_claim: "c1" }], ["settle_app_spend", { p_user: UID, p_claim: "c2", p_usd: 0.0123 }]]), rs.log);
  check("D20 … never throw: no rpc / an error / the function missing → false", !(await app.releaseAppSpend({} as SupabaseClient, UID, "c")) && !(await app.settleAppSpend(rpcDb({}).db, UID, "c", 1)) &&
    !(await app.settleAppSpend(thrower.db, UID, "c", 1)));
  // the runner's claim helper on the real nodes
  const free = rpcDb({});
  const fr = await app.claimStepAppSpend(free.db, UID, registry.template, {}, "s", NOW);
  check("D21 claimStepAppSpend: a free node claims nothing (no call); a key-paid model step neither", eq(fr, { ok: true, claimId: null }) && free.log.length === 0 &&
    app.stepAppWorstUsd(registry.model, { model: "alibaba/wan-3.0-prime/reference-to-video", prompt: "x", resolution: "720p", duration: 5 }) === null);
  check("D22 stepAppWorstUsd: the llm node's worst; the GPU node's estimate", near(app.stepAppWorstUsd(registry.llm, { user: "hi" })!, cat.worstLlmUsd(DEFAULT, { promptChars: 2 })) &&
    near(app.stepAppWorstUsd(registry.gpu, { worker: "qwen21-bfs", steps: 80, batch: 1 })!, estSwapUsd(80, 1)));
  check("D23 appWhatOf: llm → \"LLM step\", gpu → \"GPU job\"", app.appWhatOf("llm") === "LLM step" && app.appWhatOf("gpu") === "GPU job");
}

// ── E. the runner, the run route, run_workflow ──────────────────────────────────────────────────────────────────
section = "E";
{
  const claims: Obj[] = [];
  const releases: { claimId: string; steps: Row[] }[] = [];
  let answer: (ask: number) => Any = () => ({ ok: true, claimId: "app-1" });
  let current: FakeDb | null = null;
  const appSpend = {
    claim: async (_a: SupabaseClient, userId: string, node: Pick<NodeDef, "estimate" | "kind">, inputs: Obj, stepId: string, now: Date) => {
      const ask = app.stepAppWorstUsd(node, inputs);
      claims.push({ userId, kind: node.kind, inputs: clone(inputs), stepId, ask, now: now.toISOString() });
      if (ask === null || ask <= 0) return { ok: true as const, claimId: null };
      return answer(ask);
    },
    release: async (_a: SupabaseClient, _u: string, claimId: string) => {
      releases.push({ claimId, steps: clone(current!.tables.workflow_steps) });
      return true;
    },
  };
  const starts: Obj[] = [];
  const field = (name: string, kind: Any = "text", required = true) => ({ name, label: name, description: "", kind, required });
  const fakeLlm: NodeDef = {
    kind: "llm", title: "LLM", paid: false, timeoutS: 120, maxTimeoutS: 300, retryable: true,
    inputs: [field("user"), field("usdOnRow", "boolean", false)], outputs: [{ key: "text", type: "text" }, { key: "usd", type: "number" }],
    estimate: (w) => llmNode.estimate(w), // the REAL estimate: its worstUsd is what is claimed
    // what nodes/llm.ts's start answers for a call that cost $0.0042 (usdOnRow: on the output; off: on the step)
    start: async (ctx, w) => {
      starts.push({ stepId: ctx.stepId, w: clone(w) });
      return w.usdOnRow === true ? { ok: true, outputs: { text: "hi", usd: 0.0042 }, usd: 0 } : { ok: true, outputs: { text: "hi", usd: 0 }, usd: 0.0042 };
    },
  };
  const fakeFree: NodeDef = {
    kind: "t.free", title: "free", paid: false, timeoutS: 60, maxTimeoutS: 60, retryable: true, inputs: [field("text")], outputs: [{ key: "text", type: "text" }],
    estimate: () => ({ usd: 0, estimated: false, text: "free", paidBy: "none" }),
    start: async (ctx, w) => (starts.push({ stepId: ctx.stepId, w: clone(w) }), { ok: true, outputs: { text: `${w.text}!` } }),
  };
  const REG: NodeRegistry = { llm: fakeLlm, "t.free": fakeFree };
  let leaseN = 0;
  const deps = { registry: REG, now: () => clock.t, token: () => `lease-${++leaseN}`, appSpend };
  const defOf = (usdOnRow: boolean, retry = false) => ({
    name: "One call", version: 1, inputs: [{ key: "q", type: "text", required: true }],
    steps: [{ key: "a", kind: "llm", with: { user: "$inputs.q", usdOnRow }, ...(retry ? { retry: { on: "any", times: 2 } } : {}) }],
    outputs: [{ key: "out", from: "$steps.a.outputs.text" }],
  }) as unknown as WorkflowDefinition;
  const go = async (def: WorkflowDefinition, inputs: Obj) => {
    const db = new FakeDb();
    current = db;
    const run = await createRun(admin(db), {
      userId: UID, workflow: { id: null, slug: "golden", name: def.name, version: 1, definition: def }, inputs, items: null, concurrency: null,
      characterId: null, params: { source: "golden" }, stopAfter: null, estimate: { usd: 0, llmUsd: 0, paidUsd: 0, estimated: false, items: 1, steps: [], text: "" }, now: () => clock.t,
    });
    await runner.advanceRun(admin(db), run.id, { budgetMs: 60_000, source: "ui", deps });
    return { db, id: run.id, step: db.tables.workflow_steps.find((s) => s.run_id === run.id && s.key === "a")!, run: db.tables.workflow_runs.find((r) => r.id === run.id)! };
  };
  const reset = () => { claims.length = 0; releases.length = 0; starts.length = 0; answer = () => ({ ok: true, claimId: "app-1" }); };

  const Q = "Q".repeat(400);
  reset();
  const on = await go(defOf(true), { q: Q });
  const ask = cat.worstLlmUsd(DEFAULT, { promptChars: 400 });
  check("E1 an llm step claims its worst case on its RESOLVED inputs (the 400-character text), the step's id, the user — once, before it starts",
    claims.length === 1 && claims[0].kind === "llm" && claims[0].userId === UID && claims[0].stepId === on.step.id && (claims[0].inputs as Obj).user === Q &&
      near(claims[0].ask as number, ask) && starts.length === 1, { claims, ask });
  check("E2 usdOnRow ON: the step is done, its usd 0 and its outputs.usd $0.0042 — the cap's step sum reads $0.0042",
    on.step.status === "done" && on.step.usd === 0 && on.step.outputs.usd === 0.0042 && near(app.appStepUsd({ usd: on.step.usd, kind: on.step.kind, outUsd: on.step.outputs.usd }), 0.0042), on.step);
  const relOn = releases[0];
  const atRelease = relOn?.steps.find((s) => s.id === on.step.id);
  check("E3 the claim is released once, AFTER the step's row carries the real cost (the worst case gives way to $0.0042)",
    releases.length === 1 && relOn.claimId === "app-1" && atRelease?.status === "done" && atRelease?.outputs?.usd === 0.0042, releases.map((r) => ({ c: r.claimId, s: r.steps.map((x) => x.status) })));
  check("E4 the run is done", on.run.status === "done", on.run.status);
  reset();
  const off = await go(defOf(false), { q: Q });
  check("E5 usdOnRow OFF: usd $0.0042 on the step, outputs.usd 0 — the same $0.0042 in the cap's sum; released after",
    off.step.status === "done" && off.step.usd === 0.0042 && off.step.outputs.usd === 0 && near(app.appStepUsd({ usd: off.step.usd, kind: "llm", outUsd: off.step.outputs.usd }), 0.0042) &&
      releases.length === 1 && releases[0].steps.find((s) => s.id === off.step.id)?.usd === 0.0042, off.step);

  reset();
  const WORDS = app.appCapRefusal({ capUsd: 25, spentUsd: 24.95, openUsd: 0 }, ask, "LLM step", NOW)!;
  answer = () => ({ ok: false, defer: false, error: WORDS });
  const no = await go(defOf(true, true), { q: Q });
  check("E6 refused: the node never starts; the step fails with the cap's words — not retried even under retry: any; nothing to release",
    starts.length === 0 && no.step.status === "failed" && no.step.error === WORDS && no.step.attempt === 1 && claims.length === 1 && releases.length === 0, no.step);
  check("E7 … the run fails with them (\"Step \\\"a\\\": This LLM step needs up to …\")", no.run.status === "failed" && no.run.error === `Step "a": ${WORDS}`.slice(0, 600), no.run.error);

  reset();
  answer = () => ({ ok: false, defer: true, error: "others still running" });
  const wait = await go(defOf(true), { q: Q });
  check("E8 deferred (others' claims in the way, or the budget unreadable): back to pending at its attempt, the node not started, the run alive and due",
    starts.length === 0 && wait.step.status === "pending" && wait.step.attempt === 0 && wait.run.status === "running" && !!wait.run.next_wake_at && releases.length === 0, { step: wait.step, run: { status: wait.run.status, next: wait.run.next_wake_at } });
  answer = () => ({ ok: true, claimId: "app-2" });
  current = wait.db;
  await runner.advanceRun(admin(wait.db), wait.id, { budgetMs: 60_000, source: "tick", deps });
  const again = wait.db.tables.workflow_steps.find((s) => s.id === wait.step.id)!;
  check("E9 … the next pass claims again, starts it, releases after", again.status === "done" && again.attempt === 1 && starts.length === 1 && releases.length === 1 && releases[0].claimId === "app-2", again);

  reset();
  const freeDef = { name: "Free", version: 1, inputs: [], steps: [{ key: "a", kind: "t.free", with: { text: "x" } }], outputs: [] } as unknown as WorkflowDefinition;
  const fr = await go(freeDef, {});
  check("E10 a free step: asked, no ask (null), started, nothing to release", claims.length === 1 && claims[0].ask === null && starts.length === 1 && releases.length === 0 && fr.step.status === "done");

  // the run route (session): any model runs; 402 for a run that does not fit (before createRun)
  const WFID = "aaaaaaaa-0000-4000-8000-000000000001";
  const created: unknown[] = [];
  let room: (worst: () => number | Promise<number>) => Promise<string | null> = async () => null;
  const roomAsked: number[] = [];
  const given = (def: Obj) => ({
    requireUser: async () => ({ id: UID }),
    admin: () => ({}) as SupabaseClient,
    registry: () => registry,
    builtins: () => BUILTINS,
    getWorkflow: async () => ({ id: WFID, user_id: UID, slug: "pricey", name: def.name, version: 1, definition: def, created_by: "user", created_at: iso(T0), updated_at: iso(T0), archived_at: null }),
    loadWorkflowResolver: async () => () => null,
    validateDefinition,
    presetValuesFor,
    savedLooks: async () => new Map(),
    estimateRun: est.estimateRun,
    estimateAppWorst: est.estimateAppWorstUsd,
    appRoom: async (_a: SupabaseClient, _u: string, worst: () => number | Promise<number>) => room(async () => { const w = await worst(); roomAsked.push(w); return w; }),
    quoteRun: async (_a: unknown, _u: string, e: unknown) => e,
    createRun: async (...a: unknown[]) => { created.push(a); throw new Error("golden: createRun must not be reached"); },
    now: () => T0,
  });
  const post = async (def: Obj, body: Obj) => {
    const res = await handlers.runWorkflowRoute(new Request("http://local/run", { method: "POST", body: JSON.stringify(body) }), { params: Promise.resolve({ id: WFID }) }, given(def) as Any);
    return { status: res.status, body: (await res.json()) as Any };
  };
  const pricey = { name: "Pricey", version: 1, inputs: [], steps: [{ key: "a", kind: "llm", with: { model: "openai/o1-pro", user: "Say hi." } }], outputs: [] };
  const p1 = await post(pricey, { dryRun: true });
  check("E11 the run route: an llm step on any model of the catalog (o1-pro) is not refused for its model — the dry run answers; nothing created",
    p1.status === 200 && created.length === 0, p1);
  const fine = { name: "Fine", version: 1, inputs: [], steps: [{ key: "a", kind: "llm", with: { user: "Say hi." } }], outputs: [] };
  room = async (worst) => app.appCapRefusal({ capUsd: 25, spentUsd: 24.95, openUsd: 0 }, await worst(), "run", NOW, app.RUN_REFUSED_TAIL);
  const p3 = await post(fine, {});
  check("E12 a run whose worst case does not fit → 402 with the words, asked with the run's worst case; createRun never reached",
    p3.status === 402 && WORDS_RE.asked.test(p3.body.error) && WORDS_RE.left.test(p3.body.error) && WORDS_RE.reset.test(p3.body.error) && p3.body.error.endsWith(app.RUN_REFUSED_TAIL) &&
      roomAsked.length === 1 && near(roomAsked[0], cat.worstLlmUsd(DEFAULT, { promptChars: 7 })) && created.length === 0, { p3, roomAsked });
  roomAsked.length = 0;
  const p4 = await post(fine, { dryRun: true });
  check("E13 a dry run is not budget-checked (it spends nothing): 200, the room not asked", p4.status === 200 && p4.body.dryRun === true && roomAsked.length === 0, p4.status);
  room = async () => null;
  const p5 = await post(fine, {});
  check("E14 a run that fits → on to createRun", created.length === 1 && p5.status === 500, p5.status);

  // run_workflow (MCP): the real guard over a fake with rpc; the engine's pieces real where pure
  const g = rpcDb({
    claim_spend: () => ({ data: { ok: true, reason: null, claim_id: "tok-claim", cap_usd: null, spent_usd: 0, cap_left_usd: null, in_flight: 0, max_in_flight: null }, error: null }),
    release_spend: () => ({ data: { released: true }, error: null }),
    app_spend_status: () => ({ data: { spent_usd: 24.95, open_usd: 0, cap_usd: 25 }, error: null }),
  });
  const guard = guardLib.createGuard(g.db, { userId: UID, tokenId: TID, tokenName: "golden", capUsd: null, maxInFlight: null, paused: false }, () => NOW);
  const mcpCreated: unknown[] = [];
  const server = new McpServer({ name: "golden", version: "0" });
  registerWorkflows(server, { userId: UID, tokenId: TID, tokenName: "golden", admin: g.db, guard, deadlineMs: Date.now() + 280_000 } as Any, {
    registry: () => registry,
    builtins: () => BUILTINS,
    validateDefinition,
    estimateRun: est.estimateRun,
    estimateAppWorst: est.estimateAppWorstUsd,
    quoteRun: async (_a: unknown, _u: string, e: unknown) => e,
    presetValuesFor,
    savedLooks: async () => new Map(),
    resolveWorkflowRef: async () => null,
    getRun: async () => null,
    createRun: async (...a: unknown[]) => { mcpCreated.push(a); throw new Error("golden: createRun must not be reached"); },
    freshId: () => "bbbbbbbb-0000-4000-8000-000000000001",
    now: () => T0,
  } as Any);
  const [ta, tb] = InMemoryTransport.createLinkedPair();
  await server.connect(ta);
  const client = new Client({ name: "golden-client", version: "0" });
  await client.connect(tb);
  const callTool = async (args: Obj) => (await client.callTool({ name: "run_workflow", arguments: args })) as Any;
  const textOf = (r: Any) => (r.content ?? []).map((c: Any) => c.text ?? "").join("");
  const m1 = await callTool({ definition: pricey, dry_run: true });
  check("E15 run_workflow: any model of the catalog (o1-pro) is not refused for its model — the dry run answers", m1.isError !== true, textOf(m1));
  g.log.length = 0;
  const m2 = await callTool({ definition: fine, allow_repeat: true });
  check("E16 run_workflow: a run that does not fit today's app budget → the words; checked BEFORE the token's guard (no claim made), nothing created",
    m2.isError === true && WORDS_RE.asked.test(textOf(m2)) && textOf(m2).includes(app.RUN_REFUSED_TAIL) && eq(g.log.map((x) => x[0]), ["app_spend_status"]) && mcpCreated.length === 0, { t: textOf(m2), log: g.log });
  await client.close();
  await server.close();
}

// ── F. write_video_prompt: charged, not left to expire ─────────────────────────────────────────────────────────
section = "F";
{
  const GOLD = fileURLToPath(new URL("../src/lib/wan/golden/", import.meta.url));
  const cases = JSON.parse(readFileSync(GOLD + "cases.json", "utf8")) as { name: string; job: WanJob }[];
  const job = { ...cases.find((c) => c.name.startsWith("01"))!.job, clip: `${OWN}/clip.mp4` } as unknown as WanJob;
  let appClaim: Obj = { ok: true, reason: null, claim_id: "app-c", cap_usd: 25, spent_usd: 0, open_usd: 0.01 };
  let settleFn = true;
  const mk = () =>
    rpcDb({
      claim_spend: () => ({ data: { ok: true, reason: null, claim_id: "tok-c", cap_usd: 2, spent_usd: 0.01, cap_left_usd: 1.99, in_flight: 0, max_in_flight: null }, error: null }),
      claim_app_spend: () => ({ data: appClaim, error: null }),
      ...(settleFn ? { settle_spend: () => ({ data: { settled: true }, error: null }) } : {}),
      settle_app_spend: () => ({ data: { settled: true }, error: null }),
      release_spend: () => ({ data: { released: true }, error: null }),
      release_app_spend: () => ({ data: { released: true }, error: null }),
    });
  let analyses = 0;
  let analyze: () => Promise<Any> = async () => ({
    result: { model: DEFAULT, usd: 0.0123, analysis: { people: [{ id: "p1", description: "a woman", on_screen: "throughout" }], assignments: [], keep: [], notes: [], changes: [], description: "", problems: [] }, bodies: [], checks: [] },
    seconds: 5,
  });
  const deps = {
    build: async () => ({ job, characterId: "c", blockers: [], references: {} }) as Any,
    analyze: async () => (analyses++, analyze()),
  };
  const run = async () => {
    const f = mk();
    const guard = guardLib.createGuard(f.db, { userId: UID, tokenId: TID, tokenName: "golden", capUsd: 2, maxInFlight: null, paused: false }, () => NOW);
    const ctx = { userId: UID, tokenId: TID, tokenName: "golden", admin: f.db, guard, deadlineMs: Date.now() + 200_000 } as Any;
    const out = await writeVideoPrompt(ctx, { clip_url: `${OWN}/clip.mp4`, character_id: "c" } as Any, deps).then((r) => ({ r }), (e: unknown) => ({ e }));
    return { ...f, out, guard };
  };
  const a = await run();
  const fns = a.log.map((x) => x[0]);
  check("F1 the token's claim and the app's claim, each for $0.01, before the call",
    eq(fns.slice(0, 2), ["claim_spend", "claim_app_spend"]) && a.log[0][1].p_usd === PROMPT_EST_USD && a.log[1][1].p_usd === PROMPT_EST_USD && a.log[1][1].p_what === "prompt" && analyses === 1, a.log);
  const set = a.log.filter((x) => x[0].startsWith("settle"));
  check("F2 after the call BOTH are charged at its real cost ($0.0123): settle_spend (the token's — counted for the rest of the UTC day) + settle_app_spend; nothing released",
    eq(set, [["settle_spend", { p_user: UID, p_claim: "tok-c", p_usd: 0.0123 }], ["settle_app_spend", { p_user: UID, p_claim: "app-c", p_usd: 0.0123 }]]) && !fns.some((f) => f.startsWith("release")) &&
      guardLib.openClaims(a.guard).length === 0, a.log);
  check("F3 the preview itself answers (the charge does not change it)", "r" in a.out && (a.out.r as Obj).analysis !== undefined, "e" in a.out ? String(a.out.e) : "");
  analyze = async () => { throw new Error("the model timed out"); };
  const b = await run();
  check("F4 the call throws → both charged at the estimate ($0.01: it may have been billed), the error passes through",
    "e" in b.out && /timed out/.test(String(b.out.e)) && eq(b.log.filter((x) => x[0].startsWith("settle")).map((x) => [x[0], x[1].p_usd]), [["settle_spend", 0.01], ["settle_app_spend", 0.01]]), b.log);
  analyze = async () => ({ result: { model: DEFAULT, usd: 0.0123, analysis: { people: [], assignments: [], keep: [], notes: [], changes: [], description: "", problems: [] }, bodies: [], checks: [] }, seconds: 5 });
  appClaim = { ok: false, reason: "cap", cap_usd: 25, spent_usd: 24.995, open_usd: 0 };
  analyses = 0;
  const c = await run();
  const cErr = "e" in c.out ? (c.out.e as Error) : null;
  check("F5 the app's cap refuses → McpRefusal in the words, nothing analysed, the token's claim released at once (no settle)",
    cErr instanceof McpRefusal && cErr.message === app.appCapRefusal({ capUsd: 25, spentUsd: 24.995, openUsd: 0 }, 0.01, "prompt", NOW) && analyses === 0 &&
      eq(c.log.map((x) => x[0]), ["claim_spend", "claim_app_spend", "release_spend"]), { e: String(cErr), log: c.log });
  appClaim = { ok: true, reason: null, claim_id: "app-c", cap_usd: 25, spent_usd: 0, open_usd: 0.01 };
  settleFn = false;
  const d = await run();
  check("F6 before phase-bo (settle_spend missing): the token's claim is left to expire as before (not released), the app's settled",
    !d.log.some((x) => x[0] === "release_spend") && d.log.some((x) => x[0] === "settle_spend") && d.log.some((x) => x[0] === "settle_app_spend") && guardLib.openClaims(d.guard).length === 0, d.log);
  settleFn = true;
  // a guard createGuard did not make (a golden's fake): no app claim, nothing settled — today's behaviour for the fakes
  const fakeGuard = { assertCanSpend: async () => {}, assertSlot: async () => {}, stamp: () => ({ via: { token: TID, tokenName: "g", at: NOW.toISOString() } }), budget: async () => ({ capUsd: null, spentTodayUsd: 0, inFlight: 0, maxInFlight: null, paused: false }) };
  analyses = 0;
  const e = await writeVideoPrompt({ userId: UID, tokenId: TID, tokenName: "g", admin: {} as SupabaseClient, guard: fakeGuard, deadlineMs: Date.now() + 200_000 } as Any, { clip_url: `${OWN}/clip.mp4`, character_id: "c" } as Any, deps).then(() => true, () => false);
  check("F7 a fake guard (no client behind it): the preview runs, no app claim is attempted", e && analyses === 1 && guardLib.guardSpendCtx(fakeGuard as Any) === null);
}

console.log(`\n${pass}/${pass + fails.length} spend-cap checks ${fails.length ? "— FAILED:" : "passed"}`);
for (const f of fails) console.log(`  FAIL ${f}`);
process.exit(fails.length ? 1 : 0);
