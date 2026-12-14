# PC1 · Pose control: Character swap reworked like Motion control — 2026-12-14

**Asked (Bartolic, 12-14 11:29Z–11:53Z, project thread):** "i dont like the current character swap lets make the
character swap be like motion control … more options like skeleton, previs, previs will come from seedream 5.5"; "that
engine should basically be 'motion control' for images which should just be 'pose control'"; on the previs: "it needs to
be true to the image … basically a depthmap with no character resemblance", then "facial identity must be stripped";
"its very important that the body stays true to reference"; "use the 3 references, face bust and full body"; after the
Aria tests: "yeahh its amazing … can we try even with custom clothes"; "we will have these 3 modes"; "make sure we have
the preview, just like we have in motion control … For image, you can show all of the three examples … there should also
be note to the writer … the writer is Gemini 3.8".

Benchmarks and tests (paid on ATLAS_API_KEY_TEAM3K, his asks): project files `pose-control-bench/` — the nine maps,
previs v1–v3, Aria swaps on each Control, the same with Library outfits (≈ $1.20 in all).

## What changed

- **Name**: the Image Studio's Character swap engine is **Pose control** (`SWAP_NAME`; the workflow's name). Its id
  (`custom:character-swap`), the workflow slug and old runs stay. The Video Studio's swap keeps "Character swap"
  (`SWAP_VIDEO_NAME`).
- **Control** = Depth map · Skeleton · Previs (`SWAP_CONTROLS`; Room only no longer offered — a draft kept on it
  presses Depth map, its old tries still read "Room only"). Each option's preview shows his three benchmark pictures
  over that Control's maps (`public/previews/character-swap/{depth,skeleton,previs}.jpg`; `room.jpg` removed).
  - **Skeleton**: SAM 3 (the woman's mask) → the media node's new `still` op = `lib/happywan/driver.py still`
    (Motion control's driver on one picture: her place dark, grown 10 px with a soft edge; DWPose body, white face
    lines, hands). Free on the worker; the run pays SAM 3.
  - **Previs**: Seedream 5.5 Edit with the picture alone and `PREVIS_PROMPT` (v3: matte grey clay, true to the photo,
    face identity stripped), the swap's size, PNG (≈ $0.043).
  - **Depth map**: Depth Anything V2, as before.
- **The prompt** (`templates.ts pcPromptFor`): each Control's opening says image 1 gives only her pose, head angle,
  hands, framing, camera (and the room) and never her body; image 2 her face; images 3 and 4 her bust and body —
  "never smaller and never the size or shape of the figure in image 1"; then the writer's text; then the realism ending
  (`pcFooter`: candid real photo, the place's real light, real skin, phone-camera look). The video swap keeps
  template A/B (`swapPromptFor`).
- **The writer** is Gemini 3.8 Flash (`MODELS.poseWriter`, `POSE_WRITER`; ≈ $0.009) — the same system prompt and
  user message as before; the video swap keeps DeepSeek.
- **Note to the writer**: a box under the pictures (Motion control's Notes box), kept in the draft, sent as the run's
  `note`, told to Gemini after its user message (the note wins where it differs from the picture; still never her face,
  hair, skin, age or body).
- **Outfit**: an Outfit group after her pictures. A Library outfit lands there by itself (+ on it, `hwIsOutfitPic`),
  any picture let go over its tile too; a click on the empty place opens the Library. It goes to Seedream after her
  body picture (image 5) with its Library words in the prompt (`pcOutfitLine`), run inputs `outfit` / `outfitWords`;
  Seedream's price counts it.
- The workflow outline is version 3: steps `skeleton` (media `still`) and `previs` (Seedream), inputs `outfit`,
  `outfitWords`, `note`; an outline from before carries on as Depth map. The try's map step is named for its Control
  (its Previs prompt readable); the Inputs popup shows the Control, its preview, the outfit and the Note.

## Not changed

The video Character swap (its Match, its DeepSeek writer, its prompts), Describe & generate, Krea 2.

Gates: tsc 0 · lint 0 errors · character-swap 353/353 (PC1 checks added; the CS2 Control / price / name checks
repinned) · character-swap-video 225/225 · wan 7/7 · happywan 45/45 · live-steps 24/24 · describe 82/82 · studio:play
143/143 · studio:source 73/73 · unified-studio 39/39 · studio:keep 48/48 · studio:legacy 10/10 · build. No paid run
through the app yet; not walked logged in. The worker changes (driver.py `still`, media.ts) deploy with the Action.
