// PG-G1 golden (2026-12-14, walk 7 plan 6 — the Playground's catalogue read): the grid's shape of the one catalog
// (lib/models/gridShape.ts), GET /api/models?…&view=grid and its Server-Timing, the /playground document boot
// (lib/early/playgroundEarly.ts) and its three takers. What it pins:
//   A  without `view` every /api/models answer is byte for byte the old route's (the snapshot; both forms, filters
//      included); headers; Server-Timing auth, prices, list, json, bytes (= the body's bytes); view refusals; 401
//   B  the grid answer = gridAnswerOf(the list, the curated set) — its own check passes; every entry; the curated ids
//   C  the rows from the grid's entries equal the rows from the full entries, all of them, under every context the page
//      gives (used counts, stills, curated order, pictures on / off): the price line (the cheapest tier), the families
//      and their versions' order, every filter's families and counts, search words, the sections
//   D  the fields: a recording Proxy over the full entries, run through every reader the grid uses, reads only fields the
//      grid's shape carries (a new field read fails here until it is added to the shape)
//   E  isGridAnswer: another build's shape, a broken entry, missing curated ids → no (the full list is read)
//   F  readCatalogGrid: the early clean answer (no GET), else the GET, else the full list + the curated set
//   G  the boot (vm): /playground only, three GETs into three slots, a taken slot starts nothing, never throws
//   H  the take (once, taken mark first, 10 s) and the drops; the library and favourites takers; the wiring
//                                                         npx tsx scripts/playground-grid-golden.mts   (exit 0 = N/N OK)
import "./fixtures/css-stub.mts";
import { readFileSync } from "node:fs";
import vm from "node:vm";

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}\n  got  ${g?.slice(0, 700)}\n  want ${w?.slice(0, 700)}`);
  }
}

type Obj = Record<string, unknown>;
const g = globalThis as unknown as Obj;
const HOST: Obj = {};
g.window = HOST;

const AR = await import("@/lib/apiRoute");
const { NextRequest } = await import("next/server");
const route = await import("@/app/api/models/route");
const cat = await import("@/lib/models/catalog");
const uni = await import("@/lib/models/unified");
const GS = await import("@/lib/models/gridShape");
const PE = await import("@/lib/early/playgroundEarly");
const CV = await import("@/components/playground/catalogView");
const FAM = await import("@/lib/models/families");
const CatalogMod = await import("@/components/playground/Catalog");
const PD = await import("@/components/playground/usePlaygroundData");
const { PROVIDER_IDS } = await import("@/lib/providers");
import type { AnyEntry } from "@/lib/models/types";

// ── a signed-in session over a fake database (the gate's profile read) ──────────────────────────────────────────────
const ACC = "561c2781-0000-4000-8000-000000000001";
type Log = { table: string; ops: [string, unknown[]][] };
function fakeDb(tables: Record<string, Obj[]>) {
  const answerOf = (l: Log, single: boolean) => {
    let rows = [...(tables[l.table] ?? [])];
    for (const [op, a] of l.ops) if (op === "eq") rows = rows.filter((r) => !(String(a[0]) in r) || r[String(a[0])] === a[1]);
    return { data: single ? (rows[0] ?? null) : rows, error: null, count: rows.length };
  };
  const builder = (l: Log): unknown =>
    new Proxy({}, {
      get(_t, prop) {
        if (prop === "then") return (res: (v: unknown) => void, rej: (e: unknown) => void) => Promise.resolve(answerOf(l, false)).then(res, rej);
        if (prop === "maybeSingle" || prop === "single") return () => Promise.resolve(answerOf(l, true));
        return (...a: unknown[]) => {
          l.ops.push([String(prop), a]);
          return builder(l);
        };
      },
    });
  return { from: (table: string) => builder({ table, ops: [] }), rpc: () => Promise.resolve({ data: null, error: null }) };
}
const DB = fakeDb({ profiles: [{ id: ACC, is_active: true, username: "walk", account_id: ACC }], account_file_owners: [{ account_id: ACC, owner_id: ACC }] });
const signIn = (on = true) => AR.setSessionDeps({ claims: async () => (on ? { sub: ACC, email: "walk@example.test" } : null), admin: () => DB as never });
const GET = async (q: string) => {
  const res = await route.GET(new NextRequest(`https://www.example.test/api/models${q}`));
  return { status: res.status, body: await res.text(), type: res.headers.get("content-type"), cache: res.headers.get("cache-control"), timing: res.headers.get("server-timing") };
};
signIn();

