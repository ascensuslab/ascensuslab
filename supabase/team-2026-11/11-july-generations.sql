-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on "apply"
-- APPLIED 2026-11-05 19:08:50Z by Fable on Daniel's "idk delete those generations": 20 rows deleted, 0 left; the files untouched.
-- team-2026-11 · 11 · the 20 generations of the deleted July-2026 gmail login (folded into `daniel` by 07 on 2026-11-05) are deleted —
-- Daniel, 2026-11-05 19:0xZ: "idk delete those generations". Their storage paths carry that login's id (6458becc…), which is recorded
-- nowhere else, so the own-file rule (OF1) could never count them as daniel's inputs; they were display-only. Dry run: 20 rows, made
-- 2026-07-06 … 07-07, 0 saved_items point at them. Rows only — the files in the bucket are NOT touched (originals are sacred). Guarded
-- on the count; idempotent (a second run deletes 0).
begin;
do $$
declare n bigint;
begin
  select count(*) into n from public.generations g
   where g.user_id = (select id from auth.users where email = 'daniel.bartolic@gmail.com')
     and split_part(coalesce(g.image_urls[1], ''), '/', 5) = '6458becc-d799-4328-9264-f42dce270250';
  if n > 20 then raise exception 'more rows than the dry run counted (%): stopped', n; end if;
  delete from public.generations g
   where g.user_id = (select id from auth.users where email = 'daniel.bartolic@gmail.com')
     and split_part(coalesce(g.image_urls[1], ''), '/', 5) = '6458becc-d799-4328-9264-f42dce270250';
  get diagnostics n = row_count;
  raise notice '% July generation row(s) deleted', n;
end $$;
commit;
