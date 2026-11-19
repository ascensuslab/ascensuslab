// LB2 — references land in the Library, "Used in" on a picture (2026-11-04 — opus5-changes/2026-11-04-library-references/
// BRIEF.md; docs/LIBRARY.md "References" + "Used in"). Offline, free, NO network: every fetch is answered here — the
// service-role client (supabase-js, the REAL one the routes make) talks to an in-memory PostgREST on a fake host, the
// session is apiRoute.setSessionDeps', the picture probe is picturePreflight.setPictureProbe's, the browser's upload calls
// (/api/upload/presign, the PUT, /api/wardrobe) are stubs; anything else throws.
//   A  collectStorageUrls: nested objects / arrays (depth ≤ 8), our storage only — a foreign host, a data: URI, plain text
//      left out —, each URL once, in the order met
//   B  recordRunUses on the fake database: ONE read of the account's wardrobe_items by url (`in (…)`), the upsert's rows
//      { item_id, run_id, user_id } with on_conflict item_id,run_id + ignore-duplicates; no URL → nothing read; a URL that
//      is no Library picture → nothing written; the table missing → one console.warn per process, no throw; any other
//      error (an answer or a throw) never thrown
//   C  createRun (the REAL store on the fake database) records the uses of the rows it inserted — the parent and every
//      child, a shared picture in each, an item's own picture in its child only; the table missing → the run made all
//      the same, one warn
//   D  GET /api/wardrobe/uses: 401 without a session; a bad id / another account's picture → 404 in the route's words; the
//      list newest first with History's names (an image-edit run by its model, a definition's name, "Workflow") and the
//      status; a use whose run is gone left out; a batch's children whose parent is listed → the parent's one row, a lone
//      child its own row (Fable's follow-up); the table missing → { uses: [] }; a database error → 500
//   E  POST /api/wardrobe: uploads/{account}/x.jpg accepted (the row keeps the uploads/ URL); uploads/{other}/x.jpg, another
//      root of ours, a foreign host → 400 in the new words; the same url again → THE SAME row (200, no second row, the file
//      not read again); a wardrobe/{account}/ URL as before. Fable's follow-up: a reference skips the pre-flight — a
//      100 × 100 PNG, a GIF, a HEIC (the body's size), an unreadable file → filed; a video key → "The file is not a
//      picture."; the same 100 × 100 PNG under wardrobe/ → the pre-flight's refusal as before
//   F  uploadFile: an unscoped picture is filed to props/references (kind misc, its name and size) BEFORE the URL resolves;
//      a video, a scoped picture file nothing; a filing error still resolves the URL (one warn)
//   G  the wiring: createRun's tail, the route file, the type-only import, one imageSize, the server module's imports
//                                                                     npm run wardrobe:uses-golden   (exit 0 = N/N OK)
import { readFileSync, readdirSync, statSync } from "node:fs";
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

