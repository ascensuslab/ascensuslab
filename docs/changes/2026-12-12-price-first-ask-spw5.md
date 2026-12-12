# SP-W5 5 · The Copy price's first ask goes at once (2026-12-12)

The audit's read of PR 343's numbers: on www (5 reel clicks) the Trending Lightbox's price POST left 0.64–0.79 s after
the click, ~250 ms after the making part answered (0.39–0.54 s), because `usePrice` waited 250 ms before every ask.
That wait only helps an ask that follows another while the choice is still moving (the Copy sheet's workflow / preset /
character being changed); the first ask, and a price already asked (its promise is cached in `PRICES`), gain nothing
from it.

## What changed
- `copyModel.ts`: `PRICE_WAIT_MS = 250` and `priceWaitOf(first, cached)` (pure): the hook's first ask → 0, a price
  already asked → 0, a later new ask → 250.
- `useCopyData.ts` `usePrice`: a ref marks the hook's first ask; a 0 wait asks in the effect itself (no timer), else the
  timer as before (cleared on a change). One request per key still: `priceRequest` caches the promise (React's dev
  double effect finds it cached).
- Same callers (the Lightbox's making part, the Copy sheet), the same answer, the same words. Nothing visible changes
  but the price arriving ~250 ms sooner on an open, and at once on a step to a reel whose price is already known.

## Pins
`npm run trending:copy-golden` P5 (2 checks, red on main): the rule's table and the hook's use of it (no fixed 250 ms
timer left). The golden's other 5 reds (S ×2, DM ×3) are main's, unchanged.
