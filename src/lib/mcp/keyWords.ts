// MCP — the words for a missing provider key (PK1, 2026-10-30 — docs/PROVIDER_KEYS.md). Each starts with the code the
// agent reads first: `no_key` for the Atlas key (kept from docs/MODELS.md §3 E — the app's routes say no_atlas_key),
// `no_openrouter_key` (an LLM call: the clip analysis, the photo reading, the prompt writer, a workflow's llm step) and
// `no_runpod_key` (a GPU worker: the Qwen 2.1 swap — the key AND its endpoint id). Nothing was sent when one is said.

import { providerOfNoKey, type ProviderId } from "@/lib/providers";

export const NO_ATLAS_KEY_WORDS =
  "no_key: this account has no active key, so nothing can be sent. The owner adds one under Settings › Keys.";
export const NO_OPENROUTER_KEY_WORDS =
  "no_openrouter_key: this account has no OpenRouter key, so the LLM call cannot run — nothing was sent. The owner adds one under Settings › Keys.";
export const NO_RUNPOD_KEY_WORDS =
  "no_runpod_key: this account has no RunPod key with an endpoint id for this worker, so nothing can be sent. The owner adds one (and its endpoint id) under Settings › Keys.";

export const NO_KEY_WORDS_BY_PROVIDER: Readonly<Record<ProviderId, string>> = {
  atlas: NO_ATLAS_KEY_WORDS,
  openrouter: NO_OPENROUTER_KEY_WORDS,
  runpod: NO_RUNPOD_KEY_WORDS,
};

/** A core's 428 (its `error`: no_atlas_key / no_openrouter_key / no_runpod_key) or a provider → the agent's words; an
 *  error that names no provider reads as the Atlas key's (every 428 before PK1 was). */
export function noKeyWords(errorOrProvider: unknown): string {
  const p = providerOfNoKey(errorOrProvider) ?? (typeof errorOrProvider === "string" && errorOrProvider in NO_KEY_WORDS_BY_PROVIDER
    ? (errorOrProvider as ProviderId)
    : "atlas");
  return NO_KEY_WORDS_BY_PROVIDER[p];
}

/** Several missing providers (a workflow's pre-check) → one refusal: each provider's words on its own line. */
export function missingKeysWords(missing: readonly ProviderId[]): string {
  return missing.map((p) => NO_KEY_WORDS_BY_PROVIDER[p]).join("\n");
}
