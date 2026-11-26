# 2026-11-26 · ST1c · The Studio follows each model's own inputs

**Why.** Bartolic, trying ST1: "if we select wan 3.0 it has different inputs than a image model... like in playground we
nicely have exactly on which model what kind of parameters is possible, same should be in studio"; "the sizes should
show rectangles and aspect ratio"; "when @ it should show which we wanna reference".

**What.**
- **Settings are the Playground's.** The Studio draws the model's own rows from `playground/modelPageView.panelOf` with
  the Playground's controls (`InputsPanel` now exports `Setting` and `SeedSetting`), and sends them as the Playground does
  (`modelsView.inputsOf` over the defaults plus what was set). Wan 3.0 shows Sound, thinking, Link and Seed; Seedance
  shows Watermark, Return last frame, Draft and so on. ST1 only showed six named fields.
- **Files go where the model takes them.** `lib/blueprints/model.ts` `placeMedia`: each picture or video goes into the
  first of the model's file fields that takes its kind and has room. Seedance's pictures go to `reference_images` and
  its reel to `reference_videos`; ST1 sent both to the first list, so a reel on Seedance was refused. Wan still gets
  one `refers` list. `buildInputs` (Blueprints too) uses it. The Pictures line counts per field ("Pictures 2 of 30 ·
  Videos 1 of 10"), and an add that does not fit says why.
- **Shapes as rectangles** (`play/ShapePicker.tsx`). A size, aspect ratio or ratio setting shows one rectangle per
  shape with its ratio (9:16, 4:3, 21:9 …), and the sizes of that shape under it. "Picture 1" comes first where the
  model's default is a fixed shape (Seedream's 2048*2048 square, Nano's none). It is the default and picks the shape
  nearest picture 1, at its largest size: a reel frame on Seedream 5.5 goes out at 1584*2816. Adaptive defaults (Wan,
  Seedance) stay. Picture sizes are read in the browser (`play/useMediaSize.ts`).
- **@ list never clipped.** `blueprints/PromptBox.tsx` places the list fixed, under the box or over it near the bottom
  of the screen. Before, the side panel's scroll cut it off.

**Goldens.** `studio:play-golden` 13 → 19 (ratios, nearest shape, which settings follow picture 1, the sent settings,
Seedance's split, room). blueprints 31/31 unchanged. No migration, no paid run.
