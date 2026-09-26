# Fable — read this before touching the app

Everything you need to fix the current issues and take the app forward. Pair this with `CLAUDE.md`
(project overview), `docs/PRODUCTION_ROADMAP.md` (the plan), and `reference/` (proven code + the
ground-truth option lists).

---

## 1. Current state

The functional loop works: the app builds a Krea2 ComfyUI workflow → submits to a RunPod serverless
endpoint → the worker generates → uploads to Cloudflare R2 → returns a `storage.realstagram.ai` URL,
which the UI displays. Validated on **both** endpoints (raw + turbo), images serve publicly (HTTP 200).

**But** your first build was a stripped "plain generate UI," and three things are off (all fixable, all
data/wiring — not fundamentals). See §3.

## 2. Design direction (important)

**The krea-bench UI is the functional gold standard — port it, don't rebuild a minimal form.** The bench
already has, and works: mode tabs (t2i / i2i / grid), the Basic / ClownsharK / ×2 sampler toggle with
dual-sampler settings, the sigma chart, the LoRA chain, turbo/raw switching. Bring **all** of that over.
Then **restyle it** — strip the generic "AI/Claude-generated" look (default fonts, purple gradients,
boilerplate spacing) and give it a real, intentional design. **Functionality stays; the look changes.**

The proven bench source is in `reference/`:
- `bench-generate-route.ts` — the workflow-building route (patching logic is validated; reuse it).
- `bench-comfyui.ts` — the old transport (you already swapped this to RunPod; keep that).
- `bench-customLora.ts`, `workflows/*.json`, `sigmas.json`.

## 3. The three issues + exact fixes

**Fix material is in `reference/comfy-options-GROUNDTRUTH.md` — the exact valid option lists pulled from
live ComfyUI. Use those, don't guess.**

### (a) ClownsharK sampler "doesn't work" — WRONG SAMPLER-NAME FORMAT  ← most likely
The `ClownsharKSampler_Beta` node's `sampler_name` uses a **`category/name`** format:
`"exponential/res_2s"` is valid; bare **`"res_2s"` is REJECTED** by ComfyUI (invalid combo value → the
whole workflow 400s). If your `options.ts` dropped the `exponential/` / `multistep/` prefix, that's the bug.
- Full valid list (119 entries) + the common subset: in the groundtruth file.
- Matrix-validated defaults: **stage-1 `exponential/res_2s`**, **stage-2 `exponential/res_3s`**, scheduler `beta57`.

### (b) "Not all sampler/scheduler options show" — you truncated the lists
Real sizes: **KSampler = 60+ samplers**, **ClownsharK = 119 samplers**, both share **11 schedulers**,
ClownsharK `sampler_mode = unsample|standard|resample`. Full lists in the groundtruth file → put them in `options.ts`.

### (c) Dual (×2) "doesn't work" — VERIFY THE STAGE-2 WIRING SURVIVED YOUR PORT
This is the only place the *logic* (not just data) can be wrong. Dual = **two** ClownsharK nodes, ONE
total `steps` split between them:
- **stage 1** (at the sampler node id): `steps_to_run = split`, `sampler_mode="standard"`, carries `model`/`positive`/`negative`.
- **stage 2** (at node id `${ksampler}90`): `steps_to_run = -1`, `sampler_mode="resample"`, `denoise=1`,
  `latent_image=[stage1,0]`, and **NO model/positive/negative** (resample reuses the run state).
- Then **rewire `VAEDecode.samples` → `[stage2, 0]`**.
- Both nodes always: `eta=0.5`, `bongmath=true`, plus `cfg`/`seed`/`sampler_name`/`scheduler`.
Compare your `generate/route.ts` dual branch against `reference/bench-generate-route.ts` line-for-line.

### (d) LoRAs are FINE
Your guesses were right — the 7 baked LoRAs really are `krea/NSFW.safetensors`, `krea/NSFW_alt`,
`krea/bypass`, `krea/hina_aoki`, `krea/hina_aoki_raw`, `krea/on_off`, `krea/realism`. Not a bug.

