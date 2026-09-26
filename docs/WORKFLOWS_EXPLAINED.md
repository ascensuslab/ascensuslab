# How the Krea2 workflows are built (every variation)

A "workflow" is a ComfyUI **API-format graph**: a flat dict `{ "<nodeId>": { inputs, class_type } }`
where an input like `["6", 0]` means "output slot 0 of node 6." The bench keeps 5 base template JSONs
(`archive/reference/workflows/`) and the route **patches + rewrites nodes** to produce the final graph, then
submits it. This doc shows the graph shape of each axis: **mode** (t2i/i2i/grid), **model** (turbo/raw),
**sampler backend** (basic/clown/dual). They compose — e.g. "raw + i2i + dual" is all three deltas at once.

Node IDs differ per template (a known quirk); the route uses a per-mode map. The three axes are
independent, so read them as layers.

---

## 0. The shared skeleton (every workflow has this spine)

```
UNETLoader ─┐
CLIPLoader → CLIPTextEncode(prompt) ─┐
            └→ ConditioningZeroOut ──┤   (negative = zeroed positive)
                                     ▼
Seed(rgthree) ─────────────────► [ SAMPLER ] ──► VAEDecode ──► SaveImage
                                     ▲
                      (latent source: EmptyLatent | VAEEncode)
VAELoader ───────────────────────────────────────► (feeds VAEDecode too)
```
- **Positive** = `CLIPTextEncode(prompt)`. **Negative** = a second `CLIPTextEncode` (default text `""`),
  sharing the positive's CLIP — a real negative prompt. (Until 2026-07 this was `ConditioningZeroOut`;
  retired in-place, same node ids: 1 in t2i/raw, 60 in i2i/grid/raw-i2i.) CFG is usually ~1 for turbo —
  note the turbo checkpoint is CFG-distilled, so negatives only bite at cfg > 1, which degrades turbo;
  raw at cfg ~4.5 is where negative prompts work cleanly.
- The **latent source** and the **SAMPLER** are what change across modes/backends.

## 1. Mode axis — where the latent comes from

### t2i (text-to-image) — template `krea2_default.json` (turbo)
Latent = a blank `EmptyLatentImage` (you set width/height/batch).
```
EmptyLatentImage(13, w×h) ──► KSampler(6) ──► VAEDecode(11) ──► SaveImage(12)
prompt=5  seed=16  negative=ConditioningZeroOut(1)  denoise=1
```

### i2i (image-to-image) — template `krea2_i2i.json`
Latent = your input image, resized then VAE-encoded. `denoise≈0.85` (keeps some of the source).
```
LoadImage(296)  ──►  ResizeImageMaskNode(271, w×h)  ──►  VAEEncode(259)  ──►  KSampler(2) ──► VAEDecode(3) ──► SaveImage(33)
prompt=6  seed=133  negative=ConditioningZeroOut(60)  denoise=0.85
```
- **Image by URL:** the route deletes `LoadImage(296)`, adds `LoadImageFromURL_DB(297)`, and points the
  resize's `input` at `[297,0]`. (Serverless has no upload folder, so this app is **URL-only** for i2i/grid.)

### grid — template `krea2_grid.json`
Like i2i, but the pixels come from `GridStitchAdvanced` which composites N cell images into one canvas,
which is then VAE-encoded and denoised as a single image.
```
cell images ──► GridStitchAdvanced(298, rows×cols) ──► VAEEncode(259) ──► KSampler(2) ──► VAEDecode(3) ──► SaveImage(33)
```
- Cells are injected by the route as nodes `400, 401, …` (each a `LoadImageFromURL_DB`), wired into the
  grid node's `image_1 … image_N` inputs. `rows*cols` must equal the number of cells.

## 2. Model axis — turbo vs raw (just the UNET + one LoRA)

- **turbo** → `UNETLoader` loads `krea2_turbo_bf16` and the sampler reads the model straight from it. The
  turbo distillation is *baked into* the checkpoint.
- **raw** → `UNETLoader` loads `krea2_raw_bf16`, then an **always-on** `LoraLoaderModelOnly` (node **80**,
  `krea2_turbo_lora_rank_64_bf16`, strength ~0.75) sits between the UNET and the sampler:
