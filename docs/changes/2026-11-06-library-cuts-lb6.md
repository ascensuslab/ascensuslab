# 2026-11-06 · LB6 — the Library's two cuts (no Add to… on the desktop, no default outfit) + Select like Trending (Fable; one Opus agent)

**Ask.** Daniel, 2026-11-06, on the live LB5 Library (localhost:3006): "Since everything now has drag and drop, I can just move them around
… we don't have to do Add to. The Add to is kind of useless now when we click on an image … And I don't know what Default is. We need to
remove the default … function … Open original is fine … Added by, I see who added it now, that's good. Just those two changes: remove Add
to, and remove the Default for — we don't really use that right now." Minutes later: "I should also be able to select multiple clothes just
like on Trending — click on one, select … select multiple and then move multiple at the same time." Brief (+ its ADDENDUM):
`opus5-changes/2026-11-06-library-cuts-lb6/BRIEF.md`.

**The shape** (`docs/LIBRARY.md` "Cuts and Select (LB6)").
- **Add to… leaves the desktop** (the detail's, Manage's); a tile or the selection dragged onto her rows is the way. The phone keeps it (the
  detail sheet, the Select bar). Move to (her folders), Remove from <name>, her page's "Add from the Library" stay.
- **The default outfit leaves the UI**: no ★ chip, no "Default for" line, no Default for… (no PATCH of `default_outfit_id` from the Library),
  no default-only row; her folders are her LINKS only (the roster has no `default_outfit_id`; the model hands `linkPathOf` her id alone);
  the character settings' **Default outfit** row goes (nothing in its place); the Remove confirm drops its default-outfit clause. Dormant,
  not deleted: the column, `PATCH /api/characters`, the Studio's ★ row, the MCP's `default_outfit`, `src/lib/*` — parked in
  `docs/TO_IMPLEMENT.md`.
- **Select like Trending (VT2) — Manage retires** on the page and her character page's section (the pick window keeps one click = pick and
  its Manage): the hover box (desktop) / the hold (phone) enters the mode; a click / a tap toggles; the bar (`LibrarySelect.tsx`) at the right
  end of header row 1 (her section: the strip's right end) — the selection pill · Rename · Tag as / Move to · Remove / Remove from <name> ·
  Done (ActionSetBar's markup without its Studio verb); the phone: Trending's summary line + bottom bar (+ Add to…); a selected tile drags
  the selection; Esc, Done, Clear, the empty set, a drop and Move to leave the mode.
- The detail keeps LB5's order (the brief's listed order differed — kept on Daniel's "otherwise everything looks good"; flagged).

**Files.** NEW `src/components/library/LibrarySelect.tsx`, this file. EDIT `src/components/library/{libraryModel.ts, LibraryBody.tsx
(SelectTile, `select` / `onSelect`, the mode's state and verbs), LibraryDetail.tsx, LibraryPage.tsx, CharacterFolder.tsx, library.css}`,
`src/components/characters/CharacterSettings.tsx`, `scripts/{library-ui-golden.mts, characters-ui-golden.mts}`, `docs/LIBRARY.md`,
`docs/TO_IMPLEMENT.md`. Untouched: `src/lib/**`, `src/components/{studio,trending,saved,feed,run}/**`, the routes, the MCP, `Library.tsx` /
`openLibrary.tsx` (the window). No SQL, no paid call.

**Repins (named in the goldens).** `library:ui` — the fixture (the two ★ defaults → Clean links, so (v)'s window sha-256 stay byte for
byte), (h) no ★ / no Default for row or menu / no desktop Add to… / no Manage, (i) the phone's sub-header and its detail's 12 rows, (j) the
★ / Default for… / SET_COPY pins retired → "gone" checks, (k) the PATCH retired → no writer of `default_outfit_id`, (o) isLinked / addToRow
(no `locked`) / pageManageLive / the LB3 strings, (p) her row's grid without ★ + the drop wiring, (q) Add to… → the phone's, no locked
row, (r) Manage → Select mode (`start.sel`), (t) the phone's sub-header; NEW (A)–(H). `characters:ui` (l) — the roster without a
default (the tee leaves her grid), no ★, the tee's Remove from without the Default for… title, the section's Add to… the phone's;
NEW (m) the settings sheet, (n) Select mode on her section.

**Gates (agent).** tsc 0 · lint 0 errors (27 old warnings) · library:ui 154/154 (was 134) · characters:ui 126/126 (was 121) ·
wardrobe:links 54/54 · wardrobe:uses 47/47 · hardening 129/129 · shell 149/149 · trending:ui 276/276 · feed:ui 293/293 (both unchanged) ·
wan 7/7 (+ 7/7 upload orders, 24/24). **The walk** (`design/showcase/lb6-walk.mjs` — magic-link sign-in, every non-GET /api refused, menus
opened never picked) is written and syntax-checked; the walk account's login is not in the agent's environment — Fable runs it. An offline
harness (`opus5-changes/2026-11-06-library-cuts-lb6/scratch/harness/` — the page, her section and the window with a mocked `/api`,
headless Chrome over CDP) passed 40/40 with 0 console errors at 1440 light + dark and 390 (`design/showcase/out/lb6/harness-*.png`).

**Migration?** No.

**LB6b — the drag ghost shows the whole selection** (2026-11-06, after LB6 went live at 1c8cae8; Fable's brief
`opus5-changes/2026-11-06-library-drag-ghost-lb6b/BRIEF.md`; one Opus agent). Daniel: "when the select is open and multiple items are
selected it should indicate that you're holding multiple items with the drag and drop, like the mouse that's holding the items should
show multiple items, not just one." A drag that carries MORE than one picture now hands the browser a custom drag image: a small stack —
the dragged tile's thumbnail in front, up to two more of the selection behind it (6 px right and 6 px up a place), 96 × 171 (9:16 — the desktop tiles' shape; the brief said 3:4, Fable corrected it), radius 6, the
hairline edge and the tiles' lift — with the count of the whole selection on a 20 px badge over its top-right corner (7 even though three
thumbnails show). `libraryModel.dragStackOf(ids, items, frontId)` decides it (≤ 3 URLs — the tiles' own `thumbUrl(url, 200)`, the front
first — and the count); `LibraryBody.dragGhostOf` builds the element on dragstart, off-screen but painted, `setDragImage(ghost, 48, 85)`,
removed on the next frame — no state, no re-render; `library.css` `.lib-drag-ghost` (the tokens; the badge is ink on `--m-solid`, not
`--m-glass-3`: a drag image is a bitmap with no backdrop, and dark's 22 % glass would leave white ink on a white picture). One picture keeps
the browser's own ghost; the drop, the toast, the mode, the phone and the pick window are unchanged. Golden: `library:ui` NEW (I) — 8 checks
(dragStackOf at 1 / 3 / 7 pictures + a stale id, the tiles' URLs, the wiring, the builder, the CSS), nothing repinned. Gates (agent): tsc 0 ·
lint 0 errors (27 old warnings) · library:ui 162/162 (was 154) · characters:ui 126/126 · wan 7/7. The proof: LB6's offline harness (a copy,
`opus5-changes/2026-11-06-library-drag-ghost-lb6b/scratch/harness/`; `setDragImage` monkey-patched in the page) — 3 picked → 3 thumbnails +
the badge 3, 7 picked → 3 + 7, one picture (outside the mode, one picked, an unpicked tile in the mode) → not called, the element gone after
a frame, a trusted Chrome drag (CDP drag interception) the same; LB6's 40 checks still green — 56/56, 0 console errors; the ghost at 1440
light + dark in `design/showcase/out/lb6b/`. No SQL, no paid call.
