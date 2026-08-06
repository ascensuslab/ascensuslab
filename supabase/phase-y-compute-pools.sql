-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor.
--
-- Phase Y — compute pools: which RunPod ACCOUNT pays for a user's generations.
--
-- A "pool" is one RunPod account, named by env-var suffix. Pool `agency` reads
-- RUNPOD_API_KEY_AGENCY / RUNPOD_RAW_ENDPOINT_AGENCY / RUNPOD_SKY_ENDPOINT_AGENCY;
-- NULL here means the unsuffixed vars, i.e. the owner's own account — which is
-- what every existing user gets, so this migration changes nothing on its own.
--
-- No secrets live in this column: it holds only the pool NAME. The keys stay in
-- Vercel/.env.local. (profiles rides the realtime publication, so this value
-- reaches the browser — a label is fine there, credentials would not be.)
--
-- The CHECK mirrors envSuffix() in src/lib/runpod.ts, which uppercases the name
-- and maps '-' to '_'. Hyphens are forbidden so `agency-1` and `agency_1` can't
-- collide on the same RUNPOD_API_KEY_AGENCY_1 variable.
--
-- No RLS or grant change is needed: the existing table-level grants cover new
-- columns, and profiles has a select-own policy but NO update policy — users can
-- read their pool and can never change it. Do not add one: writing this column
-- is choosing who pays.

alter table public.profiles
  add column if not exists compute_pool text
  check (compute_pool is null or compute_pool ~ '^[a-z][a-z0-9_]*$');

comment on column public.profiles.compute_pool is
  'RunPod compute pool = env-var suffix, lowercase (e.g. agency). NULL = owner default account.';

-- Assignment is a plain data update, e.g.:
--   update public.profiles set compute_pool = 'agency' where id = '<user-uuid>';
--   update public.profiles set compute_pool = null     where id = '<user-uuid>';
