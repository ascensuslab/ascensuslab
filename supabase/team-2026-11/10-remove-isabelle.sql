-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on "apply"
-- APPLIED 2026-11-05 11:21:09Z by Fable on Daniel's "yes delete her": Isabelle deleted; the team holds 5 characters (Anna Lush, Aria, elena/valentine, Ember, Katzu).
-- team-2026-11 · 10 · the stub character "Isabelle" (afd2bfe1…, made 2026-09-25 on the old daniel account: 1 picture, 1 video, no
-- avatar, nothing since; into admin on 11-04, into the team by 08) is deleted — Daniel, 2026-11-05 11:2xZ: "yes delete her". Her asset
-- row and agency-name link cascade; her one generation loses the character (ON DELETE SET NULL) and stays in History; the picture file in
-- storage is NOT touched (originals are sacred). Guarded: ≤ 1 generation, else the run stops. Idempotent.
begin;
do $$
declare c uuid := (select id from public.characters where left(id::text, 8) = 'afd2bfe1' and name = 'Isabelle' and user_id = (select id from auth.users where email = 'team@ascensuslab.com'));
begin
  if c is null then raise notice 'Isabelle is not there — nothing to do'; return; end if;
  if (select count(*) from public.generations g where g.character_id = c) > 1 then raise exception 'Isabelle has more than 1 generation — stopped'; end if;
  delete from public.characters where id = c;
  raise notice 'Isabelle % deleted', c;
end $$;
commit;
