# SC1 · Seedance creative: the owner's Creative Video Engine in the Video Studio (2026-12-12)

**Ask (Bartolic, 12-12):** his handoff package "Seedance 2.5 Original Creative Video Engine" (built on his Mac:
`types.ts`, `manifest.ts`, `prompt-builder.ts`, `validator.ts`, the HANDOFF, two example requests) — "we need to implement
this as an engine". His rule: the video is fully ORIGINAL. Seedance gets only the prompt and @Image1..N; the source clip is
never sent to Seedance. His pick on the card (11:35Z): **"Clip for Neon only, as built"** — the engine takes a clip that
Gemini 4 Neon watches to write the prompt, and that is the clip's only use.

**His files, as he wrote them:** `src/lib/seedance/creativeEngine/{types,manifest,prompt-builder,validator}.ts`, byte for
byte except the `.ts` endings on their imports (the app's TS config). His system prompt, his physics presets
(pronounced default · natural · subtle), his appeal presets (flirty default · sultry · natural · candid), his tag rules and
his checker are the engine; nothing here rewrites them. `includeSourceVideoRef` stays false, so his manifest never gives
the clip a tag and his checker refuses any `@Video`.

**Engine rule (12-12):** the engine adds only (a) its Engine-menu row (Video Studio › Custom › "Seedance creative", its
detail pane: Gemini 4 Neon on OpenRouter writes, Seedance 2.5 Reference-to-video makes), (b) its bar inputs, (c) its
server run. The strip, sessions, Output, player, Lightbox, Save, drag and All generations are the Studio's own.

**The bar** (`components/studio/play/seedanceCreative/`, the plain model's `SlotsPanel` + Menu rows + `Setting` rows):
- **Clip** (Neon only): one reel, ≤ 30 s, from Trending / Saved / a drop; its length read for the duration.
- **Her references:** Face (★ face), Expressions (her Expressions sheet, else the Faces sheet), Body (the Bodies sheet,
  else ★ body), Outfit (empty unless picked), + More of her. Each tile shows its @Image tag; a click swaps it from the
  right side; they follow a character switch like every Studio input.
- **Products, props, scene:** labelled tiles with a name each (his `NamedAssetInput`, the label Neon sees).
  10 pictures in all (the llm node's cap per message).
- **The prompt:** Appeal and Physics (Menu dropdowns, his defaults), an optional note to Neon, **Write** (≈ price) →
  the prompt lands in the box, editable, with its word count and a line naming any @Image the prompt leaves out (a
  warning; a tag with no picture in the bar blocks Generate).
- **Settings:** every Seedance 2.5 r2v field from the Atlas schema (Duration Auto = the clip's length, 4–30 s; ratio;
  resolution; sound; seed …), as on the plain model.
- **Generate** (≈ price, the live Atlas quote) = ONE plain Seedance 2.5 Reference-to-video try (`runDefinition` with the
  model's own definition, the account's Atlas key, the pictures in @Image order, the box's prompt). The try is the
  Studio's normal try. Blocked → the reason under the button.

**The write run** = system workflow `seedance-creative` ("Seedance creative · prompt", `lib/seedanceCreative/model.ts`
`scDefinition`, recipe `lib/recipes/seedanceCreative.ts`, `POST /api/studio/seedance-creative` via `runSystemRoute`):
plan (his manifest + `buildPreparedLlmRequest`) → write (llm node, Gemini 4 Neon, reasoning medium, the clip + every
picture with its attachment line) → check (his `normalizeSeedancePrompt` + `validateSeedancePrompt`) → repair (one more
Neon call with his `buildRepairUserMessage`, only when the check failed) → final. Stamped `params.studio.page "sc-step"`,
so it never shows as a try in the strip; the bar reads its `prompt` output. ≈ $0.10–0.15 per write (OpenRouter
$3 / $15 per M tokens).

**Neon on video:** the llm node refuses video for every workflow since 12-03 (`NEON_VIDEO_OFF`). This workflow alone is
let through (`lib/reels/definition.ts` `NEON_VIDEO_ALLOWED`, read with the run's slug — `NodeCtx.workflowSlug`).

**Golden:** `npm run seedance-creative:golden` — his package's own checks on his two examples (cooking pasta, backyard
aerial), the workflow validated against the real node registry, the recipe on a fake runtime (write ok · repair · fail),
the request reader's refusals, the Neon fields word for word, the bar's binding and blocks.

**Not done (follow-ups):** her voice as @Audio1 (the agency voice samples are not on our storage yet); the Outfit Edit
helper; a "usage" line per product (the note covers it); more than 10 pictures; the repair goes as one user turn (his
package sends it as a second turn); HANDOFF's options of replacing `builtins/seedance.ts` or the reels `prepare.ts`
were not taken — it is an engine.
