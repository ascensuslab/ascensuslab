# 2026-11-04 · LB2 — references land in the Library, "Used in" on a picture, the themed scrollbars (Fable — BACKEND; one Opus agent)

**Claim (2026-11-04 20:55Z, in flight).** NEW `src/lib/wardrobeUses.ts`, `src/app/api/wardrobe/uses/route.ts`,
`scripts/wardrobe-uses-golden.mts`, `supabase/phase-bz-library-uses.sql` (+ rollback). EDIT `src/lib/uploadClient.ts`,
`src/lib/wardrobe.ts`, `src/app/api/wardrobe/route.ts`, `src/lib/workflows/store.ts` (createRun's tail), the Library's
`LibraryPage.tsx` / `libraryModel.ts` / `library.css` (+ `LibraryBody.tsx`'s size helper), `saved.css`, `rs.css`, `docs/LIBRARY.md`.
Untouched: `src/lib/wan/**`, the Studio files, `src/components/trending/**`, the MCP, the presign route.

**Ask.** Daniel, 2026-11-04 (testing LB1 on production): "I just add a random picture to the reference on anything. That should
actually go to the library … a folder references or whatever … when it's added and that's it … when you click on it … you can go
to the video that this thing was used in … the scroll on the left tab looks like the default browser thing. Should be the themed
one, just like we have everywhere else."

**Decision (the shape).** (1) The scrollbars: Chrome ≥ 121 ignores `::-webkit-scrollbar` on an element that sets `scrollbar-width`,
so the `scrollbar-width:thin` rules (the Library's tree and detail, Saved's tree and picker, the old inspector) drew the browser's
bar — removed; the hairline rules in `hairline.css` apply again. (2) Every picture added as an input anywhere — the Studio's
slots, extras, props and photos, the Playground's and the LLM page's pictures — goes through `uploadFile` without a scope; that
one place now files it into the Library at `props/references` (shown "Misc / references"; Misc is "any other reference a video
can use" — Daniel's taxonomy, no fourth kind) through `POST /api/wardrobe`, which accepts `uploads/{account}/…` and dedupes
by url. The file never moves. (3) "Used in": `createRun` records, for every Library picture whose url sits in a run's inputs,
a `wardrobe_uses (item_id, run_id)` row — references, outfits, backgrounds and props alike, every run path (Studio, Run
popover, Playground, MCP, a trend's copy run); the picture's detail lists the runs newest first, each a link to its History
page; "Not used in a run yet" when none. The table is phase-bz; the code tolerates it missing.

**Migration.** `supabase/phase-bz-library-uses.sql` — applied by Fable on Daniel's "apply" (rollback beside it).

**Fable's decisions during the slice.** The filing hook lives in `uploadFile` itself (one place; the eight call sites untouched) — a
scoped upload (the Characters', the Library's own) and a video file nothing. References skip the Library's size / format pre-flight
("a random picture"): under `uploads/{account}/` any picture by its key's extension is filed, its size read when the file gives it;
the Library's own uploads keep the pre-flight. "Used in" drops a batch's children when their parent is listed (one row for a batch).
`phase-bz` also adds the unique index `(user_id, url)` on `wardrobe_items` (0 duplicates on production). The thin-scrollbar rule was
removed everywhere, not only the Library: Saved's tree and picker, the editor's menus and fields, the Studio's and Trending's panes,
the old inspector (my glue; the Studio and Trending files are otherwise untouched). `team:golden` J repinned to accept phase-by's
APPLIED line (red since bc41391).

**Gates (2026-11-04 21:3xZ).** tsc 0 · lint 0 errors (27 warnings, pre-existing) · wardrobe:uses 47/47 (new) · library:ui 76/76 (68 +
8) · workflows:golden 333 (330 + 3) · workflows:routes 301 · studio:ui 343 · history:ui 92 · hardening 77 · characters:ui 91 · shell
120 · models:page 321 · wardrobe:labels 11 (one repin: the `wardrobe:*` scripts list) · team 103 (J repinned) · wan 7/7 · mcp:notes
92 tools · build clean (`/api/wardrobe/uses` in the output). **Walk** (`design/showcase/lb2-walk.mjs`, untracked; dev server 3005,
the admin account): **12/12, 0 console errors** — the tree at a 520 px viewport overflows (557 > 317, 18 rows) and its list has no
`scrollbar-width` (the hairline bar on the shots, light + dark); a picture's detail opens with Open original and "Used in · Not used
in a run yet"; a 300 × 400 PNG dropped into the Image mode's Upload picker went through the real path (presign → PUT → POST) and
landed in `props/references` as misc with its size and its `uploads/` URL, a second POST of the same url answered the same row, the
Library showed Misc / references with it; the phone sheet reads the same words. The walk removed its row (one 300 × 400 PNG stays
in the admin's `uploads/`). A real "Used in" row needs a run — Daniel's next one; phase-bz is applied on his "apply".
