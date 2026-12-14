// HW1 (2026-12-12, docs/changes/2026-12-12-happywan-swap-hw1.md): the Motion control engine of the Video Studio — PURE,
// client-safe (scripts/happywan-golden.mts). The owner's round-3 recipe ("the happy one method", tested 12-12 in the
// thread "Test HappyWan on trending videos", files /mnt/project-files/happywan-test/round3/ + scripts/), as one run of
// the system workflow "HappyWan swap" (its recipe src/lib/recipes/happywan.ts):
//   clip     the reel's first whole seconds, at most 10 s and 30 fps (SAM 3 video tracks only the first 300 frames)
//   points   MediaPipe pose on its first frame → SAM 3's click points on her (free, the worker: lib/happywan/driver.py)
//   mask     SAM 3 video segmentation of her (Atlas, white = her)
//   driver   her area darkened (the mask grown ~10 px, a soft edge — the owner: 25 px made her bigger, no black box)
//            with her pose skeleton drawn inside, over the real room; the clip's sound kept (free, the worker)
//   prompt   Alibaba's own wording (use the pictures for her look and body, @Video1 only for the movement and the camera,
//            never the person in it; no "replace"), byte for byte round 3's, + her description (HW1: "her description …
//            added to the prompt naturally")
//   video    ONE HappyWan Reference-to-video call: her pictures (face, a second angle, expressions, grey bust, grey body)
//            + the outfit as @Image1…, the driver as @Video1, as long as the clip; the rest of its settings from its Atlas schema
// A try like any engine's (the owner, 12-12: "you're just adding an engine"): Output, sessions, Lightbox and Save are the
// Studio's own.
// HW2 (the owner, 12-12 15:34Z): "Motion control", with a pick of what drives the movement — more later, or none:
//   skeleton  the steps above (points → mask → driver)
//   depth     the clip as a grey depth video (Depth Anything V3 on WaveSpeed — no video depth model on Atlas; the app's
//             key, TEMPORARY like LatentSync), fitted to the clip's size at 30 fps with its sound: the HappyWan test
//             thread's depth-only recipe (/mnt/project-files/happywan-test/depth-only/notes.md), its 3 prompt lines
//   none      HappyWan watches the reel itself
//   depthFace (HFD1, the owner 12-12/13: "depth map plus … just face"; his card tap 12-13 02:41Z "Add it to Motion
//             control") the depth map with only her face marks drawn on it — MediaPipe's face points from the reel: red
//             lip lines (an open mouth filled black), green eyelids, brows and pupils; no face outline, no nose, no mesh,
//             so her face shape never carries over; no face found on a frame = plain depth there — the HappyWan test
//             thread's depth + face recipe (/mnt/project-files/happywan-test/depth-face/), its prompt lines
// With either depth map, a scene description (HFD1, the owner: "the depth map with … description … that's pretty good"):
// Gemini 3.8 Flash watches the clip and writes only what the depth map cannot carry — the place, its colours, the light,
// what moves behind her — never her (the describe test's prompt); the SETTING line. On the account's own OpenRouter key
// (the press's `scene` flag, which the bar sets for the depth maps: the run's key check asks for that key only then);
// a failure at run time (a refusal, an empty answer) skips the step and SETTING stays the plain line.
// Only SAM 3 stops at 10 s: with depth or none the clip is the reel's first 15 s (the Studio's reference-video cap).
// HFD2 (the owner 12-13: "we need a lot more freedom with motion control references … these are the recommended ones,
// but it shouldn't be like that"): her six places are suggestions, every one optional, + more pictures of her (extras,
// after the six); a press needs one picture of her (a face, an angle, an expression, her bust or an extra). The prompt
// follows what is sent; the bar's prompt box can replace it ({scene} = where the scene description goes).
// HFD4 (the owner 12-13 04:54Z: "instead of the image references, we're gonna use video references"; his test of Isa and
// Katzu 05:04–05:30Z, /mnt/project-files/happywan-test/video-refs/): her 360° videos (her page's "Face 360°" and "Full
// body 360°", characters.turn.videos) as reference videos after the driver (@Video2 …). With any of them the prompt is the
// video one: @Video1 is the only video for the movement, the camera, the place and the SOUND; the others only show who she
// is and her body, are silent, and their turning, studio and light never appear (05:24Z: without the SOUND lines HappyWan
// made up a new song for Isa). HappyWan bills their seconds too.
// HFD7 (the owner 12-13 06:43–06:45Z: "add the 3d previs there … make sure its wan 3.0 480p … when that is selected it
// should reflect in the cost … it should be the mouth version"; 06:52Z: "use atlas … dont ever use wavespeed except for
// that dubbing model"): Control "3D previs" — the clip as a grey 3D clay previs by Wan 3.0 Reference-to-video at 480p on
// Atlas (the account's key, the clip as @Video1, no sound made: a blank genderless dummy, an egg head with ONLY a jaw
// opening synced to the speech, the place as grey clay blockout; the clay test's wording, /mnt/project-files/
// happywan-test/clay-mouth/, made general: the test named each reel's room and captions), fitted to the clip with its
// sound, then the scene description (the clay keeps no colours or light) → HappyWan. Its price is in the press's. NOT
// yet tested end to end as a HappyWan driver (the 12-13 test rendered the clay pass only).
import type { WorkflowDefinition } from "@/lib/workflows/types";

export const HW_SLUG = "happywan-swap";
export const HW_VERSION = 1;
export const HW_MODEL = "alibaba/happywan/reference-to-video";
export const HW_SAM = "meta/sam-3/video-segmentation";
/** SAM 3 video tracks the first 300 frames: the clip is at most 10 whole seconds at 30 fps */
export const HW_CLIP_MAX_S = 10;
export const HW_FPS_MAX = 30;
/** HappyWan's shortest reference video and output (its schema: 2–45 s) */
export const HW_CLIP_MIN_S = 2;
/** how far her area is grown around SAM's mask, px (the owner, 12-12 14:01Z: "only ~10 px" and a faded edge) */
export const HW_GROW_PX = 10;
/** SAM 3 video's price: $0.0055 for every 16 frames, rounded up (its Atlas readme, 12-12) */
export const HW_SAM_USD_PER_16_FRAMES = 0.0055;
/** what a new press starts at (round 3: 480p, 9:16); every other setting is HappyWan's schema default */
export const HW_STARTS = { resolution: "480p", aspect_ratio: "9:16" } as const;
/** HappyWan's fields the engine fills itself (never a setting row, never taken from the bar's settings) */
export const HW_OWN_FIELDS: readonly string[] = ["prompt", "reference_images", "reference_videos", "reference_audios", "duration", "model"];

