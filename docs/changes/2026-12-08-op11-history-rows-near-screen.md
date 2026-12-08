# 2026-12-08 · OP11 · History draws only the rows near the screen

**List and Strips only.** The Board's days stand side by side (four to a row; the phone's 300 px columns sideways): a
prefix in run order drew one long day (444 runs) and left the other columns empty until that day was scrolled through
(the audit's read). The Board draws every day as before and keeps only the memoised cards (DR7 pins it); a cut across
the columns at one depth is a later step if its numbers ask. Board checked with a long first day: 1440 shows all three
days side by side (1 / 444 / 35 cards); at 390 the sideways swipe reaches the last day; Show older 480 / 1,273 long
tasks 0 / 0.24 s.

**Rule** (historyModel `histKeptOf` / `histMoreOf` / `drawPrefixOf`, Library's LIB-2 rule). A view (layout + filters)
opens with 60 runs. When the end of what is drawn comes within 1,200 px of its (vertical) scroller, 120 more are drawn. The run the Lightbox shows and the `?run=` row are always drawn, with 20 after
them. What was drawn stays drawn for the view, so a re-read, Show older or a closed Lightbox keeps the rows and the
scroll position. Show older appears once every row is drawn; until then the end draws more.

Rows are memoised: the six row components (List, Board, Strips × desktop and phone) are `memo(…, sameRow)`. A row
redraws only when its run's content changes (compared through a per-object JSON signature), when its own open or
copied state changes, or when a callback changes. The page's actions are one `useMemo` object, and `onToggle` depends
on `loadBatches`, not on the hook's whole return.

**On the whole list, not only the drawn part:** the day heads ("444 runs · $22.10" while 60 are drawn), the week line,
the filters and their counts, the Lightbox (the opened run is found in the whole list) and the expanded set. History
has no Select or Compare.

**Measured** (production build, admin, 1440, on main 409a09e). Main-thread long tasks per Show older press at
480 / 1,273 / 2,018 rows:

| Layout | Before | After |
|---|---|---|
| List | 0.13 / 0.55 / 0.90 s (longest 69 / 156 / 169 ms) | 0 / 0 / 0.10 s (longest 27 / 38 / 53 ms) |
| Board | 0.11 / 0.24 / 0.42 s | not windowed (memo cards only): 0 / 0.24 s at 480 / 1,273 |
| Strips | 0.15 / 0.60 / 1.02 s | 0 / 0.06 / 0.25 s |

DOM nodes after a press fall from 12k / 34k / 57k to 7k / 14k / 37k. Pressing Show older needs the end of the list on
screen, so the rows above are drawn by then. Scrolling down draws 120 rows per step, with a longest task of 57–81 ms.

**Checked** (List / Board / Strips at 1440, List and Strips at 390):
- Scroll reaches all 2,018 rows in every layout.
- Tab carries on past the drawn rows (60 drawn, then focus reaches row 63 and 180 are drawn).
- The scroll position is kept on a draw (0 moves in 6 steps × 4 layouts), on Show older (3 presses each) and over a quiet 12 s with the live poll.
- An opened row keeps its state when a filter restarts the view and it is scrolled back into view.
- 0 console errors.

**Not windowed, and why:**
- Rows once drawn stay in the page, as in Library. A visit that scrolls to the end of 2,018 rows ends at the same 57k nodes as before, but it gets there in steps instead of one long task.
- The browser's find sees only drawn rows, as in Library and Trending.
- Strips still reads the outputs of every shown batch (a read, unchanged). When they land, a drawn row can grow, which moved the scroll by 178 px once in 6 presses. That was already the case before this change.
- The loading state of the Show older button ends early when a read is already in flight (`load("older")` returns at once and the read queues). The audit found this; it is unchanged here.
- The run view's output tiles are links that prefetch. They are not touched here, and the audit is placing them.

**Pins.** history-ui-golden DR1–DR6: the kept count and its view key, the must-show margin, more and the full stop,
`drawPrefixOf` (order, a cut group keeps its head, whole groups by identity), `sameRow` (an equal re-read keeps the
row; a change, its own expand or copy, or a new callback redraws it; another row's state does not), and the page's
wiring (six memo rows, the prefix in all six layouts, Show older only once everything is drawn, the must-show indexes,
the one actions object). Planted faults turn red: dropping the expand comparison, and drawing cut groups whole.
