-- Phase BD — the agency's ACCOUNT TYPES stored at Realstagram (2026-10-16, slice AT1;
-- opus5-changes/2026-10-16-account-types/BRIEF.md §1; the agency's spec docs/agency/ACCOUNT_TYPES_SPEC_2026-10-16.md;
-- docs/TRENDING.md "Account types (AT1)").
-- An account type is the agency's category of followed accounts used as inspiration ("viral seedance reels", "Biker
-- girl" …): a list of accounts + the models that use it. GET /api/v1/account-types answers the whole list (≈ 20); the
-- spec: poll it every 10 minutes, upsert by id, DELETE the ids a full answer no longer carries. That delete is the
-- agency's own rule — these rows are a category list, not media; no file is attached to them (originals stay sacred:
-- the accounts' reels and posts live in trending_items, untouched here).
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — or applied by Fable through the Management API on
-- Daniel's word ("apply"). Not applied by an agent. PITR is OFF on the project: confirm a backup in the dashboard
-- first. ONE transaction. It ADDS one table (+ index, RLS, grants), ADDS one nullable column to trending_profiles, and
-- WIDENS trending_sync's kind check by one value ('account_types'); nothing is dropped or rewritten, no row changes;
-- a second run changes nothing (if-not-exists everywhere; the check is dropped and re-created with the same values).
--
--   trending_account_types  one row per agency account type, pk = the agency's id (stable across a rename — the spec).
--                           position = display order within a country (ascending). models = the agency's model names
--                           (the same strings as trending_items.models; D14 maps them to our characters). profiles =
--                           the account list AS RECEIVED: [{ handle, network, status (ready | downloading |
--                           not_followed), in_notion, added_at, name, avatar_url, reel_count, post_count }]. links =
--                           links_not_imported (informational, plain URLs). agency_created_at / agency_updated_at = the
--                           type's own stamps. seen_at = when a sync last saw it (the "refresh when opened" rule reads
--                           the newest seen_at). raw = the agency's row as received, so an unmapped field is never lost.
--   trending_profiles.account_types  [{ id, name }] as /api/v1/profiles now sends; null = the answer did not carry it.
--   trending_sync.kind      + 'account_types' (one row per account-types sync: items_seen = types in the answer,
--                           items_new / items_changed, copies_queued = 0, cursor = { deleted, synced_at }).
--
-- Who writes: the service role only (src/lib/trending/accountTypes.ts — the Trigger schedule trending-account-types and
-- GET /api/trending/account-types' refresh; the daily reconcile for trending_profiles.account_types).
-- Who reads: every signed-in user may select it (agency-wide like the other feed tables, no per-user data).

begin;

-- ── the account types ──────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.trending_account_types (
  id                uuid primary key,
  name              text not null default '',
  country           text not null default '',
  position          int not null default 0,
  models            text[] not null default '{}',
  notion_url        text,
  profiles          jsonb not null default '[]'::jsonb,
  links             jsonb not null default '[]'::jsonb,
  agency_created_at timestamptz,
  agency_updated_at timestamptz,
  first_seen_at     timestamptz not null default now(),
  seen_at           timestamptz not null default now(),
  raw               jsonb not null default '{}'::jsonb
);
-- the list: by country, then the agency's order
create index if not exists trending_account_types_order_idx on public.trending_account_types (country, position);

-- ── the profiles' account types ────────────────────────────────────────────────────────────────────────────────────
alter table public.trending_profiles add column if not exists account_types jsonb;

-- ── the sync log: one more kind ────────────────────────────────────────────────────────────────────────────────────
-- phase-az declared the check inline (Postgres names it trending_sync_kind_check); drop whichever check guards `kind`
-- by its definition, then re-create it under that name with the widened list.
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
  add constraint trending_sync_kind_check check (kind in ('backfill', 'reconcile', 'webhook', 'account_types'));

-- ── RLS + grants ───────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.trending_account_types enable row level security;

drop policy if exists "trending account types read" on public.trending_account_types;
create policy "trending account types read" on public.trending_account_types for select to authenticated using (true);

revoke all on public.trending_account_types from anon, authenticated;
grant select on public.trending_account_types to authenticated;
grant all    on public.trending_account_types to service_role;

comment on table public.trending_account_types is
  'phase-bd: the agency''s account types (/api/v1/account-types), one row per agency id; a full answer replaces the set (absent ids deleted — the agency''s rule). Service-role writes.';
comment on column public.trending_profiles.account_types is
  'phase-bd: [{id, name}] as /api/v1/profiles sends; null = the answer did not carry it.';

commit;
