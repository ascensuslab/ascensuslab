// SR1 — how many reels each character has left to remake in Saved (2026-12-27, Adam; docs/changes/2026-12-27-saved-reels-sr1.md):
// GET /api/agency/saved-reels. Offline, free, NO network, NO database: the REAL route and the real Supabase client run on an
// in-memory PostgREST (globalThis.fetch), which refuses every write.
//   A  the key: no token / unknown / revoked → 401; the costs', the raw intake's, the connector's → 403 wrong_key; off, a
//      manager's → 403; this key is refused by the costs, the raw-outfit intake and the MCP
//   B  the numbers: her tree only (subfolders in, free folders, the Trash and another model's out), a reel in two folders
//      once, videos only, our outputs out; remade = marked Done or a finished output made for HER; added = its first save
//   C  a failed read of any table → 500, never a partial count
//   D  the wiring: read only, the npm script
//                                                                     npm run saved-reels:golden   (exit 0 = N/N OK)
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
    console.log(`FAIL  ${name}\n  got  ${g?.slice(0, 1200)}\n  want ${w?.slice(0, 1200)}`);
  }
}

// ── the in-memory PostgREST ──
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://golden-project.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = "golden";
delete process.env.TRENDING_API_URL;
delete process.env.TRENDING_API_KEY;
type Row = Record<string, unknown>;
const T: Record<string, Row[]> = {};
let broken: string | null = null;
let writes = 0;
const asked = new Set<string>();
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
  asked.add(table);
  if (broken === table) return json({ message: "canceling statement due to statement timeout", code: "57014" }, 500);
  let rows = T[table];
  if (!rows) return json({ message: `no table ${table}`, code: "PGRST205" }, 404);
  let offset = 0;
  let limit = 1000;
  for (const [k, v] of url.searchParams) {
    if (k === "select" || k === "order") continue;
    if (k === "offset") { offset = Number(v); continue; }
    if (k === "limit") { limit = Math.min(1000, Number(v)); continue; }
    const not = v.startsWith("not.");
    const [, op, arg] = /^(\w+)\.(.*)$/.exec(not ? v.slice(4) : v)!;
    const col = k === "params->originals" ? "originals" : k;
    rows = rows.filter((r) => {
      const x = r[col] ?? null;
      const hit = op === "is" ? (arg === "null" ? x === null : String(x) === arg)
        : op === "eq" ? String(x) === arg
        : op === "gt" ? Number(x) > Number(arg)
        : op === "in" ? arg.slice(1, -1).split(",").map((s) => s.replace(/^"|"$/g, "")).includes(String(x))
        : null;
      if (hit === null) throw new Error(`golden: operator ${op}`);
      return hit !== not;
    });
  }
  return json(rows.slice(offset, offset + limit));
}) as typeof fetch;

const K = await import("@/lib/mcp/machineKey");
const { clearMadeCache } = await import("@/lib/trending/madeServer");
const { NextRequest } = await import("next/server");
const route = await import("@/app/api/agency/saved-reels/route");
const costs = await import("@/app/api/agency/character-costs/route");
const raw = await import("@/app/api/agency/raw-outfits/route");
const mcp = await import("@/app/api/mcp/[token]/route");

