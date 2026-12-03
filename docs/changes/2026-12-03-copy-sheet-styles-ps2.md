# PS2 · The Copy sheet is styled in the Studio's Trending tab (2026-12-03)

**Why (PS1's follow-up; the owner: "its also happening in many different section of the app"):** the Studio's Trending tab
is the Trending hub embedded (ST1), and its lightbox opens the Copy sheet ("Copy this reel") and Recreate. Their look,
`trending/copy/copySheet.css`, was loaded by the Trending and Saved pages only, so in the Studio the sheet was bare text
(a fresh load; after a visit to Trending it was styled). It could not simply be added: two of its class names were also
the Studio's — the sheet's text box `.cs-in` and footer `.cs-foot` are the Character swap's picture box and bar footer
(swap.css, tools.css, swapVideo.css; SwapBar, CarouselBar, SwapVideoBar, DescribeBar, ToolBar) — and a stylesheet is
global once loaded: the sheet's `.cs-in{height:32px}` squashed the swap's picture boxes to 32 px, and the swap's
`.cs-in{position:absolute; inset:0}` would have thrown the sheet's text box over its section.

**The fix**
- The sheet's two names are its own now: `.cs-in` → `.cs-input`, `.cs-foot` → `.cs-sheetfoot` (copySheet.css, CopySheet.tsx,
  RecreateSheet.tsx). The rules are unchanged; the Studio's `.cs-in` / `.cs-foot` are untouched.
- `studio/images` and `studio/videos` import copySheet.css (after saved.css). Every other copySheet.css rule is rooted in
  its own `.cs-…` / `.rc-…` names; the only other users of those names are the lightbox (`.cs-menu`, the sheet's menu) and
  the shell's view tools (`.cs-sheet` / `.cs-phone`, read to hide the floating tools while the sheet is open).

**The guard** — `scripts/trending-copy-golden.mts` S: every page whose imports reach the Hub or Saved (the lightbox's
Trending variant) loads copySheet.css, and no class name of copySheet.css appears in `src/components/studio/**`. Both failed
before the fix. 97/97.

**Checked** — the real CopySheet rendered (esbuild + Playwright) with the Studio's stylesheets around it and a swap
picture box beside it: before, the sheet is bare text; after, it is the Trending page's sheet, and the swap box keeps its
160 × 200 (with the old stylesheet loaded it was 32 high). Shots: `/mnt/project-files/styles-fix/copy-sheet-*.png`.
