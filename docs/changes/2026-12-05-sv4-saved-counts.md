# SV4 · Saved counts say their unit (2026-12-05)

SV3's known leftover (B7): some counts on the Saved page counted a swap ×4 as 4 (tiles) beside others counting it as 1
(a save), with the same word. Rule now: every number counts **saves** (an output = its row) unless it says **files**.
No server, route or schema change. Rule in `docs/SAVED.md` "What a number counts". Golden: `npm run saved:golden`,
section (x); repins in (k) and (w), and `feed:ui-golden` (x) (the Trash's Download).

Example: 1 reel + a swap ×4 picked.

| Count | Unit | Before → after |
|-------|------|----------------|
| Tree badges, All saved | saves | unchanged (tooltip already said it) |
| Header meta `{n} saved in {m} folders` | saves | unchanged |
| Count line | outputs: tiles (paged: saves, "saved outputs") → saves, files beside | `1 reel · 4 outputs` → `1 reel · 1 output (4 files)` |
| Outputs heading | tiles → saves, files beside (hover `filesTip`) | `Outputs · 4` → `Outputs · 1 (4 files)` |
| `{n} selected` | tiles → saves | `5 selected` → `2 selected` |
| `{n} selected` hover | said tiles as "outputs" | `1 reel and 4 outputs` → `1 reel and 1 output · 5 files` |
| `Select all {n}` | loaded outputs tiles + unread outputs saves (mixed) → saves | mixed → saves |
| Download {n} originals | tiles (= files) | number unchanged; its hover now says it counts files (`downloadTip`) |
| Copy {n} ids | entries | unchanged |
| Remove {n} from this collection / Saved | tiles → saves | `Remove 5` → `Remove 2` |
| Remove toast `{n} removed` + "no longer here" | tiles → saves | `5 removed` → `2 removed` |
| Move toast details (already there / no longer here) | already saves; not-sent was tiles → saves | — |
| Move picker header | saves | unchanged |
| Trash `{n} in Trash` (meta, count line) | saves | unchanged |
| Trash badge in the tree | saves, no hover → hover `TRASH_COPY.countTip` | — |
| Trash `{n} selected`, Select all, Restore {n}, toast | tiles → saves | `Restore 4` → `Restore 1` |
| Trash Download {n} | tiles (= files) | unchanged number (now `set.files`) |

Code: `SAVED_COPY` (`countLine` 3rd arg = files, `outputsN`, `outputsHeadN`, `filesTip`, `setTitle`, `downloadTip`),
`TRASH_COPY.countTip`, `savedView.countTextOf` (+ `rowsShown`), `savedView.outSavesOf` (replaces `feedSelOf` on the
Saved page and in the Trash), `ToolsSaved` gains `files` / `downloadSay` (defaults keep the old behaviour).

Not verified: no browser walk (no dev server) — proven by pure checks, a server render of the set bar, and wiring checks.
