-- Phase AI: several named Atlas keys per account, one active (2026-09-26, Daniel: "keys will change
-- regularly — add multiple keys, custom names, toggle the active one in Costs; content shows which key
-- made it, a deleted key still shows its name and last four").
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — or applied by Fable through the
-- Management API on Daniel's word.
--
-- Before: atlas_keys had ONE row per user (user_id = primary key). After: a row per key —
--   id (pk) · user_id · name · key_ciphertext · key_last4 · active · created_at · updated_at · deleted_at
-- deleted_at = a soft delete: the ciphertext is blanked by the route, the name + last4 stay so old
-- videos can still say "Work key ····99ee (deleted)". Exactly one ACTIVE, undeleted key per user
-- (partial unique index). generations.atlas_key_id remembers the key a Wan video ran on (the row's
-- params also snapshot name + last4, so attribution survives anything).
-- Existing rows: kept as they are and become the account's one active key named "Atlas key".
-- No RLS/grant change: writes stay in the service-role routes scoped by user_id.
-- Idempotent: a second run changes nothing.

alter table public.atlas_keys add column if not exists id uuid not null default gen_random_uuid();
alter table public.atlas_keys add column if not exists name text not null default 'Atlas key';
alter table public.atlas_keys add column if not exists active boolean not null default true;
alter table public.atlas_keys add column if not exists deleted_at timestamptz;

do $$
begin
  -- the old primary key (user_id) → primary key on id
  if exists (select 1 from pg_constraint where conname = 'atlas_keys_pkey'
             and conrelid = 'public.atlas_keys'::regclass
             and pg_get_constraintdef(oid) like '%(user_id)%') then
    alter table public.atlas_keys drop constraint atlas_keys_pkey;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'atlas_keys_pkey'
                 and conrelid = 'public.atlas_keys'::regclass) then
    alter table public.atlas_keys add constraint atlas_keys_pkey primary key (id);
  end if;
end $$;

create index if not exists atlas_keys_user_idx on public.atlas_keys (user_id) where deleted_at is null;
create unique index if not exists atlas_keys_one_active on public.atlas_keys (user_id)
  where active and deleted_at is null;

alter table public.generations add column if not exists atlas_key_id uuid references public.atlas_keys (id) on delete set null;
create index if not exists generations_atlas_key_idx on public.generations (atlas_key_id) where atlas_key_id is not null;

comment on column public.atlas_keys.name is 'The user''s own label for the key (Costs › Keys).';
comment on column public.atlas_keys.active is 'The key Wan submits on. Exactly one active undeleted key per user (atlas_keys_one_active).';
comment on column public.atlas_keys.deleted_at is 'Soft delete: ciphertext blanked, name + last4 kept for attribution of old videos.';
comment on column public.generations.atlas_key_id is 'The Atlas key a Wan video ran on (params.atlasKey snapshots name + last4 too).';

-- Check:
--   select user_id, id, name, key_last4, active, deleted_at from public.atlas_keys order by user_id, created_at;
