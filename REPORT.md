# Realstagram — Project Report / START HERE

**If you're a fresh Fable with no context, read this first.** It's the map: what exists, what's live,
what's in flight, and where the detail lives. `PHASE_*.md` docs are historical specs; this is current.

_Last updated: 2026-09-24 (the Wan 3.0 / OpenRouter release — first section below). Previous refresh:
2026-08-29 (faceswap-beta return, SKY pose/prompt controls, two sky-worker fixes, no-default-prompts)._

## 2026-09-24 release — OpenRouter for every LLM call · SKY removed · Wan 3.0 video
Plan: `~/.claude/plans/joyful-nibbling-kahan.md` (Guarantees, Phases 1–4, Not doing). Wan 3.0 port
contract: `docs/WAN30_PORT.md`. The agents' file-by-file notes, deviations and gate output (slices
A core · B server · C Studio UI · D polish · E docs): `opus5-changes/2026-09-24-wan30/NOTES.md`.
Built local-first on top of `d484950`, one push on Daniel's word. **No DB migration**: no new table or
column; every SKY column and row stays.

**(a) Every LLM call → OpenRouter → `google/gemini-3.8-flash`.** `src/lib/openrouter.ts` is the only
LLM transport (`chat` / `chatJson` / `visionWithInlineFallback`); model ids live only in
`src/lib/llm-models.ts` (five slots, all the same model):
- bulk captions (`/api/bulk/caption`) + Studio "Describe → prompt" (`/api/i2i/describe`):
  `captionForCharacter`, the same verbatim system prompt as before;
- the Describe tab (`/api/describe`, `describeImage`): rows now store the serving model slug in
  `describes.model` and the real cost in `describes.usage.usd`;
- the carousel planner (`src/lib/carouselPlan.ts` `planCarousel`): same metaprompt, strict JSON-schema
  reply (the fence-stripping retry is gone), on the APP's key; the Atlas key is still required (428)
  because the Nano Banana slide edits bill it;
- the two Wan 3.0 analysis calls (c).

Each call sends `usage:{include:true}` and gets its real cost back from `usage.cost`. It is stored only
for Describe rows and Wan analyses (`params.analysisUsd`); Costs still shows describes at the flat
`EST_DESCRIBE_USD` $0.01, and caption/planner costs are not recorded. Carried over from grok.ts: the
inline data-URL resend when the provider can't fetch the image, one retry on 429/5xx/network, the
110 s / 45 s / 60 s budget inside `maxDuration=120`. New: a refusal guard (a `content_filter` finish, a
`refusal`, a safety-worded provider error or an "I can't… / Sorry," reply → 422, never retried, never
stored as a caption). Gate: caption A/B on 20 real bulk sources that held Grok captions
(`scripts/caption-ab.mts`): 20/20 ok, 0 refusals, ≈ $0.004 per caption. **Gone:** Grok
(`src/lib/grok.ts`, xAI `grok-4.6`, env `GROK_API`) and Luna (Atlas chat `openai/gpt-5.6-luna`,
`lunaAnalyze`). Env: **`OPENROUTER_API_KEY`**, server-only, must be in Vercel before the push.

