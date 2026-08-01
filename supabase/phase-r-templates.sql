-- Phase R: character templates — FOR DANIEL TO REVIEW AND RUN.
--
-- A template is a character + its tuned generation settings, saved from the
-- studio (i2i testing ground) and consumed read-only by /bulk. Batches snapshot
-- every field into bulk_batches.params at create, so deleting or renaming a
-- template never affects a running or past batch.

-- Phase O leftover (built + reverted 2026-07-28; table was orphaned):
drop table if exists public.generation_templates;

create table public.templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  hf_url text not null,                          -- huggingface .../resolve/... .safetensors
  strength numeric not null default 1.0,         -- custom-LoRA strength
  trigger text not null,                         -- prompt prefix (stored without trailing comma)
  features text not null,                        -- fixed subject description for the Grok captioner
  steps int not null default 10,
  cfg numeric not null default 1.0,
  denoise numeric not null default 0.46,         -- seeds the /bulk slider (still per-run adjustable)
  sampler text not null default 'er_sde',
  scheduler text not null default 'linear_quadratic',
  turbo_lora_strength numeric not null default 0.85,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index templates_user_created_idx on public.templates (user_id, created_at desc);

alter table public.templates enable row level security;

-- Reads go through the user's client (RLS); writes go through the service role.
create policy "read own templates" on public.templates
  for select using (auth.uid() = user_id);

-- Raw-SQL tables get no API-role DML without explicit grants (Phase B gotcha).
grant select on public.templates to authenticated;
grant all on public.templates to service_role;
