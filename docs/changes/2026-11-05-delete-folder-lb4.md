# 2026-11-05 · LB4 — delete an EMPTY folder in the Library (Fable; one Opus agent) — 

**Ask.** Daniel, 2026-11-05 ~14:5xZ: "how do i delete a folder?" → (Fable: today a folder vanishes when its pictures leave it, except
one made with "New folder", which keeps its `wardrobe_folders` row with no way to drop it) → "ok make sure i can delete a folder in
the library, only if its empty tho". Brief: `opus5-changes/2026-11-05-delete-folder-lb4/BRIEF.md`; notes beside it.

**The slice.**
- **The route**: `DELETE /api/wardrobe { folder: "<path>" }` beside `{ id }` (session; the account's). 400 "That folder cannot be
  deleted." for the top, a kind's top word (`outfits` · `backgrounds` · `props`) or a character's folder (`character:<id>` —
  virtual); the folder words for a non-path. 409 "The folder is not empty — move or remove its pictures first." while any picture of
  the account sits in it or under it — nothing changes. Else the `wardrobe_folders` rows for the path and every path under it are
  deleted, each by its exact path → `{ ok: true, removed }` (0 = a folder that only ever existed as its pictures' paths). Rows
  only — no picture, no file. The core is `deleteWardrobeFolder` (`src/lib/wardrobeServer.ts`); a "*" in a name (PostgREST's LIKE
  wildcard, not escapable) makes the picture check read the matches and compare them exactly.
- **The rules** (`src/lib/wardrobe.ts`, client-safe): `isFixedFolder(path)` (never deleted) and `canDeleteFolder(path, items)` (not
  fixed, nothing in it or under it); `FOLDER_FIXED` / `FOLDER_NOT_EMPTY` (the route's words); the fetcher `deleteLibraryFolder(path)`.
- **The page** (desktop): every folder row but Everything, Backgrounds / Misc and the characters' carries a quiet "…" at its right
  (hover / focus; always on a touch screen) → one item, **Delete folder** — live on an empty folder, off with the title "Move or
  remove its pictures first." otherwise → the shell's confirm ("Delete <name>?" · "The folder goes; it holds no pictures." · Delete
  / Keep) → the route → the Library read again, "<name> deleted"; the deleted folder open → Everything. The menu sits fixed at the
  "…" (the tree's list scrolls — a scroll closes it); Esc closes it. The Library has no folder rename, so the menu has one item.
- **The phone**: the folder buttons have no menu — while an EMPTY folder is open the sub-header reads `<name> · Delete folder ·
  Upload · Manage` (the button in place of "0 pictures"; the empty line under the grid says it), the same confirm.
- **The pick window** (the Studio's pickers) gets none of it — its three renders stay byte for byte (`library:ui-golden` (v)).

**Files.** EDIT `src/app/api/wardrobe/route.ts`, `src/lib/{wardrobe.ts,wardrobeServer.ts}`, `src/components/library/{LibraryBody.tsx,
libraryModel.ts,library.css,LibraryPage.tsx (one line: the golden's start type)}`, `scripts/{library-ui-golden.mts,hardening-golden.mts}`,
`docs/LIBRARY.md` ("Deleting a folder"); NEW this file. Untouched: `src/lib/wan/**`, `src/lib/apiRoute.ts`, `supabase/**`, the MCP
tools, the pick window (`Library.tsx`, `openLibrary.tsx`), `.env*`. No SQL, no migration, nothing deleted anywhere real.

**Gates (agent).** tsc 0 · lint 0 errors (27 warnings, none in the slice's files) · library:ui 134 (was 120; no repin) · hardening 121
(was 111 at the start — the tree's other in-flight slice included; + 10 for J, no repin) · workflows:library-ui 170 · wan 7/7 ·
mcp:notes 92 tools · characters:ui 117 · wardrobe:links 32 · wardrobe:uses 47 · wardrobe:labels 11 · cache 100 · mcp:manage 225 ·
shell 149 · models:page 321 · build clean.

**Migration?** No.

**Fable's walk** (to do): 1440 light + dark — New folder → its row's "…" → Delete folder → the confirm → gone (open → Everything); a
folder with pictures → the item off with its title; Backgrounds / Misc / the characters / Everything have no "…"; 390 — an empty folder
open → Delete folder in the sub-header; the Studio's pick window unchanged; 0 console errors.

**Fable's walk (`design/showcase/lb4-walk.mjs`, untracked; the dev server; as daniel in the team): 13/13, 0 console errors (15:5xZ).** New folder
→ the row for `outfits/walk-…` and its "…" in the tree → the menu's Delete folder live → the confirm (the shell's `rs-dialog`, Delete) → the row
gone and the tree without it; `outfits/casual` (105 pictures): the item disabled with "Move or remove its pictures first."; no "…" on
Everything, Backgrounds, Misc or a character's row; `DELETE { folder: "outfits" }` → 400 "That folder cannot be deleted.", `outfits/casual` →
409 "The folder is not empty — move or remove its pictures first."; dark; the phone (390): an empty folder open shows the sub-header's Delete
folder button → the confirm → the row gone, Everything opens. The gates re-run with LG1 in the tree: library:ui 134 · hardening 121.

