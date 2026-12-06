-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on "apply".
-- APPLIED 2026-12-05 by Daniel on the production project (ufjvirqpzggpmxshkssd). The app reads `left` since TR1b.
-- TR1 · 2026-12-05 · a Trash restore keeps what could not come back. docs/changes/2026-12-05-trash-restore-keeps-what-failed.md.
-- Needs 2026-11-25-trash.sql (and 2026-11-27-trash-owner-final.sql: the table list below keeps 'workflow_presets').
--
-- The defect (2026-11-25-trash.sql): trash_restore put back what it could, counted the rest as "skipped", then deleted the
-- Trash row WITH the skipped rows still in it — gone for good. It happens whenever a row's parent is not there (yet):
--   (a) saves removed from "Anna/walking" (Trash row R1), then the folder deleted (R2); R1 restored first → every save fails
--       on its folder, R1 deleted; R2 brings the folder back empty.
--   (b) A/B deleted, then A deleted; B restored first → B, its subfolders and its saves lost.
--   (c) a character's folder restored after she got a new one → the one-folder-per-character index refused it, the
--       "(restored)" retry kept the character_id → the whole tree lost.
--   (d) a folder whose "… (restored)" name is taken too → lost the same way.
-- And trash_delete copied the rows in statements before its delete: a save committed in between was deleted with its
-- folder (cascade) and never copied.
--
-- What changes (three functions re-created, same signatures, same answers + one field):
--   1. trash_restore deletes the Trash row only when everything came back; else the row stays, its payload rewritten to
--      exactly the rows that failed (parents first, as before) and the set-null references that point at them. A later
--      restore — once the parent is back — brings them. The answer gains `left` (rows still in the Trash; 0 = row gone).
--      The references whose parent did come back are set now (before: one missing parent made its whole group fail).
--   2. trash_put_back: a Saved folder whose name is taken comes back as "… (restored)", "… (restored 2)", … (the first
--      free one); one whose character already has a folder comes back as an ordinary folder (character_id null — the
--      check saved_folders_character_top allows null). A row that is already there (same id), or a save whose same
--      pointer is already in that folder, counts as back (nothing is missing) — so such a Trash row can still empty.
--   3. trash_delete locks the rows first (FOR UPDATE: the roots, then everything the delete takes, until no new row turns
--      up) — a save, a subfolder or a reference can no longer slip in between the copy and the delete.
-- Every other behaviour is the one of 2026-11-25 (+ workflow_presets of 2026-11-27).
-- Idempotent: create or replace only; a second run changes nothing. No data is touched.
-- To take it back: re-run the three function bodies of 2026-11-25-trash.sql, then 2026-11-27-trash-owner-final.sql.

begin;

do $$
begin
  if to_regclass('public.trash_items') is null then
    raise exception 'public.trash_items not found — run 2026-11-25-trash.sql first';
  end if;
end $$;

-- ── 3 · the delete, locked ─────────────────────────────────────────────────────────────────────────────────────────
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
  grp jsonb;
  gt regclass;
  gtype text;
  keys text[];
  prev_keys text[];
  rounds int := 0;
  n int;
