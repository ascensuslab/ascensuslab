-- Phase BO — the app's daily spend cap per user (2026-10-24, hardening H2 — opus5-changes/2026-10-24-hardening/BRIEFS.md;
-- security audit S1 / F1 / F6, scaling audit P8; Daniel's default, accepted with "go": "curated models only, plus one
-- per-user daily cap on app-paid spend"; docs/WORKFLOWS.md "Spend caps (H2)").
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — or applied by Fable through the Management API on Daniel's
-- word ("apply"). Not applied by an agent. PITR is OFF on the project: confirm a backup in the dashboard first.
-- Part 1 is ONE transaction; part 2 (one index, `concurrently`) cannot run inside one: run it ON ITS OWN afterwards (as
-- phase-bn did). It only ADDS: two columns, one table, its indexes, eight functions (one of them, guard_spent_today,
-- re-created with one more term); nothing is dropped; a second run changes nothing (if-not-exists / or-replace).
-- Depends on phase-aw (spend_claims, guard_num, guard_est_swap_usd) and phase-ao (workflow_steps).
--
-- WHY. Any signed-in user could spend without limit on the APP's keys (the LLM calls of workflow steps, the GPU worker):
-- session runs never met the MCP guard, and on token runs an llm step took no claim and usdOnRow hid its cost. The app
-- (src/lib/appSpend.ts) now claims every app-paid start against ONE cap per user per UTC day. The app works before this
-- runs (a best-effort read, no claims, the default $25); this makes the decision atomic and the claims real.
--
--   profiles.app_daily_cap_usd   what the app's own keys may spend for this user per UTC day (default 25.00). Raise one:
--                                update public.profiles set app_daily_cap_usd = 100 where id = '<user uuid>';
--                                profiles has a select-own policy and NO update policy: a user cannot raise their own.
--   app_spend_claims             the app-paid starts in progress (open = not released, not settled, not expired) and the
--                                calls no row carries (SETTLED: they count for the rest of the UTC day)
--   app_row_usd(status, mode, params)      = appSpend.ts appRowUsd: what one generations row cost the APP — a swap's GPU
--                                (gpuSeconds × 0.00044 once settled, guard_est_swap_usd while in flight, 0 once failed
--                                without them) + its writer's promptMeta.usd; an upscale 0; any other row analysisUsd +
--                                gpuSeconds × 0.00044; the writer / analysis money of a row a WORKFLOW made
--                                (params.workflow.runId) left out — its llm step counts it. params.atlasUsd (the user's own
--                                key) is never counted. scripts/spend-cap-golden.mts pins the TS — change both together.
--   app_spend_today(user, now)   { spent_usd, open_usd }: today's rows (created since 00:00 UTC) + today's workflow steps
--                                without a row (finished since 00:00 UTC; llm ones or any with usd > 0: usd +
--                                outputs.usd of an llm step — usdOnRow only moves the cost between the two) + the claims
--                                settled today; open = the open claims
--   app_spend_status(user)       { cap_usd, spent_usd, open_usd } — the run's check (no lock, no write)
--   claim_app_spend(user, usd, what, ref, ttl_seconds)  a per-USER advisory lock, then refuses when spent + open + usd >
--                                cap (+1e-9: exactly up to the cap is allowed) → { ok: false, reason: 'cap', cap_usd,
--                                spent_usd, open_usd } (the figures WITHOUT this claim) — or records the claim →
--                                { ok: true, claim_id, cap_usd, spent_usd, open_usd (with it) }; 'bad_estimate' for a
--                                null / negative usd. TTL 60–3600 s (the app asks 600).
--   release_app_spend(user, claim)          { released } — the start's row carries the cost now, or nothing was spent
--   settle_app_spend(user, claim, usd)      { settled } — the call's real cost, counted for the rest of the UTC day
--   F6 (the token guard, phase-aw): spend_claims.settled_at + settle_spend(user, claim, usd) { settled } — a token's claim
--                                CHARGED at the call's real cost (write_video_prompt: no row carries it) — and
--                                guard_spent_today re-created to count the claims settled today (until now such a claim
--                                expired after 6 min, so the token's cap refilled every 6 min).
--
-- Reads / writes: the service role only (the functions are not executable by anon / authenticated). app_spend_claims has
-- RLS on and no policy.
--
-- To check AFTER running (read-only):
--   select column_name, column_default from information_schema.columns
--    where table_name = 'profiles' and column_name = 'app_daily_cap_usd';                       -- 25.00
--   select proname from pg_proc where proname in ('app_row_usd','app_spend_today','app_spend_status','claim_app_spend',
--     'release_app_spend','settle_app_spend','settle_spend','guard_spent_today');                 -- 8 rows
--   select p.id, p.app_daily_cap_usd, public.app_spend_status(p.id) from public.profiles p;      -- today's figures per user
--   select count(*) from public.app_spend_claims;                                                 -- 0

-- ═══ PART 1 — one transaction ═══════════════════════════════════════════════════════════════════════════════════════
begin;

-- 1 · the cap
alter table public.profiles add column if not exists app_daily_cap_usd numeric not null default 25.00
  check (app_daily_cap_usd >= 0);
comment on column public.profiles.app_daily_cap_usd is
  'phase-bo (H2): what the app''s own keys (LLM calls, the GPU worker, the prompt writer) may spend for this user per UTC day — src/lib/appSpend.ts. Raised by hand.';

-- 2 · the ledger
create table if not exists public.app_spend_claims (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  usd         numeric not null default 0 check (usd >= 0),
  what        text not null default '',
  ref         text,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  released_at timestamptz,
  settled_at  timestamptz
);
create index if not exists app_spend_claims_open_idx on public.app_spend_claims (user_id, expires_at)
  where released_at is null and settled_at is null;
create index if not exists app_spend_claims_settled_idx on public.app_spend_claims (user_id, settled_at)
  where settled_at is not null;
create index if not exists app_spend_claims_user_created_idx on public.app_spend_claims (user_id, created_at);
alter table public.app_spend_claims enable row level security;
revoke all on public.app_spend_claims from anon, authenticated;
grant all on public.app_spend_claims to service_role;
comment on table public.app_spend_claims is
  'phase-bo (H2): app-paid starts in progress (open: not released / settled / expired) and calls no row carries (settled: counted for the UTC day). Service role only.';

-- 3 · appSpend.ts's arithmetic in SQL
create or replace function public.app_row_usd(p_status text, p_mode text, p_params jsonb) returns numeric
language plpgsql immutable set search_path = public as $$
declare
  p      jsonb := coalesce(p_params, '{}'::jsonb);
  failed boolean := p_status is not distinct from 'failed';
  by_wf  boolean := coalesce(p -> 'workflow' ->> 'runId', '') <> '';
  steps  jsonb := p -> 'swap' -> 'steps';
  batch  jsonb := p -> 'swap' -> 'batch';
  sec    numeric := greatest(coalesce(public.guard_num(p -> 'gpuSeconds'), 0), 0);
  run    numeric;
begin
  if p_mode is not distinct from 'swap' or (steps is not null and jsonb_typeof(steps) <> 'null') then
    run := case
      when sec > 0 then sec * 0.00044
      when failed then 0
      else coalesce(public.guard_est_swap_usd(
        case when steps is null or jsonb_typeof(steps) = 'null' then 80 else public.guard_num(steps) end,
        case when batch is null or jsonb_typeof(batch) = 'null' then 1 else public.guard_num(batch) end), 0)
    end;
    return run + case when by_wf then 0 else greatest(coalesce(public.guard_num(p -> 'promptMeta' -> 'usd'), 0), 0) end;
  end if;
  if p_mode is not distinct from 'upscale' or (p -> 'upscale' is not null and jsonb_typeof(p -> 'upscale') <> 'null') then
    return 0;
  end if;
  return (case when by_wf then 0 else greatest(coalesce(public.guard_num(p -> 'analysisUsd'), 0), 0) end) + sec * 0.00044;
end $$;

create or replace function public.app_spend_today(p_user uuid, p_now timestamptz) returns jsonb
language plpgsql stable set search_path = public as $$
declare
  day_start   timestamptz := date_trunc('day', p_now at time zone 'UTC') at time zone 'UTC';
  rows_usd    numeric;
  steps_usd   numeric;
  settled_usd numeric;
  open_usd    numeric;
begin
  select coalesce(sum(public.app_row_usd(g.status, g.mode, g.params)), 0) into rows_usd
    from public.generations g
   where g.user_id = p_user and g.created_at >= day_start;
  select coalesce(sum(greatest(s.usd, 0)
           + case when s.kind = 'llm' then greatest(coalesce(public.guard_num(s.outputs -> 'usd'), 0), 0) else 0 end), 0)
    into steps_usd
    from public.workflow_steps s
   where s.user_id = p_user and s.finished_at >= day_start and s.generation_id is null
     and (s.kind = 'llm' or s.usd > 0);
  select coalesce(sum(c.usd), 0) into settled_usd
    from public.app_spend_claims c
   where c.user_id = p_user and c.settled_at is not null and c.settled_at >= day_start;
  select coalesce(sum(c.usd), 0) into open_usd
    from public.app_spend_claims c
   where c.user_id = p_user and c.released_at is null and c.settled_at is null and c.expires_at > p_now;
  return jsonb_build_object('spent_usd', round(rows_usd + steps_usd + settled_usd, 6), 'open_usd', round(open_usd, 6));
end $$;

create or replace function public.app_spend_status(p_user uuid) returns jsonb
language plpgsql stable set search_path = public as $$
declare
  cap numeric;
  t   jsonb;
begin
  select app_daily_cap_usd into cap from public.profiles where id = p_user;
  t := public.app_spend_today(p_user, now());
  return t || jsonb_build_object('cap_usd', coalesce(cap, 25.00));
end $$;

-- 4 · the claim, its release, its settle
create or replace function public.claim_app_spend(p_user uuid, p_usd numeric, p_what text, p_ref text, p_ttl_seconds int)
returns jsonb language plpgsql volatile set search_path = public as $$
declare
  cap    numeric;
  ts     timestamptz;
  t      jsonb;
  spent  numeric;
  opened numeric;
  cid    uuid;
  ttl    int := least(greatest(coalesce(p_ttl_seconds, 600), 60), 3600);
begin
  if p_usd is null or p_usd < 0 then
    return jsonb_build_object('ok', false, 'reason', 'bad_estimate');
  end if;
  -- every app claim of this user waits here for the one before it (released at commit)
  perform pg_advisory_xact_lock(hashtextextended('claim_app_spend:' || p_user::text, 0));
  select app_daily_cap_usd into cap from public.profiles where id = p_user;
  cap := coalesce(cap, 25.00);
  ts := clock_timestamp(); -- after the wait: the claims committed meanwhile are visible below
  t := public.app_spend_today(p_user, ts);
  spent  := (t ->> 'spent_usd')::numeric;
  opened := (t ->> 'open_usd')::numeric;
  if spent + opened + p_usd > cap + 0.000000001 then
    return jsonb_build_object('ok', false, 'reason', 'cap', 'cap_usd', cap, 'spent_usd', spent, 'open_usd', opened);
  end if;
  insert into public.app_spend_claims (user_id, usd, what, ref, created_at, expires_at)
  values (p_user, p_usd, left(coalesce(p_what, ''), 80), left(p_ref, 200), ts, ts + make_interval(secs => ttl))
  returning id into cid;
  -- housekeeping: this user's claims older than a week go (open ones stopped counting long ago; settled ones are days old)
  delete from public.app_spend_claims where user_id = p_user and created_at < ts - interval '7 days';
  return jsonb_build_object('ok', true, 'reason', null, 'claim_id', cid, 'cap_usd', cap, 'spent_usd', spent,
    'open_usd', round(opened + p_usd, 6));
end $$;

create or replace function public.release_app_spend(p_user uuid, p_claim uuid) returns jsonb
language plpgsql volatile set search_path = public as $$
begin
  update public.app_spend_claims set released_at = clock_timestamp()
   where id = p_claim and user_id = p_user and released_at is null and settled_at is null;
  return jsonb_build_object('released', found);
end $$;

create or replace function public.settle_app_spend(p_user uuid, p_claim uuid, p_usd numeric) returns jsonb
language plpgsql volatile set search_path = public as $$
begin
  update public.app_spend_claims set usd = greatest(coalesce(p_usd, 0), 0), settled_at = clock_timestamp()
   where id = p_claim and user_id = p_user and released_at is null and settled_at is null;
  return jsonb_build_object('settled', found);
end $$;

-- 5 · F6: a token's claim CHARGED (phase-aw's ledger)
alter table public.spend_claims add column if not exists settled_at timestamptz;

