-- FOR DANIEL TO REVIEW AND RUN (applied by Fable 2026-10-12 on Daniel's standing word, after the nightly dump)
-- Hairline U3: the editor's "the agent is writing" signal listens to the workflows row over Realtime; phase-ao published
-- workflow_runs + workflow_steps only. Idempotent: adds public.workflows to the supabase_realtime publication once.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'workflows'
  ) then
    alter publication supabase_realtime add table public.workflows;
  end if;
end $$;
