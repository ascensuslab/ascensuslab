# HR1 — Trending → Studio: the carried reels land in the drop box again (2026-12-12)

**Ask (Bartolic, 12-12 16:31Z):** from the Trending Hub, a video opened in the Lightbox → "Do manually in the Studio"
(and several selected → the Select bar's black button) opened the Studio with nothing in the drop box.

## What was true (since PR1, #189, 2026-12-03)
- Every Trending / Saved hand-off of reels is `swapHandoffHref` → `/studio?engine=character-swap&reels=…&for=…&kind=video`:
  "the video Character swap with these reels in its place".
- PR1 switched the video Character swap off (`NEON_VIDEO_OFF`, Neon's cost) and `engineOn` moves every page off it to
  the Video Studio's default model (Wan 3.0 Prime reference-to-video).
- The reels waited for the video swap's own place (`if (!wantReels || !videoSwapOn) return;`), which never came after
  that move. So the Studio opened on Wan 3.0 Prime, her picked, the bar untouched, and the reels were dropped silently.
  Fresh open and already-open Studio alike; today's speed and engine PRs did not cause it.

## The fix
- `StudioPlay.tsx`: while `NEON_VIDEO_OFF` holds, a hand-off of reels (`reelsIn`) opens the Video Studio as it was left
  (`fitKind(base, "video")`: his last video model or engine, else Wan 3.0 Prime), her picked from `?for=`, and the reels
  land as a drag would: `bar.landAll` into the first place that takes a reel (a model's pictures place, Motion control's
  reel, Seedance creative's clip, the Voice engine's video). With the engine back on, the old path is unchanged.
- The landing waits for the places (`placesReady`): an engine's at once, a catalog model's only once its fields are
  read (before that its place would take a reel as a picture).
- `SWAP_DO` (lib/characterSwap/video.ts, shared by Trending and Saved; the coordinator's call 12-12 16:47Z, Bartolic
  told): the Select bar's black button reads "Open in the Studio" while the engine is off (it said "Open in Character
  swap", an engine that is Unavailable), its tip says where the reels go.
- `useBar.landAll`: several reels where only pictures go (a picture-only model) land the first alone, then its frame
  picker (the picker asks for one; before, each landing replaced the last's picker). The toast says so.

## Not changed
- "Copy this reel…" (the Copy sheet, Queue) — a question to Bartolic, answered in the thread; no change without his word.

## Gates
`tsc` 0 · lint 0 errors · wan:golden 7/7 · character-swap-video 225/225 (K repinned: the gap widened; 2 HR1 checks) ·
trending:ui 351/351 ((r) repinned: the label is SWAP_DO's) · studio:source 58/58 (+1 HR1) · saved 313/313 ·
unified-studio 30/30 · studio:legacy 10/10. studio:play-golden crashes on main too (FramePick import under tsx).
No logged-in walk: the walk account's password is stale and minting a session was refused.
