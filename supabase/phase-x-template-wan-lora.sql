-- Phase X: WAN character LoRA on templates (sky video generations).
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — not applied by the agent.
--
-- A template can now carry the character's WAN-video LoRA (public HF URL)
-- alongside its Krea image LoRA. The Video tab auto-fills these when a
-- template is picked; a pasted URL always overrides. Run BEFORE deploying
-- the app change — template SAVES with a WAN URL 409 until this exists
-- (reads keep working either way).

alter table public.templates add column if not exists wan_hf_url text;
alter table public.templates add column if not exists wan_strength numeric not null default 1;
