// Models — the generic model layer's CONTRACT (docs/MODELS.md, 2026-10-06 — Daniel: "everything that's available
// should be on Realstagram … for the agent, through the MCP … a very simple playground"). Zero code per model: a
// model is a catalog record (the provider's public catalog + its pricing page, merged by id into a committed
// snapshot) plus its input schema (OpenAPI, fetched lazily and normalised to FieldSpec). Every slice builds against
// this file: the catalog (catalog.ts / schema.ts / validate.ts), the run core (run.ts — a `generations` row of
// mode "model" with `params.run`), the MCP tools (mcp/tools/models.ts), the Models page.
// The provider is NAMED AS DATA, the prose stays clean (PV1, 2026-10-30 — Daniel: "it needs to show if it's from OpenRouter
// or from Atlas … trackable and visible if I want to, not necessarily always visible"): every entry carries `provider`
// (src/lib/providers.ts — the Playground's quiet badge and filter, History's "· Atlas Cloud"); the catalog's own texts
// (names, descriptions, readmes) and the agent's words keep the provider's name scrubbed (schema.ts scrubProvider, the
// MCP's noProvider); the rows carry `params.run`; the internal transport (src/lib/atlas.ts, atlasKeyStore,
// params.atlasUsd, endpoint "atlas") keeps its names as code. PV1 also adds the other providers' entries beside the media
// catalog's — LlmEntry (OpenRouter's chat models) and GpuEntry (the RunPod workers) — one list (src/lib/models/unified.ts).
// Pure and client-safe (no imports beyond types): the page and the goldens import it freely.

import type { ProviderId } from "@/lib/providers";

/** `generations.mode` of a generic run (never "atlas": the product's data does not name the provider) */
export const RUN_MODE = "model";

export type ModelKind = "video" | "image" | "audio";
/** the provider's submit endpoints; the schema's `paths` names the one a model uses */
export type ModelEndpoint = "generateVideo" | "generateImage" | "generateAudio";
/** where a prediction is read: `/model/prediction/{id}` for most models, `/model/result/{id}` for some (Kling, Veo 3.1,
 *  the BytePlus upscaler, lipsync models) — the schema's `paths` names it */
export type ResultPath = "prediction" | "result";

/** How a model bills (the pricing page's `billing_category`). */
export type BillingCategory =
  | "output_duration" // per second of OUTPUT video (most video models)
  | "input_media_duration" // per second of the INPUT clip (upscalers, lipsync)
  | "video_token_postpaid" // per second, estimated (Seedance 2.x)
  | "image_count" // per image
  | "composite" // tiers that combine switches (resolution × web search …), per image or per second
  | "fixed_request" // one price per request
  | "pixel" // per megapixel of output
  | "image_token" // token-billed image models (estimate only)
  | "text_token" // token-billed (estimate only)
  | "character" // per 1K characters (TTS)
  | "llm_token"
  | string; // a category we have not seen: treated as fixed_request, marked estimated

/** One price tier of the pricing page, keyed to the input values that select it. */
export type PriceRow = {
  /** the page's label: "1080P · Sound enabled", "2K + Web Search disabled", "Per 1k characters" */
  label: string;
  /** "/s" · "/pic" · "/image" · "/MP" · "/1K chars" · "/generation" · "/request" · "/minute" · "/s (estimated)" */
  unit: string;
  usd: number;
  officialUsd: number;
  /** "-15%" */
  discountText: string;
  /** the page marks the row as an estimate (the real charge comes from the run) */
  estimated: boolean;
  /** the inputs that select this tier, as the page keys them: { resolution: "1080P", sound: true, duration: 5 } */
  quoteDefaults: Record<string, unknown> | null;
  /** QP1 (2026-10-21): the list says this tier is priced by a quote at run time (`requires_quote`) — absent in a
   *  snapshot synced before it */
  requiresQuote?: boolean;
};

