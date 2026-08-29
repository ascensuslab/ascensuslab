# Realstagram — Project Report / START HERE

**If you're a fresh Fable with no context, read this first.** It's the map: what exists, what's live,
what's in flight, and where the detail lives. `PHASE_*.md` docs are historical specs; this is current.

_Last updated: 2026-08-29 (post faceswap-beta return, SKY pose/prompt controls, two sky-worker fixes,
no-default-prompts). **This session: a cybersecurity pass over the app.**_

## What Realstagram is
An AI image-generation web app: studio UI → **Krea2 → RunPod serverless → Cloudflare R2** pipeline.
**Live and invite-only** at **realstagram.ai** (Vercel). Closed POC with a few clients; payments frozen,
accounts provisioned by hand. Daniel is preparing to **market it** (invite-only, manual onboarding, no
landing page — socials/DMs link to /login) and to start "big content" production.

## Product surfaces (all shipped, all live)
- **Studio** (`/`): two processes in the inspector. **Image** = tabs Compose | Engine | **Faceswap·beta**;
  **Video** = SKY 9:16.
  - Text→Img / Img→Img (switched inside Compose): ONE engine — raw Krea2 + always-on turbo-LoRA on the
    plain KSampler (turbo/grid/clown removed Phase P; `/api/generate` 400s anything else pre-deduct).
    Studio defaults = Daniel's standard recipe (2026-08-22): res_2s + sgm_uniform · cfg 1.2 · turbo
    0.85 · 2 MP; t2i runs 12 steps, templates/i2i 10 steps · denoise 0.67. **No default prompts
    anywhere** (2026-08-27): Compose starts empty, empty prompts submit.
  - **Faceswap·beta** — removed 2026-08-22, **back 2026-08-26** (`4fa50be`) as a lowkey third Image
    tab, its only surface. `/api/faceswap` → `persistAndSubmit` with `mode='faceswap'` on the SAME raw
    endpoint; the worker builds the swap graph from a `faceswap` params object (schema-validated:
    `src/lib/faceswap-schema.json` + `param-spec.ts`; curated client surface = prompt, seed,
    sampler.*, mask.expand, resize.megapixels — everything else hard-400s). Target image = the
    shared source slot; character = HF LoRA (+ optional `extraLoras` chain turbo → extras →
    character); 1× standard cost; single submit. The route ALWAYS sends `prompt` (even empty) so the
    worker's baked `lillyof` leftover can never apply. Reuse restores the full inputs for every
    `mode='faceswap'` row (~240 historical + new). **The face DETAILER stays removed** (~217
    historical `params.detailer` blocks remain readable in History/Costs).
  - **Video** (SKY): driving video + reference image → mp4. Advanced groups (2026-08-26/27):
    **Source identity** = `poseStrength` 0.2–2 / `poseEnd` 0.2–1 → `raw_overrides` on the three
    SCAIL chunk samplers 215/216/217, sent ONLY when off default (untouched = byte-identical payload);
    **Prompt** = node 283 (`checkVideoPrompt`, ≤1000 chars, blank = graph default); WAN character
    LoRA (Phase X). All persist in params and survive Reuse.
- **Bulk** (`/bulk` + `/bulk/[batchId]`): three modes (Phase Z6, 2026-08-19). **Images**: stage ≤500
  (uploads, reuse seeds) → Grok captions → template recipe → batch generations (template snapshot
  frozen into the batch). **Video frames**: ≤50 videos, one captured frame each → same image path;
  `params.frameOrigins` (frame → source video) now survives Reuse across all three producers
  (drawer / History / monitor rail, `35deb93`). **Videos**: ≤50 video+image PAIRS → one SKY generation
  per pair, PER-PAIR resolution+fps+maxSeconds **+ prompt** (stored in `bulk_items.prompt`, the unused
  caption column — no migration), pose overrides + WAN LoRA batch-global. `/api/bulk/batch-video` +
  `/api/bulk/generate-video` share payload construction with `/api/video` via `src/lib/video-submit.ts`.
  No repeats for video, ever. History's video-batch reuse mirrors the drawer (fixed 2026-08-24).
