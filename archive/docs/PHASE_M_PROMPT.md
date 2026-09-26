# Prompt for Fable — fix and productionize the video APIs

Paste everything below.

---

I need you to take over the SCAIL-2 / Wan 2.2 Animate / Krea2-faceswap serverless work and get
it production-ready. You know how realstagram.ai works; you do not know this work.

**Read `PHASE_M_VIDEO_APIS.md` in this repo first.** It is the full handoff: what exists, where
every file is, how the Docker images are built, the API contracts, and a list of things that
are knowingly wrong. Start at §1.1 — the Wan image is broken as pushed.

The code lives in a **separate repo**: `/Users/danielbartolic/Projects/comfyui-test-bench/`.
Nothing was added to this one except the two `PHASE_M_*` docs.

## Build host

```
ssh -p 45884 root@74.14.63.213 -L 8080:localhost:8080
```

A KVM VM with real Docker (28.1.1), ~185 GB free, HF at ~57 MB/s down, ~21 MB/s up. `~/comfy_api`
already has the code. Refresh it before building — always cache-bust, Cloudflare caches it:

```bash
cd ~/comfy_api
rm -rf api_shared deploy scail_api wan_api krea_faceswap docker API.md
curl -sL "https://storage.realstagram.ai/comfyui-test/api-test/comfy_api.tar.gz?v=$(date +%s)" | tar xz
```

Do **not** build inside a RunPod pod or a normal vast.ai instance — those are containers, so
it is docker-in-docker. This VM is fine.

Credentials: `RUNPOD_API_KEY` and the R2 vars are in this repo's `.env.local`. `HF_TOKEN` is in
`comfyui-test-bench/HF_TOKEN`. Registry is `docker.io/diobrando0` (already logged in on the VM).

## What I need, in order

### 1. Fix the broken Wan image (§1.1)

Endpoint `614pptzqi6wc1v` fails in 26 s with `OnnxDetectionModelLoader` not found —
`ComfyUI-WanAnimatePreprocess` registered zero nodes. Suspected cause is its
`onnx`/`onnxruntime-gpu`/`opencv-python` deps failing to install, swallowed by a `|| true` in
`setup.sh`. **That is inference, not confirmed** — confirm it from the image before fixing
(commands are in §1.1).

Unblock with a patch layer on the pushed image (~500 MB, minutes, no model re-download), then
fix `setup.sh` properly so it cannot recur.

### 2. Add a build-time node-registration gate (§6.3)

This is what let a broken image push. Every image must assert, at build time, that every
`class_type` in its `base_workflow.json` exists in `nodes.NODE_CLASS_MAPPINGS` — and fail the
build if not. `deploy/check_nodes.py` does this against a running server; the build needs the
offline equivalent. Apply to all three images.

### 3. Verify the downloads are actually right

The workflows themselves are known-good — they run in ComfyUI. What is **not** verified is
whether `setup.sh` downloads everything they need, to the right paths, in a clean image.

For each of `wan_api/setup.sh`, `scail_api/setup.sh`, `docker/Dockerfile.faceswap`, check that:

- every model file the graph references by name actually lands at the path the node expects
  (several are renamed on download, and the VAE must sit in a `vae/wan/` **subfolder** because
  the node's value is `wan/wan_2.1_vae.safetensors`);
- every custom node pack the graph's `class_type`s come from is installed **and imports**;
- the HuggingFace repos/paths still resolve — some are renamed community mirrors;
- nothing silently depends on a file that only existed on the old vast box.

Then smoke-test each endpoint for real. Nothing is proven until a job returns an R2 link.

### 4. Make the handlers consistent with Krea

Krea (`docker/handler.py`) is the proven production pattern. The Wan/SCAIL handlers diverge and
should be brought in line:

- **Per-user output paths (§6.1, 🔴).** Krea takes `r2_prefix` per request
  (`docker/handler.py:217`); Wan/SCAIL read `R2_PREFIX` from the endpoint env, so every user
  writes to the same prefix. Broken for multi-tenant. One line each.
- **R2 env var naming (§6.2).** Krea uses `R2_*`; Wan/SCAIL as-pushed read `CLOUDFLARE_R2_*`.
  `api_shared/media.py::r2_env` now accepts both, but that is not in the pushed images.
- **Error/response shape.** Krea returns `{status, images, count, seconds}`; Wan/SCAIL return
  `{videos:[{label,url}], seed, ...}`. Pick one contract and apply it everywhere so the site
  has one integration path.
- **Webhooks.** Krea integrates via `RUNPOD_WEBHOOK_TOKEN`; Wan/SCAIL have no webhook support
  at all and only work with `/run` + polling. Decide whether they need it.

### 5. Verify the Krea faceswap is correct

`docker/Dockerfile.faceswap` layers on the proven `krea-raw`. It has never run. Check:

- Impact-Pack + Impact-Subpack import, and `face_yolov8m.pt` is at
  `models/ultralytics/bbox/face_yolov8m.pt` (the node's value is the `bbox/`-prefixed path);
- `ultralytics` did not replace the pinned torch 2.11.0+cu128 — the Dockerfile checks `sm_120`
  survived, confirm it actually fires;
- the output node is `SaveImage`, not `PreviewImage`. `PreviewImage` writes `type:"temp"` and
  the handler collects only `type:"output"`, so a job would "succeed" with zero images. The
  baked graph fixes this — re-check if the graph is ever re-exported;
- the character LoRA resolves. It is fetched from a public HF URL into `_custom/` at request
  time via the handler's existing `fetch_custom_lora()`, **not** baked;
- the new handler did not break the two live Krea endpoints. It should not have — the
  `workflow` path is untouched and the `krea_faceswap` import is lazy — but verify.

### 6. Decide what production actually needs

Read §6 (known gaps) and §7 (architecture decisions, with rationale so you can overrule them
deliberately). Open questions worth your judgement:

- **Baked models vs RunPod network volume.** Images are 46–54 GB compressed; first call is
  10–20 min. Krea bakes too, so there is precedent — but measure real cold starts.
- **Cost guardrails.** `clip_length_seconds` and resolution are uncapped within node limits. A
  caller can burn a lot of GPU. Decide whether the site or the handler clamps.
- **Auth.** These endpoints accept any job, and `raw_overrides` can reach any input on any node.
  Do not expose them to clients directly.
- **TypeScript types.** `wan_api/PARAMETERS.md`, `scail_api/PARAMETERS.md`,
  `krea_faceswap/PARAMETERS.md` are generated from the real node schemas (141 / 87 / 36
  parameters). Use `python3 -m api_shared.list_params <pkg> --json` as the type source so the
  site and workers cannot drift.

## Two things to know before you touch the build

- **Code-only changes must not rebuild from scratch.** `deploy/build_and_push.sh` re-downloads
  ~57 GB unless the local build cache survived, and disk pressure forces a prune between
  images. Layer onto the already-pushed image instead — see §3.4.
- **The images are split into 7 layers deliberately** (§3.1). A single 73.8 GB layer could never
  finish a push over this uplink. Keep the per-`STAGE` structure.

## Definition of done

1. All three endpoints return a real R2 link from their smoke input.
2. Every image fails its own build if a required node class is missing.
3. Output paths are per-user, matching Krea.
4. One documented request/response contract across the endpoints.
5. `PHASE_M_VIDEO_APIS.md` updated to match reality — especially §1, which currently says the
   Wan image is broken.
