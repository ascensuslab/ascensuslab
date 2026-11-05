// LB3 — the Library's character folders: the links (2026-11-05 — opus5-changes/2026-11-05-library-characters-lb3/BRIEF.md §2–3,
// §7; docs/LIBRARY.md "The tree, the characters' folders and the links (LB3)"). Offline, free, NO network: every fetch is
// answered here — the service-role client (supabase-js, the REAL one the routes make) talks to an in-memory PostgREST on a
// fake host, the session is apiRoute.setSessionDeps'; anything else throws.
//   A  readLinkBody: the body's refusals in words (400) — no body, item_ids not a list / empty / over 500, `on` not a
//      boolean; an id that is not a UUID → 404 in the words of the route that owns it; the ids lowercased, each once
//   B  POST /api/wardrobe/links on the fake database: 401 without a session; on → ONE upsert of { item_id, character_id,
//      user_id = the account, added_by = the person } with on_conflict item_id,character_id + ignore-duplicates, the answer
//      = every asked picture's links; the same again → no second row; off → ONE delete scoped by the account, the
//      character and the pictures; another account's character / one picture of another account → 404 in words and
//      NOTHING written; a member seat links (user_id the account, added_by the member); the table missing → 503 in words
//      (the migration named); another database error → 500
//   C  GET /api/wardrobe: every item carries `characters` (the order linked; [] = none) — ?library=1 and ?kind= alike, ONE
//      read of the table for the account (paged: 1 001 links → 2 reads); ?character=<id> → her folder (linked + her ★
//      default, the list's order) — with ?library=1 the folders too; another account's character / not a UUID → 404; the
//      table missing → every `characters` [] and her folder = her default only
//   D  the wiring: the route (POST only, requireActiveUser before the body), the server module (no next/*), the migration
//      (the review header, idempotent, RLS on with no policy, the key, the index, the cascades) and its rollback, the
//      package.json line; nothing reached the network
//                                                                     npm run wardrobe:links-golden   (exit 0 = N/N OK)
import { readFileSync } from "node:fs";
import { join } from "node:path";

type Obj = Record<string, unknown>;
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const ROOT = new URL("..", import.meta.url).pathname;
const src = (p: string) => readFileSync(join(ROOT, p), "utf8");

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) {
    pass++;
    console.log(`PASS  ${name}`);
  } else {
    fail++;
    console.log(`FAIL  ${name}\n  got  ${g?.slice(0, 900)}\n  want ${w?.slice(0, 900)}`);
  }
}
const section = (s: string) => console.log(`· ${s}`);

