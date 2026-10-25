-- Phase BN — SCALE INDEXES (2026-10-24, scaling audit P5 — opus5-changes/2026-10-24-scaling/SUMMARY.md, d-data/NOTES.md §2a).
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — or applied by Fable through the Management API on
-- Daniel's word ("apply"; given 2026-10-24: "gogogogog do"). Not applied by an agent. Additive and idempotent (if not
-- exists). `create index concurrently` cannot run inside begin / commit: run EACH statement on its own (as phase-be /
-- phase-bf did). Nothing is dropped here; the unused phase-ao index goes in a later phase once the new one is seen in use.
-- Measured before (pg_stat_statements, 2026-10-24): the run → rows lookup 205 ms × 323, "Made with" 520 ms × 131,
-- the library page 78 ms × 1,972 — on 2.3k generations rows; generations_workflow_run_idx had idx_scan = 0 (its
-- predicate `params ? 'workflow'` is never implied by `params->'workflow'->>'runId' = …`).

-- 1 · a workflow run → its generations rows (runner.ts, tick.ts, useHistoryRuns.ts, useRunData.ts, search/server.ts)
create index concurrently if not exists generations_wf_run_id_idx
  on public.generations ((params -> 'workflow' ->> 'runId'))
  where (params -> 'workflow' ->> 'runId') is not null;

-- 2a · "Made with" / the per-character counts: params->'characterIds' @> '["<id>"]'
create index concurrently if not exists generations_character_ids_gin
  on public.generations using gin ((params -> 'characterIds') jsonb_path_ops)
  where (params -> 'characterIds') is not null;

-- 2b · params->'run'->>'characterId' = '<id>' (with generations_character_idx, the three-way OR becomes a BitmapOr)
create index concurrently if not exists generations_run_character_idx
  on public.generations ((params -> 'run' ->> 'characterId'))
  where (params -> 'run' ->> 'characterId') is not null;

-- 3 · History's bar rows: neither a batch's nor a workflow's, newest first
create index concurrently if not exists generations_bar_rows_idx
  on public.generations (user_id, created_at desc)
  where archived_at is null and batch_id is null and (params -> 'workflow') is null;

-- 4 · the in-flight rows (reconcile, the cron reconcile, the tick, swap status): only pending / processing rows
create index concurrently if not exists generations_inflight_idx
  on public.generations (user_id, created_at)
  where status in ('pending', 'processing');

-- 5 · a followed profile's library page + its count, in the page's keyset order
create index concurrently if not exists trending_items_library_live_idx
  on public.trending_items (profile_handle, network, type, agency_created_at desc, id)
  where deleted_at is null and media_count > 0;

-- 6 · top-level runs, newest first (History, the strip's "N running", listRuns)
create index concurrently if not exists workflow_runs_user_top_idx
  on public.workflow_runs (user_id, created_at desc)
  where parent_run_id is null;

-- 7 · a carousel's slides by its id (bulkCarouselServer.ts, the MCP's carousel and export tools)
create index concurrently if not exists generations_carousel_id_idx
  on public.generations ((params -> 'carousel' ->> 'id'))
  where (params -> 'carousel' ->> 'id') is not null;

-- Check: select indexrelname, idx_scan from pg_stat_user_indexes where indexrelname in ('generations_wf_run_id_idx',
--   'generations_character_ids_gin', 'generations_run_character_idx', 'generations_bar_rows_idx', 'generations_inflight_idx',
--   'trending_items_library_live_idx', 'workflow_runs_user_top_idx', 'generations_carousel_id_idx');
