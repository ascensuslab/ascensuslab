# SV5 · Studio: an extracted outfit saves to the Library (2026-12-06)

**Ask (Adam, 12-06):** in the Studio he extracts outfits from photos ("Extract this outfit as if worn by an invisible
person. White background.", "Product photography of the exact outfit … invisible ghost mannequin … e-commerce catalog
style"). Save opened the Saved "Save to" picker, but an extracted outfit is no final content: it belongs in the
**Library**, in the character's **Clean** folder. The site should see it and propose that.

**Built:**
- **Detection** — `src/lib/studio/outfitExtraction.ts` `isOutfitExtraction(prompt, templateName?)`, pure and conservative:
  a garment word (outfit · garment · clothing · clothes · apparel) AND a body-less cue (invisible person / body, ghost
  mannequin, hollow, flat lay, packshot, no person, remove the person), or "extract / isolate" with the garment as its
  object (≤ 3 words apart), or a product cue (product photo, e-commerce, catalog) while nobody wears / models it. A white
  background alone never decides it. The template's name counts the same way ("Outfit extraction", "Ghost mannequin").
- **The Studio** — a plain picture try (no tool, swap, carousel) that is one: the header's Save becomes **Save to
  Library**; Select's bar shows **Save n to Library** when EVERY picked try is one (a mixed pick keeps "Save n"). It opens a
  popover (`src/components/studio/play/session/SaveToLibrary.tsx`, AnchoredPop + the menu glass): "Library › her › Clean",
  her Clean folders (the Library's tree, `libraryModel.herFolders`), **Save**, and **Save to folders instead…** (the Saved
  picker, unchanged). Her = the try's character (its stamp), else the Studio's; neither → "Whose outfit?" lists the
  account's characters in the popover (rows in the Menu's style — a nested Menu popover would close the first one).
  Toast « Saved to the Library » · « Anna › Clean » with **Open** → `/library?folder=character:<id>/clean…`. Every button
  has a hover line. The tries now carry their stamp's `prompt` / `characterId` (`useStudioRuns.tryOfRun`).
- **Server** — `POST /api/wardrobe/from-outputs { urls (1–50), character_id, path? }` (`src/lib/wardrobeFromOutputs.ts`;
  the client batches by 50): her character the account's (404); every url a picture (400) under the account's own prefix,
  never the shared trending copies, AND one of its generations' files (`saved/store` `rowIdsOfUrls`, History's / Saved's
  read) — else 404, nothing written. Each picture is COPIED (`r2.copyInR2`, pinned to the source's ETag; never moved or
  deleted) to `wardrobe/{account}/outfit/studio-<sha1 of the source key, 16 hex>.<ext>`, recorded as kind `outfit`, folder
  `outfits` (the Library's uploads into her folder), then ONE link write at her path (`writeCharacterLinks`). The same
  output again → its row (no copy, no row). 503 while the links' table / path column is missing. Activity words added.

**Checks:** `npm run outfit:golden` (new, 58/58: 12 extraction prompts true, 14 content prompts false, the body reader,
ownership, the copy key, the filing core on memory deps — copy not move, dedupe, every refusal writes nothing — and the
wiring).

**Not changed:** the Saved picker, other tries' Save, the Library page. No migration, no new table or column.
