# AutoGrid node — per-cell MASK (reference)

Reference for the change shipped to the grid-stitch custom node. This documents the **node contract** the
app drives; it is not a task. The Fable task is `PHASE_J_GRID_MASK.md`.

- **Repo:** `github.com/workordie/ComfyUI-AutoGrid` (formerly `ComfyUI-GridSplit` — old name redirects).
- **Commit:** `76b1d05` — "GridStitchAdvanced: per-cell mask output + mask-mode picker".
- **Node:** `GridStitchAdvanced` (display name "Auto Grid / Stitch Advanced (multi-image)"). This is the
  node the app's grid workflow uses to stitch cell images into the grid.

## What changed

**New input** (a real serialized widget — settable from the workflow JSON, so the app can drive it):
- `mask_cells` (`STRING`, default `""`) — a comma/range list of the cells to **DENOISE**, row-major,
  **1-indexed** (same numbering as the `image_1…image_16` inputs). Examples: `"2,3,4"`, `"2-4,6"`.

**New output** (4th; existing outputs unchanged, so old graphs keep working):
- index 0 `grid` (IMAGE), index 1 `width` (INT), index 2 `height` (INT), **index 3 `mask` (MASK)**.

## Semantics

- The `MASK` is the same width×height as the `grid` output, so it feeds `SetLatentNoiseMask` directly.
- **White (1.0) = denoise, black (0.0) = preserve.** Cells listed in `mask_cells` are white; all others black.
- **Empty `mask_cells` → all-white mask** = "denoise everything" = a no-op if wired (never accidentally
  freezes the whole image). So a wired-but-unconfigured mask behaves like no mask.
- Cell numbering is row-major, **top-left = 1**, matching `image_i`. In a 4×2 grid, cells are:
  ```
  1 2 3 4
  5 6 7 8
  ```
- Works in both `auto` (ragged cells) and `manual` (uniform cells) stitch modes — the node computes each
  cell's actual rectangle and the mask always lines up.

## How the app uses it

The studio UX is "check cells to **preserve**" (see `PHASE_J_GRID_MASK.md`). The node param is the
inverse ("cells to denoise"), so the app inverts when building the workflow JSON:

```
mask_cells = every grid cell index that is NOT checked-to-preserve
```

Then wire, in the grid workflow: `GridStitchAdvanced.mask (out 3) → SetLatentNoiseMask.mask`, with the
stitched grid VAE-encoded and the sampler `denoise` set from the UI slider. The updated grid workflow
template is provided by the ComfyUI specialist — the app does not hand-build the graph.

## Interactive picker (ComfyUI editor only — not used by the app)

In the ComfyUI canvas the node has a "▦ mask cells" toggle that flips the 4×4 picker into a per-cell mask
selector (amber = denoise, green = preserve), writing to `mask_cells`. The app never uses this widget — it
sets `mask_cells` directly in the JSON — but it's the same underlying param.
