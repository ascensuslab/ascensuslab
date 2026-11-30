# RL2 · What the reel's @Image1 stands on (2026-11-30, Daniel's agent)

**Why.** Bria's cut-out is a PNG whose see-through pixels still hold the swap's whole room, and Wan reads colour only
(it ignores alpha), so every video so far took its place from the SWAP's redrawn room instead of the reel's (found in
the Aria reels thread, 11-30). A white backing is no answer: an earlier round put her in front of a white backdrop.

**What.** A run input `backing` (`cutout` | `room` | `white`, default `cutout` = exactly the approved batch's request, until
Bartolic picks):
- `room`: after the depth map, **plate** = Seedream 5.5 edit on the reel's keyframe alone ("Remove the woman
  completely, and any captions, stickers or text. Show the same empty room behind her … No people.", 1152*2048; the
  same words as the Mac's batch) → **plateCheck** = Neon "Is there any
  person … yes or no" → **plateOk** (anything but "no" leaves the reel out, before a take is paid for); after the
  cut-out, **backed** = the media node's new `backing` op (sharp: the plate scaled to cover the cut-out's size, the
  cut-out on top by its alpha with its soft edges, flattened to one opaque PNG; a picture without alpha is refused).
  @Image1 = that PNG, and the Wan prompt's @Image1 line reads "@Image1 shows only her and her clothes, placed in the
  empty room of @Video1; take the place from @Video1." (everything else byte-identical).
- `white`: no plate; **backed** lays the cut-out on plain white, and the line reads "@Image1 is a cut-out of her on a
  plain white background: it shows only her and her clothes, never the place."
- `cutout`: the four steps are skipped; the request and the prompt are the batch's, byte for byte.
The run's result also says `image1` (the exact picture Wan got) and `backing`. Launcher: `--backing cutout|room|white`. The Mac's extra guard (outside her still the swap → refused) is not
needed here: the opaque picture is built from the plate or white, never from the cut-out's hidden pixels.

**Files.** `src/lib/reels/{prompts,definition}.ts`, `src/lib/recipes/reel.ts`, `src/lib/workflows/nodes/media.ts`
(`backing` op, `backingPng`), `scripts/reels-run.mts`, `scripts/reels-golden.mts` (W: the room line; B: the plate check
and the laid picture, pixel by pixel).

**Gates.** tsc 0 · lint 0 errors · wan:golden 7/7 · reels:golden 112/112 · nodes 287 · parity 536 · builtins 320 ·
mcp:workflows 142 · presets 131 · worker 82.

**Migration?** None.
