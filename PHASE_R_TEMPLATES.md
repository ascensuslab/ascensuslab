# Phase R — Character templates (studio → bulk)

Daniel's design (2026-08-01): the studio (t2i/i2i/faceswap) is the min-max
testing ground for raw HF LoRAs; /bulk is the main attraction. Different LoRAs
need different settings, so a **template** captures the whole tuned package:
**LoRA URL + strength, trigger, features, steps, cfg, denoise, sampler,
scheduler, turboLoraStrength**. Bulk runs from a template — "the template is the
character". Confirmed decisions: /bulk is templates-only (character picker
retired there); template preview on /bulk is read-only (editing lives in the
studio); template denoise seeds the /bulk slider (per-run adjustable); delete
for templates + characters; no separate LoRA library. NOT captured: baked §1
LoRA stack (realism+bypass), negative prompt, resolution, prompt, image, seed.

## ⚠️ Migration (Daniel ran it 2026-08-01)

`supabase/phase-r-templates.sql` — drops the orphaned Phase O
`generation_templates`, creates `public.templates` (explicit columns for every
captured field, RLS read-own, explicit grants).

## How it works

- **Studio i2i → Templates block** (below the describe panel): *Save as
  template* (window.prompt name) captures `currentTemplateFields()` — customLora
  + strength, describePrefix→trigger (trailing comma stripped), features, steps,
  cfg, denoise, sampler, scheduler, turboLoraStrength. *Load* restores them
  (applyReuse-style direct sets, sampler/scheduler validated against the
  KSAMPLER lists). *Update* overwrites after confirm; *Delete* confirms.
  Character management moved here too: Edit (via `editingCharId`, since field
  edits clear the selection) / Update / Delete beside the character select.
- **/bulk**: template dropdown + read-only `.template-preview` card (LoRA
  shortname + full URL on hover, trigger, clamped features, sampler line,
  denoise note). Picking a template seeds the denoise slider once
  (`normalizeBulkDenoise`). Character picker/editor/per-run trigger+features
  are gone. `run()` posts `{templateId, aspect, width, height, mp, denoise,
  repeats, items}`.
- **/api/templates**: characters-route clone + settings validation (steps int
  1–30, cfg 0–30, denoise 0.05–1, sampler/scheduler ∈ lists, turbo 0–1.5,
  checkHfLora on create / on URL change). `migrationPending` pattern intact.
- **/api/bulk/batch**: loads the template, re-validates LoRA + settings
  defensively, snapshots EVERYTHING into `bulk_batches.params` (templateId,
  templateName, trigger, features, hfUrl, strength, steps, cfg, sampler,
  scheduler, turboLoraStrength + aspect/dims/mp/denoise(slider)/repeats),
  `character_id: null`. Caption route unchanged (reads `params.features`).
- **/api/bulk/generate**: recipe now comes from the snapshot with §1 fallbacks
  per field — pre-template batches rerun byte-identically; baked LoRA chain and
  prompt prefix unchanged.
- **Batch page** header: `template "name"` (falls back to `character "trigger"`
  for old batches). Snapshot makes batches immune to template edits/deletes.

## Verified (2026-08-01)

- Static: tsc 0, clean `next build --webpack`, lint +1 error vs baseline (the
  app's established setState-in-mount-effect pattern on the new loader).
- Pre-migration probes: GET `migrationPending`, POST 409 with SQL pointer,
  validation 400s fire before the table exists, batch create 400 naming the
  file, /bulk + studio banners, zero character remnants on /bulk.
- Post-migration probes (zero GPU, cleaned): full CRUD round-trip (PATCH sets
  updated_at), 11-case rejection matrix all 400, batch snapshot EXACT MATCH
  (incl. slider denoise 0.61 beating template's), character_id null, foreign
  templateId 404, template delete → cancelled batch snapshot survives.
- **Real UI E2E** (test account, 1 image, cleaned): template saved through the
  studio UI (steps 12), /bulk preview rendered, denoise slider seeded 0.85,
  batch header showed the name, and the generation **completed with steps 12 /
  the template's sampler/scheduler** — the recipe provably reached the worker.

Files:

```
new:  supabase/phase-r-templates.sql   ⚠️ applied by Daniel 2026-08-01
new:  src/app/api/templates/route.ts   CRUD + settings validation
mod:  src/app/page.tsx                 Templates block + character Edit/Update/Delete
mod:  src/app/bulk/page.tsx            template picker + read-only preview; character UI removed
mod:  src/app/api/bulk/batch/route.ts  templateId + full snapshot
mod:  src/app/api/bulk/generate/route.ts  snapshot recipe with §1 fallbacks
mod:  src/app/bulk/[batchId]/page.tsx  template name in header
mod:  src/app/globals.css              .template-preview styles
```
