# OP8 · History's old batches read in one round (2026-12-07, overnight)

Measured on live 5f706cb (audit `walk-results-3.md`): History's rows showed 2.5 s after the click, 1.6 s of it in
`fetchBatchAggs` (`components/history/batchAggs.ts`). After `bulk_batches` it drained the old batches' generations
through `pageAll` one page after the other (three pages: 612, 463 and 6 kB of JSON), and History draws nothing until
the last lands.

`lib/pageAll.ts` gets an optional `ahead` (default 1 = the sequential read; every other caller unchanged). With
`ahead` n it asks pages k … k+n−1 at once, joins them in page order and stops at the first short page: the same rows
in the same order (`aggregateGens` depends on the order: thumbs, the newest carousel per item), no page asked twice,
`maxPages` kept, a failed page (data null) ends the read there as before, and a page that throws throws only when the
sequential read would have asked it. `fetchBatchAggs` passes 3. Cost: up to 2 extra empty requests per read.

**Checked:** `npm run page-all:golden` 40/40 (0, 1, 999, 1,000, 2,100, 3,000, 3,500 rows = the sequential list,
requests counted; maxPages; a null page; a throwing page; the caller). wan:golden 7/7; history-ui 103/103 and
carousel-bulk 75/75 (the goldens that read these files), the same as main. tsc 0, lint 0, build clean.
**Production data** (service key, the newest 54 unarchived batches, 2,184 rows): the ahead-3 read = the sequential
read row for row, `aggregateGens` equal; 1,538 → 566 ms. **Walk** (local production build vs live, admin): the three
pages now go out together and all land 800 ms after the first starts (live: one after the other, 1,578 ms); /history's
text identical to live; 1440 light, dark, 390: 0 console errors.
