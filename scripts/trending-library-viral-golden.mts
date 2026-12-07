// Library multiplier golden (LV1, 2026-12-05 — src/lib/trending/libraryViral.ts): a followed profile's reel gets the
// CRM's library rule — views ÷ the median of the 12 mature reels posted just before it (≥ 4), else the current baseline.
// TO1: the whole list's server order (src/lib/trending/order.ts) — the strongest reels ranked first even when they are
// OLD (a page of the 50 newest never held them), pages that only append, the offset cursor; the collab reels a profile
// shares with another (store.ts sharedItemIds). Offline, pure.                                    npm run trending:library-viral-golden   (exit 0 = all passed)
import type { TrendingItem } from "@/lib/trending/types";
import { currentBaseline, libraryMultipliers, libraryMultipliersRaw, median, needsCurrent, sampleOfItem, sampleOfRow, trendingNowScore, trendingScore, withLibraryViral, type ReelSample } from "@/lib/trending/libraryViral";
import { decodeOffset, encodeOffset, engagementOf, listSortParam, orderIds, type OrderRow } from "@/lib/trending/order";
import { readQuery } from "@/lib/trending/shape";
import { SHARED_ITEMS_KEY, sharedItemIds, withShared } from "@/lib/trending/store";

let fail = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) console.log(`ok   ${name}`);
  else {
    fail++;
    console.log(`FAIL ${name}\n     got  ${g}\n     want ${w}`);
  }
};

const NOW = Date.parse("2026-12-05T12:00:00Z");
const DAY = 24 * 3600 * 1000;
const at = (daysAgo: number) => new Date(NOW - daysAgo * DAY).toISOString();
/** reel i posted i+2 days ago (all mature), views given newest first */
const series = (views: number[]): ReelSample[] => views.map((v, i) => ({ id: `r${i}`, views: v, postedAt: at(i + 2) }));

eq("median odd / even / empty", [median([3, 1, 2]), median([4, 1, 3, 2]), median([])], [2, 2.5, null]);

// 20 reels: r0 newest. r0's 12 before it = r1..r12
const views = [1000, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 1100, 1200, 5, 5, 5, 5, 5, 5, 5];
const reels = series(views);
const m = libraryMultipliers(reels, reels, NOW);
// r1..r12 views median = (600 + 700) / 2 = 650 → 1000 / 650 = 1.538… → 1.5
eq("r0: views ÷ the median of the 12 reels just before it, rounded to 0.1", m.get("r0"), 1.5);
// r1's 12 before = r2..r13 (200..1200, 5) → sorted 5,200..1200 → median (600+700)/2 = 650 → 100/650 = 0.15 → 0.2
eq("r1: below 1 (↘)", m.get("r1"), 0.2);
// r16: before it r17, r18, r19 = 3 (< 4) → the current baseline = median of the 12 latest mature = r0..r11
const cur = median(views.slice(0, 12))!;
eq("current baseline = the 12 latest mature reels", currentBaseline(reels, NOW), cur);
eq("r16: fewer than 4 older → the current baseline", m.get("r16"), Math.round((5 / cur) * 10) / 10);
eq("r15: exactly 4 older → its own median", m.get("r15"), 1);

// a young reel (< 24 h) is measured, but never in anyone's median
const young: ReelSample = { id: "y", views: 999999, postedAt: at(0.5) };
const withYoung = [young, ...reels];
const my = libraryMultipliers(withYoung, withYoung, NOW);
eq("a reel < 24 h old still gets its multiplier", my.get("y"), Math.round((999999 / median(views.slice(0, 12))!) * 10) / 10);
eq("…and stays out of the others' medians", my.get("r0"), 1.5);
eq("…and out of the current baseline", currentBaseline(withYoung, NOW), cur);

// no views → null (no badge); the reel itself never in its own median; an unknown date → the current baseline
const nv: ReelSample = { id: "nv", views: null, postedAt: at(3.5) };
eq("no views → null", libraryMultipliers([nv], reels, NOW).get("nv"), null);
const nd: ReelSample = { id: "nd", views: cur * 2, postedAt: null };
eq("unknown date → current baseline", libraryMultipliers([nd], reels, NOW).get("nd"), 2);
eq("fewer than 4 reels anywhere → null", libraryMultipliers(series([10, 20, 30]), series([10, 20, 30]), NOW).get("r0"), null);
eq("current baseline handed in wins over the history's own", libraryMultipliers([nd], [], NOW, 100).get("nd"), Math.round((cur * 2) / 10) / 10);
eq("a zero baseline → null", libraryMultipliers([{ id: "z", views: 10, postedAt: at(1) }], series([0, 0, 0, 0, 0]), NOW).get("z"), null);

