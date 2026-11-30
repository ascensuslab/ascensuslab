# ST1 · The Studios' settings, as simple as Higgsfield, always max quality (2026-11-30)

Adam (owner): Image Studio and Video Studio show only what Higgsfield shows; everything else is set automatically for the
best quality. Agency agent; committed locally, not pushed.

**Shown (nothing else, every model)** — `STUDIO_SHOWN` in `src/lib/studio/play.ts`:
- Image Studio: the shape tiles (`size` / `aspect_ratio` / `ratio`) + the resolution class (`resolution`; SZ1/SZ1b).
- Video Studio: `resolution`, `duration` (Smart included), the shape (`aspect_ratio` / `ratio` / `size`), the sound
  (`generate_audio` / `audio` / `sound`).
- Tries, prompt, pictures, engine, character are not settings and are unchanged. The Seed row is gone from the fold.

**Hidden — chosen at send time by `studioAuto(fields, sent, kind)` (per field: `autoValueOf`):**
1. Quality ladders → the top step, ONLY when the model's own schema description says the higher step makes a better
   result (`/higher-quality|improves quality|preserves more detail|crisper|quality tier|quality of the generated/`, and
   not "not recommended"); names `quality`, `thinking`, `thinking_mode`, `enable_thinking`, `thinking_level`, `bitrate`,
   `bitrate_mode`, `input_fidelity`, `media_resolution`. Order minimal < low < standard < medium < high < xhigh < max
   (auto/default are off the ladder); a boolean → on; enabled/disabled → enabled. Otherwise rule 6.
   - Forced: Wan 2.7 / 2.7 Pro image `thinking_mode` on · Nano Banana 2 / 2 Lite / 2 ref / 2.1 (edit, ref) and Gemini Omni
     1.2 Flash `thinking_level` high · Nano Banana 2.1 `media_resolution` high · GPT Image 2 `quality` high · GPT Image 2.6
     (Flare, Sunburst) `quality` max · Grok Imagine Image 2.0 `quality` medium (its best) · Seedance 2.0 `bitrate_mode` high.
   - Kept the default: Wan 3.0 / 3.0 Prime `enable_thinking` (it parses an attached file/link; "not recommended" without
     one) · Seedream 5.0 Pro `thinking` (prompt optimisation; default enabled) · GPT Image 2.6 `complexity` (not a ladder
     name; default high = its top).
2. Pictures per request (`n`, `num_images`, `number_of_images`, `batch_size`, `max_images`) → 1 (Tries makes more runs).
3. `seed` → random: -1 when that is the model's default or its minimum; else not sent (Qwen 3.0 / 3.0 Pro sent a fixed 0
   before, Vidu Q2 Pro sent its default 0 — now the provider's default applies).
4. `watermark` → off.
5. `output_format` → `png` for pictures when offered (Flux 2 Pro, Flux 3, Seedream 5.0 Pro, MiniMax H3 image, GPT Image 2
   were jpeg); video keeps the model default (mp4).
6. Everything else (background, web/image search, prompt expansion / optimisation / extend, negative prompt, guidance,
   steps, safety / moderation, temperature / top_p, return_last_frame, draft, multi-shot, dynamic range, audio mode,
   bgm, elements, link, frames, compression…) → exactly what the Studio sent before: the model default, or the Studio's
   own override (`studioDefaults`: Smart duration). Nothing about prompt expansion or Wan changed.

**Saved state.** `studioShownSettings` drops saved values of hidden settings when the page reads its draft ("Use again",
a template, the remembered page); shown ones are restored. Stored rows and stamps are never rewritten; a try's details
panel still reads what the run actually got.

**Folded line** reads the shown rows only. **Price**: the estimate is fetched from the very inputs Generate sends (one
`sent` → `buildStudioInputs` → `/api/models/estimate`). The list-price estimator (`estimateUsd`) does not move for any
model with these changes (no price row keys on quality / thinking / format); the provider's quote on a key (GPT Image
token billing) does read the new body — not checked (no key in this clone, no paid run).

**Scope.** `StudioPlay` only (`/studio/images`, `/studio/videos`). Carousel (`/studio/carousel`, CarouselMode) has its
own page and is unchanged; Playground, Edit, Blueprints unchanged (`buildStudioInputs` / `sentSettings` untouched).

**Code.** `src/lib/studio/play.ts` (STUDIO_SHOWN, studioShown, autoValueOf, studioAuto, studioShownSettings),
`src/components/studio/play/StudioPlay.tsx` (the fold filtered, no Seed row, `sent` through `studioAuto`).

**Gates.** tsc 0 · lint 0 errors (45 warnings, none new) · wan:golden 7/7 · studio:play-golden 65/65 (12 new ST1 checks:
every Studio model in the saved schemas — 38 — shows only allowed settings and obeys rules 2–5; GPT Image, Nano Banana
2.1, Wan 2.7 Pro image, Seedream 5.5 / 5.0 Pro, Seedance 2.0 / 2.5, Wan 3.0, Qwen 3.0, Grok; a stale saved value
ignored) · size:golden 37/37. Build not run.
**Walk.** Throwaway public page (deleted, never committed) rendering the Studio's fold markup with the real `Setting` /
`ShapePicker` for Wan 2.7 Pro image, GPT Image 2 and Seedance 2.5; headless Chrome 1440 light. In it Seedance's Smart
reads "-1" because the saved schema has no option labels (the live schema's).
**Not verified:** a logged-in walk of both Studios, dark and 390; a real Generate; the provider quote for GPT Image high/max.
**Migration?** No.
