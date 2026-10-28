-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on "apply" (PITR is OFF: confirm a backup first).
-- APPLIED by Fable on 2026-10-28 ~06:50 UTC on Daniel's "apply" (Management API; daily backup COMPLETED 2026-10-28T01:19Z confirmed first):
-- 1,090 pointers all media_index = -1 after; saved_items_item_media_key + both checks present; the old (user, folder, item) key dropped.
-- phase-bq · Saved: a pointer may name ONE PICTURE of a post (PI1, 2026-10-28 — Daniel: "images must be able to do anything
-- by themselves … they must be saved by themselves … like they are a separate entity"; "go.").
-- A reel / post pointer (item_id set) gains `media_index`: -1 = the WHOLE post (every pointer written so far — the default),
-- 0, 1, 2 … = that picture of the post (TrendingItem.media[n] — the lightbox's "<id>#<n>" address, 1-based there).
-- NOT NULL with the -1 default so the unique rule is a plain constraint the app's upsert can name
-- (onConflict "user_id,folder_id,item_id,media_index"). A generation pointer (item_id null) keeps -1 and never clashes
-- (its own unique index saved_items_generation_key stays). Idempotent; nothing is deleted; no row changes meaning.
alter table public.saved_items add column if not exists media_index int not null default -1;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'saved_items_media_index_check' and conrelid = 'public.saved_items'::regclass) then
    alter table public.saved_items add constraint saved_items_media_index_check check (media_index >= -1);
  end if;
  -- a picture index only on a post pointer
  if not exists (select 1 from pg_constraint where conname = 'saved_items_media_with_item' and conrelid = 'public.saved_items'::regclass) then
    alter table public.saved_items add constraint saved_items_media_with_item check (media_index = -1 or item_id is not null);
  end if;
  -- one pointer per (owner, folder, post, picture): the old (owner, folder, post) rule makes way for it
  if exists (select 1 from pg_constraint where conname = 'saved_items_user_id_folder_id_item_id_key' and conrelid = 'public.saved_items'::regclass) then
    alter table public.saved_items drop constraint saved_items_user_id_folder_id_item_id_key;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'saved_items_item_media_key' and conrelid = 'public.saved_items'::regclass) then
    alter table public.saved_items add constraint saved_items_item_media_key unique (user_id, folder_id, item_id, media_index);
  end if;
end $$;
-- "is this post (any picture of it) saved anywhere" keeps saved_items_item_idx (user_id, item_id) — unchanged.
