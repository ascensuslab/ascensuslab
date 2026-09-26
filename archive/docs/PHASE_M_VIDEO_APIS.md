# Handoff: SCAIL-2 + Wan 2.2 Animate + Krea2 Faceswap serverless APIs

**For Fable.** You know how realstagram.ai works; this document covers only what was built in
`comfyui-test-bench` on 2026-07-27 and what it will take to make it production-grade. Written
by the session that built it, for the session that will redesign it.

Read §1 and §6 first. §6 is the list of things that are *wrong for production* and were
knowingly deferred.

---

## 1. Current state — what exists right now

| artifact | status |
|---|---|
| `docker.io/diobrando0/wan-api:latest` | **pushed, 53.7 GB — BROKEN, see §1.1** |
| `docker.io/diobrando0/scail-api:latest` | **pushed**, 46.1 GB compressed |
| `docker.io/diobrando0/krea-faceswap:latest` | building at time of writing |
| `docker.io/diobrando0/wan-api-vasttest`, `scail-api-vasttest` | same images + `sshd`, for GPU testing |
| `docker.io/diobrando0/krea-raw`, `krea-turbo` | **untouched**, still the Jul-06 images |

### 1.1 🔴 wan-api:latest is broken — one missing node pack

First real job on RunPod endpoint `614pptzqi6wc1v` failed in 26 s:

```json
{ "error": "/prompt rejected: {\"error\": {\"type\": \"missing_node_type\",
   \"message\": \"Node 'ONNX Detection Model Loader' not found. The custom node may not be installed.\",
   \"details\": \"Node ID '#170'\",
   \"extra_info\": {\"node_id\": \"170\", \"class_type\": \"OnnxDetectionModelLoader\"}}}",
  "status": "FAILED", "executionTime": 1276, "workerId": "3secbgbyebg0m5" }
```

**What is wrong:** `ComfyUI-WanAnimatePreprocess` registered zero nodes in the image. The graph
needs two classes from it — `OnnxDetectionModelLoader` (node 170) and `PoseAndFaceDetection`
(node 194).

**Root cause:** that pack's `requirements.txt` is `onnx`, `onnxruntime-gpu`, `opencv-python`,
and its `__init__.py` is a bare `from .nodes import NODE_CLASS_MAPPINGS` — so if any of those
fail to import, the whole pack silently contributes nothing. `setup.sh` installs node
requirements with a swallow:

```bash
for d in */; do [ -f "$d/requirements.txt" ] && $PIP install -r "$d/requirements.txt" || true; done
```

The `|| true` exists because several packs ship requirements that fail harmlessly. It also
means a *real* failure produces an image that builds clean, pushes clean, and is broken.
`onnxruntime-gpu` is a large CUDA-sensitive wheel and the most likely one to have failed on the
RunPod base image — **but this was not confirmed by reading a build log.** Confirm before
fixing:

```bash
docker run --rm docker.io/diobrando0/wan-api:latest \
  python -c "import onnx, onnxruntime, cv2; print('deps ok')"
docker run --rm docker.io/diobrando0/wan-api:latest \
  python -c "import sys; sys.path.insert(0,'/workspace/ComfyUI'); \
             import nodes, asyncio; asyncio.run(nodes.init_extra_nodes()); \
             print('OnnxDetectionModelLoader' in nodes.NODE_CLASS_MAPPINGS)"
```

**Why it wasn't caught:** node registration was verified on a vast box that had the packs
installed (57/57), never against the built image. `deploy/check_nodes.py` does exactly this
check and was never run on the artifact. **The build has no node-registration gate — add one.**

**Fix options**

1. *Patch layer (fast, ~500 MB, minutes).* No model re-download; every layer below mounts from
   the registry:
   ```dockerfile
   FROM docker.io/diobrando0/wan-api:latest
   RUN pip install --no-cache-dir --ignore-installed onnx onnxruntime-gpu opencv-python
   RUN python -c "import sys; sys.path.insert(0,'/workspace/ComfyUI'); import json, asyncio, nodes; \
       asyncio.run(nodes.init_extra_nodes()); \
       need={n['class_type'] for n in json.load(open('/workspace/wan_api/base_workflow.json')).values()}; \
       miss=sorted(need-set(nodes.NODE_CLASS_MAPPINGS)); \
       print('MISSING:',miss) or sys.exit(1 if miss else 0)"
   ```
