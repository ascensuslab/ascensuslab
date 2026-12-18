# Swap — Qwen 2.1 BFS full-body swap on RunPod (server plumbing, 2026-09-29)

**What it is.** A new generation mode, `mode: "swap"`: a saved character's **head, body and
expressions** onto a **canvas photo** (the photo being edited), 1–3 images from one prompt + seed,
colour-graded back towards the canvas by a LUT stage. The model is Qwen Image 2.1 with the BFS head
LoRA, in ComfyUI, on a RunPod serverless worker (`docker.io/diobrando0/qwen21-bfs:v2`, repo
`/Users/daniel/Projects/qwen21-bfs-worker/` — its README is the worker contract). **App spend**: the
app's own RunPod account pays (≈ $0.043–0.064 per image); no credits (`params.creditCost: 0`), no
refunds, not BYOK.

The **prompt** is written by Gemini (`src/lib/swapPrompt.ts`, docs/SWAP_PROMPT.md). Two ways in:
**one click** (the Studio's Image tab, Daniel 2026-09-29 — no review step): `POST /api/swap` with the
Notes (`task`) inserts the row, has Gemini write the prompt on the server, then submits — see "The
one-click flow" below; or the **prompt path**: the caller wrote the prompt first (`/api/swap/prompt`)
and `POST /api/swap` ships that FINISHED string (trimmed) as it is.

## Files

| file | what |
|---|---|
| `src/lib/swap/qwen21_bfs.json` | byte-identical copy of the worker's `workflow/qwen21_bfs.json` (the graph template; re-copy on a worker template change and re-run the golden) |
| `src/lib/swapGraph.ts` | pure: `buildSwapGraph(input)`, `swapStepSplit(steps)`, `SWAP_DEFAULTS`, `SWAP_LIMITS`, `SwapGraphError` |
| `src/lib/runpod.ts` | RunPod transport: `submitJob`, `fetchStatus`, `cancelJob`, `mapRunPodStatus`, `runpodWebhookUrl`, `assertSwapReady`, types `JobStatus` / `SwapProgress` / `SwapOutput` |
| `src/lib/swapStart.ts` | `startSwapJob(admin, userId, input)` — checks, row first, (one-click: Gemini writes the prompt onto the row), submit, stamp |
| `src/lib/swapSlots.ts` | `resolveSwapSlots(admin, userId, {characterId, canvasUrl, outfitId?, extraUrls?})` — the pictures in `<imageN>` order + every check on them; ONE function for the prompt route and `startSwapJob`, so Gemini and the graph always see the same slots |
| `src/lib/swapProgress.ts` | client-safe: `SWAP_WRITING_PHASE` ("writing prompt"), `swapWritingProgress(steps)` — the row-level phase the worker never sends |
| `src/lib/swapSettle.ts` | `isSwapRow(row)`, `settleSwapGeneration(admin, row, payload?, {source})` |
| `src/app/api/swap/route.ts` | `GET` / `POST /api/swap` |
| `src/app/api/swap/status/route.ts` | `GET /api/swap/status?ids=…` — the card's poll |
| `src/app/api/webhooks/runpod/route.ts` | RunPod's job-finished push |
| `src/lib/generations.ts` | reconcile: swap rows settle beside Wan rows |
| `src/lib/pricing.ts` | `SWAP_USD_PER_IMAGE`, `estSwapUsd(steps, batch)`, `estSwapSeconds(steps, batch)` |
| `scripts/swap-golden.mts` + `scripts/fixtures/swap/{a,b}.workflow.json` | the graph golden (`npm run swap:golden`) |

## The graph (`buildSwapGraph`)

Patches a deep clone of the template exactly as the worker's reference client
(`client/run_golden.py`) does:

- **AR1 (2026-10-24): the refs are an ordered list** (`swapRefsOf`): canvas, head (REQUIRED — "Qwen 2.1 needs a face
  picture: its head swap is built on it."), body?, expressions?, clothing?, extras — the fixed order kept for what goes,
  `images.image_1…N` with no gaps, ≤ 10 pictures. An absent body / expressions takes its template pair out (601 + 621 /
  615 + 622 and the 496 link; the keys after it renumbered in place). **The worker is unchanged** (it fetches whatever
  LoadImage URLs the graph holds). The full set builds the pre-AR1 graph byte for byte (`npm run swap:graph` F, fixtures
  `scripts/fixtures/swap-graph/` — re-checked against the pre-AR1 code on 2026-10-25); the writer's sheet follows the same
  list (docs/SWAP_PROMPT.md "AR1" / "EX1").
- **EX1 (2026-10-25): the head / body / expressions slots are POSITIONS** — each may hold any picture of hers (her
  "Full sheet" extra as the head; the graph only sees URLs). AR1's solo / full pairs and the worker step's `solo` / `full`
  inputs are gone: a character's sheets are her EXTRAS now and ride with the extras — her extras (`extraAssets`, labelled)
  first, then the run's own `extras`, after the clothing, ≤ 5 together (the Image built-in's message script hands the gpu
  step the merged list).

- `<image1>` canvas → LoadImage 470 · `<image2>` head (the character's default **face** picture) →
  475 · `<image3>` body → 601 · `<image4>` expressions → 615 (found by following 496's
  `images.image_1…4` links back to their LoadImages, as the client does).
- Extra refs on `<image5>`, `<image6>`, … in order, no gaps: a LoadImage (900, 902, …) + a
  ResizeImageMaskNode copied from the head ref's resize 620 (901, 903, …; 1.0 MP lanczos), wired to
  `496.inputs["images.image_N"]`. The **clothing** (the chosen wardrobe outfit) is always first
  (`<image5>`), then up to 5 extras. The prompt must say what each `<imageN>` is.
- Prompt → 496 · seed → 665 (one seed, all three samplers) · batch → 613 `batch_size` ·
  `megapixels` (optional) → 613 **and** 619 together.
- Steps: all three ClownsharK samplers get `steps` = N; stage 1 (610) `steps_to_run` =
  round(N·28/80), stage 2 (664) = round(N·42/80) — the proportions are READ from the template —
  stage 3 (663, `-1`) the rest. 80 → 28/42/10, 60 → 21/32/7, 40 → 14/21/5.
- LUT strength → 682 `strength`.

Defaults (read from the template): steps 80, LUT 0.3, 1.4 MP, batch 1. Limits: batch 1–3, steps
4–200, LUT 0–1, megapixels 0.25–2.5, extra refs ≤ 6 (clothing + 5). A bad value throws
`SwapGraphError` (the route answers 400).

**Batch 1–3, not 1–4 (Daniel, 2026-09-29 — "make batch size max 3").** A ×4 at 1.4 MP thrashes the RTX
5090's VRAM and runs past the worker's 900 s execution limit: the row failed at sampling. `SWAP_LIMITS.batch`
is `{ min: 1, max: 3 }`; `swapBatchRefusal` (swapGraph.ts) is the refusal in plain words — POST /api/swap
(startSwapJob, step 1b) and POST /api/bulk/batch-swap check it **before anything is read**: "Batch takes 1 to
3 images — ×4 runs past the worker's 900 s limit and fails." (a non-integer or < 1: "Batch must be a whole
number from 1 to 3."). The client offers ×1 ×2 ×3 only (`SWAP_BATCHES`); a stored draft, a Reuse / Run
again or a Bulk seed at ×4 comes back as ×3 (`toSwapBatch`). A failed card whose reason says "exceeded 900"
shows the reason verbatim and "try a smaller batch" under it (`swapFailHint`). Old ×4 rows stay readable.

**Golden**: `npm run swap:golden` (`npx tsx scripts/swap-golden.mts`) builds (a) the final LUT
golden run (the four golden inputs, `HANDOFF/golden/final_prompt_to_qwen.txt` stripped, seed 23,
batch 1, 80 steps) and (b) the same at 40 steps with the clothing ref `_ (90).jpeg`, and deep-compares
each with the graph the worker client wrote for it (`run_golden.py --dry-run [--steps 40 --clothing …]`,
fixtures written once on 2026-09-29). It must print `2/2 identical`. Re-generate the fixtures only
when the worker's template or client changes.

## Routes

### `GET /api/swap` (session)
→ `{ usdPerImage: {40: 0.043, 60: 0.054, 80: 0.064}, defaults: {batch, steps, lutStrength, megapixels}, limits }`

### `POST /api/swap` (session, `maxDuration` 300)
```jsonc
{ "id": "<uuid, the optimistic card's; optional>",
  "characterId": "<uuid>",            // one of the user's characters
  "canvasUrl": "https://storage.realstagram.ai/…",   // our storage
  "task": "<the Notes, ≤ 2 000 chars, may be \"\">",  // ONE-CLICK: Gemini writes the prompt here
  "prompt": "<the FINISHED prompt, ≤ 20 000 chars>",   // the prompt path; wins over task (task then only kept)
                                       // neither → 400
  "seed": 23,                          // optional; absent/null → random 32-bit
  "batch": 1,                          // optional 1–3 ("batchSize" accepted too; 4 → 400, the 900 s reason)
  "steps": 80,                         // optional 4–200
  "lutStrength": 0.3,                  // optional 0–1
  "outfitId": "<uuid>",                // optional: a wardrobe OUTFIT of the user → clothing on <image5>
  "extraUrls": ["https://storage.realstagram.ai/…"],  // optional, ≤ 5, our storage
  "refAssets": { "body": "<character_assets uuid>" }, // optional: a picked version per role (face / body /
                                       // expressions) instead of the ★ default — see "Picked versions"
  "promptMeta": { "geminiText": "…", "usd": 0.004 }   // prompt path only: stored as params.promptMeta, not read (≤ 40 000 chars of JSON)
}
→ 200 { generationId, jobRef, seed, usd }        // seed = what ran; usd = estSwapUsd(steps, batch)
→ 400 { error }   bad types / ranges / empty or long prompt or notes / neither sent / "character not
                  found" / "<name> has no face|body|expressions picture yet — …" / refAssets not an
                  object of ≤ 3 ids (face / body / expressions) / "That body picture isn't Aria's" (a
                  picked id that is not this character's asset of that role) / "outfit not found" /
                  a URL not in our storage — nothing written.
                  { error, generationId } (one-click): Gemini's side could not read a picture (row failed)
→ 401 not signed in · 409 "that swap was already sent" (the id is taken; nothing written);
      { error, generationId } "that swap was stopped before it reached RunPod" (one-click: the row was
      settled while the prompt was written — the 15-minute orphan rule; nothing submitted)
→ 422 { error, generationId, refused: true }   one-click: Gemini refused ("Gemini refused to write the
                  prompt: …"; the row is failed with that text)
→ 428 { error }   PK1: no_runpod_key (the user's RunPod key + endpoint) or, one-click, no_openrouter_key (the
                  writer's key) — nothing written
→ 500 { error }   a database read, or { error, generationId } when the job was submitted but
                  the row could not be stamped (the job RUNS)
→ 502 { error, generationId }   the prompt could not be written (one-click), the prompt came back too
                  late for the submit (the route's 285 s budget), or the submit failed — the row is failed
```
Order in `startSwapJob`: config (RunPod; one-click also OpenRouter) → prompt or task → the pictures
(`resolveSwapSlots`: character + its three DEFAULT pictures (`defaultAsset`) — or the picked version of a
role (`refAssets`) → outfit → extras → canvas, all `isOwnStorageUrl`) → graph (ranges; one-click on a stand-in prompt) → **row inserted first** →
(one-click: Gemini → the prompt onto the row, conditional on `pending`) → `submitJob` (with the
webhook) → stamp `provider_job_id` + `processing` (retried once).

## The one-click flow (the Studio's Image tab, 2026-09-29)

Daniel: one click — no review step, no "written prompt" panel; the prompt field is the Notes only
(the template, prefix and appends are fixed); extras and clothing are per run. The prompt is readable
afterwards on the row (`prompt`, and `params.promptMeta.geminiOutput`).

1. **The click** (`useStudioState.generateImage`): the optimistic card lands at once under a fresh
   uuid (`mode: "swap"`, `params.swap` from the snapshot, `params.progress` = `swapWritingProgress`),
   then `POST /api/swap { id, characterId, canvasUrl, task, outfitId?, extraUrls?, refAssets?, seed?, batch, steps }`.
2. **The row, within a second**: pending, `prompt: ""`, `params.progress = { phase: "writing prompt",
   stage: null, stages: 3, step: null, stage_steps: null, steps_done: 0, steps_total: <steps>, pct: 0,
   elapsed: 0 }` — a row-level phase the worker never sends (the card's fast sweep). From here the
   page may close: the function carries on, and a function that dies before the submit leaves a row
   the settle path fails after 15 min ("The server stopped before the swap reached RunPod").
3. **Gemini** (`writeSwapPrompt`, ≈ 20 s, one retry on transient trouble) on the SAME slots the graph
   gets (`resolveSwapSlots`). A refusal → the row `failed` "Gemini refused to write the prompt: …" (422);
   any other failure → failed "The prompt could not be written: …" (502; 400 for an unreadable picture).
4. **The prompt onto the row** (only while still `pending`): `prompt` (trimmed, as the prompt path
   trims), `params.promptMeta = { geminiOutput, usd, model }`, and `params.progress` DROPPED — the
   card reads "queued" (nothing heard from the worker) until the worker's own progress arrives.
   Past the budget (`deadlineMs` 285 000 of the route's 300 s, less 40 s kept for the submit) nothing
   is submitted and the row fails (502).
5. **Submit + stamp** as on the prompt path.

### Picked versions (`refAssets`, 2026-09-29 — Daniel)

A character holds several pictures per role on its page (face / body / expressions), one ★ default
each — what Wan uses. The Image tab can use another version per role without touching those ★
defaults: the references peek (hover the character card in the Image bar; a click pins it) shows every
version of each role as 44 px thumbs under the big picture — the one in use ringed, the ★ default
starred; a click uses that version, "Use her ★ default" goes back; the foot then says "Picked for Image ·
Wan keeps her ★ defaults". The pick is remembered per character in the browser (`useSwapImage`
`refPicks`, in the `rs.image.draft` draft; an id whose picture has since been removed is ignored — the
role falls back to its ★ default). Generate sends `refAssets` with ONLY the roles picked away from the ★
default; the server (`resolveSwapSlots`, both `POST /api/swap` and `POST /api/swap/prompt`) takes, per
role, the given id when it is one of THIS character's assets with THAT role (else 400 "That body picture
isn't Aria's"; the shape — an object of ≤ 3 ids keyed face / body / expressions — is checked first,
`parseRefAssets`), else the ★ default; Gemini and the graph get the same pictures. The row keeps the id
every slot used, picked or default: `params.swap.refAssets = { face, body, expressions }` — "Run again"
restores those pictures (ids that still exist; a pick equal to the current ★ default is no pick), and a
failed card's Retry sends them again. Wan's path (`characterToWan`) is untouched.

The card follows the row by Realtime and by `GET /api/swap/status` every 3 s while it runs
(`useJobsFeed`, `SWAP_POLL_MS`): the answer's `progress` replaces the card's; a final status makes the
feed read the whole row again (images, params).
**Drawn again (PG1, 2026-10-19):** the worker's progress is on screen once more, only where the number is real —
`src/lib/progressView.ts` `progressOf` → a 2 px bar + words: the Feed's running swap tile (its foot; the words in the
tooltip), the Studio's Image card ("Qwen 2.1 · sampling 42 of 80 · stage 2 of 3 · 0:48", the session tile's bar — useImage
asks this route for the run view's running gpu step, inside its own 3 s tick), History's gpu step row ("42 %"); Wan and
Seedance cards keep the time words, no bar. Pinned by `npm run progress:golden`.

### `GET /api/swap/status?ids=<uuid>,<uuid>` (session, ≤ 20 ids)
The Studio calls this every ~3 s while a swap card is pending. For the caller's OWN swap rows among
the ids (anything else is left out): each pending/processing row is settled/refreshed against
RunPod (`settleSwapGeneration`, source `"poll"`), then
```jsonc
→ { "rows": [ { "id": "…", "status": "processing",
               "progress": { "phase": "sampling", "stage": 2, "stages": 3, "step": 40, "stage_steps": 42,
                             "steps_done": 68, "steps_total": 80, "pct": 85, "elapsed": 61.2 } },
             { "id": "…", "status": "completed" },
             { "id": "…", "status": "failed", "error": "…" } ] }
```
`progress` only while in flight and only once the worker has sent one (a queued job, or a cold
worker loading weights, has none). Realtime pushes the row itself (image_urls, params) as usual.

### `POST /api/webhooks/runpod?token=RUNPOD_WEBHOOK_TOKEN&gen=<id>` (no session)
RunPod's push when a job ends (the body = RunPod's `/status` shape `{id, status, output}`). Token
(timingSafeEqual) → 401; bad gen/body → 400; row unknown or not yet stamped → 404 (RunPod retries);
payload job id ≠ the row's `provider_job_id` job id → 409; non-terminal → 200 ignored; not a swap
row → 200 ignored; terminal → `settleSwapGeneration(…, payload, {source: "webhook"})`; a failed
database write → 500 (retry). Only sent when `RUNPOD_WEBHOOK_TOKEN` and `ATLAS_WEBHOOK_BASE_URL`
(the public https base, `https://www.realstagram.ai` in prod) are both set.

