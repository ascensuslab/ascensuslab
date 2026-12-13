// HK1 (2026-12-13; his yes 05:56Z): History's and Trending's lists kept when the page is left (lib/keptList.ts,
// components/history/historyKept.ts, components/trending/trendingKept.ts) — painted at once on the next visit in this tab
// for the same keeper and query key, under 10 min, taken once, cleared on sign-out, replaced by the fresh read (never a
// merge), taken down when that read fails or is not in within 10 s. `npm run kept-lists:golden`.
//   (a) the store: keep / take once / keeper / key / age / shape / storage / epoch (sign-out)
//   (b) History's kept form: shape, the state round trip, the key
//   (c) Trending's kept form: shape, the held view → kept (gone ids out, the drawn prefix, 60 tiles), the key's cap
//   (d) useTrendingView by BEHAVIOUR under a real React 19 client render: kept on leaving, painted on coming back while
//       the fresh read runs, replaced by it; a fresh answer in hand first → never painted; another keeper or key → not;
//       a failed read → taken down; sign-out before leaving → nothing kept; a kept paint left unread → not kept again
//   (e) the wiring (useHistoryRuns, useTrendingView, AccountMenu)
import "./fixtures/css-stub.mts";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = (p: string) => readFileSync(join(ROOT, p), "utf8");
let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) pass++;
  else {
    fail++;
    console.log(`FAIL  ${name}\n  got  ${g?.slice(0, 700)}\n  want ${w?.slice(0, 700)}`);
  }
}
const L = await import("@/lib/keptList").catch(() => null);
const HK = await import("@/components/history/historyKept").catch(() => null);
const TK = await import("@/components/trending/trendingKept").catch(() => null);
if (!L || !HK || !TK) {
  check("lib/keptList.ts, history/historyKept.ts and trending/trendingKept.ts exist", [!!L, !!HK, !!TK], [true, true, true]);
  console.log(`kept-lists golden: ${pass}/${pass + fail}`);
  process.exit(1);
}

/** a sessionStorage stand-in */
const storeOf = (failing = false) => {
  const m = new Map<string, string>();
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (failing) throw new Error("QuotaExceededError");
      m.set(k, String(v));
    },
    removeItem: (k: string) => void m.delete(k),
  };
};
const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const NOW = 1_800_000_000_000;

