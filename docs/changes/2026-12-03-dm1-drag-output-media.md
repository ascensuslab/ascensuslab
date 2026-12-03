# DM1 · Every picture and video of the Output drags into the bar (2026-12-03)

**Ask (Bartolic):** everything visible in Image and Video Studio drags exactly like a Trending tile, shown "in hand",
onto the engine's drop zone or the References; that includes every step an engine shows in the Output. Dragging the
original from the video swap's side by side into References must still be that same Trending original, so what is made
from it is linked to it.

**How:** one mechanism, the Trending tiles' own (`source/useBar.tsx` `useDragItem`): the lifted copy, the places lit,
the bar's first place or the aimed one. New `source/dragMedia.tsx`:
- `<MediaDrags pics>` wraps the Output side (stage, steps, side panel, tries strip). Inside it `Media` (shared.tsx) and
  the few raw pictures (the side by side's two videos, the carousel's grid / 4K / cut tiles) spread `useMediaDrag`.
- The drag carries a `StudioPic` with its identity: the picture the caller hands over, else the one the try on show was
  sent with (its stamp's pictures — the side by side's original is the reel the try was sent, with its `origin`), else
  the file's own key (`originOfUrl`). The run route then stamps `params.originals` as for a drag from Trending (OG1).
- A tile that drags itself (Your tries' `DragTile`, an editable inputs row's tile that reorders) wraps its pictures in
  `<DragsItself>` so the two never fight.
- useBar: `useDragItem` drags nothing outside a `<BarProvider>`; a big picture is lifted at tile size (240 px max side).
- A video with controls: a press on its bottom 48 px is the controls', not a drag.

Not linked: pictures made on the way (a keyframe, a cut-out, a depth map) carry an original only when their file or the
try's sent pictures name one; outputs of her are new pictures, not the original.
