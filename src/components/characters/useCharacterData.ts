"use client";

// The characters' numbers and their outputs ("196 videos", "Last used today", "Made with {name}"). Reads only, the
// account's own rows, through two server routes (src/lib/characterRowsServer.ts says why: under row security the browser's
// read could not use the match's indexes — ≈ 200 ms per count and ≈ 1.4 s per page on production, 12-07; ≈ 30 ms there).
//   - characterRowsFilter(id): THE match of "made with X": X as ANY subject — Subject 1's column, params.characterIds
//     containing X, or a model run's params.run.characterId — a sound left out, archived / cleared rows left out. The
//     cards' counts and the page's grid use the same match, so "196 videos" on the card is the grid's 196. (The or()
//     lives in src/lib/characterRows.ts — the Feed's older pages ask it too; re-exported here.)
//   - useCharacterStats(ids): every character's head count + its newest row's time in ONE request
//     (GET /api/characters/stats, 60 ids a request). Read once per list of characters, never on the live tick.
//     SP-W5 2 (2026-12-12): `{ early: true }` (the character page) asks for the account's whole list on arrival
//     (?all=1), before the page has its characters; a list that answer covers is not read again.
//     CH4 (2026-12-14): the Characters list asks it the same way (beside its list read, not after it), and that `?all=1`
//     read first takes the document's own (lib/early/charactersEarly.ts takeStatsEarly: a document load of /characters
//     starts it with the list) — only a clean answer; anything else → the GET here, as before.
//   - useMadeWith(id): the newest 150 rows (GET /api/characters/made-with) → the Feed's Job model (rowToJob). `loadMore`
//     reads the next 150 older than the oldest row read (its RAW created_at, then its id: slides share a created_at —
//     feed/olderRows; every read ordered by created_at, then id), merged by id, newest first (madeWithPages.mergePage);
//     `hasMore` until a page comes back short (the first read counts as a page); one page in flight at a time; a failed
//     page sets `error` and keeps `hasMore` (MadeWith's sentinel asks again only when it re-enters the view).
//     The cadence: `live` = a row still `pending` / `processing` (madeWithPages isInflightRow). The 15 s tick reads ONLY
//     those rows by id (inflightIds, ≤ 40 — the same match, `&ids=`) and lays them over the rows (madeWithPages
//     mergeById: in place; `hasMore`, the cursor and the pages untouched; nothing committed when nothing changed). The
//     first page (150 rows, ≤ ≈ 2.3 MB) is read on the mount and on the window's focus (≤ once per 15 s since the last
//     first-page read) — never on the tick, because it is heavy.
//     SP-W5 2 (2026-12-12): a page's answer carries its rows' runs (the route reads them on the server); they go into the
//     Feed's runs store (useFeedRuns noteRuns) before the rows are shown, so Made with reads none from the browser. The
//     character page reads its first page on arrival, not once its list of characters is in (the route answers only
//     the account's rows: a character that is not the account's has none).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { rowToJob, type GenRow, type Job } from "@/lib/jobs";
import { MADE_WITH_PAGE, characterRowsFilter } from "@/lib/characterRows";
import { inflightIds, isInflightRow, mergeById, mergePage } from "./madeWithPages";
import { noteRuns } from "@/components/feed/useFeedRuns";
import type { FeedRunRow } from "@/lib/feedRunRows";
import { dropCharacterEarly, isMadeWithAnswer, madeWithUrl, takeMadeWithEarly } from "@/lib/early/characterEarly";
import { STATS_ALL_PATH, isStatsAllAnswer, takeStatsEarly } from "@/lib/early/charactersEarly";

/** one page (the route's own number — src/lib/characterRows.ts) */
export const MADE_WITH_LIMIT = MADE_WITH_PAGE;
/** the live tick, and the least time between two first-page reads on focus */
export const MADE_WITH_LIVE_MS = 15_000;

/** The or() filter for "X as any subject" (see the header; src/lib/characterRows.ts). */
export { characterRowsFilter };
/** ids per stats request (the route's STATS_MAX_IDS) */
const STATS_CHUNK = 60;

export type CharacterStats = { videos: number; last: string | null };

type StatsAnswer = { ids?: string[]; stats?: Record<string, { videos: number | null; last: string | null }> };
/** an answer's counts (a failed count — videos null — left out: the card shows no number) */
const countsOf = (got: StatsAnswer | null): Record<string, CharacterStats> => {
  const out: Record<string, CharacterStats> = {};
  for (const [id, st] of Object.entries(got?.stats ?? {})) if (st.videos != null) out[id] = { videos: st.videos, last: st.last };
  return out;
};