**(b) SKY removed** (the RunPod ComfyUI SCAIL-2 video worker, model `sky`). Gone: the Studio SKY video
tab (its pose / prompt / WAN-LoRA controls included); Bulk's **Videos** (pairs) mode; the Board's
resolution/fps controls in the bundle popover, "Send B# to Bulk · Videos" / "Send bundles → Videos" and
the SKY `jobs` block of the Export-zip manifest; the SKY `/api/video`; `/api/bulk/batch-video`;
`/api/bulk/generate-video`; `src/lib/video-submit.ts`; `src/lib/video-presets.ts`; `PairList.tsx`; the
`sky` payload in `persistAndSubmit` / `runpod.ts` (`Model = "turbo" | "raw"`); the per-video credit
cost (`getVideoCost`, app_settings `credit_cost_per_video`); the template WAN-LoRA fields
(`wan_hf_url` / `wan_strength` are no longer read or written); env `RUNPOD_SKY_ENDPOINT` +
`RUNPOD_SKY_ENDPOINT_AGENCY`.
Stays: old SKY rows render as videos in the gallery, History, Lightbox and Costs (generic video code:
`mode='video'`, the `[video]` prompt prefix); **Reuse of an old SKY row pre-fills the Wan 3.0 flow**
(driving clip → the clip, reference image → Subject 1's face; toast "SKY was removed — inputs loaded
into the Wan 3.0 flow"); old SKY video batches stay viewable but can't be re-staged or resumed. The
Board keeps drop / trim / bundles (a visual grouping now) / Send to Bulk ▸ frames or images / Export
zip. The DB is untouched (columns + rows stay). Historical record on disk: the worker source
`~/Projects/comfyui-test-bench/sky_api/` (no git) and the `~/Projects/sky-serverless-infra` package.
Ops after the push: the sky endpoints `pqsh8ifjsf22qs` (owner) and `5ht3w7dyd03cvy` (agency) can be
deleted (workersMin 0, no idle cost meanwhile).

**(c) Wan 3.0 — the Studio Video tab.** Replaces one to three people in a clip with the user's
characters; Wan keeps the clip's movement, camera and sound. Model
`alibaba/wan-3.0-prime/reference-to-video` on **Atlas Cloud, on each user's OWN Atlas key** (BYOK: the
same encrypted `atlas_keys` row carousels use). The key gates only Generate — a job can be prepared and
analysed without one. The flow:
1. **Files → R2, as always**: the clip; per person a face (required) + optional body, expression sheet,
   outfit; an optional background — `uploadFile` → `uploads/{userId}/…`. The draft (R2 URLs only) lives
   in `localStorage["rs.wan.draft"]`, so a refresh loses nothing.
2. **Live prompt in the browser**: `compose()` (`src/lib/wan/compose.ts`, the SAME pure code the server
   runs) on every change — read-only, `@ImageN` / `@Video1` tokens highlighted, upload order listed.
3. **Optional Analyze** (`POST /api/video/analyze`, the app's OpenRouter key, nothing persisted): two
   parallel Gemini calls with strict JSON schemas — who's who (clip + notes + faces + outfits +
   background → who replaces whom, who stays, clip notes, requested changes, a description) and body
   sizes (each woman's body picture → a size per scale, enums from `bodyWords`). Needed with 2–3 people
   (the prompt must say whom each one replaces). Gemini only fills slots; every prompt word comes from
   the templates. Gemini gets pictures as JPEG ≤ 1024 px and a clip over 8 MB re-encoded to ≤ 720 px;
   Atlas gets the originals.
4. **Generate** (`POST /api/video`, `maxDuration 300`): auth → own-storage URL guard (`isOwnStorageUrl`,
   SSRF) → the user's key, else **428 `no_atlas_key`** → the server re-composes (the browser's prompt is
   a preview) and measures the clip with ffmpeg → **the `generations` row is inserted FIRST**, under the
   Studio card's own id (a UUID in the body, so the Realtime INSERT lands on that card; an id already
   taken → 409, nothing written) → each file is fetched from R2 and uploaded to Atlas (`uploadMedia`;
   pictures in `@Image` order, then the clip) → `generateVideo` (`submitWan`, with `webhook_url` when
   `ATLAS_WEBHOOK_BASE_URL` is set) → the row becomes `provider_job_id "atlas:<id>"`, `processing`. A
   failure after the insert fails the row (502).
