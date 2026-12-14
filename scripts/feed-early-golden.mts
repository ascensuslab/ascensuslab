// F2 (2026-12-13, the audit's GO with (a) + the gap check (ii)): All generations' first screen starts with the document —
// lib/early/feedEarly.ts (the boot, the take, the drops), taken by useJobsFeed's FIRST mount pass
// (components/feed/feedFirstPass.ts).
//   (a) the boot, run as the browser would (a fake window / location / fetch, strict as a module): on /feed with an EMPTY
//       query only — GET /api/feed/first and (F2b) the Saved tree, nothing else (not the character list: the audit,
//       13:24Z); every other path or query starts nothing; no other boot starts anything on /feed; never throws or
//       rejects; each read's own mark; F2b: SAVED_TREE_EARLY_START one statement in both boots, the /saved boot byte for
//       byte as before
//   (b) the take: once, the exact key, 10 s, the keys cleared; the Trash rule; a drop after the take; takeFeedFirst
//   (c) the shape: the route's own answer (readFeedFirst on the fake world, through JSON) and the broken ones
//   (d) the Feed's data layer BY BEHAVIOUR (FeedNext's hooks — useFeedJobs, useFeedRuns, useSavedMarks — under a real
//       React 19 client render; the browser client and the rows channel are the fake world's): per cold load exactly ONE
//       /api/feed/first GET, NO newest-100 read in the browser, one newer read and one gap check after the subscribe, no
//       runs read, the marks' own read still made, ONE /api/characters GET — the page's own, none early; the rows, their runs' names and the Saved
//       marks in the SAME render; the gap (a row made after the document's read shows; one moved to Trash, archived or
//       cleared leaves; one in flight stays as read until the active poll); the marks' own read replaces the first paint;
//       a failed / unusable take → the page's own reads, the same page as with the take; StrictMode; no boot; a write
//       between the take and the answer; a later pass; the sweep
//   (e) the wiring (the layout, the drops at sign-out and at every Feed write, the one URL, the imports)
//   (f) the runs replay: noteRunsRead(answer.runs) leaves useFeedRuns' store exactly as its own read on the same world
//   (d10) F2b, the Saved tree BY BEHAVIOUR: ONE folders GET per cold /feed load, the boot's, taken by the first tree read
//       (useSavedTree's mount → refreshSavedTree, or freshSavedTree → readTree → takeSavedTreeEarly); the Saved tags
//       (the folders' paths) in the first render with rows; a later read (a fresh look after FRESH_MS, a reload, a save)
//       is the page's own; a Saved write or sign-out before the take → the boot's answer never used; /feed?character=…
//       → no boot GET; the tree's mark set → the page's own read, the tags after it
//                                                                       npm run feed-early:golden   (exit 0 = N/N OK)
import "./fixtures/css-stub.mts";
import * as nodeModule from "node:module";
import { readFileSync } from "node:fs";
import vm from "node:vm";

// the browser client and the rows channel → the fake world's (module.registerHooks, Node ≥ 22.15; typed here)
type Resolved = { url: string } & Record<string, unknown>;
type ResolveHook = (specifier: string, context: unknown, next: (specifier: string, context: unknown) => Resolved) => Resolved;
const registerHooks = (nodeModule as unknown as { registerHooks?: (hooks: { resolve: ResolveHook }) => void }).registerHooks;
if (!registerHooks) throw new Error("feed-early golden: node:module registerHooks is missing — run it on Node ≥ 22.15");
const FAKES: Record<string, string> = {
  "/src/lib/supabase/client.ts": new URL("./fixtures/feed-early/supabase-client.ts", import.meta.url).href,
  "/src/lib/useUserRowsChannel.ts": new URL("./fixtures/feed-early/rows-channel.ts", import.meta.url).href,
};
registerHooks({
  resolve(specifier, context, next) {
    const r = next(specifier, context);
    const fake = Object.entries(FAKES).find(([live]) => r.url.endsWith(live));
    return fake ? { ...r, url: fake[1] } : r;
  },
});

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}\n  got  ${g?.slice(0, 900)}\n  want ${w?.slice(0, 900)}`);
  }
}
const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

type Mod = typeof import("@/lib/early/feedEarly");
const E = (await import("@/lib/early/feedEarly").catch(() => null)) as Mod | null;
if (!E) {
  check("feedEarly.ts exists (the boot, the take, the drops, the shape)", false, true);
  console.log(`feed-early golden: ${pass}/${pass + fail} OK`);
  process.exit(1);
}
const K = E.FEED_EARLY_KEYS;
const CE = await import("@/lib/early/charactersEarly");
const CK = CE.CHARACTERS_EARLY_KEYS;
const SE = await import("@/lib/early/savedEarly");
const SK = SE.SAVED_EARLY_KEYS;
const TREE_URL = SE.SAVED_FOLDERS_URL;
const { fakeDb } = await import("./feed-first-fake");
type World = import("./feed-first-fake").World;
type GenFixture = import("./feed-first-fake").GenFixture;
const { readFeedFirst, FEED_FIRST_URL } = await import("@/lib/feedFirst");
type FeedFirstClient = import("@/lib/feedFirst").FeedFirstClient;
type FeedFirstAnswer = import("@/lib/feedFirst").FeedFirstAnswer;

// ── the world: one account, its rows (uuids: the marks read takes uuids only), runs and saves ──
const ACCT = "561c2781-1ac1-4914-8501-82ccb4669f37";
const OTHER = "99999999-9999-4999-8999-999999999999";
const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const R = (n: number) => `aaaaaaaa-0000-4000-8000-${String(n).padStart(12, "0")}`;
const F = (n: number) => `ffffffff-0000-4000-8000-${String(n).padStart(12, "0")}`;
const at = (s: number) => new Date(Date.UTC(2026, 11, 13, 10, 0, 0) + s * 1000).toISOString();
const stamp = (run: string) => ({ workflow: { runId: run, stepId: "s1", key: "k1" } });
const gen = (n: number, s: number, extra: Partial<GenFixture> = {}): GenFixture => {
  const params = extra.params ?? null;
  return { id: u(n), status: "completed", prompt: `p${n}`, mode: null, model: "m", params, params_lite: params, image_urls: [`https://storage.ascensuslab.com/o/${n}.png`], error: null, created_at: at(s), completed_at: at(s + 1), character_id: null, archived_at: null, dismissed_at: null, trashed_at: null, user_id: ACCT, ...extra };
};
function world(): World {
  return {
    account: ACCT,
    generations: [
      gen(1, 50, { params: stamp(R(1)) }), // a batch child (its batch R(9) embedded)
      gen(2, 40, { params: stamp(R(2)) }), // a Clean outfit run, done, kept = 1 (the Kept tag)
      gen(3, 30, { status: "processing", completed_at: null, image_urls: null, params: stamp(R(3)) }), // in flight
      gen(4, 20), // → moved to Trash in the gap
      gen(5, 10), // → archived in the gap
      gen(6, 0), // → cleared (dismissed) in the gap
      gen(7, -10), // saved in folder 1 (→ moved to folder 2 in the gap)
      gen(8, -20), // saved nowhere (→ saved in folder 3 in the gap)
      gen(9, -30, { params: stamp(R(4)) }), // a run whose batch this account cannot see
      gen(10, -40, { status: "failed" }), // never on the Feed
      gen(11, -50, { user_id: OTHER }), // another account's
      gen(14, -60, { params: stamp(R(5)) }), // a run whose batch has a batch of its own (two levels: the third is never asked)
    ],
    runs: [
      { id: R(1), parent_run_id: R(9), workflow_id: "w1", workflow_slug: "w-one", name: "Batch child", started_by: ACCT, created_at: at(49), status: "done", kept: null, user_id: ACCT },
      { id: R(9), parent_run_id: null, workflow_id: "w9", workflow_slug: "w-batch", name: "The batch", started_by: ACCT, created_at: at(48), status: "done", kept: null, user_id: ACCT },
      { id: R(2), parent_run_id: null, workflow_id: "wc", workflow_slug: "clean-outfit", name: "Clean outfit", started_by: ACCT, created_at: at(39), status: "done", kept: 1, user_id: ACCT },
      { id: R(3), parent_run_id: null, workflow_id: "w3", workflow_slug: "w-three", name: "Running", started_by: ACCT, created_at: at(29), status: "running", kept: null, user_id: ACCT },
      { id: R(4), parent_run_id: R(8), workflow_id: "w4", workflow_slug: "w-four", name: "Child of a hidden batch", started_by: ACCT, created_at: at(-31), status: "done", kept: null, user_id: ACCT },
      { id: R(8), parent_run_id: null, workflow_id: "w8", workflow_slug: "w-hidden", name: "Not ours", started_by: OTHER, created_at: at(-32), status: "done", kept: null, user_id: OTHER },
      { id: R(5), parent_run_id: R(6), workflow_id: "w5", workflow_slug: "w-five", name: "Grandchild", started_by: ACCT, created_at: at(-61), status: "done", kept: null, user_id: ACCT },
      { id: R(6), parent_run_id: R(7), workflow_id: "w6", workflow_slug: "w-six", name: "Middle batch", started_by: ACCT, created_at: at(-62), status: "done", kept: null, user_id: ACCT },
      { id: R(7), parent_run_id: null, workflow_id: "w7", workflow_slug: "w-seven", name: "Top batch", started_by: ACCT, created_at: at(-63), status: "done", kept: null, user_id: ACCT },
    ],
    saved: [
      { generation_id: u(7), folder_id: F(1), user_id: ACCT },
      { generation_id: u(1), folder_id: F(1), user_id: ACCT },
      { generation_id: u(1), folder_id: F(2), user_id: ACCT },
    ],
  };
}
/** the gap: what changes between the document's read and the channel's join */
function gap(w: World): void {
  const g = (n: number) => w.generations.find((x) => x.id === u(n))!;
  w.generations.push(gen(12, 60)); // made after the document's read
  g(3).status = "completed"; // the in-flight row finished
  g(3).image_urls = ["https://storage.ascensuslab.com/o/3.png"];
  g(3).completed_at = at(61);
  g(4).trashed_at = at(62);
  g(5).archived_at = at(62);
  g(6).dismissed_at = at(62);
  w.saved = w.saved.filter((s) => s.generation_id !== u(7) && s.generation_id !== u(1)); // row 1 unsaved in the gap
  w.saved.push({ generation_id: u(7), folder_id: F(2), user_id: ACCT }, { generation_id: u(8), folder_id: F(3), user_id: ACCT });
}
/** the route's answer for `w` at this moment, as the browser gets it (JSON) */
const answerOf = async (w: World, trash = true): Promise<FeedFirstAnswer> => JSON.parse(JSON.stringify(await readFeedFirst(fakeDb(w).db as unknown as FeedFirstClient, async () => trash)));

