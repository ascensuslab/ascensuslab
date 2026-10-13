// The in-app agent's provider (Hairline A3, docs/HAIRLINE_PLAN.md D5; docs/AGENT.md "How to change the model"): the
// Anthropic API directly, the model pinned HERE and nowhere else, so OpenRouter can stay a fallback behind this one file.
// SERVER ONLY: the key is ANTHROPIC_API_KEY (Vercel production + preview, .env.local) — read by the SDK, never logged,
// never passed to the browser.
import Anthropic from "@anthropic-ai/sdk";
import type { BetaContextManagementConfig, BetaThinkingConfigParam } from "@anthropic-ai/sdk/resources/beta/messages/messages";

/** The model id lives in ./model.ts (no imports, so the browser can read its name). */
export { AGENT_MODEL, AGENT_MODEL_NAME } from "@/lib/agent/model";

/** The per-response ceiling (brief §3: max_tokens 4096). */
export const AGENT_MAX_TOKENS = 16384; // 4096 until 2026-10-13: a 30-item present_review is one tool call past 4 K tokens (Daniel: "cut off at its length limit")
/** At most this many tool calls per turn; past it the agent is told to stop and summarise (brief §3). */
export const AGENT_MAX_TOOL_CALLS = 60; // 25 until 2026-10-13: a 30-reel sources pass needs more (Daniel)
/** The runner's hard stop on API requests in one turn: the 60 calls (several may share a request) + the summary. */
export const AGENT_MAX_ITERATIONS = 28;

/** Thinking OFF by default for cost (brief §0.2: adaptive is allowed but off). Haiku 5.5 accepts "disabled" at effort
 *  high or below. Turning it on: { type: "adaptive" } — and then keep the history append-only (it already is: the memory
 *  index and the date ride in each user message, never in `system`; docs/AGENT.md "Thinking"). */
export const AGENT_THINKING: BetaThinkingConfigParam = { type: "disabled" };
/** Haiku 5.5's default is medium; set explicitly (the skill: always set it on this model). */
export const AGENT_EFFORT = "medium" as const;

/** The betas the loop sends: server-side compaction (threshold) + context editing (clear_tool_uses). */
export const AGENT_BETAS = ["compact-2026-01-12", "context-management-2025-06-27"] as const;

/** Server-side compaction fires when the prompt reaches this many input tokens: under Haiku 5.5's 100 K cheap tier
 *  (a prompt over 100 000 tokens is billed at 5×) and over the API's 50 000 minimum. Measured 2026-10-13: the 81 tools +
 *  the system are ≈ 60 K tokens on their own, so this leaves ≈ 30 K of conversation before a summary. */
export const COMPACT_TRIGGER_TOKENS = 90_000;
/** Old tool results are cleared past this prompt size, keeping the newest few; each clearing must free at least
 *  CLEAR_AT_LEAST tokens (it invalidates the cached prefix, so it must be worth it — the context-editing docs). */
export const CLEAR_TRIGGER_TOKENS = 75_000;
export const CLEAR_KEEP_TOOL_USES = 6;
export const CLEAR_AT_LEAST_TOKENS = 10_000;

/** context_management for every request of a turn (brief §3 "Context"). The memory tool's results are never cleared
 *  (they are tiny and they are what the agent remembers). */
export const AGENT_CONTEXT_MANAGEMENT: BetaContextManagementConfig = {
  edits: [
    {
      type: "clear_tool_uses_20250919",
      trigger: { type: "input_tokens", value: CLEAR_TRIGGER_TOKENS },
      keep: { type: "tool_uses", value: CLEAR_KEEP_TOOL_USES },
      clear_at_least: { type: "input_tokens", value: CLEAR_AT_LEAST_TOKENS },
      exclude_tools: ["memory"],
    },
    { type: "compact_20260112", trigger: { type: "input_tokens", value: COMPACT_TRIGGER_TOKENS } },
  ],
};

/** The cached prefix (the tools + the system, ≈ 60 K tokens) lives an hour: a write costs 2× instead of 1.25×, but a
 *  chat with pauses over 5 minutes would otherwise write it again on every turn. The conversation tail keeps 5 minutes
 *  (longer TTLs must come first — the prompt-caching rules). */
export const PREFIX_CACHE = { type: "ephemeral", ttl: "1h" } as const;

/** "Compact now" (Daniel 2026-10-13: "there should be a way to compact or start a new conversation too"): one request
 *  with the threshold at the API's minimum (50 000 input tokens — the tools + the system alone are ≈ 60 K, so it always
 *  fires) and a pause after the summary: the answer is the compaction block alone (stop_reason "compaction"), saved
 *  like every block. The same compaction kind as the automatic one (threshold) — the on-demand kind (compact-2026-09-04)
 *  cannot be mixed with it on later requests. */
export const COMPACT_NOW_CONTEXT: BetaContextManagementConfig = {
  edits: [{ type: "compact_20260112", trigger: { type: "input_tokens", value: 50_000 }, pause_after_compaction: true }],
};
/** the owner's line a "Compact now" turn sends (the API needs a user turn last; the thread never shows it) */
export const COMPACT_NOW_TEXT = "Compact the conversation.";

let client: Anthropic | null = null;

/** The one client (the SDK's retries: 2 on 408 / 409 / 429 / 5xx). Throws in words when the key is missing. */
export function agentClient(): Anthropic {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("The agent is not set up on this server (no API key).");
  client ??= new Anthropic({ maxRetries: 2 });
  return client;
}
