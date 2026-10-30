# Bulk › Carousels — many carousels at once with Nano Banana (2026-10-04)

**What it is.** A Bulk batch of **photos × one character**: every photo becomes ONE carousel, which is the Studio's
Carousel (`docs/CAROUSELS.md`, `startCarousel`) run once per photo. Gemini reads each photo once (≈ $0.004 on the user's own OpenRouter key — PK1),
then the server sends one Nano Banana edit per planned slide (`google/nano-banana-2/edit-developer`, $0.028) on the
**user's own active Atlas key** (BYOK: nothing deducted). The face reference goes along only when the photo's face
shows. Daniel: *"make sure to make the bulk too, don't forget about bulk"*. The plan is
`opus5-changes/2026-10-04-carousel/PLAN.md` "Slice C". The designer drew only the Studio bar
(`design/handoff-image 4/CAROUSEL.md`). Bulk is the Photos screen's twin, with the Studio bar's slide-plan tiles
(`SlidePlan`, shared).

No schema change: `bulk_batches` / `bulk_items` / `generations.batch_id` stay as they are.

## Files

| file | what |
|---|---|
| `src/lib/bulkKind.ts` | `isCarouselBatch(p)` = `p.kind === "carousel"`; `isVideoBatch` stays false for it |
| `src/lib/bulkCarousel.ts` | client-safe: `CarouselBatchParams`, `CarouselItemParams`, `BulkCarouselSeed`, `MAX_CAROUSEL_PHOTOS` (50), `loadCarouselItem(admin, userId, itemId)` |
| `src/lib/bulkCarouselServer.ts` | server only: `createCarouselBatch` / `submitCarouselItem` (the two routes' cores, `{ status, body }`); pure: `readCarouselPhotos`, `liveCarouselOf`, `allKeyRefused`; `StartCarouselFn` (the boundary the golden stands in for) |
| `src/app/api/bulk/batch-carousel/route.ts` | `POST`: auth → `createCarouselBatch` |
| `src/app/api/bulk/generate-carousel/route.ts` | `POST`: auth → `submitCarouselItem` (`maxDuration` 300, budget 285 s) |
| `src/lib/bulk-handoff.ts` | `BulkSeed` gains `{ carousel: BulkCarouselSeed }`; `takeBulkSeed` reads it (a seed without a `photos` list is dropped) |
| `src/components/bulk/carouselRowView.ts` | pure: a photo's state from its slide rows (`carouselIndex`, `carouselItemView`, `carouselDisplay`, `slidesLine`, `carouselStatus`, `slideTileState`, `carouselCounts`, `isReadingFailure`) |
| `src/components/bulk/batchEngineCore.ts` | `runCarousel`, `CAROUSEL_SUBMIT_PARALLEL` (2), `carouselZipEntries`, `retrySlide`; `GEN_COLS` + `provider_job_id` |
| `src/components/bulk/useBatchEngine.ts` | auto-resume, one row per photo, the carousel cost basis, `retrySlide` |
| `src/components/bulk/bulkDerive.ts` | `itemState` reads a carousel photo from its slides; `batchCost(…, carousel?: { slides })`; `carouselEtaSec` |
| `src/components/bulk/batchData.ts` | `carouselBatchView`, `carouselSeedOf`, `fetchCarouselItems`; `aggregateGens` counts a carousels batch in photos + `slides` |
| `src/components/bulk/useBulkCarousels.ts` | the staging (photos, character, face version, plan, blockers, cost, `run()`) |
| `src/components/bulk/BulkCarouselBar.tsx`, `BulkNext.tsx` (`CarouselsScreen`), `BulkTabs.tsx`, `useBulkStaging.ts`, `PhotoGrid.tsx` (hint props), `TabNote.tsx` | the staging UI |
| `src/components/bulk/CarouselMonitor.tsx`, `CarouselItemDetail.tsx`, `CarouselBulkLightbox.tsx`, `BatchMonitor.tsx`, `BatchesPopover.tsx`, `bulkCarousel.css` | the monitor |
| `src/components/history/BatchesScope.tsx`, `src/components/board/SendToBoardChip.tsx` | History's row + Reuse; Send to Board takes the done slides |
| `scripts/carousel-bulk-golden.mts` | `npm run carousel:bulk-golden`: offline, 97 checks |
| `design/showcase/bulk-carousel-walk.mjs` | the read-only walk (46 asserts, 18 shots → `design/showcase/bulk-carousel-walk/`) |

## The params

```ts
// bulk_batches.params (kind "carousel"): written once by batch-carousel, never changed
export type CarouselBatchParams = {
  kind: "carousel";
  characterId: string; characterName: string;
  faceAssetId: string | null;   // the face version every carousel sends (the pick, else the ★ face, resolved ONCE at create)
  faceUrl: string | null;       // its picture at create (the monitor's face)
  plan: CarouselPlan;           // { styles, perStyle, counts? }: the plan every photo runs (counts = one per style, 1–6, now ≤ 2;
                                //   perStyle = the default for a style without one — Slice D, 2026-10-05)
  costPerItem: 0;               // BYOK
  photos: number;
};
// bulk_items.params of a photo (source_url = the photo; status "captioned" = ready; prompt null)
export type CarouselItemParams = { name?: string; width?: number; height?: number; submitClaim?: string; analysisUsd?: number };
export type BulkCarouselSeed = { characterId: string | null; faceAssetId?: string | null; plan: CarouselPlan;
  photos: { url: string; name?: string; width?: number; height?: number }[] };
```

## `POST /api/bulk/batch-carousel` (session; nothing spent)

```jsonc
{ "characterId": "<uuid>", "faceAssetId": "<character_assets uuid>"?,     // absent / null / "" = the ★ face
  "plan": { "styles": ["now","big","moment","pro"], "perStyle": 2, "counts"?: { "moment": 4, "pro": 1 } },
  "photos": [{ "url": "https://storage.realstagram.ai/uploads/<user>/…", "name"?, "width"?, "height"? }] }   // 1–50, each once
→ 200 { batchId, total }
→ 401 not signed in · 404 { error: "character not found" }
→ 428 { error: "no_openrouter_key", noKey: true, provider: "openrouter" }   PK1: the reader's key (the user's own), with the Atlas key check
→ 400 { error }, in this order: the plan ("Pick 1 to 4 styles (now, big, moment, pro) and 1 to 6 poses per style.") ·
      the face ("That face picture isn't Elena's" / "Elena has no face picture") · the photos ("A carousels batch needs at
      least one photo." · "Carousel batches take at most 50 photos." · "\"IMG_1.jpg\" must be one of your own files." /
      "Photo 2 must be …" (ownStoragePathError: the user's own folders) · "\"x.jpg\" is in the batch twice (photos 1 and 3)
      — each photo makes one carousel.")
→ 428 { error: "no_atlas_key", noKey: true }: after the photos, before any write
→ 500 "run supabase/phase-ac-bulk-wan.sql" (bulk_items.params missing: the batch row is deleted again)
```
Writes: `bulk_batches { user_id, name: one named photo ? its name : "n photos", total, status "preparing", params }`, then
one `bulk_items` per photo `{ batch_id, user_id, idx, source_url, width, height, status "captioned", prompt null, params
{ name?, width?, height? } }`. An items insert failure deletes the batch.

## `POST /api/bulk/generate-carousel { itemId }` (session; `maxDuration` 300)

```jsonc
→ 200 { generationId, generationIds, carouselId, usd }   // generationId = the carousel's FIRST slide row (the item's link)
→ 200 { generationId, skipped: true, adopted? }          // the photo's carousel lives / is done; or an unlinked live one
→ 200 { skipped: true, claimed: true }                   // another request holds this photo's claim
→ 428 { error: "no_atlas_key", noKey: true }             // before the claim (or startCarousel's own 428: claim released)
→ 428 { error: "no_openrouter_key", noKey, provider }    // PK1: the reader's key — before the claim / startCarousel's, released
→ 502 { error, keyRefused: true, generationIds }         // the key was refused: the photo NOT linked, NOT blamed
→ 400 bad itemId · 404 "item not found" / "not a carousels batch item" · 409 "batch cancelled"
→ 422 / 502 / … { error, generationId? }                 // startCarousel's failure: the item's error "submit: …"; a failed
                                                         // reading links the first slide (its rows show the reason)
```
Order (generate-swap's, its CLAIM copied): `loadCarouselItem` → **the linked carousel**: the linked row's
`params.carousel.id`, then every slide of that carousel. If ANY slide is pending / processing / completed → `skipped`.
If every slide failed (the reading refused, or all declined twice), the photo is sent again. → the reader configured
(500) → the active key (428) → **belt**: this item's slide rows (`batch_id` + `params.bulk.itemId`). The newest carousel
with a slide live by the settle's clock (`liveCarouselOf`: a prediction and ≤ 45 min, or none and ≤ 15 min) →
`skipped` with its first slide. One older than `CLAIM_TTL` (300 s: a dead request's) is **adopted**, i.e. linked,
because a resend would be startCarousel's 409 → **claim**: one conditional `UPDATE bulk_items SET params = {…base,
submitClaim}`, only while `generation_id` is the one read and no fresh claim exists → `startCarousel(admin, userId,
{ body: { ids: one fresh uuid per planned slide, photoUrl: source_url, characterId, faceAssetId, styles, perStyle, counts? },
deadlineMs: now + the route's budget left (epoch ms), bulk: { batchId, itemId, idx } })`.
- **ok**: the item links `generationIds[0]`, `error: null`, and the batch goes `preparing → running`. If every job came
  back failed with "The key … was refused …" (or the pre-2026-10-06 "Atlas refused the key …"), it is treated as the refusal below.
- **428** → released, 428 · **"not configured" 500 with no rows** → released, `notConfigured`.
- **`/^(?:The key ".*" was refused \(HTTP |Atlas refused the key ")/`** (`isKeyRefusal`, shared with upscale; both wordings — rows saved before 2026-10-06 keep the old one) → released, not linked, no error → 502
  `keyRefused`.
- **409** (the photo + character already in flight: the Studio, another batch) → **502**, because 409 means "batch
  cancelled" to the engine.
- **The rest** (a failed reading 422 / 502, every submit failed 502, …) → `bulk_items.error "submit: …"` +
  `generation_id = generationIds[0]` when rows were written.

Every exit after the claim drops `submitClaim`; a throw releases it and rethrows.

### The rows
Every slide row is a Studio carousel row (`docs/CAROUSELS.md`: `mode "carousel"`, `params.carousel`, `atlasUsd`
0.028, `analysisUsd` on slide 1) plus `batch_id` and `params.bulk = { batchId, itemId, idx }` (startCarousel's `bulk`).
They are Atlas rows, so they settle like the Studio's (the webhook, the reconcile, the content filter's automatic retry)
and they show in the Studio gallery / History as carousel groups too.

## Engine (`batchEngineCore.ts`, `useBatchEngine.ts`)
- `runLoop`: … · upscale → `runUpscale` · **carousel → `runCarousel`** · Wan → `runWan`. Auto-resume covers carousels
  batches.
- **`runCarousel`**: `runUpscale`'s BYOK twin with `CAROUSEL_SUBMIT_PARALLEL = 2` (each submit reads the photo and fans out
  up to 20 Atlas calls, 4 at a time). Due on a plain run: a photo with no carousel (no `generation_id`), never one with
  a live slide (`liveItemIds`, `params.bulk.itemId`). Due on Retry: also a photo whose carousel **failed** (below). A
  declined / failed slide of a read photo is never resent here: its own ↺ Retry is per slide.
  - 409 → stop quietly.
  - 428 / `noKey` → stop, `WAN_NO_KEY_NOTICE`.
  - `keyRefused` / `notConfigured` → stop with the server's words. No photo is blamed in any of these.
  - `!ok` → the item's `error`.
  - success → linked, plus optimistic slide rows (`processing`, `params.carousel` from the plan) only where Realtime has
    not brought them.
- **A photo's state = its slide rows** (`carouselRowView`): the carousel of the linked row (else its newest live one).
  - reading: every slide is pending with no sentence yet.
  - running: any slide pending / processing.
  - done: every slide is settled and the photo was read.
  - failed: every slide failed AND (the reading's words `Couldn't read the photo` OR no slide ever got a sentence).
  `bulkDerive.itemState` maps reading / running → "generating", so counts, `hasActive`, `maybeMarkDone` and
  `cancelledBreakdown` work as for every batch.
- **`retrySlide(generationId)`**: `POST /api/carousel/retry`, then the row turns `processing` in the snapshot. It is the one
  user-made move back from failed: `mergeGen` / `fetchAll` never downgrade a settled row.
- **Zip** (`carouselZipEntries`): for each photo with a done slide, `<idx>-original.<ext>` (the photo, untouched), then
  `<idx>-<style>_<n>.jpg` by idx. The idx is 1-based and 3 digits wide.

## Derive / data
- `batchCost(…, carousel: { slides })`:
  - `carouselAtlasUsd` = Σ `atlasUsd` over the batch's non-failed slide rows, + slides × $0.028 per photo not sent yet
    (0 when cancelled; counted in `carouselEstimated`).
  - `carouselReadUsd` = Σ `analysisUsd` over every slide row.
  - `carouselUsd` = the two together. `carouselSlides` = the slides priced.
- `carouselEtaSec`: per photo, the mean (first insert → last completion) of the done photos, else ⌈slides ÷ 4⌉ × 100 s;
  × ⌈remaining ÷ 2⌉.
- `aggregateGens` (History): a carousels batch counts **photos**, each by its newest carousel (running / all failed /
  done), plus `slides` (the completed slide rows). `atlasUsd` / `analysisUsd` are the usual sums.

## Staging (`useBulkCarousels.ts`, `BulkCarouselBar.tsx`, `CarouselsScreen`)
- **Photos.** As Photos: drop, pick, paste or a storage link; uploads 4 at a time; at most 50; each URL once.
- **Character.** The pick, else Studio › Carousel's draft, else the Image tab's, else the clips', else the first.
- **Face version.** Per character for this batch, seeded from `rs.carousel.draft` `facePicks`. It is sent only when it is
  not the ★ face.
- **Plan.** `DEFAULT_PLAN`, edited in `SlidePlan` (Slice B's, shared).
- **Blocked**, in the designer's order: "Add photos" · "Pick a character" · "{Name} has no face picture" · "Pick at least
  one style" · "Add your Atlas key in Settings to run carousels". The upload states follow.
- **Run column.** "8 slides / per photo · + the original", "$0.028 / slide", then "6 photos · 48 slides ≈ $1.35 · on your
  Atlas key" (rounded UP to the cent), then "+ ≈ $0.004 a photo for the reading". "Queue 6 photos ⌘⏎".
- **Seed.** `{ carousel }`: the photos replace the staged ones; the character, face and plan come back.

## The monitor (`CarouselMonitor`)
SwapMonitor's shell (header + tab note `kind="carousels"`, the aggregate bar over photos + "n slides · d declined", one
row per photo, the rail). A row shows:
- the photo → its slides as one joined group by idx. Done slides show their picture (click = the lightbox on that slide).
  Running slides show the photo blurred and drifting. Declined slides are dark with "declined"; failed ones are red. Both
  carry ↺.
- a failed reading as one red card ("Couldn't read the photo · nothing sent");
- `p-001 · name · size · sent · elapsed`, "6 of 8 slides · 1 declined · mirror selfie · face fully visible", the status;
- Retry: the photo's failed slides, or `retryLoop` when the reading failed.

Clicking a row opens `CarouselItemDetail` (the reading's facts, Kept, each slide's pose sentence + ↺ Retry, its cost).
The rail shows: the plan, the face reference, the four counts, cost (Nano Banana on the key · reading the photos, app ·
declined not billed), Download n · zip, Resume / Retry n failed, Send to Board (the done slides), Cancel, Reuse these
inputs. The lightbox (`CarouselBulkLightbox`) is MediaLightbox with the Studio's `CarouselStage` / `CarouselRail` /
`CarouselFoot`, one item per photo, the original first.

## Glue outside this slice's files (Fable)
- `next.config.ts` `outputFileTracingIncludes`: both routes import `wan/media.ts` (sharp + ffmpeg-static), through
  `upscaleStart` (`ownStoragePathError`) and `carousel/start.ts`. Add `"/api/bulk/batch-carousel": SHARP_LINUX` and
  `"/api/bulk/generate-carousel": ["./node_modules/ffmpeg-static/ffmpeg", ...SHARP_LINUX]`; A2's `/api/carousel` and
  `/api/carousel/retry` need the same. This is the 2026-09-26 lesson: without them the route 500s on Vercel at import.

## First real run (Daniel)
Queue 2 photos with the default plan. Check:
- every slide row carries `batch_id` + `params.bulk`;
- the items link their first slide;
- the monitor goes reading → "n of 8 slides" → done;
- the zip holds `001-original.jpg`, `001-now_1.jpg`, …;
- History › Batches reads "2 of 2 photos · 16 slides · $0.45 · Atlas key".
