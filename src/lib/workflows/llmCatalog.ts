// Workflows — the LLM catalog (docs/WORKFLOWS.md §4 CL, 2026-10-07 — Daniel: "nodes must be very adaptable … every
// single model … at least the LLMs"). The models the `llm` node may call: every chat model the LLM
// provider lists (the committed snapshot, `npm run llm:sync`) and the curated set (llm-curated.json, Daniel adjusts;
// its first id is the built-ins' pin). Pure and client-safe: no node imports, the two JSON files imported statically
// (as the models catalog does); the node, the MCP, the editor and the goldens import it freely. The LLM provider is
// never named here nor in the data (the sync strips it from every name and drops its own router ids).
//   listLlmModels({ all?, vision?, video? }) — the curated set in llm-curated.json's order by default (an id the
//       snapshot lacks is skipped: the golden's drift gate catches it); `all` = every text-output model (sorted by
//       id; the free ones included, flagged `free`); image-OUTPUT models are never listed. `vision: true` keeps the
//       models that read pictures, `video: true` the ones that read video. A curated entry's flags can only narrow
//       the live ones (curated ∧ live), so a curation can never enable a modality the model refuses.
//   getLlmModel(id) — a listable model (the curation overlaid), else null (unknown, or an image-output model)
//   DEFAULT_LLM — "google/gemini-3.8-flash" = MODELS.wanAnalyze (llm-models.ts) = the curated list's first id
//   estimateLlmUsd(model, { promptChars, images, videoSeconds, maxTokens }) — the doc's token rule: ⌈chars / 4⌉ +
//       images × 1,000 + videoSeconds × 300 prompt tokens, maxTokens ?? 1,024 completion tokens, × the per-M prices
//       (+ the per-request price when the model has one). Always `estimated: true` (the real cost is the call's).
//   llmSnapshotSyncedAt() — "prices as of"
// H2 (2026-10-24, spend caps — opus5-changes/2026-10-24-hardening/BRIEFS.md): the app's daily cap claims each call's
// worst case. Every listable model runs (Daniel, 2026-10-25: "any model can be run" — the curated-only rule was removed).
//   worstLlmUsd(model, input) — the guard's figure (the app's daily cap, src/lib/appSpend.ts): the same token rule, the
//       completion at max_tokens when the step sets one, else at LLM_ASSUMED_MAX_TOKENS — the call then sends no
//       max_tokens (the model's own limit; the parity goldens pin those bytes), so this is the ceiling the cap assumes;
//       worstAnyCuratedLlmUsd = the priciest curated model's (a model given as a reference, before the run resolves it —
//       the step's own claim then prices the model it resolved to).

import snapshotJson from "./llm.snapshot.json";
import curatedJson from "./llm-curated.json";

/** USD per million tokens (prompt / completion / image / audio input tokens), USD per call (`request`) */
export type LlmPricing = { prompt: number; completion: number; image?: number; audio?: number; request?: number };

/** one snapshot entry (scripts/llm-catalog-sync.mts writes them, sorted by id) */
export type LlmSnapshotModel = {
  id: string;
  /** the model's own name, the vendor split off: "Gemini 3.8 Flash" — what every step discloses (the step's own title ·
   *  the model: "who · Gemini 3.8 Flash", like "Video · Wan 3.0"; Daniel 2026-10-07) */
  name: string;
  /** "Google" — shown small beside the name where there is room; never the router's name */
  vendor: string;
  /** context length, tokens */
  context: number;
  modalities: { input: string[]; output: string[] };
  pricing: LlmPricing;
  /** takes a JSON schema (supported_parameters has structured_outputs or response_format) */
  structuredOutputs: boolean;
  supportedParams: string[];
  moderated: boolean;
  /** prompt and completion both $0 — listed under `all`, never curated */
  free: boolean;
  /** reads pictures (input modalities include image) */
  vision: boolean;
  /** reads video (input modalities include video) */
  video: boolean;
  /** makes pictures — kept in the snapshot for the drift report, never listed for the `llm` node */
  imageOutput: boolean;
  createdAt: string;
};
export type LlmCurated = { id: string; note?: string; vision: boolean; video: boolean };
/** what the catalog answers: the snapshot entry, the curation overlaid (`curated` set on a curated model) */
export type LlmModel = LlmSnapshotModel & { curated?: { note?: string } };
export type LlmSnapshot = { syncedAt: string; models: LlmSnapshotModel[] };

const SNAPSHOT = snapshotJson as unknown as LlmSnapshot;
const CURATED = curatedJson as unknown as LlmCurated[];

/** the built-ins' pin (= MODELS.wanAnalyze; the golden holds the three equal) */
export const DEFAULT_LLM = "google/gemini-3.8-flash";

