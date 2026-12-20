// Trending view golden (OP6, 2026-12-07 — lib/trending/view.ts; brief /mnt/project-files/audit-1207/op6-…): offline,
// pure. The server's view must show what the page showed when it read the whole kind and computed it in the browser.
//   (a) the light row: a stored agency row read through the light paths (stored.ts LIGHT_KEYS → lightItemRow) reads, in
//       every field the filters, counts and order touch, as the full row does (itemOut) — media and caption aside
//   (b) parity: a fixture of 360 items (reels + carousels; marks for two characters through the trend key and through
//       the original post's URL; done only through models_done; the agency's own "done"; no stats; stats with and
//       without a multiplier; members, followed profiles and nobody as Added by; five regions incl. a lower-case and an
//       empty one) — for every kind × sort × Status × character × filter set, viewOf over the LIGHT items gives the
//       tiles, their order, To do · N, tracked / recreated, the regions, the tags, the Added by choices and the kind's
//       count the page computes over the FULL items (reelRowsOf with the profiles, filterRows, todoCount, countsOf, …)
//   (c) a list the source did not order (the mock, the agency): the page's own sort stands, the same both ways
//   (d) the browser's side (components/trending/viewModel.ts, PR 2): a quiet refresh keeps the tiles' places (a gone one
//       leaves, a new one at the end), the drawable prefix passes an id gone since, the next read skips held and gone
//       ids, an unchanged item keeps its identity (its tile does not redraw); the page re-filtering the held tiles with
//       the same rule keeps the server's list as it is
//                                                                    npm run trending:view-golden   (exit 0 = N/N OK)
import { itemOut, lightItemRow, type StoredItemRow } from "@/lib/trending/stored";
import { orderIds, LIST_SORTS, type OrderRow } from "@/lib/trending/order";
import { keysOfItem } from "@/lib/trending/marks";
import { VIEW_CHANGED_CAP, VIEW_SINCE_OVERLAP_MS, changedSince, libraryQueryOf, libraryViewOf, viewOf, type TrendingViewSummary } from "@/lib/trending/view";
import {
  addedChoices,
  countsOf,
  filterRows,
  ourCharactersOf,
  reelRowsOf,
  regionsOf,
  todoCount,
  topTags,
  type MarkLite,
  type TrFilters,
  type TrStatus,
  type TrWindow,
} from "@/components/trending/trendingModel";
import type { TrendingItem, TrendingProfile } from "@/lib/trending/types";
import * as TM from "@/components/trending/trendingModel";
import { drawable, keptOrder, loadedCount, nextToLoad, shortOfScreen, summaryWhileRead, wantsWhole, withFresh } from "@/components/trending/viewModel";

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) pass++;
  else {
    fail++;
    if (fail <= 20) console.log(`FAIL ${name}\n  got  ${g.slice(0, 400)}\n  want ${w.slice(0, 400)}`);
  }
}
const section = (s: string) => console.log(`· ${s}`);

// ── the fixture ──
const NOW = Date.parse("2026-12-07T12:00:00Z");
let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)];
const iso = (msAgo: number) => new Date(NOW - msAgo).toISOString();
const DAY = 86_400_000;

const TAGS = ["grwm", "gym", "beach", "uni", "car", "mirror", "dance", "pov"];
const COUNTRIES = ["US", "FR", "de", "", "GB"];
const ADDED = [{ id: "m-1", name: "Adam Smith" }, { id: "m-2", name: "Bea" }, { id: "profile:@lena.k", name: "Followed" }, { id: "profile:@sam", name: "Followed" }, null];
const NAMES = ["Aria", "Elena", "Someone Else"];

type Stored = { row: StoredItemRow; raw: Record<string, unknown> };
const stored: Stored[] = [];
for (let k = 0; k < 360; k++) {
  const type = k % 4 === 3 ? "carousel" : "reel";
  const network = k % 5 === 0 ? "tiktok" : "instagram";
  const code = `C${k.toString(36).padStart(4, "0")}${k % 7 === 0 ? "_x" : ""}`;
  const id = k % 11 === 0 ? `profile:instagram:${code}` : `${network}:${code}`;
  // two items in the same second (the tie-break), the rest spread over 60 days
  const created = k === 5 || k === 6 ? iso(3 * DAY) : iso(Math.floor(rnd() * 60 * DAY));
  const hasStats = k % 9 !== 0;
  const stats = hasStats
    ? {
        views: Math.floor(rnd() * 2_000_000),
        likes: Math.floor(rnd() * 90_000),
        comments: Math.floor(rnd() * 900),
        shares: k % 3 ? Math.floor(rnd() * 500) : null,
        saves: Math.floor(rnd() * 400),
        ...(k % 4 ? { viral_multiplier: Math.round(rnd() * 120) / 10 } : {}),
        ...(k % 6 ? { posted_at: iso(Math.floor(rnd() * 45 * DAY)) } : {}),
      }
    : undefined;
  const raw: Record<string, unknown> = {
    id,
    type,
    network,
    country: pick(COUNTRIES),
    status: k % 13 === 0 ? "done" : "todo",
    author_handle: `@author${k % 17}`,
    original_url: k % 2 ? `https://www.instagram.com/reel/${code}/` : "",
    caption: `caption ${k}`,
    tags: [...new Set([pick(TAGS), ...(k % 3 ? [pick(TAGS)] : [])])].map((slug) => ({ slug, name: slug })),
    models: k % 8 === 0 ? [] : [pick(NAMES)],
    models_done: k % 10 === 0 ? ["Elena"] : k % 15 === 0 ? ["aria"] : [],
    ...(ADDED[k % ADDED.length] ? { added_by: ADDED[k % ADDED.length] } : {}),
    created_at: created,
    updated_at: iso(Math.floor(rnd() * 2 * DAY)),
    source: k % 11 === 0 ? "telegram" : "agency",
    ...(k % 12 === 0 ? { profile: { handle: "lena.k" } } : {}),
    ...(k % 14 === 0 ? { profile_models: ["Aria"] } : {}),
    ...(stats ? { stats } : {}),
    media: type === "reel" ? [{ kind: "video", url: `https://cdn.example/${code}.mp4`, poster_url: null, duration: 9 }] : [1, 2, 3].map((n) => ({ kind: "image", url: `https://cdn.example/${code}-${n}.jpg` })),
  };
  stored.push({
    raw,
    row: {
      id,
      raw,
      files: null,
      // the write-through columns (a few differ from the raw, as after a mark through the app)
      status: k % 13 === 0 || k % 29 === 0 ? "done" : "todo",
      models_done: k % 10 === 0 ? ["Elena"] : k % 15 === 0 ? ["aria"] : k % 31 === 0 ? ["Aria"] : [],
      source: raw.source as string,
      profile_handle: null,
      profile_models: k % 19 === 0 ? ["Elena"] : null,
      agency_created_at: created,
    },
  });
}

/** what PostgREST answers for the light columns: each key's JSON path, null when the row lacks it */
const LIGHT = ["id", "type", "network", "country", "status", "author_handle", "original_url", "tags", "model", "models", "models_done", "added_by", "created_at", "updated_at", "source", "profile", "profile_models", "stats"];
const lightOf = (s: Stored): Parameters<typeof lightItemRow>[0] => {
  const { row } = s;
  const paths = Object.fromEntries(LIGHT.map((k) => [`r_${k}`, (s.raw as Record<string, unknown>)[k] ?? null]));
  return { id: row.id, agency_created_at: row.agency_created_at, status: row.status, models_done: row.models_done, source: row.source, profile_handle: row.profile_handle, profile_models: row.profile_models, ...paths };
};

// ── (a) the light row ──
section("(a) the light row reads as the full row (but media and caption)");
const strip = (it: TrendingItem | null) => (it ? { ...it, media: [], caption: null } : null);
for (const s of stored) check(`light ${s.row.id}`, strip(itemOut(lightItemRow(lightOf(s)))), strip(itemOut(s.row)));