export const HW_STEP = { clip: "clip", points: "points", mask: "mask", driver: "driver", depth: "depth", fit: "depthFit", marks: "faceMarks", clay: "clay", clayFit: "clayFit", scene: "scene", prompt: "prompt", video: "video" } as const;

// ── what drives her movement (HW2: a pick, open to more) ────────────────────────────────────────────────────────────
export type HwControl = "skeleton" | "depth" | "depthFace" | "clay" | "none";
export const HW_CONTROLS: readonly { key: HwControl; label: string; tag?: string; maxSeconds: number; says: string }[] = [
  { key: "skeleton", label: "Skeleton", tag: "Testing", maxSeconds: HW_CLIP_MAX_S, says: "SAM 3 finds her in the reel; her area goes dark with her pose skeleton drawn in, the room stays." },
  { key: "depth", label: "Depth map", tag: "Testing", maxSeconds: 15, says: "The reel as a grey depth map (Depth Anything V3 on WaveSpeed): the room and her outline, no colours." },
  { key: "depthFace", label: "Depth map + face", maxSeconds: 15, says: "The depth map with only her face marks on it (lips, eyes, brows), so her mouth follows the speech. No face found = plain depth." },
  { key: "clay", label: "3D previs", tag: "Testing", maxSeconds: 15, says: "The reel as a grey 3D clay previs (Wan 3.0 at 480p): a blank dummy with only a jaw opening, the place as grey clay." },
  { key: "none", label: "None", tag: "Testing", maxSeconds: 15, says: "HappyWan watches the reel itself." },
];
/** HFD9 (the owner 12-14 03:31Z: "ad testing tag to all except the depthmap + face which should be added as default and is
 *  like good and working"): Depth map + face is the default and the only one without the "Testing" tag */
export const HW_CONTROL_DEFAULT: HwControl = "depthFace";
export const hwControlOf = (v: unknown): HwControl => HW_CONTROLS.find((c) => c.key === v)?.key ?? HW_CONTROL_DEFAULT;
/** a control that drives her with the depth map (and gets the scene description) */
export const hwIsDepth = (c: HwControl): boolean => c === "depth" || c === "depthFace";
/** HFD7: a control whose driver keeps no colours or light (the depth maps, the 3D previs): it gets the scene description */
export const hwHasScene = (c: HwControl): boolean => hwIsDepth(c) || c === "clay";
/** the longest clip for a control (SAM 3: 10 s; the others: 15 s) */
export const hwMaxSecondsOf = (c: HwControl): number => HW_CONTROLS.find((x) => x.key === c)?.maxSeconds ?? HW_CLIP_MAX_S;
/** the longest clip any control takes (the bar's reel place keeps this much) */
export const HW_REEL_MAX_S = Math.max(...HW_CONTROLS.map((c) => c.maxSeconds));
/** Depth Anything V3 video on WaveSpeed: $0.005 a second, whole seconds, 3 s at least (its page, 12-12) */
export const HW_DEPTH_USD_PER_S = 0.005;
export const depthUsdOf = (seconds: number): number => Math.max(3, Math.ceil(seconds - 1e-6)) * HW_DEPTH_USD_PER_S;
/** HFD7: the 3D previs's model — Wan 3.0 Reference-to-video on Atlas (the account's key) */
export const HW_CLAY_MODEL = "alibaba/wan-3.0/reference-to-video";
/** Wan 3.0 Reference-to-video at 480p: $0.04 a second of the video it makes, the clip it watches not billed (Atlas's
 *  quote, 12-13: 6 s $0.24, 8 s $0.32, 15 s $0.60), whole seconds, 2–15 here */
export const HW_CLAY_USD_PER_S = 0.04;
export const hwClaySecondsOf = (seconds: number): number => Math.min(15, Math.max(2, Math.round(seconds)));
export const clayUsdOf = (seconds: number): number => Math.round(hwClaySecondsOf(seconds) * HW_CLAY_USD_PER_S * 10000) / 10000;
/** HFD7: the 3D previs's prompt for a clip of `seconds` — the clay test's (12-13, clay-mouth/1-talk-prompt-happywan.txt:
 *  "the mouth version": a blank egg head, only the jaw opening synced to the speech) with the reel's own room, captions
 *  and camera words made general; the clip is @Video1 (Wan 3.0 on Atlas). Pure. */
