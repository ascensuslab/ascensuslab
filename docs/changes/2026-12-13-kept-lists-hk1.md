# 2026-12-13 · HK1 · History and Trending show their list at once when you go back

Daniel's yes came at 05:56Z on the card "Show History and Trending at once when you go back, like the Studio?". This copies the Studio's kept open answer (OP9 (vi), `docs/changes/2026-12-13-op9-kept-open.md`) and uses the audit's conditions for it.

**Why.** Measured on www, 1440, client-side returns (Library → back by the menu link; `b-results/ret-before-*.out`,
`/tmp/sp/ret.mjs`), ms from the press to the first row or tile:
- History: 638 after 10 s away, 880 after 60 s.
- Trending: 701 after 10 s, 1,440 after 60 s.

The page's code is already in the browser, and inside 3 minutes the page payload is too (PR 385). So the wait is the page's own read: one trip to Frankfurt plus the server's work.

**What.**
- `src/lib/keptList.ts` is a store of one kept answer per page. It holds one keeper (account + person, `keeperOf`; never "me" or "") and one query key, in memory and in sessionStorage (this tab).
  - It is taken once and cleared whatever it holds.
  - It is given only to the same keeper and key, under 10 minutes, and only when it passes the page's shape check.
  - Sign-out clears it and moves the store's epoch. A page left after that point (the sign-out's own navigation) keeps nothing.
- History (`history/historyKept.ts`, `useHistoryRuns`):
  - On leaving, the hook keeps its state at page scale 1, as plain JSON: the full read with its Realtime patches and live re-reads, the character index, and the batch figures. No read is made to keep it.
  - Its key is the page's first read (`/api/history/read?k=1&trash=1`, the boot's). Its time is the last pass's.
  - After Show older, or with only a kept paint on screen, nothing is kept.
  - At mount it is taken and painted one task later, unless a pass has already answered by then (a document load's boot read).
  - The paint starts the full read at once, as after the boot's read. The channel's own pass is then a live re-read.
  - While a kept list is on screen, every pass reads as a first one (`prev = null`). Its answer replaces the list, with no merge.
- Trending (`trending/trendingKept.ts`, `useTrendingView`):
  - On leaving, the held view for its query key is kept: every id the filters leave (gone ones out), the first 60 tiles drawn (the view's first page), the numbers, the character, asOf, the order and the source.
  - The first reload of the page takes it and paints it one task later, unless the fresh view is in by then.
  - While it shows, the hook is "reloading", so no refresh, ring or next page runs on it. The fresh view replaces it.
- Both pages take a kept paint down when the fresh read fails or is not in after 10 s, and then say why, as without it. A late answer then shows. Writes are not touched.

**Pins.**
- `npm run kept-lists:golden` (66 checks):
  - (a) the store;
  - (b) History's form, round trip and key;
  - (c) Trending's form and cap;
  - (d) `useTrendingView` by behaviour under a real React 19 client render: kept on leaving, painted on return while the read runs and then replaced, never painted when the answer is in hand, not for another keeper or key, taken down on a failed read and after 10 s, nothing kept after sign-out or after a kept paint nobody read;
  - (e) the wiring of both hooks and of sign-out.
- REPIN `history-ui` EB7: a second `earlyFirst.current = true`, the kept paint's, only when no pass has started.
- Plants: 28 of 28 red (`/tmp/sp/plants-hk1.py`).

**Checked locally** (built app, the walk account):
- A History return drew its first row 44-46 ms after the press. A Trending return drew its first tile at 58 ms (its view faked, answering in 400 ms).
- One fresh read per return.
- The painted text equals the first visit's, and so does the text after the fresh read.
- Kept sizes: History 361 kB and Trending 71 kB (stringified).
