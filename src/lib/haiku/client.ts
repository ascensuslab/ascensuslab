// The Anthropic API client for the app's own Haiku calls (the outfit pick, the wardrobe describe). SERVER ONLY: the key
// is ANTHROPIC_API_KEY (Vercel production + preview, .env.local) — read by the SDK, never logged, never passed to the
// browser. Moved here from src/lib/agent/provider.ts when the in-app agent was retired (R1, 2026-10-15).
import Anthropic from "@anthropic-ai/sdk";

export { HAIKU_MODEL, HAIKU_MODEL_NAME } from "@/lib/haiku/model";

let client: Anthropic | null = null;

/** The one client (the SDK's retries: 2 on 408 / 409 / 429 / 5xx). Throws in words when the key is missing. */
export function haikuClient(): Anthropic {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("Claude is not set up on this server (no API key).");
  client ??= new Anthropic({ maxRetries: 2 });
  return client;
}