export function hwClayPrompt(seconds: number): string {
  const s = hwClaySecondsOf(seconds);
  return [
    "Transform the entire video in @Video1 into a flat, monochrome matte-grey 3D clay previsualization render in pure grayscale.",
    "Completely erase all on-screen text, captions, stickers, emoji, logos, and watermarks anywhere in frame so every frame is completely blank and clean, and flatten all printed graphics, patterns, and bright light flares into smooth blank unpatterned matte-grey surfaces.",
    "Replace the person in @Video1 completely with a standardized, genderless matte light-grey 3D CGI rigging proxy dummy (like a smooth featureless crash-test or animation blockout figure): a completely solid smooth oval egg-shaped head with a flat unbroken front plane and completely blank surface keeping only minimal neutral lower-jaw opening strictly synced to speech timing, so the jaw opening is the only feature on the head, a uniform seamless high-neck flat-front cylindrical torso shell covering shoulders and chest evenly, and simple smooth ball-jointed limbs.",
    "Strip away all hair, jewelry, and real fabrics completely while preserving only skeletal posture, head tilts, and exact hand and finger timing frame for frame.",
    "Convert the place and every object and vehicle in it into simple low-poly untextured matte neutral-grey 3D clay blockout geometry with flat even ambient-occlusion lighting and smooth unpatterned surfaces.",
    `Preserve the exact framing, every camera move, every hard cut, and the ${s}-second timing frame for frame from @Video1.`,
    "Strictly flat monochrome grayscale matte clay aesthetic, flat neutral proxy dummy, pure grayscale.",
  ].join(" ");
}
export const HW_DESCRIPTION_MAX = 1500;
/** the scene description's longest length in the prompt (Gemini writes 80–140 words) */
export const HW_SCENE_MAX = 1500;
/** who writes the scene description (the LLM catalog's id; the describe test's model) */
export const HW_SCENE_MODEL = "google/gemini-3.8-flash";
/** the describe test's system prompt (/mnt/project-files/happywan-test/describe-test/describer-prompt.txt), as it ran */
export const HW_SCENE_SYSTEM = `You describe the context of a short vertical phone video for a video generator that will remake it with a different woman.

The generator already has everything about the woman:
- a depth map of this video, which gives every position, distance, pose, movement and camera move, but no colours, no light and no materials;
- pictures of the new woman for her face, hair, body shape and size;
- a picture of her outfit.

So never describe the woman: not her face, hair, skin, body, size, clothes, pose, gestures, expression or movement, and not how the camera moves or frames her.

Describe only what the depth map cannot carry:
1. What is happening: the situation in one plain sentence (for example: she is filming herself in a gym mirror between sets; she waits by her motorcycle on a sunny street).
2. The place: where it is, indoors or outdoors, and what it looks like: walls, floor, furniture, objects, plants, vehicles, with their colours and materials.
3. The light: time of day, weather, where the light comes from, its colour and strength, shadows, any lamps, screens or neon.
4. What happens in the background, in order: other people, animals, cars, water, trees, screens or lights that move or change, and when.
5. Objects she holds or uses (phone, cup, bag, bike, helmet): only what they are and their colours.

Rules: describe only what is actually visible and do not guess beyond it. Ignore captions, stickers, usernames, watermarks and any on-screen text, and never mention them. Do not mention the video, the depth map, the pictures or the generator. Write one paragraph of plain English in the present tense, 80 to 140 words, ready to paste into a video prompt. No title, no list, no markdown.`;
export const HW_SCENE_ASK = "Describe the context of this video.";
export const HW_OUTFIT_WORDS_MAX = 300;

// ── her pictures, in the order HappyWan gets them (@Image1 …) ───────────────────────────────────────────────────────────
export type HwRefKey = "face" | "angle" | "expressions" | "bust" | "body" | "outfit";
export const HW_REF_KEYS: readonly HwRefKey[] = ["face", "angle", "expressions", "bust", "body", "outfit"];
export const HW_REF_NAMES: Readonly<Record<HwRefKey, string>> = {
  face: "Face",
  angle: "Angle",
  expressions: "Expression",
  bust: "Bust, grey",
  body: "Body, grey",
  outfit: "Outfit",
};
export type HwRefs = Record<HwRefKey, string | null>;
/** HFD2: the most pictures a press sends (HappyWan takes up to 50; her six places + this many more of her) */
export const HW_MAX_PICS = 12;
export const HW_EXTRAS_MAX = HW_MAX_PICS - HW_REF_KEYS.length;
/** HFD2: the bar's own prompt's longest length */
export const HW_PROMPT_MAX = 6000;
/** HFD2: where the scene description goes in the bar's prompt (the depth maps; the worker writes it in) */
export const HW_SCENE_TOKEN = "{scene}";
/** a picture HappyWan gets: one of her six places, or one more of her */
export type HwImageKey = HwRefKey | "extra";

/** the pictures sent, in order (her places, then the extras), each with its token (@Image1 …). Pure. */
export function hwImagesOf(refs: HwRefs, extras: readonly string[] = []): { key: HwImageKey; url: string; token: string }[] {
  const list: { key: HwImageKey; url: string }[] = [...HW_REF_KEYS.filter((k) => !!refs[k]).map((k) => ({ key: k, url: refs[k]! })), ...extras.map((url) => ({ key: "extra" as const, url }))];
  return list.map((x, i) => ({ ...x, token: `@Image${i + 1}` }));
}
/** HFD2: nothing of her to know her by — no face, angle, expression, bust or extra (the body's face is hidden). Pure. */
export const hwNoHer = (refs: HwRefs, extras: readonly string[] = [], videos: readonly HwVideo[] = []): boolean =>
  !refs.face && !refs.angle && !refs.expressions && !refs.bust && !extras.length && !videos.length;
export const HW_NO_HER = "Add a picture of her: her face, an angle, an expression, her bust or any other picture of her.";

// ── HFD4: her reference videos (@Video2 …, after the driver) ─────────────────────────────────────────────────────────
/** what a video of her shows: her face (Face 360°), her body (Full body 360°), or her (anything else) */
export type HwVideoRole = "face" | "body" | "her";
export type HwVideo = { url: string; role: HwVideoRole };
/** the most reference videos a press sends beside the driver (HappyWan takes 10 in all, 45 s together) */
export const HW_VIDEOS_MAX = 3;
/** HappyWan's longest reference videos together, the driver's seconds included (its schema: 45 s) */
export const HW_VIDEO_TOTAL_S = 45;
/** a video's role from its label, else its file's name ("Face 360°" / ".../face-360-….mp4" = face). Pure. */
export function hwVideoRoleOf(label: string | null | undefined, url: string): HwVideoRole {
  const t = `${label ?? ""} ${url.split("?")[0].split("/").pop() ?? ""}`;
  return /face/i.test(t) ? "face" : /body/i.test(t) ? "body" : "her";
}
const ROLE_ORDER: Record<HwVideoRole, number> = { face: 0, her: 1, body: 2 };
/** her videos in the order sent (her face first, then her, then her body — the 12-13 test's order). Pure. */
export const hwVideoOrder = <T extends HwVideo>(videos: readonly T[]): T[] => [...videos].sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role]);
/** the videos sent after the driver, each with its token (@Video2 …). Pure. */
export const hwVideosOf = (videos: readonly HwVideo[] = []): (HwVideo & { token: string })[] => videos.map((v, i) => ({ ...v, token: `@Video${i + 2}` }));

