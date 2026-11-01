-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on "apply".
-- APPLIED on production (ufjvirqpzggpmxshkssd) 2026-11-01 ~15:09Z by Fable under Daniel's "go" for TH2 (the standing word covers
-- an approved slice's migration after a backup check — the 2026-11-01 01:18Z daily backup confirmed first): the table present with its
-- ten columns, RLS on, 0 policies, grants service_role (+ postgres) only; a second run changed nothing (idempotent).
-- (PITR is OFF on the project: confirm a backup in the dashboard first.)
-- phase-bw · the Trend Hub connections (TH2, 2026-11-01 — opus5-changes/2026-11-01-trend-hub-two-way/BRIEF.md; docs/TRENDING.md
-- "Trend Hub both ways (TH2)"; docs/changes/2026-11-01-trend-hub-two-way-th2.md; the agency's contract
-- docs/changes/2026-11-01-trend-hub-two-way.md §1).
--
-- What it is for: each person connects their agency CRM account once (OAuth 2.1 + PKCE, the public client `ascensuslab`,
-- scope `trends`) so an edit made in the app reaches Trend Hub AS THAT PERSON. The CRM's tokens live here, server-side,
-- one row per user, each ENCRYPTED with the key secret (ATLAS_KEY_SECRET — src/lib/secretBox.ts, the provider keys'
-- cipher: `v1:base64(iv | tag | ciphertext)`); never in the browser.
--
--   agency_connections   NEW — user_id (pk, → auth.users, cascade) · access_ciphertext · refresh_ciphertext · expires_at
--                        (the access token's) · scope ('trends') · connected_at · updated_at · last_used_at · last_error
--                        (the CRM's refusal, ≤ 300 characters, never a token) · revoked_at (the CRM refused the connection:
--                        connect again). Connecting again REPLACES the row. RLS ON with ZERO policies: only the service
--                        role reads or writes it (like provider_keys).
--                        `updated_at` doubles as the refresh LEASE (src/lib/trending/hubConnections.ts): set ~20 s ahead
--                        while one server instance refreshes the pair, so another never sends the same (rotating) refresh
--                        token — the CRM revokes a connection whose old refresh token is reused.
--
-- ORDER: before the TH2 deploy (Fable). The code tolerates its absence anyway: the Costs box reads "Not connected" with the
-- words of this file's name, the lightbox's Done / Retire take today's path (the app key), a sign-in ends ?hub=failed.
--
-- ONE transaction. It ADDS one table; nothing else changes. Idempotent: a second run changes nothing (if-not-exists; the
-- grants re-stated).
begin;

create table if not exists public.agency_connections (
  user_id            uuid primary key references auth.users (id) on delete cascade,
  access_ciphertext  text not null,
  refresh_ciphertext text not null,
  expires_at         timestamptz not null,
  scope              text not null default 'trends',
  connected_at       timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  last_used_at       timestamptz,
  last_error         text,
  revoked_at         timestamptz
);

alter table public.agency_connections enable row level security;
-- no policy: nothing selectable or writable but by the service role (as provider_keys)
revoke all on public.agency_connections from anon, authenticated;
grant all on public.agency_connections to service_role;

comment on table public.agency_connections is
  'phase-bw: one Trend Hub (agency CRM) connection per user — the OAuth tokens encrypted with the key secret, never readable by a browser; updated_at doubles as the refresh lease. Service role only. TH2.';

-- PostgREST's schema cache (the new table reaches the API)
notify pgrst, 'reload schema';

commit;

-- Check after running (read-only):
--   select column_name, data_type, is_nullable, column_default from information_schema.columns
--    where table_schema = 'public' and table_name = 'agency_connections' order by ordinal_position;
--   select relrowsecurity from pg_class where oid = 'public.agency_connections'::regclass;          -- true
--   select count(*) from pg_policies where schemaname = 'public' and tablename = 'agency_connections'; -- 0
--   select grantee, string_agg(privilege_type, ',' order by privilege_type) from information_schema.role_table_grants
--    where table_schema = 'public' and table_name = 'agency_connections' group by grantee;           -- service_role only (+ postgres)