// ── (a) the boot ──
type Answer = "ok" | "401" | "offline" | "badjson";
async function boot(script: string, path: string, search: string, answer: Answer = "ok", win: Record<string, unknown> = {}, withFetch = true) {
  const calls: string[] = [];
  const ctx: Record<string, unknown> = {
    window: win,
    location: { pathname: path, search },
    URLSearchParams,
    localStorage: { getItem: () => null },
    sessionStorage: { getItem: () => null },
  };
  if (withFetch)
    ctx.fetch = (url: string) => {
      calls.push(String(url));
      if (answer === "offline") return Promise.reject(new TypeError("Failed to fetch"));
      return Promise.resolve({ ok: answer !== "401", status: answer === "401" ? 401 : 200, json: async () => (answer === "badjson" ? Promise.reject(new SyntaxError("bad")) : { ok: 1 }) });
    };
  let threw = false;
  try {
    vm.runInNewContext(`"use strict";${script}`, ctx);
  } catch {
    threw = true;
  }
  return { calls, threw, win };
}
{
  const r = await boot(E.FEED_EARLY_BOOT, "/feed", "");
  check("(a) /feed, no query: the first screen's GET and (F2b) the Saved tree's, nothing else (0 early /api/characters reads, not Saved's list), their start times, the first screen's key", [
    r.calls, typeof r.win[K.at] === "number", r.win[K.key], typeof r.win[SK.treeAt] === "number", r.win[CK.at], r.win[CK.answer], r.win[SK.list], r.win[SK.listAt], r.threw,
  ], [[FEED_FIRST_URL, TREE_URL], true, FEED_FIRST_URL, true, undefined, undefined, undefined, undefined, false]);
  check("(a) the promises answer the JSON", [await r.win[K.answer], await r.win[SK.tree]], [{ ok: 1 }, { ok: 1 }]);
  for (const [path, search] of [["/feed", "?character=c1"], ["/feed", "?x=1"], ["/feed", "?"], ["/feed/", ""], ["/feeds", ""], ["/", ""], ["/trending", ""], ["/saved", ""], ["/history", ""]] as const) {
    const o = await boot(E.FEED_EARLY_BOOT, path, search);
    check(`(a) ${path}${search}: the boot starts nothing (no first screen, no tree)`, [o.calls, o.win[K.answer], o.win[SK.tree], o.win[SK.treeAt], o.win[CK.answer]], [[], undefined, undefined, undefined, undefined]);
  }
  const taken = await boot(E.FEED_EARLY_BOOT, "/feed", "", "ok", { [K.taken]: true });
  check("(a) the first screen's mark set → only the tree starts (each read has its own mark)", [taken.calls, taken.win[K.answer], taken.win[K.at], typeof taken.win[SK.treeAt]], [[TREE_URL], undefined, undefined, "number"]);
  const treeTaken = await boot(E.FEED_EARLY_BOOT, "/feed", "", "ok", { [SK.treeTaken]: true });
  check("(a) the tree's mark set (taken, a Saved write, sign-out) → only the first screen starts", [treeTaken.calls, treeTaken.win[SK.tree], treeTaken.win[SK.treeAt]], [[FEED_FIRST_URL], undefined, undefined]);
  const both = await boot(E.FEED_EARLY_BOOT, "/feed", "", "ok", { [K.taken]: true, [SK.treeTaken]: true });
  check("(a) both marks set → nothing starts", both.calls, []);
  const nofetch = await boot(E.FEED_EARLY_BOOT, "/feed", "", "ok", {}, false);
  check("(a) no fetch → nothing, no throw", [nofetch.threw, nofetch.win[K.answer], nofetch.win[SK.tree]], [false, undefined, undefined]);
  for (const a of ["401", "offline", "badjson"] as const) {
    const o = await boot(E.FEED_EARLY_BOOT, "/feed", "", a);
    check(`(a) ${a}: never throws, never rejects — null (both reads)`, [o.threw, await (o.win[K.answer] as Promise<unknown>), await (o.win[SK.tree] as Promise<unknown>)], [false, null, null]);
  }
  // F2b (the audit's (1)): one statement used by both boots; the /saved boot's text byte for byte the one before F2b
  // main's /saved boot as of SV3 (49a4b054, the Trending Hub's sorts), before F2b
  const SAVED_BOOT_BEFORE_F2B = '(function(){try{var w=window;if(location.pathname!=="/saved"||typeof fetch!=="function"||new URLSearchParams(location.search).has("folder"))return;var s=new URLSearchParams(location.search),r=["trending_now","trending","views","likes"].indexOf(s.get("sort"))>=0,u=r?(s.has("type")||s.has("character")||s.has("q")?null:"/api/saved/items?limit=60"+"&sort="+s.get("sort")+"&order=1"):"/api/saved/items?limit=60";var get=function(u){return fetch(u,{cache:"no-store",credentials:"same-origin"}).then(function(r){return r.ok?r.json():null}).catch(function(){return null})};if(u&&!w["__rsSavedEarlyTaken"]){w["__rsSavedEarlyAt"]=Date.now();w["__rsSavedEarlyKey"]=u;w["__rsSavedEarly"]=get(u)}if(!w["__rsSavedTreeEarlyTaken"]){w["__rsSavedTreeEarlyAt"]=Date.now();w["__rsSavedTreeEarly"]=get("/api/saved/folders")}}catch(e){}})()';
  check("(a) F2b: the /saved boot is byte for byte the one before F2b", SE.SAVED_EARLY_BOOT === SAVED_BOOT_BEFORE_F2B, true);
  check("(a) F2b: SAVED_TREE_EARLY_START is in both boots exactly once, after its helper (one statement, not a copy)", [
    SE.SAVED_EARLY_BOOT.split(SE.SAVED_TREE_EARLY_START).length - 1, E.FEED_EARLY_BOOT.split(SE.SAVED_TREE_EARLY_START).length - 1, E.FEED_EARLY_BOOT.split(SE.SAVED_EARLY_GET).length - 1,
    E.FEED_EARLY_BOOT.includes(SE.SAVED_EARLY_GET + SE.SAVED_TREE_EARLY_START), SE.SAVED_TREE_EARLY_START.includes(JSON.stringify(TREE_URL)),
  ], [1, 1, 1, true, true]);
  const sv = await boot(SE.SAVED_EARLY_BOOT, "/saved", "");
  check("(a) F2b: the /saved boot still starts its two reads", [sv.calls, typeof sv.win[SK.listAt], typeof sv.win[SK.treeAt]], [[SE.SAVED_EARLY_LIST_URL, TREE_URL], "number", "number"]);
  // no other boot reads on /feed (so the list is started once, here)
  const others: Array<[string, string]> = [];
  const ST = await import("@/lib/studio/studioEarly");
  const HI = await import("@/lib/early/historyEarly");
  const TR = await import("@/lib/early/trendingEarly");
  const LI = await import("@/lib/early/libraryEarly");
  const SA = SE;
  const CH = await import("@/lib/early/characterEarly");
  const PR = await import("@/lib/early/profilesEarly");
  for (const [name, script] of [["studio", ST.STUDIO_EARLY_BOOT], ["history", HI.HISTORY_EARLY_BOOT], ["trending", TR.TRENDING_EARLY_BOOT], ["library", LI.LIBRARY_EARLY_BOOT], ["saved", SA.SAVED_EARLY_BOOT], ["character", CH.CHARACTER_EARLY_BOOT], ["profiles", PR.PROFILES_EARLY_BOOT]] as const) {
    for (const search of ["", "?character=c1"]) {
      const o = await boot(script, "/feed", search);
      if (o.calls.length) others.push([name + search, o.calls.join(",")]);
    }
  }
  check("(a) no other boot starts anything on /feed (0 early /api/characters reads there)", others, []);
  check("(a) the boot's page: FEED_EARLY_PATH", E.FEED_EARLY_PATH, "/feed");
}

