-- Phase AZ — the agency feed STORED at Realstagram (2026-10-14, slice T1; opus5-changes/2026-10-14-trending-store/BRIEF.md §1;
-- docs/TRENDING.md "Stored (T1)").
-- Daniel, 2026-10-14: "we should automatically store them once they arrive". ONE shared copy per item — the feed is
-- agency-wide, never a copy per user — of everything: the trends, every followed profile's reels + posts + highlights,
-- and the profiles themselves. Originals are sacred: an item the agency deletes keeps its row and its files (deleted_at,
-- hidden), nothing here is ever dropped.
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — or applied by Fable through the Management API on
-- Daniel's word ("apply"). Not applied by an agent. PITR is OFF on the project: confirm a backup in the dashboard
-- first. ONE transaction. It only ADDS four tables (+ their indexes, RLS, grants); nothing existing is touched, nothing
-- is dropped or rewritten; a second run changes nothing (if-not-exists everywhere).
--
-- Who writes: the service role only — the webhook (/api/trending/webhook), the Trigger.dev tasks trending-copy and
-- trending-reconcile (src/trigger/), the backfill (npm run trending:backfill → the reconcile with { full: true }).
-- Who reads: every signed-in user may select the three feed tables (the feed is agency-wide, exactly as the live read is
-- today; no per-user data lives here); the app reads them through the service role anyway (src/lib/trending/stored.ts).
-- trending_sync is the walks' own log — service role only (Fable's call: nobody reads it from a browser; its error
-- text may quote the agency).
--
--   trending_items      one row per agency item id (verbatim): the item as the reader (shape.ts) read it + `raw` (the
--                       agency's row as received, so an unmapped field is never lost). agency_created_at /
--                       agency_updated_at = the item's own stamps (newer-or-equal wins on every write). media = the
--                       agency's media[] as read; files = OUR copies, one per media position:
--                       [{ n, key, url, poster_url, bytes, content_type, src }] (n = the key's index — a media change is
--                       copied under NEW indexes, the old keys stay; src = the agency URL that file was copied from).
--                       media_count = media's length (0 = the agency's `media: []` → copy_status 'skipped', never listed).
--                       copy_status pending → done | failed (copy_attempts ≤ 3, the words in copy_error) | skipped.
--                       deleted_at = an item.deleted, or a FULL walk that no longer saw it (row + files stay).
--                       profile_handle = the followed profile whose library holds it (kept once known: a profile reel
--                       re-posted on Telegram stays in its library — docs/TRENDING.md "The source rule").
--   trending_profiles   the followed profiles (pk handle + network) as /api/v1/profiles lists them + our avatar copy
--                       (avatar_key) + position (the agency's list order) + stored_reels / stored_posts (ours, counted by
--                       the reconcile — not displayed in T1). removed_at = no longer listed.
--   trending_highlights one row per highlight id: the story files (media) + our copies (files, keyed by scraped_at so a
--                       re-scrape never reuses an old file) + copy_status like the items. removed_at = gone from the
--                       profile's answer.
--   trending_sync       one row per walk (kind backfill | reconcile | webhook): the counts, the error, and `cursor` —
--                       where an unfinished backfill stopped, so a re-run resumes.

begin;

