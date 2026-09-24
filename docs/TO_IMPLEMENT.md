# To Implement — parked features (designs ready, build on Daniel's go)

## 0. SKY worker: silent driving videos crash the job — ✅ SHIPPED 2026-08-26 · MOOT 2026-09-24

**SKY was removed from the app 2026-09-24** (the Studio Video tab is now
Wan 3.0 character replacement on Atlas — see REPORT.md). Everything in
this section is history; nothing here needs doing.

**Shipped exactly as designed below** via Daniel's vast.ai box: handler ffprobe
→ `_has_audio` flag → builder drops the output node's optional `audio` input.
28/28 offline tests (flag False changes ONLY the audio link; True/absent =
byte-identical graph). Image patched + pushed (digest 64305d55…); OWNER
endpoint `pqsh8ifjsf22qs` template `h8k41st8de` re-saved env-verbatim +
drained 0→8; AGENCY endpoint `5ht3w7dyd03cvy` (template `eungvfejwc` — now
documented) re-saved, drain deferred past a live batch. Verified live: a 3s
silent lavfi clip — the guaranteed crash — COMPLETED in 5.3min, output has no
audio stream, audio path untouched. The app-side ffmpeg alternative (§ below)
is now moot. sky_api/ on disk is the patched source of truth (no git there).

### (historical design, now shipped)

**Bug:** a driving video with NO audio stream fails the whole SKY job at the
very END of the run (GPU burned, then refunded): output node
`VHS_VideoCombine` ("255") statically links `audio = ["274", 2]`; VHS's
ffmpeg audio-extract dies on a silent source → `workflow failed: VHS failed
to extract audio…`. Hits the MotionBoard→Videos flow whenever board clips
are silent. Workaround until deployed: use clips WITH audio.

