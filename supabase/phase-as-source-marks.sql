-- Phase AS — "already made for Elena" for ANY source (2026-10-12, Hairline E2; docs/HAIRLINE_PLAN.md E2). A done mark
-- today exists only for the agency's feed items (models_done, by the agency's model NAME); a reel the agent scraped
-- itself or a local file has none, so the agent keeps a done.json by hand. One row = one source made for one
-- character (mark_done / unmark_done on the MCP; list_trending / list_profile_library answer done_for from it).
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — or applied by Fable through the Management API on
-- Daniel's word ("apply"). Not applied by an agent. PITR is OFF on the project: confirm a backup in the dashboard
-- first. This file only ADDS one table; nothing is dropped or rewritten; a second run changes nothing.
--
--   source_key   the source, canonical (src/lib/trending/marks.ts sourceKey): 'post:<network>:<post id>' for a post
--                ({handle, network, post_id}, and a feed item whose id is 'profile:<network>:<code>' — the same
--                post, whichever way it is named), else 'trending:<feed item id>' (a Telegram pick)
--   handle / network / post_id / trending_id   the source as it was given (display; the key decides)
--   character_id the character it was made for (a character's marks go with it)
--   run_id       the run or job that made it, when given (no foreign key: a workflow run or a generations row)
-- One mark per (user, source, character): a second mark_done only refreshes run_id / marked_at.
-- Reads: select-own RLS; writes: the service role only (same grant gotcha as the other raw-SQL tables).

begin;

create table if not exists public.source_marks (
  user_id      uuid not null references auth.users(id) on delete cascade,
  source_key   text not null check (char_length(source_key) between 3 and 300),
  character_id uuid not null references public.characters(id) on delete cascade,
  handle       text check (handle is null or char_length(handle) <= 64),
  network      text check (network is null or char_length(network) <= 24),
  post_id      text check (post_id is null or char_length(post_id) <= 200),
  trending_id  text check (trending_id is null or char_length(trending_id) <= 200),
  run_id       uuid,
  marked_at    timestamptz not null default now(),
  primary key (user_id, source_key, character_id)
);
create index if not exists source_marks_character_idx on public.source_marks (user_id, character_id, marked_at desc);

alter table public.source_marks enable row level security;
drop policy if exists "own source marks read" on public.source_marks;
create policy "own source marks read" on public.source_marks for select using (auth.uid() = user_id);

grant select on public.source_marks to authenticated;
grant all    on public.source_marks to service_role;

comment on table public.source_marks is
  'phase-as: one source (a post by network + id, or a feed item) made for one character — the MCP''s mark_done; done_for in list_trending / list_profile_library.';

commit;
