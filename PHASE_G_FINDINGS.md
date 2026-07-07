# Phase G — Phase 0 findings (2026-07-08)

## Question: does `wavespeed-ai/any-llm/vision` honor `?webhook=`?

**YES — empirically confirmed.** Test: submitted a real vision task (qwen/qwen3-vl-32b-instruct, a
known R2 image) to `POST /api/v3/wavespeed-ai/any-llm/vision?webhook=<webhook.site catch URL>`,
**without** `enable_sync_mode`.

- Submit returned immediately: `{ id, status: "created", urls.get: /api/v3/predictions/{id}/result }`.
- Task completed in a few seconds (poll confirmed).
- **Callback POST arrived ~5s later** at the catch URL with payload
  `{ id, model, input, outputs, urls, status: "completed", created_at, code, error, executionTime, timings }`
  — `id` matched the task, `outputs[0]` was the description text.
- Callback carried all three signature headers: `webhook-id`, `webhook-timestamp`,
  `webhook-signature: v3,<hex>`.

The docs only demonstrate webhooks on image/video models; in practice the LLM/vision endpoint uses the
same task infrastructure and fires them identically.

## Signature verification (from /docs/verify-webhooks)

- Scheme: **HMAC-SHA256** over the string `{webhook-id}.{webhook-timestamp}.{raw_body}` (raw bytes —
  do not re-serialize).
- Header: `webhook-signature: v3,<hex>` (take the part after the comma).
- Secret: `GET /api/v3/webhook/secret` (Bearer `WAVESPEED_KEY`) → returns `whsec_…`; **strip the
  `whsec_` prefix**, use the remainder as the HMAC key (no base64-decoding). Confirmed fetchable with
  our key.
- Constant-time compare; reject timestamps older than ~5 minutes.
- Delivery: up to 3 retries with backoff; endpoint must be public HTTPS and answer 2xx.

## Async polling shape (for reconcile)

`GET /api/v3/predictions/{taskId}/result` (also handed back as `urls.get` on submit) → same
`{ status: created|processing|completed|failed, outputs, error }` envelope under `data`.

## Decision: **Path A — fully async + webhook**

Reasons:
1. The blocking unknown is resolved — the exact endpoint we use fires verified callbacks.
2. It mirrors Phase E one-for-one (pending row → provider callback → Realtime → reconcile), so the
   idempotent-transition and refund guarantees are reused, not reinvented.
3. It eliminates the Vercel-timeout credit-loss class entirely — the submit route returns in
   ~hundreds of ms; nothing long-running holds a function open.
4. Defense-in-depth stacks three gates on the receiver: URL token (timing-safe) + payload-id must
   match the row's stored `provider_task_id` + WaveSpeed's HMAC signature.
5. Path B's mitigations (maxDuration alignment) remain inherently racy; with A the failure mode
   collapses to "webhook missed → reconcile completes it from the poll endpoint", which Phase E
   already proved out for generations.

Local dev note: WaveSpeed can't reach localhost, so dev completes pending describes via the reconcile
sweep (same as generations pre-webhook) — the webhook only attaches when `APP_URL` +
`DESCRIBE_WEBHOOK_TOKEN` are both set.
