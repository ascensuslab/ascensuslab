# 2026-11-05 · LB3 — the Library reorganised: the characters' folders first, then Everything; character links; drag-and-drop upload (Fable; one Opus agent) — DRAFT

**Ask.** Daniel, 2026-11-05 ~11:3xZ (spoken): "We currently have too much stuff … it's just not organized well … we have to put
everything in one folder … and then under everything, there's like specific like loaned, random, lingerie … and then most
importantly, we have character linked clothing … by default there's a clothing directory that is linked to character, and then you
can add from everything to those characters, and it also should display there … the model directories come first, and under them
it's everything … if I click upload now, it kinda opens the folder thing instead. It should be like drag and drop … the whole thing
should just be a big drag and drop." Fable's plan (told to Daniel, not vetoed): `opus5-changes/2026-11-05-library-characters-lb3/BRIEF.md`.

**The slice.**
- **The page's tree** (`libraryModel.pageTree` — display only; every path and `kind` stays): the characters first, one folder each
  under a small "Characters" label (`?folder=character:<id>`, virtual: her LINKED pictures + her ★ default outfit, always counted as
  linked; empty → "Nothing linked yet — add from Everything."), then **Everything** (the whole Library) whose children are Clothing's
  folders hoisted ("gym", not "Clothing / gym"; `outfits` itself is Everything), then Backgrounds and Misc as two ordinary folders
  under it. The header's count and the search are unchanged; in her folder the search searches within it. The crumb, the captions
  ("to Everything", "to Anna Lush") and the detail's Folder row read the page's words. **The pick window (the Studio's pickers) is
  byte for byte as before** — its tree, words and markup (the golden pins the three renders' sha-256).
- **The data.** NEW `supabase/phase-ca-library-character-links.sql` (FOR DANIEL TO REVIEW AND RUN — NOT APPLIED; rollback beside it):
  `wardrobe_character_items (item_id, character_id, user_id, added_by, added_at; pk (item_id, character_id))`, cascades from the
  picture and the character, an index on (user_id, character_id), RLS on with zero policies. No backfill (the ★ defaults are read
  live). Before it runs: the links read as none, a link write answers 503 in words.
- **The API** (`src/lib/wardrobeLinks.ts`): every `GET /api/wardrobe` item carries `characters` (one read of the table for the
  account); `&character=<id>` → her folder; `POST /api/wardrobe/links { item_ids, character_id, on }` — the account's character and
  pictures only (404 in words, nothing written), upsert / delete, the answer = the pictures' links; any person of the account.
- **On the page.** A picture's detail: **Add to…** (the characters, a tick on her folders — a toggle; her default outfit's row shown,
  not toggled). Manage: **Add to…** for the selection. Desktop: drag tiles onto a character's row → linked. In her folder: **Remove
  from <name>** (unlinks; the row's Remove is not offered there).
- **Drag-and-drop upload.** The whole page is a drop zone for files (a drag carrying "Files" — a dragged tile never does): a quiet
  overlay "Drop to upload to <folder>"; a drop runs the Upload tile's path (pictures only, the size read, the Library's scope, POST
  /api/wardrobe, then ONE link POST in her folder; the list read once at the end). The Upload button keeps the file dialog.

**Files.** NEW `src/lib/wardrobeLinks.ts`, `src/app/api/wardrobe/links/route.ts`, `supabase/phase-ca-library-character-links{,-rollback}.sql`,
`scripts/wardrobe-links-golden.mts`, this file. EDIT `src/lib/wardrobe.ts` (WardrobeItem.characters, linkWardrobeItems, the words),
`src/app/api/wardrobe/route.ts` (the GET's links + `?character=`), `src/components/library/{libraryModel.ts,LibraryBody.tsx,LibraryPage.tsx,
library.css}`, `package.json` (`wardrobe:links-golden`), the goldens (`library:ui`, `hardening`, `wardrobe:labels` — one repin),
`docs/LIBRARY.md`, `docs/CHARACTERS_BULK_WAN.md`. Untouched: `src/lib/wan/**`, `src/lib/apiRoute.ts`, the Studio's components, the MCP
tools, `src/lib/uploadClient.ts`, `Library.tsx` / `openLibrary.tsx` (the window), `.env*`. No SQL run, no upload, no paid call.

**Gates (agent).** See `opus5-changes/2026-11-05-library-characters-lb3/NOTES.md` — tsc 0 · lint 0 errors · library:ui 120 (was 76; 5
repins named) · wardrobe:links 32 (new) · hardening 95 (was 91) · wardrobe:labels 11 (1 repin: the script list) · wardrobe:uses 47 ·
workflows:library-ui 170 · team 212 · wan 7/7 · mcp:notes 48 (92 tools) · build clean.

**Migration?** Yes — `phase-ca`, for Fable to apply on Daniel's "apply" (after a backup check). The code is safe before it.

**Fable's walk** (to do): the tree; a link from the panel, from Manage and by a drag; a real drag-and-drop upload of one small picture
through CDP into a character's folder; the phone.

**Fable's part (12:2x–12:5xZ).** `phase-ca` APPLIED 2026-11-05 12:21:45Z on Daniel's "apply" (the daily backup COMPLETED 01:18Z confirmed first;
the table, RLS on, 0 policies, the two indexes). Two glue fixes: (a) the page's PHONE grid sat 260 px in — `.tr-scroll.libp-scroll{left:260px}`
(the desktop's tree pane) applied on the phone too, since LB1 (its 2026-11-04 walk shot shows the same) — `.libp-root.phone .tr-scroll.libp-scroll
{left:0}`; (b) the stale "pushed screen from the account menu" lines in LibraryPage.tsx / docs/LIBRARY.md / REPORT (NV1 made /library a Media tab
root). The gates re-run: tsc 0 · lint 0 · library:ui 120 · wardrobe:links 32 · wardrobe:uses 47 · hardening 95 · team 212 · workflows:library-ui
170 · shell 149 · mcp:notes 92 tools · wan 7/7 · build clean.
**Walk (`design/showcase/lb3-walk.mjs`, untracked; the dev server; as daniel in the team): 20/20, 0 console errors (three clean passes; one pass
answered 404 on the panel's link call and is not reproduced — the walk now logs the route's requests and answers; the direct probe of the route
as daniel answers 200 both ways).** 1440 light: the tree — the five character rows under "Characters" first, then Everything with the clothing
folders hoisted (agent, casual, dress, … swim), then Backgrounds and Misc, no Clothing top row; Anna Lush's folder empty ("Nothing linked yet —
add from Everything."); a casual picture's panel → Add to… lists the five characters → Anna → the link row written → the picture shows in her
folder → her panel offers "Remove from Anna Lush" (no plain Remove) → unlinked, the picture still in Everything; Manage: two selected → Add to… →
both linked; `POST /api/wardrobe/links on:false` 200 unlinks; a tile dragged onto her row links it (the drag carries `text/x-wardrobe-items`, no
Files); a 640×800 PNG dropped on the page in her folder: the overlay "Drop to upload to Anna Lush", the presign, the R2 PUT, the wardrobe row in
`outfits` (kind outfit, a storage URL), then the link to her; the count +1; the row removed after (the file stays in storage — three walk files,
`wardrobe/<team>/outfit/…-walk-drop`). 1440 dark. The phone (390): the character buttons first (the Characters page's order), then Everything;
her folder; the grid full width after the fix.
**Pushed as 091e4c3 (12:45Z) → run 42029894998 green (Vercel) → the /login etag flipped 12:48:21Z → LIVE:** prod-api-session-check 7/7; the walk against the live site 20/20, 0 console errors (12:53Z — the dropped picture went through the live presign and R2, was linked to Anna Lush, and its row removed after).
