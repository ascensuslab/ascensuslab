# The workflow-run worker (Trigger.dev) — slice E5, 2026-10-12

A workflow run used to advance only inside short-lived functions (the MCP ≈ 60 s, a webhook 120 s, the minute tick and the
run route 300 s), each with a time floor per step. With eight items at once the tick started 1–2 paid steps a minute (E1).
The worker gives the engine a host with no clock: the Trigger.dev task **`workflow-run`** (`src/trigger/workflowRun.ts`),
one per run row, loops `advanceRun` with a 15-minute budget and sleeps (`wait.until`, free) while a provider works.
Nothing in the engine changed shape: the runner is still "advance this run with this budget"; the lease and the claims
still make every caller safe.

## The switch
| Where | `WORKFLOWS_WORKER` | `TRIGGER_SECRET_KEY` | Mode |
|---|---|---|---|
| dev, the walks, every golden | unset (or `tick`) | — | **tick** — the engine exactly as before E5 |
| Vercel with the worker | `trigger` | the prod secret key | **trigger** |
| inside the task | not needed | not needed | always **trigger** (`runAsWorker`) |

The switch needs both values; one without the other is tick mode.

## How a run flows
**Tick mode** (default): unchanged. The run route advances ≤ 120 s, the settle hook advances with the webhook's
remainder, the minute tick (`advanceDueRuns`) serves the due runs oldest-first (the head 120 s), a batch parent advances
its admitted children inline with a share each.

**Trigger mode:**
1. **Create.** The run route calls `wakeRun(run, user)` and answers at once with the queued run (no inline advance; a
   wake that fails → the 120 s inline advance as before). The MCP's `run_workflow` still advances 40 s itself; its
   release wakes the task (below).
