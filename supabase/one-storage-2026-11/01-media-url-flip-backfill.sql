-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on Daniel's word.
-- APPLIED on production (ufjvirqpzggpmxshkssd) 2026-11-04 09:45–09:48Z by Fable on Daniel's "apply" (the 2026-11-04 01:18Z daily backup
-- confirmed first). NOT as one DO block: the Management API cut the single transaction off (rolled back cleanly, counts unchanged) — the
-- same statements ran as 18 separate 5 000-row updates (87 185 rows, 5–21 s each) + the 5 profiles + the 28 account types. After: 0 / 0 / 0
-- stale; media hosts = storage.ascensuslab.com only (194 809); copy_status lazy 131 025 · done 939 · skipped 6; the 1 243 deleted rows untouched;
-- 50 random items → file 200 + poster 200, 50/50. (PITR is OFF on the project: confirm a daily backup in the dashboard first.)
-- one-storage · 01 — the media URL flip, our side's backfill (2026-11-03; docs/changes/2026-11-01-one-storage-review.md § Step 8).
--
-- What happened: the agency flipped every URL it exports to https://storage.ascensuslab.com/<key> in one go on 2026-11-02 03:07Z
-- (its call). Our store took the flip two ways: the item.updated webhook burst (≈ 55 % of the library media landed on our host) and
-- the hourly mirror (a profile whose library_etag changed → its library re-read — but an ITEM whose etag is unchanged is never
-- rewritten, and the agency's item etags did not change with the flip). Result on 2026-11-03 12:04Z: 87 187 live library rows
-- (61 688 lazy · 25 438 done · 61 pending) still carry the old Worker prefix in media[].url / media[].poster_url (87 684 urls,
-- 87 010 posters), 5 profile avatars (trending_profiles.avatar_url + raw) and 28 account-type rows (trending_account_types.profiles
-- + raw). Every one of them maps 1:1: the old prefix is exactly `https://ascensus-storage.adam-mgmt-pro.workers.dev/o/` followed by
-- the agency key `trends/…` (0 stale URLs without a trends/ key), and the files are in our bucket (the two delta passes verified
-- folder by folder on 2026-11-01; 30 random stale URLs mapped onto our host answered 200 for the file AND the poster on 11-03).
-- Nothing is broken today — the Worker host still serves the stale half (display only, no thumbnails) — but it is not one storage.
--
-- What this does: ONE replace of the prefix, in batches of 5 000 trending_items rows (media jsonb via ::text), plus the 5 avatars
-- and the 28 account types. A library row whose media changed goes `lazy` with attempts 0 (store.ts's own rule for a changed
-- URL: the next display passes the own-host URL through — nothing downloaded, the agency's poster reused (OS1); the old
-- `trending/…` copy in files[] stays until the dated cleanup). Deleted rows (1 243, deleted_at set) are left alone. Idempotent:
-- a second run finds nothing (the LIKE guard). Rollback = 01-rollback.sql (the reverse replace; copy_status left as it is).
--
-- Check before (expect 87187 / 5 / 28):
--   select count(*) from trending_items where deleted_at is null and media::text like '%https://ascensus-storage.adam-mgmt-pro.workers.dev/o/%';
--   select count(*) from trending_profiles where avatar_url like '%workers.dev/o/%' or raw::text like '%workers.dev/o/%';
--   select count(*) from trending_account_types where profiles::text like '%workers.dev/o/%' or raw::text like '%workers.dev/o/%';
-- Check after: the same three → 0 / 0 / 0; and
--   select split_part(m->>'url','/',3) as host, count(*) from trending_items t, jsonb_array_elements(t.media) m where t.deleted_at is null group by 1;
--   → storage.ascensuslab.com only.
begin;

do $$
declare
  old_prefix constant text := 'https://ascensus-storage.adam-mgmt-pro.workers.dev/o/';
  new_prefix constant text := 'https://storage.ascensuslab.com/';
  n int; total int := 0;
begin
  loop
    with batch as (
      select id from trending_items
       where deleted_at is null and media::text like '%' || old_prefix || '%'
       limit 5000
    )
    update trending_items t
       set media = replace(t.media::text, old_prefix, new_prefix)::jsonb,
           copy_status = case when t.source = 'profile' then 'lazy' else t.copy_status end,
           copy_attempts = case when t.source = 'profile' then 0 else t.copy_attempts end,
           copy_error = case when t.source = 'profile' then null else t.copy_error end
      from batch where t.id = batch.id;
    get diagnostics n = row_count;
    total := total + n;
    raise notice 'trending_items: % rows this batch, % so far', n, total;
    exit when n = 0;
  end loop;

  update trending_profiles
     set avatar_url = replace(avatar_url, old_prefix, new_prefix),
         raw = replace(raw::text, old_prefix, new_prefix)::jsonb
   where avatar_url like '%' || old_prefix || '%' or raw::text like '%' || old_prefix || '%';
  get diagnostics n = row_count; raise notice 'trending_profiles: % rows', n;

  update trending_account_types
     set profiles = replace(profiles::text, old_prefix, new_prefix)::jsonb,
         raw = replace(raw::text, old_prefix, new_prefix)::jsonb
   where profiles::text like '%' || old_prefix || '%' or raw::text like '%' || old_prefix || '%';
  get diagnostics n = row_count; raise notice 'trending_account_types: % rows', n;
end $$;

commit;
