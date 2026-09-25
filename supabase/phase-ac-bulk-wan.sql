-- Phase AC: Bulk Wan 3.0 mode — clips × one character (docs/CHARACTERS_BULK_WAN.md §1, §8.1).
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — not applied by the agent.
--
-- bulk_items.params: a Wan clip item's own data (WanItemParams — the clip's name and length,
-- per-clip notes / extra instruction / length overrides, Gemini's analysis and its cost, and the
-- merged job /api/bulk/generate-wan submits). Image items and old SKY items leave it null.
-- Independent of phase-ab (either order works).
alter table public.bulk_items add column if not exists params jsonb;