// ── the two ways ──
const chars = ourCharactersOf([
  { id: "char-a", name: "Aria v3", agency_names: ["Aria", "aria v2"] },
  { id: "char-b", name: "Elena", agency_names: ["Elena"] },
  { id: "char-c", name: "Nobody" },
]);
const marks: MarkLite[] = [];
stored.forEach((s, k) => {
  const item = itemOut(s.row)!;
  const keys = keysOfItem(item);
  // A: through the trend key; B: through the post's URL key (when it has one); some for both
  if (k % 7 === 1) marks.push({ source_key: keys[keys.length - 1], character_id: "char-a", run_id: k % 2 ? `run-${k}` : null, marked_at: iso(k * 1000) });
  if (k % 5 === 2 && keys.length > 1) marks.push({ source_key: keys[0], character_id: "char-b", run_id: null, marked_at: iso(k * 1000) });
  if (k % 23 === 0) marks.push({ source_key: keys[0], character_id: "char-a", run_id: "run-x", marked_at: iso(k * 1000) });
});
// the page's profiles (only the For chip reads them — the view passes none)
const profiles: TrendingProfile[] = [{ handle: "lena.k", name: "Lena", avatar_url: null, network: "instagram", country: "FR", reel_count: 3, post_count: 1, last_check_at: null, status: "ready", expected_count: null, models: ["Elena"] }];

const orderRowOf = (r: StoredItemRow): OrderRow => ({ id: r.id, agency_created_at: r.agency_created_at, stats: (r.raw as Record<string, unknown>).stats });

/** TODAY: the stored list's order over its order columns, its pages read whole by the page, then the page's own functions */
function today(type: "reel" | "carousel", f: TrFilters) {
  const sort = TM.trSortOf(f);
  const kind = stored.filter((s) => (s.raw.type as string) === type).map((s) => s.row);
  const by = new Map(kind.map((r) => [r.id, r]));
  const items = orderIds(kind.map(orderRowOf), sort, { now: NOW }).map((id) => itemOut(by.get(id)!)!);
  const rows = reelRowsOf(items, chars, profiles, marks);
  const c = f.character ? (chars.find((x) => x.id === f.character) ?? null) : null;
  const shown = filterRows(rows, f, c, true, NOW);
  return {
    ids: shown.map((r) => r.item.id),
    summary: { total: rows.length, shown: shown.length, todo: todoCount(rows, f, c, NOW), ...countsOf(rows, NOW), countries: regionsOf(rows.map((r) => r.item.country)), tags: topTags(rows), added: addedChoices(rows) },
  };
}
/** THE VIEW: stored.ts index's steps over the light rows (order.ts over the light stats, lightItemRow, itemOut), viewOf */
function view(type: "reel" | "carousel", f: TrFilters) {
  const sort = TM.trSortOf(f);
  const light = stored.filter((s) => (s.raw.type as string) === type).map(lightOf);
  const by = new Map(light.map((r) => [r.id, r]));
  const ids = orderIds(light.map((r) => ({ id: r.id, agency_created_at: r.agency_created_at, stats: r.r_stats })), sort, { now: NOW });
  const items = ids.map((id) => itemOut(lightItemRow(by.get(id)!))!);
  return viewOf({ items, sorted: sort }, f, chars, marks, NOW);
}

// ── (b) parity ──
section("(b) parity over every kind × sort × Status × character × filter set");
const SETS: { name: string; f: Partial<TrFilters> }[] = [
  { name: "none", f: {} },
  { name: "country US", f: { country: "US" } },
  { name: "country DE (stored lower-case)", f: { country: "DE" } },
  { name: "network tiktok", f: { network: "tiktok" } },
  { name: "two tags", f: { tags: ["gym", "pov"] } },
  { name: "added by a member", f: { addedBy: "m-1" } },
  { name: "added by a profile", f: { addedBy: "profile:@lena.k" } },
  { name: "added by any profile", f: { addedBy: "profile" } },
  { name: "window week", f: { win: "week" as TrWindow } },
  { name: "window day", f: { win: "day" as TrWindow } },
  { name: "everything", f: { country: "FR", network: "instagram", tags: ["grwm", "beach", "uni"], win: "month" as TrWindow } },
];
let combos = 0;
let nonEmpty = 0;
for (const type of ["reel", "carousel"] as const)
  // RA1 (2026-12-12): no sort = the tab's default (Recently added)
  for (const sort of [undefined, ...LIST_SORTS])
    for (const status of ["todo", "done", "all"] as TrStatus[])
      for (const character of [null, "char-a", "char-b", "char-unknown"])
        for (const set of SETS) {
          const f: TrFilters = { type, country: null, status, network: null, tags: [], character, addedBy: null, ...(sort ? { sort } : {}), ...set.f };
          const want = today(type, f);
          const got = view(type, f);
          combos++;
          if (want.ids.length) nonEmpty++;
          check(`${type} ${sort ?? "default"} ${status} ${character ?? "all"} ${set.name}`, got, want);
        }
console.log(`  ${combos} combinations, ${nonEmpty} with tiles`);
// the fixture reaches what it claims to
const reels = today("reel", { type: "reel", country: null, status: "all", network: null, tags: [], character: "char-b", addedBy: null });
check("fixture: done for B through the post URL and models_done", reels.summary.todo < reels.summary.total, true);
check("fixture: tags and added choices", [reels.summary.tags.length > 3, reels.summary.added.length >= 4], [true, true]);

// ── (c) an unordered list: the page sorts ──
section("(c) a list the source did not order");
for (const sort of LIST_SORTS)
  for (const status of ["todo", "all"] as TrStatus[]) {
    const f: TrFilters = { type: "reel", country: null, status, network: null, tags: [], character: "char-a", addedBy: null, sort };
    const items = stored.filter((s) => s.raw.type === "reel").map((s) => itemOut(s.row)!);
    const rows = reelRowsOf(items, chars, profiles, marks);
    const want = filterRows(rows, f, chars[0], false, NOW).map((r) => r.item.id);
    check(`unordered ${sort} ${status}`, viewOf({ items, sorted: null }, f, chars, marks, NOW).ids, want);
  }

// ── (d) the browser's side ──
section("(d) the browser's side: places kept, the prefix, the next read, identity");
check("keptOrder: places kept, gone leaves, new at the end", keptOrder(["a", "b", "c", "d"], ["e", "c", "a", "f"]), ["a", "c", "e", "f"]);
check("keptOrder: nothing changed", keptOrder(["a", "b"], ["a", "b"]), ["a", "b"]);
const it = (id: string, u = "2026-12-07T00:00:00Z") => ({ ...itemOut(stored[0].row)!, id, updated_at: u });
const held = new Map([["a", it("a")], ["b", it("b")], ["d", it("d")]]);
check("loadedCount: the prefix stops at the first not held", loadedCount(["a", "b", "c", "d"], held), 2);
check("drawable: stops at a not-read id, passes a gone one", [drawable(["a", "b", "c", "d"], held, new Set()).map((x) => x.id), drawable(["a", "b", "c", "d"], held, new Set(["c"])).map((x) => x.id)], [["a", "b"], ["a", "b", "d"]]);
check("nextToLoad: skips held and gone, at most n", [nextToLoad(["a", "b", "c", "d", "e", "f"], held, new Set(["e"]), 2), nextToLoad(["a", "b"], held, new Set())], [["c", "f"], []]);
const same = withFresh(held, [it("a"), it("b")]);
check("withFresh: an unchanged answer keeps the map (no redraw)", same === held, true);
const moved = withFresh(held, [it("a", "2026-12-07T01:00:00Z"), it("z")], false);
check("withFresh: a changed item replaced, its neighbours kept; addNew false leaves an unheld one out", [moved.get("a")!.updated_at, moved.get("b") === held.get("b"), moved.has("z")], ["2026-12-07T01:00:00Z", true, false]);
// the page draws the held prefix filtered again with the same rule (TrendingPage `shown`): the server's list stands
for (const sort of LIST_SORTS)
  for (const status of ["todo", "done", "all"] as TrStatus[]) {
    const f: TrFilters = { type: "reel", country: null, status, network: null, tags: ["gym", "pov", "grwm"], character: "char-b", addedBy: null, sort, win: "month" };
    const v = view("reel", f);
    const light = stored.filter((s) => s.raw.type === "reel");
    const byIdFull = new Map(light.map((s) => [s.row.id, itemOut(s.row)!]));
    const prefix = v.ids.slice(0, 60).map((id) => byIdFull.get(id)!);
    const again = filterRows(reelRowsOf(prefix, chars, profiles, marks), f, chars[1], true, NOW).map((r) => r.item.id);
    check(`re-filter of the held prefix ${sort} ${status}`, again, v.ids.slice(0, 60));
  }

