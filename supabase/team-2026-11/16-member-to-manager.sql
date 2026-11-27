-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on "apply"
-- APPLIED 2026-11-27 06:21:27Z on Bartolic's word ("I approve running the member to manager rename and the Trash change … on the production Supabase database"; the 01:22Z backup; HTTP 201). Verified: 8 owner seats + 3 live and 1 removed manager seats, no member left; the check owner|manager; create_member writes manager.
-- team-2026-11 · 16 · the "member" role is renamed "manager" — Bartolic, 2026-11-27: "rename member to manager and set". The role
-- is the same seat with the same rights (everything in the app except Settings › Members, the keys' writes and an uncapped
-- spend — those stay the owner's); only its stored value and its word change. In one transaction:
--   1. the role check on account_members: ('owner', 'member') → ('owner', 'manager')
--   2. every seat with role 'member' (live and removed) → 'manager'; daily caps, names and dates untouched
--   3. create_member (the internal add path) writes 'manager' — re-created from pg_get_functiondef, only that literal changed
-- The app (the same release) reads any seat that is not 'owner' as a manager, so it is right before and after this runs; only
-- adding a manager waits for it (the old check refuses 'manager'). Idempotent: a second run changes 0 rows.
-- To take it back: the same three steps with 'manager' → 'member', and the app's previous release.
begin;
do $$
declare
  c text;
  def text;
  cnt int;
begin
  -- 1 · the check (its generated name read, never assumed)
  for c in
    select conname from pg_constraint
     where conrelid = 'public.account_members'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%role%'
  loop
    execute format('alter table public.account_members drop constraint %I', c);
    raise notice 'dropped %', c;
  end loop;

  -- 2 · the seats
  update public.account_members set role = 'manager' where role = 'member';
  get diagnostics cnt = row_count;
  raise notice '% seat(s) member → manager', cnt;

  alter table public.account_members add constraint account_members_role_check check (role in ('owner', 'manager'));

  -- 3 · create_member
  select pg_get_functiondef(p.oid) into def
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'create_member';
  if def is null then
    raise notice 'create_member not found — nothing to change';
  elsif position('''member'', v_name' in def) > 0 then
    execute replace(def, '''member'', v_name', '''manager'', v_name');
    raise notice 'create_member writes manager';
  else
    raise notice 'create_member: already on manager';
  end if;

  -- nothing else may still write the old value
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'public' and p.prokind = 'f' and pg_get_functiondef(p.oid) like '%''member''%') then
    raise exception 'a public function still names the role ''member'' — stopped, nothing changed';
  end if;
end $$;
commit;

-- verify:
--   select role, count(*) from public.account_members group by 1;   -- owner + manager only
