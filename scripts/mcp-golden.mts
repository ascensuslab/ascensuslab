// MCP auth golden (opus5-changes/2026-10-02-mcp, slice auth) — offline, free, NO network, NO database: every
// Supabase call goes to an in-memory fake that records the query (table, columns, filters) and answers from
// the fixtures below. Nothing here touches a real token.
//   A  tokens: the format (rs_ + 32 base64url), uniqueness, the sha256 hex (a known vector), the shape check
//   B  guard arithmetic (pure): every row kind's spend (Wan, upscale, swap — in flight, completed, failed),
//      the cap (under, equal, over, $0, none, paused, a bad estimate, float dust), the in-flight limit, the UTC day
//   C  createGuard over the fake: the exact queries (user, day start, params.via.token, statuses, 24 h window),
//      paging past 1,000 rows, no read when paused / uncapped, fail CLOSED on a read error, stamp()
//   D  checkToken / resolveToken: malformed (no read), unknown, revoked, inactive, no profile row, numeric caps,
//      the table missing (42P01 / PGRST205), read errors throw; OF1 (2026-11-05): the token's ACCOUNT's owner-id set
//      (ownerIds — one read of account_file_owners; a seat's token = the team's set; the allowlist missing → [account];
//      unread → OwnerIdsUnread, the route's 503)
//   E  create / rotate / update / revoke / touch: only the hash (+ the hint) is stored, the defaults, the
//      10-token limit, a hash collision retried, every input refusal, rotate's order (new first, then the old
//      revoked) and what it carries, scoped by user, touch never throws
//   F  the server's instructions (Daniel's two sentences)
//   G  the budget tools through a real SDK Client ↔ McpServer (in-memory transport): tools/list, get_budget,
//      wan_price (+ a schema refusal), a guard refusal surfacing as isError with its words
//   H  the route's HTTP plumbing (src/lib/mcp/http.ts) STATELESS: the SDK's StreamableHTTPClientTransport
//      against a handler that builds a fresh server + transport per request — initialize, tools/list and
//      tools/call each on a new server; JSON answers, no session id; GET / DELETE → 405; a broken server → 500
//   npx tsx scripts/mcp-golden.mts        exit 0 = all passed; otherwise the failures, exit 1
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";

const auth = await import("@/lib/mcp/auth");
const guardLib = await import("@/lib/mcp/guard");
const { McpRefusal, MCP_INSTRUCTIONS } = await import("@/lib/mcp/types");
const { registerBudget } = await import("@/lib/mcp/tools/budget");
const { gpuUsd, estSwapUsd } = await import("@/lib/pricing");
const { McpServer } = await import("@modelcontextprotocol/sdk/server/mcp.js");
const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
const { InMemoryTransport } = await import("@modelcontextprotocol/sdk/inMemory.js");
const { StreamableHTTPClientTransport } = await import("@modelcontextprotocol/sdk/client/streamableHttp.js");
const { mcpMethodNotAllowed, serveMcpPost } = await import("@/lib/mcp/http");

type Obj = Record<string, unknown>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const ROOT = new URL("..", import.meta.url).pathname;

