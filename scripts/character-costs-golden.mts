// CC1 — what each character's generations cost, by month (2026-12-23, Adam; docs/changes/2026-12-23-character-costs-cc1.md):
// GET /api/agency/character-costs. Offline, free, NO network, NO database: the REAL routes and the real Supabase client run on
// an in-memory PostgREST (globalThis.fetch), which clamps its pages like the real one and refuses every write.
//   A  the range: months, reversed, too long; a month starts at midnight in Paris (winter, summer)
//   B  the key: no token / malformed / unknown / revoked → 401; the connector's, the raw intake's → 403 wrong_key; off, a
//      manager's, a deactivated person's → 403; the costs' key is refused by the raw-outfit intake and by the MCP
//   C  the numbers: completed only, the account's only, archived out, trashed in; the row's character first, then the
//      params', the run's, the name's; deleted, unassigned, unpriced; the month's edge in Paris; the sum = the total
//   D  the pages: 2,345 rows through a 1,000-row clamp and a 300-row one; the row limit, a failed page, a failed runs read, a
//      late read → an error (500), never a partial total
//   E  the wiring: read only, the machine path, the npm script
//                                                                     npm run character-costs:golden   (exit 0 = N/N OK)
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const src = (p: string) => readFileSync(join(ROOT, p), "utf8");
let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const [g, w] = [JSON.stringify(got), JSON.stringify(want)];
  if (g === w) {
    pass++;
    console.log(`PASS  ${name}`);
  } else {
    fail++;
    console.log(`FAIL  ${name}\n  got  ${g?.slice(0, 900)}\n  want ${w?.slice(0, 900)}`);
  }
}

// ── the in-memory PostgREST ──
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://golden-project.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = "golden";
type Row = Record<string, unknown>;
const T: Record<string, Row[]> = {};
let clamp = 1000;
/** a table whose read fails from this offset on */
let broken: { table: string; from: number } | null = null;
let writes = 0;
const asked: string[] = [];
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : null;
  const url = new URL(req ? req.url : String(input));
  const method = (init?.method ?? req?.method ?? "GET").toUpperCase();
  if (url.origin !== process.env.NEXT_PUBLIC_SUPABASE_URL || !url.pathname.startsWith("/rest/v1/")) throw new Error(`golden: network call to ${url.host}`);
  const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { "Content-Type": "application/json" } });
  const table = url.pathname.slice("/rest/v1/".length);
  if (method !== "GET" && method !== "HEAD") {
    writes++;
    return json({ message: "golden: a write", code: "00000" }, 500);
  }
  asked.push(table);
  let rows = T[table];
  if (!rows) return json({ message: `no table ${table}`, code: "PGRST205" }, 404);
  let offset = 0;
  let limit = Infinity;
  for (const [k, v] of url.searchParams) {
    if (k === "select" || k === "order") continue;
    if (k === "offset") { offset = Number(v); continue; }
    if (k === "limit") { limit = Number(v); continue; }
    const [, op, arg] = /^(\w+)\.(.*)$/.exec(v)!;
    rows = rows.filter((r) => {
      const x = r[k] ?? null;
      if (op === "is") return arg === "null" ? x === null : String(x) === arg;
      if (op === "eq") return String(x) === arg;
      if (op === "gte") return Date.parse(String(x)) >= Date.parse(arg);
      if (op === "lt") return Date.parse(String(x)) < Date.parse(arg);
      if (op === "in") return arg.slice(1, -1).split(",").map((s) => s.replace(/^"|"$/g, "")).includes(String(x));
      throw new Error(`golden: operator ${op}`);
    });
  }
  if (broken && broken.table === table && offset >= broken.from) return json({ message: "canceling statement due to statement timeout", code: "57014" }, 500);
  return json(rows.slice(offset, offset + Math.min(limit, clamp)));
}) as typeof fetch;

const C = await import("@/lib/costs/characterCosts");
const K = await import("@/lib/mcp/machineKey");
const { createAdminClient } = await import("@/lib/supabase/server");
const { NextRequest } = await import("next/server");
const route = await import("@/app/api/agency/character-costs/route");
const raw = await import("@/app/api/agency/raw-outfits/route");
const mcp = await import("@/app/api/mcp/[token]/route");

