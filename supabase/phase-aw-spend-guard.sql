-- Phase AW — the atomic money guard (2026-10-12, Hairline E3; docs/HAIRLINE_PLAN.md E3; docs/HAIRLINE_2026-10.md §5.5;
-- docs/MCP.md "Known gaps": "two parallel paid calls can each pass by one job / one estimate").
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — or applied by Fable through the Management API on
-- Daniel's word ("apply"). Not applied by an agent. PITR is OFF on the project: confirm a backup in the dashboard
-- first. ONE transaction. It only ADDS: one table, two expression indexes, six functions; nothing is dropped or
-- rewritten; a second run changes nothing (if-not-exists / or-replace).
--
-- WHY. The MCP guard (src/lib/mcp/guard.ts) read today's spend and the jobs in flight, then let the tool act: two calls
-- racing could both pass at max − 1 slots or just under the cap. Now the decision is ONE function call that
-- serialises every claim of a user and RECORDS what it allowed, so the next caller counts it before its row exists.
--
--   claim_spend(p_user, p_token, p_usd, p_in_flight_delta) → jsonb
--     1. a transaction-scoped advisory lock per USER (the in-flight limit counts the whole account, every token), then
--        the token row `for update` (its cap, limit and switch as they are now, not as read at the request's start);
--     2. spent today  = this token's generations rows since 00:00 UTC (guard_row_usd = guard.ts rowSpendUsd, the Costs
--                       page's rules) + its workflow steps' own spend (workflow_steps.usd, generation_id null)
--                       + its OPEN claims of today;
--        in flight    = the account's pending / processing rows of the last 24 h (a carousel's slide rows sharing one
--                       params.carousel.id = one job — guard.ts inFlightJobs) + the account's OPEN claims' jobs;
--     3. refuses in this order: no_token (unknown / revoked) · paused · in_flight (delta > 0 and in flight + delta >
--        max) · cap (spent + p_usd > cap + 1e-9; exactly up to the cap is allowed) — or inserts the claim;
--     4. answers { ok, reason, claim_id?, cap_usd, spent_usd, cap_left_usd, in_flight, max_in_flight } — on ok the
--        figures INCLUDE this claim, on a refusal they do not (the words the app writes: guard.ts).
--   A claim is OPEN while released_at is null, expires_at (created + 6 min) is ahead and nothing COVERS it: a
--   generations row or a workflow run whose params.via.claim is the claim's id (the guard's stamp() carries it, so the
--   row the tool writes right after the claim takes the money over — counted once, never both for longer than the
--   moment between the insert and the check). 6 min > the MCP request's 300 s: a claim whose request died uncovered
--   stops counting by itself.
--   release_spend(p_user, p_claim) → jsonb { released }: closes a claim at once — the job is written (its row counts
--   now), finished, failed, or was never sent.
--
-- Pricing constants below are src/lib/pricing.ts's (USD_PER_GPU_SECOND 0.00044; SWAP_USD_PER_IMAGE 40 → 0.043,
-- 60 → 0.054, 80 → 0.064; the 20–80 clamp). scripts/guard-golden.mts pins them against pricing.ts — change both together.
--
-- Reads / writes: the service role only (the functions are not executable by anon / authenticated: a signed-in user
-- must not claim for another user id). spend_claims has RLS on and no policy.
--
-- To check AFTER running (read-only):
--   select proname from pg_proc where proname in ('claim_spend','release_spend','guard_row_usd','guard_spent_today','guard_in_flight','guard_est_swap_usd');
--   select public.guard_spent_today(t.user_id, t.id, now()) as spent, public.guard_in_flight(t.user_id, now()) as flying, t.name
--     from public.api_tokens t where t.revoked_at is null;
--   select count(*) from public.spend_claims;   -- 0

begin;

