-- Phase BB — a one-line description per wardrobe item, for the outfit pick (2026-10-14, slice H4 addendum; Daniel: "we
-- obviously can't feed the images, so maybe we can just work with descriptions of images"; docs/TRENDING.md "The hub
-- (H2)"; opus5-changes/2026-10-14-trending-hub/h4/).
-- ⚠️ FOR DANIEL TO REVIEW AND RUN in the Supabase SQL editor — or applied by Fable through the Management API on
-- Daniel's word ("apply"). Not applied by an agent. PITR is OFF on the project: confirm a backup in the dashboard
-- first. ONE transaction. It only ADDS four nullable columns and one partial index to wardrobe_items; nothing existing
-- is touched, nothing is dropped or rewritten, no row is changed; a second run changes nothing (if-not-exists).
--
--   description           ONE line (≤ 120 characters), garment-first, colours and materials, no brand, no person —
--                         "white ribbed tee, light denim shorts, white sneakers". Written by Claude Haiku 5.5 from the
--                         picture (src/lib/wardrobe/describe.ts) right after an upload, and by `npm run wardrobe:describe`
--                         (the backfill). null = not described yet. The outfit pick (src/lib/trending/outfitPick.ts)
--                         sends the candidates as `id · description` (no wardrobe pictures any more).
--   description_model     the model that wrote it (src/lib/agent/model.ts AGENT_MODEL, e.g. 'claude-haiku-5-5').
--   described_at          when it was written.
--   description_cost_usd  what the call cost (src/lib/agent/cost.ts, Haiku's table) — app spend.
--   index                 (user_id) where description is null — the backfill's queue.
-- Separate from phase-al's `labels` / `tags` / `labelled_at` (the MCP wardrobe_label tool's structured labels).
-- Reads: the existing select-own RLS on wardrobe_items covers the new columns; writes: the service role only.
-- Check after:
--   select count(*) filter (where description is null) as todo, count(*) as total from public.wardrobe_items where kind = 'outfit';

begin;

alter table public.wardrobe_items add column if not exists description text;
alter table public.wardrobe_items add column if not exists description_model text;
alter table public.wardrobe_items add column if not exists described_at timestamptz;
alter table public.wardrobe_items add column if not exists description_cost_usd numeric;

create index if not exists wardrobe_items_undescribed_idx on public.wardrobe_items (user_id) where description is null;

comment on column public.wardrobe_items.description is 'phase-bb: one line (≤ 120 chars), garment-first, colours + materials, no brand, no person — written by Claude Haiku 5.5 from the picture (src/lib/wardrobe/describe.ts); null = not described yet. The outfit pick reads it.';
comment on column public.wardrobe_items.description_model is 'phase-bb: the model that wrote description.';
comment on column public.wardrobe_items.described_at is 'phase-bb: when description was written.';
comment on column public.wardrobe_items.description_cost_usd is 'phase-bb: what the describe call cost (app spend, src/lib/agent/cost.ts).';

commit;