const uuid = (n: number) => `${String(n).padStart(8, "0")}-0000-4000-8000-000000000001`;
const [ACC, SEAT, OTHER, GONE] = [uuid(1), uuid(2), uuid(3), uuid(4)];
const [ANNA, ELENA, EMMA] = [uuid(11), uuid(12), uuid(13)];
const token = (n: string) => `rs_${n.padEnd(32, "0")}`;
const tok = (t: string, name: string, over: Row = {}): Row => ({ id: t.slice(0, 9), user_id: ACC, name, token_hint: "", created_at: "2026-12-01T00:00:00Z", last_used_at: null, revoked_at: null, daily_usd_cap: 2, max_in_flight: 1, paused: false, internal: false, token_hash: createHash("sha256").update(t).digest("hex"), ...over });
const KEY = token("saved");
T.api_tokens = [
  tok(KEY, K.SAVED_TOKEN_NAME),
  tok(token("costs"), K.COSTS_TOKEN_NAME),
  tok(token("agent"), "Agent"),
  tok(token("raw"), "Machine: Raw outfits intake (VPS)"),
  tok(token("near"), `${K.SAVED_TOKEN_NAME} 2`),
  tok(token("dead"), K.SAVED_TOKEN_NAME, { revoked_at: "2026-12-02T00:00:00Z" }),
  tok(token("paused"), K.SAVED_TOKEN_NAME, { paused: true }),
  tok(token("seat"), K.SAVED_TOKEN_NAME, { user_id: SEAT }),
];
T.profiles = [{ id: ACC, is_active: true, account_id: ACC }, { id: SEAT, is_active: true, account_id: ACC }];
T.account_members = [
  { member_user_id: ACC, account_id: ACC, role: "owner", display_name: "Adam", removed_at: null, added_at: "2026-10-01T00:00:00Z" },
  { member_user_id: SEAT, account_id: ACC, role: "manager", display_name: "Lia", removed_at: null, added_at: "2026-10-02T00:00:00Z" },
  { member_user_id: GONE, account_id: ACC, role: "manager", display_name: "James", removed_at: "2026-12-20T00:00:00Z", added_at: "2026-10-03T00:00:00Z" },
];
T.account_file_owners = [];
T.characters = [
  { id: ANNA, name: "Anna Lush", agency_names: ["Anna"], user_id: ACC },
  { id: ELENA, name: "Elena", agency_names: [], user_id: ACC },
  { id: EMMA, name: "Emma", agency_names: [], user_id: ACC },
  { id: uuid(14), name: "Hers", agency_names: [], user_id: OTHER },
];
const folder = (id: string, name: string, over: Row = {}): Row => ({ id, user_id: ACC, name, parent_id: null, character_id: null, sort: 0, system: null, created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z", ...over });
const [F_ANNA, F_SUB, F_ELENA, F_FREE, F_TRASH, F_EMMA] = [21, 22, 23, 24, 25, 26].map(uuid);
T.saved_folders = [
  folder(F_ANNA, "Anna", { character_id: ANNA }), folder(F_SUB, "Uni", { parent_id: F_ANNA }), folder(F_ELENA, "Elena", { character_id: ELENA }),
  folder(F_FREE, "Fails"), folder(F_TRASH, "Trash", { system: "trash", character_id: ANNA }), folder(F_EMMA, "Emma", { character_id: EMMA }),
];
const day = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * day).toISOString();
let n = 100;
const save = (folder_id: string, item_id: string | null, days: number, by: string | null = SEAT, over: Row = {}): Row => ({ id: uuid(++n), user_id: ACC, folder_id, item_id, generation_id: null, media_index: -1, character_id: null, note: null, sort: 0, file: null, created_at: ago(days), saved_by: by, ...over });
const item = (id: string, type: "reel" | "carousel", over: Row = {}): Row => {
  const media = type === "reel" ? [{ url: `https://x.example/${id}.mp4`, kind: "video" }] : [{ url: `https://x.example/${id}-1.jpg`, kind: "image" }, { url: `https://x.example/${id}-2.mp4`, kind: "video" }];
  return { id, raw: { id, type, network: "instagram", country: "US", status: "todo", author_handle: "@a", original_url: `https://www.instagram.com/reel/${id}/`, caption: null, tags: [], models: [], models_done: [], added_by: { id: "a", name: "A" }, created_at: ago(30), updated_at: ago(30), media }, files: null, status: "todo", models_done: [], source: "telegram", network: "instagram", type, media_count: media.length, profile_handle: null, profile_models: null, agency_created_at: ago(30), copy_status: "done", copy_attempts: 0, deleted_at: null, ...over };
};
T.trending_items = [
  item("t:left", "reel"), item("t:sub", "reel"), item("t:marked", "reel"), item("t:made", "reel"), item("t:madeother", "reel"), item("t:failed", "reel"),
  item("t:agency", "reel", { models_done: ["anna"] }), item("t:post", "carousel"), item("t:free", "reel"), item("t:elena", "reel"), item("t:trash", "reel"), item("t:deleted", "reel", { deleted_at: ago(1) }), item("t:alldone", "reel", { status: "done" }),
];
T.saved_items = [
  save(F_ANNA, "t:left", 20), save(F_SUB, "t:left", 1, ACC), // first saved 20 days ago: not added this week
  save(F_SUB, "t:sub", 2, GONE), // the last one added, by James (removed since: still named)
  save(F_ANNA, "t:marked", 9), save(F_ANNA, "t:made", 3), save(F_ANNA, "t:madeother", 10), save(F_ANNA, "t:failed", 10), save(F_ANNA, "t:agency", 10), save(F_ANNA, "t:alldone", 12), save(F_ANNA, "t:deleted", 15),
  save(F_ANNA, "t:post", 1), // a carousel: its first media is a picture
  save(F_ANNA, "t:post", 11, SEAT, { media_index: 1 }), // its second one is a video
  save(F_ANNA, null, 1, ACC, { generation_id: uuid(90) }), // an output of ours
  save(F_FREE, "t:free", 1), save(F_TRASH, "t:trash", 1),
  save(F_ELENA, "t:elena", 40, null), save(F_ELENA, "t:made", 40, null),
];
T.source_marks = [{ user_id: ACC, source_key: "trending:t:marked", character_id: ANNA, marked_at: ago(1) }, { user_id: ACC, source_key: "trending:t:left", character_id: ELENA, marked_at: ago(1) }];
T.trending_copies = [];
const run = (id: string, itemId: string, character: string): Row => ({ id, user_id: ACC, parent_run_id: null, created_at: ago(1), originals: [`${itemId}#0`], character });
T.workflow_runs = [run(uuid(71), "t:made", ANNA), run(uuid(72), "t:madeother", ELENA), run(uuid(73), "t:failed", ANNA)];
const gen = (run_id: string, status: string): Row => ({ id: uuid(++n), user_id: ACC, run_id, mode: "model", image_urls: ["https://x.example/o.mp4"], workflow: null, kind: "video", swap: null, swapOutputs: null, status, archived_at: null, dismissed_at: null, trashed_at: null });
T.generations = [gen(uuid(71), "completed"), gen(uuid(72), "completed"), gen(uuid(73), "failed")];

type Body = { ok: boolean; code?: string; characters?: { id: string; total: number; left: number; added_7d: number; last_at: string | null; last_by: string | null }[] };
const get = async (bearer: string | null = KEY) => {
  clearMadeCache();
  const res = await route.GET(new NextRequest("https://www.ascensuslab.com/api/agency/saved-reels", bearer === null ? {} : { headers: { authorization: `Bearer ${bearer}` } }));
  return { status: res.status, cache: res.headers.get("cache-control"), body: (await res.json()) as Body };
};
const quiet = async <V,>(f: () => Promise<V>): Promise<V> => {
  const [e, w] = [console.error, console.warn];
  console.error = console.warn = () => undefined;
  try { return await f(); } finally { console.error = e; console.warn = w; }
};

// ── A
{
  const code = async (b: string | null) => { const r = await get(b); return [r.status, r.body.code ?? "ok"]; };
  check("A 1 no token, malformed, unknown, revoked → one 401", [await code(null), await code("nope"), await code(token("unknown")), await code(token("dead"))], Array(4).fill([401, "bad_token"]));
  check("A 2 the costs' key, the connector's, the raw intake's, a near name → 403 wrong_key", [await code(token("costs")), await code(token("agent")), await code(token("raw")), await code(token("near"))], Array(4).fill([403, "wrong_key"]));
  check("A 3 switched off, a manager's → 403", [await code(token("paused")), await code(token("seat"))], [[403, "key_off"], [403, "owners_only"]]);
  asked.clear();
  await code(token("costs"));
  check("A 4 a refused key reads nothing of Saved", ["saved_items", "saved_folders", "trending_items"].some((t) => asked.has(t)), false);
  const auth = { headers: { authorization: `Bearer ${KEY}` } };
  const [c, r, m] = [
    await costs.GET(new NextRequest("https://www.ascensuslab.com/api/agency/character-costs?from=2026-12&to=2026-12", auth)),
    await raw.POST(new NextRequest("https://www.ascensuslab.com/api/agency/raw-outfits", { method: "POST", body: "{}", ...auth })),
    await mcp.POST(new NextRequest(`https://www.ascensuslab.com/api/mcp/${KEY}`, { method: "POST", body: "{}" }), { params: Promise.resolve({ token: KEY }) }),
  ];
  check("A 5 this key opens nothing else: the costs, the raw-outfit intake, the MCP", [[c.status, ((await c.json()) as Body).code], [r.status, ((await r.json()) as Body).code], m.status], [[403, "wrong_key"], [403, "wrong_key"], 403]);
  check("A 6 the name fits a token's", K.SAVED_TOKEN_NAME.length <= 40 && K.isMachineTokenName(K.SAVED_TOKEN_NAME) && !K.isCostsTokenName(K.SAVED_TOKEN_NAME), true);
}

// ── B
{
  const r = await get();
  const of = (id: string) => r.body.characters?.find((c) => c.id === id);
  check("B 1 200, no-store, the account's characters only", [r.status, r.cache, r.body.characters?.map((c) => c.id)], [200, "no-store", [ANNA, ELENA, EMMA]]);
  // her reels: left, sub, marked, made, madeother, failed, agency, alldone, deleted, the post's video slide = 10
  // remade: marked, made, agency, alldone → 6 left (madeother was made for Elena, failed gave nothing)
  check("B 2 Anna: subfolders in, twice-saved once, the photo post, our output, free folders and the Trash out", [of(ANNA)?.total, of(ANNA)?.left], [10, 6]);
  check("B 3 added in 7 days = by the first save, remade since or not", of(ANNA)?.added_7d, 2);
  check("B 4 the last one added, and by whom (a removed member still named)", [of(ANNA)?.last_at, of(ANNA)?.last_by], [T.saved_items[2].created_at, "James"]);
  check("B 5 Elena: the same reel made for Anna is still hers to remake; nobody recorded → null", [of(ELENA)?.total, of(ELENA)?.left, of(ELENA)?.added_7d, of(ELENA)?.last_by], [2, 2, 0, null]);
  check("B 6 Emma: an empty folder → zeros", of(EMMA), { id: EMMA, name: "Emma", total: 0, left: 0, added_7d: 0, last_at: null, last_by: null });
}

// ── C
for (const t of ["characters", "saved_folders", "saved_items", "trending_items", "source_marks", "workflow_runs", "generations"]) {
  broken = t;
  const r = await quiet(() => get());
  check(`C ${t} not read → 500, no number`, [r.status, r.body.code, r.body.characters ?? null], [500, "server_error", null]);
  broken = null;
}

// ── D
{
  const lib = src("src/lib/saved/savedReels.ts");
  check("D 1 nothing was written, and no copy is asked for", [writes, /\blistSaved\(|\.ask\(/.test(lib.replace(/^\/\/.*$/gm, ""))], [0, false]);
  check("D 2 GET only", Object.keys(route).filter((k) => /^(GET|POST|PUT|PATCH|DELETE)$/.test(k)), ["GET"]);
  check("D 3 the npm script", (JSON.parse(src("package.json")) as { scripts: Row }).scripts["saved-reels:golden"], "tsx scripts/saved-reels-golden.mts");
}

console.log(`\nsaved-reels golden: ${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);
