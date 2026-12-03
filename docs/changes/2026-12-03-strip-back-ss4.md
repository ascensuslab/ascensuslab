# SS4 · The strip is back under the output; Sessions stays for the full view (2026-12-03)

**Asked (the owner, 12-03 01:49Z, after SS3 went live):** "put back the mini sessions view in the outputs. but keep the
sessions tab so we can better organize and rename sessions there".

**Built** — CSS only (`studio/play/play.css`, the SS3 block, desktop ≥ 701):
- Sessions off: the output with Your tries under it again, as SS2 had it — the strip 260–340 high with the window
  (`clamp(260px, 36vh, 340px)`; 324 at 900 high), one row of tries that scrolls sideways. It is SS3's block as it is: the
  session chips with + and ⋯ (Rename, Delete), the template menu, the count, Select (the set bar with Download and Save),
  All in History, and the tiles with their white tag and the tick box on hover.
- Sessions on: unchanged — the open session in full, a grid of every try; a tap on one goes back to the output with it.
- The phone: unchanged (its strip was never gone).

**Checked** — a page built with the app's own stylesheets (hairline, blueprints, trending, feed, play) at 1440 × 900 light
and dark, 1440 × 760, Sessions on, and 390: the output keeps 422 px of height at 900 (332 at 760), the strip 324 (274),
its tiles 250 × 141 (9:16); the full view and the phone measure as before.
