# Bulk › Upscale — many clips through BytePlus's upscaler at once (2026-09-30)

**What it is.** A Bulk batch of **clips at ONE resolution**: every clip becomes one upscale — the Studio's
Upscale (`docs/UPSCALE.md`, `startUpscaleJob`) run once per clip: BytePlus's `byteplus/video/upscaler` on
Atlas, 720p | 1080p (the output's short side), 60 fps, on the **user's own active Atlas key** (BYOK like
Wan: nothing deducted, $0.003 per output second, the output as long as the source). No prompt, no Gemini,
no migration. Daniel: *"make it so I can also bulk generate upscale, and of course make the dropdown on the
generation bar for Bulk too."* Plan: `opus5-changes/2026-09-30-bulk-upscale/PLAN.md`.

Slices: **server + engine** (Slice S, this doc — `opus5-changes/2026-09-30-bulk-upscale/server/`) · the
Bulk **staging + monitor + drop-up** (Slice U — `…/ui/`).

## Files

| file | what |
|---|---|
| `src/lib/bulkKind.ts` | `isUpscaleBatch(p)` = `p.kind === "upscale"`; `isVideoBatch` stays false for it |
| `src/lib/bulkUpscale.ts` | client-safe: `UpscaleBatchParams`, `UpscaleItemParams`, `MAX_UPSCALE_CLIPS` (50), `estUpscaleBatch(clips)` (the cost line before the run), `loadUpscaleItem(admin, userId, itemId, batchId?)` |
| `src/lib/bulkUpscaleServer.ts` | server only: `createUpscaleBatch` / `submitUpscaleItem` — the two routes' cores, `{ status, body }` answers; pure parts `readUpscaleClips`, `clipHeadRefusal`, `upscaleFingerprint`, `oldestBatch`, `liveItemRow`, `isKeyRefusal` |
| `src/app/api/bulk/batch-upscale/route.ts` | `POST` — auth → `createUpscaleBatch` (`maxDuration` 60) |
| `src/app/api/bulk/generate-upscale/route.ts` | `POST` — auth → `submitUpscaleItem` (`maxDuration` 300) |
| `src/lib/upscaleStart.ts` | `startUpscaleJob` gains `bulk` → the row's `batch_id` + `params.bulk` (nothing else changed) |
| `src/lib/bulk-handoff.ts` | `BulkUpscaleSeed`; `BulkSeed` gains `{ upscale }`; `takeBulkSeed` reads it |
| `src/components/bulk/batchEngineCore.ts` | `runUpscale`, `UPSCALE_SUBMIT_PARALLEL` (8); upscale items read with their params |
| `src/components/bulk/useBatchEngine.ts` | auto-resume, one row per clip, the upscale cost basis |
| `src/components/bulk/bulkDerive.ts` | `batchCost(…, upscale?: { usdPerSecond })` → `upscaleUsd` / `upscaleSeconds` / `upscaleEstimated` |
| `src/components/bulk/batchData.ts` | `upscaleBatchView`, `upscaleSeedOf`, `fetchUpscaleItems`; History's aggregate prices an upscale batch with `atlasUsd` (unchanged code) |
| `scripts/upscale-bulk-golden.mts` | `npm run upscale:bulk-golden` — offline, the real cores on a fake database (112 checks) |
| `design/showcase/bulk-upscale-refusals.mjs` | the live route refusals on :3005 (never paid; cleans up its seeded rows) |

## The params

```ts
// bulk_batches.params (kind "upscale") — written once by batch-upscale, never changed
export type UpscaleBatchParams = {
  kind: "upscale";
  resolution: "720p" | "1080p";   // the output's SHORT side, every clip
  fps: 60; engine: "byteplus"; toolVersion: "standard"; bitrate: "high"; scene: "common";  // v1's fixed choices, frozen
  usdPerSecond: number;           // 0.003 at create
  costPerItem: 0;                 // BYOK
  clips: number;
  fingerprint?: string;           // sha256("upscale", resolution, the clip URLs in order) — the double-Queue guard
};
// bulk_items.params of a clip (source_url = the clip; status "captioned" = ready; prompt null)
export type UpscaleItemParams = { name?: string; seconds?: number; width?: number; height?: number; submitClaim?: string };
```
`seconds` = the client's measure at create, replaced by ffmpeg's once a submit went through (the cost basis
before the row exists). `width` / `height` are also in the item's columns.

## `POST /api/bulk/batch-upscale` (session; nothing spent)

```jsonc
{ "clips": [{ "url": "https://storage.realstagram.ai/uploads/<user>/…", "name": "IMG_1.mov"?, "seconds": 12.4?,
              "width": 1080?, "height": 1920? }],   // 1–50, each once
  "resolution": "720p" | "1080p" }
→ 200 { batchId, total }                  // + existing: true = the same batch was just made (a double Queue): its id
→ 401 not signed in · 428 { error: "no_atlas_key" }
→ 400 { error } — in this order: "Resolution must be 720p or 1080p." · "An upscale batch needs at least one clip." ·
      "Upscale batches take at most 50 clips." · a clip not in the user's own folders ("\"IMG_1.mov\" must be one of
      your own files." / "Clip 2 must be …" — ownStoragePathError, /api/upscale's rule) · the client's measure over 60 s
      ("\"IMG_1.mov\" is 72.4 s. Upscale takes at most 60 s — trim it first.") · the same URL twice ("\"a.mp4\" is in the
      batch twice (clips 1 and 3) — each clip is upscaled once.") · then the key (428) · then ONE HEAD per clip (10 at a
      time, ≤ 5 s each): gone ("… could not be found (HTTP 404) — upload it again."), over 200 MB ("… is more than
      200.0 MB."), a picture / text file ("… isn't a video — only videos can be upscaled."); a HEAD that cannot be made
      passes (the submit measures the whole clip again)
→ 500 { error }  "run supabase/phase-ac-bulk-wan.sql" (bulk_items.params missing: the batch row is deleted again) · a database error
```
Writes: `bulk_batches { user_id, name, total, status: "preparing", params }` — `name` = "IMG_1.mov · 720p" for a
one-clip batch with a name, else "n clips · 720p" — then one `bulk_items` row per clip `{ batch_id, user_id, idx,
source_url, width, height, status: "captioned", prompt: null, params: { name?, seconds?, width?, height? } }`.
**The double Queue** (a double click, two tabs, a replayed POST): right after the write, the user's batches with the same
fingerprint made in the last 60 s and still preparing / running are read; the OLDEST (created_at, then id) goes on, a later
one deletes itself (items cascade) and answers the older one's id with `existing: true`. A cancelled twin, the other
resolution, or one older than a minute is a new batch. Without this a second batch would exist whose every clip the
per-source claim refuses (`startUpscaleJob` step 2).

## `POST /api/bulk/generate-upscale { batchId?, itemId }` (session; `maxDuration` 300)

```jsonc
→ 200 { generationId, jobRef, usd, seconds }      // submitted; seconds = ffmpeg's length, usd = seconds × 0.003
→ 200 { generationId, skipped: true, adopted? }   // the item's generation is pending / processing / completed, or a live
                                                  // unlinked row of this clip (adopted: an orphan > 300 s, now linked)
→ 200 { skipped: true, claimed: true }            // another request holds this clip's claim
→ 428 { error: "no_atlas_key" }                   // no active key — before the claim: nothing written, no clip blamed
→ 502 { error, keyRefused: true, generationId }   // the key was refused at the submit — the clip NOT blamed, NOT linked
→ 400 { error: "bad itemId" | "bad batchId" } · 404 "item not found" / "not an upscale batch item" · 409 "batch cancelled"
→ 400 / 500 / 502 { error, generationId? }        // startUpscaleJob's refusal / failure (after the claim): the item gets
                                                  // error "submit: <error>" (+ generation_id when a row was written)
```
Order (generate-swap's, its CLAIM copied): auth → `loadUpscaleItem` (400 / 404 / 409; a `batchId` that is given must be
the item's) → the linked generation pending / processing / completed → skipped → **the key** (428, generate-wan's place:
before the claim) → **belt**: the newest pending / processing row with this `batch_id` and `params.bulk.itemId` that is
live by the settle's clock (a prediction and ≤ 45 min, or none yet and ≤ 15 min — `liveItemRow`, upscaleStart's
`liveIdentical` rule) → skipped; one older than `CLAIM_TTL` (300 s: its request is gone) is **adopted** (linked while the
item still links what was read — the per-source claim would refuse a resend anyway) → **claim**: one `UPDATE bulk_items
SET params = {…base, submitClaim: now}` where `generation_id` is what was read and `submitClaim` is null or older than
300 s, `RETURNING id` — 0 rows → `{ skipped, claimed }` → `startUpscaleJob({ body: { url: source_url, resolution },
deadlineMs, bulk: { batchId, itemId, idx } })` → success: the item `{ generation_id, error: null, params: {…base,
seconds} }` (retried once), the batch `preparing → running` (conditional). Its refusals: **428** (the key went between
the reads) → released, 428 · **"The key … was refused …"** (`isKeyRefusal`, pinned in the golden against the real words — the old "Atlas refused the key …" still matches for rows saved before 2026-10-06)
→ released, not linked, no error → 502 `keyRefused` · **409** (the same clip at this resolution already upscaling — the
Studio, another batch) → **502** (409 = "batch cancelled" to the engine) + the item's words · anything else → the item's
`submit: …` with startUpscaleJob's status. Every exit after the claim drops `submitClaim`; a throw releases it and rethrows.

