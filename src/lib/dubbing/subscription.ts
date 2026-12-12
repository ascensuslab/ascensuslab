// VE4 (2026-12-12, docs/changes/2026-12-12-voice-engine-ve1.md): the agency's ElevenLabs credits — SERVER ONLY.
// GET /v1/user/subscription with ELEVENLABS_API_KEY (free, a read), parsed by lib/dubbing/credits.ts. Kept 60 s in this
// instance's memory (every bar that opens reads it); `fresh` skips the cache (the bar after a run). Any failure — no key,
// a refusal, a timeout, an answer we can't read — is null: the counter shows nothing and nothing is blocked.
import { elCreditsOf, type ElCredits } from "@/lib/dubbing/credits";

export const EL_CREDITS_TTL_MS = 60_000;
const READ_TIMEOUT_MS = 8_000;

let cached: { at: number; value: ElCredits } | null = null;

export async function readElCredits(o: { fresh?: boolean; env?: Record<string, string | undefined>; fetch?: typeof fetch; now?: () => number } = {}): Promise<ElCredits | null> {
  const env = o.env ?? process.env;
  const now = (o.now ?? Date.now)();
  if (!o.fresh && cached && now - cached.at < EL_CREDITS_TTL_MS) return cached.value;
  const key = (env.ELEVENLABS_API_KEY ?? "").trim();
  if (!key) return null;
  const base = (env.ELEVENLABS_BASE_URL ?? "https://api.elevenlabs.io").replace(/\/+$/, "");
  try {
    const res = await (o.fetch ?? fetch)(`${base}/v1/user/subscription`, { headers: { "xi-api-key": key }, cache: "no-store", signal: AbortSignal.timeout(READ_TIMEOUT_MS) });
    if (!res.ok) return null;
    const value = elCreditsOf(await res.json());
    if (value) cached = { at: now, value };
    return value;
  } catch {
    return null;
  }
}

/** the golden's: forget the cached count */
export const forgetElCredits = (): void => {
  cached = null;
};
