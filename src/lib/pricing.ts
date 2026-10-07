// Billing display layer (Daniel, 2026-08-03): the app is currently an
// internal tool, so user-facing costs are REAL DOLLARS computed from actual
// usage — RunPod GPU time at list price ($0.00044 per second of GENERATION
// time, not waiting) and a flat estimate for a Gemini analysis call. The credits
// machinery (deduct/refund RPCs, packs, NOWPayments) keeps running untouched
// underneath as the accounting unit; when this ships to paying clients, set
// NEXT_PUBLIC_BILLING_MODE=credits and every credit display returns.

import type { WanResolution } from "@/lib/wan/types";

export type BillingMode = "usd" | "credits";

export const BILLING_MODE: BillingMode =
  process.env.NEXT_PUBLIC_BILLING_MODE === "credits" ? "credits" : "usd";

const USD_PER_GPU_SECOND = 0.00044;

// Fallbacks for rows that predate gpuSeconds capture (webhook stashes the
// handler's `seconds` into params.gpuSeconds going forward).
export const DEFAULT_IMAGE_GPU_SEC = 10;
export const DEFAULT_VIDEO_GPU_SEC = 300;
// The analysis (Gemini via OpenRouter, per-token billing): the flat estimate the Costs › Rates
// card shows; a settled row carries the real figure in params.analysisUsd. It was
// EST_DESCRIBE_USD, shared with the Describe page's flat per-describe estimate, until that page
// was removed (Daniel, 2026-10-06); same value.
export const EST_ENHANCE_USD = 0.01;

export function gpuUsd(seconds: number): number {
  return seconds * USD_PER_GPU_SECOND;
}

export function estImageUsd(avgGpuSec?: number | null): number {
  const s = avgGpuSec != null && Number.isFinite(avgGpuSec) && avgGpuSec > 0
    ? avgGpuSec
    : DEFAULT_IMAGE_GPU_SEC;
  return gpuUsd(s);
}

export function estVideoUsd(): number {
  return gpuUsd(DEFAULT_VIDEO_GPU_SEC);
}

// (Carousel slides — Atlas Nano Banana, a flat $0.06/slide on the user's own key — went with the
// image pipeline on 2026-09-26.) Carousels came back 2026-10-04 (docs/CAROUSELS.md): Nano Banana 2
// edit, 1K, $0.028 per slide on the user's own Atlas key (params.atlasUsd, BYOK — never credits),
// + the reading (one Gemini call per photo ≈ $0.004, app spend, params.analysisUsd on slide 1).
// The constants live in src/lib/carousel/types.ts (client-safe); re-exported here.
export { CAROUSEL_USD_PER_SLIDE, CAROUSEL_READ_USD } from "@/lib/carousel/types";

// Wan 3.0 (Atlas Cloud, BYOK): priced per second of output by resolution, billed on the user's own
// Atlas key. Never enters credits or totalUsd; shown as its own line, like carousel slides.
// Atlas unit price 2026-09-25, per second of output, 10% under Atlas's list price.
export const WAN_USD_PER_SECOND: Record<WanResolution, number> = {
  "480p": 0.0612,
  "720p": 0.126,
  "1080p": 0.252,
};
export function estWanUsd(seconds: number, resolution: WanResolution): number {
  return Math.max(0, seconds) * WAN_USD_PER_SECOND[resolution];
}

// Swap (Qwen 2.1 BFS on RunPod serverless, docs/SWAP_QWEN21.md): APP spend — RunPod bills the
// app's own account per GPU second, so the settled row's params.gpuSeconds is the exact figure;
// these are the per-image estimates for the cost line before a run. Measured 2026-09-29 on the
// RTX 5090 pool, warm, batch 1 (qwen21-bfs-worker README "Results v2": 40 steps ≈ 100 s → $0.043,
// 80 steps ≈ 150 s → $0.064); 60 interpolated. Batch 2+ buys no per-image saving (sampling is
// compute-bound), so a batch costs batch × this. A cold worker adds ≈ $0.013 of weight loading.
export const SWAP_USD_PER_IMAGE: Record<40 | 60 | 80, number> = { 40: 0.043, 60: 0.054, 80: 0.064 };
const SWAP_PRICE_POINTS = ([40, 60, 80] as const).map((s) => [s, SWAP_USD_PER_IMAGE[s]] as const);
/** the step range the estimates cover — the Image tab's slider (20–80 in steps of 5) */
export const SWAP_EST_STEPS = { min: 20, max: 80 } as const;
const clampSwapSteps = (steps: number) => Math.min(SWAP_EST_STEPS.max, Math.max(SWAP_EST_STEPS.min, steps));
/** The estimate for one swap: per image at `steps` — clamped to 20–80, linear between the measured
 *  points (20–40 on the 40–60 slope: $0.032 at 20) — times the batch. */
