# VC1 · Cut video from the Studio's inputs — 2026-12-18

**Asked (Bartolic 12-18 07:03Z):** "In the right-click feature for videos, we should add an option to just cut the video.
So if the video is like 20 seconds and it's already in inputs, if I right-click it in inputs, I'm able to see the video
editor and timeline and then just cut it for a shorter duration. Sometimes the models only accept 15-second videos, and
we should be able to just cut it."

## What it does

- A right-click on a **video in the Studio's bar** (the inputs: a plain model's pictures and videos, Character swap's
  reels, Motion control's reel, Seedance creative's clip and reference videos, the Voice engine's reels) shows
  **Cut video** right after Edit in the content menu (CX1). Nowhere else: the same file right-clicked in Saved or
  Trending has no such row.
- It opens **Cut the video** (the frame picker's sheet, the Keyframe player's look): the video big, Start · End ·
  Length to a hundredth "of" its length, and the filmstrip with the cut drawn on it — two handles (drag; or focus one
  and ← → a tenth of a second, Shift a second), the cut itself dragged whole, a click anywhere seeks. Play (or space)
  plays only the cut, looping. The parts left out are veiled.
- Where the place has a limit it opens on its first seconds and says so ("Up to 15 s here"): a plain model 15 s
  (`REF_VIDEO_MAX_S`), Character swap's reel 14 s, Motion control's current Control, Seedance creative's references
  30 s; the Voice engine none. A cut is 1–30 s (the trim route's range).
- **Cut · Free** = `/api/video/trim` (unchanged: a NEW frame-accurate H.264 mp4 under the account's uploads, its still
  made, the same cut asked twice answered from storage). The cut takes the video's place in the bar — same label,
  where it came from, its tick and hers kept; the original file is never touched. Cancel, Esc or the scrim cut
  nothing. A video taken out of the bar while it was being cut is not put back ("The video is no longer in the bar").

## Code

- `lib/studio/cut.ts` (pure: `firstRange`, `movedRange`, `shiftedRange`, `cutBlocked`, `trimBodyOf`, `cutPicOf`,
  `withCut`, the words) — `npm run video-cut:golden` 30/30.
- `components/contentMenu/inputCut.ts` (the Studio registers its bar's videos, as `clip.ts` its paste target);
  `ContentMenu.tsx` asks it only for a video hit inside `[data-studio-inputs]`; `contentModel.ts` row `cut`
  (`MenuFacts.cut`) — `npm run content-menu:golden` 62/62 (F8, F9, G12 new).
- `components/studio/play/cut/CutPick.tsx` + `cut.css` (the editor), `cut/useCutInputs.tsx` (the Studio's side);
  `StudioPlay.tsx` builds `cutInputs` and marks the bar's aside `data-studio-inputs`; `useSeedanceCreative`
  `replaceItem` for its reference videos.
- Not covered: Motion control's "her videos" (her own 360° videos from her page) and the tools' reels (Keyframe).

## Gates

tsc 0 · lint 0 errors · wan 7/7 · video-cut 30/30 · content-menu 62/62 · build (no Turbopack warnings block). Browser
check (headless Chromium, a dev-only harness of the real ContentMenu + useCutInputs + CutPick on a 20.4 s test clip,
the trim route answered by the test — nothing spent, nothing stored): no Cut video outside the bar; inside it opens on
0:00–0:15 with "Up to 15 s here"; the end stops at 15 s; start → 3, end → 18 keeps 15 s; the cut dragged 1 s left
(2–17); ← → on a handle; play stays inside and loops (4.00–5.50); Cut sent `{ start: 2.5, seconds: 14.5 }` and the
input became the cut with its label kept; Esc cuts nothing. 1440 light + dark and 390; no console error from the new
code (the harness's own: no Supabase, no stored still). No logged-in walk on the
real Studio. Screens: project files `video-cut-vc1/`.
