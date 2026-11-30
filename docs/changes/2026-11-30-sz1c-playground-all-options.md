# SZ1c · The Playground offers every size option (2026-11-30, agency agent)

**Ask (Adam):** *"all the upscale options etc. must stay visible in the Playground; the Playground must be very close to
Atlas, with more flexibility in settings."* SZ1b (one true option per class, no upscale) is the **Studios'** rule only.

**Claim:** `src/lib/models/sizeClass.ts` (`SizeMode`, `classicLabels(…, mode)` + `detail`, `sizeChoices` /
`shownSizeOptions` / `keptSizeValue` / `offeredSizeField` / `offeredSizeValue` take `mode`), `models/modelsView.ts`
(`optionLabel(…, mode)`, new `optionDetail`, `inputsOf(…, kind, mode)`), `playground/modelPageView.ts` (`panelOf(model,
values, mode)`, `SettingOption.detail`), `playground/InputsPanel.tsx` (the panel passes `"playground"`; `Setting` takes
`mode`; segments, menus and the phone picker show the detail), `playground/ModelPage.tsx` (`inputsOf(…, "playground")`),
`studio/play/ShapePicker.tsx` (`mode` prop; the Size row shows the detail), `playground/playground.css` (`.pg-dt`); goldens
`size-class-golden.mts`, `models-page-golden.mts`.

**The switch.** One argument, `mode: SizeMode = "studio" | "playground"`, on `sizeChoices` and everything built on it —
the rule is not duplicated: in `"playground"` `sizeChoices` hides nothing and maps nothing, so `offeredSizeField` returns
the field as it is and `offeredSizeValue` the value as it is. `"studio"` is the default everywhere: Image / Video Studio,
Edit and Blueprints call the same helpers without `mode` and keep SZ1b exactly (the A–D goldens unchanged). Only the
Playground passes `"playground"`: `InputsPanel` → `panelOf`, `Setting` → `ShapePicker`, and `ModelPage` → `inputsOf`.

**What the Playground offers.** Every option of the schema, in the schema's order: the in-between sizes (Seedream 1536²),
every upscale (`-sr`, `-esr`, `1080p-esr & 60fps`), MiniMax's 720P and 768P, the upscaler's 240p–540p. The value sent is
exactly the option picked (a saved 720P is selected and sent as 720P; no mapping).

**Labels.** SZ1's classes stay the label. In the Playground a short `detail` is shown small and muted beside it
(`.pg-dt`), in the same chip / menu row (`label · detail` in the phone's native picker and in tips):
- **Upscales** always: label `<class> upscale`, detail the model's method — `1080p upscale` `SR` / `ESR` / `ESR 60fps`,
  `4K upscale` `ESR`.
- **Twins** (two or more options of one label in one list / one shape): pictures their pixels — square `2048²` /
  `1536²`, other shapes `1728×2304` (a K name: its square, `1.5K` → `1536²`); videos the model's own name — `720p` `720P` /
  `720p` `768P`, the upscaler's `480p` `240p` … `540p`; a video pixel size `1280×720`.
- An option alone in its class has no detail (`1K`, `480p`). Still alike after that (never in the catalog): the value as
  written. The main label never shows pixels or an odd name (the golden's `showsOddSize` still holds on it).
- Seedream 5.5 Edit 1:1: `2K 2048² · 2K 1536² · 1K`. Seedance 2.5 text-to-video (schema order): `480p · 720p · 720p
  upscale SR · 720p upscale ESR · 1080p · 4K · 1080p upscale SR · 1080p upscale ESR · 1080p upscale ESR 60fps · 1440p
  upscale SR · 1440p upscale ESR · 4K upscale ESR`. MiniMax: `480p · 720p 720P · 720p 768P · 1440p upscale SR · 4K
  upscale SR`. Wan 3.0 ref's Resolution is a 7-option menu again in the Playground (3-option segment in the Studio).

**Golden.** `size:golden` 37/37 — new **E**: every saved schema's size field (555 options, 79 models) offers all its
options in the Playground (the field and `panelOf`'s row), selects and sends each as itself (`offeredSizeValue`,
`inputsOf`), no two options read alike (label + detail) in the list or in a shape, no main label odd; Seedream, Seedance,
MiniMax, the upscaler, the K-name and same-detail fallbacks; the Studios still offer Seedream 16 options and MiniMax
`480p · 720p` with no detail. Repins in `models:page-golden` (the Playground's InputsPanel): Wan ref Resolution back to
`menu, 7` (SZ1b had `seg, 3`; the Studio's 3 now asserted beside it), the desktop menus `Resolution 1080p · Duration 5 s`,
the phone's native pickers 2.

**Gates.** tsc 0 · lint 0 errors (45 warnings, none new) · wan:golden 7/7 · size 37/37 · studio:play 53/53 · models:page
308/308 · models 169/169 · models:run 133/133 · mcp:models 133/133 · runs:ui 131/131 · feed:ui 297/297 · edit 25/25 ·
blueprints 34/34 · history:ui 98/98 · run-sheet:ui 110/110 · workflows:builtins 320/320. Build not run.
**Walk:** dev server on 3005 (the stale `.next/dev` from SZ1b's deleted test page made Turbopack panic and reload in a
loop; moved out to the scratchpad), a throwaway public page (deleted, never committed) rendering the Playground's real
`Setting` (`panelOf(…, "playground")` + `ShapePicker`) from the saved schemas of Seedream 5.5 Edit (1:1, default 2048²)
and Seedance 2.5 text-to-video (Resolution menu opened; its max-height lifted for the picture only — the real menu
scrolls past 280 px); headless Chrome at 1440 light, 0 console errors.
**Not verified:** a logged-in walk of the Playground, Studios, Edit, Blueprints; dark and 390; a real Generate with an
in-between or upscale option.
**Migration?** No.
