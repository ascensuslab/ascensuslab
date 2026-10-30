-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on "apply"
-- (PITR is OFF on the project: confirm a backup in the dashboard first — this rewrites ≈ 65k rows.)
-- switch-2026-10 · 02-rollback · the stored storage URLs back on the old storage host (SW1, 2026-10-30 — docs/BRAND.md
-- "Switching in place"; PHASE 2 — NOT run at the app switch).
-- A subfolder of supabase/ on purpose: a copy's replay of supabase/*.sql never runs a host switch.
--
-- What it does: the reverse of 02-storage-host.sql, for a Phase-2 rollback (the previous deployment promoted, the app's
-- and the worker's R2 settings back on the old bucket): the prefix
--   https://storage.ascensuslab.com/  →  https://storage.realstagram.ai/
-- in the same 24 columns, the same way (the `like` guard, the batches, the counts, all or nothing).
-- ⚠️ It also points back every URL WRITTEN AFTER the flip (new uploads, new outputs): those objects exist only in the new
-- bucket, so they 404 on the old host until they are copied back (a reverse Super Slurper pass, new bucket → old). List
-- them first if it matters:  select id, created_at from public.generations where created_at > '<the flip>' and
-- image_urls::text like '%https://storage.ascensuslab.com/%';
begin;

set local statement_timeout = 0;

do $$
declare
  -- the two hosts, spelled once
  src constant text := 'https://storage.ascensuslab.com/';
  dst constant text := 'https://storage.realstagram.ai/';
  pat constant text := '%' || src || '%';
  c record;
  guard text;
  setter text;
  n_before bigint;
  n_written bigint;
  n_left bigint;
  n bigint;
  last_id text;
  next_id text;
  failed text := '';
begin
  for c in
    select * from (values
      ('trending_items', 'files', 'jsonb', 'text'),
      ('generations', 'image_urls', 'text[]', 'uuid'),
      ('generations', 'params', 'jsonb', 'uuid'),
      ('workflow_steps', 'inputs', 'jsonb', 'uuid'),
      ('workflow_steps', 'outputs', 'jsonb', 'uuid'),
      ('character_assets', 'url', 'text', null),
      ('characters', 'avatar_url', 'text', null),
      ('wardrobe_items', 'url', 'text', null),
      ('bulk_items', 'source_url', 'text', null),
      ('bulk_items', 'pair_url', 'text', null),
      ('carousels', 'source_url', 'text', null),
      ('carousel_slides', 'image_url', 'text', null),
      ('agent_memory', 'content', 'text', null),
      ('agent_messages', 'content', 'jsonb', null),
      ('trending_highlights', 'files', 'jsonb', null),
      ('workflow_runs', 'inputs', 'jsonb', null),
      ('workflow_runs', 'outputs', 'jsonb', null),
      ('workflow_runs', 'items', 'jsonb', null),
      ('workflow_presets', 'values', 'jsonb', null),
      ('reviews', 'items', 'jsonb', null),
      ('copy_jobs', 'results', 'jsonb', null),
      ('bulk_items', 'params', 'jsonb', null),
      ('bulk_batches', 'params', 'jsonb', null),
      ('outfit_picks', 'frames', 'jsonb', null)
    ) as v(tbl, col, kind, pk)
  loop
    -- $1 = the like pattern, $2 = the old prefix, $3 = the new prefix, $4 = the batch's last id (text)
    guard := case c.kind
      when 'text' then format('t.%I like $1', c.col)
      when 'jsonb' then format('t.%I::text like $1', c.col)
      when 'text[]' then format('exists (select 1 from unnest(t.%I) u where u like $1)', c.col)
    end;
    setter := case c.kind
      when 'text' then format('%1$I = replace(t.%1$I, $2, $3)', c.col)
      when 'jsonb' then format('%1$I = replace(t.%1$I::text, $2, $3)::jsonb', c.col)
      when 'text[]' then format('%1$I = array(select replace(x.u, $2, $3) from unnest(t.%1$I) with ordinality as x(u, i) order by x.i)', c.col)
    end;

    execute format('select count(*) from public.%I t where %s', c.tbl, guard) into n_before using pat;
    n_written := 0;
    if c.pk is null then
      execute format('update public.%I t set %s where %s', c.tbl, setter, guard) using pat, src, dst;
      get diagnostics n_written = row_count;
    else
      last_id := null;
      loop
        execute format(
          'with b as (select id from public.%1$I where $4::%2$s is null or id > $4::%2$s order by id limit 5000),
                w as (update public.%1$I t set %3$s from b where t.id = b.id and %4$s returning 1)
           select (select id::text from b order by id desc limit 1), (select count(*) from w)',
          c.tbl, c.pk, setter, guard)
          into next_id, n using pat, src, dst, last_id;
        exit when next_id is null;
        n_written := n_written + n;
        last_id := next_id;
      end loop;
    end if;
    execute format('select count(*) from public.%I t where %s', c.tbl, guard) into n_left using pat;

    raise notice '%.% (%): before % · written % · left %', c.tbl, c.col, c.kind, n_before, n_written, n_left;
    if n_left > 0 then
      failed := failed || format(' %s.%s=%s', c.tbl, c.col, n_left);
    end if;
  end loop;

  if failed <> '' then
    raise exception 'the old prefix is still in:% — nothing was written (rolled back)', failed;
  end if;
end $$;

commit;

-- After (its own statement, outside a transaction — the editor runs it alone):
--   vacuum (analyze) public.trending_items, public.generations, public.workflow_steps, public.workflow_runs;

-- Check — the rows per column still holding the prefix this file removes: run it before (the counts the notices will
-- show as "before") and after (every n = 0). With 'https://storage.realstagram.ai/' in place of the prefix, after = the before counts.
--   select 'trending_items.files' as col, count(*) as n from public.trending_items where files::text like '%https://storage.ascensuslab.com/%'
--   union all
--   select 'generations.image_urls' as col, count(*) as n from public.generations where exists (select 1 from unnest(image_urls) u where u like '%https://storage.ascensuslab.com/%')
--   union all
--   select 'generations.params' as col, count(*) as n from public.generations where params::text like '%https://storage.ascensuslab.com/%'
--   union all
--   select 'workflow_steps.inputs' as col, count(*) as n from public.workflow_steps where inputs::text like '%https://storage.ascensuslab.com/%'
--   union all
--   select 'workflow_steps.outputs' as col, count(*) as n from public.workflow_steps where outputs::text like '%https://storage.ascensuslab.com/%'
--   union all
--   select 'character_assets.url' as col, count(*) as n from public.character_assets where url like '%https://storage.ascensuslab.com/%'
--   union all
--   select 'characters.avatar_url' as col, count(*) as n from public.characters where avatar_url like '%https://storage.ascensuslab.com/%'
--   union all
--   select 'wardrobe_items.url' as col, count(*) as n from public.wardrobe_items where url like '%https://storage.ascensuslab.com/%'
--   union all
--   select 'bulk_items.source_url' as col, count(*) as n from public.bulk_items where source_url like '%https://storage.ascensuslab.com/%'
--   union all
--   select 'bulk_items.pair_url' as col, count(*) as n from public.bulk_items where pair_url like '%https://storage.ascensuslab.com/%'
--   union all
--   select 'carousels.source_url' as col, count(*) as n from public.carousels where source_url like '%https://storage.ascensuslab.com/%'
--   union all
--   select 'carousel_slides.image_url' as col, count(*) as n from public.carousel_slides where image_url like '%https://storage.ascensuslab.com/%'
--   union all
--   select 'agent_memory.content' as col, count(*) as n from public.agent_memory where content like '%https://storage.ascensuslab.com/%'
--   union all
--   select 'agent_messages.content' as col, count(*) as n from public.agent_messages where content::text like '%https://storage.ascensuslab.com/%'
--   union all
--   select 'trending_highlights.files' as col, count(*) as n from public.trending_highlights where files::text like '%https://storage.ascensuslab.com/%'
--   union all
--   select 'workflow_runs.inputs' as col, count(*) as n from public.workflow_runs where inputs::text like '%https://storage.ascensuslab.com/%'
--   union all
--   select 'workflow_runs.outputs' as col, count(*) as n from public.workflow_runs where outputs::text like '%https://storage.ascensuslab.com/%'
--   union all
--   select 'workflow_runs.items' as col, count(*) as n from public.workflow_runs where items::text like '%https://storage.ascensuslab.com/%'
--   union all
--   select 'workflow_presets.values' as col, count(*) as n from public.workflow_presets where "values"::text like '%https://storage.ascensuslab.com/%'
--   union all
--   select 'reviews.items' as col, count(*) as n from public.reviews where items::text like '%https://storage.ascensuslab.com/%'
--   union all
--   select 'copy_jobs.results' as col, count(*) as n from public.copy_jobs where results::text like '%https://storage.ascensuslab.com/%'
--   union all
--   select 'bulk_items.params' as col, count(*) as n from public.bulk_items where params::text like '%https://storage.ascensuslab.com/%'
--   union all
--   select 'bulk_batches.params' as col, count(*) as n from public.bulk_batches where params::text like '%https://storage.ascensuslab.com/%'
--   union all
--   select 'outfit_picks.frames' as col, count(*) as n from public.outfit_picks where frames::text like '%https://storage.ascensuslab.com/%';
-- Check — any OTHER column of public still naming the old storage host (any scheme / no slash), read-only; expect only
-- the columns above before the run and nothing after (a hit elsewhere = a column the list misses):
--   do $chk$ declare r record; n bigint; begin
--     for r in select table_name, column_name, data_type from information_schema.columns
--              where table_schema = 'public' and (data_type in ('text', 'jsonb', 'json', 'character varying') or udt_name = '_text')
--     loop
--       execute format('select count(*) from public.%I where %I::text like %L', r.table_name, r.column_name, '%' || 'storage.ascensuslab.com' || '%') into n;
--       if n > 0 then raise notice '%.% (%): %', r.table_name, r.column_name, r.data_type, n; end if;
--     end loop; end $chk$;
