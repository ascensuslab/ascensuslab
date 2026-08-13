-- Phase Z4 — drop the Models feature (2026-08-13). FOR DANIEL TO REVIEW AND
-- RUN in the Supabase SQL editor — not applied by the agent.
--
-- Run AFTER deploying the code that removes Models (commit "Models: removed").
-- The app stops touching these tables at that deploy; until this runs the
-- tables just sit unused.
--
-- What goes:
--   model_items  — membership snapshots (drop 9)
--   models       — the collections themselves
--   uploads      — the Models dropzone upload library (written only by the
--                  removed /api/models/upload/complete route)
--
-- What stays:
--   - R2 objects under preserved/{user_id}/… (media copied out of deleted
--     import accounts to keep old models alive). Harmless orphans; delete the
--     preserved/ prefix from the Cloudflare dashboard whenever you like.
--   - R2 objects under uploads/{user_id}/… that were referenced by uploads
--     rows. Same story.

begin;

drop table if exists public.model_items;
drop table if exists public.models;
drop table if exists public.uploads;

commit;

-- Verify: all three should return zero rows.
--   select to_regclass('public.model_items');
--   select to_regclass('public.models');
--   select to_regclass('public.uploads');
