// The reel's money, pure (RL1c → RP1, 2026-11-30). `upTo` counts an estimate only up to the step a run stops after (the
// launcher's and the Reels page's "up to the cut-out"); `reelPricesOf` reads the three figures the Reels page shows
// from the reel workflow's estimate: a reel up to its cut-out, a change of outfit (one Seedream swap + one cut-out),
// and Wan 3.0 Prime per second at 480p and 720p (the estimate prices the video at the longest clip, REEL_MAX_SECONDS).

/** the estimate counted only up to `stopAfter` (the steps after it never run before the run is continued). Pure. */
export function upTo<E extends { usd: number; llmUsd: number; paidUsd: number; steps: { key: string; usd: number; kind: string }[]; text: string }>(est: E, order: string[], stopAfter: string | null): E {
  if (!stopAfter) return est;
  const cut = order.indexOf(stopAfter);
  if (cut < 0) return est;
  const keep = new Set(order.slice(0, cut + 1));
  const steps = est.steps.filter((s) => keep.has(s.key));
  const r6 = (n: number) => Math.round(n * 1e6) / 1e6;
  const usd = r6(steps.reduce((a, s) => a + s.usd, 0));
  const llmUsd = r6(steps.filter((s) => s.kind === "llm").reduce((a, s) => a + s.usd, 0));
  return { ...est, steps, usd, llmUsd, paidUsd: r6(usd - llmUsd), text: `up to $${usd.toFixed(2)} (until ${stopAfter})` };
}

export type ReelResolution = "480p" | "720p";
export const REEL_RESOLUTIONS: readonly ReelResolution[] = ["480p", "720p"];

/** what the Reels page prices with (USD) */
export type ReelPrices = {
  /** one reel, from the trim to the cut-out (three Neon calls, the depth map, one swap, the cut-out) */
  cutout: number;
  /** a change of outfit: one Seedream swap + one cut-out */
  outfit: number;
  /** Wan 3.0 Prime, per second of the clip */
  perSecond: Record<ReelResolution, number>;
};

type StepEst = { key: string; usd: number };
const r6 = (n: number) => Math.round(n * 1e6) / 1e6;

/** the page's figures from two estimates of the reel workflow (one per resolution, one take). The judge is left out: with
 *  one take the recipe never calls it (the estimate counts every step it might run). Pure. */
export function reelPricesOf(order: string[], byRes: Record<ReelResolution, { steps: StepEst[] }>, maxSeconds: number): ReelPrices {
  const cut = order.indexOf("cutout");
  const before = new Set(order.slice(0, cut + 1).filter((k) => k !== "judge"));
  const usdOf = (steps: StepEst[], keys: (k: string) => boolean) => r6(steps.filter((s) => keys(s.key)).reduce((a, s) => a + s.usd, 0));
  const s480 = byRes["480p"].steps;
  const perSecond = (steps: StepEst[]) => r6(usdOf(steps, (k) => k === "video") / Math.max(1, maxSeconds));
  return {
    cutout: usdOf(s480, (k) => before.has(k)),
    outfit: usdOf(s480, (k) => k === "swaps" || k === "cutout"),
    perSecond: { "480p": perSecond(s480), "720p": perSecond(byRes["720p"].steps) },
  };
}

/** a price in words: "17¢" under a dollar, "$1.24" from one */
export function moneyWords(usd: number): string {
  if (!Number.isFinite(usd) || usd <= 0) return "$0";
  if (usd < 1) return `${Math.max(1, Math.round(usd * 100))}¢`;
  return `$${usd.toFixed(2)}`;
}
