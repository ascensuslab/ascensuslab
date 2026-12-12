# SP-W5 6 · Trending's view read starts with the document (early boot) (2026-12-12)

Trending is the page Bartolic opens most (the strip's first tab, the app's home, where a sign-in lands). On www (2 cold
loads, 12-12) the HTML ended at 0.79–1.39 s but its slowest read, `GET /api/trending/view`, only left at 1.05–2.25 s,
after the page's scripts; the read itself is 0.21–0.33 s on the server (Server-Timing, SP-W5 4). History's early boot
(OP11, `lib/early/historyEarly.ts`) is the shape copied.

## What changed
- `src/lib/early/trendingEarly.ts` (no dependencies): `TRENDING_EARLY_BOOT`, an async inline module in the root layout
  beside the Studio's and History's. On `/trending` with **no query** it builds the page's own key: the Trending tab's
  `trSearch` for an empty URL names only the character, the last one this browser kept (`TRENDING_CHAR_KEY`, read as
  the page reads it: a value other than "all"), else "all". It keeps the key and its start time, then starts the same
  GET (`trendingViewUrl`, the one builder of the hook's reads and the boot's). It never throws or rejects (any failure
  → null). A URL with a query: no read (that key is the page's to build).
- `useTrendingView` reload: `earlyViewOr(takeTrendingEarly(k), …)`. The take is once (taken mark first, keys cleared
  whatever was there); used only for the same key, under 10 s, and a clean view shape (ids, items, summary); else the
  page's own read, as before.
- `TrendingPage`: the views' keys wait for the page's kept choices (`prefsRead`). Before, a browser with a kept
  character asked a first view for "all" and then its real one (the first one aborted, the server still computed it);
  now the first key is the right one, the one the boot read. `CHAR_KEY` is the boot's `TRENDING_CHAR_KEY`.
- Sign-out drops it (`AccountMenu`, beside the Studio's hint).
- `view.ts`: the indexOf docblock back above indexOf (SP-W5 4 had pushed it above the timing block).

## Checked locally (dev, the real page, a real view answer served for the view URL)
Plain `/trending`: one view request, leaving at 490 ms (the last script request at 735–770 ms), 60 tiles drawn. A kept
character: one request, `character=<id>`, at 396 ms. `?status=all`: no early read, the page's own one request at 833 ms.
Without a served answer (the local mock answers 502): the early gives null, the page reads itself.

## Pins
`npm run trending:view-golden` (h), red on main: the boot run in a VM over kept values (none, "all", an id, a value
with `&`/space) builds the page's key and URL on the same inputs (`trSearch(readTrUrl(…, kept))`); no read with a query,
another path, no fetch, or after the take; never throws or rejects; the take's once / same key / 10 s rules;
`earlyViewOr`'s shape check; one URL builder; the wiring (layout async module once, ahead of every plain inline script;
the hook; the page's `prefsRead` keys; the shared storage key).
