# Krea Bench — Pipeline & Reproduction Spec

> **What this is:** a local-only Next.js bench that patches Krea 2 ComfyUI workflow JSONs and
> submits them to a remote ComfyUI over an SSH tunnel. It exists to iterate on Krea 2 generation
> (t2i / i2i / grid, turbo vs raw model, three sampler backends) before the same pipeline is
> baked into a **RunPod serverless Docker image**.
>
> **This file is self-sufficient.** It documents every model, LoRA, custom node, workflow
> template, and app route in the pipeline, plus the exact recipe to reproduce the GPU box.
> Read it top-to-bottom to rebuild everything from scratch.

Last verified against the live box: **2026-07-06**.

---

## 1. The box (current: vast.ai)

| | |
|---|---|
| GPU | NVIDIA **RTX PRO 6000 Blackwell** Workstation Edition (sm120), 102 GB VRAM |
| ComfyUI | **0.27.0** (`comfyanonymous/ComfyUI`) |
| Python / Torch | 3.12.3 / **2.11.0+cu128** (CUDA 12.8) |
| Attention | `--use-sage-attention` (SageAttention 2.2.0 + FlashAttention 2.8.3, Blackwell sm120 prebuilt wheels) |
| Persistent volume | `/workspace` (67 GB of models live under `/workspace/ComfyUI/models`) |
| ComfyUI root | `/workspace/ComfyUI`, venv at `/workspace/ComfyUI/venv` |

**SSH tunnel (run on the Mac):**
```bash
ssh -p 29823 root@140.150.159.1 -L 8188:localhost:8188 -i ~/.ssh/vastai_key
```
⚠️ **ComfyUI is on port 8188.** Port **8080 is Jupyter** — do not tunnel 8080 expecting ComfyUI.