## The row

No new columns; everything new rides in `params`.

| column | value |
|---|---|
| `mode` | `"swap"` (new) |
| `model` | `"qwen21-bfs"` |
| `endpoint` / `sampler_backend` | `"runpod"` (endpoint is NOT NULL) |
| `prompt` | the finished prompt as shipped (trimmed); `""` on a one-click row until Gemini's prompt lands |
| `character_id` | the character |
| `provider_job_id` | `"{endpointId}:{jobId}"` once submitted |
| `r2_prefix` | `characters/{user}/{character}/swaps/{id}` — the worker writes `output_<i>.png` (graded) and `raw_<i>.png` there, 16-bit PNG, originals |
| `image_urls` | on completion: the worker's `images`, **graded first**: `output_0 … output_{b-1}`, then `raw_0 … raw_{b-1}` (2 × batch URLs) |

```jsonc
params = {
  "swap": { "canvasUrl": "…", "refs": { "head": "…", "body": "…", "expressions": "…", "clothing": "…"?, "extras": ["…"]? },
            "refAssets": { "face": "<id>", "body": "<id>", "expressions": "<id>" },  // the asset each slot used
                                              // (picked or ★ default; rows since 2026-09-29 ref-pick)
            "seed": 23, "seedRandom": true?,   // the server rolled it ("Run again" rolls a new one)
            "batch": 1, "steps": 80, "lutStrength": 0.3, "outfitId": "…"?,
            "task": "…"?,                      // the Notes (one-click; or sent beside a prompt) — Reuse loads it
            "characterName": "Aria" },         // the chip keeps it if the character is deleted
  "promptMeta": { "geminiOutput": "…", "usd": 0.0102, "model": "google/gemini-3.8-flash" }?,
                                              // one-click: written with the prompt; prompt path: whatever the caller sent
  "creditCost": 0,
  "progress": { …SwapProgress… },             // ONLY while in flight, removed on settle; one-click rows start
                                              // with { phase: "writing prompt", … } until the prompt is written
  // on completion:
  "swapOutputs": [ { "node": "683", "prefix": "output", "url": "…/output_0.png" },
                   { "node": "461", "prefix": "raw",    "url": "…/raw_0.png" } ],
  "gpuSeconds": 149.9,                        // the worker's ComfyUI seconds (RunPod bills ≈ this × $0.00044)
  "settledBy": "webhook" | "poll" | "reconcile", "settledAt": "…",
  "settledFrom": "r2"                         // ONLY when completed from the files on R2 (see "Settle from R2")
}
```
`isSwapRow(row)` = `params.swap` is an object.

