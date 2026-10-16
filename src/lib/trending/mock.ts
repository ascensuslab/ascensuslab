// Trending (2026-09-30) — the stand-in feed while the agency's API is being built (TRENDING_API_URL
// unset). SERVER-ONLY. Deterministic, and built from the signed-in user's OWN storage so every file is
// real and on our bucket (a Send to Bulk passes it through — nothing copied, nothing paid):
//   the R2 objects under uploads/{user}/ and characters/{user}/ (≤ LIST_PAGES × 1000 keys each; our own
//   uploads/{user}/trending/ copies left out), newest first → every .mp4 / .webm / .mov a reel (≤ 20),
//   the .jpg / .png / .webp pictures chunked into carousels of 3, 2, 5, 4 slides — ≈ 40 items spread
//   over the last 10 days; handles, countries, networks, tags, models and "added by" from the small
//   fixed lists below, the status by index (every fourth is done). No dimensions / lengths / posters
//   (the files aren't opened: width / height 0, duration null, poster null — the page measures).
//   Empty storage → 12 items whose media `url` is "" (the page shows skeleton tiles, nothing breaks).
// Profiles (2026-09-30): two followed profiles out of the same items — PROFILES below, one "ready", one
// still "downloading" — whose reels are that handle's items (source "profile", profile { handle }).
// Profile posts (2026-10-02): a handle's library is two — its reels (type "reel") and its posts (its
// carousels, the pictures above); never mixed. The handles go by PAIRS of items (reel, carousel side by side
// in the interleave) so every mock profile has both; reel_count / post_count count them.
// Done by (2026-09-30): every item is assigned 0–3 of the six model names and done for 0–2 of those, by
// index; setModelsDone replaces the list in memory like setStatus.
// The source rule (2026-10-03): list() keeps shape.inTrendingTab like the agency (the mock's feed items carry no
// source — all trends; a library's copies are stamped source "profile"). Highlights (2026-10-03): lina.moves has
// three, built from your own files (each its own run of up to 7 of them, videos with no poster — the page measures),
// mara.fit none (highlights []); another network than instagram = not followed (null). Empty storage → none.
// Mark done / todo works here (setStatus), in this server process's memory — the state lives on
// globalThis because each route is its own bundle. The built list is cached per user for TTL_MS.

import { ListObjectsV2Command } from "@aws-sdk/client-s3";
import { createHash } from "node:crypto";
import { R2_BUCKET, R2_PUBLIC, r2Client } from "@/lib/r2";
import type { TrendingFeed } from "@/lib/trending/source";
import { TrendingSourceError } from "@/lib/trending/errors";
import { inTrendingTab } from "@/lib/trending/shape";
import {
  TRENDING_PAGE_SIZE,
  type AccountType,
  type TrendingHighlight,
  type TrendingProfile,
  type TrendingItem,
  type TrendingMedia,
  type TrendingMeta,
  type TrendingProfileLibrary,
  type TrendingProfileReels,
  type TrendingQuery,
  type TrendingStatus,
  type TrendingType,
} from "@/lib/trending/types";

const LIST_PAGES = 3;
const TTL_MS = 60_000;
const MAX_REELS = 20;
const MAX_ITEMS = 40;
const SPAN_MS = 10 * 86_400_000;
const SLIDES = [3, 2, 5, 4];
const EMPTY_ITEMS = 12;

const HANDLES = ["@lina.moves", "@ootd.paris", "@kai.daily", "@mara.fit", "@noor.style", "@jules.cam", "@tess.on.tour", "@rio.loops"];
const COUNTRIES = ["US", "FR", "US", "GB", "FR", "DE"];
const TAGS = [
  { slug: "dance", name: "Dance" },
  { slug: "ootd", name: "OOTD" },
  { slug: "grwm", name: "GRWM" },
  { slug: "travel", name: "Travel" },
  { slug: "fitness", name: "Fitness" },
  { slug: "beauty", name: "Beauty" },
  { slug: "street-style", name: "Street style" },
];
/** the agency's model names (its /meta models: id = name) */
const MODEL_NAMES = ["Anna", "Aria", "Elena", "Elsa", "Katzu", "Valentine"];
const MODELS = MODEL_NAMES.map((n) => ({ id: n, name: n }));
const ADDED_BY = [
  { id: "u-adam", name: "Adam" },
  { id: "u-daniel", name: "Daniel" },
  { id: "u-sofia", name: "Sofia" },
];
const CAPTIONS: (string | null)[] = [
  "golden hour on the quai, no filter needed ✨ #paris #ootd",
  "3 ways to style the same blazer — which one is yours? 1, 2 or 3 👇",
  null,
  "POV: the playlist hits right on the transition 🎧",
  "Mon week-end en 5 photos. Swipe jusqu'au bout pour la dernière 😅",
  "Long one today. We shot this in one take at 6 am because the light on that street only lasts about ten minutes, and honestly it was worth every missed hour of sleep.\n\nGear: phone, a cheap gimbal, and a friend who knows when to stop talking.\n\nSong in the comments. Outfit linked in bio. Tell me which frame you'd print — I keep going back and forth between the second and the last one.\n\n#streetstyle #grwm #morningroutine #film #travel",
  "trying the trend everyone's doing this week — did I nail it?",
  "fit check before the show 🖤",
];

