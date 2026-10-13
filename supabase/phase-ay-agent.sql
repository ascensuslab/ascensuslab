-- Phase AY — the in-app agent (2026-10-13, Hairline A3; docs/HAIRLINE_PLAN.md D5 + the A3 row; docs/HAIRLINE_2026-10.md
-- §5.4 "The in-app agent"; the contract: opus5-changes/2026-10-12-hairline/a3/BRIEF.md §2; the loop: docs/AGENT.md).
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — or applied by Fable through the Management API on
-- Daniel's word ("apply"). Not applied by an agent. PITR is OFF on the project: confirm a backup in the dashboard
-- first. ONE transaction. It only ADDS: three tables (+ their indexes, RLS, grants), two columns (api_tokens.internal,
-- profiles.agent_daily_cap_usd) and one partial unique index; nothing is dropped or rewritten; a second run changes
-- nothing (if-not-exists everywhere).
--
-- WHY. The Agent tab's composer becomes real: the user types, Claude Haiku 5.5 answers through the SAME tools the MCP
-- server has (built in-process for the user, src/lib/agent/), presents reviews and remembers. The app keeps:
--   agent_threads   one conversation. status open | archived; last_message_at for the list; compaction = what the
--                   server-side compaction left us to know (the last compaction's message id + when + its size; the
--                   compaction BLOCK itself lives in agent_messages.content like every other block, so a thread replays
--                   byte for byte); the turn lock (active_turn_id / active_turn_at: one turn at a time per thread; a
--                   lock older than 6 min is dead — a turn is ≤ 300 s) and stop_requested_at (POST …/stop: the running
--                   turn reads it between steps — Vercel may serve the stop on another instance than the stream).
--   agent_messages  every message of a thread as the API accepts it back: role user | assistant, content = the FULL
--                   content blocks (text, tool_use, tool_result, compaction …) — never a flattened text. A turn =
--                   the user's message, then each assistant message and the user message carrying its tool_results,
--                   in seq order (seq: an identity, so two rows written in one millisecond still replay in order).
--                   turn_id groups a turn's rows (the "≈ $0.02" under a turn sums its cost_usd). usage = the API's
--                   usage {input_tokens, output_tokens, cache_read_input_tokens, cache_creation_input_tokens,
--                   iterations?}; cost_usd = what that call cost (src/lib/agent/cost.ts, Haiku's table); model = the
--                   model id that answered (null on a user row).
--   agent_memory    the memory tool's files (memory_20250818, client-executed — our handler): one row per file,
--                   path "/memories/…", its text. Per user; the agent's notes about the user's preferences.
--   api_tokens.internal       true = the in-app agent's own token ("In-app agent", made on first use with the default
--                             caps): the MCP guard, the claims, the via stamp work unchanged; the Connect panel never
--                             lists it and it does not count against the 10 live tokens. At most one live per user.
--   profiles.agent_daily_cap_usd   the in-app agent's own spend per UTC day (the model's tokens, Σ agent_messages.cost_usd
--                             since 00:00 UTC); default 2.00; written by the service role only (no update policy on
--                             profiles — do not add one: profiles policies are row-wide).
-- Reads: select-own RLS on the three tables (the browser could read its own thread; the routes read with the service
-- role anyway). Writes: the service role only (the agent routes).

begin;

-- ── agent_threads ────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.agent_threads (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users (id) on delete cascade,
  title             text check (title is null or char_length(title) <= 200),
  status            text not null default 'open' check (status in ('open', 'archived')),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  last_message_at   timestamptz,
  compaction        jsonb,
  active_turn_id    uuid,
  active_turn_at    timestamptz,
  stop_requested_at timestamptz
);
-- "the current thread": the user's open threads, newest first
create index if not exists agent_threads_user_idx on public.agent_threads (user_id, status, last_message_at desc nulls last);

