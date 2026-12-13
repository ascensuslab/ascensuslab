# W1 · a press on Saved starts its list read (2026-12-13)

**Why.** Walk 6 found the click into Saved got slower, 1.45 → 1.62 s. The measure on www
(b-results/saved-click-plan.md, svclick.mjs, clock from the press) showed where the time goes. The list read
`/api/saved/items?limit=60` started only **420-620 ms after the press**. It waited for the RSC answer (~200-300 ms),
the route's 8 JS files and the mount. Then it took ~650-750 ms itself, and the first tile came at 1.03-1.47 s.
JSON.parse of its 303 kB is ~1 ms, so the size is not a browser cost. The audit gave the GO with conditions.

**What.**
- `components/shell/warmers.ts` gets a `/saved` row: the Library's and the Studio's mechanism and trigger. That is the
  mouse's pointerdown, or the click for touch, pen and keyboard. It never fires for the page already on screen.
- The row calls `warmSavedEarly(url.search)` (lib/early/savedEarly.ts). It starts the document boot's two reads, the
  first list page and the tree, into the boot's slots. It does nothing for a link with a `folder`; Trash is its own
  page.
- **A slot is written fresh at the press.** Anything there before is dropped. Its start time and key are the press's,
  and its taken mark is cleared.
- **Idempotent within 10 s.** The only exception to writing fresh is a young read of the same key already waiting
  there. So pointerdown + click, or a double press, make one pair of GETs.
- **The page's first pass takes the reads exactly as a document load's**: same key, 10 s, the shape check, once. A
  press that never arrives leaves reads nobody takes, and they age out.
- **Never throws or rejects.** A failing read is null, and the page then reads for itself.
- `useSaved` `call`: a write drops the early reads at its start, as before, **and again when it answers**. A press that
  warmed during the write read before it landed. Sign-out drops them as before.

**Pins.**
- `npm run saved-early:golden`: 24 W1 checks, 98 in all. They cover:
  - one pair per press;
  - folder and Trash links;
  - the page on screen;
  - stale, other-key and taken slots written fresh, so no old answer goes through;
  - taken as a document load's, and once;
  - ageing out, and another key;
  - the drop on a write, at its start and at its answer, by behaviour through `createSavedFolder`, and on sign-out;
  - never throws;
  - the row through `warmOf`.
- REPIN `saved-early` wiring, because the write now drops twice. REPIN `library-early` "table", which now lists
  `/saved` too.
- Also the two pins the audit owed from 389, in `kept-lists:golden` (f), now 92:
  - an equal copy → fresh swap keeps the copy's array;
  - a keeper change while mounted hides the other keeper's list and reads again.
- Planted faults: 12 of 12 W1 faults red, and both owed ones red.

**Local (built app, svclick.mjs, 2 + 2 runs):** the list read starts at **+2 ms** after the press, against +339 ms with
the warmer off. There is 1 items read and 1 folders read per click, with no doubles.

**Gates.** tsc 0, eslint 0, wan 7/7, build clean. saved 316/317 (= main), studio-open 80, shell-ui 147, hardening 126,
trending-ui 351.
