# 2026-12-02 · The finished carousel: less text, more visual (CB3)

**Ask.** The owner, 2026-12-02 00:11Z, on the Carousel engine's finished try (CB2): "i dont like how the carousel
results are presented, less text more visual".

**What went.** The side column of the try (CB2's `with-info` aside): the "Carousel · 8 slides" head, the row of 56×75
thumbs with their tags ("Picture", "Now 1", "Momen…"), the "Position · Now 1" block with the reader's sentence, the
"Made with Nano Banana 2 · 1K · 3:4 · Aria's face" block, and the "Now 1 · 1/8" words over the big slide.

**What came** (`play/carousel/CarouselTry.tsx`, `carousel.css`; nothing else changed).
- **The grid** (the default view): her picture first, then the slides in plan order, all 3:4, 4 across on a desktop
  (≈ 220 px at 1440; the grid is at most 978 px wide and scrolls inside the card), 3 across on a phone; fewer tiles than
  columns keep their size. **No words on a tile.** Her picture: a small picture badge top left and a hairline; its title
  "Her picture". A slide's title carries its position and sentence ("Pro 2 — Leaning on the frame …"), and why when it is
  not made. A slide waiting: her picture ghosted on the shared skeleton; being made: the same with the progress sweep
  along its foot; declined or not made: the empty tile with a red ×. While the run reads her picture: her picture
  ghosted, "Reading" and the sweep (the one word).
- **A tap → the focus view**: that picture big (3:4, as before, without the overlay words), ‹ › on its sides (icon only,
  none at the ends), Instagram's dots under it (its place, "5 of 9" for a screen reader), ← → move, Esc or the grid
  button in the header ("All slides") goes back to the grid with that tile ringed and in view. A slide declined or not
  made says why in focus (the one place words stay). The Next row (Use as a picture · Use in Carousel · Cut-out · Make a
  video with Wan 3.0 Prime) shows only in focus on a made slide.
- **The header**: Try n · `Carousel · Aria · 6 min ago` (`· 3/8` while it runs); the made-with words are the status
  line's title. The grid: Cancel (while it runs) · **Download** (one zip of the originals: `00-original`, `slide-01`…,
  unchanged) · **Again**; on a phone Cancel and Download are their icons. The focus view: the grid button · Download
  (that file) · Original.

Unchanged: `carouselZipFiles` and the zip names, `onAgain`, the tile in Your tries (`carouselTileOf`), the run read-back.
Grid tiles load 400 px previews (`thumbUrl`); the focus view, the downloads and the hand-offs use the originals.

**Gates.** `tsc` 0 · lint 0 errors (CarouselTry.tsx) · `wan:golden` 7/7 · `character-swap:golden` 241/241 (no repin:
its CB checks read the zip lines, kept) · `studio:play-golden` 91/91 · `studio:source-golden` 49/49 ·
`studio:keep-golden` 37/37 · `carousel:bulk-golden` 75/75 · `npm run build` clean. `carousel:golden` needs the untracked
`design/` samples (not on this machine); `lib/carousel/**` untouched.

**Walk** (Playwright, fake Supabase; Generate, Again and Cancel never pressed; the only POST, the price's dry run,
answered by the walk): 1440 light + dark and 390, 0 console errors. A finished 8-slide try, and one being made (3 made,
1 being made, 1 declined, 1 not made, 2 waiting). Screenshots: `/mnt/project-files/character-swap-build/carousel-v3/`.

No migration; no new route; `lib/wan/**` and `lib/carousel/**` untouched.
