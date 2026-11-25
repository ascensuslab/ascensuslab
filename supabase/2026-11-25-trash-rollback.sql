-- FOR DANIEL TO REVIEW AND RUN — rollback of supabase/2026-11-25-trash.sql. ⚠️ Drops the Trash: whatever is in it can no
-- longer be restored (export it first: select * from public.trash_items). The app falls back to the plain delete by itself.
select cron.unschedule('purge-trash') where exists (select 1 from cron.job where jobname = 'purge-trash');
drop function if exists public.trash_restore(uuid, uuid);
drop function if exists public.trash_delete(uuid, text, text, text[], text, text);
drop function if exists public.trash_put_back(regclass, jsonb);
drop function if exists public.trash_collect(regclass, text[], int, jsonb, jsonb);
drop table if exists public.trash_items;
notify pgrst, 'reload schema';
