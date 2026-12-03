# DS1 · Drag to select, everywhere Select exists (2026-12-03)

Bartolic: "wherever we have a select, it should work exactly like it does on the old feed … hold your mouse button and
it will just select them."

The Feed's paint (`src/lib/ui/useHold.ts` usePaint / paintMachine) is the one mechanism. Already on it before this
slice: Media › All generations, Saved (reels, outputs, Trash), the Trending Hub (incl. carousel slide tiles), the
Library pages, Trash.

New here:
- `useAreaPaint` (useHold.ts): the same paint, wired once on a container of mixed tiles. While Select is on, a mouse
  press on a tile that moves past 8 px sets that tile to the opposite of its state and every tile crossed to the same;
  the press belongs to the container (the tiles' own drag into the Studio's bar never sees it), image drag and text
  selection are refused, the click that ends the drag is swallowed. Off = inert.
- Studio · Your tries (the mini strip under Output and the Sessions full view, one strip): useAreaPaint.
- Studio · Trending tab (the embedded Hub): paint on while Select is on; `HubEmbed.wrap` gets `select` and the tile's
  drag into the bar is off then. Outside Select a drag still goes into the bar.

Kept as is: outside Select a drag from a try / a Studio Trending tile still goes into the bar; on Saved a held reel
(450 ms) still drags onto a folder. Touch never paints (a drag scrolls).
