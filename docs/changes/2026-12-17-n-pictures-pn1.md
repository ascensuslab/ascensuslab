# PN1 · Studio + All generations: a try of N pictures shows all N — 2026-12-17

**Asked (Bartolic 12-17 14:43Z, on Adam's try):** "Check if it's displaying. Why is it displaying only one and not five?"
Adam made one GPT Image 2.6 Sunburst Edit try (Katzu) with **N = 5** (run `9f3ca053`, generation `68af2901`, 14:39Z).

## What happened

The model made all five: the generation's `image_urls` holds `output_0.png` … `output_4.png`, the run step's outputs list
the five, and History already showed five tiles. Two readers dropped four of them:

- **The Studio** (`components/blueprints/triesView.ts`): a try's view carried one `url`, the row's first file, so the
  Output, the strip, Select, Save, Download and the Lightbox only ever had picture 1.
- **All generations** (`components/feed/feedItems.ts outputsOf`): a row's every file was a tile only for a swap; any
  other row showed its first (a Krea 2 row's second file is its raw, a swap's raws are split off). A model run's N
  pictures fell under "any other". "Made from this" and the ✦ counts read the same rule (`lib/madeOutputs.ts`), so they
  counted one.

## What changed

- `triesView.ts`: `TryView.urls` = every file of a **run's result row** when it holds more than one (absent = `url`
  alone, so a single-file view is byte for byte as before and a tab copy kept before this reads as before);
  `tryFilesOf(view)` reads it. A row that is a try of its own (OS2: an old swap's graded + raw pair, a Krea 2 final +
  raw) and a step standing in keep their first file. Nothing new is read: the same columns, the same SQL function.
- `StudioPlay.tsx`:
  - the Output shows the try's N pictures together (`.st-many`: one row up to 3, 4 = 2 × 2, then 3 across), each at its
    shape and as big as all fit the stage; a click opens it in the Lightbox, each drags into the bar like the single one;
  - the header says « · 5 pictures »; **Save** takes all of them, **Download** is one zip (`try-19.zip`, the
    running-jobs tray's row); each picture's Original is in the Lightbox;
  - the strip's tile shows the first picture with a count (grid mark + 5) bottom right, its title « · 5 pictures »;
  - Select → Download / Save takes all N files of a picked try (`try-19-1.png` …);
  - the Lightbox walks every picture: « Try 19 · 2/5 » (`outputLightbox.ts PlainTry.part`).
- `feedItems.ts outputsOf` + `madeOutputs.ts outputsOfRow`: a model run's row (mode "model" / `params.run`) is one tile
  per file, like a swap's; every other row as before.

## Gates

tsc 0 · lint 0 errors · build clean · wan 7/7 · tries-view 21/21 (6 new: N files → urls, one file → no urls, working,
an own row's graded + raw, a step standing in, tryFilesOf) · repins already-made E10 + G5/G6 (a model run's two files
are two tiles; another row of two still one) 82/82 · studio-open 80/80 · studio-open-kept 108/108 · studio:play 144/144
· feed:ui 356/356 · feed:lite all · feed-light 40/40 · saved 420/420 · originals all · voice-engine 62/62 ·
studio-open-one 72/73 (S4, red on main too). Walk on the dev server as the team's admin (no Generate, every write
blocked): Adam's try opened by `?open=` shows its 5 pictures at 1440 light + dark and 390, the strip tile reads 5, the
Lightbox opens on « Try 19 · 2/5 » with 44 items (40 tries + 4), All generations shows the five; 0 page errors.
