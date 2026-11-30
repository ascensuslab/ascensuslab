# SZ1 · Classic resolution names only (2026-11-30, agency agent)

**Claim:** `src/lib/models/sizeClass.ts` (new, pure) + `scripts/size-class-golden.mts` (new, `npm run size:golden`);
display wiring in `studio/play/ShapePicker.tsx`, `studio/play/StudioPlay.tsx` (the folded Settings line),
`models/modelsView.ts` (`optionLabel` / `optionTitle` / `tierText`, `costView`, `tierRows`), `playground/modelPageView.ts`
(`panelOf` takes the model's kind; options carry a `title`), `playground/InputsPanel.tsx` (seg / menu titles),
`blueprints/StepPanel.tsx` + `blueprints/bits.tsx` (`MenuOption.title`, Seg renders it), `lib/models/imagePicker.ts` +
`videoPicker.ts` (engine-menu chips), `feed/feedItems.ts` + `lightbox/*` (the Output info row, `LbRow.title`),
`history/run/runViewModel.ts` (Size row, size values), `runs/runModel.ts` (settings line), `studio/studioView.ts` (the old
video Studio's Resolution row), `lib/imageEdit/models.ts` (the old Image mode's GPT sizes).

**Ask (Adam):** in the Studio Settings the Size control read raw pixels (`2160×2880 | 768×1024`); then, widened: *no model,
photo or video, may show anything but classic resolution names anywhere in the app.* Display only — every value sent to a
provider is unchanged.

**Decision.**
- **Pictures → 1K / 2K / 4K (8K)** by megapixels (decimal, 10⁶ px), not the long side: **≤ 2 MP → 1K, ≤ 5 MP → 2K,
  ≤ 20 MP → 4K, above → 8K.** Checked against the catalog: GPT Image's own price tiers (1K ≤ 2 MP, 2K ≤ 5 MP, 4K ≤ 8.29 MP)
  and MiniMax H3 (4096×4096 = 16.8 MP called 4K). A K name counts as its square: `1.5K` (1536² = 2.4 MP) → 2K; `1k` → 1K.
  GPT 3:4: `2160×2880 | 768×1024` → **4K | 1K**.
- **Videos → 480p / 720p / 1080p / 1440p / 4K (8K)** by the 16:9 height of the same pixel count (= the short side of a
  16:9 / 9:16 frame; it keeps squares honest: Wan's 624² is 480p's pixel count, 960² is 720p's, 1440² is 1080p's): < 600
  → 480p, < 900 → 720p, < 1260 → 1080p, < 1800 → 1440p, < 3240 → 4K. Names: `720P` → 720p, `768P` → 720p, `540p` / `360p`
  / `240p` → 480p, `2K` → 1440p, `4k` → 4K. Upscale options read `1080p upscaled` (`1080p-esr`), `… · 60 fps` for `& 60fps`.
- **Two of one class in one list:** in different shapes the shape tells them apart (`1K · 1:1`, `1K · 4:3` — a flat
  list such as the old Image mode's GPT sizes); in one shape the larger gets a `+` (Seedream 1:1: `2K+ · 2K · 1K`;
  MiniMax `720p` / `768P` → `720p · 720p+`). Never pixels.
- **Pixels only in tooltips:** each size button / menu item has `title` = what the model calls it (`2160×2880 px`,
  `768P`); the shape tile's tip lists `4K (2160×2880) · 1K (768×1024)`; the Feed Output row's tip has the file's pixels.
- **Free text** (price tier names, an old `Square HD (1024×1024)` label): a pixel size becomes its class
  (`Low · 1024×1536` → `Low · 1K`) or is dropped when the text already names a K (`Square 2K · 1152×1152` → `Square 2K`);
  odd p / K names become their class. Non-sizes (`auto`, `default`, `square_hd`, `high`) stay as written.
- Where it shows: the Studio's (Image, Video, Edit, Blueprints, Playground) size rectangles' Size row and tips, every
  size / resolution select and segment (Playground, Studio, Blueprints), the folded Settings summary, the engine-menu
  chips (`1K–4K`, `720p–1080p`), the Playground's price tier words, the Feed / Saved lightbox Output row (`720p · 16:9`),
  History's run view Size rows, runs' settings line, the old Wan / Seedance Studio's Resolution row, the old Image mode.

**Golden.** `size:golden` 19/19: the classes, names, upscales, collisions, free text, chips, `optionLabel`, the old GPT
list, `showsOddSize`; and **C — every picture / video model of `catalog.snapshot.json` (478): 1,606 price tier names
and 872 tier size values (236 models), plus the 98 saved schemas' 555 size / resolution options (79 models), as the list
and as the shape picker show them — 0 odd labels.** Run once with `SIZE_SCHEMAS=<dir>` over a download of all live
schemas: 474 models read, 1,836 options over 332 models, 0 odd labels (4 schemas could not be fetched; nothing could not
be mapped — the values left as written are the non-sizes listed by the run: auto, default, square_hd, landscape_16_9, low
/ medium / high …).

**Repins:** `models:page-golden` (the Kling tier `1080P · Sound enabled` reads `1080p · …` in costView and tierRows),
`runs:ui-golden` (Measure the clip: `Size = 576 × 1024` → `Size = 480p`), `feed:ui-golden` (Output `1280 × 720 · 16:9` →
`720p · 16:9`), `studio:ui-golden` AR2 (GPT `1024 × 1536` → `1K · 2:3`; breakdown `1K · 1:1 · Medium · …`).

**Gates.** tsc 0 · lint 0 errors (45 warnings, none new) · wan:golden 7/7 · size 19/19 · studio:play 53/53 · models:page
308/308 · runs:ui 131/131 · feed:ui 297/297 · edit 25/25 · blueprints 34/34 · models 169/169 · models:run 133/133 ·
mcp:models 133/133 · history:ui 98/98 · run-sheet:ui 110/110 · workflows:builtins 320/320. `studio:ui-golden` fails SR1 and
then stops on a missing `design/` file on clean HEAD too (not this slice; its AR2 repin is unexercised here);
`carousel:golden` needs the untracked `design/` folder. Build not run.
**Walk:** dev server on 3005, a throwaway public stand-in page (deleted, never committed) rendering the real Settings
rows (`panelOf` + `Setting` + `ShapePicker`) from the live schemas of GPT Image 2.5 Flare Edit (3:4 → `4K | 1K`), Wan
3.0 Prime and MiniMax H3 image-to-video (menus read back: `1080p · 720p · 480p · 720p upscaled …`; `480p · 720p [768P] ·
1440p [2K] · …`), Seedream 5.5 Edit in the Playground (`2K+ · 2K · 1K`); headless Chrome screenshots at 1440 light.
**Not verified:** a logged-in walk of `/studio/images`, `/studio/videos`, the Playground, Feed (no `WAN_USER` / `WAN_PASS`
on this Mac); dark mode and 390; the engine-menu chips on screen (golden only).

**Migration?** No.
