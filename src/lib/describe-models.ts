// The curated describe model set — the ONLY models the describe tab offers.
// Server-side too: the catalog (describe-catalog.ts) filters to this allowlist,
// so the submit route rejects anything else.
//
// Ids resolved 2026-07-08 from the live OpenRouter catalog (which WaveSpeed's
// any-llm/vision proxies); every entry verified image/vision-capable. Prices
// are $/Mt snapshots refreshed live by the catalog at runtime — the values
// here are the static fallback if that fetch is down.

export type DescribeModel = {
  id: string; // OpenRouter-format model id, passed straight to WaveSpeed
  label: string;
  provider: string;
  priceIn: number; // $ per Mt input (fallback)
  priceOut: number; // $ per Mt output (fallback)
};

export const DESCRIBE_MODELS: DescribeModel[] = [
  { id: "google/gemini-3.1-flash-lite", label: "Gemini 3.1 Flash Lite", provider: "Google", priceIn: 0.25, priceOut: 1.5 },
  { id: "minimax/minimax-m3", label: "MiniMax M3", provider: "MiniMax", priceIn: 0.3, priceOut: 1.2 },
  { id: "openai/gpt-5.4-nano", label: "GPT-5.4 Nano", provider: "OpenAI", priceIn: 0.2, priceOut: 1.25 },
  { id: "qwen/qwen3.5-35b-a3b", label: "Qwen 3.5 35B A3B", provider: "Qwen", priceIn: 0.14, priceOut: 1.0 },
  { id: "qwen/qwen3.6-flash", label: "Qwen 3.6 Flash", provider: "Qwen", priceIn: 0.188, priceOut: 1.125 },
  { id: "qwen/qwen3.6-plus", label: "Qwen 3.6 Plus", provider: "Qwen", priceIn: 0.325, priceOut: 1.95 },
];

export const DEFAULT_DESCRIBE_INSTRUCTION =
  "Describe this image as a single detailed image-generation prompt: subject, " +
  "clothing, pose, setting, lighting, camera angle and photographic style. " +
  "One paragraph, no preamble, no lists.";
