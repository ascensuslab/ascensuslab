// Search · ⌘K — what the queries read besides the database, wired to the app's own modules (Hairline A2, 2026-10-13).
// SERVER ONLY. The golden passes its own (scripts/search-golden.mts); the route passes these.
import { listCatalog, getCatalogEntry } from "@/lib/models/catalog";
import { DEFAULT_LLM, getLlmModel } from "@/lib/workflows/llmCatalog";
import { getRunpodWorker } from "@/lib/workflows/runpodWorkers";
import { getSource } from "@/lib/trending/source";
import type { SearchDeps, SystemWorkflow, TrendingIndex } from "@/lib/search/server";

/** the System workflows (builtins.ts), read once (the module validates the four definitions on load) */
let system: SystemWorkflow[] | null = null;
async function loadSystem(): Promise<SystemWorkflow[]> {
  if (system) return system;
  const { BUILTINS } = await import("@/lib/workflows/builtins");
  system = Object.entries(BUILTINS).map(([slug, d]) => ({ ref: `builtin:${slug}`, name: d.name, steps: d.steps }));
  return system;
}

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
  const sys = await loadSystem();
  const all = listCatalog({ all: true });
  const curated = new Set(listCatalog().map((e) => e.id));
  return {
    catalog: () => all,
    curated: () => curated,
    system: () => sys,
    names: {
      model: (id) => getCatalogEntry(id),
      llm: (id) => {
        const m = getLlmModel(id ?? DEFAULT_LLM);
        return m ? { name: m.name, promptUsdPerM: m.pricing.prompt } : null;
      },
      worker: (id) => getRunpodWorker(id)?.title ?? null,
      workflow: (ref) => sys.find((w) => w.ref === ref)?.name ?? null,
    },
    trending: trendingFor,
    now: () => Date.now(),
  };
}
