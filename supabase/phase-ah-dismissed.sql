-- Phase AH: "Clear failed" (2026-09-26, Daniel: failed videos disappear from the Studio gallery and a
-- character's recent videos once cleared; History keeps showing everything).
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — or applied by Fable through the
-- Management API on Daniel's word.
--
-- generations.dismissed_at: set by the user's own "Clear failed" action (POST /api/video/clear-failed,
-- service role, only the caller's rows with status = 'failed'). Readers that show "recent work" — the
-- Studio feed, a character's videos — skip dismissed rows; History, Costs, the batch monitor and the
-- reconcile sweep do NOT (history is history, money is money). Unlike archived_at (phase-ag, dev-only),
-- this one is user-facing. No RLS/grant change: writes go through the service-role route scoped by
-- user_id; the select-own policy covers the new column.
-- Idempotent: a second run changes nothing.

alter table public.generations add column if not exists dismissed_at timestamptz;

comment on column public.generations.dismissed_at is
  'User-facing "Clear failed" (2026-09-26): non-null = a failed row the user cleared from the Studio feed and character pages. Still shown in History and Costs.';

-- Check:
--   select count(*) from public.generations where dismissed_at is not null;
