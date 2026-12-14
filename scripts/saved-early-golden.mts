// SP-W5 16 (2026-12-13): Saved's first list page and its folder tree start with the document (lib/early/savedEarly.ts).
// Pins: the boot (an async module on /saved with no folder; the same two GETs the page's first pass makes; never throws
// or rejects; each read's taken mark), each take ONCE, the list only for its exact key, 10 s, the answers' shapes, the
// fallback to the page's own read, the drops (any write, sign-out), and the wiring (the page's first URL = the boot's).
// W1 (2026-12-13): the press warmer (warmSavedEarly + the shell's "/saved" row): one pair of GETs per press (pointerdown +
// click), a folder / Trash link warms nothing, the page on screen never warms, a slot written fresh at the press (an old
// or other-key answer never taken), taken as a document load's, ages out, dropped by a write (at its start and its answer)
// and by sign-out.
// Run: npm run saved-early:golden
import { readFileSync } from "node:fs";
import vm from "node:vm";

let ok = 0;
let bad = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) ok++;
  else {
    bad++;
    console.log(`FAIL ${name}\n  got  ${g}\n  want ${w}`);
  }
}
const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

type Mod = typeof import("@/lib/early/savedEarly");
const E = (await import("@/lib/early/savedEarly").catch(() => null)) as Mod | null;
if (!E) {
  check("savedEarly.ts exists (the boot, the takes, the drop, the shapes)", false, true);
  console.log(`saved-early golden: ${ok} ok, ${bad} failing`);
  process.exit(1);
}
const K = E.SAVED_EARLY_KEYS;
const LIST_OK = { entries: [{ id: "a" }], outputs: [], total: 1, offset: 0, limit: 60, has_more: false, entry_total: 1, output_total: 0 };
const TREE_OK = { folders: [], reels: 0, outputs: 0, folder_count: 0, trash: { count: 0, ready: true } };

