// Vision-LLM catalog for the describe lab. All served through ONE WaveSpeed
// endpoint (wavespeed-ai/any-llm/vision, OpenRouter-powered) — the model is
// just a string param, so adding a model here is the whole integration.
//
// Prices are $/million tokens (input/output), snapshotted 2026-07-07 from
// wavespeed.ai/llm (src: "ws") or the OpenRouter public catalog that the
// endpoint proxies (src: "or"). No programmatic pricing API exists, so these
// are display values — refresh them from those pages when it matters.

export type DescribeModel = {
  id: string; // OpenRouter-format model id, passed straight to WaveSpeed
  label: string;
  provider: string;
  priceIn: number; // $ per Mt input
  priceOut: number; // $ per Mt output
  priceSrc: "ws" | "or";
};

export const DESCRIBE_MODELS: DescribeModel[] = [
  { id: "qwen/qwen3-vl-32b-instruct", label: "Qwen3 VL 32B", provider: "Qwen", priceIn: 0.1, priceOut: 0.42, priceSrc: "or" },
  { id: "qwen/qwen3-vl-235b-a22b-instruct", label: "Qwen3 VL 235B", provider: "Qwen", priceIn: 0.2, priceOut: 0.88, priceSrc: "or" },
  { id: "google/gemini-2.5-flash", label: "Gemini 2.5 Flash", provider: "Google", priceIn: 0.3, priceOut: 2.5, priceSrc: "ws" },
  { id: "google/gemini-3.5-flash", label: "Gemini 3.5 Flash", provider: "Google", priceIn: 1.5, priceOut: 9.0, priceSrc: "ws" },
  { id: "openai/gpt-5.4", label: "GPT-5.4", provider: "OpenAI", priceIn: 2.5, priceOut: 15.0, priceSrc: "ws" },
  { id: "openai/gpt-5.5", label: "GPT-5.5", provider: "OpenAI", priceIn: 5.0, priceOut: 30.0, priceSrc: "ws" },
  { id: "x-ai/grok-4.20", label: "Grok 4.20", provider: "xAI", priceIn: 1.25, priceOut: 2.5, priceSrc: "or" },
  { id: "moonshotai/kimi-k2.6", label: "Kimi K2.6", provider: "Moonshot", priceIn: 0.66, priceOut: 3.41, priceSrc: "or" },
  { id: "anthropic/claude-haiku-4.5", label: "Claude Haiku 4.5", provider: "Anthropic", priceIn: 0.95, priceOut: 4.8, priceSrc: "ws" },
  { id: "anthropic/claude-sonnet-4.6", label: "Claude Sonnet 4.6", provider: "Anthropic", priceIn: 2.8, priceOut: 14.3, priceSrc: "ws" },
  { id: "minimax/minimax-m3", label: "MiniMax M3", provider: "MiniMax", priceIn: 0.6, priceOut: 2.4, priceSrc: "ws" },
];

export const DEFAULT_DESCRIBE_INSTRUCTION =
  "Describe this image as a single detailed image-generation prompt: subject, " +
  "clothing, pose, setting, lighting, camera angle and photographic style. " +
  "One paragraph, no preamble, no lists.";
