# KP1 · Video Studio Character swap: the keyframe picked by hand (2026-12-02)

**Asked** (Bartolic, 12-02 01:37Z): "in the video studio it should by default … prompt u to select keyframe when u run the
videos … there is also an option to just do it automatically with neon … sometimes neon will not successfully select a
keyframe … looks very errory like something big went wrong … just stop at that step and simple error message saying
whats wrong and prompt to select manually".

**Built**
- **Default = by hand.** Generate opens `swapVideo/KeyframeQueue.tsx` on the press's reels, one after the other (the
  Keyframe tool's player: ← → a frame, ⇧ ten, space plays; **Enter** takes the frame and moves on; the reels as tiles, ✓
  once picked; Back). The last reel's button is "Generate N ≈ $x". Only the time goes to the run (`keyframeAt`); the
  worker takes the frame (free). Times picked are remembered on the visit, so a second press opens on them.
- **Option** "Neon picks the keyframe" (tick under "Stop at the swap to check", off by default, kept per person): the
  press goes straight away, Neon picks as before.
- **Same price, same calls.** With a hand pick Neon's scene read still runs (it is where the caption boxes come from, so
  the captions stay blurred), but its verdict is not checked: `sceneCheck({ picked })` takes the person's time and never
  refuses. 3 Neon calls per reel, as the recipe.
- **Neon's pick refused** (e.g. "Left out: Neon counted 11 people"): the try is no longer a failure. Status `pick`: the
  Keyframe row has the blue dot and one plain line ("Neon saw 11 people in this reel, so it did not pick a keyframe."),
  every later row is not started, the reel is on the stage, the Next row says "… Pick it yourself." with **Pick the
  keyframe**. Use this frame = a new try from there (`pickNext`), Neon's paid read given back as `sceneAnswer` (the scene
  call is skipped), the stop as the try was made. The tile shows the reel with the blue dot, not "Failed".
- **Bulk**: "Pick N keyframes" in Your tries' header opens the same picker over every try waiting for one; each goes on.
- **Any failed run**: only the step that failed is red. The rows the run cancelled after it are "not started" (before,
  every row showed `Step "sceneCheck": …` in red). A Cancel still marks one row "Cancelled".
- A try with a keyframe: "Pick another frame" (was "Open in Keyframe", which only pointed at the Image Studio) = Swap
  again from that time.

**Where**: `lib/recipes/reel.ts` (`sceneCheck` `picked`), `lib/recipes/characterSwapVideo.ts` (`keyframeAt` alone,
`sceneAnswer`), `lib/characterSwap/videoDefinition.ts` (the `sceneAnswer` input), `lib/characterSwap/video.ts`
(`autoKeyframeKey`, `pickedAt`, `keyframeTrouble`, `pickNext`, `waitingPicksOf`, the try's `pick` status),
`swapVideo/useSwapVideo.ts` (`auto`, `asking`, `pickFor`, `waiting`), `SwapVideoBar.tsx`, `SwapVideoTry.tsx`,
`KeyframeQueue.tsx`, `StudioPlay.tsx`. Golden: `npm run character-swap-video:golden` (+19 KP checks, 166/166).