// ── the boot script, run as the browser would (a fake window / location / fetch), strict as a module
async function boot(path: string, search: string, answer: "ok" | "401" | "503" | "offline" | "badjson" | "nofetch", win: Record<string, unknown> = {}) {
  const calls: unknown[][] = [];
  const ctx: Record<string, unknown> = {
    window: win,
    location: { pathname: path, search },
    URLSearchParams,
    fetch:
      answer === "nofetch"
        ? undefined
        : (...a: unknown[]) => {
            calls.push(a);
            if (answer === "offline") return Promise.reject(new TypeError("Failed to fetch"));
            const isList = String(a[0]).startsWith(E!.SAVED_ITEMS_PATH);
            return Promise.resolve({
              ok: answer !== "401" && answer !== "503",
              json: () => (answer === "badjson" ? Promise.reject(new SyntaxError("bad")) : Promise.resolve(isList ? LIST_OK : TREE_OK)),
            });
          },
  };
  let threw = false;
  try {
    vm.runInNewContext(`"use strict";${E!.SAVED_EARLY_BOOT}`, ctx);
  } catch {
    threw = true;
  }
  const settle = async (p: unknown) => {
    if (!p) return { has: false, value: "none", rejected: false };
    let value: unknown = "none";
    let rejected = false;
    await (p as Promise<unknown>).then((v) => (value = v), () => (rejected = true));
    return { has: true, value, rejected };
  };
  return { threw, calls, list: await settle(win[K.list]), tree: await settle(win[K.tree]), key: win[K.listKey], listAt: win[K.listAt], treeAt: win[K.treeAt] };
}
{
  const r = await boot("/saved", "", "ok");
  check("boot: /saved starts TWO reads — the first list page, then the tree", r.calls.map((c) => c[0]), [E.SAVED_EARLY_LIST_URL, E.SAVED_FOLDERS_URL]);
  check("boot: the list's address is the page's first (no folder, not recursive, the first page of 60)", E.SAVED_EARLY_LIST_URL, "/api/saved/items?limit=60");
  check("boot: no-store, same-origin (both)", r.calls.map((c) => c[1]), [{ cache: "no-store", credentials: "same-origin" }, { cache: "no-store", credentials: "same-origin" }]);
  check("boot: keeps both answers, the list's key, both start times", [r.list.value, r.tree.value, r.key, typeof r.listAt === "number" && Math.abs((r.listAt as number) - Date.now()) < 5000, typeof r.treeAt === "number"], [LIST_OK, TREE_OK, E.SAVED_EARLY_LIST_URL, true, true]);
  for (const q of ["?type=reel", "?sort=oldest&q=red", "?character=00000000-0000-4000-8000-000000000001"]) {
    const o = await boot("/saved", q, "ok");
    check(`boot: /saved${q} (a filter, a sort, a search: the page reads the same list) still reads`, o.calls.length, 2);
  }
  for (const [p, q] of [["/saved", "?folder=trash"], ["/saved", "?folder=00000000-0000-4000-8000-000000000001"], ["/saved", "?type=reel&folder=x"], ["/library", ""], ["/feed", ""], ["/", ""], ["/saved/x", ""], ["/savedx", ""], ["/studio", ""]] as const) {
    const o = await boot(p, q, "ok");
    check(`boot: ${p}${q} reads nothing`, [o.calls.length, o.list.has, o.tree.has], [0, false, false]);
  }
  for (const a of ["401", "503", "offline", "badjson"] as const) {
    const o = await boot("/saved", "", a);
    check(`boot: ${a} → null (both), never a rejection or a throw`, [o.list.value, o.tree.value, o.list.rejected, o.tree.rejected, o.threw], [null, null, false, false, false]);
  }
  const n = await boot("/saved", "", "nofetch");
  check("boot: no fetch → nothing, no throw", [n.list.has, n.tree.has, n.threw], [false, false, false]);
  const lateList = await boot("/saved", "", "ok", { [K.listTaken]: true });
  check("boot: after the list's take (its mark) → only the tree is read, no list key written", [lateList.calls.map((c) => c[0]), lateList.list.has, lateList.key, lateList.listAt], [[E.SAVED_FOLDERS_URL], false, undefined, undefined]);
  const lateTree = await boot("/saved", "", "ok", { [K.treeTaken]: true });
  check("boot: after the tree's take (its mark) → only the list is read", [lateTree.calls.map((c) => c[0]), lateTree.tree.has, lateTree.treeAt], [[E.SAVED_EARLY_LIST_URL], false, undefined]);
  const both = await boot("/saved", "", "ok", { [K.listTaken]: true, [K.treeTaken]: true });
  check("boot: after both takes (or a drop) → nothing", [both.calls.length, both.threw], [0, false]);
  const model = await import("@/lib/saved/model");
  // SV3: an address with one of the Trending Hub's sorts starts that view's own read
  for (const q of ["?sort=trending", "?sort=trending_now", "?sort=views", "?sort=likes&who=x"]) {
    const o = await boot("/saved", q, "ok");
    const u = o.calls.map((c) => c[0])[0];
    check(`boot: /saved${q} starts the ranked view's read, its key = the page's URL (useSaved readSavedRank)`, [u, o.key, o.calls.length], [E.savedEarlyListUrl(q), E.savedRankUrl({ folder: null, recursive: false, sort: new URLSearchParams(q).get("sort")!, type: null, character: null, q: "", limit: model.LIST_PAGE }), 2]);
  }
  for (const q of ["?sort=views&type=reel", "?sort=trending&q=rain", "?sort=likes&character=x"]) {
    const o = await boot("/saved", q, "ok");
    check(`boot: /saved${q}: the tree alone (the page asks for exactly that view)`, [o.calls.map((c) => c[0]), E.savedEarlyListUrl(q)], [[E.SAVED_FOLDERS_URL], null]);
  }
  check("boot: its sorts = model.ts isRankSort's; any other address = the plain list", [[...E.SAVED_EARLY_RANKS], E.savedEarlyListUrl("?sort=posted&type=reel")], [model.SORTS.filter(model.isRankSort), E.SAVED_EARLY_LIST_URL]);
  check("boot: no `this`, no sloppy-only code (strict module)", /\bthis\b/.test(E.SAVED_EARLY_BOOT), false);
}

