-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on "apply".
-- (PITR is OFF on the project: confirm a backup in the dashboard first.)
-- phase-br · the brand's client e-mail domain (BR1, 2026-10-29 — docs/BRAND.md; Daniel: Realstagram's code is copied once
-- into the agency's own repository and becomes "Ascensus Lab"; Realstagram stays Realstagram).
--
-- create_client (supabase/phase-f-invite-only.sql) spelled the synthetic domain of username-only accounts inside the
-- function ('@clients.realstagram.ai'). It now takes the domain as its LAST parameter, p_email_domain, with that literal
-- as the default — so every call written so far (select create_client('alice', 'pw'), with or without the credits) makes
-- exactly the account it made before. A copy passes its own domain — the value of its NEXT_PUBLIC_CLIENT_EMAIL_DOMAIN
-- (src/lib/brand.ts), which the app's sign-in uses (src/lib/auth.ts resolveLoginEmail):
--   select create_client('alice', 'pw', 20, 'clients.ascensuslab.com');
-- No app code calls create_client (accounts are made by hand, here); nothing in the app waits for this file.
--
-- Postgres keys a function by its argument types: CREATE OR REPLACE with a fourth argument would ADD an overload, and
-- create_client('alice', 'pw') would then match both ("function … is not unique"). So the 3-argument one is DROPPED
-- first, in the same transaction, and the grants are set again on the new signature (service_role only, as phase-f).
-- The body is phase-f's with the e-mail line changed and one check added for the new argument.
-- Before applying, compare the live body with phase-f's (a hand edit in the dashboard would be lost):
--   select pg_get_functiondef('public.create_client(text, text, int)'::regprocedure);
-- Idempotent: run again, the drop finds nothing and the create replaces the 4-argument function with itself.
begin;

drop function if exists public.create_client(text, text, int);

create or replace function public.create_client(
  p_username text,
  p_password text,
  p_credits int default 20,
  p_email_domain text default 'clients.realstagram.ai'
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_user uuid := gen_random_uuid();
        v_email text;
begin
  if p_username !~ '^[a-z0-9._-]{2,32}$' then
    raise exception 'username must match ^[a-z0-9._-]{2,32}$ (lowercase)';
  end if;
  if length(p_password) < 6 then
    raise exception 'password must be at least 6 characters';
  end if;
  if p_email_domain is null or p_email_domain !~ '^[a-z0-9-]+(\.[a-z0-9-]+)+$' then
    raise exception 'email domain must be a lower-case domain like clients.example.com';
  end if;
  v_email := p_username || '@' || p_email_domain;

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

  -- the on_auth_user_created trigger has made the profile; finish it
  update public.profiles
    set username = p_username, credits = p_credits
    where id = v_user;

  return v_user;
end; $$;

revoke all on function public.create_client(text, text, int, text) from public, anon, authenticated;
grant execute on function public.create_client(text, text, int, text) to service_role;

commit;

-- PostgREST picks the new signature up at once
notify pgrst, 'reload schema';

-- Check:
--   select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--    where n.nspname = 'public' and p.proname = 'create_client';            -- one row: create_client(text,text,integer,text)
--   select has_function_privilege('anon', 'public.create_client(text, text, int, text)', 'execute');   -- false
