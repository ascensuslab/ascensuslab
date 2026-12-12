# CM1b — the Carousel's price follows every change (2026-12-12)

**Ask (Bartolic, 10:30Z):** "it seems the price doesn't automatically update once we change parameters in carousels mode,
check if that's true".

## What was true (live after CM1, PR 310)
- Counts (positions +/−, the Grid) and Nano Banana 2's own quality DID move the bar's price.
- A **picked model** was priced from the Describe & generate table (`makerUsd`): flat across qualities for Seedream 5.5
  Edit ($0.054 at 1K / 2K / 4K) and for every schema-read model (its lowest price row at every quality), so changing its
  quality never moved the price, and the figure was off (his Seedream run today: bar ≈ $0.49, billed $0.378 —
  $0.0357 a 2K slide, $0.0721 the 4K grid).
- The **run's own estimate** (`cost.estimatedUsd`: History's ≈, a member's daily cap) always priced the built-in's
  Nano Banana 2 at 1K / 4K: both of his picked runs today were stamped $0.288448.
- The dry run the bar asks never carried the picks and was cached per plan, so it could not price them.

## The fix
- `lib/carousel/makers.ts` **carouselPricedDefinition(def, values, lookup)** (pure): with any pick, the `edit` / `grid`
  steps' fields become the recipe's own call (`carouselCallFields` of the picked maker at its size; her pictures stay the
  step's reference in the maker's own field), and `read` / `gridRead` the reader the run calls. No pick = the built-in
  itself (same object): a default press is priced byte for byte as before.
- `handlers.ts` startRun: an optional dep `pricedDefinition` (default: the built-in Carousel only — `id` null, not a system
  workflow, slug `carousel`) feeds both `estimateRun` and the quote pass. So the dry run AND the stamped estimate price
  the picked models on her key (Atlas quote).
- The bar (`useCarousel.ts`): the dry run sends the press's model inputs; its cache key = her + the models as sent +
  which calls (`carouselRateKey` — no counts: a count multiplies at once, a model / quality / reader change asks again);
  each call's rate = `callRateOf` (the dry run's when it priced that call, else the picked model's table ≈ until it
  answers, else the list's). A failed ask is forgotten so it is asked again. The remakes take the same rates.

## Gates
tsc 0 · lint 0 errors (49 old warnings) · wan:golden ok · carousel:templates 77/77 (new section H) · carousel:grid 44/44 ·
carousel:bulk 75/75 · workflows:builtins 328/328 · workflows:routes 232/232 · system-runs 25/25 · quote 77/77 ·
describe 76/76 · feed:finals 63/65 (the 2 voice-engine fails are on main already) · build clean.
Not walked logged in (auto mode refused revealing the service key for the walk cookie); the live dry run's quote for a
picked model is not seen until it runs on his key.
