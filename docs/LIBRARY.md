# Library — the team's shared references (LB1, 2026-11-04)

Daniel, 2026-11-04: "we need library for clothing / background / misc items … it's basically Saved but for other stuff that's
not content … Library should be a shared thing where we store whatever references we need" → "go". **Saved is content**
(agency reels and our own outputs, `docs/SAVED.md`); **the Library is references** — the clothes, the backgrounds, the props
and anything else a video can be made with. Brief, notes, patch: `opus5-changes/2026-11-04-library-tab/`; the log
`docs/changes/2026-11-04-library-tab-lb1.md`. Shared across the team once TM1 exists (`docs/changes/2026-11-04-team-plan.md`);
today it is one library per account.

## What it is (unchanged underneath)
The wardrobe of 2026-09-25b (`docs/CHARACTERS_BULK_WAN.md` "Wardrobe"; `src/lib/wardrobe.ts`): `wardrobe_items` rows (one
picture each, `kind` outfit · background · misc, a folder path, the R2 URL), folders = the rows' paths ∪ `wardrobe_folders`
(empty folders; the agent's carry the sparkle), labels + tags written by the agent (`docs/MCP.md` "Wardrobe labels"), a
derived one-line description (`src/lib/wardrobeDescribe.ts`). No migration, no new route: `/api/wardrobe` and
`PATCH /api/characters` (`default_outfit_id`) do everything.

## The three kinds, in Daniel's words
(LB3 changed how the PAGE draws them — "The tree, the characters' folders and the links (LB3)" below; the pick window is as
written here.) The kinds are the three top folders. They read **Clothing** (`outfits/…`), **Backgrounds** (`backgrounds/…`) and **Misc**
(`props/…`) — display only: the paths, `kind`, `LIBRARY_TOP` and the R2 prefixes keep their words. One map,
`topFolderWord` in `src/components/library/libraryModel.ts`, used by the page and the window alike (the tree, the headings,
the Upload caption "to Clothing", the phone's folder buttons "Clothing/street", the page's crumb). Every other folder keeps
its own name ("elena", "plan 3 picks").

## The page — `/library`
`src/app/(app)/library/page.tsx` → `src/components/library/LibraryPage.tsx`. A strip tab right after Saved. Saved's shape:
- **Header** — `Library` (+ ` / Clothing / street` while a folder is open; `Library` then goes up) · `{n} pictures in {m}
  folders` · the search · Upload · Manage / Done; row 2 is the window's sub-header (the heading · the count; managing:
  `{n} selected` · Rename · Move to · Remove).
- **Left**: the window's tree (Everything, the folders, New folder) in Saved's 260 pane. **Right**: the window's grid, as
  many columns as fit; no None tile; the Upload tile last; **★ {name}** on a picture that is a character's default outfit.