## Settle paths (`src/lib/swapSettle.ts`)

One function, four callers: the **webhook** (payload given), the **status poll** (`/api/swap/status`,
asks RunPod), **reconcile** (`/api/reconcile` — the UIs' mount + 12 s fallback while anything is
active — and the **cron** `/api/cron/reconcile`, both through `reconcileUserGenerations`, which now
routes swap rows here beside the Wan rows, same 20 s budget).

- `done` → `completed`, `image_urls`, `params.swapOutputs` / `gpuSeconds` / `settledBy` /
  `settledAt`, `params.progress` dropped, `completed_at`. Images outside our storage (a worker
  without R2 answers base64 data URLs) fail the row instead.
- `error` (RunPod FAILED / CANCELLED / TIMED_OUT, or the handler's `{error}`, `node_errors` with a
  slice of the detail) → `failed` + the reason.
- `queued` / `generating` with a progress payload → `params.progress` written only when pct, phase,
  step or stage changed; `"inflight"`.
- No job id 15 min after the insert → failed ("The server stopped before the swap reached RunPod").
  Still in flight 90 min after the insert → `POST /cancel` (best-effort) and failed. RunPod unable to
  answer about the job for 2 h → failed.
- Every write is conditional on status `pending`/`processing`: racing callers are a no-op, and a
  progress write can never land on a settled row.

