# PR3 · a price chip on every version of the engine pickers (2026-11-30)

**Ask (Adam):** every version of every engine in Image Studio and Video Studio must show a price idea; some showed none.

**Cause.** `src/lib/models/pickerPrice.ts` only read per-second / per-video / per-image / per-run tiers (plus PR2b's
"Per image" /MP). On the committed snapshot and the live public price list (same result), 11 of the 127 listed
versions got no chip:
- FLUX.2 Flex Edit: tiers only "/MP" ("Generated image" $0.05, reference images billed on top);
- 10 videos (Vega Video 1.5 pro / lite, 1.0 pro / lite / pro fast / pro mini, MiniMax H3 Max / Fast / Developer,
  Bach 1.0 Pro): a single "Calculated from inputs" tier at $0. The list gives no figure ("Calculated from request
  parameters", priced by a quote at run time).

**Fix.** Only when the existing reading finds nothing, and only for a full price record (not rows alone, so every
current chip and every PR2/PR2b golden is unchanged):
1. the list's own headline "… as low as $X /unit" in its unit, with the tiers in that unit as the range and any other
   priced line as "from" → FLUX.2 Flex "from $0.05/MP";
2. no figure and the list says it is calculated at run → "priced at run" (no number; the tooltip names the billing).
A record with no tier at all stays without a chip (allow-list in the golden; empty today).

**Golden.** `npm run price:golden` (scripts/picker-price-golden.mts): every listed version has a chip, plus exact-text
cases for the new readings.

**Not done.** Bach 1.0 Pro, MiniMax H3 Max and H3 Developer have per-second base rates in the public list's `pricing`
block, which our price record (`lib/models/pricingList.ts`) does not keep; reading it needs a sync change and is left
for a follow-up.
