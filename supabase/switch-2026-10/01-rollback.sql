-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on "apply"
-- (PITR is OFF on the project: confirm a backup in the dashboard first.)
-- switch-2026-10 · 01-rollback · the client e-mail domain back to the old one (SW1, 2026-10-30 — docs/BRAND.md "Switching in
-- place"; PHASE 2b — optional, NOT run at the app switch).
-- A subfolder of supabase/ on purpose: a copy's replay of supabase/*.sql never runs a host switch.
--
-- What it does: the reverse of 01-auth-client-domain.sql — the username accounts' sign-in e-mails
--   <name>@clients.ascensuslab.com  →  <name>@clients.realstagram.ai
-- in auth.users.email and auth.identities.identity_data->>'email', the same way (all or nothing, a clash refused). Run it
-- within a minute of promoting a build whose NEXT_PUBLIC_CLIENT_EMAIL_DOMAIN is clients.realstagram.ai again.
begin;

do $$
declare
  -- the two domains, spelled once
  src constant text := 'clients.ascensuslab.com';
  dst constant text := 'clients.realstagram.ai';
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
--   select email from auth.users where email ~* '@clients[.]realstagram[.]ai$' order by 1;   -- the client accounts, on the target domain
--   select count(*) from auth.users where email ~* '@clients[.]ascensuslab[.]com$';   -- 0
--   -- the accounts this file leaves alone (expected: the real e-mails and the test account), unchanged:
--   select id, email, updated_at from auth.users where email !~* '@clients[.](realstagram[.]ai|ascensuslab[.]com)$' order by email;
--   -- identities agree with their user (0 rows):
--   select u.email, i.identity_data ->> 'email' as identity_email, i.email from auth.users u join auth.identities i on i.user_id = u.id
--    where i.provider = 'email' and (lower(u.email) is distinct from lower(i.identity_data ->> 'email') or lower(u.email) is distinct from i.email);
--   -- the user metadata that may still name the domain (create_client writes '{}' — expected 0):
--   select count(*) from auth.users where raw_user_meta_data ->> 'email' ~* '@clients[.]ascensuslab[.]com$';
