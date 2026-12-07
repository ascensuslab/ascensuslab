# OP2c · The Lightbox lets go of a video it stops showing (2026-12-07)

Wave 2 of the 12-07 audit, slice OP2, third part: finding A1 of the live walk (walk-additions.md; lab method and table in
the project files, `audit-1207/lbtest/README.md`). Daniel's word on the wave-2 card: "Start, merge each as it passes".

## What changed
`src/components/lightbox/stageVideo.ts`: `releaseVideo` (pause, drop `src`, `load()` — the media spec's way to abort
the fetch), `releaseWhenGone` (after the commit, only if the element really left the page: React's StrictMode runs a
ref's cleanup and re-attaches the same, still connected element in development), `stageVideo` (the app's volume while
mounted + the release on unmount). Used by every Lightbox video: the desktop stage (`Lightbox.tsx` Player), the phone
stage (`PhoneLightbox.tsx` Stage), Side by side's two videos (`ComparePair.tsx`) and Compare's grid tiles
(`CompareGrid.tsx`). Before, a removed video kept downloading its whole file until a garbage collection, competing with
the one on show and holding one of the storage host's ~100 HTTP/2 streams.

## Measured (local `next start`, admin account, Trending, the Lightbox stepped → at 2 a second, link throttled to 16 Mbit/s)
| | main (ab34881) | this branch |
| --- | --- | --- |
| 10 steps: media downloads still open at the end | 5 (0 cancelled) | 0 (10 cancelled) |
| 10 steps: the reel stopped on shows a frame | 1.6 s | 0.02 s |
| 20 steps: still open | 6 (1 cancelled) | 1 (15 cancelled) |
| 20 steps: the reel stopped on shows a frame | 5.0 s | 0.03 s |

## Gates
tsc 0 · lint 0 errors · wan 7/7 · build clean · goldens = main's except `media-ui-golden` (VT2's volume inventory now
counts `stageVideo` as following the volume; 2 checks added: 84/86, the same 2 inventory failures as main) and
`clean-batch` (live part H needs a `.env.local`) · walk: 9 pages × 1440 light, 1440 dark, 390, the same responses as main,
0 page errors; video Edit still opens at 1440 and 390.
