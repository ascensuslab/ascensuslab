# OT1 · search tags for Clean outfits (2026-12-08)

Bartolic: "whenever there's a new clean outfit, we need to get tag captions … that's how we search them … a button to
write captions for the missing stuff … use the cheap model, something like DeepSeek".

- One picture-reader call per Clean outfit (`MODELS.pictureReader` = DeepSeek V4.1 Flash, ≈ $0.0005, the account's
  OpenRouter key; a ≤ 1024 px preview is sent, the original is never touched). Prompt + rules: `src/lib/outfitTags.ts`
  (`TAG_SYSTEM`). The answer = the old labelling run's shape (`LABEL_SHAPE_WORDS`) + 10–16 search tags; the colours,
  category, folder, seasons and shoe type are added to the tags.
- Written: `tags` always; `labels` only where the row has none; `description` (derived from the labels, free) only
  where it has none — so a Clean outfit's card now reads "white ribbed tank top, black biker shorts · sporty" instead
  of "Outfit". The Library search (`libraryModel.ts searchTextOf`) reads name, tags, description.
- Automatic: `saveOutputsToLibrary` (Save to Library and the Clean outfits auto-save) tags every untagged outfit it
  filed, after the answer (`tagOutfitsLater`, next/server `after()`).
- Button: Library › All outfits › Clean: « Write tags (N) » = the Clean outfits with no tags, sent to
  `POST /api/wardrobe/tag` 24 at a time (12 calls in parallel on the server).
- No schema change. Plain-text JSON answer (not json_schema): not every reader on OpenRouter takes structured output.

## OT2 (2026-12-11): button only
Bartolic: "make it button only and it should display the number of clothes without tags". The automatic tagging
after Save to Library / the Clean outfits auto-save is removed (`tagOutfitsLater` gone). The button reads
« Write tags (N untagged) », « All tagged » (off) at 0; N is re-counted from the Library read after each run.