// needsCurrent: the store reads the latest reels only when a reel has fewer than 4 mature reels before it
eq("needsCurrent — r0 has 19 before it", needsCurrent(reels[0], reels, NOW), false);
eq("needsCurrent — r16 has 3", needsCurrent(reels[16], reels, NOW), true);
eq("needsCurrent — no views never needs it", needsCurrent(nv, [], NOW), false);

// rows and items → samples
eq("sampleOfRow — the stats column (json path)", sampleOfRow({ id: "a", agency_created_at: at(1), stats: { views: 12, posted_at: at(2) } }), { id: "a", views: 12, postedAt: at(2) });
eq("sampleOfRow — the whole raw; no posted_at → agency_created_at", sampleOfRow({ id: "b", agency_created_at: at(1), raw: { stats: { views: "7" } } }), { id: "b", views: 7, postedAt: at(1) });
eq("sampleOfRow — no stats → no views", sampleOfRow({ id: "c", agency_created_at: null }), { id: "c", views: null, postedAt: null });
const st = (views: number | null, extra: object = {}): NonNullable<TrendingItem["stats"]> => ({ views, likes: 1, comments: null, shares: null, saves: null, followers: null, posted_at: at(2), engagement_rate: null, measured_at: null, ...extra });
eq("sampleOfItem", sampleOfItem({ id: "i", stats: st(40), created_at: at(9) }), { id: "i", views: 40, postedAt: at(2) });

// withLibraryViral: a reel without one gets it; the mirror's is kept; a post untouched; nothing dropped
const items: Pick<TrendingItem, "id" | "type" | "stats">[] = [
  { id: "r0", type: "reel", stats: st(1000) },
  { id: "k", type: "reel", stats: st(5, { viral_multiplier: 52.7 }) },
  { id: "p", type: "carousel", stats: st(9) },
  { id: "nv", type: "reel", stats: st(null) },
  { id: "ns", type: "reel" },
];
const mm = new Map<string, number | null>([["r0", 1.5], ["k", 0.1], ["p", 3], ["nv", null]]);
const out = withLibraryViral(items, mm);
eq("withLibraryViral — every item kept, in order", out.map((i) => i.id), ["r0", "k", "p", "nv", "ns"]);
eq("withLibraryViral — set / kept / post untouched / none", out.map((i) => i.stats?.viral_multiplier ?? null), [1.5, 52.7, null, null, null]);
eq("withLibraryViral — the input is not mutated", items[0].stats && "viral_multiplier" in items[0].stats, false);

