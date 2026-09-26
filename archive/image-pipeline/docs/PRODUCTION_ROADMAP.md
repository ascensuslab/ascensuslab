# Realstagram — Production Roadmap & Config

The forward plan: take the proven Krea2 → RunPod → R2 pipeline and build the product around it
(functional local loop → fresh website + backend → payments → zero-polling webhooks).

> ⚠️ **The old `REALSTAGRAM-AI/main` repo is DEAD** — do not reuse its code. It's **reference-only**
> for two things: the async *concept* (webhooks → Supabase → Realtime) and the R2 path mapping, both
> in its `WEBHOOK_ARCHITECTURE.md`. **Everything else is rebuilt from scratch**: new website, new
> backend, **new Supabase project**, and payments (Stripe and/or crypto). The *only* real asset today
> is the working local bench + the proven RunPod/R2 pipeline.

This doc is the handoff config for the next build session.

Last updated: 2026-07-06.

---

## 1. Where we are (proven, working)

- **krea-bench** (this repo): local Next.js bench, builds Krea2 ComfyUI workflows, **15/15 matrix
  validated** on a 5090 (turbo × {t2i,i2i,grid} × {basic,clown,dual}, raw × {t2i,i2i}).
- **Two RunPod serverless endpoints live**, built from DockerHub images (see `docker/`):
  - `krea-raw`  → endpoint `z7bhioeqqkeb37`  ← `docker.io/diobrando0/krea-raw:latest`  (t2i / i2i)
  - `krea-turbo`→ endpoint `e5l1qa4wt9ms09`  ← `docker.io/diobrando0/krea-turbo:latest` (t2i / i2i / grid)
- **Handler** (`docker/handler.py`): runs the caller's workflow JSON → uploads outputs to R2 →
  returns `{status, images:[urls], count, seconds}`. **Raw validated end-to-end**: image landed at
  `https://storage.realstagram.ai/test-bench/.../output_0.png` and serves publicly (HTTP 200).

## 2. Config reference

| Thing | Value |
|---|---|
| RunPod submit | `POST https://api.runpod.ai/v2/{endpoint}/run`  (Bearer `RUNPOD_API_KEY`) |
| RunPod poll | `GET https://api.runpod.ai/v2/{endpoint}/status/{jobId}` |
| raw endpoint | `z7bhioeqqkeb37` |
| turbo endpoint | `e5l1qa4wt9ms09` |
| R2 S3 endpoint | `https://d4e447a513314476f202adac33c5bd47.r2.cloudflarestorage.com` |
| R2 bucket | `realstagram` |
| R2 public domain | `https://storage.realstagram.ai` |

**Endpoint env vars** (set on each RunPod endpoint): `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`
(via RunPod Secrets), `R2_ENDPOINT`, `R2_PUBLIC_URL`, `R2_BUCKET`.
**Secrets** (API key, R2 keys) live in `comfyui-test-bench/.env.test.bench` — **gitignored, never commit.**

## 3. R2 path mapping (the "special mapping" tied to users)

The handler uploads to whatever `r2_prefix` the caller passes (input field), defaulting to the bench path:

| Context | `r2_prefix` | Comes from |
|---|---|---|
| Bench (now, no accounts) | `test-bench/{timestamp}` | handler default |
| **Production (per user)** | `generations/{retention_tier}/{user_id}/{generation_id}` | Supabase: tier=plan, user_id=auth, generation_id=`generations` row id |

Other production R2 paths (from the webhook doc, for later phases):
```
generations/{48h|7d|30d}/{user_id}/{generation_id}/output.png   ← user generations
lora-datasets/{user_id}/{character_id}/...                      ← character dataset + captions
loras/{user_id}/{lora_name}.safetensors                        ← trained/merged LoRAs
```
→ **No handler change needed for the mapping** — the app sets `r2_prefix` per generation.

## 4. North star: zero polling (webhooks + Supabase Realtime)

