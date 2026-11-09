-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on "apply"
-- APPLIED 2026-11-09 22:49:27Z by Fable on Daniel's "yes im on manual" (manual mode; the 01:18Z backup; HTTP 201). Verified by a read
-- right after: the team's owner seats = admin · daniel · adam (+ the team's own row), its member seats = andrei · rhein; no seat removed.
-- team-2026-11 · 15 · Daniel's and Adam's seats on the team "Ascensus Lab" become OWNER seats — Daniel, 2026-11-09: "so just make
-- adam, daniel admins just like the admin account is". Until now the `admin` login held the team's only owner seat (ST1's role plan
-- of 2026-11-05: "admin the only owner"); daniel and adam were members with a $100 daily cap. An owner seat: Settings › Members (add,
-- cap, remove), the team's keys (add / switch / rename / delete), no daily cap. Andrei and Rhein stay members. The seats' cap column
-- keeps its value (never read for an owner). Guarded (both live seats on the team, by id + username), idempotent (a second run
-- changes 0 rows). To take it back: the same update with role = 'member'.
begin;
do $$
declare
  t uuid := '561c2781-1ac1-4914-8501-82ccb4669f37';   -- the team account (team@ascensuslab.com, "Ascensus Lab")
  d uuid := '9834611f-1c9d-4374-b6cb-e2c761cec2c4';   -- the login `daniel`
  a uuid := 'c6523127-0ae9-41ea-8c82-b4d7d2b5ab56';   -- the login `adam`
  n int;
begin
  if not exists (select 1 from public.account_members where account_id = t and member_user_id = t) then
    raise exception 'the team account is not there — stopped';
  end if;
  if (select count(*) from public.profiles where (id = d and username = 'daniel') or (id = a and username = 'adam')) <> 2 then
    raise exception 'the logins daniel / adam are not the ones this file names — stopped';
  end if;
  if (select count(*) from public.account_members where account_id = t and member_user_id in (d, a) and removed_at is null) <> 2 then
    raise exception 'daniel and adam do not both hold a live seat on the team — stopped';
  end if;
  update public.account_members set role = 'owner'
   where account_id = t and member_user_id in (d, a) and removed_at is null and role <> 'owner';
  get diagnostics n = row_count;
  raise notice '% seat(s) made owner', n;
end $$;
commit;
