# FL1 · Saved: the Filters button (2026-12-14)

**Changed the same day by FL3** (`2026-12-14-fl3-people-dropdown.md`): one person at a time, in a dropdown; no Unknown, no shared login; `RowFilter`,
`personKeyOf`, `readPeopleKeys` and `togglePerson` are gone.

**Ask (Adam, 12-14):** in Media · Saved, filter by who saved or made it, photo or video, sent to the Content Tracker or not,
already remade or not, and the day it was saved. One button; the row's other controls stay.

**The button.** Row 2, after the search, with the number of filters on. The row has no room for a chip per filter at 1280 px
(about 170 px free), so the number is what shows. The popover sits under it; a click outside or Esc closes it and gives the
keyboard back to the button. "Clear all" clears these five; the empty result's "Clear filters" also clears Type, Character
and the search (the folder and the sort stay). The phone: the same sections in the filter sheet.

**The cases decided.**

| Case | Answer |
| --- | --- |
| Nobody recorded, or a person with no name any more | Unknown |
| A removed member | still listed once an item names them |
| Several saves of one item | one same save must answer both the person and the date; the tile signs that save |
| Who made an output | its run's `started_by`, else its batch's, else the row's own (the Feed's "By") |
| On its way to the Content Tracker | Sent |
| A failed send | Not sent yet: it still has to go |
| A swap with four pictures | each file by its own mark |
| Remade | the Done mark OR the ✦ number > 0: a run still going, or with no output left, is not remade |
| A picture of a carousel | its own runs; a whole carousel: any of its pictures (the badge's rule) |
| Remade while a Character is picked in the row | the Done marks shown speak for Remade's "With" |
| Two filters that exclude each other (Remade + Videos) | "Nothing matches" |
| An answer not read yet, or a read that failed | left out of both sides, "n not checked yet" beside the count |
| A selected item the filter hides | stays selected, the set bar says how many are hidden (as for Type and Character) |
| A link with a section this account doesn't have | that part filters nothing |

**The data.** No table, no migration, no new route. GET `/api/saved/items` also selects `generations.started_by` for a team
account, through the same account-scoped read as before. The runs' people, the done marks, the originals' uses and the
Content Tracker's states were already read by the page. Remade alone asks more: POST `/api/originals` (read only) for the
list's runs in one request (1,000 runs each), while it is on. Any filter loads every page first, as Type does, so the reads that
follow the loaded outputs (their runs, their Content Tracker states) cover them all, in batches.

**For the Library, next.**

- `components/ui/filters/Filters.tsx`: `FiltersButton`, `PersonFilter` (no `sides` = no segment), `RowFilter` (Model),
  `DateFilter`, `ChipFilter`, `InlinePick`, `FilterGroup`, `NothingMatches`; styles `filters.css`, imported by the page; the
  phone's sheet wraps the sections in `<div className="flt ph">`
- `components/ui/filters/useDayStart.ts`: today's local midnight, moving with the day
- `lib/filters/dateWindow.ts` (`inWindow`, `readDateWindow`) and `lib/filters/people.ts` (`peopleRowsOf`, `personKeyOf`,
  `readPeopleKeys`, `togglePerson`)

**Files.** `lib/saved/model.ts`, `lib/saved/store.ts`, `components/saved/` `SavedPage.tsx`, `savedView.ts`; small readers
beside what they read: `feed/feedItems.ts` `makerOf`, `feed/useFeedRuns.ts` `runUnread`, `originals/outputCounts.ts`
`useOutputCounts`, `originals/useOriginalUses.ts` `originalUsesRead`, `ctExport/useCtTiles.tsx` `stateOfTile`,
`trending/useTrendingContext.ts` `useDoneMarksRead`.

Goldens: `saved:golden` (fl1). In a real browser, on fake data, no server: `scripts/saved-filters-walk.mts`.
