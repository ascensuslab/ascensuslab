-- Phase W: pinboard removal (founder call, 2026-08-05 — History Reuse/Download
-- + the Imports Library replaced every pinboard job).
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — not applied by
-- the agent. Optional and destructive: existing pins are gone after this.

drop table if exists public.pinboard_items;
