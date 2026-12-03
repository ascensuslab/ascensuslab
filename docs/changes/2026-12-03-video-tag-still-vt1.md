# VT1 · A reel's tag in the prompt box shows the reel's still, or a clean video icon (2026-12-03)

**Why (the owner):** "In the prompt box, you can see the video doesn't have a nice picture. Can we easily get a frame
from the video and put it there, or would that take extra seconds to load? If that's not possible, we can just add an
icon for video." His screenshot: the Video Studio's @vid1 (a reel brought over from Trending) drawn with the browser's
broken-picture mark in both chips.

**Cause.** A reel's chip (and its @ menu tile) asked for the reel's still under the usual name only, `<file>.poster.jpg`
(`posterUrlOf`). A Trending reel brought over keeps its still under the store's own name (`media.poster_url`: the
copier records the agency's poster as it is), or has none — so the picture failed and the browser drew its broken mark.
A reel off our storage had no still to ask for and showed a "▶" text mark; its @ menu tile read the video itself
(`<video #t=0.1>`) for a frame.

**The change** — nothing is made and the video itself is never read for a tag:
- `composer/stills.ts` (new): `stillsOfPic` = the stills that already exist, best first — a picture's small variant,
  then the file; a reel's own still (brought over with it), else `<file>.poster.jpg`, small, then whole. A still that
  fails is remembered for the visit (`markDeadStill`) and the next is tried (`liveStill`); none left → no picture.
- The chip (`TagPrompt.paintChip`) and the @ menu (`ChipText.MenuStill`) use them: never a broken picture. A reel with
  no still that loads shows a small dark video tile with a white play mark in the thumb's place (`composer.css`,
  `--cp-play`; 16 px in the chip, the full tile in the menu). The menu's `<video>` frame is gone.
- The reel's own still travels with it: `/api/studio/clip` already answered `poster` (the reel's `media.poster_url`);
  `bringTrending` keeps it (our storage only; a cut keeps its trim's still) as `StudioPic.poster`; the draft keeps it
  (`readPics`: a reel's, on our storage); the tags (`tagRefs`) and the template tool's refs pass it on.
- Cost: a reel's still loads as a picture's does (its small variant, a few kB); a reel whose still is missing asks
  twice (the small variant, then the whole still) once per visit, then shows the icon.
- A reel already in the box from before (its draft has no `poster`): the frame when `<file>.poster.jpg` exists, else
  the icon; bringing it over again from Trending carries its still. The input tiles are not changed.

**Guards** — `studio:play-golden` VT1: stillsOfPic (a picture; a reel's usual still; its own still; off our storage →
none), liveStill / markDeadStill, paintChip on a fake chip (small → whole → no picture; a repaint asks nothing again),
readDraft keeps a reel's own still on our storage only, bringTrending keeps the still the clip route answers, the wiring
(MenuStill and no `<video>` in ChipText; the icon rules; tagRefs). 131/131.

**Checked** — the real TagPrompt (esbuild + Playwright) with four tags: a reel with no still → the video icon (chip and
@ menu), a Trending reel brought over with its own still → that still, her two pictures → their thumbs; 1440 light +
dark, 390; no request for either video file. Console: only the harness's 404s (no image resizer in the harness, and the
reel with no still). Shots: `/mnt/project-files/prompt-tags/vt1-*.png`.
