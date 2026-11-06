-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on "apply"
-- NOT APPLIED YET. The APPLIED line goes above this one. Runs AFTER supabase/phase-cf-character-lora.sql (it writes its columns).
-- team-2026-11 · 13 · her Krea 2 LoRA on the four characters the team has LoRA files for (K2, 2026-11-06 — opus5-changes/2026-11-06-krea2/
-- PLAN.md decision 7; docs/changes/2026-11-06-krea2-lora.md). Daniel, 2026-11-06: "the goal is to just put Anna and … Katzu" → "only the
-- character LoRAs that are available" — the four are BAKED into the Krea 2 worker's image (src/lib/krea2Loras.ts mirrors its
-- workflow/loras.json), so the live check needs no page:
--   Anna Lush        bb767d08-7ecf-48e6-995b-06ff2ac7f056 → lora_name 'anna_lush', strength 1, trigger 'anna lush'
--   Katzu            d280a78b-e435-49f6-85c1-67c5633ce1b1 → lora_name 'katzu',     strength 1, trigger 'ariaof'
--   Aria             6605cdb1-c139-434e-a688-2f6b99f9665a → lora_name 'aria',      strength 1, trigger 'ariaof'
--   elena/valentine  b990f6fe-fa50-4ce7-a401-861e0102e6e4 → lora_name 'elena',     strength 1, trigger 'elena valentine'
-- Ember (and any other character) untouched: no LoRA → Krea 2 is not offered for her.
-- Guarded: the four ids must all be there (count = 4) and phase-cf's columns must exist, else the run stops and writes nothing. A
-- character that already has a LoRA keeps it (only lora_name is null is written — a choice made on her page since is never undone).
-- Prints what it set (RAISE NOTICE). Rows only — nothing else. Idempotent: a second run changes 0.
-- Dry run first (read only):
--   select id, name, lora_name, lora_strength, lora_trigger from public.characters
--    where id in ('bb767d08-7ecf-48e6-995b-06ff2ac7f056', 'd280a78b-e435-49f6-85c1-67c5633ce1b1',
--                 '6605cdb1-c139-434e-a688-2f6b99f9665a', 'b990f6fe-fa50-4ce7-a401-861e0102e6e4') order by name;   -- 4 rows, lora_* null

begin;
do $$
declare
  n bigint;
  done bigint := 0;
  r record;
begin
  if (select count(*) from information_schema.columns
       where table_schema = 'public' and table_name = 'characters' and column_name in ('lora_name', 'lora_strength', 'lora_trigger')) <> 3 then
    raise exception 'the lora_* columns are not there — run supabase/phase-cf-character-lora.sql first; nothing was written';
  end if;
  select count(*) into n from public.characters
   where id in ('bb767d08-7ecf-48e6-995b-06ff2ac7f056', 'd280a78b-e435-49f6-85c1-67c5633ce1b1',
                '6605cdb1-c139-434e-a688-2f6b99f9665a', 'b990f6fe-fa50-4ce7-a401-861e0102e6e4');
  if n <> 4 then
    raise exception '% of the 4 characters found (Anna Lush, Katzu, Aria, elena/valentine) — stopped; nothing was written', n;
  end if;

  -- only a character without a LoRA is written (plpgsql plans this statement when it is reached — after the column check above)
  for r in
    update public.characters c
       set lora_name = v.lora_name, lora_strength = v.lora_strength, lora_trigger = v.lora_trigger, updated_at = now()
      from (values
        ('bb767d08-7ecf-48e6-995b-06ff2ac7f056'::uuid, 'anna_lush'::text, 1::numeric, 'anna lush'::text),
        ('d280a78b-e435-49f6-85c1-67c5633ce1b1'::uuid, 'katzu'::text, 1::numeric, 'ariaof'::text),
        ('6605cdb1-c139-434e-a688-2f6b99f9665a'::uuid, 'aria'::text, 1::numeric, 'ariaof'::text),
        ('b990f6fe-fa50-4ce7-a401-861e0102e6e4'::uuid, 'elena'::text, 1::numeric, 'elena valentine'::text)
      ) as v (id, lora_name, lora_strength, lora_trigger)
     where c.id = v.id and c.lora_name is null
    returning c.name, c.lora_name, c.lora_strength, c.lora_trigger
  loop
    done := done + 1;
    raise notice '% → % (strength %, trigger "%")', r.name, r.lora_name, r.lora_strength, r.lora_trigger;
  end loop;
  raise notice '% character(s) given their LoRA (the rest of the four already had one)', done;
end $$;
commit;

-- Verify (read only):
--   select name, lora_name, lora_strength, lora_trigger from public.characters where lora_name is not null order by name;
--     -- Anna Lush anna_lush 1 anna lush · Aria aria 1 ariaof · elena/valentine elena 1 elena valentine · Katzu katzu 1 ariaof
--   select count(*) from public.characters where lora_name is null;   -- the rest (Ember among them)