// ── (a) the store ──
{
  type T = { n: number };
  const isT = (v: unknown): v is T => !!v && typeof v === "object" && typeof (v as T).n === "number";
  const K = L.keptList<T>("t-kept:v1", isT);
  const s = storeOf();
  check("(a) keep: a keeper, a key, the shape → kept (memory + storage)", [K.keep(A, "q1", { n: 1 }, { at: NOW, store: s }), JSON.parse(s.m.get("t-kept:v1") ?? "null")], [true, { who: A, key: "q1", at: NOW, answer: { n: 1 } }]);
  check("(a) take: the same keeper and key → it, ONCE (memory and storage cleared)", [K.take(A, "q1", { now: NOW + 1, store: s }), s.m.has("t-kept:v1"), K.take(A, "q1", { now: NOW + 2, store: s })], [{ n: 1 }, false, null]);
  K.keep(A, "q1", { n: 2 }, { at: NOW, store: s });
  check("(a) take: another key → null, and dropped", [K.take(A, "q2", { now: NOW, store: s }), s.m.has("t-kept:v1"), K.take(A, "q1", { now: NOW, store: s })], [null, false, null]);
  K.keep(A, "q1", { n: 3 }, { at: NOW, store: s });
  check("(a) take: another keeper (the person in the account) → null, and dropped", [K.take(`${A}~${B}`, "q1", { now: NOW, store: s }), K.take(A, "q1", { now: NOW, store: s })], [null, null]);
  K.keep(A, "q1", { n: 4 }, { at: NOW, store: s });
  check("(a) take as \"me\" / \"\" (outside the shell) → null, nothing dropped (the real keeper takes it)", [K.take("me", "q1", { now: NOW, store: s }), K.take("", "q1", { now: NOW, store: s }), K.take(A, "q1", { now: NOW, store: s })], [null, null, { n: 4 }]);
  check("(a) keep: never for \"me\" / \"\", never without a key, never a wrong shape", [K.keep("me", "q1", { n: 1 }, { store: s }), K.keep("", "q1", { n: 1 }, { store: s }), K.keep(A, "", { n: 1 }, { store: s }), K.keep(A, "q1", { x: 1 } as unknown as T, { store: s }), s.m.size], [false, false, false, false, 0]);
  K.keep(A, "q1", { n: 5 }, { at: NOW, store: s });
  check("(a) age: at 10 min it is given", K.take(A, "q1", { now: NOW + L.KEPT_LIST_MAX_MS, store: s }), { n: 5 });
  K.keep(A, "q1", { n: 6 }, { at: NOW, store: s });
  check("(a) age: older → null and dropped", [K.take(A, "q1", { now: NOW + L.KEPT_LIST_MAX_MS + 1, store: s }), s.m.size], [null, 0]);
  K.keep(A, "q1", { n: 7 }, { at: NOW + 5000, store: s });
  check("(a) age: from the future → null", K.take(A, "q1", { now: NOW, store: s }), null);
  check("(a) the caps: 10 min kept, 10 s for the fresh answer", [L.KEPT_LIST_MAX_MS, L.KEPT_FRESH_WAIT_MS], [600_000, 10_000]);
  // a document load: memory is empty, the storage has it
  K.keep(A, "q1", { n: 8 }, { at: NOW, store: s });
  K.reset();
  check("(a) a document load (memory empty): taken from the tab's storage", K.take(A, "q1", { now: NOW, store: s }), { n: 8 });
  s.m.set("t-kept:v1", "{not json");
  check("(a) unreadable storage → null, cleared", [K.take(A, "q1", { now: NOW, store: s }), s.m.size], [null, 0]);
  s.m.set("t-kept:v1", JSON.stringify({ who: A, key: "q1", at: NOW, answer: { x: 1 } }));
  check("(a) a stored answer of the wrong shape → null", K.take(A, "q1", { now: NOW, store: s }), null);
  const full = storeOf(true);
  check("(a) a full storage: kept in memory only, still taken once", [K.keep(A, "q1", { n: 9 }, { at: NOW, store: full }), K.take(A, "q1", { now: NOW, store: full }), K.take(A, "q1", { now: NOW, store: full })], [true, { n: 9 }, null]);
  // sign-out
  K.reset();
  const e0 = K.epoch();
  K.keep(A, "q1", { n: 10 }, { at: NOW, store: s });
  K.clear(s);
  check("(a) clear (sign-out): memory and storage emptied, the epoch moves", [K.take(A, "q1", { now: NOW, store: s }), s.m.size, K.epoch() === e0 + 1], [null, 0, true]);
  check("(a) keep after a clear with the mount's epoch → nothing kept (the sign-out's own navigation)", [K.keep(A, "q1", { n: 11 }, { since: e0, at: NOW, store: s }), s.m.size], [false, 0]);
  check("(a) keep with the current epoch → kept", K.keep(A, "q1", { n: 12 }, { since: K.epoch(), at: NOW, store: s }), true);
  check("(a) no window (the server): the default storage is none, no throw", [L.tabStore(), (() => { try { K.take(A, "q1"); return "ok"; } catch { return "threw"; } })()], [null, "ok"]);
}