// ── A: the default answers, byte for byte the old route's ─────────────────────────────────────────────────────────────
await cat.refreshPrices();
const truthy = (v: string | null) => ["1", "true", "yes"].includes((v ?? "").toLowerCase());
/** the old route's answer (before PG-G1), built as it built it */
function oldBody(q: string): string {
  const sp = new URLSearchParams(q.replace(/^\?/, ""));
  const all = truthy(sp.get("all"));
  const kind = sp.get("kind")?.trim().toLowerCase() || undefined;
  const pr = sp.get("providers");
  if (pr !== null) {
    const providers = uni.readProvidersParam(pr)!;
    const models = uni.listUnified({ all, kind, providers, vertical: sp.get("vertical") ?? undefined, query: sp.get("q") ?? undefined });
    const at = uni.unifiedSyncedAt();
    return JSON.stringify({ models, count: models.length, curated: !all, providers, pricesAsOf: at.media, llmPricesAsOf: at.llm });
  }
  const models = cat.listCatalog({ all, kind: kind as never, vertical: sp.get("vertical") ?? undefined, query: sp.get("q") ?? undefined });
  return JSON.stringify({ models, count: models.length, curated: !all, pricesAsOf: cat.snapshotSyncedAt() });
}
const DEFAULTS = ["", "?all=1", "?kind=video", "?all=1&kind=image&q=wan", "?vertical=influencer", "?providers=all", "?providers=all&all=1", "?providers=atlas,openrouter&all=1&kind=llm", "?providers=all&q=kling", "?providers=runpod&all=true"];
const same: string[] = [];
const heads: unknown[] = [];
for (const q of DEFAULTS) {
  const r = await GET(q);
  if (r.status === 200 && r.body === oldBody(q)) same.push(q);
  heads.push([r.type, r.cache]);
}
check(`A1 without view, all ${DEFAULTS.length} answers are byte for byte the old route's (both forms, filters too)`, same, DEFAULTS);
check("A2 their headers: application/json, no-store", heads.every((h) => JSON.stringify(h) === JSON.stringify(["application/json", "no-store"])), true);
{
  const r = await GET("?providers=all&all=1");
  const parts = (r.timing ?? "").split(", ").map((p) => p.split(";")[0]);
  const bytes = Number(/bytes;dur=([\d.]+)/.exec(r.timing ?? "")?.[1]);
  check("A3 Server-Timing: auth, prices, list, json, bytes in that order; bytes = the body's bytes", [parts, bytes === Buffer.byteLength(r.body)], [["auth", "prices", "list", "json", "bytes"], true]);
  const r2 = await GET("?all=1");
  check("A3b the media form has them too", (r2.timing ?? "").split(", ").map((p) => p.split(";")[0]), ["auth", "prices", "list", "json", "bytes"]);
}
check("A4 view refusals: view=grid without providers, another view → 400", [(await GET("?view=grid")).status, (await GET("?providers=all&view=cards")).status, (await GET("?all=1&view=")).status], [400, 400, 400]);
signIn(false);
check("A5 not signed in → 401 (the grid too)", [(await GET("?providers=all&all=1&view=grid")).status, (await GET("")).status], [401, 401]);
signIn();

