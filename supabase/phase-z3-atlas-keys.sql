-- ⚠️ FOR DANIEL TO REVIEW AND RUN (Supabase SQL editor)
-- Phase Z3 — bring-your-own Atlas key for Carousels.
--
-- One row per user: their Atlas Cloud API key, AES-256-GCM-encrypted by the
-- app with the ATLAS_KEY_SECRET env var BEFORE it is stored — the database
-- never sees the plaintext. key_last4 exists only so the UI can show
-- "ends in …x4f2".
--
-- SECURITY MODEL: RLS is enabled and there are deliberately NO policies —
-- browsers can neither read nor write this table under any condition. Every
-- access goes through our API routes with the service role, always scoped
-- .eq('user_id', ...). The explicit REVOKEs are belt and braces.

create table if not exists public.atlas_keys (
  user_id        uuid primary key references auth.users (id) on delete cascade,
  key_ciphertext text not null,
  key_last4      text not null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

alter table public.atlas_keys enable row level security;

revoke all on public.atlas_keys from anon, authenticated;
grant all on public.atlas_keys to service_role;
