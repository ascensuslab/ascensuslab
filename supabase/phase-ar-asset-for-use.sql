-- Phase AR — a character picture per use (2026-10-12, Hairline E2; docs/HAIRLINE_PLAN.md E2, D8). Elena needs one
-- expression sheet for pictures and another for videos: today the agent re-uploads copies under new names.
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — or applied by Fable through the Management API on
-- Daniel's word ("apply"). Not applied by an agent. PITR is OFF on the project: confirm a backup in the dashboard
-- first. This file only ADDS two columns (with a default, so every existing picture reads 'any' = today's
-- behaviour) and two checks. Nothing is dropped or rewritten; a second run changes nothing.
--
--   character_assets.for_use  what the picture is for: 'any' (default) · 'video' · 'image' · a model id such as
--                             'alibaba/wan-3.0-prime' (a family: it also serves 'alibaba/wan-3.0-prime/reference-to-video')
--                             or 'qwen21-bfs'. The picker (src/lib/characters.ts pickAsset): for a role and the
--                             consuming model, the picture tagged with that model, else the one tagged with the
--                             model's kind, else the role's ★ default.
--   character_assets.label    a short name the user or the agent gives a picture, e.g. '28 Sep sheet' (≤ 80);
--                             null = none. (`name` stays what it is: the picture's own name.)
-- Reads: the table's select-own RLS and grants are unchanged (phase-ab).

begin;

alter table public.character_assets add column if not exists for_use text not null default 'any';
alter table public.character_assets add column if not exists label text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'character_assets_for_use_check') then
    alter table public.character_assets add constraint character_assets_for_use_check
      check (for_use ~ '^[A-Za-z0-9][A-Za-z0-9._/-]{0,199}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'character_assets_label_check') then
    alter table public.character_assets add constraint character_assets_label_check
      check (label is null or char_length(label) between 1 and 80);
  end if;
end $$;

comment on column public.character_assets.for_use is
  'phase-ar: what the picture is for — any (default) · video · image · a model id (a family prefix on "/" boundaries). The picker: the model''s tag, else the kind''s, else the role''s ★ default.';
comment on column public.character_assets.label is
  'phase-ar: a short name the user or the agent gives the picture (≤ 80), e.g. "28 Sep sheet"; null = none.';

commit;

-- Check (read-only): every picture reads 'any', no label yet.
-- select for_use, count(*), count(label) from public.character_assets group by 1;
