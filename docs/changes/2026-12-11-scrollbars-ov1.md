# OV1 · No sideways scrollbars (2026-12-11)

**Ask (Bartolic):** "random margin overflows and then it gives me slidebars" — screenshot: Video Studio, Seedance 2.5,
three pictures in the bar; the dashed place's count "Pictures 3 of 30 · Videos 0 of 10" ran out of its one-tile cell
and the bar scrolled sideways.

**Cause:** `composer.css` `.cp-place .c` was `flex:none` + nowrap. When the place fills the rest of the last picture row
(1–3 tiles wide) the count could be wider than the cell; it spilled out of the grid, and `.bp-scroll` (`overflow:auto`,
both axes) grew a horizontal scrollbar. The words before it ellipsed to nothing ("ures 3 of 10" seen 12-03 too).

**Fix:**
- `PicsPanel`: the count is split into its parts (`Count`, a `.ci` per kind). One line with "·" between in the
  full-width place; in the last picture row the place is stacked and centred: + and the words (wrapping), then each
  count on its own line. The one-line count may shrink with an ellipsis, never push.
- Vertical panes never scroll sideways (`overflow-y:auto; overflow-x:hidden`): the Studio's bar `.bp-scroll`, right
  side `.src-pane`, `.st-info`, `.vp-col`, `.cs-flow`, the carousel stages; Trending `.tr-scroll` + `.tp-body`,
  Playground `.pg-main`, Library `.lib-gridwrap`, Trash `.trash-body`, `.st-side-body`. Real sideways strips keep their
  own `overflow-x:auto` (they are children, unaffected). Left alone: Costs `.co-page` and `.st-body` (tables may need it).

**Checked:** a static harness of the panel (composer.css + hairline tokens, 1–4 pictures): before = scrollWidth 599
on a 520 pane at 3 pictures; after = no overflow at 1–4. tsc 0, build clean. No logged-in walk (the walk account's
password is stale).
