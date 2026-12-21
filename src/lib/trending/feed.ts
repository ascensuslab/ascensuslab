// Trending — "All content" (TH-AC1, 2026-12-06): ONE list of every Reels (or every post) of the followed profiles of a
// market, in one order, answered page by page (docs/TRENDING.md "All content"). The route is
// GET /api/trending/profiles/feed. TH-AC1b (2026-12-06): the ORDER comes from the CRM — GET /api/v1/profiles/feed
// (agency.ts agencyFeed; the query mapped by crmFeedSearch) — because ordering the whole store here timed out in
// production (500 profiles, ~133k Reels: Supabase statement timeout after ~8.8 s). The stored source then reads the
// page's items from the Lab's store (stored.ts feed: our media, copies, marks), the CRM's item for an id the store
// doesn't hold yet. The mock composes it from its per-profile libraries (composeFeed, planFeed — below).
//   market   the PROFILE's country (the Followed profiles tab's Region — the CRM's `team`); absent / "all" = every
//            followed profile. network: instagram | tiktok | all (the CRM's `platform`).
//   period   the CRM's posted-date window: 30 | 90 | 365 days; absent = all time.
//   type     one account type's id, any market's (2026-12-20, contract §8; 2026-12-21): the CRM keeps the profiles filed
//            in that type in every market (same group or name), "market" then narrows; absent = every profile. The mock:
//            the profiles' `account_types`, merged by name (typeChoices.ts).
//   ↗ / ↘    each reel's multiplier = its profile's library multiplier (over that profile's WHOLE history), in
//            `stats.viral_multiplier` (rounded to 0.1), as on the per-profile routes — the CRM's own number.
//   sorts    reels: trending_now | trending | newest | views | likes | oldest · posts: newest | likes | oldest (posts
//            refuse trending / trending_now: no multiplier). The CRM's names are the same but newest = `latest`.
//   cursor   "f1." + base64url [offset, kind, sort] — the CRM's `next_offset`; another kind / sort's cursor reads as
//            the first page.
// Pure (no I/O): `npm run trending:feed-golden`.

import { libraryMultipliersRaw, roundViral, sampleOfRow, withLibraryViral } from "@/lib/trending/libraryViral";
import { orderIds, type OrderRow } from "@/lib/trending/order";
import type { MadeById } from "@/lib/trending/made";
import { typeChoicesOf, typeIdsOf } from "@/lib/trending/typeChoices";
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
/** the CRM's posted-date windows, in days (absent = all time) */
export type FeedPeriod = "30" | "90" | "365";
export const FEED_PERIODS: readonly FeedPeriod[] = ["30", "90", "365"];

