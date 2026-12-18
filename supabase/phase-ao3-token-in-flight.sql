-- FOR DANIEL TO REVIEW AND RUN — phase-ao3 (2026-12-18): a connector token's "jobs at once" counts ITS OWN jobs, not the
-- whole account's. Applied on Daniel's "apply", on the production project (ufjvirqpzggpmxshkssd), after confirming a
-- daily backup (PITR is off).
-- APPLIED 2026-12-18 06:50Z on the production project (his card tap "Apply it" 06:48Z; the 2026-12-18 01:22Z backup
-- COMPLETED). Before: the live claim_spend differed from this file's by the one `flying :=` line only. After: claim_spend
-- calls guard_in_flight_token; anon cannot execute it; a claim_spend on Adam's token inside a rolled-back transaction
-- answered ok (in_flight 1 of 3), no claim kept.
-- Idempotent: safe to run twice (create or replace). Rollback: re-run claim_spend from supabase/phase-by-team-accounts.sql
-- (section 7, the live body before this) — the new function below can stay, nothing else reads it.
--
-- WHY. phase-aw's claim_spend counts "in flight" over the ACCOUNT (guard_in_flight: every pending / processing row of the
-- user, every open claim). On the team account every job of the team is in that count, so a token at 1 job at once is
-- refused whenever anyone on the team is generating (2026-12-17: 28 runs at once from the team; Daniel's token: 1).
-- Now: the rows whose params.via.token is this token (its runs' paid steps carry the guard's stamp) + this token's open
-- claims — the same rules otherwise (24 h window, a carousel's slide rows sharing one params.carousel.id = one job, a
-- claim open until a row / run covers it or 6 min pass). The per-user advisory lock stays (claims of one account still
-- wait for each other). The app's early read (src/lib/mcp/guard.ts countInFlight with the token) counts the same way.
--
-- To check AFTER running (read-only):
--   select public.guard_in_flight_token(t.user_id, t.id, now()) as mine, public.guard_in_flight(t.user_id, now()) as account, t.name
--     from public.api_tokens t where t.revoked_at is null;

begin;

-- jobs in flight of ONE token: its pending / processing rows of the last 24 h (one carousel = one job) + its open claims' jobs
create or replace function public.guard_in_flight_token(p_user uuid, p_token uuid, p_now timestamptz) returns int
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
   where g.user_id = p_user and g.status in ('pending', 'processing') and g.created_at >= p_now - interval '24 hours'
     and g.params -> 'via' ->> 'token' = p_token::text;
  select coalesce(sum(c.jobs), 0) into claim_n
    from public.spend_claims c
   where c.user_id = p_user and c.token_id = p_token and c.jobs > 0 and c.released_at is null and c.expires_at > p_now
     and public.guard_claim_open(c.user_id, c.id, c.expires_at, c.released_at, p_now);
  return coalesce(rows_n, 0) + coalesce(claim_n, 0);
end $$;

-- the claim: the live body (phase-aw's, the token lookup widened by phase-by), with the token's own count (the one changed
-- line is marked)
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
  -- phase-by: the token is the account's own, or a live member's of the account
  select id, daily_usd_cap, max_in_flight, paused, revoked_at into t
    from public.api_tokens
   where id = p_token
     and (user_id = p_user
          or user_id in (select m.member_user_id from public.account_members m
                          where m.account_id = p_user and m.removed_at is null))
    for update;
  if not found or t.revoked_at is not null then
    return jsonb_build_object('ok', false, 'reason', 'no_token');
  end if;
  ts := clock_timestamp(); -- after the wait: the claims committed meanwhile are visible to the statements below
  spent  := public.guard_spent_today(p_user, p_token, ts);
  flying := public.guard_in_flight_token(p_user, p_token, ts); -- phase-ao3: this token's jobs (was guard_in_flight: the account's)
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

-- the service role only (as phase-aw)
revoke all on function public.guard_in_flight_token(uuid, uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.claim_spend(uuid, uuid, numeric, int) from public, anon, authenticated;
grant execute on function public.guard_in_flight_token(uuid, uuid, timestamptz) to service_role;
grant execute on function public.claim_spend(uuid, uuid, numeric, int) to service_role;

comment on function public.guard_in_flight_token(uuid, uuid, timestamptz) is
  'phase-ao3: one token''s jobs in flight — its pending / processing rows of 24 h (params.via.token) + its open claims.';
comment on function public.claim_spend(uuid, uuid, numeric, int) is
  'phase-aw + ao3: the MCP guard''s atomic decision — lock the user + the token, count spent today / the token''s jobs in flight (open claims included), refuse (no_token · paused · in_flight · cap) or record the claim.';

commit;
