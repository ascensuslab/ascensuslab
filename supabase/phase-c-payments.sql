-- Phase C schema (see archive/docs/PHASE_C_PAYMENTS.md). Applied 2026-07-06.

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

-- DB-tunable knobs (POC: flat per-generation credit cost)
create table public.app_settings (key text primary key, value numeric not null);
insert into public.app_settings (key, value) values ('credit_cost_per_generation', 1);
alter table public.app_settings enable row level security;
create policy "settings readable" on public.app_settings for select using (true);
grant select on public.app_settings to anon, authenticated;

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

-- SAME GRANT GOTCHA AS PHASE B — raw-SQL tables don't get API-role DML by default:
grant select on public.credit_transactions to authenticated;
grant all    on public.credit_packs, public.app_settings, public.credit_transactions to service_role;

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
grant execute on function public.confirm_credit_payment to service_role;

-- Realtime on profiles → the header balance updates live when a payment lands
alter publication supabase_realtime add table public.profiles;
