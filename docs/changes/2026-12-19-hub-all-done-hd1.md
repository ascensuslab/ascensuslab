# HD1 · Trending Hub Status: All · To do · Done, and made = Done — 2026-12-19

**Asked (Adam, 12-19):** the filter order All, To do, Done, All selected by default. A Reel or photo that has been made
(the small ✦ mark at the bottom right of the card) goes to Done by itself and still shows in All; To do = not made yet.
Reuse the existing "made" detection; keep the manual Done.

## What changed

- `trendingModel.ts`: `STATUS_ORDER` = all · todo · done; `TR_DEFAULTS.status` and the URL's default = `all` (`trSearch`
  writes `status=todo|done`, All as nothing; the phone's Filter badge counts a Status off All). `statusOfRow`: Done =
  done by hand (as before) OR made (`ReelRow.made`). Under All characters it is now retired OR any of our Done marks OR
  made for anyone (before: the agency's status alone, while the tile already showed our Done mark).
- `lib/trending/made.ts` (new, pure): `runsOfItems`, `madeOfItems` (the ✦ badge's runs — `lib/originals.ts runsOf`,
  the post's other id included, UB1 — with ≥ 1 finished output, `madeOutputs.ts`), `isMadeFor`, `readMadeById`,
  `mergeMade`. No second rule: the same rows and the same count as the badge.
- `lib/trending/madeServer.ts` (new, server): the account's uses (the browser's query, by account), push posts from the
  list then `originalItems`, `countOutputs` for the list's runs; kept 30 s per account; fails soft (nothing made).
- `lib/trending/view.ts`: the uses start beside round 1, `made` (new timing part) once the list is known; `viewOf` /
  `libraryViewOf` take it; the answer carries `made`. All content's feed route answers its page's `made` too.
- Browser: `useTrendingView` holds the answer's `made` (kept view too), `useAllContent` merges the pages',
  `TrendingPage` passes it to `reelRowsOf` so the held tiles re-filter the same way. The manual Done / Retire untouched.

## Gates

`tsc` clean but for the `mediabunny` modules missing from the shared node_modules (unrelated) · lint · goldens
`trending:ui-golden` 360/360 (repins: tests that relied on the To do default now name it; All characters' rule; new HD1
checks), `trending:view-golden` 2435/2435 (the `made` timing part), `originals:golden`, `trending:feed-golden` green.
Not done: a logged-in walk and the live view's timing with real data.
