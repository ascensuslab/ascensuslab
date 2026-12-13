// The Feed's LIST read rules (moved out of useJobsFeed.ts, F1 2026-12-13, so GET /api/feed/first reads the very same
// select on the server; useJobsFeed re-exports them). Pure: no client, no "use client" — a server route and the hook
// both import it. The rules (useJobsFeed's header has the why):
//   - feedFilter(q, trash)   no failed / error / cancelled row; nothing in Trash (when the column is there)
//   - feedRead(run, ready)   the select with the Trash filter, asked again without it when the column is missing; lite
//                            params (LITE_ROW_COLUMNS), whole ones when the database has no params_lite (each fact kept
//                            TRASH_RECHECK_MS, per page in the browser, per instance on the server: a DATABASE fact,
//                            never a person's)
//   - feedNewestSelect       the mount's newest 100 (archived_at / dismissed_at null, the Feed's filters, newest first)
//                            — ONE builder: useJobsFeed's hydrate and reread (with `after`: the newer read) and
//                            lib/feedFirst.ts call it
//   - feedStillShownSelect   F2: which of some ids the Feed still shows (the same filters, ids only) — the gap check

import { HYDRATE_LIMIT, LITE_ROW_COLUMNS, ROW_COLUMNS, type ListColumns } from "@/lib/jobs";
import { FEED_HIDDEN_IN, isMissingColumn } from "@/lib/saved/trashModel";

/** a select's builder, as feedFilter calls it (the two PostgREST filters the Feed adds) */
type FeedFilterable = { not: (col: string, op: string, v: string) => FeedFilterable; is: (col: string, v: null) => FeedFilterable };
/** trashed_at was missing at this time (ms): the filter is left off for a while */
let noTrashColumnAt = 0;
const TRASH_RECHECK_MS = 5 * 60_000;
/** The Feed's filters on a select: no failed / error / cancelled row; nothing in Trash (when the column is there). */
export function feedFilter<Q>(q: Q, trash: boolean): Q {
  const f = (q as unknown as FeedFilterable).not("status", "in", FEED_HIDDEN_IN);
  return (trash ? f.is("trashed_at", null) : f) as unknown as Q;
}
/** OP8 (D1): params_lite was missing at this time (ms) — a database without the function: whole rows for a while */
let noLiteAt = 0;
/** the columns of a Feed LIST read: lite params (jobs.ts LITE_ROW_COLUMNS), whole ones while the function is missing */
const listColumns = (): ListColumns => (Date.now() - noLiteAt > TRASH_RECHECK_MS ? LITE_ROW_COLUMNS : ROW_COLUMNS);
/** the select named params_lite and the database has no such function / column */
export const isMissingLite = (e: { code?: string | null; message?: string | null } | null | undefined): boolean => !!e && /params_lite/i.test(`${e.message ?? ""}`);
/** A Feed select, asked with the Trash filter; when the column is not there, asked again without it (nothing is in
 *  Trash then). `run(trash, cols)` builds and runs the select with `cols` = the list columns (OP8: lite params; whole
 *  ones, asked again, when the database has no params_lite). A caller that names its own columns ignores `cols`. */
export async function feedRead<R extends { error: { code?: string | null; message: string } | null }>(run: (trash: boolean, cols: ListColumns) => PromiseLike<R>, ready = true): Promise<R> {
  const cols = listColumns();
  const ask = async (trash: boolean): Promise<R> => {
    const res = await run(trash, cols);
    if (cols === ROW_COLUMNS || !isMissingLite(res.error)) return res;
    noLiteAt = Date.now();
    return run(trash, ROW_COLUMNS);
  };
  const trash = ready && Date.now() - noTrashColumnAt > TRASH_RECHECK_MS;
  const res = await ask(trash);
  if (trash && res.error && isMissingColumn(res.error)) {
    noTrashColumnAt = Date.now();
    return ask(false);
  }
  return res;
}

/** a client as feedNewestSelect calls it (the browser's or the server's session client; a golden's fake) */
export type FeedListClient = { from: (table: "generations") => { select: (cols: string) => unknown } };
/** a list read's answer, as feedRead's callers read it */
export type FeedListAnswer = { data: unknown[] | null; error: { code?: string | null; message: string } | null };
type FeedNewest = {
  is: (c: string, v: null) => FeedNewest;
  gt: (c: string, v: string) => FeedNewest;
  order: (c: string, o: { ascending: boolean }) => FeedNewest;
  limit: (n: number) => PromiseLike<FeedListAnswer>;
};
/** The Feed's newest 100 (the mount's hydrate; `reread`): not archived, not cleared, the Feed's filters (feedFilter),
 *  newest first. `trash` and `cols` as feedRead hands them. `after` (the focus read, F2's newer read after the
 *  subscribe): only rows created after it (`created_at > after` — the caller's feedReads.readFromMark). */
export function feedNewestSelect(supabase: FeedListClient, trash: boolean, cols: ListColumns, after: string | null = null): PromiseLike<FeedListAnswer> {
  const q = feedFilter((supabase.from("generations").select(cols) as FeedNewest).is("archived_at", null).is("dismissed_at", null), trash);
  return (after ? q.gt("created_at", after) : q).order("created_at", { ascending: false }).limit(HYDRATE_LIMIT);
}

type FeedShown = { in: (c: string, v: string[]) => FeedShown; is: (c: string, v: null) => FeedShown } & PromiseLike<FeedListAnswer>;
/** F2 (the gap check, 2026-12-13): which of `ids` the Feed still shows — the very filters of feedNewestSelect (not
 *  archived, not cleared, the Feed's filters, `trash` as feedRead hands it), the ids only. The Feed's first mount pass
 *  asks it for the rows the document's early read answered, right after the subscribe, and drops the rest. */
export function feedStillShownSelect(supabase: FeedListClient, ids: readonly string[], trash: boolean): PromiseLike<FeedListAnswer> {
  const q = (supabase.from("generations").select("id") as FeedShown).in("id", [...ids]).is("archived_at", null).is("dismissed_at", null);
  return feedFilter(q, trash);
}
