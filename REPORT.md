# Realstagram — Project Report / START HERE

**If you're a fresh Fable with no context, read this first.** It's the map: what exists, what's live,
what's in flight, and where the detail lives. `PHASE_*.md` docs are historical specs; this is current.

_Last updated: 2026-08-13 (post Models-removal + perf pass + Cloudflare transforms purchase)._

## What Realstagram is
An AI image-generation web app: studio UI → **Krea2 → RunPod serverless → Cloudflare R2** pipeline.
**Live and invite-only** at **realstagram.ai** (Vercel). Closed POC with a few clients; payments frozen,
accounts provisioned by hand. Daniel is preparing to **market it** (invite-only, manual onboarding, no
landing page — socials/DMs link to /login) and to start "big content" production.

## Product surfaces (all shipped, all live)
- **Studio** (`/`): ONE engine — raw Krea2 + always-on turbo-LoRA on the plain KSampler (turbo/grid/
  clown removed Phase P; `/api/generate` 400s anything else pre-deduct). Two processes: Image
  (Text→Img / Img→Img, switched inside Compose) and Video (SKY, 9:16). **Faceswap and the face
  detailer were removed 2026-08-22** (Daniel) — code, routes and UI all gone; ~240 historical
  `mode='faceswap'` rows and ~217 `params.detailer` blocks stay readable in History/Costs, and
  Reuse restores a faceswap row onto Img→Img with an explicit caveat toast.
- **Bulk** (`/bulk` + `/bulk/[batchId]`): three modes (Phase Z6, 2026-08-19). **Images**: stage ≤500
  (uploads, reuse seeds) → Grok captions → template recipe → batch generations (template snapshot
  frozen into the batch). **Video frames**: ≤50 videos, one captured frame each → same image path.
  **Videos**: ≤50 video+image PAIRS (raised from 20, 2026-08-20) → one SKY generation per pair, NO captions/prompts, PER-PAIR
  resolution+fps (+auto maxSeconds from clip length) on `bulk_items` (pair_url/fps/max_seconds, Z6
  migration), WAN LoRA batch-global. `/api/bulk/batch-video` + `/api/bulk/generate-video` share
  payload construction with `/api/video` via `src/lib/video-submit.ts`. No repeats for video, ever.