const VIDEO_EXT: Record<string, string> = { mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime" };
const IMAGE_EXT: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };

type Obj = { key: string; at: number; bytes: number; kind: "video" | "image"; type: string };
type Mark = { status?: TrendingStatus; models_done?: string[]; updated_at: string };
type MockState = {
  cache: Map<string, { at: number; items: TrendingItem[] }>;
  marks: Map<string, Map<string, Mark>>;
};
const G = globalThis as typeof globalThis & { __rsTrendingMock?: MockState };
const state: MockState = (G.__rsTrendingMock ??= { cache: new Map(), marks: new Map() });

const hash = (s: string): string => createHash("sha1").update(s).digest("hex");
const hashNum = (s: string): number => parseInt(hash(s).slice(0, 8), 16);
const publicUrl = (key: string): string => `${R2_PUBLIC()}/${key.split("/").map(encodeURIComponent).join("/")}`;

async function listPrefix(prefix: string, skip: string): Promise<Obj[]> {
  const out: Obj[] = [];
  let token: string | undefined;
  for (let p = 0; p < LIST_PAGES; p++) {
    const res = await r2Client().send(
      new ListObjectsV2Command({ Bucket: R2_BUCKET(), Prefix: prefix, MaxKeys: 1000, ContinuationToken: token }),
    );
    for (const o of res.Contents ?? []) {
      const key = o.Key ?? "";
      if (!key || key.startsWith(skip) || !o.Size) continue;
      const ext = key.split(".").pop()?.toLowerCase() ?? "";
      const type = VIDEO_EXT[ext] ?? IMAGE_EXT[ext];
      if (!type) continue;
      out.push({ key, at: o.LastModified?.getTime() ?? 0, bytes: o.Size, kind: VIDEO_EXT[ext] ? "video" : "image", type });
    }
    if (!res.IsTruncated || !res.NextContinuationToken) break;
    token = res.NextContinuationToken;
  }
  return out;
}

const mediaOf = (o: Obj): TrendingMedia => ({
  kind: o.kind,
  url: publicUrl(o.key),
  poster_url: null,
  width: 0,
  height: 0,
  duration_seconds: null,
  bytes: o.bytes,
  content_type: o.type,
});

const emptyMedia = (kind: "video" | "image"): TrendingMedia => ({
  kind,
  url: "",
  poster_url: null,
  width: 0,
  height: 0,
  duration_seconds: null,
  bytes: null,
  content_type: kind === "video" ? "video/mp4" : "image/jpeg",
});

/** item i of n: the fixed-list picks by index, spread over the last 10 days from `anchor` */
function itemOf(id: string, type: TrendingType, media: TrendingMedia[], i: number, n: number, anchor: number): TrendingItem {
  // by pairs: the interleave's reel and carousel share a handle (a mock profile has reels AND posts)
  const handle = HANDLES[(Math.floor(i / 2) * 3) % HANDLES.length];
  const network = i % 3 === 2 ? "tiktok" : "instagram";
  const h = hashNum(id);
  const created = new Date(anchor - Math.floor((i * SPAN_MS) / Math.max(n, 1)) - (h % 180) * 60_000).toISOString();
  const code = hash(`${id}:code`).slice(0, 11);
  return {
    id,
    type,
    network,
    country: COUNTRIES[i % COUNTRIES.length],
    status: i % 4 === 1 ? "done" : "todo", // not i % 3: the countries cycle by 6 and FR would be all done
    author_handle: handle,
    original_url:
      network === "tiktok"
        ? `https://www.tiktok.com/${handle}/video/${String(h).padStart(10, "7")}`
        : `https://www.instagram.com/${type === "reel" ? "reel" : "p"}/${code}/`,
    caption: CAPTIONS[i % CAPTIONS.length],
    tags: [TAGS[i % TAGS.length].slug, ...(i % 2 ? [TAGS[(i + 3) % TAGS.length].slug] : [])],
    ...(() => {
      // assigned: 0–3 names from a rotating start; done for: the first 0–2 of them
      const n = i % 4;
      const models = Array.from({ length: n }, (_, k) => MODEL_NAMES[(i * 2 + k) % MODEL_NAMES.length]);
      return { model: models[0] ? { id: models[0], name: models[0] } : null, models, models_done: models.slice(0, Math.min(n, i % 3)) };
    })(),
    added_by: ADDED_BY[i % ADDED_BY.length],
    created_at: created,
    updated_at: created,
    media,
  };
}

