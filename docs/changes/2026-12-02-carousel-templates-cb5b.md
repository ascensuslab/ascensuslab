# 2026-12-02 · Carousel templates: the positions' prompts editable, new positions (CB5b)

**Ask.** The owner wants to "edit the template and do something else", to have "the freedom to change the prompt / meta
prompt", and to see which steps a carousel takes. The prompts behind the Carousel engine's four positions (Now, Big,
Moment, Pro) and the Grid become **Carousel templates**:
- Each one can be read, edited, copied under a new name (which makes a new position, e.g. "Pool") or deleted.
- The run uses the account's versions.
- With nothing edited, a press is exactly as before.

## Decisions
- **The built-ins come from the code.** Their texts come from the code's own constants
  (`lib/carousel/prompts.ts` / `grid.ts`). The slotted prompts are found by running `buildSlidePrompt` / `gridPrompt` on
  slot names, so there is no second copy of the words. `prompts.ts` wording is unchanged; it only gains
  `mergedPromptWith`.
- **A position has three texts.** A pose position has:
  - **What Gemini is asked**: its line in the one reading. Now's is the reading's whole start, ANALYSE.
  - **The picture prompt · her face shows**: Nano Banana 2 · 1K · her picture and her face.
  - **The picture prompt · her face hidden**: her picture only.

  The Grid has its reader prompt and **the grid prompt** (4K · her picture, her face, her bust).
- **Slots.** The pose slots are `{shot} {framing} {holding} {keep} {face} {pose}`. The Grid's are `{shot} {place}
  {framing} {keep} {shot 1}…{shot 4}`. A `[ … ]` part is left out when a slot inside it is empty, which is how today's
  optional sentences behave.
- **The store.** It works like the helper's templates (no migration): `workflow_presets` rows with slug
  `"studio:carousel"`.
  - An account's copy of a built-in replaces that built-in.
  - **New** copies the chosen pose position under a new name. From Now or the Grid it copies Big's texts. The new
    position's key (e.g. `pool`) is made from its name once and kept when it is renamed. An account has at most 12 of its
    own.
  - **Delete** on a built-in hides it: it shows under "Deleted defaults" with Bring back, and it is not offered or sent.
    Delete on one of the account's own sends it to the Trash. **Back to the original** drops the account's copy.
- **The press** sends only the differences, as a `templates` input to `builtin:carousel`. The input is
  `{ v:1, reading?, poses?: {key: {name?, ask?, prompt?, promptNoFace?}}, grid?: {ask?, prompt?} }`, capped at 120 000
  characters.
  - With nothing edited, no `templates` key is sent, so the run body is CB4's byte for byte (pinned).
  - An account's own position goes in `plan.styles` like a pose style. Its ask joins the **one** reading call, and its
    prompt is filled for each slide. A run makes one reading call plus the grid's own, as before.
- **The run.** Version 4 is kept and `templates` is optional. The run passes it on as follows:
  - `reading` checks it and hands it to `plan` through its new output `templates`.
  - `gridReading` hands the Grid's prompt to `gridPlan` through its output `template`.
  - The run door refuses a json input over its `maxLength`.
  - A bad input is refused with the reason in words, before anything paid.
- **The bar.** Positions lists the templates: the built-ins in order, then the account's own (each on or off, × 1–6,
  starting off at × 2), then the Grid last.
  - An edited built-in carries a blue dot.
  - The page keeps the account's own positions as `own: "pool:1:3"`.
  - A "Templates" link in the header opens the Studio's Templates dialog on its new **Carousels** filter. "All" still
    lists the prompt templates only.

## Files
New files:
- `lib/carousel/templates.ts`: pure; the slots, the derived texts, the fill, the input check and the limits.
- `lib/studio/carouselTemplates.ts`: pure; the list, the merge, the bar's defs and the press's input.
- `lib/studio/carouselTemplatesStore.ts` and `app/api/studio/carousel-templates/route.ts`: GET / POST / DELETE `?id` or
  `?builtin` / PATCH.
- `studio/play/carousel/{CarouselTemplates.tsx, useCarouselTemplates.ts, templates.css}`.
- `scripts/carousel-templates-golden.mts`.

Changed files:
- `prompts.ts`, `types.ts` (`readPlan` / `planSlides` take the account's own keys).
- The four carousel scripts and `scripts.generated.ts`.
- `builtins/carousel.ts`, `recipes/carousel.ts`, `presets.ts`, `estimate.ts`.
- `carouselEngine.ts`, `useCarousel.ts`, `CarouselBar.tsx`, `TemplatesDialog.tsx`.
- `StudioPlay.tsx`: one prop.

## Gates
`tsc` 0 · lint 0 errors on the touched files.

Goldens:

| Golden | Result | Notes |
|---|---|---|
| `wan:golden` | 7/7 | |
| `carousel:templates-golden` | 53/53 | New. The built-ins derived from the code; the fill equals the code; the default templates equal none (module and bundled scripts); a Pool position end to end; the store's rules; the bar. |
| `carousel:grid-golden` | 28/28 | |
| `workflows:builtins-golden` | 328/328 | Repinned: carousel hash 25041c6f… (on top of the grid steps retitle), the new ports and wiring, `templates` input. |
| `character-swap:golden` | 257/257 | Repinned: the plan state gains `own: {}`. |
| `carousel:bulk` | 75/75 | |
| `mcp:carousel` | 117/117 | |
| `workflows:parity` | 549/549 | |
| `workflows:routes` | 230/230 | |
| `system-runs` | 25/25 | |
| `studio:play` | 102/102 | |
| `studio:source` | 49/49 | |
| `studio:keep` | 37/37 | |
| `workflows:presets` | 131/131 | |
| `workflows:catalog` | 55/55 | |
| `workflows:nodes` | 287/287 | |
| `workflows:worker` | 82/82 | |
| `quote` | 77/77 | |

`npm run build` is clean.

**Walk.** The walk used Playwright with a fake Supabase that keeps `workflow_presets` in memory. Generate was never
pressed; the only calls were the price's free dry run and the templates route. It covered 1440 light and dark plus 390,
with 0 console errors and no sideways scroll.
- Carousels showed Big's detail with the slots highlighted.
- Editing the Grid's prompt showed "Edited" and "Your edited copy replaces the built-in…".
- New from Big made "Pool". Pool on gave 14 slides ≈ $0.34, and the dry run carried `templates` {poses.pool, grid.prompt}.
- Moment deleted left the bar at 10 slides; Bring back restored it.
- Back to the original and Pool deleted returned the bar to CB4's 12 slides, with no `templates` sent.

Screenshots: `/mnt/project-files/character-swap-build/carousel-templates/`.

No migration. `src/lib/wan/**` is untouched, and `prompts.ts` wording is unchanged.