- **The URL**: `?folder=<path>&q=` (a folder pushes, the search rewrites in place — Saved's way).
- **The search** (the page's and the window's — one function, `searchPictures`): every word of the query, case aside,
  somewhere in a picture's name (its slug and its display name), its **tags** or its derived line — Daniel's rule
  (2026-10-03): the tags live in one place in the app, the search box. The folder's name alone does not match.
- **A picture's detail** (a click on a tile — the right panel, 360 px, the grid narrows; the phone: a tall sheet): the
  picture, its name (`displayNameOf`), Name (the slug Rename edits), Folder (in the words above), the derived line, the
  labels as rows (category, garments, footwear, accessories, colors, vibe, settings, season, coverage, set, quality, notes —
  only the ones present; the shape is `LABEL_SHAPE_WORDS`), the tags as words, who wears it by default, then
  **Used in** (LB2 — below), **Default for…**, **Open original** (the stored file, a new tab) and **Rename · Move to ·
  Remove** for that one picture (the window's writes; Remove takes the row only — the file stays in storage).
- **Default for…** (outfits only): a menu of the characters; choosing one makes this picture her default outfit
  (`PATCH /api/characters {id, default_outfit_id}`); choosing the one already set clears it — the character page's words,
  "No default outfit". The ★ chips read the characters' `default_outfit_id` once with the page and again after a write.
- **Phone (≤ 700 px)**: since NV1 (2026-11-05) the Library is a tab root under **Media** — the bar's Media sheet opens it and the
  root strip reads "Library" (until NV1 it was a pushed screen from the account menu, the Feed · Trending Hub · Saved switch
  having no room for a fourth segment at 390; the account menu's Library row stays). Below the strip: the window's sideways
  folder buttons, the search row, the sub-header with Upload ·
  Manage, the 3-across grid; Manage hides the tab bar and shows the window's bottom bar.

## References — every picture added as an input (LB2, 2026-11-04)
Daniel, 2026-11-04: "Let's say I just add a random picture to the reference on anything. That should actually go to the
library … as like references or something … just add like a folder references". Every PICTURE uploaded without a scope —
every input slot: the Studio's (her pictures, a role's picture, a prop, an extra, the Image / Carousel photo), the
Playground's media slots, the LLM page's pictures — is filed into the Library by `uploadFile` itself
(`src/lib/uploadClient.ts`; no per-site code): after the PUT, `POST /api/wardrobe { kind: "misc", folder: "props/references",
url, name, width, height }` through `addWardrobeItem` (the size read as the Library's own upload reads it —
`src/lib/imageSize.ts`). It shows as **Misc / references** (`LIBRARY_REFERENCES` in `src/lib/wardrobe.ts`; the kind stays
`misc`, no fourth kind). Awaited — the row exists before the run that uses the picture is created — but never fatal: a
filing error is one `console.warn` and the upload resolves with its URL. Clips (videos) and scoped uploads (the Characters',
the Library's own) file nothing.
- **The route** takes a picture under `uploads/{account}/…` as well as `wardrobe/{account}/…` (any other prefix, another
  account's, a foreign host → 400 "The picture must be uploaded first (its file belongs under your wardrobe or your
  uploads)."). The row keeps the `uploads/` URL — the file never moves or is copied (originals are sacred).
- **Dedupe**: a POST whose `url` already has a row for the account answers THAT row (200 `{ item }`, nothing written, the
  file not read again) — "Use again", a reuse from History file nothing twice.
- A reference skips the Library's pre-flight — any size, any picture format ("a random picture"; only a picture key's extension is checked, its size read from the file when it gives one, else the browser's); the Library's own uploads (`wardrobe/`) keep it.
- `uploaded_by` = the person (TM1's `actorOf`).

## Used in — from a picture to the runs it was used in (LB2)
"… when you click on it … you can go to the video that this thing was used in." `wardrobe_uses { item_id, run_id, user_id,
used_at }` (`supabase/phase-bz-library-uses.sql`; service role only, no policies; a run or a picture removed → its uses go).
- **Written** by `createRun` (`src/lib/workflows/store.ts`, its tail) through `recordRunUses` (`src/lib/wardrobeUses.ts`):
  every string in each inserted row's `inputs` (objects and arrays, depth ≤ 8) that is a file on our storage → the
  account's `wardrobe_items` with that `url` (one `in (…)` read) → one row per (picture, run), upserted on the primary key
  (duplicates ignored) — for the parent and every child. Every run path (the Studio's Prepare and its run, the Run popover,
  the Playground's run-definition, the MCP's runs, a trend's copy run) and every Library picture (a reference, an outfit, a
  background, a prop picked from the Library). Awaited, never thrown: the table missing → one warning per process.
- **Read** by `GET /api/wardrobe/uses?id=<item>` → `{ uses: [{ runId, at, name, status }] }`, newest first, ≤ 50; `name` =
  the run's name as History shows it (`workflowRunName` in `src/lib/imageEdit/models.ts` — History's run rows read it
  too), `at` = the run's `created_at`; a batch's children whose parent is listed are left out (the parent's row stands for
  the batch; a child alone keeps its row); another account's picture → 404 "wardrobe item not found"; the table missing →
  `{ uses: [] }`.
- **Shown** in the picture's detail (the panel and the phone sheet), between the rows and the actions: **Used in**, one row a
  run — `<name> · 4 Nov` (Saved's short date) linking to `/history/<run>`; none → "Not used in a run yet" (mute). Read each
  time the open picture changes; nothing while it loads (no spinner).

## The tree, the characters' folders and the links (LB3, 2026-11-05)
Daniel, 2026-11-05: "we have to put everything in one folder … and then under everything, there's like specific like loaned,
random, lingerie … and then most importantly, we have character linked clothing … by default there's a clothing directory that is
linked to character, and then you can add from everything to those characters, and it also should display there … it should be
clear on the library page, so the model directories come first, and under them it's everything." Brief, notes:
`opus5-changes/2026-11-05-library-characters-lb3/`; the log `docs/changes/2026-11-05-library-characters-lb3.md`.
- **The page's tree** (`libraryModel.pageTree`; display only — every path and `kind` stays, the Studio's pickers, the agent's tools
  and the R2 prefixes read them): FIRST the characters, one folder each in the characters' order under a small "Characters" label —
  `?folder=character:<id>`, virtual (no path, no `wardrobe_folders` row). THEN **Everything** (the whole Library, as the root was):
  its children are Clothing's folders hoisted (`outfits/gym` shows as "gym", one level in; `outfits/agent/upscaled` keeps its
  nesting; the `outfits` folder itself has no row — it IS Everything: `?folder=outfits` opens Everything), then **Backgrounds**
  (`backgrounds/…`) and **Misc** (`props/…`) as two ordinary folders under it, then any other top folder by name. The header's
  "{n} pictures in {m} folders" counts the real folders as before; the search is unchanged, but in a character's folder it searches
  within her folder (her row stays lit). The crumb and the detail's Folder row read the page's words (`pagePathLabels`: "Library /
  gym", "Backgrounds / rooms", her name). Move to lists Everything (= `outfits`) and its children; New folder on Everything (or in her
  folder) makes `outfits/<name>`. **The pick window keeps its tree, its words and its markup byte for byte** (`library:ui-golden` (v)
  pins the three renders' sha-256 from before LB3).
- **A character's folder** = the pictures LINKED to her + her ★ default outfit (`characters.default_outfit_id`, read live — always
  counted as linked, never copied into the table). Empty → "Nothing linked yet — add from Everything."
- **The data** — `wardrobe_character_items { item_id → wardrobe_items, character_id → characters (both on delete cascade), user_id
  (the account), added_by (the person — TM1's actorOf), added_at; primary key (item_id, character_id) }`, an index on
  (user_id, character_id), RLS on with no policies (the service role — LB2's idiom): `supabase/phase-ca-library-character-links.sql`
  (rollback beside it), **applied by Fable on Daniel's "apply"**. No backfill. Before it runs the code works: the links read as none
  (every folder holds only her default), a link write answers 503 "Character folders are not set up yet — run
  supabase/phase-ca-library-character-links.sql first." (the 42P01 / PGRST205 pattern of `wardrobeUses.ts`).
- **The API** (`src/lib/wardrobeLinks.ts`; the client-safe shapes in `src/lib/wardrobe.ts`): every `GET /api/wardrobe` answer's items
  carry `characters: string[]` — the linked character ids, in the order linked (ONE read of the table for the account, paged by
  1 000); `&character=<id>` (with `?library=1` or `?kind=`) → her folder only; another account's character → 404 "character not
  found". `POST /api/wardrobe/links { item_ids (1…500), character_id, on }` (session; any person of the account — every member works
  on the team's content): the character and EVERY picture must be the account's (else 404 in words, nothing written); on → upsert
  (a link already there is kept), off → delete; → `{ items: [{ id, characters }] }` (each asked picture's links after the write).
  The MCP tools and the Studio's pickers are untouched (they never read `characters`).
- **On the page**: (a) a picture's detail — **Add to…**, a menu of the characters (the Default for… idiom) with a tick on the folders
  it is in; choosing toggles the link; her default outfit's row is ticked but shown, not a toggle ("Default outfit"); any kind of
  picture links (Default for… stays outfits only); (b) Manage with a selection — **Add to…**, the same menu (one POST per character:
  ticked when every selected picture is in her folder → unlinks them, else links them all); (c) on desktop, drag a tile (or the
  selection it is part of) onto a character's row → linked (HTML5 drag carrying `text/x-wardrobe-items`, the ids a line; the row
  lights while one is over it); (d) in her folder **Remove from <name>** unlinks (the picture stays in Everything) — the row's Remove
  is NOT offered there; her default outfit alone has no link to remove (the button is off, its title says Default for… changes it).
  The ★ chip and Default for… are as before. Each write toasts ("Added to Aria", "2 pictures removed from Aria"); a failure toasts
  "The character folder could not be changed" with the route's words.

## Drag-and-drop upload (LB3)
"There should be an easy way to upload images … it should be like drag and drop … the whole thing should just be a big drag and drop."
- The WHOLE page is a drop zone for files: window listeners while `/library` is open (desktop and phone), reacting only to a drag
  whose types carry `"Files"` — a dragged tile never does, so linking never shows it. While files are over the page a quiet overlay
  covers the pane and the grid (`.libp-drop`, no pointer): **"Drop to upload to <folder>"** in the open folder's words (Everything,
  her name, "gym", Backgrounds, Misc).
- A drop runs the Upload tile's path (`useLibraryBody` `addFiles` → `uploadPictures`): pictures only (anything else skipped, one toast
  "Pictures only."); each: the size read (`src/lib/imageSize.ts`), `uploadFile` with the Library's scope for the folder's kind, `POST
  /api/wardrobe`, three at a time, the Upload tile counting "2 of 5"; Everything → `outfits` (kind outfit — Everything is the clothing
  library), a subfolder → that path, Backgrounds → `backgrounds`, Misc → `props`, a character's folder → `outfits` and then ONE link
  POST for the new pictures. The list is read once at the end. The Upload button / tile still opens the file dialog.

## Deleting a folder (LB4, 2026-11-05)
Daniel, 2026-11-05: "how do i delete a folder?" → "ok make sure i can delete a folder in the library, only if its empty tho". Brief,
notes: `opus5-changes/2026-11-05-delete-folder-lb4/`; the log `docs/changes/2026-11-05-delete-folder-lb4.md`.
- **What counts as a folder**: the pictures' paths ∪ the `wardrobe_folders` rows (each with its ancestors). A folder that holds
  pictures exists through their paths and goes by itself when the last one is moved or removed; an EMPTY folder exists only through
  its row (made with New folder, or by the agent — the sparkle; or a row deeper down: `outfits/trips/beach` makes `outfits/trips`
  appear). So deleting a folder = deleting its rows — never a picture, never a file. **Only an empty folder can be deleted**.
- **Never deleted** (`isFixedFolder` in `src/lib/wardrobe.ts`): Everything (the top, `""`), the kinds' tops (`outfits` — it IS
  Everything on the page —, Backgrounds `backgrounds`, Misc `props`: `LIBRARY_TOP`), a character's folder (`character:<id>` —
  virtual, a view of her links). `canDeleteFolder(path, items)` = not fixed AND no picture in it or under it.
