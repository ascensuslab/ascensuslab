# Phase M fixes — video API images repaired, gated, and aligned (2026-07-27)

Follow-up to `PHASE_M_VIDEO_APIS.md` (the handoff). All work in
`/Users/danielbartolic/Projects/comfyui-test-bench/`; images rebuilt/patched on the build
host and pushed. Verified by Fable 5 against the **pushed artifacts**, not reconstructions.

## 1. wan-api — was broken, now fixed and pushed (gate: 57/57)

**Diagnosis, confirmed from the image itself** (pulled `wan-api:latest` back onto the build
host and ran the checks inside it):

- The handoff's inference was close but not exact. `onnxruntime-gpu` did **not** fail to
  install — it installed clean as **onnxruntime 1.28.0, which links CUDA 13**
  (`libcudart.so.13`). The image is CUDA 12.8, so the wheel **cannot import**, and
  WanAnimatePreprocess's bare `from .nodes import ...` then registers zero classes. Nothing
  for `|| true` to swallow — a version pin, not a retry, is the fix.
- Empirically bisected inside the image: **`onnxruntime-gpu==1.26.0` is the last cu12
  build** (imports with CUDA+TensorRT providers); 1.27.0+ are cu13. The known-good vast box
  ran torch cu130, which is exactly why it worked there and nowhere else.

**Fixes shipped:**
- `wan_api/setup.sh` nodes stage: uninstall any onnxruntime, install the **pinned
  `onnxruntime-gpu==1.26.0`** explicitly (no swallow), then prove `import onnx,
  onnxruntime, cv2` — the build fails loudly if the combination ever breaks again.
- Patch layer (`deploy/Dockerfile.patch`) built on the pushed image: pin + updated code +
  gate → **57/57 node classes registered** → pushed as `diobrando0/wan-api:latest`.
- All 15 model files verified present **in the image** at the loader-expected paths
  (checked against each pack's actual folder-registration source: `models/detection`
  for the ONNX pair, `models/sam3`, `text_encoders`, the `vae/wan/` subfolder, both
  renamed LoRAs, `rife49.pth`).

## 2. The build-time node-registration gate (all three images)

`deploy/check_nodes_offline.py` — imports ComfyUI's registry directly (no server, no GPU),
runs `init_extra_nodes()`, and fails unless every `class_type` in the package's
`base_workflow.json` is registered. Two hard-won details baked in:

- `args.cpu = True` via `comfy.cli_args` (ComfyUI only parses argv in main.py; without
  this the import chain initializes CUDA and dies on a GPU-less build host).
- It instantiates `PromptServer` first: many packs (Easy-Use, Custom-Scripts, LG_Tools…)
  touch `PromptServer.instance` at import and would **false-fail** headless. Before this
  fix the gate reported 27 missing classes on wan; the true count was 2.

Wired as a final `RUN` in `wan_api/Dockerfile`, `scail_api/Dockerfile`,
`docker/Dockerfile.faceswap`, **and** `deploy/Dockerfile.patch` — so neither a from-scratch
build nor a code patch can push an image whose graph can't execute.

## 3. scail-api — image contents were fine; code patch pushed