// ── the in-memory PostgREST (what supabase-js sends: /rest/v1/<table>?select=…&col=eq.x&col=in.(a,b)&order=c.desc&limit=n) ──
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
let seq = 0;
const newId = () => `aaaaaaaa-0000-4000-8000-${String(++seq).padStart(12, "0")}`;
function valueAt(row: Obj, expr: string): unknown {
  const parts = expr.split(/->>|->/);
  let v: unknown = row[parts[0]];
  for (const p of parts.slice(1)) v = v && typeof v === "object" ? (v as Obj)[p] : undefined;
  return v;
}
function project(row: Obj, select: string | undefined): Obj {
  if (!select || select === "*") return { ...row };
  const out: Obj = {};
  for (const c of select.split(",")) {
    const [alias, expr] = c.includes(":") ? c.split(":") : [null, c];
    out[alias ?? expr.split(/->>|->/).pop()!] = valueAt(row, expr) ?? null;
  }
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
    const v = valueAt(row, col);
    if (f.startsWith("eq.")) {
      if (String(v) !== f.slice(3)) return false;
    } else if (f.startsWith("in.")) {
      if (!parseIn(f.slice(3)).includes(String(v))) return false;
    } else if (f === "is.null") {
      if (v !== null && v !== undefined) return false;
    } else throw new Error(`golden PostgREST: the filter ${col}=${f} is not faked`);
  }
  return true;
}
const json = (status: number, body: unknown) => new Response(body === undefined ? "" : JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
function postgrest(url: URL, init: RequestInit | undefined): Response {
  const table = url.pathname.replace(/^\/rest\/v1\//, "");
  const method = (init?.method ?? "GET").toUpperCase();
  const h = new Headers(init?.headers);
  const prefer = h.get("prefer") ?? "";
  const accept = h.get("accept") ?? "";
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
  const one = accept.includes("vnd.pgrst.object+json");
  const answer = (rows: Obj[], status = 200) => {
    const out = rows.map((r) => project(r, params.select));
    if (!one) return json(status, out);
    if (out.length !== 1) return json(406, { code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned", details: null, hint: null });
    return json(status, out[0]);
  };
  if (method === "GET") {
    let rows = t.filter((r) => matches(r, params));
    for (const o of (params.order ?? "").split(",").filter(Boolean).reverse()) {
      const [col, dir] = o.split(".");
      const s = dir === "desc" ? -1 : 1;
      rows = [...rows].sort((a, b) => (String(a[col]) < String(b[col]) ? -s : String(a[col]) > String(b[col]) ? s : 0));
    }
    if (params.limit) rows = rows.slice(0, Number(params.limit));
    return answer(rows);
  }
  if (method === "POST") {
    const rows = (Array.isArray(body) ? body : [body]) as Obj[];
    const keys = (params.on_conflict ?? "id").split(",");
    const ignore = prefer.includes("resolution=ignore-duplicates");
    const key = (r: Obj) => keys.map((k) => String(r[k])).join("/");
    const have = new Set(t.map(key));
    const added: Obj[] = [];
    for (const r0 of rows) {
      const r: Obj = { ...r0 };
      if (table !== "wardrobe_uses" && r.id === undefined) r.id = newId();
      if (table === "wardrobe_items") Object.assign(r, { labels: {}, tags: [], made_by: "user", description: null, description_model: null, created_at: r.created_at ?? new Date(Date.parse("2026-11-04T09:00:00Z") + seq * 1000).toISOString(), ...r0, id: r.id });
      if (table === "wardrobe_uses") r.used_at ??= "2026-11-04T12:00:00.000Z";
      if (have.has(key(r))) {
        if (ignore) continue;
        return json(409, { code: "23505", message: "duplicate key value violates unique constraint", details: null, hint: null });
      }
      have.add(key(r));
      added.push(r);
    }
    t.push(...added);
    return prefer.includes("return=representation") ? answer(added, 201) : json(201, undefined);
  }
  throw new Error(`golden PostgREST: ${method} is not faked`);
}

// ── the browser's calls (section F) ──
type ApiCall = { url: string; method: string; body: unknown; at: number };
const api = {
  calls: [] as ApiCall[],
  /** /api/wardrobe's answer (status, body) — and how long it takes */
  wardrobe: { status: 200, delayMs: 0 },
  clock: 0,
};
const blocked: string[] = [];
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (raw.startsWith(`${SB}/rest/v1/`)) return postgrest(new URL(raw), init);
  if (raw.startsWith("/api/") || raw.startsWith("https://r2.golden.invalid/")) {
    const body = init?.body && typeof init.body === "string" ? JSON.parse(init.body) : init?.body ? "(file)" : null;
    const call: ApiCall = { url: raw, method: init?.method ?? "GET", body, at: ++api.clock };
    api.calls.push(call);
    if (raw === "/api/upload/presign") {
      const b = body as Obj;
      const root = b.scope ? `wardrobe/${OWNER}/misc` : `uploads/${OWNER}`;
      const ext = String(b.type).split("/")[1];
      return json(200, { uploadUrl: `https://r2.golden.invalid/put/${api.clock}`, publicUrl: `${STORE}/${root}/${api.clock}-golden.${ext}` });
    }
    if (raw.startsWith("https://r2.golden.invalid/")) return new Response(null, { status: 200 });
    if (raw === "/api/wardrobe") {
      if (api.wardrobe.delayMs) await new Promise((r) => setTimeout(r, api.wardrobe.delayMs));
      call.at = ++api.clock; // when it answered
      if (api.wardrobe.status !== 200) return json(api.wardrobe.status, { error: "The picture is too small (at least 240 × 240)." });
      const b = body as Obj;
      return json(200, { item: { id: newId(), user_id: OWNER, kind: b.kind, folder: b.folder, url: b.url, name: b.name, width: b.width, height: b.height, sort: 0, created_at: "2026-11-04T12:00:00Z" } });
    }
  }
  blocked.push(raw);
  throw new Error(`golden: no network (${raw.slice(0, 80)})`);
}) as typeof fetch;

/** console.warn's lines while fn runs (still shown) */
async function warnsOf<T>(fn: () => Promise<T>): Promise<{ value: T; warns: string[] }> {
  const warns: string[] = [];
  const real = console.warn;
  console.warn = (...a: unknown[]) => {
    warns.push(a.map(String).join(" "));
  };
  try {
    return { value: await fn(), warns };
  } finally {
    console.warn = real;
  }
}

const { storageBase } = await import("@/lib/brand");
const U = await import("@/lib/wardrobeUses");
const ST = await import("@/lib/workflows/store");
const AR = await import("@/lib/apiRoute");
const { createAdminClient } = await import("@/lib/supabase/server");
const { setPictureProbe } = await import("@/lib/picturePreflight");
const { NextRequest } = await import("next/server");
const usesRoute = await import("@/app/api/wardrobe/uses/route");
const wardrobeRoute = await import("@/app/api/wardrobe/route");
const { uploadFile } = await import("@/lib/uploadClient");
const { LIBRARY_REFERENCES, wardrobeScope } = await import("@/lib/wardrobe");
import type { WorkflowDefinition, RunEstimate } from "@/lib/workflows/types";

const STORE = storageBase();
const OWNER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const RUN = "33333333-3333-4333-8333-333333333333";
const PIC_A = `${STORE}/uploads/${OWNER}/1-ref.jpg`;
const PIC_B = `${STORE}/wardrobe/${OWNER}/outfit/2-dress.jpg`;
const PIC_C = `${STORE}/uploads/${OWNER}/3-item.png`;
const CLIP = `${STORE}/uploads/${OWNER}/4-clip.mp4`;
const ITEM_A = "a0000000-0000-4000-8000-00000000000a";
const ITEM_B = "a0000000-0000-4000-8000-00000000000b";
const ITEM_C = "a0000000-0000-4000-8000-00000000000c";
const ITEM_X = "a0000000-0000-4000-8000-0000000000ff"; // another account's
const item = (id: string, url: string, user = OWNER) => ({ id, user_id: user, kind: "misc", folder: LIBRARY_REFERENCES, url, name: "x.jpg", width: 800, height: 1000, sort: 0, created_at: "2026-11-01T10:00:00Z" });
const admin = () => createAdminClient();

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("A collectStorageUrls");
{
  const nest = (v: unknown, n: number): unknown => (n === 0 ? v : { k: nest(v, n - 1) });
  check("A nested objects and arrays, ours only, each once, in the order met", U.collectStorageUrls({
    photo: PIC_A,
    character: { refs: [{ url: PIC_B, name: "dress" }, { url: PIC_A }], note: "hello" },
    list: [[PIC_C]],
    foreign: "https://evil.example/uploads/x.jpg",
    data: "data:image/png;base64,AAAA",
    lookalike: `${STORE}.evil.example/uploads/${OWNER}/x.jpg`,
    n: 3,
    nil: null,
    flag: true,
  }), [PIC_A, PIC_B, PIC_C]);
  check("A depth ≤ 8: a URL 8 levels down counts, 9 levels down does not; a bare string; nothing → []",
    [U.collectStorageUrls(nest(PIC_A, 8)), U.collectStorageUrls(nest(PIC_A, 9)), U.collectStorageUrls(PIC_A), U.collectStorageUrls(null), U.collectStorageUrls({}), U.USES_MAX_DEPTH],
    [[PIC_A], [], [PIC_A], [], [], 8]);
  check("A a dotted / encoded path is not ours (isOwnStorageUrl's rule)", U.collectStorageUrls([`${STORE}/uploads/${OWNER}/../x.jpg`, `${STORE}/uploads/${OWNER}/%2e%2e/x.jpg`]), []);
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("B recordRunUses");
{
  pg.reset({ wardrobe_items: [item(ITEM_A, PIC_A), item(ITEM_B, PIC_B), item(ITEM_X, PIC_C, OTHER)], wardrobe_uses: [] });
  const rows = [
    { id: RUN, user_id: OWNER, inputs: { photo: PIC_A, character: { outfit: { url: PIC_B } }, clip: CLIP } },
    { id: "33333333-3333-4333-8333-000000000001", user_id: OWNER, inputs: { photo: PIC_A, extra: PIC_C } },
  ];
  const { warns } = await warnsOf(() => U.recordRunUses(admin(), rows));
  const reads = pg.log.filter((r) => r.table === "wardrobe_items");
  check("B ONE read of the account's pictures by url: select id,url · user_id = the account · url in (every URL once)", reads.map((r) => ({ m: r.method, ...r.params })), [
    { m: "GET", select: "id,url", user_id: `eq.${OWNER}`, url: `in.(${[PIC_A, PIC_B, CLIP, PIC_C].join(",")})` },
  ]);
  const ups = pg.log.filter((r) => r.table === "wardrobe_uses");
  check("B one upsert: on_conflict item_id,run_id · ignore-duplicates · the rows (another account's picture at the same URL left out)", ups.map((r) => ({
    m: r.method, on: r.params.on_conflict, ignore: r.prefer.includes("resolution=ignore-duplicates"), body: r.body,
  })), [{ m: "POST", on: "item_id,run_id", ignore: true, body: [
    { item_id: ITEM_A, run_id: RUN, user_id: OWNER },
    { item_id: ITEM_B, run_id: RUN, user_id: OWNER },
    { item_id: ITEM_A, run_id: rows[1].id, user_id: OWNER },
  ] }]);
  check("B no warning on a good write", warns, []);
  // the same run again: the upsert ignores what is there (no duplicate, no error)
  pg.log = [];
  const again = await warnsOf(() => U.recordRunUses(admin(), rows));
  check("B the same rows again: still one row per (picture, run), no warning", [pg.tables.wardrobe_uses.length, again.warns], [3, []]);

  pg.log = [];
  await U.recordRunUses(admin(), [{ id: RUN, user_id: OWNER, inputs: { text: "hi", photo: "https://evil.example/x.jpg", n: [1, 2] } }]);
  check("B no URL of ours → nothing read, nothing written", pg.log.length, 0);
  pg.log = [];
  await U.recordRunUses(admin(), [{ id: RUN, user_id: OWNER, inputs: { clip: CLIP } }]);
  check("B a URL that is no Library picture → one read, nothing written", pg.log.map((r) => `${r.method} ${r.table}`), ["GET wardrobe_items"]);
  pg.log = [];
  const many = Array.from({ length: 45 }, (_, i) => `${STORE}/uploads/${OWNER}/${i}-pic.jpg`);
  await U.recordRunUses(admin(), [{ id: RUN, user_id: OWNER, inputs: { pics: many } }]);
  check("B 45 URLs → two reads of 40 + 5 (the in (…) list rides in the query string)", pg.log.map((r) => parseIn(r.params.url.slice(3)).length), [40, 5]);

  // the table missing → one warning per process, never a throw
  pg.reset({ wardrobe_items: [item(ITEM_A, PIC_A)] });
  pg.missing.add("wardrobe_uses");
  U.resetUsesWarning();
  const m1 = await warnsOf(() => U.recordRunUses(admin(), [{ id: RUN, user_id: OWNER, inputs: { photo: PIC_A } }]).then(() => "returned"));
  const m2 = await warnsOf(() => U.recordRunUses(admin(), [{ id: RUN, user_id: OWNER, inputs: { photo: PIC_A } }]).then(() => "returned"));
  check("B the table missing → returns; ONE warning naming the migration, the second call silent", [m1.value, m2.value, m1.warns.length, m2.warns.length, /phase-bz-library-uses\.sql/.test(m1.warns[0] ?? "")], ["returned", "returned", 1, 0, true]);
  check("B the missing-table words: 42P01, PGRST205, Postgres' sentence; another error is not", [
    U.isMissingUsesTable({ code: "42P01", message: "x" }), U.isMissingUsesTable({ code: "PGRST205", message: "x" }),
    U.isMissingUsesTable({ code: null, message: 'relation "public.wardrobe_uses" does not exist' }), U.isMissingUsesTable({ code: "XX000", message: "boom" }), U.isMissingUsesTable(null),
  ], [true, true, true, false, false]);

  // any other error: an error answer, a throwing client — warned, never thrown
  pg.reset({ wardrobe_items: [item(ITEM_A, PIC_A)] });
  pg.failNext = { table: "wardrobe_items", code: "XX000", message: "the read failed" };
  const e1 = await warnsOf(() => U.recordRunUses(admin(), [{ id: RUN, user_id: OWNER, inputs: { photo: PIC_A } }]).then(() => "returned"));
  pg.failNext = { table: "wardrobe_uses", code: "23503", message: "insert or update violates foreign key constraint" };
  const e2 = await warnsOf(() => U.recordRunUses(admin(), [{ id: RUN, user_id: OWNER, inputs: { photo: PIC_A } }]).then(() => "returned"));
  const throwing = { from: () => { throw new Error("the client exploded"); } } as unknown as ReturnType<typeof createAdminClient>;
  const e3 = await warnsOf(() => U.recordRunUses(throwing, [{ id: RUN, user_id: OWNER, inputs: { photo: PIC_A } }]).then(() => "returned"));
  check("B any other error (the read, the write, a throw) → one warning each, never thrown", [
    [e1.value, e2.value, e3.value], [e1.warns, e2.warns, e3.warns].map((w) => w.length), /the read failed/.test(e1.warns[0] ?? ""), /foreign key/.test(e2.warns[0] ?? ""), /exploded/.test(e3.warns[0] ?? ""),
  ], [["returned", "returned", "returned"], [1, 1, 1], true, true, true]);
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("C createRun records the uses of the rows it inserted");
// createRun takes a workflow a recipe runs: an unsaved one-step definition (its step keyed "run") is the `one` recipe
const def = { name: "Copy a trend", version: 1, inputs: [], outputs: [], steps: [{ key: "run", kind: "fake.step", with: {} }] } as unknown as WorkflowDefinition;
const est = { usd: 0.3, llmUsd: 0, paidUsd: 0.3, estimated: true, items: 2, steps: [], text: "" } as RunEstimate;
{
  pg.reset({ workflow_runs: [], wardrobe_items: [item(ITEM_A, PIC_A), item(ITEM_B, PIC_B), item(ITEM_C, PIC_C)], wardrobe_uses: [] });
  const run = await ST.createRun(admin(), {
    id: RUN, userId: OWNER, workflow: { id: null, slug: null, name: def.name, version: 1, definition: def },
    inputs: { character: { refs: [{ url: PIC_A }] }, outfit: PIC_B }, items: [{ photo: PIC_C }, { photo: "https://evil.example/x.jpg" }],
    params: {}, estimate: est,
  });
  const kids = pg.tables.workflow_runs.filter((r) => r.parent_run_id === RUN).map((r) => String(r.id));
  const order = pg.log.map((r) => `${r.method} ${r.table}`);
  check("C the run made (the parent + 2 children), then one read of the pictures, then one upsert", [run.id, kids.length, order], [RUN, 2, ["POST workflow_runs", "GET wardrobe_items", "POST wardrobe_uses"]]);
  const uses = pg.tables.wardrobe_uses.map((u) => `${u.item_id === ITEM_A ? "A" : u.item_id === ITEM_B ? "B" : "C"}@${u.run_id === RUN ? "parent" : `child${kids.indexOf(String(u.run_id))}`}`);
  check("C the shared pictures on the parent and every child; an item's own picture on its child only; the account's id on every row", [
    uses.sort(), pg.tables.wardrobe_uses.every((u) => u.user_id === OWNER),
  ], [["A@child0", "A@child1", "A@parent", "B@child0", "B@child1", "B@parent", "C@child0"], true]);

  pg.reset({ workflow_runs: [], wardrobe_items: [item(ITEM_A, PIC_A)] });
  pg.missing.add("wardrobe_uses");
  U.resetUsesWarning();
  const m = await warnsOf(() => ST.createRun(admin(), {
    id: RUN, userId: OWNER, workflow: { id: null, slug: null, name: def.name, version: 1, definition: def }, inputs: { photo: PIC_A }, params: {}, estimate: est,
  }));
  check("C the table missing → the run made all the same (returned, its row there), one warning", [m.value.id, pg.tables.workflow_runs.length, m.warns.length], [RUN, 1, 1]);

  pg.reset({ workflow_runs: [] });
  await ST.createRun(admin(), { id: RUN, userId: OWNER, workflow: { id: null, slug: null, name: def.name, version: 1, definition: def }, inputs: { text: "hi" }, params: {}, estimate: est });
  check("C no URL in the inputs → nothing read after the insert", pg.log.map((r) => `${r.method} ${r.table}`), ["POST workflow_runs"]);
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("D GET /api/wardrobe/uses");
const as = (sub: string | null) => AR.setSessionDeps({ claims: async () => (sub ? { sub } : null), admin: () => createAdminClient() });
const PROFILES = [{ id: OWNER, is_active: true, username: "daniel", account_id: OWNER }, { id: OTHER, is_active: true, username: "adam", account_id: OTHER }];
const ans = async (p: Promise<Response>) => {
  const r = await p;
  return { status: r.status, body: (await r.json().catch(() => null)) as Any };
};
const getUses = (id: string | null) => usesRoute.GET(new NextRequest(`http://localhost/api/wardrobe/uses${id === null ? "" : `?id=${encodeURIComponent(id)}`}`));
{
  const R1 = "c0000000-0000-4000-8000-000000000001";
  const R2 = "c0000000-0000-4000-8000-000000000002";
  const R3 = "c0000000-0000-4000-8000-000000000003";
  const GONE = "c0000000-0000-4000-8000-0000000000ee";
  const fixture = () => ({
    profiles: PROFILES,
    wardrobe_items: [item(ITEM_A, PIC_A), item(ITEM_X, PIC_C, OTHER)],
    workflow_runs: [
      { id: R1, user_id: OWNER, workflow_slug: "builtin:video", definition: { name: "Video" }, inputs: {}, status: "succeeded", created_at: "2026-11-02T10:00:00.000Z" },
      { id: R2, user_id: OWNER, workflow_slug: "builtin:image-edit", definition: { name: "Image edit" }, inputs: { model: "nano" }, status: "running", created_at: "2026-11-04T10:00:00.000Z" },
      { id: R3, user_id: OWNER, workflow_slug: null, definition: {}, inputs: {}, status: "failed", created_at: "2026-11-03T10:00:00.000Z" },
    ],
    wardrobe_uses: [
      { item_id: ITEM_A, run_id: R1, user_id: OWNER, used_at: "2026-11-02T10:00:01.000Z" },
      { item_id: ITEM_A, run_id: R2, user_id: OWNER, used_at: "2026-11-04T10:00:01.000Z" },
      { item_id: ITEM_A, run_id: R3, user_id: OWNER, used_at: "2026-11-03T10:00:01.000Z" },
      { item_id: ITEM_A, run_id: GONE, user_id: OWNER, used_at: "2026-11-01T10:00:01.000Z" },
      { item_id: ITEM_X, run_id: R1, user_id: OTHER, used_at: "2026-11-02T10:00:01.000Z" },
    ],
  });
  pg.reset(fixture());
  as(null);
  check("D no session → 401", (await ans(getUses(ITEM_A))).status, 401);
  as(OWNER);
  const NF = { error: "wardrobe item not found" };
  check("D no id / not a UUID / another account's picture / an unknown one → 404 in the route's words", [
    await ans(getUses(null)), await ans(getUses("nope")), await ans(getUses(ITEM_X)), await ans(getUses("a0000000-0000-4000-8000-000000000099")),
  ], [{ status: 404, body: NF }, { status: 404, body: NF }, { status: 404, body: NF }, { status: 404, body: NF }]);
  const ok = await ans(getUses(ITEM_A.toUpperCase()));
  check("D the account's picture → its runs newest first: History's names (the image-edit run by its model, a definition's name, \"Workflow\"), the run's time and status; a use whose run is gone left out", ok, {
    status: 200, body: { uses: [
      { runId: R2, at: "2026-11-04T10:00:00.000Z", name: "Image · Nano Banana 2", status: "running" },
      { runId: R3, at: "2026-11-03T10:00:00.000Z", name: "Workflow", status: "failed" },
      { runId: R1, at: "2026-11-02T10:00:00.000Z", name: "Video", status: "succeeded" },
    ] },
  });
  const usesRead = pg.log.find((r) => r.table === "wardrobe_uses")!;
  check("D the read: the account's uses of that picture, newest first, ≤ 50", { ...usesRead.params }, { select: "run_id,used_at", item_id: `eq.${ITEM_A}`, user_id: `eq.${OWNER}`, order: "used_at.desc", limit: "50" });
  as(OTHER);
  check("D the other account: our picture → 404; its own picture's use of a run that is not its own → left out (the runs read by its id)", [(await ans(getUses(ITEM_A))).status, (await ans(getUses(ITEM_X))).body], [404, { uses: [] }]);
  as(OWNER);
  pg.reset({ ...fixture(), wardrobe_uses: [] });
  check("D no use yet → { uses: [] }", await ans(getUses(ITEM_A)), { status: 200, body: { uses: [] } });
  pg.reset(fixture());
  pg.missing.add("wardrobe_uses");
  check("D the table missing → { uses: [] } (200)", await ans(getUses(ITEM_A)), { status: 200, body: { uses: [] } });
  pg.reset(fixture());
  pg.failNext = { table: "wardrobe_uses", code: "XX000", message: "the read failed" };
  const e = await ans(getUses(ITEM_A));
  check("D another database error → 500 with words", [e.status, typeof e.body?.error === "string" && /the read failed/.test(e.body.error)], [500, true]);

  // a batch: the parent + 3 children all used the picture → ONE row (the parent's); a child whose parent did not → its row
  const P = "d0000000-0000-4000-8000-000000000001";
  const Q = "d0000000-0000-4000-8000-000000000002";
  const KIDS = [1, 2, 3].map((i) => `d0000000-0000-4000-8000-00000000001${i}`);
  const LONE = "d0000000-0000-4000-8000-000000000021";
  const run = (id: string, parent: string | null, at: string) => ({ id, user_id: OWNER, parent_run_id: parent, workflow_slug: "builtin:copy", definition: { name: "Copy a trend" }, inputs: {}, status: "succeeded", created_at: at });
  const usage = (runId: string) => ({ item_id: ITEM_A, run_id: runId, user_id: OWNER, used_at: "2026-11-04T09:00:01.000Z" });
  pg.reset({
    profiles: PROFILES,
    wardrobe_items: [item(ITEM_A, PIC_A)],
    workflow_runs: [run(P, null, "2026-11-04T09:00:00.000Z"), ...KIDS.map((k) => run(k, P, "2026-11-04T09:00:00.000Z")), run(Q, null, "2026-11-03T09:00:00.000Z"), run(LONE, Q, "2026-11-03T09:00:00.000Z")],
    wardrobe_uses: [usage(P), ...KIDS.map(usage), usage(LONE)],
  });
  const batch = await ans(getUses(ITEM_A));
  check("D a parent + 3 children → the parent's one row; a lone child (its parent not listed) → its own row", [batch.status, batch.body?.uses?.map((u: Any) => u.runId)], [200, [P, LONE]]);
  check("D … the runs read with parent_run_id", /parent_run_id/.test(pg.log.find((r) => r.table === "workflow_runs")?.params.select ?? ""), true);
  AR.setSessionDeps(null);
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("E POST /api/wardrobe — an uploads/ picture, the dedupe");
{
  const probed: string[] = [];
  // the file's facts by its name (default: a 1080 × 1350 JPEG); "throw" = the read fails
  const facts: Record<string, { format: "jpeg" | "png" | "gif" | "heic"; width: number | null; height: number | null } | "throw"> = {
    "small.png": { format: "png", width: 100, height: 100 },
    "anim.gif": { format: "gif", width: 480, height: 270 },
    "phone.heic": { format: "heic", width: null, height: null },
    "broken.jpg": "throw",
  };
  setPictureProbe(async (u) => {
    probed.push(u);
    const f = facts[u.slice(u.lastIndexOf("/") + 1)];
    if (f === "throw") throw new Error("HTTP 503");
    return f ?? { format: "jpeg", width: 1080, height: 1350 };
  });
  pg.reset({ profiles: PROFILES, wardrobe_items: [] });
  as(OWNER);
  const post = (body: Obj) => ans(wardrobeRoute.POST(new NextRequest("http://localhost/api/wardrobe", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } })));
  const ref = (url: string) => ({ kind: "misc", folder: LIBRARY_REFERENCES, url, name: "ref.jpg", width: 1080, height: 1350 });
  const mine = `${STORE}/uploads/${OWNER}/1730000000-ab12cd34.jpg`;
  const first = await post(ref(mine));
  check("E uploads/{account}/x.jpg → accepted: 200, kind misc, props/references, the uploads/ URL kept, the file's size, uploaded_by the person", [
    first.status, first.body?.item?.kind, first.body?.item?.folder, first.body?.item?.url, [first.body?.item?.width, first.body?.item?.height], pg.tables.wardrobe_items.map((r) => r.uploaded_by),
  ], [200, "misc", "props/references", mine, [1080, 1350], [OWNER]]);
  const BAD = { error: "The picture must be uploaded first (its file belongs under your wardrobe or your uploads)." };
  const refused = [
    await post(ref(`${STORE}/uploads/${OTHER}/x.jpg`)),
    await post(ref(`${STORE}/generations/${OWNER}/x.jpg`)),
    await post(ref(`${STORE}/characters/${OWNER}/c/refs/x.jpg`)),
    await post(ref(`https://evil.example/uploads/${OWNER}/x.jpg`)),
    await post(ref(`${STORE}/uploads/${OWNER}/%2e%2e/${OTHER}/x.jpg`)),
    await post(ref(`${STORE}/uploads/${OWNER}`)),
  ];
  check("E another account's uploads/, another root of ours, a foreign host, an encoded climb, the bare folder → 400 in the new words, nothing written", [
    refused.map((r) => r.status), refused.every((r) => JSON.stringify(r.body) === JSON.stringify(BAD)), pg.tables.wardrobe_items.length,
  ], [[400, 400, 400, 400, 400, 400], true, 1]);
  const again = await post({ ...ref(mine), folder: "outfits", kind: "outfit", name: "other.jpg" });
  check("E the same url again → THE SAME row (200, its id, its folder), no second row, the file not read again", [
    again.status, again.body?.item?.id === first.body?.item?.id, again.body?.item?.folder, pg.tables.wardrobe_items.length, probed.length,
  ], [200, true, "props/references", 1, 1]);
  const wardrobeUrl = `${STORE}/wardrobe/${OWNER}/misc/1730000000-ef56gh78.jpg`;
  const lib = await post({ kind: "misc", folder: "props", url: wardrobeUrl, name: "car.jpg" });
  check("E a wardrobe/{account}/ URL as before (a Library upload)", [lib.status, lib.body?.item?.url, pg.tables.wardrobe_items.length], [200, wardrobeUrl, 2]);

  // Fable's follow-up: a reference is filed whatever its size or format ("a random picture"); wardrobe/ keeps the pre-flight
  const up = (f: string) => `${STORE}/uploads/${OWNER}/${f}`;
  const small = await post(ref(up("small.png")));
  check("E a 100 × 100 PNG under uploads/ → 200 with a row, the file's own size (no pre-flight refusal)", [small.status, small.body?.item?.url, [small.body?.item?.width, small.body?.item?.height], pg.tables.wardrobe_items.length], [200, up("small.png"), [100, 100], 3]);
  const libSmall = await post({ kind: "misc", folder: "props", url: `${STORE}/wardrobe/${OWNER}/misc/small.png`, name: "small.png" });
  check("E the same 100 × 100 PNG under wardrobe/ (the Library's own upload) → the pre-flight's refusal as before, nothing written", [
    libSmall.status, libSmall.body?.error, pg.tables.wardrobe_items.length,
  ], [400, "The picture is 100 × 100 px; a picture must be at least 240 × 240 px. It is never upscaled for you — use a larger one.", 3]);
  const gif = await post(ref(up("anim.gif")));
  const heic = await post({ ...ref(up("phone.heic")), width: 3024, height: 4032 });
  const broken = await post({ ...ref(up("broken.jpg")), width: 640, height: 480 });
  facts["phone2.heic"] = { format: "heic", width: null, height: null };
  const noSize = await post({ kind: "misc", folder: LIBRARY_REFERENCES, url: up("phone2.heic") });
  check("E a GIF (its size), a HEIC (no size in the file → the body's), an unreadable file (the body's), no size at all (null) → all filed", [
    [gif.status, gif.body?.item?.width, gif.body?.item?.height], [heic.status, heic.body?.item?.width, heic.body?.item?.height],
    [broken.status, broken.body?.item?.width, broken.body?.item?.height], [noSize.status, noSize.body?.item?.width, noSize.body?.item?.height], pg.tables.wardrobe_items.length,
  ], [[200, 480, 270], [200, 3024, 4032], [200, 640, 480], [200, null, null], 7]);
  const clipRef = await post(ref(up("1730000000-ab12cd34.mp4")));
  const noExt = await post(ref(up("1730000000-ab12cd34")));
  check("E a reference must still be a picture by its key's extension: a video key, no extension → 400 \"The file is not a picture.\", nothing written", [
    [clipRef.status, clipRef.body?.error], [noExt.status, noExt.body?.error], pg.tables.wardrobe_items.length,
  ], [[400, "The file is not a picture."], [400, "The file is not a picture."], 7]);
  AR.setSessionDeps(null);
  setPictureProbe(null);
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("F uploadFile files an input's picture into the Library");
{
  // the browser's Image: the size the Library's upload reads (src/lib/imageSize.ts)
  class FakeImage {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    naturalWidth = 1080;
    naturalHeight = 1350;
    set src(_v: string) {
      setTimeout(() => this.onload?.(), 1);
    }
  }
  (globalThis as Any).window = { Image: FakeImage, addEventListener: () => {}, removeEventListener: () => {} };
  const pic = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], "her-face.jpg", { type: "image/jpeg" });
  api.calls = [];
  api.wardrobe = { status: 200, delayMs: 25 };
  let resolvedAt = 0;
  const url = await uploadFile(pic).then((u) => {
    resolvedAt = ++api.clock;
    return u;
  });
  const filed = api.calls.filter((c) => c.url === "/api/wardrobe");
  check("F an unscoped picture: presign · PUT · then POST /api/wardrobe { kind misc, folder props/references, the url, its name, its size }", [
    api.calls.map((c) => `${c.method} ${c.url.startsWith("https://r2.golden.invalid/") ? "R2" : c.url}`), filed[0]?.body,
  ], [["POST /api/upload/presign", "PUT R2", "POST /api/wardrobe"], { kind: "misc", folder: "props/references", url, name: "her-face.jpg", width: 1080, height: 1350 }]);
  check("F … awaited: the row answered before the URL resolved; the URL is the upload's (uploads/)", [filed[0] ? filed[0].at < resolvedAt : false, url.startsWith(`${STORE}/uploads/${OWNER}/`)], [true, true]);

  api.calls = [];
  api.wardrobe = { status: 200, delayMs: 0 };
  const clip = await uploadFile(new File([new Uint8Array([0, 0, 0, 24])], "clip.mp4", { type: "video/mp4" }));
  const scoped = await uploadFile(pic, { scope: wardrobeScope("misc") });
  check("F a video (a clip) and a scoped picture (the Library's, a character's) file nothing", [
    api.calls.filter((c) => c.url === "/api/wardrobe").length, clip.endsWith(".mp4"), scoped.includes(`/wardrobe/${OWNER}/misc/`),
  ], [0, true, true]);

  api.calls = [];
  api.wardrobe = { status: 400, delayMs: 0 };
  const f = await warnsOf(() => uploadFile(pic));
  check("F a filing error (the route's 400) → the URL still resolves, one warning with the route's words", [
    f.value.startsWith(`${STORE}/uploads/${OWNER}/`), f.warns.length, /not filed in the Library/.test(f.warns[0] ?? "") && /too small/.test(f.warns[0] ?? ""),
  ], [true, 1, true]);

  // outside a browser (no window.Image): the size is unknown, the picture is filed all the same
  delete (globalThis as Any).window;
  api.calls = [];
  api.wardrobe = { status: 200, delayMs: 0 };
  await uploadFile(pic);
  const nb = api.calls.find((c) => c.url === "/api/wardrobe")?.body as Obj | undefined;
  check("F no window.Image → filed without a size (null), never a throw", [nb?.width, nb?.height, nb?.folder], [null, null, "props/references"]);
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("G the wiring");
{
  const store = src("src/lib/workflows/store.ts");
  const tail = store.slice(store.indexOf("export async function createRun("), store.indexOf("/** E1: a child's params"));
  check("G createRun: the uses recorded after the insert's checks, awaited, with the inserted rows, then the parent returned", /not every row came back", 500\);\n[\s\S]*?await recordRunUses\(admin, rows\);\n\s*return parent;\n\}/.test(tail), true);
  const route = src("src/app/api/wardrobe/uses/route.ts");
  check("G the route: GET only, opens with requireActiveUser, the account's id, listWardrobeUses", [
    [...route.matchAll(/^export (?:async function|const) (\w+)/gm)].map((m) => m[1]), /const \{ user, refusal \} = await requireActiveUser\(\);/.test(route), /listWardrobeUses\(createAdminClient\(\), user\.id, id\)/.test(route),
  ], [["GET"], true, true]);
  const wr = src("src/lib/wardrobe.ts");
  check("G wardrobe.ts imports uploadClient for a TYPE only (uploadClient imports addWardrobeItem at run time)", [
    [...wr.matchAll(/^import .* from "@\/lib\/uploadClient";$/gm)].map((m) => m[0]), /from "@\/lib\/wardrobe"/.test(src("src/lib/uploadClient.ts")),
  ], [['import type { PresignScope } from "@/lib/uploadClient";'], true]);
  const defs: string[] = [];
  const walk = (dir: string) => {
    for (const n of readdirSync(join(ROOT, dir))) {
      const p = join(dir, n);
      if (statSync(join(ROOT, p)).isDirectory()) walk(p);
      else if (/\.tsx?$/.test(n) && /function imageSize\(/.test(src(p))) defs.push(p);
    }
  };
  walk("src");
  check("G one imageSize (src/lib/imageSize.ts); the Library's upload and the characters' helper read it", [
    defs, /import \{ imageSize \} from "@\/lib\/imageSize";/.test(src("src/components/library/LibraryBody.tsx")), /export \{ imageSize \} from "@\/lib\/imageSize";/.test(src("src/components/characters/characterUi.ts")),
  ], [["src/lib/imageSize.ts"], true, true]);
  const mod = src("src/lib/wardrobeUses.ts");
  check("G wardrobeUses.ts: no next/*, no \"server-only\" (the worker bundles store.ts), the migration named", [/from "next\//.test(mod), /import "server-only"/.test(mod), /phase-bz-library-uses\.sql/.test(mod)], [false, false, true]);
  check("G package.json: npm run wardrobe:uses-golden", JSON.parse(src("package.json")).scripts["wardrobe:uses-golden"], "tsx scripts/wardrobe-uses-golden.mts");
  check("G nothing reached the network", blocked, []);
}

console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
process.exit(0);
