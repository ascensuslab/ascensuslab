-- Phase Z6: bulk video pairs (SKY driving-video batches on /bulk).
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor.
--
-- bulk_items.pair_url — the pair's second element: the character REFERENCE IMAGE.
-- source_url stays the DRIVING VIDEO (monitor rows group by source_url).
-- Per-pair output settings live ON THE ITEM (MotionBoard bundles carry their own
-- res/fps): the EXISTING width/height columns hold the OUTPUT PRESET dims for
-- video items (image items keep using them for source dims — the batch's
-- params->>'kind' = 'video' disambiguates); fps + max_seconds are new columns.
-- WAN LoRA stays batch-global in bulk_batches.params. No repeats for video —
-- one item per pair, ever.
alter table public.bulk_items add column if not exists pair_url text;
alter table public.bulk_items add column if not exists fps int;
alter table public.bulk_items add column if not exists max_seconds int;