const ACC = "11111111-2222-4333-8444-555555555555";
const OTHER = "99999999-2222-4333-8444-555555555555";
const SEAT = "22222222-2222-4333-8444-555555555555";
const OFF = "33333333-2222-4333-8444-555555555555";
const [ANNA, ELENA, GONE, OLD] = ["a", "b", "c", "d"].map((x) => `${x.repeat(8)}-0000-4000-8000-000000000001`);
const token = (n: string) => `rs_${n.padEnd(32, "0")}`;
const tok = (raw: string, name: string, over: Row = {}): Row => ({ id: raw.slice(0, 9), user_id: ACC, name, token_hint: "", created_at: "2026-12-01T00:00:00Z", last_used_at: null, revoked_at: null, daily_usd_cap: 2, max_in_flight: 1, paused: false, internal: false, token_hash: createHash("sha256").update(raw).digest("hex"), ...over });
const KEY = token("costs");
T.api_tokens = [
  tok(KEY, K.COSTS_TOKEN_NAME),
  tok(token("agent"), "Agent"),
  tok(token("raw"), "Machine: Raw outfits intake (VPS)"),
  tok(token("near"), `${K.COSTS_TOKEN_NAME} 2`),
  tok(token("dead"), K.COSTS_TOKEN_NAME, { revoked_at: "2026-12-02T00:00:00Z" }),
  tok(token("paused"), K.COSTS_TOKEN_NAME, { paused: true }),
  tok(token("seat"), K.COSTS_TOKEN_NAME, { user_id: SEAT }),
  tok(token("off"), K.COSTS_TOKEN_NAME, { user_id: OFF }),
];
T.profiles = [{ id: ACC, is_active: true, account_id: ACC }, { id: SEAT, is_active: true, account_id: ACC }, { id: OFF, is_active: false, account_id: OFF }];
T.account_members = [{ member_user_id: SEAT, account_id: ACC, role: "manager", removed_at: null }];
T.account_file_owners = [];
T.characters = [{ id: ANNA, name: "Anna Lush", user_id: ACC }, { id: ELENA, name: "Elena", user_id: ACC }, { id: GONE, name: "Hers", user_id: OTHER }];
T.workflow_runs = [{ id: "run-1", user_id: ACC, parent_run_id: null, name: "Swap", workflow_id: null, workflow_slug: "x", characterId: ELENA }];

let n = 0;
const gen = (at: string, usd: number | null, over: Row = {}): Row => ({ id: `g${String(++n).padStart(6, "0")}`, user_id: ACC, mode: "model", prompt: null, image_urls: ["https://x.example/a.png"], created_at: at, batch_id: null, status: "completed", character_id: null, archived_at: null, trashed_at: null, ...over, params: { run: { kind: "image", name: "Seedream" }, ...(usd === null ? {} : { atlasUsd: usd }), ...((over.params as Row) ?? {}) } });
const get = async (query: string, bearer: string | null = KEY) => {
  const res = await route.GET(new NextRequest(`https://www.ascensuslab.com/api/agency/character-costs${query}`, bearer === null ? {} : { headers: { authorization: `Bearer ${bearer}` } }));
  return { status: res.status, cache: res.headers.get("cache-control"), body: (await res.json()) as { ok: boolean; code?: string; months: Record<string, Awaited<ReturnType<typeof C.characterCostsOf>>[string]> } & Row };
};
const Q = "?from=2026-12&to=2026-12";
const quiet = async <V,>(f: () => Promise<V>): Promise<V> => {
  const was = console.error;
  console.error = () => undefined;
  try { return await f(); } finally { console.error = was; }
};

// ── A
{
  const r = (q: string) => C.readCostsRange(new URLSearchParams(q));
  check("A 1 both months included, across a year", r("from=2026-11&to=2027-01"), { months: ["2026-11", "2026-12", "2027-01"] });
  check("A 2 missing, not a month, reversed, over 24 months → refused", ["", "from=2026-11", "from=2026-13&to=2026-13", "from=2026-1&to=2026-02", "from=2026-12&to=2026-11", "from=2024-01&to=2026-01"].map((q) => "error" in r(q)), [true, true, true, true, true, true]);
  check("A 3 24 months pass", "months" in r("from=2025-01&to=2026-12"), true);
  check("A 4 a month starts at midnight in Paris", ["2026-12", "2026-11", "2026-10", "2026-04", "2027-01"].map((m) => new Date(C.monthStartMs(m)).toISOString()), ["2026-11-30T23:00:00.000Z", "2026-10-31T23:00:00.000Z", "2026-09-30T22:00:00.000Z", "2026-03-31T22:00:00.000Z", "2026-12-31T23:00:00.000Z"]);
}