// ── (b) the take ──
{
  const host: Record<string, unknown> = {};
  const p = Promise.resolve(1);
  const T0 = 1_000_000;
  const put = (key = FEED_FIRST_URL, atMs = T0) => Object.assign(host, { [K.answer]: p, [K.at]: atMs, [K.key]: key, [K.taken]: undefined });
  put();
  const t1 = E.takeFeedEarly(FEED_FIRST_URL, host, T0 + 10_000);
  check("(b) a young read for the key → its promise and the drops count; the mark set, the keys cleared", [t1?.answer === p, t1?.drops, host[K.taken], host[K.answer], host[K.at], host[K.key]], [true, 0, true, undefined, undefined, undefined]);
  check("(b) taken once: a second take → null", E.takeFeedEarly(FEED_FIRST_URL, host, T0), null);
  put(FEED_FIRST_URL, T0);
  check("(b) older than 10 s → null (and cleared)", [E.takeFeedEarly(FEED_FIRST_URL, host, T0 + 10_001), host[K.answer]], [null, undefined]);
  put(FEED_FIRST_URL, T0 + 5);
  check("(b) a start time in the future → null", E.takeFeedEarly(FEED_FIRST_URL, host, T0), null);
  put("/api/feed/first?x=1", T0);
  check("(b) another key → null", E.takeFeedEarly(FEED_FIRST_URL, host, T0), null);
  Object.assign(host, { [K.answer]: "no", [K.at]: T0, [K.key]: FEED_FIRST_URL });
  check("(b) not a promise → null", E.takeFeedEarly(FEED_FIRST_URL, host, T0), null);
  check("(b) no window → null", E.takeFeedEarly(FEED_FIRST_URL, undefined, T0), null);
  put();
  E.dropFeedEarly(host);
  check("(b) the drop: the mark set, the keys cleared, the count moved", [host[K.taken], host[K.answer], host[K.at], host[K.key], host[K.drops]], [true, undefined, undefined, undefined, 1]);
  E.dropFeedEarly(host);
  check("(b) every drop counts", host[K.drops], 2);

  const A = await answerOf(world());
  const slot = (answer: Promise<unknown>) => {
    const h: Record<string, unknown> = { [K.answer]: answer, [K.at]: Date.now(), [K.key]: FEED_FIRST_URL };
    return h;
  };
  const h1 = slot(Promise.resolve(A));
  const f1 = E.takeFeedFirst(true, h1);
  check("(b) takeFeedFirst: a clean answer read with the page's Trash rule → it", (await f1)?.rows.length, A.rows.length);
  check("(b) takeFeedFirst: read with another Trash rule → null (the page reads itself)", await E.takeFeedFirst(false, slot(Promise.resolve(A))), null);
  check("(b) takeFeedFirst: a bad shape / null / a rejection → null", [
    await E.takeFeedFirst(true, slot(Promise.resolve({ rows: 1 }))), await E.takeFeedFirst(true, slot(Promise.resolve(null))), await E.takeFeedFirst(true, slot(Promise.reject(new Error("x")))),
  ], [null, null, null]);
  check("(b) takeFeedFirst: nothing there → null at once (not a promise)", E.takeFeedFirst(true, {}), null);
  check("(b) takeFeedFirst: a broken answer with the right Trash rule → null (the shape decides)", [
    await E.takeFeedFirst(true, slot(Promise.resolve({ ...A, rows: "x" }))), await E.takeFeedFirst(true, slot(Promise.resolve({ ...A, runs: { rows: 1, asked: [] } }))), await E.takeFeedFirst(true, slot(Promise.resolve({ ...A, marks: [[1, []]] }))),
  ], [null, null, null]);
  let land: (v: unknown) => void = () => {};
  const h2 = slot(new Promise((r) => (land = r)));
  const f2 = E.takeFeedFirst(true, h2);
  E.dropFeedEarly(h2); // a Feed write starts after the take, before the answer
  land(A);
  check("(b) takeFeedFirst: a drop between the take and the answer → null", await f2, null);
  const h3 = slot(Promise.resolve(A));
  E.dropFeedEarly(h3);
  check("(b) takeFeedFirst: a drop before the take → nothing to take", E.takeFeedFirst(true, h3), null);
}

// ── (c) the shape ──
{
  const A = await answerOf(world());
  check("(c) the route's own answer (through JSON) is a clean one; runs / marks null too", [
    E.isFeedFirstAnswer(A), E.isFeedFirstAnswer({ ...A, runs: null }), E.isFeedFirstAnswer({ ...A, marks: null }), E.isFeedFirstAnswer({ rows: [], trash: false, lite: true, runs: null, marks: null }),
  ], [true, true, true, true]);
  const bad: unknown[] = [
    null, [], "x", { ...A, rows: null }, { ...A, rows: [{ id: 1 }] }, { ...A, rows: [{ ...A.rows[0], status: undefined }] }, { ...A, rows: [{ ...A.rows[0], id: "" }] },
    { ...A, trash: "yes" }, { ...A, lite: undefined }, { ...A, runs: undefined }, { ...A, runs: { rows: [], asked: [1] } }, { ...A, runs: { rows: [{}], asked: [] } },
    { ...A, marks: undefined }, { ...A, marks: [["a"]] }, { ...A, marks: [["a", [1]]] }, { ...A, marks: {} },
  ];
  check("(c) every broken shape → no", bad.map((b) => E.isFeedFirstAnswer(b)), bad.map(() => false));
}

// ── (d) the Feed's data layer by behaviour ──
const g = globalThis as Record<string, unknown>;
g.IS_REACT_ACT_ENVIRONMENT = true;
const noop = () => {};
const doc = { nodeType: 9, activeElement: null, body: null, visibilityState: "visible", addEventListener: noop, removeEventListener: noop };
g.window ??= globalThis;
g.document ??= doc;
g.HTMLIFrameElement ??= class {};
g.addEventListener ??= noop;
g.removeEventListener ??= noop;
const container = () => ({ nodeType: 1, tagName: "DIV", nodeName: "DIV", namespaceURI: "http://www.w3.org/1999/xhtml", ownerDocument: doc, addEventListener: noop, removeEventListener: noop });
const win = globalThis as unknown as Record<string, unknown>;
const { FALLBACK_MS } = await import("@/lib/jobs");

