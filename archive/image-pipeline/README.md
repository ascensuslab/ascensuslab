# The image pipeline (Krea2 on RunPod) — removed 2026-09-26

Daniel, 2026-09-26: "krea2 needs an overhaul, a new model came out and needs to be researched, it
might never come back — delete it, but keep it always available to see how it worked." The app is
video-first (Wan 3.0 on Atlas Cloud); since 2026-09-25 the image features had been hidden behind
"dev mode" and refused by the server for everyone else. On 2026-09-26 every piece that could
create, submit, retry, re-stage or price an image job was deleted. Nothing in this folder is
compiled or linted.

## What it was
- **Studio › Image** — three tabs in the side panel: **Compose** (Text→Img and Img→Img: prompt,
  negative, seed, ratio × megapixels, a source picture, "Describe → prompt" via Gemini),
  **Engine** (sampler / scheduler / steps / cfg / denoise / turbo-LoRA strength, a LoRA stack,
  a custom Hugging Face LoRA URL) and **Faceswap · beta** (detect face → masked inpaint with a
  character LoRA, a schema-driven parameter surface). Up to 8 images per click.
- **Templates** — a saved character recipe (HF LoRA URL + strength, trigger word, features, the
  i2i sampler recipe) that filled the Studio and drove Bulk.
- **Bulk › Images and Bulk › Video frames** — up to 500 source pictures (or one captured frame
  per video) × up to 6 repeats against one template: every source captioned by Gemini with the
  template's features (`/api/bulk/caption`), then one i2i job each (`/api/bulk/generate`), with
  a credit pre-flight on batch create (`POST /api/bulk/batch`), a batch drawer and a monitor.
- **Carousels** — one photo → a four-slide set: a Gemini planner wrote four edit prompts, Atlas
  Nano Banana (on the user's own Atlas key, $0.06 a slide) rendered each slide, settled by the
  Atlas webhook, a poll route and a daily cron; zip export.
- **Dev mode** (2026-09-25c → 2026-09-26) — an email allowlist (`DEV_MODE_ACCOUNTS`, default two
  accounts) AND `profiles.dev_mode` turned all of the above on for one account; everyone else got
  the UI hidden and a 403 from the 12 image routes.

## How it worked (≈ 10 lines)
1. The client built the params; `/api/generate` (or `/api/faceswap`, `/api/bulk/generate`)
   checked them, deducted credits and inserted a `generations` row (`src/lib/submit-generation.ts`).
2. `src/lib/workflow.ts` patched a ComfyUI API-format workflow (`workflows/krea2_raw*.json` —
   raw checkpoint + turbo LoRA; the models are in `workflows/MODELS.md`), LoRAs checked by HEAD
   (`hf-lora.ts`).
3. `src/lib/runpod.ts` sent it: `POST https://api.runpod.ai/v2/{endpoint}/run` with
   `{ input: { workflow, r2_prefix?, custom_lora_url? } }` plus a `webhook` URL; the job ref was
   `"{endpoint}:{jobId}"`, polled at `/status/{id}`.
4. **Compute pools** = one RunPod account per pool, named by env-var suffix
   (`RUNPOD_API_KEY_AGENCY`, `RUNPOD_RAW_ENDPOINT_AGENCY` …); `profiles.compute_pool` held only
   the name; a named pool never fell back to the default; each job remembered its pool in
   `generations.params.pool`.
5. The worker uploaded `output_0.*` to R2 under `generations/{retention_tier}/{user_id}/{generation_id}`
   and RunPod POSTed `/api/webhooks/runpod?token=RUNPOD_WEBHOOK_TOKEN&gen=…` (our own secret,
   never suffixed); `src/lib/generations.ts` `applyTerminalStatus` flipped the row
   (idempotent: only pending/processing), stored `gpuSeconds`, refunded credits on failure.
6. `/api/reconcile` (UI mount + a 12 s poll) and `/api/cron/reconcile` swept stuck rows against
   RunPod; past RunPod's ~30 min retention an R2 `output_0.*` HEAD proved success, else the row
   failed and refunded after 2 h. Supabase Realtime pushed every row change to the Studio.

## Where to see it working
`git checkout image-pipeline-final` — the tag is on commit `8b00a9e` (2026-09-26), the last
commit with the whole pipeline in the tree (dev mode on an allow-listed account turns it on).
The RunPod serverless image itself (handler, Dockerfile) lived outside this repo
(`comfyui-test-bench`); `archive/reference/` has the old bench scripts.

## What was kept (readers of the old rows)
- **Tables and rows**: `generations` (every image / faceswap row, with its `params`),
  `bulk_batches` / `bulk_items` (image batches), `templates`, `carousels` / `carousel_slides`,
  and the `profiles.dev_mode` and `profiles.compute_pool` columns — no migration, nothing dropped.
- **History**: the Videos scope's All · Images · Video · Failed pills reach every old image row —
  tile, lightbox, side panel, download; Reuse is disabled on them ("images were removed
  2026-09-26"). History › Batches opens an old image batch's monitor **read-only** (rows,
  results, lightbox, zip, Send to Board — no run, retry, reuse or cancel); its Reuse is disabled.
- **Costs**: the old rows still count at their RunPod GPU price (`pricing.ts` `estImageUsd`,
  `gpuUsd`, `useSpend`), carousel slides still count as "your own Atlas key", the compute-pool
  line still shows (`useComputePool`).
- The History Carousels scope was removed with the rest (it read through `/api/carousels`);
  carousel rows stay in the database.

## In this folder
- `docs/PIPELINE.md` — the Krea bench and RunPod reproduction spec (models, nodes, box recipe).
- `docs/WORKFLOWS_EXPLAINED.md` — the ComfyUI workflows node by node.
- `docs/PRODUCTION_ROADMAP.md` — the image-era plan and config reference (Krea2 → RunPod → R2).
- `docs/WEBHOOK_ARCHITECTURE.md` — the original webhook design (RunPod, WaveSpeed) → Supabase → Realtime.
- `workflows/` — the Krea2 ComfyUI API-format JSONs (`krea2_raw.json`, `krea2_raw_i2i.json`,
  `krea2_raw_i2i_simple.json`, `krea2_faceswap_raw.json`, `krea2_default.json`, `krea2_i2i.json`,
  `krea2_grid.json`, `krea2_grid_masked.json`) and `MODELS.md` (models and nodes per workflow).
  `krea2_raw_i2i.json` carries an old uncommitted working-tree edit (`er_sde` → `erw_sde`,
  harmless: the app always patched the sampler) — see `docs/TO_IMPLEMENT.md`.
