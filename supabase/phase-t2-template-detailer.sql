-- Phase T2: templates carry the face-detailer block — FOR DANIEL TO RUN.
-- Captured from the studio i2i "Face detailer" section on template save;
-- consumed by bulk generation and the video-tab candidate generator.
-- NULL means "no face pass" (deliberately nullable so off is unambiguous).
alter table public.templates
  add column if not exists detailer jsonb;
