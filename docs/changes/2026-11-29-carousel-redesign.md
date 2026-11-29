# CR1 · The Carousel page in the Image Studio's look (2026-11-29)

**Ask (Bartolic):** "we need to remake the carousel UI, it needs to look better to use … more in line with the other pages
in studio".

**Claim:** `src/components/studio/CarouselMode.tsx` (rewritten: the page), `src/components/studio/carousel.css` (new),
`src/app/(app)/studio/carousel/page.tsx` (new: the Carousel's own route), `carouselView.ts` (copy: the page's words; the
phone tabs and their copy gone), `StudioPage.tsx` + `studio/[mode]/page.tsx` (no Carousel branch any more; `[mode]` 404s
`carousel`, the static route serves it), `studio.css` (the old Carousel rules removed; Image's photo row kept),
`scripts/studio-ui-golden.mts` (R / CS1 / SR1 / OS / SR2 render checks repinned).

**Decision.**
- The page is the Image Studio's (`.bp.st` from blueprints.css + play.css): the 60 px bar (title · the engine box, fixed:
  Nano Banana 2, "poses by Gemini 3.8 Flash" · Start over · Image Studio), the 480 px side that scrolls (Photo, Character,
  Slides) with Run and its price at the foot (⌘↵), the output card on the right, "Your sets" (this session's runs) under it.
- Photo: drop anywhere on the section or the empty output (DD1's `useMediaDrop`, kept), or the dashed box / Change opens
  the same PhotoPicker. Character: the chips (CC1, kept); her face pictures as the Studio's 3:4 quick tiles (★ = default,
  the chosen ringed and ticked). Slides: the four styles as rows (box · name + cap · meaning · − n +), Default · 4 × 2, one
  line on how it is made (the old "How it's made" block and the poses panel are gone).
- Output: the CS1 stage unchanged in behaviour (ONE big 3:4 slide, the strip of the photo + every slot, ← / →, swipe, the
  selection rules, the lightbox), then the actions row (Open · Download · Retry | Download all · Open in History · Reuse),
  then the selected slide's pose (red when declined; mute while it is made).
- Phone: no more Inputs / Plan / Stage tabs and own action bar — the same page in one column (blueprints.css's rules: the
  output first once there is something to show, the controls first before; Run sticky at the foot).
- Behaviour, store, calls, prices: unchanged (`useCarousel.ts` untouched). The hand-off (`?photo=` / `?for=` / `?from=`)
  is read by `CarouselPage` and Start over drops it, as StudioPage did.

**CR1b (the same day, after Daniel: "we need better options … make it cleaner").**
- The bar: the title and Image Studio (+ Start over) only; the engine box is gone (the models are fixed; the foot and Run's
  tooltip still name them).
- Order: Character (chips + her face tiles) first, then Photo, then Slides.
- Photo is one row: the photo's 3:4 tile (a tap = Change) or a dashed "Drop or pick" tile, a hairline, then Trending's 12
  newest carousel posts (their first photo; a tap uses it, copied onto our storage, free). "Browse all" opens the picker
  on Trending (PhotoPicker's new `source` prop; `readTrendingPosts` + `Tile` exported for this row).
- Slides: the four styles as a 2 × 2 grid of cards (box + name, − n +, the short meaning; the full meaning on hover).
- The foot: "8 slides · Nano Banana 2" (the full breakdown on hover) and Run ≈ price.

**CR1c (the same day, after Daniel: "nah it needs to be good clear UX please").** The side follows the Image and
Video Studio's new A4 layout (SL1, `docs/changes/2026-11-29-studio-a4-layout.md`), so the three pages work the same way:
- **1 · Character:** the Studio's Character card and menu (`play/CharacterMenu.tsx`: search, faces, a tick) beside a fixed
  Engine card (Nano Banana 2; the tooltip names Gemini 3.8 Flash for the poses); her face tiles under them. "Nobody" keeps
  the one picked (the Carousel needs her). The chips (CC1) give way here as they did in SL1.
- **2 · Photo:** the chosen photo as a card (thumb, name, where from, "the original rides with the set"), or a dashed
  "Drop a photo here" card that opens the file chooser; then "Pick a photo" / "Change it" with the tabs Trending ·
  My results · Upload over one 4-column grid (a tap uses it; Browse all opens the full picker on that tab; Upload has
  Choose a file + Library). The whole step takes a drop. `readHistoryPhotos` exported from PhotoPicker.
- **3 · Slides,** pinned at the foot: the four styles as rows (box · name · what it means · − n +; two columns on the
  phone), Default · 4 × 2, then the count line and Run ≈ price (⌘↵).
- `CAROUSEL_COPY.noPhoto` is back to "No photo yet" (the door's Continue row reads it; CR1b had changed it by mistake).

**Checked:** tsc 0 · lint 0 errors · `npm run build` clean · wan:golden 7/7 · quote:golden 80/80 · studio:ui-golden: the
Carousel checks green (the run needs `design/` reference files; with placeholders only the 4 checks that read them fail,
the same 4 as before the change) · renders of empty / filled / making / done at 1440 and 390, light and dark.

## CR1d · No photo picker in step 2 (2026-11-29)

Bartolic, on the live page: "remove the 'pick a photo' thing usually when we go into carousel we already have our chosen
photo … the trending/my results upload is just trash UI". Step 2 is now the photo card alone:
- The chosen photo's card as before; with none, the dashed "Drop a photo here · or tap to choose a file" card.
- **Upload** and **Library** sit in the step's head (swap the photo either way); the whole step still takes a drop.
- Gone: the "Pick a photo" / "Change it" heading, the Trending · My results · Upload tabs, the grid, Browse all (and
  their copy, the tile cache and the styles). The output's empty box keeps its one "Pick a photo" button (the full picker).

**Checked:** tsc 0 · lint 0 errors · studio:ui-golden R empty + R filled repinned (CR1d), the rest as on main (the 4
checks that read `design/` files fail without them) · renders at 1440 and 390, light and dark.
