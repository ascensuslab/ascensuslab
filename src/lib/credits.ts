import type { SupabaseClient } from "@supabase/supabase-js";

// Credit economics (see docs/CREDITS.md). The anchor: 1 credit ≈ $0.000264 of GPU
// cost (60s worst-case generation = $0.0264 = 100 credits). All knobs live in
// app_settings — tunable from the Supabase dashboard, no deploy.
export const DEFAULT_GENERATION_COST = 100;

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

// (The SKY per-video credit cost — app_settings "credit_cost_per_video" —
// retired with the generator on 2026-09-24. Wan 3.0 videos bill the user's
// own Atlas key and cost 0 credits.)
