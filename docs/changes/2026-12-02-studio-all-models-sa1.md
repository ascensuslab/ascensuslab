# SA1 · "Show all models" lists every model (2026-12-02)

**Asked** (Bartolic, 12-02): "all models should be displayed in the show all models … we will override that adam change,
the models we use are in favourites anyways". This overrides VP1b (Adam, 11-29: the Video Studio lists reference-to-video
versions only) and the Image Studio's image-to-image-only rule.

**What changed.**
- `videoPicker.videoListed` (was `takesPictures`) = every video model; `imagePicker.imageListed` = every image model.
  Both leave out what the Studio cannot run: the catalog's task "tools" (upscalers, segmentation, clean-up, background
  removal) and lip-syncs (no prompt) — `studioRuns`.
- A model's modes collapse into one row with its variants (`engineVariants` `MODE_SEGMENT` + `text-to-*`,
  `video-to-video`, `video-edit`, `extend`, `start-end`, `keyframes`, `audio-to-video`): MAGI 2 = References · Picture ·
  Text; Kling 4.0 = References · Picture · Text · From video. New mode labels in `modeOf` / `imageModeOf` ("Text",
  "From video", "Extend", "Sound", "Upscale", "Lip sync"), and the mode words are stripped from the names.
- Featured Seedance / Wan: the curated versions first, the family's others after them.
- The short menu (★ favourites) is unchanged; the default variant of a model is still References first.
- A text-only model in the Studio already reads "takes no pictures: the prompt only".

**Counts** (snapshot 11-29): video 284 versions in 29 families (was ~90), image 194.
Gates: tsc 0 · eslint 0 · studio:play-golden 102/102 · price:golden 9/9 (its PR3b check reads a name's first version,
and the 5 newly listed models with no published price read "priced at run") · size:golden 37/37.
