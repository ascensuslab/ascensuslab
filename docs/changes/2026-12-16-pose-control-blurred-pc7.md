# PC7 · Pose control: "Blurred depth map" back in the Control list; one 9:16 example per preview — 2026-12-16

**Asked (Bartolic, 12-16, project chat):**
- 03:34Z "lets also add back the old pose control which was just depth map blurred, like exactly how it was"
- 03:35Z "but no not exactly as it was put it in the pose control like the other 3", "like in the dropdown"
- 03:35Z "also in the dropdown show only one image example not 3 and it should show on top on a 9:16 image like we have for
  motion control video example"

## What changed

- **Control has four options:** Depth map · **Blurred depth map** · Blurred depth map + skeleton · Previs.
  - Blurred depth map is the old Character swap's Room only (match key `body`), its map exactly as it was: Depth
    Anything V2, SAM 3's mask of her, then the `room` op fills her place from the room around her (`roomDepth.ts`).
    The run's steps, price (depth + SAM 3) and Swap again were already there for its old tries.
  - It runs like the other three: Pose control's opening (`templates.ts pcRoomHeader`: image 1 gives the framing, the
    camera and the room; her pose comes from the text; her body only from images 3 and 4), the outfit line, the Note,
    the model pick, Pose control's realism ending. Before, a `body` run of Pose control used template B, which had no
    outfit line. Template B stays the video swap's.
  - The writer is as Room only's was: it sees the picture, her bust and her body (B's BODY block), plus PC6's pose block.
  - Old Room only tries now read as "Blurred depth map" (tag, steps, Meta prompt line, picture names).
- **The dropdown previews:** each is one 9:16 Trending picture beside its map, 560 × 498 like Motion control's, the same
  picture for all four (agreg__ 4 from the 12-14 six-picture test; its depth map, SAM 3 mask and PC5 map reused, the
  Room only map made with the app's `roomDepthPng`, one Previs at 1K made for it, ≈ $0.02 on the team key). Project
  files `pose-control-pc7/`.

Gates: tsc 0 · lint 0 errors · character-swap 428/428 (PC7 repins and new checks) · character-swap-video 225/225 ·
describe 82/82 · live-steps 24/24 · studio:play 143/143 · wan 7/7 · build clean. No paid run of the engine; not walked
logged in.
