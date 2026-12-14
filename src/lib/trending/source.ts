// Trending — where the feed comes from. SERVER-ONLY. One interface, two sources: the agency's read API (agency.ts) when
// it is configured, else a deterministic stand-in built from the signed-in user's own storage (mock.ts); the page, the
// routes and the copy run against the same shape either way.
// Env names (values never logged): TRENDING_API_URL, TRENDING_API_KEY (agency.ts), TRENDING_SOURCE (agency | store).

import type {
  TrendingListSort,
  AccountTypesAnswer,
  TrendingItem,
  TrendingMeta,
  TrendingPage,
  TrendingProfile,
  TrendingProfileHighlights,
  TrendingProfileLibrary,
  TrendingProfilePosts,
  TrendingProfileReels,
  TrendingQuery,
  TrendingSourceKind,
  TrendingStatus,
  TrendingType,
} from "@/lib/trending/types";
import { agencyConfigured, agencySource } from "@/lib/trending/agency";
import { mockSource } from "@/lib/trending/mock";
import { storedSource } from "@/lib/trending/stored";
import type { FeedQuery, TrendingFeedPage } from "@/lib/trending/feed";
import type { ProfilesTimings } from "@/lib/trending/profilesTiming";
import type { MetaHoldTimings } from "@/lib/trending/metaHold";

export { TrendingSourceError } from "@/lib/trending/errors";

export interface TrendingSource {
  kind: TrendingSourceKind;
  /** the Trending tab's page — never a `source: "profile"` item (shape.inTrendingTab) */
  list(q: TrendingQuery): Promise<TrendingPage>;
  /** the filter lists. `t` = the route's Server-Timing (MH1; measure only: the agency source's hold fills held + agency,
   *  the mock ignores it) */
  meta(t?: MetaHoldTimings): Promise<TrendingMeta>;
  /** the item as the source has it NOW — null = gone (deleted, or no longer listed) */
  get(id: string): Promise<TrendingItem | null>;
  /** several at once (a multi-select Send): the ones found, by id — a missing id = gone */
  getMany(ids: string[]): Promise<Map<string, TrendingItem>>;
  /** the profiles the agency follows. `t` = the route's Server-Timing (measure only; the stored source fills rows +
   *  types, the others ignore it) */
  profiles(t?: ProfilesTimings): Promise<TrendingProfile[]>;
  /** one followed profile's reels, newest first — null = not followed (the agency's 404) */
  profileReels(handle: string, q: { network?: string; cursor?: string; limit?: number; sort?: TrendingListSort }): Promise<TrendingProfileReels | null>;
  /** its feed posts: carousels only (a photo = a carousel of 1), newest first — null = not followed */
  profilePosts(handle: string, q: { network?: string; cursor?: string; limit?: number; sort?: TrendingListSort }): Promise<TrendingProfilePosts | null>;
  /** "unsupported" = the agency has no status sync yet (its PATCH answered 404 / 405 / 501) */
  setStatus(id: string, status: TrendingStatus): Promise<"ok" | "unsupported">;
  /** replace the item's models_done — "unsupported" = no such write on the agency yet */
  setModelsDone(id: string, names: string[]): Promise<"ok" | "unsupported">;
}

/** A followed profile's Instagram highlights. Both real sources implement it; it sits beside TrendingSource rather than
*  in it so a golden's fake TrendingSource still type-checks. */
export interface TrendingHighlightsSource {
  /** its highlights, story order inside each — null = not followed. Fresh by default (asked when a profile is opened);
  *  `maxAgeMs` lets the copy route take this server's last answer while it is that young (a "Download all" re-reads it
  *  once per chunk). */
  profileHighlights(handle: string, q: { network?: string; maxAgeMs?: number }): Promise<TrendingProfileHighlights | null>;
}

/** The agency's account types (categories of accounts). Beside TrendingSource for the same reason as the highlights.
*  The stored source answers the table (synced first when older than 10 minutes — accountTypes.ts accountTypesFresh),
*  the agency source reads GET /api/v1/account-types live, the mock a small fixed list. In the section's order. */
export interface TrendingAccountTypesSource {
  accountTypes(): Promise<AccountTypesAnswer>;
}

/** "All content" (TH-AC1, feed.ts): every Reels / post of the followed profiles of a market + network, one order, page
*  by page. TH-AC1b: the order is the CRM's (GET /api/v1/profiles/feed) — the agency source answers its page, the stored
*  source its page with the store's rows; the mock composes it from its libraries; "unsupported" = no agency (the
*  route's 503). Beside TrendingSource for the same reason as the highlights. */
export interface TrendingAllContentSource {
  feed(q: FeedQuery): Promise<TrendingFeedPage | "unsupported">;
}

/** OP6: the Trending tab's whole kind (every Status) in a light form — each item as the reader gives it, minus its media
 *  and caption — in the list's order for `sort`. Only the stored source has it (one light read of the table); the view
 *  (view.ts) reads any other source's pages instead. `sorted` = the order is the source's (the page never re-sorts it). */
export type TrendingIndex = { items: TrendingItem[]; sorted: TrendingListSort | null };
export interface TrendingIndexSource {
  index(q: { type: TrendingType; sort: TrendingListSort }): Promise<TrendingIndex>;
  /** OP6 PR 3: a followed profile's library whole (light), in its order — null = not followed */
  libraryIndex(q: TrendingLibraryQuery): Promise<TrendingLibraryIndex | null>;
  /** the full items of ids of that library (≤ 100), in that order — null = not followed */
  libraryItems(q: TrendingLibraryQuery, ids: readonly string[]): Promise<TrendingItem[] | null>;
}
export type TrendingLibraryQuery = { handle: string; network?: string; library: TrendingProfileLibrary; sort: TrendingListSort };
export type TrendingLibraryIndex = TrendingIndex & { profile: { handle: string; network: string; country: string; models: string[] | null } };
export const hasIndex = <S extends object>(s: S): s is S & TrendingIndexSource => typeof (s as Partial<TrendingIndexSource>).index === "function";

/** what getSource answers: the feed, the highlights, the account types, All content */
export type TrendingFeed = TrendingSource & TrendingHighlightsSource & TrendingAccountTypesSource & TrendingAllContentSource;

/** The source for this user's request: the agency when TRENDING_API_URL AND TRENDING_API_KEY are set (the URL alone
*  can't be called), else the mock. With the agency configured AND `TRENDING_SOURCE=store`, the stored copy of the
*  agency's feed (stored.ts; its kind stays "agency"). `TRENDING_SOURCE` defaults to agency. */
export function getSource(userId: string): TrendingFeed {
  if (!agencyConfigured()) return mockSource(userId);
  return usesStore() ? storedSource() : agencySource();
}

/** true when getSource answers the store (the agency configured AND TRENDING_SOURCE=store) — the Copy sheet's run
*  makes the store's shared copies in place only then (copyRun.ts) */
export function usesStore(): boolean {
  return agencyConfigured() && process.env.TRENDING_SOURCE?.trim().toLowerCase() === "store";
}