5. **Settle** (`src/lib/wanSettle.ts` `settleWanGeneration`): the Atlas webhook (`/api/webhooks/atlas`:
   when no carousel slide matches, it looks up `generations.provider_job_id = "atlas:" + session_id`)
   when the base URL is set; reconcile (`/api/reconcile`, which the Studio feed polls every 12 s while a
   job is active, and the 04:00 cron) as the safety net and the local-dev path. Done → **the mp4 is
   mirrored to R2 at `generations/{userId}/{id}/output_0.mp4`** before the row completes (never an Atlas
   URL); failed, cancelled, expired or timed out at Atlas → failed at once with Atlas's reason;
   processing > 45 min → failed; no prediction id after 15 min → failed; Atlas not answering or the
   mirror failing → retried, failed after 2 h; no saved key → stays in flight. Writes are conditional on
   pending/processing (idempotent). Reconcile hands Wan rows to this path FIRST, and `/api/status`
   answers `atlas:` refs from the row, so RunPod's fetchStatus, pools, artifact rescue and refunds never
   see them.

**Row format** (`generations`): `endpoint:"atlas"`, `model:"wan3"`, `mode:"video"`,
`sampler_backend:"atlas"`, `provider_job_id:"atlas:<id>"`, `r2_prefix: generations/{user}/{id}`,
`prompt` = the label `[video] wan3 · {n}s · {res} — {first 80 chars of the notes or the extra
instruction}`. `params` = `{wan: true, job, prompt, uploads, settings, analysis: {people, assignments,
keep, notes, changes, problems}, atlasUsd, analysisUsd, creditCost: 0, seed, width, height}`. `job`
holds every file as an R2 URL, the clip's measured length and Gemini's merged outputs, so **Reuse**
(`video.loadJob`) restores it and the same inputs compose the same prompt. `width`/`height` are nominal
(the resolution's short side + the ratio or the clip's shape).

