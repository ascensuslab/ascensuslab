# RV1 · Saved: Recently saved (2027-01-02)

**The ask (Daniel).** "can you also make it possible to fliter by recent action or like recently saved in saved".

**What was missing.** Saved already opened newest first and had Filters › Saved (Today, 7 days, 30 days), but what was
just saved could not be seen in one place: an open folder shows its folder cards first, and the list is cut into shelves
(Generated, Imported, Originals), each newest first on its own.

**The decision.**
- **Recently saved** = a button in row 2, between From and Sort (the phone: a chip under Sort). On: everything saved here
  in one list, newest first, day by day (Today, Yesterday, then the date; the day's counts beside it). Pressed again: off.
- In a folder it takes **everything inside it**, her whole branch: no folder cards, no shelves. A tile's Saved tag still
  opens the folders it is in.
- In a day each kind keeps its own tiles (a reel's and an output's are not the same size): one block per kind, the kind
  of the day's newest save first, so what was just saved is at the top of the page.
- It goes with Videos / Photos, Generated / Originals / Imported, the search and every filter. The lightbox walks the grid's order.
- The URL keeps it (`sort=recent`); in the Studio's Saved it is kept with the Studio's view (`svq`). Picking a sort leaves it.
- The Sort button now reads **Sort** until a sort is picked (it read « Saved newest », which beside « Recently saved » said
  the same thing twice). The order by default is unchanged.
- **Only the day it was saved counts.** A move to another folder or a note leaves no date on the save (`saved_items` has
  `created_at` alone): counting those needs a column, not done.

**The list while pages are missing.** Reels and outputs are paged side by side (60 and 60) and one list may reach further
back than the other. Nothing older than the point where both are complete is drawn (`recentFloorOf`), so no tile is ever
slipped in above one already seen; the day still coming shows no count.

**The files.** `lib/saved/model.ts` (the sort `recent`, the words) · `components/saved/savedView.ts` (`recentDaysOf`, `recentFloorOf`,
`sinceFloor`) · `components/saved/SavedPage.tsx` (the button, the days; the shelves' own markup is unchanged) · `savedSort.ts` ·
`SavePicker.tsx` (the clock glyph) · `saved.css`.

**The gates.** tsc · eslint 0 errors · `npm run build` no warnings · `npm run saved:golden` (the `rv1` block; two source pins moved with the code) and
the other `saved*:golden`, `content-menu`, `studio-saved-seed`, `feed:ui`, `wan` 7/7 · on fake data: `scripts/saved-cards-walk.mts` (section 11:
1440 dark and light, the phone at 390, 130 reels paged), `saved-drag-walk`, `saved-note-walk`. Already red on `main` before this:
`saved-filters-walk` check 5, `studio-saved-walk` the two paging checks of section 5. No walk on the live data (no login in the cloud).

**Migration?** None.