// the active poll by hand: an interval of FALLBACK_MS is kept here and run when asked (every other timer is real)
const realSetInterval = globalThis.setInterval;
const realClearInterval = globalThis.clearInterval;
const polls = new Map<number, () => unknown>();
let pollId = 1e6;
g.setInterval = ((cb: () => unknown, ms?: number, ...rest: unknown[]) => {
  if (ms === FALLBACK_MS) {
    const id = pollId++;
    polls.set(id, cb);
    return id as unknown as ReturnType<typeof setInterval>;
  }
  return realSetInterval(cb as () => void, ms, ...rest);
}) as typeof setInterval;
g.clearInterval = ((id: unknown) => {
  if (typeof id === "number" && polls.has(id)) polls.delete(id);
  else realClearInterval(id as ReturnType<typeof setInterval>);
}) as typeof clearInterval;

// the channel's controller (scripts/fixtures/feed-early/rows-channel.ts)
const handlers = new Map<string, Set<(row: { id?: string }) => void>>();
const passes: string[] = [];
const ctl = {
  subscribed: [] as string[],
  on: (t: string, h: (row: { id?: string }) => void) => void (handlers.get(t) ?? handlers.set(t, new Set()).get(t)!).add(h),
  off: (t: string, h: (row: { id?: string }) => void) => void handlers.get(t)?.delete(h),
  passDone: (t: string) => void passes.push(t),
};
g.__feedEarlyChannel = ctl;

// fetch: the boot's two reads are held until answered by hand; the page's GET /api/characters too; the sweep and the
// open runs answer at once
type Held = { url: string; by: "boot" | "page"; answer: (body: unknown, status?: number) => void };
const held: Held[] = [];
let gets: Record<string, number> = {};
let sweepAnswer: unknown = { generations: { completed: 0, failed: 0 }, workflows: { woken: 0, ended: 0 } };
/** the sweep held until answered by hand (the snapshot pin: the page is not live before it answers) */
let holdSweep = false;
const respond = (body: unknown, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
// F2b: the Saved tree (the folders' paths: the Saved tags' words) — its GETs by who made them, what each answers, held
// until answered by hand when holdTree
type SavedFolderNode = import("@/lib/saved/model").SavedFolderNode;
const folder = (n: number, name: string, path: string, parent: string | null, level: number, children: SavedFolderNode[] = []): SavedFolderNode => ({ id: F(n), parent_id: parent, name, sort: n, character_id: null, level, path, own: 1, total: 1, outputs: 1, children });
const treeOf = (top: string) => ({ folders: [folder(1, top, top, null, 1, [folder(2, "Generations", `${top} / Generations`, F(1), 2)]), folder(3, "Picks", "Picks", null, 1)], reels: 0, outputs: 3, folder_count: 3, trash: { count: 0, ready: true } });
const TREE = treeOf("Aria");
/** an answer that must never be shown (the boot's, when a write or sign-out dropped it) */
const TREE_STALE = treeOf("Stale");
/** world()'s marks through TREE: row 1 in folders 1 + 2, row 7 in folder 1 */
const TAGS = [[u(1), ["Aria", "Aria / Generations"]], [u(7), ["Aria"]]];
let treeGets = { boot: 0, page: 0 };
let treeAnswer: Record<"boot" | "page", unknown> = { boot: TREE, page: TREE };
let holdTree = false;
const fakeFetch = (by: "boot" | "page") => (input: unknown, init?: { method?: string }) => {
  const url = String(input);
  const method = init?.method ?? "GET";
  const key = `${method} ${url.split("?")[0]}${url.includes("open=1") ? "?open=1" : ""}`;
  gets[key] = (gets[key] ?? 0) + 1;
  if (url === TREE_URL && method === "GET") {
    treeGets[by]++;
    return holdTree ? new Promise((resolve) => held.push({ url, by, answer: (body, status = 200) => resolve(respond(body, status)) })) : Promise.resolve(respond(treeAnswer[by]));
  }
  if (url === SE.SAVED_ITEMS_PATH && method === "POST") return Promise.resolve(respond({ folder: { id: F(3), path: "Picks" }, saved: 1, already: 0, missing: [] }));
  if (url === "/api/reconcile") return holdSweep ? new Promise((resolve) => held.push({ url, by, answer: (body, status = 200) => resolve(respond(body, status)) })) : Promise.resolve(respond(sweepAnswer));
  if (url.startsWith("/api/workflows/runs")) return Promise.resolve(respond({ runs: [] }));
  if (url === FEED_FIRST_URL || url === CE.CHARACTERS_READ_PATH) return new Promise((resolve) => held.push({ url, by, answer: (body, status = 200) => resolve(respond(body, status)) }));
  return Promise.resolve(respond({ error: "not in the golden" }, 404));
};
g.fetch = fakeFetch("page");
const LIST = { characters: [{ id: "c1", name: "Aria", agency_names: ["aria"], avatar_url: null, assets: { face: [], body: [], expressions: [], extra: [] } }] };

const { act, createElement: h, StrictMode, useMemo } = await import("react");
const { createRoot } = await import("react-dom/client");
const { useFeedJobs } = await import("@/components/feed/useFeedJobs");
const { useFeedRuns, feedRunsTest } = await import("@/components/feed/useFeedRuns");
const { useSavedMarks, savedInOf } = await import("@/components/feed/useSavedMarks");
const { useSavedTree, savedTreeTest, refreshSavedTree, freshSavedTree, saveOutputsToFolder } = await import("@/components/saved/useSaved");
const { cleanKeptTest } = await import("@/components/feed/useCleanKept");
const { invalidate } = await import("@/lib/clientCache");
const L = await import("@/lib/characters");

type Frame = { ids: string[]; named: string[]; marks: Array<[string, string[]]>; tags: Array<[string, string[]]>; chars: string[]; status: Record<string, string> };
let frames: Frame[] = [];
function Probe() {
  const store = useFeedJobs(true);
  const runs = useFeedRuns(store.jobs);
  const rowIds = useMemo(() => store.jobs.filter((j) => j.dbId && j.status === "done").map((j) => j.dbId as string), [store.jobs]);
  const { marks } = useSavedMarks(rowIds, store.firstMarks);
  // F2b: the tree as FeedNext reads it (useSavedTree({ fresh: true })); the tags = savedInOf(marks, the tree's folders)
  const tree = useSavedTree({ fresh: true });
  frames.push({
    ids: store.jobs.map((j) => j.dbId ?? "?"),
    named: [...runs.entries()].filter(([, i]) => !!i.name).map(([id]) => id).sort(),
    marks: [...marks].map(([k, v]) => [k, [...v].sort()] as [string, string[]]).sort((a, b) => a[0].localeCompare(b[0])),
    tags: [...savedInOf(marks, tree.folders)].map(([k, v]) => [k, [...v]] as [string, string[]]).sort((a, b) => a[0].localeCompare(b[0])),
    chars: store.characters.map((c) => c.name),
    status: Object.fromEntries(store.jobs.map((j) => [j.dbId ?? "?", j.status])),
  });
  return null;
}
const last = () => frames[frames.length - 1];
const tick = (ms = 5) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const settle = async () => {
  for (let i = 0; i < 6; i++) await tick();
};
const answerHeld = async (url: string, by: "boot" | "page", body: unknown, status = 200) => {
  const i = held.findIndex((x) => x.url === url && x.by === by);
  if (i < 0) throw new Error(`no ${by} read of ${url} held`);
  const [x] = held.splice(i, 1);
  await act(async () => x.answer(body, status));
  await settle();
};
let db: ReturnType<typeof fakeDb>;
/** a new document: a fresh window state, the world, the stores emptied; the boot run as the layout runs it. `pre` = window
 *  keys set before the boot runs (a mark); `hold` = the tree's GETs held until answered by hand */
const docLoad = (w: World, path = "/feed", search = "", opts: { pre?: Record<string, unknown>; hold?: boolean } = {}) => {
  for (const k of [...Object.values(K), ...Object.values(CK), ...Object.values(SK)]) delete win[k];
  Object.assign(win, opts.pre ?? {});
  savedTreeTest.reset();
  treeGets = { boot: 0, page: 0 };
  treeAnswer = { boot: TREE, page: TREE };
  holdTree = !!opts.hold;
  db = fakeDb(w);
  g.__feedEarlyDb = { ...db.db, auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe: noop } } }) } };
  feedRunsTest.reset(() => db.db as never);
  cleanKeptTest.reset();
  invalidate(L.CHARACTERS_KEY);
  held.length = 0;
  gets = {};
  frames = [];
  passes.length = 0;
  ctl.subscribed.length = 0;
  polls.clear();
  vm.runInNewContext(`"use strict";${E!.FEED_EARLY_BOOT}`, { window: win, location: { pathname: path, search }, URLSearchParams, fetch: fakeFetch("boot") });
};
const mount = async (strict = false) => {
  const root = createRoot(container() as unknown as Element);
  await act(async () => {
    root.render(strict ? h(StrictMode, null, h(Probe)) : h(Probe));
  });
  await settle();
  return root;
};
const leave = (root: ReturnType<typeof createRoot>) => act(async () => root.unmount());
/** the browser's reads of generations, by kind */
const genReads = () => {
  const r = db.log.filter((x) => x.table === "generations");
  return {
    newest: r.filter((x) => x.filters.includes("limit(100)") && !x.filters.some((f) => f.startsWith("gt(") || f.startsWith("in("))).length,
    newer: r.filter((x) => x.filters.some((f) => f.startsWith("gt(created_at,"))).length,
    check: r.filter((x) => x.cols === "id" && x.filters.some((f) => f.startsWith("in(id,"))).length,
    byId: r.filter((x) => x.cols !== "id" && x.filters.some((f) => f.startsWith("in(id,"))).length,
  };
};
const tableReads = (t: string) => db.log.filter((x) => x.table === t).length;
const shownOf = (w: World) =>
  w.generations
    .filter((x) => x.user_id === ACCT && !x.archived_at && !x.dismissed_at && !x.trashed_at && !["failed", "error", "cancelled"].includes(x.status))
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
    .map((x) => x.id);
