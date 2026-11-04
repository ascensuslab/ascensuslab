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
  **Default for…**, **Open original** (the stored file, a new tab) and **Rename · Move to · Remove** for that one picture
  (the window's writes; Remove takes the row only — the file stays in storage).
- **Default for…** (outfits only): a menu of the characters; choosing one makes this picture her default outfit
  (`PATCH /api/characters {id, default_outfit_id}`); choosing the one already set clears it — the character page's words,
  "No default outfit". The ★ chips read the characters' `default_outfit_id` once with the page and again after a write.
- **Phone (≤ 700 px)**: the Feed · Trending Hub · Saved switch has no room for a fourth segment at 390 (≈ 300 px needed,
  252 px free), so the phone opens the Library from the **account menu** (its first row) as a pushed screen (Back → the
  Feed, as Costs). Below the strip: the window's sideways folder buttons, the search row, the sub-header with Upload ·
  Manage, the 3-across grid; Manage hides the tab bar and shows the window's bottom bar.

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
chip, Default for… → the PATCH) · `npm run shell:golden` · `npm run models:page-golden` (the nine tabs).
