# HFD1 · Motion control: "Depth map + face" and a scene description for the depth maps (2026-12-13)

**Ask (Bartolic, 12-12 16:23Z):** on talking reels the depth-only HappyWan runs lose the lip-sync — "can you add the
depth map plus … maybe just face … disable the full body and just use that mouth?" The HappyWan test thread ran it on
two Elena reels (his "pretty good" 16:41Z), then four more (Aria, Isa, Elena, Katzu — "this is amazing … it looks
good", 12-12 17:2xZ). 12-13 02:41Z his card tap "Add it to Motion control": a new choice in the Control dropdown,
the same recipe as the tests, as a PR for his look.

**The method (the test thread's, /mnt/project-files/happywan-test/depth-face/):**
- Driver = the depth map (Depth Anything V3, as the "Depth map" control) with only her face marks drawn on it, per
  frame, from MediaPipe's face landmarker on the reel: the lips' outer and inner lines in red, the inside of an open
  mouth filled black, eyelids and brows as green lines, the pupils as green dots. No face outline, no nose, no mesh —
  the reel girl's face shape never carries over. A frame with no face stays plain depth (the biker reel with a helmet:
  0 of 234 frames had a face → the driver = the plain depth map).
- Prompt = the depth test's lines with the marks sentence in line 1, FACE "She is speaking: her lips follow the speech
  … as the red lip lines in 视频1 do …", MOVEMENT "lip-sync with the speech" (golden P6 = the test's prompt byte for byte).
- SETTING = a scene description: Gemini 3.8 Flash watches the reel and writes only what a depth map can't carry — the
  place, its colours and materials, the light, what moves behind her — never her (the describe test's prompt, his pick
  of Gemini 3.8 Flash 12-12 16:14Z). "SETTING (the place, its colours and its light; 视频1 carries none of them): <it>
  The sound of 视频1."

**What was built (the engine rule: the Control dropdown's row + the server run, nothing else):**
- `HW_CONTROLS` row `depthFace` "Depth map + face", tag "Testing", ≤ 15 s (`lib/happywan/model.ts`); `hwIsDepth`.
- Outline steps after `depthFit`: `faceMarks` (`media` op `face`: the fitted depth + the clip → `driver.py face` on the
  worker → H.264 with the depth map's sound; output `faces` = frames with a face) and `scene` (`llm`, Gemini 3.8 Flash
  on the clip, `when: "$inputs.scene"`, `onError: "skip"`). Free steps on the task's machine; the depth map's price
  as "Depth map".
- **Flag:** the scene description runs for BOTH depth controls (the plain "Depth map" too — his 12-12 verdict was on
  depth + description). The bar sends `scene: true` for them; the run's key check then asks for the account's
  OpenRouter key (≈ $0.003–0.005 a reel). A failure or refusal at run time skips the step and SETTING stays the plain
  line. Skeleton / None: unchanged, no OpenRouter key asked.

**Gates:** tsc 0 · lint 0 errors · wan:golden 7/7 · happywan:golden 17/17 (P6, W5 new; W1–W4, M1, S2, S4, $1 extended)
· build clean. Reds the same on main before this change: workflows:nodes-golden 3, character-swap:golden 1,
workflows:golden, studio:play-golden, workflows:parity-golden. No paid run from the app yet (the tests ran on Atlas
directly).