export type ModelPrice = {
  category: BillingCategory;
  /** "Billed by output duration" */
  label: string;
  /** the page's own line: "1080P · Sound disabled as low as $0.0952 /s" */
  lowestText: string;
  /** "0.85" = 15 % off the official price */
  discount: number;
  rows: PriceRow[];
  /** E3 (2026-10-12): the pricing page's billing explanation lines ("Total cost = price per image × output image count."),
   *  provider name scrubbed — absent in a snapshot synced before it */
  explanation?: string[];
  /** QP1 (2026-10-21), the public list's new fields — absent in a snapshot synced before them (the daily task's rows
   *  carry them): "runtime_estimate" · "per_second" · "fixed" · "default_estimate" */
  pricingMode?: string;
  /** the list says a run's price is only known from a quote (`requires_runtime_quote`) */
  requiresQuote?: boolean;
  /** the inputs the price depends on (["duration", "resolution"]) */
  pricingParams?: string[];
  /** the list's `price_version` (a sha256 of the model's pricing) — the daily task's drift compares it */
  priceVersion?: string;
};

/** A catalog record as the snapshot stores it (the provider's catalog merged with its pricing page by id) — no
 *  `provider`: catalog.ts sets it at load (the snapshot file is unchanged by PV1). */
export type SnapshotEntry = Omit<CatalogEntry, "provider">;

/** A catalog record (the committed snapshot: the provider's catalog merged with its pricing page by id). */
export type CatalogEntry = {
  /** PV1 (2026-10-30): the provider that serves it — the media catalog is Atlas Cloud's (src/lib/providers.ts); set at
   *  load, never in the snapshot */
  provider: "atlas";
  /** the provider's model id — the body's `model`; never shown as a name */
  id: string;
  /** the pricing page's exact name — what the product shows */
  name: string;
  profile: string;
  kind: ModelKind;
  /** "image-to-video" · "text-to-image" · "video-to-video" · "text-to-speech" · "tools" … (the first category, lower-cased) */
  task: string;
  family: string;
  vendor: string;
  tags: string[];
  /** a "-developer" variant: the same model at a lower price (curated instead of its sibling) */
  developer: boolean;
  price: ModelPrice;
  schemaUrl: string;
  exampleUrl: string | null;
  readmeUrl: string | null;
  coverUrl: string | null;
  /** present when the model is in src/lib/models/curated.json */
  /** present when the model is in src/lib/models/curated.json — `example` overrides the provider's example inputs
   *  (2026-10-06: ElevenLabs' sample text named the provider; ours replaces it) */
  // `refusedBilled` (E3, 2026-10-12): whether a run the provider's content filter refused is billed — only what is KNOWN
  // (observed on the ledger or stated by the provider); absent = model_info says "unknown — check the ledger"
  curated?: { vertical: string[]; note?: string; refusedBilled?: string; presets?: { name: string; inputs: Record<string, unknown> }[]; example?: Record<string, unknown> };
};

/** One input of a model, normalised from its schema (schema.ts) — what the form renders and validate.ts checks. */
export type FieldSpec = {
  name: string;
  label: string;
  description: string;
  kind: "text" | "textarea" | "integer" | "number" | "boolean" | "select" | "slider" | "upload" | "uploads" | "json";
  required: boolean;
  default?: unknown;
  nullable?: boolean;
  options?: { value: string | number; label: string }[];
  min?: number;
  max?: number;
  step?: number;
  /** uploads: what the slot takes */
  accept?: "image" | "video" | "audio" | "any";
  minItems?: number;
  maxItems?: number;
  /** uploads of objects (Wan's refers[{url,type}]): the item's url key, and the key the file's kind goes in */
  itemObject?: { urlKey: string; typeKey?: string };
  /** the schema's `x-advanced`: folded under "Advanced N" on the page (the designer's handoff, 2026-10-06) */
  advanced?: true;
  /** text fields: the schema's maxLength — the form's "412 / 2,500" counter */
  maxLength?: number;
  /** never shown (the model id, the provider's sync/base64 switches) */
  hidden?: true;
  /** sent as this value whatever the caller says */
  forced?: unknown;
};

/** A catalog entry with its schema normalised: what `model_info` answers and the form renders. */
export type CatalogModel = CatalogEntry & {
  endpoint: ModelEndpoint;
  resultPath: ResultPath;
  fields: FieldSpec[];
  /** the provider's example inputs for this model (own values; URLs are the provider's samples) */
  exampleInputs: Record<string, unknown> | null;
  /** set when the schema names a result path or endpoint we cannot run — listed, never run */
  unsupported?: string;
};

