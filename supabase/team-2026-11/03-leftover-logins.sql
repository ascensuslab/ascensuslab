-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on "apply"
-- APPLIED 2026-11-04 21:53:04Z by Fable (the first run at 21:51Z was refused — the profile's self-referencing account_id, fixed below):
-- the $wan_user login deleted, 0 left. (PITR is OFF on the project: confirm a daily backup in the dashboard first.)
-- team-2026-11 · 03 · the junk login "$wan_user" goes (TM1b, 2026-11-04). It is an auth user whose e-mail is a shell variable
-- that was never expanded ($wan_user@clients.ascensuslab.com — a create_client call typed by a script), never signed in,
-- and owns nothing: 0 characters, saves, library pictures, generations, runs, keys, tokens (counted 2026-11-04 — the first
-- block below re-counts and refuses if that changed). Deleting the auth user cascades its profile and its account_members
-- self row (phase-by). The other old logins (poctest: 1 generation; fable-e2e: the e2e seat, 62 generations; the gmail
-- login: 20 generations) STAY unless Daniel says otherwise — originals are sacred, and this file never touches them.
-- Idempotent: nothing to delete → nothing executed. No rollback (a login that owned nothing).

begin;

do $$
declare
  v_id uuid;
  n bigint;
begin
  select id into v_id from auth.users where email like '$wan_user@%' limit 1;
  if v_id is null then
    raise notice 'no $wan_user login — nothing to do';
    return;
  end if;
  select (select count(*) from public.characters where user_id = v_id)
       + (select count(*) from public.saved_items where user_id = v_id)
       + (select count(*) from public.wardrobe_items where user_id = v_id)
       + (select count(*) from public.generations where user_id = v_id)
       + (select count(*) from public.workflow_runs where user_id = v_id)
       + (select count(*) from public.provider_keys where user_id = v_id)
       + (select count(*) from public.api_tokens where user_id = v_id)
    into n;
  if n > 0 then
    raise exception '$wan_user owns % row(s) now — not the empty login this file expects; nothing was deleted', n;
  end if;
  -- the profile first: profiles.account_id references auth.users with NO ACTION, and the row points at itself, so the
  -- cascade from auth.users alone is refused (23503 on the first run, 2026-11-04 21:51Z); the members rows cascade
  delete from public.profiles where id = v_id;
  delete from auth.users where id = v_id;
  raise notice '$wan_user (%) deleted', v_id;
end $$;

commit;

-- Check:
--   select count(*) from auth.users where email like '$wan_user@%';   -- 0
