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
  clown removed Phase P; `/api/generate` 400s anything else pre-deduct). Tabs: Text→Img, Img→Img
  (+optional face-detailer second pass, Phase T), Faceswap (worker-side graph), Video (SKY, 9:16).
- **Bulk** (`/bulk` + `/bulk/[batchId]`): stage ≤500 images (uploads, Library picks, video frames) →
  Grok captions → template recipe → batch generations. Template snapshot frozen into the batch.
- **Library** (`/imports`): Apify scrapes IG/TikTok/X profiles → R2. **Items removable** (R2 files
  deleted, rows tombstoned `status='removed'` so re-sync can't resurrect). Library is PERMANENT —
  exempt from any future retention (decision 2026-08-13).
- **Carousels** (`/carousels`): one photo → Luna (Atlas) writes 4 slide instructions → Nano Banana
  renders → R2 mirror. BYOK Atlas keys (AES-GCM in `atlas_keys`), $0 in-app, Ed25519 webhooks.
- **Describe** (`/describe`): synchronous Grok, free. **History** (`/history`): Generations/Batches/
  Describes/Carousels scopes. **Costs** (`/credits`): real-dollar display mode.
- **Models feature REMOVED entirely 2026-08-13** (commit `4d512da`; DB tables dropped by Daniel via
  `supabase/phase-z4-drop-models.sql`). `/models` redirects to `/imports`. May be rebuilt better later.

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
- Grids: `.rs-hgrid` (History+Library) is **4 per row**, 400-wide thumbs; videos NEVER autoplay
  (LazyVideo: paused first frame, muted hover-play, ▶ badge via Tile/GridTile); Library overview 12
  tiles/account, focused view paginates by 100; `content-visibility:auto` on tiles.
- jszip is dynamic-imported (5 call sites); Batches history scope skips its 15s drain when idle;
  ImportsNext streams items (page 0 paints, rest parallel) and PATCHES Realtime events in place.
- Thumbs: `thumbUrl()` widths capped at **64|200|400** (type-enforced). Originals NEVER touched —
  downloads/lightbox-stage/drag/generation-inputs always use the raw URL (Daniel's hard requirement).

## Key infrastructure facts
- **RunPod**: raw+faceswap unified endpoint `z7bhioeqqkeb37` (`diobrando0/krea-faceswap`); SKY video
  `pqsh8ifjsf22qs`; turbo endpoint DELETED. Compute pools via env suffix (`RUNPOD_API_KEY_AGENCY`…);
  pool frozen into `generations.params.pool` at INSERT.
- **Supabase** `ufjvirqpzggpmxshkssd`: hand-run phase SQL files (B→Z4) — Daniel applies, agents never
  do. Tables: profiles, generations, describes, bulk_batches/items, templates, import_accounts/jobs/
  items, carousels, carousel_slides, atlas_keys, credit_* (+app_settings). models/model_items/uploads
  DROPPED (Z4, applied 2026-08-13).
- **R2**: bucket `realstagram` at storage.realstagram.ai. Prefixes: generations/, uploads/, imports/,
  carousels/, describe-inputs/ (+orphaned preserved/). Carousel slides are ~2.8MB JPEGs named .png.
- **Cloudflare image transforms**: quota blew Aug 2026 (`cf-resized: err=9422` → tiles fell back to
  multi-MB originals = "everything slow"). Daniel bought **Images+Stream Bundle basic 2026-08-13** —
  transforms now paid and working. Hosted-Images/Stream parts of the bundle are unused (media on R2).
- **Crons** (Vercel Hobby = exactly 2, daily-only or deploy REJECTED): `/api/cron/reconcile` 04:00,
  `/api/cron/carousels` 04:30.
- **Deploys**: push to GitHub main (`workordie/realstagram`, origin is SSH) → Vercel. TWO known
  failure modes: (1) Vercel silently drops push events — remedy: empty commit; (2) Vercel REJECTS
  deploys whose commit author email isn't valid — identity must be
  `DanielBartolic <daniel.bartolic@gmail.com>` (set globally 2026-08-13 after a placeholder email
  blocked a day of deploys). Verify a deploy landed: `curl -sI https://www.realstagram.ai/models`
  → 307 to /imports = new code.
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
- **14-day retention**: designed (`docs/RETENTION_14D_PLAN.md`), PARKED again 2026-08-13. Scope
  decided: Library exempt; carousels undecided. Rollout order in the doc is critical.
- **Stripe payments**: future work; invite-only launch doesn't block on it.
- WAN character LoRAs for SKY video (`docs/TO_IMPLEMENT.md`) — blocked on a public HF URL from Daniel.
- Drop-12 design round two queued (`design/NOTES-12-FOR-DESIGNER.md`); hueless sigma chart awaits
  designer verdict. t2i face-detailer unbuilt (i2i only). `design/consistency/walker.mjs` has stale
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