## 4. How the workflows are built (so you understand it, not just copy it)

**→ Full visual walkthrough of EVERY variation (t2i/i2i/grid, turbo/raw, basic/clown/dual, LoRA chain) with
node graphs: `WORKFLOWS_EXPLAINED.md`. Read that — it's the clearest explanation of what we built.**

The route does NOT just fill a template — for the sampler it **rewrites nodes** based on `samplerBackend`:
- **basic** → patch the existing `KSampler` node's inputs.
- **clown** → *replace* the sampler node with one `ClownsharKSampler_Beta` (`steps_to_run:-1`, `sampler_mode:"standard"`, `bongmath:true`, + model/pos/neg).
- **dual** → the two-node chain in §3(c).
Per-mode anchor node IDs (t2i: ksampler=6, decode=11; i2i/grid: ksampler=2, decode=3), LoRA chain
(base → user LoRAs at ids 100+ → sampler.model; raw prepends the turbo LoRA at node 80), and
custom-LoRA-by-URL are all in `bench-generate-route.ts` + explained in `docs/PIPELINE.md §7`.
R2 path: submit with `input.r2_prefix` — dev uses `dev/{ts}-{seed}`; production will use
`generations/{tier}/{user_id}/{generation_id}` once Supabase exists.

## 5. The RTX 6000 box — LIVE, use it (Daniel keeps it open until this is sorted)

Same ComfyUI + nodes + renamed production LoRAs as the deployed images → its `object_info` is the ground
truth, and it has a GPU so you can **test-generate directly on it** (fast, no RunPod cold start).

```bash
# SSH (ComfyUI is on 8188 — NOT 8080; 8080 is Jupyter)
ssh -p 29823 root@140.150.159.1 -L 8188:localhost:8188 -i ~/.ssh/vastai_key
```
- **Enumerate ANY node's exact options** (this is how the groundtruth file was made):
  `curl -s localhost:8188/object_info/ClownsharKSampler_Beta` (run on the box, or via the tunnel from your Mac at `http://localhost:8188`).
- **Test a workflow end-to-end fast**: `POST localhost:8188/prompt` with `{prompt: <workflow JSON>}`, poll
  `GET /history/{id}`, fetch `/view?...`. Use this to reproduce/confirm the ClownsharK + dual fixes before
  round-tripping through RunPod. (Same pattern as `reference/runpod_test*.py`, just pointed at the box.)
- This box is temporary. Once the option lists + dual are fixed and baked into `options.ts`, the app runs
  purely on RunPod + R2 and the box can close.

## 6. RunPod + config (already wired, for reference)

- Endpoints: raw `z7bhioeqqkeb37`, turbo `e5l1qa4wt9ms09`. Submit `POST api.runpod.ai/v2/{id}/run`
  (`{input:{workflow, r2_prefix?, custom_lora_url?}}`, Bearer `RUNPOD_API_KEY`), poll `/status/{jobId}`.
- Status maps: `IN_QUEUE→queued`, `IN_PROGRESS→generating`, `COMPLETED→done` (read `output.images`),
  `FAILED→error`. Note: handler errors arrive as `output.error` with job status `COMPLETED` — handle that.
- Both endpoints R2-wired → both return `storage.realstagram.ai/...` URLs.
- Secrets: `.env.local` (gitignored — RunPod key, R2 creds already filled in).

## 7. Suggested order of attack

1. Fix `options.ts` from `comfy-options-GROUNDTRUTH.md` (full lists, correct ClownsharK `category/name` format).
2. Diff your dual branch vs `bench-generate-route.ts`; fix the stage-2 wiring if it drifted.
3. Reproduce a clown + a dual generation **on the box** (`/prompt`) to confirm, then via RunPod.
4. Port the rest of the bench UI (mode tabs, sampler toggle, sigma chart, LoRA chain) and **restyle** it.
5. Then Phase B: design → new Supabase → payments → webhooks (see `docs/PRODUCTION_ROADMAP.md`).

**Do not** re-touch the workflow-building correctness beyond §3 — it's validated (15/15 matrix). Never
commit `.env*` or bake secrets into images.
