// "Made with {name}" read in pages (MP1, 2026-10-27 — opus5-changes/2026-10-27-made-with-paging/BRIEF.md §A; Daniel: "in
// character history more content doesnt load"): the grid read its newest 200 rows once and stopped, while the heading's
// count is exact (1032 beside 200 tiles). Now the first page as before, then on scroll the next 200 OLDER than the oldest
// row read so far — the cursor is that row's RAW created_at string (Postgres keeps microseconds; Date would round them)
// AND its id: a carousel's slides share one created_at, so "older" = created_at below, or the same with a lower id
// (feed/olderRows olderThanFilter; every read is ordered by created_at, then id — the walk lost 8 of Anna's 1032 rows to
// twins at the page edges with created_at alone). mergePage is the one rule (pure, client-safe, no React —
// scripts/characters-ui-golden.mts pins it).

import type { GenRow } from "@/lib/jobs";

export type MadeWithPage = {
  /** every row read so far: one per id, newest first (created_at, then id) */
  rows: GenRow[];
  /** false once a page came back shorter than the limit */
  hasMore: boolean;
  /** the raw created_at of the oldest row (the next page's cursor); null with no rows */
  oldest: string | null;
  /** the oldest row's id (the cursor's tie-break); null with no rows */
  oldestId: string | null;
};

/** newest first: created_at descending (the raw ISO strings PostgREST answers in one format compare as text), then id */
export const newestFirst = (a: GenRow, b: GenRow): number =>
  a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : a.id < b.id ? 1 : a.id > b.id ? -1 : 0;

/** A page merged into the rows read so far: deduped by id (the page's copy wins — it is the newer read), newest first;
 *  `hasMore` = the page was a full one (`page.length >= limit`); `oldest` / `oldestId` = the last row's raw created_at
 *  and id. */
export function mergePage(prev: readonly GenRow[], page: readonly GenRow[], limit: number): MadeWithPage {
  const byId = new Map<string, GenRow>();
  for (const r of prev) byId.set(r.id, r);
  for (const r of page) byId.set(r.id, r);
  const rows = [...byId.values()].sort(newestFirst);
  const last = rows.length ? rows[rows.length - 1] : null;
  return { rows, hasMore: page.length >= limit, oldest: last ? last.created_at : null, oldestId: last ? last.id : null };
}