// ── B
T.generations = [gen("2026-12-05T10:00:00Z", 1, { character_id: ANNA })];
{
  const code = async (b: string | null) => { const r = await get(Q, b); return [r.status, r.body.code ?? "ok"]; };
  check("B 1 no token, malformed, unknown, revoked → one 401", [await code(null), await code("nope"), await code(token("unknown")), await code(token("dead"))], Array(4).fill([401, "bad_token"]));
  check("B 2 the connector's key, the raw intake's, a near name → 403 wrong_key", [await code(token("agent")), await code(token("raw")), await code(token("near"))], Array(3).fill([403, "wrong_key"]));
  check("B 3 switched off, a manager's, a deactivated person's → 403", [await code(token("paused")), await code(token("seat")), await code(token("off"))], [[403, "key_off"], [403, "owners_only"], [403, "account_inactive"]]);
  asked.length = 0;
  await code(token("agent"));
  check("B 4 a refused key reads no generation", asked.includes("generations"), false);
  check("B 5 the costs' key → 200, no-store", [(await get(Q)).status, (await get(Q)).cache], [200, "no-store"]);
  const r1 = await raw.POST(new NextRequest("https://www.ascensuslab.com/api/agency/raw-outfits", { method: "POST", headers: { authorization: `Bearer ${KEY}` }, body: "{}" }));
  check("B 6 the raw-outfit intake refuses the costs' key; its own goes on to the body", [r1.status, ((await r1.json()) as Row).code, (await raw.POST(new NextRequest("https://www.ascensuslab.com/api/agency/raw-outfits", { method: "POST", headers: { authorization: `Bearer ${token("raw")}` }, body: "{}" }))).status], [403, "wrong_key", 400]);
  const r2 = await mcp.POST(new NextRequest(`https://www.ascensuslab.com/api/mcp/${KEY}`, { method: "POST", body: "{}" }), { params: Promise.resolve({ token: KEY }) });
  check("B 7 the MCP refuses the costs' key", r2.status, 403);
  check("B 8 a bad range → 400", [(await get("")).status, (await get("?from=2026-12&to=2026-11")).body.code], [400, "bad_range"]);
  check("B 9 the name fits a token's", K.COSTS_TOKEN_NAME.length <= 40 && K.isMachineTokenName(K.COSTS_TOKEN_NAME), true);
}

// ── C
T.generations = [
  gen("2026-10-31T22:59:59Z", 7, { character_id: ANNA }), // 31 October 23:59 in Paris
  gen("2026-10-31T23:00:00Z", 1.25, { character_id: ANNA }), // 1 November 00:00 in Paris
  gen("2026-11-05T10:00:00Z", 2, { character_id: ANNA, params: { analysisUsd: 0.5 } }),
  gen("2026-11-05T11:00:00Z", 3, { params: { run: { kind: "image", characterId: ELENA } } }),
  gen("2026-11-05T12:00:00Z", 4, { params: { workflow: { runId: "run-1" } } }),
  gen("2026-11-05T13:00:00Z", 5, { params: { run: { kind: "image", characterName: "anna lush" } } }),
  gen("2026-11-05T14:00:00Z", 6, { character_id: GONE }),
  gen("2026-11-05T14:30:00Z", 0.25, { params: { run: { kind: "image", characterId: OLD, characterName: "Elena (old)" } } }), // deleted since
  gen("2026-11-05T15:00:00Z", 0.75),
  gen("2026-11-05T16:00:00Z", null, { character_id: ELENA }), // no price
  gen("2026-11-05T17:00:00Z", null, { mode: "edit", character_id: ELENA }), // an edit made in the app: free
  gen("2026-11-05T18:00:00Z", 9, { character_id: ELENA, trashed_at: "2026-11-06T00:00:00Z" }),
  gen("2026-11-06T10:00:00Z", 100, { character_id: ANNA, status: "failed" }),
  gen("2026-11-06T11:00:00Z", 100, { character_id: ANNA, status: "processing" }),
  gen("2026-11-06T12:00:00Z", 100, { character_id: ANNA, archived_at: "2026-11-07T00:00:00Z" }),
  gen("2026-11-06T13:00:00Z", 100, { character_id: ANNA, user_id: OTHER }),
  gen("2026-11-30T23:00:00Z", 100, { character_id: ANNA }), // 1 December in Paris
];
{
  const { body } = await get("?from=2026-10&to=2026-11");
  check("C 1 November, to the cent", body.months["2026-11"], {
    total_usd: 31.75,
    characters: [
      { id: ELENA, name: "Elena", usd: 16, generations: 5 },
      { id: ANNA, name: "Anna Lush", usd: 8.75, generations: 3 },
      { id: GONE, name: null, usd: 6, generations: 1 },
      { id: OLD, name: "Elena (old)", usd: 0.25, generations: 1 },
    ],
    unassigned: { usd: 0.75, generations: 1 },
    unpriced: 1,
  });
  check("C 2 the evening of 31 October is October's", body.months["2026-10"], { total_usd: 7, characters: [{ id: ANNA, name: "Anna Lush", usd: 7, generations: 1 }], unassigned: { usd: 0, generations: 0 }, unpriced: 0 });
  check("C 3 the answer's head", [body.ok, body.currency, body.timezone, body.from, body.to, Object.keys(body.months)], [true, "USD", "Europe/Paris", "2026-10", "2026-11", ["2026-10", "2026-11"]]);
  check("C 4 a month without a row is there, at 0", (await get("?from=2026-08&to=2026-08")).body.months, { "2026-08": { total_usd: 0, characters: [], unassigned: { usd: 0, generations: 0 }, unpriced: 0 } });
}

