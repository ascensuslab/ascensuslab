-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on "apply". ONLY to undo phase-by.
-- NOT APPLIED. (PITR is OFF on the project: confirm a daily backup in the dashboard first.)
-- phase-by rollback · the team account undone (TM1, 2026-11-04 — supabase/phase-by-team-accounts.sql; docs/TEAM.md).
--
-- What it undoes: the read policies back to `(auth.uid() = user_id)` (and the workflows one to its built-in half + own),
-- claim_spend back to phase-aw's token lookup, create_member and acting_account_id() dropped, the account_id trigger
-- dropped. What it KEEPS (data is never dropped): profiles.account_id (NOT NULL lifted), the account_members table and its
-- rows, the eight actor columns and what they hold. A member made meanwhile keeps their login but reads only their own
-- (empty) rows — deactivate them (profiles.is_active = false) first if they must not sign in at all.
-- Deploy the code from before TM1 FIRST (the TM1 code reads acting_account_id() only through the policies, and tolerates
-- the columns; it does not need this file — run it only to take the team model out).
--
-- ONE transaction. Idempotent: a second run changes nothing (a policy already back no longer matches; if-exists).
begin;

-- the workflows policy first (its USING names the function too — the loop below must not flatten it)
do $$
begin
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'workflows' and policyname = 'own or built-in workflows read') then
    alter policy "own or built-in workflows read" on public.workflows using (user_id is null or auth.uid() = user_id);
  end if;
end $$;

do $$
declare
  p record;
  n int := 0;
begin
  for p in
    select c.relname as tablename, pol.polname as policyname
      from pg_policy pol
      join pg_class c on c.oid = pol.polrelid
      join pg_namespace ns on ns.oid = c.relnamespace
     where ns.nspname = 'public'
       and pol.polcmd in ('r', '*')
       and c.relname not in ('workflows', 'account_members')
       and pg_get_expr(pol.polqual, pol.polrelid) like '%acting_account_id()%'
  loop
    execute format('alter policy %I on public.%I using (auth.uid() = user_id)', p.policyname, p.tablename);
    n := n + 1;
  end loop;
  raise notice 'phase-by rollback: % read policies back to the person''s own', n;
end $$;

-- account_members: its own policy goes with the function (the table stays, readable by the service role only)
drop policy if exists "own account members read" on public.account_members;
revoke select on public.account_members from authenticated;

-- claim_spend: phase-aw's body exactly (the token is the user's own)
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
revoke all on function public.claim_spend(uuid, uuid, numeric, int) from public, anon, authenticated;
grant execute on function public.claim_spend(uuid, uuid, numeric, int) to service_role;

drop function if exists public.create_member(uuid, text, text, text, numeric, text);
drop function if exists public.acting_account_id();

drop trigger if exists profiles_account_default on public.profiles;
drop function if exists public.profiles_account_default();
-- kept (data): the column, its values; only NOT NULL is lifted so a new profile needs nothing of phase-by
alter table public.profiles alter column account_id drop not null;

notify pgrst, 'reload schema';

commit;

-- Check after running (read-only):
--   select count(*) from pg_policies where schemaname = 'public' and qual like '%acting_account_id%';   -- 0
--   select proname from pg_proc where proname in ('create_member', 'acting_account_id', 'profiles_account_default');  -- 0 rows
--   select count(*) from public.account_members;                                                       -- unchanged (kept)
