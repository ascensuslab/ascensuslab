-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on "apply"
-- APPLIED 2026-12-16 03:42Z on the Pro project ufjvirqpzggpmxshkssd, on Bartolic's "Apply it" (his card tap 03:42:36Z), after
-- the daily backup of 2026-12-16 01:22Z (COMPLETED; PITR is OFF). Checks after: 0 rows; the pkey, token_hash's key and
-- account_invites_open_key; RLS on, 0 policies; anon has no select, service_role inserts; account_members.removed_by there.
-- team-2026-12 · 01 · invites to a team (SR2, 2026-12-15 — Bartolic, approving the Settings › Team mock-up: "managing the
-- members, adding new, sending invites and so on — that part needs to be good and sound logic"; docs/TEAM.md "Invites (SR2,
-- 2026-12-15)"; docs/changes/2026-12-15-settings-team-sr2.md). An owner invites by email + name + role (+ a manager's daily
-- cap); the person shows under "Waiting to join" until they open the emailed link and sign in. The email carries a JOIN LINK,
-- never a password: the link works once, for 7 days; Resend makes a new link (the old one stops), Cancel kills it.
-- A subfolder of supabase/ on purpose: a copy's replay of supabase/*.sql never touches a team.
--
-- What it does, in one transaction:
--   1. public.account_invites — one row per invite. The token itself is NEVER stored: token_hash = the sha256 (hex) of the
--      link's token (32 random bytes, base64url — src/lib/inviteStore.ts); a resend / a copied link replaces the hash, so the
--      old link stops. One OPEN invite per (team, email): a partial unique index over the rows neither accepted nor
--      cancelled (an expired one still counts — the owner resends it). RLS on, NO policy, anon / authenticated revoked: the
--      service role alone reads and writes (the app's routes; the join page reads it by the token's hash).
--   2. account_members.removed_by — who removed a seat (Settings › Team › Removed: "removed 12 Nov by Daniel"); a stamp, no
--      foreign key, null for the seats removed before this file.
-- The app tolerates this file not applied: GET /api/account/invites answers { invites: [], notSetUp: true }, an invite is
-- refused 503 "Invites are not set up yet.", the Team section shows that line in place of "Waiting to join"; a removal is
-- written without removed_by.
-- Idempotent: if not exists everywhere; a second run changes nothing.
-- To take it back: drop table public.account_invites; alter table public.account_members drop column removed_by; (no
-- other table points at either).

begin;

-- ── 1 · account_invites ─────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.account_invites (
  id             uuid primary key default gen_random_uuid(),
  account_id     uuid not null references auth.users (id) on delete cascade,
  email          text not null check (email = lower(btrim(email)) and length(email) between 3 and 254),
  display_name   text not null check (length(btrim(display_name)) between 1 and 40),
  role           text not null check (role in ('owner', 'manager')),
  daily_cap_usd  numeric(10,2) check (daily_cap_usd is null or (daily_cap_usd >= 0 and daily_cap_usd <= 1000)),
  token_hash     text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  invited_by     uuid,
  created_at     timestamptz not null default now(),
  last_sent_at   timestamptz not null default now(),
  send_count     integer not null default 1 check (send_count >= 0),
  expires_at     timestamptz not null,
  accepted_at    timestamptz,
  accepted_by    uuid,
  cancelled_at   timestamptz,
  cancelled_by   uuid,
  check (accepted_at is null or cancelled_at is null)
);

-- one open invite per (team, email) — "already invited" offers Resend instead
create unique index if not exists account_invites_open_key
  on public.account_invites (account_id, email)
  where accepted_at is null and cancelled_at is null;

alter table public.account_invites enable row level security;
revoke all on public.account_invites from anon, authenticated;

comment on table public.account_invites is
  'SR2 (2026-12-15): an invite to a team (account_id = the team account). The emailed join link carries a token; only its sha256 (token_hash) is stored. Open = accepted_at and cancelled_at null and expires_at in the future; one open invite per (account_id, email). Service role only (RLS on, no policy). docs/TEAM.md "Invites (SR2)".';
comment on column public.account_invites.email is 'SR2: the invited address, trimmed and lower-cased.';
comment on column public.account_invites.display_name is 'SR2: the name the owner gave; the seat''s display_name when they join.';
comment on column public.account_invites.role is 'SR2: the seat''s role when they join: owner | manager.';
comment on column public.account_invites.daily_cap_usd is 'SR2: a manager''s daily cap (USD) when they join; null for an owner (never capped).';
comment on column public.account_invites.token_hash is 'SR2: sha256 (hex) of the join link''s token — the token itself is never stored. A resend or a copied link replaces it (the old link stops).';
comment on column public.account_invites.invited_by is 'SR2: the owner who invited (a stamp, no foreign key); the seat''s added_by when they join.';
comment on column public.account_invites.last_sent_at is 'SR2: when the invite was last emailed.';
comment on column public.account_invites.send_count is 'SR2: how many times the invite was emailed.';
comment on column public.account_invites.expires_at is 'SR2: the link works until then (7 days from the last link made).';
comment on column public.account_invites.accepted_at is 'SR2: when the person joined through the link (the link then works no more).';
comment on column public.account_invites.accepted_by is 'SR2: the login that joined (new or existing).';
comment on column public.account_invites.cancelled_at is 'SR2: when an owner cancelled the invite (the link then works no more).';
comment on column public.account_invites.cancelled_by is 'SR2: the owner who cancelled it.';

-- ── 2 · account_members.removed_by ────────────────────────────────────────────────────────────────────────────────
alter table public.account_members add column if not exists removed_by uuid;
comment on column public.account_members.removed_by is 'SR2 (2026-12-15): who removed the seat (a stamp, no foreign key); null before SR2.';

commit;

-- Check:
--   select count(*) from public.account_invites;                                                     -- 0
--   select indexname from pg_indexes where tablename = 'account_invites';                           -- the pkey, token_hash's key, account_invites_open_key
--   select relrowsecurity from pg_class where relname = 'account_invites';                          -- t
--   select count(*) from pg_policies where tablename = 'account_invites';                            -- 0
--   select column_name from information_schema.columns where table_name = 'account_members' and column_name = 'removed_by';  -- removed_by
