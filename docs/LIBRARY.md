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
The kinds are the three top folders. They read **Clothing** (`outfits/…`), **Backgrounds** (`backgrounds/…`) and **Misc**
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
- **Phone (≤ 700 px)**: the Feed · Trending Hub · Saved switch has no room for a fourth segment at 390 (≈ 300 px needed,
  252 px free), so the phone opens the Library from the **account menu** (its first row) as a pushed screen (Back → the
  Feed, as Costs). Below the strip: the window's sideways folder buttons, the search row, the sub-header with Upload ·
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
chip, Default for… → the PATCH; LB2: Used in, the scrollbar check) · `npm run wardrobe:uses-golden` (LB2: the URL collector,
recordRunUses, createRun's call, the uses route, the uploads/ rule and the dedupe, uploadFile's filing) ·
`npm run shell:golden` · `npm run models:page-golden` (the nine tabs).

## The scrollbars (LB2)
The tree and the detail scroll with the app's hairline bar (`src/app/hairline.css`: 6 px, no track). An element rule with
`scrollbar-width:thin` makes Chrome ≥ 121 draw its own thin bar and ignore the `::-webkit-scrollbar` rules — so none is set
(Firefox gets `thin` from hairline.css' `@supports not selector(::-webkit-scrollbar)` rule).