async function build(userId: string): Promise<TrendingItem[]> {
  let objs: Obj[];
  try {
    const skip = `uploads/${userId}/trending/`;
    const [ups, chars] = await Promise.all([listPrefix(`uploads/${userId}/`, skip), listPrefix(`characters/${userId}/`, skip)]);
    objs = [...ups, ...chars].sort((a, b) => b.at - a.at || a.key.localeCompare(b.key));
  } catch (e) {
    throw new TrendingSourceError(`The mock feed couldn't list your storage (${e instanceof Error ? e.message : String(e)}).`, 502);
  }
  const anchor = Math.floor(Date.now() / 3_600_000) * 3_600_000;
  const videos = objs.filter((o) => o.kind === "video").slice(0, MAX_REELS);
  const images = objs.filter((o) => o.kind === "image");

  if (videos.length === 0 && images.length === 0) {
    return Array.from({ length: EMPTY_ITEMS }, (_, i) => {
      const reel = i % 2 === 0;
      const media = reel ? [emptyMedia("video")] : Array.from({ length: 3 }, () => emptyMedia("image"));
      return itemOf(`m-empty-${i}`, reel ? "reel" : "carousel", media, i, EMPTY_ITEMS, anchor);
    });
  }

  const reels = videos.map((v) => ({ id: `m-${hash(v.key).slice(0, 12)}`, type: "reel" as const, media: [mediaOf(v)] }));
  const carousels: { id: string; type: "carousel"; media: TrendingMedia[] }[] = [];
  for (let at = 0, k = 0; at < images.length && reels.length + carousels.length < MAX_ITEMS; k++) {
    const take = images.slice(at, at + SLIDES[k % SLIDES.length]);
    at += take.length;
    // a lone last picture still makes a (one-slide) carousel
    carousels.push({ id: `m-${hash(take[0].key).slice(0, 12)}`, type: "carousel", media: take.map(mediaOf) });
  }
  // interleave (reel, carousel, reel, …) so both kinds show on every day
  const mixed: { id: string; type: TrendingType; media: TrendingMedia[] }[] = [];
  for (let i = 0; i < Math.max(reels.length, carousels.length); i++) {
    if (reels[i]) mixed.push(reels[i]);
    if (carousels[i]) mixed.push(carousels[i]);
  }
  const all = mixed.slice(0, MAX_ITEMS);
  return all.map((m, i) => itemOf(m.id, m.type, m.media, i, all.length, anchor));
}

async function items(userId: string): Promise<TrendingItem[]> {
  const hit = state.cache.get(userId);
  const built = hit && Date.now() - hit.at < TTL_MS ? hit.items : await build(userId);
  if (built !== hit?.items) state.cache.set(userId, { at: Date.now(), items: built });
  const marks = state.marks.get(userId);
  const out = marks ? built.map((it) => (marks.has(it.id) ? { ...it, ...marks.get(it.id)! } : it)) : [...built];
  return out.sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id));
}

const cursorOf = (offset: number) => Buffer.from(`o:${offset}`).toString("base64url");
function offsetOf(cursor: string | undefined): number {
  if (!cursor) return 0;
  const m = /^o:(\d{1,6})$/.exec(Buffer.from(cursor, "base64url").toString());
  return m ? Number(m[1]) : 0;
}

