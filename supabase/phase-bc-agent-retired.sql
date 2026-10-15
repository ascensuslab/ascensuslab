-- Phase BC — the in-app agent's tables marked retired (2026-10-15, slice R1; Daniel: "remove the whole agent API thing" —
-- Claude over MCP is the agent; docs/AGENT.md; opus5-changes/2026-10-15-agent-removal/).
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — or applied by Fable through the Management API on
-- Daniel's word ("apply"). Not applied by an agent. It only sets three COMMENTs: nothing is dropped, revoked, altered or
-- rewritten; no row is touched (originals are sacred — the two smoke threads' history stays readable). A second run
-- sets the same comments (idempotent). It blocks nothing: the app no longer reads or writes these tables either way.
--
-- What stays as it is, on purpose (no migration):
--   agent_threads, agent_messages, agent_memory    kept, read-only in practice (no code path writes them since R1)
--   api_tokens.internal                            harmless: nothing creates an internal token any more; the token list
--                                                  and the 10-token count still skip any old one (src/lib/mcp/auth.ts)
--   profiles.agent_daily_cap_usd                   the daily cap of the outfit picks (src/lib/trending/outfitPick.ts) —
--                                                  the column keeps its name; the words say "outfit picks"
-- Drop the three tables only on Daniel's word (a later phase).
-- Check after:
--   select c.relname, obj_description(c.oid) from pg_class c where c.relname in ('agent_threads','agent_messages','agent_memory');

begin;

do $$
begin
  if to_regclass('public.agent_threads') is not null then
    comment on table public.agent_threads is 'retired 2026-10-15 (R1); read-only, drop on Daniel''s word';
  end if;
  if to_regclass('public.agent_messages') is not null then
    comment on table public.agent_messages is 'retired 2026-10-15 (R1); read-only, drop on Daniel''s word';
  end if;
  if to_regclass('public.agent_memory') is not null then
    comment on table public.agent_memory is 'retired 2026-10-15 (R1); read-only, drop on Daniel''s word';
  end if;
end $$;

commit;
