# EN1b · Enhance row: the model picker ran under Note (2026-12-14)

**Report (Bartolic, 12-14 11:10Z, screenshot).** "ui is broken here": on the live site after EN1 (PR 432), the
"Enhance with" picker ran under the new Note button on a narrow bar.

**Cause.** The shared model chip (`.hb-chip`, tools.css) is `flex:none`; in the Enhance row its box (`.cp-enhm`) shrank
but the chip inside did not, so once Note took its place the chip spilled over it.

**Fix.** `.cp-enhm .hb-chip{flex:0 1 auto}`: the picker is the control that gives way, its name ending in "…" (the
chip's own `.v` ellipsis). Note and Enhance keep their size.

**Checked.** The real EnhanceRow on a dev page at 400 / 480 / 600 / 750 / 900 px and 480 px with a long model name,
light and dark: before = the chip runs under Note at 400 px and with the long name at 480 px; after = no overlap at any
width, nothing past the row's edge, 0 page errors. Page deleted after.
