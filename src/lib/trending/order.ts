// Trending — the server's order of a whole list (TO1, 2026-12-05 — Adam: "both apps must show the same multipliers and
// the same Trending order"; "the grid must appear at once, in its final order"). The Trending feed and a followed
// profile's library are read 50 at a time; a Sort the browser applied to the pages it had loaded ranked only those
// (a library's 50 newest reels — the strongest ones, older, never reached the top) and re-shuffled the grid as each
// page arrived. Now the store orders the WHOLE list first (its light columns), then answers it page by page in that
// order (an offset cursor): the first page is already the top of the final order, the next ones only append.
//   newest   agency_created_at high → low, id low → high (the keyset order the pages always had)
//   trending the CRM's score (libraryViral.trendingScore): m × clamp(√(e ÷ E), 0.7, 1.3) — m the reel's multiplier
//            (its stats' `viral_multiplier`, else the one the caller computed — a library's, over the profile's WHOLE
//            history, unrounded like the CRM's sortReels), e its engagement ratio (engagementOf: the CRM's, on the raw
//            counts — a library's likes ÷ views, as the CRM's sortReels), E the median of the list's (> 0);
//            no multiplier → last, newest first. A list where no row has one ranks by views per hour since posting.
//   trending_now (TH-AC2, 2026-12-06 — the CRM's « Trending now », 1a9361b) the trending score worn by the reel's age
//            (libraryViral.trendingNowScore: score ÷ (1 + age ÷ 14 d)², age from stats.posted_at, else
//            agency_created_at); no multiplier → last, newest first; no multiplier anywhere → views per hour, as trending.
//   latest   (2026-12-07 — the CRM's « Latest ») posted high → low (stats.posted_at, else agency_created_at), unknown last,
//            newest breaking ties
//   views / likes  high → low, unknown last, newest breaking ties
// SV1 (2026-12-14): the Saved tab ranks its saves with it too (lib/saved/model.ts sortEntries; `ties: "given"` = its own
// newest-saved order breaks the ties).
// Pure; `npm run trending:library-viral-golden`.

import { median, trendingNowScore, trendingScore } from "@/lib/trending/libraryViral";

import type { TrendingListSort } from "@/lib/trending/types";

export type ListSort = TrendingListSort;
export const LIST_SORTS: readonly ListSort[] = ["newest", "latest", "trending", "trending_now", "views", "likes"];
/** a query's `sort` (anything else → none: the list's newest order, as before TO1) */
export const listSortParam = (v: string | null | undefined): ListSort | undefined =>
  v === "newest" || v === "latest" || v === "trending" || v === "trending_now" || v === "views" || v === "likes" ? v : undefined;

/** what the order reads of a row (stored.ts reads `id, agency_created_at, stats:raw->stats`) */
export type OrderRow = { id: string; agency_created_at: string | null; stats?: unknown };

type Stats = { views?: unknown; likes?: unknown; comments?: unknown; shares?: unknown; saves?: unknown; engagement_rate?: unknown; viral_multiplier?: unknown; posted_at?: unknown };
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null);
const statsOf = (r: OrderRow): Stats => (r.stats && typeof r.stats === "object" ? (r.stats as Stats) : {});
const timeOf = (r: OrderRow): number => {
  const t = r.agency_created_at ? Date.parse(r.agency_created_at) : NaN;
  return Number.isFinite(t) ? t : 0;
};

/** when the reel went up (ms): stats.posted_at, else agency_created_at (sampleOfRow's rule); NaN = unknown */
const postedOf = (r: OrderRow): number => {
  const p = statsOf(r).posted_at;
  const t = typeof p === "string" ? Date.parse(p) : NaN;
  return Number.isFinite(t) ? t : r.agency_created_at ? Date.parse(r.agency_created_at) : NaN;
};

/** the CRM's engagementRatio (lib/trend-engagement.ts) on the raw counts — (likes + comments + shares + saves) ÷ views;
 *  `likes`: likes ÷ views only (the CRM's library sort passes no other count). Never the exported `engagement_rate`
 *  (rounded to 4 decimals: a reel with 3 likes for 2.3M views reads 0 there — no nudge — and > 0 in the CRM — × 0.7).
 *  No views or no likes → the exported rate, else null. */
