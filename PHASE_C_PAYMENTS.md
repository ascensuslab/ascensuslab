# Phase C — Payments (crypto credit top-ups via NOWPayments)

Let users **buy credit packs with crypto**. One-time packs only (no subscriptions), crypto only (no Stripe).
Provider = **NOWPayments** (custodial, settles to USDT-TRC20). Keys are already in `.env.local`
(`NOWPAYMENTS_API_KEY`, `NOWPAYMENTS_IPN_SECRET`). Builds on Phase B (auth + `profiles.credits` + generations).

## Credit packs — a DB table so Daniel edits pricing LIVE (no redeploy)
Store packs in a `credit_packs` table (schema below), seeded with:

| id | label | usd | credits |
|---|---|---|---|
| starter | Starter | 5 | 100 |
| plus | Plus | 15 | 350 |
| pro | Pro | 40 | 1000 |

**Editing:** Daniel changes a price/credits value (or toggles `active`, or adds a row) in the **Supabase
dashboard → it's live immediately**, no code change or deploy. The client sends only a `packId`; the
**server re-reads `usd` + `credits` from the table** for the actual charge — **never trust client-sent amounts.**

### Also make the per-generation credit COST DB-tunable (POC — real numbers TBD)
Phase B's generate route deducts a fixed cost per generation. Make that a DB value too, so Daniel tunes it
from the dashboard without a deploy (this is a proof-of-concept; exact cost/margin math comes later). Add a
tiny key/value settings table:
```sql
create table public.app_settings (key text primary key, value numeric not null);
insert into public.app_settings (key, value) values ('credit_cost_per_generation', 1);
alter table public.app_settings enable row level security;
create policy "settings readable" on public.app_settings for select using (true);
grant select on public.app_settings to anon, authenticated;
```
Update the generate route to read `credit_cost_per_generation` (default 1 if missing) and deduct that. One
flat number is fine for the POC; per-model/backend pricing (e.g. grid/dual cost more) can come later.

## What you build
1. **DB** (below): `credit_transactions` table + an atomic, idempotent `confirm_credit_payment` RPC.
2. **Checkout route** `POST /api/credits/checkout` (auth): pack → create a pending txn → create a NOWPayments
   invoice → return its `invoice_url` for the client to redirect to.
3. **IPN webhook** `POST /api/webhooks/nowpayments`: verify signature → on `finished`, credit idempotently.
4. **UI**: a "Buy credits" page (packs → checkout), success/pending state, live balance update.

## Schema (run in Supabase SQL editor)
```sql
-- editable packs — change prices/credits here anytime (dashboard), no deploy
create table public.credit_packs (
  id text primary key,                        -- 'starter' | 'plus' | 'pro' | ...
  label text not null,
  usd numeric not null,
  credits integer not null,
  active boolean not null default true,
  sort_order int not null default 0
);
insert into public.credit_packs (id, label, usd, credits, sort_order) values
  ('starter','Starter',  5,  100, 1),
  ('plus',   'Plus',    15,  350, 2),
  ('pro',    'Pro',     40, 1000, 3);
alter table public.credit_packs enable row level security;
create policy "packs readable" on public.credit_packs for select using (active);  -- public pricing
grant select on public.credit_packs to anon, authenticated;

create table public.credit_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null default 'nowpayments',
  provider_payment_id text,                 -- NOWPayments payment_id (reference/debug)
  pack text not null,
  credits integer not null,
  amount_usd numeric not null,
  pay_currency text,                        -- what the customer actually paid in (e.g. usdttrc20)
  status text not null default 'pending',   -- pending | confirmed | failed | expired
  created_at timestamptz not null default now(),
  confirmed_at timestamptz
);
create index on public.credit_transactions (user_id, created_at desc);

alter table public.credit_transactions enable row level security;
create policy "own tx read" on public.credit_transactions for select using (auth.uid() = user_id);

-- ⚠️ SAME GRANT GOTCHA AS PHASE B — grant the API roles (raw-SQL tables don't get these by default):
grant select on public.credit_transactions to authenticated;
grant all    on public.credit_transactions to service_role;

-- Credit a user for a payment. ATOMIC + IDEMPOTENT: only the first call for a txn does anything.
-- p_txn = credit_transactions.id (we pass it to NOWPayments as order_id when creating the invoice).
create function public.confirm_credit_payment(p_txn uuid, p_payment_id text)
  returns boolean language plpgsql security definer set search_path = public as $$
declare v_user uuid; v_credits int; n int;
begin
  update public.credit_transactions
     set status = 'confirmed', confirmed_at = now(), provider_payment_id = p_payment_id
   where id = p_txn and status = 'pending'
   returning user_id, credits into v_user, v_credits;
  get diagnostics n = row_count;
  if n = 0 then return false; end if;                 -- duplicate webhook or unknown txn → no-op
  update public.profiles set credits = credits + v_credits where id = v_user;
  return true;
end; $$;
```
Then enable **Realtime on `profiles`** (so the header balance updates live when a payment credits the user).