// ── D
T.generations = Array.from({ length: 2345 }, (_, i) => gen(new Date(Date.UTC(2026, 11, 2) + i * 60_000).toISOString(), 0.01, { character_id: i % 5 ? ANNA : ELENA }));
{
  const sum = async () => { const m = (await get(Q)).body.months["2026-12"]; return [m.total_usd, m.characters.map((c) => c.generations)]; };
  const want = [23.45, [1876, 469]];
  check("D 1 2,345 rows through the 1,000-row clamp", await sum(), want);
  clamp = 300;
  check("D 2 a server that clamps shorter than the page asked: every row still", await sum(), want);
  clamp = 1000;
  broken = { table: "generations", from: 1000 };
  const r = await quiet(() => get(Q));
  check("D 3 the second page fails → 500, no month answered, the database's words kept out", [r.status, r.body.code, "months" in r.body, /timeout/.test(JSON.stringify(r.body))], [500, "server_error", false, false]);
  broken = { table: "characters", from: 0 };
  check("D 4 the characters cannot be read → 500", (await quiet(() => get(Q))).status, 500);
  broken = { table: "workflow_runs", from: 0 };
  T.generations.push(gen("2026-12-20T10:00:00Z", 4, { params: { workflow: { runId: "run-1" } } }));
  check("D 5 the runs cannot be read → 500 (never moved to unassigned in silence)", (await quiet(() => get(Q))).status, 500);
  broken = null;
  const thrown = async (l: Partial<typeof C.COSTS_LIMITS>) => C.characterCostsOf(createAdminClient(), ACC, ["2026-12"], { ...C.COSTS_LIMITS, ...l }).then(() => "answered", (e: Error) => e.message);
  check("D 6 over the row limit, out of time → thrown", [/over 2000 rows/.test(await thrown({ maxRows: 2000 })), /out of time/.test(await thrown({ budgetMs: 0 }))], [true, true]);
}

// ── E
{
  const lib = src("src/lib/costs/characterCosts.ts");
  const rt = src("src/app/api/agency/character-costs/route.ts");
  check("E 1 read only: GET alone, no write in the code, none asked of the database", [Object.keys(route).filter((k) => /^(GET|POST|PUT|PATCH|DELETE)$/.test(k)), /\.(insert|update|upsert|delete|rpc)\(/.test(lib + rt), writes], [["GET"], false, 0]);
  check("E 2 one money rule: costUsdOf(costRowOf(…))", /costRowOf\(g, run, idx\);\s+const usd = costUsdOf\(row\);/.test(lib), true);
  const { isMachineApiPath } = await import("@/lib/crossSite");
  check("E 3 the machine path, exact", [isMachineApiPath("/api/agency/character-costs"), isMachineApiPath("/api/agency/character-costs/x"), src("src/middleware.ts").includes('pathname === "/api/agency/character-costs"')], [true, false, true]);
  check("E 4 the npm script", JSON.parse(src("package.json")).scripts["character-costs:golden"], "tsx scripts/character-costs-golden.mts");
}

console.log(`\n${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);
