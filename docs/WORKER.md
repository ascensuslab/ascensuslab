# The workflow-run worker (Trigger.dev)

Every workflow run is a recipe's run (`docs/RECIPES.md`), and it moves only in its own Trigger.dev task,
**`workflow-run`** (`src/trigger/workflowRun.ts`): one task per run row (a batch parent and each of its items are their
own). Nothing else starts a step: not the run route, not the settle hook, not the MCP, not the minute tick.

## What the server needs
`TRIGGER_SECRET_KEY` on Vercel (the prod environment's secret key). Without it the run route answers **503** with
`WORKER_NOT_READY` ("…TRIGGER_SECRET_KEY…") and writes nothing; the MCP's run tools refuse with `NO_WORKER`
("Nothing was run or billed."). A dry run (`dryRun: true`) is still answered. Inside the task the key is the platform's
own (`runAsWorker`).

## How a run flows
1. **Create.** `store.createRun` stamps `params.recipe` (a workflow with no recipe → 400 "This workflow has no
   recipe."); the route (or the MCP) calls `wakeRun(runId, userId)` and answers at once with the queued run
   (`woken: true|false`). A wake that fails leaves the run due: the minute tick's stuck query wakes it.
2. **The task** calls `runTask` (`src/lib/recipes/runtime.ts`). It takes the run (`claimRun`: `params.worker =
   "trigger"`, `params.workerTask = <its Trigger.dev run id>` — the newest task owns the run; an older one stops when it
   sees another id), then: a batch → `runBatch` (`src/lib/recipes/batch.ts`: the queued items admitted `concurrency` at
   a time, each flipped to running and woken; the parent's status, counts and cost derived from its items; a look every
   30 s between pokes); a recipe's run → `runRecipe`; a run with no recipe (the old engine) → ended as cancelled,
   "This run used the old engine, which is gone.", its steps that never sent anything with it.
3. **A paid step** links its generations row and waits (`wait.for`, free and checkpointed). The provider's webhook
   (Atlas / RunPod) settles the step through the settle hook, which wakes the run's task at once (inside the task's own
   poll the wake is "self"). Meanwhile the task polls every 60 s (`tick.serviceRun`: the in-flight rows settled the
   way reconcile does, linked steps settled, expired claims) and keeps `next_wake_at` a few minutes ahead.
4. **An item ends** → it pokes its batch (`pokeRun` = `next_wake_at` now + `wakeRun`), whose task admits the next one.
5. **The minute tick** (`tickRuns`, `src/lib/workflows/tick.ts`) is the net only: the trending copy jobs' sweep, the live
   runs of the old engine ended, and the **stuck runs** (`src/lib/workflows/stuck.ts` — live, past `next_wake_at` by
   more than 10 min: no live task) woken again. It starts no step.

`wakeRun(runId, userId, at?)` = `tasks.trigger("workflow-run", { runId, userId }, { idempotencyKey: "<runId>:<minute of
at>", idempotencyKeyTTL: "1h", concurrencyKey: userId, delay: at (when later than now) })` — one task per run per wake
minute, however many callers ask. Never throws.

**Time.** A task has no per-step floor: the run cores (`models/run.ts`, `wanStart.ts`, `upscaleStart.ts`) take the
node's `ctx.deadlineMs` (the task's start budget, 15 min) and fall back to `now + 280 s` only when called with none (the
bars). A task stops after 6 h of its life; the stuck net wakes a new one.

**Observability:** `get_run` and the run view (`RunView.worker`) say `worker: "trigger"` (`params.worker`; `"tick"` only
on runs made before the worker was the one path); `claimed_by` = `worker` for the task's writes; the task's log lines on
Trigger.dev, tagged `run_<id>`.

## Concurrency
`queue: { name: "runs" }`, `concurrency: { perKey: 10, total: 20 }` with `concurrencyKey: userId` on every trigger: 20 at
once in all (the free plan), 10 for one account (a batch's 8 items + its parent + one more). A run waiting ≥ 60 s is
checkpointed and frees its slot; the shorter waits hold theirs.

## Env on Trigger.dev (names only — Fable sets them)
- `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` — the admin client (`src/lib/supabase/server.ts`)
- `CLOUDFLARE_R2_ACCESS_KEY_ID`, `CLOUDFLARE_R2_SECRET_ACCESS_KEY`, `R2_ENDPOINT`, `R2_BUCKET`, `CLOUDFLARE_R2_PUBLIC_URL` — R2
- `ATLAS_KEY_SECRET` — decrypts each user's stored provider keys (PK1, 2026-10-30 — `docs/PROVIDER_KEYS.md`: Atlas Cloud,
  OpenRouter and RunPod are every user's own; the llm, model and gpu nodes run on them; no provider key in the env)
- `ATLAS_WEBHOOK_BASE_URL` — the webhook URL every submit carries (must stay the Vercel domain: the providers' webhooks
  land on Vercel, whose settle hook wakes the task)
- `RUNPOD_WEBHOOK_TOKEN` — the GPU swap's webhook (the key and the endpoint id are the user's own: removed from the env
  with PK1 — `OPENROUTER_API_KEY`, `RUNPOD_API_KEY`, `RUNPOD_SWAP_ENDPOINT` are read nowhere)