// ── (b) History's kept form ──
const histPage = () => ({
  wf: { runs: [{ id: "r1" }], kids: [], gens: [{ id: "g1", run_id: "r1" }], more: true },
  bar: { rows: [{ id: "b1" }], more: false },
  batches: { list: [{ id: "x1" }], more: false },
});
{
  const raw = {
    ...histPage(),
    chars: { byId: new Map([["c1", { name: "Aria", avatar: "https://storage.ascensuslab.com/a.png" }]]), byName: new Map([["aria", { id: "c1", name: "Aria", avatar: null }]]) },
    trashed: new Set(["g9"]),
  } as unknown as import("@/components/history/historyKept").HistoryRaw;
  const aggs = { x1: { done: 1, failed: 0, running: 0, thumbs: [], atlasUsd: 0, analysisUsd: 0 } } as unknown as Record<string, import("@/components/history/batchAggs").Agg>;
  const kept = HK.keptOfRaw(raw, aggs);
  const json = JSON.parse(JSON.stringify(kept));
  check("(b) the kept form is plain JSON of the right shape (through storage too)", [HK.isKeptHistory(kept), HK.isKeptHistory(json)], [true, true]);
  const back = HK.rawOfKept(json);
  check("(b) round trip: the hook's state again (Maps, the Trash Set, the read as it was)", [
    back.wf, back.bar, back.batches, [...back.chars.byId], [...back.chars.byName], [...back.trashed], "trashed" in (back as unknown as Record<string, unknown>) && !("page" in (back as unknown as Record<string, unknown>)),
  ], [raw.wf, raw.bar, raw.batches, [...raw.chars.byId], [...raw.chars.byName], ["g9"], true]);
  check("(b) the figures kept by batch id", json.aggs, aggs);
  for (const [label, v] of [
    ["no page", { chars: json.chars, aggs: {} }],
    ["no Trash ids", { ...json, page: histPage() }],
    ["a page of another shape", { ...json, page: { ...json.page, wf: { runs: "x" } } }],
    ["characters not pairs", { ...json, chars: { byId: [["c1"]], byName: [] } }],
    ["a character without a name", { ...json, chars: { byId: [["c1", { avatar: null }]], byName: [] } }],
    ["a by-name entry without its id", { ...json, chars: { byId: [], byName: [["aria", { name: "Aria", avatar: null }]] } }],
    ["figures not objects", { ...json, aggs: { x1: 3 } }],
    ["an array", [json]],
  ] as const)
    check(`(b) shape: ${label} → no`, HK.isKeptHistory(v), false);
  const { historyReadUrl } = await import("@/lib/early/historyEarly");
  check("(b) the key is the page's first read (scale 1, the Trash ids) — the boot's", [HK.HISTORY_KEPT_READ, historyReadUrl(1, true)], ["/api/history/read?k=1&trash=1", "/api/history/read?k=1&trash=1"]);
  check("(b) its storage key", [HK.HISTORY_KEPT_KEY, HK.historyKept.storageKey], ["history-kept:v1", "history-kept:v1"]);
}

// ── (c) Trending's kept form ──
const SUM = { total: 9, shown: 5, todo: 1, tracked: 2, recreated: 0, countries: [], tags: [] };
const tile = (id: string) => ({ id, url: `https://x/${id}`, kind: "reel" });
{
  const byId = new Map(["a", "b", "c", "e"].map((id) => [id, tile(id)]));
  const h = { ids: ["a", "b", "gone", "c", "d", "e"], byId, skipped: new Set(["gone"]), summary: SUM, character: null, asOf: "2026-12-13T00:00:00Z", sorted: null, source: "agency", at: NOW } as unknown as import("@/components/trending/trendingKept").HeldView;
  const k = TK.keptOfHeld(h);
  check("(c) held → kept: the gone ids out, the drawn prefix only (it stops at the first tile not read), the fields", [k.ids, k.items.map((i) => i.id), k.summary, k.asOf, k.source, k.at], [["a", "b", "c", "d", "e"], ["a", "b", "c"], SUM, "2026-12-13T00:00:00Z", "agency", NOW]);
  const many = Array.from({ length: 150 }, (_, i) => `t${i}`);
  const k2 = TK.keptOfHeld({ ...h, ids: many, byId: new Map(many.map((id) => [id, tile(id)])), skipped: new Set() } as unknown as import("@/components/trending/trendingKept").HeldView);
  check("(c) at most the view's first page of tiles (60), every id kept", [k2.items.length, k2.ids.length, TK.TRENDING_KEPT_ITEMS], [60, 150, 60]);
  check("(c) the cap is lib/trending/view.ts VIEW_FIRST_PAGE", /export const VIEW_FIRST_PAGE = 60;/.test(src("src/lib/trending/view.ts")), true);
  const json = JSON.parse(JSON.stringify(k));
  check("(c) the kept form is of its shape (through storage too)", [TK.isKeptView(k), TK.isKeptView(json)], [true, true]);
  for (const [label, v] of [
    ["no summary", { ...json, summary: null }],
    ["ids not strings", { ...json, ids: [1] }],
    ["a tile without an id", { ...json, items: [{ url: "x" }] }],
    ["no time", { ...json, at: undefined }],
    ["no source", { ...json, source: 3 }],
    ["asOf a number", { ...json, asOf: 5 }],
  ] as const)
    check(`(c) shape: ${label} → no`, TK.isKeptView(v), false);
  check("(c) its storage key", [TK.TRENDING_KEPT_KEY, TK.trendingKept.storageKey], ["trending-kept:v1", "trending-kept:v1"]);
}

