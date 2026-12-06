// Trending — "All content" (TH-AC1, 2026-12-06): ONE list of every Reels (or every post) of the followed profiles of a
// market, in one order, answered page by page (docs/TRENDING.md "All content"). The route is
// GET /api/trending/profiles/feed; the stored source builds it (stored.ts feed), the mock composes it from its
// per-profile libraries (composeFeed), the agency source answers "unsupported" (the route's 503).
//   market   the PROFILE's country (the Followed profiles tab's Region — TrendingProfile.country, upper case); absent /
//            "all" = every followed profile. network: instagram | tiktok | all.
//   rows     a profile's own rows (profile_handle + its network) + the collab reels it shares with another followed
//            profile (store.ts sharedItemIds) — exactly a library's rows. A reel is listed ONCE: under its owner when the
//            owner is in the selection, else under the first selected profile that shares it.
//   ↗ / ↘    the multiplier of each reel is its profile's library multiplier (libraryViral.ts, over that profile's
//            WHOLE history, own + shared) — the same number the per-profile library shows. It rides in
//            `stats.viral_multiplier` (rounded to 0.1), as on the per-profile routes.
//   sorts    reels: trending_now | trending | newest | views | likes | oldest · posts: newest | likes | oldest (posts
//            refuse trending / trending_now: no multiplier). Trending = order.ts orderIds (the multiplier × the
//            engagement nudge, E = the median of THIS list), newest breaking ties; trending_now (TH-AC2) = that score
//            worn by the reel's age (libraryViral.trendingNowScore).
//   cursor   "f1." + base64url [offset, kind, sort] — another kind / sort's cursor reads as the first page.
// Pure (no I/O): `npm run trending:feed-golden`.

import { libraryMultipliersRaw, roundViral, sampleOfRow, withLibraryViral } from "@/lib/trending/libraryViral";
import { orderIds, type OrderRow } from "@/lib/trending/order";
import { TRENDING_MAX_LIMIT, type TrendingItem, type TrendingProfile, type TrendingSourceKind } from "@/lib/trending/types";

export type FeedKind = "reels" | "posts";
export type FeedNetwork = "instagram" | "tiktok" | "all";
export type FeedSort = "trending_now" | "trending" | "newest" | "views" | "likes" | "oldest";

export const FEED_KINDS: readonly FeedKind[] = ["reels", "posts"];
export const FEED_NETWORKS: readonly FeedNetwork[] = ["instagram", "tiktok", "all"];
/** the sorts each kind offers (posts carry no views / multiplier) */
export const FEED_SORTS: Readonly<Record<FeedKind, readonly FeedSort[]>> = {
  reels: ["trending_now", "trending", "newest", "views", "likes", "oldest"],
  posts: ["newest", "likes", "oldest"],
};
export const FEED_DEFAULT_SORT: FeedSort = "newest";
export const FEED_PAGE_SIZE = 48;

export type FeedQuery = {
  /** ISO alpha-2, upper case; absent = every market */
  country?: string;
  network: FeedNetwork;
  kind: FeedKind;
  sort: FeedSort;
  cursor?: string;
  /** 1–100 */
  limit: number;
};

/** a profile as the feed answers it (the Lab's TrendingProfile field names) */
export type FeedProfile = Pick<TrendingProfile, "handle" | "network" | "name" | "avatar_url" | "country">;
/** an item of the feed: the per-profile routes' item + whose library it is listed under */
export type FeedItem = TrendingItem & { profile_handle: string; profile_network: string };
/** what a source answers */
export type TrendingFeedPage = {
  items: FeedItem[];
  next_cursor: string | null;
  /** how many items the whole list holds */
  total: number;
  /** the order the pages come in (the page never re-sorts) */
  sorted: FeedSort;
  /** the profiles of THIS page's items, by profileKey(network, handle) = `${profile_network}:${profile_handle}` */
  profiles: Record<string, FeedProfile>;
};
/** GET /api/trending/profiles/feed (items after withCopies + withSaved) */
export type TrendingFeedAnswer = TrendingFeedPage & { source: TrendingSourceKind };

export const profileKey = (network: string, handle: string): string => `${network}:${handle}`;

// ── the query ──

const CURSOR_RE = /^[\x21-\x7e]{1,512}$/;
const COUNTRY_RE = /^[A-Za-z]{2}$/;

/** The route's query, read and clamped. Absent values take the defaults (every market, every network, reels, newest,
 *  48); a value that is present but not offered is an error (the route's 400). limit: not a number → 48, else
 *  clamped to 1–100. A cursor that is not printable ASCII is dropped (the first page). */
