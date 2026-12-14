// Trending — a followed profile's reels get the ↗ / ↘ multiplier the Trending grid shows (LV1, 2026-12-05 — Adam: "the
// same things as the Trending Reels cards"). The CRM's mirror sends `stats.viral_multiplier` for the Trending tab's
// trends only; a library reel comes with none, so the Lab computes it with the CRM's library rule (pathlight
// `lib/trend-viral.ts` `libraryViralMultipliers`, ported here as is — the CRM is never edited from here):
//   multiplier = the reel's views ÷ the median views of the BASELINE_SAMPLE (12) reels that profile posted JUST BEFORE
//   it (the reel itself excluded, reels younger than 24 h left out — they have not finished climbing), at least
//   BASELINE_MIN_REELS (4); fewer older reels (the account's start) or no known date → the profile's current baseline
//   (the median of its 12 latest reels of ≥ 24 h). No views → null (no badge). Rounded to 0.1 like the CRM's export.
// A multiplier the mirror already sent is kept. Nothing is ever dropped: a reel with no badge is still answered.
// Pure (stored.ts reads the rows and calls it); `npm run trending:library-viral-golden`.

import type { TrendingItem } from "@/lib/trending/types";

/** the reels kept for a median */
export const BASELINE_SAMPLE = 12;
/** below this, no reliable median */
export const BASELINE_MIN_REELS = 4;
/** a reel posted less than 24 h ago has not finished climbing: it would drag the median down */
export const BASELINE_MIN_POST_AGE_MS = 24 * 60 * 60 * 1000;

/** one reel of the profile as the median reads it */
export type ReelSample = { id: string; views: number | null; postedAt: string | null };

export function median(values: readonly number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

const hasViews = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

/** the profile's current baseline: the median views of its 12 latest reels of ≥ 24 h (an unknown date counts), null
 *  under 4 (the CRM's `baselineFromReels(reels, null, now).median`) */
export function currentBaseline(reels: readonly ReelSample[], now: number = Date.now()): number | null {
  const sample = reels
    .filter((r) => hasViews(r.views))
    .filter((r) => !r.postedAt || now - Date.parse(r.postedAt) >= BASELINE_MIN_POST_AGE_MS)
    .sort((a, b) => (b.postedAt ?? "").localeCompare(a.postedAt ?? ""))
    .slice(0, BASELINE_SAMPLE)
    .map((r) => r.views as number);
  return sample.length < BASELINE_MIN_REELS ? null : median(sample);
}

/** views ÷ baseline; null when either is missing (or the baseline is 0) */
export function viralMultiplier(views: number | null | undefined, baseline: number | null | undefined): number | null {
  if (views == null || baseline == null || !Number.isFinite(views) || !Number.isFinite(baseline) || baseline <= 0) return null;
  return views / baseline;
}

/** rounded to one decimal (the CRM's export) */
export const roundViral = (x: number | null): number | null => (x == null ? null : Math.round(x * 10) / 10);

/**
 * The multiplier of each of `reels` (by id): its views ÷ the median of the 12 mature reels of `history` posted strictly
 * before it (≥ 4), else `current` (the profile's current baseline — the caller's, or `history`'s own when omitted).
 * `history` = the profile's reels known to us (the page's own included; it may hold more). One sort, then a binary
 * search per reel. Rounded to 0.1.
 */
export function libraryMultipliers(
  reels: readonly ReelSample[],
  history: readonly ReelSample[],
  now: number = Date.now(),
  current: number | null = currentBaseline(history, now),
): Map<string, number | null> {
  const raw = libraryMultipliersRaw(reels, history, now, current);
  return new Map([...raw].map(([id, m]) => [id, roundViral(m)]));
}

/** libraryMultipliers unrounded — what the Trending order ranks by (the CRM's sortReels reads the raw value too) */
export function libraryMultipliersRaw(
  reels: readonly ReelSample[],
  history: readonly ReelSample[],
  now: number = Date.now(),
  current: number | null = currentBaseline(history, now),
): Map<string, number | null> {
  const at = (r: ReelSample) => (r.postedAt ? Date.parse(r.postedAt) : NaN);
  const mature = history
    .filter((r) => hasViews(r.views) && Number.isFinite(at(r)))
    .filter((r) => now - at(r) >= BASELINE_MIN_POST_AGE_MS)
    .map((r) => ({ t: at(r), views: r.views as number }))
    .sort((a, b) => b.t - a.t);
  const out = new Map<string, number | null>();
  for (const r of reels) {
    const t = at(r);
    let base: number | null = null;
    if (Number.isFinite(t)) {
      // the first mature reel strictly older (mature is newest first)
      let lo = 0;
      let hi = mature.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (mature[mid].t < t) hi = mid;
        else lo = mid + 1;
      }
      const sample = mature.slice(lo, lo + BASELINE_SAMPLE).map((x) => x.views);
      if (sample.length >= BASELINE_MIN_REELS) base = median(sample);
    }
    out.set(r.id, viralMultiplier(r.views, base ?? current));
  }
  return out;
}