// ── (d) useTrendingView by behaviour ──
const g = globalThis as Record<string, unknown>;
g.IS_REACT_ACT_ENVIRONMENT = true;
const noop = () => {};
const doc = { nodeType: 9, activeElement: null, body: null, visibilityState: "visible", addEventListener: noop, removeEventListener: noop };
g.window ??= globalThis;
g.document ??= doc;
g.HTMLIFrameElement ??= class {};
const tab = storeOf();
g.sessionStorage = tab;
const container = () => ({ nodeType: 1, tagName: "DIV", nodeName: "DIV", namespaceURI: "http://www.w3.org/1999/xhtml", ownerDocument: doc, addEventListener: noop, removeEventListener: noop });
type Asked = { url: string; answer: (body: unknown, ok?: boolean) => void };
const asked: Asked[] = [];
/** an answer already in hand (a document load's boot read): the next read resolves at once */
let instant: unknown = null;
g.fetch = (url: string) => {
  if (instant) {
    const body = instant;
    instant = null;
    return Promise.resolve({ ok: true, status: 200, json: async () => body });
  }
  return new Promise((resolve) => {
    asked.push({ url: String(url), answer: (body, ok = true) => resolve({ ok, status: ok ? 200 : 500, json: async () => body }) });
  });
};
const viewOf = (ids: string[], first = ids.length) => ({ ids, truncated: false, items: ids.slice(0, first).map(tile), summary: { ...SUM, shown: ids.length }, asOf: "2026-12-13T01:00:00Z", source: "agency", sorted: null, character: null });
{
  const { act, createElement: h } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { useTrendingView } = await import("@/components/trending/useTrendingView");
  const { TeamProvider } = await import("@/lib/useTeam");
  const { soloSeed } = await import("@/lib/team");
  type View = ReturnType<typeof useTrendingView>;
  let seen: View | null = null;
  let trail: (string | null)[] = [];
  function Probe({ qs }: { qs: string }) {
    const v = useTrendingView(qs, true, { live: false });
    seen = v;
    const k = v.items ? v.items.map((i) => i.id).join(",") : null;
    if (trail[trail.length - 1] !== k) trail.push(k);
    return null;
  }
  const mount = async (qs: string, who = A) => {
    const root = createRoot(container() as unknown as Element);
    trail = [];
    await act(async () => {
      root.render(h(TeamProvider, { team: soloSeed(who, "Me"), children: h(Probe, { qs }) }));
    });
    return root;
  };
  const tick = (ms = 5) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
  const answer = async (body: unknown, ok = true) => {
    const a = asked.shift();
    if (!a) throw new Error("no read asked");
    await act(async () => a.answer(body, ok));
    await tick();
    return a.url;
  };
  const leave = (root: ReturnType<typeof createRoot>) => act(async () => root.unmount());
  const keptNow = () => (tab.m.has("trending-kept:v1") ? JSON.parse(tab.m.get("trending-kept:v1")!) : null);
  TK.trendingKept.reset();

  // 1. a first visit: nothing kept, the read answers, leaving keeps it
  let r = await mount("kind=reels");
  await tick();
  const url1 = await answer(viewOf(["a", "b", "c"]));
  check("(d1) a first visit: one view read, the tiles are its answer", [url1, seen!.items?.map((i) => i.id)], ["/api/trending/view?kind=reels", ["a", "b", "c"]]);
  await leave(r);
  const k1 = keptNow();
  check("(d1) leaving keeps the held view for this keeper and key", [k1?.who, k1?.key, k1?.answer?.ids], [A, "kind=reels", ["a", "b", "c"]]);

  // 2. coming back: the kept tiles at once (reloading), the fresh read made and it replaces them
  r = await mount("kind=reels");
  await tick();
  check("(d2) coming back: the kept tiles paint before the read answers; the read is made; the kept one is taken (storage empty)", [seen!.items?.map((i) => i.id), seen!.reloading, asked.length, asked[0]?.url, tab.m.has("trending-kept:v1")], [["a", "b", "c"], true, 1, "/api/trending/view?kind=reels", false]);
  await answer(viewOf(["d", "a"]));
  check("(d2) the fresh view replaces the kept one (no merge), the page is not reloading", [seen!.items?.map((i) => i.id), seen!.reloading, seen!.total, trail], [["d", "a"], false, 2, [null, "a,b,c", "d,a"]]);
  await leave(r);
  check("(d2) leaving after the fresh answer keeps the fresh view for the next visit", keptNow()?.answer?.ids, ["d", "a"]);

  // 3. a fresh answer already in hand (the read answers before the paint's task): the kept view never paints
  instant = viewOf(["z"]);
  r = await mount("kind=reels");
  await tick();
  check("(d3) a fresh answer in hand first: the kept view never shows (and it was taken)", [seen!.items?.map((i) => i.id), trail, asked.length, tab.m.has("trending-kept:v1")], [["z"], [null, "z"], 0, false]);
  await leave(r);

  // 4. another keeper / another key: nothing painted, the kept one dropped
  r = await mount("kind=reels", B);
  await tick();
  check("(d4) another keeper: nothing painted while the read runs, the kept one dropped", [seen!.items, tab.m.has("trending-kept:v1")], [null, false]);
  await answer(viewOf(["b1"]));
  await leave(r);
  r = await mount("kind=carousels", B);
  await tick();
  check("(d4) another key: nothing painted", seen!.items, null);
  await answer(viewOf(["c1"]));
  await leave(r);

  // 5. a failed fresh read: the kept view is taken down and the page says why
  r = await mount("kind=carousels", B);
  await tick();
  check("(d5) the kept view paints", seen!.items?.map((i) => i.id), ["c1"]);
  await answer({ error: "The feed is down" }, false);
  check("(d5) its read fails → the kept view is taken down, the error is said", [seen!.items, seen!.error], [null, "The feed is down"]);
  await leave(r);
  check("(d5) a page whose only view was kept-and-failed keeps nothing", tab.m.has("trending-kept:v1"), false);

  // 6. sign-out before leaving: nothing kept
  r = await mount("kind=reels");
  await tick();
  await answer(viewOf(["s1"]));
  TK.clearTrendingKept();
  await leave(r);
  check("(d6) sign-out, then the page is left: nothing kept", tab.m.has("trending-kept:v1"), false);

  // 7. a kept paint left before its read answers: not kept again (it is nobody's fresh read)
  r = await mount("kind=reels");
  await tick();
  await answer(viewOf(["p1"]));
  await leave(r);
  r = await mount("kind=reels");
  await tick();
  check("(d7) painted", seen!.items?.map((i) => i.id), ["p1"]);
  await leave(r);
  check("(d7) left while only the kept view shows → nothing kept", tab.m.has("trending-kept:v1"), false);
  asked.length = 0;

  // 8. the 10 s wait: a kept paint whose read is not in after it is taken down
  r = await mount("kind=reels");
  await tick();
  await answer(viewOf(["w1"]));
  await leave(r);
  r = await mount("kind=reels");
  await tick();
  check("(d8) painted, the read runs", [seen!.items?.map((i) => i.id), asked.length], [["w1"], 1]);
  await tick(L.KEPT_FRESH_WAIT_MS + 100);
  check("(d8) no answer in 10 s → the kept view is taken down and the page says so", [seen!.items, seen!.error], [null, "The feed did not answer in 10 s."]);
  await answer(viewOf(["late"]));
  check("(d8) the late answer then shows (a fresh read)", seen!.items?.map((i) => i.id), ["late"]);
  await leave(r);
  asked.length = 0;
}

