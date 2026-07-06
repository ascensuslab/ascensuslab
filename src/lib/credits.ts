import type { SupabaseClient } from "@supabase/supabase-js";

export const DEFAULT_GENERATION_COST = 1;

// Per-generation credit cost, tunable from the Supabase dashboard
// (app_settings.credit_cost_per_generation) — no deploy needed. POC: one flat
// number; per-model/backend pricing can come later.
export async function getGenerationCost(db: SupabaseClient): Promise<number> {
  const { data } = await db
    .from("app_settings")
    .select("value")
    .eq("key", "credit_cost_per_generation")
    .maybeSingle();
  const n = Number(data?.value);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : DEFAULT_GENERATION_COST;
}
