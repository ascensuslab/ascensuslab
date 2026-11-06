# 2026-11-06 · LB5 — the Library goes flat: Characters (Raw · Clean · her style folders) + Pictures; the folders go (Fable; one Opus agent)

**Ask.** Daniel, 2026-11-06 (features session): "remove all the folders. So everything folder that should be removed completely … it should
just be one folder … everything that we already have is under that folder. And it's just added under tags … the characters. They should have
folder for raw and clean … raw images is just something you add, and clean is then the images that we clean up … delete all the folders that
we already have" · "raw is completely raw and never displayed in characters … under clean we have then these personalities … different styles
… Any member can add or delete folders from the clean. Also, you can add folders to the raw" · "if you click on it on the lightbox it should
show who added that image" (the Library's part: the detail's Added by line; the rest is WD1). Brief: `opus5-changes/2026-11-06-library-flat-lb5/BRIEF.md`.

**The shape** (`docs/LIBRARY.md` "Flat (LB5)").
- **ONE tree, the page's and the window's** (`libraryModel.libraryTree`): "Characters" → each character — her row (her Clean) · Raw (+ her raw
  folders) · Clean (+ her style folders) — then **Pictures** (the whole Library flat) with the kind chips **All · Clothing · Backgrounds · Misc**
  (`?kind=`). No Everything, no path folders, no New folder at the foot. Paths stay data (the Studio, the MCP, the R2 prefixes read them).
- **The kind is a settable tag**: the detail's Tags row starts with the kind chip → Tag as → `PATCH /api/wardrobe { id, folder: the kind's top }`;
  Manage's Move to is **Tag as** in Pictures.
- **Her folders = the links' paths** — `supabase/phase-cc-character-link-paths.sql` (+ rollback; APPLIED 2026-11-06 10:44Z by Fable on Daniel's "apply" — 196 links read raw): `wardrobe_character_items.path`
  (`raw` default — the 196 links of today read raw; `clean`; a folder under either), the check, the update grant. A link MOVES (on conflict
  update). GET items gain `paths`; `?character=&path=` (deep). Before phase-cc: every link reads raw, a raw write works as before, any other
  path → 503 in words. Her empty folders = `wardrobe_folders` rows `character:<id>/raw|clean/<name>` (create: her character must be the
  account's; delete: only while no link of hers sits in it or under it). The MCP's listing never sees them.
- **On the page**: Raw / Clean "…" → New folder; a folder under them "…" → Delete folder (empty only); Add to… lists every character's folders
  ("Anna Lush · Clean · gym girl" — a tick on the one it sits in; another moves it, the ticked one unlinks); a tile dragged onto ANY of her
  rows; Move to in her folder = her folders; the Where row; drop / upload into the open view (Pictures → the chip's kind; her folder → outfits +
  one link at its path). **Added by <name> · 5 Nov** (team mode only — `team.ts saverName` + `saverRowOf` over `uploaded_by`, a separate
  tolerant read; team.ts not edited). The phone: row 1 = the characters + Pictures, row 2 = her folders or the chips; New folder / Delete
  folder in the sub-header.
- **Her character page** (`CharacterFolder.tsx`): her **Clean only** — the strip All · her Clean folders (… → Delete folder) · New folder; the
  menus there list her Clean folders only; Raw is never drawn or reachable. Empty: "Nothing here yet."
- **The data**: `supabase/team-2026-11/12-library-flat.sql` (APPLIED 2026-11-06 10:44Z after phase-cc: +15 raw links, 344 pictures flattened, 5 folder rows gone): the 15 character-named pictures → RAW links (added_by Daniel),
  every picture into its kind's top folder (`props/references` kept), the 5 picture-folder rows deleted. Rows only.

**Files.** NEW `supabase/phase-cc-character-link-paths{,-rollback}.sql`, `supabase/team-2026-11/12-library-flat.sql`, this file. EDIT
`src/lib/wardrobe.ts` (paths, uploaded_by, the character-folder helpers, isFixedFolder / canDeleteFolder, linkWardrobeItems' path),
`src/lib/wardrobeLinks.ts` (the path read / write / move, PathsNotSetUp, her folders' rows), `src/lib/wardrobeServer.ts` (readUploaders,
listWardrobeFolders' option, the `character:` guards), `src/app/api/wardrobe/{route.ts,links/route.ts}`, `src/components/library/{libraryModel.ts,
LibraryBody.tsx,LibraryDetail.tsx,LibraryPage.tsx,Library.tsx,CharacterFolder.tsx,openLibrary.tsx,library.css}`, the goldens (`library:ui`,
`wardrobe:links`, `hardening`, `characters:ui` (l)), `docs/LIBRARY.md`, `docs/TO_IMPLEMENT.md` (the MCP's folder arguments → tags). Untouched:
`src/lib/team.ts`, `src/components/characters/**`, `src/lib/mcp/**`, `src/lib/wan/**`, `.env*`. No SQL run, no paid call.

**Repins (named in the goldens).** `library:ui` — (a) the tree, (b) the views (pageTree & co. retired), (c) her empty line "Nothing here yet.",
(e) (g) the window's renders (its tree is the page's — F5), (f) the labels / captions, (h) (i) the page (meta "N pictures", the crumb, Where,
the kind chip, no Move to in Pictures), (j) the URL (`&kind=`), (o)–(t) her folders and paths, (u) the upload's link carries the path, (w) the
"…" menus on her folders, (v) the window's three sha-256 re-pinned. `wardrobe:links` — A (the body's path), B (merge-duplicates + the path,
the answers' `paths`), C (the read asks for the path), D (the 503 for PathsNotSetUp). `characters:ui` (l) — the fixture's paths, the grid = her
Clean, the empty line, the Where row, the default's title words, the wiring (`scope`, the chosen folder).

**Gates (agent).** tsc 0 · lint 0 errors (27 old warnings) · library:ui 134/134 · wardrobe:links 54/54 (was 32) · wardrobe:uses 47/47 ·
hardening 129/129 (was 127) · characters:ui 121/121 (was 117) · shell 149/149 · models:page 321/321 · wan 7/7 (+ 7/7, 24/24); also mcp:manage
237 · mcp:act 114 · mcp:read 298 · cache 100 · wardrobe:labels 11 · workflows:library-ui 170 · team 258 · trending:copy 94.
**The walk.** The logged-in walk (`design/showcase/lb5-walk.mjs`) was NOT run by the agent: the walk account's login is not in its environment
(and `.env.fable` / `.env.local` are not the agent's to read) — Fable runs it. An offline harness (the page, the window and her section
mounted with a mocked `/api`, headless Chrome over CDP on 9341) passed 41/41 interactive checks with 0 console errors at 1440 light + dark and
390 (`design/showcase/out/lb5/harness-*.png`).

**Migration?** Yes — phase-cc, then 12-library-flat.sql, for Fable to apply on Daniel's "apply" (after a backup check). The code is safe before
either (raw links work; other folders of hers answer 503 in words until phase-cc).