/** What a run is expected to cost, from the tier that matches the inputs (validate.ts estimateUsd). */
export type ModelEstimate = {
  usd: number;
  /** the matched tier's label */
  row: string;
  unit: string;
  /** seconds · images · characters/1000 · 1 */
  units: number;
  /** the page's row is an estimate, or the category is token-billed: the product shows "≈" */
  estimated: boolean;
  /** "1080P · Sound disabled · $0.0952 /s × 5 s ≈ $0.48" · quoted: "720P · $0.126 /s × 10 s · quoted on your key $1.26" */
  text: string;
  /** QP1 (2026-10-21): the figure is the provider's QUOTE on the user's own key (src/lib/models/quote.ts) — false / absent
   *  = the price list's tier (the snapshot, or the daily task's row) */
  quoted?: boolean;
  /** quoted, and part of the price is not in it yet (estimate_partial: a reference video's own tokens) — "estimated
   *  from the clip" */
  partial?: boolean;
  /** quoted: the list price before the account's discount (origin_price) */
  listUsd?: number;
  /** quoted: the fraction of the list price the account pays (0.9 = 10 % off) */
  discount?: number;
};

/** `params.run` on a generic run's `generations` row (mode "model"). Written once at the insert; `sent` joins it with
 *  the stamp; `outputs` with the terminal write. `inputs` always holds OUR storage URLs (what Reuse and Review
 *  need); `sent` the body as the provider received it (its upload URLs; less our webhook_url).
 *  RB1 (2026-10-07 — Daniel: "in the end I want the workflows to be raw"): a run about a character also sets the row's
 *  `character_id` column (the feed, "Videos with X", the upscale's carry-over read it), and the row may carry
 *  `params.characterIds` (every person's character, in order) and `params.analysisUsd` (the app-paid LLM step before
 *  it) beside `params.run` — the keys a Wan row has, read by the same readers (run.ts's header). */
export type RunParams = {
  model: string;
  /** the pricing page's name at the time of the run */
  name: string;
  kind: ModelKind;
  task: string;
  endpoint: ModelEndpoint;
  resultPath: ResultPath;
  inputs: Record<string, unknown>;
  sent?: Record<string, unknown>;
  estimate: ModelEstimate;
  /** why it was made (the agent's or the user's words) */
  note: string | null;
  characterId: string | null;
  /** the character's name when the run was made (RB1, 2026-10-07): a snapshot like a swap's params.swap.characterName —
   *  History titles and searches a run by it, its rails say who it is about; absent on older rows and without one */
  characterName?: string | null;
  vertical: string[];
  outputs?: { url: string; contentType: string; bytes: number; nsfw: boolean }[];
};

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** `params.run` as a RunParams, or null (not a generic run, or a shape we do not trust). Defensive, client-safe. */
export function readRunParams(params: unknown): RunParams | null {
  if (!isObj(params)) return null;
  const r = params.run;
  if (!isObj(r)) return null;
  if (typeof r.model !== "string" || !r.model || !isObj(r.inputs)) return null;
  const kind = r.kind === "video" || r.kind === "image" || r.kind === "audio" ? r.kind : null;
  if (!kind) return null;
  const endpoint = r.endpoint === "generateVideo" || r.endpoint === "generateImage" || r.endpoint === "generateAudio" ? r.endpoint : null;
  if (!endpoint) return null;
  const est = isObj(r.estimate) && typeof r.estimate.usd === "number" ? (r.estimate as unknown as ModelEstimate) : null;
  if (!est) return null;
  return {
    model: r.model,
    name: typeof r.name === "string" ? r.name : r.model,
    kind,
    task: typeof r.task === "string" ? r.task : "",
    endpoint,
    resultPath: r.resultPath === "result" ? "result" : "prediction",
    inputs: r.inputs,
    sent: isObj(r.sent) ? r.sent : undefined,
    estimate: est,
    note: typeof r.note === "string" ? r.note : null,
    characterId: typeof r.characterId === "string" ? r.characterId : null,
    ...(typeof r.characterName === "string" && r.characterName.trim() ? { characterName: r.characterName.trim() } : {}),
    vertical: Array.isArray(r.vertical) ? r.vertical.filter((v): v is string => typeof v === "string") : [],
    outputs: Array.isArray(r.outputs)
      ? r.outputs.flatMap((o) =>
          isObj(o) && typeof o.url === "string"
            ? [{ url: o.url, contentType: typeof o.contentType === "string" ? o.contentType : "", bytes: typeof o.bytes === "number" ? o.bytes : 0, nsfw: o.nsfw === true }]
            : [],
        )
      : undefined,
  };
}