let pass = 0;
const fails: string[] = [];
function check(name: string, ok: boolean, detail = ""): void {
  if (ok) pass++;
  else fails.push(`${name}${detail ? ` — ${detail}` : ""}`);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? ` — ${detail}` : ""}`);
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
async function rejects(p: Promise<unknown>): Promise<Error | null> {
  try {
    await p;
    return null;
  } catch (e) {
    return e as Error;
  }
}

// ── the fake admin client ─────────────────────────────────────────────────────
type Q = {
  table: string;
  op: "select" | "insert" | "update";
  cols?: string;
  opts?: Obj;
  values?: unknown;
  returning?: string;
  filters: unknown[][];
  single?: "maybe" | "single";
  range?: [number, number];
  order?: string;
};
type Answer = { data?: unknown; error?: { code?: string; message: string } | null; count?: number | null };
function fakeDb(handler: (q: Q) => Answer): { db: SupabaseClient; log: Q[] } {
  const log: Q[] = [];
  const from = (table: string) => {
    const q: Q = { table, op: "select", filters: [] };
    const run = () => {
      log.push(q);
      const r = handler(q);
      return { data: r.data ?? null, error: r.error ?? null, count: r.count ?? null };
    };
    const b: Any = {
      select(cols: string, opts?: Obj) {
        if (q.op === "select") {
          q.cols = cols;
          q.opts = opts;
        } else q.returning = cols;
        return b;
      },
      insert(v: unknown) {
        q.op = "insert";
        q.values = v;
        return b;
      },
      update(v: unknown) {
        q.op = "update";
        q.values = v;
        return b;
      },
      eq: (c: string, v: unknown) => (q.filters.push(["eq", c, v]), b),
      gte: (c: string, v: unknown) => (q.filters.push(["gte", c, v]), b),
      in: (c: string, v: unknown) => (q.filters.push(["in", c, v]), b),
      is: (c: string, v: unknown) => (q.filters.push(["is", c, v]), b),
      not: (c: string, op: string, v: unknown) => (q.filters.push(["not", c, op, v]), b),
      order: (c: string) => ((q.order = c), b),
      range: (a: number, z: number) => ((q.range = [a, z]), b),
      maybeSingle: () => ((q.single = "maybe"), Promise.resolve(run())),
      single: () => ((q.single = "single"), Promise.resolve(run())),
      then: (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve(run()).then(res, rej),
    };
    return b;
  };
  return { db: { from } as unknown as SupabaseClient, log };
}
const has = (q: Q, ...f: unknown[]) => q.filters.some((x) => eq(x, f));

const UID = "11111111-1111-4111-8111-111111111111";
const TID = "22222222-2222-4222-8222-222222222222";

// ── A. tokens ────────────────────────────────────────────────────────────────
{
  const many = Array.from({ length: 1000 }, () => auth.newRawToken());
  check("A1 1000 new tokens all match rs_ + 32 base64url", many.every((t) => /^rs_[A-Za-z0-9_-]{32}$/.test(t) && t.length === 35));
  check("A2 1000 new tokens all different", new Set(many).size === 1000);
  check("A3 TOKEN_RE accepts every new token", many.every((t) => auth.isTokenShape(t)));
  check(
    "A4 hashToken = sha256 hex (the 'abc' vector)",
    auth.hashToken("abc") === "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
  );
  const t = many[0];
  check("A5 hashToken(token) = sha256 of the whole token, 64 hex", auth.hashToken(t) === createHash("sha256").update(t).digest("hex") && /^[0-9a-f]{64}$/.test(auth.hashToken(t)));
  check("A6 two tokens → two hashes", auth.hashToken(many[0]) !== auth.hashToken(many[1]));
  const bad = ["", "not-a-token", "rs_", `rs_${"A".repeat(31)}`, `rs_${"A".repeat(33)}`, `RS_${"A".repeat(32)}`, `rs_${"A".repeat(31)}+`,
    `rs_${"A".repeat(31)}/`, `rs_${"A".repeat(31)}=`, ` rs_${"A".repeat(32)}`, `rs_${"A".repeat(32)}\n`, `xx_${"A".repeat(32)}`];
  check("A7 malformed shapes refused", bad.every((b) => !auth.isTokenShape(b)), bad.filter((b) => auth.isTokenShape(b)).join(" | "));
  check("A8 non-strings refused", [null, undefined, 42, {}, ["rs_"]].every((v) => !auth.isTokenShape(v)));
}

// ── B. guard arithmetic ──────────────────────────────────────────────────────
const { rowSpendUsd, sumSpend, spendRefusal, slotRefusal, utcDayStart } = guardLib;
const ROWS: { name: string; row: Any; usd: number }[] = [
  { name: "Wan completed", row: { status: "completed", mode: "video", wan: true, atlasUsd: 0.306, analysisUsd: 0.0123 }, usd: 0.3183 },
  { name: "Wan failed (Gemini spent, Atlas not)", row: { status: "failed", mode: "video", wan: true, atlasUsd: 0.306, analysisUsd: 0.01 }, usd: 0.01 },
  { name: "Wan in flight (committed)", row: { status: "processing", mode: "video", wan: true, atlasUsd: 0.63, analysisUsd: 0 }, usd: 0.63 },
  { name: "Wan pending, analysis null", row: { status: "pending", mode: "video", wan: true, atlasUsd: 1.26, analysisUsd: null }, usd: 1.26 },
  { name: "upscale completed", row: { status: "completed", mode: "upscale", upscale: { engine: "byteplus" }, atlasUsd: 0.03 }, usd: 0.03 },
  { name: "upscale failed", row: { status: "failed", mode: "upscale", upscale: { engine: "byteplus" }, atlasUsd: 0.03 }, usd: 0 },
  { name: "upscale heard without mode", row: { status: "processing", mode: null, upscale: { engine: "byteplus" }, atlasUsd: 0.045 }, usd: 0.045 },
  { name: "swap completed (gpuSeconds 150 + Gemini)", row: { status: "completed", mode: "swap", gpuSeconds: 150, swapSteps: 80, swapBatch: 1, promptUsd: 0.004 }, usd: gpuUsd(150) + 0.004 },
  { name: "swap pending (estimate 80 steps × 2)", row: { status: "pending", mode: "swap", gpuSeconds: null, swapSteps: 80, swapBatch: 2, promptUsd: null }, usd: estSwapUsd(80, 2) },
  { name: "swap failed before RunPod (Gemini only)", row: { status: "failed", mode: "swap", swapSteps: 40, swapBatch: 1, promptUsd: 0.003 }, usd: 0.003 },
  { name: "swap failed after 20 GPU s", row: { status: "failed", mode: "swap", gpuSeconds: 20, swapSteps: 40, swapBatch: 1 }, usd: gpuUsd(20) },
  { name: "swap heard without mode (params.swap)", row: { status: "processing", mode: null, swapSteps: 40, swapBatch: 1 }, usd: estSwapUsd(40, 1) },
  { name: "numbers as strings", row: { status: "completed", mode: "video", wan: true, atlasUsd: "0.5", analysisUsd: "0.01" }, usd: 0.51 },
  { name: "garbage → 0", row: { status: "completed", mode: "video", wan: true, atlasUsd: -1, analysisUsd: "x" }, usd: 0 },
];
for (const [i, r] of ROWS.entries()) check(`B${i + 1} rowSpendUsd: ${r.name} = ${r.usd.toFixed(4)}`, near(rowSpendUsd(r.row), r.usd), String(rowSpendUsd(r.row)));
const SUM = ROWS.reduce((s, r) => s + r.usd, 0);
check("B15 sumSpend = the sum of the rows", near(sumSpend(ROWS.map((r) => r.row)), Math.round(SUM * 1e6) / 1e6), `${sumSpend(ROWS.map((r) => r.row))} vs ${SUM}`);
{
  const st = (capUsd: number | null, spentTodayUsd: number, paused = false) => ({ capUsd, spentTodayUsd, paused });
  check("B16 no cap → allowed", spendRefusal(st(null, 999, false), 5, "video") === null);
  check("B17 under the cap → allowed", spendRefusal(st(2, 1, false), 0.5, "video") === null);
  check("B18 exactly up to the cap → allowed", spendRefusal(st(2, 1.5, false), 0.5, "video") === null);
  const over = spendRefusal(st(2, 1.5, false), 0.51, "video");
  check("B19 over the cap → refused with the figures", !!over && over.includes("$2.00") && over.includes("$1.50") && over.includes("$0.510") && over.includes("this video") && over.includes("Nothing was sent"), String(over));
  check("B20 $0 cap refuses any spend, allows $0", !!spendRefusal(st(0, 0), 0.01, "prompt") && spendRefusal(st(0, 0), 0, "trim") === null);
  check("B21 paused (switched off) refuses even without a cap", /switched off/.test(spendRefusal(st(null, 0, true), 0, "video") ?? ""));
  check("B22 a bad estimate refuses (NaN, negative, Infinity)", [NaN, -1, Infinity].every((e) => /Could not price/.test(spendRefusal(st(null, 0), e, "video") ?? "")));
  check("B23 float dust: 0.1 + 0.2 spent, cap 0.3, +0 → allowed", spendRefusal(st(0.3, 0.1 + 0.2), 0, "x") === null);
  check("B24 already over the cap: left shows $0", /\(\$0 left\)/.test(spendRefusal(st(1, 1.2), 0.1, "x") ?? ""), String(spendRefusal(st(1, 1.2), 0.1, "x")));
  const sl = (maxInFlight: number | null, inFlight: number, paused = false) => ({ maxInFlight, inFlight, paused });
  check("B25 no in-flight limit → allowed", slotRefusal(sl(null, 40)) === null);
  check("B26 0 of 1 in flight → allowed", slotRefusal(sl(1, 0)) === null);
  check("B27 1 of 1 in flight → refused ('1 job is')", /^1 job is in flight/.test(slotRefusal(sl(1, 1)) ?? ""), String(slotRefusal(sl(1, 1))));
  check("B28 3 of 2 in flight → refused ('3 jobs are')", /^3 jobs are in flight.*allows 2/.test(slotRefusal(sl(2, 3)) ?? ""));
  check("B29 max 0 → refused ('allows no jobs')", /allows no jobs/.test(slotRefusal(sl(0, 0)) ?? ""));
  check("B30 paused (switched off) → refused", /switched off/.test(slotRefusal(sl(null, 0, true)) ?? ""));
  check("B31 utcDayStart: 23:30 at UTC−7 is the NEXT UTC day", utcDayStart(new Date("2026-10-02T23:30:00-07:00")) === "2026-10-03T00:00:00.000Z");
  check("B32 utcDayStart: exactly 00:00 UTC is that day", utcDayStart(new Date("2026-10-02T00:00:00.000Z")) === "2026-10-02T00:00:00.000Z");
  check("B33 utcDayStart: 23:59:59.999 UTC is the same day", utcDayStart(new Date("2026-10-02T23:59:59.999Z")) === "2026-10-02T00:00:00.000Z");
}

// ── C. createGuard over the fake ──────────────────────────────────────────────
{
  const NOW = new Date("2026-10-02T15:04:05.000Z");
  const tok = (o: Partial<Parameters<typeof guardLib.createGuard>[1]> = {}) => ({
    userId: UID, tokenId: TID, tokenName: "Agent", capUsd: 2, maxInFlight: 2, paused: false, ...o,
  });
  const fixture = ROWS.map((r) => r.row);
  const isCarouselQ = (q: Q) => q.filters.some((x) => x[0] === "eq" && x[1] === "mode" && x[2] === "carousel");
  const mk = (over: { spend?: Answer; flight?: Answer; pages?: Any[][]; carousel?: Answer } = {}) =>
    fakeDb((q) => {
      if (q.table !== "generations") return { error: { message: `unexpected table ${q.table}` } };
      if (q.opts?.head) return over.flight ?? { count: 1 };
      if (isCarouselQ(q)) return over.carousel ?? { data: [] };
      if (over.pages) return { data: over.pages[Math.floor((q.range?.[0] ?? 0) / 1000)] ?? [] };
      return over.spend ?? { data: fixture };
    });
  const f = mk();
  const g = guardLib.createGuard(f.db, tok(), () => NOW);
  const b = await g.budget();
  check("C1 budget(): cap, spent (Σ fixture), in flight, max, paused", b.capUsd === 2 && near(b.spentTodayUsd, sumSpend(fixture)) && b.inFlight === 1 && b.maxInFlight === 2 && b.paused === false, JSON.stringify(b));
  const sq = f.log.find((q) => !q.opts?.head)!;
  check("C2 spend query: user, created_at ≥ 00:00 UTC, params->via->>token = token, paged", sq.cols === guardLib.SPEND_SELECT &&
    has(sq, "eq", "user_id", UID) && has(sq, "gte", "created_at", "2026-10-02T00:00:00.000Z") && has(sq, "eq", "params->via->>token", TID) && eq(sq.range, [0, 999]), JSON.stringify(sq));
  check("C3 spend query reads JSON paths only, never the whole params", !/(^|[ ,])params([ ,]|$)/.test(guardLib.SPEND_SELECT) && guardLib.SPEND_SELECT.includes("params->via->>token"));
  const fq = f.log.find((q) => q.opts?.head)!;
  check("C4 in-flight query: count head, user, status pending/processing, last 24 h", eq(fq.opts, { count: "exact", head: true }) &&
    has(fq, "eq", "user_id", UID) && has(fq, "in", "status", ["pending", "processing"]) && has(fq, "gte", "created_at", "2026-10-01T15:04:05.000Z"), JSON.stringify(fq));
  check("C5 in-flight query is NOT scoped to the token (all origins count)", !fq.filters.some((x) => String(x[1]).includes("via")));

  const spent = sumSpend(fixture); // ≈ 2.33 — over a $2 cap already
  const g3 = guardLib.createGuard(mk().db, tok({ capUsd: 5 }), () => NOW);
  check("C6 assertCanSpend under a $5 cap → resolves", (await rejects(g3.assertCanSpend(0.3, "video"))) === null);
  const e7 = await rejects(g3.assertCanSpend(5 - spent + 0.01, "video"));
  check("C7 assertCanSpend over the cap → McpRefusal with words", e7 instanceof McpRefusal && /Today's cap for this token is \$5\.00/.test(e7.message) && /Nothing was sent/.test(e7.message), String(e7));
  const f8 = mk();
  const g8 = guardLib.createGuard(f8.db, tok({ capUsd: null }), () => NOW);
  check("C8 no cap → resolves with NO read", (await rejects(g8.assertCanSpend(100, "video"))) === null && f8.log.length === 0);
  const f9 = mk();
  const g9 = guardLib.createGuard(f9.db, tok({ paused: true }), () => NOW);
  const e9a = await rejects(g9.assertCanSpend(0, "video"));
  const e9b = await rejects(g9.assertSlot());
  check("C9 paused → both asserts refuse, NO read", e9a instanceof McpRefusal && e9b instanceof McpRefusal && /switched off/.test(e9a.message) && f9.log.length === 0);
  const g10 = guardLib.createGuard(mk({ flight: { count: 1 } }).db, tok({ maxInFlight: 2 }), () => NOW);
  check("C10 assertSlot: 1 of 2 → resolves", (await rejects(g10.assertSlot())) === null);
  const e11 = await rejects(guardLib.createGuard(mk({ flight: { count: 1 } }).db, tok({ maxInFlight: 1 }), () => NOW).assertSlot());
  check("C11 assertSlot: 1 of 1 → McpRefusal", e11 instanceof McpRefusal && /1 job is in flight/.test(e11.message), String(e11));
  const f12 = mk();
  check("C12 assertSlot with no limit → resolves with NO read", (await rejects(guardLib.createGuard(f12.db, tok({ maxInFlight: null }), () => NOW).assertSlot())) === null && f12.log.length === 0);
  const e13 = await rejects(guardLib.createGuard(mk({ spend: { error: { message: "boom" } } }).db, tok(), () => NOW).assertCanSpend(0.01, "prompt"));
  check("C13 spend read error → refuses (fail closed), words not a stack", e13 instanceof McpRefusal && /could not be read \(boom\)/.test(e13.message), String(e13));
  const e14 = await rejects(guardLib.createGuard(mk({ flight: { error: { message: "down" } } }).db, tok(), () => NOW).assertSlot());
  check("C14 in-flight read error → refuses (fail closed)", e14 instanceof McpRefusal && /could not be counted \(down\)/.test(e14.message), String(e14));
  const big = Array.from({ length: 1000 }, () => ({ status: "completed", mode: "video", wan: true, atlasUsd: 0.001 }));
  const tail = [{ status: "completed", mode: "video", wan: true, atlasUsd: 1 }];
  const f15 = mk({ pages: [big, tail] });
  const b15 = await guardLib.createGuard(f15.db, tok(), () => NOW).budget();
  const ranges = f15.log.filter((q) => !q.opts?.head && !isCarouselQ(q)).map((q) => q.range);
  check("C15 paging past 1,000 rows: two pages, every row summed", near(b15.spentTodayUsd, 2) && eq(ranges, [[0, 999], [1000, 1999]]), `${b15.spentTodayUsd} ${JSON.stringify(ranges)}`);
  // a carousel is ONE job in flight (2026-10-05, Fable): its slide rows share params.carousel.id
  const cid = (id: string, n: number) => Array.from({ length: n }, () => ({ cid: id }));
  const inflight = async (rows: number, carousel: Any[]) => (await guardLib.createGuard(mk({ flight: { count: rows }, carousel: { data: carousel } }).db, tok(), () => NOW).budget()).inFlight;
  check("C16 8 slide rows of one carousel = 1 job in flight", (await inflight(8, cid("c1", 8))) === 1);
  check("C17 two carousels (8 + 4 slide rows) = 2 jobs in flight", (await inflight(12, [...cid("c1", 8), ...cid("c2", 4)])) === 2);
  check("C18 a carousel (8 slides) + a video = 2 jobs in flight", (await inflight(9, cid("c1", 8))) === 2);
  check("C19 no carousel: every row one job (3 rows = 3)", (await inflight(3, [])) === 3);
  const f20 = mk({ flight: { count: 8 }, carousel: { data: cid("c1", 8) } });
  const e20 = await rejects(guardLib.createGuard(f20.db, tok({ maxInFlight: 1 }), () => NOW).assertSlot());
  const e20b = await rejects(guardLib.createGuard(mk({ flight: { count: 8 }, carousel: { data: cid("c1", 8) } }).db, tok({ maxInFlight: 2 }), () => NOW).assertSlot());
  check("C20 max 1: one carousel in flight takes the slot ('1 job is'); max 2: a second may start", e20 instanceof McpRefusal && /^1 job is in flight/.test(e20.message) && e20b === null, String(e20));
  const cq = f20.log.find(isCarouselQ)!;
  check("C21 the carousel query: user, mode carousel, pending/processing, last 24 h, ids only", cq.cols === "cid:params->carousel->>id" &&
    has(cq, "eq", "user_id", UID) && has(cq, "in", "status", ["pending", "processing"]) && has(cq, "gte", "created_at", "2026-10-01T15:04:05.000Z"), JSON.stringify(cq));
  const e22 = await rejects(guardLib.createGuard(mk({ flight: { count: 2 }, carousel: { error: { message: "down2" } } }).db, tok(), () => NOW).assertSlot());
  check("C22 the carousel read fails → refuses (fail closed)", e22 instanceof McpRefusal && /could not be counted \(down2\)/.test(e22.message), String(e22));
  check("C23 inFlightJobs (pure): 8 rows / one id = 1, a row without an id stays one", guardLib.inFlightJobs(8, Array(8).fill("a")) === 1 && guardLib.inFlightJobs(3, ["a", null, "a"]) === 2 && guardLib.inFlightJobs(0, []) === 0);
  const s16 = g.stamp();
  check("C16 stamp() = { via: { token, tokenName, at } }", eq(s16, { via: { token: TID, tokenName: "Agent", at: NOW.toISOString() } }), JSON.stringify(s16));
  const f17 = fakeDb((q) => (q.opts?.head ? { count: 0 } : { data: [
    { ...ROWS[0].row, token: "a" }, { ...ROWS[2].row, token: "a" }, { ...ROWS[4].row, token: "b" }, { ...ROWS[1].row, token: null },
  ] }));
  const by = await guardLib.spendTodayByToken(f17.db, UID, NOW);
  const q17 = f17.log[0];
  check("C17 spendTodayByToken groups by token, skips untagged, reads only tagged rows", near(by.get("a") ?? 0, ROWS[0].usd + ROWS[2].usd) && near(by.get("b") ?? 0, ROWS[4].usd) && by.size === 2 &&
    has(q17, "not", "params->via->>token", "is", null), JSON.stringify([...by]));
}

// ── D. checkToken / resolveToken ──────────────────────────────────────────────
{
  const RAW = auth.newRawToken();
  const row = (o: Obj = {}) => ({
    id: TID, user_id: UID, name: "Agent", token_hint: "rs_abcd…wxyz", created_at: "2026-10-02T10:00:00Z", last_used_at: null, revoked_at: null,
    daily_usd_cap: 2, max_in_flight: 1, paused: false, ...o,
  });
  // OF1 (2026-11-05): a live token reads the account's owner-id allowlist (account_file_owners) — none here unless given
  const mk = (tokenAns: Answer, profileAns: Answer = { data: { is_active: true } }, ownersAns: Answer = { data: [] }) =>
    fakeDb((q) => (q.table === "api_tokens" ? tokenAns : q.table === "profiles" ? profileAns : q.table === "account_file_owners" ? ownersAns : { error: { message: "?" } }));
  const f1 = mk({ data: row() });
  for (const bad of ["not-a-token", "", `rs_${"A".repeat(31)}`]) {
    const c = await auth.checkToken(bad, f1.db);
    if (!(c.ok === false && c.reason === "malformed")) check(`D1 malformed '${bad}'`, false, JSON.stringify(c));
  }
  check("D1 malformed tokens refused with NO read", f1.log.length === 0);
  const f2 = mk({ data: null });
  const c2 = await auth.checkToken(RAW, f2.db);
  const q2 = f2.log[0];
  check("D2 unknown → 'unknown'; looked up by sha256, token_hash never selected", !c2.ok && c2.reason === "unknown" && has(q2, "eq", "token_hash", auth.hashToken(RAW)) &&
    !String(q2.cols).includes("token_hash") && !JSON.stringify(q2).includes(RAW), JSON.stringify(q2));
  const f3 = mk({ data: row({ revoked_at: "2026-10-02T11:00:00Z" }) });
  const c3 = await auth.checkToken(RAW, f3.db);
  check("D3 revoked → 'revoked', profile not read", !c3.ok && c3.reason === "revoked" && f3.log.length === 1);
  const c4 = await auth.checkToken(RAW, mk({ data: row() }, { data: { is_active: false } }).db);
  check("D4 owner deactivated → 'inactive'", !c4.ok && c4.reason === "inactive");
  const c5 = await auth.checkToken(RAW, mk({ data: row() }, { data: null }).db);
  check("D5 no profile row → active (as the middleware)", c5.ok);
  const c6 = await auth.checkToken(RAW, mk({ data: row({ daily_usd_cap: "2.5", max_in_flight: 3, paused: true, last_used_at: "2026-10-02T12:00:00Z" }) }).db);
  // TM1 (2026-11-04) repin: + actorId (the token's person), actorColumns (phase-by's account_id read), role — an owner's
  // token: the account is the person (no account_id in this profile → their own id)
  // OF1 REPIN (2026-11-05): + ownerIds — the account's owner-id set (no allowlist rows → the account alone)
  check("D6 ok → userId, tokenId, caps as numbers, paused, lastUsedAt (TM1: + actorId, actorColumns, role; OF1: + ownerIds)", c6.ok && eq(c6.token, {
    userId: UID, actorId: UID, actorColumns: true, role: "owner", tokenId: TID, tokenName: "Agent", capUsd: 2.5, maxInFlight: 3, paused: true, lastUsedAt: "2026-10-02T12:00:00Z",
    ownerIds: [UID],
  }), JSON.stringify(c6));
  const c7 = await auth.checkToken(RAW, mk({ data: row({ daily_usd_cap: null, max_in_flight: null }) }).db);
  check("D7 null caps → null (no cap / no limit)", c7.ok && c7.token.capUsd === null && c7.token.maxInFlight === null);
  for (const code of ["42P01", "PGRST205"]) {
    const c = await auth.checkToken(RAW, mk({ error: { code, message: "relation \"public.api_tokens\" does not exist" } }).db);
    check(`D8 table missing (${code}) → 'not-set-up'`, !c.ok && c.reason === "not-set-up");
  }
  check("D9 another api_tokens error → throws (fail closed)", (await rejects(auth.checkToken(RAW, mk({ error: { code: "57014", message: "timeout" } }).db))) instanceof Error);
  check("D10 a profiles read error → throws (fail closed)", (await rejects(auth.checkToken(RAW, mk({ data: row() }, { error: { message: "down" } }).db))) instanceof Error);
  const r11 = await Promise.all([
    auth.resolveToken("bad", mk({ data: row() }).db),
    auth.resolveToken(RAW, mk({ data: null }).db),
    auth.resolveToken(RAW, mk({ data: row({ revoked_at: "x" }) }).db),
    auth.resolveToken(RAW, mk({ data: row() }, { data: { is_active: false } }).db),
    auth.resolveToken(RAW, mk({ data: row() }).db),
  ]);
  check("D11 resolveToken: null for malformed / unknown / revoked / inactive, the token when ok", r11.slice(0, 4).every((x) => x === null) && r11[4]?.tokenId === TID);

  // OF1 (2026-11-05): the token's ACCOUNT's owner-id set — one read of account_file_owners after the token resolved
  const ADMIN = "33333333-3333-4333-8333-333333333333";
  const DAN = "44444444-4444-4444-8444-444444444444";
  const TEAM = "55555555-5555-4555-8555-555555555555";
  const f12 = mk({ data: row() }, { data: { is_active: true } }, { data: [{ owner_id: ADMIN }, { owner_id: DAN.toUpperCase() }, { owner_id: "junk" }] });
  const c12 = await auth.checkToken(RAW, f12.db);
  const q12 = f12.log.filter((q) => q.table === "account_file_owners");
  check("D12 OF1 an owner's token: ownerIds = [the account, its allowlisted former owners] lower-cased (junk dropped) — ONE read by account_id",
    c12.ok && eq(c12.token.ownerIds, [UID, ADMIN, DAN]) && q12.length === 1 && q12[0].cols === "owner_id" && has(q12[0], "eq", "account_id", UID), JSON.stringify({ c12, q12 }));
  const f13 = fakeDb((q) =>
    q.table === "api_tokens" ? { data: row() } :
    q.table === "profiles" ? (has(q, "eq", "id", UID) ? { data: { is_active: true, account_id: TEAM } } : { data: { is_active: true } }) :
    q.table === "account_members" ? { data: { removed_at: null, role: "manager" } } :
    q.table === "account_file_owners" ? (has(q, "eq", "account_id", TEAM) ? { data: [{ owner_id: ADMIN }] } : { data: [] }) : { error: { message: "?" } });
  const c13 = await auth.checkToken(RAW, f13.db);
  check("D13 OF1 a seat's token acts for the TEAM: the team's set (its allowlist), never the person's — the seat's own id not in it",
    c13.ok && c13.token.userId === TEAM && c13.token.actorId === UID && eq(c13.token.ownerIds, [TEAM, ADMIN]), JSON.stringify(c13));
  const missing = await Promise.all(["42P01", "PGRST205"].map((code) => auth.checkToken(RAW, mk({ data: row() }, { data: { is_active: true } }, { error: { code, message: "relation \"public.account_file_owners\" does not exist" } }).db)));
  check("D14 OF1 the allowlist missing (phase-cb not applied: 42P01 / PGRST205) → ownerIds = [the account], the token ok", missing.every((c) => c.ok && eq(c.token.ownerIds, [UID])), JSON.stringify(missing));
  const errs = console.error;
  console.error = () => {};
  const e15 = await rejects(auth.checkToken(RAW, mk({ data: row() }, { data: { is_active: true } }, { error: { code: "57014", message: "timeout" } }).db));
  console.error = errs;
  const { OwnerIdsUnread } = await import("@/lib/storageOwners");
  check("D15 OF1 the allowlist unread (another error) → throws OwnerIdsUnread (fails closed — the route answers 503 in its words)", e15 instanceof OwnerIdsUnread, String(e15));
  const mcpRoute = readFileSync(join(ROOT, "src/app/api/mcp/[token]/route.ts"), "utf8");
  check("D16 OF1 the route: OwnerIdsUnread → 503 { error: OWNER_IDS_UNREAD } before the generic 500; the ctx carries ownerIds: t.ownerIds",
    /if \(err instanceof OwnerIdsUnread\) return NextResponse\.json\(\{ error: OWNER_IDS_UNREAD \}, \{ status: 503 \}\);/.test(mcpRoute) &&
      mcpRoute.indexOf("err instanceof OwnerIdsUnread") < mcpRoute.indexOf("the token could not be checked — try again") && /ownerIds: t\.ownerIds,/.test(mcpRoute));
}

// ── E. create / rotate / update / revoke / touch ─────────────────────────────
{
  const created = (o: Obj = {}) => ({
    id: TID, user_id: UID, name: "Agent", token_hint: "rs_abcd…wxyz", created_at: "2026-10-02T10:00:00Z", last_used_at: null, revoked_at: null,
    daily_usd_cap: 2, max_in_flight: 1, paused: false, ...o,
  });
  const f1 = fakeDb((q) => {
    if (q.opts?.head) return { count: 3 };
    if (q.op === "insert") return { data: created() };
    return { error: { message: "?" } };
  });
  const r1 = await auth.createToken(UID, undefined, {}, f1.db);
  const ins = f1.log.find((q) => q.op === "insert")!;
  const v = ins.values as Obj;
  check("E1 create: raw token returned once, rs_ + 32", auth.isTokenShape(r1.raw));
  check("E2 create: stores sha256(raw) + the hint only — the raw token appears nowhere in the insert", v.token_hash === auth.hashToken(r1.raw) &&
    v.token_hint === `rs_${r1.raw.slice(3, 7)}…${r1.raw.slice(-4)}` && !JSON.stringify(ins).includes(r1.raw));
  check("E3 create defaults: 'Agent', $2, 1 in flight, on, this user", v.name === "Agent" && v.daily_usd_cap === 2 && v.max_in_flight === 1 &&
    v.paused === false && v.user_id === UID, JSON.stringify(v));
  check("E4 create: the answer never carries token_hash; it carries the hint", !String(ins.returning).includes("token_hash") && !("token_hash" in r1.token) && r1.token.hint === "rs_abcd…wxyz");
  const cq = f1.log.find((q) => q.opts?.head)!;
  check("E5 the live-token count is this user's unrevoked tokens", has(cq, "eq", "user_id", UID) && has(cq, "is", "revoked_at", null));
  const e6 = await rejects(auth.createToken(UID, "x", {}, fakeDb((q) => (q.opts?.head ? { count: 10 } : { data: created() })).db));
  check("E6 an 11th live token → 400 'revoke one first'", e6 instanceof auth.ApiTokenInputError && e6.status === 400 && /revoke one first/.test(e6.message));
  const hashes: string[] = [];
  const f7 = fakeDb((q) => {
    if (q.opts?.head) return { count: 0 };
    hashes.push(String((q.values as Obj).token_hash));
    return hashes.length === 1 ? { error: { code: "23505", message: "duplicate key" } } : { data: created() };
  });
  const r7 = await auth.createToken(UID, "Mine", { dailyUsdCap: null, maxInFlight: null }, f7.db);
  check("E7 a hash collision is retried once with a fresh token", hashes.length === 2 && hashes[0] !== hashes[1] && hashes[1] === auth.hashToken(r7.raw));
  const f8 = fakeDb((q) => (q.opts?.head ? { count: 0 } : { error: { code: "42P01", message: "relation does not exist" } }));
  check("E8 create without the table → ApiTokensNotSetUp (the SQL file named)", (await rejects(auth.createToken(UID, "x", {}, f8.db))) instanceof auth.ApiTokensNotSetUp &&
    /phase-ak-api-tokens\.sql/.test(auth.API_TOKENS_MIGRATION));
  const okDb = fakeDb((q) => (q.opts?.head ? { count: 0 } : { data: created() })).db;
  const badInputs: [string, Obj, unknown][] = [
    ["cap −1", { dailyUsdCap: -1 }, undefined], ["cap as a string", { dailyUsdCap: "2" }, undefined], ["cap 1001", { dailyUsdCap: 1001 }, undefined],
    ["cap NaN", { dailyUsdCap: NaN }, undefined], ["in flight 1.5", { maxInFlight: 1.5 }, undefined], ["in flight 51", { maxInFlight: 51 }, undefined],
    ["in flight −1", { maxInFlight: -1 }, undefined], ["name empty", {}, "   "], ["name 41 chars", {}, "n".repeat(41)], ["name a number", {}, 7],
  ];
  for (const [label, caps, name] of badInputs) {
    const e = await rejects(auth.createToken(UID, name, caps, okDb));
    check(`E9 refused: ${label}`, e instanceof auth.ApiTokenInputError && e.status === 400, String(e));
  }
  const f10 = fakeDb((q) => (q.opts?.head ? { count: 0 } : { data: created() }));
  await auth.createToken(UID, "  My   agent ", { dailyUsdCap: 0.123456, maxInFlight: 0 }, f10.db);
  const v10 = f10.log.find((q) => q.op === "insert")!.values as Obj;
  check("E10 name squeezed, cap rounded to 1/10000, in flight 0 allowed", v10.name === "My agent" && v10.daily_usd_cap === 0.1235 && v10.max_in_flight === 0, JSON.stringify(v10));

  // rotate: the old one's settings carried, the new one made FIRST, then the old one revoked
  const OLD = "33333333-3333-4333-8333-333333333333";
  const steps: string[] = [];
  const f11 = fakeDb((q) => {
    if (q.op === "select" && q.single === "maybe") return (steps.push("read old"), { data: created({ id: OLD, name: "Mac", daily_usd_cap: 5, max_in_flight: 2, paused: true }) });
    if (q.opts?.head) return (steps.push("count"), { count: 10 });
    if (q.op === "insert") return (steps.push("insert"), { data: created() });
    if (q.op === "update") return (steps.push("revoke"), { data: [{ id: OLD }] });
    return { error: { message: "?" } };
  });
  const r11 = await auth.rotateToken(UID, OLD, f11.db);
  const i11 = f11.log.find((q) => q.op === "insert")!.values as Obj;
  const u11 = f11.log.find((q) => q.op === "update")!;
  check("E11 rotate: read old → insert new → revoke old, in that order", eq(steps, ["read old", "count", "insert", "revoke"]), steps.join(" → "));
  check("E12 rotate carries name, cap, in flight and the switch; allowed at the 10-token limit (one is leaving)", i11.name === "Mac" && i11.daily_usd_cap === 5 &&
    i11.max_in_flight === 2 && i11.paused === true && auth.isTokenShape(r11.raw) && r11.oldRevoked === true);
  check("E13 rotate revokes exactly the old one, scoped by user", has(u11, "eq", "id", OLD) && has(u11, "eq", "user_id", UID) && has(u11, "is", "revoked_at", null));
  const e14 = await rejects(auth.rotateToken(UID, OLD, fakeDb(() => ({ data: null })).db));
  check("E14 rotate of a token not the user's / not live → 404, nothing made", e14 instanceof auth.ApiTokenInputError && e14.status === 404);
  const origErr0 = console.error;
  console.error = () => {};
  const r15 = await auth.rotateToken(UID, OLD, fakeDb((q) => {
    if (q.op === "select" && q.single === "maybe") return { data: created({ id: OLD }) };
    if (q.opts?.head) return { count: 1 };
    if (q.op === "insert") return { data: created() };
    return { error: { message: "down" } };
  }).db);
  console.error = origErr0;
  check("E15 rotate whose revoke fails still returns the new token (oldRevoked: false)", auth.isTokenShape(r15.raw) && r15.oldRevoked === false);

  const f16 = fakeDb(() => ({ data: [created({ paused: true })] }));
  const u16 = await auth.updateToken(UID, TID, { paused: true, dailyUsdCap: 3 }, f16.db);
  const q16 = f16.log[0];
  check("E16 update: only the given fields, scoped by id + user + live", eq(q16.values, { daily_usd_cap: 3, paused: true }) && has(q16, "eq", "id", TID) &&
    has(q16, "eq", "user_id", UID) && has(q16, "is", "revoked_at", null) && u16.paused === true, JSON.stringify(q16.values));
  const e17 = await rejects(auth.updateToken(UID, TID, {}, f16.db));
  check("E17 update with nothing to change → 400", e17 instanceof auth.ApiTokenInputError && e17.status === 400);
  const e18 = await rejects(auth.updateToken(UID, TID, { paused: "yes" }, f16.db));
  check("E18 paused not a boolean → 400", e18 instanceof auth.ApiTokenInputError && e18.status === 400);
  const e19 = await rejects(auth.updateToken(UID, TID, { name: "x" }, fakeDb(() => ({ data: [] })).db));
  check("E19 update of a token not the user's / revoked → 404", e19 instanceof auth.ApiTokenInputError && e19.status === 404);
  const f20 = fakeDb(() => ({ data: [{ id: TID }] }));
  const r20 = await auth.revokeToken(UID, TID, f20.db);
  const q20 = f20.log[0];
  check("E20 revoke: sets revoked_at, scoped by id + user + still live", r20 === true && typeof (q20.values as Obj).revoked_at === "string" && Object.keys(q20.values as Obj).length === 1 &&
    has(q20, "eq", "id", TID) && has(q20, "eq", "user_id", UID) && has(q20, "is", "revoked_at", null));
  check("E21 revoke of nothing live → false", (await auth.revokeToken(UID, TID, fakeDb(() => ({ data: [] })).db)) === false);
  const f22 = fakeDb(() => ({}));
  await auth.touch(TID, f22.db);
  check("E22 touch: last_used_at only, by id", Object.keys(f22.log[0].values as Obj).join() === "last_used_at" && has(f22.log[0], "eq", "id", TID));
  const origErr = console.error;
  let logged = "";
  console.error = (m: unknown) => void (logged += String(m));
  const e23 = await rejects(auth.touch(TID, fakeDb(() => ({ error: { message: "down" } })).db));
  const e23b = await rejects(auth.touch(TID, { from: () => { throw new Error("no client"); } } as unknown as SupabaseClient));
  console.error = origErr;
  check("E23 touch never throws (a failed stamp is logged, no token in it)", e23 === null && e23b === null && /last_used_at not stamped/.test(logged) && !/rs_/.test(logged));
  const lq = fakeDb(() => ({ data: [created(), created({ id: "x", daily_usd_cap: null, token_hint: null })] }));
  const list = await auth.listTokens(UID, lq.db);
  check("E24 list: the user's live tokens, oldest first, caps typed, hint '' when missing", list.length === 2 && list[1].dailyUsdCap === null && list[1].hint === "" &&
    has(lq.log[0], "eq", "user_id", UID) && has(lq.log[0], "is", "revoked_at", null) && lq.log[0].order === "created_at" && !String(lq.log[0].cols).includes("token_hash"));
  check("E25 tokenHint: rs_ + first 4 + … + last 4", auth.tokenHint(`rs_8f3k${"x".repeat(24)}q2Lw`) === "rs_8f3k…q2Lw");
}

// ── F. the instructions ──────────────────────────────────────────────────────
check("F1 the server's instructions are Daniel's two sentences", MCP_INSTRUCTIONS ===
  "You operate Realstagram for its owner through these tools. The owner's chat message is the instruction; ask before anything paid you are unsure about.");

// ── G. the budget tools through a real SDK client ───────────────────────────────
{
  let budgetCalls = 0;
  const fakeGuard = {
    assertCanSpend: async () => {},
    assertSlot: async () => {},
    stamp: () => ({ via: { token: TID, tokenName: "Agent", at: "x" } }),
    budget: async () => (budgetCalls++, { capUsd: 2, spentTodayUsd: 0.31234567, inFlight: 1, maxInFlight: 1, paused: false }),
  };
  const ctx = { userId: UID, tokenId: TID, tokenName: "Agent", admin: fakeDb(() => ({})).db, guard: fakeGuard };
  const server = new McpServer({ name: "realstagram", version: "1.0.0" }, { instructions: MCP_INSTRUCTIONS });
  registerBudget(server, ctx);
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await server.connect(st);
  const client = new Client({ name: "mcp-golden", version: "0" });
  await client.connect(ct);
  check("G1 the client sees the instructions", client.getInstructions() === MCP_INSTRUCTIONS);
  const tools = (await client.listTools()).tools;
  check("G2 tools/list: get_budget, wan_price — read-only", eq(tools.map((t) => t.name).sort(), ["get_budget", "wan_price"]) &&
    tools.every((t) => t.annotations?.readOnlyHint === true));
  const wp = tools.find((t) => t.name === "wan_price")!;
  check("G3 wan_price's schema: resolution enum + integer seconds 2–30", eq((wp.inputSchema.properties as Any).resolution.enum, ["480p", "720p", "1080p"]) &&
    (wp.inputSchema.properties as Any).seconds.minimum === 2 && (wp.inputSchema.properties as Any).seconds.maximum === 30);
  const gb = (await client.callTool({ name: "get_budget", arguments: {} })) as Any;
  check("G4 get_budget: structured + text, rounded, left and slots derived", !gb.isError && eq(gb.structuredContent, JSON.parse(gb.content[0].text)) &&
    gb.structuredContent.spentTodayUsd === 0.3123 && gb.structuredContent.leftUsd === 1.6877 && gb.structuredContent.slotsLeft === 0 &&
    gb.structuredContent.token === "Agent" && /T00:00:00\.000Z$/.test(gb.structuredContent.dayStartUtc) && budgetCalls === 1, JSON.stringify(gb.structuredContent));
  const p = (await client.callTool({ name: "wan_price", arguments: { resolution: "480p", seconds: 5 } })) as Any;
  check("G5 wan_price 480p × 5 s = $0.306 (no key to quote on → the table's, quoted: false — QP1)", !p.isError && p.structuredContent.usd === 0.306 && p.structuredContent.usdPerSecond === 0.0612 && p.structuredContent.quoted === false, JSON.stringify(p.structuredContent));
  const p2 = (await client.callTool({ name: "wan_price", arguments: { resolution: "1080p", seconds: 30 } })) as Any;
  check("G6 wan_price 1080p × 30 s = $7.56", p2.structuredContent?.usd === 7.56, JSON.stringify(p2.structuredContent));
  const bad = (await client.callTool({ name: "wan_price", arguments: { resolution: "4k", seconds: 1 } }).catch((e: Error) => ({ isError: true, content: [{ text: e.message }] }))) as Any;
  check("G7 wan_price with a bad resolution / length → an error, no figure", bad.isError === true && !bad.structuredContent, JSON.stringify(bad).slice(0, 200));
  await client.close();
  await server.close();

  // a refusal from the guard surfaces as isError with its words (no stack)
  const refusing = { ...fakeGuard, budget: async () => { throw new McpRefusal("The agent is switched off. Nothing was sent."); } };
  const s2 = new McpServer({ name: "realstagram", version: "1.0.0" }, { instructions: MCP_INSTRUCTIONS });
  registerBudget(s2, { ...ctx, guard: refusing });
  const [c2t, s2t] = InMemoryTransport.createLinkedPair();
  await s2.connect(s2t);
  const c2 = new Client({ name: "mcp-golden", version: "0" });
  await c2.connect(c2t);
  const r8 = (await c2.callTool({ name: "get_budget", arguments: {} })) as Any;
  check("G8 a guard refusal → isError with its words, no stack", r8.isError === true && r8.content[0].text === "The agent is switched off. Nothing was sent." && !/at .*\.ts:/.test(r8.content[0].text));
  await c2.close();
  await s2.close();
}

// ── H. the route's HTTP plumbing, stateless ─────────────────────────────────────
{
  let servers = 0;
  const seen: { method: string; status: number; session: string | null; type: string | null }[] = [];
  const fakeGuard = {
    assertCanSpend: async () => {},
    assertSlot: async () => {},
    stamp: () => ({ via: { token: TID, tokenName: "Agent", at: "x" } }),
    budget: async () => ({ capUsd: 1, spentTodayUsd: 0.25, inFlight: 0, maxInFlight: 1, paused: false }),
  };
  const ctx = { userId: UID, tokenId: TID, tokenName: "Agent", admin: fakeDb(() => ({})).db, guard: fakeGuard };
  // = the route after the token check: non-POST → 405, POST → a server built for this request only
  const handler = async (req: Request): Promise<Response> => {
    if (req.method !== "POST") return mcpMethodNotAllowed();
    servers++;
    const s = new McpServer({ name: "realstagram", version: "1.0.0" }, { instructions: MCP_INSTRUCTIONS });
    registerBudget(s, ctx);
    return serveMcpPost(req, s);
  };
  const fetchVia = async (url: string | URL, init?: RequestInit) => {
    const res = await handler(new Request(url, init));
    seen.push({ method: init?.method ?? "GET", status: res.status, session: res.headers.get("mcp-session-id"), type: res.headers.get("content-type") });
    return res;
  };
  const client = new Client({ name: "mcp-golden-http", version: "0" });
  await client.connect(new StreamableHTTPClientTransport(new URL("http://mcp.test/api/mcp/rs_x"), { fetch: fetchVia }));
  const tools = (await client.listTools()).tools.map((t) => t.name).sort();
  const gb = (await client.callTool({ name: "get_budget", arguments: {} })) as Any;
  const wp = (await client.callTool({ name: "wan_price", arguments: { resolution: "720p", seconds: 10 } })) as Any;
  await client.close();
  const posts = seen.filter((x) => x.method === "POST");
  check("H1 over HTTP: initialize → tools/list → get_budget → wan_price all answered", eq(tools, ["get_budget", "wan_price"]) &&
    gb.structuredContent?.leftUsd === 0.75 && wp.structuredContent?.usd === 1.26 && client.getInstructions() === MCP_INSTRUCTIONS,
    JSON.stringify({ tools, gb: gb.structuredContent }));
  check("H2 every POST got its own server (stateless), no session id ever", servers === posts.length && posts.length >= 4 && seen.every((x) => x.session === null),
    JSON.stringify(seen));
  check("H3 requests answer JSON (not an SSE stream); the initialized notification → 202",
    posts.filter((x) => x.status === 200).every((x) => /application\/json/.test(x.type ?? "")) && posts.some((x) => x.status === 202), JSON.stringify(seen));
  const g = await handler(new Request("http://mcp.test/api/mcp/rs_x", { method: "GET", headers: { accept: "text/event-stream" } }));
  const d = await handler(new Request("http://mcp.test/api/mcp/rs_x", { method: "DELETE" }));
  const gBody = (await g.json()) as Any;
  check("H4 GET and DELETE → 405, Allow: POST, a JSON-RPC error", g.status === 405 && d.status === 405 && g.headers.get("allow") === "POST" && gBody.error?.code === -32000);
  const broken = { connect: async () => { throw new Error("secret detail"); }, close: async () => {} } as unknown as InstanceType<typeof McpServer>;
  let saw: unknown = null;
  const r5 = await serveMcpPost(new Request("http://mcp.test/x", { method: "POST", body: "{}" }), broken, (e) => (saw = e));
  const b5 = await r5.text();
  check("H5 a broken server → 500 JSON-RPC -32603, the detail to onError only", r5.status === 500 && JSON.parse(b5).error.code === -32603 && !b5.includes("secret") && saw instanceof Error);
  const r6 = await handler(new Request("http://mcp.test/x", { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, body: "not json" }));
  check("H6 a body that is not JSON → 400 parse error (the transport's)", r6.status === 400);
}

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) {
  for (const f of fails) console.log(`  ✗ ${f}`);
  process.exit(1);
}
