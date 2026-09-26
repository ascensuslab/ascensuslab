# Phase B — Supabase (auth + generations + credits)  ·  v1 = GENERATION ONLY

> **Phase F additions (2026-07-07):** `profiles` gained `username` (unique, localpart-validated) and
> `is_active` (per-client kill switch). New service-role-only RPCs alongside `deduct_credits` /
> `refund_credits`: **`grant_credits(user, amount) → new balance`** (manual top-ups from the SQL editor)
> and **`create_client(username, password, credits=20)`** (one-step invite-only provisioning on
> `clients.realstagram.ai`). Starter credits stay **20**. See `supabase/phase-f-invite-only.sql`.

Turn the working single-user tool into a real multi-user app: accounts, saved generation history, and
credits. **Scope is generation only** — NO character creation / LoRA training in v1 (that's v2 and needs
training endpoints that don't exist yet). Keep the existing RunPod + R2 generation flow; just wrap it
with auth, persistence, and credit gating.

Daniel has created a fresh Supabase project and put the keys in `.env.local`
(`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) and enabled
**Email + Google** auth providers. The Google OAuth client (Client ID + Secret) is configured **in Google
Cloud Console + the Supabase dashboard** — it lives in Supabase, **NOT in the app**, so you need **no extra
env vars/secrets** for Google. Just verify **Auth → URL Configuration → Redirect URLs** includes
`http://localhost:3001/**` (dev) + the prod domain later.

## What you build

1. Supabase clients: a **browser** client (anon key) and a **server** client (service role, server-only).
2. **Auth**: login / signup pages + session middleware. Gate the generate + history routes (require a user).
   Support **both Email and Google** (Google is enabled in Supabase — no app secrets needed):
   - Google: a "Sign in with Google" button → `supabase.auth.signInWithOAuth({ provider:'google', options:{ redirectTo:'<origin>/auth/callback' } })`.
   - An `/auth/callback` route that exchanges the code for a session (`@supabase/ssr` pattern).
3. Run the **schema** below (SQL editor). Enable **Realtime** on `generations`.
4. Wire the **generation flow** (below): deduct credits → create row → submit with the per-user R2 prefix →
   persist status → display + history.
5. **Credits UI**: show balance; block generation + show "out of credits" when balance < cost.
6. **History page**: list the user's past generations (image + prompt + params), newest first.

## Schema (run in Supabase SQL editor)

```sql
-- profiles: one row per user; holds credits + plan
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  credits integer not null default 20,        -- starter credits so new users can try
  plan text not null default 'free',
  created_at timestamptz not null default now()
);

-- auto-create a profile on signup
create function public.handle_new_user() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id) values (new.id);
  return new;
end; $$;
create trigger on_auth_user_created
  after insert on auth.users for each row execute function public.handle_new_user();

-- generations: one row per generation
create table public.generations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending',      -- pending | processing | completed | failed
  endpoint text not null,                       -- 'raw' | 'turbo'
  provider_job_id text,                         -- RunPod jobRef  "endpoint:jobId"
  model text, mode text, sampler_backend text,
  prompt text,
  params jsonb,                                 -- steps, cfg, sampler, scheduler, seed, dims, loras, custom_lora_url...
  image_urls text[],                            -- R2 public URLs
  error text,
  r2_prefix text,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index on public.generations (user_id, created_at desc);

-- RLS: users see only their own rows; all WRITES go through the server (service role bypasses RLS)
alter table public.profiles enable row level security;
alter table public.generations enable row level security;
create policy "own profile read"     on public.profiles     for select using (auth.uid() = id);
create policy "own generations read" on public.generations  for select using (auth.uid() = user_id);

-- atomic credit deduction: returns true only if the user had enough
create function public.deduct_credits(p_user uuid, p_amount int)
  returns boolean language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update public.profiles set credits = credits - p_amount
    where id = p_user and credits >= p_amount;
  get diagnostics n = row_count;
  return n > 0;
end; $$;

-- refund on failure
create function public.refund_credits(p_user uuid, p_amount int)
  returns void language plpgsql security definer set search_path = public as $$
begin
  update public.profiles set credits = credits + p_amount where id = p_user;
end; $$;
```
Then: **Database → Replication / Realtime → enable on `public.generations`.**

## Generation flow (server route — the wrapper around what already works)

```
POST /api/generate  (authenticated)
  1. get user from the Supabase server session (401 if none)
  2. cost = credit cost (flat 1 for v1; can vary by backend/steps later)
  3. ok = rpc deduct_credits(user.id, cost)         → if !ok, 402 "out of credits"
  4. insert generations row {user_id, status:'pending', endpoint, model, mode, sampler_backend, prompt, params}
       → generation_id
  5. build the workflow (EXISTING logic — untouched) and set
       input.r2_prefix = `generations/${user.id}/${generation_id}`      ← per-user path (replaces dev/{ts})
  6. submit to RunPod → jobRef; on submit error → refund_credits + mark row 'failed' + 500
  7. update row {provider_job_id: jobRef, status:'processing', r2_prefix}
  8. return { generation_id, jobRef }

Status (KEEP polling for now — webhooks are the NEXT phase):
  /api/status?ids=<jobRef>  → poll RunPod → on COMPLETED:
     update generations set status='completed', image_urls=<urls>, completed_at=now() where provider_job_id=jobRef
     on FAILED: set status='failed', error=..., and refund_credits(user, cost)
  → client shows the image (unchanged UI)

History page: select * from generations where user_id = auth.uid() order by created_at desc   (RLS enforces ownership)
```

Notes:
- **Writes use the server (service-role) client**; the browser only *reads* (RLS-guarded). Never deduct
  credits or insert generations from the client.
- **R2 path**: `generations/{user_id}/{generation_id}/output_N.png`. The handler already honors `r2_prefix` —
  no handler/image change. (Retention tiers like `48h/7d/30d` can be added when plans exist; skip for v1.)
- Realtime is enabled now so the **webhook phase** can push updates without polling — but for v1 the existing
  poll still drives the UI. Don't rip out polling yet.

## Env vars (in `.env.local`, already added by Daniel)
```
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...      # server only — never send to the browser
```

## In scope / out of scope
- **In:** email auth, `profiles` + `generations` tables, credit deduction/refund, per-user R2 paths, history page, credits UI/gating.
- **Out (later phases):** payments/Stripe/crypto (Phase C — credits are just a starter grant for now),
  webhooks/zero-polling (Phase D), character creation + LoRA training (v2).

## Don't
- Don't change the workflow-building or the RunPod/R2 transport correctness — only wrap it.
- Don't expose the service-role key to the client. Don't let the client write credits or generations.
- Don't commit `.env*`.
