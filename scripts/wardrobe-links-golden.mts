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
//   LB5 (2026-11-06 — opus5-changes/2026-11-06-library-flat-lb5/BRIEF.md F2; docs/LIBRARY.md "Flat (LB5)") — the links carry a PATH.
//      REPINS (named where they stand): A the good body carries path "raw"; B the upsert is ON CONFLICT UPDATE (merge-duplicates —
//      a link MOVES) with the path in each row, the answers carry `paths`; C the one read asks for the path; D the route's 503 also
//      answers PathsNotSetUp. NEW:
//   E  the path on the fake database: a link at "clean/gym girl", then moved to "raw" (ONE row, its path and added_by follow);
//      ?character=&path= deep (clean = Clean and under it; her ★ default without a link at clean; a bad path → 400); the path
//      column missing (phase-cc not applied): the GET reads every link "raw" (200), a "raw" link is written as LB3 did, any other
//      path → 503 in phase-cc's words and NOTHING written
//   F  her folders' rows: POST { createFolder } "character:<id>/clean/<name>" (the account's character — another's → 404; Raw /
//      Clean themselves or another root → 400); DELETE { folder } — 409 while a link of hers sits at it or under it, else its rows
//      and those under it go (another character's same-named folder, her other folders and the picture folders stay); her row /
//      Raw / Clean → 400; the GET's folders carry her rows, the MCP's listing (listWardrobeFolders' default) never sees them;
//      readRenameFolder / readWardrobeFolder refuse a "character:" path; ?library=1 carries `uploaded_by` (the column missing → null)
//   G  the files: phase-cc (the review header, NOT APPLIED, idempotent add column … default 'raw', the check, the update grant) and
//      its rollback; team-2026-11/12-library-flat.sql (the header, the three steps in order, the references kept, her rows kept)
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
  /** LB5: columns that are not there ("table.column") — a select naming one → 42703, a write carrying one → PGRST204 */
  missingCols: new Set<string>(),
  /** the next request to this table answers this error (500) */
  failNext: null as { table: string; code: string; message: string } | null,
  log: [] as Req[],
  reset(tables: Record<string, Obj[]>) {
    this.tables = JSON.parse(JSON.stringify(tables));
    this.missing = new Set();
    this.missingCols = new Set();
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
    } else if (f.startsWith("like.")) {
      const re = new RegExp(`^${f.slice(5).replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/[%*]/g, ".*").replace(/_/g, ".")}$`, "s");
      if (!re.test(String(v))) return false;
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
  for (const c of params.select?.split(",") ?? []) {
    if (pg.missingCols.has(`${table}.${c}`)) return json(400, { code: "42703", message: `column ${table}.${c} does not exist`, details: null, hint: null });
  }
  if (method === "POST" && body !== undefined) {
    for (const r of (Array.isArray(body) ? body : [body]) as Obj[]) {
      for (const c of Object.keys(r)) {
        if (pg.missingCols.has(`${table}.${c}`)) return json(400, { code: "PGRST204", message: `Could not find the '${c}' column of '${table}' in the schema cache`, details: null, hint: null });
      }
    }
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
    const merge = prefer.includes("resolution=merge-duplicates");
    const key = (r: Obj) => keys.map((k) => String(r[k])).join("/");
    const have = new Set(t.map(key));
    for (const r0 of rows) {
      const r: Obj = { ...r0, added_at: r0.added_at ?? `2026-11-05T12:00:${String(t.length).padStart(2, "0")}.000Z` };
      if (table === "wardrobe_character_items" && !pg.missingCols.has("wardrobe_character_items.path") && r.path === undefined) r.path = "raw"; // the column's default
      if (have.has(key(r))) {
        if (ignore) continue;
        // LB5: on conflict update — the row's columns given are written (added_at stays: it is not in the payload)
        if (merge) {
          const old = t.find((x) => key(x) === key(r))!;
          Object.assign(old, r0);
          continue;
        }
        return json(409, { code: "23505", message: "duplicate key value violates unique constraint", details: null, hint: null });
      }
      have.add(key(r));
      t.push(r);
    }
    return json(201, undefined);
  }
  if (method === "DELETE") {
    const gone = t.filter((r) => matches(r, params));
    pg.tables[table] = t.filter((r) => !matches(r, params));
    return prefer.includes("return=representation") ? json(200, gone.map((r) => project(r, params.select))) : new Response(null, { status: 204 });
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
  account_members: [{ account_id: OWNER, member_user_id: MEMBER, role: "manager", display_name: "Rhein", removed_at: null }],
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
  // LB5 REPIN: the write carries its path ("raw" when the body gives none)
  check("A a good body: the ids lowercased and each once, the character lowercased, on kept, the path raw by default", err(r({ item_ids: [I1.toUpperCase(), I1, I2], character_id: ANNA.toUpperCase(), on: true })), { itemIds: [I1, I2], characterId: ANNA, on: true, path: "raw" });
  check("A LB5 the path: stored form (\"clean//gym girl \" → \"clean/gym girl\"), null → raw; not raw / clean then names → 400 in words", [
    (err(r({ item_ids: [I1], character_id: ANNA, on: true, path: " clean//gym girl " })) as { path?: string }).path, (err(r({ item_ids: [I1], character_id: ANNA, on: true, path: null })) as { path?: string }).path,
    err(r({ item_ids: [I1], character_id: ANNA, on: true, path: "misc" })), err(r({ item_ids: [I1], character_id: ANNA, on: true, path: "clean/../raw" })), err(r({ item_ids: [I1], character_id: ANNA, on: true, path: 3 })),
  ], ["clean/gym girl", "raw", [400, L.LINK_BAD_PATH], [400, L.LINK_BAD_PATH], [400, L.LINK_BAD_PATH]]);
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
  // LB5 REPIN: the answer carries each link's path
  check("B on: 200 — each asked picture's links after the write (+ LB5's paths: raw, the default)", on, { status: 200, body: { items: [{ id: I1, characters: [ANNA], paths: { [ANNA]: "raw" } }, { id: I2, characters: [ANNA], paths: { [ANNA]: "raw" } }] } });
  const ups = writes();
  // LB5 REPIN: on conflict UPDATE (merge-duplicates — a link already there moves to the path), the path in each row
  check("B on: ONE upsert — the rows { item_id, character_id, user_id = the account, added_by = the person, path }, on_conflict item_id,character_id, merge-duplicates (LB5: a link MOVES)", ups.map((r) => ({
    m: r.method, on: r.params.on_conflict, merge: r.prefer.includes("resolution=merge-duplicates"), ignore: r.prefer.includes("resolution=ignore-duplicates"), body: r.body,
  })), [{ m: "POST", on: "item_id,character_id", merge: true, ignore: false, body: [
    { item_id: I1, character_id: ANNA, user_id: OWNER, added_by: OWNER, path: "raw" },
    { item_id: I2, character_id: ANNA, user_id: OWNER, added_by: OWNER, path: "raw" },
  ] }]);
  check("B on: the character and the pictures checked as the account's (characters by id + user_id; wardrobe_items user_id + id in (…))", [
    pg.log.find((r) => r.table === "characters")?.params, pg.log.find((r) => r.table === "wardrobe_items")?.params,
  ], [{ select: "id,name,default_outfit_id" /* TR2 REPIN: + name */, id: `eq.${ANNA}`, user_id: `eq.${OWNER}` }, { select: "id", user_id: `eq.${OWNER}`, id: `in.(${I1},${I2})` }]);
  await post({ item_ids: [I1], character_id: ANNA, on: true });
  await post({ item_ids: [I1], character_id: ARIA, on: true });
  check("B the same link again → no second row; another character → its own row", linkRows(), ["01>anna", "01>aria", "02>anna"]);
  const again = await post({ item_ids: [I1], character_id: ARIA, on: true });
  check("B the answer lists every character the picture is linked to, in the order linked (LB5: with each one's path)", again.body, { items: [{ id: I1, characters: [ANNA, ARIA], paths: { [ANNA]: "raw", [ARIA]: "raw" } }] });
  pg.log = [];
  const off = await post({ item_ids: [I1, I3], character_id: ANNA, on: false });
  const dels = writes();
  check("B off: ONE delete scoped by the account, the character and the pictures; the answer (I3 — her default — had no link: [] — the folder keeps it, read live)", [
    dels.map((r) => ({ m: r.method, ...r.params })), off, linkRows(),
  ], [
    [{ m: "DELETE", user_id: `eq.${OWNER}`, character_id: `eq.${ANNA}`, item_id: `in.(${I1},${I3})` }],
    { status: 200, body: { items: [{ id: I1, characters: [ARIA], paths: { [ARIA]: "raw" } }, { id: I3, characters: [], paths: {} }] } },
    ["01>aria", "02>anna"],
  ]);
  // TR2: the unlink goes to the Trash first — ONE trash_items row holding the links as they were (I3 had none), named after her
  const kept = (pg.tables.trash_items ?? []) as Obj[];
  check("B off: the removed links kept in the Trash (kind library_links, the rows as they were, her name, the first picture)", kept.map((r) => ({
    kind: r.kind, user: r.user_id, label: r.label, count: r.count, thumb: r.thumb,
    rows: ((r.payload as Obj).tables as Obj[]).map((g) => [g.t, (g.rows as Obj[]).map((x) => `${String(x.item_id).slice(-2)}>${x.character_id === ANNA ? "anna" : "?"}`)]),
  })), [{ kind: "library_links", user: OWNER, label: "01 · removed from Anna Lush" /* RD5a REPIN: one picture → its name */, count: 1, thumb: (pg.tables.wardrobe_items as Obj[]).find((x) => x.id === I1)?.url ?? null, rows: [["wardrobe_character_items", ["01>anna"]]] }]);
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
  check("B a member links: 200, user_id = the account, added_by = the member", [byMember.status, writes()[0]?.body], [200, [{ item_id: I3, character_id: ARIA, user_id: OWNER, added_by: MEMBER, path: "raw" }]]);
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
  // LB5 REPIN: the read asks for the path too
  check("C ONE read of the account's links: user_id = the account, in the order linked, a page of 1 000 (LB5: + the path)", reads.map((r) => ({ m: r.method, ...r.params })), [
    { m: "GET", select: "item_id,character_id,path", user_id: `eq.${OWNER}`, order: "added_at.asc,item_id.asc,character_id.asc", offset: "0", limit: "1000" },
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
  check("C characterFolderItems: linked or her default, the list's order", L.characterFolderItems([{ id: "x", characters: [] }, { id: "y", characters: [ARIA] }, { id: "z", characters: [ANNA] }], { id: ANNA, name: "Anna", default_outfit_id: "x" }).map((x) => x.id), ["x", "z"]);
  AR.setSessionDeps(null);
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("D the wiring");
{
  const route = src("src/app/api/wardrobe/links/route.ts");
  check("D the route: POST only, requireActiveUser first (before the body is read), the account's id + the person (actorOf — TM1's actor-column writer), the 503 for LinksNotSetUp", [
    [...route.matchAll(/^export (?:async function|const) (\w+)/gm)].map((m) => m[1]),
    /export async function POST\(req: NextRequest\) \{\n  const \{ user, refusal \} = await requireActiveUser\(\);\n  if \(!user\) return refusal;\n/.test(route) && route.indexOf("requireActiveUser()") < route.indexOf("req.json()"),
    /writeCharacterLinks\(createAdminClient\(\), user\.id, actorOf\(user\), read\.ok\)/.test(route), /e instanceof LinksNotSetUp \|\| e instanceof PathsNotSetUp\) return NextResponse\.json\(\{ error: e\.message \}, \{ status: 503 \}\)/.test(route), // LB5 REPIN: + PathsNotSetUp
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

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("E LB5 — the links' paths on the fake database");
{
  const W = await import("@/lib/wardrobe");
  pg.reset(fixture());
  as(OWNER);
  const at = await post({ item_ids: [I1], character_id: ANNA, on: true, path: "clean/gym girl" });
  const row = () => (pg.tables.wardrobe_character_items ?? []).filter((r) => r.item_id === I1 && r.character_id === ANNA).map((r) => [r.path, r.added_by]);
  check("E a link at clean/gym girl: 200, the row's path, the answer's paths", [at, row()], [{ status: 200, body: { items: [{ id: I1, characters: [ANNA], paths: { [ANNA]: "clean/gym girl" } }] } }, [["clean/gym girl", OWNER]]]);
  as(MEMBER);
  const moved = await post({ item_ids: [I1], character_id: ANNA, on: true, path: "raw" });
  check("E the same picture to her Raw → it MOVES: still ONE row (the key), its path raw, added_by = who moved it", [moved.body, row(), (pg.tables.wardrobe_character_items ?? []).length], [
    { items: [{ id: I1, characters: [ANNA], paths: { [ANNA]: "raw" } }] }, [["raw", MEMBER]], 1,
  ]);
  as(OWNER);
  await post({ item_ids: [I2], character_id: ANNA, on: true, path: "clean" });
  await post({ item_ids: [I1], character_id: ARIA, on: true, path: "clean/street" });
  const ch = (b: Any) => (b?.items ?? []).map((it: Any) => [String(it.id).slice(-2), it.paths]);
  check("E ?library=1: every item carries `paths` (character id → path) beside `characters`", ch((await get("?library=1")).body), [["02", { [ANNA]: "clean" }], ["01", { [ANNA]: "raw", [ARIA]: "clean/street" }], ["03", {}]]);
  check("E ?character=&path= — deep: clean = Clean and under it + her ★ default without a link (I3); raw = her Raw; Aria's clean/street; no path → every one of hers (LB3); a bad path → 400 in words", [
    (await get(`?library=1&character=${ANNA}&path=clean`)).body.items.map((x: Any) => String(x.id).slice(-2)), (await get(`?character=${ANNA}&path=raw`)).body.items.map((x: Any) => String(x.id).slice(-2)),
    (await get(`?character=${ARIA}&path=clean`)).body.items.map((x: Any) => String(x.id).slice(-2)), (await get(`?character=${ANNA}`)).body.items.map((x: Any) => String(x.id).slice(-2)),
    await get(`?character=${ANNA}&path=misc`),
  ], [["02", "03"], ["01"], ["01"], ["02", "01", "03"], { status: 400, body: { error: L.LINK_BAD_PATH } }]);

  // phase-cc not applied: the path column missing
  pg.reset(fixture([
    { item_id: I1, character_id: ANNA, user_id: OWNER, added_by: OWNER, added_at: "2026-11-05T10:00:00.000Z" },
  ]));
  pg.missingCols.add("wardrobe_character_items.path");
  pg.log = [];
  const before = await get("?library=1");
  const reads = pg.log.filter((r) => r.table === "wardrobe_character_items").map((r) => r.params.select);
  check("E before phase-cc: the GET reads every link \"raw\" (200) — the path asked once, refused (42703), read again without it", [before.status, ch(before.body), reads], [200, [["02", {}], ["01", { [ANNA]: "raw" }], ["03", {}]], ["item_id,character_id,path", "item_id,character_id"]]);
  pg.log = [];
  const rawOk = await post({ item_ids: [I2], character_id: ANNA, on: true });
  check("E before phase-cc: a \"raw\" link is written as LB3 wrote it (the path tried, refused PGRST204, sent again without it — ignore-duplicates); the answer reads raw", [
    rawOk, writes().map((r) => [Array.isArray(r.body) ? Object.keys((r.body as Obj[])[0]).join(",") : "", r.prefer.includes("ignore-duplicates")]),
  ], [{ status: 200, body: { items: [{ id: I2, characters: [ANNA], paths: { [ANNA]: "raw" } }] } }, [["item_id,character_id,user_id,added_by,path", false], ["item_id,character_id,user_id,added_by", true]]]);
  const snap = JSON.stringify(pg.tables.wardrobe_character_items);
  const cleanNo = await post({ item_ids: [I3], character_id: ANNA, on: true, path: "clean" });
  check("E before phase-cc: a link to any other folder of hers → 503 in phase-cc's words, NOTHING written", [cleanNo, JSON.stringify(pg.tables.wardrobe_character_items) === snap, W.PATHS_NOT_SET_UP], [
    { status: 503, body: { error: "Character folders are not set up yet — run supabase/phase-cc-character-link-paths.sql first." } }, true,
    "Character folders are not set up yet — run supabase/phase-cc-character-link-paths.sql first.",
  ]);
  check("E isMissingPathColumn: 42703 / PGRST204 naming the path; another column or code is not", [
    L.isMissingPathColumn({ code: "42703", message: "column wardrobe_character_items.path does not exist" }), L.isMissingPathColumn({ code: "PGRST204", message: "Could not find the 'path' column" }),
    L.isMissingPathColumn({ code: "42703", message: "column x.added_by does not exist" }), L.isMissingPathColumn({ code: "XX000", message: "path" }), L.isMissingPathColumn(null),
  ], [true, true, false, false, false]);
  AR.setSessionDeps(null);
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("F LB5 — her folders' rows (create / delete), the listing, the guards");
{
  const W = await import("@/lib/wardrobe");
  const WS = await import("@/lib/wardrobeServer");
  const createF = (path: unknown) => ans(wardrobeRoute.POST(new NextRequest("http://localhost/api/wardrobe", { method: "POST", body: JSON.stringify({ createFolder: { path } }), headers: { "content-type": "application/json" } })));
  const deleteF = (folder: unknown) => ans(wardrobeRoute.DELETE(new NextRequest("http://localhost/api/wardrobe", { method: "DELETE", body: JSON.stringify({ folder }), headers: { "content-type": "application/json" } })));
  const herRows = () => (pg.tables.wardrobe_folders ?? []).map((r) => String(r.path).replace(ANNA, "anna").replace(ARIA, "aria")).sort();
  pg.reset(fixture([
    { item_id: I1, character_id: ANNA, user_id: OWNER, added_by: OWNER, added_at: "2026-11-05T10:00:00.000Z", path: "clean/gym girl/2" },
    { item_id: I2, character_id: ARIA, user_id: OWNER, added_by: OWNER, added_at: "2026-11-05T10:00:01.000Z", path: "clean/lounge" },
  ]));
  as(MEMBER);
  const made = await createF(`character:${ANNA.toUpperCase()}/clean/ gym girl `);
  check("F POST { createFolder } under her Clean (any member): 200 — the row character:<id lowercased>/clean/gym girl, made_by user", [made.status, made.body?.folder?.path, made.body?.folder?.made_by, herRows()], [
    200, `character:${ANNA}/clean/gym girl`, "user", ["character:anna/clean/gym girl", "outfits/empty"],
  ]);
  check("F refused: another account's character → 404; her row / Raw / Clean themselves, another root, no id → 400 in words; nothing written", [
    await createF(`character:${THEIRS}/clean/x`), (await createF(`character:${ANNA}`)).body, (await createF(`character:${ANNA}/raw`)).body, (await createF(`character:${ANNA}/misc/x`)).body, (await createF("character:/clean/x")).status, herRows(),
  ], [
    { status: 404, body: { error: "character not found" } }, { error: L.CHARACTER_FOLDER_BAD }, { error: L.CHARACTER_FOLDER_BAD }, { error: L.CHARACTER_FOLDER_BAD }, 400, ["character:anna/clean/gym girl", "outfits/empty"],
  ]);
  await createF(`character:${ANNA}/clean/gym girl/2`);
  await createF(`character:${ANNA}/clean/lounge`);
  await createF(`character:${ARIA}/clean/gym girl`);
  await createF(`character:${ANNA}/raw/trip`);
  const lib = await get("?library=1");
  check("F the Library's GET carries her folders' rows; the MCP's listing (listWardrobeFolders' default) never sees a character: row", [
    lib.body.folders.map((f: Any) => String(f.path).replace(ANNA, "anna").replace(ARIA, "aria")), (await WS.listWardrobeFolders(createAdminClient(), OWNER)).map((f) => f.path),
  ], [["character:anna/clean/gym girl", "character:anna/clean/gym girl/2", "character:anna/clean/lounge", "character:anna/raw/trip", "character:aria/clean/gym girl", "outfits/empty"], ["outfits/empty"]]);
  const full = await deleteF(`character:${ANNA}/clean/gym girl`);
  check("F DELETE her folder while a link of hers sits UNDER it (clean/gym girl/2) → 409 in words, nothing removed", [full, herRows().length], [{ status: 409, body: { error: W.FOLDER_NOT_EMPTY } }, 6]);
  check("F her row / Raw / Clean → 400 \"That folder cannot be deleted.\"; another account's character → 404", [
    (await deleteF(`character:${ANNA}`)).body, (await deleteF(`character:${ANNA}/clean`)).body, (await deleteF(`character:${ANNA}/raw`)).status, (await deleteF(`character:${THEIRS}/clean/x`)).status,
  ], [{ error: W.FOLDER_FIXED }, { error: W.FOLDER_FIXED }, 400, 404]);
  const lounge = await deleteF(`character:${ANNA}/clean/lounge`);
  check("F her EMPTY clean/lounge (Aria's link at clean/lounge is not hers) → 200 { removed: 1 }; Aria's rows, Anna's others and the picture folders stay", [lounge, herRows()], [
    { status: 200, body: { ok: true, removed: 1 } }, ["character:anna/clean/gym girl", "character:anna/clean/gym girl/2", "character:anna/raw/trip", "character:aria/clean/gym girl", "outfits/empty"],
  ]);
  // the link moved out → the folder and the one under it go together, each by its exact path
  pg.tables.wardrobe_character_items = pg.tables.wardrobe_character_items.map((r) => (r.item_id === I1 ? { ...r, path: "raw" } : r));
  pg.log = [];
  const gym = await deleteF(`character:${ANNA}/clean/gym girl`);
  check("F emptied → 200 { removed: 2 }: clean/gym girl AND clean/gym girl/2 (each by its exact path); Aria's same-named folder stays", [
    gym, herRows(), pg.log.filter((r) => r.method === "DELETE").map((r) => String(r.params.path).replace(ANNA, "anna")),
  ], [{ status: 200, body: { ok: true, removed: 2 } }, ["character:anna/raw/trip", "character:aria/clean/gym girl", "outfits/empty"], [`eq.character:anna/clean/gym girl`, `eq.character:anna/clean/gym girl/2`]]);
  pg.missingCols.add("wardrobe_character_items.path");
  check("F before phase-cc: no link sits under a folder (all raw) → an empty folder of hers goes", [await deleteF(`character:${ANNA}/raw/trip`)], [{ status: 200, body: { ok: true, removed: 1 } }]);
  pg.missingCols.clear();
  check("F the picture folders' rule refuses her paths: readWardrobeFolder (a picture's folder) · readRenameFolder (FOLDER_FIXED's words) · deleteWardrobeFolder; a picture folder as before", [
    WS.readWardrobeFolder(`character:${ANNA}/clean`), WS.readWardrobeFolder("outfits/gym"), WS.readRenameFolder({ kind: "outfit", from: `character:${ANNA}/clean/x`, to: "y" }),
    WS.readRenameFolder({ kind: "outfit", from: "gym", to: `character:${ANNA}/clean` }), await WS.deleteWardrobeFolder(createAdminClient(), OWNER, `character:${ANNA}/clean/x`),
  ], [{ ok: false }, { ok: true, folder: "outfits/gym" }, { error: W.FOLDER_FIXED }, { error: W.FOLDER_FIXED }, { error: W.FOLDER_FIXED, status: 400 }]);
  // ?library=1 carries uploaded_by (the person) — the column missing → null for every one
  pg.reset(fixture());
  pg.tables.wardrobe_items = pg.tables.wardrobe_items.map((r) => (r.id === I1 ? { ...r, uploaded_by: MEMBER } : r));
  const up = await get("?library=1");
  pg.missingCols.add("wardrobe_items.uploaded_by");
  const upNone = await get("?library=1");
  check("F ?library=1 carries uploaded_by (I1 the member's; the rest null); the column missing → every one null, still 200; ?kind= (the Studio's lists) never asks", [
    up.body.items.map((x: Any) => [String(x.id).slice(-2), x.uploaded_by]), [upNone.status, upNone.body.items.every((x: Any) => x.uploaded_by === null)], "uploaded_by" in ((await get("?kind=outfit")).body.items[0] ?? {}),
  ], [[["02", null], ["01", MEMBER], ["03", null]], [200, true], false]);
  AR.setSessionDeps(null);
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("G LB5 — the migration and the data SQL");
{
  const sql = src("supabase/phase-cc-character-link-paths.sql");
  check("G phase-cc: the review header, NOT APPLIED yet, idempotent add column (text, not null, default 'raw'), the check (= normalizeLinkPath's rule) added only once, the update grant (the move), begin / commit", [
    sql.startsWith("-- FOR DANIEL TO REVIEW AND RUN — phase-cc"), /NOT APPLIED YET/.test(sql),
    /alter table public\.wardrobe_character_items add column if not exists path text not null default 'raw';/.test(sql),
    /if not exists \(\s*select 1 from pg_constraint\s*where conname = 'wardrobe_character_items_path_check'/.test(sql), sql.includes("check (path ~ '^(raw|clean)(/[^/]+)*$')"),
    /grant update on public\.wardrobe_character_items to service_role;/.test(sql), /^begin;$/m.test(sql) && /^commit;$/m.test(sql), /drop|delete from/i.test(sql.replace(/^--.*$/gm, "")),
  ], [true, true, true, true, true, true, true, false]);
  const rb = src("supabase/phase-cc-character-link-paths-rollback.sql");
  check("G the rollback beside it: the check and the column dropped (if exists), the links and the pictures untouched", [
    /drop constraint if exists wardrobe_character_items_path_check;/.test(rb), /drop column if exists path;/.test(rb), /wardrobe_items|drop table/.test(rb.replace(/^--.*$/gm, "")),
  ], [true, true, false]);
  const data = src("supabase/team-2026-11/12-library-flat.sql");
  const code = data.replace(/^--.*$/gm, "");
  const i1 = code.indexOf("insert into public.wardrobe_character_items");
  const i2 = code.indexOf("update public.wardrobe_items");
  const i3 = code.indexOf("delete from public.wardrobe_folders");
  check("G 12-library-flat.sql: the header, NOT APPLIED; the three steps in order (the raw links from the character-named folders → flatten → the picture folders' rows); on conflict do nothing; Daniel's person as added_by; the references kept; her rows kept; the notices; no file, no picture deleted", [
    data.startsWith("-- FOR DANIEL TO REVIEW AND RUN"), /NOT APPLIED YET/.test(data), i1 > 0 && i1 < i2 && i2 < i3,
    (code.match(/on conflict \(item_id, character_id\) do nothing/g) ?? []).length, code.includes("'9834611f-1c9d-4374-b6cb-e2c761cec2c4'"),
    code.includes("'outfits/elena and valentine' then 'b990f6fe-fa50-4ce7-a401-861e0102e6e4'") && code.includes("'props/anna' then 'bb767d08-7ecf-48e6-995b-06ff2ac7f056'"),
    code.includes("and w.folder <> 'props/references'"), code.includes("delete from public.wardrobe_folders where path not like 'character:%';"),
    (code.match(/raise notice/g) ?? []).length, /delete from public\.wardrobe_items|delete from public\.characters|storage\./.test(code), /^begin;$/m.test(code) && /^commit;$/m.test(code),
  ], [true, true, true, 2, true, true, true, true, 3, false, true]);
}

section("H SP-W5 9 — ?library=1 says where its server time goes (Server-Timing, measure only)");
{
  const links = [{ item_id: I1, character_id: ANNA, user_id: OWNER, added_by: OWNER, added_at: "2026-11-05T10:00:00.000Z" }];
  pg.reset(fixture(links));
  as(OWNER);
  const r = await wardrobeRoute.GET(new NextRequest("http://localhost/api/wardrobe?library=1"));
  const text = await r.text();
  const st = r.headers.get("server-timing") ?? "";
  const parts = st.split(", ").map((x) => x.split(";")[0]);
  const dur = (k: string) => Number(new RegExp(`(?:^|, )${k};dur=([0-9.]+)`).exec(st)?.[1] ?? NaN);
  const body = JSON.parse(text || "null") as Any;
  check("H ?library=1: a Server-Timing header with every part, in order (gate items folders uploaders reads links json bytes n)", parts, ["gate", "items", "folders", "uploaders", "reads", "links", "json", "bytes", "n"]);
  check("H bytes = the body's size, n = its items; each time a number ≥ 0; the three reads' wall ≥ each of them", [
    dur("bytes") === Buffer.byteLength(text), dur("n") === body?.items?.length,
    ["gate", "items", "folders", "uploaders", "reads", "links", "json"].every((k) => Number.isFinite(dur(k)) && dur(k) >= 0),
    dur("reads") + 0.15 >= Math.max(dur("items"), dur("folders"), dur("uploaders")),
  ], [true, true, true, true]);
  check("H the answer is the same JSON as before: { items (with characters, paths, uploaded_by), folders }, application/json", [
    r.status, r.headers.get("content-type")?.startsWith("application/json"), Object.keys(body ?? {}), body?.items?.map((it: Any) => String(it.id).slice(-2)),
    body?.items?.every((it: Any) => Array.isArray(it.characters) && !!it.paths && "uploaded_by" in it), body?.folders?.map((f: Any) => f.path),
  ], [200, true, ["items", "folders"], ["02", "01", "03"], true, ["outfits/empty"]]);
  const k = await wardrobeRoute.GET(new NextRequest("http://localhost/api/wardrobe?kind=outfit"));
  check("H the other reads (?kind=, no ?library) are as they were: no Server-Timing", [k.status, k.headers.get("server-timing")], [200, null]);
  pg.reset(fixture(links));
  pg.failNext = { table: "wardrobe_character_items", code: "XX000", message: "the read failed" };
  const bad = await wardrobeRoute.GET(new NextRequest("http://localhost/api/wardrobe?library=1"));
  check("H a failed read still answers 500 with words (no timing kept)", [bad.status, /the read failed/.test(((await bad.json().catch(() => null)) as Any)?.error ?? "")], [500, true]);
  const T = await import("@/lib/serverTiming");
  check("H timingOf: the parts measured, in the given order, 0.1 ms; unmeasured or not finite left out", T.timingOf(["a", "b", "c", "d"], { c: 1.26, a: 2, d: NaN }), "a;dur=2, c;dur=1.3");
  let n = 0;
  const tt: Record<string, number> = {};
  const v = await T.timedPart(tt, "x", async () => "v", () => (n += 5));
  const none = await T.timedPart(undefined, "x", async () => "w");
  const threw = await T.timedPart(tt, "y", async () => { throw new Error("boom"); }).catch((e: Error) => e.message);
  check("H timedPart: the answer and its time; no timings → the read as it was; a throw keeps no time and throws", [v, tt.x, none, threw, "y" in tt], ["v", 5, "w", "boom", false]);
  AR.setSessionDeps(null);
}

section("I SP-W5 10 — ?library=1's links read goes out with the other reads (it needs none of them)");
{
  const links = [{ item_id: I1, character_id: ANNA, user_id: OWNER, added_by: OWNER, added_at: "2026-11-05T10:00:00.000Z" }];
  const ev: string[] = [];
  const fails = new Map<string, string>();
  const inner = globalThis.fetch;
  // the items read (the one that selects labels) answers only once the links read has started, or after 80 ms
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const u = new URL(raw);
    const table = u.pathname.replace(/^\/rest\/v1\//, "");
    const isItems = table === "wardrobe_items" && (u.searchParams.get("select") ?? "").includes("labels");
    const name = isItems ? "items" : table === "wardrobe_character_items" ? "links" : table;
    ev.push(`${name}:start`);
    if (isItems) {
      const t0 = Date.now();
      while (!ev.includes("links:start") && Date.now() - t0 < 80) await new Promise((r) => setTimeout(r, 2));
    }
    const f = fails.get(name);
    const res = f ? new Response(JSON.stringify({ code: "XX000", message: f, details: null, hint: null }), { status: 500, headers: { "content-type": "application/json" } }) : await inner(input, init);
    ev.push(`${name}:end`);
    return res;
  }) as typeof fetch;
  let unhandled = 0;
  const onUnhandled = () => void unhandled++;
  process.on("unhandledRejection", onUnhandled);
  const go = async (qs = "?library=1") => {
    ev.length = 0;
    pg.reset(fixture(links));
    as(OWNER);
    const r = await ans(wardrobeRoute.GET(new NextRequest(`http://localhost/api/wardrobe${qs}`)));
    await new Promise((res) => setTimeout(res, 100));
    return r;
  };
  const before = (a: string, b: string) => ev.indexOf(a) >= 0 && ev.indexOf(b) >= 0 && ev.indexOf(a) < ev.indexOf(b);
  let r = await go();
  check("I the links read starts before the items read answers; the answer as before (characters, paths, the order)", [
    before("links:start", "items:end"), r.status, (r.body?.items ?? []).map((it: Any) => [String(it.id).slice(-2), it.characters]),
  ], [true, 200, [["02", []], ["01", [ANNA]], ["03", []]]]);
  r = await go(`?library=1&character=${ANNA}`);
  check("I her folder: the character read goes out early too; her linked picture + her ★ default", [before("characters:start", "items:end"), r.status, (r.body?.items ?? []).map((it: Any) => String(it.id).slice(-2))], [true, 200, ["01", "03"]]);
  r = await go(`?library=1&character=${THEIRS}`);
  check("I another account's character → 404 \"character not found\" (as before)", [r.status, r.body], [404, { error: "character not found" }]);
  fails.set("items", "the items read failed");
  fails.set("links", "the links read failed");
  r = await go();
  check("I the items read and the links read both fail: the items' words answer (the order of before)", [r.status, /the items read failed/.test(r.body?.error ?? ""), /links/.test(r.body?.error ?? "")], [500, true, false]);
  fails.delete("items");
  r = await go();
  check("I only the links read fails → 500 with its words (as before)", [r.status, /the links read failed/.test(r.body?.error ?? "")], [500, true]);
  fails.clear();
  check("I no unhandled rejection in any of these", unhandled, 0);
  process.off("unhandledRejection", onUnhandled);
  globalThis.fetch = inner;
  AR.setSessionDeps(null);
}

console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
process.exit(0);
