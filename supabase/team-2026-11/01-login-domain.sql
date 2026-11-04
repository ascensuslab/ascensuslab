-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on "apply"
-- APPLIED 2026-11-04 21:51:40Z by Fable on the production project (ufjvirqpzggpmxshkssd), on Daniel's "push apply, go", the second the
-- build with NEXT_PUBLIC_CLIENT_EMAIL_DOMAIN=ascensuslab.com went live (run 41919685405, the /login etag flipped 21:51:40Z; the daily
-- backup of 01:18Z confirmed): 5 logins moved (admin, daniel, agent, poctest, $wan_user), 0 left on the old domain; the sign-in check
-- 7/7 as agent@ascensuslab.com. (PITR is OFF on the project: confirm a daily backup in the dashboard first.)
-- team-2026-11 · 01 · the logins lose "@clients": <name>@clients.ascensuslab.com → <name>@ascensuslab.com (TM1b, 2026-11-04 —
-- Daniel: "remove the @clients if possible from the email or username or whatever and just have daniel-admin@ascensuslab.com"
-- → "or just do daniel, adam, then also add andrei and rhein"; docs/TEAM.md "The logins").
-- A subfolder of supabase/ on purpose: a copy's replay of supabase/*.sql never runs a domain switch.
--
-- The same block as switch-2026-10/01-auth-client-domain.sql (2026-10-30) with the two literals moved on: a username signs in as
-- <name>@<NEXT_PUBLIC_CLIENT_EMAIL_DOMAIN>, inlined into the BUILD, so the stored e-mails move in the same minute as the build
-- with NEXT_PUBLIC_CLIENT_EMAIL_DOMAIN=ascensuslab.com goes live (a ~1–2 minute username-sign-in gap; a full e-mail typed on
-- /login works throughout; sessions survive). Rewrites auth.users.email and auth.identities.identity_data->>'email' (the
-- generated identities.email follows); every other account (the gmail login, @test.realstagram.ai) is untouched; an account
-- already on the plain domain under the same name stops the file before anything is written. Today's five:
-- admin · daniel · agent · poctest · $wan_user (the last two: see 03-leftover-logins.sql). Idempotent. Rollback: 01-rollback.sql.
begin;

do $$
declare
  -- the two domains, spelled once
  src constant text := 'clients.ascensuslab.com';
  dst constant text := 'ascensuslab.com';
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
--   select email from auth.users where email ~* '@ascensuslab[.]com$' order by 1;   -- the team's logins, on the plain domain
--   select count(*) from auth.users where email ~* '@clients[.]ascensuslab[.]com$';   -- 0
--   -- the accounts this file leaves alone (expected: the real e-mails and the test account), unchanged:
--   select id, email, updated_at from auth.users where email !~* '@(clients[.])?ascensuslab[.]com$' order by email;
--   -- identities agree with their user (0 rows):
--   select u.email, i.identity_data ->> 'email' as identity_email, i.email from auth.users u join auth.identities i on i.user_id = u.id
--    where i.provider = 'email' and (lower(u.email) is distinct from lower(i.identity_data ->> 'email') or lower(u.email) is distinct from i.email);
--   -- the user metadata that may still name the domain (create_client writes '{}' — expected 0):
--   select count(*) from auth.users where raw_user_meta_data ->> 'email' ~* '@clients[.]ascensuslab[.]com$';
