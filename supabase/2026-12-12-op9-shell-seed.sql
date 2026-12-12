-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable / a thread applies it on "apply". DO NOT RUN without
-- that word, and only after confirming a daily backup (PITR is off).
-- APPLIED 2026-12-12 17:05:50Z on the production project (ufjvirqpzggpmxshkssd) through the Management API, this file
-- as on main (sha256 b5cde464…), on Bartolic's card tap "Apply shell_seed to production" 17:05:29Z (his word 15:56Z; the
-- audit's clear 16:55Z). Daily backup 2026-12-12 01:22:38Z COMPLETED confirmed first (PITR off). Checked after: EXECUTE
-- anon false · authenticated false · service_role true; STABLE, SECURITY INVOKER, search_path = public, pg_temp; the
-- stored body = this file's; scripts/shell-seed-parity.mts on prod: 12 persons, rows 84/84, shaped 60/60.
-- His word for this file: Bartolic 2026-12-12 15:56Z (relayed by the audit thread), "apply both functions after my
-- read" — this one (shell_seed) and studio_open, read-only functions, nothing else in the schema.
--
-- OP9 (ii), 2026-12-12: public.shell_seed — the (app) layout's reads in ONE call. Every page load of the app reads, before
-- its first byte, in two steps of REST requests (src/lib/shell/shellSeed.ts):
--   step 1  profiles (username, is_active, account_id) of the person          (the name, the kill switch, the account)
--   step 2  provider_keys of the account (names + last four only, never the key) · the account's 10 newest finished
--           generations' image_urls (the ambient still) · account_members of the account (the team seed) · the person's
--           live seat (the teams to switch into) · the agency seat of the person (the RV gate, "View as a manager")
--           (+ a third step: the self rows of seat accounts the members rows did not name — none today)
-- This answers the ROWS of all of them, as the REST reads answer them (the same columns, filters, order and limits); the
-- shaping stays in TypeScript, in the same pure functions both ways use. Measured 12-12 (wave3/shell-fn/): each read is
-- 0.1-0.2 ms in the database; the gain is the round trips (one instead of two steps, 25-60 ms per page load).
-- The code calls it with a fallback: missing (PGRST202 / 42883), an error or no answer in 3 s → the reads as before.
--
-- Read only (STABLE, no write). SECURITY INVOKER: it reads with the caller's rights — and only the service role may call
-- it (EXECUTE revoked from public, anon and authenticated): it answers for any person id it is given.
-- Idempotent (CREATE OR REPLACE; the grants as well). To take it back: drop function if exists public.shell_seed(uuid, uuid);
-- (the layout then reads as before, after at most a minute per server instance).
--
-- Checks (read-only), after the apply:
--   select to_regprocedure('public.shell_seed(uuid,uuid)');                                  -- not null
--   select has_function_privilege('anon', 'public.shell_seed(uuid,uuid)', 'execute'),
--          has_function_privilege('authenticated', 'public.shell_seed(uuid,uuid)', 'execute'),
--          has_function_privilege('service_role', 'public.shell_seed(uuid,uuid)', 'execute');  -- false, false, true
--   npx tsx scripts/shell-seed-parity.mts      -- every person with a session: the function = today's reads, row for row

create or replace function public.shell_seed(p_person uuid, p_agency uuid)
returns json
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with prof as (
    select p.username, p.is_active, p.account_id from public.profiles p where p.id = p_person
  ), acc as (
    -- the account the person acts for: the profile's account_id, else the person (shellSeed.profileOfRow)
    select coalesce((select account_id from prof), p_person) as id
  ), myseats as (
    -- seatsOf: .eq(member_user_id).is(removed_at, null).limit(50) (member_user_id is unique: one row at most)
    select m.account_id, m.role, m.removed_at from public.account_members m
    where m.member_user_id = p_person and m.removed_at is null
    limit 50
  )
  select json_build_object(
    -- readProfile: .select(username, is_active, account_id).eq(id).maybeSingle()
    'profile', (select json_build_object('username', username, 'is_active', is_active, 'account_id', account_id) from prof),
    -- getProviderKeyStates: .select(id, name, key_last4, active, created_at, deleted_at, extra, provider)
    --   .eq(user_id, account).order(created_at asc) — every row, the deleted ones too; never key_ciphertext
    'keys', (select coalesce(json_agg(json_build_object('id', k.id, 'name', k.name, 'key_last4', k.key_last4,
               'active', k.active, 'created_at', k.created_at, 'deleted_at', k.deleted_at, 'extra', k.extra,
               'provider', k.provider) order by k.created_at), '[]'::json)
             from public.provider_keys k where k.user_id = (select id from acc)),
    -- readAmbient: .select(image_urls).eq(user_id, account).eq(status, completed).not(image_urls, is, null)
    --   .order(created_at desc).limit(10)
    'ambient', (select coalesce(json_agg(json_build_object('image_urls', g.image_urls) order by g.created_at desc), '[]'::json)
                from (select image_urls, created_at from public.generations
                      where user_id = (select id from acc) and status = 'completed' and image_urls is not null
                      order by created_at desc limit 10) g),
    -- rowsOf: .select(member_user_id, role, display_name, daily_cap_usd, added_at, removed_at).eq(account_id, account)
    --   .order(added_at asc).limit(500)
    'members', (select coalesce(json_agg(json_build_object('member_user_id', m.member_user_id, 'role', m.role,
                  'display_name', m.display_name, 'daily_cap_usd', m.daily_cap_usd, 'added_at', m.added_at,
                  'removed_at', m.removed_at) order by m.added_at), '[]'::json)
                from (select member_user_id, role, display_name, daily_cap_usd, added_at, removed_at
                      from public.account_members where account_id = (select id from acc)
                      order by added_at limit 500) m),
    'seats', (select coalesce(json_agg(json_build_object('account_id', s.account_id, 'role', s.role, 'removed_at', s.removed_at)), '[]'::json)
              from myseats s),
    -- accountNamesOf: .select(account_id, member_user_id, display_name).in(member_user_id, the seats' accounts) — only
    -- the self rows are used (member_user_id = account_id), so only they are sent
    'names', (select coalesce(json_agg(json_build_object('account_id', n.account_id, 'member_user_id', n.member_user_id,
                'display_name', n.display_name)), '[]'::json)
              from public.account_members n
              where n.member_user_id in (select account_id from myseats) and n.member_user_id = n.account_id),
    -- readSeat: .select(role, removed_at).eq(account_id, agency).eq(member_user_id, person).maybeSingle()
    'agency_seat', (select json_build_object('role', a.role, 'removed_at', a.removed_at)
                    from public.account_members a where a.account_id = p_agency and a.member_user_id = p_person)
  )
$$;

comment on function public.shell_seed(uuid, uuid) is
  'OP9 (ii) 2026-12-12: the (app) layout''s reads in one call (rows only; src/lib/shell/shellSeed.ts shapes them). Service role only.';

revoke all on function public.shell_seed(uuid, uuid) from public, anon, authenticated;
grant execute on function public.shell_seed(uuid, uuid) to service_role;

notify pgrst, 'reload schema';
