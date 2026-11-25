# Trash — everything deleted can be restored for 30 days (TR1, 2026-11-25)

Bartolic, 2026-11-25: "if we accidentally delete some images, they should be able to restore in 30 days" → "the 30day
delete should be for everything that is supposed to go into delete and there should also be like a rewind then in the
trashbin".

## What goes to the Trash
| What | Where it is deleted | Kept |
|---|---|---|
| Library pictures (`wardrobe_items`) | Library Remove (page, detail, the MCP's remove) | 30 days |
| A character's folder links (`wardrobe_character_items`, TR2) | Library "Remove from <her name>" — the pictures stay in the Library | 30 days |
| Characters (`characters`, with her references, links, marks, agency names) | Character settings → Delete character | 30 days |
| Character references (`character_assets`) | her References: Remove, or a slot's picture replaced by a new one | 30 days |
| Saved folders (with their subfolders and saves) | Saved → Delete folder | 30 days |
| Saves removed from a folder (`saved_items`) | Saved → Remove | 30 days |
| Feed outputs (`generations.trashed_at`) | Feed → Move to Trash (docs/SAVED.md "Trash") | until restored |

Not in it (nothing of value is lost by these): an empty Library folder, model favourites, presets, API tokens, keys,
members. Files are never deleted — a delete has always been rows only (originals are sacred); the 30-day purge removes the
Trash row, never a file.

## How it works — `supabase/2026-11-25-trash.sql` (APPLIED 2026-11-25)
- A delete still deletes the row, so no reader in the app changes. Before it, `trash_delete(user, kind, table, ids)` copies
  the rows **and every row the delete takes with it** (the ON DELETE CASCADE children, found in the catalog, any depth) into
  ONE `trash_items` row (`payload.tables`, parents first) and remembers the ON DELETE SET NULL references
  (`payload.nulls`: e.g. her videos' `generations.character_id`, a character's `default_outfit_id`).
- `trash_restore(user, id)` puts the rows back (`insert … jsonb_populate_record`, parents first), then the references
  (only where they are still empty), and removes the Trash row. Clashes are settled where there is an obvious answer: a
  reference whose slot is taken comes back as an extra; a Saved folder whose name is taken comes back as "… (restored)"; a
  character whose agency name is now on another comes back without her agency names. Anything else that clashes (a picture
  with the same file already back) is counted as `skipped`.
- pg_cron `purge-trash` (04:17 UTC daily) deletes `trash_items` older than 30 days.
- Service role only (RLS on, no policies; the functions are granted to `service_role` only).

## Code
- `src/lib/trash/store.ts` (server): `trashDelete` (the one door — `null` = the migration is not applied: the caller deletes
  as before), `listTrashPage`, `restoreTrash`. `src/lib/trash/model.ts` (pure): words, sections, days left, the body reader.
- TR2: `keepInTrash` keeps rows the caller deletes itself (tables the rpc does not take, rows without an `id`) as one
  `trash_items` row in the same payload shape — used by `wardrobeLinks.writeCharacterLinks`' unlink, labelled "N pictures
  removed from <her name>"; `trash_restore` puts the links back unchanged (folder path and who added them included).
- The callers: `wardrobeServer.deleteWardrobeItem`, `charactersServer.deleteCharacter` / `deleteCharacterAsset` /
  `replacedOut` (a slot's old picture), `saved/store.ts` `dbSaved.deleteFolders` / `deleteSaves` (from `deleteFolder` and
  `unsave` only — a move's dropped duplicate pointer is not a delete). The MCP's tools run the same cores.
- Routes: `GET /api/trash` → `{ entries, ready }` · `POST /api/trash/restore { ids }` → `{ restored, skipped, missing, kinds }`
  (`g:<generation id>` = a Feed output, restored through `src/lib/saved/trash.ts restoreRows`).
- Page: `/trash` (Media › Trash) → `src/components/trash/TrashPage.tsx`. One section per kind; a tile is a toggle with the
  Library's / Trending's gestures (`src/lib/ui/useHold.ts`: click / tap / hold toggles, a mouse drag paints); Restore in the
  header (the phone: a bar at the foot, the tab bar hidden). Saved › Trash keeps showing the Feed's outputs as before.
