-- Phase AK: API tokens for the Realstagram MCP server (2026-10-02, opus5-changes/2026-10-02-mcp/PLAN.md).
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — or applied by Fable through the
-- Management API on Daniel's word. Not applied by the agent.
--
-- A token = "rs_" + 32 base64url characters in the MCP URL (https://www.realstagram.ai/api/mcp/<token>). The
-- raw token is shown ONCE (the create answer) and never stored: token_hash = sha256(raw), hex; token_hint =
-- "rs_" + its first 4 and last 4 characters (the Agent page's masked URL; 144 of 192 bits stay secret). Each MCP
-- request hashes the path, loads the row, refuses a revoked one, checks profiles.is_active, then acts as user_id.
--   daily_usd_cap   null = no cap; the guard sums today's (UTC) spend of the rows this token made (params.via.token)
--   max_in_flight   null = no limit; the guard counts the account's pending/processing rows (last 24 h)
--   paused          true = every generate tool is refused (the Agent page's on/off switch)
--   revoked_at      set = dead from the next request on; the row stays (last_used_at, name for the record)
-- Reads: select-own RLS, every column but token_hash (column grant). Writes: the service-role routes only.
-- Idempotent: a second run changes nothing.

create table if not exists public.api_tokens (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 40),
  token_hash    text not null unique,
  token_hint    text not null default '',
  created_at    timestamptz not null default now(),
  last_used_at  timestamptz,
  revoked_at    timestamptz,
  daily_usd_cap numeric check (daily_usd_cap is null or daily_usd_cap >= 0),
  max_in_flight int check (max_in_flight is null or max_in_flight >= 0),
  paused        boolean not null default false
);
-- a re-run over a table made from an earlier draft of this file: the hint column too
alter table public.api_tokens add column if not exists token_hint text not null default '';

create index if not exists api_tokens_user_live_idx on public.api_tokens (user_id) where revoked_at is null;

alter table public.api_tokens enable row level security;
drop policy if exists "own api tokens read" on public.api_tokens;
create policy "own api tokens read" on public.api_tokens for select using (auth.uid() = user_id);

-- Same grant gotcha as the other raw-SQL tables: explicit grants. The browser role may read its own rows
-- WITHOUT token_hash (a column grant); only the service role writes.
revoke all on public.api_tokens from anon, authenticated;
grant select (id, user_id, name, token_hint, created_at, last_used_at, revoked_at, daily_usd_cap, max_in_flight, paused)
  on public.api_tokens to authenticated;
grant all on public.api_tokens to service_role;

comment on table public.api_tokens is 'MCP API tokens (phase-ak): sha256 of the raw token only; the raw token is shown once.';
comment on column public.api_tokens.token_hash is 'sha256(raw token) hex — the raw "rs_…" token is never stored.';
comment on column public.api_tokens.daily_usd_cap is 'USD per UTC day for rows this token made (params.via.token); null = no cap.';
comment on column public.api_tokens.max_in_flight is 'Max pending/processing rows of the account (last 24 h) before a generate is refused; null = no limit.';
comment on column public.api_tokens.token_hint is '"rs_" + the token''s first 4 and last 4 characters — the masked URL on the Agent page.';
comment on column public.api_tokens.paused is 'true = the MCP guard refuses every generate (the Agent page''s switch).';

-- Check:
--   select id, user_id, name, token_hint, created_at, last_used_at, revoked_at, daily_usd_cap, max_in_flight, paused
--   from public.api_tokens order by created_at;
