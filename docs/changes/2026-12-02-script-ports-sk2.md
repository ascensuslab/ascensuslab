# SK2 · Video swap: the hand-picked time reaches the keyframe check (2026-12-02)

**Asked** (Bartolic, 12-02 05:19Z): after SK1, a hand-picked try showed "Neon's answer was unreadable": "why the fuck
is it running the keyframe step".

**The cause (found):** the worker runs a script step with only the inputs its outline declares (runtime.ts `code()`:
`ports`). KP1 sent `picked` to `sceneCheck`, but the outline's `sceneCheck` ports never listed it, so the worker dropped
it. The check saw no hand pick and applied Neon's verdict ("Neon skipped it"). After SK1 skipped the Neon call, it had no
answer to read ("unreadable"). The goldens ran the recipe without the ports, so they passed.
The same gap hit KP3: `videoPrompt` dropped `given` (the edited Wan prompt) and its `refers` output.

**Built**
- The outline's ports: `sceneCheck` takes `picked`; `videoPrompt` takes `given`, `refers` and gives `refers`.
- The video golden now runs script steps as the worker does (declared ports in, declared outputs out). Without these
  ports it fails: the hand-pick run throws, and KP3's two checks fail.

A hand pick now makes no Neon call before the swap's own describe step. The keyframe step is the frame taken at the
picked time (ffmpeg, free).

Golden: character-swap-video 222/222 (ports enforced), character-swap 292/292, wan 7/7.