```
Next.js → (deduct credits) → create `generations` row → submit to RunPod /run
          with { input:{ workflow, r2_prefix }, webhook:"https://app/api/webhooks/runpod?token=SECRET" }
  → handler uploads to R2, returns URLs → RunPod fires the webhook with that output
  → /api/webhooks/runpod verifies token → matches job_id → updates `generations` row (status, image_url)
  → Supabase Realtime → frontend shows the image.  No client polling.
```
Supabase tables (from webhook doc): `generations`, `characters`, `dataset_images`. Realtime on
`generations` + `characters`. The handler **already returns the URLs**; RunPod fires the webhook with
them, so **no handler change** is needed for the webhook flow — only an app-side route.

## 5. Phased roadmap

### Phase A — local-first bench on RunPod + R2  (NOW · no accounts · in this repo)
Single-user: you generate from a polished local UI → RunPod → R2.
- [ ] **Transport swap** in `src/lib/comfyui.ts`: `submit → RunPod /run` (endpoint by model),
      `poll → /status`, read R2 URLs from the job output. Encode jobRef as `"{endpoint}:{jobId}"` so
      status knows which endpoint. (Route + client already treat `promptId`/`images` opaquely.)
- [ ] **Static lists in RunPod mode** (no live ComfyUI to query): hardcode the 7 baked-in production
      LoRAs (`krea/NSFW`, `NSFW_alt`, `realism`, `bypass`, `on_off`, `hina_aoki`, `hina_aoki_raw`) +
      sampler/scheduler lists.
- [ ] **Turbo endpoint**: set the same 4 `R2_*` env vars (only raw is wired so far).
- [ ] **Handler cleanup** (one rebuild): bake `R2_ENDPOINT`/`R2_BUCKET`/`R2_PUBLIC_URL` defaults so only
      the 2 secret keys are needed, and **drop the base64 fallback** so it errors loudly on misconfig.
- [ ] **Better page design** (your call — Fable 5).
- Still uses client polling — fine for single-user local. No Supabase yet.

### Phase B — start the FRESH product app (design-first)
A brand-new Next.js app (not the bench, not the dead main repo). **Design happens here** — this is the
first real design work:
- [ ] Product UX/design: landing, generation UI, gallery/history, account pages. Design *first* because
      it drives the data model.
- [ ] Scaffold the app; port the **proven RunPod+R2 transport** from Phase A (that code is the reusable asset).

### Phase C — new Supabase project (auth, records, credits)
- [ ] Fresh Supabase project: auth + `generations` table (+ `characters`, `dataset_images` later) + RLS + Realtime.
- [ ] App creates a `generations` row pre-submit → passes `r2_prefix = generations/{tier}/{user_id}/{generation_id}`.
- [ ] Credits: atomic server-side deduction before submit.

### Phase D — payments
- [ ] Stripe and/or crypto → credits/plan. Payment webhook → users table.

### Phase E — webhooks, zero polling
- [ ] `/api/webhooks/runpod?token=SECRET`: verify token → match `job_id` → update `generations` row → Realtime.
- [ ] Submit jobs with `"webhook": <that URL>`; drop client polling. Env: `RUNPOD_WEBHOOK_TOKEN`.

## 6. Recommendation & where design fits

- **Now:** finish **Phase A on this bench** — reroute to RunPod + display images. Keep it *functional, not
  pretty* (it's throwaway). This proves the whole loop from a UI and produces reusable transport code.
- **Then design** — as the **first step of the fresh product app (Phase B)**, not on the bench and not
  before the pipeline is proven. Design drives the Supabase schema, so it precedes the backend.
- Build order for the real app: **design → app scaffold + RunPod transport → Supabase → payments → webhooks.**

Don't reuse the dead main repo's code. Reuse only: these RunPod endpoints, the `docker/` handler, the R2
mapping, and the transport code from Phase A.

Security carry-overs (from webhook doc): sanitize `user_id`/`generation_id`/lora names (path traversal),
atomic credit deduction, RunPod webhook token in URL, never bake secrets into images.
