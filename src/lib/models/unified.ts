// Models — ONE catalog over every provider (PV1, 2026-10-30 — docs/MODELS.md "Providers (PV1)"; Daniel: "in the playground
// section there's a lot of models … do the same thing with OpenRouter … have multiple providers in the playground … it
// needs to show if it's from OpenRouter or from Atlas"). The media catalog (catalog.ts — Atlas Cloud), OpenRouter's chat
// models (src/lib/workflows/llmCatalog.ts — the llm node's catalog) and the RunPod workers (runpod.json) as one list of
// AnyEntry rows, each with its `provider` (src/lib/providers.ts). Adding a provider = one entry in the registry + one
// adapter here + one node kind. SERVER ONLY (it reads catalog.ts, which reads the price overlay).
//   listUnified({ all?, vertical?, kind?, query?, providers? }) — the media rows first (listCatalog's order: the curated
//       set by default, every model with `all`), then the chat models (the curated seven in llm-curated.json's order by
//       default, every listable one sorted by id with `all`), then the workers (runpod.json's order, always). `providers`
//       = the registry ids to list (absent / "all" = every one). `kind`: video · image · audio · tools narrow the media
//       rows only (the other providers' rows leave), "llm" = the chat models only, "gpu" = the workers only. `vertical`
//       is the media curation's: a chat model or a worker has none, so it leaves. `query`: every word in the row's id /
//       name / vendor / tags (a media row: listCatalog's rule).
//   getUnifiedEntry(key) — a row by its key: "llm:<id>" a listable chat model, "worker:<id>" a worker, any other a media
//       model (providers.ts providerOfKey); null = none.
//   llmEntryOf(LlmModel) · gpuEntryOf(worker) — the adapters (pure).
//   unifiedSyncedAt() — { media, llm }: each snapshot's "prices as of".
// The row keys are the ones the favourites table, src/lib/models/important.json and the "used" counts already speak: no
// migration. `listCatalog` and its readers (the editor's picker, search, charactersUses, the builtins, openRuns) are
// untouched — they read the media models only.

import { listCatalog, snapshotSyncedAt, getCatalogEntry, type ListOptions } from "./catalog";
import type { AnyEntry, GpuEntry, LlmEntry } from "./types";
import { getLlmModel, listLlmModels, llmSnapshotSyncedAt, type LlmModel } from "@/lib/workflows/llmCatalog";
import { estSwapUsd } from "@/lib/pricing";
import workersJson from "@/lib/workflows/runpod.json";
import { PROVIDER_IDS, providerOf, providerOfKey, type ProviderId } from "@/lib/providers";

export const LLM_KEY_PREFIX = "llm:";
export const GPU_KEY_PREFIX = "worker:";

// ── the adapters ─────────────────────────────────────────────────────────────────────────────────────────────────────
/** a chat model of the llm node's catalog → its row (the key "llm:<id>") */
export function llmEntryOf(m: LlmModel): LlmEntry {
  const audio = m.modalities.input.includes("audio");
  const tags = ["text", ...(m.vision ? ["image"] : []), ...(m.video ? ["video"] : []), ...(audio ? ["audio"] : []), ...(m.structuredOutputs ? ["json"] : []), ...(m.free ? ["free"] : [])];
  return {
    provider: "openrouter",
    kind: "llm",
    id: `${LLM_KEY_PREFIX}${m.id}`,
    modelId: m.id,
    name: m.name,
    vendor: m.vendor,
    context: m.context,
    vision: m.vision,
    video: m.video,
    audio,
    structuredOutputs: m.structuredOutputs,
    free: m.free,
    pricing: { ...m.pricing },
    ...(m.curated ? { curated: { ...m.curated } } : {}),
    tags,
  };
}