**Launch ComfyUI (if it isn't running):**
```bash
tmux new-session -d -s comfy \
  "cd /workspace/ComfyUI && source venv/bin/activate && \
   python main.py --listen 0.0.0.0 --port 8188 --use-sage-attention \
   > /workspace/ComfyUI/comfy.log 2>&1"
```
Ready in a few seconds; verify with `curl localhost:8188/system_stats`. The box's
`setup_krea.sh` prints the launch line with `--port 8080`, but the bench and this doc
standardize on **8188** (8080 is taken by Jupyter).

The bench reaches it via `.env.local`:
```
COMFYUI_URL=http://localhost:8188
```

---

## 2. Reproduction recipe (this is the RunPod Docker build)

The box was built by `/workspace/setup_krea.sh`. Reproduced here as the canonical spec. To bake
a RunPod serverless image, run these steps in a `nvidia/cuda:12.8` base and copy the launch/handler.

### 2a. System + ComfyUI + Torch
```bash
apt-get update -y && apt-get install -y git wget ffmpeg libgl1 libglib2.0-0 python3.12-venv
git clone https://github.com/comfyanonymous/ComfyUI.git /workspace/ComfyUI
cd /workspace/ComfyUI && python3 -m venv venv && source venv/bin/activate
pip install --upgrade pip wheel
pip install torch torchvision torchaudio --index-url https://download.pytorch.org/whl/cu128
pip install -r requirements.txt
```

### 2b. Attention wheels (Blackwell sm120 prebuilt — required for `--use-sage-attention`)
```bash
SAGE=https://huggingface.co/JahJedi/sageattention-flashattn-blackwell-cu130-torch211-cp312/resolve/main
pip install "$SAGE/sageattention-2.2.0-cp312-cp312-linux_x86_64.whl"
pip install "$SAGE/flash_attn-2.8.3.post1-cp312-cp312-linux_x86_64.whl"
```

### 2c. Custom nodes (pinned)
| Pack | Remote | Commit | Notes |
|---|---|---|---|
| ComfyUI-Manager | `Comfy-Org/ComfyUI-Manager` | 2885580 | mgmt only |
| **RES4LYF** | `ClownsharkBatwing/RES4LYF` → **checkout `drozbay/res4lyf` branch `dev`** | 3802390 | ClownsharK samplers; the drozbay/dev branch matches the workflow node versions |
| **rgthree-comfy** | `rgthree/rgthree-comfy` | 27b4f4c | `Seed (rgthree)` |
| ComfyUI-KJNodes | `kijai/ComfyUI-KJNodes` | e27a505 | utility (not on bench critical path) |
| ComfyUI-Easy-Use | `yolain/ComfyUI-Easy-Use` | 54d080b | utility |
| **ComfyUI-DioBrando-Nodes** | `workordie/ComfyUI-DioBrando-Nodes` | 8386e24 | **your fork** — `LoadImageFromURL_DB` (used), `NyquistNotch_DB`, `WaveSpeedQwen_DB`, `GrokVisionAnalyze`, `GrokVisionAnalyzeURL` |
| **ComfyUI-GridSplit** | `workordie/ComfyUI-GridSplit` | 53a08bc | **your fork** — `GridStitchAdvanced` (used), `AutoGridSplit`, `GridStitch` |
| comfyui-krea2-controlnet | `facok/comfyui-krea2-controlnet` | 79ebfd3 | Krea2 depth-control nodes — **installed, not yet wired into the bench** |

RES4LYF fork step:
```bash
cd custom_nodes/RES4LYF
git remote add fork https://github.com/drozbay/res4lyf && git fetch fork
git checkout -B dev fork/dev
```
Then `pip install -r requirements.txt` for each pack that has one.

> Also physically present on the box but **not part of the bench pipeline** (safe to omit from the
> image): `was-ns` (WAS Node Suite), `realisim-enhancor` (a one-file JPEG node),
> `websocket_image_save.py`. `ComfyUI-KJNodes`/`ComfyUI-Easy-Use` are installed but the bench
> workflows don't depend on them — every node they'd provide that the bench uses turned out to be
> core (`ResizeImageMaskNode` is core `comfy_extras.nodes_post_processing`).

### 2d. Models (all from public HF repos)
```bash
# UNET checkpoints + text encoder + VAE  →  Comfy-Org/Krea-2  (public)
hf download Comfy-Org/Krea-2 diffusion_models/krea2_turbo_bf16.safetensors --local-dir ...
hf download Comfy-Org/Krea-2 diffusion_models/krea2_raw_bf16.safetensors   --local-dir ...
hf download Comfy-Org/Krea-2 text_encoders/qwen3vl_4b_bf16.safetensors      --local-dir ...
hf download Comfy-Org/Krea-2 loras/krea2_turbo_lora_rank_64_bf16.safetensors --local-dir ...
# VAE (also in Comfy-Org/Krea-2/vae/, but setup pulled it from the Qwen repo)
hf download Comfy-Org/Qwen-Image_ComfyUI split_files/vae/qwen_image_vae.safetensors --local-dir ...

# Character / style LoRAs (private production set)  →  models/loras/krea/
hf download diobrando0/REALstagram_production_POF --local-dir models/loras/krea   # token needs read on the private repo
```
See §4 for the exact file → repo → size mapping.

### 2e. Launch
```bash
cd /workspace/ComfyUI && source venv/bin/activate
python main.py --listen 0.0.0.0 --port 8188 --use-sage-attention
```

---

## 3. Model files inventory (on box + HF source)

All paths relative to `/workspace/ComfyUI/models/`.

### Diffusion UNETs — `diffusion_models/`
| File | Size | HF source | Used by |
|---|---|---|---|
| `krea2_turbo_bf16.safetensors` | ~25 GB | `Comfy-Org/Krea-2` | **turbo** model (baked distillation) — t2i/i2i/grid |
| `krea2_raw_bf16.safetensors` | 26,283,332,608 B (~25 GB) | `Comfy-Org/Krea-2` | **raw** model — always paired with the turbo LoRA below |

> `Comfy-Org/Krea-2` also ships fp8/int8/mxfp8/nvfp4 quantized variants of both — not used here
> (we run bf16). Available if VRAM ever gets tight.

### Text encoder (CLIP) — `text_encoders/`
| File | Size | HF source |
|---|---|---|
| `qwen3vl_4b_bf16.safetensors` | 8,875,719,384 B | `Comfy-Org/Krea-2` |

### VAE — `vae/`
| File | Size | HF source | Note |
|---|---|---|---|
| `qwen_image_vae.safetensors` | 253,806,246 B | `Comfy-Org/Qwen-Image_ComfyUI` (`split_files/vae/`) | the Krea 2 VAE |
| `Wan2_1_VAE_fp32.safetensors` | 507,591,244 B | — | **unused by the bench** (leftover) |

> Krea 2 is Qwen-Image lineage: Qwen VAE + qwen3vl_4b text encoder. Sampling is a **flow-matching
> schedule** — sigmas run **1.0 → 0.0** (see §8).

---

## 4. LoRA inventory — `loras/`

### Always-on model LoRA
| File | Size | HF source | Role |
|---|---|---|---|
| `krea2_turbo_lora_rank_64_bf16.safetensors` | ~469 MB (448 MiB) | `Comfy-Org/Krea-2` (`loras/`) | **distillation LoRA baked onto the raw model.** The `raw` model path always loads this at node `80` (default strength 0.75). Turbo model already has it baked, so turbo does *not* use it. |

### Character / style LoRAs — `loras/krea/` (private production repo `diobrando0/REALstagram_production_POF`)
The curated production set, renamed 2026-07 from the old `krea2_loras_public` names:
| File | Size | Renamed from |
|---|---|---|
| `realism.safetensors` | 1.5 GB | `realism_engine_krea2_v2` |
| `NSFW_alt.safetensors` | 1.5 GB | `snofs_krea_v1` |
| `NSFW.safetensors` | 436 MB | `KNPV4.1_pre` |
| `on_off.safetensors` | 218 MB | `onoffcrea_000001750` |
| `hina_aoki.safetensors` | 218 MB | `hina_aoki_krea2` (turbo — **test character**) |
| `hina_aoki_raw.safetensors` | 218 MB | `hina_aoki_krea2_raw` (raw — **test character**) |
| `bypass.safetensors` | 4 KB | `fedor_bypass` (bypass/placeholder stub) |

**Dropped** from the production set (were in the old public repo): `Krea2-realism-V1`,
`Krea2_HMNSFW_AIO`, `SummerVibesHM_krea2_epoch8`, `lenovo_krea2`.

These are the **always-available built-in** LoRAs — user-selectable in the UI and injected as
`LoraLoaderModelOnly` nodes (see §7). The bench lists them dynamically via `GET /api/loras` →
ComfyUI `object_info` (so the dropdown reflects what's on the box).

**Custom LoRA (on-demand):** the bench also accepts a single public HuggingFace `/resolve/`
`.safetensors` URL (≤ 2 GB, override via `CUSTOM_LORA_MAX_BYTES`). The route downloads it onto the
box into `loras/_custom/` (`src/lib/customLora.ts` — SSH for the local bench; the serverless
`handler.py` does the same download in-worker), stacks it onto the chain, and it's one-off (cached
on disk, not added to the dropdown). Verified: a freshly-dropped file is picked up by ComfyUI with
no restart.

### Depth-control assets — **present, not yet wired into the bench**
| File | Path | Size | For |
|---|---|---|---|
| `depth-control-lora.safetensors` | `loras/` | ~823 MB | `facok/comfyui-krea2-controlnet` depth control |
| `depth_anything_3_mono_large.safetensors` | `geometry_estimation/` | 1,336,748,056 B | DA3 depth preprocessor (core ComfyUI nodes) |
| `depth_anything_3_small.safetensors` | `geometry_estimation/` | 137,254,980 B | DA3 depth preprocessor |

> Future feature (I2I + ControlNet depth). The nodes (`comfyui-krea2-controlnet` + core DA3
> `LoadDA3Model`/`DA3Inference`) and weights are installed but no bench template uses them yet.

---

## 5. Custom nodes actually used by the bench

Everything else is core ComfyUI. The bench-critical third-party nodes:

| Node class | Pack | Used in |
|---|---|---|
| `ClownsharKSampler_Beta` | RES4LYF (drozbay/dev) | `clown` + `dual` sampler backends |
| `Seed (rgthree)` | rgthree-comfy | seed control in every template (node `16`/`133`) |
| `LoadImageFromURL_DB` | ComfyUI-DioBrando-Nodes | i2i image-by-URL, grid cells-by-URL |
| `GridStitchAdvanced` | ComfyUI-GridSplit | grid mode (node `298`) |

Core ComfyUI nodes the templates use: `UNETLoader`, `CLIPLoader`, `VAELoader`, `CLIPTextEncode`,
`ConditioningZeroOut`, `EmptyLatentImage` (SD3 variant), `KSampler`, `VAEEncode`, `VAEDecode`,
`SaveImage`, `LoadImage`, `LoraLoaderModelOnly`, `ResizeImageMaskNode`.

---

## 6. The bench app (Next.js 16, App Router, TS strict)

Repo: `/Users/danielbartolic/Projects/krea-bench`. Deps: just `next`, `react`, `react-dom`.
Runs on the Mac at `localhost:3000` (`npm run dev`).

```
krea-bench/
├── PIPELINE.md                       ← this file
├── .env.local                        ← COMFYUI_URL=http://localhost:8188
├── workflows/                        ← 5 API-format templates (§9)
│   ├── krea2_default.json            (turbo t2i)
│   ├── krea2_i2i.json                (turbo i2i)
│   ├── krea2_grid.json               (turbo grid)
│   ├── krea2_raw.json                (raw t2i)
│   └── krea2_raw_i2i.json            (raw i2i)
└── src/
    ├── app/
    │   ├── page.tsx                  ← the whole UI (modes, model, sampler backend, loras, sigma chart)
    │   ├── layout.tsx / globals.css
    │   └── api/
    │       ├── generate/route.ts     ← patches a template → submitPrompt  (§7 — the core)
    │       ├── status/route.ts       ← polls /history for a prompt_id
    │       ├── loras/route.ts        ← lists loras
    │       ├── samplers/route.ts     ← lists KSampler + ClownsharK samplers/schedulers
    │       └── upload/route.ts       ← uploads a local image file (i2i file input)
    ├── lib/
    │   ├── comfyui.ts                ← ★ TRANSPORT BOUNDARY — all ComfyUI HTTP lives here
    │   ├── customLora.ts             ← custom-LoRA-from-HF-URL: validate → download to box → name (§4)
    │   └── sigmas.json               ← precomputed sigma table, 11 scheds × steps 1–30 (§8)
    └── components/
        └── SigmaChart.tsx            ← client-side SVG sigma visualizer
```

**`src/lib/comfyui.ts` is the only file that talks to ComfyUI over HTTP.** It exports:
`submitPrompt(workflow, clientId)` → `POST /prompt`; `waitForResult`/`fetchStatuses` → poll
`GET /history/{id}`; `uploadImage` → `POST /upload/image`; `listLoras` / `listSamplers` →
`GET /object_info/*`. **This is the file that changes for the RunPod swap (§10).** Nothing else
in the app knows the transport.

---

## 7. `generate/route.ts` — how a request becomes a workflow

Flow: pick template by (model, mode) → patch prompt/seed/dims/source → **build the sampler node
in place** → **inject the LoRA chain** → `submitPrompt`.

### Capability matrix
| | basic (KSampler) | clown (1× ClownsharK) | dual (2× ClownsharK) |
|---|---|---|---|
| **turbo** · t2i | ✓ | ✓ | ✓ |
| **turbo** · i2i | ✓ | ✓ | ✓ |
| **turbo** · grid | ✓ | ✓ | ✓ |
| **raw** · t2i | ✓ | ✓ | ✓ |
| **raw** · i2i | ✓ | ✓ | ✓ |
| **raw** · grid | ✗ (route redirects grid → t2i for raw) | ✗ | ✗ |

- **model**: `turbo` = `krea2_turbo_bf16`. `raw` = `krea2_raw_bf16` + always-on turbo LoRA at
  node `80` (strength from `turboLoraStrength`, default 0.75). Raw supports t2i + i2i only.
- **samplerBackend**: `basic` | `clown` | `dual`.

### Template selection
```
raw + i2i         → krea2_raw_i2i.json
raw + (t2i|grid)  → krea2_raw.json      (grid coerced to t2i)
turbo t2i         → krea2_default.json
turbo i2i         → krea2_i2i.json
turbo grid        → krea2_grid.json
```

### Node-ID maps (per mode) — these are the anchor IDs the route patches
```
t2i : prompt 5,  seed 16,  ksampler 6, decode 11, base [3,0],  latent 13
i2i : prompt 6,  seed 133, ksampler 2, decode 3,  base [70,0], resize 271, image 296, urlImage 297
grid: prompt 6,  seed 133, ksampler 2, decode 3,  base [70,0], gridNode 298
RAW_LORA_NODE = 80   (turbo LoRA, raw templates only)
```
> ⚠️ **Known smell:** node IDs are inconsistent across templates (KSampler is `6` in t2i but `2`
> in i2i/grid; UNET is `3` in t2i but `70` in i2i/grid). The route papers over this with the
> per-mode `NODES` map. A future cleanup could switch to finding nodes by `class_type` instead of
> hard-coded IDs.

### Dynamically injected node IDs (created by the route, not in templates)
| Purpose | ID scheme |
|---|---|
| user LoRA chain | `100`, `101`, … (`LoraLoaderModelOnly`) |
| dual stage-2 sampler | `` `${ksampler}90` `` → e.g. `290` (i2i/grid) or `690` (t2i) |
| grid cells | `400 + cellIndex` (`LoadImage` or `LoadImageFromURL_DB`) |
| i2i URL image | `297` (`LoadImageFromURL_DB`, replaces `LoadImage` 296) |

### Sampler build (in `clownNode()` + the backend switch)
- **basic** — patch the existing `KSampler`: `steps`, `cfg`, `denoise`, `sampler_name`, `scheduler`.
- **clown** — replace the ksampler node with one `ClownsharKSampler_Beta`:
  `eta 0.5, bongmath true, sampler_mode "standard", steps_to_run -1`, defaults
  `sampler_name "exponential/res_2s"`, `scheduler "beta57"`. Carries model/positive/negative.
- **dual** — two chained ClownsharK, **one total `steps` budget split between them**:
  - stage 1 at the ksampler id: `sampler_mode "standard"`, `steps_to_run = split`
    (`split = stage1Steps ?? round(total/2)`), carries model/pos/neg.
  - stage 2 at `` `${ksampler}90` ``: `sampler_mode "resample"`, `steps_to_run -1` (remainder),
    `denoise 1`, `latent_image ← [stage1, 0]`, **no model/positive/negative** (RES4LYF resample
    reuses the run state — verified working). Default `sampler2 "exponential/res_3s"`.
  - decode is rewired: `workflow[decode].inputs.samples = [stage2, 0]`.

### LoRA chain
```
base → LoRA100 → LoRA101 → … → sampler.model
```
`base` = `[80,0]` (the turbo LoRA) for raw, else the template's UNET (`[3,0]` t2i / `[70,0]`
i2i·grid). Up to 10 user LoRAs, each `{lora_name, strength_model}`.