-- ── the items ──────────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.trending_items (
  id                 text primary key check (char_length(id) between 1 and 200),
  type               text not null check (type in ('reel', 'carousel')),
  network            text not null,
  country            text not null default '',
  -- 'telegram' (a team pick — the Trending tab) | 'profile' (a followed profile's own item — its library); kept free text
  -- on purpose: the agency may add a value, and the source rule reads `source <> 'profile'` (shape.inTrendingTab)
  source             text not null,
  status             text not null default 'todo' check (status in ('todo', 'done')),
  profile_handle     text,
  author_handle      text not null default '',
  original_url       text not null default '',
  caption            text,
  notes              jsonb not null default '[]'::jsonb,
  tags               text[] not null default '{}',
  models             text[] not null default '{}',
  models_done        text[] not null default '{}',
  -- null = the answer did not carry it (only /profiles/{h}/reels does)
  profile_models     text[],
  added_by           text not null default '',
  unavailable_reason text,
  agency_created_at  timestamptz not null,
  agency_updated_at  timestamptz not null,
  media              jsonb not null default '[]'::jsonb,
  media_count        int not null default 0,
  files              jsonb,
  copy_status        text not null default 'pending' check (copy_status in ('pending', 'done', 'failed', 'skipped')),
  copy_attempts      int not null default 0,
  copy_error         text,
  copied_at          timestamptz,
  deleted_at         timestamptz,
  first_seen_at      timestamptz not null default now(),
  seen_at            timestamptz not null default now(),
  raw                jsonb not null default '{}'::jsonb
);
-- the Trending tab (source <> 'profile') and the source rule, newest first
create index if not exists trending_items_source_idx on public.trending_items (source, agency_created_at desc) where deleted_at is null;
-- a profile's two libraries, newest first
create index if not exists trending_items_library_idx on public.trending_items (profile_handle, network, type, agency_created_at desc) where deleted_at is null;
-- the copies still to make
create index if not exists trending_items_copy_idx on public.trending_items (copy_status) where copy_status in ('pending', 'failed');
-- the incremental walk's `since` (the newest stamp stored)
create index if not exists trending_items_updated_idx on public.trending_items (agency_updated_at desc);

-- ── the profiles ───────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.trending_profiles (
  handle            text not null,
  network           text not null,
  name              text not null default '',
  avatar_url        text,
  avatar_key        text,
  country           text not null default '',
  reel_count        int not null default 0,
  post_count        int not null default 0,
  last_check_at     timestamptz,
  status            text not null default 'ready',
  -- null = the answer did not carry it
  models            text[],
  models_updated_at timestamptz,
  agency_updated_at timestamptz,
  position          int not null default 0,
  stored_reels      int not null default 0,
  stored_posts      int not null default 0,
  raw               jsonb not null default '{}'::jsonb,
  first_seen_at     timestamptz not null default now(),
  seen_at           timestamptz not null default now(),
  removed_at        timestamptz,
  primary key (handle, network)
);

-- ── the highlights ─────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.trending_highlights (
  id            text primary key check (char_length(id) between 1 and 200),
  handle        text not null,
  network       text not null default 'instagram',
  title         text not null default '',
  cover_url     text,
  cover_key     text,
  original_url  text not null default '',
  scraped_at    timestamptz,
  scraped_by    text not null default '',
  media         jsonb not null default '[]'::jsonb,
  position      int not null default 0,
  files         jsonb,
  copy_status   text not null default 'pending' check (copy_status in ('pending', 'done', 'failed', 'skipped')),
  copy_attempts int not null default 0,
  copy_error    text,
  copied_at     timestamptz,
  first_seen_at timestamptz not null default now(),
  seen_at       timestamptz not null default now(),
  removed_at    timestamptz
);
create index if not exists trending_highlights_profile_idx on public.trending_highlights (handle, network);
create index if not exists trending_highlights_copy_idx on public.trending_highlights (copy_status) where copy_status in ('pending', 'failed');

-- ── the walks ──────────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.trending_sync (
  id            uuid primary key default gen_random_uuid(),
  kind          text not null check (kind in ('backfill', 'reconcile', 'webhook')),
  started_at    timestamptz not null default now(),
  finished_at   timestamptz,
  items_seen    int not null default 0,
  items_new     int not null default 0,
  items_changed int not null default 0,
  copies_queued int not null default 0,
  error         text,
  cursor        jsonb
);
create index if not exists trending_sync_started_idx on public.trending_sync (kind, started_at desc);

-- ── RLS + grants ───────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.trending_items      enable row level security;
alter table public.trending_profiles   enable row level security;
alter table public.trending_highlights enable row level security;
alter table public.trending_sync       enable row level security;

drop policy if exists "trending items read" on public.trending_items;
create policy "trending items read" on public.trending_items for select to authenticated using (true);
drop policy if exists "trending profiles read" on public.trending_profiles;
create policy "trending profiles read" on public.trending_profiles for select to authenticated using (true);
drop policy if exists "trending highlights read" on public.trending_highlights;
create policy "trending highlights read" on public.trending_highlights for select to authenticated using (true);
-- trending_sync: no policy (RLS on, nothing selectable but by the service role)

revoke all on public.trending_items, public.trending_profiles, public.trending_highlights, public.trending_sync from anon, authenticated;
grant select on public.trending_items, public.trending_profiles, public.trending_highlights to authenticated;
grant all    on public.trending_items, public.trending_profiles, public.trending_highlights, public.trending_sync to service_role;

comment on table public.trending_items is
  'phase-az: the agency feed''s items, one shared row per agency id (trends + every followed profile''s reels and posts) + our R2 copies (files). Service-role writes.';
comment on table public.trending_profiles is
  'phase-az: the profiles the agency follows (/api/v1/profiles) + our avatar copy. Service-role writes.';
comment on table public.trending_highlights is
  'phase-az: the followed profiles'' Instagram highlights + our R2 copies (files). Service-role writes.';
comment on table public.trending_sync is
  'phase-az: one row per walk of the agency feed (backfill / reconcile): counts, error, the resume cursor. Service role only.';

commit;