2. *Proper fix in `setup.sh` (full rebuild, ~57 GB).* Install those three explicitly in the
   `nodes` stage without `|| true`, and make the `verify` stage assert every `class_type` in
   `base_workflow.json` is registered. `base_workflow.json` must then be `COPY`d next to
   `setup.sh` so the verify stage can read it.

Do **1** to unblock and **2** so it cannot recur.

### 1.2 ⚠️ SCAIL is untested

`scail-api:latest` has never run a job. Its 8 node packs (KJNodes, rgthree, VHS,
Custom-Scripts, Easy-Use, Frame-Interpolation, realisim-enhancor, DioBrando) have no
CUDA-sensitive dependency comparable to `onnxruntime-gpu`, so it is *plausibly* fine — do not
assume it. Smoke it:

```bash
export RUNPOD_API_KEY=...   # in FABLE5-REALSTAGRAM/.env.local
python3 deploy/call_endpoint.py <SCAIL_ENDPOINT_ID> scail_api/smoke_input.json
```

`krea-faceswap` is equally untested, and its `ultralytics` dependency is a similar risk class
to the one that broke Wan.

### 1.3 What *is* verified
- Wan `background="image"` and `"video"` reproduce the two hand-exported API graphs
  **node-for-node**; SCAIL reproduces its export **byte-identically**.
- Every node class each graph needs is registered on a live ComfyUI with those node packs
  (28/28 SCAIL, 57/57 Wan).
- 34 build cases + 8 rejection cases pass on both builders.
- The RunPod plumbing works end to end: job accepted, routed to a worker, handler ran,
  workflow built, submitted to ComfyUI, and the error surfaced cleanly as a job failure in
  26 s rather than a hung or silently-wrong run.

**Everything above the ComfyUI graph is proven. The image contents are not.**

---

## 2. Where everything lives

Everything is in **`/Users/danielbartolic/Projects/comfyui-test-bench/`**. Nothing was added to
`FABLE5-REALSTAGRAM` or `REALSTAGRAM-AI/main` — this repo is standalone by design.

### 2.1 Shared library — `api_shared/`
Imported by both video packages; never deployed on its own.

| file | what it does |
|---|---|
| `api_shared/schema.py` | **the validation layer.** Loads `node_schema.json`, coerces + range/enum-checks every value written into a graph, prunes unreachable nodes, asserts no dangling links. `set_input()` / `set_many()` / `apply_overrides()` / `prune()` |
| `api_shared/comfy_client.py` | ComfyUI HTTP: `upload_input` (multipart, works for mp4), `submit`, `wait` (heartbeat logs), `collect_videos`, `fetch`, `list_node_choices` |
| `api_shared/media.py` | `materialize()` URL → ComfyUI input dir; `resolve_lora()` filename \| `{url}` \| `{hf_repo,hf_file}`; `ship()` → R2; `r2_env()` dual env naming |
| `api_shared/dump_object_info.py` | **run on a GPU box.** Dumps `INPUT_TYPES` of every installed node without starting a server. Produces `object_info_full.json` |
| `api_shared/gen_node_schema.py` | slices that 2.1 MB dump down to one graph's node types → `node_schema.json` |
| `api_shared/list_params.py` | generates `PARAMETERS.md`; exits non-zero if the builder and the index have drifted |
| `api_shared/object_info_full.json` | 2.1 MB, 1989 node classes. Dev artifact — excluded from the images |

### 2.2 The three packages

| | `wan_api/` | `scail_api/` | `krea_faceswap/` |
|---|---|---|---|
| `base_workflow.json` | 24 K, 77 nodes | 12 K, 37 nodes | 8 K, 21 nodes |
| `node_schema.json` | 76 K, 57 classes | 32 K, 28 classes | 20 K, 20 classes |
| `builder.py` | 32 K | 28 K | 16 K |
| `handler.py` | 8 K | 8 K | — (uses `docker/handler.py`) |
| `setup.sh` | 16 K, 7 stages | 16 K, 7 stages | — (layers on krea-raw) |
| `Dockerfile` | ✓ | ✓ | `docker/Dockerfile.faceswap` |
| `PARAMETERS.md` | 141 params | 87 params | 36 params |
| test payloads | `smoke_` / `full_` / `sample_` / `test_input.json` | same | `sample_input.json` |