export function feedQueryOf(sp: { get(name: string): string | null }): { query: FeedQuery } | { error: string } {
  const val = (k: string) => (sp.get(k) ?? "").trim();
  const c = val("country");
  if (c && c.toLowerCase() !== "all" && !COUNTRY_RE.test(c)) return { error: `bad country "${c.slice(0, 20)}" (a 2-letter code or all)` };
  const n = val("network").toLowerCase() || "all";
  if (!(FEED_NETWORKS as readonly string[]).includes(n)) return { error: `bad network "${n.slice(0, 20)}" (instagram, tiktok or all)` };
  const k = val("kind").toLowerCase() || "reels";
  if (!(FEED_KINDS as readonly string[]).includes(k)) return { error: `bad kind "${k.slice(0, 20)}" (reels or posts)` };
  const kind = k as FeedKind;
  const s = val("sort").toLowerCase() || FEED_DEFAULT_SORT;
  if (!(FEED_SORTS[kind] as readonly string[]).includes(s)) return { error: `bad sort "${s.slice(0, 20)}" for ${kind} (${FEED_SORTS[kind].join(", ")})` };
  const l = val("limit");
  const ln = l === "" ? NaN : Number(l);
  const limit = Number.isFinite(ln) ? Math.min(TRENDING_MAX_LIMIT, Math.max(1, Math.trunc(ln))) : FEED_PAGE_SIZE;
  const cursor = val("cursor");
  return {
    query: {
      ...(c && c.toLowerCase() !== "all" ? { country: c.toUpperCase() } : {}),
      network: n as FeedNetwork,
      kind,
      sort: s as FeedSort,
      ...(CURSOR_RE.test(cursor) ? { cursor } : {}),
      limit,
    },
  };
}

/** the followed profiles of the market + network (the Followed profiles tab's Region filter: the profile's country) */
export function selectProfiles<P extends { network: string; country: string }>(profiles: readonly P[], q: Pick<FeedQuery, "country" | "network">): P[] {
  return profiles.filter((p) => (q.network === "all" || p.network === q.network) && (!q.country || (p.country ?? "").toUpperCase() === q.country));
}

// ── the order ──

/** a selected profile as the plan reads it: its key fields + the ids it shares (store.ts sharedItemIds) */
export type FeedProfileRef = { handle: string; network: string; shared?: readonly string[] };
/** what the order reads of a row (stored.ts FEED_COLS: id, agency_created_at, network, profile_handle, stats) */
export type FeedRow = OrderRow & { network: string; profile_handle: string | null };
/** the whole list's order: the ids, whose library each is listed under (its profileKey), the reels' multipliers
 *  (unrounded; null for posts) */
export type FeedPlan = { ids: string[]; owner: Map<string, string>; mult: Map<string, number | null> | null };

const timeOf = (r: OrderRow): number => {
  const t = r.agency_created_at ? Date.parse(r.agency_created_at) : NaN;
  return Number.isFinite(t) ? t : 0;
};

/**
 * The feed's order over `rows` (the selected profiles' own rows + their shared ones, any order, duplicates allowed).
 * A row no selected profile lists is dropped (another network's same handle, a non-selected owner nobody selected
 * shares). `profiles` in the profiles' order (a shared reel goes to the first selected profile that shares it).
 */