**Pricing:** per second of output, by resolution: 480p $0.0612 · 720p $0.126 · 1080p $0.252
(`WAN_USD_PER_SECOND`, `estWanUsd(seconds, resolution)`; Atlas's unit price on 2026-09-25, 10% under
its list price), billed by Atlas to the user's own key → `params.atlasUsd` (the estimate for the row's
resolution and length: 10 s ≈ $0.61 / $1.26 / $2.52), shown separately —
"Wan 3.0 videos · on your Atlas key" in Costs (Summary + Content), "≈ $x on your Atlas key" in the
footer, Lightbox and Ledger — never in `totalUsd` or credits. The Gemini analysis (≈ $0.01,
`params.analysisUsd`) is app spend and counts in `totalUsd` (a Wan row's `rowUsd` = its `analysisUsd`).

**Limits** (refused, never silently dropped): clip ≤ 15 s · clip + video ≤ 30 s · ≤ 10 pictures (the
refusal gives the count per person) · 1–3 people · prompt ≤ 20 000 chars · length 2–30 s or auto (= the
clip, capped by the 30 s rule) · 480p (default) / 720p / 1080p · ratio adaptive (default) / 9:16 / 16:9
/ 1:1 / 4:3 / 3:4 · audio on · seed only when set.

**Wording — source of truth:** `/Users/daniel/Projects/WAN3.0/prompts/wan30-replace-template/`
(`HANDOFF.md` — §2 = Daniel's 16 hard rules — plus `job.txt`, `character.txt`, `analyze.prompt.txt`,
`analyze_body.prompt.txt`, `body_words.json`, the Python it was ported from, `golden/`, `runs/`).
Copied VERBATIM into `src/lib/wan/templates.ts`, `bodyWords.ts` and `golden/` by `scripts/wan-sync.mts`
(each source's SHA-256 in the header); never edit those by hand — the procedure is in the `templates.ts`
header. **Golden gate:** `npm run wan:golden` (6/6 prompts byte for byte + 6/6 upload orders against the
Python) and `npx tsx scripts/wan-sync.mts --check` (the copies still equal their sources);
`npx tsx scripts/wan-analysis-dryrun.mts` checks Gemini message parity against a recorded run
(`--live` adds one real analysis, ≈ $0.01).

**Code:** `src/lib/wan/` — `types`, `templates`, `bodyWords`, `render`, `compose`, `settings` (pure,
isomorphic), `analyze` + `media` (server only), `request` (untrusted body → a clean job);
`src/lib/wanSettle.ts`; `src/lib/atlas.ts` (+ `uploadMedia`, `submitWan`, a browser-like User-Agent on
every Atlas call — Cloudflare 1010); `src/app/api/video/route.ts` + `analyze/route.ts`;
`src/components/studio/useWanVideo.ts` (state + draft, exposed as `s.video`) + `tabs/VideoTab.tsx`;
`src/components/ui/AtlasKeyPanel.tsx` (lifted from Carousels, shared). `next.config.ts` traces the
ffmpeg binary for both video routes.

**Bulk Wan mode = v2** (many clips × one character, Board bundles feeding it) — parked with the other
v2 items in `docs/TO_IMPLEMENT.md` §4.

Live-run facts (first real run, 2026-09-24, Daniel in the local UI):
- Atlas webhook on generateVideo: not testable locally (no public URL; `ATLAS_WEBHOOK_BASE_URL` unset, reconcile settled the run in ~2 min). Confirm in production after the push: a Wan row should complete via `/api/webhooks/atlas` before the next reconcile tick.
- Direct R2 URLs in refers (WAN_REFERS_DIRECT_R2): untried; the switch stays `false` (the upload path is the one proven live on 2026-09-24: 480p · 10 s · 5 pictures, row `b8523a0d`, completed in 2 min 10 s, 5.1 MB mp4 mirrored to R2).

## What Realstagram is
An AI image-generation web app: studio UI → **Krea2 → RunPod serverless → Cloudflare R2** pipeline;
video (since 2026-09-24) = **Wan 3.0 on Atlas Cloud** on the user's own key, mirrored to R2.
**Live and invite-only** at **realstagram.ai** (Vercel). Closed POC with a few clients; payments frozen,
accounts provisioned by hand. Daniel is preparing to **market it** (invite-only, manual onboarding, no
landing page — socials/DMs link to /login) and to start "big content" production.

## Product surfaces (all shipped, all live)
- **Studio** (`/`): two processes in the inspector. **Image** = tabs Compose | Engine | **Faceswap·beta**;
  **Video** = Wan 3.0 character replacement (2026-09-24; it was SKY 9:16 before).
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
  - **Video** (Wan 3.0, 2026-09-24): clip + 1–3 people (face required; body / expression sheet /
    outfit optional) + optional background → live prompt → optional Gemini Analyze → Generate on the
    user's Atlas key. Detail: the release section above. _Historical (removed 2026-09-24): the SKY
    video tab — driving video + reference image → mp4 on RunPod; advanced groups (2026-08-26/27)
    **Source identity** = `poseStrength` 0.2–2 / `poseEnd` 0.2–1 → `raw_overrides` on the three SCAIL
    chunk samplers 215/216/217 (sent only when off default), **Prompt** = node 283 (≤1000 chars, blank =
    graph default), WAN character LoRA (Phase X); all persisted in params, so old rows still carry
    them._
- **Bulk** (`/bulk` + `/bulk/[batchId]`): two modes since 2026-09-24 (three from Phase Z6, 2026-08-19,
  until SKY left). **Images**: stage ≤500 (uploads, reuse seeds) → Gemini captions (Grok until
  2026-09-24) → template recipe → batch generations (template snapshot frozen into the batch).
  **Video frames**: ≤50 videos, one captured frame each → same image path; `params.frameOrigins`
  (frame → source video) survives Reuse across all three producers (drawer / History / monitor rail,
  `35deb93`). _Historical (removed with SKY 2026-09-24): **Videos** — ≤50 video+image PAIRS → one SKY
  generation per pair, PER-PAIR resolution+fps+maxSeconds + prompt (stored in `bulk_items.prompt`, the
  unused caption column), pose overrides + WAN LoRA batch-global, no repeats; `/api/bulk/batch-video` +
  `/api/bulk/generate-video` shared payload construction with the old `/api/video` via
  `src/lib/video-submit.ts`. Old video batches stay viewable but can't be re-staged or resumed. A Wan
  3.0 Bulk mode is v2._
- **Board** (`/board`, rail "BD"; de-branded from "MotionBoard" 2026-08-20 — that name now belongs to
  the open-source LightBoard, other agent's repo; Phase Z7/Z7b 2026-08-19/20): the local whiteboard as a
  framework-free client island (`src/components/board/motionboard.ts` + `motionboard.css`, `.mb`
  scoped, root-local pointer math). Boards = one jsonb doc each in `motion_boards` (Z7) with
  OPTIMISTIC saves via `rev` + denormalized `card_count` (Z7b) — a stale tab 409s and reloads
  instead of clobbering a batch import. Saves are serialized (2026-08-25, `dc7554b`: one save on the
  wire, `saveAgain` follow-up, beacon only when dirty, bfcache `pageshow` resync — no more
  self-conflicts). Trim = server ffmpeg (`ffmpeg-static`, `/api/board/trim`, reads the R2 URL directly
  via range requests; demuxer forced from extension — no auto-probe SSRF).
  Bridges: selbar sends all-videos→Bulk frames / all-images→Bulk images; bundles are a visual grouping
  only since 2026-09-24 (their per-pair SKY Videos send, `BulkSeed.pairs` and the res/fps popover left
  with SKY; bundles → videos is v2); batch monitor "Send to Board" imports results onto a board — with
  an "Include inputs" toggle laying one ROW per source (frames batches show the ORIGINAL video via
  `params.frameOrigins`) through per-item x/y on `/api/board/import`. Export zip = SELECTION exactly
  (its manifest no longer carries the SKY `jobs`/res/fps block).
  Perf (LightBoard contract): CDN thumbs, client-captured posters persisted in the board jsonb +
  3-worker backfill pump, no `<video>` at rest (click → LIVE_MAX=10 LRU player pool), pan/zoom = one
  transform, delta selection, 6-parallel drops. Inline rename, two-step delete, B over a multi-bundle
  selection unbundles them all. LOCAL fallback tool: ~/Projects/motionboard-legacy (boards don't transfer).
- **Library REMOVED entirely 2026-08-18** ("generation, simple and clear"): the whole /imports
  surface, Apify integration, import_* tables (Z5), and the R2 imports/ prefix (wiped — historical
  bulk/carousel rows referencing those URLs 404 by accepted decision). `/imports` redirects to `/`.
- **Carousels** (`/carousels`): one photo → the planner writes 4 slide instructions (Gemini 3.8 Flash
  via OpenRouter on the app's key since 2026-09-24; Luna on Atlas before) → Nano Banana renders on the
  user's Atlas key → R2 mirror. BYOK Atlas keys (AES-GCM in `atlas_keys`, shared with Wan 3.0 video),
  $0 in-app, Ed25519 webhooks.
- **Describe** (`/describe`): synchronous Gemini via OpenRouter (Grok until 2026-09-24), free to the
  user. **History** (`/history`): Generations/Batches/Describes/Carousels scopes. **Costs**
  (`/credits`): Summary (real-dollar mode or credit packs) + **Content view**
  (`src/components/costs/ContentCosts.tsx`): cost-oriented content history, Day/Week/Month regroup,
  per-batch rows with SUMMED real costs, per-item green cost badges + lightbox cost pane, 60-day
  load-older windows; carousels excluded (BYOK); Wan 3.0 videos get their own "on your Atlas key"
  line/group (BYOK, never in the spend total — their Gemini analysis is). Studio gallery holds the
  last 100 and the Video/Images filters fetch their KIND. Nav rail + studio chrome use Lucide icons
  (pass 1, 2026-08-25); the Studio rail item is the Realstagram **corners mark** (the aperture glyph
  belongs to the local PostFX tool, which is NOT in the app — removed 2026-08-27, never re-propose).
- **Models feature REMOVED entirely 2026-08-13** (commit `4d512da`; DB tables dropped via
  `supabase/phase-z4-drop-models.sql`). `/models` redirects to `/`.

## Architecture spine (unchanged, proven)
`persistAndSubmit` (src/lib/submit-generation.ts): resolve `profiles.compute_pool` → `assertPoolReady`
(named pool NEVER falls back) → `deduct_credits` → INSERT `generations` (pool+creditCost frozen into
params) → RunPod `/run` + webhook URL. Exactly one payload shape per job: `workflow` (patched ComfyUI
graph, t2i/i2i) or `faceswap` (params object) — the `sky` video params left with SKY 2026-09-24.
Terminal status ONLY via idempotent `applyTerminalStatus` (src/lib/generations.ts); webhook primary,
session `/api/reconcile` + daily cron + R2-artifact rescue as fallbacks; failures refund
`params.creditCost`. Supabase Realtime pushes rows to the UIs. House rule: session check via cookie
client, ALL writes via service-role client scoped `.eq(user_id)`. `checkHfLora` (src/lib/hf-lora.ts)
is a fail-fast optimization that fails OPEN on transient HF errors — the regex + the worker's
public-HF rule are the real guards. **Wan 3.0 video rows are off this spine** (2026-09-24): no deduct,
no pool, no RunPod — `/api/video` inserts the row and submits to Atlas on the user's key;
`settleWanGeneration` (src/lib/wanSettle.ts) settles it from the Atlas webhook or the same reconcile +
cron, and Realtime pushes it like any row.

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
  ComfyUI-graph contract and the `faceswap` params contract); turbo endpoint DELETED. **SKY video —
  historical, removed from the app 2026-09-24**: owner endpoint `pqsh8ifjsf22qs` (template
  `h8k41st8de`), agency-pool endpoint `5ht3w7dyd03cvy` (template `eungvfejwc`), image `sky-api` — last
  digest `004dd8b5…` (2026-08-27: LoRA-download curl hardened h1.1 + 5 retries + resume, fixes
  intermittent exit 92) on top of `64305d55…` (2026-08-26: silent driving videos no longer crash —
  ffprobe → `_has_audio` → optional audio input dropped); both endpoints can be deleted after the
  release push. SKY worker source = `comfyui-test-bench/sky_api/` on disk (no git);
  `reference/handler.py` mirrors the krea handler.
  **Rollout dance** (drain alone does NOT move the fleet): GraphQL `saveTemplate` re-saving the
  endpoint template with env verbatim → drain workersMax N→0→N → version probe. Build box = a vast.ai
  Docker box Daniel spins up when needed (the old 159.48.242.1 box is dead).
  Compute pools via env suffix (`RUNPOD_API_KEY_AGENCY`…); pool frozen into
  `generations.params.pool` at INSERT.
- **Atlas Cloud** (carousel slides + Wan 3.0 videos): always the user's OWN key — `atlas_keys`,
  AES-GCM with `ATLAS_KEY_SECRET`; there is no server-side Atlas key. Webhooks when
  `ATLAS_WEBHOOK_BASE_URL` is set — it must be `https://www.realstagram.ai` (the apex 308s to www and
  Atlas doesn't follow redirects); unset (local dev) → polling. Every Atlas request carries a
  browser-like User-Agent (Cloudflare 1010).
- **OpenRouter**: every LLM call, one model `google/gemini-3.8-flash`, on the app's key
  (`OPENROUTER_API_KEY`).
- **Supabase** `ufjvirqpzggpmxshkssd`: hand-run phase SQL files (B→Z7b) — Daniel applies, agents never
  do. Tables: profiles, generations, describes, bulk_batches/items, templates, carousels,
  carousel_slides, atlas_keys, motion_boards, credit_* (+app_settings). models/model_items/uploads
  DROPPED (Z4, 2026-08-13); import_accounts/jobs/items DROPPED (Z5, 2026-08-18). `templates.detailer`
  column exists but is unused, and so (since 2026-09-24) do the SKY-era `templates.wan_hf_url` /
  `wan_strength` and the `bulk_items` pair columns. Wan 3.0 rows live in `generations` (no new table).
- **R2**: bucket `realstagram` at storage.realstagram.ai. Prefixes: generations/ (Wan 3.0 mp4s too, as
  `…/output_0.mp4`), uploads/, carousels/, describe-inputs/. imports/ + preserved/ wiped 2026-08-18.
  Carousel slides are ~2.8MB JPEGs named .png.
- **Cloudflare image transforms**: quota blew Aug 2026 (`cf-resized: err=9422` → tiles fell back to
  multi-MB originals = "everything slow"). Daniel bought **Images+Stream Bundle basic 2026-08-13** —
  transforms now paid and working. Hosted-Images/Stream parts of the bundle are unused (media on R2).
- **Crons** (Vercel Hobby = exactly 2, daily-only or deploy REJECTED): `/api/cron/reconcile` 04:00
  (settles Wan 3.0 rows too), `/api/cron/carousels` 04:30.
- **Deploys**: push to GitHub main (`workordie/realstagram`, origin is SSH) → Vercel. TWO known
  failure modes: (1) Vercel silently drops push events — remedy: empty commit; (2) Vercel REJECTS
  deploys whose commit author email isn't valid — identity must be
  `DanielBartolic <daniel.bartolic@gmail.com>` (set globally 2026-08-13 after a placeholder email
  blocked a day of deploys). Verify a deploy landed: grab the `/login` etag before pushing, watch it
  change (`curl -sI https://www.realstagram.ai/login`). `/models` and `/imports` both 307 → `/`.
- **Payments**: frozen (`PAYMENTS_ENABLED=false`); NOWPayments intact; Stripe is the chosen future
  rail. Billing display = real dollars ($0.00044/GPU-s). Describes still display the flat
  `EST_DESCRIBE_USD` $0.01 per call (the Grok-era note "Describe under-charges ~2.5× on output tokens"
  predates Gemini); each Describe row now stores its real cost in `describes.usage.usd` — reprice from
  it before payments ever turn on.

## Dev environment (this machine)
- Node 22 via **nvm** (no system node; every shell needs `. ~/.nvm/nvm.sh` unless profile loaded).
- Dev server: `npm run dev -- -p 3005` (port 3005 is the convention). If Turbopack panics with
  "Next.js package not found": `rm -rf .next node_modules && npm ci` fixes it.
- `.env.local`: its `SUPABASE_SERVICE_ROLE_KEY` read the DB fine on 2026-09-24 (`scripts/caption-ab.mts`
  pulled `bulk_items` with it; on 2026-08-29 the API had rejected it as stale); R2 S3 creds work. It holds
  `OPENROUTER_API_KEY` and no `ATLAS_WEBHOOK_BASE_URL` (local Atlas jobs settle by polling); its
  `GROK_API` / `RUNPOD_SKY_ENDPOINT` lines are dead.
- `main == origin/main` at `d484950` (2026-08-29) before the 2026-09-24 release, which was built in the
  working tree on top of it and goes out as one push on Daniel's word (`git log` shows whether it has).
  The last code gate in the notes (Slice D, 2026-09-24): `npx tsc --noEmit` clean, `npm run lint`
  0 errors (40 old warnings), `npm run wan:golden` 6/6 (golden re-run for this refresh).
- Uncommitted on purpose: `workflows/krea2_raw_i2i.json` (`er_sde`→`erw_sde`, an invalid sampler
  name; dormant since callers always send a sampler; Daniel's to revert or keep) + `next-env.d.ts`.
  Untracked on purpose: `design/`, `opus5-changes/`, `.claude/`, `workflows/MODELS.md`,
  `workflows/krea2_faceswap_raw.json`. Untracked scratch of unknown purpose (Aug 22–28, Daniel's):
  `workflows/krea2_raw_i2i_simple.json` (10-step recipe template, nothing loads it),
  `UPDATED_KREA_WORKFLOW_API.json` + `aria-i2i-runpod-payload.json` (an "aria" LoRA i2i test at
  denoise 0.67), `grok-metaprompt-aria.txt` + `grok-request-aria.json` (a scene-recreation captioner
  prompt for a character LoRA).
- `opus5-changes/`: STANDING RULE — every Opus change gets an entry + patch for Fable's review
  before it ships. All entries before the Wan 3.0 release are reviewed and shipped (`8419a98`,
  `73bce7e`, `93a83d1`, `35deb93`). `2026-09-24-wan30/NOTES.md` holds the Wan 3.0 slices (A core,
  B server, C Studio UI, D polish, E docs), gated by Fable; their code goes out in the release push.
  Never staged.
- Known stale bits: code comments still naming Luna as the carousel planner
  (`carousels/retry/route.ts`, `bulkCarouselCore.ts`, `carouselEngineCore.ts`, `CarouselNext.tsx`,
  `credits.ts`, `pricing.ts`); the old-SKY-batch reuse toast still says "the Video tab is being rebuilt
  on Wan 3.0" (`MonitorRail.tsx`, `BatchDrawer.tsx`, `history/BatchesScope.tsx`) though the tab is built.

## Open / parked
- **Cybersecurity pass**: Daniel's call for the 2026-08-29 session; no commit came from it before the
  Wan 3.0 release — ask Daniel where it stands.
- **Wan 3.0 after the release**: Fable's Gate 3 live run (one real generation on Daniel's key, on his
  go) fills the two placeholder lines in the release section. v2 = `docs/TO_IMPLEMENT.md` §4 (Bulk Wan
  mode, Board bundles → videos, an Analyze-only cost record, the handoff §9 vague-changes prompt tweak
  — Daniel's OK). Open questions from the slices (NOTES.md): ⌘⏎ also starts a paid Wan job from the
  Video tab; more people than the clip has → Gemini leaves one without a target and the UI blocks;
  `Gallery.tsx` labels a failed Wan card "refunded" (nothing was charged); History's `GenRail` shows
  the credit unit for every completed row in credits mode, Wan included; `uploadMedia`'s size/type
  limits (the 200 MB clip cap is ours), the real output sizes and Atlas's real status strings for a
  cancelled/expired prediction are unseen. (Slice D fixed the duplicate card during Generate and
  credits-mode History `dayCost` for Wan rows.)
- **14-day retention**: designed (`docs/RETENTION_14D_PLAN.md`), PARKED again 2026-08-13. Scope:
  carousels undecided (Library no longer exists). Rollout order in the doc is critical.
- **Stripe payments**: future work; invite-only launch doesn't block on it.
- `docs/TO_IMPLEMENT.md`: items 0 (silent video) and 1 (WAN LoRAs) shipped and are moot since SKY
  left (history only); what's left there is retention (§2), small items (§3) and the Wan 3.0 v2 items
  (§4). Face-detailer t2i port DROPPED with the detailer.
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
- **Wan 3.0 wording is Daniel's, copied verbatim**: change it in the WAN3.0 folder and re-sync (the
  `src/lib/wan/templates.ts` header), never by hand here; `npm run wan:golden` must stay 6/6. A real
  Wan generation costs money on the user's Atlas key — run one only on Daniel's word.
- Read order for a cold start: this file → `CLAUDE.md` → the specific doc for the task.
