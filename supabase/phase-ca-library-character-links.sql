-- FOR DANIEL TO REVIEW AND RUN — phase-ca (2026-11-05): the Library's character folders — which pictures are linked to which
-- APPLIED 2026-11-05 12:21:45Z by Fable on Daniel's "apply" (12:21Z): the table (0 rows), RLS on, 0 policies, the pkey + the (user_id, character_id) index; the daily backup COMPLETED 01:18Z confirmed first.
-- character (LB3). NOT APPLIED YET: Fable applies it on Daniel's "apply", on the production project (ufjvirqpzggpmxshkssd),
-- after confirming a daily backup (PITR is off). The APPLIED line above.
-- Idempotent: safe to run twice. Rollback: supabase/phase-ca-library-character-links-rollback.sql.
--
-- Daniel, 2026-11-05: "most importantly, we have character linked clothing. So we have like clothing linked to Anna … by
-- default there's a clothing directory that is linked to character, and then you can add from everything to those
-- characters, and it also should display there … the model directories come first, and under them it's everything."
-- The Library page shows each character's folder first (her linked pictures + her ★ default outfit), then Everything. A link
-- is a row BESIDE the picture: the picture's path and kind never change (the Studio's pickers, the agent's tools and the R2
-- prefixes read them). Written by POST /api/wardrobe/links, read by GET /api/wardrobe (src/lib/wardrobeLinks.ts). The code
-- tolerates the table missing (the links read as none; a link write answers 503 in words) until this runs.
-- Service-role only: RLS on, no policies (the Library reads and writes through the routes) — LB2's wardrobe_uses idiom.
--
-- Rows: one per (picture, character). A picture removed from the Library → its links go; a character deleted → hers go.
-- No backfill: a character's default outfit (characters.default_outfit_id) is in her folder without a row (read live).

begin;

create table if not exists public.wardrobe_character_items (
  item_id      uuid not null references public.wardrobe_items(id) on delete cascade,
  character_id uuid not null references public.characters(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  added_by     uuid,
  added_at     timestamptz not null default now(),
  primary key (item_id, character_id)
);

-- a character's folder (GET /api/wardrobe?character=) and the account's one read of its links
create index if not exists wardrobe_character_items_user_character_idx on public.wardrobe_character_items (user_id, character_id);

alter table public.wardrobe_character_items enable row level security;
-- no policies on purpose: the service role writes and reads; the browser never touches it.

grant select, insert, delete on public.wardrobe_character_items to service_role;

comment on table public.wardrobe_character_items is
  'phase-ca (LB3, 2026-11-05): the Library pictures linked to a character (her folder = these + her default outfit). user_id = the account, added_by = the person. Service role only.';

commit;

-- Verify:
--   select count(*) from public.wardrobe_character_items;                                         -- 0 right after
--   select relrowsecurity from pg_class where oid = 'public.wardrobe_character_items'::regclass;   -- t
--   select count(*) from pg_policies where tablename = 'wardrobe_character_items';                 -- 0
--   select indexname from pg_indexes where tablename = 'wardrobe_character_items' order by 1;      -- the pkey + the (user_id, character_id) index
