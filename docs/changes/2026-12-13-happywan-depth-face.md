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

## HFD2 · freer references, the prompt box, the Lightbox, no name tags (same PR, 12-13 ~03:07Z)

**Ask (Bartolic, 12-13 03:06Z, this thread):** "we need a lot more freedom with motion control references. Right now, it
really expects body gray … better control on the references we want to use"; the name tags on references ("face,
angle … nobody is reading this, you can already see what it is"). 03:07Z (project chat): "When I click on the
references, it should probably open the lightbox"; Seedance creative "really expects these three image references …
these are the recommended ones, but it shouldn't be like that." Before that he asked if the prompt is fixed; the
answer offered a prompt box, his reply opened with "Yeah".

- **Motion control:** her six places stay filled with her recommended pictures, but every one is optional (×
  takes one out, ↶ puts hers back, a drop replaces). "More of her" adds up to 6 more pictures (12 in all; HappyWan takes
  50), sent after the six. A press needs one picture of her: face, angle, expression, bust or an extra (the grey body
  hides her face). The prompt follows what is sent (golden P7): the extras join her face pictures; no grey pictures →
  BODY from her pictures, no grey / white-circle words; no outfit → "one outfit … nothing of the clothes of the woman
  in 视频1 remains"; with all six it is round 3's byte for byte (P1–P6 unchanged).
- **Prompt box (Motion control):** "The prompt" under the pictures shows the engine's prompt for what is in the bar,
  live, until it is typed over; Reset puts the engine's back. Sent as typed (input `prompt`, ≤ 6000). With a depth map
  the box shows `{scene}` where Gemini's description goes; the worker writes it in (none → "The place and light of 视频1
  around her."). A typed prompt without `{scene}` asks for no scene (and no OpenRouter key). 图 numbers = her
  pictures left to right (a note under the box, no tags on the tiles).
- **Seedance creative:** the face is a suggestion too: the package's @Image1 (his manifest needs one) is her face, else
  her first other picture, else her expressions, else her body. Write / Generate need one picture of her.
- **Lightbox:** a click on a filled reference opens the Lightbox in Motion control, Seedance creative and Character swap
  (an empty place still picks on the right).
- **Name tags gone:** "Reel" / "Picture" / "Face" … no longer sit on reference tiles (Character swap, Describe,
  Krea 2, Voice, Carousel, Motion control). Kept: a keyframe's Frame button (pick another frame), a reel's length, the
  prompt tags a prompt names (img1, @Image1 …), her default face's ★.

Gates: tsc 0 · lint 0 errors · happywan:golden 19/19 (P7, S5 new) · seedance-creative:golden 22 (repinned: no face →
her other picture is @Image1; nothing of her → refused) · character-swap 297/297 · character-swap-video 225/225 ·
describe 76/76 · voice-engine 19/19 · carousel:templates 77/77 · wan:golden 7/7 · build clean. Not walked logged in.

## HFD3 · references are one plain list (12-13 ~04:00Z)

**The owner, 12-13 03:58Z, with a screenshot of the empty "Body" / "Outfit" places:** "this should be removed like no
need to have the name of whats expected … it should just be references … whats added by default is recommended."
- Motion control and Seedance creative: her references = ONE plain list. Her suggested pictures come in when she is
  picked; × takes one out (no empty place is left behind, no place names what is expected); one plain "Drop more
  pictures" place adds (a Library picture = her outfit, anything else one more of her); ↶ on it puts her suggested
  pictures back. A drop on a picture replaces it. No character: one "Pick her" place.
- Character swap: her three the same way — taken out leaves no named place; one plain place fills what the swap
  lacks. Carousel: "Pick her" instead of "Face" / "Bust".
- Kept: Seedance creative's "Product / Prop / Scene" add places (each tells Neon what the picture is; nothing is
  expected there).

## HFD4 · her 360° videos as references (12-13 ~05:50Z)