// ── taken once, only for its exact key, only while young
{
  const U = E.SAVED_EARLY_LIST_URL;
  const listHost = (at = 1000, key: unknown = U): Record<string, unknown> => ({ [K.list]: Promise.resolve(LIST_OK), [K.listAt]: at, [K.listKey]: key });
  const h = listHost();
  check("list take: the first take of its key gets it", !!E.takeSavedListEarly(U, h, 1500), true);
  check("list take: the second gets nothing", E.takeSavedListEarly(U, h, 1600), null);
  check("list take: none there → null (and the mark is set)", (() => { const e: Record<string, unknown> = {}; return [E.takeSavedListEarly(U, e, 0), e[K.listTaken]]; })(), [null, true]);
  const other = listHost();
  check("list take: another key (a folder, sub-folders, another page) → null, and dropped", [E.takeSavedListEarly(E.savedListUrl("f", true, { limit: 60 }), other, 1500), other[K.list], other[K.listKey], E.takeSavedListEarly(U, other, 1500)], [null, undefined, undefined, null]);
  check("list take: a key one character off → null", E.takeSavedListEarly(U, listHost(1000, `${U}0`), 1500), null);
  check("list take: no key → null", E.takeSavedListEarly(U, { [K.list]: Promise.resolve(LIST_OK), [K.listAt]: 1000 }, 1500), null);
  check("list take: not a promise → null", E.takeSavedListEarly(U, { [K.list]: LIST_OK, [K.listAt]: 1000, [K.listKey]: U }, 1500), null);
  check("list age: at the bound it is taken", !!E.takeSavedListEarly(U, listHost(1000), 1000 + E.SAVED_EARLY_MAX_MS), true);
  const old = listHost(1000);
  check("list age: older → dropped and cleared", [E.takeSavedListEarly(U, old, 1001 + E.SAVED_EARLY_MAX_MS), old[K.list], old[K.listAt], old[K.listKey]], [null, undefined, undefined, undefined]);
  check("list age: no start time / one in the future → dropped", [E.takeSavedListEarly(U, listHost(undefined as unknown as number), 5), E.takeSavedListEarly(U, listHost(9000), 5)], [null, null]);
  check("age: the bound is 10 s", E.SAVED_EARLY_MAX_MS, 10_000);
  const t: Record<string, unknown> = { [K.tree]: Promise.resolve(TREE_OK), [K.treeAt]: 1000 };
  check("tree take: once, then nothing; the mark is set", [!!E.takeSavedTreeEarly(t, 1500), E.takeSavedTreeEarly(t, 1600), t[K.treeTaken]], [true, null, true]);
  check("tree age: older → dropped; at the bound → taken", [E.takeSavedTreeEarly({ [K.tree]: Promise.resolve(1), [K.treeAt]: 1000 }, 1001 + E.SAVED_EARLY_MAX_MS), !!E.takeSavedTreeEarly({ [K.tree]: Promise.resolve(1), [K.treeAt]: 1000 }, 1000 + E.SAVED_EARLY_MAX_MS)], [null, true]);
  const split: Record<string, unknown> = { ...listHost(), [K.tree]: Promise.resolve(TREE_OK), [K.treeAt]: 1000 };
  E.takeSavedListEarly(U, split, 1500);
  check("takes are apart: the list's take leaves the tree for its own", [!!E.takeSavedTreeEarly(split, 1500), split[K.treeTaken]], [true, true]);
  const d: Record<string, unknown> = { ...listHost(), [K.tree]: Promise.resolve(TREE_OK), [K.treeAt]: 1000 };
  E.dropSavedEarly(d);
  check("drop (a write, sign-out): both cleared, both marks set, a take after it gets nothing", [d[K.list], d[K.listAt], d[K.listKey], d[K.tree], d[K.treeAt], d[K.listTaken], d[K.treeTaken], E.takeSavedListEarly(U, d, 1500), E.takeSavedTreeEarly(d, 1500)], [undefined, undefined, undefined, undefined, undefined, true, true, null, null]);
  check("no window (the server) → null, no throw", [E.takeSavedListEarly(U, undefined), E.takeSavedTreeEarly(undefined), E.dropSavedEarly(undefined)], [null, null, undefined]);
}

