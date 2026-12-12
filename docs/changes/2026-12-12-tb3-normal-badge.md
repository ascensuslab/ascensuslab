# TB3 · Trending: the « Normal » multiplier badge back on the stats' glass (2026-12-12, agency agent)

**Asked (Adam, from the AU1212 audit).** `trending:ui` TB2 was red: `.tr-o-p.big.v-normal` stayed `rgba(0,0,0,.45)`
while perf 31cda4ac (12-06) darkened the stats' glass `.tr-o-p` (views / likes / comments) to `rgba(0,0,0,.62)` and
dropped the per-tile blurs. The « Normal » badge read lighter and harder than the badges beside it.

**Decision.** TB2's rule is « normal keeps the stats' glass » (its last assertion: normal's background = `.tr-o-p`'s).
`.v-normal` now = `rgba(0,0,0,.62)`, no backdrop blur (like `.tr-o-p` since 31cda4ac). The five other tiers (viral,
trending, good, weak, poor) are unchanged. TB2's colour list pinned the old `.45` literal; it is repinned to `.62`
(REPIN comment), its equality check unchanged.

**Files.** `src/components/trending/trending.css` (one value + the comment) · `scripts/trending-ui-golden.mts` (one
literal).

**Gates.** tsc 0 · lint 0 errors · wan:golden 7/7 · `trending:ui-golden` 351/351. Not looked at on screen (no
logged-out page or story draws the Trending card). Migration? No.
