# RD5a — right-click menu, Remove from, Delete (2026-12-07)

Adam: "In All outfits, right-clicking an outfit does nothing … I cannot remove outfits from some models' wardrobe … delete
an outfit for one model, or delete it altogether … keep a trash so we can recover outfits removed by mistake."

## What
- **Right-click on a picture** (Library › All outfits — Clean, Raw, Done — and a model's folders; desktop only, a phone's
  hold still selects). Finder's rule: a picture of the selection → the whole selection ("N pictures" in the header); another
  picture → that one, and it becomes the selection when one exists. Rows shown only when they apply (RD5d: no Open details, no Open original — Adam): View larger · Use in
  Studio (Clean) / Clean outfit(s) + Extract in Studio (Raw) / See extracted outfit (Done) · Assign to… (All outfits) ·
  Remove from… (the models holding them: photo + name, "has 2 of 5", search past 8, All models, "Remove from N models") or,
  in her folder, Remove from <her> + Move to… · Rename · — · Delete. Several holders → the Studio rows unfold
  a pick of the model.
- **All outfits' bar** (and the phone's bottom bar): "Remove from ▾" (the same picker) and "Delete".
- **The detail** outside a model's folder: a × on each Location row (out of that model); "Move to Trash (all models)" no
  longer asks a confirm on the page.
- **Every remove / delete**: one keyed toast ("Removing…" → "Removed 3 outfits from Isa and Elena" / "Moved 3 pictures to
  Trash", partial failures in the detail: "2 could not be removed"), **Undo** (POST /api/trash/restore with exactly the
  Trash rows written; then the Library and the raw ↔ outfit pairs read again) and **Open Trash**. No confirm dialog
  (everything is restorable) — except a delete of more than 10 pictures: the first click arms ("Delete 14 pictures — click
  again"), the second runs.
- Nothing changes on the server: Remove = POST /api/wardrobe/links on:false (one call per model, only her pictures, ≤ 6 at
  once); Delete = DELETE /api/wardrobe {id} (≤ 6 at once). Only the Trash label of a removed link for ONE picture now names
  it: "grey-hoodie · removed from Isa" (was "1 picture removed from Isa").

## Where
- `src/components/ui/ContextMenu.tsx` — the reusable menu (portal at the pointer, kept inside the window, Esc / outside
  press / scroll / blur / resize close it, ↑ ↓ Home End → ←, off rows with their reason, danger rows, one inline section).
- `src/components/library/pictureMenuModel.ts` — the pure rules (rows, Finder's rule, models offered, plan, tally, the >10
  rule, toast words). `PictureMenu.tsx` — the menu, the picker, the bar's buttons, the operations (`usePictureOps`).
- Wired in `LibraryPage.tsx`, `AllOutfits.tsx`, `LibraryBody.tsx` (SelectTile), `LibraryDetail.tsx`; `library.css` (.ctx-*,
  .libp-locx); `ui/feedback.tsx` (a toast's optional `link`); `lib/wardrobe.ts` (`unlinkWardrobeItems`,
  `trashWardrobeItem` — the quiet versions, so the shell's own Undo toast does not show twice); `lib/trash/model.ts`
  (`linksTrashLabel`) used by `lib/wardrobeLinks.ts`.
- Golden: `npm run context-menu:golden` (53). Repins: raw-done K / P 9 (the page's useAllOutfits call), library-handoff C
  (the detail's trash goes through the page's ops), wardrobe-links B off (the one-picture label).

## The Trash, checked by reading
- A removed link: `trashLinks` keeps the full `wardrobe_character_items` rows (path, added_by) → `trash_restore` puts them
  back as they were (same model, same path).
- A deleted picture: `trash_delete` copies the picture and every ON DELETE CASCADE child (its links) into one Trash row and
  the SET NULL references (a model's default outfit) → restored together.
- /trash lists a removed link under "Removed from a character's folder", now "<picture> · removed from <model>" for one.

## Check by hand
1. Library › All outfits › Clean: right-click a card → menu at the pointer; Esc closes. Select 3 cards, right-click one of
   them → "3 pictures"; right-click a card outside → the selection becomes that card.
2. Remove from… → tick two models → "Remove from 2 models" → toast with Undo + Open Trash; the cards update (Unassigned if
   no model left). Undo → the links are back. /trash shows the removed links.
3. Delete one → "Moved 1 picture to Trash", Undo brings it back with its models. Select 14 → bar Delete → "click again".
4. A model's Raw: right-click → Clean outfit / Extract in Studio / Remove from <her> / Move to…
5. Detail from All outfits: × beside a model in Location removes it from her only.
