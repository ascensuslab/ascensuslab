# Phase J — Grid partial denoise ("keep these cells")

Let the user **protect specific grid cells** so they pass through untouched while the rest regenerate at a
chosen strength. Purely additive: with nothing protected, grid mode behaves exactly as today.

Node reference: `reference/autogrid-mask-node.md` (the `GridStitchAdvanced` `mask_cells` param + `MASK`
output are already shipped). **Do not modify the node** — this is app UI + workflow wiring only.

## UX (decided)
- In **grid mode**, every **filled** cell gets a small **lock / checkmark toggle** in a corner.
  - **Checked = keep this cell untouched** (a lock badge + distinct border).
  - Unchecked = regenerates.
  - Empty cells (no image) have no toggle — nothing to preserve.
- A **denoise slider** in grid mode controls how much the *unchecked* cells change (e.g. 0.5 = "the others
  at 50%"). Default keeps current behavior.
- **Default: nothing checked → the whole grid regenerates** (today's behavior). The feature is opt-in.
- v1 is **binary** (keep vs. denoise-at-slider-strength). Per-cell variable strength is a future upgrade —
  don't build it now.

## App changes

### UI — `src/app/page.tsx` (grid mode)
- Track a per-cell "preserved" flag alongside the existing `gridCells` state.
- Render the lock/checkmark toggle on filled cells; toggle flips preserved on/off with a clear locked look.
- Add a **grid denoise** control (slider) shown in grid mode. Send it as e.g. `gridDenoise` in the
  `/api/generate` body, plus the preserved-cell set (e.g. `preserveCells: number[]`, row-major 1-indexed).

### Workflow builder — `src/app/api/generate/route.ts` (grid branch)

**Conditional template — the masked graph is used ONLY when the user locked cells.** Do NOT route normal
grid generations through the mask path; keep their behavior byte-identical to today.
```
const preserving = preserveCells.length > 0;
const gridFile = preserving ? "krea2_grid_masked.json" : "krea2_grid.json";
```
- **No cells preserved** → load `krea2_grid.json` (current template, unchanged). Don't touch mask_cells or
  add any mask nodes. This is the default and must not regress.
- **≥1 cell preserved** → load `krea2_grid_masked.json` (the tested masked template — see below), then in
  its grid branch:
  1. **Invert preserve → denoise** on `GridStitchAdvanced` (node `298`):
     ```
     const total = rows * cols;
     const denoiseCells = [...Array(total)].map((_, i) => i + 1).filter(k => !preserve.has(k));
     workflow["298"].inputs.mask_cells = denoiseCells.join(",");
     ```
     (Node semantics: `mask_cells` lists cells to DENOISE; the *complement* of the preserved cells.)
  2. **Set the sampler denoise** from `gridDenoise` on the grid KSampler (node `2`), so unpreserved cells
     transform by that amount.
  3. Inject the cell images exactly as the normal grid branch already does (`298.image_i`).

The masked template already wires `GridStitchAdvanced.mask [298,3] → SetLatentNoiseMask#299 → KSampler#2`
(stitched grid VAE-encoded via #259) and shares the same node IDs as `krea2_grid.json` (298/2/3/6), so the
cell-injection code works unchanged.

**The tested masked template is provided at `reference/workflows/krea2_grid_masked_API.json` — copy it to
`workflows/krea2_grid_masked.json`. Do not hand-build the graph, and do not overwrite `krea2_grid.json`.**

### Persistence / reuse — ties into Phase I
- Store `preserveCells` + `gridDenoise` in the generation `params` so a grid generation is reproducible and
  **Reuse** restores the locks + strength. JSON only — no DB migration.

## Done when
- Grid mode shows a lock toggle on filled cells + a denoise slider.
- Checking cells 1 (leaving 2–4 unchecked) at denoise 0.5 → cell 1 is pixel-identical, 2–4 change ~50%.
- Nothing checked → grid output is unchanged from today.
- Reuse on a grid generation restores which cells were locked and the denoise value.

## Hard rules
- Don't modify the AutoGrid node (shipped) — only set `mask_cells` from the app.
- No DB migration — `params` JSON addition only. Flag me if you think you need one; never touch the shared DB.
- Don't hand-author the grid graph — use the specialist-provided template.
- Don't regress the existing grid / other modes when the feature is unused.
