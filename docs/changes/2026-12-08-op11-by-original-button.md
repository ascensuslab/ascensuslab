# OP11 · All generations › By original: no button inside a button (2026-12-08)

**Found** while walking PR 268: `OriginalsView`'s tile was a `<button>` holding `UsesBadge`, itself a `<button>` (with
`pointer-events:none` in that place). Invalid HTML, and React's hydration warning ("button cannot be a descendant of
button") on every open of By original.

**The change** (`OriginalsView.tsx` is thread D's folder; D's open work does not touch it): the tile is one box
(`div.og-tile`, keeping `data-og-original`) with two sibling controls: `button.og-open` covering the tile (the media and
the handle, `onOpen`) and the badge, which is now a real control again (the `pointer-events:none` rule goes). CSS: the
box keeps size, corner, ring and background; the open button is `inset:0`. Its keyboard ring is an `::after` above the
picture (`inset 0 0 0 2px var(--m-ink)`): a ring on the button itself is painted under the picture and cannot be seen
(the audit's render test, review-272-ring-test.cjs). Looked at with Tab at 1440: a dark 2 px ring inside the tile. Same look otherwise.

**Pins.** `feed-ui-golden`: the tile's markup (a div box, the open button closes before the badge, one `<button>` in the
tile, no `pointer-events:none` on the badge, the `::after` ring and no box-shadow on the button) — red on main's markup. `history-ui-golden` B18: PR 270's retry flags
(the catch marks a failed aggregates read; the next good read clears it and bumps `aggTry`) — asked by the audit's
read of 270; each flag removed turns it red.

Walk (dev, production data, admin; 1440 light + dark, 390): By original lists 539 originals; 0 `button button` in the
page; the badge opens the original's view, and so does Enter on the focused open button; the outputs read 200. The
nested-button warning is gone; the one console line left is the dev server's 502 from `/api/trending/*` (not a fault).

Gates: tsc 0 · lint 0 errors · wan:golden 7/7 · feed-ui 327/328 (the one failing line as on main) · history:ui 113/113 ·
build clean.
