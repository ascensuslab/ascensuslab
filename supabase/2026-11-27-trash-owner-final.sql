-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on "apply"
-- APPLIED 2026-11-27 06:21:36Z on Bartolic's word (with team-2026-11/16; the 01:22Z backup; HTTP 201, unschedule true). Verified: trash_delete takes workflow_presets; no purge-trash job.
-- 2026-11-27 · the Trash keeps everything until an OWNER deletes it for good — Bartolic: "if someone delete a lot of things we
-- can recover it … only the owners can actually finalize the deletion". Two changes:
--   1. trash_delete also takes `workflow_presets` (the Studio's prompt templates and the presets), so deleting a template goes
--      to the Trash like everything else. Re-created from pg_get_functiondef, only its table list changed.
--   2. the daily job `purge-trash` (deleted rows older than 30 days) is unscheduled. A Trash row now leaves only through an
--      owner's Delete forever (POST /api/trash/purge — the app checks the role). Files were never deleted by either.
-- Run it BEFORE the app release that deletes templates into the Trash (until then that release's template delete is
-- refused by the old table list). Idempotent: a second run changes nothing.
-- To take it back: the 2026-11-25-trash.sql cron.schedule line, and the table list without 'workflow_presets'.
begin;
do $$
declare
  def text;
begin
  select pg_get_functiondef(p.oid) into def
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'trash_delete';
  if def is null then raise exception 'public.trash_delete not found — run 2026-11-25-trash.sql first'; end if;
  if position('''workflow_presets''' in def) > 0 then
    raise notice 'trash_delete: already takes workflow_presets';
  elsif position('''saved_folders'', ''saved_items'')' in def) > 0 then
    execute replace(def, '''saved_folders'', ''saved_items'')', '''saved_folders'', ''saved_items'', ''workflow_presets'')');
    raise notice 'trash_delete: takes workflow_presets';
  else
    raise exception 'trash_delete: its table list is not the one this file expects — stopped, nothing changed';
  end if;
end $$;
commit;

-- 2 · the 30-day purge off (outside the transaction, like its schedule)
select cron.unschedule('purge-trash') where exists (select 1 from cron.job where jobname = 'purge-trash');

notify pgrst, 'reload schema';

-- Check: select count(*) from cron.job where jobname = 'purge-trash';                         -- 0
--        select position('workflow_presets' in pg_get_functiondef('public.trash_delete'::regproc)) > 0;   -- true
