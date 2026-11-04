-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on "apply"
-- APPLIED 2026-11-04 21:53:39Z by Fable (two refused runs first — the agency-name clash on "aria" at 21:51Z, the NOT NULL cap at 21:53Z,
-- both fixed in this file; every refused run rolled back whole): daniel in the team as an owner (seats admin · Daniel), 0 content rows
-- left under daniel; the team now holds 8 characters (Anna Lush, Aria, Aria, elena/valentine, Elena/Valentine, Ember, Isabelle, Katzu —
-- the two pairs are daniel's 2026-09-25 copies beside the team's; Daniel decides), 4 009 generations, 342 library pictures; a second run
-- changed nothing. (PITR is OFF on the project: confirm a daily backup in the dashboard first.)
-- team-2026-11 · 04 · the `daniel` login becomes an owner seat of the team (the `admin` account) and its own content moves into
-- the team (TM1b, 2026-11-04 — Daniel: "like exactly how Atlas does teams … one account is admin, but then other users will have
-- their own logins … so we will have 4 accounts"; "go" on Fable's defaults: daniel's own content moved in, adam an owner,
-- andrei and rhein members at $25 a day).
-- A subfolder of supabase/ on purpose: a copy's replay of supabase/*.sql never moves accounts.
--
-- What it does, in one transaction:
--   1. an agency name the team already has on one of its characters comes off daniel's character (today: "aria" — daniel's
--      2026-09-25 Aria vs the team's Aria); the character itself moves, unlinked from that name — nothing is deleted;
--   2. every content row of daniel's account moves to the team (user_id → admin's id): characters, character_assets,
--      character_agency_names, generations, workflow_runs, workflow_steps, workflows (all archived — no live-slug clash),
--      wardrobe_items (no url clash), bulk_batches, bulk_items, carousels, carousel_slides, copy_jobs, outfit_picks, templates.
--      Files never move: the stored URLs keep daniel's id in their path and stay valid on our storage. NOT moved — the
--      per-person tables: api_tokens (his 70 connector tokens now act for the team through the seat), agent_* (his threads),
--      provider_keys (his one key stays his, unused — the team's keys apply), spend_claims / app_spend_claims (bookkeeping);
--   3. the seat: profiles.account_id = admin (acting_account_id() answers the team), and daniel's account_members self row
--      becomes the team's owner row (role owner, display name Daniel; daily_cap_usd is NOT NULL — 25 as the owner's own row has, and
--      an owner is never capped — the second run, 2026-11-04 21:53Z, stopped on null).
-- Counted 2026-11-04 (REPORT): 3 characters, 7 assets, 3 agency names (1 clashes), 291 generations, 6 runs, 47 steps,
-- 42 workflows (archived), 23 library pictures, 17 batches / 212 items, 1 carousel / 4 slides, 2 copy jobs, 15 outfit picks,
-- 1 template. The moved ids are kept in opus5-changes/2026-11-04-team-logins/04-moved-ids.json (+ the session scratchpad):
-- the rollback is `update <table> set user_id = <daniel> where id = any(<ids>)` per table and the seat lines reversed
-- (profiles.account_id = daniel; the members row back to account_id = daniel). Idempotent: a second run moves 0 rows and
-- re-asserts the seat.

begin;

do $$
declare
  d uuid := (select id from auth.users where email ~* '^daniel@(clients\.)?ascensuslab\.com$');
  a uuid := (select id from auth.users where email ~* '^admin@(clients\.)?ascensuslab\.com$');
  t text;
  n bigint;
begin
  if d is null then raise exception 'the daniel login was not found'; end if;
  if a is null then raise exception 'the admin login was not found'; end if;
  if d = a then raise exception 'daniel and admin resolve to the same user'; end if;

  -- 1 · an agency name the team already has on one of ITS characters comes off daniel's character (the row's agency_names;
  --     the characters trigger characters_agency_names_sync refuses a clash — the first run, 2026-11-04 21:51Z, stopped on
  --     "aria": daniel's 2026-09-25 character Aria vs the team's Aria; the character itself moves, unlinked from that name)
  update public.characters c
     set agency_names = (select coalesce(array_agg(x order by x), '{}') from unnest(c.agency_names) x
                          where lower(x) not in (select n.name_lower from public.character_agency_names n where n.user_id = a))
   where c.user_id = d
     and exists (select 1 from unnest(c.agency_names) x
                  where lower(x) in (select n.name_lower from public.character_agency_names n where n.user_id = a));
  get diagnostics n = row_count;
  raise notice 'characters: % lost an agency name the team already has', n;
  -- 1b · the clashing agency-name link (now none — the trigger re-synced the rows above; kept as a belt)
  delete from public.character_agency_names n0
   where n0.user_id = d
     and exists (select 1 from public.character_agency_names x where x.user_id = a and x.name_lower = n0.name_lower);
  get diagnostics n = row_count;
  raise notice 'character_agency_names: % clashing link(s) removed', n;

  -- 2 · the content
  foreach t in array array['characters', 'character_assets', 'character_agency_names', 'generations', 'workflow_runs',
                           'workflow_steps', 'workflows', 'wardrobe_items', 'bulk_batches', 'bulk_items', 'carousels',
                           'carousel_slides', 'copy_jobs', 'outfit_picks', 'templates'] loop
    execute format('update public.%I set user_id = $1 where user_id = $2', t) using a, d;
    get diagnostics n = row_count;
    raise notice '%: % row(s) moved to the team', t, n;
  end loop;

  -- 3 · the seat
  update public.profiles set account_id = a where id = d;
  update public.account_members
     set account_id = a, role = 'owner', display_name = 'Daniel', daily_cap_usd = 25, added_by = a, removed_at = null
   where member_user_id = d;
  get diagnostics n = row_count;
  if n = 0 then
    insert into public.account_members (account_id, member_user_id, role, display_name, daily_cap_usd, added_by)
    values (a, d, 'owner', 'Daniel', 25, a);
  end if;
  raise notice 'seat: daniel acts for the team as an owner';
end $$;

commit;

-- Check:
--   select email, (p.account_id = (select id from auth.users where email ~* '^admin@')) as in_team
--     from auth.users u join public.profiles p on p.id = u.id where u.email ~* '^(daniel|admin)@';          -- both true
--   select role, display_name, daily_cap_usd, removed_at from public.account_members
--    where account_id = (select id from auth.users where email ~* '^admin@') order by added_at;             -- admin, Daniel: owner
--   select count(*) from public.characters where user_id = (select id from auth.users where email ~* '^daniel@');   -- 0
