# TH-AC1 · Followed profiles › « All content » (2026-12-06)

Adam: the CRM's « All content » view, in the Lab — every Reels (or post) of the followed profiles of a market in one
sorted grid, beside the profile cards.

**Server** (commit `3ea664e5`): `GET /api/trending/profiles/feed` (`src/lib/trending/feed.ts`, `stored.ts feed`, the
route) — one order over the selected profiles' libraries, page by page; contract in `docs/TRENDING.md` « All content ».

**UI** (this commit):
- The switch top left of the Followed profiles tab's filter row: « 👤 Profiles · N » ∣ « 🎞 All content » (N = the
  profiles shown). A pushed view each (`view=profiles` ∣ `view=content`), so Back / refresh keep it; the side is kept in
  localStorage `rs.trending.followed` and the Profiles tab opens on it. Network + Region carry over both ways.
- All content = a library grid (`TrendingReels library`) with a library's bar: Network, Region, Reels ∣ Posts, Status
  (To do / Done / All for the character), Character, Sort (Reels: Newest · Trending · Most views · Most likes · Oldest —
  default Trending as a library; Posts: Newest · Most likes · Oldest), Posted; grid size, Select + Download (+ Recreate),
  the same lightbox. The Lab's sort words are kept (Newest = the route's `newest`); Oldest is new, for this view only.
- Paging: `useAllContent` reads 48, then 100 a page by `next_cursor`, appended in the server's order (each
  `<network>:<handle>:<id>` once); read on by itself to 300 and while the filters leave < 48, more on scroll. The server's
  order stands when `sorted` is the Sort asked (only filtered here).
- Each card's chip (face · network glyph · @handle) opens that profile's library (network named; kind / status /
  character / Sort / window carried); its crumb reads « ← All content » and returns with the filters; the loaded list
  is kept and its scroll put back. The Profiles grid's own back link is unchanged.
- No highlights. 503 (no stored feed on this server) → « All content isn't available on this server. »; a failure →
  the message + Reload; nothing loaded under the filters → « No Reels from these profiles yet » / « Nothing here ».

**Files**: `TrendingContent.tsx` (new: switch, bar, phone sheet, chip), `TrendingPage.tsx`, `trendingModel.ts`
(`view=content` URL state, sorts, merge, chip → library), `useTrending.ts` (`useAllContent`), `TrendingReels.tsx` (a
line on top of a library tile), `trending.css`.

**Gates**: tsc 0 · lint 0 errors · `trending:feed-golden` (+14 UI checks) · `wan:golden` 7/7 · `trending:store-golden` ·
`trending:library-viral-golden` · `trending:ui-golden` 329/330 and `trending:copy-golden` 94/97 as on main.

No migration. Not verified on screen (no dev server / walk in this slice).

**TH-AC1b (2026-12-06)**: in production the store's whole-list read timed out (Supabase 57014 after ~8.8 s: 500 profiles,
~133k Reels, ~34k posts) and TH-AC1 was reverted; the order (and the profiles) now come from the CRM's
`GET /api/v1/profiles/feed` (`agency.ts agencyFeed`), the page's items from the Lab's store by id (`stored.ts feed`) —
1 CRM call + 2 parallel store reads a page; the window asks the CRM's `period=30`.
