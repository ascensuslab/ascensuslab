# CT1 · Carousel: each position is a prompt with its own model (2026-12-18)

**Ask** (Bartolic, 12-17 15:34Z): "we have the prompt, the method, right? And we assign that prompt a model … with
carousels, I feel like this is even more important. So whenever we have a prompt template … we have a default model
assigned to it. And obviously we should be able to change it. So when someone makes a template, it should also attach a
model to it." 12-18 05:32Z: it is the **Carousel engine** that changes, not the plain Studio's prompt templates (TM2,
PR 509, closed unmerged).

**What changed**
- A Carousel template (= a position: Now, Big, Moment, Pro, an account's own, the Grid) has a `model`: `{ id, name,
  quality }` in its `workflow_presets` row (`values.model`, slug `studio:carousel`; no migration). Built-ins and rows
  without one = Nano Banana 2 at 1K (the Grid at 4K), today's. `lib/studio/carouselTemplates.ts` `templateModelOf`,
  `defaultTemplateModel`; the store keeps it (an edit that does not name one keeps it); the route passes it.
- The bar: every position row shows its model under its name with the Studio's own Engine picker (the model's mark and
  name, models only, image-to-image) and its Quality. Picking there changes it for this carousel only (the page's
  `posModels`, `CarouselPicks.pos`); "Reset" goes back to the template's. The foot's Slides and Grid pickers are gone;
  Prompts (the reader) stays. "Default · 4 × 2 + Grid" also resets the rows' models. A model that cannot go stops Generate
  with "<position>: <why>".
- The template manager (Edit): a Model row under the name, saved with the template; a new template starts on the model
  of the one it is copied from; the list shows each template's model; each part's title names it.
- The run (`builtin:carousel`, still version 4): one optional input `slideModels` = `{ <position key>: { maker,
  makerSpec?, makerName?, size? } }` for positions not on Nano Banana 2 at 1K. The recipe sends each slide on its
  position's model (`slideCallOf`); the rest on `maker` as before. A default press is today's body byte for byte. The
  Grid's model rides in `gridMaker` / `gridSize` as before.
- The price: the dry run prices each own-model position as its own map step (`edit_<key>`, its slide count) beside
  `edit`; the bar shows one Generate price line per model. A run read back names every model it used (History steps per
  slide, Use again gives each position its model back). An old page's single slides pick is read into every pose position.
- Unchanged: the picture reading (Gemini reads her picture once; front / side / behind / far, face full / partial /
  hidden → face picture sent or not), the prompts' texts, the Grid's reading.

**Checks**: tsc 0 · lint 0 errors · wan:golden 7/7 · carousel:templates-golden 86/86 (4 repins named in the file: the page
picks, a run read back, the bar's source, the dry-run source; + section I, 10 checks) · workflows:builtins-golden 328/328
(repin: the carousel definition pin and its input list, + slideModels) · routes 251/251 · worker green · parity = main's
22 known failures, same set · character-swap, carousel bulk / grid, studio:play green · build clean. Walk (dev server,
carousel templates mocked: Pro on Nano Banana 3 2K, an own "Mirror selfie" on GPT Image 2.6 Sunburst): 1440 light + dark,
390, 0 console errors; only the free dry run was allowed out.

## On ship (held back while parked)
Parked 12-18 (his word). The CHANGELOG line and the CODE_MAP clause are kept out of the branch so the busy shared lines don't conflict with main. When it ships:
- `docs/CODE_MAP.md`, Studio row, right after `` `workflow_presets` slug "studio:carousel" `` (inside its parenthesis), add:

  ```text
  ; CT1 2026-12-18 each position its own model — `docs/changes/2026-12-18-carousel-position-models-ct1.md`: a template's `model` (values.model, `templateModelOf`), the bar row's picker + Quality (`CarouselBar` `RowModel`; `CarouselPicks.pos`, the page's `posModels`; `play/useMakerPicks`), the run's `slideModels` (`lib/carousel/makers.ts` `slideModelsOf` / `slideCallOf`, the estimate's `edit_<key>` steps), the foot keeps Prompts only
  ```
- `docs/CHANGELOG.md`: one CT1 line at the top (each position its own model; Reset; the template form's Model; old Slides pick read into every position; one price line per model).