`test_input.json` is the RunPod SDK's local-test file: the SDK runs it once and exits when
`RUNPOD_WEBHOOK_GET_JOB` is unset — i.e. never on a real worker, where the handler polls the
queue as normal. That is what makes one image both locally testable and deployable.

### 2.3 Build & deploy — `deploy/`

| file | what |
|---|---|
| `deploy/build_and_push.sh` | builds + pushes wan/scail **from scratch**, with a 40-attempt push retry |
| `deploy/build_faceswap.sh` | pulls `krea-raw`, adds the faceswap layer, pushes |
| `deploy/Dockerfile.vasttest` | production image + `sshd`, for GPU-testing on vast.ai |
| `deploy/call_endpoint.py` | RunPod client: `/run` + poll `/status`, `--set a.b=c` overrides |
| `deploy/check_nodes.py` | verifies a live ComfyUI has every class a graph needs |
| `deploy/RUNPOD_DEPLOY.md` | endpoint settings, env vars, OOM knobs, **known gaps** |
| `deploy/VAST_TEST.md` | how to GPU-test the exact image before deploying |
| `deploy/_superseded/` | the old provision-a-box-from-scratch approach; kept for reference |

### 2.4 Krea (the proven Jul-06 build) — `docker/`

| file | what |
|---|---|
| `docker/Dockerfile.base` | **the proven pattern.** `FROM runpod/pytorch:1.0.2-cu1281-torch280-ubuntu2404`, replaces torch with 2.11.0+cu128, 7 node packs, TE/VAE/LoRAs |
| `docker/Dockerfile.raw` / `.turbo` | base + one checkpoint each |
| `docker/Dockerfile.faceswap` | **new.** `FROM krea-raw` + Impact-Pack/Subpack + `face_yolov8m.pt` + the parameter API |
| `docker/handler.py` | **modified.** The dumb executor, plus a `faceswap` params path. Original `workflow` contract untouched |
| `docker/build.sh` | the original Krea build script |
| `docker/FACESWAP.md` | the faceswap delta, node-by-node |

### 2.5 Source workflows — `wan_final_27jul/`
The hand-tuned ComfyUI graphs these APIs are built from. **Source of truth** — the API JSONs
are copied verbatim into each package's `base_workflow.json`.

```
WanAnimate_FULL_WF.json           204K  UI     Wan, reference-image background
WanAnimate_FULL_WF_API.json        20K  API    64 nodes
WanAnimate_FULL_WF_SAM3.json      204K  UI     Wan, SAM3 inpaint
WanAnimate_FULL_WF_SAM3_API.json   24K  API    77 nodes  -> wan_api/base_workflow.json
WanScail2_FULL_WF.json             48K  UI     SCAIL-2 Infinity
WanScail_FULL_WF_API.json          12K  API    37 nodes  -> scail_api/base_workflow.json
README_API_BUILD.md                16K  **the deepest technical notes**
```

Also at the repo root: `KREA2_faceswap.json` / `KREA2_faceswap_api.json` (the faceswap source),
and `API.md` (architecture overview).

---

## 3. How the Docker images are built

### 3.1 The layer structure — and why it exists

The first Wan build produced **one 73.8 GB layer** and could never finish a `docker push`: any
dropped connection restarted it from byte zero. The fix is granularity.

`setup.sh` takes a `STAGE` env var and the Dockerfile calls it **seven times**, so each stage
lands in its own layer:

