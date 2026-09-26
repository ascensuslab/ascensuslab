-- Phase AG: archived rows (2026-09-26, Daniel: "archive all content on the admin account").
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — or, since 2026-09-26, applied by Fable
-- through the Management API on Daniel's word.
--
-- A dev-only soft hide: archived_at set = the row stops appearing in History (Videos · Batches ·
-- Describes), the Studio gallery feed and the batch list. Nothing is deleted, no R2 object moves,
-- Costs still counts the spend, an archived batch still opens by direct link. There is NO user-facing
-- control: only a direct SQL update sets or clears the column (users have no UPDATE policy on these
-- tables; the app's service-role routes never write it).
--
-- Reversible: update … set archived_at = null where …
-- Idempotent: a second run changes nothing (add column if not exists; the stamp only touches rows
-- created before the fixed cutoff that are not archived yet).

alter table public.generations  add column if not exists archived_at timestamptz;
alter table public.bulk_batches add column if not exists archived_at timestamptz;
alter table public.describes    add column if not exists archived_at timestamptz;

comment on column public.generations.archived_at  is 'Soft hide (dev-only, SQL-set): non-null = not shown in History / the Studio feed. Never deleted.';
comment on column public.bulk_batches.archived_at is 'Soft hide (dev-only, SQL-set): non-null = not listed in History › Batches. Opens by direct link.';
comment on column public.describes.archived_at    is 'Soft hide (dev-only, SQL-set): non-null = not shown in History › Describes / the Describe page.';

-- The readers filter "archived_at is null": partial indexes keep the live set cheap.
create index if not exists generations_live_idx  on public.generations  (user_id, created_at desc) where archived_at is null;
create index if not exists bulk_batches_live_idx on public.bulk_batches (user_id, created_at desc) where archived_at is null;
create index if not exists describes_live_idx    on public.describes    (user_id, created_at desc) where archived_at is null;

-- The stamp Daniel asked for: everything on admin@clients.realstagram.ai that existed at the cutoff
-- (2026-09-26 12:05 UTC). Fixed cutoff, so a re-run never archives newer rows.
update public.generations g set archived_at = now()
  from auth.users u where u.id = g.user_id and u.email = 'admin@clients.realstagram.ai'
  and g.archived_at is null and g.created_at < '2026-09-26T12:05:00Z';
update public.bulk_batches b set archived_at = now()
  from auth.users u where u.id = b.user_id and u.email = 'admin@clients.realstagram.ai'
  and b.archived_at is null and b.created_at < '2026-09-26T12:05:00Z';
update public.describes d set archived_at = now()
  from auth.users u where u.id = d.user_id and u.email = 'admin@clients.realstagram.ai'
  and d.archived_at is null and d.created_at < '2026-09-26T12:05:00Z';

-- Check:
--   select u.email, count(*) filter (where g.archived_at is not null) archived, count(*) total
--   from public.generations g join auth.users u on u.id = g.user_id group by 1;
