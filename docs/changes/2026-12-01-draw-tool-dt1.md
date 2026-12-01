# 2026-12-01 — DT1 · The Draw tool (and the Edit page removed)

**Ask.** Bartolic (13:04Z): "I also think edit should be like a tool inside, just like the other tools … when you go to
image studio … and then you go to a tool … give me the option to put the image in and draw on it with different shapes
and anything, and then just save it as output … you have a very small amount of space, but I think it's good enough."
Then (13:21Z): "you can remove the old one completely and just make the draw … these tools are just intermediate steps
… the draw should be like a pen. It should look natural … when you make a circle, right? The circle should be
selectable, should be movable as well."

**Decisions.**
- **A fifth tool, "Draw"** (engine id `tool:draw`; "Shapes and marks on a picture", Free; the button "Save · Free"):
  `lib/studio/tools.ts` (`ToolKey`, `TOOL_KEYS`, `TOOL_NAME`, `TOOL_PRICE` 0, `TOOL_VERB` "Save", `toolKeyOf`), the
  Engine menu's Tools after Prompt (`engineCustom.tsx toolRows`; pickable in the Image Studio, listed with "Image Studio"
  in the Video Studio), its icon a pen (`toolIcons.tsx`).
- **The bar**: the picture's place first — a bar place under CSW2's contract (`pictureAccepts`: a drop, + on a tile, a
  try dragged in, Upload; a reel opens CSW8's frame picker, as for Cut-out). With a picture in, the drawing surface
  (`draw/MarkCanvas.tsx`: Move, Box, Circle, Arrow, Pen, Text, a picture on top, any colour, three widths, Undo · Redo ·
  Clear, × Remove the picture) fills the bar's height under the engine row; its tools are one strip of icons
  (`draw/draw.css`; on the phone two touch rows, 36 px).
- **The pen** (round 2): a smooth curve through the points' midpoints (each point its control, the ends exact), the
  hand's jitter lightly smoothed and the browser's coalesced pointer events taken, so a fast stroke stays round. A pen
  (stylus) sets the width by its pressure (0.45–1.6 × the width); a mouse or a finger draws one even width. The saved
  picture paints the very same curve (`lib/studio/marks.ts brushPath` / `brushPieces`, used by the screen and by
  `render.ts`). No new package.
- **Every mark an object** (round 2): Move picks the mark under the press (a line within reach first, else the smallest
  box or circle around the point); a box, a circle, an arrow, words and a picture on top are picked right after they
  are made (a pen stroke is not: you keep writing). A picked mark drags to move; it resizes by its handles — a box's and
  a circle's four corners (the corner across stays), an arrow's two ends, a picture's corner (its shape kept), a pen
  stroke's corner (scaled from its top-left); words move only. Delete / Backspace or the × beside it removes it (Undo
  puts it back); Escape lets it go. A colour or a width picked with Move restyles the picked mark; with a drawing tool
  it is the next mark's (the mark just drawn keeps its colour and is let go). Pure geometry in `lib/studio/marks.ts`
  (`markBox`, `markAt`, `movedMark`, `handlesOf`, `resizedMark`).
