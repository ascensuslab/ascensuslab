# GS1 · A carousel grid's four slides are generations (2026-12-04)

**Asked (the owner, 12-04 11:41Z):** "when we're making carousels, the grid that gets split into four, the four cutout
images don't get displayed in all generations, so they should also get displayed in all generations."

**Why they were missing:** All generations reads the `generations` table. The grid is a model step (one row), but the cut
into four is the media node's `split` op, which only wrote the four PNGs to storage and returned their urls as step
outputs. No row, so nothing to show.

**What changed:** `split` now writes one `generations` row per panel (`src/lib/workflows/nodes/splitRows.ts`, called from
`nodes/media.ts`). Each row:
- carries the split step's workflow stamp, so it groups with its run in the Feed, History and a run's page;
- takes after the grid row it was cut from: model, `params.run` (Info's Model + settings; estimate priced 0, outputs
  dropped), character, prompt, references, and the grid's `final` (a final grid gives final slides);
- costs nothing (`atlasUsd: 0`, no `analysisUsd` / `gpuSeconds`): the grid row keeps the money once;
- has `params.split { from: <grid row id>, grid, panel }` and the panel's width / height;
- uses the step's deterministic ids (`ctx.generationId(k)`) with `ignoreDuplicates`, so a start sent again writes nothing twice.

The grid row stays visible as well. Covers the Carousel engine's runs and a grid remade from a try (its definition has
the same `split` step). Runs made before this have no slide rows (no backfill).
