-- FOR DANIEL TO REVIEW AND RUN — phase-cb (2026-11-05): the own-file rule's ALLOWLIST — the former owners whose content was moved
-- APPLIED 2026-11-05 18:49:35Z by Fable on Daniel's standing word ("just apply and push when ready"): the table, RLS on, 2 seed rows (the team ← admin, the team ← daniel); the July-2026 gmail login's id is recorded nowhere — its row waits; the daily backup COMPLETED 01:18Z confirmed first.
-- into an account (OF1 — docs/changes/2026-11-05-owner-ids-of1.md, docs/TEAM.md "Storage keys use the account's id").
-- NOT APPLIED YET: Fable applies it on Daniel's "apply", on the production project (ufjvirqpzggpmxshkssd), after confirming a daily
-- backup (PITR is off). The APPLIED line goes above this one.
-- Idempotent: safe to run twice (create if not exists; the seed is on conflict do nothing). Rollback:
-- supabase/phase-cb-account-file-owners-rollback.sql.
--
-- Why: content moved between accounts by SQL (team-2026-11/04: daniel → admin, 2026-11-04; 08 + 09: admin → the team, 2026-11-05)
-- keeps its ORIGINAL account id in every storage key — characters/<admin id>/…, wardrobe/<admin id>/…, uploads/<admin id>/…,
-- generations/<admin id>/… (some under daniel's id) — files never move (originals are sacred). Every ownership-by-path check compared
-- the key's id with the account running the request, so inside the team the character node refused "misc: reference 1 must be one of
-- your own files on our storage…", the llm node "Part 5 must be one of your own files…", and Prepare / Run / Upscale / the posters
-- failed for every moved picture and video.
-- The rule since OF1 (src/lib/storageOwners.ts): a file is the account's when its key root is uploads / generations / characters /
-- wardrobe and its second segment is the account's own id OR an owner_id of a row here for that account. An ALLOWLIST, not "every
-- seat": a seat's personal files never become the team's, and a person seated on two teams never carries one team's files into the
-- other. trending/ and trends/ stay everyone's. The app READS this table (one read per session check — cached 10 s —, per MCP call,
-- per workflow advance); it never writes it. The code tolerates the table missing (the rule = the account's own id alone, as before).
-- A FUTURE MOVE of content between accounts adds its row here in the same file that moves the rows: (the receiving account, the id
-- the moved keys carry, a note naming the file).
-- Service-role only: RLS on, no policies (the routes, the MCP and the worker read with the service role) — phase-by's grants idiom.

begin;

create table if not exists public.account_file_owners (
  account_id uuid not null references auth.users (id) on delete cascade,
  -- no foreign key on purpose: a former owner's login may be gone (the July gmail login was deleted by 07) while its files stay
  owner_id   uuid not null,
  note       text,
  added_at   timestamptz not null default now(),
  primary key (account_id, owner_id)
);

alter table public.account_file_owners enable row level security;
-- no policies on purpose: the service role reads; nobody writes but this kind of file.

revoke all on public.account_file_owners from anon, authenticated;
grant all on public.account_file_owners to service_role;

comment on table public.account_file_owners is
  'phase-cb (OF1, 2026-11-05): the own-file rule''s allowlist — (account, a former owner id whose content was moved into it): <root>/<owner_id>/… keys are the account''s files. Service role only.';

-- The seed — each row only where the account exists (a copy's replay of supabase/*.sql, without these logins, seeds nothing).
insert into public.account_file_owners (account_id, owner_id, note)
select v.account_id, v.owner_id, v.note
from (values
  ('561c2781-1ac1-4914-8501-82ccb4669f37'::uuid, '57ca70db-0fd8-4c77-aaf6-28ac44cef6bb'::uuid,
   'admin''s content moved in by 08/09, 2026-11-05'),
  ('561c2781-1ac1-4914-8501-82ccb4669f37'::uuid, '9834611f-1c9d-4374-b6cb-e2c761cec2c4'::uuid,
   'daniel''s 2026-09-25 content: into admin by 04 (11-04), into the team by 08/09')
) as v (account_id, owner_id, note)
where exists (select 1 from auth.users u where u.id = v.account_id)
on conflict (account_id, owner_id) do nothing;

-- NOT SEEDED — daniel's personal account (9834611f-…) ← the July-2026 gmail login (its 20 generations moved into daniel by 07, the
-- login deleted): its id is recorded in no file or log of the repo. Fable reads it (read-only) and adds the row by hand:
--   select split_part(coalesce(g.r2_prefix, substring(g.image_urls[1] from '^https?://[^/]+/(.*)$')), '/', 2) as path_owner, count(*)
--     from public.generations g
--    where g.user_id = '9834611f-1c9d-4374-b6cb-e2c761cec2c4'
--      and split_part(coalesce(g.r2_prefix, substring(g.image_urls[1] from '^https?://[^/]+/(.*)$')), '/', 2) <> g.user_id::text
--    group by 1;                                                     -- expected: one id, 20 rows
--   insert into public.account_file_owners (account_id, owner_id, note)
--   values ('9834611f-1c9d-4374-b6cb-e2c761cec2c4', '<that id>', 'the July-2026 gmail login''s 20 generations, moved into daniel by 07')
--   on conflict (account_id, owner_id) do nothing;

commit;

-- Verify:
--   select account_id, owner_id, note from public.account_file_owners order by added_at;          -- the two rows (the team ← admin, daniel)
--   select relrowsecurity from pg_class where oid = 'public.account_file_owners'::regclass;        -- t
--   select count(*) from pg_policies where tablename = 'account_file_owners';                       -- 0
--   the moved keys per account (read-only — every path owner but the account itself should be listed above):
--   select g.user_id as account, split_part(g.r2_prefix, '/', 2) as path_owner, count(*) from public.generations g
--    where g.r2_prefix is not null and split_part(g.r2_prefix, '/', 2) <> g.user_id::text group by 1, 2 order by 3 desc;
