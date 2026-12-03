-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on "apply"
-- APPLIED 2026-12-03T02:46:47Z by Claude on the production project (ufjvirqpzggpmxshkssd), on Bartolic's "Merge and update old runs" (PR 178); backup 2026-12-03T01:22:39Z confirmed; 661 rows stamped (156 final, 505 steps).
-- feed-2026-12 · 01 · FG1 (2026-12-03 — the owner: "all the depth maps and all the cutouts … I don't wanna see these; I just
-- wanna see the final generation in the end", "only real gen show"): the rows made BEFORE FG1 get the stamp new rows carry
-- (generations.params.workflow.final — src/lib/workflows/finalSteps.ts), so All generations hides their steps on the way too.
-- A subfolder of supabase/ on purpose: a data backfill, not schema — a copy's replay of supabase/*.sql never runs it.
--
-- The rule, as the runner stamps it (Recipe.finals — scripts/feed-finals-golden.mts checks this file names the same lists):
--   a run the Studio's Cut-out / Depth tool started on its own (workflow_runs.params.studio.page = 'helper') → false;
--   a recipe's run (workflow_runs.params.recipe) → true for its final steps, false for every other step:
--     video → video · image → swap · image-edit → edit · carousel → edit, grid · upscale → upscale · seedance → video ·
--     reel → video · character-swap → swaps · character-swap-video → video · describe-generate → swaps · sam-cutout → none
--   anything else (an unsaved one-step run, a remake, an old-engine run) is left unstamped = shown, as today.
-- Only params.workflow.final is written; nothing is deleted, no file is touched. Idempotent (a stamped row is skipped).
-- Undo: update public.generations set params = params #- '{workflow,final}' where params->'workflow' ? 'final';
-- PITR is OFF on the project: confirm a daily backup in the dashboard first.

-- 1 · the count first (read only): how many rows each side gets
with plan as (
  select g.id,
    case
      when r.params->'studio'->>'page' = 'helper' then false
      else (g.params->'workflow'->>'key') = any (case r.params->>'recipe'
        when 'video' then array['video']
        when 'image' then array['swap']
        when 'image-edit' then array['edit']
        when 'carousel' then array['edit', 'grid']
        when 'upscale' then array['upscale']
        when 'seedance' then array['video']
        when 'reel' then array['video']
        when 'character-swap' then array['swaps']
        when 'character-swap-video' then array['video']
        when 'describe-generate' then array['swaps']
        when 'sam-cutout' then array[]::text[]
      end)
    end as final
  from public.generations g
  join public.workflow_runs r on r.id::text = lower(g.params->'workflow'->>'runId')
  where g.params->'workflow' ? 'runId'
    and not (g.params->'workflow' ? 'final')
    and (r.params->'studio'->>'page' = 'helper' or r.params->>'recipe' in
      ('video', 'image', 'image-edit', 'carousel', 'upscale', 'seedance', 'reel', 'character-swap', 'character-swap-video', 'describe-generate', 'sam-cutout'))
)
select final, count(*) from plan group by final order by final;

-- 2 · the write (run after the count looks right)
begin;
with plan as (
  select g.id,
    case
      when r.params->'studio'->>'page' = 'helper' then false
      else (g.params->'workflow'->>'key') = any (case r.params->>'recipe'
        when 'video' then array['video']
        when 'image' then array['swap']
        when 'image-edit' then array['edit']
        when 'carousel' then array['edit', 'grid']
        when 'upscale' then array['upscale']
        when 'seedance' then array['video']
        when 'reel' then array['video']
        when 'character-swap' then array['swaps']
        when 'character-swap-video' then array['video']
        when 'describe-generate' then array['swaps']
        when 'sam-cutout' then array[]::text[]
      end)
    end as final
  from public.generations g
  join public.workflow_runs r on r.id::text = lower(g.params->'workflow'->>'runId')
  where g.params->'workflow' ? 'runId'
    and not (g.params->'workflow' ? 'final')
    and (r.params->'studio'->>'page' = 'helper' or r.params->>'recipe' in
      ('video', 'image', 'image-edit', 'carousel', 'upscale', 'seedance', 'reel', 'character-swap', 'character-swap-video', 'describe-generate', 'sam-cutout'))
)
update public.generations g
   set params = jsonb_set(g.params, '{workflow,final}', to_jsonb(coalesce(plan.final, false)))
  from plan
 where g.id = plan.id;
commit;
