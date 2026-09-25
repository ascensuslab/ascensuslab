-- Phase AE: dev mode — images off in production (2026-09-25c).
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — not applied by the agent.
--
-- The Krea image features (Studio Image: t2i / i2i / faceswap, templates, Bulk images + video
-- frames, Carousels) are switched OFF for everyone — hidden in the UI and refused by the server —
-- except for an account with dev mode ON. Only allowlisted accounts may turn it on; the allowlist
-- is server-only (DEV_MODE_ACCOUNTS env, comma-separated emails; built-in default
-- admin@clients.realstagram.ai + daniel@clients.realstagram.ai — src/lib/devModeServer.ts).
-- This column is the per-account switch; `on` is always false for a non-allowlisted account,
-- whatever the column says.
--
-- Default false: after this runs, images are off for everyone until an allowlisted account flips
-- it from the account menu. Until it runs, the image routes answer 500
-- "run supabase/phase-ae-dev-mode.sql" (loud, not a silent off) and the rest of the app is
-- unaffected (useCredits / middleware / compute-pool selects never name this column).
--
-- No RLS or grant change: the existing table-level grants cover new columns, and profiles has a
-- select-own policy but NO update policy. Do not add one — profiles policies are row-wide and
-- would expose credits / compute_pool to user writes. The column is written only by the
-- service-role route POST /api/account/dev-mode, which checks the allowlist first.
-- Idempotent: a second run changes nothing.

alter table public.profiles
  add column if not exists dev_mode boolean not null default false;

comment on column public.profiles.dev_mode is
  'Dev mode: image features (Krea, templates, carousels) enabled for this account. Honoured only for allowlisted emails (DEV_MODE_ACCOUNTS). Written by the service role only.';

-- Check:
--   select id, dev_mode from public.profiles where dev_mode;