### The row (additions to docs/UPSCALE.md "The row")
`batch_id` = the batch; `params.bulk = { batchId, itemId, idx }`. Everything else exactly as a Studio upscale of a `url`
(`mode "upscale"`, `params.upscale` with `sourceId: null`, `atlasUsd`, `atlasKey`, `r2_prefix generations/{user}/{id}`,
the mirror `upscaled_<res>_60fps.mp4`). Bulk upscale rows carry `batch_id`, so the Studio's Video gallery and History ›
Videos show them too (like Bulk Wan videos), and Costs groups them under their batch (priced as Atlas rows —
`useSpend.isWanRow` already takes `params.upscale`).

## Engine (`batchEngineCore.ts`, `useBatchEngine.ts`)

- `runLoop`: SKY → notice · swap → `runSwap` · **upscale → `runUpscale`** · Wan → `runWan` · else the image notice.
  Auto-resume (once per mount, preparing / running with unsettled items) covers upscale batches.
- **`runUpscale`** — ONE phase: every clip with no generation (a plain run) — plus, on a `retry` run, one whose linked
  generation failed; never one with a live generation, linked or not (`liveItemIds`) — → `POST
  /api/bulk/generate-upscale { batchId, itemId }`, `UPSCALE_SUBMIT_PARALLEL = 8`, transient `"submitting"`. 409 → stop
  quietly (cancelled) · 428 → stop, notice `WAN_NO_KEY_NOTICE`, no clip blamed · `keyRefused` → stop, notice = Atlas's
  words, no clip blamed (the clips not sent wait; Resume after a new key) · `!ok` → the item's `error = "submit: …"` ·
  `claimed` → left alone · `skipped` → linked, and one `fetchAll` after the phase · success → linked, `params.seconds`,
  and an optimistic gen `{ status: "processing", params: { upscale: { engine, resolution, fps, sourceUrl, sourceSeconds,
  usdPerSecond }, atlasUsd, creditCost: 0, bulk } }` only when Realtime has not brought the row already (a row that
  settled first is never downgraded — `mergeGen`'s rank). A done batch with real work flips back to running first.
- **Settling — traced, no extra poll.** Upscale rows are Atlas rows (`provider_job_id "atlas:<prediction>"`), so:
  the prod webhook finds them (`api/webhooks/atlas/route.ts:80`, `WAN_JOB_PREFIX + sessionId`); the engine's 6 s
  fallback (`useBatchEngine.ts:115-120`, while `hasActive()`) POSTs `/api/reconcile` → `reconcileUserGenerations`
  (`generations.ts:54-59`: `isWanRow` takes `params.upscale` rows → `settleWanGeneration`) and then `fetchAll`; the batch's
  Realtime channel (`useBatchEngine.ts:76-81`, `batch_id` guard) merges every UPDATE. The swap engine's 3 s poll exists
  for RunPod's live progress (`/api/swap/status`); an upscale has no progress to carry and no status route, and reconcile
  settles it in the same sweep as the Studio's — so none was added.
- `done`: `maybeMarkDone` as Wan. **Zip**: each done clip's `image_urls[0]` (the R2 mirror) as `<idx>.mp4` (the existing
  video path — JSZip STORE; a 50-clip 1080p batch is ≈ 1–2 GB in the tab's memory, unmeasured).
- One monitor row per clip (`groupBySource(perItem = true)`).

## Derive / data

- `batchCost(items, gens, counts, unit, balance, cancelled, wan, swap, upscale?: { usdPerSecond })` → for an upscale batch
  `unit / spent / refunded / projected = 0` and, per clip: its linked row's `params.atlasUsd` (the server's: ffmpeg's
  length × the rate), else the row's `sourceSeconds × rate`, else (not sent) the clip's own `params.seconds × the batch's
  rate` (counted in `upscaleEstimated`; unmeasured adds 0); 0 for a failed clip (Atlas bills no failed task) and, on a
  cancelled batch, for one never sent. `upscaleSeconds` = the seconds priced. `useBatchEngine().costInfo` carries it.
