-- Phase Z5 (2026-08-18): the Library (social imports) feature is removed from
-- the app. Run AFTER the code deploy that removes /imports (commit removes all
-- readers/writers of these tables). No live inbound FKs — model_items (the
-- only referrer) was dropped in Z4.
--
-- R2: the imports/ prefix is wiped separately (script), Daniel's call
-- 2026-08-18 — historical bulk/carousel rows referencing those URLs will 404.

alter publication supabase_realtime drop table public.import_jobs;
alter publication supabase_realtime drop table public.import_items;

drop table if exists public.import_items cascade;
drop table if exists public.import_jobs cascade;
drop table if exists public.import_accounts cascade;

-- the Library's soft monthly post cap setting is dead too
delete from public.app_settings where key = 'import_monthly_post_cap';
