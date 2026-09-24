// Billing display layer (Daniel, 2026-08-03): the app is currently an
// internal tool, so user-facing costs are REAL DOLLARS computed from actual
// usage — RunPod GPU time at list price ($0.00044 per second of GENERATION
// time, not waiting) and a flat per-describe estimate for the caption model. The credits
// machinery (deduct/refund RPCs, packs, NOWPayments) keeps running untouched
// underneath as the accounting unit; when this ships to paying clients, set
// NEXT_PUBLIC_BILLING_MODE=credits and every credit display returns.

import type { WanResolution } from "@/lib/wan/types";

export type BillingMode = "usd" | "credits";

export const BILLING_MODE: BillingMode =
  process.env.NEXT_PUBLIC_BILLING_MODE === "credits" ? "credits" : "usd";

export const USD_PER_GPU_SECOND = 0.00044;

// Fallbacks for rows that predate gpuSeconds capture (webhook stashes the
// handler's `seconds` into params.gpuSeconds going forward).
export const DEFAULT_IMAGE_GPU_SEC = 10;
export const DEFAULT_VIDEO_GPU_SEC = 300;
// Describe/caption (Gemini via OpenRouter): per-token billing; flat estimate until per-row usage
// is persisted (needs one SQL column — deferred).
export const EST_DESCRIBE_USD = 0.01;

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

// Carousel slides run on Atlas Cloud (Nano Banana 2k edits + one Luna vision
// read per set), not RunPod — no gpuSeconds exist. Flat tariff: $0.06/slide,
// confirmed by Daniel from the Atlas console (2026-08-09).
export const CAROUSEL_SLIDE_USD = 0.06;
export function estCarouselUsd(slides: number): number {
  return slides * CAROUSEL_SLIDE_USD;
}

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

/** read a generation row's exact gpu seconds if the webhook captured them */
export function rowGpuSeconds(params: unknown): number | null {
  const v = Number((params as { gpuSeconds?: unknown } | null)?.gpuSeconds);
  return Number.isFinite(v) && v > 0 ? v : null;
}