// ── (e) the wiring ──
{
  const hr = src("src/components/history/useHistoryRuns.ts");
  check("(e) History: a kept list on screen is no read — the pass reads everything as a first one (the boot's read included)", /const prev = painted\.current \? null : rawRef\.current;/.test(hr), true);
  check("(e) History: taken once for a real keeper; painted one task later only when no pass has answered; the 10 s wait; the full read starts then", [
    /if \(tookKept\.current \|\| !keeperOk\(who\)\) return;\s*tookKept\.current = true;\s*const kept = historyKept\.take\(who, HISTORY_KEPT_READ\);/.test(hr),
    /setTimeout\(\(\) => \{\s*if \(!alive\.current \|\| rawRef\.current\) return;\s*painted\.current = true;/.test(hr),
    /lateTimer\.current = setTimeout\(\(\) => \{\s*if \(!painted\.current \|\| !alive\.current\) return;\s*unpaint\(\);/.test(hr),
    /if \(!earlyFirst\.current && !reading\(\)\) \{\s*earlyFirst\.current = true;\s*void load\(\);/.test(hr),
  ], [true, true, true, true]);
  check("(e) History: the fresh answer replaces it (painted off after keep); a failed pass takes it down", [
    /keep\(\{ wf, bar, batches, chars, trashed: got\.trashed \}\);\s*keptScale\.current = k;\s*passAt\.current = Date\.now\(\);\s*\/\/[^\n]*\n\s*painted\.current = false;/.test(hr),
    /if \(!alive\.current\) return;\s*unpaint\(\);[^\n]*\n\s*setError\(/.test(hr),
    /rawRef\.current = null;\s*setRaw\(null\);\s*setAggs\(\{\}\);/.test(hr),
  ], [true, true, true]);
  check("(e) History: leaving keeps at page scale 1, a read's answer (not a kept paint), the keeper of this render, since the mount's epoch, at the last pass's time", /const since = historyKept\.epoch\(\);\s*return \(\) => \{\s*if \(whoNow\.current !== who\) return;\s*const r = rawRef\.current;\s*if \(!r \|\| painted\.current \|\| keptScale\.current !== 1 \|\| !passAt\.current\) return;\s*historyKept\.keep\(who, HISTORY_KEPT_READ, keptOfRaw\(r, aggsRef\.current\), \{ since, at: passAt\.current \}\);/.test(hr), true);
  const tv = src("src/components/trending/useTrendingView.ts");
  check("(e) Trending: the first reload takes it for a real keeper; the paint waits a task and stands down for an answer in hand", [
    /const kept = firstReload\.current && keeperOk\(whoRef\.current\) \? \(\(firstReload\.current = false\), trendingKept\.take\(whoRef\.current, k\)\) : null;/.test(tv),
    /if \(answered \|\| asked\.current !== k \|\| ctl\.signal\.aborted\) return;\s*painted\.current = k;/.test(tv),
  ], [true, true]);
  check("(e) Trending: leaving keeps the held view (not a kept paint), the keeper of this render, since the mount's epoch", /const since = trendingKept\.epoch\(\);\s*return \(\) => \{\s*if \(whoRef\.current !== who\) return;\s*const h = heldRef\.current;\s*if \(!h \|\| painted\.current === h\.key\) return;\s*trendingKept\.keep\(who, h\.key, keptOfHeld\(h\), \{ since \}\);/.test(tv), true);
  const menu = src("src/components/shell/AccountMenu.tsx");
  const so = menu.slice(menu.indexOf("async function signOut()"), menu.indexOf('router.push("/login")', menu.indexOf("async function signOut()")));
  check("(e) sign-out clears both kept lists, after the Supabase sign-out", [/await createClient\(\)\.auth\.signOut\(\);/.test(so), /\n\s*clearHistoryKept\(\);/.test(so), /\n\s*clearTrendingKept\(\);/.test(so)], [true, true, true]);
}

console.log(`kept-lists golden: ${pass}/${pass + fail}`);
if (fail) process.exit(1);