section("(e) the read's edges (PR 226 review): Select mode after a failure, the numbers while a view is read, a short grid, since");
{
  const base = { select: true, hasMore: true, loadingMore: false, error: null as string | null };
  check("Select mode reads the whole view", wantsWhole(base), true);
  check("… not while a read runs, not when all is held, not out of Select", [wantsWhole({ ...base, loadingMore: true }), wantsWhole({ ...base, hasMore: false }), wantsWhole({ ...base, select: false })], [false, false, false]);
  check("… and never again after a failed read (no loop)", wantsWhole({ ...base, error: "HTTP 500" }), false);
  check("a grid shorter than the scroller + 800 px reads on by itself", [shortOfScreen({ scrollHeight: 900, clientHeight: 1800 }), shortOfScreen({ scrollHeight: 2600, clientHeight: 1800 }), shortOfScreen({ scrollHeight: 2601, clientHeight: 1800 })], [true, true, false]);
  const last: TrendingViewSummary = { total: 593, other: 87, shown: 412, todo: 233, tracked: 41, recreated: 9, countries: ["us"], tags: ["gym"], added: [] } as unknown as TrendingViewSummary;
  check("while a view is read: the last answer's numbers (same Type)", summaryWhileRead(last, "character=all", "status=done&character=all"), last);
  const sw = summaryWhileRead(last, "character=all", "type=carousels&character=all");
  check("… a Type switch swaps the two kinds' counts, the rest kept", [sw.total, sw.other, sw.todo, sw.tags], [87, 593, 233, ["gym"]]);
  check("… back to Reels swaps again", summaryWhileRead(sw, "type=carousels&character=all", "character=all").total, 593);
  check("… an unknown other count swaps nothing", summaryWhileRead({ ...last, other: null } as unknown as TrendingViewSummary, "character=all", "type=carousels&character=all").total, 593);
  const at = "2026-12-07T12:00:00.000Z";
  const ms = (d: number) => new Date(Date.parse(at) + d).toISOString();
  const its = [{ id: "a", updated_at: ms(-60_000) }, { id: "b", updated_at: ms(-VIEW_SINCE_OVERLAP_MS + 1) }, { id: "c", updated_at: at }, { id: "d", updated_at: ms(1) }];
  check("since: the ids updated after it, with the overlap (the same-instant row is not missed)", changedSince(its, at), ["b", "c", "d"]);
  check("since: none / unreadable → no list", [changedSince(its, null), changedSince(its, "x")], [undefined, undefined]);
  check("since: more than the cap → null (re-read all shown)", changedSince(Array.from({ length: VIEW_CHANGED_CAP + 1 }, (_, i) => ({ id: String(i), updated_at: ms(i + 1) })), at), null);
}

section("(f) PR 3: a followed profile's library on the same contract");
{
  // the library: the fixture's rows as one library (its items as a library page answers them: source profile)
  const libItems = (sort: "trending" | "newest" | "views" | "likes" | "trending_now") => {
    const light = stored.map(lightOf);
    const by = new Map(light.map((r) => [r.id, r]));
    const ids = orderIds(light.map((r) => ({ id: r.id, agency_created_at: r.agency_created_at, stats: r.r_stats })), sort, { now: NOW });
    return ids.map((id) => ({ ...itemOut(lightItemRow(by.get(id)!))!, source: "profile" as const }));
  };
  let n = 0;
  for (const sort of TM.LIB_SORT_ORDER as ("trending" | "newest" | "views" | "likes" | "trending_now")[])
    for (const status of ["todo", "done", "all"] as TrStatus[])
      for (const character of [null, "char-a", "char-b"])
        for (const win of ["all", "week", "month"] as TrWindow[]) {
          const items = libItems(sort);
          const f = { kind: "reels" as const, status, character, sort, win };
          const rows = reelRowsOf(items, chars, profiles, marks);
          const c = character ? (chars.find((x) => x.id === character) ?? null) : null;
          const want = TM.libRows(rows, f, c, true, NOW);
          const got = libraryViewOf({ items, sorted: sort }, f, chars, marks, NOW);
          n++;
          check(`library ${sort} ${status} ${character ?? "all"} ${win}`, [got.ids, got.summary.todo, got.summary.shown, got.summary.total], [
            want.map((r) => r.item.id),
            rows.filter((r) => TM.inWindow(r, win, NOW) && TM.statusOfRow(r, c) === "todo").length,
            want.length,
            rows.length,
          ]);
        }
  console.log(`  ${n} library combinations`);
  const items = libItems("newest");
  const withTrend = [...items, { ...items[0], id: "t:trend-in-library", source: "telegram" as const }];
  check("a row the agency calls a trend is never in a library (inLibrary, as the page read it)", libraryViewOf({ items: withTrend, sorted: "newest" }, { kind: "reels", status: "all", character: null, sort: "newest" }, chars, marks, NOW).ids.includes("t:trend-in-library"), false);
  // the query: the page's libSearch, and the profile's own character when the URL names none
  const given = TM.libViewSearch({ handle: "lena.k", network: "instagram" }, { kind: "posts", status: "todo", character: "11111111-1111-1111-1111-111111111111", sort: "views", win: "month" }, true);
  // repinned 2026-12-20 (DONE-GONE, contract §8e): the URL's status / window are no longer read (All, no Posted filter)
  check("query: the URL's character is sent (status / window ignored)", libraryQueryOf(new URLSearchParams(given)), { handle: "lena.k", network: "instagram", library: "posts", sort: "views", f: { kind: "posts", status: "all", character: "11111111-1111-1111-1111-111111111111", sort: "views" }, given: true });
  const auto = TM.libViewSearch({ handle: "lena.k" }, { kind: "reels", status: "all", character: "22222222-2222-2222-2222-222222222222" }, false);
  check("query: no character in the URL → none sent, the last used as `last` (the server tries the profile's own first)", [new URLSearchParams(auto).has("character"), libraryQueryOf(new URLSearchParams(auto))?.given, libraryQueryOf(new URLSearchParams(auto))?.f.character], [false, false, "22222222-2222-2222-2222-222222222222"]);
  check("query: a library is told from the Trending tab; highlights have no view", [libraryQueryOf(new URLSearchParams("character=all")), libraryQueryOf(new URLSearchParams("profile=lena.k&kind=highlights&character=all"))], [null, null]);
  check("query: a bad `last` is ignored", libraryQueryOf(new URLSearchParams("profile=lena.k&last=x'%3B"))?.f.character, null);
}

