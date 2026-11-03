-- FOR DANIEL TO REVIEW AND RUN — the rollback of 01-media-url-flip-backfill.sql (the reverse replace; copy_status is left as it is —
-- a lazy row stays lazy, harmless). Only while the agency's Worker host still serves (it did on 2026-11-03).
begin;
do $$
declare
  old_prefix constant text := 'https://storage.ascensuslab.com/trends/';
  new_prefix constant text := 'https://ascensus-storage.adam-mgmt-pro.workers.dev/o/trends/';
  n int;
begin
  loop
    with batch as (select id from trending_items where deleted_at is null and media::text like '%' || old_prefix || '%' limit 5000)
    update trending_items t set media = replace(t.media::text, old_prefix, new_prefix)::jsonb from batch where t.id = batch.id;
    get diagnostics n = row_count; exit when n = 0;
  end loop;
  update trending_profiles set avatar_url = replace(avatar_url, old_prefix, new_prefix), raw = replace(raw::text, old_prefix, new_prefix)::jsonb
   where avatar_url like '%' || old_prefix || '%' or raw::text like '%' || old_prefix || '%';
  update trending_account_types set profiles = replace(profiles::text, old_prefix, new_prefix)::jsonb, raw = replace(raw::text, old_prefix, new_prefix)::jsonb
   where profiles::text like '%' || old_prefix || '%' or raw::text like '%' || old_prefix || '%';
end $$;
commit;
