# SZ1b · One size per class: the true one (2026-11-30, agency agent)

**Ask (Adam):** *"garde le vrai 2K"* — SZ1 showed Seedream 5.5 Edit 1:1 as `2K+ · 2K · 1K` and MiniMax as `720p · 720p+`.
No "+" anywhere: when several options of one shape fall in one class, offer only the true one for that class.

Then (Adam, *"do it like Higgsfield"*): Higgsfield never offers upscaled resolutions inside a model's resolution choice —
upscaling is its own Upscale tool — so no upscale option is offered among a model's resolutions.

**Claim:** `src/lib/models/sizeClass.ts` (`sizeChoices`, `shownSizeOptions`, `keptSizeValue`, `offeredSizeField`,
`offeredSizeValue`; `classicLabels` loses its "+"; `showsOddSize` now flags "2K+"), `lib/studio/play.ts` (`sentSettings`
takes the model's kind), `studio/play/ShapePicker.tsx`, `playground/modelPageView.ts` (`panelOf`'s options),
`models/modelsView.ts` (`inputsOf(fields, values, kind?)`), `playground/ModelPage.tsx`, `studio/play/StudioPlay.tsx`
(folded Settings line = the option shown selected), `edit/EditPage.tsx`, `blueprints/StepPanel.tsx`,
`lib/imageEdit/models.ts`; goldens `size-class-golden.mts`, `studio-play-golden.mts`.

**The rule (exact).**
- "One shape" = options with the same ratio (pixel sizes; SZ1's ratio word), or all the options without a ratio (K names,
  p names) together. An upscale (` upscaled`) or a frame rate (` · 60 fps`) is its own class. A flat list mixing shapes
  (`1K · 1:1`, `1K · 4:3`) loses nothing — different shapes are not duplicates. A non-size option is always offered.
- **Pictures:** of two or more options of one shape in one class, the one nearest the class's canonical size in
  megapixels on a log scale is kept: 1K = 1024² (1.05 MP), 2K = 2048² (4.19 MP), 4K = 4096² (16.8 MP), 8K = 8192². When
  every option of the class sits below the canonical size — a 4K class of ≈ 8.3 MP 3840×2160-ish frames — that means the
  largest is kept (above it: the smallest).
- **Videos (amended, Adam):** the LARGEST option of the class (by its 16:9 height), still read with the classic name:
  MiniMax `720P` / `768P` → `768P` kept, read `720p`, tip `768P · 1366×768` (an odd plain p name's tip now adds its 16:9
  frame); `720P` hidden. The BytePlus upscaler's `240p 360p 480p 540p` → `540p`.
- A tie keeps the larger, then the model's first.
- **Upscales (Higgsfield's way):** an upscale option (`-sr` / `-esr`, any case, incl. `1080p-esr & 60fps`) is never
  offered when the list has native resolutions. A saved / default value on one maps to the native option of its class,
  else the highest native one (MiniMax `4k-sr` → `768P`; Seedance `1440p-sr` → `4k`). A list with no native option (a
  dedicated upscaler) keeps its options; the BytePlus video upscaler's options are plain targets (`240p … 8k`), not
  upscale names, so only the class rule applies there (`240p 360p 480p 540p` → `540p`).
- The engine-menu resolution chip already read native heights only; its tip no longer says "upscaled up to …", nor does
  the price chip's (upscale tiers were already outside its range). A size / resolution setting's control (segment or
  menu) is chosen by the options offered: Wan 3.0's Resolution is now a 3-option segment.

**Hidden = display only.** Stored data is never rewritten. A value that points at a hidden option — a saved try, a
template, the current value, the model's default — shows and selects the kept option of its class (the control never
shows nothing selected) and is **sent** as the kept one, so what is shown is what is made: `sentSettings` (Studio, Edit,
Blueprints) maps a hand-set hidden size and sends the kept one when an unset size's default is hidden; "Like picture 1"
and the Studio's start shape pick among offered sizes only; the Playground's `inputsOf(…, model.kind)` maps likewise.
MiniMax's default `768P` is the kept one, so it stays and is sent as `768P`; a saved `720P` shows `720p` (= 768P) and is
sent as `768P`. Read-only displays of a past try (History, runs, Feed) keep their label: they show what was actually made.

**Results.** Seedream 5.5 Edit: every shape `2K · 1K`, 1:1 = 2048² / 1024² (1536² hidden); 24 options → 16. MiniMax H3
(live schema: `480P 720P 768P 1440p-sr 4k-sr`, default `768P`): `480p · 720p` with 720p = 768P; a saved 720P → 768P
(display, selection and what is sent). Upscales hidden on 24 saved-fixture models (85 options; every default is native):
Wan 3.0 / 3.0 Prime (×3 each) `720p/1080p/1440p/4k-esr` → offers 1080p · 720p · 480p; Seedance 2.5 (×3) all 8 `-sr/-esr`
→ 480p · 720p · 1080p · 4K; Seedance 2.5 Flash (×3) `720p/1080p-esr` → 480p · 720p; Seedance 2.0 (×3) `720p/1080p/1440p-SR`
→ 480p · 720p · 1080p · 4K; Kling 4.0 (×4) `1080p/2k/4k-esr` → 720p · 1080p · 4K; MiniMax H3 developer (×3) / max (×2)
`1440p-sr 4k-sr`. Saved fixtures: **30 (model, shape) pairs lost an option, 38 options hidden** —
Seedream 5.0 Pro / 5.5 (edit + text-to-image), Seedance 2.5 (sr / esr upscale twins), BytePlus video upscaler
(`240p 360p 480p 540p` → `540p`). Over SZ1's full download of the live schemas (474): 92 pairs, 120 options.

**Golden.** `size:golden` 29/29 (C also: no upscale offered by a model with native resolutions; D: Seedance 2.5's
upscales and their mapping, MiniMax 4k-sr / 1440p-sr → 768P, a list of upscales only keeps them): A/B repinned (no "+"; `2K+` / `720p+` are odd), C (every saved schema: no label shows a
"+", every (model, shape) offers at most one option per class, a hidden option maps into its own shape and class), D
(Seedream 5.5 Edit, MiniMax incl. panelOf / sentSettings / inputsOf and the 768P tip, the 8.3 MP case, videos the
largest, sr / esr twins, flat lists). Repins: `models:page-golden` (Wan ref Resolution `menu, 7` → `seg, 3`; two counts of menus / native pickers),
`studio:play-golden` (the price chip's tip without "upscaled up to $0.59/s";
and a hand-set `1536*1536` is now sent as `2048*2048` (two checks; one new check that a kept
`800*1424` stays)).

**Gates.** tsc 0 · lint 0 errors (45 warnings, none new) · wan:golden 7/7 · size 29/29 · studio:play 53/53 · models:page
308/308 · runs:ui 131/131 · feed:ui 297/297 · edit 25/25 · blueprints 34/34 · models 169/169 · models:run 133/133 ·
mcp:models 133/133 · history:ui 98/98 · run-sheet:ui 110/110 · workflows:builtins 320/320. Build not run.
**Walk:** dev server on 3005, a throwaway public page (deleted, never committed) rendering the Playground's real
`Setting` (`panelOf` + `ShapePicker`) for Seedream 5.5 Edit from the saved schema: 1:1 reads `2K · 1K`, 2K selected for
the default and for a saved 1536² value; headless Chrome at 1440 light.
**Not verified:** a logged-in walk of the Studios, Playground, Edit, Blueprints; dark and 390; a real Generate.
**Migration?** No.
