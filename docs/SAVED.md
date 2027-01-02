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

**PI1 (2026-10-28 — Daniel: "images must be able to do anything by themselves … saved by themselves … like they are a
separate entity" → "go."; `opus5-changes/2026-10-28-saved-pictures/`):** a save may name ONE PICTURE of a post: the pointer
carries the post id and the picture's index. The same picture may sit in several folders, once per folder; the whole post
and one of its pictures may both sit in one folder (two pointers — neither stands for the other). A picture save shows,
moves, removes, downloads and counts as ONE item; it always knows its post. Nothing is copied. **The address** of a picture
everywhere the user or the agent sees it is `<post id>#<n>`, **n 1-based** (the lightbox's `2/7`, the tile's corner, the
export's `<id>#n`, the Studio's `photo=trending:<id>#n`, the MCP's ids); the column is 0-based (-1 = the whole post). The
one mapping: `model.ts` `pictureRef(id, index)` ↔ `readPictureRef("<id>#<n>")`. Only a POST (a carousel — a single photo
is a carousel of 1) has pictures; `<reel>#1` is `missing`.

## Data — `supabase/phase-bg-saved.sql` (applied 2026-10-19)
- `saved_folders` — `id`, `user_id`, `parent_id` (null = top level; cascade), `name`, `sort`, `created_at`, `updated_at`.
  The name is unique among siblings, case aside (an expression index — the MCP resolves "Anna/walking reels" by path),
  1–80 characters, never "/". Depth ≤ 4 levels, enforced in code (`src/lib/saved/model.ts` MAX_DEPTH).
  **No loops (SV3a, 2026-12-05 — in code, no database rule):** `store.moveFolder` reads the ancestry again after its
  write; a move that closed a loop with another move made at the same time (A into B while B went into A) is undone (its
  old parent back) and refused — `SAVED_ERR.moveLoop`, 409. A loop already in the rows never hides a folder:
  `buildTree` draws each loop from its first folder at the top (its node's `parent_id` null), the others under it;
  `levelOf` / `pathOf` / `subtreeIds` / `loopsAbove` stop on a loop; moving any of its folders to the top repairs it.
- `saved_items` — `id`, `user_id`, `folder_id` (cascade), `item_id` → `trending_items(id)`, `character_id` (the For
  character at the save; set null when the character goes), `note` (≤ 2000; SN1: the words, then `Outfit: <url>` — `lib/saved/note.ts`), `sort`, `created_at`; unique
  `(user_id, folder_id, item_id)`. Indexes `(user_id, folder_id, sort)` and `(user_id, item_id)`.
- RLS: select / insert / update / delete own rows (insert / update also check the folder — or the parent — is the
  user's); the service role everything. The app writes through the service role, scoped to the user in code.
- **SO1: generation pointers in any folder** — NO migration: phase-bk (applied 2026-10-25) already holds
  `saved_items.generation_id` (→ generations, on delete cascade), the check `saved_items_one_target`, the unique
  `(user_id, folder_id, generation_id)` (the outputs' upsert's `onConflict`) and the insert / update policies that check the
  generation is the user's. A pointer to an output carries the ROW's own character (`character_id`, else
  `params.characterIds[0]`, else `params.run.characterId` — `model.rowCharacterOf`; a character that is gone → none).
- **PI1: a picture of a post — `supabase/phase-bq-saved-pictures.sql`** (written by Fable; APPLIED 2026-10-28
  on Daniel's word — 1,090 rows, all -1): `saved_items.media_index int not null default -1` (-1 = the whole post — every pointer written
  before; 0, 1, 2 … = `TrendingItem.media[n]`), the checks `media_index >= -1` and "a picture index only on a post pointer"
  (`saved_items_media_with_item`), the unique `(user_id, folder_id, item_id)` replaced by `saved_items_item_media_key`
  `(user_id, folder_id, item_id, media_index)` — the reels' upsert's `onConflict` (a generation pointer keeps -1 and its
  own `saved_items_generation_key`). `saved_items_item_idx (user_id, item_id)` unchanged (any picture of a post marks it).
  **Before it is applied** the store answers every pointer as a whole one (`media_index` -1, the column never asked), a
  whole-post write uses the old key, and a write naming a picture → `SavedMissingError` with "Saved pictures are being set
  up — the migration is not applied yet" (the routes' 503 `{ error, setup: true }`; the MCP's words). One probe per server
  instance (`store.ts savedPicturesReady` — true for good, false re-asked after a minute; trash.ts's shape); a write that
  meets the old key gone (42P10 — applied within the minute) asks again and writes on the new one.
- **SV2a: a picture keeps its own file — `supabase/2026-12-05-saved-picture-file.sql`** (APPLIED 2026-12-05 by Daniel; Daniel
  2026-12-05: "store the file itself"): `saved_items.file jsonb` (nullable) = the save's own stored copy of its picture,
  OUR storage only: `{ url, poster_url?, key?, content_type?, src? }` (`src` = the address it was copied from,
  without its query string). **When it is set:** after `saveItems` writes a NEW picture pointer (media_index ≥ 0), after
  the answer (`db.pin` → `store.ts pinPictures`, next/server `after()`): the picture is copied through copy.ts's
  `copyMany` for a remote picture (the key `uploads/{user}/trending/{post}/{n}-{sha1 of the source address without
  query}.{ext}`, HEAD-and-reuse). **SV2c:** a picture already on OUR storage no longer passes through unless it is this
  user's own pin — one under `trends/…` (the agency's positional key, re-written / purged by its CRM) or `trending/…`
  gets the save's OWN copy (`store.ts copyStoredPicture`: a server-side CopyObject, `r2.ts copyInR2`, to the same key
  shape hashed with the source's address + ETag, HEAD-and-reuse; a video's poster object copied beside it, none → no
  `poster_url`); nothing is ever written under `trends/` or `trending/`. Files pinned there before are repinned by
  `npm run saved:pin-backfill -- --repin-shared [--apply]` (`replaceSharedFile`, the one sanctioned replacement),
  checked to be ours (`model.savedFileOf` — `isOwnStorageUrl`), then written only where `file` is null. A failed pin
  leaves `file` null (the pointer reads by position, as before) and logs one warn line (no query string). A save of the
  same pointer again never touches it (the upsert ignores duplicates); `moveItems` keeps it (the row moves; SV3a: a move
  onto a folder already holding the same save keeps ONE pointer there — the folder's uniqueness — answers it in
  `already`, and the Saved page's toast says "N were already there — kept once." (`savedView.moveDetailOf`)) and, when the
  target folder already holds that picture without a file, hands it to the pointer kept; `unsave` as before (the R2
  object stays). The Trash carries it (the row as jsonb — `to_jsonb` / `jsonb_populate_record` copy every column).
  **What reads prefer:** `listSaved`'s picture entry carries `file` (`SavedEntryFile { url, poster_url, kind }` — the kind
  from the stored type, else the extension); `groupSaves` keeps a picture entry whose post lost that picture when one of
  its pointers has a file (without one it is left out, as before); the post's shared `item.media` is never rewritten.
  `model.entryMedia(entry)` = what to show: the pinned file, else `item.media[slide]`, else null. **Before it is applied**
  (`store.ts savedFileReady`, the pictures' probe's shape, asked only once media_index is there) nothing reads, writes or
  copies a file — every query is today's.
- **SV2b: the screens read the pinned file** (`src/lib/saved/pinned.ts` `pinnedOf` — a picture entry's own file, own
  storage only; else null and the caller does exactly what it did before). The Saved tab: the row carries `file`
  (`EntryRow.file`); Select (`savedPick`), the tile, the lightbox and Compare go through `entryMedia` (an entry whose post
  lost the picture stays when it has a file); the lightbox item (`trendingModel.lbItemsOfEntry(r, slide, _, file)`) shows
  the file, `post.index` = the picture saved; Download original from the tile or either lightbox takes the pinned file AS
  IS (`downloadUrl`, no `/api/trending/copy` call). The set's Download (`/api/export/zip`): a picture asked alone with a
  file is that file (`exportEntries.savedEntries(…, pinned)`, read by `pinnedByPicture` behind both probes). The Studio's
  Saved source (`SourcePane` → `source/trending/model.ts dropOfEntry`): the drop carries `TrendingDrop.file`, and
  `bringOver.ts bringTrending` brings it as it is (no copy; a video one longer than the place's cut → `/api/video/trim`
  of it), cached under `file|<url>|…` — never the positional `image|<id>|<slide>` entry. Untouched (by position, on
  purpose): the Trending page's own tiles (the live post), the use badges (OG1 counts runs by the post's place), Do
  manually (opens the whole post), the clip picker (`run/clipSources.ts` skips pictures).
  **The backfill** of the saves made before SV2a (and of failed pins): `npm run saved:pin-backfill` — DRY-RUN by default
  (per account, first 8 characters of its id: picture pointers with no file, how many still readable at their place);
  `-- --apply [--limit N] [--account <uuid>]` pins them with the SAME code as a save (`pinPictures` / `copySavedPicture`,
  4 at a time), prints pinned / already pinned / position gone / failed, re-runnable (only `file is null` rows). Without
  the column: one line, exit 0. It pins the picture at that position TODAY — a post re-ordered before it runs cannot be
  recovered.

**SVS1 (2026-12-16 — the owner: "the saved menu from the app is the same saved as in the studio"):** the Studio's Saved
source shows what this page shows: the same folder pane (`SavedTree` without `edit` = browse only; the open folders
`SAVED_OPEN_KEY` shared), a folder's reels then its outputs (`savedOutputTiles`), read page by page. Folders are made and
changed here only. `docs/changes/2026-12-16-studio-saved-svs1.md`. **Replaced by SL2 (below): the Studio's Saved is
this page itself.**

## Code
- `src/lib/saved/model.ts` (pure, client-safe): the words (`SAVED_COPY`, `SAVED_ERR`), the tree (`buildTree` — own /
  total counts, a reel in a folder and its subfolder counted once), the rules (`createRule`, `renameRule`,
  `moveFolderRule` — the depth cap counts the moved subtree's height), paths (`splitPath`, `findByPath`), the list
  (`groupSaves` → one entry per reel, its saves newest first; `filterEntries` Type · Character (the save's) · search
  (handle, caption, note); `sortEntries` saved newest · the Trending Hub's four (SV1) · posted newest · length), the URL, the routes' body readers.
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

- **PI1 in the code:** `SaveRow.media_index`; `SavedEntry.slide` (0-based; null = the whole post — `groupSaves` groups by
  (post, picture); a picture the post no longer has is left out, its pointer kept); `targetOf` `p:<post>:<index>` — the tree,
  the meta and `deleteFolder`'s words count a picture as one target; `filterEntries` (a picture's type = its post's) /
  `sortEntries` (length = the picture's own file's — a photo 0, a video slide its seconds; ties by the entry's id); the
  bodies' `ids` and `?items=` take `<id>#<n>` (`TARGET_ID_RE`). `saveItems` checks a picture is there (`db.items` — a stored
  carousel with that many files; else `missing` as given); `holding` / `unsave` / `moveItems` act on the EXACT pointer;
  `savedCounts` per post = distinct folders holding the post or any picture of it; `SavedDb.picturesReady`. The memory
  database: `MemSaved.pictures` (false = phase-bq not applied).

- **LT1 in the code (2026-11-04 — pages; `docs/changes/2026-11-04-load-time-lt1.md`):** Daniel: "when I go to saved … it
  takes a lot of time to load … it should be instant" (measured: 1.9–4.1 s and 2 395 KB for 1 000 entries — `item.media`
  1 621 KB, 16 chunk reads one after the other, the limit applied after loading everything).
  - `GET /api/saved/items` takes `offset` (≥ 0, default 0) beside `limit` (1–1 000, default **120** = `LIST_PAGE`; was 1 000):
    BOTH lists are cut `[offset, offset + limit)` after the filter and the sort (stable: the sort, then the id). The answer
    gains `offset`, `limit`, `has_more` (either list goes on), `entry_total` / `output_total` (each list's whole size);
    `total` stays their sum.
  - What a page reads (`store.listSaved`; `model.windowedList`): the **cheap** read — sort "saved" with no Type /
    Character / search, i.e. every read the Saved tab makes and the MCP's `list_saved` without a filter — takes the page
    from the POINTERS (`savedOrder` / `savedOutputOrder`: the "saved" order before any item is read) and reads only that
    page's items (`db.items` — ≤ 120 ids) and its rows (`db.ownRows`; the outputs' visibility through the lean read
    first). Every other sort or filter needs the items' / the rows' own fields (posted, length, the type, the handle /
    caption / note, the outputs' character and prompt) and loads them all, as before, then cuts. In the cheap read
    `entry_total` counts the reel targets the pointers name: a reel whose store row has no file any more (never in
    practice — a pointer's FK cascades with its row) counts there and drops out of its page.
  - The entries' media are LEAN (`model.leanMedia`, applied once in `listSaved` — the store's own reads keep the full
    item): every entry kept (a carousel's slide count), each with `kind · url · poster_url · width · height ·
    duration_seconds · bytes` — what the tab reads (the tile, the lightbox's shape and its "MP4 · 13.4 MB" row, the Length
    sort); `content_type` and anything else stay out.
  - `dbSaved.items` / `ownRows` read their chunks of 100 at once (≤ 10 in flight), not one after the other.

## The Saved tab — `/saved?folder=<id>&type=&character=&sort=&q=`
- The strip (NV1, 2026-11-05): **Saved** is an item of the Media tab (Characters · Saved · Library · History) — the tab
  reads "Media · Saved" while it is open. The phone: a row of the bar's Media sheet; the bar lights Media, the root strip's
  title reads "Saved" (SV1 had it in the strip after Trending and in the phone's Feed · Trending · Saved switch, retired).
- Desktop: header row 1 `Saved / Anna / walking reels` · `{n} reels in {m} folders` (the set bar at the right); row 2 ~~Type
  (All ∣ Reels ∣ Carousels) · Character · Sort · search · Include subfolders (a folder open; remembered per browser)~~ —
  **SL1 (2026-12-16): Kind · From · Sort · search · Filters, folder cards first; see "Folders open like Finder" below** · the
  count (VT2, 2026-10-25: Sound and Select left the row — the app's one volume in the floating control; the hover box). Left the 260 px pane (the Library window's tree look): All saved, the folders (chevrons,
  counts, the ⋯ menu Rename · New subfolder · Move to… · Empty folder… · Delete — Delete asks first, in words), `+ New folder` at the foot.
  **EF1 (2026-12-21 — Andrei's ask via Bartolic: "remove everything start fresh in some of the folders"): Empty folder…**
  asks in the menu's place (« Empty “Katzu”? All 159 saves in it leave Saved, subfolders included — the folders stay.
  Nothing is deleted: … Trash keeps it 30 days. » · Cancel · Empty folder) and takes every save in the folder AND its
  subfolders out of Saved — both kinds, an output in Trash's pointer too — as ONE Trash row « N saves from <path> » (the
  shell's « Moved to Trash · Undo »; Restore puts every pointer back). The folders stay, her folder too (Delete is refused
  there — `herFolderDelete`), so the folder starts fresh. Off (.4, « Nothing in this folder to take out ») while the
  row's count is 0. Pointers only: no reel, output or file is touched. `store.emptyFolder` (`db.saves` of `subtreeIds` →
  `db.deleteSaves` with the label), `DELETE /api/saved/folders?id=&empty=1` → `{ unsaved, outputs, trash }`,
  `useSaved.emptySavedFolder` (Undo + the saved marks told), `SavedTree` `FolderMenu` (`onEmpty`), `SavedPage` `onEmpty`;
  golden `saved:golden` (ef1). `docs/changes/2026-12-21-saved-empty-folder-ef1.md`.
  Right Trending's reels grid (hover sound, Done per character, the bookmark left off here). Drag a tile onto a folder row =
  move it there (desktop, mouse; from All saved it saves it there).
- The lightbox is Trending's (Copy this reel…, Do manually in the Studio, Save to…, Download original, Open original, Copy
  id) + `In: Anna / walking reels` · Move to… · Remove from folder (All saved: "Remove from Saved" = every folder). A reel
  that leaves the view steps the lightbox to its neighbour.
- Select mode: ~~Trending's set bar + Move to… · Remove (the phone: Clear · the folder · Remove · Copy…)~~ — **the set bar
  per the rule (SR3, Studio round 11, 2026-10-31 — see "The set bar and the Studio panel" below)**. VT2 (2026-10-25,
  Daniel's change A): no Select button — a reel's hover box (desktop) or the hold (HS1) enters it; Done (the set bar's right
  end / the phone's summary line), Esc or Clear leave it. The view tools (shape · − · +) and the sound float
  bottom-right (`shell/ViewTools.tsx`; the phone: Filter · Rows/Squares · the sound).
- **Drag to keep selecting; the empty set leaves the mode** (SP1, 2026-10-25 — Daniel: "there is still no hold down mouse
  button to keep selecting, and also when I deselect the last selected item it should automatically go back to
  hover-to-select"; `src/lib/ui/useHold.ts` `usePaint`): a mouse press on a reel's picture (or its box) that moves past
  8 px PAINTS — the first reel takes the opposite of its state (out of the mode: the mode on with it), every reel the
  pointer enters takes the same (never toggled back, each once), the release ends it, its click swallowed (no lightbox);
  a carousel is skipped. Where a tile is also dragged onto a folder, which of the two a press does: SD1, the next point. Touch: unchanged (a drag scrolls, the hold enters). The mode is on only while something is
  picked: unpicking the last reel (a click, a paint, Clear — the phone's too — Remove, Move to…, the Copy sheet's last ×)
  ends it at once — the set bar goes, the hover boxes are back. Saved › Trash paints too (any row) and keeps an empty set
  (the hint; nothing to leave). Walk: `design/showcase/sp1-walk.mjs`.
- **Drag the selection onto a folder** (SD1, 2026-12-14 — Adam: select 24 outputs, press on one, drag them onto another
  folder; desktop, mouse). One rule for reels and outputs (`src/lib/ui/useHold.ts` `dragAction`): a SELECTED tile's picture,
  moved at once or after a hold → drags the whole selection, reels and outputs together; its **checkbox** (a 28 px target)
  → paints (unselects); an UNSELECTED tile moved before 450 ms → paints (selects), held first → drags alone (the rest stays
  picked); the line under a reel drags. A mouse held still on a selected tile changes nothing: its release is a click. More
  than one item shows the Library's stack with its count (`components/ui/dragGhost.ts`; a video = its still).
  The tree: the folder under the drag is lit, a closed one held over for 600 ms opens; All saved and Trash are no targets.
  The drop (`savedView.dropPlanOf`) = the set bar's Move to…: the same groups (Include subfolders: each out of its own
  folder), the save guard's question, toasts and counts; from All saved it saves there too. Everything already there:
  "Already in Elena", nothing sent. Done → the dropped items leave the selection; failed → the selection is kept, the toast
  says so. **Undo** (10 s, a drop's toast and Move to…'s): only when every item moved and none was already there — the
  route answers counts, not which. Golden: `saved:golden` and `feed:ui-golden` (sd1); the gesture in a browser on fake data:
  `scripts/saved-drag-walk.mts`.
- **Filters** (FL1, 2026-12-14): one button after the search, its number = how many are on; a popover (Feed filter's look),
  on the phone the same sections in the filter sheet. ANDed with each other and with Type · Character · search:
  | Section | Keeps | URL |
  | --- | --- | --- |
  | Person (team mode) | `Saved by`: an item this person saved · `Made by`: an output they generated. A dropdown unfolding in place (FL3): Everyone, the live team, the removed people the items name; never the shared login (anyone named "admin", live or removed) | `who=<id>`, `by=made` |
  | Outputs | Photos · Videos (outputs only) | `kind=photo` `video` |
  | Content Tracker (when connected) | Sent = there or on its way · Not sent yet = never sent or failed (outputs only, per file: the tile's mark) | `ct=sent` `unsent` |
  | Remade | Already remade = marked Done OR the ✦ number > 0 · Not remade yet; With: any character or one (saves from Trending only) | `remade=yes` `no`, `with=<character>` |
  | Saved | Any time · Today · Last 7 days · Last 30 days, the viewer's local days | `when=today` `7d` `30d` |
  The rules: `model.ts` `entryPasses` / `outputPasses` / `ctPasses` (pure). `Saved by` and the date must be answered by the
  SAME save, and the tile and its opened item sign that save. While Remade is on, a tile's Done mark speaks for the `With`
  character. An item whose answer is not read yet (or whose read failed) is left out and counted: "3 not checked yet". A link
  naming a section the account doesn't have (solo, no Content Tracker), or a person not in the list, filters nothing there; several
  people (an address of before FL3): the first one in the list. Any of them = every page read
  first (`windowedList`). The folder pane's counts don't move. The route and the MCP's `list_saved` know none of them.
  Data: `started_by` beside `saved_by` on the list's output rows (team accounts); the runs, marks and Content Tracker states
  the page already reads; only Remade adds a request (POST `/api/originals`, the list's runs at once, while it is on).
  Parts: `components/ui/filters/`, `lib/filters/` (`people.ts` is the Library's too). Golden: `saved:golden` (fl1); in a browser on
  fake data: `scripts/saved-filters-walk.mts`.
- **Sort (SV1, 2026-12-14; `docs/changes/2026-12-14-sv1-saved-sort.md`):** Saved newest (default, never in the URL; RV1: the button then reads « Sort ») · Trending now
  (`sort=trending_now`) · Trending (all time) (`trending`) · Most viewed (`views`) · Most liked (`likes`) · Posted newest (`posted`) ·
  Length (`length`); each row has its line on hover (`components/saved/savedSort.ts`), the phone's sheet one chip each. The four middle
  ones are the Trending Hub's: `model.sortEntries` calls `lib/trending/order.ts` `orderIds` (multiplier × engagement nudge, worn by age
  for Trending now; views per hour when no save in the list has a multiplier) on `item.stats`, the numbers the tile shows: the stored
  Hub row's, read with the list. A picture = its post's. Without the number: last; ties: saved newest. Outputs have no numbers: they
  stay in their own block, saved newest. Posted newest = the Hub's Latest (SV2):
  a reel by `stats.posted_at`, else the day it was added; an output by the day it was made.
- **The four Hub sorts are ordered by the server (SV3, 2026-12-14; `docs/changes/2026-12-14-sv3-saved-fast-rank.md`):** `GET /api/saved/items?sort=…&order=1`
  = the first page + the whole order as ids (`model.SavedRank`), made by `store.rankSaved` from light columns (`db.rankRows`) with the model's own
  functions, Type / Character / search applied; `POST /api/saved/page` = the next pages by those ids; `POST /api/saved/viral` = the ↗ after the
  tiles (Most viewed / Most liked). The grid (`useSavedRank`, `savedRank.ts`) shows `SavedWait`'s skeleton until the order is in, never another
  order first; a list loaded whole is ordered in the browser. The popover's filters stay the browser's. Goldens: `saved-rank:golden`.
- **The ↗ of a followed profile's reel (SV2, 2026-12-14; `docs/changes/2026-12-14-sv2-saved-viral.md`):** the mirror sends none, so the
  list's read computes the Hub's own number (`db.viral` → `lib/trending/libraryHistory.ts`: the profile's whole library through
  `stored.ts readLibraryRows`, `libraryMultipliersRaw`, rounded to 0.1 as the badge) and puts it in `item.stats.viral_multiplier`: the
  tile shows it, both Trending sorts rank on it. It comes WITH the page (SV3: after the tiles under Most viewed / Most liked). A multiplier the mirror sent is kept; no views, a
  profile no longer followed or a failed read → none. Libraries are kept 10 min per server instance and shared between instances (SV3, Next's data cache; SV4: fresh 2 h, ≤ 7 days old); Server-Timing's `viral` says the cost.
- **Read ahead (SV4, 2026-12-14; `docs/changes/2026-12-14-sv4-saved-trending-warm.md`):** the list's first page has every library the Trending sorts need
  read after the answer (`store.warmTrending` → `libraryHistory.warmLibraries`: once per 10 min, ≤ 5 at once, behind any request someone waits
  for). `order.partial` = some multipliers could not be read: `useSavedRank` asks again once and moves tiles only on an untouched grid.
- Empty: "Save reels from Trending Hub into folders of your own. Nothing is copied twice." + New folder; an empty folder
  "Nothing in this folder yet." (LT1, 2026-11-04: the page is named "Trending Hub" wherever a user reads it.)
- **Pages (LT1, 2026-11-04):** the tab reads the list in pages of 120 in the default order (the server reads only that
  page's items). The next page loads when the grid's end comes into view — an IntersectionObserver on a 1 px sentinel
  (`.svd-more`, `data-saved-more`) in the scroller, 800 px ahead; under the reels while their list goes on, else under the
  outputs; one read at a time; a page joins the loaded ones only where they end (`model.appendSavedPage` — a page read
  before a re-read is dropped). The phone the same (the same scroller). A filter (Type, Character, search) or a sort other
  than Saved newest works on EVERY entry, as before: the rest loads first (pages of 1 000), then the page's own filter and
  sort run; Select all the same (it picks once everything is in; a second press asks again). A write's re-read keeps the
  loaded window (up to 1 000) so the grid does not shrink under the reader. While pages are missing the count line reads
  the whole set's (`entry_total` · `output_total`); the empty states wait for the last page.
- **The outputs (SO1, 2026-10-28):** a folder (and All saved) lists its reels as before, then its OUTPUTS as a second block —
  a 28 px heading `Outputs · {n}` (the Feed's day-heading look; skipped when none) and the Feed's tiles (`FeedGrid` over
  `feedItemsOf(rows, NO_RUNS)`, as Saved › Trash draws them; the floating control's shape — squares → squares, rows →
  rows; the size from the reels' columns: 9 · 8 → 0, 7 → 1, 6 → 2 (default), 5 → 3, 4 → 4). No reels: the block alone.
  ONE Select mode over both blocks (the reels' picks + the outputs' rows; the mode = either non-empty): a finished
  output's hover box, the hold and the paint as on the Feed; `{n} selected` counts both (SV4: an output as ONE save, its row);
  Move to… / Remove per pointer kind; Download = the reels' zip run, then the outputs' (`useDownloadSet("rows")`), one busy
  state. The outputs open in a second lightbox (the Feed's variant; `In:` · Move to… · Remove, Save to… above them).
  Counts: the pane and the header's meta take both kinds (`{n} saved in {m} folders`; one kind alone → that one); the
  grid's line `{r} reels · {o} outputs` (SV4: `(n files)` added when they differ); Type gains **Outputs**. The phone: the same block under the reels.
  Drag an output tile onto a folder: SD1 (above).
- Phone: a 44 px bar (the folder button → a sheet with the pane), 2-up tiles (Squares crops them 1:1), the filter sheet
  behind the corner control's Filter (VT2 — Sound and Select left the bar).
- **A picture saved alone (PI1, 2026-10-28):** one tile showing THAT picture (`media[slide]`; SV2b: its own stored file
  first — `entryMedia`), the corner `{n}/{N}` (the
  carousel corner's look — the whole post reads `1/N`); a photo plays nothing on hover, a video slide plays as a reel does.
  Its lightbox item is that one picture (keyed `pic:<id>#<n>` — the whole post's walk keeps `<id>`, `<id>#1`… — so a post
  and its picture in one folder open apart); the top bar's id and Copy id = its address `<id>#<n>`; the Info rows lead with
  **Picture · 2 of 7 in the post**; In: · Move to… · Remove act on that pointer; Do manually opens the Studio on it; Download
  original saves that picture (a whole post's slide its own slide). **Select** now takes every entry with its file — a reel,
  a whole post, a picture (`savedPick`; SR3: the Studio panel sends the reels to Wan 3.0, a picture to Image, a post to
  Carousel — the set's Copy sheet is retired); the set bar's Move to… /
  Remove act per pointer, Download sends `<id>#<n>` (one file) or the post's id (every file), Copy ids lists the entries'
  ids. Drag a picture tile onto a folder = move (or, from All saved, save) that picture. **Counts:** `{n} reels`, the pane
  and the header's meta count ENTRIES — a picture saved alone is one (a post and its picture: two). Type: a picture is
  Carousels. The URL is unchanged.

- **Download (DL1, 2026-10-27):** a third set-bar verb, `Download` (the phone: an icon). It zips the picked reels' stored copies from our storage (`POST /api/export/zip { saved }`; one file downloads directly). A reel still only at the agency is left out. Saved › Trash has `Download {n}` beside Restore. See docs/HAIRLINE_2026-10.md §12.

### The set bar and the Studio panel (SR3, Studio round 11, 2026-10-31)
The designer's round 11 (`design/2026-10-31-saturday-studio-brief/handoff/studio-round-11/` CHANGES §4, `RULE-actions.md` —
"actions are buttons, not underlined text"); Saved's bar is Trending's (docs/TRENDING.md "The set bar and the Studio
panel") with Saved's own verbs; no designer drawing of Saved (§9) — the same parts.
- **Desktop** (`TrendingSelect` `ActionSetBar` + `ToolsSaved`): the selection pill (Select all {n} · `{n} selected` — its
  title the set in words, `5 reels and 2 outputs` — · ×) · the tools pill, icon buttons with full-word tooltips and the
  count: **Move to a collection** (the picker under it) · **Download {n} originals** (DL1's two runs, off and aria-busy
  while one runs) · **Copy {n} ids** (the entries' ids) · **Remove from folder** (All saved: **Remove from
  Saved**; RS1, 2026-12-14: in words, a bookmark with a minus — never the trash glyph, which means delete; its hover says
  where the selection stays, `removeSayOf`: All generations, the Trending Hub; under 1320 px the icon alone) · the black **Do in the Studio** (no price; off at .4 when the set holds nothing the Studio
  takes — outputs only) · Done. The underlined Move to… / Remove / Download, the black `Copy n reels… ≈ $x` and its
  price are gone.
- **The phone** (`PhoneActionBar`): Move · Download as icon buttons 48 high on a first line, then Remove in words beside the
  black Do in the Studio (RS1: two lines, 136 high; Copy ids stays off at 390, as SV1 had it); the summary line keeps `{n} selected` · Select all · Done.
- **Do in the Studio** opens the Studio panel (`trending/panel/StudioPanel`, src `saved`): a reel goes to Wan 3.0 (several →
  `/studio/wan?reels=…&for=&src=saved`, the bulk; one → `/studio/wan?reel=…&for=`), a picture saved alone to Image
  (`/studio/image?photo=trending:<id>#<n>`), a whole post to Carousel (`/studio/carousel?photo=trending:<id>`) — Image and
  Carousel take ONE this round (a set of several opens the first; the line says so). Only the main kind's destination can
  be picked; an output has none and is left out (counted in the lines). For = the character chips (default: the set's
  saved-for character when they share one, else the page's Character, else the last used). Open ends Select mode.
- The set's Copy sheet, its Queue, the `Queued` toast and the bar's price are retired on Saved (BRIEF decision 8); the
  lightbox's one-reel Copy sheet (`Copy this reel… ≈ $x`) is unchanged.

## Folders open like Finder (SL1, 2026-12-16 — `docs/changes/2026-12-16-saved-logic-sl1.md`)
The owner: "we dont know whats where really … click on the model folder it doesnt actually shwo subfolders it just shows
outputs … the filtering doesnt really work well"; his word on the proposal: "ok thats good ig lets do it like this".
- **An open folder** = its subfolders as cards first (`FolderCards`: four previews, name, count — `cardWords`;
  SL7: no card carries a tag), then the saves in the folder itself under "In {name} itself". A card opens the
  folder; a desktop drag onto a card moves there (the tree's drop). "Include subfolders" (`rs.saved.subfolders`) is gone.
- **Row 2**: Kind (All · Videos · Photos — both kinds, by the item's own media: `entryKindOf`) · From (All · Trending ·
  Our generations; URL `from=trending|ours` — SL6: the words are now All · Generated · To copy, uploads are To copy; SL7: Originals) · Sort · search · Filters (Saved by, Content Tracker, Remade, When;
  `popoverCount`). Remade → From Trending; Content Tracker or a "Made" person → From Our generations (`withFromOf`);
  turned off again (or the popover's Clear) → From back to All.
  Old `type=` links read as Kind + From (`pageUrlOf`). `character=` is ignored: the girl is the folder (`herOfFolder`).
- **Narrowing** (a search, or any filter, inside a folder) = everything inside it, one flat grid, the line "Everything
  inside {name}" + Clear; no cards while narrowing.
- **Recently saved** (RV1, 2027-01-02, the owner: "filter by recent action or like recently saved in saved"): row 2's own button
  beside Sort (the phone: a chip under Sort), URL `sort=recent`. Everything saved here in ONE list, newest first, day by day, in a
  folder with everything inside it: no cards, no shelves. A day = one block per kind, the kind saved last first
  (`savedView.recentDaysOf`); while pages are missing nothing older than where both lists are complete is drawn
  (`recentFloorOf`). Goes with Kind, From, search and every filter. Only `saved_items.created_at` counts: a move or a note
  leaves no date. `docs/changes/2027-01-02-saved-recent-rv1.md`.
- **The saved tag = who saved it** (SL5, the owner 12-16: "instead of where it's saved, show who saved it … if you click
  on that button, it will show where it's saved"): every tile, top right on an output, bottom left on a reel — the saver
  and the day ("Saved · day" when no one is known); outputs also carry who made them (FT1's tag, team mode). A press →
  `SavedWhere.tsx`, every folder it is in (`lib/saved/whereRead.ts`, a direct `saved_items` read); a row opens it.
  Not in Select mode or the Trash. `docs/changes/2026-12-16-saved-who-sl5.md`.
- **Studio › Saved** (SL2, the owner 12-16: "the saved in studio must be exactly the same as the saved there"): the page
  itself — `SavedView({ nav, embed })` mounted by `studio/play/source/saved/SavedSource.tsx` (the query kept with the
  Studio's view `KeptView.svq`, not the URL; tiles drag into the bar or take + on the phone, the lightbox's and Select's
  "Put … in the bar"; no Do in the Studio; SL4: a drag there never paints a selection unless Select mode is on).
  `docs/changes/2026-12-16-studio-saved-sl2.md`.
- **Generations first** (SL3, the owner 12-16: "make sure the generations are priority on top in subfolder"; **removed by
  SL7, 2026-12-21**: no folder leads any more — siblings by sort, then name): among a
  folder's subfolders, Generations led whatever its sort (`model.buildTree`, `isGenerationsName`) — the pane, the cards,
  the Studio, the Save picker. Opening a folder opens its branch in the pane.
- Walks: `scripts/saved-cards-walk.mts`, `scripts/studio-saved-walk.mts` (fake data, Playwright; `PLAYWRIGHT_CORE=…`).
- **Her Generations folder** (SL1; **gone since SL7** — see « No Generations folders ») was made with her folder
  (`store.ensureGenerations`, from `characterFolder`); the six missing
  ones + the move of the 148 loose outputs (to the Generations of the girl each was made for):
  `supabase/saved-folders-2026-12/02-generations-folders.sql`.

## Upload from the computer (SU1, 2026-12-17 — `docs/changes/2026-12-17-saved-upload-su1.md`)
The owner: "upload content directly to saved locally it should be as easy as drag and drop" · "also multiple content" ·
"it should look nice and be fast".
- **Drop files** anywhere on the page: the open folder's grid is ringed + the chip « Drop to upload to {path} »; over a
  folder card or a pane row that folder lights and is named; on All saved / Trash the drop opens the Save picker's
  `upload` mode. **Upload** button in the title row (phone: 44 px icon). Off in the Studio's embed
  (`useSavedUpload({ on: !embed })`), paused while the lightbox / a picker / Compare / a drop question is open.
- **The file** goes browser → R2 (`uploadClient.uploadFile`, `library: false`; never re-encoded), 4 at a time; finished
  files are filed by `POST /api/saved/uploads` one request at a time (≤ 50 each). Each = one completed `generations` row
  (`model` "upload", `endpoint`/`mode` "edit", `params.edit` + `params.upload`; `uploadRowOf`), saved by
  `store.saveOutputs`: an output in Saved, tagged « Upload » in All generations; $0 for money readers.
- **Takes** JPEG / PNG / WebP / GIF / AVIF ≤ 32 MB, MP4 / WebM ≤ 500 MB (`UPLOAD_MAX_BYTES`, shared with the presign),
  500 a drop; HEIC / MOV / other types / too big are named with the reason on the tray row (or a toast if nothing is taken).
- **Progress** = a running-jobs tray row (`lib/uploads/`, `runTray/UploadRow.tsx`), by the bytes; the row opens the folder.
- Golden `npm run saved-upload:golden`; walk `scripts/saved-upload-walk.mts` (fake data, synthetic file drags).

## Imported: uploads are their own kind (UA1, 2026-12-21 — `docs/changes/2026-12-21-saved-imported-ua1.md`)
The owner, after a teammate saw made pictures under « To copy » (36 Qwen swaps uploaded through Saved's Upload): "no
uploads should count as uploads/imported unless we move it to other we can move it to other category with right click
on in lightbox if that item id is in imported". This replaces SL6's « an upload is an original ».
- **Three kinds of file in Saved**: **Generated** (made in the app), **Imported** (uploaded through Saved's Upload; where
  every upload starts), **Originals** (saved from Trending). From = **All · Generated · Originals · Imported** (URL keys
  `ours` / `trending` / `uploads`); every folder's shelves read Generated, Imported, Originals; the card words « 2
  generated · 1 imported · 5 originals » (a zero part is left out).
- **Moving an upload to another kind**: on an imported (or counted) file, the right-click menu has its own group
  « Count as Generated » / « Count as Original » / « Back to Imported » (the two it is not), and the Lightbox's Saved
  rows show « Counts as · Imported » with the same two buttons. With files selected, the menu counts the whole
  selection (« Count 36 selected as Generated »); only uploads change, anything else in it is left as it is. A toast
  says how many changed. It is the account's: everyone on it sees the file under its new kind.
- **Where it is kept**: `generations.params.saved_as` = `"generated"` | `"original"` on the upload's row (model `upload`,
  mode `edit`); no key = Imported. No migration. `PATCH /api/saved/uploads` `{ids (≤ 200), as}` changes only the
  caller's own live upload rows (`paramsCountedAs`), answers `{changed, same, missing}`; `countUploadsAs` (useSaved)
  chunks it and refreshes the tiles. The menu reads the class at open (`uploadClassOfRow`), the Lightbox from the row.
- **Counts**: `SavedDb.uploadSets` → the tree's `imported` / `up_originals` (an upload counted as Generated is in
  neither); **All generations** = outputs − imported − counted originals, so a counted-Generated upload shows there.
- Pure helpers `lib/saved/upload.ts` (`uploadClassOf`, `outputClassOf`, `paramsCountedAs`, `readCountAsBody`,
  `COUNT_AS_COPY`), `model.ts` (`outputFromOf`, `cardWords`); goldens `saved:golden` (ua1), `saved-upload:golden`,
  `content-menu:golden` (F10–F12, G13); walk `scripts/saved-cards-walk.mts` section 10.

## No Generations folders (SL7, 2026-12-21 — `docs/changes/2026-12-21-saved-no-generations-sl7.md`)
The owner: "The team doesn't really like that we have a generations folder, and then we can also simultaneously filter
through just generated. So the generations folder kind of doesn't make sense … we have our folders like Anna Branding,
RealUniGirl, ViroReels … and we just save the generations inside those folders, and then when we go into saved, we have
the filter to filter through generated and … original saved content." What if a generation fits no content type? —
his "ok go" on the proposal: it sits loose in the girl's own folder.
- **A generation lands** in the content folder of the reel it was made from (`store.homeInside` rule 1), else the one
  this person last saved a generation into for her (rule 2), else **her own folder** (CF1 — the top-level folder linked
  to her), loose, with no subfolder; no character → nothing picked. The Studio's Save and the Feed's quick Save
  (`findOutputs`, `quickSaveHomeOf`), CT's "Save for her" (`ctHomeFolderOf`), the guard's « Save to Katzu instead » and
  « Each model's folder » (`saveGuard.herSaveFolderOf`) all mean her own folder now. Any folder can still be picked.
- **No folder is special by name**: `GENERATIONS_FOLDER`, `isGenerationsName`, `generationsPathOf`, SL3's first place in
  `buildTree`, `store.ensureGenerations` (and its two calls in `characterFolder`), the card's « Save falls back here » tag
  and the `.lands` CSS are removed. A folder someone names « Generations » is an ordinary folder.
- **The filter** (the same on every folder, her top folder included): **From = All · Generated · Originals**. On her top
  folder it looks through everything inside (SL1's narrowing: one flat grid, each tile tagged with its folder), so
  Elena + Generated = every generation of hers wherever it is filed. The shelves read **Generated** then **Originals**
  (was To copy); cards: « 2 generated · 6 originals ». The keys stay `ours` / `trending` (old links). The pane's **All
  generations** row (SL6) still lists every generation of every girl.
- **Existing Generations folders**: `supabase/saved-folders-2026-12/03-dissolve-generations-folders.sql` (on Bartolic's
  "apply" — records `docs/changes/2026-12-21-saved-no-generations-records.md`): each pointer moves to the folder holding
  the reel it was made from (`generations.run_id` → `workflow_runs.params.originals`) when that is saved in her folders,
  else up into her folder; the emptied Generations folders are removed. Dry run 12-21: 101 pointers — 98 up into her
  folder, 3 into Biker girl / Playback / Talking.
- Walk `scripts/saved-cards-walk.mts` (44/44), `studio-saved-walk.mts` (33/33); goldens `saved:golden`, `save-guard:golden`,
  `feed:ui-golden` repinned (named in the log).

## Two shelves: Generated · Originals (SL6, 2026-12-17; the second shelf was « To copy » until SL7 — `docs/changes/2026-12-17-saved-shelves-sl6.md`)
The owner: "When we save content, we want to save it to that exact folder, except that exact folder already has videos
that are not generated that we just want to copy" · "we need to be clearly able to distinguish between generated content
and content that needs to be copied or is imported or saved from trending"; his pick: "Same folder, two shelves".
- **Every folder** = **Generated · N** on top (outputs made in the app), then **Originals · N** (uploaded files, then the
  Trending reels, posts and pictures; « To copy » before SL7). One sentinel under everything; the list is still cut at one offset for both kinds.
- **From** = All · Generated (`ours`) · Originals (`trending`): an upload was an original (`outputPasses`, `isUploadRow`) until UA1 gave uploads their own Imported kind.
- **All generations** — the pane's row under All saved (`SavedTree generated`): All saved + From Generated; the count =
  outputs − uploads (`SavedTree.uploads`, `SavedDb.uploadIds`). Leaving it for a folder / the Trash sets From back to All.
- **Every output tile** carries its foot tag (no longer team mode only): a spark + who made it (« Generated »), or an
  arrow + who uploaded it (« Uploaded ») — `TileTag` `mark`. Cards: « N generated · M to copy » (`cardWords`).
- **Save starts in the content folder** — `store.homeInside` (inside her folders): the folder holding most of the reels
  the outputs were made from (`params.originals`, `SavedDb.sourcesOfRows`), else the one this person last saved an output
  into, else her own folder (SL7; her Generations folder before). The Studio's Save and the Feed tile's quick Save (`findSavedOutputs` → `home`).
- Golden `saved:golden` section `(sl6)`; walk `scripts/saved-cards-walk.mts` section 9.

## Save to… (Trending and Saved)
The lightbox rail's `Save to…` (outline, the bookmark) under Do manually; the phone's details sheet the same; Trending's set
bar `Save to…` (the phone: a bookmark button). **SO1:** the Feed's and a character's Made with lightbox (desktop rail and
the phone's details sheet) get `Save to…` right after Download original on a finished output — a pointer to its ROW (tip:
"Save this output into one of your folders — a pointer, nothing is copied"; the same line `Saved to … · Open`, + a
toast); the Feed's set bar gets `Save to…` between Download and Move to Trash (the phone: the bookmark) — the picker with
the set's finished rows, then the toast `Saved {n} to Anna / best` · Open; Select mode stays on. The picker's head counts
each kind (`2 outputs`), "Already here" counts both. History's lightbox: not in this slice. The picker (`src/components/saved/SavePicker.tsx`; desktop a popover on the
popup glass, the phone a tall sheet): Find a folder, the tree with counts, "Already here" (a check) where every reel already
sits, Save. **SP3 (2026-12-03):** the picker only lists folders that exist — no New folder in it and no suggested
"Generations" row (and, since SL7, no Generations folder at all); folders are made in Saved. No price anywhere. The For character of the
lightbox (or the set's shared one, else the page's Character) rides on the save. After a save: `Saved to Anna / walking
reels · Open` in the rail (the set bar: a toast with Open), no navigation; the tile's bookmark shows at once ("Saved",
"Saved in 2 folders"). **PI1:** on a post's slide (every slide of a carousel — a single photo too) the picker carries a
two-way switch at its head — **This picture** (default) · **Whole post** (the Type filter's seg look; the phone: a row at
the top of the sheet); the ids follow it (`<id>#<n>` or `<id>`), "Already here" too (the exact pointer). The row now
remounts per slide (its `Saved to … · Open` line belongs to the picture). On a reel: no switch. The bookmark on Trending's
tile counts the folders holding the post or any picture of it.

## The Studio's Save (SS3, 2026-12-03; « Generations » until SL7, 2026-12-21 — see « No Generations folders »)
The owner: "in saved you have all these models, and then each model should have … a generations folder … we just put the
outputs in there" — then: "you should be able to save wherever you want to". The Image / Video Studio's `Save` (a try's
header; `Save {n}` in Sessions' set bar) opens **the Feed's folder picker** (`SavePicker`: Find a folder, the tree, New
folder…) on the outputs' rows, starting on **her content folder** (SL6 — « Two shelves » above), else **her own folder** (SL7; it was `<her folder>/Generations`) — her folder is the one linked to her (CF1,
"Her folder" below; made and linked by the lookup when she has none), shown first in the tree; no character (or a deleted
one) → nothing picked; several characters → the one most of them are of. Picked as it opens, its branch open;
not there yet, it shows where it would go marked **New** and is made on Save (each missing name, `createSavedFolder`). Any
folder can be picked instead. Pointers only (SO1's `saved_items.generation_id` via `POST /api/saved/items`, each carrying
its row's character) — nothing copied, nothing spent; a folder already holding them says "Already here". The Studio names
outputs by their files, so the route first resolves each URL to the account's own generation row (`image_urls` overlap,
archived rows left out); a file that is none of them (Keyframe, Draw — browser files) is counted as `missing` and named in
the toast.
- `POST /api/saved/outputs { urls: [1–200 https URLs] }` → `{ rows (in the files' order), missing, home (a path) }`, reads
  only — `src/app/api/saved/outputs/route.ts`; `store.findOutputs`, `SavedDb.rowIdsOfUrls`; `model.generationsPathOf`,
  `readGenerationsSaveBody`, `GENERATIONS_SAVE_MAX` (SL7: `generationsPathOf` and `GENERATIONS_FOLDER` are gone).
- The picker's start folder (any save may name one, `PickerMode` save `home`): `savedView.homeAtOf` (there → its id, else
  the deepest folder that is), `homeOpenOf`. SP3: picked only when it exists; otherwise its branch opens with nothing picked.
- The client: `useSaved.findSavedOutputs`; the Studio's `session/SaveTries.tsx` (`SaveButton`, `useSaveTries` → the picker
  on `<body>`; the toast "Saved to Isa" · Open).
- Golden: `saved:golden` section (o).

## Her folder (CF1, 2026-12-03 — every character owns one top-level folder)
The owner: "whenever a new model or character is created, automatically attach it to a folder in saved tied to its name …
we still have freedom to do any subfolders in there". `saved_folders.character_id` (`supabase/2026-12-03-saved-character-folders.sql`:
no FK on purpose — a character in the Trash keeps her id and gets her folder back on restore; one folder per character,
a partial unique index; only a top-level folder carries one, a check). Production's six links (Anna → Anna Lush, Aria →
the new Aria, Elena, Isa, Katzu, Valentine) were confirmed by the owner: `supabase/saved-folders-2026-12/01-link-character-folders.sql`.
- **Made**: `charactersServer.createCharacter` → `store.characterFolder` — a free top-level folder named exactly as she is
  (case aside) is linked, else one is made by her name ("Mia 2"… when that name is another character's folder;
  `model.characterFolderPlan`). Never fails the character's own write; a folder not made then is made by the Studio's
  next Save of her outputs.
- **Renamed**: renaming her renames her folder (`renameCharacterFolder`, `model.renamedFolderOf`), kept as it is when another
  top-level folder holds the new name. Renaming the folder itself is free; the link holds.
- **Retired / deleted** (rule fixed by SV3a, 2026-12-05): nothing happens to the folder or its saves — the folder, its
  subfolders and every save in them stay (a save's own `character_id` is set null by its FK; the save stays). While she
  is there her folder can't be deleted or moved under another (`SAVED_ERR.herFolderDelete` / `herFolderTop`). Once she
  is deleted (in the Trash or for good) it is an ordinary folder: `tree` draws it plain (`buildTree`'s `live` — no
  person glyph, not "hers" in the pickers), it can be deleted, and it can be moved under another folder — that move
  clears its link (`character_id` null; only a top-level folder carries one). Left at the top, the link stays: she is
  restored from the Trash with her id → it is hers again. Her folder moved away and she comes back → the next Save of
  her outputs links a free top-level folder named as she is, or makes one (`characterFolder`). A folder still linked to
  a gone character is never "free" for a new character of the same name (she may come back): that one gets "Mia 2".
  A new save never names a gone character: `saveItems` refuses her id (`SAVED_ERR.badCharacter`), `saveOutputs`
  writes none, the Studio's start folder is only looked up for a character still there (`findOutputs`).
- Subfolders inside it are free, as everywhere. Free top-level folders stay as they are.
- The Studio's Save picker: `savedView.leadFirst` puts the start folder's top folder (hers) first.
- Golden: `saved:golden` section (o), the CF1 checks.

## The save guard (SG1, 2026-12-13 — another character's folder asks first)
Adam: content made FOR one character saved straight into ANOTHER character's folder is "almost always a mistake". The
Saved picker's Save / Move here (`SavePicker.tsx` — the one door of every output save and move) checks first: an
output's character = its row's own (`rowCharacterOf`); a folder's = its top folder's link (CF1, any depth). One output
made for a live character other than the folder's → `SaveGuardDialog` (the app's `.rs-dialog`): « This was made for
Katzu. » « Save it to Elena’s folder anyway? » · [Save to Katzu instead] (only when every item is hers and her folder is
there: her own folder — SL7; her Generations before) · [Save to Elena anyway] · **[Cancel]** (main, focused; Esc / Enter / the scrim;
back to the folder list). Several at once: one question, « 3 of 5 were made for Katzu. ». A move says « Move … »; a
move inside her own folder never asks. No question: the same character, a free folder, an unknown / deleted character,
anything that is no output (reels, a post's pictures, uploads). The rows' characters and the names are read in the
browser as the picker opens (`useSaveGuard.ts`; a failed read = no question). SD1 (2026-12-14): outputs DROPPED on a
folder of the pane have no picker, so the page asks the same question itself (Cancel = nothing moves, the selection kept). Pure rule: `src/lib/saved/saveGuard.ts`;
golden `npm run save-guard:golden`; `docs/changes/2026-12-13-sg1-save-guard.md`.

## Each model's folder (SG2, 2026-12-14 — one save, several models)
Adam: a selection of several models' outputs had to go into ONE folder. In the Saved picker, a save of outputs made for
two live characters or more (with a folder each) shows one row above the folders: « Each model’s folder », with the split
under it (« Aria 20 · Katzu 14 · Anna 12 »). Each output goes to the default folder of the model it was made for
(`saveGuard.herSaveFolderOf`: her own folder — SL7; her Generations before). Outputs with no known character, or whose character has
no folder, stay out, and the row says so (« 3 without a model folder stay out »). Picked from the start until the user
picks another row; hidden while « Find a folder » is in use. No SG1 question. One save per model, in sequence: one that
fails shows its error and the picker stays open; Save again never saves an output twice. The toast: « Saved 46 to 3 models’
folders », the split and what stayed out, Open → Saved. The Content Tracker's « Choose a folder » offers it only when
nothing stays out (its send goes on as if every file was saved). One model, a move, reels, a post's pictures: the picker
as before. Pure rule: `src/lib/saved/saveSplit.ts`; golden `npm run save-guard:golden` (section E);
`docs/changes/2026-12-14-sg2-each-model-folder.md`.

## Saved as a source
- The Studio's clip picker: Trending · **Saved** · Library · History · Upload — the folder menu over the grid (a folder
  shows its subfolders' reels too); a pick = the reel's trending id (`takeReel`, the copy on demand runs).
- The Run popover's Change inputs: Trending · **Saved** · History · Upload with the same folder menu; a Saved pick is copied
  at Run exactly as a Trending pick (`Editor.tsx`).
- ~~The Copy sheet: the Saved set bar's Copy with… hands the selected reels to the sheet as Trending's does.~~ SR3
  (2026-10-31): the set goes through the Studio panel (Do in the Studio → Wan 3.0 / Image / Carousel); the lightbox's
  one-reel Copy sheet stays.

## MCP (`src/lib/mcp/tools/saved.ts` — 89 tools; AR5 adds the Feed's Trash below — 92)
`list_saved_folders` · `list_saved {folder?, recursive?, type?, character?, limit}` (compact: id · handle · seconds · folder
· also_in · for · note · done_for · saved_at) · `save_items {folder (id or path, created when missing), ids, character?,
note?}` · `unsave_items` · `move_saved {from, to (created when missing), ids}` · `create_saved_folder {path}` ·
`rename_saved_folder` · `delete_saved_folder {id, force?}`. The ids are the trending ids `get_trending_item` takes.
**SO1:** `save_items` / `unsave_items` / `move_saved` take `job_ids` beside `ids` (the owner's jobs, as get_job takes them;
at least one of the two; one count over both; an unknown id or another owner's job → `missing`); `list_saved` answers
`outputs` (get_job's compact view + `saves [{folder, note, saved_at}]`; a job in Trash left out), `output_count`, and
takes `type: "output"`; `list_saved_folders` answers `reels` / `outputs` per folder and overall. Still 92 tools.
**PI1:** `save_items` / `unsave_items` / `move_saved` `ids` take `<id>#<n>` — "a trending id, or `<id>#<n>` for picture n of
a post, 1-based as the lightbox shows it" (that exact save; `#0` → a schema refusal; past the end → `missing`); `list_saved`
items gain `picture` (n, 1-based; null = the whole post / a reel) and `pictures` (the post's count); `list_saved_folders`
counts as the tree does. Before phase-bq a picture is refused in the pictures' words. No new tool.

## What a number counts · an edit's folder · the folder list (SV3b, 2026-12-05)
- **Two units, each said (SV4 rule, replaces SV3b's).** Every number on the Saved page counts **saves** — a reel, a
  post, a picture, an output's ROW (a swap ×4 is ONE output) — except where it says **files** (an output's pictures:
  the swap ×4 has 4). Saves: the tree's badges and All saved's (tooltip `SAVED_COPY.countTip`), the header's meta
  ("{n} saved" once an output is in it), the count line and the Outputs heading (their outputs number), the set bar's
  `{n} selected`, `Select all {n}` (pages missing or not), **Remove {n}** and its toast, Move's toast details, the
  picker's header, Trash (`{n} in Trash`, its badge's tooltip `TRASH_COPY.countTip`, its `{n} selected`, Restore {n}
  and its toast). Files: **Download {n} originals** (Saved's and the Trash's — the zip takes every file; its hover
  `SAVED_COPY.downloadTip` says the number can be higher than the selection's). Where the two differ the files are
  said beside: the count line `2 outputs (5 files)`, the heading `Outputs · 2 (5 files)` (hover `SAVED_COPY.filesTip`),
  the `{n} selected` hover `1 reel and 1 output · 5 files` (`SAVED_COPY.setTitle`). While pages are missing the count
  line takes the server's sizes (outputs = saves) and adds the files once every output is read
  (`savedView.countTextOf`); the set's rows and files: `savedView.outSavesOf`. Unchanged: the Feed's own counts.
- **An edit is filed where its original is (LE1), on every page.** Save as new in the lightbox's retouch makes a NEW
  output; when the original sits in a Saved folder the edit is saved there too — the Saved tab's folder in view, the
  Feed's first folder of the original by path (its saved tag's first; `useSavedMarks.savedFolderOf`,
  `LbSaved.editFolderOf`). An original in no folder → the edit is not filed: **no output is ever filed on its own** —
  not a generation, not an edit, not "her folder" (CF1 only makes and links the folder; Save starts on
  her content folder or her own folder (SL7; `<her folder>/Generations` before) and the person picks). The edit carries the original's character, so its own Save starts
  there too.
- **The folder list is read fresh** on mount by the Saved page, every save picker, the Feed and the Studio's saved tags
  (`useSavedTree({ fresh: true })` → `freshSavedTree`: no read while one runs or within 2 s of the last); a folder
  made or renamed elsewhere shows on the next visit without a reload.

## Goldens
`npm run saved:golden` (68; SO1 151 — section (l); PI1 189 — section (m); LT1 203 — section (n), the pages; SS3 208 — section (o), the Studio's Save (Generations until SL7); SV3a 288 — section (v): loops, moves onto duplicates, a gone character's folder; SV3b 295 — section (w): what a number counts, an edit's folder, the Feed's fresh folder list; SV4 299 — section (x): every count says its unit; RS1 + 3 in (x); FL1 354, FL3 356 — section (fl1): the Filters) · `npm run mcp:saved-golden` (30; SO1 61 — section E; PI1 74 — section F) · `trending:ui-golden` (m), PI1 (q) · `trending:copy-golden` SV1, PI1 DM ·
`studio:ui-golden` SV1 · `shell:golden` (the eight tabs, the phone switch).

## Not done / open
- ~~Carousels can't be picked in Select mode (Trending's rule); a carousel moves through its lightbox.~~ PI1 (2026-10-28):
  on Saved a whole post and a picture are picked like a reel (Trending's own grid keeps its rule).
- PI1 not built (docs/TO_IMPLEMENT.md "PI1 follow-ups"): Recreate's slide-1 rule (a set of posts); picking single pictures in
  Trending's grid (the tile is the post); a saved picture as a Studio source from the Saved tab (the clip pickers skip
  picture entries); the Feed / History.
- The folder ⋯ menu on the phone sits in the folder sheet (no drag on the phone).
- `sort` on folders / saves is stored but not editable yet (folders by name; saves newest first).
- ~~The list reads up to 1 000 saves per view (`LIST_MAX`); paging when someone holds more.~~ LT1 (2026-11-04): pages of
  120, more on scroll. Open: `withCopies` (src/lib/trending/copies.ts — not LT1's) still reads `trending_copies` in chunks
  one after the other (2 for a page; 17 when a filter loads everything).
- SO1 not built: a saved mark on the Feed's tiles and an `In:` row in the Feed's lightbox (only the Saved tab shows where an
  output sits); ~~drag an output tile onto a folder~~ (SD1, 2026-12-14); History's lightbox (it shows failed rows too); a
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
  a mouse one paints (SP1, above; in Saved it may drag: SD1); a running output: nothing. No long-press menu / text selection / image drag on the tiles (feed.css). Walk:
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
