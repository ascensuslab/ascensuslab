# TR2 — removing pictures from a character's folder goes to the Trash (2026-11-25)

**Why.** Bartolic, 2026-11-25 10:42Z: "I unfortunately deleted some images and I couldn't find them in trash". The log
(account_events) showed one write: `POST /api/wardrobe/links` at 10:41:05Z — "Remove from Isa" on 8 pictures. No picture was
deleted (rows and files intact, still in Library › Pictures), but the unlink deleted `wardrobe_character_items` rows
directly, outside TR1's Trash, so it looked like a delete with no way back.

**What.** `writeCharacterLinks`' unlink reads the links first and keeps them with `keepInTrash` (src/lib/trash/store.ts) as
ONE `trash_items` row (kind `library_links`, label "N pictures removed from <her name>", the first picture as its thumb),
then deletes them. The Trash page shows a new section "Removed from a character's folder"; Restore runs the existing
`trash_restore` (the rows come back as they were: path, added_by, added_at). The toast after a removal says it can be
undone from the Trash. No migration: `trash_restore` is generic over the payload's tables; a link whose picture or
character is gone by then is skipped.

**Gates.** tsc 0 · lint 0 errors · wan:golden 7/7 · wardrobe:links-golden 55/55 (repin: the character read selects
`name`; new check: the unlink's Trash row) · library-ui-golden · build.
