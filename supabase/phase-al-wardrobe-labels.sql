-- FOR DANIEL TO REVIEW AND RUN (or Fable applies on his word) — phase-al, 2026-10-03
-- Wardrobe labels for the agent: a structured description per item (category, garments, footwear, colors,
-- vibe, settings, season, coverage, quality, notes — the agent's own vocabulary, kept whole as JSON) plus a
-- flat `tags` list the finder's search and the MCP filters use. Idempotent: every statement is IF NOT EXISTS.
-- The UI shows none of this except through the finder's search box (Daniel: tags live in one place, for the agent).
alter table public.wardrobe_items add column if not exists labels jsonb not null default '{}'::jsonb;
alter table public.wardrobe_items add column if not exists tags text[] not null default '{}'::text[];
alter table public.wardrobe_items add column if not exists labelled_at timestamptz;
create index if not exists wardrobe_items_tags_gin on public.wardrobe_items using gin (tags);
create index if not exists wardrobe_items_labels_gin on public.wardrobe_items using gin (labels jsonb_path_ops);
comment on column public.wardrobe_items.labels is 'phase-al: the agent''s structured description of the picture (category, garments, footwear, colors, vibe, settings, season, coverage, quality, notes); {} = unlabelled.';
comment on column public.wardrobe_items.tags is 'phase-al: flat lowercase tags for search + MCP filters; the finder''s search box matches them.';
comment on column public.wardrobe_items.labelled_at is 'phase-al: when labels/tags were last written (by the MCP wardrobe_label tool).';
