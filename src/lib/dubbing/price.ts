// DB2 (2026-12-12, docs/changes/2026-12-12-dubbing.md): what a dub costs — PURE (scripts/dubbing-golden.mts).
// THE one place the Dubbing v2 rate lives.
//   • DUB_V2_CREDITS_PER_SEC = 225 ElevenLabs credits per second of source dubbed. Measured on Adam's account on
//     2026-12-12: a 17.53 s video dubbed on elevenlabs.io with "Dubbing v2 (Alpha)" used 3,937 credits (13,500 a minute).
//     Lab's own first v2 dub through the API (a 10.0 s clip, 2026-12-12) used 2,017 credits (201.7 a second, ElevenLabs
//     › usage by product "Dubbing"): 225 is kept as the rate, so the estimate errs high (≈ +10 % on that clip).
//   • DUB_CREDIT_USD = the value of one credit on the agency's plan: Creator, 121,000 credits a month for $22
//     (ElevenLabs › Subscription, read 2026-12-12) → ≈ $0.000182 a credit, ≈ $2.45 a minute of dub.
// The API returns no "credits used" for a dub (GET /v1/dubbing/project/{id} has no such field, OpenAPI read 2026-12-12),
// so a finished dub shows the estimate from its measured length, marked as an estimate.

export const DUB_V2_CREDITS_PER_SEC = 225;
export const DUB_CREDIT_USD = 22 / 121_000;
/** ELS1 (2026-12-22): Eleven Lipsync's rate — 18,150 credits a minute of video (elevenlabs.io's own figure) = 302.5 a
 *  second, ≈ $0.055 at the plan's credit value (the API's list price up to 1080p: $3.30 a minute) */
export const EL_LIPSYNC_CREDITS_PER_SEC = 18_150 / 60;

/** The seconds dubbed: the part From / To of a video `durationSec` long (null bounds = its start / its end). Null when
 *  it can't be known yet (no duration and no closed part) or the part is empty. */
export function dubPartSeconds(durationSec: number | null | undefined, start: number | null | undefined, end: number | null | undefined): number | null {
  const d = typeof durationSec === "number" && Number.isFinite(durationSec) && durationSec > 0 ? durationSec : null;
  const s = typeof start === "number" && Number.isFinite(start) && start > 0 ? start : 0;
  let e = typeof end === "number" && Number.isFinite(end) && end > 0 ? end : null;
  if (d !== null && (e === null || e > d)) e = d;
  if (e === null) return null;
  const len = e - s;
  return len > 0 ? len : null;
}

/** Credits for `sec` seconds of Dubbing v2 (rounded to the credit, as ElevenLabs bills: 17.53 s → 3,937 measured). */
export const dubCredits = (sec: number): number => Math.max(0, Math.round(sec * DUB_V2_CREDITS_PER_SEC));
/** Those credits in dollars, at the plan's credit value. */
export const dubUsd = (credits: number): number => credits * DUB_CREDIT_USD;

/** "$0.41" · "$2.45" · "$0.004" (cents from a dime up, a tenth of a cent below — the Studio's `usd` form). */
export function dubMoney(v: number): string {
  if (v >= 0.1) return `$${v.toFixed(2)}`;
  if (v > 0 && v < 0.01) return `$${v.toFixed(4).replace(/0+$/, "")}`;
  return `$${v.toFixed(3).replace(/0$/, "")}`;
}
/** "2,250" */
export const dubCreditsText = (n: number): string => Math.round(n).toLocaleString("en-US");

export type DubPrice = { credits: number; usd: number };
export const dubPriceOf = (sec: number): DubPrice => {
  const credits = dubCredits(sec);
  return { credits, usd: dubUsd(credits) };
};

/** The price line: "≈ 2,250 credits · $0.41" (estimate) or "2,250 credits · $0.41" (measured). */
export function dubPriceText(p: DubPrice, estimated: boolean): string {
  return `${estimated ? "≈ " : ""}${dubCreditsText(p.credits)} credits · ${dubMoney(p.usd)}`;
}