/** A generic run's row: mode "model", or params.run present (a row read without its mode). */
export const isModelRunRow = (row: { mode?: string | null; params?: unknown }): boolean =>
  row.mode === RUN_MODE || readRunParams(row.params) !== null;

/** content type → the mirrored file's extension (wanSettle's generic branch; octet-stream falls back to the URL's) */
export const EXT_BY_TYPE: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/gif": "gif",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/ogg": "ogg",
  "audio/flac": "flac",
  "audio/aac": "aac",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "model/gltf-binary": "glb",
};
/** the default extension per kind when nothing says better */
export const DEFAULT_EXT: Record<ModelKind, string> = { video: "mp4", image: "png", audio: "mp3" };

// ── the API answers (GET /api/models, GET /api/models/info, POST /api/models/run) — the page and the MCP tools share them ──
export type ModelListAnswer = {
  models: CatalogEntry[];
  count: number;
  /** true = the curated set (the default); false = the whole snapshot */
  curated: boolean;
  /** the snapshot's syncedAt — "prices as of" */
  pricesAsOf: string;
};
export type ModelInfoAnswer = { model: CatalogModel; readme: string | null };

// ── PV1 (2026-10-30): one catalog over every provider (src/lib/models/unified.ts listUnified; docs/MODELS.md "Providers
//    (PV1)") — the media models above (Atlas Cloud), OpenRouter's chat models, the RunPod workers. A row's key keeps the
//    prefixes the favourites table, important.json and the "used" counts already speak: a media model's catalog id,
//    "llm:<model id>", "worker:<worker id>" (providers.ts providerOfKey reads them back). ─────────────────────────────
/** An OpenRouter chat model as the Playground lists it (src/lib/workflows/llmCatalog.ts's LlmModel, flattened). */
export type LlmEntry = {
  provider: "openrouter";
  kind: "llm";
  /** the row key: "llm:<modelId>" */
  id: string;
  /** the model's own id — a workflow's llm step's `model` ("google/gemini-3.8-flash") */
  modelId: string;
  /** "Gemini 3.8 Flash" */
  name: string;
  /** "Google" */
  vendor: string;
  /** context length, tokens */
  context: number;
  /** reads pictures · watches video · hears audio */
  vision: boolean;
  video: boolean;
  audio: boolean;
  /** answers to a JSON schema (response_format) */
  structuredOutputs: boolean;
  /** prompt and completion both $0 */
  free: boolean;
  /** USD per million tokens (prompt / completion / image / audio input), USD per call (`request`) */
  pricing: { prompt: number; completion: number; image?: number; audio?: number; request?: number };
  /** one of the curated seven (src/lib/workflows/llm-curated.json) — its note when it has one */
  curated?: { note?: string };
  /** what it reads and answers, as search words: "text" "image" "video" "audio" "json" "free" */
  tags: string[];
};
/** A RunPod worker as the Playground lists it (runpod.json) — it runs where the Studio runs it. */
export type GpuEntry = {
  provider: "runpod";
  kind: "gpu";
  /** the row key: "worker:<workerId>" */
  id: string;
  workerId: string;
  /** "Face swap · Qwen 2.1" */
  name: string;
  out: "image";
  /** where it runs (the tile opens it) */
  href: string;
  /** one picture at the worker's default steps (pricing.ts estSwapUsd) */
  usdPerImage: number;
};
/** Any row of the one catalog: a media model (Atlas Cloud), a chat model (OpenRouter), a GPU worker (RunPod). */
export type AnyEntry = CatalogEntry | LlmEntry | GpuEntry;
export const isLlmEntry = (e: { kind: string }): e is LlmEntry => e.kind === "llm";
export const isGpuEntry = (e: { kind: string }): e is GpuEntry => e.kind === "gpu";
export const isMediaEntry = (e: { kind: string }): e is CatalogEntry => e.kind === "video" || e.kind === "image" || e.kind === "audio";
/** GET /api/models?providers=… — the one list (the curated set of each provider by default; every row with all=1) */
export type UnifiedListAnswer = {
  models: AnyEntry[];
  count: number;
  curated: boolean;
  /** the providers asked for, registry order */
  providers: ProviderId[];
  /** the media snapshot's "prices as of" (with the daily rows' overlay) */
  pricesAsOf: string;
  /** the LLM snapshot's syncedAt */
  llmPricesAsOf: string;
};
export type RunAnswer = {
  generationId: string;
  jobRef: string;
  usd: number;
  estimate: ModelEstimate;
};
