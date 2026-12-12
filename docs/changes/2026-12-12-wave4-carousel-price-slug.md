# Wave 4 · A1 — the Carousel's picked models reach the price on the real path (2026-12-12)

**Found by:** the audit thread's read of e4e56fa..bcf60b2 (code-review at xhigh), finding 1, CONFIRMED (money).
**Brief:** `/mnt/project-files/audit-1207/wave4-1212/brief.md` part A.1.

## What was true (live since CM1b, PR 314)
- `handlers.ts` DEFAULTS.pricedDefinition only ran for `found.slug === "carousel"`, but the run route resolves a built-in
  as `builtin:carousel` (store.ts resolveWorkflowRef keeps the prefix). So carouselPricedDefinition never ran outside its
  own golden: the bar's dry run, its quote and the run's stamped `cost.estimatedUsd` (History's figure, a member's daily
  cap) priced the outline's Nano Banana 2 at 1K / 4K whatever models were picked.
- No golden called the run route with the default pricedDefinition (carousel-templates H calls makers.ts directly).

## The fix
- The check reads the slug through `builtinSlugOf` (types.ts): `builtin:carousel` → priced as its recipe calls the
  picked models. A saved workflow (an id), a system workflow and every other built-in are priced as before.

## Pin (red on main, green here)
- `workflows-routes-golden` CP: the REAL builtin:carousel, the REAL registry and estimate, the DEFAULT pricedDefinition.
  A dry run with Seedream 5.5 Edit picked hands the quote the priced definition (Seedream in the slides' and the grid's
  steps, at their sizes) and answers Seedream's figures; a run stamps that estimate while its snapshot keeps the
  outline; a press with no pick is priced as the outline. On main: 3 of 4 red.

## Not changed
- What a run calls (the recipe already sent the picked models), the bar, the outline.