- **The route**: `DELETE /api/wardrobe { folder: "<path>" }` (beside `{ id }`; session, the account's): 400 "That folder cannot be
  deleted." for a fixed one (the folder words for a non-path); 409 "The folder is not empty — move or remove its pictures first."
  while ANY picture of the account sits in it or under it — nothing changes; else the rows for the path and every path under it
  are deleted, each by its exact path → `{ ok: true, removed: <rows> }` (0 = a folder that only ever existed as its pictures'
  paths). The picture check is `wardrobe_items` on the service role (one row asked; a "*" in a name — PostgREST's LIKE wildcard —
  reads every match and compares exactly). `deleteWardrobeFolder` in `src/lib/wardrobeServer.ts`; the client's
  `deleteLibraryFolder(path)`. A picture moved in between the check and the delete keeps the folder alive through its path.
- **On the page** (desktop): every folder row of the tree but Everything, Backgrounds / Misc and the characters' carries a quiet
  **"…"** at its right (hover / focus; always on a touch screen; `data-folder-menu`) → a small menu on the popup glass with one item,
  **Delete folder** (`data-folder-delete`; the Library has no folder rename): live only while the folder (and everything under
  it) holds no picture, otherwise shown off with the title "Move or remove its pictures first." A click → the shell's confirm
  ("Delete <name>?" · "The folder goes; it holds no pictures." · Delete / Keep) → the route → the Library read again, a toast
  "<name> deleted"; the deleted folder (or one under it) open → Everything opens. A refusal toasts "The folder could not be
  deleted" with the route's words.
- **The phone**: the folder buttons have no menu, so while an EMPTY folder is open the sub-header reads `<name> · Delete folder ·
  Upload · Manage` — the button in place of the count ("0 pictures"; the line under the grid says it); the same confirm.
- **The pick window** (the Studio's pickers) gets none of it: its markup is pinned byte for byte (`library:ui-golden` (v)).

## Her folder on the Character page (CH1, 2026-11-05)
Daniel, 2026-11-05: "the character wardrobe or library … needs to be visible on the character page … any items you can also add
them through the character page … it should be exactly the same thing as in the library." Her page (`/characters/<id>`) has a
**Library** section after References: her folder (`character:<id>` — her linked pictures + her ★ default) drawn by the Library's
own parts, not a copy — `src/components/library/CharacterFolder.tsx` mounts `useLibraryData`, `useLibraryBody` (`characterFolders`,
its `nav` fixed on her folder; no tree, search or Manage drawn) and the page's detail, which moved as it was from `LibraryPage.tsx`
to `LibraryDetail.tsx` (`useLibraryDetail` + `DetailPanel`; the page mounts the same — its markup unchanged, `library:ui-golden`
120/120 untouched). A tile opens the detail as a right panel inside the section (the phone: the tall sheet), with "Remove from
<name>"; the Upload tile opens the file dialog; the whole SECTION is a drop zone for files ("Drop to upload to <name>" → `outfits`
+ the link — the page's path); **Add from the Library** opens the pick window (`openLibrary` — it picks one picture, so one at a
time, opening in Clothing) and links the choice to her (ONE `POST /api/wardrobe/links`), then reads the Library again; **Open in
the Library** → `/library?folder=character:<id>`. Its empty line: "Nothing linked yet — drop pictures here or add from the
Library." (`useLibraryBody`'s `emptyLinked`; the page keeps "… add from Everything."). Gate: `npm run characters:ui-golden` (l).

## The window — the pick
`openLibrary(...)` (`openLibrary.tsx` → `Library.tsx`) stays the one way to PICK a picture for a row or a node: the context
line "Picking an outfit for …", the None tile, one click picks and closes, Esc, the scrim. Its body is the page's:
`LibraryBody.tsx` (`useLibraryBody` — the state, the writes and the parts; each frame places them). The window's markup is
as before but for the three words (`scripts/library-ui-golden.mts`).

## What stays the agent's
Labels and tags are **read-only** in the app (Daniel's rule, 2026-10-03: the agent's tools write them — `wardrobe_label`,
`wardrobe_label_many`, `save_to_wardrobe`; the search box matches the tags). The detail shows them as rows and words — no
chips, no editor. The derived line follows the labels (AN1).

## Gates
`npm run library:ui-golden` (the window through the body, the words, the page at desktop and phone, the detail's rows, the ★
chip, Default for… → the PATCH; LB2: Used in, the scrollbar check; LB3: the page's tree, a character's folder, Add to… in the detail
and in Manage, Remove from <name>, the drag, the drop overlay, uploadPictures, the window byte for byte; LB4 (w): canDeleteFolder, the rows' "…" and its
menu, the phone's button, none in the window, deleteLibraryFolder) · `npm run
wardrobe:uses-golden` (LB2: the URL collector, recordRunUses, createRun's call, the uses route, the uploads/ rule and the dedupe,
uploadFile's filing) · `npm run wardrobe:links-golden` (LB3: the body reader, the links route on a fake database — upsert / delete,
the account check, a member, the 503 before the table — the GET's `characters` and `?character=`, the migration's shape) ·
`npm run hardening:golden` (LB3: the links route behind requireActiveUser, a storage-origin POST refused; LB4 J: DELETE { folder } behind
requireActiveUser, driven on an in-memory database — the 400 / 409 words, the rows for the path and under it removed, nothing with
pictures) ·
`npm run shell:golden` · `npm run models:page-golden` (the nine tabs) · `npm run characters:ui-golden` (CH1 (l): her folder on the
Character page through the shared parts — the detail byte for byte the page's).

## The scrollbars (LB2)
The tree and the detail scroll with the app's hairline bar (`src/app/hairline.css`: 6 px, no track). An element rule with
`scrollbar-width:thin` makes Chrome ≥ 121 draw its own thin bar and ignore the `::-webkit-scrollbar` rules — so none is set
(Firefox gets `thin` from hairline.css' `@supports not selector(::-webkit-scrollbar)` rule).
