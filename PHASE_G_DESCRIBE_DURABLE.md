# Phase G — Make Describe durable (persist + async/webhook)

**Do this only after the current Describe + rescale work is committed, pushed, and verified live.** This is a
follow-up that hardens Describe; don't fold it into that pile.

## Problem
Describe is currently **synchronous and ephemeral**:
- The route holds the HTTP request open, calls WaveSpeed in sync mode, polls server-side, returns the text.
- Nothing is persisted — results vanish on reload, never appear in History.
- Credit-loss edge: if the request exceeds **Vercel's function duration cap** (Hobby ~10s default → 60s max;
  Pro up to 300s) Vercel **hard-kills the function**, so the `catch` refund never runs — credits deducted,
  no result. Tab-close mid-call loses the result too.

## Goal
Make a describe as durable as a generation: **persisted, in History, survives tab-close, and never eats a
credit on a dropped/killed request** — reusing the Phase E machinery (pending row → provider callback →
Realtime → reconcile) rather than inventing anything new.

---

## Phase 0 — RESEARCH FIRST, then pick the path (gates everything below)

WaveSpeed supports webhooks (`?webhook=<https-url>` query param on submit; callback payload
`{ id, model, input, outputs, status: "completed"|"failed", error, created_at }`; 3× retry w/ backoff;
their side auto-refunds credits within 3h on delivery failure). **But it is NOT confirmed that the
`any-llm/vision` endpoint (the one Describe uses) honors `?webhook=`** — the docs only demonstrate it on
image/video models.

**You must determine, before building:**
1. **Does `wavespeed-ai/any-llm/vision` support `?webhook=`?** Don't trust the docs — **test it
   empirically.** Submit a real vision task with `?webhook=<a URL you control>` and confirm a callback
   actually fires with the text in `outputs`. (Deploy the webhook route to a preview URL, or use a
   temporary public catch endpoint.) Read: `/docs/how-to-use-webhooks`, the `any-llm/vision` endpoint
   docs, and anything on LLM/vision async support.
2. **Signature verification** — read `/docs/verify-webhooks` for the exact header name + algorithm so the
   receiver can authenticate WaveSpeed callbacks.
3. **Async result polling shape** — confirm the get-result endpoint for a vision task (the current route
   already references `/predictions/{id}/result` and a `urls.get`) so reconcile can poll a pending row.

**Report findings to Daniel before implementing**, and pick the path:

- **Path A — vision supports webhooks (preferred):** go fully async, mirroring generation exactly.
- **Path B — vision does NOT support webhooks:** fall back to **sync-but-persist** (below). Still fixes
  history + tab-close; mitigate the Vercel-timeout edge with an explicit `maxDuration` on the route and by
  aligning the internal timeout to Vercel's real ceiling.

State clearly in your findings which path you're taking and why.

---

## Persistence (both paths)
Add a **`describes`** table, mirroring `generations`:
`id uuid pk · user_id · status (pending|completed|failed) · image_url · model · prompt · result_text ·
credits_charged · provider_task_id · usage jsonb · error · created_at · completed_at`.
- **RLS:** users read their own rows only. Enable **Realtime** on the table (same as `generations`).
- **Insert a `pending` row at the moment credits are deducted** — this is what makes the result
  recoverable if the browser or function dies.
- On success → conditional `pending → completed` update with `result_text` + `usage`. On failure →
  conditional `pending → failed` + **refund once** (reuse the idempotent transition pattern from
  `src/lib/generations.ts` / `applyTerminalStatus`; generalize it or write a describe-twin — your call,
  but keep the "only the first caller transitions, only a real transition refunds" guarantee).

## Path A — async + webhook (mirror Phase E)
- Submit to WaveSpeed **without** `enable_sync_mode`, with `?webhook=${APP_URL}/api/webhooks/wavespeed?token=<secret>&d=<rowId>`. Store the returned task id as `provider_task_id`.
- **`POST /api/webhooks/wavespeed`** — no session. Gate exactly like the RunPod webhook
  (`src/app/api/webhooks/runpod/route.ts`): timing-safe `?token=` check **plus** match the callback's `id`
  to the row's stored `provider_task_id` (a mismatch is 409, row untouched — a leaked token can't forge a
  result). **Also verify WaveSpeed's signature** per Phase-0 research as defense-in-depth. Map the payload
  → completed/failed → the idempotent transition. Add the route to the middleware public allowlist (it
  already exempts `/api/webhooks`).
- The submit route now **returns immediately** with `{ describeId }`; the UI shows a pending card and fills
  in when Realtime pushes the row update — same UX as a generation.

## Path B — sync + persist (fallback)
- Keep sync mode, but **insert the pending row before the WaveSpeed call** and update it to
  completed/failed after. History + tab-close are fixed because the row exists server-side.
- Set an explicit **`export const maxDuration`** on the route within your Vercel plan's limit, and make the
  internal timeout ≤ that so the code, not Vercel, controls termination (so the refund path always runs).

## Reconcile (both paths)
Extend the existing reconcile sweep (`src/lib/generations.ts` reconcile) to also pick up **`describes` rows
stuck on `pending`**: poll WaveSpeed's get-result endpoint by `provider_task_id`, apply the terminal
transition, and use the same age-gate rescue (fail+refund a row WaveSpeed no longer knows about, or one
that never got a task id). Runs on Describe/History mount, same as generations.

## History
Surface describes in History alongside generations (or a Describe sub-tab): image thumbnail, model, prompt,
result text, credits, timestamp. Read from the `describes` table; live-update via Realtime.

---

## Env / config
- New secret **`DESCRIBE_WEBHOOK_TOKEN`** (Path A) — random string, gates `/api/webhooks/wavespeed`. Add to
  `.env.local`, `.env.local.example` (placeholder), and **flag it for Daniel to add to Vercel (Prod +
  Preview)**. Server-only, never `NEXT_PUBLIC_`.
- `WAVESPEED_KEY` and `APP_URL` already exist.

## Done when
- A describe **persists** and shows in History; **reload keeps it**.
- **Tab-close mid-describe still lands the result** in History (Path A) / the row is completed server-side
  (Path B).
- **No credit is ever lost** on a dropped/killed request — a stuck `pending` row is reconciled + refunded.
- Idempotent: webhook + reconcile can both fire; no double-credit/refund, no double-complete.
- Findings doc states whether `any-llm/vision` supports webhooks and which path was taken.

## Hard rules
- **DB changes: give Daniel the SQL to review/run — do NOT apply migrations to the shared/prod database
  yourself.** (The `describes` table + RLS + Realtime go in a reviewed `supabase/phase-g-*.sql`; Daniel
  runs it. No silent prod mutations.)
- Never commit `.env*`; `DESCRIBE_WEBHOOK_TOKEN` is server-only.
- Reuse the Phase E idempotent-transition + reconcile machinery — don't reinvent credit accounting.
- Don't touch generation, the negative-prompt work, or the payment freeze.
- Keep provider handlers webhook-agnostic where they already are.
