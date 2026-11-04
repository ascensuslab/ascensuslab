-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on "apply"
-- APPLIED 2026-11-04 22:45:36Z by Fable on the production project (ufjvirqpzggpmxshkssd), on Daniel's "apply" in manual mode (the
-- daily backup of 01:18Z confirmed; 0 in flight): the team account made (username "team", self row "Ascensus Lab"), 4 seats moved onto
-- it (Daniel · Adam owners, Rhein · Andrei members), admin back to its self row alone, the team holds 0 characters / 0 saves, the four
-- act in the team; a second run changed nothing. (PITR is OFF on the project: confirm a daily backup in the dashboard first.)
-- team-2026-11 · 05 · THE TEAM IS ITS OWN, EMPTY ACCOUNT (TM1e, 2026-11-04 late — Daniel: "we need personal/team is seperate thing,
-- so like a team is like a new account and then other people can join" → "so admin account has all this content, but then on team
-- account it should be fresh without any characters any references and anything ONLY TRENDING HUB is still there but any content no").
-- A subfolder of supabase/ on purpose: a copy's replay of supabase/*.sql never makes accounts.
--
-- What it does, in one transaction:
--   1. the team account "Ascensus Lab": a new auth user team@ascensuslab.com through create_client (a password generated inside
--      Postgres and thrown away — nobody signs in AS the team; people switch into it), 0 credits, profile username "team",
--      its own self row in account_members (owner, display name "Ascensus Lab" — the name the account menu shows);
--   2. the four seats move from the admin account to the team: daniel · adam (owners), andrei · rhein (members, their caps kept);
--      the admin account is Daniel's own again (its self row only — an individual account, as before TM1b);
--   3. the four people act in the team right away (profiles.account_id = the team; the switch slice lets them go personal).
-- The team holds NOTHING: no characters, no saves, no library, no runs — the Trending Hub is the global store and shows in every
-- account. Idempotent: the team exists → nothing is made twice; the moves re-assert.

begin;

do $$
declare
  t uuid := (select id from auth.users where email = 'team@ascensuslab.com');
  a uuid := (select id from auth.users where email = 'admin@ascensuslab.com');
  n bigint;
begin
  if a is null then raise exception 'the admin login was not found'; end if;
  if t is null then
    t := public.create_client('team', translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/=', 'kqx'), 0, 'ascensuslab.com');
    raise notice 'the team account made: %', t;
  else
    raise notice 'the team account exists: %', t;
  end if;
  -- 1b · its self row (the account's name)
  insert into public.account_members (account_id, member_user_id, role, display_name, daily_cap_usd, added_by)
  values (t, t, 'owner', 'Ascensus Lab', 25, t)
  on conflict (account_id, member_user_id) do update set role = 'owner', display_name = 'Ascensus Lab', removed_at = null;  -- the target follows 06 (was member_user_id when applied)
  -- 2 · the four seats onto the team (roles and caps kept)
  update public.account_members
     set account_id = t, added_by = t
   where member_user_id in (select id from auth.users where email in ('daniel@ascensuslab.com', 'adam@ascensuslab.com', 'andrei@ascensuslab.com', 'rhein@ascensuslab.com'))
     and account_id <> t;
  get diagnostics n = row_count;
  raise notice 'seats moved onto the team: %', n;
  -- 3 · the four act in the team now
  update public.profiles
     set account_id = t
   where id in (select id from auth.users where email in ('daniel@ascensuslab.com', 'adam@ascensuslab.com', 'andrei@ascensuslab.com', 'rhein@ascensuslab.com'))
     and account_id is distinct from t;
  get diagnostics n = row_count;
  raise notice 'people now acting in the team: %', n;
end $$;

commit;

-- Check:
--   select m.display_name, m.role, m.daily_cap_usd from public.account_members m
--    where m.account_id = (select id from auth.users where email = 'team@ascensuslab.com') and m.removed_at is null order by m.added_at;
--     -- Ascensus Lab · Daniel · Adam (owner), Rhein · Andrei (member)
--   select count(*) from public.account_members where account_id = (select id from auth.users where email = 'admin@ascensuslab.com');  -- 1 (self)
--   select count(*) from public.characters where user_id = (select id from auth.users where email = 'team@ascensuslab.com');          -- 0
