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

**SO1 (2026-10-28 — Daniel: "also there should be a way to manually save stuff to any saved folder from lightbox" → "go";
`opus5-changes/2026-10-28-save-outputs/`):** a save may also be a pointer (`saved_items.generation_id`) to one of the user's
OWN outputs — a `generations` row; nothing is copied, no file moves. The pointer names the ROW (a swap ×4 = one save; a
carousel slide is saved alone). The same output may sit in several folders, once per folder ("already" for a second save).
An output in Trash (`generations.trashed_at`) is HIDDEN from every folder but Trash and leaves every count — its pointers
are kept, Restore shows it again (**Restore removes the Trash folder's pointer only**). Removing a save, deleting a folder
with force, or the row going (the schema's cascade) touches pointers only. A pointer to a row the user can no longer see
(archived) is left out of the list and kept in the table (originals are sacred).

## Data — `supabase/phase-bg-saved.sql` (applied 2026-10-19)
- `saved_folders` — `id`, `user_id`, `parent_id` (null = top level; cascade), `name`, `sort`, `created_at`, `updated_at`.
  The name is unique among siblings, case aside (an expression index — the MCP resolves "Anna/walking reels" by path),
  1–80 characters, never "/". Depth ≤ 4 levels, enforced in code (`src/lib/saved/model.ts` MAX_DEPTH).
- `saved_items` — `id`, `user_id`, `folder_id` (cascade), `item_id` → `trending_items(id)`, `character_id` (the For
  character at the save; set null when the character goes), `note` (≤ 2000), `sort`, `created_at`; unique
  `(user_id, folder_id, item_id)`. Indexes `(user_id, folder_id, sort)` and `(user_id, item_id)`.
- RLS: select / insert / update / delete own rows (insert / update also check the folder — or the parent — is the
  user's); the service role everything. The app writes through the service role, scoped to the user in code.
- **SO1: generation pointers in any folder** — NO migration: phase-bk (applied 2026-10-25) already holds
  `saved_items.generation_id` (→ generations, on delete cascade), the check `saved_items_one_target`, the unique
  `(user_id, folder_id, generation_id)` (the outputs' upsert's `onConflict`) and the insert / update policies that check the
  generation is the user's. A pointer to an output carries the ROW's own character (`character_id`, else
  `params.characterIds[0]`, else `params.run.characterId` — `model.rowCharacterOf`; a character that is gone → none).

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
- **SO1 in the code:** `SavedDb.saves` answers BOTH kinds (the Trash's pointers too — every reader keeps to the user's own
  folders); `ownRows(userId, ids, lean?)` = the user's rows (the Feed's columns + `trashed_at`, not archived);
  `saveOutputs` (validated through `ownRows` — an id not the user's = `missing`); `unsave` / `moveItems` / `holding` take
  `generationIds` (`unsave(null)` = every one of the user's own folders, never the Trash's pointer); the tree counts
  distinct TARGETS (`model.targetOf`: `r:<reel>` / `g:<generation>` — never one key space; `SavedFolderNode.outputs`,
  the tree's `outputs`); `deleteFolder`'s refusal counts both; `listSaved` answers `outputs: [{ row, saves, saved_at }]`
  beside `entries` (`groupOutputs` · `filterOutputs` — Type `output`, the row's character, the prompt / the character's
  name / a note · `sortOutputs` — saved / posted = the row's `created_at` / length = a video's seconds, a picture 0),
  `total` both, `limit` cuts each list; `savedCounts` stays reels (Trending's bookmark). The bodies: `POST { folder_id,
  ids?, generation_ids?, character_id?, note? }` (at least one list; `character_id` is the reels' For), `PATCH { from, to,
  ids?, generation_ids? }`, `DELETE { folder_id | null, ids?, generation_ids? }`; the answers keep their keys — ONE count
  over both kinds; `GET /api/saved/folders?items=…&generations=…` → `holding` over both. The memory database
  (`scripts/saved-memdb.ts`) keeps the same rules.

## The Saved tab — `/saved?folder=<id>&type=&character=&sort=&q=`
- The strip: Feed · Studio · Workflows · Playground · Characters · Trending · **Saved** · History. The phone: the Feed
  switch becomes Feed · Trending · Saved; the tab bar lights Feed.
- Desktop: header row 1 `Saved / Anna / walking reels` · `{n} reels in {m} folders` (the set bar at the right); row 2 Type
  (All ∣ Reels ∣ Carousels) · Character · Sort · search · Include subfolders (a folder open; remembered per browser) · the
  count (VT2, 2026-10-25: Sound and Select left the row — the app's one volume in the floating control; the hover box). Left the 260 px pane (the Library window's tree look): All saved, the folders (chevrons,
  counts, the ⋯ menu Rename · New subfolder · Move to… · Delete — Delete asks first, in words), `+ New folder` at the foot.
  Right Trending's reels grid (hover sound, Done per character, the bookmark left off here). Drag a tile onto a folder row =
  move it there (desktop, mouse; from All saved it saves it there).
- The lightbox is Trending's (Copy this reel…, Do manually in the Studio, Save to…, Download original, Open original, Copy
  id) + `In: Anna / walking reels` · Move to… · Remove from folder (All saved: "Remove from Saved" = every folder). A reel
  that leaves the view steps the lightbox to its neighbour.
- Select mode: Trending's set bar + Move to… · Remove (the phone: Clear · the folder · Remove · Copy…). VT2 (2026-10-25,
  Daniel's change A): no Select button — a reel's hover box (desktop) or the hold (HS1) enters it; Done (the set bar's right
  end / the phone's summary line), Esc or Clear leave it. The view tools (shape · − · +) and the sound float
  bottom-right (`shell/ViewTools.tsx`; the phone: Filter · Rows/Squares · the sound).
- **Drag to keep selecting; the empty set leaves the mode** (SP1, 2026-10-25 — Daniel: "there is still no hold down mouse
  button to keep selecting, and also when I deselect the last selected item it should automatically go back to
  hover-to-select"; `src/lib/ui/useHold.ts` `usePaint`): a mouse press on a reel's picture (or its box) that moves past
  8 px PAINTS — the first reel takes the opposite of its state (out of the mode: the mode on with it), every reel the
  pointer enters takes the same (never toggled back, each once), the release ends it, its click swallowed (no lightbox);
  a carousel is skipped. The cell's drag onto a folder is kept: a press that moves before the hold's 450 ms is a paint
  (the browser's drag refused at its start); held first, the drag carries the reel / the set as before; the line under
  the picture drags as before. Touch: unchanged (a drag scrolls, the hold enters). The mode is on only while something is
  picked: unpicking the last reel (a click, a paint, Clear — the phone's too — Remove, Move to…, the Copy sheet's last ×)
  ends it at once — the set bar goes, the hover boxes are back. Saved › Trash paints too (any row) and keeps an empty set
  (the hint; nothing to leave). Walk: `design/showcase/sp1-walk.mjs`.
- Empty: "Save reels from Trending into folders of your own. Nothing is copied twice." + New folder; an empty folder
  "Nothing in this folder yet."
- **The outputs (SO1, 2026-10-28):** a folder (and All saved) lists its reels as before, then its OUTPUTS as a second block —
  a 28 px heading `Outputs · {n}` (the Feed's day-heading look; skipped when none) and the Feed's tiles (`FeedGrid` over
  `feedItemsOf(rows, NO_RUNS)`, as Saved › Trash draws them; the floating control's shape — squares → squares, rows →
  rows; the size from the reels' columns: 9 · 8 → 0, 7 → 1, 6 → 2 (default), 5 → 3, 4 → 4). No reels: the block alone.
  ONE Select mode over both blocks (the reels' picks + the outputs' rows; the mode = either non-empty): a finished
  output's hover box, the hold and the paint as on the Feed; `{n} selected` counts both (outputs as the Feed counts them);
  Move to… / Remove per pointer kind; Download = the reels' zip run, then the outputs' (`useDownloadSet("rows")`), one busy
  state. The outputs open in a second lightbox (the Feed's variant; `In:` · Move to… · Remove, Save to… above them).
  Counts: the pane and the header's meta take both kinds (`{n} saved in {m} folders`; one kind alone → that one); the
  grid's line `{r} reels · {o} outputs`; Type gains **Outputs**. The phone: the same block under the reels.
  Drag an output tile onto a folder: not built (Move to… does it).
- Phone: a 44 px bar (the folder button → a sheet with the pane), 2-up tiles (Squares crops them 1:1), the filter sheet
  behind the corner control's Filter (VT2 — Sound and Select left the bar).

- **Download (DL1, 2026-10-27):** a third set-bar verb, `Download` (the phone: an icon). It zips the picked reels' stored copies from our storage (`POST /api/export/zip { saved }`; one file downloads directly). A reel still only at the agency is left out. Saved › Trash has `Download {n}` beside Restore. See docs/HAIRLINE_2026-10.md §12.

## Save to… (Trending and Saved)
The lightbox rail's `Save to…` (outline, the bookmark) under Do manually; the phone's details sheet the same; Trending's set
bar `Save to…` (the phone: a bookmark button). **SO1:** the Feed's and a character's Made with lightbox (desktop rail and
the phone's details sheet) get `Save to…` right after Download original on a finished output — a pointer to its ROW (tip:
"Save this output into one of your folders — a pointer, nothing is copied"; the same line `Saved to … · Open`, + a
toast); the Feed's set bar gets `Save to…` between Download and Move to Trash (the phone: the bookmark) — the picker with
the set's finished rows, then the toast `Saved {n} to Anna / best` · Open; Select mode stays on. The picker's head counts
each kind (`2 outputs`), "Already here" counts both. History's lightbox: not in this slice. The picker (`src/components/saved/SavePicker.tsx`; desktop a popover on the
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

## MCP (`src/lib/mcp/tools/saved.ts` — 89 tools; AR5 adds the Feed's Trash below — 92)
`list_saved_folders` · `list_saved {folder?, recursive?, type?, character?, limit}` (compact: id · handle · seconds · folder
· also_in · for · note · done_for · saved_at) · `save_items {folder (id or path, created when missing), ids, character?,
note?}` · `unsave_items` · `move_saved {from, to (created when missing), ids}` · `create_saved_folder {path}` ·
`rename_saved_folder` · `delete_saved_folder {id, force?}`. The ids are the trending ids `get_trending_item` takes.
**SO1:** `save_items` / `unsave_items` / `move_saved` take `job_ids` beside `ids` (the owner's jobs, as get_job takes them;
at least one of the two; one count over both; an unknown id or another owner's job → `missing`); `list_saved` answers
`outputs` (get_job's compact view + `saves [{folder, note, saved_at}]`; a job in Trash left out), `output_count`, and
takes `type: "output"`; `list_saved_folders` answers `reels` / `outputs` per folder and overall. Still 92 tools.

## Goldens
`npm run saved:golden` (68; SO1 151 — section (l)) · `npm run mcp:saved-golden` (30; SO1 61 — section E) · `trending:ui-golden` (m) · `trending:copy-golden` SV1 ·
`studio:ui-golden` SV1 · `shell:golden` (the eight tabs, the phone switch).

## Not done / open
- Carousels can't be picked in Select mode (Trending's rule); a carousel moves through its lightbox.
- The folder ⋯ menu on the phone sits in the folder sheet (no drag on the phone).
- `sort` on folders / saves is stored but not editable yet (folders by name; saves newest first).
- The list reads up to 1 000 saves per view (`LIST_MAX`); paging when someone holds more.
- SO1 not built: a saved mark on the Feed's tiles and an `In:` row in the Feed's lightbox (only the Saved tab shows where an
  output sits); drag an output tile onto a folder (Move to… does it); History's lightbox (it shows failed rows too); a
  folder's outputs on Trending's profile pages; the Studio as a source of saved outputs. The outputs' tiles read no
  workflow runs (`NO_RUNS`, as the Trash): their names and ids are the row's own ("Wan-3.0-Prime …", `bfb8`), not the
  Feed's run grouping ("Video · Wan 3.0", `135e/c-002`), and the lightbox has no Open workflow row — `useFeedRuns` would
  give the Feed's.

## Trash (AR5, 2026-10-24)

Daniel, 2026-10-24 (Adam's review): "nobody can really delete — you can just move it from the feed to the saved … failed
generations: fine [hidden]". Brief: `opus5-changes/2026-10-24-adam-review/BRIEFS.md` "AR5"; notes + patch:
`opus5-changes/2026-10-24-adam-review/ar5/`. Walk: `design/showcase/ar5-walk.mjs` (shots `design/showcase/ar5/`).

**The rule — nothing is ever deleted.** "Move to Trash" takes a Feed row out of the Feed: `generations.trashed_at` is
set and a POINTER to the row (`saved_items.generation_id`) sits in the owner's Trash folder. Trash has ONE verb, **Restore**
(trashed_at back to null, the Trash's pointer gone — SO1: a save of the row in the owner's own folders stays) — no empty, no delete, no move; no file is touched (originals are sacred).
History and Costs keep every row (History: an "in Trash" chip); only the Feed, its lightbox rail and the MCP's
`list_feed` leave a trashed row out. Failed / error / cancelled rows never show in the Feed at all (History keeps them,
its Failed pill as before); a running row stays until it settles — when it fails, it leaves.

### Data — `supabase/phase-bk-trash.sql` (FOR DANIEL TO REVIEW AND RUN — not applied by the agent)
- `generations.trashed_at timestamptz` + `generations_trash_idx (user_id, trashed_at desc) where trashed_at is not null`
  (the Trash view, its count, History's chip). The Feed's `trashed_at is null` rides the existing `generations_live_idx`.
- `saved_folders.system text` — `'trash'` = the owner's Trash: ONE per owner (`saved_folders_system_idx` unique
  (user_id, system)), top level (the check), made by the app on first use. The sibling-name index is rebuilt for the
  owner's own folders only (`where system is null`): a folder of one's own called "Trash" sits beside it.
- `saved_items.item_id` nullable + `saved_items.generation_id uuid → generations(id) on delete cascade`; the check
  `saved_items_one_target` (exactly one of item_id / generation_id); `saved_items_generation_key` unique (user_id,
  folder_id, generation_id); the insert / update policies also require the generation to be the user's own.

### Code
- `src/lib/saved/trashModel.ts` (pure): the words (`TRASH_COPY`, `TRASH_ERR`), the Feed's rule (`FEED_HIDDEN_STATUSES`,
  `feedShowsRow`, `FEED_HIDDEN_IN`), `readTrashIds`, `isMissingColumn`.
- `src/lib/saved/trash.ts` (server): `trashRows` (the rows → the folder made once → the pointers → the mark; `already`,
  `missing`), `restoreRows`, `listTrash`, `trashInfo` (the tree's row: `{count, ready}`), `trashedIds` (History),
  `feedRows` (list_feed), `trashReadyServer` (is phase-bk there — one probe per instance, kept). `TrashDb` = `dbTrash(admin)`
  or the goldens' `MemTrash` (`scripts/saved-memdb.ts`).
- `src/lib/saved/store.ts`: the system folder is kept out of every SV1 rule — `folders` reads `system is null` (so Trash is
  never renamed, moved, nested, deleted, saved into or reached by a path), `saves` the reels' pointers only (SO1, 2026-10-28:
  `saves` answers both kinds; the readers keep to the user's own folders, so the Trash's pointers never count).
- Routes (session auth): `GET /api/saved/trash` → `{rows, total, ready}` (the Trash, newest trashed first) · `GET
  /api/saved/trash?ids=1` → `{ids, ready}` (History) · `POST /api/saved/trash {ids}` → `{trashed, already, missing}` ·
  `POST /api/saved/trash/restore {ids}` → `{restored, already, missing}` · `GET /api/saved/folders` adds `trash: {count,
  ready}`.

### The Feed (`src/components/feed/`)
- The reads (`useJobsFeed`): `status not in (failed,error,cancelled)` always; `trashed_at is null` once phase-bk is there —
  the Feed's page asks the server (`trashReadyServer`) and hands `trashReady` down, so the browser never asks for a column
  that is not there (no refused read in its console). A Realtime payload of a failed / cancelled / trashed row takes its
  card out. `feedItems.feedJobsOf` leaves a failed card out (the swap poll's) and the rows moved here.
- **Select mode** (Trending's H3 parts — `TrendingSelect` `SetBarFrame` / `PhoneSelBarFrame`; VT2, 2026-10-25 — Daniel's
  change A, docs/HAIRLINE_2026-10.md §10): no Select button — a finished output's hover box (desktop) or the hold enters
  it. Desktop: the Feed's own row under the header (`{n} outputs` · Filter) takes the set bar on its left — `{n} selected` ·
  `Select all {n}` · `Clear` · the black **`Move {n} to Trash`** — and Done at its right end (Esc and Clear leave too);
  nothing moves. SP1 (2026-10-25): a mouse press-and-drag paints the rows it passes (the first output's opposite, the
  rest the same — see Saved's line above); the mode lasts only while a row is picked (the last unpicked, Clear on either
  screen, or Move emptying the set → `{n} outputs` + Filter and the hover boxes again). The phone: the page bar (`{n} selected` · Select all … Done) + the bottom action bar (Clear · Move {n} to
  Trash), the tab bar hidden. A click on a finished output picks
  its ROW (a swap ×2 lights both; `n` counts the outputs that leave); a running output is .45 and waits. Move → the rows
  leave the Feed and the lightbox rail at once; the toast `Moved 2 to Trash · Open` (→ Saved › Trash). Before phase-bk
  the verb answers itself: "Not moved to Trash — The Trash migration is not applied yet — nothing was moved." (the
  selection kept; nothing asked of the route).
- **Press and hold** (HS1, 2026-10-25 — Daniel: "select needs to work when i hold down"; `src/lib/ui/useHold.ts`, one hook
  for every tile, mouse and touch alike): 450 ms held still on a finished output enters Select mode with its row picked
  (no lightbox; the click after the hold is swallowed); in the mode a hold is a click (a toggle — Saved › Trash, always
  selecting, the same); a short press opens as before; a touch press that moves more than 8 px (a scroll) does nothing —
  a mouse one paints (SP1, above); a running output: nothing. No long-press menu / text selection / image drag on the tiles (feed.css). Walk:
  `design/showcase/hs1-walk.mjs`.
- The filter's Status is Finished · Running (Failed went — a failed row is never in the Feed).

### Saved › Trash — `/saved?folder=trash`
- The pane: **Trash** last (a hairline above it, the trash glyph, the count of rows) — no chevron, no ⋯ menu, no drop.
- The view (`src/components/saved/TrashView.tsx`): the outputs as the Feed's own media tiles (FeedGrid — the still, a video
  plays on hover), always selectable (a click picks the row), header row 1's set bar `{n} selected · Select all · Clear ·
  Restore {n}` (the phone: the summary + the action bar Clear · Restore {n}); row 2 the count only. Empty: "Nothing in
  Trash. Outputs moved out of the Feed land here — Restore brings them back." Before phase-bk: "The Trash migration is not
  applied yet — nothing is in Trash."

### History
- Every row stays listed; a run holding a trashed row wears the chip **in Trash** (a run of one) / **{n} in Trash** (of
  several) after its result words — List, Board, Strips and the phone's three (`historyModel.trashChipOf` / `withTrashed`;
  the ids from `GET /api/saved/trash?ids=1`).

### MCP (+3 → 92 tools; free primitives)
`list_feed {include?: "trash", mode?, character_id?, limit?, cursor?, full?}` — the Feed as the owner sees it (no failed /
cancelled, nothing in Trash; `include: "trash"` adds the Trash, each with `trashed_at`; compact like get_job) ·
`feed_trash {ids}` → `{trashed, already, missing}` · `feed_restore {ids}` → `{restored, already, missing}` (ids as get_job
takes them). Before phase-bk: feed_trash / feed_restore / include "trash" refused in words; list_feed as before.

### Goldens
`saved:golden` (k) · `feed:ui-golden` (p) + the filter repinned · `history:ui-golden` TR · `mcp:saved-golden` D ·
`mcp:notes-golden` (92 tools) · `mcp:reviews-golden` (the other slices' tools named).

### Not done / open
- The lightbox has no "Move to Trash" row (Select mode is the one way in, as briefed).
- A character's page, Search and the shell's default ambient still show a trashed row (only the Feed, its rail and
  list_feed leave it out — the brief's scope).
- A row the agent trashes that the Feed would not show (a model run with no character) is counted in Trash but has no tile
  there (the view draws the Feed's set).
- The folder read skips its `system is null` filter for a minute after it saw the column missing (per server instance):
  just after phase-bk is applied, a Trash folder made in that minute could show as a plain folder for that long there.
