-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or applied through the Management API on his word.
-- APPLIED 2026-12-07 ≈ 15:55Z by the thread "Speed up Saved and the Library" through the Management API, on Bartolic's overnight word of 12-07 (backup 2026-12-07 01:22:45Z COMPLETED; execute checked: service_role only).
-- OP7 (2026-12-07, audit CT-1, thread "Speed up Saved and the Library"): ONE read for the Saved tree's counts and the
-- order of a Saved list, instead of every saved_items row of the account (all columns, pages of 1,000: 2,493 rows,
-- 1.2 MB for the team account) plus the visibility of every saved output in chunks of 100.
--
-- public.saved_shown_targets(p_user, p_folders) → jsonb { "<folder id>": [[item_id, generation_id, media_index, at], …] }
--   one entry per TARGET a folder SHOWS — the rule of src/lib/saved/store.ts (inOwn + visibleOutputs + shownSaves) and
--   model.ts targetOf, unchanged:
--     · only the account's own folders (saved_folders.system is null — the system Trash stays out);
--     · a reel / post pointer (item_id) always; one picture of a post (media_index ≥ 0) is its own target;
--     · an output pointer (generation_id, no item_id) only while its generations row is the account's, not archived and
--       not in Trash;
--     · `at` = the newest save of that target in that folder (the "saved" order's key).
--   p_folders null = every folder; else only those folders.
--   It returns ONE value (not rows), so PostgREST's 1,000-row cap never cuts it.
-- The app feature-detects it (store.ts dbSaved.shownTargets: the function missing → the old reads, same answer).
-- Read-only, STABLE, security INVOKER (it reads as the caller); execute for the service role only (revoked from
-- public / anon / authenticated, as OP4 did): the Saved routes call it with the service key, scoped to one account.
-- Idempotent (create or replace); nothing existing is changed; no table is touched.
-- Undo: drop function if exists public.saved_shown_targets(uuid, uuid[]);
-- Check after:
--   select count(*) from jsonb_object_keys(public.saved_shown_targets('561c2781-1ac1-4914-8501-82ccb4669f37', null));

create or replace function public.saved_shown_targets(p_user uuid, p_folders uuid[] default null)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  select coalesce(jsonb_object_agg(x.folder_id, x.ts), '{}'::jsonb)
  from (
    select t.folder_id, jsonb_agg(jsonb_build_array(t.item_id, t.generation_id, t.media_index, t.at)) as ts
    from (
      select s.folder_id,
             nullif(s.item_id, '') as item_id,
             case when nullif(s.item_id, '') is null then s.generation_id end as generation_id,
             case when nullif(s.item_id, '') is not null then greatest(coalesce(s.media_index, -1), -1) else -1 end as media_index,
             max(s.created_at) as at
      from public.saved_items s
      join public.saved_folders f on f.id = s.folder_id and f.user_id = p_user and f.system is null
      where s.user_id = p_user
        and (p_folders is null or s.folder_id = any (p_folders))
        and (
          nullif(s.item_id, '') is not null
          or (s.generation_id is not null and exists (
                select 1 from public.generations g
                where g.id = s.generation_id and g.user_id = p_user and g.archived_at is null and g.trashed_at is null))
        )
      group by 1, 2, 3, 4
    ) t
    group by t.folder_id
  ) x
$$;

revoke execute on function public.saved_shown_targets(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.saved_shown_targets(uuid, uuid[]) to service_role;

comment on function public.saved_shown_targets(uuid, uuid[]) is 'OP7 (2026-12-07): the targets each of the account''s own Saved folders shows (reels/pictures always; outputs while visible), with the newest save time — the Saved tree''s counts and the "saved" list order in one read. Service role only.';