const ID = (...ns: number[]) => ns.map(u);
const run = (n: number) => R(n).toLowerCase();

// 1. a cold load, nothing in the gap: one GET for the first screen, the rows + names + marks in ONE render
{
  const w = world();
  docLoad(w);
  const A = await answerOf(w);
  const r = await mount();
  check("(d1) before the answer: the pass waits (no newest-100 read of its own, nothing shown)", [genReads().newest, last().ids], [0, []]);
  await answerHeld(FEED_FIRST_URL, "boot", A);
  await answerHeld(CE.CHARACTERS_READ_PATH, "page", LIST);
  const first = frames.find((f) => f.ids.length > 0)!;
  check("(d1) the rows, their runs' names and the Saved marks land in the SAME render (the first with rows)", [first.ids, first.named, first.marks], [
    ID(1, 2, 3, 4, 5, 6, 7, 8, 9, 14), [run(1), run(2), run(3), run(4), run(5), run(6), run(9)], [[u(1), [F(1), F(2)]], [u(7), [F(1)]]],
  ]);
  check("(d1) per load: ONE /api/feed/first GET (the boot's), ONE /api/characters GET (the page's own, none early), the open runs read after its join", [
    gets[`GET ${FEED_FIRST_URL}`], gets[`GET ${CE.CHARACTERS_READ_PATH}`], gets["GET /api/workflows/runs?open=1"], held.length,
  ], [1, 1, 1, 0]);
  check("(d1) the browser: NO newest-100 read; one newer read + one gap check after the subscribe; no runs read; the marks' own read still made", [genReads(), tableReads("workflow_runs"), tableReads("saved_items")], [{ newest: 0, newer: 1, check: 1, byId: 0 }, 0, 1]);
  check("(d1) the page as the world is: the rows shown, the names (the batch child's, the hidden batch unnamed), the list", [last().ids, last().named, last().chars], [shownOf(w), [run(1), run(2), run(3), run(4), run(5), run(6), run(9)], ["Aria"]]);
  check("(d1) the Kept tag's facts came with the runs (the Clean outfit run)", [...cleanKeptTest.facts().keys()], [run(2)]);
  check("(d1) the first screen's slot is taken (mark set, keys cleared); the list's slot was never written", [win[K.taken], win[K.answer], win[K.key], win[CK.at]], [true, undefined, undefined, undefined]);
  check("(d1) the mount pass ran once per channel", passes.filter((p) => p === "generations").length, 1);
  check("(d1) F2b: ONE folders GET (the boot's), taken by the first tree read; the Saved tags in the first render with rows", [treeGets, win[SK.treeTaken], win[SK.tree], first.tags], [{ boot: 1, page: 0 }, true, undefined, TAGS]);
  await leave(r);
}

// 2. the gap: a row made after the document's read shows; Trash / archive / cleared leave; in flight stays until the poll
{
  const w = world();
  docLoad(w);
  const A = await answerOf(w);
  gap(w);
  const r = await mount();
  await answerHeld(FEED_FIRST_URL, "boot", A);
  await answerHeld(CE.CHARACTERS_READ_PATH, "page", LIST);
  check("(d2) after the pass: the new row shows (the newer read); the rows trashed / archived / cleared in the gap left (the gap check)", last().ids, [u(12), ...ID(1, 2, 3, 7, 8, 9, 14)]);
  check("(d2) …which is the world's Feed now", last().ids, shownOf(w));
  check("(d2) the in-flight row stays as the document read it (not read again by the pass)", [last().status[u(3)], genReads().byId], ["generating", 0]);
  await act(async () => {
    for (const cb of polls.values()) await cb();
  });
  await settle();
  check("(d2) …until the active poll (every FALLBACK_MS while a card is active) reads it by id", [last().status[u(3)], genReads().byId, FALLBACK_MS], ["done", 1, 12_000]);
  // owed pin (audit 13:50Z): row 1's own read answers NO folder — its first-paint mark goes (withFirstMarks honours `own`)
  check("(d2) the marks: the first paint replaced by the own read (row 1 unsaved → no tag; row 7 moved to folder 2; row 8 saved in folder 3)", last().marks, [[u(7), [F(2)]], [u(8), [F(3)]]]);
  const firstWithRows = frames.find((f) => f.ids.length > 0)!;
  check("(d2) …while the first render with rows showed the document's marks", firstWithRows.marks, [[u(1), [F(1), F(2)]], [u(7), [F(1)]]]);
  await leave(r);
}

// 3. a failed or unusable take → the page's own reads as before; the same page as with the take
{
  const w0 = world();
  docLoad(w0);
  const A = await answerOf(w0);
  const r0 = await mount();
  await answerHeld(FEED_FIRST_URL, "boot", A);
  await answerHeld(CE.CHARACTERS_READ_PATH, "page", LIST);
  const withTake = { ids: last().ids, named: last().named, marks: last().marks, facts: [...cleanKeptTest.facts().keys()] };
  await leave(r0);
  const cases: Array<[string, (w: World) => Promise<{ body: unknown; status?: number }>]> = [
    ["a 401", async () => ({ body: { error: "Unauthorized" }, status: 401 })],
    ["a bad shape", async () => ({ body: { rows: "x" } })],
    ["a bad shape with the right Trash rule", async (w) => ({ body: { ...(await answerOf(w)), rows: [{ id: u(1) }] } })],
    ["read with another Trash rule", async (w) => ({ body: await answerOf(w, false) })],
  ];
  for (const [name, make] of cases) {
    const w = world();
    docLoad(w);
    const { body, status } = await make(w);
    const r = await mount();
    await answerHeld(FEED_FIRST_URL, "boot", body, status);
    await answerHeld(CE.CHARACTERS_READ_PATH, "page", LIST);
    check(`(d3) ${name}: the page's own reads (the newest 100, the runs, the marks), no newer read, no gap check`, [genReads(), tableReads("workflow_runs") > 0, tableReads("saved_items")], [{ newest: 1, newer: 0, check: 0, byId: 0 }, true, 1]);
    check(`(d3) ${name}: the same page as with the take (rows, names, marks, Kept facts)`, { ids: last().ids, named: last().named, marks: last().marks, facts: [...cleanKeptTest.facts().keys()] }, withTake);
    await leave(r);
  }
  // too old: the boot's start time pushed back
  const w = world();
  docLoad(w);
  win[K.at] = Date.now() - E.FEED_EARLY_MAX_MS - 1;
  const r = await mount();
  check("(d3) older than 10 s: not waited on — the page's own newest-100 read at once", genReads().newest, 1);
  await answerHeld(CE.CHARACTERS_READ_PATH, "page", LIST);
  check("(d3) older than 10 s: the same page", last().ids, withTake.ids);
  held.length = 0;
  await leave(r);
  // the runs or the marks failed on the server (null): the page reads that part itself
  const w2 = world();
  docLoad(w2);
  const A2 = await answerOf(w2);
  const r2 = await mount();
  await answerHeld(FEED_FIRST_URL, "boot", { ...A2, runs: null, marks: null });
  await answerHeld(CE.CHARACTERS_READ_PATH, "page", LIST);
  check("(d3) runs / marks null in the answer: the rows taken; the runs read by the browser; the marks by their own read", [genReads().newest, tableReads("workflow_runs") > 0, tableReads("saved_items"), last().named, last().marks], [0, true, 1, withTake.named, withTake.marks]);
  await leave(r2);
}

