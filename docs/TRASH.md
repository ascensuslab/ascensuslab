# Trash — everything deleted can be restored until an owner deletes it for good (TR1, 2026-11-25; TR3, 2026-11-27)

**TR3 (2026-11-27 — Bartolic: "if someone delete a lot of things we can recover it, or if someone does it by mistake it can
easily get back to, like a popup comes for some time on screen to recover and only the owners can actually finalize the
deletion"):**
- **No 30-day purge.** `supabase/2026-11-27-trash-owner-final.sql` unschedules `purge-trash`; a Trash row leaves only by a
  restore or an owner's **Delete forever** (Trash page, owners only; `POST /api/trash/purge { ids }` → `{ purged }`, a manager
  → 403). Rows only — files stay. The Feed's outputs (`g:` ids) are not Trash rows: kept until restored, never purged.
- **Templates too.** Studio prompt templates and presets (`workflow_presets`, kind `template`) go to the Trash
  (`studio/templates.deleteTemplate`, `workflows/store.deletePreset`); the same SQL adds the table to `trash_delete`'s list.
- **Undo.** Every delete route answers the Trash rows it wrote as `trash: [id]` (`src/lib/trash/receipt.ts withTrashReceipt`
  — `trashDelete` / `keepInTrash` note each row; the rpc's row is read back by kind + its first row's id). The client's
  delete helpers hand the answer to `lib/trash/undo.ts offerUndo`; the shell's `components/trash/UndoHost.tsx` shows ONE toast
  for deletes that land within 0.4 s ("3 moved to Trash · Undo", 10 s), Undo → `POST /api/trash/restore` with those ids, then
  the page reloads. The Feed's Move to Trash offers the same Undo (its `g:` ids).
- Anyone on the team restores; only owners finalize. The page's caption is "Deleted 27 Nov" (no days left).
- TR3b: the Library's "Remove from <her name>" (`POST /api/wardrobe/links` with `on: false`) answers its Trash row too, so it
  gets the same Undo.
- The sweep (2026-11-27) — still permanent, on purpose: an EMPTY Library / character folder (no content), model favourites,
  Trending "done" marks (one tap to set again), a connector URL revoked or the Trend Hub disconnected (connect again), and
  the owner-only ones (a provider key, a member's seat — soft, re-addable). Edits (a template's text, a character's
  settings, renames) overwrite and keep no history. Trending Hub deletes through `/api/trending/hub` land on Adam's feed,
  not in our database (our mirror keeps the rows hidden, but the feed's tags / notes / done marks are its own). The app has
  no button for them; the route itself sends them for OWNERS only (`hubCalls.isHubDelete`, a manager → 403).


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

## Who added it, who deleted it (TW1, 2026-12-07 — Adam)
Every row of the page wears, in team mode only, the Library's white tag (AB1): **who added it** ("daniel · 6 Dec") and **who
deleted it** (a bin + "daniel"); the tooltip says it ("Added by daniel · 6 Dec" / "Deleted by daniel · 7 Dec"). Unknown → no
tag, never a guess. No schema change.
- **Added by** — the deleted rows' own person column (`payload.tables[0].rows`, `model.authorOfRows`): Library picture
  `uploaded_by`, links `added_by`, character `created_by`, reference `added_by`, Saved folder `created_by`, saves `saved_by`
  (several people among the rows → none); templates keep none. A Feed output: its run's `workflow_runs.started_by`, else its
  own `generations.started_by` (the Feed's "By"). A partly restored row (tables[0] no longer the kind's) → none.
- **Deleted by** — `trash_items.payload.by = { id, name }`, written by `trashDelete` (the row it just wrote, read back and
  updated; skipped when a number in the rows would not survive the round trip) and `keepInTrash` (in its insert), from the
  session's person (`apiRoute.currentActor`; the MCP and the jobs have none → none). `trash_restore` reads only
  `payload.tables` / `.nulls` and keeps other keys. A Feed output: its pointer in the account's Trash folder carries
  `saved_by` = who moved it (POST /api/saved/trash, `team.actorOf`).
- **Before TW1** — the account's event log (`account_events`): the kind's delete action (`model.TRASH_DELETE_ACTIONS`) from
  2 s before to 15 s after the delete, by exactly one person → them; two people, a job, or no event → none.
- The names: the team's live people (`useTeam`); a deleter no longer on the team → the name kept with `by`.
  Golden: `npm run trash-who:golden`.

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
