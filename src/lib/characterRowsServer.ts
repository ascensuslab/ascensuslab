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
import { RUN_COLS_BASE, RUN_COLS_BY, RUNS_READ_MAX, namedRunIdsOf, runColsWithOwnedParent, type FeedRunRow } from "@/lib/feedRunRows";
import { missingColumn } from "@/lib/team";
import type { Timings } from "@/lib/serverTiming";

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

/** the counts read 4 at a time */
export const STATS_LANES = 4;
/** CH4 (2026-12-14): GET /api/characters/stats' Server-Timing parts, in this order (ms; `bytes` = the body's size): the
 *  session check, the account's ids (?all=1), every count (STATS_LANES at a time), the slowest one count, the body */
export const STATS_TIMING_PARTS = ["auth", "ids", "counts", "slowest", "json", "bytes"] as const;
export type StatsTimingPart = (typeof STATS_TIMING_PARTS)[number];

/** every character's stats at once (STATS_LANES at a time) — ids already checked as the account's own by the caller or
 *  not: a foreign id simply counts 0, because every read is scoped to the account. `t` (CH4) keeps the counts' time and
 *  the slowest one count's (measure only). */
export async function readCharacterStats(admin: SupabaseClient, accountId: string, ids: readonly string[], t?: Timings<StatsTimingPart>): Promise<Record<string, CharacterStats>> {
  const out: Record<string, CharacterStats> = {};
  const t0 = performance.now();
  let slowest = 0;
  await parallel(ids, STATS_LANES, async (id) => {
    const c0 = performance.now();
    out[id] = await characterStatsOf(admin, accountId, id);
    slowest = Math.max(slowest, performance.now() - c0);
  });
  if (t) {
    t.counts = performance.now() - t0;
    t.slowest = slowest;
  }
  return out;
}

/** the account's characters' ids, newest first (the order of GET /api/characters), at most `max` */
export async function accountCharacterIds(admin: SupabaseClient, accountId: string, max = STATS_ALL_MAX): Promise<string[]> {
  const { data, error } = await admin.from("characters").select("id").eq("user_id", accountId).order("created_at", { ascending: false }).limit(max);
  if (error) throw new Error(`characters read: ${error.message}`);
  return ((data ?? []) as { id: string }[]).map((r) => r.id.toLowerCase());
}

/** The workflow runs the rows name, and the batches those runs belong to (as the browser's runs read in
 *  components/feed/useFeedRuns.ts — same columns, lib/feedRunRows), the account's own only. `{ runs, asked }`: `asked` =
 *  the ids looked up in the first round. null when a read failed: the answer then carries no runs and the page reads them
 *  itself, as before.
 *  C5 (2026-12-13): ONE round — each run comes with its batch embedded (runColsWithOwnedParent: PostgREST's many-to-one
 *  through parent_run_id), kept only when it is the account's own (as the second round's user_id filter kept it; else
 *  none, as an empty second round) and without its owner column. Measured on www: the two rounds were ~150 ms of the
 *  route's ~250 (b-results/made-with-after.md). The answer holds the same runs (the rows' runs, then each batch named
 *  for the first time, once); the store (useFeedRuns noteRuns) ends the same. A read with the embed that fails → that
 *  part again without it, and its batches in a second round, as before. */
export async function readRowRuns(admin: SupabaseClient, accountId: string, rows: readonly { params?: unknown }[]): Promise<{ runs: FeedRunRow[]; asked: string[] } | null> {
  const asked = namedRunIdsOf(rows);
  const seen = new Set(asked);
  const runs: FeedRunRow[] = [];
  const batches: FeedRunRow[] = [];
  const account = accountId.toLowerCase();
  let embed = true;
  let todo = asked;
  try {
    for (let round = 0; round < 2 && todo.length; round++) {
      const next: string[] = [];
      for (let i = 0; i < todo.length; i += RUNS_READ_MAX) {
        const part = todo.slice(i, i + RUNS_READ_MAX);
        const read = (cols: string) => admin.from("workflow_runs").select(cols).eq("user_id", accountId).in("id", part);
        let by = true;
        let withParent = embed && round === 0;
        const colsOf = () => (withParent ? runColsWithOwnedParent(by ? RUN_COLS_BY : RUN_COLS_BASE) : by ? RUN_COLS_BY : RUN_COLS_BASE);
        let { data, error } = await read(colsOf());
        if (error && missingColumn(error, "started_by")) {
          by = false;
          ({ data, error } = await read(colsOf()));
        }
        if (error && withParent) {
          embed = false; // the embed refused: this part again without it, its batches in a second round (as before)
          withParent = false;
          ({ data, error } = await read(colsOf()));
        }
        if (error) return null;
        for (const r of (data ?? []) as unknown as (FeedRunRow & { parent?: (FeedRunRow & { user_id?: unknown }) | null })[]) {
          const { parent: up, ...own } = r;
          runs.push(own);
          const parent = own.parent_run_id ? own.parent_run_id.toLowerCase() : null;
          if (!parent || seen.has(parent)) continue;
          seen.add(parent);
          if (!withParent) {
            next.push(parent);
            continue;
          }
          // the batch came with it: the account's own only, without its owner column
          if (up && typeof up.id === "string" && up.id.toLowerCase() === parent && typeof up.user_id === "string" && up.user_id.toLowerCase() === account) {
            const { user_id: _owner, ...batch } = up;
            void _owner;
            batches.push(batch);
          }
        }
      }
      todo = next;
    }
  } catch {
    return null;
  }
  return { runs: [...runs, ...batches], asked };
}