// ── the in-memory PostgREST (wardrobe-uses-golden's, + DELETE and offset): /rest/v1/<table>?select=…&col=eq.x&col=in.(a,b)
//    &order=c.asc,d.desc&offset=n&limit=n ──
const SB = "https://golden.supabase.invalid";
process.env.NEXT_PUBLIC_SUPABASE_URL = SB;
process.env.SUPABASE_SERVICE_ROLE_KEY = "golden-service-key";
type Req = { method: string; table: string; params: Record<string, string>; prefer: string; body?: unknown };
const pg = {
  tables: {} as Record<string, Obj[]>,
  missing: new Set<string>(),
  /** the next request to this table answers this error (500) */
  failNext: null as { table: string; code: string; message: string } | null,
  log: [] as Req[],
  reset(tables: Record<string, Obj[]>) {
    this.tables = JSON.parse(JSON.stringify(tables));
    this.missing = new Set();
    this.failNext = null;
    this.log = [];
  },
};
const RESERVED = new Set(["select", "order", "limit", "offset", "on_conflict", "columns"]);
function project(row: Obj, select: string | undefined): Obj {
  if (!select || select === "*") return { ...row };
  const out: Obj = {};
  for (const c of select.split(",")) out[c] = row[c] ?? null;
  return out;
}
function parseIn(v: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (const ch of v.slice(1, -1)) {
    if (ch === '"') q = !q;
    else if (ch === "," && !q) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out;
}
function matches(row: Obj, params: Record<string, string>): boolean {
  for (const [col, f] of Object.entries(params)) {
    if (RESERVED.has(col)) continue;
    const v = row[col];
    if (f.startsWith("eq.")) {
      if (String(v) !== f.slice(3)) return false;
    } else if (f.startsWith("in.")) {
      if (!parseIn(f.slice(3)).includes(String(v))) return false;
    } else throw new Error(`golden PostgREST: the filter ${col}=${f} is not faked`);
  }
  return true;
}
const json = (status: number, body: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
function postgrest(url: URL, init: RequestInit | undefined): Response {
  const table = url.pathname.replace(/^\/rest\/v1\//, "");
  const method = (init?.method ?? "GET").toUpperCase();
  const h = new Headers(init?.headers);
  const prefer = h.get("prefer") ?? "";
  const params = Object.fromEntries(url.searchParams.entries());
  const body = init?.body ? JSON.parse(String(init.body)) : undefined;
  pg.log.push({ method, table, params, prefer, ...(body !== undefined ? { body } : {}) });
  if (pg.missing.has(table)) return json(404, { code: "PGRST205", message: `Could not find the table 'public.${table}' in the schema cache`, details: null, hint: null });
  if (pg.failNext && pg.failNext.table === table) {
    const { code, message } = pg.failNext;
    pg.failNext = null;
    return json(500, { code, message, details: null, hint: null });
  }
  const t = (pg.tables[table] ??= []);
  if (method === "GET") {
    let rows = t.filter((r) => matches(r, params));
    for (const o of (params.order ?? "").split(",").filter(Boolean).reverse()) {
      const [col, dir] = o.split(".");
      const s = dir === "desc" ? -1 : 1;
      rows = [...rows].sort((a, b) => (String(a[col]) < String(b[col]) ? -s : String(a[col]) > String(b[col]) ? s : 0));
    }
    const from = Number(params.offset ?? 0);
    rows = rows.slice(from, params.limit ? from + Number(params.limit) : undefined);
    return json(200, rows.map((r) => project(r, params.select)));
  }
  if (method === "POST") {
    const rows = (Array.isArray(body) ? body : [body]) as Obj[];
    const keys = (params.on_conflict ?? "id").split(",");
    const ignore = prefer.includes("resolution=ignore-duplicates");
    const key = (r: Obj) => keys.map((k) => String(r[k])).join("/");
    const have = new Set(t.map(key));
    for (const r0 of rows) {
      const r: Obj = { ...r0, added_at: r0.added_at ?? `2026-11-05T12:00:${String(t.length).padStart(2, "0")}.000Z` };
      if (have.has(key(r))) {
        if (ignore) continue;
        return json(409, { code: "23505", message: "duplicate key value violates unique constraint", details: null, hint: null });
      }
      have.add(key(r));
      t.push(r);
    }
    return json(201, undefined);
  }
  if (method === "DELETE") {
    pg.tables[table] = t.filter((r) => !matches(r, params));
    return new Response(null, { status: 204 });
  }
  throw new Error(`golden PostgREST: ${method} is not faked`);
}

const blocked: string[] = [];
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (raw.startsWith(`${SB}/rest/v1/`)) return postgrest(new URL(raw), init);
  blocked.push(raw);
  throw new Error(`golden: no network (${raw.slice(0, 80)})`);
}) as typeof fetch;

const L = await import("@/lib/wardrobeLinks");
const AR = await import("@/lib/apiRoute");
const { createAdminClient } = await import("@/lib/supabase/server");
const { NextRequest } = await import("next/server");
const linksRoute = await import("@/app/api/wardrobe/links/route");
const wardrobeRoute = await import("@/app/api/wardrobe/route");
const { LINKS_NOT_SET_UP, LINK_IDS_MAX } = await import("@/lib/wardrobe");

const OWNER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const MEMBER = "33333333-3333-4333-8333-333333333333";
const ANNA = "c1000000-0000-4000-8000-000000000001";
const ARIA = "c1000000-0000-4000-8000-000000000002";
const THEIRS = "c1000000-0000-4000-8000-0000000000ff"; // another account's character
const I1 = "a0000000-0000-4000-8000-000000000001";
const I2 = "a0000000-0000-4000-8000-000000000002";
const I3 = "a0000000-0000-4000-8000-000000000003";
const IX = "a0000000-0000-4000-8000-0000000000ff"; // another account's picture
const STORE = "https://storage.realstagram.ai";
const item = (id: string, folder: string, user = OWNER, kind = "outfit", sort = 0) => ({
  id, user_id: user, kind, folder, url: `${STORE}/wardrobe/${user}/${kind}/${id.slice(-2)}.jpg`, name: `${id.slice(-2)}.jpg`, width: 900, height: 1600, sort,
  created_at: "2026-11-01T10:00:00.000Z", labels: {}, tags: [], made_by: "user", description: null, description_model: null,
});
const PROFILES = [
  { id: OWNER, is_active: true, username: "team", account_id: OWNER },
  { id: OTHER, is_active: true, username: "other", account_id: OTHER },
  { id: MEMBER, is_active: true, username: "rhein", account_id: OWNER },
];
const fixture = (links: Obj[] = []) => ({
  profiles: PROFILES,
  account_members: [{ account_id: OWNER, member_user_id: MEMBER, role: "member", display_name: "Rhein", removed_at: null }],
  characters: [
    { id: ANNA, user_id: OWNER, name: "Anna Lush", default_outfit_id: I3 },
    { id: ARIA, user_id: OWNER, name: "Aria", default_outfit_id: null },
    { id: THEIRS, user_id: OTHER, name: "Theirs", default_outfit_id: null },
  ],
  wardrobe_items: [item(I1, "outfits/casual", OWNER, "outfit", 1), item(I2, "backgrounds/rooms", OWNER, "background", 2), item(I3, "outfits/lingerie", OWNER, "outfit", 3), item(IX, "outfits", OTHER)],
  wardrobe_folders: [{ user_id: OWNER, path: "outfits/empty", made_by: "user", created_at: "2026-11-01T10:00:00.000Z" }],
  wardrobe_character_items: links,
});
const as = (sub: string | null) => AR.setSessionDeps({ claims: async () => (sub ? { sub } : null), admin: () => createAdminClient() });
const ans = async (p: Promise<Response>) => {
  const r = await p;
  return { status: r.status, body: (await r.json().catch(() => null)) as Any };
};
const post = (body: unknown) =>
  ans(linksRoute.POST(new NextRequest("http://localhost/api/wardrobe/links", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } })));