function matches(it: TrendingItem, q: TrendingQuery): boolean {
  const status = q.status ?? "todo";
  if (status !== "all" && it.status !== status) return false;
  if (q.type && it.type !== q.type) return false;
  if (q.country && it.country !== q.country) return false;
  if (q.network && it.network !== q.network) return false;
  if (q.tag && !it.tags.includes(q.tag)) return false;
  if (q.model && !it.models.includes(q.model)) return false;
  if (q.not_done_by && it.models_done.includes(q.not_done_by)) return false;
  if (q.added_by && it.added_by.id !== q.added_by) return false;
  // inclusive: a poll never misses a change stamped in the same millisecond (the page merges by id)
  if (q.since && it.updated_at < q.since) return false;
  return true;
}

/** the mock's followed profiles: a handle of HANDLES, a name, whether its history is still coming */
const PROFILES: { handle: string; name: string; status: "ready" | "downloading" }[] = [
  { handle: "lina.moves", name: "Lina ✨", status: "ready" },
  { handle: "mara.fit", name: "Mara 🏋️", status: "downloading" },
];

/** the mock's highlights: lina.moves's (titles, how many files each) — mara.fit has none */
const HIGHLIGHTS: Record<string, { title: string; n: number }[]> = {
  "lina.moves": [
    { title: "Paris ✨", n: 7 },
    { title: "Gym", n: 3 },
    { title: "OOTD", n: 5 },
  ],
};

/** the mock's account types (AT1, 2026-10-16): a small fixed list — the two followed profiles (ready, downloading), one
 *  account not followed and one removed from the agency's page; one FR type; the agency's model names */
const ACCOUNT_TYPES: AccountType[] = [
  {
    id: "00000000-0000-4000-8000-0000000000a1",
    name: "viral seedance reels",
    country: "US",
    position: 0,
    models: ["Aria", "Elena", "Katzu"],
    notion_url: "https://www.notion.so/",
    profiles: [
      { handle: "lina.moves", network: "instagram", status: "ready", in_notion: true, added_at: null, name: "Lina ✨", avatar_url: null, reel_count: 0, post_count: 0 },
      { handle: "mara.fit", network: "instagram", status: "downloading", in_notion: true, added_at: null, name: "Mara 🏋️", avatar_url: null, reel_count: 0, post_count: 0 },
      { handle: "june.outdoors", network: "tiktok", status: "not_followed", in_notion: true, added_at: null, name: "June", avatar_url: null, reel_count: 0, post_count: 0 },
    ],
    links: [],
    created_at: null,
    updated_at: null,
  },
  {
    id: "00000000-0000-4000-8000-0000000000a2",
    name: "real uni girl / girl next door",
    country: "US",
    position: 1,
    models: ["Valentine"],
    notion_url: null,
    profiles: [{ handle: "lina.moves", network: "instagram", status: "ready", in_notion: false, added_at: null, name: "Lina ✨", avatar_url: null, reel_count: 0, post_count: 0 }],
    links: [],
    created_at: null,
    updated_at: null,
  },
  {
    id: "00000000-0000-4000-8000-0000000000a3",
    name: "Biker girl",
    country: "FR",
    position: 0,
    models: ["Elsa"],
    notion_url: null,
    profiles: [{ handle: "mara.fit", network: "instagram", status: "downloading", in_notion: true, added_at: null, name: "Mara 🏋️", avatar_url: null, reel_count: 0, post_count: 0 }],
    links: [],
    created_at: null,
    updated_at: null,
  },
];

const META: TrendingMeta = {
  countries: [...new Set(COUNTRIES)].sort(),
  networks: ["instagram", "tiktok"],
  tags: TAGS,
  models: MODELS,
  added_by: ADDED_BY,
};