// ── the shapes, and the fallback: only a clean answer is used
{
  check("list shape: a page", E.isSavedListAnswer(LIST_OK), true);
  check("list shape: no outputs field is still a page", E.isSavedListAnswer({ entries: [], offset: 0, limit: 60 }), true);
  for (const [label, v] of [["null", null], ["an error answer", { error: "Not signed in" }], ["the 503 body", { error: "x", setup: true }], ["entries not a list", { entries: {}, offset: 0, limit: 60 }], ["no offset", { entries: [], limit: 60 }], ["limit a string", { entries: [], offset: 0, limit: "60" }], ["outputs not a list", { entries: [], offset: 0, limit: 60, outputs: 3 }], ["an array", []], ["the tree", TREE_OK]] as const)
    check(`list shape: ${label} → no`, E.isSavedListAnswer(v), false);
  check("tree shape: a tree", E.isSavedTreeAnswer(TREE_OK), true);
  for (const [label, v] of [["null", null], ["an error answer", { error: "x" }], ["folders not a list", { folders: 1, reels: 0, folder_count: 0 }], ["no reels", { folders: [], folder_count: 0 }], ["no folder_count", { folders: [], reels: 0 }], ["the list", LIST_OK], ["an array", []]] as const)
    check(`tree shape: ${label} → no`, E.isSavedTreeAnswer(v), false);
  let reads = 0;
  const read = async () => {
    reads++;
    return "fresh";
  };
  check("or: a clean answer is used, no read", [await E.savedEarlyOr(Promise.resolve(LIST_OK), E.isSavedListAnswer, read), reads], [LIST_OK, 0]);
  for (const [label, p] of [["null (401 / 503 / offline)", Promise.resolve(null)], ["a wrong shape", Promise.resolve(TREE_OK)], ["a rejecting promise", Promise.reject(new Error("x"))]] as const) {
    reads = 0;
    check(`or: ${label} → the page's own read`, [await E.savedEarlyOr(p, E.isSavedListAnswer, read), reads], ["fresh", 1]);
  }
  reads = 0;
  check("or: none → the page's own read", [await E.savedEarlyOr(null, E.isSavedTreeAnswer, read), reads], ["fresh", 1]);
}

// ── one builder: the page's URLs are savedListUrl's (as readSavedList built them before)
{
  const legacy = (folder: string | null, recursive: boolean, page: { offset?: number; limit?: number } = {}) =>
    `/api/saved/items?${new URLSearchParams({ ...(folder ? { folder } : {}), ...(recursive ? { recursive: "1" } : {}), ...(page.offset ? { offset: String(page.offset) } : {}), ...(page.limit ? { limit: String(page.limit) } : {}) }).toString()}`;
  const cases: [string | null, boolean, { offset?: number; limit?: number }][] = [[null, false, {}], [null, false, { limit: 60 }], ["f1", true, { offset: 60, limit: 1000 }], ["f1", false, { offset: 0, limit: 200 }], [null, true, { limit: 200 }]];
  check("builder: savedListUrl = the URLs readSavedList built before (5 cases)", cases.map((c) => E.savedListUrl(...c)), cases.map((c) => legacy(...c)));
  const model = await import("@/lib/saved/model");
  check("builder: the boot's first page is model.ts LIST_PAGE (the page's first read asks max(LIST_PAGE, 0))", [E.SAVED_EARLY_LIMIT, E.SAVED_EARLY_LIST_URL], [model.LIST_PAGE, E.savedListUrl(null, false, { limit: Math.min(model.LIST_MAX, Math.max(model.LIST_PAGE, 0)) })]);
}