type WorkerJson = { id: string; title: string; inputs?: { name: string; default?: unknown }[] };
const WORKERS = Object.values(workersJson as unknown as Record<string, WorkerJson>);
/** where a worker runs (its tile opens it) — the Studio's Image runs the Qwen 2.1 swap (round 11: /studio/image) */
const GPU_HREF: Readonly<Record<string, string>> = { "qwen21-bfs": "/studio/image" };
/** a worker's default steps, as runpod.json declares them (80 for qwen21-bfs) */
const defaultSteps = (w: WorkerJson): number => {
  const d = w.inputs?.find((i) => i.name === "steps")?.default;
  return typeof d === "number" && d > 0 ? d : 80;
};
/** a RunPod worker of runpod.json → its row (the key "worker:<id>"): "Face swap · Qwen 2.1", one picture's estimate */
export function gpuEntryOf(w: WorkerJson): GpuEntry {
  const short = w.title.replace(/\s+swap$/i, "").trim() || w.title;
  return {
    provider: "runpod",
    kind: "gpu",
    id: `${GPU_KEY_PREFIX}${w.id}`,
    workerId: w.id,
    name: `Face swap · ${short}`,
    out: "image",
    href: GPU_HREF[w.id] ?? "/studio/image",
    usdPerImage: Math.round(estSwapUsd(defaultSteps(w), 1) * 1e6) / 1e6,
  };
}

// ── the list ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export type UnifiedOptions = ListOptions & { providers?: readonly ProviderId[] | "all" };

/** `providers=` as a query string gives it ("all" · "atlas,openrouter" …) → the ids, registry order; null = a word that is
 *  not a provider (the route's 400) */
export function readProvidersParam(raw: string): ProviderId[] | null {
  const words = raw.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (!words.length || words.includes("all")) return [...PROVIDER_IDS];
  const ids = words.map(providerOf);
  if (ids.some((p) => p === null)) return null;
  return PROVIDER_IDS.filter((p) => ids.includes(p));
}

const wordsOf = (q: string | undefined) => (q ?? "").toLowerCase().split(/\s+/).filter(Boolean);
const matches = (hay: readonly string[], words: readonly string[]) => {
  const h = hay.join(" ").toLowerCase();
  return words.every((w) => h.includes(w));
};
const MEDIA_KINDS = new Set(["video", "image", "audio", "tools"]);

export function listUnified(opts: UnifiedOptions = {}): AnyEntry[] {
  const asked = !opts.providers || opts.providers === "all" ? PROVIDER_IDS : opts.providers;
  const on = (p: ProviderId) => asked.includes(p);
  const kind = opts.kind?.trim().toLowerCase() || "";
  const vertical = opts.vertical?.trim() || "";
  const words = wordsOf(opts.query);
  const out: AnyEntry[] = [];
  if (on("atlas") && (!kind || MEDIA_KINDS.has(kind))) out.push(...listCatalog(opts));
  if (on("openrouter") && (!kind || kind === "llm") && !vertical) {
    const llms = listLlmModels({ all: opts.all === true }).map(llmEntryOf);
    out.push(...(words.length ? llms.filter((e) => matches([e.modelId, e.name, e.vendor, ...e.tags], words)) : llms));
  }
  if (on("runpod") && (!kind || kind === "gpu") && !vertical) {
    const gpus = WORKERS.map(gpuEntryOf);
    out.push(...(words.length ? gpus.filter((e) => matches([e.workerId, e.name, "image", "swap", "face"], words)) : gpus));
  }
  return out;
}

/** A row by its key (providers.ts providerOfKey): "llm:<id>" → a listable chat model, "worker:<id>" → a worker, else a
 *  media model; null = none. */
export function getUnifiedEntry(key: string): AnyEntry | null {
  const k = typeof key === "string" ? key.trim() : "";
  const p = providerOfKey(k);
  if (p === "openrouter") {
    const m = getLlmModel(k.slice(LLM_KEY_PREFIX.length));
    return m ? llmEntryOf(m) : null;
  }
  if (p === "runpod") {
    const w = WORKERS.find((x) => x.id === k.slice(GPU_KEY_PREFIX.length));
    return w ? gpuEntryOf(w) : null;
  }
  return p === "atlas" ? getCatalogEntry(k) : null;
}

/** each snapshot's "prices as of": the media catalog's (with the daily rows' overlay) and the chat models' */
export const unifiedSyncedAt = (): { media: string; llm: string } => ({ media: snapshotSyncedAt(), llm: llmSnapshotSyncedAt() });
