// All content golden (TH-AC1, 2026-12-06 — src/lib/trending/feed.ts): the query read and clamped, the market / network
// selection (the PROFILE's country), one order across profiles with each reel's own library multiplier, collab reels
// listed once, the offset cursor, the page's items + profiles, the mock's composition. Offline, pure: no network, no
// Supabase.                                                            npm run trending:feed-golden   (exit 0 = all passed)
import {
  FEED_PAGE_SIZE,
  composeFeed,
  decodeFeedCursor,
  encodeFeedCursor,
  feedPageOut,
  feedQueryOf,
  pageOfFeed,
  planFeed,
  profileKey,
  selectProfiles,
  type FeedProfile,
  type FeedQuery,
  type FeedRow,
} from "@/lib/trending/feed";
import { libraryMultipliersRaw, roundViral, sampleOfRow } from "@/lib/trending/libraryViral";
import type { TrendingItem, TrendingProfile } from "@/lib/trending/types";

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
const sp = (o: Record<string, string>) => new URLSearchParams(o);
const qOf = (o: Record<string, string>) => {
  const r = feedQueryOf(sp(o));
  return "query" in r ? r.query : r;
};

// ── the query ──
eq("defaults: every market, every network, reels, newest, 48", qOf({}), { network: "all", kind: "reels", sort: "newest", limit: FEED_PAGE_SIZE });
eq("country upper-cased; all = absent", [qOf({ country: "fr" }), qOf({ country: "ALL" })], [
  { country: "FR", network: "all", kind: "reels", sort: "newest", limit: 48 },
  { network: "all", kind: "reels", sort: "newest", limit: 48 },
]);
eq("bad country / network / kind → error", [
  "error" in qOf({ country: "FRA" }),
  "error" in qOf({ network: "telegram" }),
  "error" in qOf({ kind: "stories" }),
], [true, true, true]);
eq("posts: no trending / views sort", ["error" in qOf({ kind: "posts", sort: "trending" }), "error" in qOf({ kind: "posts", sort: "views" }), qOf({ kind: "posts", sort: "likes" })], [
  true,
  true,
  { network: "all", kind: "posts", sort: "likes", limit: 48 },
]);
// repinned 2026-12-06 (TH-AC2): « Trending now » (trending_now) joins the reels' sorts, first
eq("reels: every sort offered", ["trending_now", "trending", "newest", "views", "likes", "oldest"].map((s) => ("query" in feedQueryOf(sp({ sort: s })) ? s : "x")), ["trending_now", "trending", "newest", "views", "likes", "oldest"]);
eq("TH-AC2 posts refuse trending_now (no multiplier — as trending)", ["error" in qOf({ kind: "posts", sort: "trending_now" }), qOf({ sort: "TRENDING_NOW" })], [true, { network: "all", kind: "reels", sort: "trending_now", limit: 48 }]);
eq("limit clamped 1–100, junk → 48", [qOf({ limit: "0" }), qOf({ limit: "500" }), qOf({ limit: "abc" }), qOf({ limit: "12.7" })].map((q) => ("limit" in q ? q.limit : null)), [1, 100, 48, 12]);
eq("a cursor that is not printable ASCII is dropped", ["cursor" in (qOf({ cursor: "f1.abc" }) as object), "cursor" in (qOf({ cursor: "a b" }) as object)], [true, false]);
eq("network + kind case-insensitive", qOf({ network: "TikTok", kind: "Posts", sort: "OLDEST" }), { network: "tiktok", kind: "posts", sort: "oldest", limit: 48 });

// ── the selection ──
const P = [
  { handle: "ana", network: "instagram", country: "FR" },
  { handle: "bea", network: "instagram", country: "us" },
  { handle: "ana", network: "tiktok", country: "FR" },
  { handle: "cy", network: "tiktok", country: "US" },
];
const keys = (ps: { handle: string; network: string }[]) => ps.map((p) => profileKey(p.network, p.handle));
eq("country = the profile's (case-insensitive)", keys(selectProfiles(P, { country: "US", network: "all" })), ["instagram:bea", "tiktok:cy"]);
eq("network filter", keys(selectProfiles(P, { network: "tiktok" })), ["tiktok:ana", "tiktok:cy"]);
eq("country + network", keys(selectProfiles(P, { country: "FR", network: "instagram" })), ["instagram:ana"]);
eq("every profile", selectProfiles(P, { network: "all" }).length, 4);