const get = (qs: string) => ans(wardrobeRoute.GET(new NextRequest(`http://localhost/api/wardrobe${qs}`)));
const linkRows = () => (pg.tables.wardrobe_character_items ?? []).map((r) => `${String(r.item_id).slice(-2)}>${r.character_id === ANNA ? "anna" : r.character_id === ARIA ? "aria" : r.character_id}`).sort();
const writes = () => pg.log.filter((r) => r.table === "wardrobe_character_items" && r.method !== "GET");

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("A readLinkBody");
{
  const r = L.readLinkBody;
  const err = (x: ReturnType<typeof r>) => ("error" in x ? [x.status, x.error] : x.ok);
  check("A the refusals in words: no body / an array · item_ids missing, empty, over the cap · on not a boolean (400); an id that is not a UUID → 404 in its owner's words", [
    err(r(null)), err(r([1])), err(r({ character_id: ANNA, on: true })), err(r({ item_ids: [], character_id: ANNA, on: true })),
    err(r({ item_ids: Array.from({ length: LINK_IDS_MAX + 1 }, () => I1), character_id: ANNA, on: true })), err(r({ item_ids: [I1], character_id: ANNA, on: "yes" })),
    err(r({ item_ids: [I1, "nope"], character_id: ANNA, on: true })), err(r({ item_ids: [I1], character_id: "nope", on: false })),
  ], [
    [400, "The request has no pictures."], [400, "The request has no pictures."], [400, "item_ids must list 1 to 500 picture ids."], [400, "item_ids must list 1 to 500 picture ids."],
    [400, "item_ids must list 1 to 500 picture ids."], [400, "on must be true (link) or false (unlink)."], [404, "wardrobe item not found"], [404, "character not found"],
  ]);
  check("A a good body: the ids lowercased and each once, the character lowercased, on kept", err(r({ item_ids: [I1.toUpperCase(), I1, I2], character_id: ANNA.toUpperCase(), on: true })), { itemIds: [I1, I2], characterId: ANNA, on: true });
  check("A the missing-table words: 42P01, PGRST205, Postgres' sentence; another error is not", [
    L.isMissingLinksTable({ code: "42P01", message: "x" }), L.isMissingLinksTable({ code: "PGRST205", message: "x" }),
    L.isMissingLinksTable({ code: null, message: 'relation "public.wardrobe_character_items" does not exist' }), L.isMissingLinksTable({ code: "XX000", message: "boom" }), L.isMissingLinksTable(null),
  ], [true, true, true, false, false]);
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("B POST /api/wardrobe/links");
{
  pg.reset(fixture());
  as(null);
  check("B no session → 401, nothing read", [(await post({ item_ids: [I1], character_id: ANNA, on: true })).status, pg.log.filter((r) => r.table !== "profiles").length], [401, 0]);
  as(OWNER);
  pg.log = [];
  const on = await post({ item_ids: [I1, I2], character_id: ANNA, on: true });
  check("B on: 200 — each asked picture's links after the write", on, { status: 200, body: { items: [{ id: I1, characters: [ANNA] }, { id: I2, characters: [ANNA] }] } });
  const ups = writes();
  check("B on: ONE upsert — the rows { item_id, character_id, user_id = the account, added_by = the person }, on_conflict item_id,character_id, ignore-duplicates", ups.map((r) => ({
    m: r.method, on: r.params.on_conflict, ignore: r.prefer.includes("resolution=ignore-duplicates"), body: r.body,
  })), [{ m: "POST", on: "item_id,character_id", ignore: true, body: [
    { item_id: I1, character_id: ANNA, user_id: OWNER, added_by: OWNER },
    { item_id: I2, character_id: ANNA, user_id: OWNER, added_by: OWNER },
  ] }]);
  check("B on: the character and the pictures checked as the account's (characters by id + user_id; wardrobe_items user_id + id in (…))", [
    pg.log.find((r) => r.table === "characters")?.params, pg.log.find((r) => r.table === "wardrobe_items")?.params,
  ], [{ select: "id,default_outfit_id", id: `eq.${ANNA}`, user_id: `eq.${OWNER}` }, { select: "id", user_id: `eq.${OWNER}`, id: `in.(${I1},${I2})` }]);
  await post({ item_ids: [I1], character_id: ANNA, on: true });
  await post({ item_ids: [I1], character_id: ARIA, on: true });
  check("B the same link again → no second row; another character → its own row", linkRows(), ["01>anna", "01>aria", "02>anna"]);
  const again = await post({ item_ids: [I1], character_id: ARIA, on: true });
  check("B the answer lists every character the picture is linked to, in the order linked", again.body, { items: [{ id: I1, characters: [ANNA, ARIA] }] });
  pg.log = [];
  const off = await post({ item_ids: [I1, I3], character_id: ANNA, on: false });
  const dels = writes();
  check("B off: ONE delete scoped by the account, the character and the pictures; the answer (I3 — her default — had no link: [] — the folder keeps it, read live)", [
    dels.map((r) => ({ m: r.method, ...r.params })), off, linkRows(),
  ], [
    [{ m: "DELETE", user_id: `eq.${OWNER}`, character_id: `eq.${ANNA}`, item_id: `in.(${I1},${I3})` }],
    { status: 200, body: { items: [{ id: I1, characters: [ARIA] }, { id: I3, characters: [] }] } },
    ["01>aria", "02>anna"],
  ]);
  pg.log = [];
  const theirs = await post({ item_ids: [I1], character_id: THEIRS, on: true });
  const mixed = await post({ item_ids: [I1, IX], character_id: ANNA, on: true });
  const unknown = await post({ item_ids: ["a0000000-0000-4000-8000-000000000099"], character_id: ANNA, on: false });
  check("B another account's character → 404 \"character not found\"; one picture of another account (or unknown) → 404 \"wardrobe item not found\"; NOTHING written", [
    theirs, mixed, unknown, writes().length, linkRows(),
  ], [
    { status: 404, body: { error: "character not found" } }, { status: 404, body: { error: "wardrobe item not found" } }, { status: 404, body: { error: "wardrobe item not found" } }, 0, ["01>aria", "02>anna"],
  ]);
  check("B a bad body → its 400 in words (before any read)", [await post({ item_ids: "x", character_id: ANNA, on: true }), await post({ item_ids: [I1], character_id: ANNA })], [
    { status: 400, body: { error: "item_ids must list 1 to 500 picture ids." } }, { status: 400, body: { error: "on must be true (link) or false (unlink)." } },
  ]);

  // a member seat works on the team's content: the account's rows, the member as added_by
  as(MEMBER);
  pg.log = [];
  const byMember = await post({ item_ids: [I3], character_id: ARIA, on: true });
  check("B a member links: 200, user_id = the account, added_by = the member", [byMember.status, writes()[0]?.body], [200, [{ item_id: I3, character_id: ARIA, user_id: OWNER, added_by: MEMBER }]]);
  as(OTHER);
  check("B the other account: our character → 404, our picture with its own character → 404", [
    (await post({ item_ids: [I1], character_id: ANNA, on: true })).status, (await post({ item_ids: [I1], character_id: THEIRS, on: true })).status,
  ], [404, 404]);

  // the table missing → 503 in words; another error → 500
  as(OWNER);
  pg.reset(fixture());
  pg.missing.add("wardrobe_character_items");
  const m1 = await post({ item_ids: [I1], character_id: ANNA, on: true });
  const m2 = await post({ item_ids: [I1], character_id: ANNA, on: false });
  check("B the table missing (phase-ca not applied) → 503 \"Character folders are not set up yet — run …sql first\" (link and unlink)", [m1, m2.status, LINKS_NOT_SET_UP], [
    { status: 503, body: { error: "Character folders are not set up yet — run supabase/phase-ca-library-character-links.sql first." } }, 503,
    "Character folders are not set up yet — run supabase/phase-ca-library-character-links.sql first.",
  ]);
  pg.reset(fixture());
  pg.failNext = { table: "wardrobe_character_items", code: "XX000", message: "the write failed" };
  const e = await post({ item_ids: [I1], character_id: ANNA, on: true });
  check("B another database error → 500 with words", [e.status, /the write failed/.test(e.body?.error ?? "")], [500, true]);
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("C GET /api/wardrobe — the items' links, a character's folder");
{
  const links = [
    { item_id: I1, character_id: ANNA, user_id: OWNER, added_by: OWNER, added_at: "2026-11-05T10:00:00.000Z" },
    { item_id: I2, character_id: ARIA, user_id: OWNER, added_by: OWNER, added_at: "2026-11-05T10:00:01.000Z" },
    { item_id: I1, character_id: ARIA, user_id: OWNER, added_by: OWNER, added_at: "2026-11-05T10:00:02.000Z" },
    { item_id: IX, character_id: THEIRS, user_id: OTHER, added_by: OTHER, added_at: "2026-11-05T10:00:03.000Z" },
  ];
  pg.reset(fixture(links));
  as(OWNER);
  pg.log = [];
  const lib = await get("?library=1");
  const ch = (b: Any) => (b?.items ?? []).map((it: Any) => [String(it.id).slice(-2), it.characters]);
    // the list keeps listWardrobeForUser's order (kind, folder, sort): the background first
  check("C ?library=1: every item carries `characters` in the order linked ([] = none); another account's links never seen; the folders as before", [lib.status, ch(lib.body), lib.body?.folders?.map((f: Any) => f.path)], [
    200, [["02", [ARIA]], ["01", [ANNA, ARIA]], ["03", []]], ["outfits/empty"],
  ]);
  const reads = pg.log.filter((r) => r.table === "wardrobe_character_items");
  check("C ONE read of the account's links: user_id = the account, in the order linked, a page of 1 000", reads.map((r) => ({ m: r.method, ...r.params })), [
    { m: "GET", select: "item_id,character_id", user_id: `eq.${OWNER}`, order: "added_at.asc,item_id.asc,character_id.asc", offset: "0", limit: "1000" },
  ]);
  check("C ?kind=outfit too (the Studio's list keeps its items, plus the field)", ch((await get("?kind=outfit")).body), [["01", [ANNA, ARIA]], ["03", []]]);
  const anna = await get(`?library=1&character=${ANNA}`);
  check("C ?library=1&character=<Anna>: her folder — the linked picture + her ★ default (no link row), the list's order; the folders too", [anna.status, ch(anna.body), anna.body?.folders?.length], [200, [["01", [ANNA, ARIA]], ["03", []]], 1]);
  check("C ?character=<Aria> (no ?library): her two links (the list's order)", ch((await get(`?character=${ARIA}`)).body), [["02", [ARIA]], ["01", [ANNA, ARIA]]]);
  check("C ?character= another account's / not a UUID → 404 \"character not found\" (either form)", [await get(`?library=1&character=${THEIRS}`), (await get("?character=nope")).status], [
    { status: 404, body: { error: "character not found" } }, 404,
  ]);
  pg.reset(fixture(links));
  pg.missing.add("wardrobe_character_items");
  const none = await get("?library=1");
  check("C the table missing → every `characters` [] (200), her folder = her default only", [none.status, ch(none.body), ch((await get(`?library=1&character=${ANNA}`)).body)], [200, [["02", []], ["01", []], ["03", []]], [["03", []]]]);
  pg.reset(fixture(links));
  pg.failNext = { table: "wardrobe_character_items", code: "XX000", message: "the read failed" };
  const bad = await get("?library=1");
  check("C another database error on the links → 500 with words", [bad.status, /the read failed/.test(bad.body?.error ?? "")], [500, true]);
  // paging: 1 001 links → two reads (offset 0, then 1 000)
  const many = Array.from({ length: 1001 }, (_, i) => ({
    item_id: `b0000000-0000-4000-8000-${String(i).padStart(12, "0")}`, character_id: ANNA, user_id: OWNER, added_by: OWNER, added_at: `2026-11-05T10:00:00.${String(i).padStart(3, "0")}Z`,
  }));
  pg.reset(fixture(many));
  const map = await L.readAccountLinks(createAdminClient(), OWNER);
  check("C 1 001 links → two reads of 1 000 + 1, every link kept", [pg.log.filter((r) => r.table === "wardrobe_character_items").map((r) => r.params.offset), map.size], [["0", "1000"], 1001]);
  check("C characterFolderItems: linked or her default, the list's order", L.characterFolderItems([{ id: "x", characters: [] }, { id: "y", characters: [ARIA] }, { id: "z", characters: [ANNA] }], { id: ANNA, default_outfit_id: "x" }).map((x) => x.id), ["x", "z"]);
  AR.setSessionDeps(null);
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("D the wiring");
{
  const route = src("src/app/api/wardrobe/links/route.ts");
  check("D the route: POST only, requireActiveUser first (before the body is read), the account's id + the person (actorOf — TM1's actor-column writer), the 503 for LinksNotSetUp", [
    [...route.matchAll(/^export (?:async function|const) (\w+)/gm)].map((m) => m[1]),
    /export async function POST\(req: NextRequest\) \{\n  const \{ user, refusal \} = await requireActiveUser\(\);\n  if \(!user\) return refusal;\n/.test(route) && route.indexOf("requireActiveUser()") < route.indexOf("req.json()"),
    /writeCharacterLinks\(createAdminClient\(\), user\.id, actorOf\(user\), read\.ok\)/.test(route), /e instanceof LinksNotSetUp\) return NextResponse\.json\(\{ error: e\.message \}, \{ status: 503 \}\)/.test(route),
  ], [["POST"], true, true, true]);
  const mod = src("src/lib/wardrobeLinks.ts");
  check("D wardrobeLinks.ts: no next/*, no \"server-only\"; the wardrobe route reads it (linkedList)", [/from "next\//.test(mod), /import "server-only"/.test(mod), /linkedList\(admin, user\.id, /.test(src("src/app/api/wardrobe/route.ts"))], [false, false, true]);
  const sql = src("supabase/phase-ca-library-character-links.sql");
  check("D the migration: the review header, NOT APPLIED yet, idempotent, the table's key + cascades, the index, RLS on with no policy, the service role's grant", [
    sql.startsWith("-- FOR DANIEL TO REVIEW AND RUN — phase-ca"), /NOT APPLIED YET/.test(sql), /create table if not exists public\.wardrobe_character_items/.test(sql),
    /item_id\s+uuid not null references public\.wardrobe_items\(id\) on delete cascade/.test(sql), /character_id uuid not null references public\.characters\(id\) on delete cascade/.test(sql),
    /user_id\s+uuid not null references auth\.users\(id\)/.test(sql), /added_by\s+uuid,/.test(sql), /added_at\s+timestamptz not null default now\(\)/.test(sql), /primary key \(item_id, character_id\)/.test(sql),
    /create index if not exists \w+ on public\.wardrobe_character_items \(user_id, character_id\)/.test(sql), /enable row level security/.test(sql), /create policy/i.test(sql),
    /grant select, insert, delete on public\.wardrobe_character_items to service_role/.test(sql), /^begin;$/m.test(sql) && /^commit;$/m.test(sql),
  ], [true, true, true, true, true, true, true, true, true, true, true, false, true, true]);
  const rb = src("supabase/phase-ca-library-character-links-rollback.sql");
  check("D the rollback beside it: drops the table only (if exists), the pictures untouched", [/drop table if exists public\.wardrobe_character_items;/.test(rb), /wardrobe_items/.test(rb.replace(/^--.*$/gm, ""))], [true, false]);
  check("D package.json: npm run wardrobe:links-golden", JSON.parse(src("package.json")).scripts["wardrobe:links-golden"], "tsx scripts/wardrobe-links-golden.mts");
  check("D nothing reached the network", blocked, []);
}

console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
process.exit(0);
