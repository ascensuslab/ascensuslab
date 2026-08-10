import type { SupabaseClient } from "@supabase/supabase-js";

// Credit economics (see CREDITS.md). The anchor: 1 credit ≈ $0.000264 of GPU
// cost (60s worst-case generation = $0.0264 = 100 credits). All knobs live in
// app_settings — tunable from the Supabase dashboard, no deploy.
export const DEFAULT_GENERATION_COST = 100;
export const DEFAULT_CREDIT_VALUE_USD = 0.000264;

async function getSettingNumber(
  db: SupabaseClient,
  key: string,
  fallback: number,
): Promise<number> {
  const { data } = await db
    .from("app_settings")
    .select("value")
    .eq("key", key)
    .maybeSingle();
  const n = Number(data?.value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

// Per-generation credit cost (flat POC number; per-model pricing can come later).
export async function getGenerationCost(db: SupabaseClient): Promise<number> {
  return Math.round(
    await getSettingNumber(db, "credit_cost_per_generation", DEFAULT_GENERATION_COST),
  );
}

// Per-video cost (SKY character transfer). GPU is ~$0.33–0.90/run (6–70 min on
// a 5090) — an order of magnitude above an image. Tunable from the dashboard
// via app_settings key "credit_cost_per_video"; no row needed for the default.
export const DEFAULT_VIDEO_COST = 1000;
export async function getVideoCost(db: SupabaseClient): Promise<number> {
  return Math.round(await getSettingNumber(db, "credit_cost_per_video", DEFAULT_VIDEO_COST));
}

export async function getCreditValueUsd(db: SupabaseClient): Promise<number> {
  return getSettingNumber(db, "credit_value_usd", DEFAULT_CREDIT_VALUE_USD);
}

// Carousel v2 (Luna + Nano Banana on Atlas Cloud): flat per-slide cost, the
// one Luna read per set amortized into it. Retry/re-roll charges one slide.
// Dashboard key, no deploy needed to tune.
export const DEFAULT_CAROUSEL_SLIDE_COST = 30;
export async function getCarouselSlideCost(db: SupabaseClient): Promise<number> {
  return Math.round(
    await getSettingNumber(db, "credit_cost_per_carousel_slide", DEFAULT_CAROUSEL_SLIDE_COST),
  );
}

// Social imports: soft monthly per-user post cap (Apify spend + egress guard,
// no credit charge while payments are frozen). Dashboard key, no deploy.
export const DEFAULT_IMPORT_MONTHLY_POST_CAP = 10000;
export async function getImportMonthlyPostCap(db: SupabaseClient): Promise<number> {
  return Math.round(
    await getSettingNumber(db, "import_monthly_post_cap", DEFAULT_IMPORT_MONTHLY_POST_CAP),
  );
}
