// Trending (2026-09-30) — where the feed comes from. SERVER-ONLY.
// One interface, two sources: the agency's read API (agency.ts) when TRENDING_API_URL is set, else a
// deterministic stand-in built from the signed-in user's own storage (mock.ts) — Adam's API is not
// ready yet, and the page, the routes and the copy all run against the same shape either way.
// Env names (values never logged): TRENDING_API_URL, TRENDING_API_KEY (agency.ts).

import type {
  TrendingItem,
  TrendingMeta,
  TrendingPage,
  TrendingProfile,
  TrendingProfilePosts,
  TrendingProfileReels,
  TrendingQuery,
  TrendingSourceKind,
  TrendingStatus,
} from "@/lib/trending/types";
import { agencySource } from "@/lib/trending/agency";
import { mockSource } from "@/lib/trending/mock";

export { TrendingSourceError } from "@/lib/trending/errors";

export interface TrendingSource {
  kind: TrendingSourceKind;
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

/** The source for this user's request: the agency when TRENDING_API_URL AND TRENDING_API_KEY are set
 *  (the URL alone can't be called — Fable, 2026-09-30: the URL landed in .env.local before Adam's key), else the mock. */
export function getSource(userId: string): TrendingSource {
  return process.env.TRENDING_API_URL && process.env.TRENDING_API_KEY ? agencySource() : mockSource(userId);
}
