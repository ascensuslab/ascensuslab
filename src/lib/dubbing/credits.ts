// VE4 (2026-12-12, docs/changes/2026-12-12-voice-engine-ve1.md): the agency's ElevenLabs credits, as its own Subscription
// page shows them ("130,423 / 307,080 used") — PURE (scripts/voice-engine-golden.mts). The read is server-only
// (lib/dubbing/subscription.ts → GET /api/voice/credits); this file parses ElevenLabs' answer and writes the words.
//   GET /v1/user/subscription → character_count (used this period) · character_limit · next_character_count_reset_unix
// The rate a dub costs lives in lib/dubbing/price.ts only.
import { dubCreditsText } from "@/lib/dubbing/price";

export type ElCredits = { used: number; limit: number; resetUnix: number | null };

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);

/** ElevenLabs' subscription answer → the counter (null: not an answer we can read — a refusal, a missing field). */
export function elCreditsOf(j: unknown): ElCredits | null {
  if (!j || typeof j !== "object") return null;
  const o = j as Record<string, unknown>;
  const used = num(o.character_count);
  const limit = num(o.character_limit);
  if (used === null || limit === null || limit <= 0) return null;
  const reset = num(o.next_character_count_reset_unix);
  return { used: Math.round(used), limit: Math.round(limit), resetUnix: reset && reset > 0 ? Math.round(reset) : null };
}

/** credits still to use this period (never below 0) */
export const elCreditsLeft = (c: ElCredits): number => Math.max(0, c.limit - c.used);

/** "ElevenLabs credits · 130,423 / 307,080 used" */
export const elCreditsLine = (c: ElCredits): string => `ElevenLabs credits · ${dubCreditsText(c.used)} / ${dubCreditsText(c.limit)} used`;

/** the hover: what is left and when the count starts again ("176,657 left · resets Jan 2, 2027") */
export function elCreditsTip(c: ElCredits): string {
  const left = `${dubCreditsText(elCreditsLeft(c))} left`;
  if (c.resetUnix === null) return `${left} this period (ElevenLabs › Subscription).`;
  const d = new Date(c.resetUnix * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  return `${left} · resets ${d} (ElevenLabs › Subscription).`;
}

/** a run that needs more than is left: { needs, left } (null: enough, or nothing to compare — unknown estimate or count) */
export function elShortfallOf(needs: number | null, c: ElCredits | null): { needs: number; left: number } | null {
  if (needs === null || !c || needs <= 0) return null;
  const left = elCreditsLeft(c);
  return needs > left ? { needs, left } : null;
}

/** "needs ≈ 3,938, 1,200 left" */
export const elShortfallText = (s: { needs: number; left: number }): string => `needs ≈ ${dubCreditsText(s.needs)}, ${dubCreditsText(s.left)} left`;

/** our route's answer ({ credits: { used, limit, resetUnix } | null }) → the counter (null when absent or malformed) */
export function elCreditsOfRoute(j: unknown): ElCredits | null {
  const c = j && typeof j === "object" ? (j as { credits?: unknown }).credits : null;
  if (!c || typeof c !== "object") return null;
  const o = c as Record<string, unknown>;
  return elCreditsOf({ character_count: o.used, character_limit: o.limit, next_character_count_reset_unix: o.resetUnix });
}
