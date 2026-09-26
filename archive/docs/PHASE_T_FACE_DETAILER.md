# Phase T — i2i Face Detailer (generation + face pass in one job)

> **REMOVED 2026-08-22 (Daniel).** The face detailer is gone from the app: no
> Detailer tab, no `detailer` field on any request, no injection in
> `src/lib/workflow.ts`, and templates no longer read or write the
> `templates.detailer` column (the column and its old values are still in the
> DB, simply unused). `workflows/krea2_raw_i2i_detailer.json` was deleted in
> the 2026-08-23 review pass (nothing loaded it; recoverable from git history
> at `93a83d1`). This document stays as the historical record of how it worked.

Source spec: Daniel's `~/Documents/generation+face_detailer.json` — the proven
i2i krea generation chained with a face-detailer stage in ONE ComfyUI graph.
Stage 1 = normal i2i (UNET 70 → turbo LoRA 80 → LoRA chain → KSampler 2).
Stage 2 = YOLO face bbox detect → mask grow/blur → SetLatentNoiseMask inpaint
KSampler (**its own LoRA loader, node 288 — can be a DIFFERENT LoRA than the
generation; that's the point**) → composited back onto the full image in the
face region only. Final image only (Daniel's call); i2i only for now (t2i is a
follow-up — its template has different node IDs).

## Key facts

- **No new ComfyUI nodes.** Every class_type is already baked in
  `diobrando0/krea-faceswap` (raw endpoint `z7bhioeqqkeb37`) — the detailer
  stage is the faceswap graph's detect/mask/inpaint/composite block.
  Daniel's helper nodes (GetImageSize / ImageResizeKJv2 / previews) were
  dropped; our i2i front-end (LoadImageFromURL_DB → ResizeImageMaskNode 271)
  replaces them.
- **Template**: `workflows/krea2_raw_i2i_detailer.json` = `krea2_raw_i2i.json`
  minus SaveImage 33, plus detailer nodes 272–292 (no ID collisions with the
  100–109 LoRA chain). Loaded only when `detailer` is present — detailer-off
  builds are byte-identical to before.
- **Builder** (`src/lib/workflow.ts`): `GenBody.detailer` (DetailerBody),
  guarded to raw + i2i + basic. Patches 290 (prompt, falls back to main
  prompt), 287 (own seed / steps / cfg / denoise / sampler / scheduler),
  282 (expand, blur_radius), 281 (threshold), 278 (megapixels), 288 (LoRA).
  Detailer LoRA resolution: HF `loraUrl` → `_custom/<file>`; baked
  `loraName`; default = the generation's custom LoRA; `noLora: true` →
  node 288 removed, 287 runs straight off the turbo LoRA.
  Template defaults = Daniel's graph: 5 steps, cfg 1, euler/simple,
  denoise 0.32, expand 20, blur 32, threshold 0.5, 2.2 MP.
- **Multi custom LoRA**: `BuiltWorkflow.customLoraUrls` (deduped);
  `custom_lora_url` is now `string | string[]` end-to-end
  (`runpod.ts`, `submit-generation.ts` — a 1-element array collapses to the
  plain string so single-LoRA jobs run on ANY handler build).
- **Worker change (comfyui-test-bench `docker/handler.py`)**: accepts
  `custom_lora_url` as str OR list (backward compatible). **Code committed
  locally, image NOT yet rebuilt/pushed** — only needed for a detailer LoRA
  that is a *different HF URL* than the generation's. Rollout when Daniel
  says go: rebuild `Dockerfile.faceswap` on the 4070 box, push
  `diobrando0/krea-faceswap:latest`, drain workers, probe with a 2-element
  `custom_lora_url` list (old build → "custom LoRA failed").
- **Route** (`/api/generate`): `validateDetailer` (ranges + enum + baked-name
  check + HF regex) before build; live `checkHfLora` on a detailer URL before
  any deduct; persists `params.detailer` (incl. resolved detailer seed) for
  Reuse. Standard generation cost.
- **UI** (`src/app/page.tsx`): "Face detailer" section in the i2i tab —
  toggle, detailer prompt, LoRA select (same as generation / different HF URL
  with character quick-fill / none), steps/cfg/denoise/seed,
  sampler/scheduler, mask expand/blur, face-pass MP. Reuse restores it;
  non-detailer rows switch it off.

## Verified (2026-08-02)

- 22/22 graph-build probes (off = untouched graph; on = correct wiring:
  287←288←80, composite dest ["3",0], no node 33, 2-URL dedupe, noLora,
  t2i guard).
- E2E on the test account against the LIVE worker (no rebuild needed for the
  same-LoRA path): i2i 576×768 + detailer @1 MP with ariaof — completed in
  1.1 min, single composited image on R2, exactly 100 cr deducted,
  `params.detailer` persisted. Output visually clean (no seams).
- UI smoke via Playwright: section renders only in i2i, toggle reveals
  fields, custom-URL mode works, zero page errors. tsc clean; eslint adds no
  new errors over the page.tsx baseline.

## Phase T2 — detailer in TEMPLATES (bulk + video candidates), 2026-08-02

- **Shared lib** `src/lib/detailer.ts`: `validateDetailer` (moved out of
  /api/generate) + `sanitizeDetailer` (known keys only, never a seed —
  seeds are per-run) + `StoredDetailer`.
- **DB**: `supabase/phase-t2-template-detailer.sql` — `templates.detailer
  jsonb`, NULL = no face pass (Daniel runs). Pre-migration the routes
  degrade to `migrationPending` (42703/PGRST204 added to the missing-table
  sets in templates + bulk/batch routes) — verified live.
- **Templates API**: `detailer` in TemplateInput/COLUMNS/cleanFields
  (sanitize+validate; `checkHfLora` on a detailer loraUrl when present and
  changed/distinct from hf_url).
- **Studio**: `currentTemplateFields()` captures the Face-detailer section
  (toggle off → null clears it); `loadTemplate` restores/clears all dt*
  state; the video-tab candidate generator sends
  `detailer: {...tpl.detailer, seed: -1}` per candidate.
- **Bulk**: batch route selects+validates `template.detailer`
  (fail-fast HEAD on its LoRA) and snapshots it into `bulk_batches.params`;
  generate route re-sanitizes defensively (junk block → §1 run without face
  pass, never a dead batch), passes `detailer {seed:-1}` into the builder,
  persists `params.detailer` with the resolved per-image seed, and submits
  `custom_lora_url` as `built.customLoraUrls`; bulk page preview shows a
  read-only "Face pass" row.

## Rollout + full verification — DONE 2026-08-02

- Migration applied by Daniel; **T2 E2E 19/19 green**: template round-trip
  (jsonb stored; seed + unknown keys stripped; invalid detailer 400), studio
  Load restores every dt* field, bulk batch snapshots the detailer and a
  real bulk generation completed in 0.9 min with `params.detailer` carrying
  the resolved per-image seed.
- **Worker rebuilt + rolled out**: built on the new box (vastai_team key,
  `ssh -p 35486 root@159.48.242.1`), gates green (builder OK, 20/20 node
  classes), pushed digest `5ae9e1eb`. **Rollout lesson re-confirmed**: drain
  alone did NOT move the fleet off the cached old `:latest` (8 workers came
  back "ready" on the old build and the probe sat IN_QUEUE 12 min) — the
  endpoint template (`5onytme0nr`, GraphQL `saveTemplate`, endpoint-embedded
  so invisible to the REST templates API) must be re-saved to mint a new
  release, THEN drain (workersMax 0→12). After that the fleet re-initialized
  and the **dual-LoRA probe completed in 2.4 min**: one job, `custom_lora_url`
  as a 2-element list (ariaof generation + hinaaoki detailer) — impossible on
  the old handler — clean composited output on R2.

## Open

- t2i variant of the detailer (separate merged template) if wanted.
- NOTE (pre-existing, not this phase): working tree has an uncommitted edit
  in `workflows/krea2_raw_i2i.json` — template default `sampler_name` was
  changed `er_sde` → `erw_sde`, which is NOT in `KSAMPLER_SAMPLERS`. Harmless
  today (the app always patches the sampler) but the new detailer template
  deliberately kept the validated `er_sde`.
