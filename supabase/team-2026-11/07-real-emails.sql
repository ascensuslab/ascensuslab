-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on "apply"
-- APPLIED 2026-11-05 00:34:17Z by Fable on the production project (ufjvirqpzggpmxshkssd), on Daniel's "go" (the dry run first: adam · andrei ·
-- rhein empty; the gmail login 20 generations and nothing else; daniel 70 tokens + 1 key): the three deleted, the 20 generations moved into
-- daniel, the July login deleted, daniel signs in as daniel.bartolic@gmail.com (identity updated). Logins at @ascensuslab.com now: admin, agent,
-- poctest, team. The team's seats: Daniel · admin (owners). (PITR is OFF on the project: confirm a daily backup in the dashboard first.)
-- team-2026-11 · 07 · REAL EMAILS: the invented logins go, Daniel's login becomes his gmail (EM1, 2026-11-05 — Daniel: "i would
-- rather have all team members, expect the main admin to be connectd to real gmail/emails" → "go").
-- A subfolder of supabase/ on purpose: a copy's replay of supabase/*.sql never changes logins.
--
-- What it does, in one transaction (every step checks before it deletes — a login that owns anything stops the file):
--   1. adam · andrei · rhein @ascensuslab.com (made 2026-11-04 22:1xZ, never used, empty): their seats and logins go — they will be
--      invited by real e-mail from the Members box (EM1);
--   2. daniel.bartolic@gmail.com — the July 2026 leftover login (20 generations, nothing else): its 20 generations move into the
--      `daniel` account, then the login goes (its profile first — the self-referencing account_id, the 03 lesson);
--   3. the `daniel` login's e-mail becomes daniel.bartolic@gmail.com (auth.users + auth.identities; the password, the 70 MCP tokens,
--      the owner seat on the team all stay — Daniel signs in with the gmail from now on; "daniel" alone no longer resolves).
--   admin@ascensuslab.com is untouched (the main account; its mail is forwarded by Cloudflare Email Routing).
-- Idempotent: a login already gone is skipped; the e-mail already moved is skipped.

begin;

do $$
declare
  v_daniel uuid := (select id from auth.users where email = 'daniel@ascensuslab.com');
  v_gmail  uuid := (select id from auth.users where email = 'daniel.bartolic@gmail.com');
  v_id uuid; v_email text; n bigint; total bigint;
begin
  -- 1 · the three invented logins
  foreach v_email in array array['adam@ascensuslab.com', 'andrei@ascensuslab.com', 'rhein@ascensuslab.com'] loop
    select id into v_id from auth.users where email = v_email;
    if v_id is null then raise notice '% — already gone', v_email; continue; end if;
    select (select count(*) from public.characters where user_id = v_id) + (select count(*) from public.saved_items where user_id = v_id)
         + (select count(*) from public.wardrobe_items where user_id = v_id) + (select count(*) from public.generations where user_id = v_id)
         + (select count(*) from public.workflow_runs where user_id = v_id) + (select count(*) from public.provider_keys where user_id = v_id)
         + (select count(*) from public.api_tokens where user_id = v_id) + (select count(*) from public.agency_connections where user_id = v_id)
      into total;
    if total > 0 then raise exception '% owns % row(s) — not the empty login this file expects; nothing deleted', v_email, total; end if;
    delete from public.account_members where member_user_id = v_id;
    delete from public.profiles where id = v_id or account_id = v_id;
    delete from auth.users where id = v_id;
    raise notice '% deleted (empty)', v_email;
  end loop;

  -- 2 · the July gmail login → its generations into daniel, then gone
  if v_daniel is null then raise exception 'the daniel login was not found'; end if;
  if v_gmail is not null and v_gmail <> v_daniel then
    select (select count(*) from public.characters where user_id = v_gmail) + (select count(*) from public.saved_items where user_id = v_gmail)
         + (select count(*) from public.wardrobe_items where user_id = v_gmail) + (select count(*) from public.workflow_runs where user_id = v_gmail)
         + (select count(*) from public.provider_keys where user_id = v_gmail) + (select count(*) from public.api_tokens where user_id = v_gmail)
      into total;
    if total > 0 then raise exception 'the gmail login owns % row(s) beyond its generations — look first; nothing deleted', total; end if;
    update public.generations set user_id = v_daniel where user_id = v_gmail;
    get diagnostics n = row_count;
    raise notice 'gmail login: % generation(s) moved into daniel', n;
    delete from public.account_members where member_user_id = v_gmail or account_id = v_gmail;
    delete from public.profiles where id = v_gmail;
    delete from auth.users where id = v_gmail;
    raise notice 'the July gmail login deleted';
  end if;

  -- 3 · daniel's e-mail → the gmail
  if exists (select 1 from auth.users where id = v_daniel and lower(email) = 'daniel.bartolic@gmail.com') then
    raise notice 'daniel already signs in with the gmail';
  else
    update auth.users set email = 'daniel.bartolic@gmail.com', updated_at = now() where id = v_daniel;
    update auth.identities
       set identity_data = jsonb_set(identity_data, '{email}', to_jsonb('daniel.bartolic@gmail.com'::text)), updated_at = now()
     where user_id = v_daniel and provider = 'email';
    raise notice 'daniel now signs in as daniel.bartolic@gmail.com';
  end if;
end $$;

commit;

-- Check:
--   select email from auth.users where email like '%@ascensuslab.com' order by 1;        -- admin, agent, poctest, team
--   select email from auth.users where email = 'daniel.bartolic@gmail.com';              -- the daniel login
--   select count(*) from public.api_tokens where user_id = (select id from auth.users where email = 'daniel.bartolic@gmail.com');  -- 70
--   select display_name, role from public.account_members where account_id = (select id from auth.users where email = 'team@ascensuslab.com')
--     and removed_at is null order by added_at;                                            -- Daniel, Ascensus Lab, admin