**The owner, 12-13 04:54Z:** "instead of the image references, we're gonna use video references" (the new "Full body
360°" / "Face 360°" videos on the character pages). Tested in the thread 05:04–05:30Z on Isa and Katzu
(/mnt/project-files/happywan-test/video-refs/): depth + face driver as 视频1, her Face 360 as 视频2, her Full body 360 as
视频3, the outfit picture as 图1. The first try made up a new song for Isa (the 360s are silent; HappyWan remakes the sound
from what it gets); with a SOUND line the music held (notes match to the original: Isa 0.41 → 0.93, Katzu 0.77 → 0.96).
05:36Z: "this is super good … do we have all that ready to build?"
- **Her suggested references:** a character whose page has 360° videos (`characters.turn.videos` — Elena, Isa, Katzu,
  Valentine on 12-13; Valentine's are Elena's files) gets them as her suggested references IN PLACE of her pictures
  (his words; the test sent no picture of her). The H.264 copy is sent (as the test), her face video first. One plain
  list as HFD3: video tiles first, no tag, a click opens the Lightbox, × takes one out, ↶ on the add place puts hers back,
  pictures can still be dropped in (the outfit as before). A character without videos: her pictures as before.
- **Two prompts, picked by what is sent:** no video = the picture prompt, byte for byte as before (goldens P1–P7). Any
  video = the video prompt (`hwVideoPrompt`): "视频2 and 视频3 show her turning around in a studio: use them only to see who
  she is and her body from every angle; their turning, turntable, studio and light never appear in the video. Use 视频1
  only for the movement, the camera, the layout of the place and the sound …", then the test's SOUND line ("the sound is
  exactly the sound of 视频1, unchanged … 视频2 and 视频3 are silent and give no sound"), FACE from the face video, BODY from
  the body video ("in every frame and from every angle"), OUTFIT "… nothing of the clothes in 视频2 and 视频3 remains". The
  test's per-character hair and bust words were the test's own; the engine keeps its generic lines + her description.
- **The run:** input `videos` ([{ url, role: face · body · her }], own storage, ≤ 3) → the prompt step's ports →
  `reference_videos: [driver, …her videos]`.
- **Billing:** HappyWan bills reference video seconds at the output rate — her two 360s (≈ 18–20 s) about double a
  10 s reel's price (Elena's 8 s reel: $0.72 → $1.53, Atlas quote 12-13). The bar reads their length and adds it to the
  price; HappyWan takes 45 s of videos in all, so Generate waits (with the reason) past that.
- **Not built (flagged):** dropping any other video as a reference (the bar's reference place takes pictures; the reel
  place takes the reel) — her page's 360° videos only.

Gates: tsc 0 · lint 0 errors (53 warnings, as main) · happywan:golden 25/25 (V1–V6 new) · wan:golden 7/7 ·
character-swap 297/297 · character-swap-video 225/225 · seedance-creative 22 · studio:play 139/139 · describe 76/76 ·
voice-engine 19/19 · build clean. Not walked logged in.

## HFD5 · a preview on each Control (12-13 ~06:30Z)

