# VP1 · Video Studio's engine picker, two levels (2026-11-29, agency agent)

**Claim:** `src/components/studio/play/VideoModelPicker.tsx`, `src/components/studio/play/videoPicker.css`,
`src/lib/models/videoPicker.ts`, `src/lib/models/videoSpecs.ts`, `src/app/api/models/specs/route.ts`,
`public/studio/marks/{alibaba,bfl,google,kling,lightricks,minimax,nvidia,pixverse,tencent,vidu}.svg`; one line each in
`StudioPlay.tsx` and `app/(app)/studio/videos/page.tsx`; a note in `scripts/models-pictures/logos/ATTRIBUTION.md`.

**Ask (Adam):** in Video Studio, replace the model menu with a two-level picker (the pattern of the Umance app, none of its
names or assets): "Engine" + the model's name; Featured, then All models by family; a family's versions beside it with
resolution / length / Audio chips; search across everything; the chips must be TRUE.

**Decision.**
- Trigger: the family's mark, "Engine" over the name (+ the version's mode tag: References / Picture / Start and end …),
  a chevron. Panel (720 × ≤ 520, the popup glass): Search models · Featured = `DAILY_MODELS.video` · All models = one row
  per family (mark or initials, name, "<maker> · n versions", ✓ when the current model is in it, ›). Desktop: a family's
  versions sit in the right column — the current model's family on open, another after a 140 ms rest or a click.
  Phone (≤ 700): one column; a family replaces the list, "‹ All models" goes back. Typing = one flat list of versions.
- The set is Blueprints' ModelMenu rule (`takesPictures`: the daily models + image-to-video / reference-to-video) —
  159 models, 20 families today. ModelMenu is unchanged (Image Studio, Edit, Blueprints keep it).
- Families: a curated rule list in `videoPicker.ts` (Seedance, Vega, Wan, Kling, MiniMax Hailuo, Veo, Gemini Omni, Grok
  Imagine, PixVerse, Vidu, HappyHorse, LTX, FLUX, Ray, Midjourney, MAGI, Bach, Cosmos, Ready-made), matched on the
  catalog's id + family; anything else falls back to its catalog family / vendor name (today: "Van"). Marks: the door's
  `seedance.svg` / `wan.png` + ten lobe-icons (MIT) copied byte for byte from `scripts/models-pictures/logos/`; the
  one-colour ones invert in dark; no mark → initials.
- Chips come from each model's own input schema (`catalog.getModel` → `specOf`): resolution = the native options of
  `resolution` / `quality` (an `-sr` / `-esr` option is an upscale: named in the chip's tooltip, not in its range); when no
  input names a resolution, the price tiers' `quoteDefaults` do; length = the positive `duration` options or the slider's
  min–max; Audio = a `generate_audio` / `audio` / `sound` switch not forced off. Unknown → no chip.
- Server side, once: `GET /api/models/specs?kind=video` (signed in) reads every schema 12 at a time through `getModel`
  (cached a day per model, the fixture fallback), keeps the answer 6 h per instance, `Cache-Control: private,
  max-age=3600`; the browser caches it an hour. The list itself is the existing `/api/models?all=1&kind=video`.

**Gates.** tsc 0 · lint 0 errors (46 warnings, none new) · wan:golden 7/7 · build clean (no Turbopack warnings block).
Walk: headless Chrome over CDP at 1440 light + dark and 390 light + dark — open, Featured, a family beside (Kling) / in
place (Wan, Veo + Back), a version picked (`onPick` → the id), search "seedance 2.5" → 4 rows; 0 console errors.
**Not a logged-in walk:** `WAN_USER` / `WAN_PASS` are not on this machine, so the picker ran in a throwaway page (deleted,
never committed) fed by the real catalog and the real `videoSpecs()`; `/studio/videos` itself was not opened signed in.

**Migration?** No.

**VP1b (2026-11-29, Adam):** the picker (and `/api/models/specs`) lists reference-to-video versions only (`takesPictures`: a curated Featured version, a daily model, or `modeOf` = "References"); Picture, start-end, motion control, avatar, animate are hidden and an empty family disappears. Featured is now two family rows (`FEATURED_FAMILIES`, exact ids in order): Seedance (2.5, 2.5 Flash, 2.0) then Wan (3.0 Prime, 3.0 — "on veut garder uniquement WAN 3.0 et WAN 3.0 Prime"); no other version of either; All models = the 11 other families (`splitFeatured`, no duplicates). Snapshot: 13 families, 41 versions. Walked on a throwaway stand-in page (real catalog + real `videoSpecs()`), 1440 light/dark + 390 light/dark, 0 console errors. Blueprints' ModelMenu unchanged.
