# ST2 · The Studio's Trending draws the Hub's card (2026-12-12)

**Ask (Adam, screenshot):** the Studio's right panel, source Trending (Trending Hub / Profiles / Account types), still
showed the old reel card — no ↗ / ↘ multiplier badge, views and likes as a cut line under the picture next to the date
(« ▷ 46.2M ♡ 2.… ») — while the Trending Hub page shows the new one (the tier-coloured badge top-left with its hover
tip, views / likes / comments stacked bottom-right on the media, @account + Open original under it).

**Cause:** the Studio's panel is the Hub itself (`TrendingHub` with `embed`, ST1 — same data, same server order: TO1's
`viral_multiplier`, LV1's library slices), but the grid was told `mix={url.ofm || embed ? null : tileClock}`: MX1b kept
EN1's tile in the Studio (its narrow pane, OG2's Done by bottom-left).

**Fix:**
- `TrendingPage.tsx`: `mix={url.ofm ? null : tileClock}` — the Studio's right side gets the mix tile on every view
  (Trending, a profile's library, Reels and Posts/slides; Profiles and Account types have no reel cards). Same
  component, same CSS (`trending.css` mix section) — nothing duplicated. The badge's hover tip is the Studio's own
  `HoverTips` (StudioPlay mounts it).
- `hub.css` (Studio only): OG2's « Done by <her> » keeps the bottom-left corner (Trending's mark now sits in the numbers
  column, so the tag no longer lifts to 32), the numbers column moves up above it (35 desktop, 68 on the phone above the
  tag and the +), the phone's + stays in its corner.
- Kept: drag into the bar, the phone's +, the lightbox's « Put in the bar », Select's « Put N in the bar », OG1's use
  badge (bottom-right, the numbers above it — MX1b's rule), the library's under-row (date, Open original, download).

**Other places:** Saved already draws the mix tile (MX1b). No other page draws the Trending reel card
(`TrendingGrid` only lends `MediaStill`; PickSheet / By original are poster pickers without numbers).

**Checked:** `trending:ui-golden` — MX1b repinned (the Studio gets mix), new ST2 check (no overlap: Done by, the
numbers column, the phone's +); 347/351, the 4 failures are the same 4 as on main before the change. tsc (only the
known `mediabunny` types), eslint clean.