export function planFeed(profiles: readonly FeedProfileRef[], rows: readonly FeedRow[], kind: FeedKind, sort: FeedSort, opts: { now?: number } = {}): FeedPlan {
  const now = opts.now ?? Date.now();
  const selected = new Map(profiles.map((p) => [profileKey(p.network, p.handle), p]));
  const byId = new Map<string, FeedRow>();
  for (const r of rows) if (!byId.has(r.id)) byId.set(r.id, r);
  // each profile's library: its own rows + the shared rows on its network (stored.ts library's rows)
  const members = new Map<string, FeedRow[]>([...selected.keys()].map((k) => [k, []]));
  const owner = new Map<string, string>();
  for (const r of byId.values()) {
    const k = r.profile_handle ? profileKey(r.network, r.profile_handle) : null;
    if (k && selected.has(k)) {
      members.get(k)!.push(r);
      owner.set(r.id, k);
    }
  }
  for (const [k, p] of selected) {
    for (const id of p.shared ?? []) {
      const r = byId.get(id);
      if (!r || r.network !== p.network || owner.get(id) === k) continue;
      members.get(k)!.push(r);
      if (!owner.has(id)) owner.set(id, k);
    }
  }
  // LV1: each reel's multiplier over ITS profile's whole history (the per-profile library's number)
  let mult: Map<string, number | null> | null = null;
  if (kind === "reels") {
    mult = new Map();
    for (const [k, list] of members) {
      if (!list.length) continue;
      const samples = list.map(sampleOfRow);
      const raw = libraryMultipliersRaw(samples, samples, now);
      for (const r of list) if (owner.get(r.id) === k) mult.set(r.id, raw.get(r.id) ?? null);
    }
  }
  const kept = [...byId.values()].filter((r) => owner.has(r.id));
  const ids =
    sort === "oldest"
      ? [...kept].sort((a, b) => timeOf(a) - timeOf(b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).map((r) => r.id)
      : orderIds(kept, sort, { engagement: "likes", now, ...(mult ? { multipliers: mult } : {}) });
  return { ids, owner, mult };
}

// ── the pages ──

const PREFIX = "f1.";
const b64 = (s: string) => (typeof Buffer !== "undefined" ? Buffer.from(s, "utf8").toString("base64url") : btoa(s));
const unb64 = (s: string) => (typeof Buffer !== "undefined" ? Buffer.from(s, "base64url").toString("utf8") : atob(s));
export const encodeFeedCursor = (offset: number, kind: FeedKind, sort: FeedSort): string => PREFIX + b64(JSON.stringify([offset, kind, sort]));
/** → the offset (null = not this kind + sort's cursor — the first page) */
export function decodeFeedCursor(s: string | undefined | null, kind: FeedKind, sort: FeedSort): number | null {
  if (!s || !s.startsWith(PREFIX)) return null;
  try {
    const v = JSON.parse(unb64(s.slice(PREFIX.length))) as unknown;
    if (!Array.isArray(v) || !Number.isInteger(v[0]) || (v[0] as number) < 0 || v[1] !== kind || v[2] !== sort) return null;
    return v[0] as number;
  } catch {
    return null;
  }
}

/** one page of the ordered ids */
export function pageOfFeed(ids: readonly string[], q: Pick<FeedQuery, "cursor" | "limit" | "kind" | "sort">): { pageIds: string[]; next_cursor: string | null; total: number } {
  const offset = decodeFeedCursor(q.cursor, q.kind, q.sort) ?? 0;
  const end = offset + q.limit;
  return { pageIds: ids.slice(offset, end), next_cursor: end < ids.length ? encodeFeedCursor(end, q.kind, q.sort) : null, total: ids.length };
}

/** The page's items, as the per-profile routes answer them (the reel's library multiplier in stats.viral_multiplier,
 *  rounded; a multiplier the mirror sent is kept) + whose library each is listed under; and the profiles of the page.
 *  `items` = the page's items already read (an id with no item is skipped). */
export function feedPageOut(
  items: readonly TrendingItem[],
  plan: Pick<FeedPlan, "owner" | "mult">,
  profiles: ReadonlyMap<string, FeedProfile>,
): { items: FeedItem[]; profiles: Record<string, FeedProfile> } {
  const mult = plan.mult;
  const withM = mult ? withLibraryViral(items, new Map(items.map((it) => [it.id, roundViral(mult.get(it.id) ?? null)]))) : [...items];
  const out: FeedItem[] = [];
  const used: Record<string, FeedProfile> = {};
  for (const it of withM) {
    const k = plan.owner.get(it.id);
    const p = k ? profiles.get(k) : undefined;
    if (!k || !p) continue;
    out.push({ ...it, profile_handle: p.handle, profile_network: p.network });
    used[k] = p;
  }
  return { items: out, profiles: used };
}

export const feedProfileOf = (p: FeedProfile): FeedProfile => ({ handle: p.handle, network: p.network, name: p.name, avatar_url: p.avatar_url, country: (p.country ?? "").toUpperCase() });

/** The feed composed from a source's per-profile libraries (the mock: a few profiles, read whole). Not for the agency
 *  source (one HTTP call per profile per page). */
export async function composeFeed(
  src: {
    profiles(): Promise<TrendingProfile[]>;
    profileReels(handle: string, q: { network?: string; cursor?: string; limit?: number }): Promise<{ items: TrendingItem[]; next_cursor: string | null } | null>;
    profilePosts(handle: string, q: { network?: string; cursor?: string; limit?: number }): Promise<{ items: TrendingItem[]; next_cursor: string | null } | null>;
  },
  q: FeedQuery,
  opts: { now?: number } = {},
): Promise<TrendingFeedPage> {
  const selected = selectProfiles(await src.profiles(), q);
  const rows: FeedRow[] = [];
  const byId = new Map<string, TrendingItem>();
  for (const p of selected) {
    let cursor: string | undefined;
    for (let n = 0; n < 50; n++) {
      const pq = { network: p.network, limit: TRENDING_MAX_LIMIT, ...(cursor ? { cursor } : {}) };
      const page = q.kind === "posts" ? await src.profilePosts(p.handle, pq) : await src.profileReels(p.handle, pq);
      if (!page) break;
      for (const it of page.items) {
        if (byId.has(it.id)) continue;
        byId.set(it.id, it);
        rows.push({ id: it.id, agency_created_at: it.created_at, stats: it.stats, network: p.network, profile_handle: p.handle });
      }
      if (!page.next_cursor) break;
      cursor = page.next_cursor;
    }
  }
  const plan = planFeed(selected, rows, q.kind, q.sort, opts);
  const { pageIds, next_cursor, total } = pageOfFeed(plan.ids, q);
  const profiles = new Map(selected.map((p) => [profileKey(p.network, p.handle), feedProfileOf(p)]));
  const page = feedPageOut(pageIds.map((id) => byId.get(id)).filter((i): i is TrendingItem => !!i), plan, profiles);
  return { ...page, next_cursor, total, sorted: q.sort };
}
