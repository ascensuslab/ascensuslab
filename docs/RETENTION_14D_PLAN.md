# 14-Day Retention — implementation plan (NOT BUILT — future feature)

Status: designed 2026-08-02, deliberately parked. At ~7.7 GB total (inside
R2's 10 GB free tier) this saves ~$0.12/month — build it when video volume
pushes storage into real money. Estimated effort: ~half a day.

Scope decision (Daniel, 2026-08-13, still parked): the Library (`imports/`)
is PERMANENT — retention covers generations/uploads/describes only. Whether
carousels (`carousels/`, post-plan feature) join the 14-day clock is
undecided; settle it when this gets built.

## The rule

Every generation's FILES live 14 days, then: no view, no download, no Reuse.
The DB row survives forever (prompt/seed/params/history metadata) and is
explicitly marked expired. Uploads (i2i sources, bulk sources, driving
videos) follow the same clock.

## Core invariant — how DB and R2 stay synchronized

**The DB flag flips BEFORE the file disappears, never after.**

- R2 lifecycle rules delete at **15 days**; the DB marks expired at **14**.
- The one-day stagger means even a missed cron day can't produce a UI that
  links to an already-deleted file. Files may outlive their marking; never
  the reverse.

## Parts

### 1. R2 lifecycle rules (Daniel, Cloudflare dashboard — zero code)

Two rules on the bucket: delete objects under `generations/` after 15 days,
same for `uploads/`. Cloudflare owns the deletion — no S3-delete code in the
app, nothing to crash halfway. (Our S3 token can't manage lifecycle —
AccessDenied — so this is dashboard work.)

### 2. Migration (Daniel runs)

```sql
alter table public.generations add column if not exists expired_at timestamptz;
alter table public.describes   add column if not exists expired_at timestamptz;
-- partial index for the daily sweep
create index if not exists generations_retention_idx
  on public.generations (created_at)
  where status = 'completed' and expired_at is null;
```

### 3. Daily cron sweep (extend /api/cron/reconcile or a 2nd cron route —
Hobby allows 2 daily crons; REMEMBER: non-daily schedules make Vercel
REJECT the whole deployment)

```
update generations set expired_at = now()
 where status = 'completed' and expired_at is null
   and created_at < now() - interval '14 days';
```
Same for describes. Pure DB update, idempotent, no external calls.

### 4. App gates (all keyed off `expired_at`)

- History/cards (`src/app/page.tsx`, `src/app/history/*`, bulk batch page):
  render an "expired" placeholder instead of `<img>/<video>`; hide
  download + Reuse + describe buttons on expired rows.
- `reuseById`/`applyReuse`: expired → notice "expired under the 14-day
  retention" (reuse disabled, period — even though the recipe still exists).
- Select-and-download-all on the main page: skip expired rows.
- Nice-to-have: "expires in Nd" badge computed from `created_at` (kicks in
  under ~3 days left) so clients download in time.

### Explicitly NOT affected

- Reconcile / webhooks / refunds / R2-artifact fallback: only touch
  pending/processing rows, which are always way younger than 14 days.
- Templates & characters: LoRAs live on HF, settings in the DB — untouched.
- The generations row itself: kept forever (history list still shows what
  was made, when, with what settings — just no media).

### Edge cases accepted by design

- Re-running a >14-day-old bulk batch fails cleanly (sources gone) — fine,
  the batch is expired anyway.
- A source uploaded and used immediately expires on the same clock as the
  generations made from it, so "fresh gen referencing dead source" can't
  happen inside the 14-day window.

## Rollout order

1. Daniel: migration + the two lifecycle rules (rules start the 15-day
   clock from object creation — EXISTING old objects get deleted on the
   first pass, so warn clients / grab anything precious first).
2. Deploy cron sweep + UI gates BEFORE the first lifecycle pass fires.
3. Verify: synthetic old row → cron marks it → UI shows expired state; a
   fresh row is untouched; download-all skips expired.
