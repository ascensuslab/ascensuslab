-- Phase U (UX overhaul Phase B): characters retired — FOR DANIEL TO RUN.
-- Templates carry the same fields (name, hf_url, trigger, features,
-- strength) plus the full recipe; every quick-fill surface now reads
-- templates. Nothing reads characters or bulk_batches.character_id anymore.
alter table public.bulk_batches drop column if exists character_id;
drop table if exists public.characters;