```dockerfile
FROM runpod/pytorch:1.0.2-cu1281-torch280-ubuntu2404
ENV PYTHONUNBUFFERED=1 HF_XET_HIGH_PERFORMANCE=1 PIP_BREAK_SYSTEM_PACKAGES=1 \
    PIN_TORCH=1 TORCH_CUDA=cu128
WORKDIR /workspace
ARG HF_TOKEN
COPY wan_api/setup.sh /workspace/setup.sh

RUN HF_TOKEN=${HF_TOKEN} STAGE=base    bash /workspace/setup.sh   # ~10 GB  sysdeps + torch
RUN HF_TOKEN=${HF_TOKEN} STAGE=nodes   bash /workspace/setup.sh   # ~6 GB   ComfyUI + 14 packs
RUN HF_TOKEN=${HF_TOKEN} STAGE=model   bash /workspace/setup.sh   # 17.3 GB diffusion model
RUN HF_TOKEN=${HF_TOKEN} STAGE=encoder bash /workspace/setup.sh   # 11.4 GB text encoder
RUN HF_TOKEN=${HF_TOKEN} STAGE=loras   bash /workspace/setup.sh   # ~6 GB   6 LoRAs
RUN HF_TOKEN=${HF_TOKEN} STAGE=aux     bash /workspace/setup.sh   # ~3 GB   VAE/detection/RIFE
RUN HF_TOKEN=${HF_TOKEN} STAGE=verify  bash /workspace/setup.sh   # file check, no payload

RUN pip install --no-cache-dir --ignore-installed runpod boto3 "huggingface_hub[hf_xet]" hf-xet
COPY api_shared /workspace/api_shared     # <-- code LAST, changes most often
COPY wan_api    /workspace/wan_api
RUN chmod +x /workspace/wan_api/start.sh
CMD ["/workspace/wan_api/start.sh"]
```

Biggest layer drops **73.8 GB → 17.3 GB**. Docker records each layer as it completes, so a
retry reports "Layer already exists" for the rest and the push makes forward progress. It also
uploads several layers in parallel.

Inside `setup.sh` the mechanism is just:
```bash
STAGE="${STAGE:-all}"
want() { [ "$STAGE" = "all" ] || [ "$STAGE" = "$1" ]; }
if want model; then ... fi
```
`STAGE` unset runs everything, which is what a bare box wants. Verified: all 14 Wan / 9 SCAIL
downloads are gated into exactly one stage each — none orphaned.

**Gotcha found doing this:** `CUDA_TAG` is computed once and read by two stages. Each `RUN` is
a separate shell, so it must be assigned *above* the stage gates or it is empty in the second.

### 3.2 Base image and torch

`FROM runpod/pytorch:1.0.2-cu1281-torch280-ubuntu2404` — the same base as the proven Krea
build. It supplies the OS, CUDA 12.8.1 and a working pip, **not** its torch: `PIN_TORCH=1`
forces `torch==2.11.0+cu128` over the base's 2.8.0, exactly as `docker/Dockerfile.base` does.

Two inherited details that are not optional:
- `PIP_BREAK_SYSTEM_PACKAGES=1` — Ubuntu 24.04's python is PEP-668 externally-managed
- `--ignore-installed` on handler deps — `runpod`→`paramiko`→`cryptography` otherwise fails to
  uninstall the Debian-managed copy ("no RECORD file")

**cu128, not cu130**: a cu128 wheel runs on driver 570 *and* 580 and still includes `sm_120`
for Blackwell. cu130 needs ≥580 and hard-fails on the 570 workers RunPod hands out.

`HF_TOKEN` is an `ARG` used inline on each `RUN` — never `ENV`, so it does not persist into a
pushed layer.

### 3.3 Running a build

Needs a **real Docker host** — not a RunPod pod, not a normal vast.ai instance (both are
containers; that is docker-in-docker). A vast.ai **KVM VM** works: the one used had Docker
28.1.1, 185 GB free, HF at 57 MB/s down, 21 MB/s up.

```bash
mkdir -p ~/comfy_api && cd ~/comfy_api
curl -sL "https://storage.realstagram.ai/comfyui-test/api-test/comfy_api.tar.gz?v=$(date +%s)" | tar xz

echo '{"max-concurrent-uploads": 2}' > /etc/docker/daemon.json && systemctl restart docker

export HF_TOKEN=hf_xxx
export REGISTRY=docker.io/diobrando0
bash deploy/build_and_push.sh wan_api        # then scail_api
bash deploy/build_faceswap.sh
```

Notes learned the hard way:
- **Prune between images** — 187 GB will not hold two ~76 GB image trees plus build cache:
  `docker image prune -a -f && docker builder prune -a -f`
