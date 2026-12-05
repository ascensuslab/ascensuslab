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