create or replace function public.settle_spend(p_user uuid, p_claim uuid, p_usd numeric) returns jsonb
language plpgsql volatile set search_path = public as $$
begin
  -- released too: a settled claim is no longer OPEN (guard_claim_open), it is counted as settled (guard_spent_today)
  update public.spend_claims
     set usd = greatest(coalesce(p_usd, 0), 0), settled_at = clock_timestamp(), released_at = clock_timestamp()
   where id = p_claim and user_id = p_user and released_at is null and settled_at is null;
  return jsonb_build_object('settled', found);
end $$;

-- phase-aw's guard_spent_today + the claims of this token settled today (everything else exactly as phase-aw wrote it)
create or replace function public.guard_spent_today(p_user uuid, p_token uuid, p_now timestamptz) returns numeric
language plpgsql stable set search_path = public as $$
declare
  day_start   timestamptz := date_trunc('day', p_now at time zone 'UTC') at time zone 'UTC';
  rows_usd    numeric;
  steps_usd   numeric;
  claim_usd   numeric;
  settled_usd numeric;
begin
  select coalesce(sum(public.guard_row_usd(g.status, g.mode, g.params)), 0) into rows_usd
    from public.generations g
   where g.user_id = p_user and g.created_at >= day_start and (g.params -> 'via' ->> 'token') = p_token::text;
  select coalesce(sum(s.usd), 0) into steps_usd
    from public.workflow_steps s
   where s.user_id = p_user and s.via_token = p_token::text and s.created_at >= day_start
     and s.generation_id is null and s.usd > 0;
  select coalesce(sum(c.usd), 0) into claim_usd
    from public.spend_claims c
   where c.user_id = p_user and c.token_id = p_token and c.created_at >= day_start
     and public.guard_claim_open(c.user_id, c.id, c.expires_at, c.released_at, p_now);
  select coalesce(sum(c.usd), 0) into settled_usd
    from public.spend_claims c
   where c.user_id = p_user and c.token_id = p_token and c.settled_at is not null and c.settled_at >= day_start;
  return round(rows_usd + steps_usd + claim_usd + settled_usd, 6);
