// Trending (2026-09-30) — where the feed comes from. SERVER-ONLY.
// One interface, two sources: the agency's read API (agency.ts) when TRENDING_API_URL is set, else a
// deterministic stand-in built from the signed-in user's own storage (mock.ts) — Adam's API is not
// ready yet, and the page, the routes and the copy all run against the same shape either way.
// Env names (values never logged): TRENDING_API_URL, TRENDING_API_KEY (agency.ts), TRENDING_SOURCE (agency | store — T1).

import type {
  AccountTypesAnswer,
  TrendingItem,
  TrendingMeta,
  TrendingPage,
  TrendingProfile,
  TrendingProfileHighlights,
  TrendingProfilePosts,
  TrendingProfileReels,
  TrendingQuery,
  TrendingSourceKind,
  TrendingStatus,
} from "@/lib/trending/types";
import { agencyConfigured, agencySource } from "@/lib/trending/agency";
import { mockSource } from "@/lib/trending/mock";
import { storedSource } from "@/lib/trending/stored";

export { TrendingSourceError } from "@/lib/trending/errors";

export interface TrendingSource {
  kind: TrendingSourceKind;
  /** the Trending tab's page — never a `source: "profile"` item (shape.inTrendingTab, Adam 2026-10-03) */
  list(q: TrendingQuery): Promise<TrendingPage>;
  meta(): Promise<TrendingMeta>;
  /** the item as the source has it NOW — null = gone (deleted, or no longer listed) */
  get(id: string): Promise<TrendingItem | null>;
  /** several at once (a multi-select Send): the ones found, by id — a missing id = gone */
  getMany(ids: string[]): Promise<Map<string, TrendingItem>>;
  /** the profiles the agency follows (2026-09-30) */
  profiles(): Promise<TrendingProfile[]>;
  /** one followed profile's reels, newest first — null = not followed (the agency's 404) */
  profileReels(handle: string, q: { network?: string; cursor?: string; limit?: number }): Promise<TrendingProfileReels | null>;
  /** its feed posts (2026-10-02): carousels only (a photo = a carousel of 1), newest first — null = not followed */
  profilePosts(handle: string, q: { network?: string; cursor?: string; limit?: number }): Promise<TrendingProfilePosts | null>;
  /** "unsupported" = the agency has no status sync yet (its PATCH answered 404 / 405 / 501) */
  setStatus(id: string, status: TrendingStatus): Promise<"ok" | "unsupported">;
  /** Done by (2026-09-30): replace the item's models_done — "unsupported" = no such write on the agency yet */
  setModelsDone(id: string, names: string[]): Promise<"ok" | "unsupported">;
}

/** Highlights (2026-10-03) — a followed profile's Instagram highlights. Both real sources implement it; it sits
 *  beside TrendingSource rather than in it so the MCP golden's fake TrendingSource (scripts/mcp-read-golden.mts —
 *  another slice's file, untouched) still type-checks. */
export interface TrendingHighlightsSource {
  /** its highlights, story order inside each — null = not followed. Fresh by default (Adam: call it when a profile
   *  is opened); `maxAgeMs` lets the copy route take this server's last answer while it is that young (a
   *  "Download all" re-reads it once per chunk). */
  profileHighlights(handle: string, q: { network?: string; maxAgeMs?: number }): Promise<TrendingProfileHighlights | null>;
}

/** Account types (AT1, 2026-10-16 — docs/agency/ACCOUNT_TYPES_SPEC_2026-10-16.md): the agency's categories of accounts.
 *  Beside TrendingSource for the same reason as the highlights (the MCP golden's fake TrendingSource stays as it is). The
 *  stored source answers the table (synced first when older than 10 minutes — accountTypes.ts accountTypesFresh), the
 *  agency source reads GET /api/v1/account-types live, the mock a small fixed list. In the section's order. */
export interface TrendingAccountTypesSource {
  accountTypes(): Promise<AccountTypesAnswer>;
}

/** what getSource answers: the feed, the highlights, the account types */
export type TrendingFeed = TrendingSource & TrendingHighlightsSource & TrendingAccountTypesSource;

/** The source for this user's request: the agency when TRENDING_API_URL AND TRENDING_API_KEY are set
 *  (the URL alone can't be called — Fable, 2026-09-30: the URL landed in .env.local before Adam's key), else the mock.
 *  The store (T1, 2026-10-14 — docs/TRENDING.md "Stored (T1)"): with the agency configured AND `TRENDING_SOURCE=store`,
 *  the stored copy of the agency's feed (stored.ts; its kind stays "agency"). `TRENDING_SOURCE` defaults to agency —
 *  Fable flips it on Vercel once the backfill has run. */
export function getSource(userId: string): TrendingFeed {
  if (!agencyConfigured()) return mockSource(userId);
  return usesStore() ? storedSource() : agencySource();
}

/** true when getSource answers the store (the agency configured AND TRENDING_SOURCE=store) — CP1: the Copy sheet's run
 *  makes the store's shared copies in place only then (copyRun.ts) */
export function usesStore(): boolean {
  return agencyConfigured() && process.env.TRENDING_SOURCE?.trim().toLowerCase() === "store";
}
