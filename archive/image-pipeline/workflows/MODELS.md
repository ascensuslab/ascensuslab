# Krea 2 workflows — models & nodes

Setup reference for three ComfyUI **API-format** workflows in this folder. Everything below
was read out of the JSONs themselves; node IDs are the real ones you patch.

| Workflow | File | What it does |
|---|---|---|
| Krea2 Raw (t2i) | `krea2_raw.json` | Text → image, raw checkpoint + turbo LoRA |
| Krea2 Raw i2i | `krea2_raw_i2i.json` | Image → image, raw checkpoint + turbo LoRA, denoise 0.85 |
| Krea2 Faceswap | `krea2_faceswap_raw.json` | Detect face → masked inpaint with a character LoRA |

All three run the **same checkpoint** (`krea2_raw_bf16`), the same text encoder, the same VAE
and the same turbo LoRA. One model set covers everything — see totals below.

> There is also a `krea2_i2i.json` in this folder that loads `krea2_turbo_bf16` instead.
> That is **not** the i2i workflow in use. Use `krea2_raw_i2i.json`.

---

## ⚠️ The turbo LoRA is not optional

**`krea2_raw_bf16` needs `krea2_turbo_lora_rank_64_bf16` at `strength_model` ≥ 0.75 to work
properly with this setup. Use 0.85.**

The raw checkpoint on its own does not converge at the step counts these graphs use. The
committed value is `0.75` — the working floor. Raise it to **0.85** for normal use. Below
0.75 output degrades.

This applies to **all three workflows**, since all three load `krea2_raw_bf16`:

| Workflow | LoRA node | Committed strength |
|---|---|---|
| `krea2_raw.json` | 80 | 0.75 → use 0.85 |
| `krea2_raw_i2i.json` | 80 | 0.75 → use 0.85 |
| `krea2_faceswap_raw.json` | 387 | 1.0 |

---

## Models

Source repo is `Comfy-Org/Krea-2` unless stated. That repo mirrors ComfyUI's folder layout,
so `hf download Comfy-Org/Krea-2 <path> --local-dir models` lands each file correctly.

### Shared by all three — 35.88 GB

| File | Repo path | Destination |
|---|---|---|
| `krea2_raw_bf16.safetensors` — 26.28 GB | `diffusion_models/` | `models/diffusion_models/` |
| `qwen3vl_4b_bf16.safetensors` — 8.88 GB | `text_encoders/` | `models/text_encoders/` |
| `qwen_image_vae.safetensors` — 0.25 GB | `vae/` | `models/vae/` |
| `krea2_turbo_lora_rank_64_bf16.safetensors` — 0.47 GB | `loras/` | `models/loras/` |

That is the complete model set for `krea2_raw.json` and `krea2_raw_i2i.json`. Nothing else.

### krea2_faceswap_raw.json — + 0.28 GB

| File | Source | Destination |
|---|---|---|
| `lillyof_krea2_step_03250.safetensors` — 0.23 GB | `diobrando0/lillyof_krea2_lora` `checkpoints/` | `models/loras/krea/lillyof/` ← **rename required** |
| `face_yolov8m.pt` — ~0.05 GB | `Bingsu/adetailer` | `models/ultralytics/bbox/` ← **path is load-bearing** |

Two path traps:

- The workflow's `lora_name` is `krea/lillyof/lillyof_krea2_step_03250.safetensors`, but the
  HF repo stores it under `checkpoints/`. Download, then move into `models/loras/krea/lillyof/`.
- `UltralyticsDetectorProvider`'s `model_name` is `bbox/face_yolov8m.pt`, so the file must sit
  at `models/ultralytics/bbox/face_yolov8m.pt`. Anywhere else and the node won't see it.

Other character LoRAs live in `diobrando0/REALstagram_production_POF` (flat layout, 7 files:
`NSFW`, `NSFW_alt`, `bypass`, `hina_aoki`, `hina_aoki_raw`, `on_off`, `realism` — 4.27 GB),
which the Docker build drops into `models/loras/krea/`.

**Total for all three: ≈ 36.2 GB.** Because every workflow shares the same checkpoint,
adding the second and third costs almost nothing over the first.

---

## Custom nodes

Everything not listed below is core ComfyUI: `KSampler`, `UNETLoader`, `CLIPLoader`,
`VAELoader`, `VAEEncode`, `VAEDecode`, `LoadImage`, `SaveImage`, `EmptyLatentImage`,
`LoraLoaderModelOnly`, `CLIPTextEncode`, `ConditioningZeroOut`, `SetLatentNoiseMask`,
`ResizeImageMaskNode`, `ImageScaleToTotalPixels`, `ImageCompositeMasked`.

| Workflow | Packs needed |
|---|---|
| `krea2_raw.json` | rgthree-comfy |
| `krea2_raw_i2i.json` | rgthree-comfy |
| `krea2_faceswap_raw.json` | KJNodes + Impact-Pack + Impact-Subpack |

| Pack | Repo | Provides |
|---|---|---|
| rgthree-comfy | `https://github.com/rgthree/rgthree-comfy` | `Seed (rgthree)` |
| ComfyUI-KJNodes | `https://github.com/kijai/ComfyUI-KJNodes` | `GrowMaskWithBlur`, `DrawMaskOnImage` |
| ComfyUI-Impact-Pack | `https://github.com/ltdrdata/ComfyUI-Impact-Pack` | `BboxDetectorSEGS`, `SegsToCombinedMask` |
| ComfyUI-Impact-Subpack | `https://github.com/ltdrdata/ComfyUI-Impact-Subpack` | `UltralyticsDetectorProvider` |