### Settle from R2 (2026-09-29)

**Why.** The worker ends a job with `deliver()` (the PNGs to R2), then `relay.finish()` → the runpod
SDK's `progress_update(job, {phase: "done", pct: 100, …})`, then `return result`. That progress POST
is fire-and-forget on its own thread, to the same endpoint as the result: when it lands LAST, RunPod
keeps the job `IN_PROGRESS` for good (later `404 job not found`) with the "done" progress as its
output — no webhook, and the row stayed `processing` at "done · ≈ 0:00 left" with its files already on
R2 (8 of 70 rows on 2026-09-29; `opus5-changes/2026-09-29-swap/stuck-done/NOTES.md`). The worker fix
(no threaded final "done") needs a new image; this net stays either way.

**The rule** (`rescueFromR2` in `settleSwapGeneration`). A row in flight is checked against its files
when RunPod's progress or the row's own stored `params.progress` is at phase `"done"` (only the
phase: `pct` is already 100 from the last sampler step, through decoding / grading / saving), when
RunPod cannot report (404, network, 5xx), and right before the 15 min orphan / 90 min timeout rules
would fail it. It HEADs `${R2_PUBLIC}/<r2_prefix>/output_<k>.png` and `raw_<k>.png` for
k < `params.swap.batch` (all at once, a browser User-Agent, 10 s each). Every graded file present
(200, `image/png`, > 100 000 bytes) → the SAME `completed` write as `done` (one shared function):
`image_urls` = graded 0…n−1 then raw 0…n−1; `swapOutputs` in the worker's shape (`{node: "683",
prefix: "output"}` / `{node: "461", prefix: "raw"}` — the template's save nodes); `gpuSeconds` = the
"done" progress's `elapsed` (the worker's clock; omitted otherwise); `params.settledFrom: "r2"`; the
usual `settledBy` / `settledAt`, progress dropped, conditional on `pending`/`processing`. The raw
files count only all together (else graded only, so the LUT switch stays paired). Otherwise today's
rules, unchanged. Guards: never on a row younger than 60 s; never over a FAILED / CANCELLED /
TIMED_OUT job or a handler `{error}` (those fail first, no HEAD); only files under the row's own
`…/swaps/<row id>` folder; a late webhook after a rescue is the usual no-op. A normal running job
(sampling etc., under 90 min) is never HEADed.

## Env vars (server only; names in `.env.local.example`)

| var | meaning |
|---|---|
| ~~`RUNPOD_API_KEY`~~ | RETIRED 2026-10-30 (PK1, `docs/PROVIDER_KEYS.md`): each user's own RunPod key, saved in Settings › Keys |
| ~~`RUNPOD_SWAP_ENDPOINT`~~ | RETIRED 2026-10-30: the user's own endpoint id, saved with that key (`provider_keys.extra.endpoints["qwen21-bfs"]`) |
| `RUNPOD_WEBHOOK_TOKEN` | the shared secret in the webhook URL; unset → no webhook (poll / reconcile settle) |
| `ATLAS_WEBHOOK_BASE_URL` | (existing) the app's public https base; the RunPod webhook URL is built on it too |

No RunPod key with an endpoint id on the account → 428 `no_runpod_key`, before anything is written (PK1; the swap
row records the key it ran on as `params.providerKey`, and the settle polls RunPod with that key). The endpoint itself needs its execution timeout above the worker's
`MAX_EXECUTION_TIMEOUT` (900 s), e.g. 1200 s — see the worker README "Deploy".

## Pricing

`SWAP_USD_PER_IMAGE = { 40: 0.043, 60: 0.054, 80: 0.064 }` — measured 2026-09-29 on the RTX 5090
pool, warm, batch 1 (worker README "Results v2"); 60 interpolated. `estSwapUsd(steps, batch)` =
per image at `steps` — clamped to 20–80 (the Image tab's slider), linear between the points, 20–40 on
the 40–60 slope ($0.032 at 20) — × batch (batch 2+ buys no per-image saving). A cold worker adds
≈ $0.013 of weight loading. The exact figure after a run is `params.gpuSeconds × $0.00044`.
`estSwapSeconds(steps, batch)` = (10 + 1.25 · steps) × batch on a warm worker (80 → ≈ 110 s, ×2 ≈
3:40 — the design's assumption); the one-click path adds Gemini's ≈ 20 s before it.
`npm run swap:ui-golden` checks both at 20/40/60/80.

## The Studio › Image UI (slice B, 2026-09-29), as built

> **2026-10-17 (ST3): the manual way again is the Studio's Image mode** (`/studio?mode=image` — Prepare runs `builtin:image`
> up to its finished prompt, Run sends it as `prompt`; `docs/STUDIO.md` "Image (ST3)"). The bar below was retired with the old Studio on 2026-10-13.

Design: `design/…/handoff-image/IMAGE.md` with Daniel's overrides (one click, no review step, no
written-prompt panel, no LUT control, extras per run). Notes: `opus5-changes/2026-09-29-swap/studio-b/`;
walk `design/showcase/image-b-walk.mjs`; tick matrix `design/showcase/ticks-preview.html` (rebuilt by the
walk from `stone.css`).
- **Tabs** (`studio/BarTabs.tsx`): "Video · Wan 3.0" | "Image · Qwen 2.1" on the store's `mode`, ← / →
  switch; `StudioNext` mounts `VideoBar` or `ImageBar` (only the mounted bar owns ⌘⏎ / Esc / paste).
  Phone: a Video | Image seg in the bar sheet's header (`PhoneModeSeg`).
- **Bar** (`studio/ImageBar.tsx`, 236 px): canvas card (`bar/Stack.tsx` `PhotoCard`, drop / click /
  paste → `image.setCanvasFile`; a gallery result dragged in = its original URL) + the character card
  (hover = `ImagePanels` `ImageRefsPanel`, Head / Body / Expressions @Image2–4 140×196 with every
  version as 44 px thumbs to pick from — "Picked versions" above; click = pinned; name ▾ =
  `ImageCharacterPicker`) · More references (`bar/ImageRefsGrid.tsx`: Clothing with its 26×16
  switch — a wardrobe outfit via the finder — then the extras, tokens as the server numbers them:
  clothing @Image5 when on, the extras right after) · Prompt (the Notes, one line) · run column
  (`bar/RunColumn.tsx (image cells)`: Steps 20–80/5, Batch ×1–3, Seed + dice + ✕, price per image, Generate).
- **Card** (`studio/SwapTile.tsx`): the tint in the canvas colours + 40 ticks (`TicksRow`, modes from
  `tickState`), `title` = `swapTooltip`; done = the 400 px preview comes into focus, "PNG ×n" badge with
  the new dot, hover ↓ Download · ↺ Reuse as canvas; failed = "failed at <stage>", the reason, Retry.
- **Header**: "N items · M running" once an image is in the feed; the sending pill counts videos only;
  "Clear failed (n)" counts what it clears (failed videos + unsent cards — failed swap ROWS stay: the
  route clears mode "video" only).
- **Lightbox**: one item per graded image (a batch of 3 = 3 items); the swap rail (inputs @Image1…,
  task · canvas · settings · cost · file, the written prompt folded) and Download (+ its size) · Reuse
  as canvas · Run again; R = Run again. (Retired with that Studio; today's lightbox is the Hairline one — its
  LUT switch came back on 2026-10-25 as "Raw": see "LUT toggle (LT1)" below.)

## LUT toggle (LT1, 2026-10-25)

Daniel, 2026-09-29: "a lut and no lut version in lightbox"; 2026-10-25: "i cant see LUT vs no LUT" — the switch lived in the
Stone lightbox and did not survive the Hairline redesign. Brief + log: `opus5-changes/2026-10-25-lut-toggle/`.
- **What the LUT is**: the per-job "tone match" built from the canvas photo (the template's 681 → 682, strength
  `params.swap.lutStrength`, 0.3 by default — the Studio's Advanced › LUT 0–1). The graded output (`output_<k>.png`) is
  Qwen's decode pulled toward the photo's tones; the raw one (`raw_<k>.png`) is the plain decode. Both are 16-bit PNG
  originals on R2, paired 1:1 (`image_urls`: graded 0…n−1, then raw 0…n−1).
- **The data** (unchanged, already there): `rowToJob` / the Realtime merge / the swap poll's refetch / the session snapshot
  give the Job its `images` (graded — `gradedSwapImages`) and `rawImages` (`rawSwapImages`: swapOutputs' raw ones · else the
  files named `raw_<i>.png` · else the URLs after the first `batch`; **[] when they don't pair** — another count).
  `feedItems.ts`: a finished swap output k carries `raw` = rawImages[k] (`rawOf`; null for anything else); its LbItem
  carries `raw` + `lut` (absent on every other item).
- **The toggle** (`Lightbox.tsx`, `PhoneLightbox.tsx`, the "feed" variant only — the Feed and a character's Made with):
  on an item with a raw, the top bar gets **"Raw"** before "Side by side" (a half-filled circle + the word; `.on` and
  `aria-pressed` while the raw shows; tooltip "Without the LUT (l)"; the key `l`, the keys hint "← → · i · c · l · esc").
  On: the stage shows the raw file, Download (the top bar's, the rail's Download original, the phone sheet's) saves it
  (PNG, no size shown — the graded one's is not its own), the Details rows read `LUT · off (raw) · graded 0.3` and
  `File · raw_0.png`; off: the graded picture, `LUT · 0.3` (the LUT row sits before File; "on" / "off (raw)" when the
  strength is not known). Kept while the lightbox stays open (the next swap picture shows its raw too; an item without one
  shows as it is); a fresh open starts graded. Side by side works in both (the canvas stays the Original; the Output side
  is the file the stage shows). The phone: "Raw" in the top bar right of the spacer (44 px target, the 32 px pill); no key.
  No button on a Wan video, an edit-model picture, an old swap whose raws don't pair, on Trending or in a review.
  The pure part: `lightboxModel.ts` `lbShownOf(item, raw)` (+ `lutText`, `withLutKey`).
- Not touched: the Studio's Image stage, History, the worker, the LUT strength. Saved › Trash never opens a lightbox
  (it is always in Select mode); its items carry `raw` all the same (they are built by `feedItemsOf`).
- Golden: `feed:ui-golden` (t) on the real fixture row; `cache:golden` (4) "LT1 the snapshot keeps a swap's raw decodes".
  Walk: `design/showcase/lt1-walk.mjs` (shots `design/showcase/lt1/`).

## Both pictures in sight (LT2, 2026-12-18)

Bartolic: "we need to be able to see both pics". Today's Studio shows a Qwen 2.1 try's graded and raw pictures side by
side ("With LUT" · "No LUT"), both in its Lightbox; the feed Lightbox's toggle reads "No LUT" on a swap with a known
LUT strength; the connector's get_run names each file's version. `docs/changes/2026-12-18-qwen21-both-pictures-lt2.md`.

## NOT here yet (later slices)

- **UI** — in (slice A: the state, slice B: the visible parts, 2026-09-29) — see "The Studio › Image
  UI" above.
- **Costs**: no swap line. Today a swap row reads as an *image* row in `useSpend` (`mode` does not
  start with `video`): priced at `gpuSeconds × $0.00044` once settled (right), 10 s ($0.0044) before;
  its `gpuSeconds` also enter the "average image GPU seconds" estimate. `promptMeta.usd` (Gemini) is
  not counted anywhere.
- **History pills**: a swap row shows under History's *All* and *Images* filters (not *Video*); no
  swap pill.
- **Bulk**: Bulk › Photos (photos × one character, each photo one one-click swap) — server + engine
  in (2026-09-29, `docs/BULK_SWAP.md`: `/api/bulk/batch-swap`, `/api/bulk/generate-swap`, and
  `startSwapJob`'s `megapixels` / `refsOverride` / `bulk` inputs); the staging UI and the monitor are
  their own slices.
- **Character pages**: `CharacterPage` lists every row with the character's `character_id` (no mode
  filter) and the characters list counts them — swap rows will appear there as soon as they exist.