### Request body (`GenBody`) — key fields
`mode` · `model` · `samplerBackend` · `prompt` · `seed` (−1 = random) · `steps` (total) · `cfg` ·
`denoise` · `sampler` · `scheduler` · `stage1Steps` · `sampler2` · `scheduler2` · `cfg2` ·
`turboLoraStrength` · `width` · `height` · `image` · `imageUrl` · `cells[]` · `gridRows` ·
`gridCols` · `gridMode` · `gridRatio` · `megapixels` · `loras[]`.
Response: `{ promptId, seed }`. UI then polls through `/api/reconcile` (the `/api/status` passthrough was removed 2026-09-26).

---

## 8. Samplers, schedulers & the sigma table

- **basic backend** uses core ComfyUI **`KSampler`** samplers/schedulers (e.g. `er_sde` /
  `linear_quadratic`). `GET /api/samplers` returns them under `ksampler`.
- **clown/dual backends** use **RES4LYF `ClownsharKSampler_Beta`** samplers (slash-form like
  `exponential/res_2s`, `exponential/res_3s`) and schedulers (`beta57`, `bong_tangent`, …).
  Returned under `clown`.

### Sigma table — `src/lib/sigmas.json`
Precomputed offline (Krea 2 = flow schedule, sigmas depend only on **scheduler × steps**, no
resolution/shift term). Shape: `{ scheduler: { "<steps>": float[] } }`, arrays length `steps+1`,
running **1.0 → 0.0**. Covers **steps 1–30** for 11 schedulers:
`simple, sgm_uniform, karras, exponential, ddim_uniform, beta, normal, linear_quadratic,
kl_optimal, bong_tangent, beta57`.

