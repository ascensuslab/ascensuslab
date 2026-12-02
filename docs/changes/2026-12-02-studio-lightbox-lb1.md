# 2026-12-02 · The Studio's output opens THE lightbox (LB1)

**Ask.** The owner, 2026-12-02 01:29Z — a standing rule: "Lightbox still exists, right? If I click on the image, so first
you click on the image in your drive, then it opens in the output, but then you can also click it in the output, and it
should open Lightbox. And Lightbox is our staple, right? Lightbox is, every time we zoom on an image, we have Lightbox.
Every time we wanna open a media fully, Lightbox, right? That's the rule."

**Before.** The Image and Video Studio rendered the shared `<Lightbox>` for the bar's pictures (the references) only. A
click on the output's media did nothing — or, on a Carousel try, opened CB3's own focus view (one big slide, ‹ ›, dots).

**Now** (one lightbox on the page; ← → walk sensible items; `cursor: zoom-in`; Enter / Space on the focused media):
- **A plain model try** (picture or video): the lightbox over the strip's plain tries' results, in strip order (the open
  session's strip, SS1), opened at the one on show. Each item: the original file, its shape (read once the lightbox is
  open), "Try n" · the model; Info Model · Template · Made · Prompt, and Made from the pictures it was sent with (the try on
  show — the page has read its inputs). On the stage a video now plays as a muted preview without native controls: its
  sound, seek and controls are the lightbox's.
- **A Character swap try**: the stage's picture (the result, the picture to reproduce, the depth map, the room-only map —
  whichever step is on the stage) → the lightbox over that try's step pictures in step order, opened at the one clicked
  ("Depth map · Try 3 · Character swap · 2 / 3"; Info Step · Made with · Character).
- **A Character swap · video try**: its stage media the same way — Keyframe · Depth map (· Room only) · Swap · Cut-out ·
  the Video. The stage video's click opens the lightbox; its ▶ time button still plays / pauses.
- **A Carousel try**: a made tile (or her picture) → the lightbox at that tile over her picture and the made slides in
  plan order ("Her picture", "Slide 3/8 · Big 1"; Info Position · Sentence · Made with). **CB3's focus view is removed**
  (the ‹ › arrows, the dots, the grid button, its own ← → / Esc keys). The grid, the header (Cancel · Download · Again)
  and the tile ring stay: the ring follows the lightbox (← → move it) and on close the tile last looked at is ringed,
  focused and in view. A tile not made opens nothing (its title says why).
- **A tool try** (Keyframe frame, Draw, Cut-out, Depth map): its result → the lightbox, Made from the picture or reel it
  came from (a cut-out or depth map gets Side by side against its picture where the lightbox offers it).

**How.** `lib/studio/outputLightbox.ts` (pure: `plainTryItems`, `stepItems` + `swapSteps` / `videoSwapSteps`,
`carouselItems`, `toolItems`, `outSized`; an item's key is its media's URL, its file the original — never a thumb).
`StudioPlay.tsx`: `lbOut` (the output's open URL, held for the try it was opened on) beside `lb` (the references'); the
one `<Lightbox>` gets the output's items while `lbOut` is set, else the references'; opening one closes the other; the
items are built only while open. A Carousel grid's slide (CB4) reads "Made with Nano Banana 2 · a 4K grid, cut in four".
`shared.tsx`: `zoomProps` (role button, tab stop, click / Enter / Space, `data-zoom` → `cursor: zoom-in`), `Media`'s
`controls` switch. The tries take `onZoom(url)`: `SwapTry` (its `StagePic`), `SwapVideoTry` (its stage pictures and
video), `ToolTry` (its `StagePic`), `CarouselTry` (`onZoom` + `zoomed`). CSS: `play.css` (the zoom cursor and focus
ring), `carousel.css` (the focus view's rules removed).

**Gates.** `tsc` 0 · lint 0 errors on the touched files · `wan:golden` 7/7 · `studio:play-golden` 102/102 (+11 LB1: the
item builders — a plain try list, a swap try's steps, a video swap try's, a carousel's in order, a tool's, the sizes — the
one lightbox, the stages' zoom, and that CarouselTry has no focus viewer of its own) · `character-swap:golden` 256/256 ·
`character-swap-video:golden` 146/146 · `studio:source-golden` 49/49 · `studio:keep-golden` 37/37 ·
`carousel:bulk-golden` 75/75 · `draw:golden` 28/28 · `history:ui-golden` 98/98 · `system-runs:golden` 25/25 ·
`npm run build` clean. No repins. `feed:ui-golden` 294/295: its one red check (the carousel workflow's step titles, now
with CB4's grid steps) is red on origin/main 90d0363 as well — CB4's to repin, not this slice's.

**Walk** (Playwright, fake Supabase; nothing paid pressed, no POST sent): 1440 light + dark, the Video Studio, 390;
0 console errors. Screenshots: `/mnt/project-files/character-swap-build/lightbox/`.

No migration; no new route; `lib/wan/**` untouched; originals never re-encoded.
