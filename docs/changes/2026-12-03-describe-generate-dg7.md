# DG7 + DG8 · Describe & generate: pick the models and the meta prompt; a meta prompt with no fixed reference list (2026-12-03)

**Asked (Bartolic):** "instead of locking us into one model, in the settings, have which model to use and also which meta
prompt to use, so we can quickly test different models" · "we also want the actual generation model to be on different
models" · on the meta prompt: "it always expects three images, but that's not necessarily the case … remove … how many
references, and what these references are … the goal of the meta prompt is always to prepare the image very in detail,
like every kind of micro pose, the vibe … expression, micro expressions … and the lighting".

## DG7 · Settings (folded, in the foot) gets three menus
- **Describe with**: the picture readers of `src/lib/llm-models.ts` `PICTURE_READERS` (DeepSeek V4.1 Flash = default,
  Gemini 4 Neon, Gemini 3.8 Flash, Gemini 3.5 Flash Lite, Grok 4.7, Qwen3 VL 235B, GPT-6.1 Sol, Claude Sonnet 5.5), each
  with ≈ one call. The run carries `reader` (a `select` input of the outline); the recipe calls only a listed one.
  `readerNameOf` names any of them on the try.
- **Meta prompt**: Auto (A, or C when the reader sees her references: as before), A, C, or one of his own templates
  (`/api/studio/helper-templates`, by name: its instructions become `system`; a deleted one falls back to Auto). The name
  rides as `templateName`.
- **Generate with**: `src/lib/describeGenerate/generators.ts` `MAKERS`: Seedream 5.5 Edit (default), Seedream 5.0 Pro,
  Nano Banana 2 Dev, Nano Banana Pro Dev, GPT Image 2.6 Sunburst / Flare, Grok Image 2.0 Dev. Per model: its pictures'
  field and cap (Grok takes 3: Generate says so before anything runs), its size (Seedream / GPT: one of its schema's
  W×H sizes, read like Seedream's; Nano Banana / Grok: `ratio@resolution`, the picture's nearest ratio), its qualities,
  ≈ a picture. The run carries `maker`; `makerFields` turns refs + prompt + size into that model's fields. Seedream 5.5
  Edit's fields are byte for byte the ones of before (golden).
- All three are kept with the draft. **Left at the defaults, a press sends exactly what it sent before** (no `reader`,
  `maker` or `templateName` input).

## DG8 · the built-in meta prompts A and C
- Paragraph 1 no longer assumes a reference list. A (photo only): one fixed identity line. C (sees her references): the
  reader writes the identity line from the references it sees, never assuming how many or what they are.
- The ask no longer lists or names her references (`describeAsk`), only says (C) that the pictures after the photo are
  her references in Image order, and (DG4) which Image the outfit is.
- "Seedream 5.5 Edit" → "an image model" (the maker is picked). The pose paragraph names micro-expressions and the vibe.
- Everything else is word for word as before. The texts: `/mnt/project-files/describe-meta-dg8/`.

## Gates
tsc 0 · lint 0 errors · describe:golden 68/68 (repins: the ask's two checks) · character-swap 285/285 ·
character-swap-video 223/223 · studio:keep 39/39 · studio:play 125/125 · system-runs 25/25 · models 169/169 · wan 7/7 ·
studio:source (W, "S Trending is the Hub", "S an aimed drop" fail on main too) · build.