- **`max-concurrent-uploads: 2`** — fewer parallel streams each get more of the uplink
- **Re-extract the tarball into a clean tree.** `tar xz` overwrites files but leaves stale ones;
  a half-old tree silently builds the wrong Dockerfile. `rm -rf` the dirs first, then verify:
  `grep -c '^RUN' wan_api/Dockerfile` must print **9**
- **The code bundle lives at**
  `https://storage.realstagram.ai/comfyui-test/api-test/comfy_api.tar.gz` — always cache-bust
  with `?v=$(date +%s)`, Cloudflare caches it

Timings on that host: ~17 min model downloads, ~10 min torch + node deps, ~45 min push.

### 3.4 Code-only changes — do NOT rebuild from scratch

`build_and_push.sh` re-downloads every model unless the local build cache survived, and disk
pressure usually forces a prune between images. For a code change, layer onto the
**already-pushed image** instead — the trick `Dockerfile.faceswap` uses on `krea-raw`:

```dockerfile
ARG BASE=docker.io/diobrando0/wan-api:latest
FROM ${BASE}
COPY api_shared /workspace/api_shared
COPY wan_api    /workspace/wan_api
```

Pulls the existing image once, adds a ~1 MB layer, and the push mounts everything else from
the registry. Minutes, not an hour. **This is how the §5 fixes should ship.**

### 3.5 The faceswap image

`docker/Dockerfile.faceswap` is `FROM $REGISTRY/krea-raw:latest` (a build-arg). It adds only:
- `ComfyUI-Impact-Pack` + `ComfyUI-Impact-Subpack` — the 3 node classes krea-raw lacks
- `models/ultralytics/bbox/face_yolov8m.pt` (~52 MB)
- `api_shared/` + `krea_faceswap/` + the updated `handler.py`
- a build-time smoke test that runs the builder once, so a broken graph fails the build

~1 GB delta. Deliberately **not** folded into `Dockerfile.base`, which would force a rebuild and
re-push of both existing Krea endpoints for a 1 GB change.

---

## 4. The three pipelines

### 4.1 Wan 2.2 Animate — `wan_api`
Reference character image + driving video → that character performing the video's motion,
pose and facial expression.

One base graph (the 77-node SAM3 superset). `background` selects behaviour in place:

| `background` | result |
|---|---|
| `"image"` | keeps the **reference image's** background; the 13-node SAM3 block is stripped |
| `"video"` | SAM3-inpaints the character into the **driving footage**, keeping its real background |

Key discovery: the two hand-exported graphs differ by exactly 13 nodes plus two inputs on
node 63. That is why one graph covers both.

### 4.2 SCAIL-2 — `scail_api`
Same inputs, different model family (SCAIL-2 Infinity, windowed long-video generation).

**No second graph needed.** `WanSCAILInfinity` takes `replacement_mode` as a plain boolean,
so a single `character_replacement` flag does what Wan needs two graphs for.

Windowing: 81-frame chunks with 5-frame overlap. A 5 s / 150-frame clip is 2 windows, so
chunk stitching is exercised by the smoke test.

### 4.3 Krea2 faceswap — `krea_faceswap`
Detect the face with YOLO → grow+blur to a soft mask → img2img inside it at low denoise →
composite back over the untouched original at full resolution.

Runs **inside the existing Krea image** (`Dockerfile.faceswap` layers on `krea-raw`). The
delta was only: Impact-Pack, Impact-Subpack, `face_yolov8m.pt`, and the parameter API.

---

## 5. API contracts

All three take JSON and return links. **Media I/O is always URLs, never base64** — enforced
in `api_shared/media.py::materialize`, which rejects anything that isn't `http(s)`.

### 5.1 Wan / SCAIL

Async only — `/run` + poll `/status`. Jobs run for minutes; `/runsync` times out.

```jsonc
// minimum job
{ "input": {
    "ref_image":     "https://storage.realstagram.ai/.../ref.png",
    "driving_video": "https://storage.realstagram.ai/.../driving.mp4"
} }
```

