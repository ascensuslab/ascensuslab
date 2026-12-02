# KP3 · Video Studio Character swap: Stop before the video; Wan's prompt and inputs editable (2026-12-02)

**Asked** (Bartolic, 12-02 03:27–03:42Z): the Video step shows the video side by side with the original (#142); its
inputs and prompt "same way it does with normal swapping" (#143, Video | Prompt); "before the final swap happens i want
it to stop there and look at the inputs and final prompt and then run from there … you should be able to edit that step,
especially the inputs images".

**Built**
- The tick is **Stop before the video** (was "Stop at the swap to check"; ticked by default, kept per person). The gate
  is `videoPrompt`: everything up to Wan runs (the swap, the cut-out, Neon's motion script), Wan's prompt and inputs are
  written (the `videoPrompt` step now outputs `refers` too), Wan is not called. Generate's ticked price adds Neon's motion
  call (≈ $0.05). Runs stopped at the swap before today continue as they were.
- Stopped there, the try opens on the Video step's **Prompt**: the inputs Wan will get (labelled; × leaves one out), the
  prompt word for word (editable, changed words marked, Copy) and the settings. **Make the video** continues the run (Wan
  only); with the prompt or inputs changed it is a new try given `videoPrompt` + `wanRefs` (the motion script is not
  written again), Wan only. The same edits on a made video = Make the video again.
- Recipe: `videoPrompt` (sent as written) and `wanRefs` ([{ url, type }], `wanRefsOf`) inputs.
- Next: drag and drop to add or replace an input — the shared input row from the Meta prompt thread (`swap/InputsRow.tsx`).

Golden: character-swap-video 200/200 (+8 KP3).
