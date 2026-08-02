import type { SupabaseClient } from "@supabase/supabase-js";

// Credit economics (see CREDITS.md). The anchor: 1 credit ≈ $0.000264 of GPU
// cost (60s worst-case generation = $0.0264 = 100 credits). All knobs live in
// app_settings — tunable from the Supabase dashboard, no deploy.
export const DEFAULT_GENERATION_COST = 100;
export const DEFAULT_CREDIT_VALUE_USD = 0.000264;
export const DEFAULT_DESCRIBE_MARGIN = 2;

// Token estimate for one describe call: a ≤1MP image plus a one-paragraph
// answer. Used for pricing, not billing-after-the-fact.
export const DESCRIBE_TOKENS_IN = 1500;
export const DESCRIBE_TOKENS_OUT = 400;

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

export async function getDescribeMargin(db: SupabaseClient): Promise<number> {
  return getSettingNumber(db, "describe_margin", DEFAULT_DESCRIBE_MARGIN);
}

// Credits for one describe call on a model priced $priceIn/$priceOut per Mt:
// estimated dollar cost × margin, converted to credits, floor 1.
export function describeCredits(
  priceIn: number,
  priceOut: number,
  creditValueUsd: number,
  margin: number,
): number {
  const usd =
    (priceIn * DESCRIBE_TOKENS_IN + priceOut * DESCRIBE_TOKENS_OUT) / 1e6;
  return Math.max(1, Math.ceil((usd * margin) / creditValueUsd));
}