section("(g) SP-W5 4: where the view's time goes on the server (Server-Timing), the answer unchanged");
{
  const { readFileSync } = await import("node:fs");
  const V = (await import("@/lib/trending/view")) as Record<string, unknown>;
  const viewTimingOf = V.viewTimingOf as ((t: Record<string, number>) => string) | undefined;
  const timed = V.timed as (<T>(t: Record<string, number> | undefined, k: string, p: () => Promise<T>, now?: () => number) => Promise<T>) | undefined;
  check("viewTimingOf: each part measured, in the parts' order, ms to 0.1; nothing measured = empty", viewTimingOf ? [viewTimingOf({ saved: 4, gate: 12.34, index: 30.06, read: 50, other: Number.NaN }), viewTimingOf({})] : null, ["gate;dur=12.3, read;dur=50, index;dur=30.1, saved;dur=4", ""]);
  // SP-W5 13 REPIN (2026-12-12): + kept (the first page's ids read early, a count) and again (the ids they missed, read after)
  check("the parts: the gate, the read, round 1 (index, chars, marks, other), HD1 made, the view, round 2 (rows, copies, saved), kept, again, json, bytes", V.VIEW_TIMING_PARTS ?? null, ["gate", "read", "index", "chars", "marks", "made", "other", "view", "rows", "copies", "saved", "kept", "again", "json", "bytes"]);
  if (timed) {
    let clock = 0;
    const t: Record<string, number> = {};
    const got = await timed(t, "index", async () => "ok", () => (clock += 7));
    let threw = false;
    try {
      await timed(t, "chars", () => Promise.reject(new Error("boom")), () => (clock += 7));
    } catch {
      threw = true;
    }
    const none = await timed(undefined, "marks", async () => 3);
    check("timed: the answer passes through and its time is kept; a failure keeps none and still throws; no timings = the read as it was", [got, t, threw, none], ["ok", { index: 7 }, true, 3]);
  } else check("timed exists", false, true);
  const src = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
  const view = src("src/lib/trending/view.ts");
  const route = src("src/app/api/trending/view/route.ts");
  // SP-W5 13 REPIN: `other` is read beside both rounds (settled, met for the summary) — round 1 = the three the view needs
  check("readView: round 1 still side by side, each part timed; the other kind's count timed beside it",
    [/Promise\.all\(\[\s*timed\(t, "index", \(\) => indexOf\(source, f\.type, sort\)\),\s*timed\(t, "chars", \(\) => charactersOf\(accountId\)\),\s*timed\(t, "marks", \(\) => marksOf\(accountId\)\),\s*\]\)/.test(view),
      /const otherTotal = settled\(\s*timed\(t, "other", \(\) =>/.test(view), view.includes("summary: { ...v.summary, other: valueOf(await otherTotal) },")], [true, true, true]);
  // SP-W5 13 REPIN: round 2 = pagePartsOf (early for the remembered page, else after the view), timed either way
  check("readView: the view computed is timed; round 2 gets the timings", [/const v0 = performance\.now\(\);\s*const v = viewOf\(list, f, chars, marks, Date\.now\(\), made\);\s*if \(t\) t\.view = performance\.now\(\) - v0;/.test(view),
    view.includes("settled(pagePartsOf(accountId, known, source, t))") && view.includes("[await pagePartsOf(accountId, page, source, t)]")], [true, true]);
  check("withAccount: rows, copies and saved still side by side, each timed", /Promise\.all\(\[timed\(t, "rows", read\), timed\(t, "copies", \(\) => withCopies\(accountId, keys\)\), timed\(t, "saved", \(\) => withSaved\(accountId, keys\)\)\]\)/.test(view), true);
  check("a library's view: its reads timed the same way", [/Promise\.all\(\[timed\(t, "index", \(\) => libraryIndexOf\(source, q\)\), timed\(t, "chars", \(\) => charactersOf\(accountId\)\), timed\(t, "marks", \(\) => marksOf\(accountId\)\)\]\)/.test(view), view.includes("readLibraryView(accountId, sp, t)")], [true, true]);
  check("the route: the gate and the read timed, the same JSON body, Server-Timing on the answer, no route config", [
    /const t0 = performance\.now\(\);\s*const \{ user, refusal \} = await requireActiveUser\(\);\s*if \(!user\) return refusal;\s*const t: ViewTimings = \{ gate: performance\.now\(\) - t0 \};/.test(route),
    route.includes("const v = await timed(t, \"read\", () => readView(user.id, req.nextUrl.searchParams, t));"),
    route.includes('new NextResponse(body, { headers: { "Content-Type": "application/json", "Server-Timing": viewTimingOf(t) } })'),
    /export const (maxDuration|runtime|dynamic|revalidate|preferredRegion)\b/.test(route),
  ], [true, true, true, false]);
}

section("(h) SP-W5 6: a document load of /trending starts its view read with the document (early boot), the page takes it once");
{
  const vm = await import("node:vm");
  const { readFileSync } = await import("node:fs");
  type EarlyMod = {
    TRENDING_EARLY_BOOT: string; TRENDING_EARLY_KEYS: { answer: string; at: string; key: string; taken: string }; TRENDING_EARLY_MAX_MS: number;
    TRENDING_CHAR_KEY: string; trendingViewUrl: (qs: string, extra?: Record<string, string>) => string;
    takeTrendingEarly: (key: string, host?: Record<string, unknown>, now?: number) => Promise<unknown> | null;
    earlyViewOr: <T>(early: Promise<unknown> | null, read: () => Promise<T>) => Promise<T>;
  };
  const E = (await import("@/lib/early/trendingEarly").catch(() => null)) as EarlyMod | null;
  if (!E) {
    check("(h) lib/early/trendingEarly.ts exists", false, true);
  } else {
    const body = { ids: ["a"], truncated: false, items: [], summary: { todo: 0 }, asOf: null, source: "agency" };
    // the page's own key for a plain /trending (no query), with what this browser keeps as its last character
    const pageKey = (kept: string | null) => TM.trSearch(TM.readTrUrl(new URLSearchParams(""), kept && kept !== "all" ? kept : null).tr);
    const boot = async (o: { path?: string; search?: string; kept?: string | null; answer?: "ok" | "500" | "bad" | "throw" | "nofetch"; storage?: "throws"; win?: Record<string, unknown> }) => {
      const calls: { url: string; init: unknown }[] = [];
      const win = o.win ?? {};
      const fetch = (url: string, init: unknown) => {
        calls.push({ url, init });
        if (o.answer === "throw") return Promise.reject(new Error("offline"));
        if (o.answer === "500") return Promise.resolve({ ok: false, json: () => Promise.resolve({ error: "x" }) });
        if (o.answer === "bad") return Promise.resolve({ ok: true, json: () => Promise.reject(new SyntaxError("bad")) });
        return Promise.resolve({ ok: true, json: () => Promise.resolve(body) });
      };
      const localStorage = { getItem: (k: string) => { if (o.storage === "throws") throw new Error("denied"); return k === E.TRENDING_CHAR_KEY ? (o.kept ?? null) : null; } };
      const ctx: Record<string, unknown> = { location: { pathname: o.path ?? "/trending", search: o.search ?? "" }, window: win, localStorage, URLSearchParams, Date };
      if (o.answer !== "nofetch") ctx.fetch = fetch;
      let threw = false;
      try { vm.runInNewContext(`"use strict";${E.TRENDING_EARLY_BOOT}`, ctx); } catch { threw = true; }
      const p = win[E.TRENDING_EARLY_KEYS.answer] as Promise<unknown> | undefined;
      let value: unknown = "none";
      let rejected = false;
      if (p) await p.then((v) => (value = v === body ? "body" : v), () => (rejected = true));
      return { threw, calls, value, rejected, key: win[E.TRENDING_EARLY_KEYS.key], at: typeof win[E.TRENDING_EARLY_KEYS.at] };
    };
    const kepts = [null, "all", "8f0d5c2e-1111-4222-8333-944455556666", "x y&z=1"];
    const runs = await Promise.all(kepts.map((kept) => boot({ kept })));
    check("(h1) the boot on a plain /trending: the page's own key and URL (trSearch over readTrUrl with the kept last character), no-store, same-origin; its start time kept", [
      runs.map((r) => [r.key, r.calls.map((c) => c.url), r.value, r.at, r.threw]), runs[0].calls[0]?.init,
    ], [kepts.map((k) => [pageKey(k), [E.trendingViewUrl(pageKey(k))], "body", "number", false]), { cache: "no-store", credentials: "same-origin" }]);
    const none = await Promise.all([boot({ search: "?status=all" }), boot({ search: "?tile=ofm" }), boot({ path: "/trending/x" }), boot({ path: "/studio" }), boot({ answer: "nofetch" }), boot({ win: { [E.TRENDING_EARLY_KEYS.taken]: true } })]);
    check("(h1) no read: a query on the URL (its key is the page's to build), another path, no fetch, a boot that runs after the take", none.map((r) => [r.calls.length, r.value, r.key ?? null, r.threw]), Array(6).fill([0, "none", null, false]));
    const fails = await Promise.all([boot({ answer: "500" }), boot({ answer: "bad" }), boot({ answer: "throw" }), boot({ storage: "throws" })]);
    check("(h2) the boot never throws and never rejects: a 500, bad JSON, a network error → null; storage refused → the default key", fails.map((r) => [r.threw, r.rejected, r.value, r.key]), [[false, false, null, pageKey(null)], [false, false, null, pageKey(null)], [false, false, null, pageKey(null)], [false, false, "body", pageKey(null)]]);
    const K = E.TRENDING_EARLY_KEYS;
    const host = (key: string, at: unknown) => ({ [K.answer]: Promise.resolve(body), [K.at]: at, [K.key]: key }) as Record<string, unknown>;
    const h1 = host("character=all", 1000);
    const first = E.takeTrendingEarly("character=all", h1, 1500);
    const again = E.takeTrendingEarly("character=all", h1, 1600);
    const other = host("character=all", 1000);
    check("(h3) takeTrendingEarly: once (the keys cleared, the taken mark left), only for the same key and under 10 s; another key, older, from the future or no time → none (and dropped)", [
      !!first, again, h1[K.answer], h1[K.at], h1[K.key], h1[K.taken],
      E.takeTrendingEarly("character=abc", other, 1500), other[K.answer], other[K.taken],
      E.takeTrendingEarly("character=all", host("character=all", 1000), 11_001), E.takeTrendingEarly("character=all", host("character=all", 1000), 999), E.takeTrendingEarly("character=all", host("character=all", undefined), 1000),
      E.takeTrendingEarly("character=all", undefined), E.TRENDING_EARLY_MAX_MS,
    ], [true, null, undefined, undefined, undefined, true, null, undefined, true, null, null, null, null, 10_000]);
    let reads = 0;
    const read = async () => (reads++, "read");
    const used = await E.earlyViewOr(Promise.resolve(body), read);
    const n0 = reads;
    const fell = await Promise.all([E.earlyViewOr(Promise.resolve(null), read), E.earlyViewOr(Promise.resolve({ ids: "x" }), read), E.earlyViewOr(Promise.resolve({ ids: [], items: [] }), read), E.earlyViewOr(Promise.reject(new Error("x")), read), E.earlyViewOr(null, read)]);
    check("(h4) earlyViewOr: a clean view answer (ids, items, summary) is used with no read; null, a wrong shape, a rejection or none → the page's own read", [(used as unknown) === body, n0, fell, reads - n0], [true, 0, Array(5).fill("read"), 5]);
    check("(h4) one URL builder: the hook's reads and the boot's", [E.trendingViewUrl("character=all"), E.trendingViewUrl("character=all", { since: "t" }), E.trendingViewUrl("", { since: "t" }), E.trendingViewUrl("")], ["/api/trending/view?character=all", "/api/trending/view?character=all&since=t", "/api/trending/view?since=t", "/api/trending/view"]);
    const lay = readFileSync("src/app/layout.tsx", "utf8");
    const hook = readFileSync("src/components/trending/useTrendingView.ts", "utf8");
    const pg = readFileSync("src/components/trending/TrendingPage.tsx", "utf8");
    const modAt = lay.indexOf('<script type="module" async dangerouslySetInnerHTML={{ __html: TRENDING_EARLY_BOOT }} />');
    const plainAt = lay.search(/<script dangerouslySetInnerHTML=/);
    check("(h5) the wiring: the layout runs the boot once, as an async module ahead of every plain inline script; each reload offers the early read (taken once) and reads through the one URL builder; the page's view keys wait for its kept choices (no first read for the wrong character); the page keeps its last character under the boot's key", [
      modAt > lay.indexOf("<body") && plainAt > modAt && (lay.match(/__html: TRENDING_EARLY_BOOT/g) ?? []).length === 1 && !/\bthis\b/.test(E.TRENDING_EARLY_BOOT),
      /const v = await earlyViewOr\(takeTrendingEarly\(k\), \(\) => fetchView\(k, \{\}, ctl\.signal\)\);/.test(hook),
      /getJson<TrendingViewAnswer>\(trendingViewUrl\(qs, extra\), "The feed", signal\)/.test(hook),
      /useTrendingView\(view === "reels" && prefsRead \? trSearch\(url\.tr\) : null, active && view === "reels"\)/.test(pg),
      /useTrendingView\(view === "library" && prefsRead && profile && libKind !== "highlights" \?/.test(pg),
      /const CHAR_KEY = TRENDING_CHAR_KEY;/.test(pg), E.TRENDING_CHAR_KEY,
    ], [true, true, true, true, true, true, "rs.trending.character"]);
  }
}

section("(i) SP-W5 13: round 2 starts beside round 1 from the remembered first page; the answer is the read's own rows");
{
  const V = (await import("@/lib/trending/view")) as Record<string, unknown>;
  const setViewDeps = V.setViewDeps as ((d: unknown) => void) | undefined;
  const readView = V.readView as (a: string, sp: URLSearchParams, t?: Record<string, number>) => Promise<Record<string, unknown> | null>;
  const keyOf = V.firstPageKeyOf as ((a: string, sp: URLSearchParams) => string) | undefined;
  if (!setViewDeps || !keyOf) check("(i) readView's deps can be faked (setViewDeps) and the first page has a key (firstPageKeyOf)", false, true);
  else {
    type Row = Record<string, unknown>;
    const ACC = "aaaaaaaa-0000-4000-8000-000000000001";
    const ACC2 = "bbbbbbbb-0000-4000-8000-000000000002";
    const tick = () => new Promise((r) => setTimeout(r, 0));
    const deferred = () => {
      let open = () => {};
      const p = new Promise<void>((r) => (open = r));
      return { p, open };
    };
    // the world: the items (the fixture's, full), each account's copies and saved pointers; `ev` = each read's start and
    // the index's answer, in order
    const full = stored.map((s) => itemOut(s.row)).filter((i): i is TrendingItem => !!i);
    type World = { items: TrendingItem[]; copies: Row[]; saved: Row[]; holdIndex?: () => Promise<void> | null; holdOther?: () => Promise<void> | null; failRows?: (ids: string[]) => boolean; failIndex?: boolean };
    const ev: string[] = [];
    let w: World;
    const fakeDb = () => {
      const from = (table: string) => {
        const f: [string, string, unknown][] = [];
        let lim: number | null = null;
        const api: Record<string, unknown> = {};
        const self = () => api;
        for (const k of ["select", "order", "range", "not", "is", "neq", "gt", "or", "contains"]) api[k] = self;
        api.eq = (k: string, v: unknown) => (f.push(["eq", k, v]), api);
        api.in = (k: string, v: unknown) => (f.push(["in", k, v]), api);
        api.limit = (n: number) => ((lim = n), api);
        api.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => {
          const user = f.find(([op, k]) => op === "eq" && k === "user_id")?.[2];
          const ins = f.find(([op]) => op === "in");
          if (table !== "saved_items" || ins) ev.push(`${table}${user ? `@${user === ACC ? "A" : user === ACC2 ? "B" : user}` : ""}${ins ? `:${(ins[2] as unknown[]).length}` : ""}`);
          let rows: Row[] = table === "trending_copies" ? w.copies : table === "saved_items" ? w.saved : [];
          for (const [op, k, v] of f) rows = rows.filter((r) => (op === "eq" ? r[k] === v : (v as unknown[]).includes(r[k])));
          if (lim !== null) rows = rows.slice(0, lim);
          return Promise.resolve({ data: rows, error: null }).then(res, rej);
        };
        return api;
      };
      return { from } as unknown;
    };
    const fakeSource = () => ({
      kind: "agency",
      async index(q: { type: string; sort: string }) {
        ev.push("index");
        await (w.holdIndex?.() ?? null);
        if (w.failIndex) throw new Error("the index read failed");
        ev.push("index answered");
        return { items: w.items.filter((i) => i.type === q.type), sorted: q.sort };
      },
      async libraryIndex() {
        return null;
      },
      async libraryItems() {
        return null;
      },
      async getMany(ids: string[]) {
        ev.push(`rows:${ids.length}`);
        if (w.failRows?.(ids)) throw new Error("socket hang up");
        const by = new Map(w.items.map((i) => [i.id, i]));
        return new Map(ids.flatMap((id) => (by.has(id) ? [[id, by.get(id)!] as const] : [])));
      },
      async list() {
        ev.push("other");
        await (w.holdOther?.() ?? null);
        return { items: [], total: 42, next_cursor: null };
      },
    });
    const install = () => setViewDeps({ source: fakeSource, admin: fakeDb });
    const reels = full.filter((i) => i.type === "reel");
    const copyRow = (acc: string, id: string, status = "done"): Row => ({ user_id: acc, item_id: id, character_id: "c1", run_id: `run-${id}`, batch_id: null, status, created_at: "2026-12-12T10:00:00Z" });
    const savedRow = (acc: string, id: string, folder: string): Row => ({ user_id: acc, item_id: id, folder_id: folder, generation_id: null, id: `${acc}-${id}-${folder}`, created_at: "2026-12-12T10:00:00Z", media_index: -1 });
    const world = (over: Partial<World> = {}): World => ({
      items: full,
      copies: [copyRow(ACC, reels[0].id), copyRow(ACC, reels[3].id, "queued"), copyRow(ACC2, reels[1].id)],
      saved: [savedRow(ACC, reels[0].id, "f1"), savedRow(ACC, reels[0].id, "f2"), savedRow(ACC, reels[2].id, "f1"), savedRow(ACC2, reels[1].id, "f9")],
      ...over,
    });
    const Q = () => new URLSearchParams("character=all");
    /** the same read on a fresh instance (nothing remembered) over the same world */
    const coldOf = async (acc: string, sp: URLSearchParams) => {
      install();
      return readView(acc, sp);
    };
    const shape = (a: Record<string, unknown> | null) => JSON.stringify(a);

    // 1 — the first read: nothing remembered, round 2 after the view (as before); then the repeat read
    w = world();
    install();
    ev.length = 0;
    const first = await readView(ACC, Q());
    const firstEv = ev.slice();
    let gate = deferred();
    w = world({ holdIndex: () => gate.p });
    ev.length = 0;
    const t: Record<string, number> = {};
    let pending = readView(ACC, Q(), t);
    await tick();
    await tick();
    const beforeIndex = ev.slice();
    gate.open();
    const repeat = await pending;
    const repeatRows = ev.filter((e) => e.startsWith("rows:")).length;
    w = world();
    const cold = await coldOf(ACC, Q());
    const page = (first?.items as TrendingItem[]).map((i) => i.id);
    check("(i1) a first read (nothing remembered): round 2 waits for the view — rows, copies and saved after the index answered",
      [firstEv.indexOf("index answered") < firstEv.indexOf("rows:60"), firstEv.indexOf("index answered") < firstEv.indexOf("trending_copies@A:60"), page.length], [true, true, 60]);
    check("(i2) the repeat read (same account, same query): the first page's rows, copies and saved reads START before the index answers; `other` too",
      ["rows:60", "trending_copies@A:60", "saved_items@A:60", "other"].map((e) => beforeIndex.includes(e)).concat(beforeIndex.includes("index answered")), [true, true, true, true, false]);
    check("(i2) … the answer is the one a cold read gives (every field: ids, items with their copies and saved counts, summary, other 42); kept 60, nothing read again",
      [shape(repeat) === shape(cold), shape(repeat) === shape(first), (repeat?.summary as Record<string, unknown>)?.other, t.kept, t.again === undefined, repeatRows],
      [true, true, 42, 60, true, 1]);

    // 2 — a changed page: a new newest reel, a copy and a saved pointer written, an item's done list changed since the last read
    const fresh: TrendingItem = { ...full.find((i) => i.id === page[0])!, id: "instagram:NEW1", original_url: "https://www.instagram.com/reel/NEW1/", author_handle: "@newauthor", created_at: new Date(Date.now() - 60_000).toISOString(), updated_at: new Date(Date.now() - 60_000).toISOString() };
    const changedWorld = () =>
      world({
        items: [fresh, ...full.map((i) => (i.id === reels[5].id ? { ...i, models_done: ["Elena", "Aria"] } : i))],
        copies: [...world().copies, copyRow(ACC, reels[4].id, "queued"), copyRow(ACC, fresh.id)],
        saved: [...world().saved, savedRow(ACC, reels[6].id, "f3")],
      });
    w = world();
    install();
    await readView(ACC, Q());
    w = changedWorld();
    ev.length = 0;
    const t2: Record<string, number> = {};
    const moved = await readView(ACC, Q(), t2);
    const movedEv = ev.slice();
    const movedCold = await coldOf(ACC, Q());
    const newPage = (movedCold?.items as TrendingItem[]).map((i) => i.id);
    check("(i3) a changed page: the ids the early reads missed are read again (only those), and the answer equals a cold read's — the new reel, the copy and saved pointer written since, the changed row",
      [shape(moved) === shape(movedCold), newPage.includes(fresh.id), movedEv.filter((e) => e.startsWith("rows:")), t2.kept, typeof t2.again === "number",
        (moved?.items as TrendingItem[]).find((i) => i.id === fresh.id)?.copies?.length ?? 0, (moved?.items as TrendingItem[]).find((i) => i.id === reels[6].id)?.saved ?? null],
      [true, true, ["rows:60", `rows:${newPage.filter((id) => !page.includes(id)).length}`], newPage.filter((id) => page.includes(id)).length, true, 1, newPage.includes(reels[6].id) ? 1 : null]);

    // 3 — the key: the account and the exact query (but `since`)
    w = world();
    install();
    await readView(ACC, Q());
    ev.length = 0;
    gate = deferred();
    w = world({ holdIndex: () => gate.p });
    pending = readView(ACC2, Q());
    await tick();
    await tick();
    const otherAccEarly = ev.slice();
    gate.open();
    const b = await pending;
    const bEv = ev.slice();
    w = world();
    const bCold = await coldOf(ACC2, Q());
    check("(i4) another account, the same query: nothing started early (the first account's page never reads for it); every copies / saved read scoped to ITS account; its answer = its cold read (its own copy and saved, none of the first's)",
      [otherAccEarly.some((e) => e.startsWith("rows:") || e.startsWith("trending_copies") || e.startsWith("saved_items")), bEv.filter((e) => /^(trending_copies|saved_items)/.test(e)).every((e) => e.includes("@B")),
        shape(b) === shape(bCold), (b?.items as TrendingItem[]).filter((i) => i.copies?.length || i.saved).map((i) => i.id)],
      [false, true, true, [reels[1].id]]);
    check("(i5) the key: the account + the query as asked, `since` left out (it chooses `changed`, never the page); any other parameter, or another account, is another key",
      [keyOf(ACC, new URLSearchParams("character=all&since=2026-12-12T00:00:00Z")) === keyOf(ACC, Q()), keyOf(ACC, new URLSearchParams("character=all&limit=30")) === keyOf(ACC, Q()),
        keyOf(ACC, new URLSearchParams("character=c1")) === keyOf(ACC, Q()), keyOf(ACC2, Q()) === keyOf(ACC, Q())],
      [true, false, false, false]);
    w = world();
    install();
    await readView(ACC, Q());
    ev.length = 0;
    gate = deferred();
    w = world({ holdIndex: () => gate.p });
    pending = readView(ACC, new URLSearchParams("character=all&since=2026-12-12T11:00:00Z"));
    await tick();
    await tick();
    const sinceEarly = ev.includes("rows:60");
    gate.open();
    await pending;
    ev.length = 0;
    gate = deferred();
    pending = readView(ACC, new URLSearchParams("character=all&limit=30"));
    await tick();
    await tick();
    const limitEarly = ev.some((e) => e.startsWith("rows:"));
    gate.open();
    await pending;
    check("(i5) … a poll with `since` starts the same page early; another limit (another key) starts nothing", [sinceEarly, limitEarly], [true, false]);

    // 4 — the memory capped: FIRST_PAGE_MAX keys (the oldest leaves), FIRST_PAGE_TTL_MS
    const MAX = V.FIRST_PAGE_MAX as number;
    const TTL = V.FIRST_PAGE_TTL_MS as number;
    w = world();
    install();
    for (let k = 0; k <= MAX; k++) await readView(ACC, new URLSearchParams(`character=all&n=${k}`));
    const startsEarly = async (sp: URLSearchParams) => {
      ev.length = 0;
      const g = deferred();
      w = world({ holdIndex: () => g.p });
      const p = readView(ACC, sp);
      await tick();
      await tick();
      const yes = ev.some((e) => e.startsWith("rows:"));
      g.open();
      await p;
      w = world();
      return yes;
    };
    const oldestGone = !(await startsEarly(new URLSearchParams("character=all&n=0")));
    const newestKept = await startsEarly(new URLSearchParams(`character=all&n=${MAX}`));
    const realNow = Date.now;
    install();
    await readView(ACC, Q());
    Date.now = () => realNow() + TTL - 60_000;
    const youngKept = await startsEarly(Q());
    Date.now = realNow;
    install();
    await readView(ACC, Q());
    Date.now = () => realNow() + TTL;
    const oldGone = !(await startsEarly(Q()));
    Date.now = realNow;
    check("(i6) the memory is capped: FIRST_PAGE_MAX keys (200) — past it the oldest key is forgotten, the newest kept; an entry FIRST_PAGE_TTL_MS old (10 min) starts nothing",
      [MAX, TTL, oldestGone, newestKept, youngKept, oldGone], [200, 600_000, true, true, true, true]);

    // 5 — early reads settled; `other` met last
    let unhandled = 0;
    const onUnhandled = () => void unhandled++;
    process.on("unhandledRejection", onUnhandled);
    w = world();
    install();
    await readView(ACC, Q());
    w = world({ failRows: (ids) => ids.length === 60 && !ev.includes("index answered") });
    ev.length = 0;
    // a read that throws reads as its words here, never as the end of the golden
    const afterFail = await readView(ACC, Q()).catch((e: unknown) => ({ threw: e instanceof Error ? e.message : String(e) }));
    const failEv = ev.slice();
    w = world();
    const failCold = await coldOf(ACC, Q());
    install();
    await readView(ACC, Q());
    w = world({ failIndex: true, failRows: () => true });
    let threw = "";
    try {
      await readView(ACC, Q());
    } catch (e) {
      threw = e instanceof Error ? e.message : String(e);
    }
    for (let k = 0; k < 3; k++) await tick();
    process.off("unhandledRejection", onUnhandled);
    check("(i7) an early read that fails: the whole page read again (the answer = a cold read's); round 1 failing with early reads rejecting: the index's error, 0 unhandled rejections",
      [shape(afterFail) === shape(failCold), failEv.filter((e) => e.startsWith("rows:")), threw, unhandled], [true, ["rows:60", "rows:60"], "the index read failed", 0]);
    w = world();
    install();
    const og = deferred();
    w = world({ holdOther: () => og.p });
    ev.length = 0;
    pending = readView(ACC, Q());
    for (let k = 0; k < 4; k++) await tick();
    const round2WhileOther = ev.includes("rows:60");
    og.open();
    const withOther = await pending;
    check("(i8) the other kind's count no longer holds round 1: round 2 starts while it is still being read; the summary unchanged (other 42)",
      [round2WhileOther, (withOther?.summary as Record<string, unknown>)?.other], [true, 42]);

    // ── (j) SP-W5 14 (inside (i)'s block: it reuses the fake world for the answer's check) ──
    section("(j) SP-W5 14: the answer names the first tiles' first files; the early boot warms the first screenful of them — the tiles' own requests");
    {
      const vm = await import("node:vm");
      const { readFileSync } = await import("node:fs");
      const { createElement: h } = await import("react");
      const { renderToStaticMarkup } = await import("react-dom/server");
      const TSm = await import("@/lib/tileStill").catch(() => null);
      if (!TSm) check("(j) lib/tileStill.ts exists", false, true);
      const TS = (TSm ?? { tileStillOf: () => "no lib", stillSteps: () => [{ kind: "probe" }], tileStillsOf: () => [], TILE_THUMB_WIDTH: 0, TILE_STILLS_MAX: 0 }) as unknown as typeof import("@/lib/tileStill");
      const E = await import("@/lib/early/trendingEarly");
      const { PHONE_QUERY } = await import("@/lib/useIsPhone");
      const { BRAND } = await import("@/lib/brand");
      const { thumbUrl } = await import("@/lib/thumb");
      const RM = await import("@/components/trending/TrendingReels");
      const TrendingReels = (typeof RM.default === "function" ? RM.default : (RM.default as unknown as { default: typeof RM.default }).default) ?? RM.default;
      const S = BRAND.storageUrl;
      const th = (u: string) => thumbUrl(u, 400);
      // every kind of media a tile shows
      const M = [
        { kind: "image", url: `${S}/trends/media/p1.jpg` },
        { kind: "video", url: `${S}/trends/media/v1.mp4`, poster_url: null },
        { kind: "video", url: `${S}/trends/media/v2.mp4`, poster_url: `${S}/trends/media/v2-cover.jpg` },
        { kind: "video", url: `${S}/generations/u1/g1/output_0.mp4`, poster_url: null },
        { kind: "image", url: "https://cdn.example/a.jpg" },
        { kind: "video", url: "https://cdn.example/b.mp4", poster_url: "https://cdn.example/b.jpg" },
        { kind: "video", url: "https://cdn.example/c.mp4", poster_url: null },
      ];
      const want = [th(`${S}/trends/media/p1.jpg`), th(`${S}/trends/media/v1.jpg`), th(`${S}/trends/media/v2-cover.jpg`), th(`${S}/generations/u1/g1/output_0.mp4.poster.jpg`), "https://cdn.example/a.jpg", "https://cdn.example/b.jpg", null];
      check("(j1) tileStillOf: a picture → its 400 thumb; a store video → the store still's thumb; a carried poster → its thumb; our video → our .poster.jpg thumb; theirs → the address as it is; a poster-less video of theirs (it probes) or no media → none",
        [M.map((m) => TS.tileStillOf(m)), TS.tileStillOf(null), TS.tileStillOf({ kind: "video", url: "" }), TS.TILE_THUMB_WIDTH, TS.TILE_STILLS_MAX], [want, null, null, 400, 12]);
      check("(j1) … a video's = its still chain's first step (stillSteps, the one VideoStill draws)",
        M.filter((m) => m.kind === "video").map((m) => { const s = TS.stillSteps(m.url, m.poster_url, 400)[0]; return TS.tileStillOf(m) === (s.kind === "img" ? s.url : null); }), [true, true, true, true, true]);

      // the tiles as the page builds them (TrendingPage builtTiles: the item's first media), drawn by the grid itself
      const items = reels.slice(0, 15).map((it, k) => ({ ...it, media: k === 14 ? [] : [M[k % M.length]] })) as unknown as TrendingItem[];
      const gridRows = TM.reelRowsOf(items, [], null, []).map((r) => ({ id: r.item.id, t: TM.tileOf(r, null, []), media: r.item.media[0] ? { kind: r.item.media[0].kind, url: r.item.media[0].url, poster_url: r.item.media[0].poster_url } : null }));
      const noop = () => {};
      const tileSrcs = (html: string) => html.split('class="tr-tile').slice(1).map((chunk) => {
        const media = chunk.split('<span class="tr-shade t"')[0];
        const m = media.match(/<img [^>]*src="([^"]+)"/);
        return m ? m[1].replace(/&amp;/g, "&") : null;
      });
      const drawn = [false, true].map((phone) => tileSrcs(renderToStaticMarkup(h(TrendingReels as never, { rows: gridRows, cols: 6, shape: "rows", phone, openKey: null, onOpen: noop, onHold: noop } as never))));
      check("(j2) the grid's own markup: each tile's first <img> is tileStillOf of its media, in the tiles' order (desktop and phone; a tile with no still draws none)",
        [drawn[0], drawn[1], TS.tileStillsOf(items), TS.tileStillsOf(items).length], [items.map((i) => TS.tileStillOf(i.media[0])), items.map((i) => TS.tileStillOf(i.media[0])), items.slice(0, 12).map((i) => TS.tileStillOf(i.media[0])), 12]);
      const pics = (html: string) => [...html.matchAll(/<img [^>]*>/g)].map((m) => m[0]);
      const tags = pics(renderToStaticMarkup(h(TrendingReels as never, { rows: gridRows.slice(0, 7), cols: 6, shape: "rows", phone: false, openKey: null, onOpen: noop } as never)));
      check("(j2) … the tiles' pictures carry no srcset / sizes / crossorigin / referrerpolicy (the boot's new Image() asks the same request)",
        [tags.length > 0, tags.filter((t) => /srcset|sizes=|crossorigin|referrerpolicy/i.test(t)).length], [true, 0]);

      // the answer: readView's own (the fake world of (i), the first page's media made real)
      w = world({ items: full.map((it, k) => ({ ...it, media: [M[k % M.length]] }) as unknown as TrendingItem) });
      install();
      const ans = await readView(ACC, Q());
      const ansItems = (ans?.items ?? []) as TrendingItem[];
      const ansStills = (Array.isArray(ans?.stills) ? ans.stills : []) as unknown[];
      check("(j3) readView's answer carries `stills` = tileStillsOf(its items): the first 12 tiles' first files, one entry per tile (null = none)",
        [JSON.stringify(ans?.stills) === JSON.stringify(TS.tileStillsOf(ansItems)), ansStills.length, ansItems.length > 12, ansStills.some((s) => s === null), ansStills.filter((s) => typeof s === "string").length > 6],
        [true, 12, true, true, true]);

      // the boot's warm
      const K = E.TRENDING_EARLY_KEYS;
      const U = (n: number) => Array.from({ length: n }, (_, k) => `${S}/cdn-cgi/image/width=400,quality=78,format=auto/trends/media/t${k}.jpg`);
      type Boot = { w?: number; hh?: number; phone?: boolean; zoom?: string | null; shape?: string | null; storage?: "throws"; stills?: unknown; noStills?: boolean; answer?: "500"; image?: "none" | "throws" };
      const boot = async (o: Boot) => {
        const made: { src?: string; keys: string[] }[] = [];
        const body: Record<string, unknown> = { ids: ["a"], truncated: false, items: [], summary: { todo: 0 }, asOf: null, source: "agency" };
        if (!o.noStills) body.stills = "stills" in o ? o.stills : U(12);
        let calls = 0;
        const fetch = () => (calls++, o.answer === "500" ? Promise.resolve({ ok: false, json: () => Promise.resolve({ error: "x" }) }) : Promise.resolve({ ok: true, json: () => Promise.resolve(body) }));
        class FakeImage {
          rec: { src?: string; keys: string[] } = { keys: [] };
          constructor() {
            if (o.image === "throws") throw new Error("no images");
            made.push(this.rec);
            return new Proxy(this, { set: (t, k, v) => { if (k === "src") t.rec.src = v as string; else t.rec.keys.push(String(k)); return true; } });
          }
        }
        const store: Record<string, string | null> = { [E.TRENDING_COLS_KEY]: o.zoom ?? null, [E.TRENDING_SHAPE_KEY]: o.shape ?? null };
        const localStorage = { getItem: (k: string) => { if (o.storage === "throws") throw new Error("denied"); return store[k] ?? null; } };
        const win: Record<string, unknown> = { innerWidth: o.w ?? 1440, innerHeight: o.hh ?? 900, matchMedia: (q: string) => ({ matches: q === E.TRENDING_PHONE_QUERY && !!o.phone }) };
        const ctx: Record<string, unknown> = { location: { pathname: "/trending", search: "" }, window: win, localStorage, URLSearchParams, Date, fetch };
        if (o.image !== "none") ctx.Image = FakeImage;
        let threw = false;
        try { vm.runInNewContext(`"use strict";${E.TRENDING_EARLY_BOOT}`, ctx); } catch { threw = true; }
        const v = await (win[K.answer] as Promise<unknown>);
        return { threw, same: o.answer === "500" ? v === null : v === body, calls, srcs: made.map((m) => m.src ?? null), other: made.flatMap((m) => m.keys), kept: (win[K.warm] as unknown[] | undefined)?.length ?? null };
      };
      const n = async (o: Boot) => (await boot(o)).srcs.length;
      check("(j4) the first screenful: 1440×900 at the default zoom (6 columns, 2 rows start inside) → 12; the phone (390×664, 2 columns) → 4; 9 columns → 12 (the cap); 4 columns → 8",
        [await n({}), await n({ w: 390, hh: 664, phone: true }), await n({ zoom: "0" }), await n({ zoom: "5" })], [12, 4, 12, 8]);
      check("(j4) … the kept shape and zoom as the page reads them: 1440×500 rows → 6, squares → 12; a stored zoom out of range, not whole, empty (= 0, 9 columns) or storage refused; the phone ignores both",
        [await n({ hh: 500 }), await n({ hh: 500, shape: "square" }), await n({ hh: 500, zoom: "7" }), await n({ hh: 500, zoom: "2.5" }), await n({ hh: 500, zoom: "" }), await n({ hh: 500, storage: "throws", shape: "square" }), await n({ w: 390, hh: 664, phone: true, zoom: "0", shape: "square" })],
        [6, 12, 6, 6, 12, 6, 4]);
      const one = await boot({});
      check("(j4) … the answer's own first files, in order, each once; nothing but src set (no crossorigin, referrer policy, priority, loading); kept on window; one fetch; the answer the page takes is the same object",
        [one.srcs, one.other, one.kept, one.calls, one.same, one.threw, (await boot({ stills: [U(1)[0], U(1)[0], U(2)[1]] })).srcs], [U(12), [], 12, 1, true, false, [U(1)[0], U(2)[1]]]);
      const bad = await Promise.all([
        boot({ noStills: true }), boot({ stills: "x" }), boot({ stills: { 0: "https://a" } }), boot({ stills: [1, null, "javascript:alert(1)", "http://plain.example/a.jpg", "https://ok.example/a.jpg"] }),
        boot({ image: "none" }), boot({ image: "throws" }), boot({ answer: "500" }), boot({ w: 0 }), boot({ stills: U(30), zoom: "0" }),
      ]);
      check("(j5) never throws and never changes the answer: no `stills`, not an array, an entry that is not an https: address, no Image, an Image that throws, a refused read, no window size → nothing (or only the https: ones); 30 named at 9 columns (27 start inside) → 12",
        bad.map((r) => [r.threw, r.same, r.srcs.length, r.calls]),
        [[false, true, 0, 1], [false, true, 0, 1], [false, true, 0, 1], [false, true, 1, 1], [false, true, 0, 1], [false, true, 0, 1], [false, true, 0, 1], [false, true, 0, 1], [false, true, 12, 1]]);
      const host: Record<string, unknown> = { [K.warm]: [1, 2] };
      E.dropTrendingEarly(host);
      check("(j5) sign-out drops the warmed pictures too", host[K.warm] ?? null, null);

      // one source for each number the boot copies, and the wiring
      const pg = readFileSync("src/components/trending/TrendingPage.tsx", "utf8");
      const reelsSrc = readFileSync("src/components/trending/TrendingReels.tsx", "utf8");
      const still = readFileSync("src/components/ui/VideoStill.tsx", "utf8");
      const viewSrc = readFileSync("src/lib/trending/view.ts", "utf8");
      check("(j6) the boot's numbers are the page's: TR_COLS / TR_COLS_DEFAULT, the phone query, the answer's length, the kept keys and how the page reads them",
        [[...((E.TRENDING_COLS as readonly number[] | undefined) ?? [])], E.TRENDING_COLS_DEFAULT, E.TRENDING_PHONE_QUERY, E.TRENDING_WARM_MAX,
          /const SHAPE_KEY = TRENDING_SHAPE_KEY;/.test(pg), /const COLS_KEY = TRENDING_COLS_KEY;/.test(pg),
          /const z = Number\(localStorage\.getItem\(COLS_KEY\) \?\? NaN\);/.test(pg),
          /shape: localStorage\.getItem\(SHAPE_KEY\) === "square" \? "square" : "rows",/.test(pg),
          /zoom: Number\.isInteger\(z\) && z >= 0 && z < TR_COLS\.length \? z : TR_COLS_DEFAULT,/.test(pg)],
        [[...TM.TR_COLS], TM.TR_COLS_DEFAULT, PHONE_QUERY, TS.TILE_STILLS_MAX, true, true, true, true, true]);
      check("(j6) one function on both sides: the page's tile = the item's first media; the tile asks TILE_THUMB_WIDTH; VideoStill draws lib/tileStill's stillSteps (no copy of its own); the Trending view's answer carries tileStillsOf(items) once",
        [/media: r\.item\.media\[0\] \? \{ kind: r\.item\.media\[0\]\.kind, url: r\.item\.media\[0\]\.url, poster_url: r\.item\.media\[0\]\.poster_url \} : null,/.test(pg),
          (reelsSrc.match(/src=\{thumbUrl\(media\.url, TILE_THUMB_WIDTH\)\}/g) ?? []).length, (reelsSrc.match(/thumbWidth=\{TILE_THUMB_WIDTH\}/g) ?? []).length,
          /import \{ stillSteps \} from "@\/lib\/tileStill";/.test(still), /function stillSteps/.test(still), /const steps = stillSteps\(src, poster, thumbWidth\);/.test(still),
          (viewSrc.match(/stills: tileStillsOf\(items\),/g) ?? []).length],
        [true, 1, 1, true, false, true, 1]);
    }
    setViewDeps(null);
  }
}

console.log(`\n${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);