// ── TO1: the order of the WHOLE library, across pages ──
eq("trendingScore — the CRM's clamp (0.7 … 1.3) and no-nudge cases", [trendingScore(10, 0.04, 0.01), trendingScore(10, 0.0001, 0.01), trendingScore(10, null, 0.01), trendingScore(10, 0.02, 0.02)], [13, 7, 10, 10]);
// 160 reels, newest first; usual views 1 000; three OLD viral ones far down the history (positions 120, 140, 150) and a
// young-ish strong one on the first page (position 10)
const lib: OrderRow[] = Array.from({ length: 160 }, (_, i) => ({
  id: `L${String(i).padStart(3, "0")}`,
  agency_created_at: at(i + 2),
  stats: { views: i === 120 ? 868_000 : i === 140 ? 842_000 : i === 150 ? 356_000 : i === 10 ? 25_000 : 1000, posted_at: at(i + 2), engagement_rate: 0.03 },
}));
const libSamples = lib.map(sampleOfRow);
const raw = libraryMultipliersRaw(libSamples, libSamples, NOW);
eq("raw multipliers over the whole history (868x / 842x / 356x / 25x)", ["L120", "L140", "L150", "L010"].map((id) => raw.get(id)), [868, 842, 356, 25]);
const order = orderIds(lib, "trending", { multipliers: raw, now: NOW });
eq("Trending ranks the whole library: the old viral reels first, then the first page's strong one", order.slice(0, 4), ["L120", "L140", "L150", "L010"]);
eq("…nothing dropped", [order.length, new Set(order).size], [160, 160]);
const firstPage = order.slice(0, 50);
const pageTwo = order.slice(50, 100);
eq("pages only append: page 2 holds nothing ranked above page 1's last", raw.get(pageTwo[0])! <= raw.get(firstPage[49])!, true);
eq("…and the 50 newest alone would have missed them (the old bug)", ["L120", "L140", "L150"].some((id) => lib.slice(0, 50).some((r) => r.id === id)), false);
eq("Newest = agency_created_at high → low", orderIds(lib, "newest").slice(0, 3), ["L000", "L001", "L002"]);
eq("Most views — unknown last", orderIds([{ id: "a", agency_created_at: at(3), stats: { views: 5 } }, { id: "b", agency_created_at: at(2), stats: {} }, { id: "c", agency_created_at: at(4), stats: { views: 9 } }], "views"), ["c", "a", "b"]);
eq("a multiplier the mirror sent wins over the computed one", orderIds([{ id: "a", agency_created_at: at(3), stats: { viral_multiplier: 2 } }, { id: "b", agency_created_at: at(2), stats: {} }], "trending", { multipliers: new Map([["a", 0.1], ["b", 1]]) }), ["a", "b"]);
eq("no multiplier anywhere → views per hour", orderIds([{ id: "slow", agency_created_at: at(10), stats: { views: 1000, posted_at: at(10) } }, { id: "fast", agency_created_at: at(1), stats: { views: 500, posted_at: at(1) } }], "trending", { now: NOW }), ["fast", "slow"]);
eq("engagement = the CRM's ratio on the raw counts (a rounded 0 rate still nudges down); likes only for a library", [engagementOf({ views: 2_336_998, likes: 3, engagement_rate: 0 }) !== null && engagementOf({ views: 2_336_998, likes: 3, engagement_rate: 0 })! > 0, engagementOf({ views: 100, likes: 2, comments: 3 }), engagementOf({ views: 100, likes: 2, comments: 3 }, "likes"), engagementOf({ views: null, engagement_rate: 0.05 })], [true, 0.05, 0.02, 0.05]);
eq("a 154x reel with 3 likes ranks under a 117x one with a usual rate (the CRM's order)", orderIds([
  { id: "lowEng", agency_created_at: at(3), stats: { views: 154_000, likes: 3 } },
  { id: "usual", agency_created_at: at(4), stats: { views: 117_000, likes: 1_400 } },
  { id: "u2", agency_created_at: at(5), stats: { views: 1000, likes: 12 } },
], "trending", { multipliers: new Map([["lowEng", 154], ["usual", 117], ["u2", 1]]), engagement: "likes" }), ["usual", "lowEng", "u2"]);
eq("offset cursor round trip / another sort's cursor = first page", [decodeOffset(encodeOffset(50, "trending"), "trending"), decodeOffset(encodeOffset(50, "trending"), "views"), decodeOffset("k1.xyz", "trending")], [50, null, null]);

