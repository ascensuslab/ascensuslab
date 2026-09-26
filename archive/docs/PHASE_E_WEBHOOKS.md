# Phase E — RunPod webhooks + kill client polling

**Problem to fix:** generation status is only updated when the browser polls `/api/status`. Reload or
close the tab mid-job → the DB row is stuck `processing` forever even though RunPod finished and the
images are on R2. Main page also loses generations on reload (it holds them in React state, never
hydrates from the DB).

**Goal:** the server learns of completion from RunPod directly (webhook), writes the terminal status +
image URLs, and Realtime pushes it to the UI — works even if no tab is open. Plus a reconcile pass to
rescue rows that are already stuck / whose webhook got missed.

You (Fable) own the implementation and all the design/structure decisions below. This is a spec of
*what must be true when you're done*, not line-by-line instructions.

## Context you already have
- Submit + status transport: `src/lib/runpod.ts` (`submitJob`, `fetchStatus`, jobRef = `"{endpoint}:{jobId}"`).
- Generate route: `src/app/api/generate/route.ts` — inserts a `generations` row, submits, stores
  `provider_job_id = jobRef`, sets `status = "processing"`.
- The exact terminal-transition + refund logic already lives in `src/app/api/status/route.ts`
  (conditional `.in("status", ["pending","processing"])` update; refund-once only if a row actually
  transitioned; refund amount read from `params.creditCost`). **Reuse this logic — don't reinvent it.**
- `generations` has Realtime enabled already.
- NOWPayments webhook (`src/app/api/webhooks/nowpayments/route.ts`) is the reference for a session-less,
  token/signature-authenticated, idempotent webhook. Mirror its shape.

## Requirements

### 1. Extract the terminal-transition logic into one shared helper
Right now `/api/status` is the only place that turns a RunPod result into a DB update + refund. The
webhook and the reconcile pass need the identical behavior. Pull it into one function (e.g.
`applyTerminalStatus(admin, jobRef, status)` in `src/lib/generations.ts`) and have `/api/status`, the
webhook, and reconcile all call it. It MUST stay idempotent — webhook, a late poll, and reconcile can
all fire for the same job, and none may double-credit or double-refund. The conditional
`.in("status", ["pending","processing"])` guard is what makes that safe; keep it.

### 2. RunPod webhook receiver — `POST /api/webhooks/runpod`
- RunPod calls this when a job reaches a terminal state. Add `webhook: <url>` at the **top level** of the
  `/run` body in `submitJob` (sibling to `input`, not inside it). Build the URL from `APP_URL`.
- **Auth:** the route has no session. Gate it with a shared secret in the URL —
  `?token=<RUNPOD_WEBHOOK_TOKEN>` — and reject on mismatch (timing-safe compare). Add the route to the
  middleware public-path allowlist (it already exempts `/api/webhooks`, so this is covered — verify).
- **Payload:** RunPod POSTs the same body as `/status` — `{ id, status, output }`. `id` is the bare
  jobId; our stored `provider_job_id` is `"{endpoint}:{jobId}"`. Decide how to match the row robustly
  (recommend embedding the generation id in the webhook URL at submit, e.g. `?token=...&gen=<row.id>`,
  and still verifying the payload's jobId matches that row's `provider_job_id` so a valid token can't be
  used to mark the wrong row done). Map the payload onto the app's `JobStatus` shape (reuse
  `fetchStatus`'s mapping — same COMPLETED-with-`output.error`, empty-images, FAILED handling) and call
  `applyTerminalStatus`.
- Return 2xx once handled. Non-2xx makes RunPod retry — fine, because step 1 is idempotent.

### 3. Reconcile pass — rescue stuck / missed rows
A path that, for a user's non-terminal rows (`status in (pending, processing)`), reads
`provider_job_id` from the DB, calls `fetchStatus`, and runs `applyTerminalStatus`. This does NOT depend
on the browser remembering jobRefs — it reads them from the DB — so it fixes the rows already stuck.
Trigger it on studio/history mount (and it's fine to also expose it as a plain endpoint). This is the
safety net for any webhook that never arrived.

### 4. Main page: hydrate from DB + Realtime, drop the fast poll
- On mount, load the user's recent `generations` from Supabase into the `jobs` list so a reload no longer
  loses them.
- Subscribe to Supabase **Realtime** on `generations` (filtered to the current `user_id`) and update the
  UI as rows flip to `completed`/`failed` with their `image_urls`.
- With webhook + Realtime + reconcile-on-mount in place, remove the per-1s `/api/status` polling loop
  (or reduce it to a slow fallback — your call). The point is the UI updates without the tab having to
  babysit the job.

## Env / config (flag what Daniel must set — don't touch dashboards yourself)
- New secret `RUNPOD_WEBHOOK_TOKEN` (any long random string). Add to `.env.local`, `.env.local.example`
  (as a placeholder), and tell Daniel to add it to **Vercel** (Production + Preview) and redeploy.
- `APP_URL` is already set — the webhook URL is built from it. In local dev RunPod can't reach
  `localhost`, so webhooks only fire in prod; the reconcile pass covers local testing.

## Done when
- [ ] Start a generation, **close the tab**, reopen later → it shows `completed` with images (webhook did it).
- [ ] The rows currently stuck on `processing` flip to their real status after a reconcile.
- [ ] Reload mid-generation → the generation is still on the main page and updates live via Realtime.
- [ ] No double credit/refund when webhook + reconcile both fire for the same job.
- [ ] `RUNPOD_WEBHOOK_TOKEN` documented for Daniel to add to Vercel.

## Hard rules (unchanged)
- Never commit `.env*`. `RUNPOD_WEBHOOK_TOKEN` is server-only — never `NEXT_PUBLIC_`.
- Don't change the validated workflow-patching logic.
- Keep the RunPod handler webhook-agnostic — RunPod fires the webhook; the handler just returns URLs.