const curatedById = new Map(CURATED.map((c) => [c.id, c]));
/** the snapshot's listable models (text output, no image output), the curation overlaid */
const LISTABLE: LlmModel[] = SNAPSHOT.models
  .filter((m) => !m.imageOutput && m.modalities.output.includes("text"))
  .map((m) => {
    const c = curatedById.get(m.id);
    if (!c) return m;
    return { ...m, vision: m.vision && c.vision, video: m.video && c.video, curated: c.note ? { note: c.note } : {} };
  });
const BY_ID = new Map(LISTABLE.map((m) => [m.id, m]));
const CURATED_LIST: LlmModel[] = CURATED.flatMap((c) => {
  const m = BY_ID.get(c.id);
  return m ? [m] : [];
});

export type LlmListOptions = { all?: boolean; vision?: boolean; video?: boolean };

export function listLlmModels(opts: LlmListOptions = {}): LlmModel[] {
  let list = opts.all ? LISTABLE : CURATED_LIST;
  if (opts.vision === true) list = list.filter((m) => m.vision);
  if (opts.video === true) list = list.filter((m) => m.video);
  return list;
}

export const getLlmModel = (id: string): LlmModel | null => BY_ID.get(id) ?? null;
export const llmSnapshotSyncedAt = (): string => SNAPSHOT.syncedAt;

// ── H2: the worst case ───────────────────────────────────────────────────────────────────────────────────────
/** the completion the worst case assumes when a step asks no max_tokens */
export const LLM_ASSUMED_MAX_TOKENS = 32_000;

// ── the estimate ─────────────────────────────────────────────────────────────────────────────────────────────
export const LLM_TOKENS = { charsPerToken: 4, perImage: 1000, perVideoSecond: 300, defaultMaxTokens: 1024 } as const;

export type LlmEstimateInput = { promptChars?: number; images?: number; videoSeconds?: number; maxTokens?: number };
export type LlmEstimate = { usd: number; estimated: true; text: string; tokens: { prompt: number; completion: number } };

const nonNeg = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);
const round6 = (n: number) => Math.round(n * 1e6) / 1e6;
/** the models layer's fmtUsd rule (src/lib/models/validate.ts — server-side there, so restated here) */
const fmtUsd = (n: number): string => (n === 0 ? "$0" : n >= 0.1 ? `$${n.toFixed(2)}` : `$${Number(n.toPrecision(2))}`);
const fmtRate = (n: number): string => `$${Number(n.toPrecision(4))}`;
const fmtCount = (n: number): string => n.toLocaleString("en-US");

/** `model`: an id (null / undefined = DEFAULT_LLM, the node's default) or a model object (the golden's fixture) */
export function estimateLlmUsd(model: string | LlmModel | null | undefined, input: LlmEstimateInput = {}): LlmEstimate {
  const m = typeof model === "object" && model !== null ? model : getLlmModel(model ?? DEFAULT_LLM);
  const prompt =
    Math.ceil(nonNeg(input.promptChars) / LLM_TOKENS.charsPerToken) +
    Math.ceil(nonNeg(input.images)) * LLM_TOKENS.perImage +
    Math.ceil(nonNeg(input.videoSeconds) * LLM_TOKENS.perVideoSecond);
  const max = nonNeg(input.maxTokens);
  const completion = max > 0 ? Math.ceil(max) : LLM_TOKENS.defaultMaxTokens;
  const tokens = { prompt, completion };
  if (!m) return { usd: 0, estimated: true, text: `"${String(model)}" is not a model of the catalog — no estimate`, tokens };
  const p = m.pricing;
  const usd = round6((prompt * p.prompt + completion * p.completion) / 1e6 + (p.request ?? 0));
  const rate = m.free ? "free" : `${fmtRate(p.prompt)} / ${fmtRate(p.completion)} per M tokens${p.request ? ` + ${fmtRate(p.request)} a call` : ""}`;
  const text = `${m.name} · ${rate} × ${fmtCount(prompt)} in + ${fmtCount(completion)} out ≈ ${fmtUsd(usd)}`;
  return { usd, estimated: true, text, tokens };
}

/** H2: the most one call can cost the app (the cap's figure — the header): max_tokens when given, else the ceiling */
export function worstLlmUsd(model: string | LlmModel | null | undefined, input: LlmEstimateInput = {}): number {
  const max = nonNeg(input.maxTokens);
  return estimateLlmUsd(model, { ...input, maxTokens: max > 0 ? Math.ceil(max) : LLM_ASSUMED_MAX_TOKENS }).usd;
}
/** H2: the worst case of a call whose model is not known yet (a reference): the priciest curated model's */
export function worstAnyCuratedLlmUsd(input: LlmEstimateInput = {}): number {
  return CURATED_LIST.reduce((top, m) => Math.max(top, worstLlmUsd(m, input)), 0);
}
