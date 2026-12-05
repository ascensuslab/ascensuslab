# 2026-12-05 · MX1 · The mix tile (preview behind `?tile=mix`): EN1's tile with OF1's numbers on the media

**Ask (Adam, owner).** After seeing EN1 (default) and OF1 (`?tile=ofm`): a MIX. EN1's tile as it is — the username stays
BELOW the video — with OF1's stacked numbers on the media and OF1's « ↗ 192x » top-left. `?tile=ofm` keeps working as is.

**Decision: a second value of the same URL flag.** `?tile=mix` on `/trending` (Trending tab, a profile's Reels / Posts) and
`/saved`. `trendingModel.ts`: `tileFlagOf(sp)` → `"ofm" | "mix" | null`; `isOfmTile` = `tileFlagOf(sp) === "ofm"`;
`withOfmTile(qs, flag)` keeps whichever is on (`true` still means ofm); `readUrl` gives `mix: true` (never with `ofm`). Both
pages' `to()` keep the flag on every rewrite (`withOfmTile(q, tileFlag)`). No storage, no setting. Without the flag the
markup is EN1's byte for byte.

**The tile (flag on)** — `TrendingReels.tsx` (`mix` prop on the grid and the tile; `MixTopLeft`, and OF1's ↗ badge and
stacked numbers now shared as `BigBadge` / `OfmStats`, same markup), `trending.css` (end of file, `.tr-cell.mix`, `.tr-x-*`):
- EN1 unchanged: region + « added by · date » top-left, the length top-right, the network glyph bottom-left, the hover box,
  Saved's bookmark and who-saved tag; under the media @handle + « ↗ Open original · site » (a library: its caption + row).
- Gone: the small ▶ ♡ 💬 line under the handle (both the default block and a library's row).
- Bottom-right: OF1's stacked views / likes / comments badges (`.tr-o-r` / `.tr-o-p`, the full numbers in the tooltip, sized
  by the tile's width — the cell is the container); Done / Queued sits under them in the same corner.
- Top-left, under the region / who-added row: OF1's « ↗ 661x » (`stats.viral_multiplier`, tooltip with the median); Sort =
  Best engagement → the rate « 2.6% » with the formula tooltip; no value → no badge. Our character's chip goes under it
  (same stack). With no region row the stack takes the corner and steps aside for the select box like the row does.
- Hover play, hold, paint, Select, Saved's drag and the lightbox: EN1's (nothing pressable added on the media).
- `ofm` and `mix` together: ofm wins (cannot happen from the URL).

**Gates.** `npx tsc --noEmit` 0 · `npm run lint` 0 errors (41 warnings, none new) · `trending:ui-golden` 310/311 (+7 MX1
checks; repin: OF1's « the pages » check reads `tileFlag`; the one failure is (p)'s `onPaint` line, failing since ea6662fa,
as EN1/OF1 noted) · `trending:store-golden` 218/218 · `trending:mirror-golden` 102/102 · `trending:copy-golden` 94/97 as
before (the Studio links, not this slice). No logged-in walk on this clone (no Playwright); the markup is pinned in the golden.

**Migration?** None.

## MX1b (2026-12-05) · the use badge off the numbers; the mix tile is the default (validated by Adam)

**Ask.** Live, `?tile=mix`: OG1's use badge « ✦ 2 » (the page's button over the media, bottom-right) covered the comments
badge (« 💬 68 », @chloeicutiee). Then Adam validated the mix tile for everyone: the default, no flag.

**Decision.** (1) No overlap, CSS only in `trending.css` (OG's `originals.css` untouched; the badge is a `<button>`, it cannot
go inside the tile's): mix — the badge takes the bottom-right corner (7 px; phone 6) and the numbers + Done / Queued column
moves up above it (`.og-wrap:has(>.og-uses) .tr-x-br` bottom 35 / 34): one right-aligned column, views · likes · comments ·
Done / Queued · ✦ n. `?tile=ofm` overlapped too (the badge sat on the stacked numbers / sound line): there it goes top-right
under the action icons (top 33, phone 38) and the top-left stack keeps 50 px clear of it. (2) Default: `TrendingPage` passes
`mix` unless `url.ofm` or `embed` (the Studio's right side keeps EN1's tile — its narrow pane and OG2's Done by tag);
`SavedPage` unless `tileFlag === "ofm"`. `?tile=ofm` stays a preview; `?tile=mix` is a no-op alias (still read and kept).
A square-crop tile under ~170 px with Done / Queued AND a use badge is tight (the column reaches the top-right corner).

**Gates.** `npx tsc --noEmit` 0 · `npm run lint` 0 errors (41 warnings, none new) · `trending:ui-golden` 311/312 (MX1's pages
check repinned to the default; + « MX1b no overlap »: the offsets read as numbers from both CSS files, the badge a direct
child of `.og-wrap` on both pages; the one failure is still (p)'s `onPaint`) · `saved:golden` 224/224 · `originals:golden`
all · `trending:store-golden` 218/218 · `trending:mirror-golden` 102/102. `npm run build` not runnable in this worktree
(Turbopack refuses the symlinked `node_modules`); the Action builds it.