export function estSwapUsd(steps: number, batch: number): number {
  if (!Number.isFinite(steps) || !Number.isFinite(batch) || batch <= 0) return 0;
  const s = clampSwapSteps(steps);
  const pts = SWAP_PRICE_POINTS;
  const seg = s <= pts[1][0] ? 0 : 1; // the segment s falls in (20–40 extends the first)
  const [s0, u0] = pts[seg];
  const [s1, u1] = pts[seg + 1];
  const perImage = Math.max(0, u0 + ((s - s0) * (u1 - u0)) / (s1 - s0));
  return perImage * batch;
}
/** The time one swap takes on a WARM worker, in seconds: 10 s + 1.25 s a step per image (80 steps
 *  ≈ 110 s — the design's assumption, IMAGE.md "Open"), times the batch (sampling is
 *  compute-bound: ×2 ≈ 3:40). Steps clamped like estSwapUsd. A cold worker adds its weight
 *  loading on top; the one-click path adds Gemini's ≈ 20 s before it. */
export function estSwapSeconds(steps: number, batch: number): number {
  if (!Number.isFinite(steps) || !Number.isFinite(batch) || batch <= 0) return 0;
  return (SWAP_SECONDS.base + SWAP_SECONDS.perStep * clampSwapSteps(steps)) * batch;
}
/** estSwapSeconds' terms, per image: the fixed part (encode, LUT, decode, grade, save) and a step */
export const SWAP_SECONDS = { base: 10, perStep: 1.25 } as const;

// Upscale (BytePlus's video upscaler on Atlas Cloud, BYOK like Wan — docs/UPSCALE.md, 2026-09-30):
// $0.003 per second of OUTPUT video (Atlas model page, 2026-09-30), whatever the resolution; the
// output is as long as the source (60 fps is frame interpolation, not a longer clip), so the
// estimate is the source's seconds × the rate. Billed on the user's own key, like Wan.
export const UPSCALE_USD_PER_SECOND = 0.003;
/** the two resolutions the Studio offers (Daniel, 2026-09-30: "BytePlus with 720p and 1080p, 60 fps") */
export const UPSCALE_RESOLUTIONS = ["720p", "1080p"] as const;
export type UpscaleResolution = (typeof UPSCALE_RESOLUTIONS)[number];
export const isUpscaleResolution = (v: unknown): v is UpscaleResolution =>
  typeof v === "string" && (UPSCALE_RESOLUTIONS as readonly string[]).includes(v);
/** The estimate for one upscale: seconds × $0.003 — resolution-independent today (the parameter
 *  stays for when Atlas prices them apart). A bad length → 0. */
export function estUpscaleUsd(seconds: number, resolution: UpscaleResolution): number {
  void resolution;
  return Number.isFinite(seconds) ? Math.max(0, seconds) * UPSCALE_USD_PER_SECOND : 0;
}

/** flat tariff prices (carousel, Wan): whole cents, never fmtUsd's sub-cent tail */
export function fmtUsdFlat(n: number): string {
  return Number.isFinite(n) ? `$${n.toFixed(2)}` : "$—";
}

/** sub-cent aware: $0.0041 · $0.084 · $1.12 · $24.60 */
export function fmtUsd(n: number): string {
  if (!Number.isFinite(n)) return "$—";
  const abs = Math.abs(n);
  if (abs === 0) return "$0";
  if (abs < 0.01) return `$${n.toFixed(4)}`;
  if (abs < 1) return `$${n.toFixed(3)}`;
  if (abs < 100) return `$${n.toFixed(2)}`;
  return `$${Math.round(n).toLocaleString()}`;
}

/** a tiny app cost (an LLM call, FR 2026-10-07 — Daniel: a free step is never shown, a step that costs shows its REAL
 *  figure): fmtUsd, except below a cent it keeps as many decimals as the first significant digit needs (at least 4) —
 *  $0.0002 · $0.00003 · $0.0096 · $0.084; never "$0.0000" for a call that cost something */
export function fmtUsdTiny(n: number): string {
  if (!Number.isFinite(n)) return "$—";
  const abs = Math.abs(n);
  if (abs === 0 || abs >= 0.01) return fmtUsd(n);
  return `$${n.toFixed(Math.min(8, Math.max(4, -Math.floor(Math.log10(abs)))))}`;
}

/** read a generation row's exact gpu seconds if the webhook captured them */
export function rowGpuSeconds(params: unknown): number | null {
  const v = Number((params as { gpuSeconds?: unknown } | null)?.gpuSeconds);
  return Number.isFinite(v) && v > 0 ? v : null;
}
