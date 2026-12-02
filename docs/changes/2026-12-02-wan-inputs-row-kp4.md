# KP4 · Video swap: Wan's inputs take drag and drop (2026-12-02)

**Asked** (Bartolic, 12-02): before the video is made, "you should be able to edit that step like especially the inputs
images … i should have like a drag and drop mechanic and to remove pics here".

**Built**
- The Video step's Prompt view (stopped before the video, or after it was made) now uses the shared input row
  (`swap/InputsRow.tsx`, the same one as the picture swap's Swap step): drop a picture from the right side or the
  desktop on a tile to replace it, on "Drop a picture" to add one (Wan takes 9 at most), drag tiles to reorder, × to
  remove. Read only while the try runs.
- The reel's clip tile is kept as it is: no picture replaces it (it can be moved or removed), and it is labelled "Video".
- A change = "Make the video (again)" (Wan only), as KP3 built. The old × on `Pictures` is gone (`.cs-lkx`).

Gates: tsc 0, lint 0 errors, character-swap-video 200/200, character-swap 289/289, wan 7/7, build clean.