**The owner, 12-13 06:08Z:** "When selecting a control, it should show the previews … the original video and then the
… method beside it … a small preview there … bigger than the thumbnail." The Control dropdown's open list shows, at its
top, a short looping clip of the hovered (else the picked) control: one Isa reel (round 3's test reel, Trending 7450) on
the left, what the control makes of it on the right (Skeleton = round 3's driver, Depth map = round 3's depth, Depth map
+ face = the face marks drawn on that depth here, free; None = the reel alone). 5 s, H.264, no sound, 160–320 kB each,
`public/previews/motion-control/` (+ a poster). `MenuOption.preview` (blueprints/bits.tsx Menu, shared, only used here);
the options' hover words are left out where the clip shows it. No paid call made.

Gates: tsc 0 · lint 0 errors (53 warnings, as main) · happywan:golden 26/26 (V7 new: every control's clip + poster) ·
studio:play 139/139 · character-swap 297/297 · seedance-creative 22 · voice-engine 19/19 · wan 7/7 · build clean ·
local walk (fake Supabase harness) at 1440 and 390: the clips play, 0 page errors.

## HFD6 · the app's @ tags, plain "References" (12-13 ~06:40Z)

**The owner, 12-13 06:17Z / 06:18Z:** "Why does it say 'Elena's references plus her description'? … Just say
'references'." and "Why are we using Chinese letters … we just use the English word … in the app we have @ and then we
reference it … videos and images are different references … you can have audio references as well."
- Motion control writes every reference as the app does: **@Image1 …, @Video1 …** (the prompt box, the tiles' names,
  the note under the box, the recipe's prompt step). HappyWan's Atlas docs name them 图1 / 视频1 / 音频1, so the ONE
  submit path (lib/models/run.ts step 8) puts the model's own words in on the wire only (`lib/models/promptWire.ts`:
  HappyWan Reference-to-video only, any case, "@Image 2" too, @Audio1 → 音频1). `params.run.inputs` and `run.sent`
  keep the app's tags, so Reuse and the Used panel read them back as typed. What HappyWan gets is byte for byte the
  tested prompts (golden H1 on all six fixtures). A prompt that already has 图1 passes as it is.
- The references group is titled **"References"** everywhere (Motion control, Seedance creative, Character swap; the
  Carousel's face group "Face"), no name, and Motion control's "+ her description" note is gone (her written look still
  goes into the prompt as the HER LOOK line, as before).
- Not built: an audio drop in Motion control (HappyWan takes reference_audios; the tag @Audio1 is ready for it).

Gates: tsc 0 · lint 0 errors (53 warnings, as main) · happywan:golden 28/28 (H1, H2 new) · models:run 133/133 ·
hardening 126/126 · studio:play 139/139 · character-swap 297/297 · seedance-creative 22 · voice-engine 19/19 ·
system-runs 25/25 · wan 7/7 · team 314/4 and workflows:nodes 4 FAIL = as main · build clean.

## HFD7 · Control "3D previs" (Testing); the video Character swap out of the Engine menu (12-13 ~07:00Z)

**The owner, 12-13 06:43–06:52Z:** "can we also add the 3d previs there" · "make sure its wan 3.0 480p" · "when that is
selected it should reflect in the cost" · "it should be the mouth version" · "use atlas … dont ever use wavespeed
except for that dubbing model" · "remove character swap please".
- **3D previs** (`clay`, tag Testing, the reel's first 15 s): the clip → **Wan 3.0 Reference-to-video at 480p on Atlas**
  (a `model` step on the account's key: the clip as `@Video1` in `refers`, the clip's whole seconds, `audio: false`,
  `ratio: adaptive`) with `hwClayPrompt` = the 12-13 clay test's mouth-version wording (a blank genderless dummy, an
  egg head whose ONLY feature is a small jaw opening synced to the speech, the place as grey clay blockout), made
  general (the test named each reel's room and captions) → `fit` (the clip's size, 30 fps, its sound) → the scene
  description (Gemini, as for the depth maps: the clay keeps no colours or light) → HappyWan with the clay as @Video1.
  Prompt lines `VIDEO1.clay` (the depth + face lines' shape for a dummy with a jaw).
- **Price**: `clayUsdOf` = $0.04 a second of the video made (Atlas's quote: 6 s $0.24, 8 s $0.32, 15 s $0.60; the
  clip it watches is not billed) inside `controlUsdOf` → the bar's Generate price and its hover say it.
- **Preview**: `public/previews/motion-control/clay.{mp4,jpg}` = the Isa sample reel (7450, its first 6 s) by Wan 3.0
  480p on Atlas with the engine's own clay prompt ($0.24, TEAM3K, on his card tap), shown as the others (1–6 s).
- **No WaveSpeed** in it (a first WaveSpeed version was dropped before it shipped). The depth maps still use Depth
  Anything V3 on WaveSpeed (no video depth model on Atlas) — put to him.
- **Not tested end to end** as a HappyWan driver yet (the 12-13 test rendered clay passes only).
- **Video Studio Engine menu**: the video Character swap row (greyed "Unavailable" since PR1, NEON_VIDEO_OFF) is gone;
  its old tries still open; the Image Studio's Character swap stays.

Gates: tsc 0 · lint 0 errors · happywan:golden 29/29 (W6 new; W1/S2/V7 repinned for the new control) ·
character-swap-video 225/225 (two menu pins repinned) · studio:play 139/139 · character-swap 297/297 ·
seedance-creative 22 · voice-engine 19/19 · system-runs 25/25 · models:run 133/133 · wan 7/7 · build clean.

## HFD8 · her defaults are pictures; a character switch brings the new one's (12-13 ~10:00Z)

The owner, 12-13 09:56Z, with a screen recording (Isa → Anna Lush → Elena → Aria in Motion control: Aria came up with
no references, only ↶): "the defaults dont get replaced for aria?? also make sure the defaults that get added are
always images not videos...".

- **Cause**: the bar keeps its picks by the character they were made for (`herFor`) and kept them while other
  characters were picked; Aria's pictures had been taken out earlier in that draft, so picking her again showed the
  gaps (↶ was the only way back). Seedance creative kept its picks the same way.
- **Fix**: the character menu's switch (`keep/followHer.ts`) drops what was picked or taken out for the character
  before — `hwForHer` (her picks, outfit, extras, videos) and `scForHer` (her picks and extras; products, props and
  the scene stay). Each character starts from her own suggested references, a character picked again too. The prompt
  box, Control and the models' settings stay.
- **Defaults**: `hwOwnOf` = her pictures, always; her 360° videos (HFD4) are no longer added by default. A draft that
  kept some still sends them; nothing else adds a video to References today (a reel dropped there gives a frame).
- A draft saved with her pictures taken out still shows them out until ↶ or a switch away and back.

Gates: tsc 0 · lint 0 errors · happywan:golden 36/36 (V8 new; V1 repinned: her pictures by default) ·
seedance-creative 26 (S3b new) · studio:keep 39/39 · studio:play 139/139 · character-swap 297/297 ·
character-swap-video 225/225 · run-tray 31/31 · voice-engine 19/19 · wan 7/7 · build clean.
