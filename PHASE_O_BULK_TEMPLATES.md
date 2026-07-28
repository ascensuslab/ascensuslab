# Phase O — Bulk recipe templates + per-batch repeats

> **⚠️ TEMPLATES REVERTED the same day (2026-07-28).** After a green E2E, Daniel decided
> the per-run denoise + full resolution picker cover the need — the entire template
> feature (lib, API, picker, studio save button, batch/generate plumbing) was removed.
> `generation_templates` in Supabase is orphaned; `supabase/phase-o-templates.sql` now
> holds the optional drop statement. What SURVIVES from this phase: per-batch repeats
> (slider 1–6), the /bulk resolution picker (fixed ratio×MP + preserve-source MP),
> the 500-image limit, the caption sibling-copy, and the zip progress bar.

Follows `PHASE_N_FACESWAP_VIDEO.md`. Daniel's asks (2026-07-28): save a generation
template from the studio i2i and use it for bulk; each image generated N times with
different seeds. Confirmed decisions: repeats are **per batch** (×1/×2/×4/×8); a template
is **recipe only** — sampler settings + LoRA stack + negative prompt. The batch still
picks its character, Grok still writes the prompts, the §2 camera-text prefix and the
dims/denoise rules stay batch-governed.

## ⚠️ Daniel: run `supabase/phase-o-templates.sql` first

One new table, `generation_templates` (RLS read-own + the usual grants). Everything else
is migration-free: repeats ride the existing `bulk_items` rows, and a batch snapshots the
template into `bulk_batches.params.template`, so running batches never read the table.

## How it works

### Templates
- **Save** — studio Img → Img, "Save these settings as a bulk template" (below the LoRA
  field): captures samplerBackend (basic/clown/dual + dual params), steps, cfg, denoise,
  sampler/scheduler, turbo-LoRA strength, the LoRA stack, negative prompt. NOT captured:
  character/custom LoRA, prompt, image, seed.
- **Validate** — `src/lib/templates.ts`, on save AND at batch create (samplers/schedulers
  checked against the studio's option lists, numeric ranges, ≤8 LoRAs). The generate
  route trusts only the batch snapshot.
- **Pick** — /bulk "Recipe template" chips (Default = the calibrated §1 recipe). Picking
  one sets the denoise slider to the template's tuned value — still adjustable, and the
  slider (snapshotted per-run) is what the run uses.
- **Apply** — `/api/bulk/generate`: template fields replace the §1 constants in the
  genBody; character append, prompt rule, aspect/dims, per-run denoise unchanged. Row
  params mirror what actually ran (Reuse-correct) + `bulk.template` name for provenance.

### Resolution (added same day at Daniel's request — "even on standard bulk")
- /bulk's Aspect toggle grew into a full **Resolution** control, template or not:
  **Fixed size** = the studio's model (ratio chips 1:1/3:4/2:3/4:5/9:16 × orientation ×
  MP slider, shared `src/lib/dims.ts`, computed W×H shown live; defaults reproduce §1's
  1288×1712 exactly) — **Preserve source** = each image keeps its own ratio, and the
  **same MP slider now sets its target** (was hardcoded 2.2 MP; still the fallback).
- Batch create stores `width`/`height`/`mp` in params (validated: dims 64–2560 /8-aligned,
  mp 0.25–16). Generate-route precedence: preserve-source (with the run's MP) > the run's
  chosen fixed dims > template dims (API batches without explicit dims) > §1 3:4.
- Templates also save the studio's **width/height** at save time (aspect × MP as computed
  dims); picking a template seeds the /bulk resolution picker (and denoise) — everything
  stays per-run adjustable.
- Verified live (zero GPU, probes cleaned): fixed 1000×1000 + mp 1.0 stored exactly;
  source mode stored mp 4.5; 9000×100 → 400. Template-dims validation + the dims landing
  on the resize node (`resize_type.width/height`) unit-proven through the real builder.

### Repeats
- /bulk "Generations per image" ×1/×2/×4/×8; cost preview = images × repeats × 100.
- Batch create expands each image into N `bulk_items` rows (`total` = expanded count,
  cap 240 expanded; whole-batch balance pre-flight covers repeats).
- **One caption per image stays true**: repeats share a `source_url`; the caption route
  copies a captioned sibling's prompt (no Grok call), and the batch page captions in two
  waves — first-of-each-source, then duplicates — so a duplicate can never race its
  original into Grok. Seeds stay per-generation random.
- Everything downstream (per-item refunds, Retry, zip, history batch-grouping) already
  operates per item row, so repeats inherit it all.

## Verified (pre-migration scope)
- Unit: template validation 11/11 (enum/range/dual rejections) and the recipe→workflow
  mapping through the REAL builder — KSampler steps/cfg from template, denoise from the
  batch slider, negative prompt wired, template LoRA + character LoRA both in the chain.
- Live probes (test account, zero GPU, rows cleaned): create with `repeats: 2` on one
  image → 2 items / `total 2` / `cost 200`; caption A = real Grok (8.9 s), caption B =
  351 ms sibling copy, identical prompts, both rows `captioned`.
- `/api/templates` pre-migration → `{templates: [], migrationPending: true}`; POST → 409
  with the run-the-SQL message. tsc/lint clean.

## Full E2E (2026-07-28, after Daniel ran the SQL) — GREEN
Through the real UI on the test account: studio i2i with steps 24 → "Save these settings
as a bulk template" ("E2E Recipe", captured steps 24 / denoise 0.85 / basic) → /bulk
picker chip appeared, clicking it set the denoise slider to the template's 0.85 → real
1-image batch created WITH the template and a 0.5 denoise override → **completed in
~83 s**, and the generation row proves the precedence design exactly:
`steps=24` (template beat the §1 default 10), `denoise=0.5` (batch slider beat the
template's 0.85), `bulk.template="E2E Recipe"` provenance, output on R2. 100 cr.

Files:

```
new:  supabase/phase-o-templates.sql      ⚠️ hand-run
new:  src/lib/templates.ts                recipe type + validation
new:  src/app/api/templates/route.ts      GET/POST/DELETE
mod:  src/app/api/bulk/batch/route.ts     repeats expansion + template snapshot + cost
mod:  src/app/api/bulk/caption/route.ts   sibling-copy (one Grok per image)
mod:  src/app/api/bulk/generate/route.ts  template recipe replaces §1; params mirror actuals
mod:  src/app/bulk/page.tsx               template picker + repeats selector + cost math
mod:  src/app/bulk/[batchId]/page.tsx     two-wave captioning; header template/×N
mod:  src/app/page.tsx                    Save-bulk-template button (i2i)
```
