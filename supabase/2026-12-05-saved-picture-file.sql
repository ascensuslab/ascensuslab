-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on "apply" (PITR is OFF: confirm a backup first).
-- APPLIED 2026-12-05 by Daniel on the production project (ufjvirqpzggpmxshkssd). The app works unchanged without it (store.ts savedFileReady: no column → no file read, written or copied).
-- SV2a · 2026-12-05 · a saved carousel picture keeps its own file (Daniel: "store the file itself").
-- docs/changes/2026-12-05-sv2-saved-picture-file.md. Needs phase-bq-saved-pictures.sql (media_index; applied 2026-10-28).
--
-- A picture pointer (media_index >= 0) names its picture by POSITION in trending_items.media; the agency can re-send the
-- post with fewer / more / reordered pictures, and the save then shows another picture or vanishes. `file` = the save's
-- own stored copy of that picture, on OUR storage only: { url, poster_url?, key?, content_type?, src? } (src = the
-- agency's address it was copied from, without its query string). Null = none (every row written before, a whole post,
-- an output, a pin that failed) — read by position, as before. Set after a picture save (store.ts pinPictures), only
-- where it is null; never cleared by a save. The Trash carries it with the row (to_jsonb / jsonb_populate_record).
-- Idempotent; nullable; no default; nothing else changes (no index, no policy: the app writes through the service role).
alter table public.saved_items add column if not exists file jsonb;
comment on column public.saved_items.file is
  'SV2a: a picture pointer''s own stored copy of its picture (own storage only): {url, poster_url?, key?, content_type?, src?}. Null = read by position (trending_items.media[media_index]).';