// 4. StrictMode (the double effect): the same answer, one GET, one newer read, one gap check
{
  const w = world();
  docLoad(w);
  const A = await answerOf(w);
  gap(w);
  const r = await mount(true);
  await answerHeld(FEED_FIRST_URL, "boot", A);
  await answerHeld(CE.CHARACTERS_READ_PATH, "page", LIST);
  check("(d4) StrictMode: ONE /api/feed/first GET, no newest-100 read, one newer read, one gap check, one list GET (the page's); the same page", [
    gets[`GET ${FEED_FIRST_URL}`], genReads(), gets[`GET ${CE.CHARACTERS_READ_PATH}`], last().ids,
  ], [1, { newest: 0, newer: 1, check: 1, byId: 0 }, 1, shownOf(w)]);
  check("(d4) StrictMode: ONE folders GET (the boot's), none of the page's", treeGets, { boot: 1, page: 0 });
  await leave(r);
}

// 5. no boot: /feed?character=… (and a client navigation, a later mount) → the page's own reads, as before
{
  const w = world();
  docLoad(w, "/feed", "?character=c1");
  const r = await mount();
  await settle();
  check("(d5) /feed?character=…: no early read; the page's own newest 100 and its own list GET", [gets[`GET ${FEED_FIRST_URL}`] ?? 0, genReads().newest, held.map((x) => `${x.by} ${x.url}`)], [0, 1, [`page ${CE.CHARACTERS_READ_PATH}`]]);
  check("(d5) /feed?character=…: 0 folders GETs from the boot (the page's own tree read only)", treeGets, { boot: 0, page: 1 });
  held.length = 0;
  await leave(r);
  // a document load, then the page left and opened again (the slot is taken): the second mount reads itself
  const w2 = world();
  docLoad(w2);
  const A = await answerOf(w2);
  const r1 = await mount();
  await answerHeld(FEED_FIRST_URL, "boot", A);
  await answerHeld(CE.CHARACTERS_READ_PATH, "page", LIST);
  await leave(r1);
  const before = genReads().newest;
  const r2 = await mount();
  check("(d5) the page opened again in the same document: takes nothing — its own newest-100 read", [genReads().newest - before, gets[`GET ${FEED_FIRST_URL}`]], [1, 1]);
  await leave(r2);
}

// 6. a Feed write between the take and the answer (its start drops it): the answer is not used — the page reads itself
{
  const w = world();
  docLoad(w);
  const A = await answerOf(w);
  const r = await mount();
  E.dropFeedEarly(); // e.g. Move to Trash on a snapshot card while the first screen was still on its way
  await answerHeld(FEED_FIRST_URL, "boot", A);
  await answerHeld(CE.CHARACTERS_READ_PATH, "page", LIST);
  check("(d6) a write after the take, before the answer: the answer is not laid; the page's own newest-100 read", [genReads(), last().ids], [{ newest: 1, newer: 0, check: 0, byId: 0 }, shownOf(w)]);
  await leave(r);
  // before the take (sign-out, or a write before the page's code ran): nothing to take
  const w2 = world();
  docLoad(w2);
  E.dropFeedEarly();
  const r2 = await mount();
  check("(d6) a drop before the take: the page reads itself at once", genReads().newest, 1);
  held.length = 0;
  await leave(r2);
}

// 6b. the gap check fails: nothing leaves (unknown: kept, as without the check)
{
  const { goneOf } = await import("@/components/feed/feedFirstPass");
  check("(d6b) goneOf: an error / no list → none leave; a list → the ids it did not return", [
    [...goneOf([u(1), u(2)], { data: null, error: { message: "x" } })], [...goneOf([u(1), u(2)], { data: [{ id: u(1) }], error: { message: "x" } })], [...goneOf([u(1)], { data: null, error: null })],
    [...goneOf([u(1), u(2), u(3)], { data: [{ id: u(2) }], error: null })], [...goneOf([u(1)], { data: [null, 7, { id: 3 }], error: null })],
  ], [[], [], [], [u(1), u(3)], [u(1)]]);
  const w = world();
  docLoad(w);
  const A = await answerOf(w);
  gap(w);
  db = fakeDb(w, { failIds: true });
  g.__feedEarlyDb = { ...db.db, auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe: noop } } }) } };
  const r = await mount();
  await answerHeld(FEED_FIRST_URL, "boot", A);
  await answerHeld(CE.CHARACTERS_READ_PATH, "page", LIST);
  check("(d6b) the gap check answered an error: the answer's rows all stay (the new row from the newer read beside them)", [genReads().check, [...last().ids].sort()], [1, [u(12), ...ID(1, 2, 3, 4, 5, 6, 7, 8, 9, 14)].sort()]);
  await leave(r);
}

// 7. the sweep stays as it is: its second newest-100 read only when it moved something
{
  sweepAnswer = { generations: { completed: 1, failed: 0 }, workflows: { woken: 0, ended: 0 } };
  const w = world();
  docLoad(w);
  const A = await answerOf(w);
  const r = await mount();
  await answerHeld(FEED_FIRST_URL, "boot", A);
  await answerHeld(CE.CHARACTERS_READ_PATH, "page", LIST);
  check("(d7) the sweep moved a row: the same newest-100 read again after the pass (as before)", genReads(), { newest: 1, newer: 1, check: 1, byId: 0 });
  await leave(r);
  sweepAnswer = { generations: { completed: 0, failed: 0 }, workflows: { woken: 0, ended: 0 } };
}

// 9. owed pins (audit 13:50Z)
{
  // (a) a pass cancelled while it waits for the answer (the page left) lays nothing
  const w = world();
  docLoad(w);
  const A = await answerOf(w);
  const r = await mount();
  await leave(r);
  await answerHeld(FEED_FIRST_URL, "boot", A);
  check("(d9) a pass cancelled while it waited lays nothing (no runs into the store, no reads after it)", [feedRunsTest.state().known.size, genReads()], [0, { newest: 0, newer: 0, check: 0, byId: 0 }]);
  held.length = 0;

  // (b) a reload with the tab's snapshot: a row the gap check drops does not come back from the snapshot while the
  //     page is not live yet (the sweep still out)
  const { USER_KEY } = await import("@/lib/useUser");
  const { cachedFetch } = await import("@/lib/clientCache");
  const { saveFeedSnapshot } = await import("@/components/feed/useJobsFeed");
  const { mergeRows } = await import("@/lib/jobs");
  const mem = new Map<string, string>();
  const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, String(v)), removeItem: (k: string) => void mem.delete(k), clear: () => mem.clear(), key: () => null, length: 0 };
  g.sessionStorage = store;
  const PERSON = "57ca70db-0fd8-4c77-aaf6-28ac44cef6bb";
  await cachedFetch(USER_KEY, async () => ({ id: PERSON }));
  const w2 = world();
  docLoad(w2);
  const A2 = await answerOf(w2);
  saveFeedSnapshot(store, PERSON, mergeRows([], A2.rows), Date.now());
  gap(w2);
  holdSweep = true;
  const r2 = await mount();
  check("(d9) the reload paints the snapshot first (the trashed row among it)", frames[0]?.ids.includes(u(4)), true);
  await answerHeld(FEED_FIRST_URL, "boot", A2);
  await answerHeld(CE.CHARACTERS_READ_PATH, "page", LIST);
  check("(d9) the gap check dropped the trashed / archived / cleared rows and the snapshot does not stand in for them (the sweep still out)", [held.some((x) => x.url === "/api/reconcile"), [u(4), u(5), u(6)].filter((id) => last().ids.includes(id))], [true, []]);
  await answerHeld("/api/reconcile", "page", sweepAnswer);
  check("(d9) …and once live, the world's Feed", last().ids, shownOf(w2));
  holdSweep = false;
  await leave(r2);
  invalidate(USER_KEY);
  delete g.sessionStorage;
}

