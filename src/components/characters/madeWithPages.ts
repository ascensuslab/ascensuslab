// "Made with {name}" read in pages (MP1, 2026-10-27 — opus5-changes/2026-10-27-made-with-paging/BRIEF.md §A; Daniel: "in
// character history more content doesnt load"): the grid read its newest 200 rows once and stopped, while the heading's
// count is exact (1032 beside 200 tiles). Now the first page as before, then on scroll the next 200 OLDER than the oldest
// row read so far — the cursor is that row's RAW created_at string (Postgres keeps microseconds; Date would round them)
// AND its id: a carousel's slides share one created_at, so "older" = created_at below, or the same with a lower id
// (feed/olderRows olderThanFilter; every read is ordered by created_at, then id — the walk lost 8 of Anna's 1032 rows to
// twins at the page edges with created_at alone). mergePage is the one rule (pure, client-safe, no React —
// scripts/characters-ui-golden.mts pins it).
// LG1 (2026-10-28 — opus5-changes/2026-10-28-feed-lag/BRIEF.md §D): the live tick reads only the rows still in flight —
// `pending` / `processing`, the raw statuses the in-flight index keeps (generations_inflight_idx; an `error` / `cancelled`
// row is final and no longer keeps the poll alive) — by id (inflightIds, ≤ 40, newest first) and lays them over the rows
// read so far with mergeById: by id, in place, never adding or dropping a row and never touching `hasMore` or the cursor
// (mergePage sets `hasMore` from a page's length — a by-id answer is not a page); the same array when nothing changed.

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

/** LG1: the statuses a row is still in flight with (the in-flight index's — see the header) */
export const INFLIGHT_STATUSES: readonly string[] = ["pending", "processing"];
export const isInflightRow = (r: Pick<GenRow, "status">): boolean => INFLIGHT_STATUSES.includes(r.status);
/** LG1: the most in-flight rows one tick reads by id */
export const INFLIGHT_READ_MAX = 40;

/** LG1: the in-flight rows' ids, newest first (the rows' own order), ≤ `max` */
export function inflightIds(rows: readonly GenRow[], max = INFLIGHT_READ_MAX): string[] {
  return rows.filter(isInflightRow).slice(0, max).map((r) => r.id);
}

/** LG1: two reads of one row hold the same (every column; the jsonb by its text) */
function sameRow(a: GenRow, b: GenRow): boolean {
  const ka = Object.keys(a) as (keyof GenRow)[];
  return ka.length === Object.keys(b).length && ka.every((k) => Object.is(a[k], b[k]) || JSON.stringify(a[k]) === JSON.stringify(b[k]));
}

/** LG1: the live tick's answer laid over the rows read so far — each answered row replaces its own (by id, in place; the
 *  page's order kept); an answered row not among them is not added, a row not answered is kept; `hasMore` and the cursor
 *  are the caller's, untouched. The very `prev` back when no answered row holds anything new. */
export function mergeById(prev: GenRow[], rows: readonly GenRow[]): GenRow[] {
  const byId = new Map(rows.map((r) => [r.id, r] as const));
  let out: GenRow[] | null = null;
  prev.forEach((r, i) => {
    const n = byId.get(r.id);
    if (!n || sameRow(r, n)) return;
    out ??= prev.slice();
    out[i] = n;
  });
  return out ?? prev;
}
