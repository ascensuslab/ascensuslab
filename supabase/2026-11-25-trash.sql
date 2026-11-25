-- FOR DANIEL TO REVIEW AND RUN — the Trash (2026-11-25): everything deleted can be restored for 30 days.
-- APPLIED 2026-11-25 ~10:35Z on the production project (ufjvirqpzggpmxshkssd) through the Management API from Daniel's Mac, on
-- Bartolic's "Merge and apply" + "Yeah, I allow the database merge" (the daily backup of 2026-11-25 01:23Z confirmed; HTTP 201).
-- Verified: trash_items exists (0 rows), the four trash_* functions, cron job purge-trash active at 04:17 UTC. Idempotent: safe to run twice (create … if not exists, create or replace, the cron job replaced by name).
-- Rollback: supabase/2026-11-25-trash-rollback.sql. Doc: docs/TRASH.md.
--
-- Bartolic, 2026-11-25: "if we accidentally delete some images, they should be able to restore in 30 days" → "the 30day
-- delete should be for everything that is supposed to go into delete and there should also be like a rewind then in the
-- trashbin".
--
-- How: a delete still deletes the row (so no reader in the app changes), but first the row — and every row the delete would
-- take with it (the ON DELETE CASCADE children, found from the catalog, any depth) — is copied into ONE trash_items row, and
-- the ON DELETE SET NULL references are remembered. Restore puts the rows back (parents first) and the references with them.
-- Files are never touched: a delete has always been rows only (originals are sacred).
--   trash_delete(user, kind, table, ids, label?, thumb?) → the deleted rows (jsonb array; [] = none of them the user's)
--   trash_restore(user, trash id)                        → {restored, skipped, kind} (null = not the user's)
-- The tables it takes: wardrobe_items (Library pictures), characters, character_assets (her reference pictures),
-- saved_folders (a Saved folder and what is under it), saved_items (saves removed from a folder). The Feed's own Trash
-- (generations.trashed_at, phase-bk) is unchanged and is never purged.
-- A daily job (04:17 UTC) deletes trash_items older than 30 days — then that delete is final (the files still stay).
-- Until this runs the app deletes as before (the rpc missing → the plain delete) and the Trash page shows only the Feed's.

begin;

create table if not exists public.trash_items (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  kind       text not null,
  label      text not null default '',
  thumb      text,
  count      int  not null default 1,
  payload    jsonb not null,
  deleted_at timestamptz not null default now()
);
comment on table public.trash_items is
  '2026-11-25: one row per delete — the deleted rows and their cascade (payload.tables, parents first) and the set-null references (payload.nulls); trash_restore puts them back; purged after 30 days.';

create index if not exists trash_items_user_idx on public.trash_items (user_id, deleted_at desc);
create index if not exists trash_items_age_idx  on public.trash_items (deleted_at);

-- service role only (the app reads through /api/trash): RLS on, no policies
alter table public.trash_items enable row level security;
revoke all on public.trash_items from anon, authenticated;
grant all on public.trash_items to service_role;

-- The rows a delete of `p_ids` in `p_table` would take with it, appended to p_rows ([{t, rows}], parents first), and the
-- set-null references it would clear, appended to p_nulls ([{t, col, pairs: [[child id, parent id], …]}]). Single-column
-- foreign keys onto the parent's `id`; children without an `id` column are copied but not followed further.
create or replace function public.trash_collect(p_table regclass, p_ids text[], p_depth int, inout p_rows jsonb, inout p_nulls jsonb)
language plpgsql
set search_path = public, pg_temp
as $$
declare
  fk record;
  idtype text;
  child_rows jsonb;
  child_ids text[];
  pairs jsonb;
begin
  if p_depth > 8 or coalesce(array_length(p_ids, 1), 0) = 0 then
    return;
  end if;
  for fk in
    select c.conrelid::regclass as child, a.attname as col, c.confdeltype as act,
           format_type(pa.atttypid, pa.atttypmod) as ptype,
           exists (select 1 from pg_attribute i where i.attrelid = c.conrelid and i.attname = 'id' and not i.attisdropped) as has_id
    from pg_constraint c
    join pg_attribute a  on a.attrelid = c.conrelid  and a.attnum = c.conkey[1]
    join pg_attribute pa on pa.attrelid = c.confrelid and pa.attnum = c.confkey[1]
    where c.contype = 'f' and c.confrelid = p_table and array_length(c.conkey, 1) = 1 and pa.attname = 'id'
      and c.confdeltype in ('c', 'n')
    order by c.conrelid::regclass::text, a.attname
  loop
    if fk.act = 'c' then
      execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from %s x where x.%I = any($1::%s[])', fk.child, fk.col, fk.ptype)
        into child_rows using p_ids;
      if jsonb_array_length(child_rows) > 0 then
        p_rows := p_rows || jsonb_build_array(jsonb_build_object('t', fk.child::text, 'rows', child_rows));
        if fk.has_id then
          select array_agg(r ->> 'id') into child_ids from jsonb_array_elements(child_rows) r;
          select c.p_rows, c.p_nulls into p_rows, p_nulls from public.trash_collect(fk.child, child_ids, p_depth + 1, p_rows, p_nulls) c;
        end if;
      end if;
    elsif fk.has_id then
      execute format('select coalesce(jsonb_agg(jsonb_build_array(x.id, x.%I)), ''[]''::jsonb) from %s x where x.%I = any($1::%s[])', fk.col, fk.child, fk.col, fk.ptype)
        into pairs using p_ids;
      if jsonb_array_length(pairs) > 0 then
        p_nulls := p_nulls || jsonb_build_array(jsonb_build_object('t', fk.child::text, 'col', fk.col, 'pairs', pairs));
      end if;
    end if;
  end loop;
end $$;

create or replace function public.trash_delete(p_user uuid, p_kind text, p_table text, p_ids text[], p_label text default null, p_thumb text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  t regclass;
  idtype text;
  roots jsonb;
  ids text[];
  rows_ jsonb;
  nulls_ jsonb := '[]'::jsonb;
  r0 jsonb;
  face text;
begin
  if p_table not in ('wardrobe_items', 'characters', 'character_assets', 'saved_folders', 'saved_items') then
    raise exception 'trash: % is not a table the Trash takes', p_table;
  end if;
  t := ('public.' || p_table)::regclass;
  select format_type(atttypid, atttypmod) into idtype from pg_attribute where attrelid = t and attname = 'id';
  execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from %s x where x.id = any($1::%s[]) and x.user_id = $2', t, idtype)
    into roots using p_ids, p_user;
  if jsonb_array_length(roots) = 0 then
    return roots;
  end if;
  select array_agg(r ->> 'id') into ids from jsonb_array_elements(roots) r;
  rows_ := jsonb_build_array(jsonb_build_object('t', t::text, 'rows', roots));
  select c.p_rows, c.p_nulls into rows_, nulls_ from public.trash_collect(t, ids, 0, rows_, nulls_) c;
  r0 := roots -> 0;
  -- a character's picture: her avatar, else her face (slot 1), else her first reference
  select r ->> 'url' into face
  from jsonb_array_elements(rows_) g, jsonb_array_elements(g -> 'rows') r
  where g ->> 't' = 'character_assets'
  order by (r ->> 'slot')::int nulls last, (r ->> 'sort')::int nulls last
  limit 1;
  insert into public.trash_items (user_id, kind, label, thumb, count, payload)
  values (
    p_user,
    p_kind,
    left(coalesce(nullif(p_label, ''), r0 ->> 'name', r0 ->> 'label', r0 ->> 'description', ''), 200),
    coalesce(p_thumb, r0 ->> 'avatar_url', r0 ->> 'url', face),
    jsonb_array_length(roots),
    jsonb_build_object('v', 1, 'tables', rows_, 'nulls', nulls_)
  );
  execute format('delete from %s x where x.id = any($1::%s[]) and x.user_id = $2', t, idtype) using ids, p_user;
  return roots;
end $$;

-- one row back; a known clash gets a second try (a reference whose slot is taken → an extra; a Saved folder whose name is
-- taken → "… (restored)"; a character whose agency name is taken → without her agency names). → inserted?
create or replace function public.trash_put_back(t regclass, r jsonb)
returns boolean
language plpgsql
set search_path = public, pg_temp
as $$
begin
  begin
    execute format('insert into %s overriding system value select * from jsonb_populate_record(null::%s, $1)', t, t) using r;
    return true;
  exception when unique_violation then
    if t = 'public.character_assets'::regclass then
      r := r || jsonb_build_object('slot', null, 'is_default', false);
    elsif t = 'public.saved_folders'::regclass then
      r := r || jsonb_build_object('name', left(r ->> 'name', 68) || ' (restored)');
    elsif t = 'public.characters'::regclass then
      r := r || jsonb_build_object('agency_names', '[]'::jsonb);
    else
      return false;
    end if;
  when foreign_key_violation or check_violation or not_null_violation then
    return false;
  end;
  begin
    execute format('insert into %s overriding system value select * from jsonb_populate_record(null::%s, $1)', t, t) using r;
    return true;
  exception when unique_violation or foreign_key_violation or check_violation or not_null_violation then
    return false;
  end;
end $$;

create or replace function public.trash_restore(p_user uuid, p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  it public.trash_items;
  g jsonb;
  r jsonb;
  n jsonb;
  t regclass;
  idtype text;
  coltype text;
  first boolean := true;
  restored int := 0;
  skipped int := 0;
begin
  select * into it from public.trash_items where id = p_id and user_id = p_user for update;
  if not found then
    return null;
  end if;
  for g in select * from jsonb_array_elements(it.payload -> 'tables') loop
    t := (g ->> 't')::regclass;
    for r in select * from jsonb_array_elements(g -> 'rows') loop
      if public.trash_put_back(t, r) then
        if first then restored := restored + 1; end if;
      elsif first then
        skipped := skipped + 1;
      end if;
    end loop;
    first := false;
  end loop;
  -- the references the delete cleared, back where they are still empty and their row still exists
  for n in select * from jsonb_array_elements(it.payload -> 'nulls') loop
    t := (n ->> 't')::regclass;
    select format_type(atttypid, atttypmod) into idtype from pg_attribute where attrelid = t and attname = 'id';
    select format_type(atttypid, atttypmod) into coltype from pg_attribute where attrelid = t and attname = n ->> 'col';
    begin
      execute format(
        'update %1$s x set %2$I = (p ->> 1)::%3$s from jsonb_array_elements($1) p where x.id = (p ->> 0)::%4$s and x.%2$I is null',
        t, n ->> 'col', coltype, idtype
      ) using n -> 'pairs';
    exception when foreign_key_violation or unique_violation then
      null; -- its parent did not come back
    end;
  end loop;
  delete from public.trash_items where id = p_id;
  return jsonb_build_object('restored', restored, 'skipped', skipped, 'kind', it.kind);
end $$;

revoke all on function public.trash_collect(regclass, text[], int, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.trash_delete(uuid, text, text, text[], text, text) from public, anon, authenticated;
revoke all on function public.trash_put_back(regclass, jsonb) from public, anon, authenticated;
revoke all on function public.trash_restore(uuid, uuid) from public, anon, authenticated;
grant execute on function public.trash_delete(uuid, text, text, text[], text, text) to service_role;
grant execute on function public.trash_restore(uuid, uuid) to service_role;

commit;

-- 30 days, then final (a new schedule by the same name replaces the old one)
select cron.schedule('purge-trash', '17 4 * * *',
  $$delete from public.trash_items where deleted_at < now() - interval '30 days'$$);

-- PostgREST sees the new functions at once
notify pgrst, 'reload schema';

-- Check: select jobname, schedule, active from cron.job where jobname = 'purge-trash';
--        select kind, count(*) from public.trash_items group by 1;
