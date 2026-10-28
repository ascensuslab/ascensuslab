"use client";

// The characters' numbers and their outputs (Hairline U5, 2026-10-12 — README §6: "196 videos", "Last used today",
// "3 characters · 227 videos"; "Made with {name}"). Reads only, the user's own rows (RLS).
//   - characterRowsFilter(id): THE match of "made with X" (the character page's as built, R15 / RB1): X as ANY
//     subject — Subject 1's column, params.characterIds containing X, or a model run's params.run.characterId — a
//     sound left out, archived / cleared rows left out. The cards' counts and the page's grid use the same match, so
//     "196 videos" on the card is the grid's 196. (MP1: the or() lives in src/lib/characterRows.ts — the Feed's older
//     pages ask it too; re-exported here.)
//   - useCharacterStats(ids): per character one head count + its newest row's time (4 at a time).
//   - useMadeWith(id): the newest 200 rows → the Feed's Job model (rowToJob); while one runs, its rows read again every
//     15 s (LG1 below).
//     MP1 (2026-10-27 — opus5-changes/2026-10-27-made-with-paging/BRIEF.md §A; Daniel: "in character history more content
//     doesnt load"): + `loadMore` — the next 200 older than the oldest row read (its RAW created_at, then its id: slides
//     share a created_at — feed/olderRows olderThanFilter; every read ordered by created_at, then id), merged by id, newest
//     first (madeWithPages.mergePage); `hasMore` until a page comes back short (the first read counts as a page); one page
//     in flight at a time; a failed page sets `error` and keeps `hasMore` (MadeWith's sentinel asks again only when it
//     re-enters the view). The 15 s live poll re-read the FIRST page only and merged it (LG1: now the in-flight rows by
//     id); the older pages stay.
//     LG1 (2026-10-28 — opus5-changes/2026-10-28-feed-lag/BRIEF.md §D; Daniel: "when videos are generating the site is very
//     slow"): the cadence rules. `live` = a row still `pending` / `processing` (madeWithPages isInflightRow — an `error` /
//     `cancelled` row no longer keeps the poll alive). The 15 s tick reads ONLY those rows by id (inflightIds, ≤ 40 — the
//     same match, `.in("id", …)`) and lays them over the rows (madeWithPages mergeById: by id, in place; `hasMore`, the
//     cursor and the pages untouched; nothing committed when nothing changed). The first page (200 rows, 2.3 MB on Anna)
//     is read on the mount and on the window's focus (≤ once per 15 s since the last first-page read) — never on the
//     tick. The counts (useCharacterStats — the heading's) are read once per list of characters, as before: never on the
//     tick.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ROW_COLUMNS, rowToJob, type GenRow, type Job } from "@/lib/jobs";
import { characterRowsFilter } from "@/lib/characterRows";
import { parallel } from "@/lib/parallel";
import { createClient } from "@/lib/supabase/client";
import { inflightIds, isInflightRow, mergeById, mergePage } from "./madeWithPages";
import { olderThanFilter } from "@/components/feed/olderRows";

export const MADE_WITH_LIMIT = 200;
/** LG1: the live tick, and the least time between two first-page reads on focus */
export const MADE_WITH_LIVE_MS = 15_000;

/** The or() filter for "X as any subject" (see the header; src/lib/characterRows.ts). */
export { characterRowsFilter };
const NOT_AUDIO = "params->run->>kind.is.null,params->run->>kind.neq.audio";

export type CharacterStats = { videos: number; last: string | null };

export function useCharacterStats(ids: readonly string[]): Record<string, CharacterStats> {
  const [stats, setStats] = useState<Record<string, CharacterStats>>({});
  const key = ids.join(",");
  useEffect(() => {
    if (!key) return;
    let on = true;
    const list = key.split(",");
    queueMicrotask(async () => {
      const supabase = createClient();
      const out: Record<string, CharacterStats> = {};
      await parallel(list, 4, async (id) => {
        const { data, count, error } = await supabase
          .from("generations")
          .select("created_at", { count: "exact" })
          .or(characterRowsFilter(id))
          .or(NOT_AUDIO)
          .is("archived_at", null)
          .is("dismissed_at", null)
          .order("created_at", { ascending: false })
          .limit(1);
        if (error || count == null) return;
        out[id] = { videos: count, last: (data?.[0] as { created_at?: string } | undefined)?.created_at ?? null };
      });
      if (on) setStats(out);
    });
    return () => {
      on = false;
    };
  }, [key]);
  return stats;
}

/** One character's rows read so far (keyed by its id: another character's never shows under this one). */
type MadeWithState = { id: string; rows: GenRow[]; hasMore: boolean; oldest: string | null; oldestId: string | null; pages: number };