// ── B: the grid answer ───────────────────────────────────────────────────────────────────────────────────────────────
const PROVIDERS = uni.readProvidersParam("all")!;
const FULL = uni.listUnified({ all: true, providers: PROVIDERS }) as AnyEntry[];
const CURATED = uni.listUnified({ providers: PROVIDERS }) as AnyEntry[];
const at = uni.unifiedSyncedAt();
{
  const r = await GET("?providers=all&all=1&view=grid");
  const want = GS.gridAnswerOf(FULL, CURATED, { curated: false, providers: PROVIDERS, pricesAsOf: at.media, llmPricesAsOf: at.llm });
  const v = JSON.parse(r.body);
  check("B1 GET …&all=1&view=grid = gridAnswerOf(the list, the curated set), application/json, no-store", [r.status, r.body === JSON.stringify(want), r.type, r.cache], [200, true, "application/json", "no-store"]);
  check("B2 it passes its own check; every entry; the curated set's ids in order; view + shape", [GS.isGridAnswer(v), v.models.length === FULL.length, v.count, v.curatedIds, v.view, v.shape], [true, true, FULL.length, CURATED.map((e) => e.id), "grid", GS.GRID_SHAPE]);
  const full = Buffer.byteLength(oldBody("?providers=all&all=1"));
  check(`B3 the grid answer is under a third of the full one (${Buffer.byteLength(r.body)} of ${full} bytes)`, Buffer.byteLength(r.body) < full / 3, true);
  const rk = await GET("?providers=all&all=1&view=grid&kind=llm&q=gemini");
  const vk = JSON.parse(rk.body);
  const fk = uni.listUnified({ all: true, providers: PROVIDERS, kind: "llm", query: "gemini" });
  check("B4 filters apply to both halves (kind + q): the list and the curated ids", [vk.models.map((e: AnyEntry) => e.id), vk.curatedIds], [fk.map((e) => e.id), uni.listUnified({ providers: PROVIDERS, kind: "llm", query: "gemini" }).map((e) => e.id)]);
}
const GRID = FULL.map(GS.gridEntryOf);
check("B5 every entry kind is in the list (video, image, audio, llm, gpu)", [...new Set(FULL.map((e) => e.kind))].sort(), ["audio", "gpu", "image", "llm", "video"]);
{
  const media = FULL.filter((e): e is Extract<AnyEntry, { price: unknown }> => "price" in e);
  const tiers = media.map((e) => {
    const t = CV.cheapestTier(e);
    return t ? [t.unit, t.usd] : null;
  });
  const gTiers = media.map((e) => {
    const t = CV.cheapestTier(GS.gridEntryOf(e) as never);
    return t ? [t.unit, t.usd] : null;
  });
  check(`B6 the one tier each of the ${media.length} media entries keeps = its cheapest priced tier (the tile's), none → none`, gTiers, tiers);
  check("B7b every media entry of the grid keeps at most one tier", GS.gridAnswerOf(FULL, CURATED, { curated: false, providers: PROVIDERS, pricesAsOf: "", llmPricesAsOf: "" }).models.filter((e) => "price" in e && e.price.rows.length > 1).length, 0);
  check("B7 a price with no priced tier keeps no tier; equal cheapest → the first", [GS.gridPriceOf([{ unit: "/s", usd: 0 }]), GS.gridPriceOf([{ unit: "/a", usd: 2 }, { unit: "/b", usd: 1 }, { unit: "/c", usd: 1 }])], [{ rows: [] }, { rows: [{ unit: "/b", usd: 1 }] }]);
}

// ── C: the rows, the families, the filters, the search, the sections ─────────────────────────────────────────────────
const someIds = (n: number, k?: string) => FULL.filter((e) => !k || e.kind === k).slice(0, n).map((e) => e.id);
const used = new Map<string, number>([...someIds(3, "video").map((id, i) => [id, 5 - i] as const), ...someIds(2, "llm").map((id) => [id, 1] as const), ["worker:qwen21-bfs", 2]]);
const stills = new Map<string, { url: string; video: boolean }>([...someIds(6, "image").map((id) => [id, { url: `https://storage.example.test/${encodeURIComponent(id)}.png`, video: false }] as const), ...someIds(4, "video").map((id) => [id, { url: `https://storage.example.test/${encodeURIComponent(id)}.mp4`, video: true }] as const)]);
const CTXS: [string, Parameters<typeof CV.catalogRows>[1]][] = [
  ["none", {}],
  ["used + stills + curated", { used, stills, curatedOrder: CURATED.map((e) => e.id) }],
  ["… + no designed pictures (covers and stills)", { used, stills, curatedOrder: CURATED.map((e) => e.id), hasPicture: () => false }],
  ["… + every picture designed", { used, stills, curatedOrder: CURATED.map((e) => e.id), hasPicture: () => true }],
];
const F0 = CV.NO_FILTERS;
const FILTERS: [string, typeof F0][] = [
  ["none", F0],
  ...CV.IN_TYPES.map((t) => [`in ${t}`, { ...F0, ins: [t] }] as [string, typeof F0]),
  ...CV.OUT_TYPES.map((t) => [`out ${t}`, { ...F0, outs: [t] }] as [string, typeof F0]),
  ["used", { ...F0, used: true }],
  ...PROVIDER_IDS.map((p) => [`provider ${p}`, { ...F0, providers: [p] }] as [string, typeof F0]),
  ["json", { ...F0, json: true }],
  ["free", { ...F0, free: true }],
  ["in Image + out Video + used", { ...F0, ins: ["Image"], outs: ["Video"], used: true }],
  ...["wan", "kling", "gpt", "gemini", "seedream", "flux", "qwen", "swap", "upscale", "claude", "veo", "nano banana", "text to video", "edit", "dev", "1m"].map((q) => [`search "${q}"`, { ...F0, q }] as [string, typeof F0]),
];
const sameRows: string[] = [];
const sameFam: string[] = [];
const sameFilt: string[] = [];
let filtCount = 0;
for (const [name, ctx] of CTXS) {
  const a = CV.catalogRows(GRID, ctx);
  const b = CV.catalogRows(FULL, ctx);
  if (a.length === FULL.length && JSON.stringify(a) === JSON.stringify(b)) sameRows.push(name);
  const fa = FAM.groupFamilies(a);
  const fb = FAM.groupFamilies(b);
  if (JSON.stringify(fa) === JSON.stringify(fb)) sameFam.push(name);
  let ok = JSON.stringify(CV.filterCounts(a)) === JSON.stringify(CV.filterCounts(b));
  for (const [, f] of FILTERS) {
    filtCount++;
    if (JSON.stringify(CatalogMod.visibleFamilies(fa, f)) !== JSON.stringify(CatalogMod.visibleFamilies(fb, f))) ok = false;
    if (JSON.stringify(a.filter((r) => CV.matchesFilters(r, f))) !== JSON.stringify(b.filter((r) => CV.matchesFilters(r, f)))) ok = false;
  }
  const favs = { favourites: [someIds(1, "video")[0], someIds(1, "llm")[0], "worker:qwen21-bfs"] };
  if (JSON.stringify(CV.catalogSections(a, favs)) !== JSON.stringify(CV.catalogSections(b, favs))) ok = false;
  if (ok) sameFilt.push(name);
}
const names = CTXS.map((c) => c[0]);
check(`C1 the rows from the grid's ${GRID.length} entries = the rows from the full entries (order, price line, picture, names, versions, dates) — every context`, sameRows, names);
check("C2 the families and their versions' order are the same — every context", sameFam, names);
check(`C3 every filter, search word and the sections give the same families, versions and counts (${FILTERS.length} filters × ${CTXS.length} contexts)`, sameFilt, names);
check("C4 the filters ran over something (a search keeps some, not all)", (() => {
  const fa = FAM.groupFamilies(CV.catalogRows(GRID, {}));
  const n = (q: string) => CatalogMod.visibleFamilies(fa, { ...F0, q }).length;
  return [n("wan") > 0, n("wan") < fa.length, filtCount];
})(), [true, true, FILTERS.length * CTXS.length]);
check("C5 every row's price line from the grid = the full entry's (the cheapest tier, the chat models' per 1M, the worker's)",
  CV.catalogRows(GRID, {}).map((r) => CV.priceLine(r.price)), CV.catalogRows(FULL, {}).map((r) => CV.priceLine(r.price)));

