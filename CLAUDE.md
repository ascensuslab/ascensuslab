# Realstagram — Fresh Product Build

You (Fable 5) are building the **Realstagram** product from scratch: an AI image-generation web app
powered by a **Krea2 → RunPod serverless → Cloudflare R2** pipeline that is **already built and proven**.
This directory is a clean workspace. The website, backend, Supabase, and payments are all **new work**.

## Read these first
- **ZERO CONTEXT? → `REPORT.md`** — the full map of what's built, live, and in-flight, with pointers into
  every phase doc. Read it first after a compaction.
- **CURRENT TASK → the Wan 3.0 / OpenRouter release shipped 2026-09-24** (every LLM call on OpenRouter →
  Gemini 3.8 Flash; the SKY video generator removed; the Studio Video tab is Wan 3.0 character
  replacement on Atlas Cloud, on each user's own key). No active build task — `REPORT.md` is the map,
  `docs/WAN30_PORT.md` the Wan 3.0 contract. (Historical pointer was `PHASE_I_HISTORY_REUSE.md`.)
- **Older pointer for reference: `PHASE_I_HISTORY_REUSE.md`** — Phase H (describe tab UX) is done. Now: split
  Generations vs Describes in the History tab, and make every generation reproducible via a **"Reuse"**
  action that loads a past generation's exact inputs back into the studio (same seed → same image). Plus a
  small `params` JSON addition so i2i/grid source images are persisted for reuse — no DB migration. (Prior
  PHASE_* docs remain as reference.)
0. `FABLE_READ_THIS.md` — Phase A context, the (now-fixed) bugs, design direction, and live box access.
1. `WORKFLOWS_EXPLAINED.md` — **visual walkthrough of how every workflow is built (t2i/i2i/grid,
   turbo/raw, basic/clown/dual, LoRA chain). Read to understand the pipeline you're wiring.**
2. `docs/PRODUCTION_ROADMAP.md` — the plan, phases, and full config reference.
2. `docs/PIPELINE.md` — the Krea2 pipeline (models, nodes, workflow templates, node-ID maps).
3. `docs/WEBHOOK_ARCHITECTURE.md` — **reference-only** for the async concept (webhooks → Supabase →
   Realtime) and the R2 path mapping. It's from a dead repo; take the *ideas*, not the code.

## What already works — DO NOT rebuild (reuse it)
- **Two live RunPod serverless endpoints**, validated end-to-end (a real generation landed on R2 and
  served publicly at `storage.realstagram.ai`):
  - **raw** → `z7bhioeqqkeb37` (Docker `diobrando0/krea-raw`) — t2i / i2i
  - **turbo** → `e5l1qa4wt9ms09` (Docker `diobrando0/krea-turbo`) — t2i / i2i / grid
- **The RunPod handler** (`reference/handler.py`): takes a ComfyUI workflow JSON → runs it → uploads to
  R2 → returns `{status, images:[urls], count, seconds}`. Reuse as-is (it's baked into the images).
- **Proven bench code to PORT into the new app:**
  - `reference/bench-generate-route.ts` — builds correct Krea2 workflow JSON (models × modes × sampler
    backends). This patching logic is proven (15/15 matrix). Port it; don't reinvent it.
  - `reference/bench-comfyui.ts` — the current transport (talks to local ComfyUI). **Swap this** to
    submit to RunPod + read R2 URLs (see roadmap Phase A).
  - `reference/bench-customLora.ts` — custom-LoRA-from-HF-URL logic.
  - `reference/workflows/*.json` — the 5 Krea2 workflow templates the route patches.
  - `reference/sigmas.json` — precomputed sigma table (optional UI feature).
- **Submit + poll reference:** `reference/runpod_test.py` / `runpod_test_raw.py` — copy this exact
  RunPod `/run` + `/status` request/poll shape.

## What is DEAD — do not touch
- The old `/Users/danielbartolic/Projects/REALSTAGRAM-AI/main` repo is abandoned. Only its
  `WEBHOOK_ARCHITECTURE.md` (copied into `docs/`) is useful, and only conceptually.
- The bench at `/Users/danielbartolic/Projects/krea-bench` is a throwaway validation tool. Copy code
  *out* of it (already done, in `reference/`), but don't develop it further.

## The RunPod contract (how the app talks to the pipeline)
- Submit: `POST https://api.runpod.ai/v2/{endpoint}/run`, header `Authorization: Bearer $RUNPOD_API_KEY`,
  body `{ "input": { "workflow": <ComfyUI JSON>, "r2_prefix"?: "...", "custom_lora_url"?: "..." } }` → `{ id }`.
- Poll: `GET https://api.runpod.ai/v2/{endpoint}/status/{jobId}` → `{ status: IN_QUEUE|IN_PROGRESS|COMPLETED|FAILED, output }`.
  On `COMPLETED`, `output.images` are R2 URLs (or `data:` base64 if that endpoint lacks R2 env vars).
- Pick endpoint by model (raw vs turbo). Later, submit with `"webhook": <url>` for zero-polling (Phase E).
- **R2 path mapping:** the handler uploads to `r2_prefix`. Bench uses `test-bench/{ts}`; **production uses
  `generations/{retention_tier}/{user_id}/{generation_id}`** — the app sets that once Supabase gives you
  `user_id` + `generation_id`. No handler change needed.

## Compute pools (Phase Y) — which RunPod ACCOUNT pays
- A **pool = one RunPod account**, named by env-var suffix: pool `agency` reads
  `RUNPOD_API_KEY_AGENCY` / `RUNPOD_RAW_ENDPOINT_AGENCY`. No suffix =
  the owner's own account. Secrets stay in env; `profiles.compute_pool` holds only the pool NAME
  (NULL = default). Assignment is a service-role/dashboard update — there is deliberately no user
  UPDATE policy, since writing it chooses who pays.
- **A named pool never falls back to the default.** Missing/garbage config throws `PoolConfigError`
  *before* credits are deducted (`assertPoolReady` at the top of `persistAndSubmit`) and *skips* the
  row in reconcile — so a misconfig can neither bill the wrong account nor fail+refund a job that is
  still running on the other one.
- **Each job remembers its account**: the pool is stamped into `generations.params.pool` at INSERT and
  every poller resolves the key from the row, so reassigning a user mid-flight is safe. Absent = default.
- `RUNPOD_WEBHOOK_TOKEN` is **our own** inbound secret, not a RunPod credential — global, never suffixed.
- Ops: a pool's endpoints must carry the **same worker-side R2 env** (bucket + creds). Different bucket ⇒
  outputs never reach `storage.realstagram.ai` **and** reconcile's artifact rescue false-fails real jobs.
  Deploy order: env vars in Vercel → deploy → only then assign anyone's `compute_pool`.

## Build order (recommended; confirm with Daniel)
The RunPod+R2 loop is **already proven**, so you're integrating known-good pieces, not discovering.
1. **Functional loop first** — scaffold a fresh Next.js app, port the workflow-building
   (`bench-generate-route.ts`) + a RunPod transport (swap of `bench-comfyui.ts`), generate an image, and
   **display the R2 URL**. Ugly is fine; this proves the app ↔ pipeline wiring. (Both endpoints are
   R2-wired, so both return `storage.realstagram.ai` URLs.)
2. **Design** — the real website + generation UX + gallery/history. Design drives the data model, so do
   it before the backend. (Daniel's instinct: functional loop, *then* design — either order is fine, but
   design must precede Supabase.)
3. **New Supabase project** — auth + `generations` table (+ `characters`, `dataset_images` later) + RLS +
   Realtime. App creates a `generations` row pre-submit and sets the `r2_prefix` from it.
4. **Payments** — Stripe and/or crypto → credits/plan.
5. **Webhooks, zero polling** — `/api/webhooks/runpod?token=SECRET` updates Supabase → Realtime pushes to UI.

## Config & secrets
- `.env.local` in this dir has the real **RunPod API key**, endpoint IDs, and **R2 credentials** (already
  filled in). It's **gitignored** — never commit it, never bake it into a Docker image.
- Credentials also live in `comfyui-test-bench/.env.test.bench` (source of truth).

## Hard rules
- Never commit `.env*` or bake secrets into images.
- Don't touch the workflow-building logic's *correctness* when porting — it's validated.
- Sanitize `user_id` / `generation_id` / lora names (path traversal) once Supabase is in.
- Keep the RunPod handler webhook-agnostic — it just returns URLs; RunPod fires the webhook with them.