```jsonc
// realistic job
{ "input": {
    "background": "video",                   // wan only; scail uses character_replacement
    "ref_image": "https://...", "driving_video": "https://...",
    "trigger_word": "ariaof",
    "seed": -1,                              // -1 or omitted => random
    "character_lora": { "url": "https://huggingface.co/.../lora.safetensors" },
    "character_lora_strength": 0.66,
    "video":   { "fps": 30, "clip_length_seconds": 5, "skip_seconds": 0 },
    "resize":  { "scale_to_length": 720 },   // scail: { "megapixels": 0.9 }
    "sampler": { "steps": 4, "cfg": 1.0, "shift": 7.0, "scheduler": "dpm++/beta" },
    "rife":    { "enabled": true, "multiplier": 2 },
    "raw_overrides": { "63": { "colormatch": "hm" } }
} }
```

Response:
```jsonc
{ "videos": [ { "label": "interpolated",
                "url": "https://storage.realstagram.ai/wan-api/<job>/interpolated_0.mp4" } ],
  "seed": 42, "background": "video", "loras": [...], "prompt_id": "..." }
```

**One video by default**: the RIFE-interpolated 60 fps one with the MoreJPEG realism pass
applied. Opt in to more with `output.save_raw` or `debug_outputs`.

Errors come back as `{"error": "..."}` — including precise validation failures like
`KSampler.denoise: 1.5 is above the maximum 1.0`.

### 5.2 Krea faceswap

Goes to the Krea handler, which now accepts **two shapes**. The original is unchanged:

```jsonc
{ "input": { "workflow": { ...full API graph... },   // original contract, untouched
             "custom_lora_url": "https://...",
             "r2_prefix": "generations/<user_id>" } }
```

New parameter shape:
```jsonc
{ "input": {
    "faceswap": {
      "image": "https://.../target.png",
      "character_lora": "https://huggingface.co/diobrando0/lillyof_krea2_lora/resolve/main/checkpoints/lillyof_krea2_step_03250.safetensors",
      "trigger_word": "lillyof",
      "sampler": { "denoise": 0.51 },        // swap strength — the main dial
      "mask":    { "expand": 50, "blur_radius": 32 }
    },
    "r2_prefix": "generations/<user_id>"
} }
```

### 5.3 Parameter surface

| package | named params | reference |
|---|---|---|
| `wan_api` | **141** | `wan_api/PARAMETERS.md` |
| `scail_api` | **87** | `scail_api/PARAMETERS.md` |
| `krea_faceswap` | **36** | `krea_faceswap/PARAMETERS.md` |

Every parameter is optional — omit it and the workflow's tuned value stands. Anything without
a named parameter is reachable via `raw_overrides: {"<node_id>": {"<input>": value}}`, still
validated, applied last.

Those `PARAMETERS.md` files are **generated** from `node_schema.json`, which is dumped from
the real installed nodes. They are the correct source for TypeScript types — the enums and
ranges in them are literally what ComfyUI accepts.

---

## 6. KNOWN GAPS — must be fixed for production

### 6.1 🔴 Per-user output paths (wan/scail)

`wan_api/handler.py:105` and `scail_api/handler.py:88`:
```python
prefix = os.environ.get("R2_PREFIX", "wan-api")     # per-ENDPOINT
```
Every job on an endpoint writes under the same prefix. **Wrong for multi-tenant.** Krea does
it correctly (`docker/handler.py:217`):
```python
prefix = inp.get("r2_prefix") or f"test-bench/{int(time.time())}"
```
Fix is one line per handler. Krea and krea-faceswap are already correct; only wan/scail need it.

### 6.2 🟡 R2 env var naming