// ── D: the fields the readers read ⊆ the grid's shape ────────────────────────────────────────────────────────────────
{
  const seen: Record<string, Set<string>> = {};
  const wrap = (v: unknown, path: string, kind: string): unknown => {
    if (v === null || typeof v !== "object") return v;
    return new Proxy(v as object, {
      get(t, k, r) {
        const x = Reflect.get(t, k, r);
        if (typeof k === "symbol" || typeof x === "function") return x;
        const arr = Array.isArray(t);
        if (arr && k === "length") return x;
        const p = arr ? (/^\d+$/.test(k) ? `${path}[]` : `${path}.${k}`) : path ? `${path}.${k}` : k;
        (seen[kind] ??= new Set()).add(p);
        return wrap(x, p, kind);
      },
      has(t, k) {
        if (typeof k === "string") (seen[kind] ??= new Set()).add(Array.isArray(t) ? (/^\d+$/.test(k) ? `${path}[]` : `${path}.${k}`) : path ? `${path}.${k}` : k);
        return Reflect.has(t, k);
      },
    });
  };
  const W = FULL.map((e) => wrap(e, "", e.kind === "llm" || e.kind === "gpu" ? e.kind : "media")) as AnyEntry[];
  for (const [, ctx] of CTXS) {
    const rows = CV.catalogRows(W, ctx);
    const fams = FAM.groupFamilies(rows);
    for (const [, f] of FILTERS) CatalogMod.visibleFamilies(fams, f);
    CV.filterCounts(rows);
    CV.catalogSections(rows, { favourites: someIds(2) });
  }
  const allowed: Record<string, string[]> = {
    media: [...GS.GRID_MEDIA_KEYS, "price", "price.rows", "price.rows[]", "price.rows[].usd", "price.rows[].unit"],
    llm: [...GS.GRID_LLM_KEYS, "pricing", "pricing.prompt", "pricing.completion", "curated", "curated.note"],
    gpu: [...GS.GRID_GPU_KEYS],
  };
  const outside = Object.fromEntries(Object.entries(seen).map(([k, s]) => [k, [...s].filter((p) => !allowed[k].includes(p)).sort()]));
  check("D1 every field the grid's readers read (rows, families, filters, search, sections) is in the grid's shape", outside, { media: [], llm: [], gpu: [] });
  check("D2 the readers did read (the Proxy saw each kind's id, name and price)", [seen.media?.has("price.rows[].usd"), seen.llm?.has("pricing.prompt"), seen.gpu?.has("usdPerImage")], [true, true, true]);
}

