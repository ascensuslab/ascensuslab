# OP6 · Trending loads on scroll — PR 1: the view on the server (2026-12-07)

Bartolic's word, decision card in the audit thread, 12-07 14:21Z: **« Load on scroll »** — "Trending opens with the first
tiles and loads more as you scroll. Counts and Status filters come from the server." Brief:
`/mnt/project-files/audit-1207/op6-trending-on-scroll-brief.md`. Three PRs: (1) this one, the server read, called by
nothing yet; (2) the tab switches to it (after the redraw slice OP3 merges — same files); (3) a profile's library.

## Why
Measured live 12-07 (admin, after wave 1): a return to Trending takes 6.3–7.5 s to its tiles (cold 9.4 s), 17 `/api`
calls, 22,755 DOM nodes. The cause is one design choice: the browser needed EVERY row of the kind, because the filters,
the per-character Status, the counts and the option lists were all computed there. The kind is small (reels 599,
carousels 87 on 12-07); the wait is the dozen sequential page reads and 1,000 tiles drawn.

## What this PR adds (nothing calls it yet)
- `src/lib/trending/view.ts`: `viewOf` (pure — the page's own functions over the kind) and `readView` / `itemsOf`.
- `GET /api/trending/view` (ids in order + the first page's full items + the summary) and `GET /api/trending/view/items`.
- `stored.ts`: the light `index` read (`LIGHT_KEYS` as JSON paths, `lightItemRow` → the one reader `itemOut`, today's
  filters and order) — 5 ms in the database for 599 reels; ≈ 430 kB of JSON instead of 640 kB (no media, no caption).
- `source.ts`: `TrendingIndex` / `TrendingIndexSource` / `hasIndex` (beside the other optional source interfaces).
- `trendingModel.ts`: `passes`, `filterRows`, `todoCount` take an optional `now` (one clock for every date test).

## Why ids and not a cursor
The order stays the same for the whole visit (an offset cursor over a re-read order skips and repeats rows when a trend
arrives); "1 hidden", Select all and the Lightbox's steps past the loaded tiles become exact; each later read is
stateless (no per-instance order cache to miss on Vercel). The next tiles are a GET (`?ids=`), not a POST: the account's
event log (`apiRoute.ts`) notes every POST as a write — `team-golden` X caught it.

## Proof (before the tab switches)
- `npm run trending:view-golden` 1,958/1,958: (a) the light row reads as the full row in every field but media and
  caption; (b) 1,584 combinations (kind × all six sorts × Status × none / A / B / unknown character × 11 filter sets) —
  tiles, order, To do · N, tracked / recreated, regions, tags, Added by, the kind's count = the page's computation over the
  full items, incl. marks through the trend key and through the post's URL, done only through models_done, the agency's
  "done", no stats, same-second ties; (c) an unordered source (agency / mock): the page's own sort. Checked sensitive: a
  light row without `stats` → 299/1,958; without `original_url` → 194/1,958.
- `scripts/trending-view-parity.mts <account>` on the live store (read-only SQL through the Management API; prints
  counts only): reels 599, carousels 87, 6 characters, 239 marks → **1,152 combinations (744 with tiles), 0 differences**.
  The HTTP and session layer gets its check in PR 2's logged-in walk.
- Allowed difference from today, none hit: a kind over 1,000 rows would now be counted whole (today the page stopped at
  1,000). Both kinds are far below.

## Gates
tsc 0 · lint 0 errors · wan:golden 7/7 · goldens: identical to main except the new suite (92 → 93; the same 29 fail) ·
build clean. No migration, no paid call.
