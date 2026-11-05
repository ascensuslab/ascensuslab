-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on "apply"
-- APPLIED 2026-11-05 11:18:03Z by Fable on Daniel's "apply" (11:17Z): generations 4 002 · workflow_runs 942 · workflow_steps 6 709 ·
-- workflows 48 · provider_keys 4 · reviews 10 · templates 9 · bulk_batches 48 · bulk_items 832 · carousels 125 · carousel_slides 500 ·
-- copy_jobs 40 · trending_copies 18 · source_marks 93 moved; the two copies deleted (the team: 6 characters, 45 assets, 4 009 generations);
-- admin keeps api_tokens 10, agent_* and the spend claims; the daily backup COMPLETED 01:18Z confirmed first; the ids in
-- opus5-changes/2026-11-05-admin-content-to-team/09-moved-ids.json.
-- team-2026-11 · 09 · EVERYTHING left on the `admin` account moves into the team — the Feed (its generations), the runs, the workflows,
-- the keys, the legacy bulk / carousel rows, the marks — and the two duplicate characters go (Daniel, 2026-11-05 ~11:2xZ: "just make the
-- team account have the same data as the admin for everyone, even the feed" → "remove duplicate characters like everything on admin should
-- be the same even the keys and so on"). 08 moved the characters, Saved and the Library this morning (07:42Z); this is the rest.
-- A subfolder of supabase/ on purpose: a copy's replay of supabase/*.sql never moves accounts.
--
-- What it does, in one transaction (user_id → the team's id; the rows keep their ids; files never move — the stored URLs keep admin's
-- id in their path and stay valid on our storage):
--   generations (4 002 — the Feed and History) · workflow_runs (942) · workflow_steps (6 709) · workflows (48, incl. archived) ·
--   provider_keys (4 — "even the keys": the agency's Atlas Cloud + OpenRouter keys and two inactive ones; the ciphertexts open under the
--   same project secret) · reviews (10) · templates (9) · bulk_batches (48) · bulk_items (832) · carousels (125) · carousel_slides (500) ·
--   copy_jobs (40) · trending_copies (18) · source_marks (93).
-- NOT moved — the per-PERSON tables: api_tokens (admin's 10 connector tokens act for whichever account admin is switched to), agent_*
-- (admin's connector threads), spend_claims / app_spend_claims (retired bookkeeping). profiles untouched (admin acts in the team already).
-- The team holds 0 rows in every table touched (counted 11:1xZ), so no unique rule can clash (workflows (user_id, slug) live;
-- provider_keys one active per (user_id, provider); reviews (user_id, kind, number); source_marks (user_id, source_key, character_id)).
-- THE TWO DUPLICATE CHARACTERS (the old daniel account's 2026-09-25 copies, folded into admin on 11-04 beside the originals, moved to
-- the team by 08): "Aria" 3ccc0d07… (1 generation, 3 assets) and "Elena/Valentine" 512a3494… (2 generations, 3 assets) are DELETED —
-- their asset rows and agency-name links cascade; their 3 generations lose the character (ON DELETE SET NULL) and stay in History;
-- the real Aria (6605cdb1…, 536 videos) and elena/valentine (b990f6fe…, 1 326) stay. The files in storage are NOT touched (originals are
-- sacred — 6 asset files stay in the bucket, unreferenced). Guarded: each copy must still have ≤ 2 generations, else the run stops.
-- Idempotent: a second run moves 0 rows and deletes nothing. The moved ids are kept in
-- opus5-changes/2026-11-05-admin-content-to-team/09-moved-ids.json: the rollback is `update <table> set user_id = <admin> where id =
-- any(<ids>)` per table (source_marks by its (source_key, character_id) pairs; the deleted characters are not restorable — the dump of 01:18Z holds them).
-- (PITR is OFF on the project: the daily backup COMPLETED 2026-11-05 01:18Z was confirmed before the run.)

begin;

do $$
declare
  a uuid := (select id from auth.users where email = 'admin@ascensuslab.com');
  t uuid := (select id from auth.users where email = 'team@ascensuslab.com');
  tbl text;
  n bigint;
  dup uuid;
begin
  if a is null then raise exception 'the admin login was not found'; end if;
  if t is null then raise exception 'the team login was not found'; end if;
  if a = t then raise exception 'admin and team resolve to the same user'; end if;

  -- 1 · the two duplicate characters (guarded)
  for dup in select c.id from public.characters c
              where c.user_id = t and c.created_at::date = date '2026-09-25'
                and (left(c.id::text, 8) = '3ccc0d07' and c.name = 'Aria' or left(c.id::text, 8) = '512a3494' and c.name = 'Elena/Valentine') loop
    if (select count(*) from public.generations g where g.character_id = dup) > 2 then
      raise exception 'character % has more than 2 generations — not a copy; stopped', dup;
    end if;
    delete from public.characters where id = dup;
    raise notice 'duplicate character % deleted', dup;
  end loop;

  -- 2 · everything else of admin's → the team
  foreach tbl in array array['generations', 'workflow_runs', 'workflow_steps', 'workflows', 'provider_keys', 'reviews', 'templates',
                             'bulk_batches', 'bulk_items', 'carousels', 'carousel_slides', 'copy_jobs', 'trending_copies',
                             'source_marks'] loop
    execute format('update public.%I set user_id = $1 where user_id = $2', tbl) using t, a;
    get diagnostics n = row_count;
    raise notice '%: % row(s) moved to the team', tbl, n;
  end loop;
end $$;

commit;

-- Check (admin 0 everywhere; the team the counts above; 6 characters):
--   select (select count(*) from public.generations where user_id = (select id from auth.users where email = 'admin@ascensuslab.com')) as admin_gens,
--          (select count(*) from public.generations where user_id = (select id from auth.users where email = 'team@ascensuslab.com')) as team_gens,
--          (select count(*) from public.provider_keys where user_id = (select id from auth.users where email = 'team@ascensuslab.com') and deleted_at is null) as team_keys,
--          (select count(*) from public.characters where user_id = (select id from auth.users where email = 'team@ascensuslab.com')) as team_chars;
