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