// ── E: the client's check ────────────────────────────────────────────────────────────────────────────────────────────
{
  const good = GS.gridAnswerOf(FULL, CURATED, { curated: false, providers: PROVIDERS, pricesAsOf: at.media, llmPricesAsOf: at.llm });
  const media = good.models.findIndex((e) => e.kind === "video");
  const llm = good.models.findIndex((e) => e.kind === "llm");
  const without = (i: number, k: string) => ({ ...good, models: good.models.map((e, j) => (j === i ? Object.fromEntries(Object.entries(e).filter(([x]) => x !== k)) : e)) });
  const cases: [string, unknown][] = [
    ["another build's shape", { ...good, shape: "grid0|…" }],
    ["no view", { ...good, view: undefined }],
    ["no curated ids", { ...good, curatedIds: undefined }],
    ["a curated id not a string", { ...good, curatedIds: [1] }],
    ["a media entry without task", without(media, "task")],
    ["a media entry without price", without(media, "price")],
    ["a tier without its unit", { ...good, models: good.models.map((e, j) => (j === media ? { ...e, price: { rows: [{ usd: 1 }] } } : e)) }],
    ["a chat model without pricing", without(llm, "pricing")],
    ["a chat model without vision", without(llm, "vision")],
    ["an unknown kind (every media field there)", { ...good, models: good.models.map((e, j) => (j === media ? { ...e, kind: "3d" } : e)) }],
    ["models not an array", { ...good, models: {} }],
    ["null", null],
  ];
  check("E1 the real grid answer passes", GS.isGridAnswer(good), true);
  check("E2 anything else → no (the full list is read)", cases.filter(([, v]) => GS.isGridAnswer(v)).map(([n]) => n), []);
  {
    const second = good.models[1] as Obj;
    const broken = { ...good, models: good.models.map((e, i) => (i === 1 || i === 5 ? { ...e, name: 7 } : e)) };
    check("E4 the fault names the first broken entry by its id; a clean answer has none; the other parts by name", [
      GS.gridAnswerFault(broken), GS.gridAnswerFault(good), GS.gridAnswerFault(null), GS.gridAnswerFault({ ...good, shape: "grid0" }), GS.gridAnswerFault({ ...good, curatedIds: [1] }),
    ], [`entry ${second.id}`, null, "no answer", "shape", "curatedIds"]);
  }
  check("E3 a missing optional (added, released, curated, coverUrl null) still passes", GS.isGridAnswer({ ...good, models: good.models.map((e) => { const o = { ...e } as Obj; delete o.added; delete o.released; delete o.curated; if ("coverUrl" in o) o.coverUrl = null; return o; }) }), true);
}

// ── F: readCatalogGrid ───────────────────────────────────────────────────────────────────────────────────────────────
{
  const good = GS.gridAnswerOf(FULL, CURATED, { curated: false, providers: PROVIDERS, pricesAsOf: at.media, llmPricesAsOf: at.llm });
  const S = PE.PLAYGROUND_EARLY_SLOTS.grid;
  const asked: string[] = [];
  const get = async (u: string) => {
    asked.push(u);
    return JSON.parse(JSON.stringify(good));
  };
  const warned: string[] = [];
  const realWarn = console.warn;
  console.warn = (...a: unknown[]) => void warned.push(a.map(String).join(" "));
  const h1: Obj = { [S.answer]: Promise.resolve(JSON.parse(JSON.stringify(good))), [S.at]: Date.now() };
  const r1 = await PD.readCatalogGrid(h1, get);
  const warnedClean = warned.splice(0);
  check("F1 a clean early grid answer is taken: no GET; its entries and curated ids", [asked.length, r1.models.length, r1.curatedIds.length, h1[S.taken]], [0, FULL.length, CURATED.length, true]);
  const h2: Obj = { [S.answer]: Promise.resolve({ error: "Unauthorized" }), [S.at]: Date.now() };
  const r2 = await PD.readCatalogGrid(h2, get);
  check("F2 a broken early answer → the GET of the grid (exactly MODELS_GRID_URL)", [asked, r2.models.length], [[PE.MODELS_GRID_URL], FULL.length]);
  const warnedEarly = warned.splice(0);
  // the GET answers another build's shape → the full list and the curated set (the page's two old reads)
  const seen: string[] = [];
  const realFetch = g.fetch;
  g.fetch = async (u: string) => {
    seen.push(String(u));
    const sp = new URLSearchParams(String(u).split("?")[1] ?? "");
    const body = oldBody(`?${sp}`);
    return new Response(body, { status: 200, headers: { "Content-Type": "application/json" } });
  };
  const r3 = await PD.readCatalogGrid({}, async () => ({ ...good, shape: "grid0" }));
  const warnedShape = warned.splice(0);
  const badId = String((good.models[3] as Obj).id);
  await PD.readCatalogGrid({}, async () => ({ ...good, models: good.models.map((e, i) => (i === 3 ? { ...e, price: { rows: [{ unit: "per_second", usd: "0.1" }] } } : e)) }));
  const warnedEntry = warned.splice(0);
  g.fetch = realFetch;
  console.warn = realWarn;
  check("F6 one warning (not an error) per grid answer not used, naming what failed — none for a clean answer", [warnedClean, warnedEarly, warnedShape, warnedEntry], [
    [], ["[playground] the early read's grid answer was not used (view) — reading the full list"],
    ["[playground] the GET's grid answer was not used (shape) — reading the full list"],
    [`[playground] the GET's grid answer was not used (entry ${badId}) — reading the full list`],
  ]);
  check("F3 an answer of another shape → the full list (?all=1) + the curated set, side by side", [seen.sort(), r3.models.length, r3.curatedIds], [["/api/models?providers=all", "/api/models?providers=all&all=1"], FULL.length, CURATED.map((e) => e.id)]);
  check("F4 …and their rows are the grid's rows (no field missing either way)", JSON.stringify(CV.catalogRows(r3.models, CTXS[1][1])) === JSON.stringify(CV.catalogRows(r1.models, CTXS[1][1])), true);
  const MG = new URL(PE.MODELS_GRID_URL, "https://x.test");
  check("F5 MODELS_GRID_URL asks providers=all, all=1, view=grid of /api/models", [MG.pathname, MG.searchParams.get("providers"), MG.searchParams.get("all"), MG.searchParams.get("view")], ["/api/models", "all", "1", "grid"]);
}

