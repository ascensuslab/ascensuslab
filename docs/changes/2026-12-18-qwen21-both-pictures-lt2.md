# LT2 · Qwen 2.1: both pictures in sight (with the LUT, and without it) — 2026-12-18

**Ask** (Bartolic, 12-18 08:27Z): "we are getting 2 pics from the qwen 2.1 right one has LUT in it and one not?" /
"we need to be able to see both pics".

**What the worker makes (checked on his run 6a0317f1, gen cc62e401):** yes, two files per try on R2:
`swaps/<row>/output_0.png` = the picture graded towards the photo's colours by the LUT (strength
`params.swap.lutStrength`, 0.3), and `raw_0.png` = the same decode before the LUT. The row's `image_urls` and
`params.swapOutputs` hold both (prefix `output` / `raw`); the GPU step's outputs `graded` / `raw`.

**Where each one showed before:** the Studio showed only the graded one (the try's stage, its Lightbox). All
generations showed the graded one, with a "Raw" toggle in the Lightbox (LT1, 2026-10-25) that flips to the other —
nobody reads "Raw" as "no LUT". History already drew both files (no names). The connector's get_run returned both URLs
without saying which is which.

**Now:**
- **Studio** (`SwapTry.tsx` `LutPair`, `swap.css` `.cs-lutpair`): a done Qwen 2.1 try's stage shows the two side by
  side at the same height, tagged **With LUT** · **No LUT**; a click on either opens the Lightbox at it.
  `characterSwap.ts` `swapTryOf` reads the GPU step's `raw` into `SwapTryView.noLut` (Qwen 2.1 only; null while it
  runs or when the step gave none; absent for every other engine). `outputLightbox.ts` `swapSteps`: the swap step
  becomes two items, "Qwen 2.1 · With LUT" and "Qwen 2.1 · No LUT", both "Made from" the photo (Side by side works on
  both). Save on the try saves the row (both files, as before); each picture's own Download is in the Lightbox.
- **All generations / every feed Lightbox** (`lightboxModel.ts` `rawWordOf`): the toggle reads **No LUT** on a
  picture with a known LUT strength (every Qwen 2.1 swap); "Raw" stays on Krea 2 (its raw = before its post, no LUT).
- **Connector** (`appRun.ts` `lutVersionOf`, server 2.5.1): each get_run file of a swap row carries
  `version: "with LUT 0.3"` / `"no LUT"`, and the shown pictures are captioned so; the guide says a try makes two.
- Not changed: the worker, the LUT strength, the Studio strip (one tile per try, the graded picture), saving (by row).

**Gates:** tsc 0 · lint 0 errors · wan 7/7 · character-swap 439/439 (+5 LT2) · feed:ui 360/360 (2 repins: the button
word "No LUT" on the fixture's 0.3 swap) · studio:play 149/149 · guard 50/50 · brand 38/39 (D red on main already:
`enhance.ts` names a provider model, not this change) · build clean. Screen check: the stage's real markup and CSS with
his run's two files at 1100 light/dark and 390 (`/mnt/project-files/qwen21-both-pics-lt2/`); the logged-in walk was
not run (auto mode refused reading the service key for it).
