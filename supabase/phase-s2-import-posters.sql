-- Phase S2: video poster frames for import_items.
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — not applied by the agent.
--
-- poster_url starts as the scrape's transient cover/thumbnail URL (same
-- lifecycle as media_url) and is overwritten with the permanent R2 copy by
-- the drain step. Null = no poster (older imports lazy-load without one).

alter table public.import_items add column if not exists poster_url text;