-- ── agent_messages ───────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.agent_messages (
  id          uuid primary key default gen_random_uuid(),
  seq         bigint generated always as identity,
  thread_id   uuid not null references public.agent_threads (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  turn_id     uuid,
  role        text not null check (role in ('user', 'assistant')),
  content     jsonb not null check (jsonb_typeof(content) = 'array'),
  usage       jsonb,
  cost_usd    numeric not null default 0 check (cost_usd >= 0),
  model       text check (model is null or char_length(model) <= 100),
  created_at  timestamptz not null default now()
);
-- the thread, in order (replay + the paged GET)
create index if not exists agent_messages_thread_idx on public.agent_messages (thread_id, created_at, seq);
-- today's agent spend per user (the daily cap)
create index if not exists agent_messages_user_idx on public.agent_messages (user_id, created_at);

-- ── agent_memory ─────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.agent_memory (
  user_id     uuid not null references auth.users (id) on delete cascade,
  path        text not null check (path like '/memories%' and char_length(path) <= 500),
  content     text not null default '' check (char_length(content) <= 100000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (user_id, path)
);

-- ── RLS + grants (the raw-SQL tables' grant gotcha: explicit grants) ──────────────────────────────────────────────
alter table public.agent_threads  enable row level security;
alter table public.agent_messages enable row level security;
alter table public.agent_memory   enable row level security;
drop policy if exists "own agent threads read"  on public.agent_threads;
create policy "own agent threads read"  on public.agent_threads  for select using (auth.uid() = user_id);
drop policy if exists "own agent messages read" on public.agent_messages;
create policy "own agent messages read" on public.agent_messages for select using (auth.uid() = user_id);
drop policy if exists "own agent memory read"   on public.agent_memory;
create policy "own agent memory read"   on public.agent_memory   for select using (auth.uid() = user_id);
revoke all on public.agent_threads, public.agent_messages, public.agent_memory from anon, authenticated;
grant select on public.agent_threads, public.agent_messages, public.agent_memory to authenticated;
grant all    on public.agent_threads, public.agent_messages, public.agent_memory to service_role;

-- ── api_tokens.internal (the in-app agent's own token) ───────────────────────────────────────────────────────────
alter table public.api_tokens add column if not exists internal boolean not null default false;
-- one live internal token per user: "created on first use" stays race-safe (a second insert hits 23505 → re-read)
create unique index if not exists api_tokens_one_internal_idx on public.api_tokens (user_id) where internal and revoked_at is null;
-- the browser's column grant (phase-ak lists the columns): the new one too (still never token_hash)
grant select (internal) on public.api_tokens to authenticated;
comment on column public.api_tokens.internal is
  'phase-ay: true = the in-app agent''s own token ("In-app agent"); never listed on the Connect panel, not counted in the 10 live tokens.';

-- ── profiles.agent_daily_cap_usd ─────────────────────────────────────────────────────────────────────────────────
alter table public.profiles add column if not exists agent_daily_cap_usd numeric not null default 2.00
  check (agent_daily_cap_usd >= 0);
comment on column public.profiles.agent_daily_cap_usd is
  'phase-ay: USD per UTC day the in-app agent''s model calls may cost (Σ agent_messages.cost_usd since 00:00 UTC). Service role only.';

comment on table public.agent_threads  is 'phase-ay: the in-app agent''s conversations (docs/AGENT.md).';
comment on table public.agent_messages is 'phase-ay: every message of a thread as full API content blocks (compaction blocks included), its usage and cost.';
comment on table public.agent_memory   is 'phase-ay: the memory tool''s files per user (/memories/…).';

commit;

-- Check after running (read-only):
--   select table_name, column_name, data_type from information_schema.columns
--    where table_name in ('agent_threads', 'agent_messages', 'agent_memory') order by table_name, ordinal_position;
--   select column_name, column_default from information_schema.columns
--    where (table_name = 'api_tokens' and column_name = 'internal') or (table_name = 'profiles' and column_name = 'agent_daily_cap_usd');
--   select indexname from pg_indexes where tablename in ('agent_threads', 'agent_messages', 'agent_memory', 'api_tokens');