/** TB3 (2026-12-05 — Adam): the Trending sort's score = m × clamp(√(e ÷ E), 0.7, 1.3) — m the raw multiplier (views ÷
 *  the account's median views), e the reel's engagement ratio, E the median of the list being sorted; e or E missing
 *  or 0 → m untouched (the CRM's `trendingScore`, lib/trend-viral.ts). The badge still shows m. */
export function trendingScore(m: number, e: number | null | undefined, E: number | null | undefined): number {
  if (typeof e !== "number" || typeof E !== "number" || !(e > 0) || !(E > 0) || !Number.isFinite(e) || !Number.isFinite(E)) return m;
  return m * Math.min(1.3, Math.max(0.7, Math.sqrt(e / E)));
}

/** TH-AC2 (2026-12-06 — Adam): the « Trending now » sort's wear — the age scale (days) and its power (the CRM's
 *  TRENDING_NOW_SCALE_DAYS / TRENDING_NOW_POWER, lib/trends-profiles-browse.ts) */
export const TRENDING_NOW_SCALE_DAYS = 14;
export const TRENDING_NOW_POWER = 2;
/** TH-AC2: « Trending now » = the Trending score (trendingScore) worn by the reel's age: score ÷ (1 + age ÷ 14 d)² —
 *  ×1.15 at 1 day, ×4 at 14 days, ×10 at 30 days, ×730 at a year. `postedAt` (ms) = the posting date, else the day it
 *  was added; a date to come counts as age 0; an unknown date (NaN) reads as 0 ms, as the CRM's reelTime (`|| 0`). */
export function trendingNowScore(score: number, postedAt: number, now: number): number {
  const t = Number.isFinite(postedAt) ? postedAt : 0;
  const ageDays = Math.max(0, (now - t) / 86_400_000);
  return score / (1 + ageDays / TRENDING_NOW_SCALE_DAYS) ** TRENDING_NOW_POWER;
}

/** whether this reel's own multiplier still needs the current baseline (fewer than 4 mature reels before it in
 *  `history`) — the caller then reads the profile's latest reels once */
export function needsCurrent(r: ReelSample, history: readonly ReelSample[], now: number = Date.now()): boolean {
  const t = r.postedAt ? Date.parse(r.postedAt) : NaN;
  if (!hasViews(r.views)) return false;
  if (!Number.isFinite(t)) return true;
  let n = 0;
  for (const h of history) {
    const ht = h.postedAt ? Date.parse(h.postedAt) : NaN;
    if (hasViews(h.views) && Number.isFinite(ht) && ht < t && now - ht >= BASELINE_MIN_POST_AGE_MS && ++n >= BASELINE_MIN_REELS) return false;
  }
  return true;
}

/** a stored row's sample: its stats' views and posted_at (the row's agency_created_at when the post's date is unknown) */
export function sampleOfRow(row: { id: string; agency_created_at?: string | null; stats?: unknown; raw?: unknown }): ReelSample {
  const st = (row.stats ?? (row.raw as { stats?: unknown } | null | undefined)?.stats ?? null) as { views?: unknown; posted_at?: unknown } | null;
  const views = typeof st?.views === "number" ? st.views : typeof st?.views === "string" && st.views.trim() !== "" ? Number(st.views) : null;
  const posted = typeof st?.posted_at === "string" && Number.isFinite(Date.parse(st.posted_at)) ? st.posted_at : row.agency_created_at ?? null;
  return { id: row.id, views: views !== null && Number.isFinite(views) ? views : null, postedAt: posted };
}

/** does the Hub compute this stored row's multiplier from its profile's library: a followed profile's reel with its views,
 *  and no number of the mirror's own */
export const needsLibrary = (r: { id: string; type?: string; source?: string; profile_handle?: string | null; agency_created_at?: string | null; stats?: unknown }): boolean =>
  r.type === "reel" && r.source === "profile" && !!r.profile_handle && typeof (r.stats as { viral_multiplier?: unknown } | null | undefined)?.viral_multiplier !== "number" && sampleOfRow(r).views !== null;

/** an item's sample (its stats; `created_at` when the post's date is unknown) */
export const sampleOfItem = (it: Pick<TrendingItem, "id" | "stats" | "created_at">): ReelSample => ({
  id: it.id,
  views: hasViews(it.stats?.views) ? it.stats!.views : null,
  postedAt: it.stats?.posted_at ?? it.created_at ?? null,
});

/** the items with their multiplier: a reel whose stats carry none gets the computed one (null = left without); a
 *  multiplier the mirror sent is kept; posts and anything else untouched. Never drops an item. */
export function withLibraryViral<T extends Pick<TrendingItem, "id" | "type" | "stats">>(items: readonly T[], mult: ReadonlyMap<string, number | null>): T[] {
  return items.map((it) => {
    if (it.type !== "reel" || !it.stats) return it;
    const own = it.stats.viral_multiplier;
    if (typeof own === "number" && Number.isFinite(own)) return it;
    const m = mult.get(it.id);
    if (m == null) return it;
    return { ...it, stats: { ...it.stats, viral_multiplier: m } };
  });
}