// 8. a Realtime row that lands before the answer is not lost (the answer merges onto it)
{
  const w = world();
  docLoad(w);
  const A = await answerOf(w);
  const r = await mount();
  const fresh = { ...gen(13, 70), user_id: ACCT };
  await act(async () => {
    for (const hd of handlers.get("generations") ?? []) hd({ ...fresh, params: null } as { id?: string });
  });
  await answerHeld(FEED_FIRST_URL, "boot", A);
  await answerHeld(CE.CHARACTERS_READ_PATH, "page", LIST);
  check("(d8) a Realtime INSERT before the answer stays beside the answer's rows (the grid orders them by time)", [...last().ids].sort(), [u(13), ...ID(1, 2, 3, 4, 5, 6, 7, 8, 9, 14)].sort());
  await leave(r);
}

// 10. F2b: the Saved tree with the document — taken by the Feed's first tree read; every later read is the page's own
{
  const shown = (fs: Frame[]) => [...new Set(fs.flatMap((f) => f.tags.flatMap(([, p]) => p)))].sort();
  // (a) the tree held: the first tree read (useSavedTree's mount) takes the boot's — no GET of its own
  const w = world();
  docLoad(w, "/feed", "", { hold: true });
  const A = await answerOf(w);
  const r = await mount();
  check("(d10) the first tree read takes the boot's: ONE folders GET, the boot's; the slot taken", [treeGets, win[SK.treeTaken], win[SK.tree], win[SK.treeAt]], [{ boot: 1, page: 0 }, true, undefined, undefined]);
  await answerHeld(TREE_URL, "boot", TREE);
  await answerHeld(FEED_FIRST_URL, "boot", A);
  await answerHeld(CE.CHARACTERS_READ_PATH, "page", LIST);
  check("(d10) the Saved tags (the folders' paths) in the first render with rows", frames.find((f) => f.ids.length > 0)!.tags, TAGS);
  // (b) later reads: the page's own
  holdTree = false;
  await act(async () => {
    await freshSavedTree();
  });
  await settle();
  check("(d10) a fresh look within FRESH_MS (2 s) of the last read: no read", treeGets, { boot: 1, page: 0 });
  const realNow = Date.now;
  Date.now = () => realNow() + 2_100;
  let later: Promise<void>;
  try {
    later = freshSavedTree();
  } finally {
    Date.now = realNow;
  }
  await act(async () => {
    await later;
  });
  await settle();
  check("(d10) a fresh look after 2 s: the page's own GET (the slot is never read twice)", treeGets, { boot: 1, page: 1 });
  await act(async () => {
    await refreshSavedTree();
  });
  await settle();
  check("(d10) a reload of the tree: the page's own GET", treeGets, { boot: 1, page: 2 });
  const drops0 = Number(win[K.drops] ?? 0);
  w.saved.push({ generation_id: u(8), folder_id: F(3), user_id: ACCT }); // what the route writes
  await act(async () => {
    await saveOutputsToFolder(F(3), [u(8)]);
  });
  await settle();
  check("(d10) a save on /feed: both slots dropped at its start and its answer; the tree re-read after it is the page's own GET", [treeGets, win[SK.treeTaken], win[SK.tree], Number(win[K.drops] ?? 0) - drops0, gets["POST /api/saved/items"]], [{ boot: 1, page: 3 }, true, undefined, 2, 1]);
  check("(d10) …and the saved row's tag after it (its marks read again; the tree the page's)", last().tags, [...TAGS, [u(8), ["Picks"]]]);
  await leave(r);

  // (c) a Saved write or sign-out on /feed BEFORE the take: the boot's answer is never used — the page reads itself
  const drops: Array<[string, () => Promise<unknown> | void]> = [
    ["a Saved write (a save)", () => saveOutputsToFolder(F(3), [u(8)])],
    ["sign-out (AccountMenu's dropSavedEarly)", () => SE.dropSavedEarly()],
  ];
  for (const [name, drop] of drops) {
    const w2 = world();
    docLoad(w2);
    treeAnswer = { boot: TREE_STALE, page: TREE };
    await act(async () => {
      await drop();
    });
    const r2 = await mount();
    await answerHeld(FEED_FIRST_URL, "boot", await answerOf(w2));
    await answerHeld(CE.CHARACTERS_READ_PATH, "page", LIST);
    check(`(d10) ${name} before the take: the slot dropped; the tree is the page's own GET, the boot's answer never shown`, [win[SK.treeTaken], win[SK.tree], treeGets, shown(frames).some((p) => p.startsWith("Stale")), last().tags], [true, undefined, { boot: 1, page: 1 }, false, TAGS]);
    await leave(r2);
  }

  // (d) the fresh path as the document's FIRST tree read takes the boot's too (the audit's (2): freshSavedTree → readTree)
  const w3 = world();
  docLoad(w3, "/feed", "", { hold: true });
  const fresh = freshSavedTree();
  check("(d10) freshSavedTree as the document's first tree read: takes the boot's (no GET of its own)", [treeGets, win[SK.treeTaken]], [{ boot: 1, page: 0 }, true]);
  await answerHeld(TREE_URL, "boot", TREE);
  await fresh;

  // (e) the boot's tree failed (a 401 → null): the page's own read, as on /saved
  const w4 = world();
  docLoad(w4, "/feed", "", { hold: true });
  const r4 = await mount();
  await answerHeld(TREE_URL, "boot", { error: "Unauthorized" }, 401);
  check("(d10) the boot's tree answered a 401: the page's own GET", treeGets, { boot: 1, page: 1 });
  await answerHeld(TREE_URL, "page", TREE);
  await answerHeld(FEED_FIRST_URL, "boot", await answerOf(w4));
  await answerHeld(CE.CHARACTERS_READ_PATH, "page", LIST);
  check("(d10) …and the tags from it", last().tags, TAGS);
  await leave(r4);

  // (f) the off arm: the tree's mark set before the document → no boot GET; the page's own at its mount, the first
  //     render with rows has no tags yet (they wait on that read)
  const w5 = world();
  docLoad(w5, "/feed", "", { pre: { [SK.treeTaken]: true }, hold: true });
  const r5 = await mount();
  check("(d10) the tree's mark set before the document: no boot GET; the page's own at its mount", treeGets, { boot: 0, page: 1 });
  await answerHeld(FEED_FIRST_URL, "boot", await answerOf(w5));
  check("(d10) …the first render with rows has no Saved tags (they wait on the page's read)", frames.find((f) => f.ids.length > 0)!.tags, []);
  await answerHeld(TREE_URL, "page", TREE);
  await answerHeld(CE.CHARACTERS_READ_PATH, "page", LIST);
  check("(d10) …then the same tags", last().tags, TAGS);
  await leave(r5);
}

