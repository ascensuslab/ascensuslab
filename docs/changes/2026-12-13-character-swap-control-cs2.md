# CS2 · Character swap's Control, Motion control's way — 2026-12-13

**Asked (Bartolic, 12-13 11:45Z, project thread):** "don't actually hide character swap yet … Instead of match body
pose, do just like, do the same thing we did with motion control where we show the preview of how it looks … the user
interface should be very similar to what we have for Motion Control, just made for images". (The hide of 11:34Z was
stopped before any push; its patch is kept in the project files, `character-swap-hide-csh1/`.)

## What changed

- The foot's first row is **Control** — the Studio's dropdown (`Menu`), as Motion control's: **Depth map** (= Pose
  match), **Room only** (= Body match). No Both (Bartolic 12:01Z: "just do either not both option"): one Control, one
  match per press; a draft kept with both opens on Depth map. The open list shows the hovered option's picture beside
  its map; no Body · Pose buttons, no ⓘ, no hint line.
- Underneath it is still Match: `SWAP_CONTROLS`, `swapControlOf(matches)`, `matchesOfControl(pick)` in
  `lib/studio/characterSwap.ts`. The draft (`matches`, now always one), the press, the stamp and the run are the same.
- Previews: `public/previews/character-swap/{depth,room}.jpg` — one reel frame from a Body match run of 12-11 (its
  own depth map and room-only map, 280 × 498 per panel like Motion control's). No paid call.
- `Menu`'s `preview` takes a still picture too (`{ image }`, `MenuPreview` in `blueprints/bits.tsx`); the picture keeps
  its shape when the list is narrower.
- Names follow: the try's tag and the strip tile's hover say "Room only" / "Depth map" (`controlNameOf`); the Meta prompt
  step's line too (`MATCH_LINES`); the Engine menu's step row "Room only (its Control)". `toggleMatch` (the buttons') removed.

## Not changed

The workflow, recipe, templates, prices, the video Character swap (off), Describe & generate.

Gates: tsc 0 · lint 0 errors (4 warnings on main) · character-swap 300/300 (CS2 checks replace MS1's toggle) ·
character-swap-video 225/225 · describe 76/76 · studio:play 140/140 · happywan 37/37 · studio:source, studio:keep,
tries-view, blueprints, carousel:templates, setting-help green · build clean · the foot rendered alone on a local page, light
and dark, the menu open on each option, 0 console errors (not walked logged in) (screens: project files `character-swap-control-cs2/`).