Gate on the pushed image: **28/28 registered** — the handoff's worry ("same failure class
as wan") did not materialize. Patched with the handler/code changes below → pushed.
Its endpoint (`aat34zb4lam86v`, "maximum_copper_monkey") is fully configured — the
template carries the complete `CLOUDFLARE_R2_*` set + `R2_PREFIX` + `SCAIL_TIMEOUT`.
(The endpoints-level GraphQL resolver reports its env as empty; the direct
`podTemplate(id:)` query shows the truth — don't be fooled twice.)

## 4. krea-faceswap — was DOA, rebuilt (gate: 20/20), pushed

The gate caught this one before any job did: in the pushed image, the Impact/ultralytics
requirements had replaced torch with **2.13.0+cu130**, while torchaudio stayed cu128. The
old Dockerfile guard checked `sm_120 in get_arch_list()` — a cu130 wheel has sm_120 too,
so it waved the swap through. Consequences: `import nodes` crashed (ComfyUI could not
boot at all), and cu130 would hard-fail on driver-570 workers regardless.

- `docker/Dockerfile.faceswap` now **unconditionally reinstalls** the proven
  `2.11.0+cu128` trio *after* the pack installs and asserts the exact
  version + CUDA build (the sm_120 check only runs where CUDA exists — `get_arch_list()`
  is empty on a GPU-less build host).
- Second real find: the graph's baked default character LoRA
  (`krea/lillyof/lillyof_krea2_step_03250.safetensors`) **is not in the image** — an
  omitted `character_lora` died at ComfyUI enum validation with a confusing error.
  `docker/handler.py` now requires `character_lora` (or `loras`, or explicit `""`)
  with a clear message.
- Rebuilt from `krea-raw` with the fixed Dockerfile: torch trio correct, builder smoke OK,
  gate **20/20** → pushed.
- **GPU-verified on the 5090 box**: built the graph with the real builder
  (`character_lora: krea/ariaof_raw_2_5000.safetensors`, denoise 0.51), ran it on live
  ComfyUI — success, output from node 448 with `type: "output"` (SaveImage conversion
  holds), and the returned image is a clean swapped face. Impact-Pack/Subpack import,
  `bbox/face_yolov8m.pt` resolves, LoRA chain rewires correctly.

## 5. Handlers aligned with Krea

- **Per-request `r2_prefix`** (was per-endpoint env): both `wan_api/handler.py` and
  `scail_api/handler.py` now use `input.r2_prefix` first, env `R2_PREFIX` as fallback —
  same contract as `docker/handler.py`. Production passes
  `generations/<retention>/<user_id>/<generation_id>`.
- **One response envelope**: wan/scail now return
  `{status: "success", videos, count, seconds, ...}` — Krea's shape, with `videos`
  (label+url objects) as the one intentional difference from `images`.
- **R2 env naming**: `api_shared/media.py::r2_env` (accepts `CLOUDFLARE_R2_*` and `R2_*`)
  is now actually in the pushed images.
- **Webhooks — no handler change needed, by design.** RunPod itself fires the `webhook`
  URL passed at submit with the handler's return payload; the Krea handler never knew
  about webhooks either (the token lives in the app's submit path, `submit-generation.ts`).
  The video handlers inherit that for free. What Phase N *does* need is app-side: the
  webhook route currently expects `output.images` — teach it `output.videos`.

## 6. Endpoint estate (checked live, 2026-07-27)

| endpoint | image | state |
|---|---|---|
| `z7bhioeqqkeb37` krea-raw | **krea-faceswap:latest** (flipped 2026-07-28, disk 80→100 GB) | ✅ the unified endpoint: serves t2i/i2i/grid (workflow path) **and** faceswap (params path). Verified after the flip: ordinary t2i 51 s → R2; faceswap with an HF-URL character LoRA 112 s → R2, clean swap. Rollout gotcha: workers cached on the old image drain gradually — the first faceswap job hit one and failed with the old handler's "missing 'workflow'" message; retry after `initializing` hits 0. |
| 🔴 `e5l1qa4wt9ms09` krea-turbo | — | **DELETED — 404.** The production app still points at it: every turbo/grid studio generation will fail at submit until it's recreated (bulk uses raw and is unaffected). Recreate from `diobrando0/krea-turbo:mask` with the same `R2_*` env as krea-raw, then update `RUNPOD_TURBO_ENDPOINT` in Vercel + `.env.local`. |
| `614pptzqi6wc1v` wananimate | wan-api:latest | ✅ **E2E-verified on the patched image**: `smoke_input.json` (5 s, background=image, seed 42) COMPLETED — 530 s cold start (image pull + model load) + 464 s execution → 9.2 MB RIFE-interpolated mp4 on R2 (`wan-api/7e0b4ade1bb4/interpolated_0.mp4`). The response carried the new `seconds`/envelope fields, proving the worker ran the patched code. FlashBoot **off** — turn it on. |
| `aat34zb4lam86v` "maximum_copper_monkey" | scail-api:latest | ✅ alive, full `CLOUDFLARE_R2_*` env on its template. Rename it while you're there. Untested with a real job — smoke with `deploy/call_endpoint.py aat34zb4lam86v scail_api/smoke_input.json`. |

## 7. Production judgement calls (§6 of the handoff, decided)

1. **Baked models — keep. No network volume.** A volume pins the endpoint to one
   datacenter (shrinking 5090 availability), bills monthly per-GB, and pays the model-read
   cost on *every* worker init; the 54 GB image pulls once per host and is cached. With
   scale-to-zero and bursty usage, baked + FlashBoot + a generous idle timeout wins.
   Revisit only if cold-start telemetry shows frequent cache evictions.
2. **Cost clamps live in the app backend, not the handlers.** Handlers validate *legality*
   (schema), the app owns *cost*. Phase N server route must clamp:
   `video.clip_length_seconds ≤ 10`, `fps ≤ 30`, `resize.scale_to_length ≤ 1024` (wan) /
   `resize.megapixels ≤ 1.0` (scail), `rife.multiplier ≤ 2`, and **never forward
   client-supplied `raw_overrides` or `debug_outputs`** — those are server-side tools.
   Price as a function of (clip seconds × resolution), mirroring the credits model.
3. **Auth: endpoints stay private behind the backend.** RunPod key server-side only; the
   client never sees endpoint IDs; the `workflow`/`raw_overrides` surfaces are reachable
   only from our own API routes (same trust model Krea has run on since Phase A).
4. **TS types: generated, not hand-written.** `python3 -m api_shared.gen_ts_types` emits
   `types/{wan_api,scail_api,krea_faceswap}.ts` from the node schemas (enum unions, ranges
   in doc-comments, request/response envelopes) — strict-tsc clean. Regenerate whenever a
   schema changes; `list_params` already exits non-zero on builder/index drift, so CI can
   chain the two.

## 8. Files touched in comfyui-test-bench

```
new:  deploy/check_nodes_offline.py    the gate (headless registry check, --cpu + PromptServer)
new:  deploy/Dockerfile.patch          code-only patch layer w/ gate (how §1/§3 shipped)
new:  api_shared/gen_ts_types.py       TS type generator
new:  types/{wan_api,scail_api,krea_faceswap}.ts
mod:  wan_api/setup.sh                 onnxruntime-gpu==1.26.0 pin + import proof
mod:  wan_api/Dockerfile               gate RUN
mod:  scail_api/Dockerfile             gate RUN
mod:  docker/Dockerfile.faceswap       unconditional torch trio reinstall + exact assert + gate
mod:  wan_api/handler.py               per-request r2_prefix + Krea envelope
mod:  scail_api/handler.py             per-request r2_prefix + Krea envelope
mod:  docker/handler.py                faceswap.character_lora now required (baked default absent)
```

Images pushed: `diobrando0/wan-api:latest` (57/57), `diobrando0/scail-api:latest` (28/28),
`diobrando0/krea-faceswap:latest` (20/20). The `-vasttest` wrappers were **not** re-pushed —
rebuild them from the new bases before the next vast GPU test.