// ── the prompt (round 3's, /mnt/project-files/happywan-test/scripts/r3run.py prompt(), the generic body) ──────────────
const and = (xs: readonly string[]): string => (xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const oneLine = (s: string, max: number): string => s.replace(/\s+/g, " ").trim().slice(0, max).trim();
const sentence = (s: string): string => (!s || /[.!?]$/.test(s) ? s : `${s}.`);
/** "a", "a, and b", "a, b, and c" (round 3's first line) */
const clauses = (xs: readonly string[]): string => (xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")}, and ${xs[xs.length - 1]}`);
/** a Library outfit's words: its description up to " · " (the vibe after it is not the clothes — round 3's split). Pure. */
export const outfitWordsOf = (label: string | null | undefined): string => oneLine((label ?? "").split(" · ")[0] ?? "", HW_OUTFIT_WORDS_MAX).replace(/[.;,:]+$/, "");

/** @Video1 as each control shows it: the first line's end, FACE's expressions, MOVEMENT (depth = the depth test's 3 lines;
 *  depthFace = the depth + face test's) */
const VIDEO1: Record<HwControl, { use: string; useSound: string; looks: string; face: string; movement: string }> = {
  skeleton: {
    use: "Use @Video1 only for the movement and the camera; do not reference the person in the video.",
    useSound: "Use @Video1 only for the movement, the camera and the sound; do not reference the person in the video.",
    looks: " In @Video1 she is marked by a dark area with a coloured pose skeleton inside it (body and arms as coloured lines, hands as small coloured lines, her face as thin white lines for the eyes, brows, nose and lips): she is where that dark area is, and the size and outline of the dark area say nothing about her body. The dark area and the skeleton lines never appear in the video.",
    face: "Her expressions, gaze, blinks and mouth movements follow the white face lines in @Video1 at the same moments.",
    movement: "MOVEMENT: follow the skeleton in @Video1 frame by frame from its first frame to its last: the same pose, head turns, hand gestures, steps and lip-sync at the same moments, the same camera framing, distance and handheld moves. One continuous shot, no cuts. The video ends when @Video1 ends.",
  },
  depth: {
    use: "Use @Video1 only for the movement, the camera and the layout of the place; do not reference the person in the video.",
    useSound: "Use @Video1 only for the movement, the camera, the layout of the place and the sound; do not reference the person in the video.",
    looks: " @Video1 is a grayscale depth map (near = white, far = black): it gives only positions, distances and movement, never her body shape, size or proportions, and its colours never appear in the video.",
    face: "Her expressions, gaze and mouth movements follow @Video1 at the same moments.",
    movement: "MOVEMENT: follow @Video1 frame by frame from its first frame to its last: the same pose, head turns, hand gestures, steps and mouth movement at the same moments, the same camera framing, distance and handheld moves. One continuous shot, no cuts. The video ends when @Video1 ends.",
  },
  depthFace: {
    use: "Use @Video1 only for the movement, the camera and the layout of the place; do not reference the person in the video.",
    useSound: "Use @Video1 only for the movement, the camera, the layout of the place and the sound; do not reference the person in the video.",
    looks: " @Video1 is a grayscale depth map (near = white, far = black): it gives only positions, distances and movement, never her body shape, size or proportions, and its colours never appear in the video. On her face in @Video1, thin red lines mark her lips (black inside the red lines = her mouth is open) and thin green lines and dots mark her eyelids, brows and pupils: they give only the movement of her mouth, eyes and brows, never the shape of her face, and the red and green marks never appear in the video.",
    face: "She is speaking: her lips follow the speech in the sound of @Video1, opening, closing and shaping the words exactly as the red lip lines in @Video1 do, at the same moments. Her blinks, gaze and brows follow the green lines in @Video1 at the same moments.",
    movement: "MOVEMENT: follow @Video1 frame by frame from its first frame to its last: the same pose, head turns, hand gestures, steps and lip-sync with the speech at the same moments, the same camera framing, distance and handheld moves. One continuous shot, no cuts. The video ends when @Video1 ends.",
  },
  // HFD7: the 3D previs (not tested end to end yet): the depth + face lines' shape, for a clay dummy with a jaw
  clay: {
    use: "Use @Video1 only for the movement, the camera and the layout of the place; do not reference the figure in the video.",
    useSound: "Use @Video1 only for the movement, the camera, the layout of the place and the sound; do not reference the figure in the video.",
    looks: " @Video1 is a grey 3D clay previsualization: a blank grey dummy with a featureless egg-shaped head stands where she is, in a grey clay model of the place. It gives only positions, distances, her pose, her movement and the opening of her mouth, never her face, her body shape, size or proportions, and the dummy, its egg head and the grey clay never appear in the video.",
    face: "She is speaking: her lips follow the speech in the sound of @Video1, opening and closing exactly as the dummy's jaw in @Video1 does, at the same moments. Her blinks, gaze and brows are natural for what she says.",
    movement: "MOVEMENT: follow the dummy in @Video1 frame by frame from its first frame to its last: the same pose, head turns, hand gestures, steps and lip-sync with the speech at the same moments, the same camera framing, distance and handheld moves. One continuous shot, no cuts. The video ends when @Video1 ends.",
  },
  none: {
    use: "Use @Video1 only for the movement and the camera; do not reference the person in the video.",
    useSound: "Use @Video1 only for the movement, the camera and the sound; do not reference the person in the video.",
    looks: " The woman in @Video1 is someone else: only her movement is used.",
    face: "Her expressions, gaze, blinks and mouth movements follow the woman in @Video1 at the same moments.",
    movement: "MOVEMENT: follow the woman in @Video1 frame by frame from its first frame to its last: the same pose, head turns, hand gestures, steps and lip-sync at the same moments, the same camera framing, distance and handheld moves. One continuous shot, no cuts. The video ends when @Video1 ends.",
  },
};

/** HappyWan's prompt for the pictures sent, her description (her page's "Her description"; "" = none), the outfit's
 *  words ("" = none), what drives her (HW2) and the scene description (HFD1, the depth maps only; "" = none). With all six
 *  pictures, no description and the skeleton it is round 3's prompt byte for byte; with the depth map, the depth test's;
 *  with the depth map + face and the scene, the depth + face test's. Pure. */
export function hwPrompt(o: { refs: HwRefs; extras?: readonly string[]; videos?: readonly HwVideo[]; description?: string | null; outfitWords?: string | null; control?: HwControl; scene?: string | null }): string {
  if (o.videos?.length) return hwVideoPrompt({ ...o, videos: o.videos });
  const v = VIDEO1[o.control ?? HW_CONTROL_DEFAULT];
  const imgs = hwImagesOf(o.refs, o.extras);
  const tok = (keys: readonly HwImageKey[]) => imgs.filter((i) => keys.includes(i.key)).map((i) => i.token);
  // HFD2: her face from what is there — her face places and the extras; else her bust (the body's face is hidden)
  const faceOwn = tok(["face", "angle", "expressions", "extra"]);
  const face = faceOwn.length ? faceOwn : tok(["bust"]);
  const body = tok(["bust", "body"]);
  const circle = tok(["body"])[0] ?? "";
  const outfit = tok(["outfit"])[0] ?? "";
  /** what her body is fitted to: the body pictures, else her pictures */
  const shape = body.length ? body : face;
  const description = sentence(oneLine(o.description ?? "", HW_DESCRIPTION_MAX));
  const words = outfit ? outfitWordsOf(o.outfitWords) : "";
  // HFD2: the bar's prompt shows where the scene description will go ({scene}, never made a sentence)
  const scene = o.scene?.trim() === HW_SCENE_TOKEN ? HW_SCENE_TOKEN : sentence(oneLine(o.scene ?? "", HW_SCENE_MAX));
  const uses = [`${and(face)} for her face and identity`, ...(body.length ? [`${and(body)} for her body shape`] : []), ...(outfit ? [`${outfit} for her outfit`] : [])];
  return [
    `Create a new video. Use ${clauses(uses)}. ${v.use}${v.looks}`,
    `FACE: she is the exact same person as in ${and(face)} in every frame, from every angle, in every expression. ${v.face} In every frame her hair is exactly as in ${face[0] ?? ""}: the same colour, length and style.`,
    // HW1: her description, between her face and her body — the pictures stay the reference, the words fill in
    ...(description ? [`HER LOOK: ${description}`] : []),
    body.length
      ? `BODY (most important): her body is exactly the body in ${and(body)}, 1 to 1, in every frame, NOT the body of the woman in @Video1: her bust, waist, hips, thighs and butt have the same size and proportions as in ${and(body)}. The clothes never make her smaller or flatter. The grey clothes in ${and(body)} are never worn and never appear${circle ? `; the white circle in ${circle} only hides a face` : ""}. Her bust moves naturally with her movements.`
      : `BODY (most important): her body is exactly her body in ${and(face)}, in every frame, NOT the body of the woman in @Video1: her bust, waist, hips, thighs and butt have the same size and proportions as hers. The clothes never make her smaller or flatter. Her bust moves naturally with her movements.`,
    outfit
      ? `OUTFIT: she wears exactly the outfit in ${outfit} in every frame${words ? `: ${words}` : ""}, fitted to HER body from ${and(shape)}, complete from every angle. Nothing of the clothes of the woman in @Video1 remains. She has no tattoos.`
      : "OUTFIT: she wears one outfit in every frame, fitted to HER body, complete from every angle. Nothing of the clothes of the woman in @Video1 remains. She has no tattoos.",
    v.movement,
    // HFD1: the depth map carries no colour — the scene description, when there is one, says the place
    scene ? `SETTING (the place, its colours and its light; @Video1 carries none of them): ${scene} The sound of @Video1.` : "SETTING: the place, light and sound of @Video1 around her.",
    "No captions, text, logos or writing anywhere. She is an adult woman in her early twenties. A real phone video.",
  ].join("\n");
}
/** HFD4: the prompt with her videos (@Video2 …) — the 12-13 test's (Isa and Katzu, video-refs/N-who-prompt-sound.txt) in the
 *  engine's words: @Video1 alone gives the movement, the camera, the place and the sound (the SOUND line); her videos only
 *  show who she is and her body, are silent, and their turning, studio and light never appear; with an outfit nothing of
 *  their clothes remains. Her pictures, when there are any too, keep their @Image tokens beside them. Pure. */
function hwVideoPrompt(o: { refs: HwRefs; extras?: readonly string[]; videos: readonly HwVideo[]; description?: string | null; outfitWords?: string | null; control?: HwControl; scene?: string | null }): string {
  const v = VIDEO1[o.control ?? HW_CONTROL_DEFAULT];
  const imgs = hwImagesOf(o.refs, o.extras);
  const vids = hwVideosOf(o.videos);
  const tok = (keys: readonly HwImageKey[]) => imgs.filter((i) => keys.includes(i.key)).map((i) => i.token);
  const vtok = (roles: readonly HwVideoRole[]) => vids.filter((x) => roles.includes(x.role)).map((x) => x.token);
  const all = vids.map((x) => x.token);
  const many = all.length > 1;
  // her face: her face / her videos and her face pictures; else her bust, else her body video (its face shows)
  const faceOwn = [...vtok(["face", "her"]), ...tok(["face", "angle", "expressions", "extra"])];
  const face = faceOwn.length ? faceOwn : tok(["bust"]).length ? tok(["bust"]) : vtok(["body"]);
  const grey = tok(["bust", "body"]);
  const body = [...vtok(["body"]), ...grey];
  const circle = tok(["body"])[0] ?? "";
  const outfit = tok(["outfit"])[0] ?? "";
  const shape = body.length ? body : face;
  const description = sentence(oneLine(o.description ?? "", HW_DESCRIPTION_MAX));
  const words = outfit ? outfitWordsOf(o.outfitWords) : "";
  const scene = o.scene?.trim() === HW_SCENE_TOKEN ? HW_SCENE_TOKEN : sentence(oneLine(o.scene ?? "", HW_SCENE_MAX));
  const uses = [`${and(face)} for her face and identity`, ...(body.length ? [`${and(body)} for her body shape`] : []), ...(outfit ? [`${outfit} for her outfit`] : [])];
  return [
    `Create a new video. Use ${clauses(uses)}. ${and(all)} ${many ? "show" : "shows"} her turning around in a studio: use ${many ? "them" : "it"} only to see who she is and her body from every angle; ${many ? "their" : "its"} turning, turntable, studio and light never appear in the video. ${v.useSound}${v.looks}`,
    `SOUND: the sound is exactly the sound of @Video1, unchanged: the same speech and music at the same moments. ${and(all)} ${many ? "are" : "is"} silent and ${many ? "give" : "gives"} no sound.`,
    `FACE: she is the exact same person as in ${and(face)} in every frame, from every angle, in every expression. ${v.face} In every frame her hair is exactly as in ${face[0] ?? ""}: the same colour, length and style.`,
    ...(description ? [`HER LOOK: ${description}`] : []),
    body.length
      ? `BODY (most important): her body is exactly the body in ${and(body)}, 1 to 1, in every frame and from every angle, NOT the body of the woman in @Video1: her bust, waist, hips, thighs and butt have the same size and proportions as in ${and(body)}. The clothes never make her smaller or flatter.${grey.length ? ` The grey clothes in ${and(grey)} are never worn and never appear${circle ? `; the white circle in ${circle} only hides a face` : ""}.` : ""} Her bust moves naturally with her movements.`
      : `BODY (most important): her body is exactly her body in ${and(face)}, in every frame, NOT the body of the woman in @Video1: her bust, waist, hips, thighs and butt have the same size and proportions as hers. The clothes never make her smaller or flatter. Her bust moves naturally with her movements.`,
    outfit
      ? `OUTFIT: she wears exactly the outfit in ${outfit} in every frame${words ? `: ${words}` : ""}, fitted to HER body from ${and(shape)}, complete from every angle. Nothing of the clothes of the woman in @Video1 and nothing of the clothes in ${and(all)} remains. She has no tattoos.`
      : "OUTFIT: she wears one outfit in every frame, fitted to HER body, complete from every angle. Nothing of the clothes of the woman in @Video1 remains. She has no tattoos.",
    v.movement,
    scene ? `SETTING (the place, its colours and its light; @Video1 carries none of them): ${scene} The sound of @Video1.` : "SETTING: the place, light and sound of @Video1 around her.",
    "No captions, text, logos or writing anywhere. She is an adult woman in her early twenties. A real phone video.",
  ].join("\n");
}
/** HFD2: the bar's own prompt with the scene description written in where it says {scene} (none: the plain words). Pure. */
export function hwFillScene(prompt: string, scene: string | null | undefined): string {
  const said = sentence(oneLine(scene ?? "", HW_SCENE_MAX)) || "The place and light of @Video1 around her.";
  return prompt.split(HW_SCENE_TOKEN).join(said);
}

// ── the clip and the price ───────────────────────────────────────────────────────────────────────────────────────
/** the whole seconds of the reel the clip keeps (≤ 10 with the skeleton, ≤ 15 otherwise); null = too short for HappyWan
 *  or not known. Pure. */
export function clipSecondsOf(reelSeconds: number | null | undefined, control: HwControl = HW_CONTROL_DEFAULT): number | null {
  if (typeof reelSeconds !== "number" || !Number.isFinite(reelSeconds)) return null;
  const n = Math.min(hwMaxSecondsOf(control), Math.floor(reelSeconds + 1e-6));
  return n >= HW_CLIP_MIN_S ? n : null;
}
/** SAM 3's price for a clip of `seconds` (at the 30 fps the clip is capped at). Pure. */
export const samUsdOf = (seconds: number): number => Math.ceil((seconds * HW_FPS_MAX) / 16) * HW_SAM_USD_PER_16_FRAMES;
/** what drives her, a clip of `seconds`: SAM 3 (the skeleton itself is free), the depth map, or nothing. Pure. */
export const controlUsdOf = (seconds: number, control: HwControl): number =>
  control === "skeleton" ? samUsdOf(seconds) : hwIsDepth(control) ? depthUsdOf(seconds) : control === "clay" ? clayUsdOf(seconds) : 0;
/** a press's price: HappyWan bills the driver's seconds as well as the video's (both = the clip), at the output rate
 *  (`outUsd` = the catalog's / the quote's price of the output alone), + what drives her. HFD4: her reference videos'
 *  seconds (`videoSeconds`, as long as they are) at the same rate. Pure. */
export const hwUsdOf = (seconds: number, outUsd: number, control: HwControl = HW_CONTROL_DEFAULT, videoSeconds = 0): number =>
  Math.round((outUsd * 2 + (seconds > 0 ? (outUsd / seconds) * videoSeconds : 0) + controlUsdOf(seconds, control)) * 10000) / 10000;
/** HappyWan Reference-to-video at 480p on Atlas, a second of video (the catalog, 12-12: $0.045, -10 %) — the Engine
 *  menu's chip; a press reads the real quote on the account's key */
export const HW_480_USD_PER_S = 0.045;
/** the Engine menu row's chip and hover: a full 10 s reel at 480p with the default Control (HFD9: Depth map + face), per
 *  second and in all (computed, never typed). Pure. */
export function hwMenuPrice(fmt: (usd: number) => string): { chip: string; tip: string; full: number } {
  const full = hwUsdOf(HW_CLIP_MAX_S, HW_480_USD_PER_S * HW_CLIP_MAX_S, "depthFace");
  return {
    chip: `480p ≈ ${fmt(full / HW_CLIP_MAX_S)}/s`,
    tip: `A ${HW_CLIP_MAX_S} s reel at 480p with the depth map + face ≈ ${fmt(full)}: HappyWan ${fmt(HW_480_USD_PER_S)}/s for the video and again for the video it watches, + the depth map ${fmt(depthUsdOf(HW_CLIP_MAX_S))} (her face marks are free) and a scene description on your OpenRouter key. Skeleton: + SAM 3 ${fmt(samUsdOf(HW_CLIP_MAX_S))} instead; 3D previs: + ${fmt(clayUsdOf(HW_CLIP_MAX_S))}; None: HappyWan alone.`,
    full,
  };
}

// ── the press, read on the worker (it trusts nothing it is handed) ─────────────────────────────────────────────────
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const s = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
export type HwAsk = {
  reel: string;
  refs: HwRefs;
  description: string;
  outfitWords: string;
  samPrompt: string;
  resolution: string;
  /** HW2: what drives her movement */
  control: HwControl;
  /** HFD1: the scene description asked (only with a depth map; with the bar's prompt, only where it says {scene}) */
  scene: boolean;
  /** HFD2: more pictures of her, after her six places (our storage only) */
  extras: string[];
  /** HFD2: the bar's own prompt ("" = the engine's, written from what is sent) */
  prompt: string;
  /** HFD4: her reference videos, after the driver (our storage only) */
  videos: HwVideo[];
  /** HappyWan's other settings (its schema's), never one of the engine's own fields */
  params: Obj;
};
export function readHwAsk(raw: Obj, isOwnUrl: (u: unknown) => boolean): HwAsk | { error: string } {
  const reel = s(raw.reel);
  if (!reel || !isOwnUrl(reel)) return { error: "The reel must be one of your own files." };
  const refs = {} as HwRefs;
  for (const k of HW_REF_KEYS) {
    const u = s(raw[k]);
    if (u && !isOwnUrl(u)) return { error: `Her ${HW_REF_NAMES[k].toLowerCase()} picture must be one of your own files.` };
    refs[k] = u || null;
  }
  const extras: string[] = [];
  for (const v of Array.isArray(raw.extras) ? raw.extras : []) {
    const u = s(v);
    if (!u) continue;
    if (!isOwnUrl(u)) return { error: "Her other pictures must be your own files." };
    if (!extras.includes(u)) extras.push(u);
  }
  if (extras.length > HW_EXTRAS_MAX) return { error: `At most ${HW_EXTRAS_MAX} more pictures of her (${HW_MAX_PICS} in all).` };
  const videos: HwVideo[] = [];
  for (const v of Array.isArray(raw.videos) ? raw.videos : []) {
    const url = s(isObj(v) ? v.url : v);
    if (!url) continue;
    if (!isOwnUrl(url)) return { error: "Her videos must be your own files." };
    if (videos.some((x) => x.url === url)) continue;
    const role = isObj(v) ? s(v.role) : "";
    videos.push({ url, role: role === "face" || role === "body" || role === "her" ? role : hwVideoRoleOf("", url) });
  }
  if (videos.length > HW_VIDEOS_MAX) return { error: `At most ${HW_VIDEOS_MAX} videos of her.` };
  if (hwNoHer(refs, extras, videos)) return { error: HW_NO_HER };
  const prompt = typeof raw.prompt === "string" ? raw.prompt.trim().slice(0, HW_PROMPT_MAX) : "";
  const control = hwControlOf(s(raw.control));
  const params: Obj = {};
  if (isObj(raw.params)) for (const [k, v] of Object.entries(raw.params)) if (!HW_OWN_FIELDS.includes(k) && k !== "resolution" && v !== null && v !== undefined && v !== "") params[k] = v;
  return {
    reel,
    refs,
    description: oneLine(s(raw.description), HW_DESCRIPTION_MAX),
    outfitWords: outfitWordsOf(s(raw.outfitWords)),
    samPrompt: s(raw.samPrompt).slice(0, 200) || "woman",
    resolution: s(raw.resolution) || HW_STARTS.resolution,
    control,
    scene: raw.scene === true && hwHasScene(control) && (!prompt || prompt.includes(HW_SCENE_TOKEN)),
    extras,
    prompt,
    videos,
    params,
  };
}

// ── the system workflow ──────────────────────────────────────────────────────────────────────────────────────────
const RETRY = { on: "transient", times: 1 } as const;
const pic = (key: HwRefKey, required: boolean) => ({ key, type: "image" as const, widget: "upload" as const, label: HW_REF_NAMES[key], required });
/** the depth video copied to our storage (WaveSpeed's link expires), beside the run's other files (media's uploads/) */
export const hwDepthKey = (userId: string, runId: string, job: string): string =>
  `uploads/${userId}/reel-${runId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 8)}-depth-${job.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 80) || "x"}.mp4`;
/** HFD7: the 3D previs's copy on our storage, beside the run's clip */
export const hwClayKey = (userId: string, runId: string, job: string): string =>
  `uploads/${userId}/reel-${runId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 8)}-clay-${job.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 80) || "x"}.mp4`;

export const hwDefinition: WorkflowDefinition = {
  name: "Motion control",
  slug: HW_SLUG,
  version: HW_VERSION,
  description: "A reel and her pictures → her, moving like the reel. What drives her: the skeleton (the reel's first 10 s, SAM 3's mask of her, her area darkened with her pose skeleton over the room), a depth map (alone or with her face marks; with a scene description), a grey 3D clay previs (Wan 3.0 480p, a blank dummy with only a jaw; with the scene description), or the reel itself. Then one HappyWan Reference-to-video call with her pictures and the outfit (or her 360° videos after the driver), the driver as @Video1, and Alibaba's motion-only wording with her description.",
  inputs: [
    { key: "reel", type: "video", widget: "clip", label: "The reel", required: true, note: "its first 10 s with the skeleton (SAM 3 tracks 300 frames), 15 s otherwise" },
    { key: "control", type: "text", widget: "text", label: "What drives her", required: false, maxLength: 20, note: "depthFace (default) · skeleton · depth · clay · none" },
    { key: "characterId", type: "character", widget: "character", label: "Character", required: false },
    pic("face", false),
    pic("angle", false),
    pic("expressions", false),
    pic("bust", false),
    pic("body", false),
    pic("outfit", false),
    { key: "extras", type: "json", widget: "json", label: "More pictures of her", required: false, note: `after her places, at most ${HW_EXTRAS_MAX}; a press needs one picture of her in all` },
    { key: "videos", type: "json", widget: "json", label: "Her videos", required: false, note: `her 360° videos ({ url, role: face · body · her }) after the reel (@Video2 …), at most ${HW_VIDEOS_MAX}; their seconds billed` },
    { key: "outfitWords", type: "text", widget: "text", label: "The outfit, in words", required: false, maxLength: HW_OUTFIT_WORDS_MAX, note: "its Library description" },
    { key: "description", type: "text", widget: "textarea", label: "Her description", required: false, maxLength: HW_DESCRIPTION_MAX, note: "her page's description, as it was at the press" },
    { key: "prompt", type: "text", widget: "textarea", label: "The prompt", required: false, maxLength: HW_PROMPT_MAX, note: "the bar's own (none = the engine's, written from what is sent); {scene} = where the scene description goes" },
    { key: "scene", type: "boolean", widget: "checkbox", label: "Describe the scene", required: false, note: "the depth maps and the 3D previs: Gemini 3.8 Flash writes the place, its colours and light (OpenRouter)" },
    { key: "samPrompt", type: "text", widget: "text", label: "What SAM 3 tracks", required: false, maxLength: 200, note: "none = woman" },
    { key: "resolution", type: "text", widget: "text", label: "Resolution", required: false, maxLength: 40, note: "HappyWan's (480p by default)" },
    { key: "params", type: "json", widget: "json", label: "HappyWan's other settings", required: false, note: "its Atlas schema's, as the bar set them" },
  ],
  steps: [
    { key: HW_STEP.clip, kind: "media", title: "The reel's first seconds", with: { op: "trim", video: "$inputs.reel", seconds: HW_REEL_MAX_S, fps: HW_FPS_MAX }, retry: RETRY },
    { key: HW_STEP.points, kind: "media", title: "Her points on the first frame", with: { op: "points", video: `$steps.${HW_STEP.clip}.outputs.url` }, retry: RETRY, timeoutS: 300 },
    { key: HW_STEP.mask, kind: "model", title: "SAM 3 · her mask", with: { model: HW_SAM, video: `$steps.${HW_STEP.clip}.outputs.url`, apply_mask: false }, retry: RETRY, timeoutS: 1800 },
    { key: HW_STEP.driver, kind: "media", title: "The driver: her skeleton over the room", with: { op: "driver", video: `$steps.${HW_STEP.clip}.outputs.url`, mask: `$steps.${HW_STEP.mask}.outputs.url`, grow: HW_GROW_PX }, retry: RETRY, timeoutS: 900 },
    { key: HW_STEP.depth, kind: "depth", title: "Depth map · Depth Anything V3", with: { video: `$steps.${HW_STEP.clip}.outputs.url` }, retry: RETRY, timeoutS: 1800 },
    { key: HW_STEP.fit, kind: "media", title: "The depth map at the clip's size, with its sound", with: { op: "fit", video: `$steps.${HW_STEP.depth}.outputs.video`, like: `$steps.${HW_STEP.clip}.outputs.url` }, retry: RETRY, timeoutS: 300 },
    { key: HW_STEP.marks, kind: "media", title: "Her face marks on the depth map", with: { op: "face", video: `$steps.${HW_STEP.fit}.outputs.url`, like: `$steps.${HW_STEP.clip}.outputs.url` }, retry: RETRY, timeoutS: 900 },
    // HFD7: the 3D previs (Wan 3.0 at 480p on Atlas, the clip as @Video1), then fitted to the clip with its sound
    { key: HW_STEP.clay, kind: "model", title: "3D previs · Wan 3.0 480p", with: { model: HW_CLAY_MODEL, resolution: "480p", budget: { duration: HW_REEL_MAX_S } }, retry: RETRY, timeoutS: 3600 },
    { key: HW_STEP.clayFit, kind: "media", title: "The 3D previs at the clip's size, with its sound", with: { op: "fit", video: `$steps.${HW_STEP.clay}.outputs.video`, like: `$steps.${HW_STEP.clip}.outputs.url` }, retry: RETRY, timeoutS: 300 },
    {
      // HFD1: a failure (no OpenRouter key, a refusal) skips it — SETTING then stays the plain line
      key: HW_STEP.scene, kind: "llm", title: "The scene · Gemini 3.8 Flash",
      with: { model: HW_SCENE_MODEL, system: HW_SCENE_SYSTEM, user: HW_SCENE_ASK, video: `$steps.${HW_STEP.clip}.outputs.url`, maxSeconds: HW_REEL_MAX_S, max_tokens: 2000 },
      when: "$inputs.scene", retry: RETRY, timeoutS: 300, onError: "skip",
    },
    {
      key: HW_STEP.prompt, kind: "script", title: "The prompt",
      with: {
        code: "// runs in src/lib/recipes/happywan.ts (lib/happywan/model.ts hwPrompt)",
        ports: {
          inputs: ["refs", "extras", "videos", "description", "outfitWords", "control", "scene", "prompt"].map((k) => ({ key: k, type: "any", optional: true })),
          outputs: ["prompt", "images"].map((k) => ({ key: k, type: "any" })),
        },
      },
    },
    {
      key: HW_STEP.video, kind: "model", title: "HappyWan Reference-to-video",
      // the estimate: the resolution asked, at the longest clip — billed twice (the driver's seconds and the video's)
      with: { model: HW_MODEL, resolution: "$inputs.resolution", budget: { duration: HW_REEL_MAX_S * 2 } },
      retry: RETRY, timeoutS: 5400,
    },
  ],
  outputs: [{ key: "video", from: `$steps.${HW_STEP.video}.outputs.video` }],
};