// ── the order across profiles ──
const NOW = Date.parse("2026-12-06T12:00:00Z");
const DAY = 24 * 3600 * 1000;
const at = (daysAgo: number) => new Date(NOW - daysAgo * DAY).toISOString();
/** a profile's reels: views newest first, reel i posted i+2 days ago */
const reels = (handle: string, network: string, views: number[], likes?: number[]): FeedRow[] =>
  views.map((v, i) => ({
    id: `${network}:${handle}:${i}`,
    agency_created_at: at(i + 2),
    network,
    profile_handle: handle,
    stats: { views: v, likes: likes?.[i] ?? Math.round(v / 10), posted_at: at(i + 2) },
  }));
// ana (small account): median ~1 000; its newest reel 5 000 = ×5. bea (big): median ~100 000; newest 200 000 = ×2
const ana = reels("ana", "instagram", [5000, 1000, 1000, 1000, 1000, 1000, 1000]);
const bea = reels("bea", "instagram", [200000, 100000, 100000, 100000, 100000, 100000, 100000]);
const refs = [
  { handle: "ana", network: "instagram" },
  { handle: "bea", network: "instagram" },
];
const plan = planFeed(refs, [...bea, ...ana], "reels", "trending", { now: NOW });
eq("trending: the small account's ×5 above the big account's ×2 (own multiplier per profile)", plan.ids.slice(0, 2), ["instagram:ana:0", "instagram:bea:0"]);
const own = libraryMultipliersRaw(ana.map(sampleOfRow), ana.map(sampleOfRow), NOW);
eq("a reel's multiplier = its library's (the per-profile number)", [plan.mult?.get("instagram:ana:0"), plan.mult?.get("instagram:ana:3")], [own.get("instagram:ana:0"), own.get("instagram:ana:3")]);
eq("views: raw views across profiles", planFeed(refs, [...ana, ...bea], "reels", "views", { now: NOW }).ids.slice(0, 2), ["instagram:bea:0", "instagram:bea:1"]);
eq("newest: by date across profiles, id breaking ties", planFeed(refs, [...ana, ...bea], "reels", "newest", { now: NOW }).ids.slice(0, 4), [
  "instagram:ana:0",
  "instagram:bea:0",
  "instagram:ana:1",
  "instagram:bea:1",
]);
eq("oldest: the reverse date order", planFeed(refs, [...ana, ...bea], "reels", "oldest", { now: NOW }).ids.slice(0, 2), ["instagram:ana:6", "instagram:bea:6"]);
const posts = planFeed(refs, [...ana, ...bea], "posts", "likes", { now: NOW });
eq("posts: no multipliers; likes high → low", [posts.mult, posts.ids[0]], [null, "instagram:bea:0"]);
eq("every row kept once, owned by its profile", [plan.ids.length, new Set(plan.ids).size, plan.owner.get("instagram:bea:3")], [14, 14, "instagram:bea"]);

