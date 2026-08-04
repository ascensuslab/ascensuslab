-- Phase S3: account avatars for the Library redesign (design drop 8).
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — not applied by the agent.
--
-- The redesigned /imports identifies every account by its profile picture
-- (`.rs-pfp`). The avatar is harvested from the scrape dataset at ingest and
-- copied to R2 (the scrape CDN URL expires); this column stores the permanent
-- R2 URL. Accounts without one render the platform-glyph fallback, so the app
-- works before AND after this migration — existing accounts pick up their
-- avatar on their next "Check for new posts".

alter table public.import_accounts add column if not exists avatar_url text;
