-- FOR DANIEL TO REVIEW AND RUN (the Supabase SQL editor) — or Fable applies it on "apply".
-- (PITR is OFF on the project: confirm a backup in the dashboard first.)
-- phase-bs · provider keys per user — Atlas Cloud, OpenRouter, RunPod in one table (PK1, 2026-10-30 — docs/PROVIDER_KEYS.md;
-- Daniel: "cant we make runpod/atlas/openrouter all be through private keys so we can easily change these, like any user can
-- add their own keys" → "go"; no app-level key, no app fallback — every cost sits with the account that spent it).
--
-- What it does (one transaction; idempotent — a second run finds the view and changes nothing):
--   1. renames the table atlas_keys → provider_keys (phase-z3 + phase-ai). Rows, ids, the ciphertexts, RLS, the grants and
--      the foreign key generations.atlas_key_id all follow the table's OID: nothing is copied, no row changes meaning.
--      Its constraints and its plain index take the new name (provider_keys_pkey, provider_keys_user_id_fkey,
--      provider_keys_user_idx).
--   2. adds `provider` (text, not null, default 'atlas', one of atlas · openrouter · runpod) — every existing row is an
--      Atlas key — and `extra` (jsonb object, not null, default '{}'): what a key carries besides itself, never secret.
--      RunPod: { "endpoints": { "<runpod.json worker id>": "<the account's endpoint id>" } } — the user's endpoint per
--      worker (a second worker = one more entry, no migration). Atlas and OpenRouter keys keep '{}'.
--   3. the one-active rule becomes per provider: provider_keys_one_active (user_id, provider) where active and not
--      deleted; the old atlas_keys_one_active (user_id) is dropped.
--   4. a TRANSITIONAL view public.atlas_keys over the Atlas rows (security_invoker, auto-updatable, service role only):
--      the code deployed before PK1 reads and writes `atlas_keys` by name, so it keeps working between this file and the
--      deploy that reads provider_keys (the app AND the Trigger.dev worker — both deploy after this file). It is dropped
--      in phase-bt (PK1 F), once both deploys are live.
-- RLS stays on with zero policies: browsers can neither read nor write a key under any condition; every access is the
-- service role scoped by user_id (src/lib/providerKeyStore.ts). Encryption is unchanged (AES-256-GCM with
-- ATLAS_KEY_SECRET, which keeps its name and now decrypts every stored provider key).
-- On this project (Ascensus Lab, 2026-10-30) the table holds 0 rows.
begin;

-- 1 · the rename (only while atlas_keys is still the TABLE and provider_keys does not exist yet)
do $$
begin
  if exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
             where n.nspname = 'public' and c.relname = 'atlas_keys' and c.relkind = 'r')
     and to_regclass('public.provider_keys') is null then
    alter table public.atlas_keys rename to provider_keys;
  end if;
  if exists (select 1 from pg_constraint where conname = 'atlas_keys_pkey' and conrelid = to_regclass('public.provider_keys')) then
    alter table public.provider_keys rename constraint atlas_keys_pkey to provider_keys_pkey; -- renames its index too
  end if;
  if exists (select 1 from pg_constraint where conname = 'atlas_keys_user_id_fkey' and conrelid = to_regclass('public.provider_keys')) then
    alter table public.provider_keys rename constraint atlas_keys_user_id_fkey to provider_keys_user_id_fkey;
  end if;
end $$;
alter index if exists public.atlas_keys_user_idx rename to provider_keys_user_idx;

