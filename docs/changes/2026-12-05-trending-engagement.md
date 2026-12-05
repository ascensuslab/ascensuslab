# 2026-12-05 · EN1 · Engagement in the Trending Hub (views, likes, comments … and a Sort)

**Ask (Adam, owner).** The agency CRM's Trend Hub already shows each reel's views, likes, comments, shares, saves, engagement
rate, the author's followers, views ÷ followers and the posted date, and sorts by most views / most likes / best engagement.
The Lab's Trending Hub should show the same.

**The contract (CRM side, built in parallel by the agency agent).** Every exported item — `GET /api/v1/trending`,
`/api/v1/trending/{id}`, a profile's reels / posts, `/api/v1/sync`, and the `item.created` / `item.updated` webhooks — carries
`stats: { views, likes, comments, shares, saves, followers: number|null, posted_at: string|null, engagement_rate: number|null,
measured_at: string|null } | null`. `engagement_rate` = (likes + comments + shares + saves) / views, 4 decimals. Refreshed
hourly for an item's first 10 days (so `item.updated` brings new numbers).

**Decision: no column, no migration.** `trending_items.raw` already keeps the agency's row as received, and every read
(`stored.ts itemOut`, the agency source, the libraries) goes through `shape.readItem(raw)`. So:
- `types.ts` — `TrendingStats`; `TrendingItem.stats?` (absent = none sent).
- `shape.ts` — `readStats` (a count kept when finite ≥ 0, a date when it parses, the rate when finite ≥ 0; nothing measured →
  null); `readItem` carries `stats` only when sent; `sameStats` (compares the read values — jsonb reorders keys).
- `store.ts` — the writer reads `stats:raw->stats` back (`ITEM_STATE_COLS`) and new numbers count as a change in `planItem`:
  without it an hourly refresh on the same `updated_at` and the same etag was "seen" and `raw` kept the old numbers.
  Known rows still never ring the doorbell (RT1 rule) — the page's poll / next load shows the new numbers.
- **Needs on the CRM side:** the item's `etag` must change when its stats change (the webhook drops an `item.updated` whose
  etag we already hold before the writer runs, and `/sync` refetches by etag).

**The UI** (`trendingModel.ts`, `TrendingReels.tsx`, `TrendingFilter.tsx`, `TrendingPage.tsx`, `trending.css`):
- `ReelRow.stats` = `statsOfItem`: the CRM's numbers, the legacy top-level `views` filling a missing views; the rate is the
  CRM's, else computed when the four counts and views are known.
- **The tile**: one mute line (play · heart · bubble glyphs — no emoji, DESIGN.md) with views · likes · comments, compact
  (`countShort`: 121K, 4.1M), the full numbers in its tooltip; under the handle on Trending / Saved, beside the date in a
  profile's library. A number not known is left out; none → no line.
- **The lightbox Info**: Views, Likes, Comments, Shares, Saves, Engagement (9.4%), Followers, Views ÷ followers (2.5×),
  Posted (1 Dec 2026) — each only when known, between Region and Status. The phone caption's views as before.
- **Sort** (a `Drop` like Tags / Added by; the phone sheet's chips): Newest (default, never in the URL) · Most views · Most
  likes · Best engagement — `?sort=views|likes|engagement`, on the Trending tab and in a profile's Reels / Posts (not
  Highlights). Client-side over the loaded rows (Trending reads up to 1 000 at once); a reel without the number goes last,
  newest first among them. The phone's Filter badge counts a Sort. The Studio's Trending source gets it through the same Hub.
- `OriginalBox.originalLbItems` reads the stats too (the original's lightbox).

**Gates.** `npx tsc --noEmit` 0 · `npm run lint` 0 errors (41 warnings, none in these files) · `trending:ui-golden` 290/291
(+14 EN1 checks; the one failure is (p)'s `onPaint` regex, already failing at d9b3c0d4 — the line changed in ea6662fa) ·
`trending:store-golden` 217/217 (+9, section (l)) · `trending:mirror-golden` 102/102 · `wan:golden` 7/7 · `npm run build`
clean. `trending:copy-golden` 94/97 as on d9b3c0d4 (DM's Studio paths — not this slice). No logged-in walk (no Playwright
on this clone); the tile and the lightbox rows are checked as rendered markup in the golden.

**Migration?** None. Nothing for Daniel to apply.
