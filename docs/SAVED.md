# Saved — the user's own folders of agency reels (SV1, 2026-10-19)

Daniel, 2026-10-19: "I need to check all the stuff from the accounts and put them in specific folders … like a cloud
storage on Realstagram … Saved › Anna › walking reels … no duplicates or extra storage … add another tab like Saved … the
MCP agent can do anything with that … so I don't have to download anything locally anymore." Built on Trending's
patterns, no designer round (Daniel's call). Brief, notes, patch: `opus5-changes/2026-10-19-saved/`. Walk:
`design/showcase/hairline-sv1-walk.mjs` (shots `design/showcase/hairline-sv1/`).

## The rule
A save is a **pointer** (`saved_items`) to an item the trending store already holds (`trending_items`, the shared files
under `trending/…`). No file is ever copied twice. Removing a save, or deleting a folder with force, deletes pointers only —
never a `trending_items` row, never a file (originals are sacred). The same reel may sit in several folders, once per
folder: a second save of it into the same folder is a no-op ("already").

## Data — `supabase/phase-bg-saved.sql` (applied 2026-10-19)
- `saved_folders` — `id`, `user_id`, `parent_id` (null = top level; cascade), `name`, `sort`, `created_at`, `updated_at`.
  The name is unique among siblings, case aside (an expression index — the MCP resolves "Anna/walking reels" by path),
  1–80 characters, never "/". Depth ≤ 4 levels, enforced in code (`src/lib/saved/model.ts` MAX_DEPTH).
- `saved_items` — `id`, `user_id`, `folder_id` (cascade), `item_id` → `trending_items(id)`, `character_id` (the For
  character at the save; set null when the character goes), `note` (≤ 2000), `sort`, `created_at`; unique
  `(user_id, folder_id, item_id)`. Indexes `(user_id, folder_id, sort)` and `(user_id, item_id)`.
- RLS: select / insert / update / delete own rows (insert / update also check the folder — or the parent — is the
  user's); the service role everything. The app writes through the service role, scoped to the user in code.

## Code
- `src/lib/saved/model.ts` (pure, client-safe): the words (`SAVED_COPY`, `SAVED_ERR`), the tree (`buildTree` — own /
  total counts, a reel in a folder and its subfolder counted once), the rules (`createRule`, `renameRule`,
  `moveFolderRule` — the depth cap counts the moved subtree's height), paths (`splitPath`, `findByPath`), the list
  (`groupSaves` → one entry per reel, its saves newest first; `filterEntries` Type · Character (the save's) · search
  (handle, caption, note); `sortEntries` saved newest · posted newest · length), the URL, the routes' body readers.
- `src/lib/saved/store.ts` (server): `tree`, `holding` (the picker's "Already here"), `savedCounts` / `withSaved`
  (Trending's bookmark — one `in(...)` per page on GET /api/trending and a profile's reels / posts), `listSaved` (the items
  through `stored.ts itemOut` + `withCopies` — Done per character, our copies and the chips come as on Trending; deleted
  agency items stay visible), `createFolder` / `renameFolder` / `moveFolder` / `deleteFolder` (holding saves → 409
  unless `force`), `resolveFolderRef` (an id or a path; `create` makes the missing levels), `saveItems` (then CP1's
  `askCopies` for the reels, after the answer), `unsave`, `moveItems` (a reel already in the target loses only its old
  pointer). The database through `SavedDb` (`dbSaved(admin)`; a memory one in the goldens — `scripts/saved-memdb.ts`).
- Routes (session auth; `src/lib/saved/route.ts savedFail`): `GET/POST/PATCH/DELETE /api/saved/folders`
  (`?items=` adds `holding`), `GET/POST/PATCH/DELETE /api/saved/items`. The tables missing → 503 `{ error, setup: true }`
  and the tab reads "Saved is being set up".

## The Saved tab — `/saved?folder=<id>&type=&character=&sort=&q=`
- The strip: Feed · Studio · Workflows · Playground · Characters · Trending · **Saved** · History. The phone: the Feed
  switch becomes Feed · Trending · Saved; the tab bar lights Feed.
- Desktop: header row 1 `Saved / Anna / walking reels` · `{n} reels in {m} folders` (the set bar at the right); row 2 Type
  (All ∣ Reels ∣ Carousels) · Character · Sort · search · Include subfolders (a folder open; remembered per browser) ·
  Sound · Select · the count. Left the 260 px pane (the Library window's tree look): All saved, the folders (chevrons,
  counts, the ⋯ menu Rename · New subfolder · Move to… · Delete — Delete asks first, in words), `+ New folder` at the foot.
  Right Trending's reels grid (hover sound, Done per character, the bookmark left off here). Drag a tile onto a folder row =
  move it there (desktop, mouse; from All saved it saves it there).
- The lightbox is Trending's (Copy this reel…, Do manually in the Studio, Save to…, Download original, Open original, Copy
  id) + `In: Anna / walking reels` · Move to… · Remove from folder (All saved: "Remove from Saved" = every folder). A reel
  that leaves the view steps the lightbox to its neighbour.
- Select mode: Trending's set bar + Move to… · Remove (the phone: Clear · the folder · Remove · Copy…).
- Empty: "Save reels from Trending into folders of your own. Nothing is copied twice." + New folder; an empty folder
  "Nothing in this folder yet."
- Phone: a 44 px bar (the folder button → a sheet with the pane; Sound; Select), 2-up tiles, the filter sheet behind the
  strip's Filter.

## Save to… (Trending and Saved)
The lightbox rail's `Save to…` (outline, the bookmark) under Do manually; the phone's details sheet the same; Trending's set
bar `Save to…` (the phone: a bookmark button). The picker (`src/components/saved/SavePicker.tsx`; desktop a popover on the
popup glass, the phone a tall sheet): Find a folder, the tree with counts, "Already here" (a check) where every reel already
sits, `New folder…` inline (nested under the highlighted folder), Save. No price anywhere. The For character of the
lightbox (or the set's shared one, else the page's Character) rides on the save. After a save: `Saved to Anna / walking
reels · Open` in the rail (the set bar: a toast with Open), no navigation; the tile's bookmark shows at once ("Saved",
"Saved in 2 folders").

## Saved as a source
- The Studio's clip picker: Trending · **Saved** · Library · History · Upload — the folder menu over the grid (a folder
  shows its subfolders' reels too); a pick = the reel's trending id (`takeReel`, the copy on demand runs).
- The Run popover's Change inputs: Trending · **Saved** · History · Upload with the same folder menu; a Saved pick is copied
  at Run exactly as a Trending pick (`Editor.tsx`).
- The Copy sheet: the Saved set bar's Copy with… hands the selected reels to the sheet as Trending's does.

## MCP (`src/lib/mcp/tools/saved.ts` — 89 tools)
`list_saved_folders` · `list_saved {folder?, recursive?, type?, character?, limit}` (compact: id · handle · seconds · folder
· also_in · for · note · done_for · saved_at) · `save_items {folder (id or path, created when missing), ids, character?,
note?}` · `unsave_items` · `move_saved {from, to (created when missing), ids}` · `create_saved_folder {path}` ·
`rename_saved_folder` · `delete_saved_folder {id, force?}`. The ids are the trending ids `get_trending_item` takes.

## Goldens
`npm run saved:golden` (68) · `npm run mcp:saved-golden` (30) · `trending:ui-golden` (m) · `trending:copy-golden` SV1 ·
`studio:ui-golden` SV1 · `shell:golden` (the eight tabs, the phone switch).

## Not done / open
- Carousels can't be picked in Select mode (Trending's rule); a carousel moves through its lightbox.
- The folder ⋯ menu on the phone sits in the folder sheet (no drag on the phone).
- `sort` on folders / saves is stored but not editable yet (folders by name; saves newest first).
- The list reads up to 1 000 saves per view (`LIST_MAX`); paging when someone holds more.