- **Board** (`/board`, rail "BD"; de-branded from "MotionBoard" 2026-08-20 — that name now belongs to
  the open-source LightBoard, other agent's repo; Phase Z7/Z7b 2026-08-19/20): the local whiteboard as a
  framework-free client island (`src/components/board/motionboard.ts` + `motionboard.css`, `.mb`
  scoped, root-local pointer math). Boards = one jsonb doc each in `motion_boards` (Z7) with
  OPTIMISTIC saves via `rev` + denormalized `card_count` (Z7b) — a stale tab 409s and reloads
  instead of clobbering a batch import. Saves are serialized (2026-08-25, `dc7554b`: one save on the
  wire, `saveAgain` follow-up, beacon only when dirty, bfcache `pageshow` resync — no more
  self-conflicts). Trim = server ffmpeg (`ffmpeg-static`, `/api/board/trim`, reads the R2 URL directly
  via range requests; demuxer forced from extension — no auto-probe SSRF).
  Bridges: selbar sends all-videos→Bulk frames / all-images→Bulk images; bundles expand to per-pair
  Videos seeds (`BulkSeed.pairs`); batch monitor "Send to Board" imports results onto a board — with
  an "Include inputs" toggle laying one ROW per source (frames batches show the ORIGINAL video via
  `params.frameOrigins`) through per-item x/y on `/api/board/import`. Export zip = SELECTION exactly.
  Perf (LightBoard contract): CDN thumbs, client-captured posters persisted in the board jsonb +
  3-worker backfill pump, no `<video>` at rest (click → LIVE_MAX=10 LRU player pool), pan/zoom = one
  transform, delta selection, 6-parallel drops. Inline rename, two-step delete, B over a multi-bundle
  selection unbundles them all. LOCAL fallback tool: ~/Projects/motionboard-legacy (boards don't transfer).
- **Library REMOVED entirely 2026-08-18** ("generation, simple and clear"): the whole /imports
  surface, Apify integration, import_* tables (Z5), and the R2 imports/ prefix (wiped — historical
  bulk/carousel rows referencing those URLs 404 by accepted decision). `/imports` redirects to `/`.
- **Carousels** (`/carousels`): one photo → Luna (Atlas) writes 4 slide instructions → Nano Banana
  renders → R2 mirror. BYOK Atlas keys (AES-GCM in `atlas_keys`), $0 in-app, Ed25519 webhooks.
- **Describe** (`/describe`): synchronous Grok, free. **History** (`/history`): Generations/Batches/
  Describes/Carousels scopes. **Costs** (`/credits`): Summary (real-dollar mode or credit packs) +
  **Content view** (`src/components/costs/ContentCosts.tsx`): cost-oriented content history,
  Day/Week/Month regroup, per-batch rows with SUMMED real costs, per-item green cost badges + lightbox
  cost pane, 60-day load-older windows; carousels excluded (BYOK). Studio gallery holds the last 100
  and the Video/Images filters fetch their KIND. Nav rail + studio chrome use Lucide icons (pass 1,
  2026-08-25); the Studio rail item is the Realstagram **corners mark** (the aperture glyph belongs to
  the local PostFX tool, which is NOT in the app — removed 2026-08-27, never re-propose).
- **Models feature REMOVED entirely 2026-08-13** (commit `4d512da`; DB tables dropped via
  `supabase/phase-z4-drop-models.sql`). `/models` redirects to `/`.

## Architecture spine (unchanged, proven)
`persistAndSubmit` (src/lib/submit-generation.ts): resolve `profiles.compute_pool` → `assertPoolReady`
(named pool NEVER falls back) → `deduct_credits` → INSERT `generations` (pool+creditCost frozen into
params) → RunPod `/run` + webhook URL. Exactly one payload shape per job: `workflow` (patched ComfyUI
graph, t2i/i2i), `faceswap` (params object), or `sky` (video params). Terminal status ONLY via
idempotent `applyTerminalStatus` (src/lib/generations.ts); webhook primary, session `/api/reconcile` +
daily cron + R2-artifact rescue as fallbacks; failures refund `params.creditCost`. Supabase Realtime
pushes rows to the UIs. House rule: session check via cookie client, ALL writes via service-role
client scoped `.eq(user_id)`. `checkHfLora` (src/lib/hf-lora.ts) is a fail-fast optimization that
fails OPEN on transient HF errors — the regex + the worker's public-HF rule are the real guards.

## App structure (post 2026-08-13 perf pass)
- **One `(app)/` route group layout** owns the `.rs-app` grid + RailShell + the single client auth
  check; pages are bare feature-component mounts. Rail items are `<Link>` (prefetch on hover).
  Server-side gate = `src/middleware.ts` (session refresh, /login redirect, `profiles.is_active` kill
  switch; public: /login /signup /auth /api/webhooks /api/cron).
- Grids: `.rs-hgrid` (History) is **4 per row**, 400-wide thumbs; videos NEVER autoplay
  (LazyVideo: paused first frame, muted hover-play, ▶ badge via Tile/GridTile);
  `content-visibility:auto` on tiles.
- jszip is dynamic-imported; Batches history scope skips its 15s drain when idle.
- Thumbs: `thumbUrl()` widths capped at **64|200|400** (type-enforced). Originals NEVER touched —
  downloads/lightbox-stage/drag/generation-inputs always use the raw URL (Daniel's hard requirement).

## Key infrastructure facts
- **RunPod**: raw endpoint `z7bhioeqqkeb37` (`diobrando0/krea-faceswap` image — serves BOTH the
  ComfyUI-graph contract and the `faceswap` params contract); turbo endpoint DELETED. **SKY video**:
  owner endpoint `pqsh8ifjsf22qs` (template `h8k41st8de`), agency-pool endpoint `5ht3w7dyd03cvy`
  (template `eungvfejwc`), image `sky-api` — current digest `004dd8b5…` (2026-08-27: LoRA-download
  curl hardened h1.1 + 5 retries + resume, fixes intermittent exit 92) on top of `64305d55…`
  (2026-08-26: silent driving videos no longer crash — ffprobe → `_has_audio` → optional audio input
  dropped). **Both sky endpoints rolled** to the current image. Worker source of truth =
  `comfyui-test-bench/sky_api/` on disk (no git); `reference/handler.py` mirrors the krea handler.
  **Rollout dance** (drain alone does NOT move the fleet): GraphQL `saveTemplate` re-saving the
  endpoint template with env verbatim → drain workersMax N→0→N → version probe. Build box = a vast.ai
  Docker box Daniel spins up when needed (the old 159.48.242.1 box is dead).
  Compute pools via env suffix (`RUNPOD_API_KEY_AGENCY`…); pool frozen into
  `generations.params.pool` at INSERT.
- **Supabase** `ufjvirqpzggpmxshkssd`: hand-run phase SQL files (B→Z7b) — Daniel applies, agents never
  do. Tables: profiles, generations, describes, bulk_batches/items, templates, carousels,
  carousel_slides, atlas_keys, motion_boards, credit_* (+app_settings). models/model_items/uploads
  DROPPED (Z4, 2026-08-13); import_accounts/jobs/items DROPPED (Z5, 2026-08-18). `templates.detailer`
  column exists but is unused.
- **R2**: bucket `realstagram` at storage.realstagram.ai. Prefixes: generations/, uploads/,
  carousels/, describe-inputs/. imports/ + preserved/ wiped 2026-08-18. Carousel slides are ~2.8MB
  JPEGs named .png.
- **Cloudflare image transforms**: quota blew Aug 2026 (`cf-resized: err=9422` → tiles fell back to
  multi-MB originals = "everything slow"). Daniel bought **Images+Stream Bundle basic 2026-08-13** —
  transforms now paid and working. Hosted-Images/Stream parts of the bundle are unused (media on R2).
- **Crons** (Vercel Hobby = exactly 2, daily-only or deploy REJECTED): `/api/cron/reconcile` 04:00,
  `/api/cron/carousels` 04:30.
- **Deploys**: push to GitHub main (`workordie/realstagram`, origin is SSH) → Vercel. TWO known
  failure modes: (1) Vercel silently drops push events — remedy: empty commit; (2) Vercel REJECTS
  deploys whose commit author email isn't valid — identity must be
  `DanielBartolic <daniel.bartolic@gmail.com>` (set globally 2026-08-13 after a placeholder email
  blocked a day of deploys). Verify a deploy landed: grab the `/login` etag before pushing, watch it
  change (`curl -sI https://www.realstagram.ai/login`). `/models` and `/imports` both 307 → `/`.
- **Payments**: frozen (`PAYMENTS_ENABLED=false`); NOWPayments intact; Stripe is the chosen future
  rail. Billing display = real dollars ($0.00044/GPU-s). Describe under-charges ~2.5× on output
  tokens — fix before payments ever turn on.

## Dev environment (this machine)
- Node 22 via **nvm** (no system node; every shell needs `. ~/.nvm/nvm.sh` unless profile loaded).
- Dev server: `npm run dev -- -p 3005` (port 3005 is the convention). If Turbopack panics with
  "Next.js package not found": `rm -rf .next node_modules && npm ci` fixes it.
- `.env.local`: NOTE the `SUPABASE_SERVICE_ROLE_KEY` in it is REJECTED by the API (stale/rotated) —
  DB reads from scripts don't work; R2 S3 creds DO work.
- `main == origin/main` at `74c6478` (2026-08-29); tsc clean.
- Uncommitted on purpose: `workflows/krea2_raw_i2i.json` (`er_sde`→`erw_sde`, an invalid sampler
  name; dormant since callers always send a sampler; Daniel's to revert or keep) + `next-env.d.ts`.
  Untracked on purpose: `design/`, `opus5-changes/`, `.claude/`, `workflows/MODELS.md`,
  `workflows/krea2_faceswap_raw.json`. Untracked scratch of unknown purpose (Aug 22–28, Daniel's):
  `workflows/krea2_raw_i2i_simple.json` (10-step recipe template, nothing loads it),
  `UPDATED_KREA_WORKFLOW_API.json` + `aria-i2i-runpod-payload.json` (an "aria" LoRA i2i test at
  denoise 0.67), `grok-metaprompt-aria.txt` + `grok-request-aria.json` (a scene-recreation captioner
  prompt for a character LoRA).
- `opus5-changes/`: STANDING RULE — every Opus change gets an entry + patch for Fable's review
  before it ships. All entries to date are reviewed and shipped (`8419a98`, `73bce7e`, `93a83d1`,
  `35deb93`). Never staged.
- Known stale code comment: `useStudioState.ts` header still says faceswap was removed.

## Open / parked
- **NOW (2026-08-29 session): cybersecurity pass** over the app — Daniel's call this session.
- **14-day retention**: designed (`docs/RETENTION_14D_PLAN.md`), PARKED again 2026-08-13. Scope:
  carousels undecided (Library no longer exists). Rollout order in the doc is critical.
- **Stripe payments**: future work; invite-only launch doesn't block on it.
- `docs/TO_IMPLEMENT.md`: items 0 (silent video) and 1 (WAN LoRAs) are SHIPPED; what's left there is
  retention + the sky /32 snap note. Face-detailer t2i port DROPPED with the detailer.
- Drop-12 design round two queued (`design/NOTES-12-FOR-DESIGNER.md`); hueless sigma chart awaits
  designer verdict. `design/consistency/walker.mjs` has stale `/Users/danielbartolic/` paths.
- The "big plan feature" Daniel mentioned 2026-08-13 (wanted before big content production) is
  still unspecced.

## How to work here (Daniel's conventions)
- Terse, direct; short answers when he asks short questions. He reads diffs, not summaries.
- Never commit `.env*`; server-only keys never `NEXT_PUBLIC_`. Hand him migration SQL — never apply.
- Workflow JSON templates are the ComfyUI specialist's domain — re-copy when given, don't hand-build.
- **Originals are sacred**: full-quality media always preserved and downloadable; only previews
  downscale. No lossy re-encoding of stored masters (decision 2026-08-13).
- Worker/RunPod changes ship only via Daniel's build box + the rollout dance above; log any live-state
  change (DB writes, endpoint edits) in the phase doc or `opus5-changes/`.
- Read order for a cold start: this file → `CLAUDE.md` → the specific doc for the task.