// TH-AC2 (2026-12-06 — the CRM's « Trending now »): the Trending score worn by the reel's age, across profiles. cy: a
// reel posted 200 days ago at ×60 among 1 000-view reels — first by trending (all time), far down by trending now
const cy: FeedRow[] = [
  ...reels("cy", "instagram", [1000, 1000, 1000, 1000, 1000, 1000, 1000]),
  { id: "instagram:cy:old", agency_created_at: at(1), network: "instagram", profile_handle: "cy", stats: { views: 60000, likes: 6000, posted_at: at(200) } },
];
const refs3 = [...refs, { handle: "cy", network: "instagram" }];
const allTime = planFeed(refs3, [...ana, ...bea, ...cy], "reels", "trending", { now: NOW });
const nowPlan = planFeed(refs3, [...ana, ...bea, ...cy], "reels", "trending_now", { now: NOW });
eq("TH-AC2 trending (all time): the 200-day ×60 first, then ana's ×5, bea's ×2", allTime.ids.slice(0, 3), ["instagram:cy:old", "instagram:ana:0", "instagram:bea:0"]);
eq("TH-AC2 trending now: ana's ×5 and bea's ×2 (2 days) first; the 200-day ×60 (÷ (1 + 200/14)² ≈ 0.26) below the usual reels", [nowPlan.ids.slice(0, 2), nowPlan.ids.indexOf("instagram:cy:old") > nowPlan.ids.indexOf("instagram:ana:1"), nowPlan.ids.length], [
  ["instagram:ana:0", "instagram:bea:0"],
  true,
  22,
]);
eq("TH-AC2 the same multipliers in both (only the order changes)", [...nowPlan.mult!].every(([k, v]) => allTime.mult!.get(k) === v), true);

// a row of a non-selected profile, a same handle on another network, a duplicate → dropped / once
const stray: FeedRow[] = [
  { id: "x1", agency_created_at: at(1), network: "instagram", profile_handle: "zed", stats: { views: 9e9 } },
  { id: "x2", agency_created_at: at(1), network: "tiktok", profile_handle: "ana", stats: { views: 9e9 } },
];
const p2 = planFeed(refs, [...ana, ...ana, ...stray], "reels", "views", { now: NOW });
eq("not selected (other handle / other network) dropped; duplicates once", [p2.ids.includes("x1"), p2.ids.includes("x2"), p2.ids.length], [false, false, 7]);

// collab: c1 owned by zed (not selected) and shared by bea → listed once, under bea, with bea's multiplier
const collab: FeedRow = { id: "c1", agency_created_at: at(3), network: "instagram", profile_handle: "zed", stats: { views: 300000, likes: 1 } };
const p3 = planFeed(
  [
    { handle: "ana", network: "instagram", shared: ["c1"] },
    { handle: "bea", network: "instagram", shared: ["c1"] },
  ],
  [...ana, ...bea, collab],
  "reels",
  "views",
  { now: NOW },
);
const beaHist = [...bea, collab].map(sampleOfRow);
eq("a shared reel: listed once, under the first selected profile that shares it", [p3.ids.filter((i) => i === "c1").length, p3.owner.get("c1")], [1, "instagram:ana"]);
const p4 = planFeed([{ handle: "bea", network: "instagram", shared: ["c1"] }], [...bea, collab], "reels", "views", { now: NOW });
eq("…its multiplier over that profile's history (own + shared)", p4.mult?.get("c1"), libraryMultipliersRaw(beaHist, beaHist, NOW).get("c1"));
eq("…and the shared reel counts in that profile's other reels' baselines", p4.mult?.get("instagram:bea:0"), libraryMultipliersRaw(beaHist, beaHist, NOW).get("instagram:bea:0"));
const p5 = planFeed([{ handle: "zed", network: "instagram" }, { handle: "bea", network: "instagram", shared: ["c1"] }], [...bea, collab], "reels", "views", { now: NOW });
eq("a shared reel whose owner is selected stays the owner's", p5.owner.get("c1"), "instagram:zed");

// ── the pages ──
const ids = Array.from({ length: 10 }, (_, i) => `i${i}`);
const q1 = { kind: "reels", sort: "trending", limit: 4 } as const;
const pg1 = pageOfFeed(ids, q1);
const pg2 = pageOfFeed(ids, { ...q1, cursor: pg1.next_cursor! });
const pg3 = pageOfFeed(ids, { ...q1, cursor: pg2.next_cursor! });
eq("pages only append, the last has no cursor", [pg1.pageIds, pg2.pageIds, pg3.pageIds, pg3.next_cursor, pg1.total], [
  ["i0", "i1", "i2", "i3"],
  ["i4", "i5", "i6", "i7"],
  ["i8", "i9"],
  null,
  10,
]);
eq("cursor round-trip", decodeFeedCursor(encodeFeedCursor(48, "posts", "likes"), "posts", "likes"), 48);
eq("another kind / sort's cursor = the first page", [
  decodeFeedCursor(encodeFeedCursor(48, "reels", "likes"), "posts", "likes"),
  decodeFeedCursor(encodeFeedCursor(48, "reels", "likes"), "reels", "views"),
  decodeFeedCursor("o1.junk", "reels", "views"),
  pageOfFeed(ids, { ...q1, cursor: encodeFeedCursor(4, "reels", "newest") }).pageIds[0],
], [null, null, null, "i0"]);

