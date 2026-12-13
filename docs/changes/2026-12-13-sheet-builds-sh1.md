# SH1 · 2026-12-13 · Her Generations grid leaves out her sheet builds

**Asked (Adam):** on a character's page, the Generations grid ("Open in the Feed") must hide the generations made to build
her sheet — references, slots, templates, extras, 360° videos and their rejected tries. Never delete anything: they stay in
the Feed, the Library, Saved and storage. Only that grid hides them.

**What a sheet build is** (`src/lib/sheetBuilds.ts`):
1. her stored list `characters.settings.sheet_builds.hidden` (generation ids) — no DDL: her settings JSON;
2. the run's marker: a run whose Studio page carries `studio.sheetBuild: true` (run-definition keeps `studio` verbatim as
   `workflow_runs.params.studio`) — every generation of that run, no list write. Future sheet-building scripts add it;
3. `sheet_builds.shown` = shown again by hand: the marker no longer hides them.
The list is server-only (readSettings leaves it out; no character read carries it). The character PATCH now keeps every
stored settings key it does not write (`sheet_builds`, and `retired` / `native_export`, which a settings write used to drop).

**Reads / writes:** `GET /api/characters/made-with` answers `sheetHidden` with a page (the first page: her whole list + the
page's marked rows; an older page: its marked rows; a failed read → none, the grid hides nothing). `POST
/api/characters/sheet-builds { id, generation, hide }` moves one id between her lists (`lib/sheetBuildsServer.ts`).

**UI** (`MadeWith.tsx`, `useCharacterData.ts useMadeWith`): the grid leaves them out; "Show sheet builds (N)" in the heading
(N = those among the rows read) brings them back faded (`FeedTile dim`); the lightbox's "Hide from her page" / "Show on her
page" (desktop, the `actions` slot) changes one at once, put back if the write fails.

**The list itself:** `scripts/references/hide-sheet-gens.mts --dry-run | --go` — (a) her sheet's files (assets url/nobg,
templates, turn videos) = a generation's output by URL or by bytes (recorded size, then R2 ETag), (b) the agents' sheet logs
(`scripts/references/history/sheet-build-runs-2026-12.txt`), (r) the same prompt words as an (a)/(b) one within 3 days.
(s) the same sitting (Adam: every generation that built the sheet goes): her picture edits on a sheet-building day (± 1)
whose full prompt (`params.run.inputs.prompt`) reads like a sheet view (grey studio, white string bikini, angle words) or
made within 30 min of a linked one — never a content engine's words (Character swap, depth maps, Carousel), never real
content. `--go` only ADDS ids. Dry run 12-13: Anna 92 · Katzu 86 · Isa 55 · Valentine 51 · Aria 140 · Elena 0 (her sheet
builds were made under Valentine); (s) = Katzu 2, Valentine 2, Aria 12. Left on purpose: the 12-07 grey "clay" videos (Aria 6,
Elena 1: a trend reel turned matte grey, the motion source of Isa's clay-to-live-action remakes — content tests, not the
sheet / 360° / mannequins) and Elena's two 12-04 white-background face portraits (no sheet day, no link). Not run with --go.

**Dev preview:** `/dev/sheet-gens?character=Katzu&view=before|after&show=1` (404 in production; the middleware lets `/dev/`
through only outside production) — her real grid over rows read read-only, the dry run's plan applied in memory.
