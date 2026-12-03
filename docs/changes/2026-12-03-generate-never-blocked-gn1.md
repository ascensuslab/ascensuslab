# GN1 · Generate is never blocked (2026-12-03)

**Ask (Bartolic, 12-03):** "the generation button should never be blocked. If it's sending, it should just be sending in
the background."

**What changed.** Every Studio Generate (plain models, Character swap, Describe & generate, Carousel, video Character
swap) no longer locks while its runs are sent: no "Sending…" / "Sending 3/8" on the button, no `disabled` for it, no
early return on a press in flight. A press adds its tries to the strip at once (as before) and sends in the background;
the next press can follow straight away and makes its own tries from the bar as it is at that moment.

- Within one press the runs still go one after another and a refusal stops the rest of THAT press (a missing key would
  refuse them all) — the refused try goes and a toast says why; a failed plain-model send shows on its try (unchanged).
- A held ⌘↵ is one press (key auto-repeat ignored), so holding the shortcut cannot queue a stream of paid runs.
- `generateWords(tries)` lost its sending argument. `useStudioRuns().add` takes a try without `at` and stamps it
  itself (the React compiler flagged `Date.now()` in the press hooks once their try/finally was gone).
- Unchanged on purpose: a try's own "again" buttons, Carousel remakes and the Keyframe tool keep their per-button
  sending state (they act on one try, not a new press); the video swap's keyframe picker still opens first.

Gates: tsc 0 · lint 0 errors · wan:golden 7/7 · character-swap 285/285 (CB regex repinned: no `!carousel.sending`) ·
character-swap-video 223/223 (generateWords repinned) · describe 68/68 · build clean. No logged-in walk (no app env in
the cloud container).