// ── the page out ──
const item = (id: string, handle: string, stats: Partial<NonNullable<TrendingItem["stats"]>> | null): TrendingItem =>
  ({
    id,
    type: "reel",
    network: "instagram",
    country: "US",
    status: "todo",
    author_handle: `@${handle}`,
    original_url: "",
    caption: null,
    tags: [],
    model: null,
    models: [],
    models_done: ["Elena"],
    added_by: { id: handle, name: handle },
    created_at: at(2),
    updated_at: at(2),
    media: [],
    source: "profile",
    profile: { handle },
    profile_models: ["Elena"],
    ...(stats ? { stats: { views: null, likes: null, comments: null, shares: null, saves: null, followers: null, posted_at: null, engagement_rate: null, measured_at: null, ...stats } } : {}),
  }) as TrendingItem;
const profs = new Map<string, FeedProfile>([
  ["instagram:ana", { handle: "ana", network: "instagram", name: "Ana", avatar_url: null, country: "FR" }],
  ["instagram:bea", { handle: "bea", network: "instagram", name: "Bea", avatar_url: "https://x/a.jpg", country: "US" }],
]);
const out = feedPageOut(
  [item("a", "ana", { views: 10 }), item("b", "bea", { views: 10, viral_multiplier: 7 }), item("gone", "zed", null)],
  { owner: new Map([["a", "instagram:ana"], ["b", "instagram:bea"]]), mult: new Map([["a", 4.26], ["b", 1]]) },
  profs,
);
eq("multiplier rounded into stats.viral_multiplier; the mirror's own kept", out.items.map((i) => i.stats?.viral_multiplier), [roundViral(4.26), 7]);
eq("profile_handle + profile_network on each item; an unowned id skipped", out.items.map((i) => [i.id, i.profile_handle, i.profile_network]), [
  ["a", "ana", "instagram"],
  ["b", "bea", "instagram"],
]);
eq("To do / Done fields kept (status, models_done, profile_models, profile)", [out.items[0].status, out.items[0].models_done, out.items[0].profile_models, out.items[0].profile], ["todo", ["Elena"], ["Elena"], { handle: "ana" }]);
eq("profiles = this page's, by <network>:<handle>", Object.keys(out.profiles), ["instagram:ana", "instagram:bea"]);
eq("posts: no multiplier added", feedPageOut([item("a", "ana", { views: 10 })], { owner: new Map([["a", "instagram:ana"]]), mult: null }, profs).items[0].stats?.viral_multiplier, undefined);