// ── TH-AC2 (2026-12-06 — the CRM's « Trending now », 1a9361b): the Trending score worn by the reel's age ──
eq("trendingNowScore — age 0 = the score; a date to come = age 0; 14 days → ÷ 4; 1 day → ÷ (1 + 1/14)²; 30 days → ÷ (1 + 30/14)²", [
  trendingNowScore(12, NOW, NOW), trendingNowScore(12, NOW + 3 * DAY, NOW), trendingNowScore(12, NOW - 14 * DAY, NOW),
  trendingNowScore(12, NOW - DAY, NOW) === 12 / (1 + 1 / 14) ** 2, trendingNowScore(12, NOW - 30 * DAY, NOW) === 12 / (1 + 30 / 14) ** 2,
], [12, 12, 3, true, true]);
eq("trendingNowScore — an unknown date (NaN) reads as 0 ms (the CRM's `|| 0`): worn to almost nothing, never NaN", [Number.isFinite(trendingNowScore(12, NaN, NOW)), trendingNowScore(12, NaN, NOW) < 1e-4], [true, true]);
const nowRows: OrderRow[] = [
  { id: "old200", agency_created_at: at(1), stats: { posted_at: at(365) } },
  { id: "young3", agency_created_at: at(3), stats: { posted_at: at(3) } },
  { id: "fresh05", agency_created_at: at(1), stats: { posted_at: at(1) } },
  { id: "twoWeeks3", agency_created_at: at(14), stats: {} },
  { id: "noneNew", agency_created_at: at(0.5), stats: {} },
  { id: "noneOld", agency_created_at: at(20), stats: {} },
];
const nowMult = new Map<string, number | null>([["old200", 200], ["young3", 3], ["fresh05", 0.5], ["twoWeeks3", 3], ["noneNew", null], ["noneOld", null]]);
eq("orderIds trending_now: a 3-day 3x passes a 1-year 200x (≈ 0.27); yesterday's 0.5x (≈ 0.44) stays under a 2-week 3x (0.75); no multiplier last, newest first", orderIds(nowRows, "trending_now", { multipliers: nowMult, now: NOW, engagement: "likes" }), [
  "young3", "twoWeeks3", "fresh05", "old200", "noneNew", "noneOld",
]);
eq("…the same rows by trending (all time): the 200x first, the two 3x newest-added first", orderIds(nowRows, "trending", { multipliers: nowMult, now: NOW, engagement: "likes" }), ["old200", "young3", "twoWeeks3", "fresh05", "noneNew", "noneOld"]);
eq("orderIds trending_now: the age reads stats.posted_at before agency_created_at (old200 was added yesterday, posted a year ago)", orderIds(nowRows.slice(0, 2), "trending_now", { multipliers: nowMult, now: NOW }), ["young3", "old200"]);
eq("orderIds trending_now: no multiplier anywhere → views per hour, as trending", orderIds([{ id: "slow", agency_created_at: at(10), stats: { views: 1000, posted_at: at(10) } }, { id: "fast", agency_created_at: at(1), stats: { views: 500, posted_at: at(1) } }], "trending_now", { now: NOW }), ["fast", "slow"]);
// TS1 (2026-12-07): « Latest » = posted (stats.posted_at, else agency_created_at) newest first, unknown last
eq("orderIds latest: posted high → low (a year-old reel added yesterday goes last; no posted date → the added day)", orderIds([
  { id: "addedYesterdayPostedLastYear", agency_created_at: at(1), stats: { posted_at: at(365) } },
  { id: "posted3d", agency_created_at: at(10), stats: { posted_at: at(3) } },
  { id: "noStats5d", agency_created_at: at(5), stats: null },
  { id: "noDate", agency_created_at: null, stats: {} },
], "latest"), ["posted3d", "noStats5d", "addedYesterdayPostedLastYear", "noDate"]);
eq("the Trending list's query (shape.readQuery) takes trending_now and latest (TS1); a bad value none", ["trending_now", "latest", "trending", "views", "engagement"].map((v) => readQuery(new URLSearchParams({ sort: v })).sort), ["trending_now", "latest", "trending", "views", undefined]);
eq("the query's sort: latest read; its cursor is its own", [listSortParam("latest"), decodeOffset(encodeOffset(50, "latest"), "latest"), decodeOffset(encodeOffset(50, "latest"), "newest")], ["latest", 50, null]);
eq("the query's sort: trending_now read; its cursor is its own", [listSortParam("trending_now"), listSortParam("trending"), listSortParam("Trending_now"), decodeOffset(encodeOffset(50, "trending_now"), "trending_now"), decodeOffset(encodeOffset(50, "trending_now"), "trending")], ["trending_now", "trending", undefined, 50, null]);

// ── TO1: a collab reel shared by two followed profiles ──
eq("sharedItemIds — none / listed", [sharedItemIds({}), sharedItemIds({ [SHARED_ITEMS_KEY]: ["a", 3, "b"] })], [[], ["a", "b"]]);
eq("withShared — adds the new ids, keeps the agency's fields", withShared({ handle: "x", [SHARED_ITEMS_KEY]: ["a"] }, ["a", "b"]), { handle: "x", [SHARED_ITEMS_KEY]: ["a", "b"] });
eq("withShared — nothing new → null (no write)", withShared({ [SHARED_ITEMS_KEY]: ["a"] }, ["a"]), null);

console.log(fail ? `\n${fail} FAILED` : "\nall passed");
process.exit(fail ? 1 : 0);
