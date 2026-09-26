-- Phase AF: a character thumbnail of its own (2026-09-26, docs/CHARACTERS_BULK_WAN.md
-- "Character thumbnail (2026-09-26)").
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — not applied by the agent.
-- Needs phase-ab-characters.sql first.
--
-- characters.avatar_url = a picture chosen for DISPLAY only (the Characters cards, the chips and
-- the bar): never a reference, never sent to Wan — a job's face stays the default face asset.
-- null = the default face picture is shown (characterAvatar() in src/lib/characters.ts).
-- The file is uploaded with the refs presign scope, so it lives under
-- characters/{user}/{character}/refs/ on R2; PATCH /api/characters checks that before writing.
--
-- Until this runs: every character READ still works (the server selects the column and, when it
-- is missing, reads again without it — no thumbnail), and only setting a thumbnail answers 500
-- "run supabase/phase-af-character-avatar.sql".
--
-- No RLS or grant change: the existing table-level grants and the select-own policy cover a new
-- column; writes go through the service-role route, scoped by user_id.
-- Idempotent: a second run changes nothing.

alter table public.characters add column if not exists avatar_url text;

comment on column public.characters.avatar_url is
  'Display-only thumbnail (our R2 URL under characters/{user}/{character}/). Never sent to Wan. null = the default face picture is shown.';

-- Check:
--   select id, name, avatar_url from public.characters where avatar_url is not null;
