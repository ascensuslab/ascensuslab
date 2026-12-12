// "Made with X" read on the SERVER (service role, scoped by the account's user_id) — the counts on the Characters cards
// and the character page's grid. Why not the browser: under row security Postgres may not run the or()'s JSON tests
// before the policy (they are not leakproof), so every browser read walked ALL the account's rows and opened each
// one's params (≈ 180–200 ms per count, ≈ 1.2–1.4 s per grid page on production, 12-07). Without row security the
// three tests use their three indexes (generations_character_idx, _character_ids_gin, _run_character_idx): ≈ 30 ms.
// The match is characterRowsFilter (src/lib/characterRows.ts — the browser's older Feed pages ask it too).
// SP-W5 2 (2026-12-12): the page's runs come with its rows (readRowRuns: the browser asked for them in two more trips,
// one after the other, once the rows were in), and every character's count can be asked before the page knows its
// characters (accountCharacterIds: GET /api/characters/stats?all=1).

import type { SupabaseClient } from "@supabase/supabase-js";
import { MADE_WITH_PAGE, NOT_AUDIO, characterRowsFilter } from "@/lib/characterRows";
import { ROW_COLUMNS } from "@/lib/jobs";
import { parallel } from "@/lib/parallel";
import { RUN_COLS_BASE, RUN_COLS_BY, RUNS_READ_MAX, namedRunIdsOf, type FeedRunRow } from "@/lib/feedRunRows";
import { missingColumn } from "@/lib/team";

export type CharacterStats = { videos: number | null; last: string | null };

/** the most characters one stats request counts */
export const STATS_MAX_IDS = 60;
export { MADE_WITH_PAGE };
/** the most rows one in-flight re-read asks for by id */
export const MADE_WITH_MAX_IDS = 40;
/** the most characters one ?all=1 stats request counts (more → the page asks the rest by id) */
export const STATS_ALL_MAX = 200;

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

/** the account's characters' ids, newest first (the order of GET /api/characters), at most `max` */
export async function accountCharacterIds(admin: SupabaseClient, accountId: string, max = STATS_ALL_MAX): Promise<string[]> {
  const { data, error } = await admin.from("characters").select("id").eq("user_id", accountId).order("created_at", { ascending: false }).limit(max);
  if (error) throw new Error(`characters read: ${error.message}`);
  return ((data ?? []) as { id: string }[]).map((r) => r.id.toLowerCase());
}

/** The workflow runs the rows name, and the batches those runs belong to (two rounds, as the browser's runs read in
 *  components/feed/useFeedRuns.ts — same columns, lib/feedRunRows), the account's own only. `{ runs, asked }`: `asked` =
 *  the ids looked up in the first round. null when a read failed: the answer then carries no runs and the page reads them
 *  itself, as before. */
export async function readRowRuns(admin: SupabaseClient, accountId: string, rows: readonly { params?: unknown }[]): Promise<{ runs: FeedRunRow[]; asked: string[] } | null> {
  const asked = namedRunIdsOf(rows);
  const seen = new Set(asked);
  const runs: FeedRunRow[] = [];
  let todo = asked;
  try {
    for (let round = 0; round < 2 && todo.length; round++) {
      const next: string[] = [];
      for (let i = 0; i < todo.length; i += RUNS_READ_MAX) {
        const part = todo.slice(i, i + RUNS_READ_MAX);
        const read = (cols: string) => admin.from("workflow_runs").select(cols).eq("user_id", accountId).in("id", part);
        let { data, error } = await read(RUN_COLS_BY);
        if (error && missingColumn(error, "started_by")) ({ data, error } = await read(RUN_COLS_BASE));
        if (error) return null;
        for (const r of (data ?? []) as unknown as FeedRunRow[]) {
          runs.push(r);
          const parent = r.parent_run_id ? r.parent_run_id.toLowerCase() : null;
          if (parent && !seen.has(parent)) {
            seen.add(parent);
            next.push(parent);
          }
        }
      }
      todo = next;
    }
  } catch {
    return null;
  }
  return { runs, asked };
}