export type MadeWith = {
  jobs: Job[] | null;
  error: string | null;
  /** an older page may be there (false once a page came back shorter than 200) */
  hasMore: boolean;
  /** an older page is being read */
  loadingMore: boolean;
  /** read the next older page; resolves false only when the read failed (nothing to read / one in flight → true) */
  loadMore: () => Promise<boolean>;
};

/** the character's rows (the match, no sound, nothing archived / cleared); each read orders them newest first by
 *  created_at, then id (newest) — the order the cursor pages in */
const madeWithSelect = (id: string) =>
  createClient()
    .from("generations")
    .select(ROW_COLUMNS)
    .or(characterRowsFilter(id))
    .or(NOT_AUDIO)
    .is("archived_at", null)
    .is("dismissed_at", null);

const newest = <Q extends { order: (col: string, o: { ascending: boolean }) => Q }>(q: Q): Q =>
  q.order("created_at", { ascending: false }).order("id", { ascending: false });

export function useMadeWith(id: string | null): MadeWith {
  const [state, setState] = useState<MadeWithState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  // the rows read so far: the ref is the truth (loadMore reads its cursor there, never a render behind), the state its copy
  const stateRef = useRef<MadeWithState | null>(null);
  const commit = useCallback((next: MadeWithState) => {
    stateRef.current = next;
    setState(next);
  }, []);
  const busy = useRef(false);

  // the first page (the mount, and LG1: the window's focus): merged by id — the older pages stay as they are
  const lastFirst = useRef(0);
  const load = useCallback(async () => {
    if (!id) return;
    lastFirst.current = Date.now();
    const { data, error: e } = await newest(madeWithSelect(id)).limit(MADE_WITH_LIMIT);
    const prev = stateRef.current?.id === id ? stateRef.current : null;
    if (e) {
      setError(e.message);
      if (!prev) commit({ id, rows: [], hasMore: false, oldest: null, oldestId: null, pages: 0 });
      return;
    }
    setError(null);
    const m = mergePage(prev?.rows ?? [], (data ?? []) as GenRow[], MADE_WITH_LIMIT);
    // the first page decides `hasMore` until an older page was read; after that the older pages' answer stands
    commit({ id, ...m, hasMore: prev && prev.pages > 1 ? prev.hasMore : m.hasMore, pages: Math.max(1, prev?.pages ?? 0) });
  }, [id, commit]);
  useEffect(() => {
    queueMicrotask(() => void load());
  }, [load]);
  // LG1: the first page again on the window's focus, ≤ once per MADE_WITH_LIVE_MS (see the header)
  useEffect(() => {
    const onFocus = () => {
      if (Date.now() - lastFirst.current >= MADE_WITH_LIVE_MS) void load();
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [load]);

  // LG1: the live tick — the in-flight rows by id, laid over the rows (see the header); one read at a time
  const ticking = useRef(false);
  const tick = useCallback(async () => {
    const s = stateRef.current;
    if (!id || !s || s.id !== id || ticking.current) return;
    const ids = inflightIds(s.rows);
    if (!ids.length) return;
    ticking.current = true;
    try {
      const { data, error: e } = await madeWithSelect(id).in("id", ids);
      if (e || !data?.length) return;
      const cur = stateRef.current;
      if (cur?.id !== id) return;
      const rows = mergeById(cur.rows, data as GenRow[]);
      if (rows !== cur.rows) commit({ ...cur, rows });
    } catch {
      // offline: the next tick asks again
    } finally {
      ticking.current = false;
    }
  }, [id, commit]);

  // the next older page (see the header); false only when the read failed
  const loadMore = useCallback(async (): Promise<boolean> => {
    const s = stateRef.current;
    if (!id || !s || s.id !== id || !s.hasMore || !s.oldest || busy.current) return true;
    busy.current = true;
    setLoadingMore(true);
    try {
      const { data, error: e } = await newest(madeWithSelect(id).or(olderThanFilter({ at: s.oldest, id: s.oldestId }))).limit(MADE_WITH_LIMIT);
      if (e) {
        setError(e.message);
        return false;
      }
      setError(null);
      const cur = stateRef.current;
      if (cur?.id === id) commit({ id, ...mergePage(cur.rows, (data ?? []) as GenRow[], MADE_WITH_LIMIT), pages: cur.pages + 1 });
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      busy.current = false;
      setLoadingMore(false);
    }
  }, [id, commit]);

  const rows = state?.id === id ? state.rows : null;
  const live = (rows ?? []).some(isInflightRow);
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => void tick(), MADE_WITH_LIVE_MS);
    return () => clearInterval(t);
  }, [live, tick]);
  const jobs = useMemo(() => (rows ? rows.map(rowToJob) : null), [rows]);
  return { jobs, error, hasMore: !!rows && !!state?.hasMore, loadingMore, loadMore };
}
