import { DESCRIBE_MODELS } from "@/lib/describe-models";

// Vision-model catalog shared by the models route (display) and the describe
// route (pricing enforcement). WaveSpeed's any-llm/vision proxies OpenRouter,
// so OpenRouter's public catalog is the source of truth for ids and prices.
// In-process cache, static fallback.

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

const FEATURED = new Set(DESCRIBE_MODELS.map((m) => m.id));

function providerOf(id: string): string {
  const raw = id.split("/")[0] ?? "";
  const nice: Record<string, string> = {
    "x-ai": "xAI",
    moonshotai: "Moonshot",
    openai: "OpenAI",
    google: "Google",
    anthropic: "Anthropic",
    qwen: "Qwen",
    minimax: "MiniMax",
    "meta-llama": "Meta",
    mistralai: "Mistral",
    deepseek: "DeepSeek",
  };
  return nice[raw] ?? raw;
}

async function fetchFromOpenRouter(): Promise<CatalogModel[]> {
  const res = await fetch("https://openrouter.ai/api/v1/models", {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`openrouter models ${res.status}`);
  const body = await res.json();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const models: CatalogModel[] = (body.data as any[])
    .filter((m) => {
      const mods: string[] = m?.architecture?.input_modalities ?? [];
      const p = m?.pricing ?? {};
      return (
        mods.includes("image") &&
        Number(p.prompt) >= 0 &&
        Number(p.completion) >= 0 &&
        typeof m.id === "string" &&
        m.id.includes("/")
      );
    })
    .map((m) => ({
      id: m.id as string,
      label: (m.name as string)?.replace(/^.*?: /, "") ?? m.id,
      provider: providerOf(m.id),
      priceIn: Number(m.pricing.prompt) * 1e6,
      priceOut: Number(m.pricing.completion) * 1e6,
      ctx: m.context_length ?? null,
      featured: FEATURED.has(m.id),
    }));
  models.sort((a, b) =>
    a.featured !== b.featured
      ? Number(b.featured) - Number(a.featured)
      : a.id.localeCompare(b.id),
  );
  return models;
}

function staticFallback(): CatalogModel[] {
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

export async function getCatalog(): Promise<{ models: CatalogModel[]; source: string }> {
  if (cache && Date.now() - cache.at < CACHE_MS) {
    return { models: cache.models, source: cache.source };
  }
  try {
    const models = await fetchFromOpenRouter();
    cache = { at: Date.now(), models, source: "openrouter" };
  } catch {
    cache = { at: Date.now(), models: staticFallback(), source: "static-fallback" };
  }
  return { models: cache.models, source: cache.source };
}
