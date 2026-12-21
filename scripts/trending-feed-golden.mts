// All content golden (TH-AC1, 2026-12-06 — src/lib/trending/feed.ts): the query read and clamped, the market / network
// selection (the PROFILE's country), one order across profiles with each reel's own library multiplier, collab reels
// listed once, the offset cursor, the page's items + profiles, the mock's composition. TH-AC1b: the CRM's route
// (/api/v1/profiles/feed) — the query mapped, its page read by the agency source (fake fetch), the stored source's page
// = the CRM's order + the store's rows (fake Supabase). Offline: no network, no Supabase.
//                                                                      npm run trending:feed-golden   (exit 0 = all passed)
import {
  FEED_PAGE_SIZE,
  composeFeed,
  crmFeedSearch,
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
eq("TH-AC1b period: 30 / 90 / 365 kept, all = absent, anything else → error", [qOf({ period: "30" }), qOf({ period: "365", sort: "views" }), qOf({ period: "ALL" }), "error" in qOf({ period: "7" }), "error" in qOf({ period: "month" })], [
  { network: "all", kind: "reels", sort: "newest", period: "30", limit: 48 },
  { network: "all", kind: "reels", sort: "views", period: "365", limit: 48 },
  { network: "all", kind: "reels", sort: "newest", limit: 48 },
  true,
  true,
]);

// ── TH-AC1b: the CRM's query (GET /api/v1/profiles/feed) ──
const crmQ = (o: Record<string, string>) => Object.fromEntries(new URLSearchParams(crmFeedSearch(qOf(o) as FeedQuery)));
eq("CRM query: Newest = latest, every market = team=all, every network = platform=all, all time = period=all, offset 0", crmQ({}), {
  team: "all", platform: "all", kind: "reels", sort: "latest", period: "all", offset: "0", limit: "48",
});
eq("CRM query: the market, the network, posts, the period, the limit; the other sorts by their own name", [
  crmQ({ country: "fr", network: "tiktok", kind: "posts", sort: "oldest", period: "90", limit: "100" }),
  ["trending_now", "trending", "views", "likes", "oldest"].map((s) => crmQ({ sort: s }).sort),
], [
  { team: "FR", platform: "tiktok", kind: "posts", sort: "oldest", period: "90", offset: "0", limit: "100" },
  ["trending_now", "trending", "views", "likes", "oldest"],
]);
eq("CRM query: our cursor → its offset; another kind / sort's cursor → 0", [
  crmQ({ sort: "views", cursor: encodeFeedCursor(96, "reels", "views") }).offset,
  crmQ({ sort: "likes", cursor: encodeFeedCursor(96, "reels", "views") }).offset,
  crmQ({ kind: "posts", sort: "likes", cursor: encodeFeedCursor(96, "reels", "likes") }).offset,
], ["96", "0", "0"]);

// 2026-12-20 (contract §8): one account type's All content — the route's type= goes to the CRM as type=
eq("type: kept, sent to the CRM as type=, a uuid lower-cased, a bad id refused", [
  qOf({ type: "crm:DE:abc", country: "de" }), crmQ({ type: "crm:DE:abc", country: "de" }).type, (qOf({ type: "0F8FAD5B-D9CB-469F-A165-70867728950E" }) as FeedQuery).type, "error" in qOf({ type: "a b" }), "error" in qOf({ type: "x".repeat(101) }),
], [
  { country: "DE", network: "all", kind: "reels", sort: "newest", type: "crm:DE:abc", limit: 48 }, "crm:DE:abc", "0f8fad5b-d9cb-469f-a165-70867728950e", true, true,
]);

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
{
  // 2026-12-21: one record per market, one name — any of its ids = the type in every market, the market then narrows
  const TP = [{ ...P[0], account_types: [{ id: "crm:FR:1", name: "big ass" }] }, { ...P[1], account_types: [{ id: "crm:US:1", name: " Big Ass" }] }, { ...P[3], account_types: [{ id: "crm:US:2", name: "Gym" }] }];
  eq("type: the same type in every market (by name), from any market's id; the market narrows it; an unknown id: none", [
    keys(selectProfiles(TP, { network: "all", type: "crm:US:1" })), keys(selectProfiles(TP, { network: "all", type: "crm:FR:1" })),
    keys(selectProfiles(TP, { network: "all", type: "crm:FR:1", country: "US" })), keys(selectProfiles(TP, { network: "all", type: "crm:DE:9" })),
  ], [["instagram:ana", "instagram:bea"], ["instagram:ana", "instagram:bea"], ["instagram:bea"], []]);
}
eq("type: the profiles filed in that account type (the mock's)", keys(selectProfiles([{ ...P[0], account_types: [{ id: "t1" }] }, { ...P[1], account_types: [{ id: "t2" }] }, P[2]], { network: "all", type: "t1" })), ["instagram:ana"]);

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

eq("mock: the period (posted within N days; the multipliers stay the library's)", [(await composeFeed(fake, { ...mq, period: "30", limit: 100 }, { now: NOW })).total, (await composeFeed(fake, { ...mq, period: "365" }, { now: NOW })).total], [3 + 29, 153]);

// ── TH-AC1b: the CRM's page (agency.ts agencyFeed, fake fetch) and the stored source's (stored.ts feed, fake Supabase) ──
{
  const { agencySource } = await import("@/lib/trending/agency");
  const { storedSource } = await import("@/lib/trending/stored");
  const { R2_PUBLIC } = await import("@/lib/r2");
  const AG = "https://agency.test";
  const env0 = { url: process.env.TRENDING_API_URL, key: process.env.TRENDING_API_KEY };
  const fetch0 = globalThis.fetch;
  const asked: string[] = [];
  const rawOf = (id: string, handle: string, network = "instagram", extra: Record<string, unknown> = {}) => ({
    id, type: "reel", network, country: "US", status: "todo", source: "profile", profile: { handle, network }, author_handle: handle,
    original_url: `https://www.instagram.com/reel/${id}/`, caption: null, notes: [], tags: [], models: [], models_done: [], added_by: "profile-sync",
    created_at: at(3), updated_at: at(3), media: [{ kind: "video", url: `${AG}/v/${id}.mp4`, poster_url: null, content_type: "video/mp4" }],
    stats: { views: 1000, likes: 10, viral_multiplier: 2.5, posted_at: at(3) }, ...extra,
  });
  // the CRM's page: a stored reel, a reel the store doesn't hold yet, a link-only reel, a stored reel of a TikTok profile
  let crm: Record<string, unknown> = {
    items: [
      rawOf("r1", "ana", "instagram", { stats: { views: 9000, likes: 90, viral_multiplier: 6.1, posted_at: at(1) } }),
      rawOf("r2", "bea"),
      { ...rawOf("r3", "bea"), media: [], unavailable_reason: "link_only" },
      rawOf("r4", "@ana", "tiktok", { stats: { views: 50, likes: 1, viral_multiplier: null, posted_at: at(5) } }),
    ],
    total: 7,
    next_offset: 4,
    sorted: "latest",
    profiles: {
      "instagram:ana": { handle: "ana", network: "instagram", name: "Ana", avatar_url: "https://cdn.test/ana.jpg", country: "us", models: ["Elena"] },
      "instagram:bea": { handle: "bea", network: "instagram", name: "Bea", avatar_url: null, country: "US" },
      "tiktok:ana": { name: "Ana TT", avatar_url: null, country: "US" },
      "instagram:zed": { handle: "zed", network: "instagram", name: "Zed", avatar_url: null, country: "US" },
    },
  };
  let status = 200;
  /** RT1: the statuses the next calls answer before `status` again (a 503 blip) */
  const blips: number[] = [];
  globalThis.fetch = (async (u: string | URL, init?: RequestInit) => {
    asked.push(`${String(u).replace(AG, "")} ${(init?.headers as Record<string, string>)?.Authorization ?? ""}`);
    const st = blips.shift() ?? status;
    return new Response(JSON.stringify(st === 200 ? crm : { error: "storage down" }), { status: st, headers: { "content-type": "application/json", "retry-after": "0" } });
  }) as typeof fetch;
  process.env.TRENDING_API_URL = AG + "/";
  process.env.TRENDING_API_KEY = "test-key";
  try {
    const q: FeedQuery = { network: "all", kind: "reels", sort: "newest", period: "30", limit: 4 };
    const a1 = await agencySource().feed(q);
    if (a1 === "unsupported") throw new Error("agency feed unsupported");
    eq("CRM page: one call, the mapped query, our key", asked, ["/api/v1/profiles/feed?team=all&platform=all&kind=reels&sort=latest&period=30&offset=0&limit=4 Bearer test-key"]);
    eq("CRM page: the order kept; the link-only reel dropped; whose library each is (an @ dropped)", a1.items.map((i) => [i.id, i.profile_network, i.profile_handle]), [
      ["r1", "instagram", "ana"], ["r2", "instagram", "bea"], ["r4", "tiktok", "ana"],
    ]);
    eq("CRM page: next_offset → our cursor (it reads back as the CRM's offset); total = the CRM's; sorted latest = newest", [
      Object.fromEntries(new URLSearchParams(crmFeedSearch({ ...q, cursor: a1.next_cursor! }))).offset, a1.total, a1.sorted,
    ], ["4", 7, "newest"]);
    eq("CRM page: the multiplier as the CRM sent it (stats.viral_multiplier)", a1.items.map((i) => i.stats?.viral_multiplier ?? null), [6.1, 2.5, null]);
    eq("CRM page: this page's profiles only, keyed <network>:<handle> (the key fills a missing handle / network)", [Object.keys(a1.profiles), a1.profiles["tiktok:ana"], a1.profiles["instagram:ana"]], [
      ["instagram:ana", "instagram:bea", "tiktok:ana"],
      { handle: "ana", network: "tiktok", name: "Ana TT", avatar_url: null, country: "US" },
      { handle: "ana", network: "instagram", name: "Ana", avatar_url: "https://cdn.test/ana.jpg", country: "US" },
    ]);
    crm = { ...crm, items: [], next_offset: null, total: 0, sorted: "views" };
    const a2 = await agencySource().feed({ ...q, sort: "views", cursor: a1.next_cursor! });
    eq("CRM page: the end (next_offset null → no cursor); a cursor of another sort asks offset 0", [a2 !== "unsupported" && a2.next_cursor, asked.at(-1)?.includes("&offset=0&")], [null, true]);
    status = 503;
    let err = "";
    let n0 = asked.length;
    try {
      await agencySource().feed(q);
    } catch (e) {
      err = `${(e as { status?: number }).status} ${(e as Error).message}`;
    }
    eq("CRM page: the CRM's storage outage (503 twice: asked once more) → 502 with its words", [err, asked.length - n0], ["502 The agency feed's All content failed (HTTP 503) — “storage down”.", 2]);
    status = 200;
    // RT1: one 503 blip ("retry later") → asked once more, the page answers
    blips.push(503);
    n0 = asked.length;
    const a3 = await agencySource().feed(q);
    eq("CRM page: a 503 blip → asked once more (the same call), the page answers", [asked.length - n0, asked.at(-1) === asked.at(-2), a3 !== "unsupported" && a3.total], [2, true, 0]);
    // any other failure is not asked again
    blips.push(500);
    n0 = asked.length;
    err = "";
    try {
      await agencySource().feed(q);
    } catch (e) {
      err = `${(e as { status?: number }).status}`;
    }
    eq("CRM page: a 500 → not asked again, 502", [err, asked.length - n0], ["502", 1]);

    // the stored source: the CRM's order + the store's rows
    crm = {
      items: [rawOf("r1", "ana", "instagram", { stats: { views: 9000, likes: 90, viral_multiplier: 6.1, posted_at: at(1) } }), rawOf("r2", "bea"), { ...rawOf("r3", "bea"), media: [], unavailable_reason: "link_only" }, rawOf("r4", "ana", "tiktok")],
      total: 4, next_offset: null, sorted: "latest",
      profiles: { "instagram:ana": { handle: "ana", network: "instagram", name: "Ana", avatar_url: "https://cdn.test/ana.jpg", country: "US" }, "instagram:bea": { handle: "bea", network: "instagram", name: "Bea", avatar_url: null, country: "US" }, "tiktok:ana": { handle: "ana", network: "tiktok", name: "Ana", avatar_url: null, country: "US" } },
    };
    const ours = (id: string) => [{ n: 0, key: `trending/instagram/${id}/0.mp4`, url: `${R2_PUBLIC()}/trending/instagram/${id}/0.mp4`, poster_url: null, bytes: 1, content_type: "video/mp4", src: `${AG}/v/${id}.mp4` }];
    const row = (id: string, handle: string, network: string, extra: Record<string, unknown> = {}) => ({
      id, raw: rawOf(id, handle, network, { stats: { views: 1, likes: 0, viral_multiplier: 1.1, posted_at: at(3) } }), media: [], files: null, status: "todo", models_done: [], source: "profile",
      profile_handle: handle, profile_models: ["Old"], agency_created_at: at(3), copy_status: "lazy", copy_attempts: 0, ...extra,
    });
    const tables: Record<string, Record<string, unknown>[]> = {
      // r1 copied + marked done by Elena; r2 not in the store yet; r4 stored with no readable file (its raw has no media)
      trending_items: [row("r1", "ana", "instagram", { files: ours("r1"), status: "done", models_done: ["Elena"], copy_status: "done" }), row("r4", "ana", "tiktok", { raw: { ...rawOf("r4", "ana", "tiktok"), media: [] } }), row("rX", "zed", "instagram")],
      trending_profiles: [
        { handle: "ana", network: "instagram", avatar_key: "trending/avatars/ana.jpg", models: ["Elena", "Valentine"], removed_at: null },
        { handle: "ana", network: "tiktok", avatar_key: null, models: ["Elena"], removed_at: null },
        { handle: "bea", network: "instagram", avatar_key: null, models: null, removed_at: "2026-12-01T00:00:00Z" },
      ],
    };
    const reads: string[] = [];
    const admin = {
      from(t: string) {
        const fs: ((r: Record<string, unknown>) => boolean)[] = [];
        const desc: string[] = [t];
        const b = {
          select: () => b,
          in(c: string, v: unknown[]) {
            fs.push((r) => v.includes(r[c]));
            desc.push(`${c} in ${v.join(",")}`);
            return b;
          },
          is(c: string, v: null) {
            fs.push((r) => (r[c] ?? null) === v);
            return b;
          },
          then(ok: (v: { data: unknown[]; error: null }) => unknown) {
            reads.push(desc.join(" "));
            return Promise.resolve({ data: (tables[t] ?? []).filter((r) => fs.every((f) => f(r))), error: null }).then(ok);
          },
        };
        return b;
      },
    };
    const copies: string[][] = [];
    asked.length = 0;
    const s1 = await storedSource(admin as never, { ask: (ids) => copies.push(ids) }).feed(q);
    if (s1 === "unsupported") throw new Error("stored feed unsupported");
    eq("store: 1 CRM call + 2 store reads (the page's rows, the page's profiles)", [asked.length, reads], [1, ["trending_items id in r1,r2,r4", "trending_profiles handle in ana,bea"]]);
    eq("store: the CRM's order kept (link-only dropped)", s1.items.map((i) => `${i.profile_network}:${i.profile_handle}:${i.id}`), ["instagram:ana:r1", "instagram:bea:r2", "tiktok:ana:r4"]);
    eq("store: a stored row = the Lab's (our copy, its marks, the profile's current models); the CRM's stats (its multiplier)", [
      s1.items[0].media[0].url, s1.items[0].status, s1.items[0].models_done, s1.items[0].profile_models, s1.items[0].profile, s1.items[0].stats?.viral_multiplier, s1.items[0].stats?.views,
    ], [`${R2_PUBLIC()}/trending/instagram/r1/0.mp4`, "done", ["Elena"], ["Elena", "Valentine"], { handle: "ana" }, 6.1, 9000]);
    eq("store: an id the store doesn't hold yet, or holds with no file = the CRM's item", [s1.items[1].media[0].url, s1.items[2].media[0].url, s1.items[2].profile_handle], [`${AG}/v/r2.mp4`, `${AG}/v/r4.mp4`, "ana"]);
    eq("store: the copies asked for the rows read (as a library: the lazy one, not the copied one)", copies, [["r4"]]);
    eq("store: the profiles = the CRM's, our avatar copy when the store has one", [s1.profiles["instagram:ana"].avatar_url, s1.profiles["instagram:bea"], s1.total, s1.sorted, s1.next_cursor], [
      `${R2_PUBLIC()}/trending/avatars/ana.jpg`, { handle: "bea", network: "instagram", name: "Bea", avatar_url: null, country: "US" }, 4, "newest", null,
    ]);
    delete process.env.TRENDING_API_KEY;
    eq("store: no agency configured → unsupported (the route's 503), nothing asked", [await storedSource(admin as never).feed(q), asked.length], ["unsupported", 1]);
  } finally {
    globalThis.fetch = fetch0;
    if (env0.url === undefined) delete process.env.TRENDING_API_URL;
    else process.env.TRENDING_API_URL = env0.url;
    if (env0.key === undefined) delete process.env.TRENDING_API_KEY;
    else process.env.TRENDING_API_KEY = env0.key;
  }
}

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
  // repinned 2026-12-20 (DONE-GONE, contract §8e): `status` and `window` are no longer read (All, no Posted filter)
  eq("UI view=content: every filter read (the network only in this view); status / window ignored", [rd("view=content&network=tiktok&country=fr&kind=posts&status=todo&character=all&sort=oldest&window=week").content, rd("view=profiles&network=tiktok").content.network], [
    { network: "tiktok", country: "FR", kind: "posts", status: "all", character: null, sort: "oldest" },
    null,
  ]);
  eq("UI sort: a sort the kind does not offer reads as none (the kind's default)", [rd("view=content&kind=posts&sort=views").content.sort, rd("view=content&sort=oldest").content.sort, rd("view=content&sort=underperforming").content.sort], [undefined, "oldest", "trending"]);
  const f = rd("view=content&network=instagram&country=US&kind=posts&status=done&character=c-elena&sort=likes&window=month").content;
  eq("UI contentSearch: round trip; defaults left out; the character always named", [M.contentSearch(f), M.contentSearch(c0.content), M.contentSearch({ ...c0.content, sort: "newest" }), M.contentSearch({ ...c0.content, kind: "posts", sort: "newest" })], [
    "view=content&network=instagram&country=US&kind=posts&character=c-elena&sort=likes",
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
  eq("UI TH-AC1b the window asks the CRM's 30 days (Past day / week / month); All time asks none", (["day", "week", "month", "all", undefined] as const).map((w) => new URLSearchParams(M.contentFeedSearch({ ...c0.content, win: w })).get("period")), ["30", "30", "30", null, null]);
  eq("UI every sort each kind offers is the route's", (["reels", "posts"] as const).map((k) => M.CONTENT_SORTS[k].every((s) => "query" in feedQueryOf(sp({ kind: k, sort: s })))), [true, true]);
  // repinned 2026-12-20 (contract §8: All content per account type): the account type is the tab's filter too, carried
  // both ways like the network and the Region (All content has its own account type filter now)
  eq("UI the switch: stored side (default Profiles); the tab's network + Region + account type carried both ways", [
    M.followedModeOf(null), M.followedModeOf("content"), M.followedModeOf("x"),
    M.toContentSearch(rd("view=content&kind=posts&character=all").content, { network: "tiktok", country: "FR" }),
    M.toProfilesSearch(rd("view=profiles&character=c-elena&account_type=t1").prof, { network: null, country: "US" }),
    M.toProfilesSearch(rd("view=profiles&character=c-elena").prof, { network: null, country: "US", accountType: "t1" }),
    M.toContentSearch(rd("view=content&character=all").content, { network: null, country: "DE", accountType: "crm:DE:abc" }),
  ], ["profiles", "content", "profiles", "view=content&network=tiktok&country=FR&kind=posts&character=all", "view=profiles&country=US&character=c-elena",
    "view=profiles&country=US&character=c-elena&account_type=t1", "view=content&country=DE&character=all&account_type=crm%3ADE%3Aabc"]);
  type K = { id: string; profile_handle: string; profile_network: string };
  const k = (id: string, h: string, n = "instagram"): K => ({ id, profile_handle: h, profile_network: n });
  eq("UI a next page: appended in order, each <network>:<handle>:<id> once", M.mergeContentPage([k("a", "ana"), k("b", "ana")], [k("b", "ana"), k("c", "bea"), k("b", "ana", "tiktok"), k("c", "bea")]).map(M.contentKeyOf), [
    "instagram:ana:a", "instagram:ana:b", "instagram:bea:c", "tiktok:ana:b",
  ]);
  eq("UI TH-AC1c a collab reel listed under two profiles (same id, two handles, two pages): kept once, the first wins, order kept", [
    M.mergeContentPage(M.mergeContentPage([], [k("a", "ana"), k("x", "ana"), k("x", "bea")]), [k("b", "bea"), k("x", "bea"), k("a", "cleo"), k("c", "cleo")]).map(M.contentKeyOf),
  ], [["instagram:ana:a", "instagram:ana:x", "instagram:bea:b", "instagram:cleo:c"]]);
  const profs = { "instagram:ana": { handle: "ana", network: "instagram", name: "Ana", avatar_url: "https://x/a.jpg" } };
  const chip = M.contentChipOf(k("a", "ana"), profs);
  eq("UI the chip: the page's profile, else the item's handle + network", [chip, M.contentChipOf(k("z", "zed", "tiktok"), profs)], [
    { handle: "ana", network: "instagram", name: "Ana", avatar: "https://x/a.jpg", platform: "instagram" },
    { handle: "zed", network: "tiktok", name: null, avatar: null, platform: "tiktok" },
  ]);
  eq("UI the chip → the library (network named; kind / status / character / Sort / window carried; Oldest → the library's default)", [M.libraryFromContent(chip, f), M.libraryFromContent(chip, { ...c0.content, sort: "oldest", character: null })], [
    "profile=ana&network=instagram&kind=posts&character=c-elena&sort=likes",
    "profile=ana&network=instagram&character=all",
  ]);
  eq("UI the phone's badge: All content's filters off their defaults", [M.filterBadge("content", { ...c0, content: c0.content }), M.filterBadge("content", { ...c0, content: { ...f, character: null } }), M.filterBadge("content", { ...c0, content: { ...c0.content, sort: "trending" } })], [0, 4, 0]);
  // 2026-12-20 (contract §8): one account type's All content — account_type= in the URL, type= to the route
  const ta = rd("view=content&country=DE&account_type=crm:DE:abc").content;
  eq("UI account type: read, written back, asked as the route's type=, counted in the badge; carousels and a bad id refused", [
    ta.accountType, M.contentSearch(ta), new URLSearchParams(M.contentFeedSearch(ta)).get("type"), M.filterBadge("content", { ...c0, content: ta }),
    rd("view=content&account_type=carousels").content.accountType ?? null, rd("view=content&account_type=bad%20id").content.accountType ?? null,
  ], ["crm:DE:abc", "view=content&country=DE&character=all&account_type=crm%3ADE%3Aabc", "crm:DE:abc", 2, null, null]);
  // TH-AC2: « Trending now » first in both menus, then « Trending (all time) » (still the default value `trending`)
  // repinned 2026-12-07 (TS1): Most viewed / Most liked (the CRM's words); the Trending tab = the CRM's Trend Hub Sort
  eq("UI TH-AC2 the menus: a library's and All content's Reels — Trending now, Trending (all time), …; Posts unchanged; the Trending tab the CRM's six", [
    M.LIB_SORT_ORDER.map((k) => M.LIB_SORT_WORD[k]), M.CONTENT_SORTS.reels.map((k) => M.CONTENT_SORT_WORD[k]), M.CONTENT_SORTS.posts, M.SORT_ORDER.map((k) => M.SORT_WORD[k]), M.DEFAULT_SORT, M.contentDefaultSort("reels"),
  ], [
    ["Trending now", "Trending (all time)", "Newest", "Most viewed", "Most liked"],
    ["Trending now", "Trending (all time)", "Newest", "Most viewed", "Most liked", "Oldest"],
    ["newest", "likes", "oldest"],
    ["Trending now", "Trending (all time)", "Latest", "Recently added", "Most viewed", "Most liked"],
    "trending", "trending",
  ]);
  // repinned 2026-12-07 (TS1): the Trending tab offers « Trending now » too — read as is
  eq("UI TH-AC2 the URL: sort=trending_now read and written (library, All content, the Trending tab); Posts → Newest; the chip carries it", [
    rd("profile=ana&sort=trending_now").lib.sort, rd("view=content&sort=trending_now").content.sort, rd("sort=trending_now").tr.sort, rd("view=content&kind=posts&sort=trending_now").content.sort,
    M.libSearch({ handle: "ana" }, { kind: "reels", status: "all", character: null, sort: "trending_now" }), M.contentSearch({ ...c0.content, sort: "trending_now" }),
    M.contentFeedSearch({ ...c0.content, sort: "trending_now" }), M.contentSortOf("posts", "trending_now"), M.libraryFromContent(chip, { ...c0.content, sort: "trending_now", character: null }),
  ], [
    "trending_now", "trending_now", "trending_now", undefined,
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