-- 1 · the claims ledger
create table if not exists public.spend_claims (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  token_id    uuid not null references public.api_tokens(id) on delete cascade,
  usd         numeric not null default 0 check (usd >= 0),
  jobs        int not null default 0 check (jobs between 0 and 100),
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  released_at timestamptz
);
create index if not exists spend_claims_open_idx on public.spend_claims (user_id, expires_at) where released_at is null;
create index if not exists spend_claims_user_created_idx on public.spend_claims (user_id, created_at);
alter table public.spend_claims enable row level security;
revoke all on public.spend_claims from anon, authenticated;
grant all on public.spend_claims to service_role;
comment on table public.spend_claims is
  'phase-aw: what claim_spend allowed and has not seen on a row yet (open = not released, not expired, no generations row / workflow run with params.via.claim = id). Service role only.';

-- 2 · a claim is covered by the row the tool writes right after it (params.via.claim)
create index if not exists generations_via_claim_idx on public.generations ((params -> 'via' ->> 'claim'))
  where (params -> 'via' ->> 'claim') is not null;
create index if not exists workflow_runs_via_claim_idx on public.workflow_runs ((params -> 'via' ->> 'claim'))
  where (params -> 'via' ->> 'claim') is not null;

-- 3 · guard.ts's arithmetic in SQL
-- a JSON number, or a string holding one → numeric; anything else → null (guard.ts `pos` / Number())
create or replace function public.guard_num(v jsonb) returns numeric
language sql immutable set search_path = public as $$
  select case
    when v is null then null
    when jsonb_typeof(v) = 'number' then (v #>> '{}')::numeric
    when jsonb_typeof(v) = 'string'
         and btrim(v #>> '{}') ~ '^[-+]?([0-9]+\.?[0-9]*|\.[0-9]+)([eE][-+]?[0-9]+)?$' then btrim(v #>> '{}')::numeric
    else null
  end
$$;

-- pricing.ts estSwapUsd: per image at `steps` clamped to 20–80, linear between the measured points (20–40 on the
-- 40–60 slope), times the batch; a missing / non-numeric steps or batch, or batch ≤ 0 → 0
create or replace function public.guard_est_swap_usd(p_steps numeric, p_batch numeric) returns numeric
language sql immutable set search_path = public as $$
  select case
    when p_steps is null or p_batch is null or p_batch <= 0 then 0
    else greatest(0, case
      when least(80, greatest(20, p_steps)) <= 60
        then 0.043 + (least(80, greatest(20, p_steps)) - 40) * (0.054 - 0.043) / 20
      else 0.054 + (least(80, greatest(20, p_steps)) - 60) * (0.064 - 0.054) / 20
    end) * p_batch
  end
$$;

-- guard.ts rowSpendUsd: what one generations row costs or has committed, in USD
create or replace function public.guard_row_usd(p_status text, p_mode text, p_params jsonb) returns numeric
language plpgsql immutable set search_path = public as $$
declare
  p      jsonb := coalesce(p_params, '{}'::jsonb);
  failed boolean := p_status is not distinct from 'failed';
  steps  jsonb := p -> 'swap' -> 'steps';
  batch  jsonb := p -> 'swap' -> 'batch';
  sec    numeric;
  run    numeric;
begin
  if p_mode is not distinct from 'swap' or (steps is not null and jsonb_typeof(steps) <> 'null') then
    sec := greatest(coalesce(public.guard_num(p -> 'gpuSeconds'), 0), 0);
    run := case
      when sec > 0 then sec * 0.00044
      when failed then 0
      else public.guard_est_swap_usd(
        case when steps is null or jsonb_typeof(steps) = 'null' then 80 else public.guard_num(steps) end,
        case when batch is null or jsonb_typeof(batch) = 'null' then 1 else public.guard_num(batch) end)
    end;
    return run + greatest(coalesce(public.guard_num(p -> 'promptMeta' -> 'usd'), 0), 0);
  end if;
  if p_mode is not distinct from 'upscale' or (p -> 'upscale' is not null and jsonb_typeof(p -> 'upscale') <> 'null') then
    return case when failed then 0 else greatest(coalesce(public.guard_num(p -> 'atlasUsd'), 0), 0) end;
  end if;
  -- a Wan video, a model run, a carousel slide — and anything else a token made
  return (case when failed then 0 else greatest(coalesce(public.guard_num(p -> 'atlasUsd'), 0), 0) end)
       + greatest(coalesce(public.guard_num(p -> 'analysisUsd'), 0), 0)
       + greatest(coalesce(public.guard_num(p -> 'gpuSeconds'), 0), 0) * 0.00044;
end $$;

-- a claim still counts: not released, not expired, and no row / run has taken it over
create or replace function public.guard_claim_open(p_user uuid, p_claim uuid, p_expires timestamptz, p_released timestamptz, p_now timestamptz)
returns boolean language sql stable set search_path = public as $$
  select p_released is null
     and p_expires > p_now
     and not exists (select 1 from public.generations g
                      where (g.params -> 'via' ->> 'claim') = p_claim::text and g.user_id = p_user)
     and not exists (select 1 from public.workflow_runs r
                      where (r.params -> 'via' ->> 'claim') = p_claim::text and r.user_id = p_user)
$$;

-- spent today (UTC) by one token: its rows + its workflow steps' own spend + its open claims of today
create or replace function public.guard_spent_today(p_user uuid, p_token uuid, p_now timestamptz) returns numeric
language plpgsql stable set search_path = public as $$
declare
  day_start timestamptz := date_trunc('day', p_now at time zone 'UTC') at time zone 'UTC';
  rows_usd  numeric;
  steps_usd numeric;
  claim_usd numeric;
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
  return round(rows_usd + steps_usd + claim_usd, 6);
end $$;

-- jobs in flight on the account: pending / processing rows of the last 24 h (one carousel = one job) + open claims' jobs
create or replace function public.guard_in_flight(p_user uuid, p_now timestamptz) returns int
language plpgsql stable set search_path = public as $$
declare
  rows_n  int;
  claim_n int;
begin
  select (count(*) filter (where g.mode is distinct from 'carousel' or coalesce(g.params -> 'carousel' ->> 'id', '') = ''))
       + (count(distinct g.params -> 'carousel' ->> 'id')
            filter (where g.mode = 'carousel' and coalesce(g.params -> 'carousel' ->> 'id', '') <> ''))
    into rows_n
    from public.generations g
   where g.user_id = p_user and g.status in ('pending', 'processing') and g.created_at >= p_now - interval '24 hours';
  select coalesce(sum(c.jobs), 0) into claim_n
    from public.spend_claims c
   where c.user_id = p_user and c.jobs > 0 and c.released_at is null and c.expires_at > p_now
     and public.guard_claim_open(c.user_id, c.id, c.expires_at, c.released_at, p_now);
  return coalesce(rows_n, 0) + coalesce(claim_n, 0);
end $$;

-- 4 · the claim
create or replace function public.claim_spend(p_user uuid, p_token uuid, p_usd numeric, p_in_flight_delta int)
returns jsonb language plpgsql volatile set search_path = public as $$
declare
  t      record;
  ts     timestamptz;
  spent  numeric;
  flying int;
  delta  int := greatest(coalesce(p_in_flight_delta, 0), 0);
  cid    uuid;
  facts  jsonb;
begin
  if p_usd is null or p_usd < 0 then
    return jsonb_build_object('ok', false, 'reason', 'bad_estimate');
  end if;
  if delta > 100 then
    return jsonb_build_object('ok', false, 'reason', 'bad_delta');
  end if;
  -- every claim of this user waits here for the one before it (released at commit)
  perform pg_advisory_xact_lock(hashtextextended('claim_spend:' || p_user::text, 0));
  select id, daily_usd_cap, max_in_flight, paused, revoked_at into t
    from public.api_tokens where id = p_token and user_id = p_user
    for update;
  if not found or t.revoked_at is not null then
    return jsonb_build_object('ok', false, 'reason', 'no_token');
  end if;
  ts := clock_timestamp(); -- after the wait: the claims committed meanwhile are visible to the statements below
  spent  := public.guard_spent_today(p_user, p_token, ts);
  flying := public.guard_in_flight(p_user, ts);
  facts := jsonb_build_object(
    'cap_usd', t.daily_usd_cap, 'spent_usd', spent,
    'cap_left_usd', case when t.daily_usd_cap is null then null else greatest(0, t.daily_usd_cap - spent) end,
    'in_flight', flying, 'max_in_flight', t.max_in_flight);
  if t.paused then
    return facts || jsonb_build_object('ok', false, 'reason', 'paused');
  end if;
  if delta > 0 and t.max_in_flight is not null and flying + delta > t.max_in_flight then
    return facts || jsonb_build_object('ok', false, 'reason', 'in_flight');
  end if;
  if t.daily_usd_cap is not null and spent + p_usd > t.daily_usd_cap + 0.000000001 then
    return facts || jsonb_build_object('ok', false, 'reason', 'cap');
  end if;
  insert into public.spend_claims (user_id, token_id, usd, jobs, created_at, expires_at)
  values (p_user, p_token, p_usd, delta, ts, ts + interval '6 minutes')
  returning id into cid;
  -- housekeeping: this user's claims older than a week go (they stopped counting after 6 min)
  delete from public.spend_claims where user_id = p_user and created_at < ts - interval '7 days';
  return jsonb_build_object(
    'ok', true, 'reason', null, 'claim_id', cid,
    'cap_usd', t.daily_usd_cap, 'spent_usd', round(spent + p_usd, 6),
    'cap_left_usd', case when t.daily_usd_cap is null then null else greatest(0, round(t.daily_usd_cap - spent - p_usd, 6)) end,
    'in_flight', flying + delta, 'max_in_flight', t.max_in_flight);
end $$;

create or replace function public.release_spend(p_user uuid, p_claim uuid) returns jsonb
language plpgsql volatile set search_path = public as $$
begin
  update public.spend_claims set released_at = clock_timestamp()
   where id = p_claim and user_id = p_user and released_at is null;
  return jsonb_build_object('released', found);
end $$;

-- 5 · the service role only
revoke all on function public.guard_num(jsonb) from public, anon, authenticated;
revoke all on function public.guard_est_swap_usd(numeric, numeric) from public, anon, authenticated;
revoke all on function public.guard_row_usd(text, text, jsonb) from public, anon, authenticated;
revoke all on function public.guard_claim_open(uuid, uuid, timestamptz, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.guard_spent_today(uuid, uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.guard_in_flight(uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.claim_spend(uuid, uuid, numeric, int) from public, anon, authenticated;
revoke all on function public.release_spend(uuid, uuid) from public, anon, authenticated;
grant execute on function public.guard_num(jsonb) to service_role;
grant execute on function public.guard_est_swap_usd(numeric, numeric) to service_role;
grant execute on function public.guard_row_usd(text, text, jsonb) to service_role;
grant execute on function public.guard_claim_open(uuid, uuid, timestamptz, timestamptz, timestamptz) to service_role;
grant execute on function public.guard_spent_today(uuid, uuid, timestamptz) to service_role;
grant execute on function public.guard_in_flight(uuid, timestamptz) to service_role;
grant execute on function public.claim_spend(uuid, uuid, numeric, int) to service_role;
grant execute on function public.release_spend(uuid, uuid) to service_role;

comment on function public.claim_spend(uuid, uuid, numeric, int) is
  'phase-aw: the MCP guard''s atomic decision — lock the user + the token, count spent today / in flight (open claims included), refuse (no_token · paused · in_flight · cap) or record the claim.';
comment on function public.release_spend(uuid, uuid) is
  'phase-aw: close a claim (its job is written, finished, failed or never sent).';

commit;
