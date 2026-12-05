# 2026-12-05 · TO1b · Full library re-read of every followed profile (stale rows without stats)

**Why.** TO1 (`2026-12-05-to1-trending-order.md`, cause 4) found 136 793 live library rows with NO stats: stored when the
CRM's `updated_at` meant the mirroring time, they looked newer than every later answer. The fix (`store.ts
libraryCurrent`, fc70a135) makes a library read with a new etag take the CRM's current version, but the daily walk reads
≤ 20 pages a library, so old pages would heal slowly — meanwhile badges, multipliers and the Trending order of the profile
pages were wrong. Only @harleyystein had been re-read in full (526 rows).

**What.** `scripts/trending-library-reread.mts` (`npm run trending:library-reread`): every profile the CRM lists
(`/api/v1/profiles`), `/reels` + `/posts` read to the end with the daily walk's own code (`reconcile.ts walkLibrary
{ full: true }` → `store.upsertItems`). Nothing else is written; KP1 holds (nothing hidden / deleted / nulled; a null stat
keeps the number held). Gentle: one profile and one page at a time, 0.4 s between pages, 429 / 5xx / timeouts retried with
waits of 5 s → 10 min (a 503 is never read as empty), a refused key stops the run, one profile's failure is named and the
run goes on. Dry run by default (counts per profile); `--apply`, `--handle h`, `--after h` (resume).

**Hidden likes (store.ts `mergeStats`).** At ~08:17Z the CRM repaired 14 994 Instagram library items: the « 3 likes » it
sent for HIDDEN likes is now `likes: null` (155 got real counts), each with a new etag. KP1's merge kept the held number
when a new version sends null, so the fake 3 stayed. Rule now: a version that sends views (measured) with `likes: null`
means « hidden » — the null wins (and a null `engagement_rate` with it). A version without views (gone, private) still
keeps everything held (KP1). The Trending nudge then reads no engagement for that reel (m untouched), like the CRM.
Golden: `trending:store-golden` + 2 (232/232).

**Run (2026-12-05, production, from Adam's machine).** RESULT_PLACEHOLDER

**Not done.** Beyond `mergeStats`, no code path changed; the daily walk and the hourly mirror keep healing what changes later.
