# CB7 · The Carousel takes several pictures at once — 2026-12-16

**Asked (Bartolic, 12-16):** 09:24Z "we should design a way to do bulk mode for carousels" and "carousel overall i think
can benefit of a slightly better ui"; 09:41Z on the mock-ups "i like the shorter bar", "idk about the little thumbnails
on the carousel options"; 09:55Z "I don't like that we have a special bulk view. I think it should just be able to do
more at once, and then each one is a separate generation … so there's no special UI for the bulk"; 10:03Z his card tap
"Build it like this", then "her picture should be above, references below, just like before".

**Why:** the live DB showed Adam pressing nine carousels one by one (09:22–09:25Z, same face, bust and positions).

## What changed

- **Her pictures** (`carouselEngine.ts`, `useCarousel.ts`, `CarouselBar.tsx`): the place takes up to `CAROUSEL_MAX` = 20
  (Pose control's `SWAP_BULK_MAX`). Pose control's BK1 drop contract: a drop or + ADDS after the others, one already in
  stays, a full place says so; `room` lets "Put N in the bar" land that many (`StudioPlay`'s place: `many`, `room`,
  `showsIncoming` with a waiting tile each). Several = "Her pictures · Bulk · one carousel each" + "Drop more · 4 of 20".
  "Use in Carousel" and `?photo=` still put that one picture alone.
- **The press:** one `builtin:carousel` run PER picture (`carouselPressBodies` = `carouselRunBody` per picture, byte for
  byte the run one picture makes), each its own normal try, sent one after the other as Pose control's (a refused one
  stops the rest). Her face, bust-up, the positions and the models go with every one. No "1 of 4", no "All 4", no
  grouping: the Output, the session strip and the tray are as for one carousel.
- **The page:** the first picture in today's keys (`picture`, `pictureLabel`, `pictureFrom`), the rest as a JSON list in
  `morePictures` (one picture = today's keys only; read back deduped, bad urls dropped, at most 20).
- **The foot (the shorter bar):** the models one row each — Prompts (the reader, ≈ one reading) · Slides · Grid (the Grid
  on) — with each model's Quality beside its picker (`EnginePicker compact`, a 32 px one-line trigger; Quality = the
  Menu), so the folded Settings row is gone (`PromptFoot settings.panel` null). Left of Generate: "4 carousels · 48
  slides"; Generate's words "Generate 4" (`generateWords`), its price the whole press's (one carousel × the pictures; the
  first picture's dry run prices them all — they ask the same calls), its tip "4 carousels, one run each; each: …".
  The Positions header says "12 slides each" with several. The Inputs popup labels the first picture "1 of 4".
- **Kept as before (his 10:03Z word):** her pictures on top, then Face, then Her bust · for the Grid; the Positions as
  text rows (no thumbnails).
- Row labels are now "Prompts", "Slides", "Grid" (were "… with"); the words that name a row follow.

## Checks

`npm run character-swap:golden` 434/434 (new CB7 checks: the page's keys, the drop contract and the cap, one run per
picture, the words), `carousel:templates-golden` 76/76 (the bar's pieces repinned for the Quality beside each model),
`studio:play-golden` 143/143, `wan:golden` 7/7, tsc 0, lint 0 errors, build clean. A local walk (dev server on the
production data, every write blocked, no Generate): 1, 4 pictures at 1440 light + dark and 390.
