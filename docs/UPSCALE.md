# Upscale — BytePlus's video upscaler on Atlas (the Studio's third mode)

_2026-09-30. Plan: `opus5-changes/2026-09-30-upscale/PLAN.md`. Server as built (Slice S); the Studio's Upscale bar is Slice U._

Daniel: *"add an upscaler option for video. Our winner was BytePlus 720p/60fps. Just add BytePlus with 720p and
1080p, 60 fps."* The working recipe is `~/Projects/SCRIPTS/video_upscale.sh` (byteplus branch). No prompt, no
Gemini, no migration: the mode and the settings live in existing columns.

## What runs
| | |
|---|---|
| Model | `byteplus/video/upscaler` on Atlas Cloud, on the **user's own active Atlas key** (BYOK, like Wan) |
| Fixed for v1 | engine byteplus · `tool_version` standard · `bitrate_level` high · `scene` common · `fps` 60 (`UPSCALE_FIXED`, `src/lib/atlas.ts`) |
| The one choice | `resolution` **720p \| 1080p** = the output's SHORT side (measured: 480×854 → 720×1278 / 1080×1918) |
| Price | **$0.003 per second of output** (Atlas model page, 2026-09-30), either resolution; the output is as long as the source |
| Input | a video on OUR storage — a finished video row (`sourceId`) or a file in the user's own folders (`url`); ≤ 200 MB, ≤ 60 s, MP4/MOV/WebM with a picture track |

