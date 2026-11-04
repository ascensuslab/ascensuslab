-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on "apply"
-- APPLIED 2026-11-04 23:27:46Z by Fable on the production project (ufjvirqpzggpmxshkssd), on Daniel's "apply" in manual mode (the
-- daily backup of 01:18Z confirmed; 0 in flight): unique (member_user_id) → unique (account_id, member_user_id), create_member on the new
-- rule, the admin login an owner seat of the team (2 rows for admin: its own + the team); a second run changed nothing; 05 replays fine.
-- (PITR is OFF on the project: confirm a daily backup in the dashboard first.)
-- team-2026-11 · 06 · a person can sit on MORE THAN ONE account; the admin login gets its owner seat on the team (TM1f, 2026-11-05 —
-- Daniel: "how do i see my team on admin?"). TM1 made account_members UNIQUE (member_user_id): one row per person — their own account
-- OR a team. The Atlas model (TM1e) is personal + any number of teams, so the rule becomes UNIQUE (account_id, member_user_id).
-- A subfolder of supabase/ on purpose: a copy's replay of supabase/*.sql never changes seats.
--
-- What it does, in one transaction:
--   1. the unique (member_user_id) constraint → unique (account_id, member_user_id) (an index on member_user_id stays for the
--      seats read); every reader already filters by both (apiRoute, mcp/auth, teamStore, memberCap — checked 2026-11-05);
--   2. create_member's "on conflict (member_user_id)" (the owner's self row) → "on conflict (account_id, member_user_id)" — re-created
--      from its own definition with only that changed (as switch-2026-10/04 did for create_client);
--   3. the admin login's seat on the team: owner (its own self row stays — personal with all the content + the team).
-- Idempotent: the constraint already renamed → skipped; the function already right → skipped; the seat exists → re-asserted.

begin;

do $$
declare
  def text;
  t uuid := (select id from auth.users where email = 'team@ascensuslab.com');
  a uuid := (select id from auth.users where email = 'admin@ascensuslab.com');
begin
  if t is null or a is null then raise exception 'the team / admin login was not found'; end if;

  -- 1 · the rule
  if exists (select 1 from pg_constraint where conrelid = 'public.account_members'::regclass and conname = 'account_members_member_user_id_key') then
    alter table public.account_members drop constraint account_members_member_user_id_key;
    raise notice 'unique (member_user_id) dropped';
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.account_members'::regclass and conname = 'account_members_account_member_key') then
    alter table public.account_members add constraint account_members_account_member_key unique (account_id, member_user_id);
    raise notice 'unique (account_id, member_user_id) added';
  end if;
  create index if not exists account_members_member_idx on public.account_members (member_user_id);

  -- 2 · create_member's conflict target
  select pg_get_functiondef(p.oid) into def
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'create_member';
  if def is null then raise exception 'public.create_member not found'; end if;
  if position('on conflict (member_user_id) do nothing' in def) > 0 then
    def := replace(def, 'on conflict (member_user_id) do nothing', 'on conflict (account_id, member_user_id) do nothing');
    execute def;
    raise notice 'create_member: the conflict target follows the new rule';
  else
    raise notice 'create_member: already on the new rule';
  end if;

  -- 3 · admin on the team
  insert into public.account_members (account_id, member_user_id, role, display_name, daily_cap_usd, added_by)
  values (t, a, 'owner', 'Daniel (admin)', 25, t)
  on conflict (account_id, member_user_id) do update set role = 'owner', removed_at = null;
  raise notice 'the admin login sits on the team as an owner';
end $$;

commit;

-- Check:
--   select conname, pg_get_constraintdef(oid) from pg_constraint where conrelid = 'public.account_members'::regclass and contype = 'u';
--     -- account_members_account_member_key · UNIQUE (account_id, member_user_id)
--   select display_name, role from public.account_members where account_id = (select id from auth.users where email = 'team@ascensuslab.com')
--     and removed_at is null order by added_at;   -- … Daniel (admin): owner
--   select count(*) from public.account_members where member_user_id = (select id from auth.users where email = 'admin@ascensuslab.com');  -- 2