- `upscaleBatchView(params)` → `{ resolution, fps, engine, toolVersion, bitrate, scene, usdPerSecond, clips }` (defensive;
  null unless an upscale batch).
- `upscaleSeedOf(view, items)` → `{ upscale: BulkUpscaleSeed }` = `{ clips: [{ url, name?, seconds?, width?, height? }],
  resolution }` — sizes from the item's columns, else its params. `fetchUpscaleItems(batchId)` reads what it needs.
- `fetchBatchAggs` → an upscale batch's `atlasUsd` = Σ `params.atlasUsd` of its non-failed rows ("$x on the Atlas key",
  sent clips only) — the Wan aggregate, unchanged. Its `done` / `failed` count generations (a retried clip's earlier
  failure, or a row left by a refused key, counts in `failed`).
- ETA: `wanEtaSec(items, gens, counts, UPSCALE_SUBMIT_PARALLEL)` (the mean of the done clips).

## For the staging and the monitor (Slice U)
- Build the batch with `POST /api/bulk/batch-upscale`; `existing: true` = open that batch like a new one. Dedupe the grid by
  URL before the POST (the server refuses the same clip twice, named). The cost line: `estUpscaleBatch(clips)`.
- `BulkSeed` gained a third member: `applySeed` must handle `seed.upscale` before its Wan fallback.
- Retry on a failed clip = `retryLoop` (the only resend path, as Wan / swap); the claim keeps two tabs to one submit.

