# OP8 · D6 — Saved's Compare list does no work with nothing selected (2026-12-07, overnight)

`components/saved/SavedPage.tsx` (thread C's file; a one-file edit agreed with it): `compareItems` was rebuilt on every
render with an `outItems.find` per output (O(outputs²)) even with nothing selected. Now the reels part is skipped while
`selected` is empty, and the outputs part picks its keys once through a map (each key's first row, as `find` did) and is
skipped while `outSel` is empty. Same items in the same order.

**Checked:** local production build, Saved as admin: hold one reel, click a second → the set bar's Compare reads
"Compare 2"; it opens the Compare Lightbox with both. tsc 0, lint 0 errors; saved-golden 311/311, and feed-ui,
trending-ui, trending-copy, team (which read the file) fail on the same lines as main. The one 400 in the walk is
`/api/trending/copy-run`'s price dry run, local only (no provider key in the local env).