export function useCharacterStats(ids: readonly string[], opts: { early?: boolean } = {}): Record<string, CharacterStats> {
  const [stats, setStats] = useState<Record<string, CharacterStats>>({});
  const early = !!opts.early;
  // the ?all=1 answer, asked once on arrival when `early` (shared by every list that comes after it)
  const all = useRef<Promise<{ ids: Set<string>; stats: Record<string, CharacterStats> } | null> | null>(null);
  const key = ids.join(",");
  useEffect(() => {
    if (!key && !early) return;
    let on = true;
    queueMicrotask(async () => {
      if (early && !all.current) {
        // CH4: the document's own read first (once), when it is a clean answer; else the GET
        const pre = takeStatsEarly();
        const read = pre ? pre.then((got) => (isStatsAllAnswer(got) ? (got as StatsAnswer) : getJson<StatsAnswer>(STATS_ALL_PATH))) : getJson<StatsAnswer>(STATS_ALL_PATH);
        all.current = read.then((got) => (Array.isArray(got?.ids) ? { ids: new Set(got.ids), stats: countsOf(got) } : null));
      }
      const first = early ? await all.current : null;
      const list = key ? key.split(",") : [];
      if (first && list.every((id) => first.ids.has(id))) {
        if (on) setStats(first.stats);
        return;
      }
      const out: Record<string, CharacterStats> = {};
      for (let i = 0; i < list.length; i += STATS_CHUNK) {
        Object.assign(out, countsOf(await getJson<StatsAnswer>(`/api/characters/stats?ids=${list.slice(i, i + STATS_CHUNK).join(",")}`)));
      }
      if (on) setStats(out);
    });
    return () => {
      on = false;
    };
  }, [key, early]);
  return stats;
}

/** One character's rows read so far (keyed by its id: another character's never shows under this one). */
type MadeWithState = { id: string; rows: GenRow[]; hasMore: boolean; oldest: string | null; oldestId: string | null; pages: number };

export type MadeWith = {
  jobs: Job[] | null;
  error: string | null;
  /** an older page may be there (false once a page came back shorter than a page) */
  hasMore: boolean;
  /** an older page is being read */
  loadingMore: boolean;
  /** read the next older page; resolves false only when the read failed (nothing to read / one in flight → true) */
  loadMore: () => Promise<boolean>;
  /** SH1: the generation ids her grid hides as sheet builds (lib/sheetBuilds.ts; empty = none, or not read) */
  sheetHidden: ReadonlySet<string>;
  /** SH1: one generation hidden from her grid / shown again (POST /api/characters/sheet-builds); false = it failed */
  setSheet: (generationId: string, hide: boolean) => Promise<boolean>;
};
const NO_SHEET: ReadonlySet<string> = new Set();

/** a GET's JSON, or null on any failure (offline, a refusal) */
async function getJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { cache: "no-store" });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

type MadeWithBody = { rows: GenRow[]; error?: string; runs?: FeedRunRow[]; runsAsked?: string[]; sheetHidden?: unknown };
/** a page's clean answer → its rows (its runs into the Feed's runs store first; her sheet builds) */
function madeWithOf(body: MadeWithBody): { rows: GenRow[]; error: null; sheetHidden?: string[] } {
  if (Array.isArray(body.runs) && Array.isArray(body.runsAsked)) noteRuns(body.runs, body.runsAsked);
  const sheetHidden = Array.isArray(body.sheetHidden) ? body.sheetHidden.filter((x): x is string => typeof x === "string") : undefined;
  return { rows: body.rows, error: null, ...(sheetHidden ? { sheetHidden } : {}) };
}

/** the character's rows (the match, no sound, nothing archived / cleared — GET /api/characters/made-with), newest first
 *  by created_at, then id: the first page, the page older than a cursor, or the rows by id. C1 / C2: `early` = the
 *  document's or a press's read of the same URL (lib/early/characterEarly.ts), used only when it is a clean answer;
 *  anything else → the read here, which says its error as before. */
