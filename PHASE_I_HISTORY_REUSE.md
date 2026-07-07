# Phase I — History split + reproducible generations ("reuse inputs")

An **intermediate UX step**. Two things:
1. **Separate generations and describes in the History tab** (they're mixed / awkward now).
2. **Make every generation reproducible** — a "reuse" action that loads a past generation's exact inputs
   back into the studio.

## 1. History: split generations vs describes
- In the History tab, clearly separate the two types — **sub-tabs / segmented control inside History**
  (e.g. "Generations | Describes"), or whatever reads cleanest. Your call on the exact pattern.
- Each section keeps its own card/row style (square-ish generation results vs the Phase-H horizontal
  describe rows) and its own live hydration. Don't regress the Phase-H describe layout or the two-field
  copyable display.

## 2. Reproducible generations — "reuse inputs"
**Goal:** from a past generation, get its **exact inputs** back into the studio so it can be re-run
identically (same seed → same image) or tweaked.

### The button
- Add a **"Reuse"** action (call it Reuse / Regenerate — your pick) on:
  - each **generation result card in the studio**, and
  - each **generation row in History**.
- **From History**, Reuse **switches to the studio/generation tab** and applies the inputs. **From a studio
  card**, it just applies them in place.

### What it restores
Rehydrate the studio controls from the generation's stored fields (`generations` row + `params`):
prompt, **negativePrompt**, model, mode, sampler_backend, **seed** (the exact stored seed, so a re-run
reproduces — the user can reroll for a variation), steps, cfg, denoise, sampler/scheduler, dual
(sampler2/scheduler2/cfg2/stage1Steps), turboLoraStrength, width/height, loras, customLoraUrl (+ strength),
and the mode-specific source (see the gap fix below).

### Mechanism
Your choice — e.g. navigate to the studio with `?reuse=<generationId>` and load that row's params on mount,
or stash + read via a client store. The row is the user's own (RLS-protected), so fetching by id is fine.
Reuse the studio's existing state setters; don't fork the form.

### Persistence gap fix (enables i2i/grid reuse) — app-side, NO migration
`params` currently omits the source image(s), so i2i/grid can't be fully reproduced. In
`src/app/api/generate/route.ts`, add to the stored `params`:
- **i2i:** the source `imageUrl`.
- **grid:** the `cells` (source URLs per cell) alongside the existing grid config.
- (also persist `customLoraStrength` if it isn't already, so a custom LoRA restores at the right strength).
This is a JSON addition to `params` — **no schema change, no DB migration.** Older rows simply won't have
these fields; Reuse should degrade gracefully (restore everything present, skip a missing source with a
small notice rather than erroring).

## Done when
- History visibly separates Generations and Describes; both hydrate live; Phase-H describe UX intact.
- **Reuse on a t2i** loads identical inputs; re-running with the restored seed reproduces the same image.
- **Reuse on an i2i/grid** (created after this ships) also restores the source image(s).
- Reuse from History lands you on the studio tab with everything pre-filled; Reuse from a studio card
  applies in place.
- Old generations (pre-gap-fix) reuse everything they have and don't error on the missing source.

## Hard rules
- **No DB migration** — the source-image fix is a `params` JSON addition only. If you think you need a
  schema change, stop and flag it for Daniel; never apply to the shared DB.
- Don't change the validated workflow-patching / generation correctness — only add fields to what `params`
  persists, and wire the studio to read them back.
- Don't touch credits, the webhook/reconcile pipeline, or the Phase-G/H describe internals.