// ── G: the boot ──────────────────────────────────────────────────────────────────────────────────────────────────────
function boot(path: string, w: Obj = {}, fetchImpl?: (u: string, o: unknown) => unknown) {
  const calls: [string, unknown][] = [];
  const win: Obj = { ...w };
  const ctx = {
    window: win,
    location: { pathname: path.split("?")[0], search: path.includes("?") ? `?${path.split("?")[1]}` : "" },
    fetch: fetchImpl ?? ((u: string, o: unknown) => {
      calls.push([u, o]);
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ u }) });
    }),
    Date,
    Promise,
  };
  vm.runInNewContext(PE.PLAYGROUND_EARLY_BOOT, ctx);
  return { calls, win };
}
{
  const SL = PE.PLAYGROUND_EARLY_SLOTS;
  const b = boot("/playground");
  check("G1 /playground: three GETs, the grid's, the library's and the favourites', no-store + same-origin", b.calls, [
    [PE.MODELS_GRID_URL, { cache: "no-store", credentials: "same-origin" }],
    ["/api/workflows", { cache: "no-store", credentials: "same-origin" }],
    ["/api/models/favourites", { cache: "no-store", credentials: "same-origin" }],
  ]);
  check("G2 each slot holds its promise and its start time", [SL.grid, SL.library, SL.favourites].map((s) => [typeof (b.win[s.answer] as Promise<unknown>)?.then, typeof b.win[s.at]]), [["function", "number"], ["function", "number"], ["function", "number"]]);
  check("G3 the slots answer their JSON", await Promise.all([SL.grid, SL.library, SL.favourites].map((s) => b.win[s.answer])), [{ u: PE.MODELS_GRID_URL }, { u: "/api/workflows" }, { u: "/api/models/favourites" }]);
  check("G4 the path exactly: /playground/runs, /playground/llm/x, /playgrounds, /studio, / → nothing", ["/playground/runs", "/playground/llm/x", "/playgrounds", "/studio", "/"].map((p) => boot(p).calls.length), [0, 0, 0, 0, 0]);
  check("G5 a query does not change the path (/playground?x=1 starts them)", boot("/playground?x=1").calls.length, 3);
  check("G6 a taken slot starts nothing (the favourites taken: two GETs)", boot("/playground", { [SL.favourites.taken]: true }).calls.map((c) => c[0]), [PE.MODELS_GRID_URL, "/api/workflows"]);
  let threw = false;
  try {
    boot("/playground", {}, () => {
      throw new Error("boom");
    });
    vm.runInNewContext(PE.PLAYGROUND_EARLY_BOOT, { window: {}, location: { pathname: "/playground" } });
  } catch {
    threw = true;
  }
  check("G7 a throwing fetch, no fetch at all: the boot never throws", threw, false);
  const bad = boot("/playground", {}, () => Promise.resolve({ ok: false, json: () => Promise.resolve({ error: "x" }) }));
  const rej = boot("/playground", {}, () => Promise.reject(new Error("offline")));
  check("G8 a refusal and a failed fetch answer null (never a rejection)", [await bad.win[SL.grid.answer], await rej.win[SL.library.answer]], [null, null]);
  check("G9 the boot is small (bytes)", PE.PLAYGROUND_EARLY_BOOT.length < 900, true);
}