// ── (e) the wiring ──
{
  const layout = src("src/app/layout.tsx");
  check("(e) the layout runs the boot as an async module beside the others", [
    layout.includes('import { FEED_EARLY_BOOT } from "@/lib/early/feedEarly";'),
    /<script type="module" async dangerouslySetInnerHTML=\{\{ __html: FEED_EARLY_BOOT \}\} \/>/.test(layout),
  ], [true, true]);
  const fe = src("src/lib/early/feedEarly.ts");
  const saved0 = src("src/components/saved/useSaved.ts");
  check("(e) feedEarly.ts imports savedEarly's two boot pieces and a type (the root layout imports it); savedEarly imports nothing", [fe.match(/^import .*$/gm), src("src/lib/early/savedEarly.ts").match(/^import .*$/gm)], [['import { SAVED_EARLY_GET, SAVED_TREE_EARLY_START } from "@/lib/early/savedEarly";', 'import type { FeedFirstAnswer } from "@/lib/feedFirst";'], null]);
  check("(e) the boot reads the first screen and the tree only: no character list, no open runs, no Saved list; the folders URL from savedEarly (not written here)", [
    E.FEED_EARLY_BOOT.includes(CE.CHARACTERS_READ_PATH), E.FEED_EARLY_BOOT.includes(CE.CHARACTERS_EARLY_START), /workflows\/runs|saved\/items/.test(E.FEED_EARLY_BOOT), (E.FEED_EARLY_BOOT.match(/saved\/folders/g) ?? []).length, (E.FEED_EARLY_BOOT.match(/fetch\(/g) ?? []).length, fe.includes("/api/saved/folders"),
  ], [false, false, false, 1, 2, false]);
  check("(e) F2b, the audit's (2): the tree store's first read takes the slot — useSavedTree's mount → refreshSavedTree or freshSavedTree → readTree → takeSavedTreeEarly", [
    /function readTree\(\): Promise<void> \{[\s\S]*?inflight = savedEarlyOr\(takeSavedTreeEarly\(\), isSavedTreeAnswer, \(\) => call<TreeAnswer>\(SAVED_FOLDERS_URL\)\)/.test(saved0),
    /export function refreshSavedTree\(afterWrite = false\): Promise<void> \{\s*if \(!inflight\) return readTree\(\);/.test(saved0),
    /export function freshSavedTree\(\): Promise<void> \{[^}]*\n\s*return readTree\(\);\s*\}/.test(saved0),
    /if \(state\.folders === null && !state\.error\) void refreshSavedTree\(\);\s*else if \(fresh\) void freshSavedTree\(\);/.test(saved0),
    (saved0.match(/takeSavedTreeEarly\(/g) ?? []).length,
  ], [true, true, true, true, 1]);
  check("(e) one URL: lib/feedFirst re-exports the boot's; the route is there", [src("src/lib/feedFirst.ts").includes('export { FEED_FIRST_URL } from "@/lib/early/feedEarly";'), FEED_FIRST_URL, src("src/app/api/feed/first/route.ts").length > 0], [true, "/api/feed/first", true]);
  const menu = src("src/components/shell/AccountMenu.tsx");
  check("(e) sign-out drops it, and (F2b) the tree's slot", [/async function signOut\(\) \{[\s\S]*?\n\s+dropFeedEarly\(\);[\s\S]*?router\.push\("\/login"\);/.test(menu), /async function signOut\(\) \{[\s\S]*?\n\s+dropSavedEarly\(\);[\s\S]*?router\.push\("\/login"\);/.test(menu)], [true, true]);
  const saved = src("src/components/saved/useSaved.ts");
  check("(e) every Saved write (Move to Trash, Save, Restore…) drops it at its start and its answer", [
    /const write = !!init\?\.method && init\.method !== "GET";\s*if \(write\) dropEarly\(\);\s*try \{/.test(saved), /\} finally \{\s*if \(write\) dropEarly\(\);\s*\}\s*\}/.test(saved), /const dropEarly = \(\) => \{\s*dropSavedEarly\(\);\s*dropFeedEarly\(\);\s*\};/.test(saved),
  ], [true, true, true]);
  check("(e) Clear failed drops it at its start and its answer", /export async function postClearFailed\([^)]*\): Promise<ClearFailedResult> \{\s*dropFeedEarly\(\);\s*const res = await fetch\("\/api\/video\/clear-failed", \{[\s\S]*?\}\)\.finally\(\(\) => dropFeedEarly\(\)\);/.test(src("src/lib/clearFailed.ts")), true);
  check("(e) the shell's Undo (a restore) drops it at its start and its answer", /dropFeedEarly\(\);\s*const r = await fetch\("\/api\/trash\/restore", [^\n]*\)\.finally\(\(\) => dropFeedEarly\(\)\);/.test(src("src/components/trash/UndoHost.tsx")), true);
  const hook = src("src/components/feed/useJobsFeed.ts");
  check("(e) useJobsFeed: the take held for the mount (the first pass), consumed when the pass is over; through feedFirstPass", [
    /const \[firstTake\] = useState\(\(\) => createFirstTake\(takeFeedFirst\)\);/.test(hook),
    /if \(how !== "cancelled"\) firstTake\.done\(\);/.test(hook),
    /const how = await feedFirstPass\(\{\s*first: firstTake\.take\(trashReady\),\s*cancelled,\s*hydrate,/.test(hook),
  ], [true, true, true]);
  {
    const { createFirstTake } = await import("@/components/feed/feedFirstPass");
    let n = 0;
    const p = Promise.resolve(null);
    const ft = createFirstTake(() => (n++, p));
    const a = ft.take(true);
    const b = ft.take(true);
    ft.done();
    check("(e) createFirstTake: the first take once, the same promise to a re-run, null after done (a later pass reads itself)", [n, a === p, b === p, ft.take(true), n], [1, true, true, null, 1]);
  }
  check("(e) the lay: the hydrate's steps, the runs before the rows, the marks as the first paint", /lay: \(a\) => \{\s*noteRows\(olderKey\(\), a\.rows\);\s*readMark\.note\(a\.rows, true\);\s*if \(a\.runs\) noteRunsRead\(a\.runs\.rows, a\.runs\.asked\);[^\n]*\n\s*if \(a\.marks\) setFirstMarks\(new Map\(a\.marks\)\);\s*setJobs\(\(prev\) => mergeRows\(prev, a\.rows\)\);\s*\},/.test(hook), true);
  check("(e) the newer read is the focus read; the gap check is feedList's builder through feedRead's Trash fallback", [
    /newer: \(\) => reread\(\{ newer: true \}\),/.test(hook), /await feedRead\(\(trash\) => feedStillShownSelect\(supabase, ids, trash\), trashReady\);/.test(hook),
  ], [true, true]);
  const next = src("src/components/feed/FeedNext.tsx");
  check("(e) FeedNext hands the first marks to useSavedMarks", /useSavedMarks\(markRows, store\.firstMarks\)/.test(next), true);
  const fp = src("src/components/feed/feedFirstPass.ts");
  check("(e) the notes name the active poll's period and say the check is stricter than before", [fp.includes("FALLBACK_MS = 12 s"), fp.includes("RECONCILE_MS = 60 s"), fp.includes("stricter than before F2")], [true, true, true]);
}

// ── (f) the runs replay = the store's own read, on the same world ──
{
  const { noteRunsRead, runUnread } = await import("@/components/feed/useFeedRuns");
  const { namedRunIdsOf } = await import("@/lib/feedRunRows");
  type Faults = import("./feed-first-fake").Faults;
  const RUN_IDS = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(run);
  const stateOf = () => {
    const s = feedRunsTest.state();
    // FL1 (main, 12-14): `unread` too — a run asked and settled is not "unread" (runUnread), as after the own read
    return { known: [...s.known].sort((a, b) => a[0].localeCompare(b[0])), asked: [...s.asked].sort(), facts: [...cleanKeptTest.facts()].sort((a, b) => a[0].localeCompare(b[0])), unread: RUN_IDS.filter(runUnread) };
  };
  for (const [name, faults] of [["the embed", {}], ["the embed refused (two rounds)", { embedFails: true }], ["no started_by", { noStartedBy: true }]] as Array<[string, Faults]>) {
    const w = world();
    const own = fakeDb(w, faults);
    feedRunsTest.reset(() => own.db as never);
    cleanKeptTest.reset();
    const A = JSON.parse(JSON.stringify(await readFeedFirst(fakeDb(w, faults).db as unknown as FeedFirstClient, async () => true))) as FeedFirstAnswer;
    await feedRunsTest.read(namedRunIdsOf(A.rows));
    const byOwn = stateOf();
    feedRunsTest.reset(() => {
      throw new Error("the replay reads nothing");
    });
    cleanKeptTest.reset();
    noteRunsRead(A.runs!.rows, A.runs!.asked);
    check(`(f) ${name}: noteRunsRead leaves the store as its own read does (known, asked, the Kept facts, FL1's unread)`, stateOf(), byOwn);
    check(`(f) ${name}: two levels — the batch's own batch is neither asked nor known`, [byOwn.asked.includes(run(6)), byOwn.asked.includes(run(7)), stateOf().asked.includes(run(7)), stateOf().known.some(([id]) => id === run(7))], [true, false, false, false]);
  }
}

console.log(`feed-early golden: ${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);