2. **The task** (`runWorker`, `src/lib/workflows/worker.ts`) takes the run (`params.worker = "trigger"`,
   `params.workerTask = <its Trigger.dev run id>` — the newest task owns the run; an older one exits when it sees another
   id), then loops: terminal / paused → returns its summary; the lease held by another caller → 15 s; `next_wake_at`
   ahead (a provider at work) → `wait.until` that time; due → `tick.serviceRun` with `NO_CLOCK_MS` (15 min): the run's
   in-flight rows polled at their providers, missed settles, expired claims, then `advanceRun` — and one log line
   (`runId`, `started`, `settled`, `status`, the running steps, `usedMs`, `nextWakeAt`). An advance that moved nothing
   and is due again waits 15 s (60 s with no wake time) — it never spins. Capped at 6 h of the task's life / 2 000 passes;
   five throws in a row fail the task (Trigger.dev's retries, then the stuck net).
3. **A provider settles** (the Atlas / RunPod webhook, a reconcile poll): the settle hook settles the step and wakes
   the run's task at once instead of advancing inline. Inside the task (its own poll) the wake is "self" — the loop goes on.
4. **advanceRun's hooks** (both no-ops in tick mode): at the release, a live run with a `next_wake_at` is woken at that
   time (delayed); `pokeRun` wakes; a **batch parent** flips each admitted child queued → running (due now) and wakes it —
   every item advances in its own task at once (a wake that fails → that child is advanced inline). A child's advance
   advances its parent (the parent admits the next item). The parent's own task mostly sleeps on its 10-minute heartbeat.
5. **The minute tick** in trigger mode is the net only: the **stuck runs** (`src/lib/workflows/stuck.ts` — live, past
   `next_wake_at` by more than 10 min, no live lease: no live task) are woken again; a run whose wake fails is served
   inline as in tick mode. It advances nothing else. (Both modes: the sweep also runs the trending copy jobs' net.)

`wakeRun(runId, userId, at?)` = `tasks.trigger("workflow-run", { runId, userId }, { idempotencyKey: "<runId>:<minute of
at>", idempotencyKeyTTL: "1h", concurrencyKey: userId, delay: at (when later than now) })` — one task per run per wake
minute, however many callers ask. Never throws.

**The floors** (the model node's 45 s + 10 s per file ≤ 110 s, the llm node's 15 / 45 / 60 s, the paid 45 s) compare
against the budget the advance was given; with `NO_CLOCK_MS` they all pass. No floor assumes a wall clock: the run cores
(`models/run.ts`, `wanStart.ts`, `upscaleStart.ts`) take the node's `ctx.deadlineMs` (now + 15 min − 1.5 s in the worker)
and fall back to `now + 280 s` only when called with none (the bars). The lease of a worker advance is the budget + 10 s,
so a task that dies mid-advance holds its run ≤ 15 min.

**Observability:** `get_run` and the run view (`RunView.worker`) say `worker: "trigger" | "tick"` (`params.worker`;
absent = tick); `lease_by` / `claimed_by` = `worker` for the task's writes; the task's log lines on Trigger.dev, tagged
`run_<id>`.

## Concurrency
`queue: { name: "runs" }`, `concurrency: { perKey: 10, total: 20 }` with `concurrencyKey: userId` on every trigger: 20 at
once in all (the free plan), 10 for one account (a batch's 8 items + its parent + one more). A run waiting ≥ 60 s is
checkpointed and frees its slot; the 15 s lease waits hold theirs.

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
- NOT needed: `WORKFLOWS_WORKER` (the task is always trigger mode), `WORKFLOWS_TICK_SECRET` (the task calls no route — it
  imports the engine), `TRIGGER_SECRET_KEY` (the platform's own inside a task)

## Env on Vercel (Fable)
`WORKFLOWS_WORKER=trigger`, `TRIGGER_SECRET_KEY` (the prod environment's secret key). Unset either → tick mode.

## Deploy (Fable)
The engine reaches **ffmpeg** (the llm node's video frames, the measure node, the poster a Wan settle cuts —
`posterServer.ts`) and **sharp** (the llm node's pictures). A local esbuild bundle of the task (5.9 MB, `sharp`
external) loads in plain node with no env, the registry (7 nodes), both settle modules and the hook included, and
`ffmpeg-static` answers `FFMPEG_BIN`. The image needs both, so `trigger.config.ts` should gain (not done in E5 — the
file was not in the slice):
```ts
import { ffmpeg } from "@trigger.dev/build/extensions/core";
// …
build: {
  external: ["sharp"],
  extensions: [ffmpeg()],   // installs ffmpeg, sets FFMPEG_PATH / FFPROBE_PATH; set FFMPEG_BIN to the same path
},
```
Then `npm run trigger:deploy` (prod), set the env above, then `WORKFLOWS_WORKER=trigger` + `TRIGGER_SECRET_KEY` on Vercel.

**Since SW1 the Action deploys the worker** (`.github/workflows/deploy.yml`, the `worker` job — nobody runs `trigger:deploy` by
hand). Since OF1 (2026-11-05) its rule is **any change under `src/lib/`** (+ `src/trigger/`, `trigger.config.ts`,
`package-lock.json`) since the last green run: the task bundles far more of `src/lib` than the old hand-kept list knew (the nodes
reach `mcp/`, `charactersServer`, `carousel/`, `wanSettle` → `posterServer`, `storageOwners` …), and bc1ea7d nearly shipped a
rule change to Vercel only. **The window:** the `worker` job runs after the Vercel job (`needs: deploy`), so the site is new
minutes before the worker image. A run made in that window is advanced by the OLD worker and answers with the old rule's words;
and a task already sleeping in `wait.until` stays on its old version until a fresh wake (a webhook, an outside advance)
supersedes it. Test a worker-side change only after BOTH jobs are green, with a FRESH run.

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
- **`trending-account-types`** (the 10-minute schedule of AT1): **retired by SY1** — the file is gone, so the next deploy
  drops the schedule; the agency pushes `account_type.*` and the hourly mirror reconciles them.
- Env on Trigger.dev, on top of the list above (names only — Fable sets them): `TRENDING_API_URL`, `TRENDING_API_KEY`;
  optional `TRENDING_MAX_COPY_BYTES`. Supabase and R2 are already listed. On Vercel, `TRENDING_SOURCE=store` flips the
  read path once the backfill has run (default agency). `TRIGGER_SECRET_KEY` (already there for the worker) lets the
  webhook queue copies.

## Known edges
- A task that exits (paused, finished) and a new wake in the **same minute** share the idempotency key: the wake gets the
  finished task back and the run waits for the stuck net (10 min). E.g. `continue_run` within the minute of the pause.
- While Trigger.dev's queue is full, a run waiting for a slot past 10 min is woken again (a second queued task; the
  newest owns the run, the other exits on its first pass).
- Every outside event (a webhook settle, an outside advance) starts a fresh task that supersedes the run's sleeping one —
  one short Trigger.dev run per event, never two loops on one run.
- Dev runs on Trigger.dev have a 10-minute default TTL; a delayed wake further out (a parent's heartbeat) may expire there.
