# PS1 · Studio: every picture of a GPT N try and every Carousel slide is its own try in the session — 2026-12-17

**Asked (Bartolic 12-17 15:23Z, project chat):** "When we're using carousels and the [GPT N] method, everything should be
displayed in sessions separately. It shouldn't be one generation, and then you click on it and it shows the … UI. Now it
should all display in sessions separately, separate images, ok?" This reverses 15:14Z ("in sessions I guess we can show
them as one generation") and PN1's one tile with a count + the stage's grid of all N.

## What changed

- `StudioPlay.tsx tilesOf(list, partsOf)`: a plain try of N pictures and a Carousel try are **one tile per picture /
  slide**, key `<run>:<part>` (part from 1; `:` is in the session `out` keys' alphabet, so Remove from session takes one
  picture out), newest first like a swap's takes, each numbered in the strip. How many:
  - a done try: the files its result row holds (PN1 `tryFilesOf`); failed: 1;
  - still at work: the N it asked for — pressed on this visit (`askedN`, from the press's inputs `n`), else its kept
    inputs (`usedViewOf(t).inputs.n`, OP9's strip read) — so the N placeholders are there from the press;
  - a Carousel try: its slides once the plan is read (`carouselSlidesOf`), the run as one tile before.
- A tile's picture is its part's file (`plainFileOf`): the stage, the strip, Save, Download, Select, the Lightbox
  (« Try 4 · 2/5 », one item per tile, ← → walks the tiles as before). The header says « · 2/5 ».
- A key the strip no longer holds (a try opened by its id, then split once read) shows its first picture / slide.
- `CarouselTry.tsx`: the try is **one slide** (`slide` prop), big on the stage like a plain try's picture; a click opens
  THE lightbox over her picture and the slides; being made → her picture ghosted with the sweep; not made → why. The
  header names the slide (« Carousel · Pro 2 · Valentine »); Save / Download take that slide; Use again and the run's
  steps stay beside it. The grid of every slide, its ring/focus logic and the try's own zip are gone
  (`carousel.css` .cb-grid/.cb-tile rules removed). `carouselTileOf(view, slide)` = that slide's tile.
- PN1's `.st-many` grid, `manyGridStyle`, the « N pictures » header and the `.st-tcount` badge are removed.
- Unchanged: All generations / Made from this (PN1: a model run's N files are N tiles there already), Character swap /
  Describe / Krea 2 / Qwen takes, video swap, tools. No SQL, no new reads.

## Gates

tsc 0 · lint 0 errors (3 old warnings) · build clean · studio:play 146/146 (LB1 CarouselTry repinned: one slide opens
the lightbox, no grid; + 2 PS1 checks) · character-swap 434/434 (CB zip repinned: the try's Download = its slide) ·
unified-studio 39/39 · carousel:grid 49/49 · carousel:golden needs `design/` files (red on main too).
Walk (dev server, admin login, POSTs blocked): Adam's N = 5 try → 5 tiles « 1/5 … 5/5 » (and his newer N = 6 try →
6), a tile's click shows that picture alone, the lightbox says « Try 68 · 5/6 »; carousel 6b26c94e → 12 tiles (8
positions + Grid 1 · 1/4 … 4/4), a tile shows its slide alone, the lightbox walks the 13 pictures; 1440 light + dark,
390. Console: only the walk's blocked POSTs and the Carousel bar's price quote (400: the walk's server has no storage
keys to check her picture).
