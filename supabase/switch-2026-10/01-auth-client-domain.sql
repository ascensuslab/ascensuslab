-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on "apply"
-- APPLIED on production (ufjvirqpzggpmxshkssd) 2026-10-30 ~23:01Z by Fable (Phase 2b, Daniel's pick "Phase 2b: client e-mail domain"), right after
-- the build with NEXT_PUBLIC_CLIENT_EMAIL_DOMAIN=clients.ascensuslab.com went live (Action run 41141647376): 3 accounts moved
-- (daniel, admin, poctest); fable-e2e@test.realstagram.ai and the gmail account untouched; sign-in check 7/7 on the new domain.
-- (PITR is OFF on the project: confirm a backup in the dashboard first.)
-- switch-2026-10 · 01 · the client e-mail domain → the new one (SW1, 2026-10-30 — docs/BRAND.md "Switching in
-- place"; PHASE 2b — optional, NOT run at the app switch).
-- A subfolder of supabase/ on purpose: a copy's replay of supabase/*.sql never runs a host switch.
--
-- What it does: a username account signs in as <name>@<NEXT_PUBLIC_CLIENT_EMAIL_DOMAIN> — the domain is inlined into the
-- BUILD (lib/auth.ts resolveLoginEmail → Supabase signInWithPassword in the browser). When the domain setting moves to
-- clients.ascensuslab.com, the stored e-mails must move with it in the same minute, or a username sign-in finds no account.
-- This file rewrites the suffix
--   <name>@clients.realstagram.ai  →  <name>@clients.ascensuslab.com
-- in auth.users.email (updated_at = now()) and in auth.identities.identity_data->>'email' (updated_at = now()); every
-- other account (a real e-mail, @test.realstagram.ai …) is untouched (the regexp is anchored on the whole suffix).
-- auth.identities.email is NOT written when it is a GENERATED column — in Supabase's auth schema it is
-- `generated always as (lower(identity_data ->> 'email')) stored` and follows identity_data by itself (the first
-- Check below shows is_generated = 'ALWAYS'); if a project has it as a plain column, the block writes it too. An
-- account already on the target domain under the same name stops the file before anything is written. Order (cutover
-- P2b, optional, Daniel's word): promote the build with the new NEXT_PUBLIC_CLIENT_EMAIL_DOMAIN, then this file within
-- a minute (a ~1–2 minute username-sign-in gap; sessions survive — their claims keep the old e-mail until refresh).
-- Afterwards create_client's DEFAULT domain (phase-br) is still clients.realstagram.ai: name clients.ascensuslab.com on every call
-- (`select create_client('alice', 'pw', 20, 'clients.ascensuslab.com')`) or re-default it in a reviewed file. Idempotent: a second
-- run finds nothing to rewrite. Rollback: 01-rollback.sql.
begin;

do $$
declare
  -- the two domains, spelled once
  src constant text := 'clients.realstagram.ai';
  dst constant text := 'clients.ascensuslab.com';
  src_re constant text := '@' || replace(src, '.', '\.') || '$';
  email_kind text;
  n bigint;
begin
  select count(*) into n
    from auth.users a
    join auth.users b on lower(b.email) = lower(regexp_replace(a.email, src_re, '@' || dst, 'i'))
   where a.email ~* src_re;
  if n > 0 then
    raise exception '% account(s) already on @% under the same name — nothing was written', n, dst;
  end if;

  update auth.users
     set email = regexp_replace(email, src_re, '@' || dst, 'i'), updated_at = now()
   where email ~* src_re;
  get diagnostics n = row_count;
  raise notice 'auth.users.email: % rewritten', n;

  update auth.identities
     set identity_data = jsonb_set(identity_data, '{email}', to_jsonb(regexp_replace(identity_data ->> 'email', src_re, '@' || dst, 'i'))),
         updated_at = now()
   where identity_data ->> 'email' ~* src_re;
  get diagnostics n = row_count;
  raise notice 'auth.identities.identity_data email: % rewritten', n;

  select is_generated into email_kind
    from information_schema.columns
   where table_schema = 'auth' and table_name = 'identities' and column_name = 'email';
  if email_kind = 'NEVER' then
    update auth.identities set email = lower(identity_data ->> 'email')
     where email is distinct from lower(identity_data ->> 'email') and identity_data ->> 'email' ~* ('@' || replace(dst, '.', '\.') || '$');
    get diagnostics n = row_count;
    raise notice 'auth.identities.email (a plain column here): % rewritten', n;
  else
    raise notice 'auth.identities.email is generated (%) — it follows identity_data', coalesce(email_kind, 'no such column');
  end if;
end $$;

commit;

-- Check:
--   select column_name, is_generated, generation_expression from information_schema.columns
--    where table_schema = 'auth' and table_name = 'identities' and column_name = 'email';   -- ALWAYS, lower((identity_data ->> 'email'::text))
--   select email from auth.users where email ~* '@clients[.]ascensuslab[.]com$' order by 1;   -- the client accounts, on the target domain
--   select count(*) from auth.users where email ~* '@clients[.]realstagram[.]ai$';   -- 0
--   -- the accounts this file leaves alone (expected: the real e-mails and the test account), unchanged:
--   select id, email, updated_at from auth.users where email !~* '@clients[.](realstagram[.]ai|ascensuslab[.]com)$' order by email;
--   -- identities agree with their user (0 rows):
--   select u.email, i.identity_data ->> 'email' as identity_email, i.email from auth.users u join auth.identities i on i.user_id = u.id
--    where i.provider = 'email' and (lower(u.email) is distinct from lower(i.identity_data ->> 'email') or lower(u.email) is distinct from i.email);
--   -- the user metadata that may still name the domain (create_client writes '{}' — expected 0):
--   select count(*) from auth.users where raw_user_meta_data ->> 'email' ~* '@clients[.]realstagram[.]ai$';