Generated by submitting a `UNETLoader(krea2_turbo_bf16) → BasicScheduler → PreviewAny` graph per
combo and parsing the sigma tensor (script: `scratchpad/gen_sigmas.py`). Byte-exact to ComfyUI's
BasicScheduler. `SigmaChart.tsx` renders it as an SVG curve (with a split marker for dual mode) —
**zero runtime ComfyUI calls.** Steps are capped at 30 in the UI to match the table.

---

## 9. Workflow templates (`workflows/*.json`, ComfyUI API format)

Flat `{ nodeId: { inputs, class_type, _meta } }` dicts. Each template's loader wiring:

| Template | UNET | CLIP | VAE | turbo LoRA | KSampler | decode | notes |
|---|---|---|---|---|---|---|---|
| `krea2_default.json` | 3 = `krea2_turbo_bf16` | 4 = `qwen3vl_4b_bf16` | 2 = `qwen_image_vae` | — | 6 | 11 | prompt 5, seed 16, EmptyLatent 13, ConditioningZeroOut 1, save 12 |
| `krea2_i2i.json` | 70 = turbo | 35 | 38 | — | 2 | 3 | prompt 6, seed 133, VAEEncode 259, ResizeImageMaskNode 271, LoadImage 296, ConditioningZeroOut 60, save 33 |
| `krea2_grid.json` | 70 = turbo | 35 | 38 | — | 2 | 3 | like i2i but GridStitchAdvanced 298 → VAEEncode 259 (no resize) |
| `krea2_raw.json` | 3 = `krea2_raw_bf16` | 4 | 2 | **80** = `krea2_turbo_lora_rank_64_bf16` | 6 | 11 | default + raw UNET + turbo LoRA |
| `krea2_raw_i2i.json` | 70 = raw | 35 | 38 | **80** = turbo LoRA | 2 | 3 | i2i + raw UNET + turbo LoRA |

