# MF2 · Made from this: drawn over the page, not through it — 2026-12-18

**Asked (Bartolic 12-18 05:32Z, a screenshot of Saved › Elena › outdoor lifestyle pictures, "fix this"):** the use
badge's view (Made from this) was see-through: the page's title row, filter chips, folder tree and Upload button were
drawn over the original and the grid, and the view's own title row and × were not to be seen.

## Why

`useOriginalBox()` hands its host a node to draw. The Trending Hub draws it at the page's top level, but Saved draws it
inside its grid's scroll pane (`SavedPage.tsx`, `{ogBox.node}` in the body of `.tr-scroll.svd-scroll`). That pane is
`position: fixed` (trending.css), so it is its own stacking context: the view's `z-index: 39` only counted inside it, and
the pane itself ranks under `.tr-heads` (z 5), `.svd-tree` (z 4) and the top strip (`.hl-stripwrap`, z 20). The header
and the tree have no background of their own, so their words were painted crisp over the view; the strip hid the
view's 44 px title row with its ×. A Lightbox opened from the view sat in the same pane.

## What changed

- `components/originals/OriginalBox.tsx`: `useOriginalBox()`'s node is a portal to `document.body`, as the Studio's
  copy of the same view (`studio/play/made/MadeView.tsx`) always was. Every host (Trending, Saved, the Studio's
  Trending and Saved) gets the view on top; nothing else moves. `OriginalFamily` itself stays portal-free, so its
  server-rendered golden keeps working.

## Gates

tsc 0 · lint 0 · wan 7/7 · originals all passed · already-made 82/82 · build · a browser harness of the real hook and
OriginalFamily with the real CSS inside Saved's frame (strip, `.tr-heads`, `.svd-tree`, `.tr-scroll`), 1440, light +
dark: before, the point under the ×, the title, the tree and the header all hit the page (reproduced); after, all four
hit the view, which sits on `<body>`; 0 console errors. Screens: project files `made-from-mf2/`. The walk account's
login is refused on the live site, so no logged-in walk.