## Checkout flow  `POST /api/credits/checkout`  (authenticated)
```
1. get user (401 if none); read packId; look up {usd, credits} from the `credit_packs` table (server-side, must be active).
2. insert credit_transactions {user_id, pack, credits, amount_usd, status:'pending'} → txnId (uuid).
3. create the NOWPayments invoice:
     POST https://api.nowpayments.io/v1/invoice
     headers: { "x-api-key": NOWPAYMENTS_API_KEY, "Content-Type": "application/json" }
     body: {
       price_amount: usd, price_currency: "usd",
       order_id: txnId,                              // ← how the webhook finds this txn
       ipn_callback_url: `${APP_URL}/api/webhooks/nowpayments`,
       success_url: `${APP_URL}/credits?status=success`,
       cancel_url:  `${APP_URL}/credits?status=cancel`
     }
   → returns { invoice_url }
4. return { invoice_url } → client redirects the browser to it (hosted NOWPayments checkout; user picks coin, pays).
```

## IPN webhook  `POST /api/webhooks/nowpayments`
```
1. read the RAW request body (needed for signature verification).
2. verify the signature:
     header `x-nowpayments-sig` must equal
     HMAC_SHA512( JSON.stringify(body with keys SORTED alphabetically), NOWPAYMENTS_IPN_SECRET )
   → reject 400 if it doesn't match. (Sorted-keys is a NOWPayments quirk — don't skip it.)
3. parse { order_id (=txnId), payment_status, payment_id, pay_currency, ... }.
4. if payment_status === "finished":                 // fully paid + settled to your balance
       ok = rpc confirm_credit_payment(order_id, payment_id)   // via SERVICE-ROLE client; idempotent
   else if payment_status in ("failed","expired","refunded"):
       mark that txn 'failed' (optional).
   // ignore intermediate statuses: waiting / confirming / confirmed / sending / partially_paid
5. return 200 quickly (NOWPayments retries non-200 per your IPN retry settings).
```
- **Credit only on `finished`** (custodial = money is in your NOWPayments balance). Don't credit on
  `partially_paid` in v1.
- Idempotency is guaranteed by the RPC (the `status='pending'` guard), so webhook retries can't double-credit.
- Use the **service-role** Supabase client here (no user session on a webhook).

## UI
- **Buy-credits page** (`/credits`): render the packs from the server config → each button POSTs to
  `/api/credits/checkout` → redirect to the returned `invoice_url`.
- Handle `?status=success|cancel` on return. The actual credit lands via the webhook (async), so show
  "payment received, credits will appear shortly" and let **Realtime on `profiles`** update the balance
  (or poll the balance briefly).
- Wire the existing "Out of credits" state to a "Buy credits" link.

## NOWPayments dashboard (Daniel — one remaining step)
- Settings → IPN → **Webhook URL** = `https://<public-host>/api/webhooks/nowpayments`. For local testing,
  tunnel `localhost:3001` (`ngrok http 3001` / `cloudflared`) and use that URL; in prod use the real domain.
  (The IPN secret is already generated + in `.env.local`.)

## Env vars (already set)
```
NOWPAYMENTS_API_KEY=...        # server only — create invoices
NOWPAYMENTS_IPN_SECRET=...     # server only — verify webhook HMAC
```
You'll also need the app's base URL for the callback/success URLs — use an `APP_URL` (or derive from the request/host).

## Security / don't
- **Verify the IPN signature** on every webhook; reject mismatches. Never credit on an unverified call.
- **Server owns the numbers** — credits/price come from the server pack config keyed by `packId`, never the client.
- Idempotent crediting via the unique-per-txn RPC guard (retries safe).
- `NOWPAYMENTS_API_KEY` + `NOWPAYMENTS_IPN_SECRET` are **server only** — never client / `NEXT_PUBLIC_`.
- Out of scope: subscriptions, Stripe/fiat, refunds/withdrawals (you handle payouts in the NOWPayments dashboard).

## Next phase after this
RunPod webhooks → kill client polling (RunPod `webhook` field → `/api/webhooks/runpod` → update `generations`
→ Realtime). See `docs/PRODUCTION_ROADMAP.md`.
