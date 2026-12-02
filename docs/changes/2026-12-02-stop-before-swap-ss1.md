# SS1 · Stop before the swap; the Swap step's pictures editable (2026-12-02)

The owner: "before the final swap happens i want it to stop there and look at the inputs and final prompt and then run
from there … especially the inputs images … drag and drop … remove pics … when i select a template there i cant unselect
it".

- **Stop before the swap** (a tick in the Character swap bar, kept in the draft's settings as `stop`, off by default):
  each run is made with `stopAfter: "swapPrompt"` and pauses with its swap prompt written. The try shows "stopped before
  the swap" and opens on the Swap step's Prompt view; **Swap** (unchanged) continues the same run; any change makes
  **Swap again**, a new try that runs the swap alone. A paused run is not polled while it waits.
- **Inputs editable** — `swap/InputsRow.tsx`, shared with the video swap's Video step: tiles numbered "Image n" (the
  prompt's numbering), × removes, a tile dragged onto another moves it, a picture dropped on a tile replaces it (dragged
  from the right side as an aimed bar place — `useBar` now lands an aimed place outside the bar — or a desktop file),
  dropped on the dashed tile adds it. The changed list goes to the run as the new input `refs`, sent to Seedream as is
  (the recipe's `reference_images`); a depth map made again overrides it.
- **Template menus** (the prompt's, the meta prompt's Instructions): a **None** row puts the try's own words back.
- Golden: character-swap SS1 checks (stop body, refs reuse and change, the row's move), 289/289.