- `FFMPEG_BIN` — the ffmpeg the image provides (see Deploy); `ffmpeg-static` returns it
- optional, the same values as Vercel: `NEXT_PUBLIC_BILLING_MODE`, `PAYMENTS_ENABLED` (pricing words)
- NOT needed: `WORKFLOWS_TICK_SECRET` (the task calls no route — it imports the runtime), `TRIGGER_SECRET_KEY` (the
  platform's own inside a task)

## Env on Vercel (Fable)
`TRIGGER_SECRET_KEY` (the prod environment's secret key). Unset → runs are refused (503). `WORKFLOWS_WORKER` is read
nowhere any more and can be removed.

## Deploy (Fable)
The engine reaches **ffmpeg** (the llm node's video frames, the measure node, the poster a Wan settle cuts —
`posterServer.ts`) and **sharp** (the llm node's pictures; CB4 2026-12-02: the media node's `split`, the Carousel's 4K 2×2
grid cut into four lossless PNGs — one decode per panel, ≈ 70 MB each at 3584×4800, one at a time). A local esbuild bundle of the task (5.9 MB, `sharp`
external) loads in plain node with no env, the registry (7 nodes), both settle modules and the hook included, and
`ffmpeg-static` answers `FFMPEG_BIN`. The image needs both (`trigger.config.ts`):
```ts
import { ffmpeg } from "@trigger.dev/build/extensions/core";
// …
build: {
  external: ["sharp"],
  extensions: [ffmpeg()],   // installs ffmpeg, sets FFMPEG_PATH / FFPROBE_PATH; set FFMPEG_BIN to the same path
},
```

**Since SW1 the Action deploys the worker** (`.github/workflows/deploy.yml`, the `worker` job — nobody runs `trigger:deploy` by
hand). Since OF1 (2026-11-05) its rule is **any change under `src/lib/`** (+ `src/trigger/`, `trigger.config.ts`,
`package-lock.json`) since the last green run: the task bundles far more of `src/lib` than the old hand-kept list knew (the nodes
reach `mcp/`, `charactersServer`, `carousel/`, `wanSettle` → `posterServer`, `storageOwners` …), and bc1ea7d nearly shipped a
rule change to Vercel only. **The window:** the `worker` job runs after the Vercel job (`needs: deploy`), so the site is new
minutes before the worker image. A run made in that window is run by the OLD worker;
and a task already sleeping in a wait stays on its old version until a fresh wake (a webhook, a continue) supersedes it. Test a worker-side change only after the deploy run is green (its last step deploys the worker — DB1, 2026-12-14: one job), with a FRESH run.

## The trending store's tasks (T1, 2026-10-14 — docs/TRENDING.md "Stored (T1)")
- **`trending-copy`** (`src/trigger/trendingCopy.ts`): payload `{ ids?, highlights?, avatars? }` (≤ 25),
  `queue: { name: "trending-copy" }`, `concurrency: { total: 4 }` (the runs keep 16 of the 20), `maxDuration: 1800`.
  It is triggered by `src/lib/trending/store.ts enqueueCopies` (the webhook, the walk, a highlights read) through
  `worker.ts triggerTask`, with idempotencyKey `trending-copy:<kind>:<hash of the ids>:<hour>` and a TTL of 1 h. It
  copies agency files to R2 through `copy.ts` and makes posters (ffmpeg — the image's extension already serves it).
- **`trending-reconcile`** (`src/trigger/trendingReconcile.ts`): payload `{ full?, maxItems? }`, one at a time,
  `maxDuration: 3600`. It is the walk, `src/lib/trending/reconcile.ts`. `{ full: true }` is the backfill
  (`npm run trending:backfill`).
- **`trending-reconcile-daily`**: `schedules.task` with `cron: "0 5 * * *"`. It triggers `trending-reconcile { full: false }`
  (idempotencyKey per day). A scheduled task's payload is the schedule's, so the walk is a task of its own.
- **`trending-mirror`** (`src/trigger/trendingMirror.ts`, SY1 2026-10-31 — docs/TRENDING.md "The mirror (SY1)"): payload
  `{ dryRun?, full? }`, `queue: { name: "trending-mirror" }`, `concurrency: { total: 1 }`, `machine: "small-2x"`,
  `maxDuration: 900`. It is `src/lib/trending/mirror.ts`: `/api/v1/sync` → the trends refetched by etag (from the paged
  list — 3 pages, ≈ 1.4 s; per-id only for stragglers, ≤ 8 a run, 2 at once, a 6-minute budget: the per-id endpoint takes
  ≈ 20 s, which timed the first run out at 900 s) and the unlisted ones soft-deleted, the profiles, ≤ 10 dirty libraries replaced (none started after 10 min), the account
  types, the model briefs — each removal soft and under the 50 % guard; one `trending_sync` row (kind `mirror`). It needs
  phase-bv (before it, it records and writes nothing). `npm run trending:mirror` triggers it; `-- --dry-run` / `--verify`
  run read-only on the shell.
- **`trending-mirror-hourly`**: `schedules.task` with `cron: "17 * * * *"`. It triggers `trending-mirror {}` (idempotencyKey
  per hour), as the daily one does.
- **`trending-shrink`** / **`trending-shrink-daily`** (`src/trigger/trendingShrink.ts`, CL1 2026-12-31 — docs/TRENDING.md "Old
  files get small (CL1)"): `cron: "30 6 * * *"` → `trending-shrink { dryRun?, maxFiles?, profiles?, keep? }`, one at a time,
  `small-2x`, `maxDuration: 3600` (it starts no file past 45 minutes; the rest waits for the next day). **It changes nothing
  until `TREND_SHRINK=on`** in the worker's environment: it counts and logs.
- **`trending-account-types`** (the 10-minute schedule of AT1): **retired by SY1** — the file is gone, so the next deploy
  drops the schedule; the agency pushes `account_type.*` and the hourly mirror reconciles them.
- Env on Trigger.dev, on top of the list above (names only — Fable sets them): `TRENDING_API_URL`, `TRENDING_API_KEY`;
  optional `TRENDING_MAX_COPY_BYTES`. Supabase and R2 are already listed. On Vercel, `TRENDING_SOURCE=store` flips the
  read path once the backfill has run (default agency). `TRIGGER_SECRET_KEY` (already there for the worker) lets the
  webhook queue copies.

## Content Tracker Native Export (NE1–NE3, 2026-12-05/06; OP5b 2026-12-07)
- **`ct-native-export`** (`src/trigger/ctNativeExport.ts`, the work in `src/lib/ctExport/nativeWorker.ts`): one run per
  file sent to the Content Tracker with Native Export on. Payload `{ accountId, labId, sourceUrl, kind, modelChoice, by?,
  settings }` (`CtNativeExportPayload`). Downloads the original from R2 (untouched), re-encodes it as an iPhone file
  (ffmpeg + Apple metadata), puts the `IMG_XXXX` copy on R2 and calls the CRM's `import`. `queue: { name:
  "ct-native-export" }`, `concurrency: { total: 4 }`, `maxDuration: 1800`, retry 3 attempts (1–10 s) and an out-of-memory
  retry on medium-2x. **Machine per run** (`nativeExportMachineOf`): photo small-2x · video medium-1x · advanced video
  medium-2x. Triggered only by `POST /api/ct-export` through `src/lib/ctExport/nativeDispatch.ts enqueueCtNativeExport`,
  tags `ct_ne_<account>` + `ct_lab:<labId>` (the page's status reads them back).
- **`ct-native-export-failures`** (`src/trigger/ctNativeExportFailures.ts`): the sweep that reports every failed export run
  to the CRM (`action: "report"`, `src/lib/ctExport/report.ts`) — an OOM / maxDuration kill never runs the task's own
  code. **Paused since OP5b (2026-12-07, audit NE-4):** it declares no `cron`, so a deploy leaves it with no schedule. In
  its 306 runs (12-06 14:25Z → 12-07 15:50Z) it found 0 failed exports and sent 0 reports, and the CRM has not shipped
  `report` (it would answer 400). **To switch it back on** once the CRM accepts `report`: put `cron:
  CT_FAILURE_SWEEP_CRON` (every 5 min) back on the task and push (the Action deploys the worker), or, with no deploy, add an
  imperative schedule with the same cron to this task in the Trigger.dev dashboard (Tasks › ct-native-export-failures ›
  Schedules). Check with `GET https://api.trigger.dev/api/v1/schedules` (the task listed, `active: true`). Each run is
  ≈ 0.15 s on small-1x (≈ $0.02 a day at every 5 min).
- Env on Trigger.dev for both (names only): `TRENDING_API_URL` + `CT_EXPORT_API_KEY` (falls back to `TRENDING_API_KEY`),
  the R2 names of the list above; ffmpeg / ffprobe / exiftool come from the image (`FFMPEG_PATH`, `FFPROBE_PATH`,
  `EXIFTOOL_PATH`). Who may send (CT12): every person connected to the CRM in Settings › Trend Hub, on a deploy with the
  agency's API (`CT_EXPORT_ACCOUNT_IDS` is no longer read).

## Known edges
- A task that exits (paused, finished) and a new wake in the **same minute** share the idempotency key: the wake gets the
  finished task back and the run waits for the stuck net (10 min). E.g. `continue_run` within the minute of the pause.
- While Trigger.dev's queue is full, a run waiting for a slot past 10 min is woken again (a second queued task; the
  newest owns the run, the other exits on its first pass).
- Every outside event (a webhook settle, a continue, a batch's poke) starts a fresh task that supersedes the run's sleeping one —
  one short Trigger.dev run per event, never two loops on one run.
- Dev runs on Trigger.dev have a 10-minute default TTL; a delayed wake further out (a parent's heartbeat) may expire there.
