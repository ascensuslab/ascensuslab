// PostgREST (Supabase) clamps EVERY query at max-rows (1,000 here) — even an
// explicit .limit(2000) silently returns 1,000. Any read that can exceed that
// (batch aggregations, spend windows) must drain pages via .range().

/** Drains a range-paged Supabase query past the PostgREST max-rows clamp.
 *  `ahead` (default 1 = one page after the other) asks that many pages at once and joins them in page order: the
 *  same rows in the same order as the sequential read, no page asked twice. It stops at the first short page (a
 *  failed page reads as empty, as before); a page that throws throws only if the sequential read would have asked it. */
export async function pageAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null }>,
  pageSize = 1000,
  maxPages = 20,
  ahead = 1,
): Promise<T[]> {
  const out: T[] = [];
  const n = Math.max(1, Math.floor(ahead));
  for (let i = 0; i < maxPages; i += n) {
    const from = i * pageSize; // every page before i was full, so out.length === from
    const got = await Promise.allSettled(
      Array.from({ length: Math.min(n, maxPages - i) }, (_, j) => page(from + j * pageSize, from + (j + 1) * pageSize - 1)),
    );
    for (const r of got) {
      if (r.status === "rejected") throw r.reason;
      const batch = r.value.data ?? [];
      out.push(...batch);
      if (batch.length < pageSize) return out;
    }
  }
  return out;
}

/** a row's id (`row.id`), or undefined for a row without one */
const idOf = (row: unknown): unknown => (row && typeof row === "object" && "id" in row ? (row as { id: unknown }).id : undefined);

/** The first `limit` rows of an ordered query, past the max-rows clamp: ⌈limit / pageSize⌉ pages asked at once (each
 *  `page(from, to)` a range of the same ordered query), joined in page order and cut at the first short page. Unlike
 *  pageAll an error is answered, not read as empty: the first error by place among the pages the sequential read would
 *  have asked (a page after a short one is not). History's top-level reads (OP11, 2026-12-12): Show older at scale 16
 *  asked 1,920 bar rows and got 1,000, so `more` read false and the older rows were never reached.
 *  The pages are ranges by offset, asked at once: a row written at the top while they are read shifts a later page by
 *  one, and the boundary row comes twice — a row whose `key` (default: its id) was already joined is left out, the first
 *  kept (OP11 12-12). (A row leaving the top during the read can be missed the same way; the next read has it.)
 *  `full`: every page it joined came back whole (counted BEFORE that dedupe) — the caller's "there may be more", which
 *  the joined length can no longer tell (a dropped copy leaves limit − 1 rows of a full read; the audit's hold on 324). */
export async function readTopRows<T, E>(
  limit: number,
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: E | null }>,
  pageSize = 1000,
  key: (row: T) => unknown = idOf,
): Promise<{ data: T[]; error: E | null; full: boolean }> {
  const n = Math.max(0, Math.ceil(limit / pageSize));
  const got = await Promise.all(Array.from({ length: n }, (_, i) => page(i * pageSize, Math.min(limit, (i + 1) * pageSize) - 1)));
  const data: T[] = [];
  const seen = new Set<unknown>();
  for (let i = 0; i < got.length; i++) {
    const r = got[i]!;
    if (r.error) return { data, error: r.error, full: false };
    const rows = r.data ?? [];
    for (const row of rows) {
      const k = key(row);
      if (k !== undefined) {
        if (seen.has(k)) continue;
        seen.add(k);
      }
      data.push(row);
    }
    if (rows.length < Math.min(limit, (i + 1) * pageSize) - i * pageSize) return { data, error: null, full: false };
  }
  return { data, error: null, full: n > 0 };
}
