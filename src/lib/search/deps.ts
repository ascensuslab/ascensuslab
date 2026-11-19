// Search · ⌘K — what the queries read besides the database, wired to the app's own modules. SERVER ONLY. The golden
// passes its own (scripts/search-golden.mts); the route passes these.
import { listCatalog } from "@/lib/models/catalog";
import { getSource } from "@/lib/trending/source";
import type { SearchDeps, TrendingIndex } from "@/lib/search/server";

/** the agency's profiles + tags per user, kept 5 min on this server (the feed is slow and changes slowly) */
const TRENDING_TTL_MS = 5 * 60_000;
const trendingCache = new Map<string, { at: number; value: Promise<TrendingIndex | null> }>();
function trendingFor(userId: string): Promise<TrendingIndex | null> {
  const hit = trendingCache.get(userId);
  if (hit && Date.now() - hit.at < TRENDING_TTL_MS) return hit.value;
  const value = (async (): Promise<TrendingIndex | null> => {
    const source = getSource(userId);
    const [profiles, meta] = await Promise.all([source.profiles().catch(() => []), source.meta().catch(() => null)]);
    return {
      profiles: profiles.map((p) => ({ handle: p.handle, name: p.name, avatar_url: p.avatar_url, network: p.network, reel_count: p.reel_count })),
      tags: meta?.tags ?? [],
    };
  })().catch(() => null);
  trendingCache.set(userId, { at: Date.now(), value });
  // a failed read is not kept
  void value.then((v) => {
    if (!v) trendingCache.delete(userId);
  });
  return value;
}

export async function searchDeps(): Promise<SearchDeps> {
  const all = listCatalog({ all: true });
  const curated = new Set(listCatalog().map((e) => e.id));
  return {
    catalog: () => all,
    curated: () => curated,
    trending: trendingFor,
    now: () => Date.now(),
  };
}