## Non-happy paths (tested: `npm run upscale:bulk-golden` §C–E offline; `design/showcase/bulk-upscale-refusals.mjs` live)
- **A batch queued twice** — the fingerprint twin read after the write: one batch; the second answer names it
  (`existing`). Golden: two racing creates → one batch, one `existing`; a replay → the same; cancelled / other resolution /
  a minute later → new. Race window left: a twin whose insert transaction started first but committed after the other's
  read (both may then survive — the per-source claim still sends each clip once).
- **A clip retried while its first submit is in flight** — the engine's `running` guard + `liveItemIds`; the server's
  belt (a live unlinked row → skipped) and claim (`claimed`). Golden D (belt young / fresh claim), E (never the live one).
- **The key dies mid-batch** — no active key → 428 before the claim (nothing written, no clip blamed; the engine stops
  with the key notice, the rest wait); a key Atlas refuses → `keyRefused` (the clip's row failed but the clip is not
  linked or blamed). Golden D + E.
- **A clip over 60 s / 200 MB** — refused at create by name (the client's measure; the HEAD's size); an unmeasured one at
  the submit, on the item, in startUpscaleJob's words. Golden B–D, live.
- **Reload mid-batch** — auto-resume (`useBatchEngine`); the old tab's requests finish and link; the new loop skips live
  rows (`liveItemIds`) and claimed clips; a request that died after its submit leaves a row the belt adopts after 300 s.
- **Two tabs on the same batch** — the claim: one Atlas submit (golden D: two racing submits → one).
- **A row settled before the engine saw its answer** — `mergeGen` never downgrades; the optimistic row is only written when
  none is there (golden E).
- **The same clip already being upscaled** (the Studio, another batch, same resolution) → 502 + the item's words, never
  409 (golden D).
- **A stamp that fails** (the prediction runs, billed) → 500; the item linked to the running row, never resent (golden D).

## Glue outside this slice's files (Fable)
- `package.json`: `"upscale:bulk-golden": "tsx scripts/upscale-bulk-golden.mts"`.
- `next.config.ts` `outputFileTracingIncludes` — both routes import `wan/media.ts` (sharp + ffmpeg-static) through
  `upscaleStart.ts`: `"/api/bulk/batch-upscale": SHARP_LINUX` and `"/api/bulk/generate-upscale":
  ["./node_modules/ffmpeg-static/ffmpeg", ...SHARP_LINUX]` (the 2026-09-26 lesson: without SHARP_LINUX the route 500s on
  Vercel at import).

## First real run (Daniel)
Queue 2–3 short clips at 720p. Check: each row completes with `batch_id` and `params.bulk`, `image_urls[0]` ends
`upscaled_720p_60fps.mp4` and HEADs on R2; the items link their rows; the batch goes done; History › Batches shows "n of m
clips upscaled · $x on the Atlas key". Prod deploy check: a logged-in `POST /api/bulk/batch-upscale {"resolution":"4k"}`
→ 400 and `POST /api/bulk/generate-upscale {"itemId":"abc"}` → 400 prove both routes load (sharp).