export function engagementOf(st: Stats, mode: "all" | "likes" = "all"): number | null {
  const views = num(st.views);
  const likes = num(st.likes);
  if (!views || likes === null) return num(st.engagement_rate);
  const sum = likes + (mode === "all" ? (num(st.comments) ?? 0) + (num(st.shares) ?? 0) + (num(st.saves) ?? 0) : 0);
  return sum ? sum / views : null;
}

/**
 * The ids of `rows` in `sort`'s order. `multipliers` (a library's, unrounded) fill in the reels whose stats carry none;
 * `now` for the goldens; `ties: "given"` = equal rows, and those without the number, keep the order they came in (the
 * sort is stable) instead of newest first. Never drops a row.
 */
export function orderIds(
  rows: readonly OrderRow[],
  sort: ListSort,
  opts: { multipliers?: ReadonlyMap<string, number | null>; now?: number; engagement?: "all" | "likes"; ties?: "given" } = {},
): string[] {
  const now = opts.now ?? Date.now();
  const newest = (a: OrderRow, b: OrderRow) => opts.ties === "given" ? 0 : timeOf(b) - timeOf(a) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  if (sort === "newest") return [...rows].sort(newest).map((r) => r.id);
  const value = new Map<string, number | null>();
  if (sort === "trending" || sort === "trending_now") {
    const mOf = (r: OrderRow): number | null => num(statsOf(r).viral_multiplier) ?? opts.multipliers?.get(r.id) ?? null;
    const ms = new Map(rows.map((r) => [r.id, mOf(r)]));
    const eng = (r: OrderRow) => engagementOf(statsOf(r), opts.engagement ?? "all");
    if ([...ms.values()].some((m) => m !== null)) {
      const E = median(rows.map(eng).filter((e): e is number => e !== null && e > 0));
      for (const r of rows) {
        const m = ms.get(r.id) ?? null;
        if (m === null) value.set(r.id, null);
        else {
          const score = trendingScore(m, eng(r), E);
          value.set(r.id, sort === "trending_now" ? trendingNowScore(score, postedOf(r), now) : score);
        }
      }
    } else {
      // no multiplier anywhere yet: views per hour since posting (the page's `velocity` fallback)
      for (const r of rows) {
        const v = num(statsOf(r).views);
        const posted = typeof statsOf(r).posted_at === "string" ? Date.parse(statsOf(r).posted_at as string) : NaN;
        const t = Number.isFinite(posted) ? posted : r.agency_created_at ? Date.parse(r.agency_created_at) : NaN;
        value.set(r.id, v === null || !Number.isFinite(t) ? null : v / Math.max(1, (now - t) / 3_600_000));
      }
    }
  } else if (sort === "latest") {
    for (const r of rows) {
      const t = postedOf(r);
      value.set(r.id, Number.isFinite(t) ? t : null);
    }
  } else {
    for (const r of rows) value.set(r.id, num(statsOf(r)[sort]));
  }
  return [...rows]
    .sort((a, b) => {
      const x = value.get(a.id) ?? null;
      const y = value.get(b.id) ?? null;
      if (x === null || y === null) return x === y ? newest(a, b) : x === null ? 1 : -1;
      return y - x || newest(a, b);
    })
    .map((r) => r.id);
}

// ── the offset cursor of an ordered list ("o1." + base64url of [offset, sort]) ──
const OFFSET_PREFIX = "o1.";
const b64 = (s: string) => (typeof Buffer !== "undefined" ? Buffer.from(s, "utf8").toString("base64url") : btoa(s));
const unb64 = (s: string) => (typeof Buffer !== "undefined" ? Buffer.from(s, "base64url").toString("utf8") : atob(s));
export const encodeOffset = (offset: number, sort: ListSort): string => OFFSET_PREFIX + b64(JSON.stringify([offset, sort]));
/** → the offset (null = not an offset cursor of this sort — read as the first page) */
export function decodeOffset(s: string | undefined | null, sort: ListSort): number | null {
  if (!s || !s.startsWith(OFFSET_PREFIX)) return null;
  try {
    const v = JSON.parse(unb64(s.slice(OFFSET_PREFIX.length))) as unknown;
    if (!Array.isArray(v) || !Number.isInteger(v[0]) || (v[0] as number) < 0 || v[1] !== sort) return null;
    return v[0] as number;
  } catch {
    return null;
  }
}