```
UNETLoader(raw) ──► LoraLoaderModelOnly(80, turbo-lora) ──► [sampler.model]
```
Everything else is identical. Templates: `krea2_raw.json` (t2i) and `krea2_raw_i2i.json` (i2i). Raw does
**not** support grid.

## 3. Sampler-backend axis — the route REWRITES the sampler node

This is the axis that broke. The sampler node in the template is a `KSampler`; the route replaces/patches
it based on `samplerBackend`. It reads the KSampler's existing connections (model, positive, negative,
latent_image, seed) and reuses them.

### basic → keep `KSampler`, just patch its inputs
```
KSampler(inputs: steps, cfg, sampler_name, scheduler, denoise, + the wired model/pos/neg/latent/seed)
```
`sampler_name`/`scheduler` come from the **KSampler** option list (60+ samplers, e.g. `er_sde`; 11 schedulers).

### clown → REPLACE the sampler node with one `ClownsharKSampler_Beta`
```
ClownsharKSampler_Beta(
  eta:0.5, bongmath:true, sampler_mode:"standard", steps_to_run:-1,
  sampler_name, scheduler, steps, cfg, denoise, seed,
  model, positive, negative, latent_image   ← same connections the KSampler had
)
```
⚠️ `sampler_name` here is a DIFFERENT list, in **`category/name`** format: `"exponential/res_2s"`,
`"multistep/res_2m"`. Bare `"res_2s"` is invalid → workflow 400s. (This was the bug.)

### dual (×2) → TWO chained `ClownsharKSampler_Beta`, one `steps` budget split between them
```
                       stage 1 (standard)                    stage 2 (resample)
[latent] ──► ClownsharK(ksampler id) ──[latent]──► ClownsharK(id = `${ksampler}90`) ──► VAEDecode
             steps_to_run = split                  steps_to_run = -1  (the remainder)
             carries model/positive/negative       denoise = 1
                                                    NO model/positive/negative  ← resample reuses run state
```
- The route sets stage-2's `latent_image = [stage1, 0]`, then **rewires `VAEDecode.samples = [stage2, 0]`**.
- Both nodes: `eta:0.5`, `bongmath:true`, `cfg`, `seed`, chosen `sampler_name`/`scheduler`.
- Validated defaults: stage-1 `exponential/res_2s`, stage-2 `exponential/res_3s`, both `beta57`.
- If your port dropped stage-2, the `${ksampler}90` id, the resample mode, or the decode rewire → dual breaks.

## 4. LoRA chain (user-selected + custom)

LoRAs stack as `LoraLoaderModelOnly` nodes between the base model and the sampler:
```
base_model ──► LoRA(100) ──► LoRA(101) ──► … ──► [sampler.model]
```
- `base_model` = the UNET for turbo, or the turbo-LoRA node **80** for raw.
- User LoRAs are injected at ids `100, 101, …` (name from the dropdown, e.g. `krea/realism.safetensors`).
- **Custom LoRA by URL:** the app passes `custom_lora_url` in the RunPod input; the handler downloads it to
  `_custom/<file>` in-worker, and the workflow just references `_custom/<file>.safetensors` as the LoRA name.

## 5. Putting it together — what the route does per request

1. Pick the template from (model, mode): turbo→default/i2i/grid, raw→raw/raw_i2i (raw+grid falls back to t2i).
2. Patch prompt (node 5 or 6) + seed (node 16 or 133).
3. Apply the **mode** source: t2i sets EmptyLatent w/h; i2i wires the image→resize→encode (or URL node);
   grid injects cells into GridStitch.
4. Apply the **backend**: basic patches KSampler; clown replaces it; dual builds the two-node chain + rewires decode.
5. Inject the **LoRA chain** (base → user/custom LoRAs → sampler.model).
6. Submit `{ input: { workflow, r2_prefix, custom_lora_url? } }` to the raw/turbo RunPod endpoint.

All of this is in `archive/reference/bench-generate-route.ts` — this doc is the map; that file is the territory.
Exact option values: `archive/reference/comfy-options-GROUNDTRUTH.md`. To verify anything, hit the live box's
`/object_info` or `/prompt` (see `archive/docs/FABLE_READ_THIS.md §5`).