// ── W1: the press warmer
{
  const LIST = E.SAVED_EARLY_LIST_URL;
  const T0 = 1_800_000_000_000;
  const ans: Record<string, unknown> = { [LIST]: LIST_OK, [E.SAVED_FOLDERS_URL]: TREE_OK };
  const reader = () => {
    const asked: string[] = [];
    return { asked, read: (u: string) => (asked.push(u), Promise.resolve(ans[u] ?? null)) };
  };
  let host: Record<string, unknown> = {};
  let r = reader();
  check("W1 a press on /saved starts the boot's two reads into its slots (the press's time and key, taken marks cleared)", [
    E.warmSavedEarly("", host, T0, r.read), r.asked, host[K.listAt], host[K.listKey], host[K.listTaken], host[K.treeAt], host[K.treeTaken],
  ], [{ list: true, tree: true }, [LIST, E.SAVED_FOLDERS_URL], T0, LIST, false, T0, false]);
  check("W1 the click after the pointerdown (or a double press) within 10 s: no second pair", [E.warmSavedEarly("", host, T0 + 100, r.read), E.warmSavedEarly("?sort=new", host, T0 + E.SAVED_EARLY_MAX_MS, r.read), r.asked.length], [{ list: false, tree: false }, { list: false, tree: false }, 2]);
  const lp = E.takeSavedListEarly(LIST, host, T0 + 450);
  const tp = E.takeSavedTreeEarly(host, T0 + 450);
  check("W1 the page's first pass takes them as a document load's", [await lp, await tp], [LIST_OK, TREE_OK]);
  check("W1 taken once", [E.takeSavedListEarly(LIST, host, T0 + 460), E.takeSavedTreeEarly(host, T0 + 460)], [null, null]);
  check("W1 a later press (the page left, Saved pressed again) warms again", [E.warmSavedEarly("", host, T0 + 5_000, r.read), r.asked.length, host[K.listTaken], host[K.treeTaken]], [{ list: true, tree: true }, 4, false, false]);

  host = {};
  r = reader();
  for (const q of ["?folder=0b6c1c8e-1111-4111-8111-111111111111", "?folder=trash", "?a=1&folder="]) check(`W1 a folder / Trash link warms nothing (${q})`, [E.warmSavedEarly(q, host, T0, r.read), r.asked, Object.keys(host)], [{ list: false, tree: false }, [], []]);
  check("W1 no window: nothing", E.warmSavedEarly("", undefined, T0, r.read), { list: false, tree: false });

  // an old answer never goes through: a stale slot, another key's, a taken one — each written fresh at the press
  host = { [K.list]: Promise.resolve({ old: 1 }), [K.listAt]: T0 - E.SAVED_EARLY_MAX_MS - 1, [K.listKey]: LIST, [K.tree]: Promise.resolve({ old: 1 }), [K.treeAt]: T0 - E.SAVED_EARLY_MAX_MS - 1 };
  r = reader();
  check("W1 a stale slot (past 10 s) is dropped and written fresh", [E.warmSavedEarly("", host, T0, r.read), host[K.listAt], await E.takeSavedListEarly(LIST, host, T0 + 300), await E.takeSavedTreeEarly(host, T0 + 300)], [{ list: true, tree: true }, T0, LIST_OK, TREE_OK]);
  host = { [K.list]: Promise.resolve({ old: 1 }), [K.listAt]: T0 - 50, [K.listKey]: "/api/saved/items?recursive=1&limit=60" };
  r = reader();
  check("W1 a young slot of ANOTHER key is dropped and written fresh", [E.warmSavedEarly("", host, T0, r.read).list, host[K.listKey], await E.takeSavedListEarly(LIST, host, T0 + 300)], [true, LIST, LIST_OK]);
  host = { [K.listTaken]: true, [K.treeTaken]: true };
  r = reader();
  check("W1 after the document's take (marks set, slots empty) a press warms, its marks cleared", [E.warmSavedEarly("", host, T0, r.read), host[K.listTaken], host[K.treeTaken]], [{ list: true, tree: true }, false, false]);
  check("W1 a press that never arrives: the reads age out (a take past 10 s gets nothing)", [E.takeSavedListEarly(LIST, host, T0 + E.SAVED_EARLY_MAX_MS + 1), E.takeSavedTreeEarly(host, T0 + E.SAVED_EARLY_MAX_MS + 1)], [null, null]);
  host = {};
  E.warmSavedEarly("", host, T0, reader().read);
  check("W1 the page's first read for another key (subfolders on) does not take it", E.takeSavedListEarly("/api/saved/items?recursive=1&limit=60", host, T0 + 300), null);
  host = {};
  E.warmSavedEarly("", host, T0, reader().read);
  E.dropSavedEarly(host);
  check("W1 a write / sign-out after the press drops both", [E.takeSavedListEarly(LIST, host, T0 + 300), E.takeSavedTreeEarly(host, T0 + 300)], [null, null]);
  host = {};
  const boom = (u: string): Promise<unknown> => {
    if (u === LIST) throw new Error("sync");
    return Promise.reject(new Error("async"));
  };
  check("W1 never throws, never rejects: a failing read is null (the page then reads itself)", [E.warmSavedEarly("", host, T0, boom), await E.takeSavedListEarly(LIST, host, T0 + 1), await E.takeSavedTreeEarly(host, T0 + 1)], [{ list: true, tree: true }, null, null]);

  // the shell's row: the warmer mechanism's press rule (warmOf) and the "/saved" row on a real (fake) window
  const g = globalThis as Record<string, unknown>;
  const hadWindow = "window" in g;
  const oldWindow = g.window;
  const oldFetch = g.fetch;
  const win: Record<string, unknown> = {};
  const got: string[] = [];
  g.window = win;
  g.fetch = (u: string) => (got.push(String(u)), Promise.resolve({ ok: true, json: async () => ans[String(u)] ?? null }));
  try {
    const { warmOf, WARMERS } = await import("@/components/shell/warmers");
    const O = "https://www.ascensuslab.com";
    const KEYS = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false };
    const press = (href: string, pathname = "/library", type = "pointerdown") => warmOf({ type, pointerType: "mouse", ...KEYS }, { href: new URL(href, O).href }, { origin: O, pathname });
    const hit = press("/saved");
    check("W1 row: a mouse press on /saved from another page is the Saved row", [!!hit, hit?.warm === WARMERS["/saved"]], [true, true]);
    check("W1 row: the page already on screen never warms", [press("/saved", "/saved"), press("/saved?folder=x", "/saved")], [null, null]);
    check("W1 row: Trash is its own page (no warmer)", press("/trash"), null);
    hit!.warm(hit!.url, "acc~me");
    const click = warmOf({ type: "click", ...KEYS }, { href: `${O}/saved` }, { origin: O, pathname: "/library" });
    click!.warm(click!.url, "acc~me");
    check("W1 row: pointerdown + click = one pair of GETs, into the slots", [got, win[K.listKey], typeof win[K.listAt]], [[LIST, E.SAVED_FOLDERS_URL], LIST, "number"]);
    check("W1 row: the page takes the warm answer", await E.takeSavedListEarly(LIST, win as never), LIST_OK);
    const f = press("/saved?folder=0b6c1c8e-1111-4111-8111-111111111111");
    const before = got.length;
    f!.warm(f!.url, "acc~me");
    check("W1 row: a folder link's press warms nothing", got.length - before, 0);

    // a write in flight when the press warms: its answer drops what the press read (it started before the write landed)
    const S = await import("@/components/saved/useSaved");
    let land: (v: unknown) => void = () => {};
    g.fetch = (u: string, init?: { method?: string }) => {
      if (init?.method && init.method !== "GET") return new Promise((z) => (land = z));
      got.push(String(u));
      return Promise.resolve({ ok: true, json: async () => ans[String(u)] ?? null });
    };
    for (const k of Object.keys(win)) delete win[k];
    const w = S.createSavedFolder("New", null).catch(() => null);
    const atStart = [win[K.listTaken], win[K.list]];
    E.warmSavedEarly("", win as never);
    const warmed = typeof (win[K.list] as Promise<unknown> | undefined)?.then === "function";
    land({ ok: true, status: 200, json: async () => ({ id: "f1", path: "New" }) });
    await w;
    check("W1 a write drops the slots at its start, and again when it answers (a press during it read too early)", [atStart, warmed, E.takeSavedListEarly(LIST, win as never), E.takeSavedTreeEarly(win as never)], [[true, null], true, null, null]);
  } finally {
    if (hadWindow) g.window = oldWindow;
    else delete g.window;
    g.fetch = oldFetch;
  }
}

