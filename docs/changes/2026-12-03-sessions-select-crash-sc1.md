# SC1 · Picking a Character swap try in Sessions no longer crashes the page (2026-12-03)

**Why (the owner):** "So in sessions, if I click on select on one of the tries, it crashes the website. Oh, I see,
because the image is not yet generated, so I assume you can select it, and then the crash happens."

**Cause.** Not the missing picture: declaration order. While picking, the Studio reads the picked tries' files as the page
draws (`pickedFiles = … .flatMap(filesOf)`, SS3), and `filesOf` reads `swapTiles` for a Character swap or Describe &
generate try (`t.take !== null`) — but `const swapTiles = useMemo(…)` stood about 15 lines below `pickedFiles`. Reading a
`const` before its line has run throws (`ReferenceError: Cannot access … before initialization`), the error reaches the
page's boundary, and the page is gone. So picking ANY swap / Describe try crashed it, running or finished (a tile's tick
box, a tap while picking, Select all); a plain model try, a carousel, a video swap or a tool try never read it, which is
why it looked like "the one still generating". TypeScript does not flag it: the read is inside a function.

**The change** — `StudioPlay.tsx`: the `swapTiles` useMemo moves above `filesOf` (same body, same deps; a hook's place
is the same on every draw). Nothing else: which tries can be picked, Download and Save are as before (a try still running
has no file yet; the set bar says so).

**Guard** — `saved:golden` (o) SC1: every component-level `const` that `filesOf` reads is declared before `pickedFiles`
(checked on the old file: flags `swapTiles`). 225/225.
