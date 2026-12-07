# OP6 · Trending loads on scroll — PR 2: the Trending tab (2026-12-07)

Bartolic's « Load on scroll » (audit thread card, 14:21Z); overnight go 15:32Z. PR 1 (#225) put the view on the server;
this PR switches the Trending tab to it. Brief: `/mnt/project-files/audit-1207/op6-trending-on-scroll-brief.md`.

## What changed
- `components/trending/useTrendingView.ts` (new): the tab's data. Key = the page's own query (`trSearch`: kind, sort,
  every filter, the character). `GET /api/trending/view` → the ordered ids, the first 60 items, the numbers; the next 100
  on scroll (`/view/items`). A new filter keeps the last tiles on screen (dimmed, `aria-busy`) and re-filters them at once
  until the answer; an older answer is dropped (AbortController). The live merge keeps its triggers (doorbell 1.5 s / 6 s,
  3-minute poll while visible, the shared tab-return refresh, the Studio pane shown again, `active` off = none of them) and
  re-asks the view with `since`: numbers replaced, tiles keep their places (a gone one leaves, a new one at the end), the
  held items that changed (`changed` in the answer) read again in place; an unchanged item keeps its identity (OP3's
  memoized tiles do not redraw).
- `components/trending/viewModel.ts` (new, pure): `keptOrder`, `loadedCount`, `nextToLoad`, `drawable`, `withFresh`.
- `TrendingPage.tsx`: the Trending tab's To do · N, tracked / recreated, Region / Tags / Added by choices, both kinds'
  counts and the summary line's count come from the view's `summary`; no read-ahead to 1,000 (`cap` 0 on this tab); the
  Lightbox reads the next tiles when it steps within 4 of the held end; Select mode reads every tile of the view (Select
  all, « 1 hidden » and the count stay exact). `useKindTotal` and the extra count read are gone.
- `useTrending.ts`: now a followed profile's library only (PR 3 moves it to the same contract); the Trending branch, its
  poll, its doorbell and `useKindTotal` removed.
- `lib/trending/view.ts`: `since` → `changed`; the first page's three reads (items, copies, saved) side by side.

## Proof (local `next start` of main 3a6870c and of this branch, same live database, admin via a one-time link)
Header text (both rows) and the first 60 tile ids, main vs branch: **identical** for 4 filter sets — default; Carousels
· All; a character · Done · Most viewed; a character · To do · Recently added · month. `trending:view-golden` 1,983/1,983
(adds the browser side: places kept, prefix, next read, identity, re-filtering the held prefix keeps the server's list).

| /trending, return from /history (local, US container → eu DB) | main | branch |
| --- | --- | --- |
| first tile | 1.1–1.5 s | 1.3–1.4 s |
| every read done | 4.7–5.1 s | 1.3–1.4 s |
| `/api` requests | 12 | 5 |
| long tasks / blocked | 9–11 / 291–358 ms | 0 / 0 ms |
| DOM nodes | 22,753 | 2,557 |
| tiles in the DOM | 593 | 60 (then 100 per scroll) |

The first tile is gated by the slowest first read on both (main: `/api/trending/profiles`, branch: the view); live, the
view answered in 0.78 s from a US client (PR 1 check). Scroll 60 → 360 in three ends; the Lightbox from tile 57, eight
steps right → 160 held; Select mode → every tile held (591). Console: 0 errors except `/api/trending/copy-run` 500 on
opening the Lightbox, identical on main locally (the container has no provider config). Nothing pressed that spends,
saves or deletes.

## After the review (audit thread, 16:05Z)
- Select mode reads the whole view only while no read failed (`wantsWhole`): a failing items route = one batch of 4
  asks, then the error stands (was: asked again at once, without end).
- While a new view is read the header and the filter row keep the last answer's numbers (`summaryWhileRead`; a Type
  switch swaps the two kinds' counts), the count line is blank until the answer, and the page never says
  "Nothing here" over a pending view. Walk: Reels → Carousels sampled every 40 ms: no "Nothing here", numbers kept.
- A grid that does not fill its scroller reads on by itself (`shortOfScreen`, folded into the page's one reading effect:
  `read.auto` is never true on the Trending tab, so the two conditions never both ask): 1080 × 1920 at 9 columns → 160 tiles
  without a scroll, then it overflows and stops.
- `since` reads 5 s back (`changedSince`, VIEW_SINCE_OVERLAP_MS). `trending-view-golden` 1,994/1,994.

## Gates
tsc 0 · lint 0 errors · wan 7/7 · goldens identical to main except trending-view (93 suites) · build clean.
