// Workflows — an LLM call's estimate, the math alone (PV1, 2026-10-30): llmCatalog.ts's token rule without the catalog's
// two JSON files, so a page that already holds the model (the Playground's LLM page — its entry comes from the server)
// prices a call without loading the 385-model snapshot into the browser. llmCatalog.estimateLlmUsd resolves the model and
// calls this (its words unchanged). Pure and client-safe.
//   ⌈chars / 4⌉ + images × 1,000 + videoSeconds × 300 prompt tokens, maxTokens ?? 1,024 completion tokens, × the per-M
//   prices (+ the per-request price when the model has one). Always `estimated: true` (the real cost is the call's).

/** USD per million tokens (prompt / completion / image / audio input tokens), USD per call (`request`) */
export type LlmPricing = { prompt: number; completion: number; image?: number; audio?: number; request?: number };

export const LLM_TOKENS = { charsPerToken: 4, perImage: 1000, perVideoSecond: 300, defaultMaxTokens: 1024 } as const;

export type LlmEstimateInput = { promptChars?: number; images?: number; videoSeconds?: number; maxTokens?: number };
export type LlmEstimate = { usd: number; estimated: true; text: string; tokens: { prompt: number; completion: number } };

const nonNeg = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);
const round6 = (n: number) => Math.round(n * 1e6) / 1e6;
/** the models layer's fmtUsd rule (src/lib/models/validate.ts — server-side there, so restated here) */
const fmtUsd = (n: number): string => (n === 0 ? "$0" : n >= 0.1 ? `$${n.toFixed(2)}` : `$${Number(n.toPrecision(2))}`);
const fmtRate = (n: number): string => `$${Number(n.toPrecision(4))}`;
const fmtCount = (n: number): string => n.toLocaleString("en-US");

/** the tokens a call's input counts (the rule above) */
export function llmTokensOf(input: LlmEstimateInput = {}): { prompt: number; completion: number } {
  const prompt =
    Math.ceil(nonNeg(input.promptChars) / LLM_TOKENS.charsPerToken) +
    Math.ceil(nonNeg(input.images)) * LLM_TOKENS.perImage +
    Math.ceil(nonNeg(input.videoSeconds) * LLM_TOKENS.perVideoSecond);
  const max = nonNeg(input.maxTokens);
  return { prompt, completion: max > 0 ? Math.ceil(max) : LLM_TOKENS.defaultMaxTokens };
}

/** one call of `m` on `input`: "Gemini 3.8 Flash · $0.75 / $3.75 per M tokens × 1,210 in + 1,024 out ≈ $0.0047" */
export function estimateLlmCall(m: { name: string; free: boolean; pricing: LlmPricing }, input: LlmEstimateInput = {}): LlmEstimate {
  const tokens = llmTokensOf(input);
  const p = m.pricing;
  const usd = round6((tokens.prompt * p.prompt + tokens.completion * p.completion) / 1e6 + (p.request ?? 0));
  const rate = m.free ? "free" : `${fmtRate(p.prompt)} / ${fmtRate(p.completion)} per M tokens${p.request ? ` + ${fmtRate(p.request)} a call` : ""}`;
  const text = `${m.name} · ${rate} × ${fmtCount(tokens.prompt)} in + ${fmtCount(tokens.completion)} out ≈ ${fmtUsd(usd)}`;
  return { usd, estimated: true, text, tokens };
}
