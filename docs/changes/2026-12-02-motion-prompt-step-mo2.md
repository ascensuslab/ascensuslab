# MO2 · The Motion prompt step reads like the Meta prompt (2026-12-02)

The owner: "in the swap it's beautiful … I need the exact same thing for motion prompt".

- The video try's Motion prompt step is `MetaPromptStep`: **Looks at** (the clip Neon watched, playable in place),
  **Meta prompt** (Instructions open and editable with the Template menu; the Ask, empty, under them), **Result** (the
  second-by-second script, editable; edited → the Next row's Make the video again). The old "What Neon was asked" fold is
  gone: the Instructions show it.
- The motion step has no system prompt: its text is the Instructions. Write with this (`motionAgainDefinition`) sends
  Neon the Instructions, then the Ask when one is written, and the clip, reasoning on: unchanged, it is the run's own
  motion call (golden MO2).
- New helper built-in **Motion script** (`motion-script-neon`, text = `NEON_MOTION`, incl. MO1's body-movement line; a
  reel as its input) — on the Template menu and in the Prompt tool. `VideoTryView.motionClip` = the clip the call watched.