// ── the mock's composition ──
const mockProfiles: TrendingProfile[] = [
  { handle: "ana", name: "Ana", avatar_url: null, network: "instagram", country: "FR", reel_count: 0, post_count: 0, last_check_at: null, status: "ready", expected_count: null },
  { handle: "bea", name: "Bea", avatar_url: null, network: "instagram", country: "US", reel_count: 0, post_count: 0, last_check_at: null, status: "ready", expected_count: null },
];
const libs: Record<string, TrendingItem[]> = {
  ana: Array.from({ length: 150 }, (_, i) => ({ ...item(`ana${i}`, "ana", { views: 1000 + i, posted_at: at(i + 2) }), created_at: at(i + 2) })),
  bea: Array.from({ length: 3 }, (_, i) => ({ ...item(`bea${i}`, "bea", { views: 5, posted_at: at(i + 1.5) }), created_at: at(i + 1.5) })),
};
const lib = async (h: string, q: { cursor?: string; limit?: number }) => {
  const all = libs[h] ?? [];
  const off = q.cursor ? Number(q.cursor) : 0;
  const lim = q.limit ?? 50;
  return { items: all.slice(off, off + lim), next_cursor: off + lim < all.length ? String(off + lim) : null };
};
const fake = { profiles: async () => mockProfiles, profileReels: lib, profilePosts: async () => ({ items: [], next_cursor: null }) };
const mq: FeedQuery = { network: "all", kind: "reels", sort: "newest", limit: 5 };
const m1 = await composeFeed(fake, mq, { now: NOW });
eq("mock: every page of every library read; one newest list", [m1.total, m1.items.map((i) => i.id), m1.sorted], [153, ["bea0", "ana0", "bea1", "ana1", "bea2"], "newest"]);
const m2 = await composeFeed(fake, { ...mq, cursor: m1.next_cursor! }, { now: NOW });
eq("mock: next page appends", m2.items.map((i) => i.id), ["ana2", "ana3", "ana4", "ana5", "ana6"]);
const m3 = await composeFeed(fake, { ...mq, country: "US" }, { now: NOW });
eq("mock: the market filters by the profile's country", [m3.total, Object.keys(m3.profiles)], [3, ["instagram:bea"]]);
eq("mock: posts empty", (await composeFeed(fake, { ...mq, kind: "posts" }, { now: NOW })).total, 0);

