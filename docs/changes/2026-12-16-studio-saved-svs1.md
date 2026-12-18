# SVS1 · Studio › Saved = the Saved page: its folders, its outputs, all of it (2026-12-16)

**Ask (the owner, 12-16):** "check that the saved menu from the app is the same saved as in the studio it must show
those folder".

**What differed (read in the code, counted on the live DB):** the Studio's Saved source (`SourcePane` `SavedFeed`) was a
folder dropdown over the Trending saves only, and one read of 200:
- no folder pane — the Saved page has one at its left (`SavedTree`: chevrons, her person glyph, counts, open folders);
- **no saved outputs** — `readSavedList`'s `outputs` (the saved generation rows, 177 live) were never shown;
- **200 at most** — "Every folder" stopped at 200 of the 2,700 saves of the team account.

**Decision:** the Studio's Saved shows what the Saved page shows, with the same parts:
- **The folder pane** is the Saved page's own `SavedTree` in a browse-only form (no `edit` prop: no ⋯ menu, no New
  folder, no drops, no Trash row — folders are made and changed in Saved), sticky at the feed's left like the Library
  tab's rail (196 px, the same hide / show button; `.src-srail` in `source.css` takes it out of saved.css's fixed place).
  Its rows, counts ("All saved" = reels + outputs, as on the page) and the open folders (`SAVED_OPEN_KEY`, one list for
  both) are the page's; the folder shown opens its way down. On the phone the folders stay a Menu, first entry
  "All saved".
- **The contents**: the folder's reels, carousels and slides (as before, with their use badges), then **Outputs** with
  the Saved page's heading words (`SAVED_COPY.outputsHeadN`), each output a tile (`savedOutputTiles`, now shared with the
  Saved page in `saved/savedOutputs.ts`) that drags or + into the bar as a picture or video `from: "Saved"`.
- **Every page**: 120 at a time, the next page read as the feed scrolls (the reels' list first, then the outputs', the
  page's rule); the count beside the button = the folder's saves.

**Files:** `components/saved/SavedTree.tsx` (`edit?: TreeEdits`, `className`, `navRef`), `SavedPage.tsx` (passes `edit`,
the shared key and tiles), `savedView.ts` (`SAVED_OPEN_KEY`), `savedOutputs.ts` (new), `studio/play/source/SourcePane.tsx`
(`SavedFeed`; the rail's button and fit shared with the Library's — `RailButton`, `useRailFit`; `More` = the sentinel),
`source.css`; `app/dev/{mannequin,sheet}/page.tsx` load saved.css (they reach the source pane; saved-golden (p)).

**Gates:** tsc 0 · lint 0 errors · `saved:golden` 386/386 (new: (k) SVS1 browse-only pane; SVS1 both views take
`savedOutputTiles`; SV9 now reads `savedOutputs.ts`) · `wan:golden` 7/7 · build. Screens: a harness of the pane with the
live tree and sample saves (the walk's login is still refused here), 1440 light + dark, 390 — 0 errors of its own.

**Migration?** None.
