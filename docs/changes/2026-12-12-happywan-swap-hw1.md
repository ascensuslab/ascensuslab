# HW1/HW2 · Motion control: the round 3 HappyWan method as a Video Studio engine, with a choice of driver (2026-12-12)

**Ask (Bartolic, 12-12 14:36Z):** "the happy one method is actually working, so we can implement it the same way, like
just another custom engine in the video tab." Plus: her description (her page › Looks › "Her description",
`characters.settings.look.description`) goes into the prompt "naturally … it shouldn't break the prompt", because the
model doesn't always get how she looks from the pictures alone.

**The method (the HappyWan test thread, round 3, his "look good" 14:01Z):** the reel's first 10 s → SAM 3 video mask of
the person (Atlas) → the mask grown ~10 px with a faded edge, her area darkened and her pose skeleton (body, hands, face
lines) drawn inside, over the real room = the driver → ONE HappyWan Reference-to-video call at 480p: 图1..N = her face,
a second angle, an expression picture, grey bust, grey body and the outfit; 视频1 = the driver; Alibaba's motion-only
wording ("Create a new video … use 视频1 only for the movement; do not reference the person in the video").

**What was built (engine rule of 12-12: an Engine-menu entry + bar inputs + the server run, nothing else):**
- Engine `custom:happywan-video`, "HappyWan swap", Video Studio › Custom (480p ≈ $0.10/s chip, detail pane). Bar =
  `SlotsPanel` with the Reel and "<Name>'s pictures" (Face, Angle, Expression, Bust grey, Body grey, Outfit; Angle and
  Expression optional), the model's Atlas settings in the Settings fold (480p and 9:16 to start), Generate with the
  quote. Output, tries, sessions, Lightbox, Save = the Studio's own.
- Her defaults (as round 3 sent them): face ★; Angle = an extra named three-quarter, else slot 2, else slot 3;
  Expression = the Expressions ★ picture, else slot 14 (Soft smile); bust / body = the grey swap pair; Outfit = a pick
  from her Library (its label = the outfit words in the prompt).
- Server: system workflow `happywan-swap` (recipe `lib/recipes/happywan.ts`, POST `/api/studio/happywan` via
  `runSystemRoute`): `media` trim (first 10 s, ≤ 30 fps; SAM 3 tracks 300 frames) → `media` points (MediaPipe pose on
  frame 0 → SAM's point clicks) → `model` SAM 3 video (mask video) → `media` driver → `model` HappyWan (duration = the
  cut's seconds, the driver as `reference_videos`).
- Driver on the worker: `lib/happywan/driver.py` (MediaPipe 1.3 + OpenCV; round 3's points.py + skel5.py), run by
  `lib/happywan/driverFile.ts`. `trigger.config.ts` adds a `pose` layer (Python venv `/opt/pose`, pinned wheels, the
  three MediaPipe models by versioned URL + sha256) and ships driver.py. Tested in an image built from the worker's own
  base: 296 frames in ~59 s on 1 CPU, same frames as round 3's. The worker image grows ≈ 1.3 GB (OpenCV + MediaPipe).
  One change from round 3: past the mask video's end the last mask frame holds (round 3 darkened the whole frame).
- Her description: `HER LOOK: <description>` between the FACE and BODY lines, only when she has one and "HappyWan swap"
  is ticked under "Used by" on her page (new `LookUse` "happywan", on by default like the others). Without it the
  prompt is round 3's byte for byte (golden P1). Today no character has a saved description: the seeded one is her
  hair sentence only (Aria, Elena, Isa).
- Price: HappyWan 480p $0.045/s × (driver + output seconds) + SAM 3 $0.0055 / 16 frames.

**HW2 (his message 15:34Z):** the engine is named "Motion control", and what drives her is a pick, not a binary toggle
("we might have multiple options later … or none, … use a Happy One directly"): the bar's **Control** dropdown (the
Studio's `Menu`, a status = its tag) with three options, `HW_CONTROLS` in `lib/happywan/model.ts` (one row to add one):
- **Skeleton** (default): the round 3 steps above, clip ≤ 10 s.
- **Depth map** (tag "Testing"): the HappyWan test thread's depth-only recipe
  (`/mnt/project-files/happywan-test/depth-only/notes.md`): Depth Anything V3 video on WaveSpeed (`{ video, colormap:
  grayscale }`, $0.005/s, commercial-safe; Apple Depth Pro 2 is research-only) → media `fit` (the clip's size, 30 fps,
  the clip's sound) → HappyWan with its 3 prompt lines (golden P4: the test's prompt byte for byte). No video depth model
  on Atlas, so it runs like LatentSync: the worker asks the app (signed `/api/webhooks/voice-step`, ops `depthStart` /
  `depthStatus`) and the app calls WaveSpeed on its own `WAVESPEED_API_KEY` (TEMPORARY, `lib/voiceEngine/wavespeed.ts`),
  copying the result to our storage. New node `depth` (`nodes/voice.ts`: outputs only, no generations row; a stopped
  task resumes the same job). Clip ≤ 15 s (only SAM 3 stops at 10 s).
- **None**: the clip itself is 视频1; prompt says the woman in 视频1 is someone else and only her movement is used.
  Clip ≤ 15 s.
The reel's place keeps 15 s; the recipe cuts per control. Price per control: SAM 3, the depth map, or nothing on top of
HappyWan × 2.

**Checks:** `tsc` 0, `lint` 0 errors, `wan:golden` 7/7, new `npm run happywan:golden` 15/15 (round 3's Elena / Isa
prompts as fixtures), seedance-creative, voice-engine, system-runs, reels goldens green; character-swap goldens' 3 ✗ are
the same on main. `npm run build` clean. Walk = a temporary local preview page with the real hook and bar (no keys,
nothing could spend; deleted before commit): 1440 light + dark, 390. No paid run yet.
