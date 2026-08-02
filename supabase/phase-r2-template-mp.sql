-- Phase R2: templates carry a resolution (megapixels) — FOR DANIEL TO RUN.
-- Captured from the studio MP slider on save; the video tab generates frame
-- candidates at this MP (at the frame's own aspect). /bulk keeps its own
-- resolution picker and ignores this.
alter table public.templates
  add column if not exists mp numeric not null default 2.2;