The t2i/i2i pair and the faceswap graph share **no** custom-node packs.

---

## Key settings as committed

### krea2_raw.json (11 nodes)

| Node | Setting |
|---|---|
| 3 `UNETLoader` | `krea2_raw_bf16.safetensors` |
| 4 `CLIPLoader` | `qwen3vl_4b_bf16.safetensors`, **type `krea2`** |
| 80 `LoraLoaderModelOnly` | turbo LoRA, `strength_model` **0.75 → use 0.85** |
| 6 `KSampler` | steps 12, cfg 1, `er_sde` / `linear_quadratic`, denoise 1.0 |
| 13 `EmptyLatentImage` | 1024 × 1024 |
| 5 / 1 | positive / negative prompt |
| 16 `Seed (rgthree)` | 42 |

### krea2_raw_i2i.json (13 nodes)

| Node | Setting |
|---|---|
| 70 `UNETLoader` | `krea2_raw_bf16.safetensors` |
| 35 `CLIPLoader` | `qwen3vl_4b_bf16.safetensors`, **type `krea2`** |
| 80 `LoraLoaderModelOnly` | turbo LoRA, `strength_model` **0.75 → use 0.85** |
| 2 `KSampler` | steps 12, cfg 1, `er_sde` / `linear_quadratic`, **denoise 0.85** |
| 271 `ResizeImageMaskNode` | scale dimensions 1024 × 1024, crop center, area |
| 296 `LoadImage` | input image (empty as committed — patch this) |
| 6 / 60 | positive / negative prompt |
| 133 `Seed (rgthree)` | 42 |

Graph order: `296 LoadImage → 271 Resize → 259 VAEEncode → 2 KSampler → 3 VAEDecode → 33 SaveImage`,
with the model path `70 UNETLoader → 80 LoRA → 2 KSampler`.

Identical to `krea2_raw.json` except the latent comes from an encoded image instead of
`EmptyLatentImage`, and denoise drops to 0.85.

### krea2_faceswap_raw.json (22 nodes)

| Node | Setting |
|---|---|
| 380 `UNETLoader` | `krea2_raw_bf16.safetensors` |
| 382 `CLIPLoader` | type `krea2` |
| 386 `LoraLoaderModelOnly` | character LoRA `krea/lillyof/...`, strength 1.0 — **the swappable one** |
| 387 `LoraLoaderModelOnly` | turbo LoRA, strength 1.0 |
| 383 `KSampler` | steps 5, cfg 1, `euler` / `simple`, **denoise 0.51** |
| 350 `LoadImage` | source image |
| 372 `ImageScaleToTotalPixels` | 2.2 megapixels, lanczos |
| 373 `UltralyticsDetectorProvider` | `bbox/face_yolov8m.pt` |
| 375 `BboxDetectorSEGS` | threshold 0.5, crop_factor 10, drop_size 10 |
| 376 `GrowMaskWithBlur` | expand 50, blur_radius 32, fill_holes true |
| 388 `CLIPTextEncode` | prompt — must contain the LoRA trigger word |
| 389 `ConditioningZeroOut` | negative |
| 448 `SaveImage` | prefix `FACESWAP/krea2` |

Node 388's prompt carries the trigger (`lillyof, ...`). Swapping node 386's LoRA without
updating the trigger word in 388 gives you the base model's face.

---

## Download

```bash
cd /workspace/ComfyUI

# everything krea2_raw.json and krea2_raw_i2i.json need
hf download Comfy-Org/Krea-2 diffusion_models/krea2_raw_bf16.safetensors     --local-dir models
hf download Comfy-Org/Krea-2 text_encoders/qwen3vl_4b_bf16.safetensors       --local-dir models
hf download Comfy-Org/Krea-2 vae/qwen_image_vae.safetensors                  --local-dir models
hf download Comfy-Org/Krea-2 loras/krea2_turbo_lora_rank_64_bf16.safetensors --local-dir models

# faceswap extras
hf download diobrando0/lillyof_krea2_lora \
  checkpoints/lillyof_krea2_step_03250.safetensors --local-dir /tmp/lillyof
mkdir -p models/loras/krea/lillyof
mv /tmp/lillyof/checkpoints/*.safetensors models/loras/krea/lillyof/

mkdir -p models/ultralytics/bbox
curl -fL -o models/ultralytics/bbox/face_yolov8m.pt \
  https://huggingface.co/Bingsu/adetailer/resolve/main/face_yolov8m.pt
```

Authenticate to HF first (`export HF_TOKEN=hf_...`) — anonymous downloads are throttled.

---

## Gotchas

**Impact-Subpack replaces torch.** Its requirements pull `ultralytics`, which resolves its own
torch build. During the `krea-faceswap` image build this silently installed torch 2.13.0+cu130
against a cu128 torchaudio and `import nodes` crashed — ComfyUI could not boot at all.
Reinstall the pinned torch *after* the Impact requirements and assert the exact version and
CUDA build, not a proxy like `sm_120` (cu130 wheels have sm_120 too, so that check passes
while everything is still broken).

**`CLIPLoader` type is `krea2`.** Not `pixeldit`, not `qwen`. All three workflows set it.

**Faceswap denoise is 0.51.** It's an inpaint over the detected face region, not a full
regeneration. Pushing it toward 1.0 stops preserving the original head pose and lighting.