- **Board** (`/board`, rail "BD"; de-branded from "MotionBoard" 2026-08-20 — that name now belongs to
  the open-source LightBoard, other agent's repo; Phase Z7/Z7b 2026-08-19/20): the local whiteboard as a
  framework-free client island (`src/components/board/motionboard.ts` + `motionboard.css`, `.mb`
  scoped, root-local pointer math). Boards = one jsonb doc each in `motion_boards` (Z7) with
  OPTIMISTIC saves via `rev` + denormalized `card_count` (Z7b) — a stale tab 409s and reloads
  instead of clobbering a batch import. Trim = server ffmpeg (`ffmpeg-static`, `/api/board/trim`,
  reads the R2 URL directly via range requests; demuxer forced from extension — no auto-probe SSRF).
  Bridges: selbar sends all-videos→Bulk frames / all-images→Bulk images; bundles expand to per-pair
  Videos seeds (`BulkSeed.pairs`); batch monitor "Send to Board" imports results onto a board — with
  an "Include inputs" toggle (2026-08-20) laying one ROW per source (frames batches show the ORIGINAL
  video via `params.frameOrigins`, new batches only) through per-item x/y on `/api/board/import`.
  Export zip = SELECTION exactly (fully-selected bundles as b01_ files + manifest jobs, rest loose).
  Perf pass (2026-08-20, LightBoard contract on the Cloudflare stack): CDN thumbs for image cards,
  client-captured posters persisted in the board jsonb + 3-worker backfill pump, no `<video>` at
  rest (click → LIVE_MAX=10 LRU player pool), pan/zoom = one transform + --hs/--ring/--inv CSS vars,
  delta selection, fragment board open, 6-parallel drops. Inline rename (no browser prompt),
  two-step delete, B over a multi-bundle selection unbundles them all.
  The LOCAL tool at ~/Projects/motionboard-legacy stays as offline fallback (boards don't transfer).
- **Library REMOVED entirely 2026-08-18** ("generation, simple and clear"): the whole /imports
  surface, Apify integration, import_* tables (Z5), and the R2 imports/ prefix (wiped — historical
  bulk/carousel rows referencing those URLs 404 by accepted decision). `/imports` redirects to `/`.
- **Carousels** (`/carousels`): one photo → Luna (Atlas) writes 4 slide instructions → Nano Banana
  renders → R2 mirror. BYOK Atlas keys (AES-GCM in `atlas_keys`), $0 in-app, Ed25519 webhooks.
- **Describe** (`/describe`): synchronous Grok, free. **History** (`/history`): Generations/Batches/
  Describes/Carousels scopes. **Costs** (`/credits`): Summary (real-dollar mode or credit packs) +
  **Content view** (2026-08-20, Adam's tracking ask — `src/components/costs/ContentCosts.tsx`):
  cost-oriented content history, Day/Week/Month regroup client-side, per-batch rows with SUMMED real
  costs (→ `/bulk/{id}`), per-item green cost badges + lightbox with a cost pane, describe lines,
  60-day load-older windows, both billing modes; carousels excluded (BYOK). Studio gallery holds the
  last 100 (was 40) and the Video/Images filters fetch their KIND, not just the recent mix. Nav rail
  uses Lucide icons (letter pairs retired).
- **Models feature REMOVED entirely 2026-08-13** (commit `4d512da`; DB tables dropped via
  `supabase/phase-z4-drop-models.sql`). `/models` redirects to `/`.

## Architecture spine (unchanged, proven)
`persistAndSubmit` (src/lib/submit-generation.ts): resolve `profiles.compute_pool` → `assertPoolReady`
(named pool NEVER falls back) → `deduct_credits` → INSERT `generations` (pool+creditCost frozen into
params) → RunPod `/run` + webhook URL. Terminal status ONLY via idempotent `applyTerminalStatus`
(src/lib/generations.ts); webhook primary, session `/api/reconcile` + daily cron + R2-artifact rescue
as fallbacks; failures refund `params.creditCost`. Supabase Realtime pushes rows to the UIs.
House rule: session check via cookie client, ALL writes via service-role client scoped `.eq(user_id)`.

## App structure (post 2026-08-13 perf pass)
- **One `(app)/` route group layout** owns the `.rs-app` grid + RailShell + the single client auth
  check; pages are bare feature-component mounts. Rail items are `<Link>` (prefetch on hover).
- Grids: `.rs-hgrid` (History) is **4 per row**, 400-wide thumbs; videos NEVER autoplay
  (LazyVideo: paused first frame, muted hover-play, ▶ badge via Tile/GridTile);
  `content-visibility:auto` on tiles.
- jszip is dynamic-imported; Batches history scope skips its 15s drain when idle.
- Thumbs: `thumbUrl()` widths capped at **64|200|400** (type-enforced). Originals NEVER touched —
  downloads/lightbox-stage/drag/generation-inputs always use the raw URL (Daniel's hard requirement).

## Key infrastructure facts
- **RunPod**: raw endpoint `z7bhioeqqkeb37` (`diobrando0/krea-faceswap` image — the app no longer
  submits faceswap params to it, only ComfyUI graphs); SKY video
  `pqsh8ifjsf22qs`; turbo endpoint DELETED. Compute pools via env suffix (`RUNPOD_API_KEY_AGENCY`…);
  pool frozen into `generations.params.pool` at INSERT.
- **Supabase** `ufjvirqpzggpmxshkssd`: hand-run phase SQL files (B→Z5) — Daniel applies, agents never
  do. Tables: profiles, generations, describes, bulk_batches/items, templates, carousels,
  carousel_slides, atlas_keys, credit_* (+app_settings). models/model_items/uploads DROPPED (Z4,
  2026-08-13); import_accounts/jobs/items DROPPED (Z5, 2026-08-18).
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
- Uncommitted on purpose: `workflows/krea2_raw_i2i.json` (`er_sde`→`erw_sde`, an invalid sampler
  name; dormant since callers always send a sampler; Daniel's to revert or keep). Untracked on
  purpose: `design/`, `opus5-changes/`, `.claude/`, `workflows/MODELS.md`, `workflows/krea2_faceswap_raw.json`.

## Open / parked
- **14-day retention**: designed (`docs/RETENTION_14D_PLAN.md`), PARKED again 2026-08-13. Scope:
  carousels undecided (Library no longer exists). Rollout order in the doc is critical.
- **Stripe payments**: future work; invite-only launch doesn't block on it.
- WAN character LoRAs for SKY video (`docs/TO_IMPLEMENT.md`) — blocked on a public HF URL from Daniel.
- Drop-12 design round two queued (`design/NOTES-12-FOR-DESIGNER.md`); hueless sigma chart awaits
  designer verdict. `design/consistency/walker.mjs` has stale
  `/Users/danielbartolic/` paths.
- **NEXT UP (Daniel, 2026-08-13): a "big plan feature" he wants before starting big content
  production — spec arrives in the next session.**

## How to work here (Daniel's conventions)
- Terse, direct; short answers when he asks short questions. He reads diffs, not summaries.
- Never commit `.env*`; server-only keys never `NEXT_PUBLIC_`. Hand him migration SQL — never apply.
- Workflow JSON templates are the ComfyUI specialist's domain — re-copy when given, don't hand-build.
- **Originals are sacred**: full-quality media always preserved and downloadable; only previews
  downscale. No lossy re-encoding of stored masters (decision 2026-08-13).
- Read order for a cold start: this file → `CLAUDE.md` → the specific doc for the task.
