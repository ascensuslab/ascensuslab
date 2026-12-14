# SD1 · Saved: drag the selection onto a folder (2026-12-14)

**Ask (Adam, 12-14):** in Media · Saved, open « Valentine », Outputs, select all 24, press on the selection, hold, and drag
it onto « Elena » on the left: the whole selection moves.

**Before.** Outputs could not be dragged. A selected reel moved at once painted (unselected) instead of dragging; only a
450 ms hold dragged, and with the reels alone.

**The gesture.** One pure rule, `lib/ui/useHold.ts` `dragAction`, for the reels' tiles and the outputs':

| The mouse press is on | moved at once | held 450 ms, then moved |
| --- | --- | --- |
| a selected tile's picture | drags the whole selection | the same |
| a selected tile's checkbox (28 px target) | paints (unselects) | the same |
| an unselected tile | paints (selects) | drags that tile alone |

Held still and released = a click, as any press. Touch and the phone: unchanged. Chrome may start its drag before or after
the first 8 px, so the paint and `dragstart` both ask the rule.

**What a drag carries.** `savedView.dragItemsOf`: entries and output rows, as the set bar counts them. More than one = the
Library's stack with the count, moved to `components/ui/dragGhost.ts` + `.css` (same element, same rules); a video shows
its still, never its file.

**The drop.** `savedView.dropPlanOf` → the set bar's Move to… groups, written by one function for both
(`useSaved.moveSavedGroups`): same result, skipped counts and toast. From All saved it saves there, as before. Everything
already there: « Already in Elena », nothing sent. Outputs made for another character: SG1's question, asked by the page
(`SaveGuardDialog`), since a drop has no picker. Dropped items leave the selection; a failed write keeps it and says so.

**The tree.** The row under the drag is lit; a closed folder held over for 600 ms opens.

**Undo.** On the toast of a drop and of Move to…, 10 s, each group back to its own folder. Only when every item moved and
none was already in the target: the route answers counts, not which items, and an item that was there before must stay.

**Files.** `lib/ui/useHold.ts`, `lib/saved/saveGuard.ts`, `components/ui/dragGhost.ts` + `.css` (new),
`components/trending/TrendingReels.tsx`, `trending.css`, `components/feed/FeedGrid.tsx` (`onDragStart`, Saved alone),
`components/saved/` `SavedPage.tsx`, `SavedTree.tsx`, `savedView.ts`, `useSaved.ts`, `SavePicker.tsx`,
`SaveGuardDialog.tsx`, `saved.css`, `components/library/` `LibraryBody.tsx`, `libraryModel.ts`, `library.css`.

**For the Library, next.** `dragPressOf` + `dragAction` + `holdOnDragTile`, `data-selbox` on the checkbox, `showDragStack`.

Goldens: `saved:golden` and `feed:ui-golden` (sd1), `trending:ui-golden` (p), `library:ui-golden` (I),
`save-guard:golden`. The gesture in a real browser, on fake data, no server: `scripts/saved-drag-walk.mts`. No route, no
table, no migration.
