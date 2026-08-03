// PostgREST (Supabase) clamps EVERY query at max-rows (1,000 here) — even an
// explicit .limit(2000) silently returns 1,000. Any read that can exceed that
// (batch aggregations, spend windows) must drain pages via .range().

/** Drains a range-paged Supabase query past the PostgREST max-rows clamp. */
export async function pageAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null }>,
  pageSize = 1000,
  maxPages = 20,
): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < maxPages; i++) {
    const { data } = await page(out.length, out.length + pageSize - 1);
    const batch = data ?? [];
    out.push(...batch);
    if (batch.length < pageSize) break;
  }
  return out;
}