// ── the UI's pure side (TH-AC1 — src/components/trending/trendingModel.ts): the switch's URL, the route's query, the
//    page merge, the chip → library ──
{
  const M = await import("@/components/trending/trendingModel");
  const rd = (q: string, last: string | null = null) => M.readTrUrl(new URLSearchParams(q), last);
  const c0 = rd("view=content");
  eq("UI view=content: All content with its defaults (Reels, All, Trending — not in the URL), the last character", [c0.view, rd("view=content", "c-elena").content], [
    "content",
    { network: null, country: null, kind: "reels", status: "all", character: "c-elena" },
  ]);
  eq("UI view=content: every filter read (the network only in this view)", [rd("view=content&network=tiktok&country=fr&kind=posts&status=todo&character=all&sort=oldest&window=week").content, rd("view=profiles&network=tiktok").content.network], [
    { network: "tiktok", country: "FR", kind: "posts", status: "todo", character: null, sort: "oldest", win: "week" },
    null,
  ]);
  eq("UI sort: a sort the kind does not offer reads as none (the kind's default)", [rd("view=content&kind=posts&sort=views").content.sort, rd("view=content&sort=oldest").content.sort, rd("view=content&sort=underperforming").content.sort], [undefined, "oldest", "trending"]);
  const f = rd("view=content&network=instagram&country=US&kind=posts&status=done&character=c-elena&sort=likes&window=month").content;
  eq("UI contentSearch: round trip; defaults left out; the character always named", [M.contentSearch(f), M.contentSearch(c0.content), M.contentSearch({ ...c0.content, sort: "newest" }), M.contentSearch({ ...c0.content, kind: "posts", sort: "newest" })], [
    "view=content&network=instagram&country=US&kind=posts&status=done&character=c-elena&sort=likes&window=month",
    "view=content&character=all",
    "view=content&character=all&sort=newest",
    "view=content&kind=posts&character=all",
  ]);
  eq("UI Reels → Posts: Trending / Most views fall back to Posts' default (Newest)", [M.contentSortOf("posts", "trending"), M.contentSortOf("posts", "views"), M.contentSortOf("posts", "likes"), M.contentSortOf("reels", undefined), M.contentSortOf("posts", undefined)], ["newest", "newest", "likes", "trending", "newest"]);
  eq("UI the route's query: the names are the route's (Newest = newest), All = all; the route reads it back", [M.contentFeedSearch(c0.content), M.contentFeedSearch(f), qOf(Object.fromEntries(new URLSearchParams(M.contentFeedSearch({ ...f, kind: "reels", sort: "oldest" }))))], [
    "country=all&network=all&kind=reels&sort=trending",
    "country=US&network=instagram&kind=posts&sort=likes",
    { country: "US", network: "instagram", kind: "reels", sort: "oldest", limit: 48 },
  ]);
  eq("UI every sort each kind offers is the route's", (["reels", "posts"] as const).map((k) => M.CONTENT_SORTS[k].every((s) => "query" in feedQueryOf(sp({ kind: k, sort: s })))), [true, true]);
  eq("UI the switch: stored side (default Profiles); the tab's network + Region carried both ways", [
    M.followedModeOf(null), M.followedModeOf("content"), M.followedModeOf("x"),
    M.toContentSearch(rd("view=content&kind=posts&character=all").content, { network: "tiktok", country: "FR" }),
    M.toProfilesSearch(rd("view=profiles&character=c-elena&account_type=t1").prof, { network: null, country: "US" }),
  ], ["profiles", "content", "profiles", "view=content&network=tiktok&country=FR&kind=posts&character=all", "view=profiles&country=US&character=c-elena&account_type=t1"]);
  type K = { id: string; profile_handle: string; profile_network: string };
  const k = (id: string, h: string, n = "instagram"): K => ({ id, profile_handle: h, profile_network: n });
  eq("UI a next page: appended in order, each <network>:<handle>:<id> once", M.mergeContentPage([k("a", "ana"), k("b", "ana")], [k("b", "ana"), k("c", "bea"), k("b", "ana", "tiktok"), k("c", "bea")]).map(M.contentKeyOf), [
    "instagram:ana:a", "instagram:ana:b", "instagram:bea:c", "tiktok:ana:b",
  ]);
  const profs = { "instagram:ana": { handle: "ana", network: "instagram", name: "Ana", avatar_url: "https://x/a.jpg" } };
  const chip = M.contentChipOf(k("a", "ana"), profs);
  eq("UI the chip: the page's profile, else the item's handle + network", [chip, M.contentChipOf(k("z", "zed", "tiktok"), profs)], [
    { handle: "ana", network: "instagram", name: "Ana", avatar: "https://x/a.jpg", platform: "instagram" },
    { handle: "zed", network: "tiktok", name: null, avatar: null, platform: "tiktok" },
  ]);
  eq("UI the chip → the library (network named; kind / status / character / Sort / window carried; Oldest → the library's default)", [M.libraryFromContent(chip, f), M.libraryFromContent(chip, { ...c0.content, sort: "oldest", character: null })], [
    "profile=ana&network=instagram&kind=posts&status=done&character=c-elena&sort=likes&window=month",
    "profile=ana&network=instagram&character=all",
  ]);
  eq("UI the phone's badge: All content's filters off their defaults", [M.filterBadge("content", { ...c0, content: c0.content }), M.filterBadge("content", { ...c0, content: { ...f, character: null } }), M.filterBadge("content", { ...c0, content: { ...c0.content, sort: "trending" } })], [0, 6, 0]);
  // TH-AC2: « Trending now » first in both menus, then « Trending (all time) » (still the default value `trending`)
  eq("UI TH-AC2 the menus: a library's and All content's Reels — Trending now, Trending (all time), …; Posts unchanged; the Trending tab keeps its four", [
    M.LIB_SORT_ORDER.map((k) => M.LIB_SORT_WORD[k]), M.CONTENT_SORTS.reels.map((k) => M.CONTENT_SORT_WORD[k]), M.CONTENT_SORTS.posts, M.SORT_ORDER.map((k) => M.SORT_WORD[k]), M.DEFAULT_SORT, M.contentDefaultSort("reels"),
  ], [
    ["Trending now", "Trending (all time)", "Newest", "Most views", "Most likes"],
    ["Trending now", "Trending (all time)", "Newest", "Most views", "Most likes", "Oldest"],
    ["newest", "likes", "oldest"],
    ["Newest", "Trending", "Most views", "Most likes"],
    "trending", "trending",
  ]);
  eq("UI TH-AC2 the URL: sort=trending_now read and written (library, All content); the Trending tab reads it as Trending; Posts → Newest; the chip carries it", [
    rd("profile=ana&sort=trending_now").lib.sort, rd("view=content&sort=trending_now").content.sort, rd("sort=trending_now").tr.sort, rd("view=content&kind=posts&sort=trending_now").content.sort,
    M.libSearch({ handle: "ana" }, { kind: "reels", status: "all", character: null, sort: "trending_now" }), M.contentSearch({ ...c0.content, sort: "trending_now" }),
    M.contentFeedSearch({ ...c0.content, sort: "trending_now" }), M.contentSortOf("posts", "trending_now"), M.libraryFromContent(chip, { ...c0.content, sort: "trending_now", character: null }),
  ], [
    "trending_now", "trending_now", "trending", undefined,
    "profile=ana&character=all&sort=trending_now", "view=content&character=all&sort=trending_now",
    "country=all&network=all&kind=reels&sort=trending_now", "newest", "profile=ana&network=instagram&character=all&sort=trending_now",
  ]);
  eq("UI TH-AC2 trendingNowScore is the server's (age 0, a date to come, 14 days → ÷ 4)", [M.trendingNowScore(8, NOW, NOW), M.trendingNowScore(8, NOW + DAY, NOW), M.trendingNowScore(8, NOW - 14 * DAY, NOW)], [8, 8, 2]);
  // the client's own order (an unsorted source) = the server's: each row with its rounded multiplier and an equal rate (no nudge)
  const crow = (r: FeedRow) =>
    ({ item: { ...item(r.id, r.profile_handle ?? "", null), created_at: r.agency_created_at }, stats: { ...(r.stats as object), engagement_rate: 0.1, viral_multiplier: roundViral(nowPlan.mult!.get(r.id) ?? null) } }) as unknown as Parameters<typeof M.libRows>[0][number];
  const crows = [...ana, ...bea, ...cy].map(crow);
  const lf = { kind: "reels", status: "all", character: null } as const;
  eq("UI TH-AC2 an unsorted list sorted here by trending_now = the server's top; by trending = the server's top", [
    M.libRows(crows, { ...lf, sort: "trending_now" }, null).slice(0, 3).map((r) => r.item.id), nowPlan.ids.slice(0, 3),
    M.libRows(crows, { ...lf, sort: "trending" }, null).slice(0, 3).map((r) => r.item.id), allTime.ids.slice(0, 3),
  ], [nowPlan.ids.slice(0, 3), nowPlan.ids.slice(0, 3), allTime.ids.slice(0, 3), allTime.ids.slice(0, 3)]);
  eq("UI TH-AC2 the server's trending_now order stands (presorted: never re-sorted)", M.contentRows([...crows].reverse(), { ...c0.content, sort: "trending_now" }, null, true).map((r) => r.item.id)[0], "instagram:cy:old");
  eq("UI tiles: Oldest leads with the date as Newest", [M.tileSortOf("oldest"), M.tileSortOf("views")], ["newest", "views"]);
  const row = (id: string, d: number) => ({ item: { ...item(id, "ana", { posted_at: at(d) }), created_at: at(d) }, stats: { posted_at: at(d) } }) as unknown as Parameters<typeof M.contentRows>[0][number];
  const rs = [row("n1", 1), row("n3", 3), row("n2", 2)];
  eq("UI contentRows: the server's order stands (presorted); else Oldest = Newest reversed", [M.contentRows(rs, c0.content, null, true).map((r) => r.item.id), M.contentRows(rs, { ...c0.content, sort: "oldest" }, null).map((r) => r.item.id), M.contentRows(rs, { ...c0.content, sort: "newest" }, null).map((r) => r.item.id)], [
    ["n1", "n3", "n2"], ["n3", "n2", "n1"], ["n1", "n2", "n3"],
  ]);
}

console.log(fail ? `\n${fail} FAILED` : "\nall passed");
process.exit(fail ? 1 : 0);
