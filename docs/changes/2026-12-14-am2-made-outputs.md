# AM2 · The ✦ number is what the click shows; saved marks; a mark per photo in a bulk (2026-12-14)

**Ask (Adam, 12-14):** a tile's ✦ 4 opened a page with 2 pictures, or with none: it counted the runs that used the original,
failed and deleted ones included. He wants to click the number, look at the generations and judge them: good = don't make it
again, bad = try again.

**One rule, `lib/madeOutputs.ts`.** An output = one finished picture or video a tile shows: completed, not in Trash, archived
or cleared, not a step on the way, with a file a tile can draw. A swap's row counts each of its pictures, any other row one.
A batch's outputs are its children's. The ✦ badge, « Done by <her> », the page they open, All generations › By original and
AM1's line all read it. Before: the page showed steps, AM1 counted two files of one row as two.

**The badge.** « 3 generations made from it · show them »; 0 = no badge; not counted yet = no badge; the count could not be
read = the ✦ alone, which still opens the page. « Done by <her> » shows only when one of her outputs is there. An original
whose outputs are all gone keeps its tile in By original, without a badge.

**Under the filter rows.** A scrolled tile's ✦ and « Done by » painted over the fixed filter rows; each tile that holds a badge is now its own layer (`isolation`, originals.css), in the Hub, the Studio's Trending and Saved, Saved and By original.

**The reads.** `components/originals/outputCounts.ts` keeps one count per run for the page's life. The badges on screen ask
together, 120 ms after they appear: ONE `POST /api/originals { runs }` (≤ 1000 runs) for a typical page. On the server, for
each 100 runs: their rows (`generations_user_run_id_idx`, 8 small columns) beside their batches' children
(`workflow_runs_parent_idx`), and the children's rows when there are some; four at a time. A run nobody looks at is never
counted. A count is read again after 60 s (a badge that comes on screen, a return to the tab), when a run ends (the runs'
Realtime channel the page already has) and, in All generations, when an output finishes, goes to Trash or comes back (the
Feed's channel). The page writes back what it read. The two POSTs that only read (`originals`, `studio/already-made`) are
left out of the activity log (`NOT_LOGGED`).

**« Made from this ».** « Saved » on each output that sits in a folder of HER tree (no character: any model's tree); « Fails »
or another model's folder do not count. The header: « Made from it · 4 · 1 saved ». Read beside the outputs
(`savedMarks.ts`); if it fails, the outputs show without marks. A tile says who and the day on one line and what made it under
them, on two lines at most, phone included; the Studio's engine (« Krea 2 ») when the run came from the Studio (one light read
by run id), else the model's or the workflow's name.

**Several photos in the bar.** Each one already made for her has ✦ and its number at its tile's bottom left; the hover says
engine by engine, who and when; a click opens that photo's own view. It sits in the one tile every engine's panel draws
(`PicsPanel.tsx` `Tile` → `made/MadeMark.tsx`), fed by AM1's line (`made/marks.ts`): nothing more is read. One photo: no mark.
The line itself has the selected tint and the ink colour, at the same height. Generate reads none of it.

**Files.** New: `lib/{madeOutputs,madeOutputsServer}.ts`, `lib/studio/engineLabel.ts` (moved out of `StudioPlay.tsx`),
`components/originals/{outputCounts,savedMarks}.ts`, `components/studio/play/made/{marks.ts,MadeMark.tsx}`.

Goldens: `npm run originals:golden`, `npm run already-made:golden` (82). Repinned: AM1's E10 (a row's two files are one tile
unless it is a swap), OP11 and SB1b (code moved). No table, no migration, no new index.

**RS2 (the same day).** With more rows than the window's height, « Made from it »'s rows shrank while the tiles kept 9:16, so
each row covered the bottom of the one above. `.mf-grid` now has `grid-auto-rows:max-content` (`originals.css`): the rows keep
their tiles' height and the grid scrolls, the loading tiles too. Golden: `originals:golden` RS2.
