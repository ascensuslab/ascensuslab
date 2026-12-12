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

/** The first `limit` rows of an ordered query, past the max-rows clamp: ⌈limit / pageSize⌉ pages asked at once (each
 *  `page(from, to)` a range of the same ordered query), joined in page order and cut at the first short page. Unlike
 *  pageAll an error is answered, not read as empty: the first error by place among the pages the sequential read would
 *  have asked (a page after a short one is not). History's top-level reads (OP11, 2026-12-12): Show older at scale 16
 *  asked 1,920 bar rows and got 1,000, so `more` read false and the older rows were never reached. */
export async function readTopRows<T, E>(
  limit: number,
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: E | null }>,
  pageSize = 1000,
): Promise<{ data: T[]; error: E | null }> {
  const n = Math.max(0, Math.ceil(limit / pageSize));
  const got = await Promise.all(Array.from({ length: n }, (_, i) => page(i * pageSize, Math.min(limit, (i + 1) * pageSize) - 1)));
  const data: T[] = [];
  for (let i = 0; i < got.length; i++) {
    const r = got[i]!;
    if (r.error) return { data, error: r.error };
    const rows = r.data ?? [];
    data.push(...rows);
    if (rows.length < Math.min(limit, (i + 1) * pageSize) - i * pageSize) break;
  }
  return { data, error: null };
}
