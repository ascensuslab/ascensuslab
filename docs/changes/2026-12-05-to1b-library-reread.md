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
when a new version sends null, so the fake 3 stayed. Rule now: a MEASURED version (it sends a count — views, or comments /
shares / saves for a carousel, which has no views) with `likes: null` means « hidden » — the null wins (and a null
`engagement_rate` with it). A version with no count at all (gone, private) still keeps everything held (KP1). The Trending nudge then reads no engagement for that reel (m untouched), like the CRM.
Golden: `trending:store-golden` + 2 checks (232/232).

**Run (2026-12-05, production, from Adam's machine).** 490 profiles the CRM lists, 5 at a time (the time goes into the row
writes, one round trip each; 0 waits on 429 / 5xx). Pass 1 (135 min): 188 825 rows read, 136 972 updated, 0 new; rows
without stats 131 112 → 22 (5 634 had healed through the daily walk / earlier runs since the TO1 count of 136 746); one
transient write failure (@monisvida posts, `fetch failed`) re-run alone, clean. Pass 2 (18 min, after widening the hidden-
likes rule to carousels): 189 459 read, 2 846 updated. Rows at likes = 3: 6 951 → 680 (@harleyystein 535 → 0); a sample of
the 680 against the CRM: the CRM itself still sends 3 for them (e.g. @lourivefr 164, @dj_lezect 149 — 45 969 views with 3
likes: hidden likes the CRM's repair did not reach). Left without stats: 22 rows (@natalielevinx 11, @onlyannakopf 10,
@neenah.again 1) the CRM no longer lists in those libraries (last seen 11-01 / 11-05; kept visible, KP1). Reels without
views: 401 (24 profiles, e.g. @danicooppss 127) — the CRM sends views null for them (sample 8/8). Spot checks (the stored
source's Trending order, whole library): @chazcartii 3 286 reels, multiplier on 3 286 (every year 2022 → 2026), top 691x,
623x, 599x, 429x; @galgool_ 3 195 / 3 201, top 478x; @charlparkesx 711 / 713; @harleyystein 762 / 762, top 868x, 842x,
306x, 356x (the 3rd / 4th swap vs Adam's CRM screen of the morning: E, the median engagement, rose once the fake « 3 »
likes left — the CRM computing on its repaired data should give the same; not checked on its screen).

**Not done.** Beyond `mergeStats`, no code path changed; the daily walk and the hourly mirror keep healing what changes later.