**Fix (designed + reviewed, ~20 lines, comfyui-test-bench/sky_api):**
`audio` is an OPTIONAL VideoCombine input (node_schema.json; scail_api's
combine ships without it) — so:
- `handler.py`: after staging inputs (~L225-230), ffprobe the staged video
  (`ffprobe -v error -select_streams a -show_entries stream=codec_type -of
  csv=p=0 <path>`, 30s timeout, fail-OPEN to today's behavior) →
  `sky["_has_audio"]`; add the flag to the build log line.
- `builder.py` `build()`: `has_audio = p.pop("_has_audio", True)` (pop
  BEFORE unknown-param validation), then when False:
  `wf[N_OUT]["inputs"].pop("audio", None)`. Silent in ⇒ no audio track out;
  sources with audio byte-identical to today. Don't touch WAN injection
  (600 between 292→289) or the derived-node guard.
- `test_local.py`: flag-False drops the key (rest byte-identical);
  flag-True/absent keeps `["274", 2]`; flag never leaks into the graph.

**Deploy:** the code-only patch path (deploy/patch_images_20260806.sh as
template): pull sky-api:latest → docker cp handler.py+builder.py into
`/sky/` → commit → push; then the rollout dance on BOTH endpoints —
saveTemplate on `h8k41st8de` (resend env verbatim) + drain `pqsh8ifjsf22qs`
8→0→8, AND the agency endpoint `5ht3w7dyd03cvy` (template id undocumented —
read via RUNPOD_API_KEY_AGENCY). **BLOCKER: the old build box
(159.48.242.1:35139/35486/35075) is dead — Daniel spins a fresh Docker box
(~130 GB disk, docker login diobrando0) when he has time.**

**Verify:** `python3 sky_api/test_local.py` offline; then the bug IS the
version probe — a 3s silent lavfi clip on R2 through /api/video fails on
the old image, completes on the new one with NO audio stream in the output;
one audio-carrying job to confirm AAC still passes through. Full recipe in
the 2026-08-20 plan (joyful-nibbling-kahan.md).

**App-side alternative (discovered 2026-08-23):** the "nothing app-side can
help" assumption above is WRONG — `/api/board/trim` already runs a real
`ffmpeg-static` binary in production (Vercel Fluid Compute; see
`next.config.ts` `outputFileTracingIncludes`), reading straight from an R2
URL and writing a new object back. So a pre-submit "add silent audio"
normalize (`anullsrc` + `-c:v copy`, sub-second, +~5 KB) is buildable with
NO build box: detect a missing audio stream at the video submit paths and
remux before SKY sees the clip. Daniel parked it for now (manual local
fixing instead); it becomes redundant once the worker fix ships. Related
latent flaw: the board trim's `-c:a aac` cannot conjure audio from a silent
source, so a trimmed silent clip stays silent — and trimming an
audio-fixed clip DROPS the track (re-encodes from the source).

## 1. WAN character LoRAs in sky videos — ✅ SHIPPED (Phase X) · RETIRED 2026-09-24
**Retired with SKY on 2026-09-24:** the SKY `/api/video` is gone (the
route now serves Wan 3.0), and the template fields `wan_hf_url` /
`wan_strength` are no longer read or written (the DB columns stay). Wan
3.0 takes a character as pictures (face, body, expression sheet,
outfit), not as a LoRA.
App + worker + rollout all went live (`/api/video` wanLoraUrl/wanLoraStrength,
builder.py node-600 injection, image pushed via patch_images_20260806.sh).
Historical design kept below for reference.

### (historical design, superseded by the shipped Phase X)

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

- ~~**SKY worker /32 snap baked in**~~ — **MOOT 2026-09-24**: SKY was
  removed from the app. (The builder.py + base_workflow.json fix was
  written & tested in comfyui-test-bench/sky_api to ship with the next
  sky image push, e.g. the WAN LoRA one above; whether it did is not
  recorded here.)
- ~~**t2i face detailer**~~ — **DROPPED 2026-08-22**: Daniel removed the face
  detailer (and faceswap) from the product entirely, so there is no i2i version
  left to port. See the banner on `PHASE_T_FACE_DETAILER.md`.
- **Bulk-video mode — ✅ SHIPPED 2026-08-19/20 (Phase Z6/Z7) · REMOVED
  2026-09-24 with SKY**: the /bulk Videos mode (video+image pairs → SKY,
  per-pair res/fps) is gone, with `/api/bulk/batch-video`,
  `/api/bulk/generate-video` and the Board's "Send bundles → Videos"; old
  video batches stay viewable but can't be re-staged. MotionBoard stays at
  /board as "Board" (drop, trim, bundles, Send to Bulk ▸ frames/images).
  Successor: the v2 Bulk Wan mode (§4). See REPORT.md.
- **workflows/krea2_raw_i2i.json stray edit** — uncommitted working-tree
  change `er_sde` → `erw_sde` (invalid sampler name, harmless since the
  app always patches the sampler). Daniel to revert or keep.

## 4. Wan 3.0 video — v2 (v1 = the Studio Video tab, shipped 2026-09-24)

v1 is the Studio Video tab only (REPORT.md, "2026-09-24 release"; the
contract is `docs/WAN30_PORT.md`). Parked for v2, each on Daniel's go:

- **Bulk Wan mode** — many clips × one character in /bulk, with Board
  bundles feeding it. Gets its own plan. Bulk has two modes today
  (Images, Video frames); the SKY Videos (pairs) mode left with SKY.
- **Board bundles → videos** — bundles are a visual grouping only since
  SKY left (the board hint says "bundles → Bulk videos return with Wan
  3.0"). Old boards still store each bundle's SKY `resolution` / `fps`,
  not shown and not editable; v2 decides what they become.
- **An Analyze-only cost record** — `/api/video/analyze` persists
  nothing (by contract). Its OpenRouter cost (≈ $0.01) reaches Costs
  only as `params.analysisUsd` on the row a Generate creates, so an
  Analyze that is never followed by Generate is recorded nowhere.
- **Handoff §9, vague changes — prompt tweak pending Daniel's OK.** When
  the notes leave a change open ("change the wall colour of the
  stores"), Gemini writes it open too, with no colour named (WAN3.0 run
  `runs/2026-09-24_17-53-35`). The fix is one line in the analysis
  prompt ("choose a concrete value when the user doesn't"). The prompts
  are copied verbatim, so the change is made in the WAN3.0 folder
  (`analyze.prompt.txt`) and re-synced — the procedure is in the
  `src/lib/wan/templates.ts` header. After it,
  `scripts/wan-analysis-dryrun.mts` differs from its recorded run on the
  prompt lines; that is expected.