-- 2 · the provider and what a key carries besides itself
alter table public.provider_keys add column if not exists provider text not null default 'atlas';
alter table public.provider_keys add column if not exists extra jsonb not null default '{}'::jsonb;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'provider_keys_provider_check' and conrelid = 'public.provider_keys'::regclass) then
    alter table public.provider_keys add constraint provider_keys_provider_check check (provider in ('atlas', 'openrouter', 'runpod'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'provider_keys_extra_object' and conrelid = 'public.provider_keys'::regclass) then
    alter table public.provider_keys add constraint provider_keys_extra_object check (jsonb_typeof(extra) = 'object');
  end if;
end $$;

-- 3 · one active undeleted key per (user, provider)
create unique index if not exists provider_keys_one_active on public.provider_keys (user_id, provider)
  where active and deleted_at is null;
drop index if exists public.atlas_keys_one_active;

-- RLS on, zero policies, the service role only (re-stated; the rename kept all of it)
alter table public.provider_keys enable row level security;
revoke all on public.provider_keys from anon, authenticated;
grant all on public.provider_keys to service_role;

comment on table public.provider_keys is 'Per-user provider API keys (Atlas Cloud · OpenRouter · RunPod), AES-256-GCM-encrypted by the app (ATLAS_KEY_SECRET) before they are stored. RLS on, no policies: service role only (src/lib/providerKeyStore.ts). Was atlas_keys until phase-bs.';
comment on column public.provider_keys.provider is 'Whose key: atlas · openrouter · runpod (src/lib/providers.ts). Exactly one active undeleted key per (user, provider) — provider_keys_one_active.';
comment on column public.provider_keys.extra is 'What the key carries besides itself, never secret. RunPod: { "endpoints": { "<worker id>": "<endpoint id>" } }; others {}.';
comment on column public.provider_keys.name is 'The user''s own label for the key (Costs › Keys).';
comment on column public.provider_keys.active is 'The key the provider''s calls run on. Exactly one active undeleted key per (user, provider) (provider_keys_one_active).';
comment on column public.provider_keys.deleted_at is 'Soft delete: ciphertext blanked, name + last4 (and extra) kept for attribution of old rows.';
comment on column public.generations.atlas_key_id is 'The Atlas key (provider_keys.id) a row ran on (params.atlasKey snapshots name + last4 too).';

-- 4 · the transitional view (dropped in phase-bt): the Atlas rows under the old name, for the code deployed before PK1.
-- Auto-updatable (one table, plain columns): an INSERT through it takes provider's default ('atlas'); WITH CHECK OPTION
-- keeps every write through it on an Atlas row. security_invoker: the base table's RLS and grants apply to the caller.
create or replace view public.atlas_keys with (security_invoker = true) as
  select id, user_id, name, key_ciphertext, key_last4, active, created_at, updated_at, deleted_at
  from public.provider_keys
  where provider = 'atlas'
  with cascaded check option;
revoke all on public.atlas_keys from public, anon, authenticated;
grant all on public.atlas_keys to service_role;
comment on view public.atlas_keys is 'TRANSITIONAL (phase-bs → dropped in phase-bt): the Atlas rows of provider_keys under the old table name, for the code deployed before PK1.';

-- PostgREST's schema cache (the renamed table, the new columns, the view)
notify pgrst, 'reload schema';

commit;

-- Check after running (read-only):
--   select provider, count(*), count(*) filter (where active and deleted_at is null) as active from public.provider_keys group by 1;
--   select indexname, indexdef from pg_indexes where schemaname = 'public' and tablename = 'provider_keys' order by 1;
--   select conname, pg_get_constraintdef(oid) from pg_constraint where conrelid = 'public.provider_keys'::regclass order by 1;
--   select conname, pg_get_constraintdef(oid) from pg_constraint where conname = 'generations_atlas_key_id_fkey'; -- → provider_keys(id)
--   select relname, relkind, relrowsecurity from pg_class where relname in ('provider_keys', 'atlas_keys');    -- r + t · v
--   select table_name, grantee, string_agg(privilege_type, ',' order by privilege_type) from information_schema.role_table_grants
--     where table_schema = 'public' and table_name in ('provider_keys', 'atlas_keys') group by 1, 2 order by 1, 2;
--   select count(*) from pg_policies where tablename = 'provider_keys';                                        -- 0
