-- Phase G: durable describes (see archive/docs/PHASE_G_DESCRIBE_DURABLE.md + archive/docs/PHASE_G_FINDINGS.md).
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — not applied by the agent.

-- describes: one row per image→prompt call, mirroring generations.
-- The pending row is inserted the moment credits are deducted; the WaveSpeed
-- webhook (or the reconcile sweep) flips it to a terminal state.
create table public.describes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending',      -- pending | completed | failed
  image_url text not null,                      -- the ≤1MP input the model saw
  model text not null,                          -- OpenRouter-format model id
  prompt text,                                  -- the instruction
  result_text text,                             -- the description (on completed)
  credits_charged integer not null default 0,   -- what was deducted (refund source)
  provider_task_id text,                        -- WaveSpeed task id
  usage jsonb,                                  -- provider usage passthrough
  error text,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index on public.describes (user_id, created_at desc);
create index on public.describes (provider_task_id);

-- RLS: users read their own rows; all writes go through the server (service role).
alter table public.describes enable row level security;
create policy "own describes read" on public.describes for select using (auth.uid() = user_id);

-- Same grant gotcha as Phases B/C/F — raw-SQL tables don't get API-role DML:
grant select on public.describes to authenticated;
grant all    on public.describes to service_role;

-- Realtime → describe cards fill in live, same as generations.
alter publication supabase_realtime add table public.describes;