export type FeedQuery = {
  /** ISO alpha-2, upper case; absent = every market */
  country?: string;
  network: FeedNetwork;
  kind: FeedKind;
  sort: FeedSort;
  /** posted within the last 30 / 90 / 365 days; absent = all time */
  period?: FeedPeriod;
  /** one account type's id (the CRM's `type`); absent = every profile */
  type?: string;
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
export type TrendingFeedAnswer = TrendingFeedPage & { source: TrendingSourceKind; /** HD1: the page's items made from (lib/trending/made.ts) */ made?: MadeById };

export const profileKey = (network: string, handle: string): string => `${network}:${handle}`;

// ── the CRM's route (TH-AC1b): GET /api/v1/profiles/feed ──

/** the CRM's sort for ours (the same names, but Newest = `latest`) */
export const crmSortOf = (s: FeedSort): string => (s === "newest" ? "latest" : s);
/** ours for the CRM's `sorted` (null = not one this kind offers) */
export function labSortOf(v: unknown, kind: FeedKind): FeedSort | null {
  const s = typeof v === "string" ? (v.toLowerCase() === "latest" ? "newest" : v.toLowerCase()) : "";
  return (FEED_SORTS[kind] as readonly string[]).includes(s) ? (s as FeedSort) : null;
}
/** the CRM's query for ours: team (the market, `all` = every one), platform, kind, sort, period, offset (our cursor's —
 *  another kind / sort's cursor = 0), limit */
export function crmFeedSearch(q: FeedQuery): string {
  return new URLSearchParams({
    team: q.country ?? "all",
    platform: q.network,
    kind: q.kind,
    sort: crmSortOf(q.sort),
    period: q.period ?? "all",
    ...(q.type ? { type: q.type } : {}),
    offset: String(decodeFeedCursor(q.cursor, q.kind, q.sort) ?? 0),
    limit: String(q.limit),
  }).toString();
}

// ── the query ──

const CURSOR_RE = /^[\x21-\x7e]{1,512}$/;
const COUNTRY_RE = /^[A-Za-z]{2}$/;
/** an account type's id — shape.ts ACCOUNT_TYPE_ID_RE (a uuid, or the CRM's `crm:DE:<hex>`) */
const TYPE_ID_RE = /^[A-Za-z0-9][A-Za-z0-9:_.-]{0,99}$/;

/** The route's query, read and clamped. Absent values take the defaults (every market, every network, reels, newest,
 *  all time, 48); a value that is present but not offered is an error (the route's 400). limit: not a number → 48, else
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
  const per = val("period").toLowerCase() || "all";
  if (per !== "all" && !(FEED_PERIODS as readonly string[]).includes(per)) return { error: `bad period "${per.slice(0, 20)}" (30, 90, 365 or all)` };
  const t = val("type");
  if (t && !TYPE_ID_RE.test(t)) return { error: `bad type "${t.slice(0, 20)}" (an account type's id)` };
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
      ...(per !== "all" ? { period: per as FeedPeriod } : {}),
      ...(t ? { type: /^[0-9a-f-]{36}$/i.test(t) ? t.toLowerCase() : t } : {}),
      ...(CURSOR_RE.test(cursor) ? { cursor } : {}),
      limit,
    },
  };
}

/** the followed profiles of the market + network (the Followed profiles tab's Region filter: the profile's country) and,
 *  when asked, one account type (the profile's `account_types`), under any of its markets' ids (merged by name) */
export function selectProfiles<P extends { network: string; country: string; account_types?: readonly { id: string; name?: string }[] }>(profiles: readonly P[], q: Pick<FeedQuery, "country" | "network" | "type">): P[] {
  const typeIds = q.type ? typeIdsOf(typeChoicesOf(profiles.flatMap((p) => p.account_types ?? [])), q.type) : [];
  return profiles.filter(
    (p) =>
      (q.network === "all" || p.network === q.network) &&
      (!q.country || (p.country ?? "").toUpperCase() === q.country) &&
      (!q.type || (p.account_types ?? []).some((x) => typeIds.includes(x.id))),
  );
}

// ── the order (the mock's: composeFeed — the real sources take the CRM's) ──

/** a selected profile as the plan reads it: its key fields + the ids it shares (store.ts sharedItemIds) */
export type FeedProfileRef = { handle: string; network: string; shared?: readonly string[] };
/** what the order reads of a row (id, agency_created_at, network, profile_handle, stats) */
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
  // the period (as the CRM's): posted within the last N days (stats.posted_at, else the day it was added) — the
  // multipliers stay over each library's whole history
  const now = opts.now ?? Date.now();
  const within = (id: string): boolean => {
    const it = byId.get(id);
    const t = Date.parse(it?.stats?.posted_at ?? it?.created_at ?? "");
    return !Number.isFinite(t) || now - t <= Number(q.period) * 86_400_000;
  };
  const { pageIds, next_cursor, total } = pageOfFeed(q.period ? plan.ids.filter(within) : plan.ids, q);
  const profiles = new Map(selected.map((p) => [profileKey(p.network, p.handle), feedProfileOf(p)]));
  const page = feedPageOut(pageIds.map((id) => byId.get(id)).filter((i): i is TrendingItem => !!i), plan, profiles);
  return { ...page, next_cursor, total, sorted: q.sort };
}
