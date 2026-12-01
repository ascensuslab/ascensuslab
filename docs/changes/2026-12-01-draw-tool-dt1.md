# 2026-12-01 — DT1 · The Draw tool

**Ask.** Bartolic (13:04Z): "I also think edit should be like a tool inside, just like the other tools … when you go to
image studio … and then you go to a tool … give me the option to put the image in and draw on it with different shapes
and anything, and then just save it as output … you have a very small amount of space, but I think it's good enough."

**Decisions.**
- **A fifth tool, "Draw"** (engine id `tool:draw`; "Shapes and marks on a picture", Free; the button "Save · Free"):
  `lib/studio/tools.ts` (`ToolKey`, `TOOL_KEYS`, `TOOL_NAME`, `TOOL_PRICE` 0, `TOOL_VERB` "Save", `toolKeyOf`), the
  Engine menu's Tools after Prompt (`engineCustom.tsx toolRows`; pickable in the Image Studio, listed with "Image Studio"
  in the Video Studio), its icon a pen (`toolIcons.tsx`). The Edit page (`/edit`, AI edit with marks) is unchanged.
- **The bar**: the picture's place first — a bar place under CSW2's contract (`pictureAccepts`: a drop, + on a tile, a
  try dragged in, Upload; a reel opens CSW8's frame picker, as for Cut-out). With a picture in, the Edit page's own
  drawing surface (`components/edit/MarkCanvas.tsx`, reused, no copy: Move, Box, Circle, Arrow, Brush, Text, Picture on
  top, any colour, three widths, Undo · Redo · Clear) fills the bar's height under the engine row; its tools are one
  strip of icons (`draw/draw.css`; on the phone the Edit page's own touch rows). MarkCanvas gained one optional prop,
  `actions` (the host's buttons after Clear): here, × Remove the picture. The Edit page passes none.
- **Drops on the picture**: a file from the desktop dropped on the picture goes on top of it, as on the Edit page (the
  bar's own drop does not also take it); dropped anywhere else in the bar it lands in the place (a new picture).
  "Picture" uploads one and puts it on top.
- **Save** = `markedFile(picture, marks)` (the picture's full size, its marks painted in, JPEG) → `uploadFile(…, {
  library: false })` (a try, not a Library reference). Off until there is a picture and at least one mark. Nothing paid,
  no run. The picture and its marks stay in the bar after Save (draw more, save again).
- **Its tries** are kept in the browser exactly like Keyframe's frames, a parallel kind (`lib/studio/draw.ts`:
  `DrawTry` "draw:<uuid>", `readDrawTries`, 40 at most), under their own key `studio-tools:draws:v1:<studio>` per
  account (CSW7's `readKept` / `writeKept`); Keyframe's key `studio-tools:frames:v1:` is untouched. They are numbered with
  the rest (`StudioPlay` merges `tools.draw.tries`); `isBrowserTool` (Keyframe, Draw) replaces the `"keyframe"` checks
  for "no run to read".
- **The try** (`tools/ToolTry.tsx`): the drawn picture; Made with "Draw · free"; From the picture it was drawn on and
  "n marks drawn on it"; Next: Use in Character swap · Use as a picture · Cut-out · Depth map · Make a video · Draw on it
  again (the drawn picture as the new picture, no marks). Use again puts the picture it was drawn on back in Draw (the
  marks are not kept with a try). A Draw try drags into any bar as "Drawn".
- **Kept with the Studio's work** (CSW7): the picture and the marks in progress, `studio-tools:draw:v1:<studio>` per
  account — the Feed and back, or a reload, puts them back.
- Her pictures do not follow her into Draw on a character switch (marks are in the picture's pixels).
- Phone fix on the way: a tool's black button was squeezed to its text's height (the foot is a column and the phone's
  `.bp-gen{flex:1}`); `.tl-foot .tl-go{flex:none}`.

**Files.** New: `src/lib/studio/draw.ts`, `src/components/studio/play/draw/` (`useDraw.ts`, `DrawBlock.tsx`,
`draw.css`). Wiring: `lib/studio/tools.ts`, `tools/useTools.ts`, `tools/ToolBar.tsx`, `tools/ToolTry.tsx`,
`tools/tools.css`, `engineCustom.tsx`, `toolIcons.tsx`, `StudioPlay.tsx` (2 lines), `components/edit/MarkCanvas.tsx`
(the `actions` prop), `app/(app)/studio/images/page.tsx` (edit.css + draw.css), `scripts/character-swap-golden.mts`.

**Gates.** See the commit / the report: tsc 0 · lint 0 errors · wan:golden 7/7 · character-swap:golden (+13 DT cases) ·
studio:play / source / keep · character-swap-video · edit:golden · next build clean. Walk (dev server, fake signed-in
user + fake Supabase; the upload's presign and PUT answered by the walk, nothing paid): empty, a Trending slide in, a box,
a circle, an arrow, a brush stroke and words, Save (66 KB JPEG uploaded, Try 3 "Draw · just now" with its Next row), the
Engine menu's Tools with Draw, the Feed and back (5 marks kept), Draw on it again, 1440 dark and 390. Screenshots:
`/mnt/project-files/character-swap-build/draw/`.

**Migration.** None.
