import { DESCRIBE_MODELS } from "@/lib/describe-models";

// Describe model catalog — the curated allowlist only (see describe-models.ts),
// with LIVE prices merged in from the OpenRouter catalog that WaveSpeed's
// any-llm/vision proxies. Shared by the models route (display + credit
// pricing) and the describe route (allowlist enforcement). In-process cache;
// entries fall back to their static snapshot prices if the fetch is down.

export type CatalogModel = {
  id: string;
  label: string;
  provider: string;
  priceIn: number; // $ per Mt input
  priceOut: number; // $ per Mt output
  ctx: number | null;
  featured: boolean;
};

const CACHE_MS = 60 * 60 * 1000;
let cache: { at: number; models: CatalogModel[]; source: string } | null = null;

function staticModels(): CatalogModel[] {
  return DESCRIBE_MODELS.map((m) => ({
    id: m.id,
    label: m.label,
    provider: m.provider,
    priceIn: m.priceIn,
    priceOut: m.priceOut,
    ctx: null,
    featured: true,
  }));
}

async function fetchLivePrices(): Promise<CatalogModel[]> {
  const res = await fetch("https://openrouter.ai/api/v1/models", {
    headers: { Accept: "application/json" },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`openrouter models ${res.status}`);
  const body = await res.json();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const byId = new Map<string, any>((body.data as any[]).map((m) => [m.id, m]));

  // Curated order preserved; live price/ctx merged when the catalog has the
  // model AND still reports image input — otherwise keep the static snapshot.
  return DESCRIBE_MODELS.map((m) => {
    const live = byId.get(m.id);
    const mods: string[] = live?.architecture?.input_modalities ?? [];
    if (live && mods.includes("image")) {
      return {
        id: m.id,
        label: m.label,
        provider: m.provider,
        priceIn: Number(live.pricing?.prompt) * 1e6 || m.priceIn,
        priceOut: Number(live.pricing?.completion) * 1e6 || m.priceOut,
        ctx: live.context_length ?? null,
        featured: true,
      };
    }
    console.warn(`describe catalog: ${m.id} missing or not vision in live catalog — using static snapshot`);
    return { ...staticModels().find((s) => s.id === m.id)! };
  });
}

export async function getCatalog(): Promise<{ models: CatalogModel[]; source: string }> {
  if (cache && Date.now() - cache.at < CACHE_MS) {
    return { models: cache.models, source: cache.source };
  }
  try {
    cache = { at: Date.now(), models: await fetchLivePrices(), source: "openrouter" };
  } catch {
    cache = { at: Date.now(), models: staticModels(), source: "static-fallback" };
  }
  return { models: cache.models, source: cache.source };
}
