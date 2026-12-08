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

**The desktop fill** (the audit's ask). Without it, one jump to the end (End, a scrollbar drag) took 4–7 jumps to reach
Show older, and the browser's find missed undrawn rows. Now, on the desktop frame only and while not everything is drawn,
an idle callback (requestIdleCallback with a 300 ms timeout, setTimeout where it is missing) draws `HIST_FILL_STEP` (30)
more rows inside `startTransition`, and each draw arms the next step. The end marker stays as the fast path. Measured on
the production build, admin, 1440, List / Strips:
- First rows unchanged: 60.
- From the press to every loaded row drawn: 480 rows 1.7 / 1.3 s, 1,273 rows 2.9 / 3.1 s, 2,018 rows 3.4 / 3.7 s. Each
  includes the press's network of ≈ 1.2-2 s.
- Fill tasks: the step was tuned 120 → 60 → 30. Strips' tasks passed 60 ms at 120 rows a step (74-85 ms); at 30, the
  fill tasks are ≤ 54 ms. One task of 71-96 ms remains at Strips' 1,273 press with every step size, so it is the press's
  own commit, not the fill.
- One jump to the end lands on Show older at every press; `window.find` reaches the last row at 480, 1,273 and 2,018.
- The scroll position is untouched by the fill (5 presses × 2 layouts).
- A filter there and back starts again at 60 and fills to all 2,018 rows in 2.2-4.1 s.
- On the phone (390) it is unchanged: 300 drawn stay 300 over 4 s idle, and the end marker remains.

Also seen: a live re-read that adds a run makes the list one row longer than drawn, so Show older gives way to the end
marker until the next idle step (desktop) or scroll (phone).

**Not windowed, and why:**
- Rows once drawn stay in the page, as in Library. A visit that scrolls to the end of 2,018 rows ends at the same 57k nodes as before, but it gets there in steps instead of one long task.
- On the phone, the browser's find sees only drawn rows, as in Library and Trending (the desktop fills; see above).
- Strips still reads the outputs of every shown batch (a read, unchanged). When they land, a drawn row can grow, which moved the scroll by 178 px once in 6 presses. That was already the case before this change.
- The loading state of the Show older button ends early when a read is already in flight (`load("older")` returns at once and the read queues). The audit found this; it is unchanged here.
- The run view's output tiles are links that prefetch. They are not touched here, and the audit is placing them.

**Pins.** history-ui-golden DR1–DR9: the kept count and its view key, the must-show margin, more and the full stop,
`drawPrefixOf` (order, a cut group keeps its head, whole groups by identity), `sameRow` (an equal re-read keeps the
row; a change, its own expand or copy, or a new callback redraws it; another row's state does not), and the page's
wiring (six memo rows, the prefix in all six layouts, Show older only once everything is drawn, the must-show indexes,
the one actions object). Planted faults turn red: dropping the expand comparison, and drawing cut groups whole.