> Source of truth for the templates is the ComfyUI specialist session
> (`REALSTAGRAM-AI/main/specialists/comfyui/`). When they change there, re-copy into `workflows/`.

---

## 10. Next step — RunPod serverless migration

**Goal:** bake this entire box (§2) into a Docker image, deploy on RunPod serverless, and point
the bench at the RunPod endpoint instead of `localhost:8188`.

**What changes — exactly one file:** `src/lib/comfyui.ts`. Swap:
- `POST localhost:8188/prompt` → `POST https://api.runpod.ai/v2/<endpoint>/run` with
  `{ input: { workflow: <the same patched JSON>, ... } }` → returns a job id.
- `GET /history/{id}` poll → `GET /status/{id}` poll (or a webhook). Same submit→poll→fetch shape.
- `/view` image fetch → the handler uploads outputs to **R2** and returns public URLs.

**What stays identical:** everything in `generate/route.ts` — the template patching, sampler
build, and LoRA chain produce the same workflow JSON. The RunPod handler is a thin ComfyUI worker
that receives that JSON, runs it, and returns image URLs.

**The Docker image = §2** (ComfyUI + pinned custom nodes + all models from §3–4) **+** a serverless
handler (`runpod` python worker wrapping ComfyUI's `/prompt` + `/history`) **+** an R2 uploader for
outputs. Image is large (~67 GB of weights); alternatively mount weights from a RunPod network
volume instead of baking them — decide per cost/cold-start tradeoff.

R2 target (test bench): bucket `realstagram`, path `test-bench/{timestamp}/output_{n}.png`
(endpoint/keys in the main project's CLAUDE.md — ask user for secret keys).
