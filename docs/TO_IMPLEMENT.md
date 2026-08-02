# To Implement — parked features (designs ready, build on Daniel's go)

## 1. WAN character LoRAs in sky videos (parked 2026-08-02)

Per-character WAN LoRAs from HF URLs applied to video generations.
Placement verified against the baked graph; full plan below.

**Graph insertion (confirmed):** new `LoraLoaderModelOnly` (node id "600")
BETWEEN 292 (motion LoRA — end of the existing stack: 278 UNETLoader → 279
lightx2v distill ×1.0 → 292 Running motion ×0.2) and 289
PathchSageAttentionKJ. Reasons: character LoRA last in the stack (krea
convention, distill strength untouched); weight merges complete before the
attention patch (289) and sampling wrap (95 ModelSamplingSD3); that single
model path feeds ALL samplers (18/19/63/192) so one insertion covers every
segment/pass.

**Worker** (comfyui-test-bench/sky_api): port krea's `fetch_custom_lora`
into handler.py (HF-only regex, 2 GB cap, → `models/loras/_custom/` — same
dir layout as krea, verified); builder.py params `wan_lora_url` +
`wan_lora_strength` (default 1, |s| ≤ 3), inject node 600 + rewire
`289.model`, absent → byte-identical graph; test_local cases.

**Image delivery:** sky build cache is gone (old box dead) — use
pull-patch-commit on the build box: pull sky-api:latest (~70 GB down),
`docker cp` builder/handler/base_workflow into `/sky/`, commit, push (only
the small layer uploads). Then the rollout dance: GraphQL `saveTemplate` on
`h8k41st8de` (resend env verbatim), drain `pqsh8ifjsf22qs` 8→0→8, version
probe (width=63 error text changes with the /32 snap that ships in the same
image: "…(snaps down to /32)…"). Bonus: that same push bakes the /32
dimension fix worker-side.

**App:** /api/video accepts `wanLoraUrl`/`wanLoraStrength` (HF_LORA_RE +
live checkHfLora pre-deduct), passes `wan_lora_url`/`wan_lora_strength` in
the sky object, persists in params; video tab gets an optional
"Character WAN LoRA" field (URL + strength, character quick-fill). Later:
template integration for bulk-video.

**Needs from Daniel at build time:** a PUBLIC HF URL of a WAN character
LoRA for the E2E (worker has no HF token at runtime by design — private
repos won't download).

## 2. 14-day retention

See `docs/RETENTION_14D_PLAN.md` — parked until storage costs real money
(7.7 GB as of 2026-08-02, inside R2's 10 GB free tier).

## 3. Smaller parked items

- **SKY worker /32 snap baked in** — builder.py + base_workflow.json fix
  already written & tested in comfyui-test-bench/sky_api; ships with the
  next sky image push (e.g. the WAN LoRA one above). App presets already
  enforce /32, so this is belt-and-suspenders.
- **t2i face detailer** — same detailer subgraph merged into the t2i
  template (different node IDs); i2i version is live, t2i was deferred.
- **Bulk-video mode** — fan the video-tab pipeline (frame select →
  template candidates → SKY) over many videos; Daniel's stated end goal
  for the video work.
- **workflows/krea2_raw_i2i.json stray edit** — uncommitted working-tree
  change `er_sde` → `erw_sde` (invalid sampler name, harmless since the
  app always patches the sampler). Daniel to revert or keep.
