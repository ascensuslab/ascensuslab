-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on "apply". DO NOT RUN without that word.
-- AB1 (2026-12-07, Adam): every Library card wears "Added by" (wardrobe_items.uploaded_by, team mode). 329 outfits of the
-- team account "Ascensus Lab" (561c2781…) have none: all made 2026-09-25 → 2026-10-28, before TM1 (2026-11-04) added the
-- column, all in the outfits folder, moved into the team from the personal accounts (phase-cb-account-file-owners.sql).
-- Their file key still names the account that uploaded them (measured 2026-12-07, read-only):
--   wardrobe/9834611f-…  or uploads/9834611f-…  (daniel)                     → 22  (made_by user)
--   wardrobe/57ca70db-…  or uploads/57ca70db-…  (admin = Daniel's own account, docs/TEAM.md) → 281 made_by user + 26 made_by agent
-- Proposal: the 303 rows made_by 'user' → Daniel's seat 9834611f (the person the team's "Added by" knows as daniel).
-- The 26 rows made_by 'agent' (an MCP token on admin in October) are LEFT null: whose agent it was is Daniel's to say —
-- if it was his, uncomment part 2.
-- Read-only check first; idempotent (only rows still null are touched; a second run changes 0); no row deleted, no media touched.
-- To take it back: update public.wardrobe_items set uploaded_by = null where id in (<the ids the check listed>).

-- APPLIED PART 1 on 2026-12-07 ≈ 15:49Z by the thread "Speed up Saved and the Library" (OP7) through the Management API, on
-- Bartolic's overnight word of 12-07 (backup 2026-12-07 01:22:45Z COMPLETED). The check returned exactly 22 + 281 (+ 26
-- agent); part 1 changed 303 rows (their ids, for the undo: docs/changes/2026-12-07-op7-c1-sql-records.md); after it 26
-- rows stay null, all made_by 'agent'.
-- APPLIED PART 2 on 2026-12-07 22:01Z by the same thread on Bartolic's word ("yes added by me", 12-08 06:01 Bali): 26 rows;
-- after it 0 outfits of the team account have no uploaded_by. Ids for the undo: docs/changes/2026-12-07-op7-c1-sql-records.md.

-- check (read-only): expect 22 + 281 = 303 for part 1, 26 for part 2
select made_by, substring(url from '/(?:wardrobe|uploads)/([0-9a-f-]{36})/') as key_owner, count(*)
from public.wardrobe_items
where user_id = '561c2781-1ac1-4914-8501-82ccb4669f37' and kind = 'outfit' and uploaded_by is null
group by 1, 2 order by 1, 2;

-- part 1: the uploads made by hand on daniel / admin → daniel
update public.wardrobe_items
set uploaded_by = '9834611f-1c9d-4374-b6cb-e2c761cec2c4'
where user_id = '561c2781-1ac1-4914-8501-82ccb4669f37'
  and kind = 'outfit'
  and uploaded_by is null
  and made_by = 'user'
  and substring(url from '/(?:wardrobe|uploads)/([0-9a-f-]{36})/') in
      ('9834611f-1c9d-4374-b6cb-e2c761cec2c4', '57ca70db-0fd8-4c77-aaf6-28ac44cef6bb');

-- part 2 (only on Daniel's word that the October agent was his):
-- update public.wardrobe_items
-- set uploaded_by = '9834611f-1c9d-4374-b6cb-e2c761cec2c4'
-- where user_id = '561c2781-1ac1-4914-8501-82ccb4669f37'
--   and kind = 'outfit'
--   and uploaded_by is null
--   and made_by = 'agent'
--   and substring(url from '/(?:wardrobe|uploads)/([0-9a-f-]{36})/') = '57ca70db-0fd8-4c77-aaf6-28ac44cef6bb';
