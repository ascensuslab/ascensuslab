-- Phase F schema (see archive/docs/PHASE_F_INVITE_ONLY.md). Applied 2026-07-07.
-- Invite-only POC: usernames on profiles, per-client kill switch, manual
-- credit granting, one-step client provisioning.

-- username: localpart of the synthetic email for username-only clients
-- (alice → alice@clients.realstagram.ai); null for real-email accounts.
-- The CHECK keeps every value a valid email localpart even when edited by
-- hand in the Table Editor.
alter table public.profiles
  add column username text unique
    check (username is null or username ~ '^[a-z0-9._-]{2,32}$');

-- per-client kill switch — flip to false to lock a client out instantly
-- (middleware + API gate on it), flip back to restore. No deletion.
alter table public.profiles
  add column is_active boolean not null default true;

-- Manual top-up (Daniel, from the SQL editor). Returns the new balance.
-- Service-role/SQL-editor only — same lockdown as deduct/refund_credits.
create function public.grant_credits(p_user uuid, p_amount int)
  returns int language plpgsql security definer set search_path = public as $$
declare new_balance int;
begin
  update public.profiles set credits = credits + p_amount
    where id = p_user
    returning credits into new_balance;
  if new_balance is null then
    raise exception 'no profile for user %', p_user;
  end if;
  return new_balance;
end; $$;
revoke all on function public.grant_credits(uuid, int) from public, anon, authenticated;
grant execute on function public.grant_credits(uuid, int) to service_role;

-- One-step client provisioning: creates an auto-confirmed auth user on the
-- internal domain, lets the signup trigger make the profile, then stamps
-- username + starting credits. Runbook: select create_client('alice', 'pw');
-- Password resets stay in the dashboard (Authentication → Users).
create function public.create_client(
  p_username text,
  p_password text,
  p_credits int default 20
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
  v_email := p_username || '@clients.realstagram.ai';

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
revoke all on function public.create_client(text, text, int) from public, anon, authenticated;
grant execute on function public.create_client(text, text, int) to service_role;
