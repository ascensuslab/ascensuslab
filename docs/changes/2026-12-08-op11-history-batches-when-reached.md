# OP11 · History reads an old batch's figures only when its list reaches it (2026-12-08)

**Why.** Every History open (and every full re-read) ran `fetchBatchAggs(40)`: the 40 newest Bulk batches plus ALL their
generations' aggregate columns. For the team account that is 2,013 rows, ≈ 500 kB of JSON (58 kB gzipped on the wire,
3 parallel requests, 85 ms in the database), and on that account every batch is older than History's first screen
(newest batch 2026-11-01; 929 newer runs), so `mergeRuns` cut them all and nothing of it was drawn.

**The change.**
- `batchAggs.ts`: `fetchBatchAggs` splits into `fetchBatchList(limit)` (the batches' own rows, ≤ 40) and `aggsOf(ids)`
  (the same paged aggregate read, `pageAll(…, 1000, 20, 3)`, for the given ids; an id with no rows gets the empty one),
  plus `withAgg`. No other caller had `fetchBatchAggs`.
- `historyModel.ts` `holdUnreadBatches(runs, read)`: given `mergeRuns`' answer, the list is cut just before the newest
  batch whose figures are not in yet (no batch shows empty counts, nothing older shows out of order) and `want` names
  every unread batch on the merged list, read in one go.
- `useHistoryRuns.ts`: a read takes the batch list (on a full read or while a batch runs, as before); an effect reads
  the aggregates of `want`; a full or live read refreshes the figures of the batches already shown. A failed aggregate
  read sets the page's error; the next good History read asks it again (`aggTry`). `aggsOf` answers every asked id
  (`aggsFor`: a batch with no generations gets the empty figures), or History would wait at that batch for good.
- A failed batch-LIST read now fails the History read like the other sources (it used to list no batches silently).

**Measured** (dev on production data, admin, 1440): History open — before 3 aggregate reads, 58 kB gz; after 0.
"Show older" ×4 (≈ 1,270 runs, the list reaches 11-01): 3 aggregate reads (32 kB gz) then, 11 batch rows drawn with
their figures ("110d · Carousel · Nano Banana · Katzu · 16 finished · $1.77").

**Pins.** `history:ui-golden` B9–B17 (112/112; B15–B17 after the audit's read: `withAgg`, `aggsFor` answers every id,
the hook draws with the figures and MERGES each read into them, the retry wiring): nothing read → cut before the batch, it is `want`; read → whole list;
a list without a batch → unchanged, nothing to read; two batches, the newer unread → cut at it, only it; both unread →
both in one go; the hook's wiring (list read, `holdUnreadBatches`, `aggsOf(want)`, the refresh of shown ones, no
`fetchBatchAggs`). A planted fault (cut one row later) turns 3 checks red; each of: empty rule dropped in `aggsFor`, `withAgg(b, undefined)`
in the hook, a read that replaces instead of merging, `withAgg` ignoring its figures — turns 1 red. `page-all-golden` repinned: the read-ahead
moved from `fetchBatchAggs` to `aggsOf` with the same `1000, 20, 3` (40/40).

Gates: tsc 0 · lint 0 errors · wan:golden 7/7 · search 63/63 · carousel-bulk 75/75 · build clean · walk 1440 light +
dark, 390: 60 rows, 0 console errors. (One of five deep "Show older" walks logged 502s from the dev server; a rerun
was clean, no 5xx.)
