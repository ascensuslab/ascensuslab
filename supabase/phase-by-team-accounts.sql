-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on "apply" (through the Management API).
-- APPLIED 2026-11-04 16:57Z by Fable on the production project (ufjvirqpzggpmxshkssd) through the Management API, on Daniel's
-- "run it" (the daily backup of 2026-11-04 01:18Z confirmed; 0 generations in flight). Verified: 7 profiles own themselves
-- (0 missing · 0 members), 7 owner self rows, 24 policies read through acting_account_id() (22 altered + workflows' built-in
-- half + account_members), the 5 per-person tables and the 4 saved UPDATE/DELETE policies left on auth.uid(), the 8 actor
-- columns, anon/authenticated cannot execute create_member, claim_spend widened, the trigger in place. A second run changed
-- nothing. (PITR is OFF on the project: confirm a daily backup in the dashboard first.)
-- phase-by · the team account (TM1, 2026-11-04 — opus5-changes/2026-11-04-team-accounts/BRIEF.md; docs/TEAM.md;
-- docs/changes/2026-11-04-team-accounts-tm1.md; the plan docs/changes/2026-11-04-team-plan.md). Daniel: "lets do the saved
-- characters first with team members".
--
-- The shape: the ACCOUNT = the owner's user id; nothing moves, no row is rewritten. A MEMBER is a new auth user made by the
-- owner (create_member below) whose profiles.account_id is the owner's id; every row keeps user_id = the account. The
-- signed-in person reads the account's rows through ONE function, acting_account_id().
--
--   1 · profiles.account_id      NEW — uuid → auth.users; backfilled = id for every profile (an owner is their own
--                                account), NOT NULL after; a BEFORE INSERT trigger fills it with the row's own id when
--                                none is given (the signup trigger, create_client) — so every new account is its own.
--   2 · account_members          NEW — one row per person of an account: account_id, member_user_id (unique: a person
--                                belongs to ONE account), role owner | member, display_name, daily_cap_usd (members only;
--                                default $25), added_by, added_at, removed_at (soft remove — the rows they made stay
--                                signed). A self row (role owner) for every existing profile. RLS ON: SELECT for the
--                                people of the same account (names only matter); writes = the service role.
--   3 · the actor columns        NEW, nullable uuid, no FK (a stamp — a person's removal never touches them):
--                                saved_items.saved_by · saved_folders.created_by · generations.started_by ·
--                                workflow_runs.started_by · source_marks.marked_by · trending_copies.queued_by ·
--                                wardrobe_items.uploaded_by · characters.created_by. Written by the app from TM1 on; only
--                                Saved reads one ("Saved by X", team mode only).
--   4 · acting_account_id()      NEW — security definer, stable: the signed-in person's account (their profile's
--                                account_id; an owner's is their own id; a REMOVED member — is_active false — reads only
--                                their own id, i.e. nothing of the account). null without a session.
--   5 · the read policies        every SELECT (or FOR ALL) policy whose USING is exactly `(auth.uid() = user_id)` is
--                                ALTERED in place — same name, same command, same roles — to
--                                `user_id = (select public.acting_account_id())` (an owner's account is their own id, so the
--                                one comparison covers both; the sub-select makes it one call per statement, not per row).
--                                The per-PERSON tables keep their own policy: api_tokens (a token is a person's),
--                                agent_threads / agent_messages / agent_memory (retired; a person's), credit_transactions
--                                (credits are a profile's). "own or built-in workflows read" keeps its built-in half. The
--                                trending_* public reads and profiles' own-row read are untouched. Writes stay the service
--                                role's (no browser write policy is widened).
--   6 · create_member(...)       NEW — security definer, modelled on create_client (phase-br): the auth user + identity
--                                (the synthetic e-mail `<username>@<client domain>`), the profile (account_id = the owner,
--                                is_active, credits 0, the username), the account_members row (role member, added_by the
--                                owner; the owner's self row made first when it is missing). Refuses in words: not an
--                                owner, a bad username / password / name / cap / domain, the username taken. Returns the
--                                new user id. service_role only.
--   7 · claim_spend(...)         RE-CREATED (phase-aw's body, ONE line changed): the token row is looked up as the
--                                account's OR one of its live members' — a member's MCP token (api_tokens.user_id = the
--                                person) claims against the account's spend (the server passes the account as p_user).
--                                Everything else exactly as phase-aw wrote it.
--
-- ORDER: BEFORE the TM1 deploy (Fable, after a backup check). The code tolerates its absence anyway: no account_id → every
-- user is the owner of their own account (today's behaviour), the actor columns are not written, the Members box on Costs
-- says this file's name, a member cannot exist.
--
-- ONE transaction. Idempotent: a second run changes nothing (if-not-exists; or-replace; the backfill and the self rows only
-- fill what is missing; a policy already altered no longer matches). Rollback: supabase/phase-by-rollback.sql (the policies
-- and claim_spend back, the function and the trigger dropped; the table and the columns KEPT — data is never dropped).
--
-- Before applying (read-only — the policies this file will alter; compare with the notice it raises):
--   select tablename, policyname, cmd from pg_policies
--    where schemaname = 'public' and qual in ('(auth.uid() = user_id)', '(user_id = auth.uid())') order by tablename;
--   select pg_get_functiondef('public.claim_spend(uuid, uuid, numeric, int)'::regprocedure);   -- = phase-aw's body
begin;

-- ── 1 · profiles.account_id ─────────────────────────────────────────────────────────────────────────────────────────
alter table public.profiles add column if not exists account_id uuid references auth.users (id);
update public.profiles set account_id = id where account_id is null;
alter table public.profiles alter column account_id set not null;
create index if not exists profiles_account_id_idx on public.profiles (account_id);

create or replace function public.profiles_account_default() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.account_id is null then
    new.account_id := new.id;
  end if;
  return new;
end $$;
drop trigger if exists profiles_account_default on public.profiles;
create trigger profiles_account_default before insert on public.profiles
  for each row execute function public.profiles_account_default();

comment on column public.profiles.account_id is
  'phase-by: the account this person acts for — the owner''s user id (an owner: their own id). Every row''s user_id is the account. TM1.';

-- ── 2 · account_members ─────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.account_members (
  id              uuid primary key default gen_random_uuid(),
  account_id      uuid not null references auth.users (id) on delete cascade,
  member_user_id  uuid not null unique references auth.users (id) on delete cascade,
  role            text not null check (role in ('owner', 'member')),
  display_name    text not null check (length(btrim(display_name)) between 1 and 40),
  daily_cap_usd   numeric(10,2) not null default 25 check (daily_cap_usd >= 0 and daily_cap_usd <= 1000),
  added_by        uuid,
  added_at        timestamptz not null default now(),
  removed_at      timestamptz
);
create index if not exists account_members_account_idx on public.account_members (account_id);

-- the self row of every existing profile (an owner of their own account)
insert into public.account_members (account_id, member_user_id, role, display_name, added_by)
select p.id, p.id, 'owner',
       left(coalesce(nullif(btrim(p.username), ''), nullif(split_part(u.email, '@', 1), ''), 'Owner'), 40),
       p.id
  from public.profiles p
  join auth.users u on u.id = p.id
 where p.account_id = p.id
on conflict (member_user_id) do nothing;

alter table public.account_members enable row level security;
revoke all on public.account_members from anon, authenticated;
grant select on public.account_members to authenticated;
grant all on public.account_members to service_role;

comment on table public.account_members is
  'phase-by: the people of an account (the owner''s self row + the members the owner made). Soft remove (removed_at). Members are capped per UTC day (daily_cap_usd); owners are not. TM1.';

-- ── 3 · the actor columns (nullable stamps) ─────────────────────────────────────────────────────────────────────────
alter table public.saved_items     add column if not exists saved_by    uuid;
alter table public.saved_folders   add column if not exists created_by  uuid;
alter table public.generations     add column if not exists started_by  uuid;
alter table public.workflow_runs   add column if not exists started_by  uuid;
alter table public.source_marks    add column if not exists marked_by   uuid;
alter table public.trending_copies add column if not exists queued_by   uuid;
alter table public.wardrobe_items  add column if not exists uploaded_by uuid;
alter table public.characters      add column if not exists created_by  uuid;

-- ── 4 · acting_account_id() ─────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.acting_account_id() returns uuid
language sql stable security definer set search_path = public as $$
  select case when p.account_id <> p.id and p.is_active is false then p.id else p.account_id end
    from public.profiles p
   where p.id = auth.uid()
$$;
revoke all on function public.acting_account_id() from public, anon;
grant execute on function public.acting_account_id() to authenticated, service_role;

-- account_members: the people of the same account
drop policy if exists "own account members read" on public.account_members;
create policy "own account members read" on public.account_members for select
  using (account_id = (select public.acting_account_id()));

-- ── 5 · the read policies → the account ─────────────────────────────────────────────────────────────────────────────
do $$
declare
  p record;
  n int := 0;
  names text := '';
begin
  for p in
    select c.relname as tablename, pol.polname as policyname
      from pg_policy pol
      join pg_class c on c.oid = pol.polrelid
      join pg_namespace ns on ns.oid = c.relnamespace
     where ns.nspname = 'public'
       and pol.polcmd in ('r', '*')
       and pg_get_expr(pol.polqual, pol.polrelid) in ('(auth.uid() = user_id)', '(user_id = auth.uid())')
       and c.relname not in ('api_tokens', 'agent_threads', 'agent_messages', 'agent_memory', 'credit_transactions')
     order by c.relname, pol.polname
  loop
    execute format('alter policy %I on public.%I using (user_id = (select public.acting_account_id()))', p.policyname, p.tablename);
    n := n + 1;
    names := names || ' ' || p.tablename || '."' || p.policyname || '"';
  end loop;
  raise notice 'phase-by: % read policies now read the account:%', n, names;
end $$;

do $$
begin
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'workflows' and policyname = 'own or built-in workflows read') then
    alter policy "own or built-in workflows read" on public.workflows
      using (user_id is null or user_id = (select public.acting_account_id()));
  end if;
end $$;

-- ── 6 · create_member ───────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.create_member(
  p_owner uuid,
  p_username text,
  p_password text,
  p_display_name text,
  p_daily_cap numeric,
  p_email_domain text
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_user  uuid := gen_random_uuid();
        v_email text;
        v_name  text := btrim(coalesce(p_display_name, ''));
        o       record;
        self    record;
begin
  -- the owner: an active profile that is its own account, whose self row (when there is one) says owner
  select id, account_id, is_active, username into o from public.profiles where id = p_owner;
  if not found or o.account_id <> o.id or o.is_active is false then
    raise exception 'member: not_owner';
  end if;
  select role into self from public.account_members where member_user_id = p_owner;
  if found and self.role <> 'owner' then
    raise exception 'member: not_owner';
  end if;
  if p_username is null or p_username !~ '^[a-z0-9._-]{2,32}$' then
    raise exception 'member: bad_username';
  end if;
  if p_password is null or length(p_password) < 6 then
    raise exception 'member: bad_password';
  end if;
  if length(v_name) < 1 or length(v_name) > 40 then
    raise exception 'member: bad_name';
  end if;
  if p_daily_cap is null or p_daily_cap < 0 or p_daily_cap > 1000 then
    raise exception 'member: bad_cap';
  end if;
  if p_email_domain is null or p_email_domain !~ '^[a-z0-9-]+(\.[a-z0-9-]+)+$' then
    raise exception 'member: bad_domain';
  end if;
  v_email := p_username || '@' || p_email_domain;
  if exists (select 1 from public.profiles where username = p_username)
     or exists (select 1 from auth.users where lower(email) = lower(v_email)) then
    raise exception 'member: username_taken';
  end if;

  -- the owner's self row, when it is missing (an account made after this file ran)
  insert into public.account_members (account_id, member_user_id, role, display_name, added_by)
  values (p_owner, p_owner, 'owner', left(coalesce(nullif(btrim(o.username), ''), 'Owner'), 40), p_owner)
  on conflict (member_user_id) do nothing;

  insert into auth.users
    (instance_id, id, aud, role, email, encrypted_password,
     email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
     created_at, updated_at,
     confirmation_token, recovery_token, email_change, email_change_token_new)
  values
    ('00000000-0000-0000-0000-000000000000', v_user, 'authenticated', 'authenticated',
     v_email, extensions.crypt(p_password, extensions.gen_salt('bf')),
     now(), '{"provider":"email","providers":["email"]}', '{}',
     now(), now(), '', '', '', '');

  insert into auth.identities
    (id, provider_id, user_id, identity_data, provider,
     last_sign_in_at, created_at, updated_at)
  values
    (gen_random_uuid(), v_user::text, v_user,
     jsonb_build_object('sub', v_user::text, 'email', v_email, 'email_verified', true),
     'email', now(), now(), now());

  -- the on_auth_user_created trigger has made the profile (its account its own, by the trigger above); finish it
  update public.profiles
     set username = p_username, credits = 0, is_active = true, account_id = p_owner
   where id = v_user;

  insert into public.account_members (account_id, member_user_id, role, display_name, daily_cap_usd, added_by)
  values (p_owner, v_user, 'member', v_name, round(p_daily_cap, 2), p_owner);

  return v_user;
end; $$;

revoke all on function public.create_member(uuid, text, text, text, numeric, text) from public, anon, authenticated;
grant execute on function public.create_member(uuid, text, text, text, numeric, text) to service_role;

-- ── 7 · claim_spend: a member's token claims against the account (phase-aw's body; the token lookup widened) ───────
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

-- PostgREST's schema cache (the new table, columns and functions reach the API)
notify pgrst, 'reload schema';

commit;

-- Check after running (read-only):
--   select count(*) filter (where account_id is null) as missing, count(*) filter (where account_id <> id) as members from public.profiles;  -- 0 · 0
--   select count(*) from public.account_members where role = 'owner';            -- = the number of profiles
--   select tablename, policyname, qual from pg_policies where schemaname = 'public' and qual like '%acting_account_id%' order by 1;
--   select tablename, policyname from pg_policies where schemaname = 'public' and qual = '(auth.uid() = user_id)' order by 1;
--                                                                                -- only the per-person tables are left
--   select table_name, column_name from information_schema.columns where table_schema = 'public'
--    and column_name in ('saved_by','created_by','started_by','marked_by','queued_by','uploaded_by') order by 1;   -- 8 rows
--   select has_function_privilege('anon', 'public.create_member(uuid, text, text, text, numeric, text)', 'execute');  -- false
--   select has_function_privilege('authenticated', 'public.create_member(uuid, text, text, text, numeric, text)', 'execute');  -- false