begin
  if p_table not in ('wardrobe_items', 'characters', 'character_assets', 'saved_folders', 'saved_items', 'workflow_presets') then
    raise exception 'trash: % is not a table the Trash takes', p_table;
  end if;
  t := ('public.' || p_table)::regclass;
  select format_type(atttypid, atttypmod) into idtype from pg_attribute where attrelid = t and attname = 'id';
  -- the roots, locked (TR1): nothing new can be put under them (an insert's foreign-key check waits on this lock)
  execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from (select * from %s y where y.id = any($1::%s[]) and y.user_id = $2 order by y.id for update) x', t, idtype)
    into roots using p_ids, p_user;
  if jsonb_array_length(roots) = 0 then
    return roots;
  end if;
  select array_agg(r ->> 'id') into ids from jsonb_array_elements(roots) r;
  -- what the delete takes, then every row of it locked, then collected again — until a collect finds no new row: then
  -- every row the cascade will reach is locked and is in the copy
  loop
    rows_ := jsonb_build_array(jsonb_build_object('t', t::text, 'rows', roots));
    nulls_ := '[]'::jsonb;
    select c.p_rows, c.p_nulls into rows_, nulls_ from public.trash_collect(t, ids, 0, rows_, nulls_) c;
    select array_agg((g2 ->> 't') || ':' || (r ->> 'id') order by (g2 ->> 't') || ':' || (r ->> 'id')) into keys
      from jsonb_array_elements(rows_) g2, jsonb_array_elements(g2 -> 'rows') r
     where r ? 'id';
    exit when keys is not distinct from prev_keys;
    rounds := rounds + 1;
    if rounds > 20 then
      raise exception 'trash: the rows under % kept changing — try again', p_table;
    end if;
    for grp in select * from jsonb_array_elements(rows_) offset 1 loop
      gt := (grp ->> 't')::regclass;
      select format_type(atttypid, atttypmod) into gtype from pg_attribute where attrelid = gt and attname = 'id' and not attisdropped;
      continue when gtype is null;  -- a child without an id: a leaf, its parent is locked
      execute format('select count(*) from (select 1 from %s y where y.id = any($1::%s[]) order by y.id for update) z', gt, gtype)
        into n using (select array_agg(r ->> 'id') from jsonb_array_elements(grp -> 'rows') r);
    end loop;
    prev_keys := keys;
  end loop;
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

-- ── 2 · one row back ───────────────────────────────────────────────────────────────────────────────────────────────
-- one row back; a known clash gets a second try (a reference whose slot is taken → an extra; a Saved folder whose name is
-- taken → "… (restored)", "… (restored 2)", … the first free one, and one whose character already has a folder → an
-- ordinary folder; a character whose agency name is taken → without her agency names). A row already there (same id), or a
-- save whose pointer is already in that folder, counts as back. → back?
create or replace function public.trash_put_back(t regclass, r jsonb)
returns boolean
language plpgsql
set search_path = public, pg_temp
as $$
declare
  idtype text;
  there boolean;
  base text;
  cand text;
  sfx text;
  k int;
begin
  begin
    execute format('insert into %s overriding system value select * from jsonb_populate_record(null::%s, $1)', t, t) using r;
    return true;
  exception when unique_violation then
    -- the very row is there already (restored by another way): nothing is missing
    select format_type(atttypid, atttypmod) into idtype from pg_attribute where attrelid = t and attname = 'id' and not attisdropped;
    if idtype is not null and r ? 'id' then
      execute format('select exists (select 1 from %s x where x.id = ($1)::%s)', t, idtype) into there using r ->> 'id';
      if there then
        return true;
      end if;
    end if;
    if t = 'public.saved_items'::regclass then
      -- a save's only other unique keys are (user, folder, item, picture) and (user, folder, output): the same pointer is
      -- in that folder already
      return true;
    elsif t = 'public.character_assets'::regclass then
      r := r || jsonb_build_object('slot', null, 'is_default', false);
    elsif t = 'public.saved_folders'::regclass then
      -- (c) her character has a folder already → this one comes back as an ordinary folder (a free folder may be anywhere)
      if r ->> 'character_id' is not null
         and exists (select 1 from public.saved_folders o where o.character_id = (r ->> 'character_id')::uuid) then
        r := r || jsonb_build_object('character_id', null);
      end if;
      -- (d) its name, or the first free "… (restored)", "… (restored 2)", … among its siblings (≤ 80 characters)
      base := r ->> 'name';
      k := 0;
      loop
        if k = 0 then
          cand := base;
        elsif k = 1 then
          cand := left(base, 68) || ' (restored)';
        else
          sfx := ' (restored ' || k || ')';
          cand := left(base, 80 - length(sfx)) || sfx;
        end if;
        exit when not exists (
          select 1 from public.saved_folders s
           where s.user_id = (r ->> 'user_id')::uuid
             and coalesce(s.parent_id, '00000000-0000-0000-0000-000000000000'::uuid)
               = coalesce((r ->> 'parent_id')::uuid, '00000000-0000-0000-0000-000000000000'::uuid)
             and lower(s.name) = lower(cand)
        );
        k := k + 1;
        if k > 999 then
          return false;
        end if;
      end loop;
      r := r || jsonb_build_object('name', cand);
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

-- ── 1 · the restore keeps what failed ──────────────────────────────────────────────────────────────────────────────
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
  failed jsonb;                       -- this group's rows that did not come back
  left_tables jsonb := '[]'::jsonb;   -- what stays in the Trash (parents first)
  left_nulls jsonb := '[]'::jsonb;
  left_ids text[] := '{}';            -- the ids of the rows that stay (the parents of the references kept)
  left_rows int := 0;
  pairs_now jsonb;
  pairs_keep jsonb;
begin
  select * into it from public.trash_items where id = p_id and user_id = p_user for update;
  if not found then
    return null;
  end if;
  for g in select * from jsonb_array_elements(it.payload -> 'tables') loop
    t := (g ->> 't')::regclass;
    failed := '[]'::jsonb;
    for r in select * from jsonb_array_elements(g -> 'rows') loop
      if public.trash_put_back(t, r) then
        if first then restored := restored + 1; end if;
      else
        if first then skipped := skipped + 1; end if;
        failed := failed || jsonb_build_array(r);
        if r ? 'id' then left_ids := left_ids || (r ->> 'id'); end if;
      end if;
    end loop;
    -- the first group stays even when empty: it is the roots (`restored` / `skipped` count them on the next restore too)
    if first or jsonb_array_length(failed) > 0 then
      left_tables := left_tables || jsonb_build_array(jsonb_build_object('t', g ->> 't', 'rows', failed));
      left_rows := left_rows + jsonb_array_length(failed);
    end if;
    first := false;
  end loop;
  -- the references the delete cleared, back where they are still empty and their row still exists; the ones whose parent
  -- stays in the Trash are kept for the next restore
  for n in select * from jsonb_array_elements(it.payload -> 'nulls') loop
    t := (n ->> 't')::regclass;
    select coalesce(jsonb_agg(p) filter (where not ((p ->> 1) = any(left_ids))), '[]'::jsonb),
           coalesce(jsonb_agg(p) filter (where (p ->> 1) = any(left_ids)), '[]'::jsonb)
      into pairs_now, pairs_keep
      from jsonb_array_elements(n -> 'pairs') p;
    if jsonb_array_length(pairs_keep) > 0 then
      left_nulls := left_nulls || jsonb_build_array(n || jsonb_build_object('pairs', pairs_keep));
    end if;
    continue when jsonb_array_length(pairs_now) = 0;
    select format_type(atttypid, atttypmod) into idtype from pg_attribute where attrelid = t and attname = 'id';
    select format_type(atttypid, atttypmod) into coltype from pg_attribute where attrelid = t and attname = n ->> 'col';
    begin
      execute format(
        'update %1$s x set %2$I = (p ->> 1)::%3$s from jsonb_array_elements($1) p where x.id = (p ->> 0)::%4$s and x.%2$I is null',
        t, n ->> 'col', coltype, idtype
      ) using pairs_now;
    exception when foreign_key_violation or unique_violation then
      null; -- its parent did not come back
    end;
  end loop;
  if left_rows = 0 then
    delete from public.trash_items where id = p_id;
  else
    -- what failed stays, and only that: restore it again once its parent is back (or an owner deletes it for good)
    update public.trash_items
       set payload = it.payload || jsonb_build_object('tables', left_tables, 'nulls', left_nulls),
           count = case when skipped > 0 then skipped else left_rows end
     where id = p_id;
  end if;
  return jsonb_build_object('restored', restored, 'skipped', skipped, 'kind', it.kind, 'left', left_rows);
end $$;

revoke all on function public.trash_delete(uuid, text, text, text[], text, text) from public, anon, authenticated;
revoke all on function public.trash_put_back(regclass, jsonb) from public, anon, authenticated;
revoke all on function public.trash_restore(uuid, uuid) from public, anon, authenticated;
grant execute on function public.trash_delete(uuid, text, text, text[], text, text) to service_role;
grant execute on function public.trash_restore(uuid, uuid) to service_role;

commit;

-- PostgREST sees the new definitions at once
notify pgrst, 'reload schema';

-- Check: select position('left_tables' in pg_get_functiondef('public.trash_restore'::regproc)) > 0;   -- true
--        select position('workflow_presets' in pg_get_functiondef('public.trash_delete'::regproc)) > 0;  -- true
--        select kind, count(*) from public.trash_items group by 1;                                       -- unchanged
