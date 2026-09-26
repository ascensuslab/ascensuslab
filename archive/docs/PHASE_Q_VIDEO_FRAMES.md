# Phase Q — Video-frame bulk generation

Daniel's design (2026-07-28 sketch): upload videos, each shows as its own player
you can skim like a video editor, pause/scrub to the best frame, then Run does a
normal bulk generation using each video's selected frame as the source image.
The wan-animate step that follows in the full automation is **explicitly out of
scope for now** — this phase only proves frames → krea bulk.

## The key design call

**Videos never leave the browser.** They load as local object URLs; the player a
user pauses IS the frame selector. Run captures each player's displayed frame
via canvas → JPEG (q 0.92) → the existing `/api/upload` staging → the existing
batch pipeline (Grok caption → §1 i2i with character, repeats / resolution /
denoise all apply). Zero new server code, zero video storage cost, and the batch
page / history / zip need no changes because a video batch is just an image
batch downstream.

When wan-animate arrives, the videos WILL need to upload — that's the point at
which R2 presigned PUT (proven during the removed Phase N video build) comes
back.

## UI (/bulk)

- Source toggle above the dropzone: **Images (n) | Video frames (n)** — both
  lists are kept; the active mode is what Run submits. Cost line and Run button
  say "N frames" in video mode.
- Dropzone in video mode takes `video/*`, up to 50 videos.
- Each video renders a `VideoRow`: the player (click = play/pause), a 0.01 s
  scrub slider with `m:ss.ss / m:ss.ss` readout, and step chips **−1s −1f +1f
  +1s** (frame = 1/30 s). Wherever it's paused is the selected frame — a hint
  under the list says exactly that.
- Undecodable files (codec the browser can't play, `videoWidth === 0`) show an
  error row and block Run until removed.
- Capture guards: if a seek is still in flight at Run (`seeking`), wait for
  `seeked`; if data isn't decoded yet (`readyState < 2`), wait for `loadeddata`.
  Frame dims come from `videoWidth/Height`, so preserve-source aspect works.

## Verified (2026-07-29, test account, real GPU)

Playwright through the real UI: dropped a 6 s ffmpeg `testsrc` clip (640×360,
burned-in frame counter) → stepped +1s×3 +1f×2 → readout `0:03.07 / 0:06.00` →
Run — 1 frame · 100 cr → batch `335b9c90` → Grok captioned the SMPTE color-bar
frame → **generation completed in 47 s** on R2. Frame correctness proven by
PSNR against ffmpeg-extracted references: **44.3 dB vs the t=3.066 frame**
(identical modulo JPEG) vs 14.4 dB vs t=0. Item row stored the frame's real
`640×360`. tsc + eslint clean.

Files:

```
mod: src/app/bulk/page.tsx   source toggle, StagedVideo, VideoRow, capture-at-Run
mod: src/app/globals.css     .bulk-videos / .video-row / .video-scrub / .video-time
```
