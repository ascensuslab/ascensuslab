# Bulk › Photos — bulk swaps with Qwen 2.1 BFS (2026-09-29)

> **Successor (AR3, 2026-10-24):** Bulk is retired (Hairline U8); its photos × one character now live as Trending's
> `Recreate {n} with Qwen…` on a profile's posts — ONE run of `builtin:image` with `items` (docs/TRENDING.md "Recreate (AR3)").

**What it is.** A Bulk batch of **photos × one character**: every photo becomes one swap (the
character's head, body and expressions onto the photo, 1–3 images per photo — 1–4 until 2026-09-29: a ×4
at 1.4 MP ran past the worker's 900 s and failed at sampling) — the Studio's
one-click path (`docs/SWAP_QWEN21.md`) run once per photo. Gemini writes each photo's prompt on the
server from the batch's **Notes** (`task`), then the graph goes to RunPod. **App spend** (the app's
RunPod account + OpenRouter), no credits, not BYOK: ≈ $0.043–0.064 per image + ≈ $0.01 of Gemini per
photo.

Slices: **server + engine** (bulk-i, this doc — `opus5-changes/2026-09-29-swap/bulk-i/`) · the Bulk
**staging** UI (bulk-j: `useBulkStaging.ts`, `BulkBar.tsx`, `BulkNext.tsx`, `PhotoGrid.tsx`,
`bulk-handoff.ts`) · the **monitor** (bulk-k — "The monitor (as built)") · **per-photo overrides**
(bulk-l — "Overrides (per photo)" at the end: a photo's own clothing / notes).

## Files

| file | what |
|---|---|
| `src/lib/bulkKind.ts` | `isSwapBatch(p)` = `p.kind === "swap"`; `isVideoBatch` stays false for it |
| `src/lib/bulkSwap.ts` | client-safe: `SwapBatchParams`, `SwapItemParams`, `BulkSwapSeed`, `MAX_SWAP_PHOTOS` (50), `SWAP_PROMPT_SEC` (20), `swapGradedUrls(gen)`, `loadSwapItem(admin, userId, itemId)` |
| `src/lib/bulkSwapServer.ts` | server only: `createSwapBatch` / `submitSwapItem` — the two routes' cores (checks, claim, writes), `{ status, body }` answers |
| `src/app/api/bulk/batch-swap/route.ts` | `POST` — auth → `createSwapBatch` |
| `src/app/api/bulk/generate-swap/route.ts` | `POST` — auth → `submitSwapItem` (`maxDuration` 300) |
| `src/lib/swapStart.ts` | `startSwapJob` gains `megapixels`, `refsOverride`, `bulk` |
| `src/lib/swapSlots.ts` | `resolveSwapSlots` gains `refsOverride` (`SwapRefsOverride`) |
| `src/components/bulk/batchEngineCore.ts` | `runSwap`, `pollSwap`, `hasLiveSwap`, `SWAP_SUBMIT_PARALLEL` (8), `SWAP_POLL_MS` (3 000), the swap zip |
| `src/components/bulk/useBatchEngine.ts` | auto-resume, one row per photo, the swap cost, the 3 s poll timer |
| `src/components/bulk/bulkDerive.ts` | `batchCost(…, swap)` → `swapUsd` / `swapGpuUsd` / `swapPromptUsd` / `swapEstimated`; `swapEtaSec` |
| `src/components/bulk/batchData.ts` | `swapBatchView`, `swapSeedOf`; `fetchBatchAggs` → `images`, `swapUsd` per batch |
| `src/components/history/BatchesScope.tsx`, `bulk/BatchesPopover.tsx` | a photos row: "n of m photos · k images", the app's spend, Reuse (enabled by bulk-k) |
| `scripts/swap-bulk-golden.mts` | `npm run swap:bulk-golden` — the pure parts (35 checks) |

No schema change: `bulk_batches` / `bulk_items` / `generations.batch_id` as they are.

## The params

```ts
// bulk_batches.params (kind "swap") — written once by batch-swap, never changed
export type SwapBatchParams = {
  kind: "swap";
  characterId: string; characterName: string;
  /** SNAPSHOT at create (resolveSwapSlots ran once): the pictures every photo uses */
  refs: { head: string; body: string; expressions: string; clothing?: string; extras?: string[] };
  refAssets: { face: string; body: string; expressions: string };   // the asset ids that ran
  outfitId: string | null;       // the wardrobe outfit whose picture is refs.clothing
  task: string;                  // the Notes, ≤ 2 000, may be ""
  steps: number;                 // the staging sends 20–80 by 5; the server takes /api/swap's 4–200
  batch: 1 | 2 | 3;              // images PER PHOTO (a batch made before the cap may hold 4: refused at submit)
  seed: number | null;           // null = a random seed per photo, rolled at submit
  lutStrength: number;           // 0.3 (the template's, frozen)
  megapixels: number;            // 1.4 (the template's, frozen)
  costPerItem: 0;                // app spend, no credits
  photos: number;
};
// bulk_items.params of a photo (source_url = the photo; status "captioned" = ready to submit; prompt null)
export type SwapItemParams = { name?: string; width?: number; height?: number; seed?: number; submitClaim?: string;
  overrides?: { outfitId?: string | null; clothingUrl?: string; task?: string } };   // bulk-l — see "Overrides (per photo)"
```
`params.seed` on an item = the seed of its last successful submit (the row's `params.swap.seed` is
the truth per attempt). `width` / `height` are also in the item's columns.

## `POST /api/bulk/batch-swap` (session; nothing spent)

```jsonc
{ "characterId": "<uuid>",
  "photos": [{ "url": "https://storage.realstagram.ai/…", "name": "IMG_1.jpg"?, "width": 1080?, "height": 1350?,
               "overrides": { "outfitId": "<wardrobe uuid>" | null?, "task": "<this photo's notes>"? }? }],  // 1–50
  "task": "<the Notes>"?,          // ≤ 2 000, default ""
  "steps": 60?, "batch": 2?,       // defaults 80 / 1 (the template's)
  "seed": 23?,                     // absent / null = random per photo
  "outfitId": "<wardrobe uuid>"?,  // absent / null / "" = no clothing ref (the Image tab's rule, NOT Wan's default outfit)
  "extraUrls": ["https://storage.realstagram.ai/…"]?,   // ≤ 5
  "refAssets": { "body": "<character_assets uuid>" }? } // a picked version per role, as POST /api/swap
→ 200 { batchId, total }
→ 401 not signed in · 404 { error: "character not found" }
→ 400 { error }  — in this order: refAssets shape ("refAssets must be an object of up to 3 picture ids
                  (face, body, expressions).") · outfitId / extraUrls types · the batch, before anything is
                  read ("batch must be a number." · "Batch takes 1 to 3 images — ×4 runs past the worker's
                  900 s limit and fails." · "Batch must be a whole number from 1 to 3.") · no photos / > 50 ("Photo
                  batches take at most 50 photos.") · a photo not ours ("\"IMG_1.jpg\" must be one of your
                  uploaded files." / "Photo 2 must be …") · a photo's overrides' shape ("Photo 2: the overrides
                  must be an object." / "…: that outfit must be a wardrobe id or null." / "…: the notes must be
                  text." / "…: the notes are 2,001 characters; swap takes at most 2,000.") · resolveSwapSlots' words, exactly as POST
                  /api/swap ("That body picture isn't Aria's", "Aria has no face picture yet — …",
                  "outfit not found", "An extra picture is not in our storage.", …) · the notes ("The
                  notes are 2,001 characters; swap takes at most 2,000.") · "seed / batch / steps must be
                  a number." · the ranges (the graph on a stand-in prompt: "Steps must be a whole number
                  from 4 to 200.", "Seed must be …") · the photos'
                  own outfits, ONE wardrobe read ("Photo 2: That outfit is not in your wardrobe." · "Photo 2:
                  The outfit picture is not in our storage.")
→ 500 { error }  swap not configured (names RUNPOD_API_KEY / RUNPOD_SWAP_ENDPOINT / OPENROUTER_API_KEY;
                  nothing written) · "run supabase/phase-ac-bulk-wan.sql" (bulk_items.params missing: the
                  batch row is deleted again) · a database error
```
Writes: `bulk_batches { user_id, name, total, status: "preparing", params: SwapBatchParams }` — `name`
= the photo's name for a one-photo batch, else "n photos" — then one `bulk_items` row per photo
`{ batch_id, user_id, idx, source_url, width, height, status: "captioned", prompt: null, params:
{ name?, width?, height?, overrides? } }`. An items insert failure deletes the batch.

## `POST /api/bulk/generate-swap { itemId }` (session; `maxDuration` 300)

```jsonc
→ 200 { generationId, jobRef, seed, usd }      // submitted; seed = what ran; usd = estSwapUsd(steps, batch)
→ 200 { generationId, skipped: true }          // the item's generation is pending / processing / completed,
                                               // or a live unlinked one exists for it (another request)
→ 200 { skipped: true, claimed: true }         // another request holds this photo's claim
→ 400 { error: "bad itemId" } · 404 "item not found" / "not a photos batch item" · 409 "batch cancelled"
→ 500 { error, notConfigured: true }            // RunPod / OpenRouter missing — before the claim, nothing written
→ 400 / 422 / 500 / 502 { error, generationId?, refused? }   // startSwapJob's refusal / failure (after the claim):
                                               // the item gets error "submit: <error>" (+ generation_id when a row
                                               // was written); 422 = Gemini refused (refused: true)
```
Order (generate-wan's, with its CLAIM copied exactly): auth → `loadSwapItem` (400 / 404 / 409) → the
linked generation pending / processing / completed → skipped → swap configured (500 `notConfigured`)
→ **belt**: a pending / processing generation with this `batch_id` and `params.bulk.itemId`, created
within `CLAIM_TTL` (300 s) → skipped → **claim**: one `UPDATE bulk_items SET params = {…base,
submitClaim: now}` where `generation_id` is what was read and `submitClaim` is null or older than
300 s, `RETURNING id` — 0 rows → `{ skipped, claimed }` → `startSwapJob` (one-click):
`characterId`, `canvasUrl` = `source_url`, `task`, `seed` = the batch's or `null` (startSwapJob rolls
it: `params.swap.seedRandom`), `batch` / `steps` / `lutStrength` / `megapixels` from the batch,
`refAssets` = the snapshot's ids, `refsOverride` = the snapshot's URLs (clothing + extras
included), `bulk: { batchId, itemId, idx }`, `deadlineMs` = the route's 285 s less what has passed →
success: the item `{ generation_id, error: null, params: {…base, seed} }` (retried once), the batch
`preparing → running` (conditional) · failure: `{ error: "submit: …", generation_id?, params: base }`.
Every exit after the claim drops `submitClaim`; a throw releases it and rethrows. **startSwapJob's
409** ("stopped before it reached RunPod") **is answered 502**: 409 means "batch cancelled" to the
engine. A character deleted since the batch was made → 400 "character not found" on the item (the
swap row needs the character's folder). A batch made at ×4 before the cap (2026-09-29) → 400 on each photo,
before anything is read or spent: "submit: Batch takes 1 to 3 images — ×4 runs past the worker's 900 s limit
and fails." (startSwapJob step 1b; Reuse brings it back into the staging as ×3).

### The row (additions to docs/SWAP_QWEN21.md "The row")
`batch_id` = the batch; `params.bulk = { batchId, itemId, idx }`; `params.swap.megapixels` (when
given); `r2_prefix` stays `characters/{user}/{character}/swaps/{id}`. Everything else as a Studio
one-click row (`mode "swap"`, `params.swap.refs` / `refAssets` / `task` / `seedRandom`,
`params.promptMeta`, `params.progress` while in flight, `swapOutputs` / `gpuSeconds` on completion).

### `refsOverride` (startSwapJob → resolveSwapSlots)
```ts
export type SwapRefsOverride = { head: string; body: string; expressions: string;
  clothing?: string | null; outfitId?: string | null; extras?: string[] };
```
A batch's snapshot, by URL, every URL checked `isOwnStorageUrl`. Sent with `refAssets` naming all
three roles (else 400 "A snapshot of the pictures needs the id of every picture."). Per role: the id,
when still THIS character's asset of that role, runs that asset; an id no longer found (a picture
removed since — R2 files stay) runs the snapshot's URL under its old id. The clothing and extras are
the snapshot's URLs as they are — `outfitId` / `extraUrls` are ignored and the wardrobe is not read
(an outfit deleted since still runs its picture). Gemini and the graph see the same slots.

## Engine (`batchEngineCore.ts`, `useBatchEngine.ts`)

- `runLoop`: SKY → notice · **swap → `runSwap`** · Wan → `runWan` · else the image notice.
  Auto-resume (once per mount, preparing / running with unsettled items) now covers swap batches.
- **`runSwap`** — ONE phase: every photo with no generation (a plain run) — plus, on a `retry` run,
  one whose linked generation failed; never one with a live generation, linked or not
  (`liveItemIds`) — → `POST /api/bulk/generate-swap`, `SWAP_SUBMIT_PARALLEL = 8`, transient
  `"submitting"`. 409 → stop quietly (cancelled) · `notConfigured` → stop, notice = the server's
  words, no photo blamed · `!ok` → the item's `error = "submit: …"` · `claimed` → left alone ·
  `skipped` → linked, and one `fetchAll` after the phase · success → linked, `params.seed`, and an
  optimistic gen `{ status: "processing", params: { swap: { seed, batch, steps }, bulk } }` only when
  Realtime has not brought the row already. A done batch with real work flips back to running
  first (Wan's rule).
- **Settle**: the 6 s FALLBACK reconcile (settles swap rows, writes `params.progress`) + **`pollSwap`**
  every `SWAP_POLL_MS` (3 s) while `hasLiveSwap()`: `GET /api/swap/status?ids=` for the batch's
  pending / processing swap rows, ≤ 20 a call (the submitted ones first, rotating through them when
  more than 20 run; rows still writing their prompt fill the rest). The answer's status / progress
  → `gens[id].params.progress` (none → dropped); a completed / failed row → read again whole and
  `mergeGen`. One call at a time.
- `done`: `maybeMarkDone` as Wan (every item settled → PATCH done, once).
- **Zip**: the GRADED images only — `swapGradedUrls` (params.swapOutputs prefix "output", else the
  first `params.swap.batch` of `image_urls`, else the first half) — named `<idx>-<n>.png`
  (`001-1.png`, `001-2.png`, …; idx 1-based, 3 digits, like the other batches).
- One monitor row per photo (`groupBySource(perItem = true)`: the same photo twice = two swaps).

## Derive / data

- `batchCost(items, gens, counts, unit, balance, cancelled, wan, swap?: { steps, batch })` → for a
  photos batch `unit / spent / refunded / projected = 0` and `swapUsd = swapGpuUsd + swapPromptUsd`:
  per photo, its linked generation's `gpuSeconds × $0.00044` once completed with them (exact), else
  `estSwapUsd(steps, batch)` (counted in `swapEstimated`); 0 for a failed photo and, on a cancelled
  batch, for one never sent; Gemini = Σ `params.promptMeta.usd` over EVERY generation of the batch
  (a retried photo's earlier attempts were written and paid). `useBatchEngine().costInfo` carries it.
- `swapEtaSec(items, gens, counts, { steps, batch }, lanes)` — mean elapsed (created → completed:
  Gemini + RunPod) of the done photos, else `estSwapSeconds(steps, batch) + 20`, ×
  ⌈remaining ÷ lanes⌉ (pass `SWAP_SUBMIT_PARALLEL`); null when nothing remains.
- `swapBatchView(params)` → `{ characterId, characterName, task, steps, batch, seed, photos, refs,
  refAssets, outfitId, lutStrength, megapixels }` (defensive; null unless a swap batch).
- `swapSeedOf(view, items)` → `{ swap: BulkSwapSeed }` = `{ characterId, photos: [{ url, name?,
  width?, height?, overrides? }], task, steps, batch, seed, outfitId, outfitUrl (= refs.clothing), extraUrls,
  refAssets }` — sizes from the item's columns, else its params; the same photo twice stays twice;
  `overrides` = the photo's own clothing / notes (bulk-l, "Overrides (per photo)").
  Structurally assignable to the staging's `BulkSwapSeedBody` (bulk-handoff.ts).
- `fetchBatchAggs` → per swap batch `images` (Σ graded images of the completed rows) and `swapUsd`
  (the app's spend so far: completed rows' GPU + every row's Gemini — no estimate for what runs).

## For the staging slice
- Build the batch with `POST /api/bulk/batch-swap` (the body above); then the same
  `activeBatchId` / `rs.lastBatchId` handling as the Wan run.
- The seed: the server side exports **`BulkSwapSeed`** (`src/lib/bulkSwap.ts`; bulk-i did not edit
  `bulk-handoff.ts`). The staging slice typed its own `BulkSwapSeedBody` in `bulk-handoff.ts` (all
  fields optional, the same names + `outfitUrl`); `BulkSwapSeed` is assignable to it, so
  `swapSeedOf(…)` → `{ swap }` fits its `BulkSeed` union as is. `refAssets` carries all three ids as
  they ran: drop an id whose picture is gone and treat one equal to the current ★ default as no
  pick (the Image tab's `restoreRefPicks` rule).
- Cost line before the run: `photos × (estSwapUsd(steps, batch) + ≈ $0.01 Gemini)`.

## For the monitor slice
- A photos batch opens `/bulk/{id}`, which still mounts the OLD image monitor (`BatchMonitor` falls
  through to it) — the engine already runs, polls and zips it; the monitor needs its own view
  (`swapBatchView`, `isSwapBatch`).
- Per photo: `transient "submitting"` for ≈ 25 s (Gemini + submit) → the row `pending` with
  `params.progress.phase === "writing prompt"` (Realtime; not yet linked — `liveItemIds`) →
  `processing` without progress (queued at RunPod / a cold worker) → `processing` with the worker's
  progress → `completed` (`swapGradedUrls` for the images; `image_urls[0]` is the first graded one)
  or `failed` (`gen.error`; a refusal before any row: `item.error` "submit: …").
- `itemState` maps processing → "generating", pending → "queued" (no change); the progress detail is
  in `gens[id].params.progress` (`SwapProgress`; the Studio's `tickState` / `swapFailedAt` can be reused).
- Cost card: `costInfo.swapUsd` (≈ when `swapEstimated > 0`), split `swapGpuUsd` (RunPod) /
  `swapPromptUsd` (Gemini). ETA: `swapEtaSec(…, SWAP_SUBMIT_PARALLEL)` (the generic `timing.etaSec`
  hides until 3 done).
- Retry = `retryLoop` (each resend = a new Gemini prompt + RunPod job); Resume / auto-resume never
  resend a failed photo. A notice comes from `notConfigured`.
- Reuse: History's row has Reuse disabled ("reusing a photos batch isn't wired yet"); wire it with
  `sendBulkSeed(swapSeedOf(swapBatchView(b.params)!, items))` once `BulkSeed` has `swap` — the items
  need `source_url, width, height, params` (`fetchWanItems` reads only `source_url, params`).
- Bulk swap rows carry `batch_id`, so the Studio's Image gallery shows them too (like Bulk Wan
  videos in the Video gallery), and Costs groups them under their batch (priced as image rows:
  `gpuSeconds × $0.00044`; Gemini's `promptMeta.usd` is not counted there — see SWAP_QWEN21 "NOT here yet").

## The monitor (as built — bulk-k, 2026-09-29)

`/bulk/{id}` of a photos batch mounts **`SwapMonitor`** (`BatchMonitor`: `swapBatchView(params)` → under
`PhoneGate` — desktop only, like Bulk staging). WanMonitor's structure and words:

| file | what |
|---|---|
| `src/components/bulk/SwapMonitor.tsx` | header (+ `TabNote kind="photos"`), aggregate bar + counts + "about N min left" (`swapEtaSec`, `SWAP_SUBMIT_PARALLEL`), one row per photo, the batch rail |
| `src/components/bulk/SwapItemDetail.tsx` | a photo's detail in the rail (row click; the row again / Esc / "← Batch" back) |
| `src/components/bulk/SwapBulkLightbox.tsx` | MediaLightbox, one item per photo: the Studio's `SwapCompare` strip + `SwapRail` / `SwapFoot` |
| `src/components/bulk/swapRowView.ts` | pure: `photoGen` / `photoState` / `photoStatus` / `photoCounts` / `photoJob` (a photo as a feed Job, the snapshot filling an optimistic row) / `photoFailedAt` + the last phase seen (`notePhases`) |
| `src/components/studio/SwapRailParts.tsx` | `SwapRail` / `SwapFoot` / `swapInputs` / `swapTag`, moved out of `studio/Lightbox.tsx` unchanged |
| `src/lib/studio-handoff.ts` | `sendStudioCanvas(url)` — a picture → Studio › Image's canvas (`rs.image.draft` + `rs.bar.mode`) |

- **A photo's row**: the photo → its result — running: the Studio's ticks card (`TicksRow`, `swapTintStage`,
  `GenTint` in the neutral tones; 12 ticks in the 54 px tile, 40 grown; `tickState(params.progress)`,
  "writing prompt" = the fast sweep; `title` = `swapTooltip`) · done: the graded images as ONE joined group
  (`BatchPic`: 3 px joins, 4 px inner corners, outer 12 px / 14 px grown) · failed: the red card ("failed at
  <stage>" + the reason + Retry once grown; "failed" in the 54 px tile) — then `p-001 · name · size`,
  `sent HH:MM · m:ss`, line 2 (the stage + time left / the written prompt / "failed at <stage> · reason"),
  the status (`queued` · `writing prompt` · `queued at RunPod` · `generating` · `done` · `failed`),
  **Reuse source** (the photo → Studio › Image's canvas) and **Retry** (`retryLoop`).
- **States** (`photoState`): no generation → unsent; the loop's submit or a row writing its prompt → writing
  (the unlinked live row of a submit in flight counts: `params.bulk.itemId`); in flight with no progress →
  queued (at RunPod); a worker phase → running. **Counts**: running = sent and not settled, queued = not sent
  ("never sent" once cancelled). **"failed at <stage>"**: the last phase this tab saw (a settled row drops its
  progress), else the Studio's rule ("writing prompt" for a row with no prompt); none for a refusal before any row.
- **Rail**: character (live thumbnail) · "80 steps · ×2 per photo · seed n | random seed" · the pictures every
  photo uses (@Image2–5 + extras, originals in a new tab) · the notes · four counts · cost (RunPod GPU, ≈ with
  "n photos still estimated" · Prompt enhance · "k failed · GPU time used" — their `gpuSeconds` · Projected /
  Total) · Download n · zip (n = graded images) · Resume / Retry n failed · Send to Board (every graded image,
  `SendToBoardChip`) · Cancel batch · **Reuse these inputs** (`sendBulkSeed(swapSeedOf(view, items))` → `/bulk`).
- **Lightbox**: 1–n pick an output, 0 the original, ↑ ↓ the strip, C Compare; Reuse as canvas (the picked
  output → Studio); **Run again = the Studio's own** (`/?reuse=<row>`: this photo's exact inputs in Studio ›
  Image, a new seed when the batch rolled one); R = Run again.
- **History › Batches**: a photos row's Reuse is enabled (`fetchSwapItems` → `swapSeedOf` → `/bulk`).

## Overrides (per photo) (as built — bulk-l, 2026-09-29)

R8's per-clip looks (docs/CHARACTERS_BULK_WAN.md "Per-clip outfit / background in Bulk") for photos: the batch's
Clothing and Notes stay the defaults; any photo may carry its own clothing (a wardrobe outfit, or none) and its own
notes. The extras, the character and its pictures, steps / batch / seed stay batch-wide. No migration:
`bulk_items.params.overrides`.

**Body** (`POST /api/bulk/batch-swap`): `photos[i].overrides = { outfitId?, task? }` — absent / null `overrides` =
none. `outfitId` absent = the batch's clothing · `null` = no clothing for this photo (its own clothes stay) · an id =
that wardrobe OUTFIT of the user's. `task` absent = the batch's notes · a string ≤ 2 000 = this photo's (the staging
never sends a blank one: a blank field = the batch's). Checked before anything is written: the shapes right after the
photos (`readPhotoLooks`; "Photo n: …" = the grid's p-00n, since a name may repeat), then every id named in ONE read of
the user's wardrobe (`listWardrobeItemsByIds` → `resolvePhotoLooks`, like batch-wan's `resolveClipLooks`): not the
user's outfit (another user's, unknown, a background) → 400 "Photo n: That outfit is not in your wardrobe."; its
picture off our storage → 400 "Photo n: The outfit picture is not in our storage." Both pure, in
`src/lib/bulkSwapServer.ts`.

**Item** (`SwapItemOverrides`, `src/lib/bulkSwap.ts`): `params.overrides = { outfitId?: string | null; clothingUrl?:
string; task?: string }` — only the keys the photo set; `clothingUrl` = the outfit's picture resolved at create (a
SNAPSHOT like the batch's refs: a wardrobe edit or delete later never changes the batch), present exactly when
`outfitId` is an id. `swapItemOverrides(params)` reads it defensively (an id without its picture is dropped → the
batch's); `swapItemEffective(params, { task, clothing, outfitId })` = what the photo runs with + `taskOwn` /
`clothingOwn`. The batch params are unchanged (their clothing / task are the defaults).

**Submit** (`submitSwapItem`): `task` = the item's own, else the batch's; `refsOverride.clothing / outfitId` = the
item's own picture (or null = none), else the batch snapshot's — so Gemini and the graph see the same slots (a photo
without clothing has its extras from <image5>). The link / failure writes keep `params.overrides` (`base` carries
them). The row records what ran as always (`params.swap.task`, `params.swap.refs.clothing`, `params.swap.outfitId`).

**Seed** (`swapSeedOf`): `photos[i].overrides = { outfitId?, outfitUrl? (= clothingUrl), task? }`;
`BulkSwapSeedBody.photos[i].overrides` (bulk-handoff.ts) takes it; the staging's `seedPhotoOverride` restores it (the
library's picture when the wardrobe has the id, else the seed's `outfitUrl`; a blank task = none).

**Staging** (`useBulkPhotos.ts`, `PhotoGrid.tsx`, `BulkPhotoBar.tsx`, `BulkNext.tsx`, `ImageRefsGrid.tsx`):
- `overrides: Record<stagedPhotoId, PhotoOverride>` — `PhotoOverride = { outfit?: WardrobePic | null; task?: string }`
  (`PHOTO_OVERRIDE0 = {}`; the outfit's picture kept with its id so a tile shows it before / without a wardrobe read);
  `setPhotoClothing(ids, pic | null | undefined)` (undefined = back to the batch's), `setPhotoTask(id, text)` ("" =
  the batch's); `looks[id]` = `{ clothing, clothingOwn, task, taskOwn }` (`photoLookOf`); a removed photo drops its
  override, Clear all drops them all. `swapBatchBody(…, overrides)` sends `photos[i].overrides` only when set
  (`photoOverrideBody`).
- **The grid selects** like the clips grid (`useRangeSelect`): click = that photo alone (again = none), ⌘/ctrl-click
  toggles, shift-click = a range, ⌘A = all, Esc or a click on the empty grid = none; the `--select` ring. Each tile:
  "own notes" when it has its own notes; its clothing bottom-right as a 26 px thumb (own = full, the batch's = 55 %,
  none = nothing).
- **The bar edits the selection**: More references gets a scope line — "every photo" (+ "· 2 use their own") /
  "for p-003" / "for 4 selected photos" (--text) — and the Clothing tile shows the selection's: its own picture (no
  on / off switch; ✕ = none for them), the batch's at 55 % with a "batch’s" badge, "No clothing · + pick", or "Mixed ·
  pick to set all"; a pick in the wardrobe finder = their own, its None = none for them, "Batch’s" at the scope line's
  end = back to the batch's. The extras stay batch-wide. Nothing selected = the batch's clothing with its switch.
- **ONE photo selected**: the stack shows THAT photo as the canvas card (Studio › Image's `PhotoCard`, tag "Photo",
  label "p-003 · name") + "1 selected · Batch’s"; the Notes read "Notes for the prompt · p-003" and edit its own
  notes (placeholder "Batch’s: <the batch's notes>"; "Batch’s" in the heading clears them). **Several**: the 2×2
  minis of the selection + "4 selected · Batch’s"; the Notes are disabled ("Select one photo to edit its notes").
  **None**: the batch's minis, "Notes for the prompt · every photo" (+ "n own"). "Batch’s" in the stack / Esc = the
  batch view (Esc: the picker, then the pinned references, then the selection).
- The Notes heading is **"Notes for the prompt"** in the photos bar and in Studio › Image's bar (Daniel: "notes looks
  like it won't be appended").

**Monitor**: `swapRowView.photoLook(item, view)` = the effective task / clothing per row; the snapshot an unsent or
optimistic row is completed from uses them (`swapDefaults`); a row that ran keeps its own `params.swap`. A row whose
photo has its own clothing or notes leads line 2 with the notes it runs (its own at --text, else the batch's) and —
when any photo of the batch has its own clothing — a column beside the photo shows it (the picture + "own"; a dashed
box = none for it). The rail counts "n photos have their own notes · m their own clothing". `SwapItemDetail` "Inputs
used": the notes and the clothing that ran, "· this photo’s own" when they were; the @Image5 thumb is the one that ran.

Gates: `npm run swap:bulk-golden` (56 checks, +21: shapes, the resolve, the item winning, the monitor view, the body,
the seed round trip) · the offline harness (`opus5-changes/2026-09-29-swap/bulk-l/`, 74/74 incl. bulk-i's sections
1–10) · the walk `design/showcase/bulk-overrides-walk.mjs`.
