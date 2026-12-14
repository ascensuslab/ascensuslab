# HFD9 · Motion control: Depth map + face is the default Control (2026-12-14)

**Ask (Bartolic, 12-14 03:31Z):** "ad testing tag to all except the depthmap + face which should be added as default and is
like good and working".

**Changed.** `HW_CONTROLS` (`lib/happywan/model.ts`, one row per option, same order): Skeleton, Depth map, 3D previs and
None wear the "Testing" tag; Depth map + face has none. `HW_CONTROL_DEFAULT` = `depthFace`, so a new Motion control bar,
an unknown control and a press without one all mean Depth map + face. The Engine menu's chip and hover price the default
(10 s at 480p ≈ $0.95, was $1.00 with SAM 3), and its right pane lists all five Controls from `HW_CONTROLS` with their tags
(it still showed three, with "Testing" written by hand on Depth map). The tag style is the dropdown's own (`note`).

**What behaves differently.**
- A Studio draft / session whose Control was Skeleton opens on Depth map + face: the bar stores the Control only when it
  is not the default, so "Skeleton" was never written. Drafts with any other Control keep it; Skeleton picked from now on
  is stored.
- The default press now keeps the reel's first 15 s (Skeleton: 10 s), adds the depth map ($0.005/s, the app's WaveSpeed
  key) instead of SAM 3, and has the Scene description ticked (Gemini 3.8 Flash on the account's OpenRouter key).
- Past tries are unchanged: every run has stored its Control since HW1, so their live steps and Open in Studio read it.

**Files:** `lib/happywan/model.ts`, `components/studio/play/engineCustom.tsx` (`HwDetail`), `scripts/happywan-golden.mts`,
`scripts/live-steps-golden.mts`.

**Gates:** tsc, eslint, `happywan:golden` 37/37 (repins: calls that meant round 3's skeleton now say `control:
"skeleton"`; the default, the tags and the menu price pinned to the new values), `live-steps:golden` 16/16 (`hwPlanOf({})`
= the depth map + face plan), `wan:golden` 7/7, character-swap (+ video), models, studio-sounds goldens green.
`feed:finals-golden` 69/70 is red on main already (voice-engine finals), not this change. Nothing was generated.
**Migration?** No. The worker reads the default too (a press always sends its Control).
