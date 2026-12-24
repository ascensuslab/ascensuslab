# ZL1 · Side by side: one zoom for both sides (2026-12-24)

**Adam, 12-24:** zooming one of the two in Side by side should zoom the other as well, videos like pictures.

This turns over one point of PZ3 (12-22, "when we have compare on it shold zoom only one probably"), for Side by side only.
The rest of PZ3 stays: the picture leaves its frame, is moved over the stage, and videos zoom. The Compare grid still zooms
the tile under the pointer alone.

**Built:**
- `ComparePair.tsx`: one `zoomMotion()` given to both sides' `ZoomBox` as `link` (videos and pictures, desktop and phone).
- `ZoomBox.tsx`: linked boxes move within the room both have (`sharedRoomOf`), so a drag can't push the other picture out of
  its own half.

**Checked:** `scripts/lightbox-zoom-walk.mts`, repinned for the pair: same scale and spot on both, from either side, drag,
thrown to a side, double click, Swap sides, for a pair of videos and a pair of pictures.
