-- OP4 · database tidy-up from the 12-07 audit (slice OP4, docs/changes/2026-12-07-op4.md; measurements in
-- /mnt/project-files/audit-1207/db-results*.md and the project memory note db-state-1207).
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — or applied by Fable through the Management API on
-- Daniel's word ("apply"). Not applied by an agent. PITR is OFF on the project: confirm a backup first (the newest daily
-- one was 2026-12-07 01:22Z when this was written). Every statement was written from PRODUCTION's own pg_policies,
-- pg_indexes, pg_proc and pg_publication_tables (read 2026-12-07 ~13:50Z), not from the repo's older files.
-- A second run changes nothing.
--
-- APPLIED 2026-12-07 ~13:55Z on production (ufjvirqpzggpmxshkssd) on Daniel's "apply" (project chat, 13:50:10Z), after a
-- backup check (newest daily backup 2026-12-07 01:22Z COMPLETED; 0 runs live). Part 1 as one transaction, part 2 one
-- statement at a time, through the Management API. Checked after: 0 policies left calling auth.uid() per row; anon
-- executes none of the three functions; supabase_realtime = profiles, generations, workflow_runs, workflow_steps;
-- generations has one runId index (generations_wf_run_id_idx); 0 invalid indexes.
-- Follow-up ~14:05Z (audit review): handle_new_user's EXECUTE granted back to supabase_auth_admin (it had it through
-- PUBLIC before the revoke; triggers fire without it, but a sign-up must not depend on that) — the line below §2.
-- The `= runId` / `in (…)` reads plan on generations_wf_run_id_idx after the drop (EXPLAIN, both with and without a
-- status filter).
--
-- What it does — no row is changed, nothing is deleted except two duplicate indexes (rebuildable; originals untouched):
--   PART 1 (one transaction):
--   1. 13 row-security policies: auth.uid() → (select auth.uid()). Postgres then reads the signed-in id ONCE per query
--      instead of once per row (Supabase advisor "auth_rls_initplan"). Same rules, same names, same roles.
--   2. Three SECURITY DEFINER functions lose EXECUTE for public / anon / authenticated (advisor: anon could call them
--      through /rest/v1/rpc). They are a trigger (characters_agency_names_sync), the auth.users trigger
--      (handle_new_user) and an event trigger (rls_auto_enable): triggers fire without EXECUTE, so nothing changes for
--      the app; service_role and postgres keep it.
--   3. Realtime stops publishing `workflows` and `reviews`: no page listens to either (every `.channel(` and
--      useUserRowsChannel in src/, 12-07: generations, workflow_runs, workflow_steps, profiles + one broadcast topic).
--      Every write to those two tables was decoded for nobody (the Realtime WAL reader is the database's top statement
--      by total time). Undo: `alter publication supabase_realtime add table public.workflows, public.reviews;`
--   PART 2 (run each statement ON ITS OWN, outside a transaction — CONCURRENTLY):
--   4. Two of the three identical indexes on generations params->workflow->>runId go; generations_wf_run_id_idx
--      (7 625 scans, the partial one every `= runId` / `in (…)` read uses) stays. generations_workflow_run_idx: 0 scans;
--      generations_wf_run_id_full_idx: 28 scans, the same column. Less write work on every generations insert/update.
--
-- Check after: the advisors (Database › Advisors) show 0 auth_rls_initplan and no anon-executable SECURITY DEFINER for
-- these three; `select tablename from pg_publication_tables where pubname = 'supabase_realtime'` lists 4 tables.

-- ═══ PART 1 ═══════════════════════════════════════════════════════════════════════════════════════════════════════
begin;

-- 1. auth.uid() once per query
alter policy "own agent memory read" on public.agent_memory using ((select auth.uid()) = user_id);
alter policy "own agent messages read" on public.agent_messages using ((select auth.uid()) = user_id);
alter policy "own agent threads read" on public.agent_threads using ((select auth.uid()) = user_id);
alter policy "own api tokens read" on public.api_tokens using ((select auth.uid()) = user_id);
alter policy "own tx read" on public.credit_transactions using ((select auth.uid()) = user_id);
alter policy "own profile read" on public.profiles using ((select auth.uid()) = id);
alter policy "own batches" on public.bulk_batches
  using (user_id = (select acting_account_id()))
  with check ((select auth.uid()) = user_id);

alter policy "own saved folders delete" on public.saved_folders using ((select auth.uid()) = user_id);
alter policy "own saved folders insert" on public.saved_folders
  with check (
    ((select auth.uid()) = user_id)
    and ((parent_id is null) or exists (select 1 from public.saved_folders p where p.id = saved_folders.parent_id and p.user_id = (select auth.uid())))
  );
alter policy "own saved folders update" on public.saved_folders
  using ((select auth.uid()) = user_id)
  with check (
    ((select auth.uid()) = user_id)
    and ((parent_id is null) or exists (select 1 from public.saved_folders p where p.id = saved_folders.parent_id and p.user_id = (select auth.uid())))
  );

alter policy "own saved items delete" on public.saved_items using ((select auth.uid()) = user_id);
alter policy "own saved items insert" on public.saved_items
  with check (
    ((select auth.uid()) = user_id)
    and exists (select 1 from public.saved_folders f where f.id = saved_items.folder_id and f.user_id = (select auth.uid()))
    and ((generation_id is null) or exists (select 1 from public.generations g where g.id = saved_items.generation_id and g.user_id = (select auth.uid())))
  );
alter policy "own saved items update" on public.saved_items
  using ((select auth.uid()) = user_id)
  with check (
    ((select auth.uid()) = user_id)
    and exists (select 1 from public.saved_folders f where f.id = saved_items.folder_id and f.user_id = (select auth.uid()))
    and ((generation_id is null) or exists (select 1 from public.generations g where g.id = saved_items.generation_id and g.user_id = (select auth.uid())))
  );

-- 2. the three SECURITY DEFINER functions: no EXECUTE for the API's roles
revoke execute on function public.characters_agency_names_sync() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
grant execute on function public.characters_agency_names_sync() to service_role;
grant execute on function public.handle_new_user() to supabase_auth_admin, service_role;

-- 3. Realtime: only the tables a page listens to
do $$
declare t text;
begin
  foreach t in array array['workflows', 'reviews'] loop
    if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime drop table public.%I', t);
    end if;
  end loop;
end $$;

commit;

-- ═══ PART 2 — each statement on its own (no transaction) ═══════════════════════════════════════════════════════════
drop index concurrently if exists public.generations_workflow_run_idx;
drop index concurrently if exists public.generations_wf_run_id_full_idx;