end $$;

-- 6 · the service role only
revoke all on function public.app_row_usd(text, text, jsonb) from public, anon, authenticated;
revoke all on function public.app_spend_today(uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.app_spend_status(uuid) from public, anon, authenticated;
revoke all on function public.claim_app_spend(uuid, numeric, text, text, int) from public, anon, authenticated;
revoke all on function public.release_app_spend(uuid, uuid) from public, anon, authenticated;
revoke all on function public.settle_app_spend(uuid, uuid, numeric) from public, anon, authenticated;
revoke all on function public.settle_spend(uuid, uuid, numeric) from public, anon, authenticated;
revoke all on function public.guard_spent_today(uuid, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.app_row_usd(text, text, jsonb) to service_role;
grant execute on function public.app_spend_today(uuid, timestamptz) to service_role;
grant execute on function public.app_spend_status(uuid) to service_role;
grant execute on function public.claim_app_spend(uuid, numeric, text, text, int) to service_role;
grant execute on function public.release_app_spend(uuid, uuid) to service_role;
grant execute on function public.settle_app_spend(uuid, uuid, numeric) to service_role;
grant execute on function public.settle_spend(uuid, uuid, numeric) to service_role;
grant execute on function public.guard_spent_today(uuid, uuid, timestamptz) to service_role;

comment on function public.claim_app_spend(uuid, numeric, text, text, int) is
  'phase-bo (H2): the app''s daily cap — lock the user, count spent today + open claims, refuse (cap) or record the claim.';
comment on function public.settle_spend(uuid, uuid, numeric) is
  'phase-bo (F6): charge a token''s claim at the call''s real cost — it counts for the rest of the UTC day.';

commit;

-- ═══ PART 2 — ON ITS OWN, after part 1 (create index concurrently cannot run inside a transaction) ═══════════════════
-- the steps' sum of app_spend_today / appSpend.ts readAppSpentToday: a user's steps finished since 00:00 UTC, no row
create index concurrently if not exists workflow_steps_app_spend_idx
  on public.workflow_steps (user_id, finished_at)
  where generation_id is null and finished_at is not null;
