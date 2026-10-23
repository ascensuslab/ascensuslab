-- Phase BH — MODEL PRICES: the public price list kept fresh in the database (2026-10-21, slice QP1;
-- opus5-changes/2026-10-21-quoted-prices/BRIEF.md §4; docs/MODELS.md "Quoted prices (QP1)"). Daniel, 2026-10-21: "we need
-- a way to update the prices regularly, because prices change … is there a way to get active prices or do we have to
-- calculate these things?"
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — or applied by Fable through the Management API on
-- Daniel's word ("apply"). Not applied by an agent. PITR is OFF on the project: confirm a backup in the dashboard
-- first. ONE transaction. It only ADDS one table (+ its RLS, grants); nothing existing is touched, nothing is dropped
-- or rewritten; a second run changes nothing (if-not-exists / drop-policy-if-exists everywhere).
--
--   model_prices   one row per model of the provider's PUBLIC pricing list (no key, no account: the list price after the
--                  public discount — never what one account pays; the per-account figure is the quote, asked on the
--                  user's own key at every estimate, src/lib/models/quote.ts). Written ONLY by the daily task
--                  `model-prices-daily` (src/trigger/modelPrices.ts, 04:00 UTC) through the service role: an upsert of
--                  every model's row; a model the list no longer carries keeps its last row (the snapshot's entry is
--                  what the catalog lists).
--     model_id       the provider's model id (the body's `model`) — the key.
--     price          the catalog entry's `price` as src/lib/models/pricingList.ts builds it (ModelPrice: category,
--                    label, lowestText, discount, rows[], explanation[], pricingMode, requiresQuote, pricingParams,
--                    priceVersion) — the provider's name scrubbed, exactly as the committed snapshot holds it.
--     price_version  the list's own `price_version` (a sha256 of the model's pricing) — the drift report compares it.
--     synced_at      when the task read it. The catalog (src/lib/models/catalog.ts) takes a row only when it is NEWER
--                    than the committed snapshot's syncedAt; the table absent or empty → the snapshot, never an error.
-- Reads + writes: the service role only (no user reads it directly — the app answers prices through its routes and the
-- MCP). RLS on with no policy: anon / authenticated see nothing.

begin;

create table if not exists public.model_prices (
  model_id      text primary key check (char_length(model_id) between 1 and 200),
  price         jsonb not null check (jsonb_typeof(price) = 'object'),
  price_version text,
  synced_at     timestamptz not null default now()
);
-- the catalog's one read: every row newer than the snapshot
create index if not exists model_prices_synced_idx on public.model_prices (synced_at desc);

-- ── RLS + grants ───────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.model_prices enable row level security;
-- no policy on purpose: the service role (which bypasses RLS) is the only reader and writer

revoke all on public.model_prices from anon, authenticated;
grant all on public.model_prices to service_role;

comment on table public.model_prices is
  'phase-bh: the provider''s PUBLIC price list, one row per model (price = the catalog entry''s ModelPrice, provider name scrubbed). Written by the daily task model-prices-daily (service role); the catalog overlays a row newer than the committed snapshot. docs/MODELS.md "Quoted prices (QP1)".';

commit;

-- PostgREST's schema cache (the new table)
notify pgrst, 'reload schema';

-- Check after running (read-only):
--   select column_name, data_type, is_nullable from information_schema.columns where table_name = 'model_prices' order by ordinal_position;
--   select relrowsecurity from pg_class where relname = 'model_prices';   -- true
--   select count(*), max(synced_at) from public.model_prices;              -- 0 until the task's first run
