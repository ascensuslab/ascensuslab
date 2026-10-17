-- Phase BF — the trending store's copies ON DEMAND (2026-10-17, slice CP1; opus5-changes/2026-10-17-copies-on-demand/BRIEF.md;
-- docs/TRENDING.md "Copies on demand (CP1)"). The incident: the agency pushed ≈ 48 000 library items on 10-16, the webhook
-- queued one trending-copy run per item (23 874 runs, $4.62) and Trigger.dev's free credit ran out. The rule from now on:
-- copy eagerly only what the feed shows (the trends, the avatars, the highlights); a followed profile's library items are
-- copied when they are looked at or used.
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — or applied by Fable through the Management API on
-- Daniel's word ("apply"). Not applied by an agent. PITR is OFF on the project: confirm a backup in the dashboard
-- first. ONE short transaction (the checks, the counter, the function — no table scan held under a lock), then four
-- statements run one by one after it: the backfill, the check's validation, the schema reload, one index built
-- concurrently. Why split: trending_items holds ≈ 66 000 big rows (a full scan took > 8 s on 2026-10-17); adding the
-- widened check NOT VALID and validating it afterwards keeps the table readable and writable throughout (validate takes
-- a SHARE UPDATE EXCLUSIVE lock), and the backfill only locks the rows it moves. ADDITIVE: it widens two checks by
-- values, adds one partial unique index, one function and one partial index, and moves the waiting library rows from
-- 'pending' to 'lazy' (≈ 25 750 rows on 2026-10-17 — a status change only; no file,
-- no media, no row is dropped; originals are sacred). A second run changes nothing (the checks are re-created with the
-- same values, if-not-exists / or-replace everywhere, the backfill finds no pending library row left to move… except
-- one a view asked for meanwhile — see the backfill's note).
--
--   trending_items.copy_status   + 'lazy' — a library item (source = 'profile') whose copy waits until it is displayed in
--                                a library page, selected, sent, copied or asked for by the MCP; then 'pending' and queued
--                                (src/lib/trending/store.ts askCopies). Until then it displays through the agency's URL
--                                (stored.ts chooseMedia). The walk never queues a lazy row.
--   the backfill                 pending → lazy where source = 'profile' (the waiting library rows). failed rows keep their
--                                status (a view asks them again while they have attempts left).
--   trending_items_copy_idx      unchanged: the partial index on ('pending', 'failed') — the copies still to make. Lazy
--                                rows are deliberately NOT in it.
--   trending_items_lazy_idx      a small partial index on the lazy rows (not deleted) — the walk counts them in its log
--                                line; without it that count scans the whole table and hits PostgREST's 8 s statement
--                                timeout (measured 2026-10-17: 8.2 s → refused, 66 240 rows). Built CONCURRENTLY after
--                                the transaction (the webhook keeps writing meanwhile) — the last statement below.
--   trending_sync.kind           + 'copies'   (one row per UTC day: copies_queued = the trending-copy runs asked that
--                                              day — the daily cap's counter, started_at = the day's 00:00 UTC)
--                                + 'copy_cap' (one row per UTC day, written once when the cap is hit; error = the words)
--   trending_sync_day_idx        unique (kind, started_at) for those two kinds — one row per day each.
--   trending_copy_reserve(p_want, p_cap) → jsonb { granted, used, cap_hit_now }: reserves up to p_want runs of today's
--                                p_cap, atomically (the day's row locked), and writes the copy_cap row the first time a
--                                reservation falls short. Service role only. store.ts enqueueCopies calls it before every
--                                trigger (COPY_DAILY_CAP = 2 000); without this function it counts in its own process.

begin;

-- ── copy_status: + 'lazy' ──────────────────────────────────────────────────────────────────────────────────────────
-- phase-az declared the check inline (Postgres names it trending_items_copy_status_check); drop whichever check guards
-- copy_status by its definition, then re-create it under that name with the widened list.
do $$
declare c record;
begin
  for c in
    select con.conname
      from pg_constraint con
     where con.conrelid = 'public.trending_items'::regclass
       and con.contype = 'c'
       and pg_get_constraintdef(con.oid) ilike '%copy_status%'
  loop
    execute format('alter table public.trending_items drop constraint %I', c.conname);
  end loop;
end $$;
-- NOT VALID: enforced for every write from now on; the existing rows are checked by the VALIDATE after the commit
alter table public.trending_items
  add constraint trending_items_copy_status_check check (copy_status in ('pending', 'done', 'failed', 'skipped', 'lazy')) not valid;

-- ── the sync log: + 'copies', + 'copy_cap' ─────────────────────────────────────────────────────────────────────────
do $$
declare c record;
begin
  for c in
    select con.conname
      from pg_constraint con
     where con.conrelid = 'public.trending_sync'::regclass
       and con.contype = 'c'
       and pg_get_constraintdef(con.oid) ilike '%kind%'
  loop
    execute format('alter table public.trending_sync drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.trending_sync
  add constraint trending_sync_kind_check check (kind in ('backfill', 'reconcile', 'webhook', 'account_types', 'copies', 'copy_cap'));

create unique index if not exists trending_sync_day_idx on public.trending_sync (kind, started_at) where kind in ('copies', 'copy_cap');

-- ── the daily cap's counter ────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.trending_copy_reserve(p_want int, p_cap int)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  d     timestamptz := date_trunc('day', now(), 'UTC');
  r     record;
  g     int;
  n     int := 0;
begin
  if p_want is null or p_want < 1 then
    return jsonb_build_object('granted', 0, 'used', 0, 'cap_hit_now', false);
  end if;
  insert into public.trending_sync (kind, started_at, finished_at, copies_queued) values ('copies', d, now(), 0) on conflict do nothing;
  select id, copies_queued into r from public.trending_sync where kind = 'copies' and started_at = d for update;
  g := greatest(0, least(p_want, coalesce(p_cap, 0) - r.copies_queued));
  update public.trending_sync set copies_queued = copies_queued + g, finished_at = now() where id = r.id;
  if g < p_want then
    insert into public.trending_sync (kind, started_at, finished_at, copies_queued, error)
    values ('copy_cap', d, now(), r.copies_queued + g,
            format('the daily copy cap (%s trending-copy runs per UTC day) was reached at %s — later copies wait for the next day (the next view / walk asks again)', p_cap, to_char(now() at time zone 'UTC', 'HH24:MI "UTC"')))
    on conflict do nothing;
    get diagnostics n = row_count;
  end if;
  return jsonb_build_object('granted', g, 'used', r.copies_queued + g, 'cap_hit_now', n > 0);
end $$;

revoke all on function public.trending_copy_reserve(int, int) from public, anon, authenticated;
grant execute on function public.trending_copy_reserve(int, int) to service_role;

comment on column public.trending_items.copy_status is
  'pending → done | failed (copy_attempts ≤ 3) | skipped; lazy (phase-bf) = a library item copied only when displayed / used (store.ts askCopies).';
comment on function public.trending_copy_reserve(int, int) is
  'phase-bf: reserve up to p_want trending-copy runs of today''s p_cap (UTC day) → { granted, used, cap_hit_now }; one copy_cap row per day when hit. Service role only.';

commit;

-- ── after the commit, one statement at a time ──────────────────────────────────────────────────────────────────────
-- 1. the backfill: the waiting library rows → lazy (its own statement: only the moved rows are locked)
-- the same rule as store.ts backfillStatus (the store golden runs it): source = 'profile' and pending → lazy. Uses the
-- partial index on pending. A library row a view asked for between the deploy and this run is pending too and goes
-- lazy here as well — harmless: its next view asks again.
update public.trending_items
   set copy_status = 'lazy'
 where copy_status = 'pending'
   and source = 'profile';

-- 2. the widened check, validated over the existing rows (reads and writes go on meanwhile)
alter table public.trending_items validate constraint trending_items_copy_status_check;

-- 3. PostgREST's schema cache (the new function)
notify pgrst, 'reload schema';

-- 4. the lazy rows' count (the walk's log line) — `concurrently` cannot run inside begin/commit;
-- run it as one statement (as phase-be). Safe to run twice.
create index concurrently if not exists trending_items_lazy_idx
  on public.trending_items (id)
  where copy_status = 'lazy' and deleted_at is null;
