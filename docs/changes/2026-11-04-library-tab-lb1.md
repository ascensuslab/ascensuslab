# 2026-11-04 · LB1 — the Library tab: the wardrobe as a page (Fable — BACKEND; one Opus agent)

**Claim (2026-11-04 ~17:10Z, in flight).** NEW `src/app/(app)/library/page.tsx`, `src/components/library/LibraryPage.tsx` (+ `LibraryBody.tsx`),
`docs/LIBRARY.md`. EDIT `src/components/library/**` (the window refactored into a reusable body — behaviour unchanged), `src/components/shell/dest.ts`
(a ninth tab "Library" after Saved), `src/components/shell/PhoneStrip.tsx` (the switch), `AccountMenu.tsx` only if the phone needs it,
`src/lib/search/model.ts` if ⌘K lists pages, the library / shell / models-page / search goldens, `docs/CHARACTERS_BULK_WAN.md` (one pointer line).
Untouched: the Studio files, `src/lib/wan/**`, the MCP (92 tools), the API routes, the phone TAB_BAR.

**Ask.** Daniel, 2026-11-04: "we need library for clothing / background / misc items … basically Saved but for other stuff that's not content …
Library should be a shared thing where we store whatever references we need" → "go" (after the TEAM plan's naming decision: Saved stays Saved,
Characters stays Characters, a NEW tab Library — `docs/changes/2026-11-04-team-plan.md`).

**Decision.** The wardrobe becomes a page at `/library` with a strip tab, built from the pick window's parts (the window stays for picks): the folder
tree, search by tags, Upload, Manage; the three kinds shown as **Clothing · Backgrounds · Misc** (display words; paths and kinds unchanged); a
picture's detail (name, folder, the derived line, the labels as rows, tags, Open original, Rename / Move / Remove) and **"Default for…"** (a character's
★ default outfit set from the Library; the ★ chip on the tile). Labels and tags stay the agent's to write. Shared across the team once TM1 exists.
The per-character wardrobe (outfits belonging to a character, the Studio's Pick scoped to hers) = the outfit redesign, a design round after this.

**Migration?** None.

_Files, gates, the walk and the landing: filled when the slice lands._