// ── the wiring
{
  const hook = src("src/components/saved/useSaved.ts");
  const page = src("src/components/saved/SavedPage.tsx");
  check("wiring: readSavedList builds with savedListUrl; readSavedFirst takes the early page for its own URL, else the same read", [
    /export const readSavedList = \([^)]*\) =>\s*call<ListAnswer>\(savedListUrl\(folder, recursive, page\)\);/.test(hook),
    /const url = savedListUrl\(folder, recursive, page\);\s*return savedEarlyOr\(takeSavedListEarly\(url\), isSavedListAnswer, \(\) => call<ListAnswer>\(url\)\);/.test(hook),
    hook.includes("`/api/saved/items?"),
  ], [true, true, false]);
  check("wiring: the tree's read takes the early tree once, else the same read", /inflight = savedEarlyOr\(takeSavedTreeEarly\(\), isSavedTreeAnswer, \(\) => call<TreeAnswer>\(SAVED_FOLDERS_URL\)\)/.test(hook), true);
  // REPIN W1: the write drops them at its start (as before) AND when it answers (a press may have warmed meanwhile)
  // REPIN F2: through dropEarly — Saved's early reads AND All generations' early first screen (lib/early/feedEarly.ts)
  check("wiring: every write through these routes drops the early reads first and again when it answers (call with a method other than GET)", [
    /async function call<T>\(url: string, init\?: RequestInit\): Promise<T> \{\n(?:\s*\/\/[^\n]*\n)*\s*const write = !!init\?\.method && init\.method !== "GET";\s*if \(write\) dropEarly\(\);\s*try \{/.test(hook),
    /\} finally \{\s*if \(write\) dropEarly\(\);\s*\}\s*\}/.test(hook),
    /const dropEarly = \(\) => \{\s*dropSavedEarly\(\);\s*dropFeedEarly\(\);\s*\};/.test(hook),
  ], [true, true, true]);
  const firstAt = page.indexOf("readSavedFirst(url.folder, sub, { limit: Math.min(LIST_MAX, Math.max(LIST_PAGE, keep)) })");
  check("wiring: the page's own window read is readSavedFirst; the next pages stay readSavedList (no early page there)", [
    firstAt > 0, (page.match(/readSavedFirst\(/g) ?? []).length, page.includes("readSavedList(url.folder, sub, { offset: data.offset + data.limit, limit })"),
  ], [true, 1, true]);
  const l = src("src/app/layout.tsx");
  const modAt = l.indexOf('<script type="module" async dangerouslySetInnerHTML={{ __html: SAVED_EARLY_BOOT }} />');
  const plainAt = l.search(/<script dangerouslySetInnerHTML=/);
  check("wiring: the layout runs the boot as an async module, once, in the body ahead of every plain inline script", [
    modAt > l.indexOf("<body"), plainAt > modAt, (l.match(/__html: SAVED_EARLY_BOOT/g) ?? []).length,
  ], [true, true, 1]);
  const menu = src("src/components/shell/AccountMenu.tsx");
  const so = menu.slice(menu.indexOf("async function signOut()"), menu.indexOf('router.push("/login")', menu.indexOf("async function signOut()")));
  check("wiring: sign-out drops Saved's early reads, after the Supabase sign-out", [/await createClient\(\)\.auth\.signOut\(\);/.test(so), /\n\s*dropSavedEarly\(\);/.test(so)], [true, true]);
  const e = src("src/lib/early/savedEarly.ts");
  check("wiring: savedEarly.ts imports nothing (the root layout, a server component, imports it)", /^import /m.test(e), false);
  check("wiring W1: the shell's \"/saved\" row warms through warmSavedEarly with the link's query", /^\s*"\/saved": \(url\) => \{\s*warmSavedEarly\(url\.search\);\s*\},/m.test(src("src/components/shell/warmers.ts")), true);
}

console.log(`saved-early golden: ${ok} ok, ${bad} failing`);
if (bad) process.exit(1);
