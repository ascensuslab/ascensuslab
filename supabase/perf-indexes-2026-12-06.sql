-- FOR DANIEL TO REVIEW AND RUN — header added 2026-12-07 (OP7) to a file that reached main without it.
-- APPLIED (found applied): all ten indexes present and valid on production (pg_index.indisvalid, re-checked 2026-12-07 ≈ 15:50Z by
-- the thread "Speed up Saved and the Library", OP7); who ran it and when is not recorded. Nothing to run.
-- Performance indexes (2026-12-06 audit) — zero-downtime CONCURRENTLY, idempotent.
-- Run each statement (or select all and run without a transaction block in Supabase SQL Editor).
--
-- STATUS, recorded 2026-12-07 (slice OP1): this file reached main on 2026-12-06 without the "FOR DANIEL TO REVIEW AND
-- RUN" header and without an APPLIED line. A read-only look at pg_index on the production project (ufjvirqpzggpmxshkssd,
-- 2026-12-07 12:31Z) found ALL TEN indexes present and valid: it WAS applied — by whom and when is not recorded.
-- NOTHING TO RUN. Their use since (pg_stat_user_indexes scans): workflow_steps_run_created 12 592 ·
-- workflow_presets_user_slug 5 432 · workflow_runs_old_engine_live 1 702 · workflow_runs_user_open 663 ·
-- character_assets_user_sort 173 · saved_items_user_created 135 · generations_image_urls_gin 60 ·
-- workflow_runs_studio_top 50 · saved_items_user_folder_created 2 · workflow_runs_studio_session 0.
-- The rule stands (CLAUDE.md "Migrations"): a file with the review header, applied on Daniel's "apply" after a backup
-- check, and the applying commit adds the APPLIED line.

-- 1. character_assets: eliminates full-table sequential scan on every GET /api/characters
CREATE INDEX CONCURRENTLY IF NOT EXISTS character_assets_user_sort_idx
  ON public.character_assets (user_id, sort, created_at);

-- 2. workflow_runs: open/in-flight runs poll (GET /api/workflows/runs?open=1 & ?status=running,queued)
CREATE INDEX CONCURRENTLY IF NOT EXISTS workflow_runs_user_open_idx
  ON public.workflow_runs (user_id, created_at DESC)
  WHERE status IN ('queued', 'running', 'paused');

-- 3. workflow_runs: Studio session strip (useStudioRuns)
CREATE INDEX CONCURRENTLY IF NOT EXISTS workflow_runs_studio_session_idx
  ON public.workflow_runs (user_id, ((params -> 'studio') ->> 'session'), created_at DESC)
  WHERE parent_run_id IS NULL AND (params ->> 'source') = 'studio';

-- 4. workflow_runs: Studio top-level runs (Templates page & all-sessions view)
CREATE INDEX CONCURRENTLY IF NOT EXISTS workflow_runs_studio_top_idx
  ON public.workflow_runs (user_id, created_at DESC)
  WHERE parent_run_id IS NULL AND (params ->> 'source') = 'studio' AND (params -> 'studio') IS NOT NULL;

-- 5. workflow_runs: old-engine tickRuns check
CREATE INDEX CONCURRENTLY IF NOT EXISTS workflow_runs_old_engine_live_idx
  ON public.workflow_runs (created_at ASC)
  WHERE status IN ('queued', 'running') AND (params ->> 'recipe') IS NULL;

-- 6. workflow_steps: ordered step reads per run (eliminates sort on every getSteps / batch read)
CREATE INDEX CONCURRENTLY IF NOT EXISTS workflow_steps_run_created_idx
  ON public.workflow_steps (run_id, created_at ASC);

-- 7. workflow_presets: accelerates /api/studio/live, /api/studio/sessions, /api/studio/templates
CREATE INDEX CONCURRENTLY IF NOT EXISTS workflow_presets_user_slug_idx
  ON public.workflow_presets (user_id, workflow_slug, updated_at DESC);

-- 8. generations: GIN index on image_urls for Saved file-tag lookups (useSavedFiles / saved/store.ts ov filter)
CREATE INDEX CONCURRENTLY IF NOT EXISTS generations_image_urls_gin
  ON public.generations USING gin (image_urls)
  WHERE archived_at IS NULL;

-- 9. saved_items: default created_at DESC ordering (all folders + per folder)
CREATE INDEX CONCURRENTLY IF NOT EXISTS saved_items_user_created_idx
  ON public.saved_items (user_id, created_at DESC, id);

CREATE INDEX CONCURRENTLY IF NOT EXISTS saved_items_user_folder_created_idx
  ON public.saved_items (user_id, folder_id, created_at DESC, id);