// ── H: the take, the drops, the takers, the wiring ───────────────────────────────────────────────────────────────────
{
  const S = PE.PLAYGROUND_EARLY_SLOTS.library;
  const p = Promise.resolve({ builtins: [], workflows: [], presets: [] });
  const h: Obj = { [S.answer]: p, [S.at]: 1_000 };
  const first = PE.takePlaygroundEarly("library", h, 1_500);
  const second = PE.takePlaygroundEarly("library", h, 1_600);
  check("H1 taken once; the taken mark set; the slot cleared", [first === p, second, h[S.taken], h[S.answer], h[S.at]], [true, null, true, undefined, undefined]);
  const old: Obj = { [S.answer]: p, [S.at]: 1_000 };
  check("H2b the house rule's 10 s: 10,000 ms old is taken, 10,001 is not", [PE.takePlaygroundEarly("library", { [S.answer]: p, [S.at]: 0 }, 10_000) === p, PE.takePlaygroundEarly("library", { [S.answer]: p, [S.at]: 0 }, 10_001)], [true, null]);
  check("H2 older than 10 s → none (and cleared); a start in the future → none; not a promise → none; no host → none", [
    PE.takePlaygroundEarly("library", old, 1_000 + PE.PLAYGROUND_EARLY_MAX_MS + 1), old[S.answer],
    PE.takePlaygroundEarly("library", { [S.answer]: p, [S.at]: 5_000 }, 1_000),
    PE.takePlaygroundEarly("library", { [S.answer]: { x: 1 }, [S.at]: 1_000 }, 1_000),
    PE.takePlaygroundEarly("library", undefined),
  ], [null, undefined, null, null, null]);
  const e: Obj = {};
  check("H3 the take marks a slot taken even when there is nothing (a boot after it starts nothing)", [PE.takePlaygroundEarly("grid", e, 1), e[PE.PLAYGROUND_EARLY_SLOTS.grid.taken], boot("/playground", e).calls.map((c) => c[0])], [null, true, ["/api/workflows", "/api/models/favourites"]]);
  const all: Obj = {};
  const SL = PE.PLAYGROUND_EARLY_SLOTS;
  for (const s of Object.values(SL)) {
    all[s.answer] = p;
    all[s.at] = 1;
  }
  PE.dropPlaygroundEarly(["favourites"], all);
  const onlyFav = [all[SL.favourites.taken], all[SL.favourites.answer], all[SL.grid.taken], typeof all[SL.grid.answer]];
  PE.dropPlaygroundEarly(undefined, all);
  check("H4 a drop names its slots (favourites only), and with none named drops all three, marking them taken", [onlyFav, Object.values(SL).map((s) => [all[s.taken], all[s.answer], all[s.at]])], [[true, undefined, undefined, "object"], [[true, undefined, undefined], [true, undefined, undefined], [true, undefined, undefined]]]);
  check("H5 the shape checks: the library's arrays, the favourites' available + ids", [
    PE.isLibraryListAnswer({ builtins: [], workflows: [], presets: [] }), PE.isLibraryListAnswer({ builtins: [] }), PE.isLibraryListAnswer({ builtins: [], workflows: [] }), PE.isLibraryListAnswer({ error: "x" }), PE.isLibraryListAnswer(null),
    PE.isFavouritesAnswer({ available: true, ids: ["a"] }), PE.isFavouritesAnswer({ available: false, ids: [] }), PE.isFavouritesAnswer({ available: true }), PE.isFavouritesAnswer({ error: "x" }),
  ], [true, false, false, false, false, true, true, false, false]);
}
// the library and favourites takers, live (the window host = HOST; fetch stubbed)
{
  const asked: string[] = [];
  const realFetch = g.fetch;
  g.fetch = async (u: string, o?: { method?: string }) => {
    asked.push(`${o?.method && o.method !== "GET" ? o.method + " " : ""}${String(u)}`);
    const body = String(u).startsWith("/api/models/favourites") ? { available: true, ids: ["from-get"] } : { builtins: [{ ref: "from-get" }], workflows: [], presets: [], count: {} };
    return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  const WC = await import("@/lib/workflows/client");
  const FV = await import("@/components/playground/useFavourites");
  const SL = PE.PLAYGROUND_EARLY_SLOTS;
  HOST[SL.library.answer] = Promise.resolve({ builtins: [{ ref: "early" }], workflows: [], presets: [], count: {} });
  HOST[SL.library.at] = Date.now();
  HOST[SL.favourites.answer] = Promise.resolve({ available: true, ids: ["early-fav"] });
  HOST[SL.favourites.at] = Date.now();
  const lib = await WC.getLibrary();
  const nodes = await WC.getLibrary({ nodes: true }).catch(() => null);
  await FV.loadFavourites(true);
  check("H6 getLibrary's first read takes the early library (no GET); the nodes read never takes it; favourites take theirs (no GET)", [(lib.builtins[0] as { ref: string }).ref, asked.filter((u) => u === "/api/workflows").length, asked.includes("/api/workflows?nodes=1"), asked.includes("/api/models/favourites"), nodes !== null], ["early", 0, true, false, true]);
  // a star drops the favourites slot first (set again, as a boot would before a page took it); the star un-stars the
  // early list's model — a DELETE of it proves the early answer became the favourites
  HOST[SL.favourites.answer] = Promise.resolve({ available: true, ids: ["stale"] });
  HOST[SL.favourites.at] = Date.now();
  HOST[SL.favourites.taken] = undefined;
  await FV.toggleFavourite("early-fav").catch(() => {});
  check("H7 a favourites write drops the favourites slot first (taken, cleared); the early list was the state (an un-star)", [HOST[SL.favourites.taken], HOST[SL.favourites.answer], asked.filter((u) => u.startsWith("DELETE ") || u.startsWith("PUT "))], [true, undefined, ["DELETE /api/models/favourites?model=early-fav"]]);
  // a bad early favourites answer (an error object) is not the list: ONE favourites GET, and its list is the state (a
  // star then un-stars the GET's model — never "Favourites aren't available")
  HOST[SL.favourites.answer] = Promise.resolve({ error: "Unauthorized" });
  HOST[SL.favourites.at] = Date.now();
  HOST[SL.favourites.taken] = undefined;
  const before = asked.length;
  await FV.loadFavourites(true);
  const gets = asked.slice(before).filter((u) => u === "/api/models/favourites").length;
  HOST[SL.favourites.taken] = true;
  await FV.toggleFavourite("from-get").catch(() => {});
  check("H9 a bad early favourites answer → one favourites GET, whose list is the state (not available: false)", [gets, asked.slice(before).filter((u) => u.startsWith("DELETE ") || u.startsWith("PUT "))], [1, ["DELETE /api/models/favourites?model=from-get"]]);
  g.fetch = realFetch;
}
{
  const src = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
  const layout = src("src/app/layout.tsx");
  const menu = src("src/components/shell/AccountMenu.tsx");
  const client = src("src/lib/workflows/client.ts");
  const fav = src("src/components/playground/useFavourites.ts");
  const catalog = src("src/components/playground/Catalog.tsx");
  const data = src("src/components/playground/usePlaygroundData.ts");
  check("H8 wiring: the layout's async module, sign-out drops all, preset writes drop the library, a star drops the favourites", [
    /<script type="module" async dangerouslySetInnerHTML=\{\{ __html: PLAYGROUND_EARLY_BOOT \}\} \/>/.test(layout),
    /async function signOut\(\)[\s\S]*?dropPlaygroundEarly\(\);[\s\S]*?router\.push/.test(menu),
    (client.match(/invalidate\("wf:library"\); dropPlaygroundEarly\(\["library"\]\);/g) ?? []).length,
    /export async function toggleFavourite\(id: string\): Promise<void> \{\s*dropPlaygroundEarly\(\["favourites"\]\);/.test(fav),
    /const FAV_URL = MODEL_FAVOURITES_URL;/.test(fav),
  ], [true, true, 2, true, true]);
  check("H9 the page: one grid read (no second list read), the curated order from it", [
    /const \{ all, curatedIds \} = useCatalogLists\(\);/.test(catalog), /curatedOrder: curatedIds \?\? undefined/.test(catalog),
    /useCached<CatalogLists>\(GRID_KEY, \(\) => readGrid\(\)\)/.test(data), /useCached\(listKey\(false\)/.test(data),
  ], [true, true, true, false]);
  check("H10 the library's address is getLibrary's (no nodes)", [PE.PLAYGROUND_LIBRARY_URL, /opts\.nodes \? call\(`\/api\/workflows\?nodes=1`\) : libraryRead\(\)/.test(client)], ["/api/workflows", true]);
}

AR.setSessionDeps(null);
console.log(`playground-grid golden: ${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);
