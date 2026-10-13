-- FOR DANIEL TO REVIEW AND RUN
-- Hairline A2 — Search · ⌘K (round 7 CHANGES §2 "Data it needs"; slice brief opus5-changes/2026-10-12-hairline/a2/BRIEF.md).
-- GET /api/search matches the typed text as a case-insensitive substring (ilike '%q%') over names, titles, labels,
-- notes and prompt text, always scoped to the caller (user_id = me, or user_id is null for System workflows).
-- A btree cannot serve '%q%'; pg_trgm GIN indexes can (from 3 typed characters; 2-character queries fall back to the
-- per-user scan the existing (user_id, created_at) indexes already give, which is fine at today's row counts).
--
-- Only ADDS: one extension + 13 indexes. No table, column, policy or data changes. Idempotent (if not exists).
--
-- What is deliberately NOT indexed:
--   · id::text on any table. The 4-hex short ids ("fde5", "fde5/c-008") and 8-hex character ids are PREFIXES of a
--     uuid, so the route matches them as a range on the primary key (id >= 'fde50000-0000-…' and id <= 'fde5ffff-ffff-…'),
--     which the existing uuid pk btree serves and which PostgREST can express (it cannot filter on id::text).
--   · characters.agency_names is text[] (array_to_string is not immutable, so no expression index); the helper table
--     character_agency_names (phase-aq) already holds one row per (user, lower(name)) — its name_lower is indexed instead.
--   · Trending handles / tags live in the agency feed (src/lib/trending), not in our tables — nothing to index.
--
-- Expression indexes are written exactly as PostgREST renders the filter (params->>'note', params->'run'->'inputs'->>'prompt'),
-- so the planner can match them. Partial "is not null" keeps the jsonb ones small; ilike is strict, so the planner proves
-- the predicate from the query.

create extension if not exists pg_trgm with schema extensions;
-- the opclass resolves through the search path; Supabase keeps pg_trgm in "extensions" (or "public" if it was there first)
set search_path = public, extensions;

-- generations (one row per job): the label column, the Wan prompt, a model run's prompt, the job note
create index if not exists generations_prompt_trgm_idx      on public.generations using gin (prompt gin_trgm_ops) where prompt is not null;
create index if not exists generations_p_prompt_trgm_idx    on public.generations using gin ((params ->> 'prompt') gin_trgm_ops) where (params ->> 'prompt') is not null;
create index if not exists generations_run_prompt_trgm_idx  on public.generations using gin ((params -> 'run' -> 'inputs' ->> 'prompt') gin_trgm_ops) where (params -> 'run' -> 'inputs' ->> 'prompt') is not null;
create index if not exists generations_note_trgm_idx        on public.generations using gin ((params ->> 'note') gin_trgm_ops) where (params ->> 'note') is not null;

-- workflow_runs: the workflow's name in the snapshot, a batch item's label (E1), the run note
create index if not exists workflow_runs_name_trgm_idx      on public.workflow_runs using gin ((definition ->> 'name') gin_trgm_ops) where (definition ->> 'name') is not null;
create index if not exists workflow_runs_label_trgm_idx     on public.workflow_runs using gin ((params ->> 'label') gin_trgm_ops) where (params ->> 'label') is not null;
create index if not exists workflow_runs_note_trgm_idx      on public.workflow_runs using gin ((params ->> 'note') gin_trgm_ops) where (params ->> 'note') is not null;

-- workflows: the name (Yours and System rows alike)
create index if not exists workflows_name_trgm_idx          on public.workflows using gin (name gin_trgm_ops);

-- characters: the name; the agency's names through the phase-aq helper table
create index if not exists characters_name_trgm_idx         on public.characters using gin (name gin_trgm_ops);
create index if not exists character_agency_names_trgm_idx  on public.character_agency_names using gin (name_lower gin_trgm_ops);

-- reviews: the title ("16 clips for Elena") and the agent's note
create index if not exists reviews_title_trgm_idx           on public.reviews using gin (title gin_trgm_ops);
create index if not exists reviews_note_trgm_idx            on public.reviews using gin (note gin_trgm_ops) where note is not null;

-- wardrobe_items: the item's name (outfits / backgrounds)
create index if not exists wardrobe_items_name_trgm_idx     on public.wardrobe_items using gin (name gin_trgm_ops) where name is not null;

-- one more: generations by run for the Outputs group — the phase-ao index generations_workflow_run_idx already serves
-- params->'workflow'->>'runId'; nothing to add.

reset search_path;

-- Verify:
--   select extname, extnamespace::regnamespace from pg_extension where extname = 'pg_trgm';
--   select tablename, indexname from pg_indexes where indexname like '%\_trgm\_idx' escape '\' order by 1, 2;   -- 13 rows
