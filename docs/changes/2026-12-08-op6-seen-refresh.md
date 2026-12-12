# OP6 · the hourly library refresh stops restamping unchanged rows (2026-12-08)

The follow-up to TR-7 (PR 231), asked for by the audit thread after the 12-08 walk.

## Why
After TR-7, 108,443 trending_items rows still got a new `seen_at` every day. The daily walk wrote only 10,244 of them.
The rest came from the hourly mirror's library refresh (mirror.ts step d): 240 dirty libraries a day were read to the
end with `walkLibrary({ full: true })`, which means `seen: "always"`, so every row of the library was stamped. Those
reads changed 1,449 rows and found 0 new ones. A seen-only update rewrites the row's tuple. The average row is 1.9 kB
with `raw` about 1.0 kB inline, under the TOAST threshold, so the JSON is copied too.
An item's `seen_at` is read only by two log counters, `countUnseenLibrary` and the full walk's unseen-trends count. No
filter, "new" mark, cleanup or UI reads it (KP1: nothing is hidden for being unseen).

## What changes
- `walkLibrary` takes `seen` (default: full → "always", else "stale") and `read` (a set filled with every id it read).
- The mirror's refresh passes `seen: "stale"` and counts what it no longer saw with the new
  `countUnreadLibrary(admin, p, lib, read)`. It has the same scope as `countUnseenLibrary` (source profile, handle,
  network, type, not deleted) and reads the ids in pages of 1,000 (`UNREAD_PAGE`, PostgREST's cap). It runs only after
  both libraries were read to the end; a failed or 404 library is left dirty and not counted, as before.
- The resumable full walk (reconcile.ts) is unchanged: "always" and its stamp-based counts, because its ids do not
  survive a resume.
- Restamps are spread: "stale" is due at 7 days plus `seenSpreadOf(id)`, a fixed share of 7 more days taken from the
  id (FNV-1a, whole minutes). One day's ~100,000 reads come due over the next week (about 10,000 to 15,000 a day), not
  all on the same day.
- Where the two counts differ: a row the refresh did not read but another writer (the webhook, or this run's trend
  recheck) stamped during the refresh. The stamp count left it out; the id count counts it, since the listing no
  longer holds it.

## Proof
- trending-store-golden 253 → 264 (section p):
  - the spread (range, whole minutes, 7,000 ids over 7 days at 800–1,200 each) and seenWrites at due − 1 min / due / 14 d;
  - the mirror's walk writes nothing for unchanged rows and collects every id;
  - the full walk still stamps every row, and an incremental walk stays "stale";
  - `countUnreadLibrary` over 1,203 rows reads two pages and counts the 5 unread, with deleted, another handle,
    carousel, telegram and another network all left out; it equals the stamp count;
  - exactly 1,000 rows take 2 requests;
  - the one differing case.
  Repin: n "8 days → re-stamped" becomes 14 days, since a row is now due after 7 days plus its share.
- trending-mirror-golden 102 → 103. Repin: c "libraries — the counts" unseen 1 → 2 (X2, which this run's trend recheck
  stamped under the frozen test clock; on a real clock the stamp count held 2 as well). New pin: the listed, unchanged L1
  keeps its old stamp.
- tsc 0, lint 0 errors, wan 7/7, build with no Turbopack warnings. view 2,134, feed, copy 94/97, ui 347/350 and
  library-viral are the same as main.

## To measure a day after the deploy
- Rows with `seen_at` within a day (108,443 on 12-08 06:5xZ).
- The mirror's "no longer seen (kept)" lines next to the days before.
- `pg_stat_user_tables` for trending_items: before = n_tup_upd 6,432,486, n_tup_hot_upd 2,184,610, n_dead_tup 265, n_live_tup 202,688 (12-08 07:09Z).
- 0 errors in the 24 runs.

Baseline (trending_sync, kind mirror): 24 runs a day, 240 libraries refreshed, "no longer seen (kept)" 21 / 0 / 29 on
12-05 / 12-06 / 12-07. Every run since 12-05 carries one standing error that is not this change's:
"trends: 1 refetches failed · -1004285810078:6383: not a readable item". The proof is "no error but that one".

## Merged 12-12 (squash 0385610, deploy green on both jobs), and its follow-up
- New baseline before the deploy, 12-12 13:11Z: n_tup_upd 6,956,727, n_tup_hot_upd 2,378,624, n_dead_tup 21,909,
  n_live_tup 212,872; rows with `seen_at` in the last day 110,233. Mirror days 12-08 to 12-11: 24 runs, 230–240
  libraries refreshed, "no longer seen (kept)" 12 / 12 / 11 / 0. One run on 12-12 also failed a seen-stamp write
  (`@itsskaylinn library: trending store seen: <!doctype html>…`, an HTML error page from the database's gateway); the
  library stayed dirty and was retried.
- Follow-up (the audit thread's read): trending-mirror-golden section k, 103 → 107. One library answers 404 on /reels
  and another answers 404 on /highlights after its reels and posts were read. Neither is counted or cleaned, both stay
  dirty, and the words name each one. Section f's failure throws into the catch and never reached this path. Planted
  fault: with the `failed` check skipped, the three k pins go red. Two comments updated: store.ts SeenStamp and the file
  header, reconcile.ts header.
