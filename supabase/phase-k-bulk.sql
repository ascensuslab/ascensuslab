-- Phase K: bulk generation (see archive/docs/PHASE_K_BULK_GENERATION.md).
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — not applied by the agent.
--
-- Three pieces: characters (saved HF-URL LoRAs), bulk_batches + bulk_items
-- (batch state so a closed tab loses nothing), and generations.batch_id.
-- Deltas vs the spec §4 sketch, both needed for resumability:
--   * bulk_batches.params jsonb — the per-run snapshot (trigger/features/hfUrl/
--     strength/aspect). §3 wants trigger+features editable per-run without
--     mutating the saved character, so the batch must carry its own copy.
--   * bulk_items table — captions must persist as they land (§2), but the
--     generations row only exists once credits are deducted at submit. Items
--     hold the pre-submit lifecycle (uploaded → captioned) + the cached Grok
--     prompt, then link to their generations row.

-- characters: saved HF-URL character LoRAs (§3), one set per account.
create table public.characters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  hf_url text not null,            -- https://huggingface.co/<repo>/resolve/<rev>/<file>.safetensors
  trigger text not null,           -- "ariaof"
  features text not null,          -- fixed subject description fed to Grok
  strength numeric not null default 1.0,
  created_at timestamptz not null default now()
);
create index on public.characters (user_id, created_at desc);
alter table public.characters enable row level security;
create policy "own characters read" on public.characters for select using (auth.uid() = user_id);

-- bulk_batches (spec §4, plus params)
create table if not exists bulk_batches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  character_id uuid references characters(id) on delete set null,
  name text,
  total int not null default 0,
  status text not null default 'preparing',   -- preparing | running | done | cancelled
  params jsonb,                               -- { trigger, features, hfUrl, strength, aspect }
  created_at timestamptz not null default now()
);
create index on public.bulk_batches (user_id, created_at desc);
alter table bulk_batches enable row level security;
create policy "own batches" on bulk_batches for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- bulk_items: one row per source image, created at batch start.
create table public.bulk_items (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references bulk_batches(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  idx int not null default 0,                 -- position in the batch (stable ordering)
  source_url text not null,                   -- uploaded source on R2
  width int, height int,                      -- source dims (client-measured) for "preserve aspect"
  prompt text,                                -- cached Grok scene caption (no trigger prefix)
  status text not null default 'pending',     -- pending | captioned | failed   (failed = caption failed)
  error text,
  generation_id uuid references generations(id) on delete set null,  -- latest submit attempt
  created_at timestamptz not null default now()
);
create index on public.bulk_items (batch_id, idx);
alter table public.bulk_items enable row level security;
create policy "own bulk items read" on public.bulk_items for select using (auth.uid() = user_id);

-- generations join the batch (spec §4, verbatim)
alter table generations add column if not exists batch_id uuid references bulk_batches(id) on delete set null;
create index if not exists generations_batch_id_idx on generations(batch_id);

-- Same grant gotcha as Phases B/C/F/G — raw-SQL tables don't get API-role DML:
grant select on public.characters, public.bulk_batches, public.bulk_items to authenticated;
grant all    on public.characters, public.bulk_batches, public.bulk_items to service_role;