export async function readMadeWith(id: string, more: { at?: string; atId?: string | null; ids?: readonly string[] } = {}, early: Promise<unknown> | null = null): Promise<{ rows: GenRow[] | null; error: string | null; sheetHidden?: string[] }> {
  if (early) {
    const got = await early.catch(() => null);
    if (isMadeWithAnswer(got)) return madeWithOf(got as MadeWithBody);
  }
  try {
    const res = await fetch(madeWithUrl(id, more), { cache: "no-store" });
    const body = (await res.json().catch(() => null)) as (Omit<MadeWithBody, "rows"> & { rows?: GenRow[] }) | null;
    if (!res.ok || !body?.rows) return { rows: null, error: body?.error ?? `The rows could not be read (${res.status}).` };
    return madeWithOf(body as MadeWithBody);
  } catch (e) {
    return { rows: null, error: e instanceof Error ? e.message : String(e) };
  }
}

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
  // SH1: her sheet builds — every page's answer joined (per character), changed in place by setSheet
  const [sheet, setSheetState] = useState<{ id: string; ids: ReadonlySet<string> } | null>(null);
  const noteSheet = useCallback((cid: string, ids: readonly string[] | undefined) => {
    if (!ids?.length) return;
    setSheetState((cur) => {
      const base = cur?.id === cid ? cur.ids : NO_SHEET;
      if (ids.every((x) => base.has(x))) return cur?.id === cid ? cur : { id: cid, ids: base };
      return { id: cid, ids: new Set([...base, ...ids]) };
    });
  }, []);

  // the first page (the mount, and the window's focus): merged by id — the older pages stay as they are
  const lastFirst = useRef(0);
  // C1 / C2: the page's FIRST read takes the document's or a press's early read of its URL (once); later ones never do
  const firstRead = useRef(true);
  const load = useCallback(async () => {
    if (!id) return;
    lastFirst.current = Date.now();
    const early = firstRead.current ? takeMadeWithEarly(madeWithUrl(id)) : null;
    firstRead.current = false;
    const { rows: data, error: e, sheetHidden } = await readMadeWith(id, {}, early);
    noteSheet(id, sheetHidden);
    const prev = stateRef.current?.id === id ? stateRef.current : null;
    if (e) {
      setError(e);
      if (!prev) commit({ id, rows: [], hasMore: false, oldest: null, oldestId: null, pages: 0 });
      return;
    }
    setError(null);
    const m = mergePage(prev?.rows ?? [], data ?? [], MADE_WITH_LIMIT);
    // the first page decides `hasMore` until an older page was read; after that the older pages' answer stands
    commit({ id, ...m, hasMore: prev && prev.pages > 1 ? prev.hasMore : m.hasMore, pages: Math.max(1, prev?.pages ?? 0) });
  }, [id, commit, noteSheet]);
  useEffect(() => {
    queueMicrotask(() => void load());
  }, [load]);
  // the first page again on the window's focus, ≤ once per MADE_WITH_LIVE_MS (see the header)
  useEffect(() => {
    const onFocus = () => {
      if (Date.now() - lastFirst.current >= MADE_WITH_LIVE_MS) void load();
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [load]);

  // the live tick — the in-flight rows by id, laid over the rows (see the header); one read at a time
  const ticking = useRef(false);
  const tick = useCallback(async () => {
    const s = stateRef.current;
    if (!id || !s || s.id !== id || ticking.current) return;
    const ids = inflightIds(s.rows);
    if (!ids.length) return;
    ticking.current = true;
    try {
      const { rows: data } = await readMadeWith(id, { ids });
      if (!data?.length) return;
      const cur = stateRef.current;
      if (cur?.id !== id) return;
      const rows = mergeById(cur.rows, data);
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
      const { rows: data, error: e, sheetHidden } = await readMadeWith(id, { at: s.oldest, atId: s.oldestId });
      noteSheet(id, sheetHidden);
      if (e || !data) {
        setError(e);
        return false;
      }
      setError(null);
      const cur = stateRef.current;
      if (cur?.id === id) commit({ id, ...mergePage(cur.rows, data, MADE_WITH_LIMIT), pages: cur.pages + 1 });
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      busy.current = false;
      setLoadingMore(false);
    }
  }, [id, commit, noteSheet]);

  // SH1: one generation hidden / shown again — at once on the page, then written; put back if the write failed
  const setSheet = useCallback(
    async (generationId: string, hide: boolean): Promise<boolean> => {
      if (!id) return false;
      const gid = generationId.toLowerCase();
      const flip = (on: boolean) =>
        setSheetState((cur) => {
          const ids = new Set(cur?.id === id ? cur.ids : NO_SHEET);
          if (on) ids.add(gid);
          else ids.delete(gid);
          return { id, ids };
        });
      flip(hide);
      // C1 / C2: a write — no early Made with read from before it (or from a press during it) is used after it
      dropCharacterEarly();
      try {
        const res = await fetch("/api/characters/sheet-builds", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, generation: gid, hide }) });
        if (res.ok) return true;
      } catch {
        // offline: put it back below
      } finally {
        dropCharacterEarly();
      }
      flip(!hide);
      return false;
    },
    [id],
  );

  const rows = state?.id === id ? state.rows : null;
  const live = (rows ?? []).some(isInflightRow);
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => void tick(), MADE_WITH_LIVE_MS);
    return () => clearInterval(t);
  }, [live, tick]);
  const jobs = useMemo(() => (rows ? rows.map(rowToJob) : null), [rows]);
  const sheetHidden = sheet?.id === id ? sheet.ids : NO_SHEET;
  return { jobs, error, hasMore: !!rows && !!state?.hasMore, loadingMore, loadMore, sheetHidden, setSheet };
}
