// The in-app agent's model, pinned in ONE place (Hairline A3, D5: Haiku 5.5 — Daniel, 2026-10-13 "anthropic api haiku 5.5
// needs to work"). No imports: the browser reads the name (model disclosure), the server the id (src/lib/agent/provider.ts).
// docs/AGENT.md "How to change the model": change both lines here and the price table in cost.ts.
export const AGENT_MODEL = "claude-haiku-5-5";
/** What the UI names the model (every step names its model; the host is never named). */
export const AGENT_MODEL_NAME = "Claude Haiku 5.5";