## The Atlas request (golden: `npx tsx scripts/upscale-golden.mts`)
`POST https://api.atlascloud.ai/api/v1/model/generateVideo` (bearer = the user's key):
```json
{"model":"byteplus/video/upscaler","video_url":"https://storage.realstagram.ai/…/output_0.mp4","tool_version":"standard",
 "resolution":"720p","bitrate_level":"high","scene":"common","fps":60}
```
+ `"webhook_url": "https://www.realstagram.ai/api/webhooks/atlas"` last, in prod (`ATLAS_WEBHOOK_BASE_URL`; none locally).
Answer `{data:{id}}`; `GET /model/prediction/{id}` → `data.status` + `data.outputs[0]` (an mp4 URL, Atlas's storage, ≈ 24 h).
The body is deep-equal — key order included — with the recipe's own jq output (fixtures `scripts/fixtures/upscale/`,
and the recipe's filter run live when it is on the machine). `video_url` is our storage URL as it is — Atlas's model page:
*"Must be a publicly accessible HTTP(S) URL … BytePlus fetches the video before processing"*. **Unverified until the first
real run**; if BytePlus cannot fetch our storage, flip `UPSCALE_VIA_ATLAS_UPLOAD` in `src/lib/upscaleStart.ts` (the
temp copy is uploaded with `uploadMedia` first — wanStart's proven path).

## `POST /api/upscale` (`src/app/api/upscale/route.ts` → `startUpscaleJob`, `src/lib/upscaleStart.ts`)
Body `{ id?, resolution: "720p"|"1080p", sourceId? | url? }` — exactly one source; `id` = the optimistic card's UUID
(the row goes in under it, so the Realtime INSERT lands on the card). Answer
`{ generationId, jobRef, usd, seconds, job }` — `job` = the row as the feed's Job (`rowToJob`). No GET (the feed follows
the row; the cost line is `estUpscaleUsd` on the client). Order, refusing before anything is written:

| step | refusal |
|---|---|
| session | 401 `not signed in` (middleware) |
| body (`readUpscaleBody`) | 400: `Resolution must be 720p or 1080p.` · `Send exactly one source…` · `sourceId must be a generation id.` · `Send the video to upscale as…` |
| source: `sourceId` | 404 `That video was not found.` (unknown, another user's, archived) · 400 `…failed; there is no video…` · 400 `…hasn't finished yet…` · 400 `That result isn't a video…` (a picture output) |
| source: `url` (`ownStoragePathError`) | 400 `The video must be one of your own files.` — our origin, `uploads\|generations\|characters\|wardrobe/<the user's id>/…`, no `..`, `?`, `#`, `%2F`, empty segment, credentials |
| the same upscale in flight (source URL + resolution; archived rows count) | 409 `This video is already being upscaled to 720p. Wait for that one to finish.` |
| the key | 428 `no_atlas_key` (as `/api/video`) |
| the video, downloaded + ffmpeg-probed | 400: `could not be fetched (HTTP 404)` · `more than 200.0 MB` · `must be an MP4, MOV or WebM video` · `no picture track` · `The video is 61.0 s. Upscale takes at most 60 s — trim it first.` |
| insert (id taken = a replayed POST) | 409 `that upscale was already sent` |
| the claim (two identical clicks racing both passed the pre-check) | the OLDER row goes on; the later one deletes its own row → 409 (same words) |
| submit refused | the row **fails** → 502 + `generationId`; a 401/403: `The key "<name>" was refused (HTTP 401); nothing was generated. Check it under Settings › Keys.` (the words since 2026-10-06 — the provider is never named) |
| stamp fails twice | the prediction runs (billed): row left alone → 500 naming the prediction (the Wan rule) |

## The row
`generations`: `mode "upscale"`, `model "byteplus/video/upscaler"`, `endpoint/sampler_backend "atlas"`, `prompt ""`,
`provider_job_id "atlas:<prediction>"` (Wan's `WAN_JOB_PREFIX`, **reused on purpose**: the webhook finds rows by
`"atlas:" + session_id` and reconcile by `isWanRow` — a sibling prefix would need both changed for nothing), `atlas_key_id`,
`character_id` = the source row's (null for a `url`), `r2_prefix` = the upscale's OWN folder
(`characters/{user}/{character}/videos/{id}` or `generations/{user}/{id}` — the source's folder is never written).
`params`:
```
upscale: { engine:"byteplus", toolVersion:"standard", resolution, fps:60, bitrate:"high", scene:"common",
           sourceId, sourceUrl, sourceSeconds, usdPerSecond:0.003 }
atlasUsd (= sourceSeconds × 0.003), atlasKey {id,name,last4}, creditCost 0, width/height (nominal), characterId?
+ on settle: settledBy "webhook"|"reconcile", settledAt
```
Done: `image_urls = ["https://storage.realstagram.ai/<r2_prefix>/upscaled_<res>_60fps.mp4"]` — Atlas's file byte for byte
(`streamUrlToR2`, never re-encoded).

## Settling — `src/lib/wanSettle.ts`, shared with Wan
The Atlas webhook (`/api/webhooks/atlas`, prod), `/api/reconcile` (the Studio's mount + its 12 s fallback while a card
runs — the only path locally) and the daily cron all call `settleWanGeneration`; upscale rows need no change there.
Two upscale-specific bits: `isWanRow` also takes a `params.upscale` row before its prediction (so the 15-min orphan rule
reaches it) and `atlasMirrorKey` names the file (`upscaled_720p_60fps.mp4`; a resolution that is not 720p/1080p never
reaches the key). Timeouts as Wan: no prediction after 15 min → failed; 45 min at Atlas → failed; Atlas unreachable or
the mirror failing for 2 h → failed with words. Every write is conditional on pending/processing (webhook + poll racing =
one write, one stamp).
**Poll fix (2026-09-30, `getPrediction`)**: Atlas answers a FAILED task with HTTP 400 (500 on later reads) and the task
in the body (`data.status "failed"`, `data.error`). Before, any non-2xx was "transient" — a failed upscale (or Wan video)
sat "generating" until the 2-hour give-up. Now a non-2xx whose body carries an ended task (failed / canceled / expired /
timeout) is that ending; any other non-2xx stays transient.

## Costs
BYOK: nothing is deducted. The row carries `params.atlasUsd` (= `sourceSeconds × usdPerSecond`) and the key snapshot
exactly like a Wan row, so Costs / History price it "on your Atlas key" once `useSpend.isWanRow` counts upscale rows
(glue, see below). `src/lib/pricing.ts`: `UPSCALE_USD_PER_SECOND`, `UPSCALE_RESOLUTIONS`, `isUpscaleResolution`,
`estUpscaleUsd(seconds, resolution)`.

## The feed (`src/lib/jobs.ts`)
`rowToJob` on an upscale row adds `upscale` (= `readUpscaleParams(params)`, defensive), `kind: "video"`, and `videoUrl`
(the mirror, = `images[0]`, once done); `isVideoJob` is true for upscale rows, a pending one included. A Realtime
UPDATE heard without params keeps the card's `upscale` (conditional keys). `studioJobs.lengthOf` reads
`sourceSeconds`; `clipOf` falls back to `sourceUrl`.

## Non-happy paths (tested: `scripts/upscale-golden.mts` §E–F offline; `design/showcase/upscale-refusals.mjs` live)
- **Duplicate submit** — the pre-check (409) + the claim after the insert (the older row wins; the later row is deleted).
  Harness: two racing starts → one Atlas submit (without the claim: two). Live: a seeded in-flight row → 409.
- **Webhook before the stamp** — the webhook finds no `"atlas:<id>"` row → `200 {unknown:true}`; the row is settled by
  the next reconcile / cron poll. The window is the ms between Atlas answering the submit and the stamp; an upscale runs minutes.
- **Webhook + poll racing** — conditional writes: one wins, the other matches nothing; both mirror to the same key
  (identical bytes, harmless). Harness: two settles at once → one write, one `settledBy`.
- **Atlas's URL expired (24 h) at mirror time** — the mirror runs on the webhook or within the 2-hour give-up, so the URL
  is fresh; past 2 h (only if no key was readable for a day) the row fails: `The video finished at Atlas but could not be
  saved (fetch 403); prediction …`. Harness: young → waits; 3 h → failed.
- **Source deleted / archived after the submit** — nothing depends on the source row after the submit: Atlas fetched the
  URL at the start, the row keeps `sourceUrl`, the mirror is the upscale's own folder. No code deletes generation files
  (archive = a hidden row; a character delete sets `character_id` null). Before the submit: archived → 404.
- **Dead key mid-flight** — the prod webhook carries the output (no key needed). The poll uses the key the row ran on,
  else the active key; none → the row waits (never failed for it); a key Atlas refuses → transient, failed after 2 h
  with words. Dead at the submit → the row fails at once with the key's name.
- **The mirror vs the function limit** — measured 1080p60 ≈ 17–19 Mbps (≈ 2.3 MB per second of video), 720p60 ≈ 9–10
  Mbps: a 15 s Wan clip → ≈ 36 MB at 1080p; the 60 s cap → ≈ 140 MB. At a pessimistic 5 MB/s that is ≈ 28 s — inside the
  webhook's 120 s and reconcile's 60 s. Unmeasured: Atlas's CDN → Vercel throughput. Below ≈ 2.3 MB/s a 60 s 1080p
  mirror would not fit reconcile's 60 s (it would retry each tick and fail at 2 h); the webhook's 120 s is the main path.

## First real run (Daniel)
Check: the row completes; `image_urls[0]` ends `upscaled_<res>_60fps.mp4` and HEADs on R2 with Atlas's size; ffprobe says
60 fps at the short side asked; Costs shows `≈ $0.0x on your Atlas key`. If the row fails at Atlas with a source/fetch
error → flip `UPSCALE_VIA_ATLAS_UPLOAD`. Prod deploy check: a logged-in `POST /api/upscale` refusal (e.g. `{resolution:"4k"}`
→ 400) proves sharp loads; ffmpeg needs the `next.config.ts` tracing entry (below).

## Glue outside this slice's files (Fable)
- `next.config.ts` `outputFileTracingIncludes`: `"/api/upscale": ["./node_modules/ffmpeg-static/ffmpeg", ...SHARP_LINUX]`.
- `src/lib/useSpend.ts`: `isWanRow` also true for `readUpscaleParams(params)`; `isVideoRow` true for `mode === "upscale"`.
- (History's Video / Images pills — `useHistoryData.applyGenFilter` — Slice U did it: `mode like video% OR mode = upscale`.)
- `src/app/api/video/clear-failed/route.ts`: `.in("mode", ["video", "upscale"])`.
- `src/components/studio/useJobsFeed.ts` `hydrateFilter("video")`: `.in("mode", ["video", "upscale"])`.
- `package.json`: `"upscale:golden": "tsx scripts/upscale-golden.mts"`.
