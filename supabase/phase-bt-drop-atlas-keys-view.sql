-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on "apply".
-- APPLIED on production (ufjvirqpzggpmxshkssd) 2026-10-30 ~23:26Z by Fable under the standing word, after the HK1 build (9c40f3d,
-- Action run 41143362678) went live and a same-day Supabase backup was confirmed: the view is gone, provider_keys' counts unchanged;
-- a second run changed nothing.
-- (PITR is OFF on the project: confirm a backup in the dashboard first.)
-- phase-bt · drop the transitional view public.atlas_keys (PK1 F, 2026-10-30 — docs/PROVIDER_KEYS.md; slice HK1,
-- docs/changes/2026-10-30-housekeeping.md).
--
-- What the view was (phase-bs §4): the Atlas rows of provider_keys under the old table name — security_invoker,
-- auto-updatable (one table, plain columns, `with cascaded check option`), service role only (revoked from public, anon,
-- authenticated). It existed only so the build deployed BEFORE PK1 (which reads and writes `atlas_keys` by name) kept
-- working between phase-bs and the PK1 deploy of the app AND the Trigger.dev worker. Both have run PK1 in production
-- since 2026-10-30 20:24Z and read provider_keys only; nothing in src/, src/trigger/ or scripts/ names atlas_keys.
--
-- ORDER: run this AFTER the build without the alias routes /api/account/atlas-key + /api/account/atlas-balance is live
-- (Fable applies it). Dropping the view removes no row: the keys live in public.provider_keys, untouched here.
--
-- Idempotent: a second run finds no view and changes nothing. On a project where atlas_keys is still the TABLE
-- (phase-bs not run), Postgres refuses ("atlas_keys" is not a view) and nothing changes — run phase-bs first.
begin;

drop view if exists public.atlas_keys;

-- PostgREST's schema cache (the view leaves the API)
notify pgrst, 'reload schema';

commit;

-- Check after running (read-only):
--   select relname, relkind from pg_class where relname in ('provider_keys', 'atlas_keys');   -- provider_keys · r only
--   select provider, count(*) from public.provider_keys group by 1;                            -- the same counts as before
