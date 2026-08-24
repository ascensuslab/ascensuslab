-- Phase T2: templates carry the face-detailer block.
-- ⚠️ SUPERSEDED 2026-08-22 — the face detailer was removed from the product.
-- Already applied historically; the column stays in the DB, unused. Nothing
-- to run. Kept as the record of where `templates.detailer` came from.
-- Captured from the studio i2i "Face detailer" section on template save;
-- consumed by bulk generation and the video-tab candidate generator.
-- NULL means "no face pass" (deliberately nullable so off is unambiguous).
alter table public.templates
  add column if not exists detailer jsonb;
