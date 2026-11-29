# PG1 · The Playground by family, views A / B (2026-11-29, agency agent)

**Claim:** `src/components/playground/{Catalog.tsx,catalogView.ts,playground.css}`, `src/lib/models/{families.ts,added.json,
catalog.ts,types.ts,unified.ts,imagePicker.ts}` (imagePicker: `versionNumber` exported, nothing else), `scripts/{models-added.mts,
models-added-lib.mts,models-catalog-sync.mts,models-golden.mts,models-page-golden.mts}`, `.github/workflows/models-sync.yml`,
`package.json` (`models:added`), `docs/MODELS.md`. Nothing under `components/studio/play/*` or `src/lib/wan/**`; no migration.

**Ask (Adam, the approved prototype):** the Playground's model list by family, newest version first, two views he picks
between — A · Families list, B · Family sections — with the filters, search, favourites, the language models and RunPod
kept; each model's date (Atlas: the day it was added, OpenRouter: its release) and a "New" tag under 14 days.

**Decision.**
- `src/lib/models/families.ts` (pure, shared): the family of any catalog row — media through the Studio pickers' rule
  lists (`videoPicker.familyOf`, `imagePicker.imageFamilyOf`) + audio / extra rules, a chat model by maker + first name
  word, the GPU worker "Face swap"; the version's short name and rank (the version number; a chat model's release day);
  `groupFamilies` (newest first in a family; families: **`PLAYGROUND_FEATURED`** = seedance, wan, nano-banana, gpt-image,
  seedream, kling, then media, then chat makers by newest release). 889 rows → 126 families today.
- `Catalog.tsx`: `CatalogView` (pure; the golden renders it) draws Favourites → Featured → All families in view A (rows
  that open in place, 12 versions then "Show all N") or B (sections of 4 cards + "+N Show all"). The switch (`ViewSwitch`,
  `.hl-segc`) sits on the "Models" title row left of the search; the phone puts search + a 36 px switch under the meta.
  The choice: `localStorage` `rs.playground.catalog` = `{ view }` (try/catch; read after mount; A by default) — there is
  no per-user prefs store, and no DDL. The corner grid / list / − / + control and the tile pictures are gone.
- Dates: `added.json` (id → YYYY-MM-DD) = the earliest `Last-Modified` of the model's cover / schema / readme (HEAD, 8 at a
  time, 10 s timeout, `scripts/models-added-lib.mts`); git first-seen of the snapshot only when no header answers; ids in
  the first snapshot (c65e044) with no header get none. Backfill today: **509 by header · 0 by fallback · 4 none**
  (atlascloud relight / shot-reframe / video-analysis / video-extend — their files 404). `models:sync` dates the ids new
  since the previous snapshot the same way and never changes a stored day; `models-sync.yml` commits `added.json`.
  Spot checks: Seedance 2.5 reference-to-video 2026-08-06 · GPT Image 2.6 Flare edit 2026-11-05 · no Wan 2.1 in the
  catalog (Wan 2.2 Animate Mix 2025-12-30, Wan 2.5 image-to-video-fast 2025-09-24). OpenRouter: "Released" from `created`.

**Gates:** tsc 0 · lint 0 errors · wan:golden 7/7 · models:golden 169/169 (+3 added.json; llmEntryOf repinned for
`released`) · models:page-golden 308/308 (H, J7, K4, PC repinned — the grid / list / CatalogTools / Others / tile-picture
checks replaced by the families, both views, the switch, search, filters, favourites, phone, dates and New with a fixed
clock) · brand 44/44 · models:run 133 · mcp:models 133 · quote 80 · search 63 · blueprints 34 · workflows:catalog 55 ·
workflows:nodes 287 · studio:play 40 · saved 203 · trending:ui 278 · build clean. `studio:ui-golden` SR1 fails on HEAD too
(not this slice).

**Walk** (no WAN_USER on this Mac: the real `Catalog` default export on a throwaway public page, a fetch shim serving the
real 889-row catalog; deleted after): A ↔ B and reload (kept), a family opened, "veo" searched, Audio out filtered — 1440
light + dark, 390 light; no horizontal scroll; console: only the shim's anonymous Supabase read (401), no app error.