export function mockSource(userId: string): TrendingFeed {
  /** one mock profile's library: its reels, or its posts (carousels) — null = not followed */
  async function library(lib: TrendingProfileLibrary, handle: string, q: { network?: string; cursor?: string; limit?: number }): Promise<TrendingProfileReels | null> {
    const p = PROFILES.find((x) => x.handle === handle);
    if (!p || (q.network && q.network !== "instagram")) return null;
    const type: TrendingType = lib === "posts" ? "carousel" : "reel";
    const mine = (await items(userId))
      .filter((it) => it.author_handle === `@${handle}` && it.type === type)
      .map((it) => ({ ...it, source: "profile", profile: { handle } }));
    const offset = offsetOf(q.cursor);
    const limit = q.limit ?? TRENDING_PAGE_SIZE;
    return {
      profile: { handle, network: "instagram", country: PROFILES[0].handle === handle ? "FR" : "US" },
      items: mine.slice(offset, offset + limit),
      next_cursor: offset + limit < mine.length ? cursorOf(offset + limit) : null,
      total: mine.length,
    };
  }
  return {
    kind: "mock",
    async list(q) {
      const all = (await items(userId)).filter((it) => inTrendingTab(it) && matches(it, q));
      const offset = offsetOf(q.cursor);
      const limit = q.limit ?? TRENDING_PAGE_SIZE;
      const page = all.slice(offset, offset + limit);
      return { items: page, next_cursor: offset + limit < all.length ? cursorOf(offset + limit) : null, total: all.length };
    },
    async meta() {
      return META;
    },
    async get(id) {
      return (await items(userId)).find((it) => it.id === id) ?? null;
    },
    async getMany(ids) {
      const want = new Set(ids);
      return new Map((await items(userId)).filter((it) => want.has(it.id)).map((it) => [it.id, it]));
    },
    async profiles() {
      const all = await items(userId);
      const now = Date.now();
      return PROFILES.map((p, k): TrendingProfile => {
        const mine = all.filter((it) => it.author_handle === `@${p.handle}`);
        const pic = mine.flatMap((it) => it.media).find((m) => m.kind === "image" && m.url);
        const reels = mine.filter((it) => it.type === "reel").length;
        return {
          handle: p.handle,
          name: p.name,
          avatar_url: pic?.url ?? null,
          network: "instagram",
          country: k === 0 ? "FR" : "US",
          reel_count: reels,
          post_count: mine.length - reels,
          last_check_at: p.status === "ready" ? new Date(now - 45 * 60_000).toISOString() : null,
          status: p.status,
          expected_count: p.status === "downloading" ? reels * 3 : null,
          account_types: ACCOUNT_TYPES.filter((t) => t.profiles.some((x) => x.handle === p.handle)).map((t) => ({ id: t.id, name: t.name })),
        };
      });
    },
    profileReels: (handle, q) => library("reels", handle, q),
    profilePosts: (handle, q) => library("posts", handle, q),
    async accountTypes() {
      return { account_types: ACCOUNT_TYPES, source: "mock", as_of: null };
    },
    async profileHighlights(handle, q) {
      const p = PROFILES.find((x) => x.handle === handle);
      if (!p || (q.network && q.network !== "instagram")) return null;
      // every file of the feed, in order (own storage — a download passes it through, nothing copied)
      const files = (await items(userId)).flatMap((it) => it.media).filter((m) => m.url);
      const at = new Date(Math.floor(Date.now() / 3_600_000) * 3_600_000 - 2 * 3_600_000).toISOString();
      let from = 0;
      const highlights: TrendingHighlight[] = [];
      for (const [k, h] of (HIGHLIGHTS[handle] ?? []).entries()) {
        const media = files.slice(from, from + h.n);
        from += h.n;
        if (media.length === 0) break;
        const n = hashNum(`${userId}:${handle}:${k}`);
        highlights.push({
          id: `highlight:instagram:1790${String(n).padStart(10, "0")}${k}`,
          title: h.title,
          cover_url: media.find((m) => m.kind === "image")?.url ?? null,
          original_url: `https://www.instagram.com/stories/highlights/${n}/`,
          scraped_at: at,
          scraped_by: "Adam",
          media: media.map((m, i) => ({
            kind: m.kind,
            url: m.url,
            poster_url: null,
            duration_seconds: m.duration_seconds,
            taken_at: new Date(Date.parse(at) - (media.length - i) * 86_400_000).toISOString(),
            content_type: m.content_type,
          })),
        });
      }
      return { profile: { handle, network: "instagram", country: PROFILES[0].handle === handle ? "FR" : "US" }, highlights, total: highlights.length };
    },
    async setStatus(id, status) {
      if (!(await items(userId)).some((it) => it.id === id)) {
        throw new TrendingSourceError("This item is gone from the feed.", 404);
      }
      const marks = state.marks.get(userId) ?? new Map<string, Mark>();
      marks.set(id, { ...marks.get(id), status, updated_at: new Date().toISOString() });
      state.marks.set(userId, marks);
      return "ok";
    },
    async setModelsDone(id, names) {
      if (!(await items(userId)).some((it) => it.id === id)) {
        throw new TrendingSourceError("This item is gone from the feed.", 404);
      }
      const marks = state.marks.get(userId) ?? new Map<string, Mark>();
      marks.set(id, { ...marks.get(id), models_done: names, updated_at: new Date().toISOString() });
      state.marks.set(userId, marks);
      return "ok";
    },
  };
}
