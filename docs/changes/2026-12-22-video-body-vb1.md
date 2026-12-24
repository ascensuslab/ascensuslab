# VB1: the video editor's Body sliders on the photo editor's engine (2026-12-22)

Bartolic, 12-22: "ok next job is to improve our video too so look into that do good research", then "i need to test video engine
so let me know when its done also dont lag my pc".

The video's Edit (Lightbox and Studio), tab Body. Face and Skin are as they were.

## What was wrong

The old engine (`lib/videoEditor/v2/fx`) bends the whole picture as one layer. The background bends with her, so its strength
had to stay low, and "Background protection" only made it lower still.

## What it does now (`components/videoEditor/body/`)

- **She is read in every frame** (`read-worker.ts`, its own thread) with the photo editor's own reader (`v2/detectSubject.ts`)
  on a crop round her: on the whole frame it is too coarse when she is small. The body-part detector looks at every third frame.
- **Her zones follow her without trembling** (`steady.ts`): single jumps out, the rest smoothed on both sides of each frame.
  Exact zones from the part maps (`v2/partMap.ts`) on up to four frames, carried to the others.
- **The background never moves.** About once a second there is one finished picture of what is behind her (`plate.ts`): first the
  real pixels other frames show there, then the photo editor's fill model for the rest. The camera's motion (`camera.ts`) carries
  it to the frames between, a coarse grid beside her takes up what is left over in place and in light, both steadied.
- **One pass on the graphics chip per frame** (`bodyGl.ts`): her pixels are taken off the known background, bent with the photo
  editor's own field (`v2/warpEngine.ts`), laid over the background that stays. What the field does not move is the video's own
  pixel. On her outline the colour comes from just inside her, so no bright edge follows her.
- **Same amounts, same strength as on a picture** (`amounts.ts`). Belly, which the photo editor does not have, is the waist's
  move lower down.
- **The slider "Background protection" is gone**: there is nothing left to protect. A saved value is ignored.

## So that it doesn't slow the computer down

- The page itself only draws. All reading runs in one worker, which is closed as soon as everything is ready.
- Models never run side by side, each is closed after use, on the same memory budget as the photo editor (`v2/modelWorker.ts`).
- The clip is read when the Body tab is open; the backgrounds and part maps only once a slider has moved. While a clip is being
  read it stands still, the slider shows at once on the frames that are ready.
- Nothing is uploaded and nothing costs money. The save waits until everything is ready.
- The page gets its turn to draw between two frames. The reader asks for the cut-out only, not for skin and hair (`AnalysisWish`).

## Checked (Chromium in the cloud, software graphics, the real `useVideoRetouch` on a bare test page)

- Three clips of 2 to 2.5 s (hills, trail, road; 720 × 1280) and one whole 8 s clip (193 frames): read, five sliders moved,
  saved. Frame order and size right, the background stays, she moves as far as in the method test. The road clip also in the
  finished build (`next build` + `next start`).
- Memory of the page: 1.1 to 1.2 GB while reading, flat over the 8 s, up to 1.6 GB while the backgrounds and part maps are
  made, about 0.8 GB after. The photo editor's own peak is 1.56 GB.
- 12-24, on the try-out page: a 1080 × 1920 clip and a clip with a cut in it (each about 1 s): read, four sliders moved, saved at
  their own size with every frame. The cut starts a new shot and each side keeps its own background. Closing a clip leaves about
  0.7 GB with the page (it does not grow from clip to clip); closing the tab gives it back.
- The page's own thread during the first 42 s of reading: no pause longer than 71 ms.
- tsc, lint, `wan:golden` 7/7, `edit-tool:golden` 76/76, build. `video-editor:test`: 652 of 654; the failing one (« journal
  identique : transition-glitch », old engine) fails the same on `main` without this.

## Not checked

- **Speed on a real Mac.** In the cloud the 8 s clip took 9 minutes, 6 of them reading, nearly all of it because the graphics
  chip is imitated there. That says nothing about a real one.
- A long 1080p clip, a phone, Body together with Face or Skin, a logged-in look in the app.
- Known weak spots: fast busy leaves right beside her can look soft, a thin dark strap on her outline can get lighter, a faint
  line can show in a plain sky above her head.

## Next

Show detected, the mesh on her outline and Height, on video.
