# BB1 · Lightbox: no black frame round a picture while its original loads — 2026-12-17

**Asked (Bartolic 12-17 15:14Z, then a screen recording):** "when I click on an image, and the lightbox opens, there's
like a little pop-up, and it shows black borders … I don't remember ever adding that. What is that?" Seen in Media › All
generations on a Seedream v5.5 Edit picture (a 3.2 MB PNG); a Nano Banana JPG beside it looked right. His card tap:
"Fix it at the next half hour".

## Why

LS1 (PR 449, 2026-12-14) draws the 1200 px screen picture first, over the page's tile preview, and gave that picture the
class `lb-mid` while the tile sits under it (`StagePicture.tsx`; `lightbox.css` `img.lb-mid` / `img.lb-mid.in`). But
`.lb-mid` is also the Lightbox's middle row (`padding:12px 0; box-sizing:border-box`), so the picture took that padding:
12 px top and bottom, and `object-fit: contain` narrowed it at the sides, inside `.lb-img`'s black background — a black
frame round the picture until the original was drawn over it. A big PNG on a slow line takes seconds (his: over 6 s), and
a close drops the original's download, so every reopen showed the frame again. Only where the items carry a tile preview
(feedItems `lightboxItemOf`: All generations, Saved, Trash, a character's Made with, Made from this; the phone's stage
too); the Studio's Lightbox has none. The files are untouched (no
border in the original, the 1200 copy or the 400 thumb).

## What changed

- `components/lightbox/StagePicture.tsx`: the screen picture's class over a tile is `lb-fade` (was `lb-mid`).
- `components/lightbox/lightbox.css`: `img.lb-fade{opacity:0}` / `img.lb-fade.in{…}` (was `img.lb-mid…`), still before
  `img.lb-light.off`. Nothing else reads the old name on a picture.

## Gates

tsc 0 · lint 0 · wan 7/7 · feed-light 40/40 (repin B/D: the class name) · feed:ui 356/356 (repin: stage class) · build ·
the real Lightbox in a browser on his file with its original held back 9 s: before, the picture had `padding: 12px 0` and
a black frame (`reproduced-black-border.png`); after, `padding: 0` and it fills its frame (`fixed-no-border.png`), both in
/mnt/project-files/lightbox-black-borders-1217/.
