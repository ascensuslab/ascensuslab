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
  check("query: the URL's character is sent", libraryQueryOf(new URLSearchParams(given)), { handle: "lena.k", network: "instagram", library: "posts", sort: "views", f: { kind: "posts", status: "todo", character: "11111111-1111-1111-1111-111111111111", sort: "views", win: "month" }, given: true });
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
  check("the parts: the gate, the read, round 1 (index, chars, marks, other), the view, round 2 (rows, copies, saved), json, bytes", V.VIEW_TIMING_PARTS ?? null, ["gate", "read", "index", "chars", "marks", "other", "view", "rows", "copies", "saved", "json", "bytes"]);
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
  check("readView: round 1 still side by side, each part timed", /Promise\.all\(\[\s*timed\(t, "index", \(\) => indexOf\(source, f\.type, sort\)\),\s*timed\(t, "chars", \(\) => charactersOf\(accountId\)\),\s*timed\(t, "marks", \(\) => marksOf\(accountId\)\),\s*timed\(t, "other", \(\) =>/.test(view), true);
  check("readView: the view computed is timed; round 2 gets the timings", [/const v0 = performance\.now\(\);\s*const v = viewOf\(list, f, chars, marks, Date\.now\(\)\);\s*if \(t\) t\.view = performance\.now\(\) - v0;/.test(view), view.includes("const items = await itemsOf(accountId, ids.slice(0, limit), source, t);")], [true, true]);
  check("withAccount: rows, copies and saved still side by side, each timed", /Promise\.all\(\[timed\(t, "rows", read\), timed\(t, "copies", \(\) => withCopies\(accountId, keys\)\), timed\(t, "saved", \(\) => withSaved\(accountId, keys\)\)\]\)/.test(view), true);
  check("a library's view: its reads timed the same way", [/Promise\.all\(\[timed\(t, "index", \(\) => libraryIndexOf\(source, q\)\), timed\(t, "chars", \(\) => charactersOf\(accountId\)\), timed\(t, "marks", \(\) => marksOf\(accountId\)\)\]\)/.test(view), view.includes("readLibraryView(accountId, sp, t)")], [true, true]);
  check("the route: the gate and the read timed, the same JSON body, Server-Timing on the answer, no route config", [
    /const t0 = performance\.now\(\);\s*const \{ user, refusal \} = await requireActiveUser\(\);\s*if \(!user\) return refusal;\s*const t: ViewTimings = \{ gate: performance\.now\(\) - t0 \};/.test(route),
    route.includes("const v = await timed(t, \"read\", () => readView(user.id, req.nextUrl.searchParams, t));"),
    route.includes('new NextResponse(body, { headers: { "Content-Type": "application/json", "Server-Timing": viewTimingOf(t) } })'),
    /export const (maxDuration|runtime|dynamic|revalidate|preferredRegion)\b/.test(route),
  ], [true, true, true, false]);
}

console.log(`\n${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);
