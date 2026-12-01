# 2026-12-01 — CSW8 · Character swap's bar is the plain model's pictures panel; a reel where only pictures go asks for its frame (slice 8)

**Ask.** Bartolic (12-01), on Character swap's bar (the designer's 9:16 drop area + her three in a side column): "the
first design is better … we have a predefined set of what goes with the character reference, but it should be changeable
for specific reels, because maybe the reels are more back focused or side focused." Then (11:39Z): "it would be useful
if you accidentally put a video in the input of a model that doesn't take video, it will prompt keyframe."

**Decisions.**
- **One panel, two forms** (`composer/PicsPanel.tsx`): the plain model's tile is now an inner `Tile` (picture, tag top
  left, Remove top right, the caller's extras); `PicsPanel` is unchanged in behaviour, and `SlotsPanel` (exported beside
  it) draws the same tiles in **fixed places** — no reorder, no use box, no last row. An empty place is a dashed tile
  named for what goes there; ↶ sits bottom right (where the use box sits in the plain panel); a Frame tag is a button.
- **Character swap's pictures** (`swap/SwapPics.tsx`, both Studios): the picture (Video Studio: the reel, ▶ and its
  length — tagged "Picture" / "Reel", "To reproduce" did not fit beside Remove at 1440), then her face, bust, body from
  `herThree` (rule unchanged). Empty place: "Drop the picture to reproduce" / "Drop the reel to reproduce", a click shows
  the right side's last source; the drop contract is CSW2's (`swap-picture` / `swap-reel`). Each of her three: a click
  opens Her photos ("Pick her face for this bar", CSW2's flow), Remove takes it out, ↶ puts hers back, all for this bar
  only; switching her brings hers. One she has none of = the dashed "Body" tile (a click opens Her photos). The old
  `SwapBlock` / `SwapVideoBlock` are gone; `SwapFoot` / `SwapVideoFoot` untouched.
- **A drop on her tile replaces it**: `BarPlace.aimed` (`lib/studio/source.ts`) — a place only a drag let go over its
  tile (`data-bar-place`) lands in, never "the first place that takes it". `useBar` tracks the aimed tile under the
  dragged one; that tile lights ("Drop it here", small) and the bar's first place steps back. Files from the desktop
  still land in the first place.
- **Taken out** = `null` in the bar's her pictures (`setHer` in `StudioPlay`; kept across reloads by `lib/studio/keep.ts`).
  ↶ now deletes the key: CSW2's ↶ set it to `undefined`, which the spread over her own turned into "no picture".
- **Generate's reason** for a missing one is now true either way: "Add her body picture: a click on its place opens Her
  photos" (`herMissing`; the Video Studio's expressions one keeps its "(Characters)").
- **The frame picker** (`frame/FramePick.tsx`): a reel let go where only pictures go (a picture-only model in either
  Studio, Character swap's picture, Cut-out, Depth map — every place whose answer is `AS_PICTURE`) is brought over and the
  picker opens on it, over the page, the engine unchanged: the Keyframe tool's own player (moved out of `ToolBar` into
  `tools/KeyframePlayer.tsx`, no copy: the time to a hundredth, frame back · play · frame on, ← → and space, the
  filmstrip). "Use this frame · Free" = `POST /api/blueprints/frame` at that time (`land.ts frameAt`); the frame lands in
  that place tagged "Frame m:ss.ss" and remembers its reel (`frameSource`); Cancel / Esc / the scrim = nothing lands. A
  carousel's slide still lands as itself. A Frame tag in the bar (Character swap's picture; a plain model's tile shows
  the keyframe mark on its img tag) opens the same picker on its reel at its time, and the frame picked replaces the
  picture where it is (its tick kept). This replaces CSW3's "Pick another frame" that switched the engine to Keyframe
  (`useTools.anotherFrame` → `frameReel`, a lookup).

**Files.** `composer/PicsPanel.tsx` + `composer.css` · `swap/SwapPics.tsx` (new) · `swap/SwapBar.tsx`,
`swapVideo/SwapVideoBar.tsx` (the blocks removed) · `frame/FramePick.tsx` + `frame.css` (new) ·
`tools/KeyframePlayer.tsx` (new, moved from `ToolBar.tsx`) · `tools/useTools.ts`, `tools/frameSource.ts` ·
`source/useBar.tsx`, `source/land.ts` · `StudioPlay.tsx` (wiring) · `lib/studio/source.ts`, `lib/studio/keep.ts`,
`lib/studio/characterSwap.ts`, `lib/characterSwap/video.ts` · goldens.

**Gates.** `tsc` 0 · lint 0 errors · `wan:golden` 7/7 · character-swap 82/82 (repin: the missing-picture sentence; new:
the panel in fixed places, her three replaced / out / ↶ / dropped) · character-swap-video 122/122 (new: the reel first in
the panel) · studio-source 42/42 (new: an aimed place is never the first; the aimed drop; the picker on a reel; a Frame
tag opens it in place) · studio-keep 35/35 · studio-play 91/91 · `npm run build` clean. Walk (dev server, fake signed-in
user + fake Supabase, the frame route and the reel's bring-over answered with stand-ins; nothing paid): 1440 light, one
dark, one 390; 0 console errors besides the harness's missing Realtime socket. Screenshots:
`/mnt/project-files/character-swap-build/slice8/`.

**Migration.** None.
