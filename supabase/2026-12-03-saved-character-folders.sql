-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on "apply"
-- APPLIED 2026-12-03 ~02:15Z on Bartolic's "apply" (02:14Z), daily backup 01:22Z COMPLETED confirmed first; column + index + check verified.
-- CF1 · Saved · every character owns one top-level folder (Bartolic, 2026-12-03: "whenever a new model or character is
-- created, automatically attach it to a folder in saved tied to its name … we still have freedom to do any subfolders in
-- there"). docs/changes/2026-12-03-character-folders-cf1.md.
--
-- saved_folders.character_id — the character this top-level folder belongs to (null = a free folder, as before).
--   · no foreign key on purpose: a character deleted into the Trash keeps its id and comes back with it, so the link holds
--     across a delete and a restore; the app reads the link only for characters that are there.
--   · one folder per character (a partial unique index), and only a top-level folder carries one (a check).
-- Idempotent: every statement is `if not exists` / guarded; a second run changes nothing.

alter table public.saved_folders add column if not exists character_id uuid;

create unique index if not exists saved_folders_character_idx
  on public.saved_folders (character_id) where character_id is not null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'saved_folders_character_top') then
    alter table public.saved_folders
      add constraint saved_folders_character_top check (character_id is null or parent_id is null);
  end if;
end $$;