- **Save** = `markedFile(picture, marks)` (the picture's full size, its marks painted in, JPEG) → `uploadFile(…, {
  library: false })` (a try, not a Library reference). Off until there is a picture and at least one mark. Nothing paid,
  no run. The picture and its marks stay in the bar after Save (draw more, save again).
- **Its tries** are kept in the browser exactly like Keyframe's frames, a parallel kind (`lib/studio/draw.ts`:
  `DrawTry` "draw:<uuid>", `readDrawTries`, 40 at most), under their own key `studio-tools:draws:v1:<studio>` per
  account (CSW7's `readKept` / `writeKept`); Keyframe's key is untouched. They are numbered with the rest (`StudioPlay`
  merges `tools.draw.tries`); `isBrowserTool` (Keyframe, Draw) replaces the `"keyframe"` checks for "no run to read".
- **The try** (`tools/ToolTry.tsx`): the drawn picture; Made with "Draw · free"; From the picture it was drawn on and
  "n marks drawn on it"; Next: Use in Character swap · Use as a picture · Cut-out · Depth map · Make a video · Draw on it
  again (the drawn picture as the new picture, no marks). Use again puts the picture it was drawn on back in Draw.
- **Kept with the Studio's work** (CSW7): the picture and the marks in progress, `studio-tools:draw:v1:<studio>` per
  account — the Feed and back, or a reload, puts them back. Her pictures do not follow her into Draw on a character
  switch (marks are in the picture's pixels).
- **The Edit page removed** (round 2): `components/edit/` is gone (`EditPage`, `Compare`, `edit.css`); what Draw uses
  moved into the tool's folder (`draw/MarkCanvas.tsx`, `draw/render.ts`, `draw/useFit.ts`; the marks into
  `lib/studio/marks.ts`). `lib/edit/edit.ts` keeps only what reads the old Edit runs (`isEditNote`, `originalOfStamp`).
  - `/edit` → `/studio/images?tool=draw` (a redirect; the Image Studio's new `?tool=<key>` picks a tool, then the
    address is cleaned); `/edit?open=<run>` → `/studio/images?open=<run>` (an old Edit try's stamp is the Studio's shape).
  - Old Edit runs read on in History and the Feed; their "Open in Edit" is now "Open in Studio" (the Image Studio,
    that try opened: its model, marked picture, prompt and settings).
  - The strip: the Edit tab is gone; the Studio menu's Image part is the Image Studio alone, so it is one row with no
    chevron and no flyout (Video keeps its pages). The MCP connector never named `/edit`.
- Phone fix on the way: a tool's black button was squeezed to its text's height (the foot is a column and the phone's
  `.bp-gen{flex:1}`); `.tl-foot .tl-go{flex:none}`.

**Files.** New: `src/lib/studio/draw.ts`, `src/lib/studio/marks.ts`, `src/components/studio/play/draw/` (`useDraw.ts`,
`DrawBlock.tsx`, `MarkCanvas.tsx`, `render.ts`, `useFit.ts`, `draw.css`). Removed: `src/components/edit/`. Wiring:
`lib/studio/tools.ts`, `tools/useTools.ts`, `tools/ToolBar.tsx`, `tools/ToolTry.tsx`, `tools/tools.css`,
`engineCustom.tsx`, `toolIcons.tsx`, `StudioPlay.tsx` (the Draw tries, `?tool=`), `app/(app)/edit/page.tsx` (the
redirect), `app/(app)/studio/images/page.tsx` (draw.css), `lib/edit/edit.ts`, `studio/fromRow.ts` (Open in Studio),
`shell/dest.ts` + `shell/Strip.tsx` (no Edit tab; a one-page part has no flyout). Goldens: `scripts/edit-golden.mts` →
`scripts/draw-golden.mts` (`npm run draw:golden`), `character-swap-golden.mts` (+13 DT cases), repins in
`shell-ui-golden.mts` and `models-page-golden.mts` (the Edit tab).

**Gates** (on 4737003). tsc 0 · lint 0 errors · wan:golden 7/7 · draw:golden 28/28 · character-swap:golden 193/193 ·
studio:play 91/91 · source 49/49 · keep 37/37 · character-swap-video 122/122 · shell 147/147 · every golden in
package.json: 64 pass, the other 13 fail exactly as on main (this container lacks `design/` and the Mac paths; models:page
294/308 on both) · next build clean. Walk (dev server, fake signed-in user + fake Supabase; the upload's presign and
PUT answered by the walk, nothing paid): empty, a Trending slide in, a box, a circle, an arrow, a pen wave with a loop
(52 curves) and words; the circle picked, moved, resized (its top-left kept) and recoloured with Move; Delete and Undo;
the arrow's ends; the box's ×; Save (a 70 KB JPEG, Try 3 "Draw · just now" with its Next row); the Engine menu's Tools;
the Feed and back (5 marks kept); Draw on it again; 1440 dark and 390; `/edit` (307 → `?tool=draw`, lands on Draw from
Keyframe) and `/edit?open=<run>` (307 → `?open=<run>`); the Studio menu (Image one row, Video its three pages). 0
console errors but the fake Supabase's realtime socket. Screenshots: `/mnt/project-files/character-swap-build/draw/`.

**Migration.** None.
