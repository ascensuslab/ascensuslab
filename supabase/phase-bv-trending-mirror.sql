-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on "apply".
-- APPLIED on production (ufjvirqpzggpmxshkssd) 2026-10-31 ~15:28Z by Fable on Daniel's word ("im on manual now so u can work
-- again"; the auto-mode gate had refused the same call at 15:12Z), after the SY1 build (7270185, Action run 41213919175) went live
-- and the 2026-10-31 01:18Z Supabase backup was confirmed: the etag columns present, trending_account_types.id = text (65 rows
-- unchanged), trending_model_briefs with RLS on, the sync check carries 'mirror'; a second run changed nothing.
-- (PITR is OFF on the project: confirm a backup in the dashboard first.)
-- phase-bv · the trending MIRROR (SY1, 2026-10-31 — opus5-changes/2026-10-31-trending-mirror/BRIEF.md; docs/TRENDING.md "The
-- mirror (SY1)"; docs/changes/2026-10-31-trending-mirror.md).
--
-- What it is for: the agency's Trend Hub now answers GET /api/v1/sync — everything that exists, with an etag per object —
-- and asks us to be an exact, self-healing mirror ("id missing or etag different → refetch and overwrite; id on your side
-- but not in the list → delete on your side; a profile whose etag changed → refetch its library and replace it"). The
-- hourly Trigger.dev task trending-mirror (src/lib/trending/mirror.ts) does it; every deletion on our side is SOFT
-- (deleted_at / removed_at — rows and files stay). This file gives the store what that needs:
--
--   trending_items          + etag                     the agency's etag of the version we hold (null = none yet)
--   trending_profiles       + etag, agency_id ("instagram:handle"), added_at, added_by, auto_follow, state (active | error
--                             | banned | private), error, note ({ text, by, at }), library_etag (requested from the agency,
--                             not sent yet), library_dirty_at (the library waits for the mirror's refresh — ≤ 10 an hour,
--                             the oldest first; null = clean)
--   trending_account_types  + etag, removed_at (a soft removal — the AT1 spec's hard delete is retired);
--                             id uuid → TEXT: 152 of the agency's 217 types carry CRM ids (`crm:DE:ce794d1a-cad` — DE, IT,
--                             ES, NO, BR) that a uuid key refuses (why the table held 65 = the uuid ones). The existing
--                             uuids keep their text form; nothing references this key (trending_profiles.account_types is
--                             jsonb).
--   trending_model_briefs   NEW — the agency's model briefs (/api/v1/model-briefs: { id "FR:valentine", country, model,
--                             brief, notes, account_types, other_good_accounts, synced_at, etag }); the row as received in
--                             raw; deleted_at when no longer listed. No UI reads it yet (docs/TO_IMPLEMENT.md). RLS on,
--                             service role only — like trending_sync (the app's trending reads all go through the service
--                             role; the select policy the feed tables carry is added with the first reader).
--   trending_sync.kind      + 'mirror' (one row per run: items_* = the trends, cursor = every collection's counts and the
--                             guards' words).
--
-- ORDER: either way. The code deployed before this file tolerates its absence (store.ts sy1Write / sy1Read write and read
-- without the new columns, once per process, one log line; the account types keep to the uuid ids; the mirror task
-- records nothing and writes nothing — the sync log refuses kind 'mirror' — until it is applied). The first mirror run
-- after both: ≈ 299 trends refetched (no etag stored yet), ≈ 99 stale ones soft-deleted, 323 profiles take their first
-- etag (a first etag never dirties a library), 152 account types added, 8 model briefs.
--
-- ONE transaction. It ADDS columns and one table, widens one key's type and one check; nothing is dropped, no row is
-- deleted or rewritten (the key's type change rewrites trending_account_types' 65 rows in place, same values).
-- Idempotent: a second run changes nothing (if-not-exists everywhere; the key is converted only while it is a uuid; the
-- check is dropped and re-created with the same values).
begin;

-- ── the items ────────────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.trending_items add column if not exists etag text;

-- ── the profiles ─────────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.trending_profiles add column if not exists etag             text;
alter table public.trending_profiles add column if not exists agency_id        text;
alter table public.trending_profiles add column if not exists added_at         timestamptz;
alter table public.trending_profiles add column if not exists added_by         text;
alter table public.trending_profiles add column if not exists auto_follow      boolean;
alter table public.trending_profiles add column if not exists state            text;
alter table public.trending_profiles add column if not exists error            text;
alter table public.trending_profiles add column if not exists note             jsonb;
alter table public.trending_profiles add column if not exists library_etag     text;
alter table public.trending_profiles add column if not exists library_dirty_at timestamptz;

-- ── the account types ────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.trending_account_types add column if not exists etag       text;
alter table public.trending_account_types add column if not exists removed_at timestamptz;
do $$
begin
  if (select data_type from information_schema.columns
       where table_schema = 'public' and table_name = 'trending_account_types' and column_name = 'id') = 'uuid' then
    alter table public.trending_account_types alter column id type text using id::text;
  end if;
end $$;

-- ── the model briefs ─────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.trending_model_briefs (
  id            text primary key check (char_length(id) between 1 and 200),
  country       text,
  model         text,
  etag          text,
  raw           jsonb not null,
  synced_at     timestamptz,
  first_seen_at timestamptz not null default now(),
  seen_at       timestamptz not null default now(),
  deleted_at    timestamptz
);

alter table public.trending_model_briefs enable row level security;
-- no policy: nothing selectable but by the service role (as trending_sync)
revoke all on public.trending_model_briefs from anon, authenticated;
grant all on public.trending_model_briefs to service_role;

-- ── the sync log: one more kind ──────────────────────────────────────────────────────────────────────────────────────
-- phase-bf re-created the check as trending_sync_kind_check; drop whichever check guards `kind` by its definition, then
-- re-create it under that name with the widened list.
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
  add constraint trending_sync_kind_check check (kind in ('backfill', 'reconcile', 'webhook', 'account_types', 'copies', 'copy_cap', 'mirror'));

comment on column public.trending_items.etag is
  'phase-bv: the agency''s etag of the version stored (/api/v1/sync compares it; null = none yet). SY1.';
comment on column public.trending_profiles.library_dirty_at is
  'phase-bv: the library waits for the mirror''s refresh (a changed etag — library_etag once the agency sends it); null = clean. SY1.';
comment on column public.trending_account_types.removed_at is
  'phase-bv: no longer listed by the agency (soft; listed again → null). SY1.';
comment on table public.trending_model_briefs is
  'phase-bv: the agency''s model briefs (/api/v1/model-briefs), one row per id as received; deleted_at when no longer listed. Service role only. SY1.';

-- PostgREST's schema cache (the new columns and table reach the API)
notify pgrst, 'reload schema';

commit;

-- Check after running (read-only):
--   select column_name, data_type from information_schema.columns
--    where table_schema = 'public' and table_name in ('trending_items', 'trending_profiles', 'trending_account_types')
--      and column_name in ('etag', 'library_etag', 'library_dirty_at', 'removed_at', 'id') order by 1, 2;
--                                                     -- account_types.id = text; the etag columns present
--   select count(*) from public.trending_account_types;          -- 65 (unchanged — the mirror adds the CRM ones)
--   select relrowsecurity from pg_class where relname = 'trending_model_briefs';                    -- true
--   select pg_get_constraintdef(oid) from pg_constraint where conname = 'trending_sync_kind_check'; -- … 'mirror'
