// "Made with X" read on the SERVER (service role, scoped by the account's user_id) — the counts on the Characters cards
// and the character page's grid. Why not the browser: under row security Postgres may not run the or()'s JSON tests
// before the policy (they are not leakproof), so every browser read walked ALL the account's rows and opened each
// one's params (≈ 180–200 ms per count, ≈ 1.2–1.4 s per grid page on production, 12-07). Without row security the
// three tests use their three indexes (generations_character_idx, _character_ids_gin, _run_character_idx): ≈ 30 ms.
// The match is characterRowsFilter (src/lib/characterRows.ts — the browser's older Feed pages ask it too).

import type { SupabaseClient } from "@supabase/supabase-js";
import { NOT_AUDIO, characterRowsFilter } from "@/lib/characterRows";
import { ROW_COLUMNS } from "@/lib/jobs";
import { parallel } from "@/lib/parallel";

export type CharacterStats = { videos: number | null; last: string | null };

/** the most characters one stats request counts */
export const STATS_MAX_IDS = 60;
/** one "made with" page */
export const MADE_WITH_PAGE = 200;
/** the most rows one in-flight re-read asks for by id */
export const MADE_WITH_MAX_IDS = 40;

/** the account's rows made with `id` (no sound, nothing archived / cleared) — `cols` selected */
export const madeWithRows = (admin: SupabaseClient, accountId: string, id: string, cols: string = ROW_COLUMNS, count?: "exact") =>
  admin
    .from("generations")
    .select(cols, count ? { count } : undefined)
    .eq("user_id", accountId)
    .or(characterRowsFilter(id))
    .or(NOT_AUDIO)
    .is("archived_at", null)
    .is("dismissed_at", null);

/** one character's head count + its newest row's time; a failed read = nulls (the card shows no number) */
export async function characterStatsOf(admin: SupabaseClient, accountId: string, id: string): Promise<CharacterStats> {
  try {
    const { data, count, error } = await madeWithRows(admin, accountId, id, "created_at", "exact")
      .order("created_at", { ascending: false })
      .limit(1);
    if (error) return { videos: null, last: null };
    return { videos: count ?? null, last: (data?.[0] as { created_at?: string } | undefined)?.created_at ?? null };
  } catch {
    return { videos: null, last: null };
  }
}

/** every character's stats at once (4 at a time) — ids already checked as the account's own by the caller or not:
 *  a foreign id simply counts 0, because every read is scoped to the account */
export async function readCharacterStats(admin: SupabaseClient, accountId: string, ids: readonly string[]): Promise<Record<string, CharacterStats>> {
  const out: Record<string, CharacterStats> = {};
  await parallel(ids, 4, async (id) => {
    out[id] = await characterStatsOf(admin, accountId, id);
  });
  return out;
}
