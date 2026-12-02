# SA1 · Character swap: a plain "Swap again" (2026-12-02)

**Asked** (Bartolic, 12-02 04:37Z, in a video try): "the swap doesn't turn out right … How can I remake the swap? … It
shouldn't be this confusing." Remaking the swap needed a change first (the depth map's Again, or an edited prompt).

**Built**
- **Swap again, one click, nothing to change first**: the same pictures and prompt, a new take; only the swap runs
  (Seedream price shown). Picture swap: a button under the Swap step of a finished try. Video swap: under the Swap
  step's own Swap step, and on the rows a try stops at ("Check the swap and its cut-out", "Check the prompt and what Wan
  is sent"); the cut-out runs after it (and the video, once one was made: priced so).
- It reuses the maps, the mask and Neon's paragraph; the pictures go as the try sent them; a hand-written prompt goes as
  it is (`handPrompt`). Logic: `SwapEdit.again` (swapChange / swapReuse), `VideoEdit.swapAgain` (videoNext).
- **Every step has a redo**: Keyframe = Pick another frame; Depth map = Again; Meta prompt = Write with this; Swap = Swap
  again (new); Cut-out = Cut out again beside the step (new; the button reads "Cut out again", no longer "Again");
  Motion = Write with this; Video = change the prompt, inputs or quality → Make the video again.

Golden: character-swap 292/292 (+3 SA1), character-swap-video 222/222 (+1 SA1, "Cut out again" repinned). wan 7/7.