Krea endpoints use `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, … ; wan/scail as-built read
`CLOUDFLARE_R2_*`. `api_shared/media.py::r2_env` now accepts **both** (prefers the
`CLOUDFLARE_`-prefixed one, defaults the bucket to `realstagram`) — but that change is **not in
the pushed images**. Until a rebuild, wan/scail endpoints must use `CLOUDFLARE_R2_*`.

### 6.3 🔴 No build-time node-registration gate

This is what let §1.1 ship. Every image must assert that each `class_type` in its
`base_workflow.json` is present in `nodes.NODE_CLASS_MAPPINGS` before it is pushed —
`deploy/check_nodes.py` already implements the check against a running server; the build needs
the offline equivalent. Applies to all three images.

### 6.4 🟡 No auth, no rate limiting, no quota

The handlers accept any job. `raw_overrides` can reach any input on any node, and the Krea
`workflow` path accepts an arbitrary graph. Fine behind your own backend; **do not expose
these endpoints to clients directly.**

### 6.5 🟡 Cold start economics

~54 GB image pull plus 1–3 min model load. First call is 10–20 minutes. Needs FlashBoot,
generous idle timeout, and probably a warm worker for interactive use. Models are baked into
the image; a RunPod **network volume** is the alternative — smaller image, slower first job.

### 6.6 🟡 No cost/duration guardrails

`video.clip_length_seconds` and `resize` are uncapped within node limits. A caller can ask for
a 60 s clip at high resolution and burn a lot of GPU time. Clamp in your backend.

### 6.7 🟢 Faceswap output node

The exported graph ended in `PreviewImage`, which writes `type: "temp"` — and the handler
collects only `type == "output"`, so jobs would "succeed" with zero images. `base_workflow.json`
converts it to `SaveImage`. **If anyone re-exports that graph from the UI, redo the conversion.**

---

## 7. Architecture decisions worth preserving

Reasons, so you can overrule them deliberately rather than by accident.

1. **One base graph per pipeline, patched — never generated.** The graphs are hand-tuned in
   ComfyUI and exported. The builder only mutates known node ids. Generating graphs from
   scratch was explicitly rejected.

2. **Validation from dumped node schemas, not from memory.** `dump_object_info.py` runs on a
   box with the real node set and dumps every `INPUT_TYPES`; `gen_node_schema.py` slices it per
   graph. That is why a bad enum fails in milliseconds instead of 20 minutes into a run.

   This matters more than it sounds: **the two pipelines' samplers share no enums.**
   SCAIL's `WanSCAILInfinity` has 44 `sampler_name` values and 9 schedulers
   (`simple`/`karras`/`beta`); Wan's `WanVideoSampler` has **no `sampler_name` at all** and 21
   different schedulers (`dpm++/beta`, `unipc/beta`). `karras` is valid for one and invalid for
   the other.

3. **Filesystem-derived combos are not validated against the frozen dump.** Model and LoRA
   filenames are a directory listing that differs per box — and a LoRA downloaded seconds ago
   must be accepted. Marked `dynamic`, type-checked only.

4. **cu128, not cu130.** A cu128 wheel runs on driver 570 *and* 580 and still includes `sm_120`
   for Blackwell. cu130 needs ≥580 and hard-fails on the 570 workers RunPod hands out. Both
   pods we were given differed (580.126 vs 570.195).

5. **fp8 over bf16.** Wan bf16 is 34.5 GB and only fit via block swapping; `fp8_scaled_e4m3fn`
   is 17.3 GB. Halves image size *and* VRAM. `WanVideoModelLoader` keeps
   `quantization: "disabled"` — it detects the `scaled_fp8` key and sets `fp8_e4m3fn_scaled`
   itself, and hard-errors if you set a mismatching value by hand.

6. **Per-stage Docker layers.** `setup.sh` takes a `STAGE` and the Dockerfile calls it 7 times,
   so no layer exceeds ~17 GB. A single 73.8 GB layer restarted from zero on every dropped
   connection and could never finish a push. This is why the images exist.

7. **Test the image, not a reconstruction of it.** vast.ai boots instances *from* a Docker
   image, so the GPU test runs the exact layers RunPod pulls. `deploy/Dockerfile.vasttest` adds
   only `sshd`, keeping production clean.

---

## 8. Deploying to RunPod

```bash
# On a plain Ubuntu Docker host — NO GPU needed. Not inside a RunPod pod or vast container
# (docker-in-docker). A vast.ai KVM *VM* works; their normal instances are containers.
export HF_TOKEN=... REGISTRY=docker.io/diobrando0
bash deploy/build_and_push.sh wan_api scail_api
bash deploy/build_faceswap.sh
```

**Code-only changes must not use that script** — it rebuilds from scratch and re-downloads
~57 GB. Layer onto the pushed image instead, as `Dockerfile.faceswap` does with `krea-raw`:

```dockerfile
ARG BASE=docker.io/diobrando0/wan-api:latest
FROM ${BASE}
COPY api_shared /workspace/api_shared
COPY wan_api    /workspace/wan_api
```

Endpoint settings, env vars and the OOM knobs: `deploy/RUNPOD_DEPLOY.md`.
Client for firing jobs: `python3 deploy/call_endpoint.py <ENDPOINT_ID> wan_api/smoke_input.json`.

### Regenerating after a workflow change

Re-export the API JSON, copy it over `base_workflow.json`, then **only if the node set
changed** refresh the schema from a box with those nodes installed:

```bash
ssh BOX '/venv/main/bin/python /workspace/dump_object_info.py'
scp BOX:/workspace/object_info_full.json api_shared/
python3 api_shared/gen_node_schema.py wan_api/base_workflow.json wan_api/node_schema.json
python3 -m api_shared.list_params wan_api -o wan_api/PARAMETERS.md   # exits non-zero on drift
python3 -m wan_api.test_local --dry wan_api/smoke_input.json
```

If node ids moved, the `N_*` constants at the top of each `builder.py` are the only place to
update.

---

## 9. Gotchas catalogue

1. **`merge_loras` must be false on Wan.** `WanVideoSetLoRAs` is downstream and raises
   *"Set LoRA node does not use low_mem_load and can't merge LoRAs"*. The builder forces it.
   This also rules out `_fast` fp8 variants, which reject unmerged LoRAs.
2. **`VHS_VideoCombine`'s `crf`/`pix_fmt`/`save_metadata` are not in `INPUT_TYPES`** — they are
   format-dependent widgets the frontend adds and the node reads from kwargs. `set_input()`
   falls back to the exported graph as ground truth for these.
3. **Cloudflare 403s the default `Python-urllib` User-Agent** on R2 custom-domain downloads.
   All fetches send a browser UA. (This one cost hours in July.)
4. **R2/CF caches the code tarball** — cache-bust with `?v=$(date +%s)`.
5. **`hf download --local-dir` bypasses the HF cache**, so a BuildKit cache mount on
   `~/.cache/huggingface` does nothing.
6. **`easy framesEditor` (node 214, Wan SAM3 path)** is an interactive canvas node feeding
   SAM3's `frame_index` and click coords. Empty in the export, so it should fall back to the
   text prompt headless — but it is the one node designed around a human clicking. First
   suspect if `background="video"` misbehaves.
7. **`comfyui_nvidia_rtx_nodes` is deliberately not installed.** It caused
   `CUDNN_STATUS_SUBLIBRARY_VERSION_MISMATCH` in `PoseAndFaceDetection` — it ships a bare
   `libcudnn.so.9` with no sublibraries and drags the system 9.14 ops lib ahead of torch's 9.19.
8. **`rife49.pth`**: the node's own first-choice mirror 404s; Fannovel16 serves it. The download
   is validated with `torch.load`, because a 404 HTML body would otherwise look like success.
9. **`ultralytics` (faceswap) pins its own torch.** The build re-checks `sm_120` afterwards and
   reinstalls the pinned 2.11.0+cu128 wheel if it got clobbered.

---

## 10. Suggested first moves

1. **Fix §1.1** — wan-api is broken as pushed. Patch layer to unblock, `setup.sh` fix so it
   cannot recur, and a build-time node-registration gate (§6.3) on all three images.
2. **Smoke SCAIL and krea-faceswap** — both untested, same failure class is possible.
   `deploy/call_endpoint.py <ID> scail_api/smoke_input.json`.
3. **Fix §6.1** (per-user paths) — one line each, ship via §3.4.
4. **Decide the image-vs-network-volume tradeoff** (§6.6) against real cold-start numbers.
5. **Generate TypeScript types** from the three `PARAMETERS.md` / `--json` outputs, so the site
   and the workers cannot drift.
6. **Decide where clamping lives** (§6.6). The handlers validate *legality*, not *cost*.

### Reference material

| file | what |
|---|---|
| `wan_final_27jul/README_API_BUILD.md` | deepest technical notes: node maps, verification, gotchas |
| `API.md` | architecture overview of the two video packages |
| `deploy/RUNPOD_DEPLOY.md` | endpoint settings, env vars, OOM knobs, known gaps |
| `deploy/VAST_TEST.md` | how to GPU-test the exact image before deploying |
| `docker/FACESWAP.md` | the faceswap delta and how it layers onto Krea |
| `*/PARAMETERS.md` | generated parameter references |
