// HW1 (2026-12-12, docs/changes/2026-12-12-happywan-swap-hw1.md): the Motion control engine of the Video Studio — PURE,
// client-safe (scripts/happywan-golden.mts). The owner's round-3 recipe ("the happy one method", tested 12-12 in the
// thread "Test HappyWan on trending videos", files /mnt/project-files/happywan-test/round3/ + scripts/), as one run of
// the system workflow "HappyWan swap" (its recipe src/lib/recipes/happywan.ts):
//   clip     the reel's first whole seconds, at most 10 s and 30 fps (SAM 3 video tracks only the first 300 frames)
//   points   MediaPipe pose on its first frame → SAM 3's click points on her (free, the worker: lib/happywan/driver.py)
//   mask     SAM 3 video segmentation of her (Atlas, white = her)
//   driver   her area darkened (the mask grown ~10 px, a soft edge — the owner: 25 px made her bigger, no black box)
//            with her pose skeleton drawn inside, over the real room; the clip's sound kept (free, the worker; OF1
//            2026-12-14: her points from DWPose on her box in the mask, steadied over time — MediaPipe lost her arms)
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
// OF1 (the owner 12-14 03:55–04:04Z, docs/changes/2026-12-14-motion-picture-jobs-of1.md): every picture's job is known —
// her five places by their place, an Outfits group (several pictures worn together; her clothes come ONLY from there, the
// clothes in her own pictures never), and Gemini 3.8 Flash reads her pictures on every press: her body graded part by part
// into fixed strong words, each picture added to her list sorted (face · bust · body · back · other), an outfit without a
// Library description put in words. The prompt's FACE / BODY / OUTFIT / OTHER lines follow; BODY holds her bust to the
// bust pictures' size and the SOUND line keeps the reel's sound (the body-shape test's round 4).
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
// OF3 (the owner 12-14 06:17Z: "is it possible we also add props like sometimes we will want to change the bike or some
// elements"; 06:19Z: "something like in seedance creative where we can add extras to the prompt as user notes"): a Props
// group (up to 3 pictures after the outfits; a Library Props picture goes there by itself) — Gemini's read says what each
// one replaces in the reel frame, and the PROPS line swaps it in; the bar's Notes go into the prompt as they are (NOTES).
import type { WorkflowDefinition } from "@/lib/workflows/types";
import { TAG_RE, normalizeTags } from "@/lib/studio/tags";
import type { PriceLine } from "@/lib/studio/priceLines";

export const HW_SLUG = "happywan-swap";
export const HW_VERSION = 1;
/** HappyWan Reference-to-video, the standard edition — the engine's default (what every press sent before MP1) */
export const HW_MODEL = "alibaba/happywan/reference-to-video";
/** MP1 (the owner 12-14 08:17Z: "make sure i can select which one i want in motion control"): HappyWan Prime
 *  Reference-to-video — Atlas: the speed-optimized edition, the same request body (its schema: the same fields, the same
 *  图1 / 视频1 prompt words), output ≈ 1.4× the standard's, the reference videos' seconds at 60 % of its output rate
 *  (the standard bills them at 100 %) */
export const HW_PRIME_MODEL = "alibaba/happywan-prime/reference-to-video";
/** MP1: the HappyWan the press calls — the bar's Model pick, the standard edition first (the default). `inRate` = what a
 *  second of the video it watches costs, as a share of a second of the video it makes (its Atlas readme, 12-14) */
export const HW_MODELS: readonly { id: string; name: string; tag?: string; inRate: number; usd480: number; says: string }[] = [
  { id: HW_MODEL, name: "HappyWan", inRate: 1, usd480: 0.045, says: "The standard edition." },
  { id: HW_PRIME_MODEL, name: "HappyWan Prime", tag: "Faster", inRate: 0.6, usd480: 0.0646, says: "Faster, the same inputs and prompt. The reel it watches is billed at 60 %." },
];
/** MP1: a model id the engine takes, else the default (an old press, an unknown id). Pure. */
export const hwModelOf = (v: unknown): string => HW_MODELS.find((m) => m.id === v)?.id ?? HW_MODEL;
/** MP1: its name in the bar and the steps ("HappyWan", "HappyWan Prime"). Pure. */
export const hwModelName = (v: unknown): string => HW_MODELS.find((m) => m.id === hwModelOf(v))?.name ?? "HappyWan";
/** MP1: what a second of the video it watches costs, as a share of a second of its output. Pure. */
export const hwInRateOf = (v: unknown): number => HW_MODELS.find((m) => m.id === hwModelOf(v))?.inRate ?? 1;
/** MP1: the Model pick's hover for one model — what it is, and HappyWan's part of a full 10 s reel at 480p (the video and
 *  the reel it watches; what drives her comes on top, the press's price reads the real quote). Pure. */
export function hwModelTip(id: string, fmt: (usd: number) => string): { name: string; say: string } {
  const m = HW_MODELS.find((x) => x.id === id) ?? HW_MODELS[0];
  const usd = hwUsdOf(HW_CLIP_MAX_S, m.usd480 * HW_CLIP_MAX_S, "none", 0, m.inRate);
  return { name: m.name, say: `${m.says} ${HW_CLIP_MAX_S} s at 480p ≈ ${fmt(usd)}.` };
}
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

export const HW_STEP = { clip: "clip", points: "points", mask: "mask", driver: "driver", depth: "depth", fit: "depthFit", marks: "faceMarks", clay: "clay", clayFit: "clayFit", scene: "scene", frame: "frame", sort: "sort", prompt: "prompt", video: "video" } as const;

// ── what drives her movement (HW2: a pick, open to more) ────────────────────────────────────────────────────────────
export type HwControl = "skeleton" | "depth" | "depthFace" | "clay" | "none";
export const HW_CONTROLS: readonly { key: HwControl; label: string; star?: true; tag?: string; maxSeconds: number; says: string }[] = [
  { key: "depthFace", label: "Depth map + face", star: true, maxSeconds: 15, says: "The depth map with only her face marks on it (lips, eyes, brows), so her mouth follows the speech. No face found = plain depth. Best when her body is close to the reel girl's: the movement follows the reel more exactly." },
  { key: "skeleton", label: "Skeleton", star: true, maxSeconds: HW_CLIP_MAX_S, says: "SAM 3 finds her in the reel; her area goes dark with her DWPose skeleton drawn in (body, hands, face), the room stays. Best when her body is very different from the reel girl's: only the skeleton shows, so her body comes from her pictures." },
  { key: "depth", label: "Depth map", tag: "Testing", maxSeconds: 15, says: "The reel as a grey depth map (Depth Anything V3 on WaveSpeed): the room and her outline, no colours." },
  { key: "clay", label: "3D previs", tag: "Testing", maxSeconds: 15, says: "The reel as a grey 3D clay previs (Wan 3.0 at 480p): a blank dummy with only a jaw opening, the place as grey clay." },
  { key: "none", label: "None", tag: "Testing", maxSeconds: 15, says: "HappyWan watches the reel itself." },
];
/** HFD9 (the owner 12-14 03:31Z: "ad testing tag to all except the depthmap + face which should be added as default and is
 *  like good and working"): Depth map + face is the default. OF1 (05:25Z: "I think both are useful … Skeleton is useful if
 *  the body doesn't match at all, but depth map plus face is useful if it almost matches the body because the movement is
 *  going to be more accurate"): Skeleton loses its "Testing" tag; each says when it is the better one. OF2 (05:55Z: "add a
 *  star to depth map plus face and skeleton … The other three, add testing, and put them on the top"): the two carry the
 *  ★ and come first, Depth map + face (the default) on top; the other three keep "Testing" */
export const HW_CONTROL_DEFAULT: HwControl = "depthFace";
export const hwControlOf = (v: unknown): HwControl => HW_CONTROLS.find((c) => c.key === v)?.key ?? HW_CONTROL_DEFAULT;
/** a control that drives her with the depth map (and gets the scene description) */
export const hwIsDepth = (c: HwControl): boolean => c === "depth" || c === "depthFace";
/** HFD7: a control whose driver keeps no colours or light (the depth maps, the 3D previs): it gets the scene description.
 *  OF7 (the owner 12-14 07:34Z: "i think setting text should also be in the skeleton so add that too"): the Skeleton too
 *  (its driver shows the room, but not what it is or how it changes); None stays without it */
export const hwHasScene = (c: HwControl): boolean => hwIsDepth(c) || c === "clay" || c === "skeleton";
/** the longest clip for a control (SAM 3: 10 s; the others: 15 s) */
export const hwMaxSecondsOf = (c: HwControl): number => HW_CONTROLS.find((x) => x.key === c)?.maxSeconds ?? HW_CLIP_MAX_S;
/** the longest clip any control takes (the bar's reel place keeps this much) */
export const HW_REEL_MAX_S = Math.max(...HW_CONTROLS.map((c) => c.maxSeconds));
/** Depth Anything V3 video on WaveSpeed: $0.005 a second, whole seconds, 3 s at least (its page, 12-12) */
export const HW_DEPTH_USD_PER_S = 0.005;
export const depthUsdOf = (seconds: number): number => Math.max(3, Math.ceil(seconds - 1e-6)) * HW_DEPTH_USD_PER_S;
/** HFD7: the 3D previs's model — Wan 3.0 Reference-to-video on Atlas (the account's key) */
export const HW_CLAY_MODEL = "alibaba/wan-3.0/reference-to-video";
/** Wan 3.0 Reference-to-video at 480p: $0.04 a second of the video it makes AND of the clip it watches (PB1, Atlas's
 *  quotes on the team key 12-16: 10 s out + an 8.45 s clip $0.738, + a 13.4 s clip $0.9358 — the reference video's
 *  seconds at the output rate, at most 15 of them; the 12-13 figures were quoted without the clip), whole seconds out,
 *  2–15 here */
export const HW_CLAY_USD_PER_S = 0.04;
/** the most reference-video seconds Wan 3.0 bills (two clips of 8.45 + 11.75 s quoted as 15) */
export const HW_CLAY_REF_MAX_S = 15;
export const hwClaySecondsOf = (seconds: number): number => Math.min(15, Math.max(2, Math.round(seconds)));
export const clayUsdOf = (seconds: number): number =>
  Math.round((hwClaySecondsOf(seconds) + Math.min(HW_CLAY_REF_MAX_S, Math.max(0, seconds))) * HW_CLAY_USD_PER_S * 10000) / 10000;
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
4. What happens in the background, in order: other people, animals, cars, water, trees, screens or lights that move or change, scenery that passes by as she or the camera moves, and when.
5. Objects she holds or uses (phone, cup, bag, bike, helmet): only what they are and their colours.

Places: most videos stay in one place, even when they cut between closer and wider shots of it. Then describe that one place once and never mention shots or cuts. Only when the video really moves to a different place, after a cut or a transition or as she travels (another room, from indoors to outdoors, a different street), describe each place in the order it appears, each with its own look and light, and say where it starts by the cut or the move, never in seconds (for example: after the first cut, ...; as she rides out onto the road, ...). Never split one place into several and never invent a change that is not in the video.

Rules: describe only what is actually visible and do not guess beyond it. Ignore captions, stickers, usernames, watermarks and any on-screen text, and never mention them. Do not mention the video, the depth map, the pictures or the generator. Write one paragraph of plain English in the present tense, 80 to 140 words for one place and up to 200 for several, ready to paste into a video prompt. No title, no list, no markdown.`;
export const HW_SCENE_ASK = "Describe the context of this video.";
export const HW_OUTFIT_WORDS_MAX = 300;

// ── her pictures, in the order HappyWan gets them (@Image1 …) ───────────────────────────────────────────────────────────
// OF1 (the owner 12-14 03:55–03:57Z: "we need to understand which image is body, face, other references whatever they are
// and outfit … a special drop for outfit … there can be more outfits"; "it should never take outfits from her references,
// outfits only come from the outfit reference"): her five places, then the pictures added to her list (extras), then the
// Outfits group's pictures — in the bar's order. A picture's job is its place's; an added one's is the sorter's (below).
export type HwRefKey = "face" | "angle" | "expressions" | "bust" | "body";
export const HW_REF_KEYS: readonly HwRefKey[] = ["face", "angle", "expressions", "bust", "body"];
export const HW_REF_NAMES: Readonly<Record<HwRefKey, string>> = {
  face: "Face",
  angle: "Angle",
  expressions: "Expression",
  bust: "Bust",
  body: "Body",
};
export type HwRefs = Record<HwRefKey, string | null>;
/** OF1: one picture of the Outfits group and its words (its Library description up to " · "; "" = the sorter words it) */
export type HwOutfit = { url: string; words: string };
/** OF1: the most outfit pictures a press sends (worn together, as one outfit) */
export const HW_OUTFITS_MAX = 3;
/** OF3: one picture of the Props group and its words (its Library name up to " · "; "" = the reader words it) */
export type HwProp = { url: string; words: string };
/** OF3: the most prop pictures a press sends */
export const HW_PROPS_MAX = 3;
/** OF3: the bar's Notes' longest length */
export const HW_NOTES_MAX = 600;
/** HFD2: the most pictures added to her list (after her five places; OF1: 5, so Gemini reads them all with her bust,
 *  body and 3 outfits — its llm step takes 10 pictures) */
export const HW_EXTRAS_MAX = 5;
/** the most pictures a press sends (HappyWan takes up to 50): her places, the added ones, the outfits, the props */
export const HW_MAX_PICS = HW_REF_KEYS.length + HW_EXTRAS_MAX + HW_OUTFITS_MAX + HW_PROPS_MAX;
/** HFD2: the bar's own prompt's longest length */
export const HW_PROMPT_MAX = 6000;
/** HFD2: where the scene description goes in the bar's prompt (the depth maps; the worker writes it in) */
export const HW_SCENE_TOKEN = "{scene}";
/** a picture HappyWan gets: one of her five places, one more of her, an outfit or a prop (OF3) */
export type HwImageKey = HwRefKey | "extra" | "outfit" | "prop";

/** the pictures sent, in order (her places, the added ones, the outfits, the props), each with its token (@Image1 …). Pure. */
export function hwImagesOf(refs: HwRefs, extras: readonly string[] = [], outfits: readonly HwOutfit[] = [], props: readonly HwProp[] = []): { key: HwImageKey; url: string; token: string }[] {
  const list: { key: HwImageKey; url: string }[] = [
    ...HW_REF_KEYS.filter((k) => !!refs[k]).map((k) => ({ key: k, url: refs[k]! })),
    ...extras.map((url) => ({ key: "extra" as const, url })),
    ...outfits.map((o) => ({ key: "outfit" as const, url: o.url })),
    ...props.map((o) => ({ key: "prop" as const, url: o.url })),
  ];
  return list.map((x, i) => ({ ...x, token: `@Image${i + 1}` }));
}
/** HFD2: nothing of her to know her by — no face, angle, expression, bust or extra (the body's face is hidden; an outfit
 *  is never her). Pure. */
export const hwNoHer = (refs: HwRefs, extras: readonly string[] = [], videos: readonly HwVideo[] = []): boolean =>
  !refs.face && !refs.angle && !refs.expressions && !refs.bust && !extras.length && !videos.length;
export const HW_NO_HER = "Add a picture of her: her face, an angle, an expression, her bust or any other picture of her.";

// ── OF1: the reader — Gemini 3.8 Flash reads her pictures on every press (the owner 12-14 04:03–04:04Z: "Gemini 3.8 to
//    look at the references and then also look at the body match append … the important part is just to match the body
//    that's in the reference … use a bit stronger words, cause they usually get downplayed"; "it should always read them"):
//    her body in plain strong words (from her bust / body places and the pictures added to her list), what each added
//    picture shows (face, bust, body, back or other), and an outfit's clothes in words when it has no Library description
/** what an added picture shows of her */
export type HwShows = "face" | "bust" | "body" | "back" | "other";
export const HW_SHOWS: readonly HwShows[] = ["face", "bust", "body", "back", "other"];
/** the reader's read of one added picture: what it shows, her face recognisable in it, a few words */
export type HwSeen = { shows: HwShows; face: boolean; what: string };
/** OF1: her body graded part by part, 1 (least) to 5 (most), 0 = not seen in her pictures — the waist from 1 (very narrow)
 *  to 5 (wide) */
export type HwBodyPart = "bust" | "waist" | "hips" | "thighs" | "butt";
export const HW_BODY_PARTS: readonly HwBodyPart[] = ["bust", "waist", "hips", "thighs", "butt"];
export type HwBody = Record<HwBodyPart, number>;
/** each grade's fixed words (the owner 12-14: "use a bit stronger words, cause they usually get downplayed", not sexual):
 *  the same girl gets the same words on every press, and a smaller bust stays smaller than a bigger one */
export const HW_BODY_WORDS: Readonly<Record<HwBodyPart, readonly [string, string, string, string, string]>> = {
  bust: ["small breasts", "medium, natural breasts", "full, round breasts", "large, full, round breasts", "very large, full, heavy natural breasts"],
  waist: ["a very narrow waist", "a narrow waist", "a medium waist", "a soft, full waist", "a wide waist"],
  hips: ["narrow hips", "slim hips", "medium hips", "wide, curvy hips", "very wide, round hips"],
  thighs: ["thin thighs", "slim thighs", "medium thighs", "full thighs", "very full, thick thighs"],
  butt: ["a flat butt", "a small butt", "a round butt", "a big, round butt", "a very big, round butt"],
};
/** a big bust and wide hips with a narrow waist: an hourglass ("very strong" = all three at the end of the scale). Pure. */
export function hwHourglassOf(b: HwBody | null | undefined): "" | "strong" | "very strong" {
  if (!b || !(b.bust >= 4 && b.waist >= 1 && b.waist <= 2 && b.hips >= 4)) return "";
  return b.bust === 5 && b.waist === 1 && b.hips === 5 ? "very strong" : "strong";
}
/** her body graded → HER LOOK's figure sentence ("" when nothing of her body was seen). OF1 final (the owner's pick 12-14
 *  05:22Z, the Isa try D): "She has a very curvy hourglass figure: large, full, round natural breasts, …". Pure. */
export function hwBodyWordsOf(b: HwBody | null | undefined): string {
  if (!b) return "";
  const w = (k: HwBodyPart) => (b[k] >= 1 && b[k] <= 5 ? HW_BODY_WORDS[k][b[k] - 1] : "");
  const parts = (["bust", "waist", "hips", "butt", "thighs"] as const).map(w).filter(Boolean);
  if (!parts.length) return "";
  return hwHourglassOf(b) ? `She has a very curvy hourglass figure: ${and(parts)}.` : `She has ${and(parts)}.`;
}
/** the grades as BODY says them, part by part (the Isa try D: "Her breasts are large, full and round, with cleavage …
 *  Her waist is very narrow and her hips and thighs are wide") */
const HW_BODY_ARE: Readonly<Record<"bust" | "waist" | "hips" | "thighs", readonly [string, string, string, string, string]>> = {
  bust: ["small", "medium and natural", "full and round", "large, full and round", "very large, full and heavy"],
  waist: ["very narrow", "narrow", "medium", "soft and full", "wide"],
  hips: ["narrow", "slim", "medium", "wide", "very wide"],
  thighs: ["thin", "slim", "medium", "full", "very full and thick"],
};
/** the reader's answer: her body graded (null = not read) and in words, how she wears the outfit (the owner 12-14 04:14Z:
 *  "describe the clothing and how it should fit her, how much cleavage is shown"), the added pictures' jobs and the
 *  outfits' words (by URL) */
export type HwSorted = { grades: HwBody | null; body: string; wear: string; her: Record<string, HwSeen>; outfits: Record<string, string>; props?: Record<string, HwPropSeen>; additions?: HwAddition[]; outfitLine?: string };
/** OF8 (the owner 12-14 07:29Z: "the reference gemini should have more context, it reads also the scene description and has
 *  control over the full prompt where it think its natural to add stuff"; 07:29Z "but it must usually not change the parts
 *  that work"; 07:41Z "yes looks good lets do this" on the test /mnt/project-files/motion-picture-jobs-1214/finisher-test/):
 *  the read also sees the scene and the prompt, and may add short sentences to these lines only — the code appends them
 *  (never a word of the prompt changes) and drops one with a tag the prompt lacks, a sound or body-shrinking word */
export const HW_ADD_LINES = ["OUTFIT", "PROPS", "MOVEMENT", "SETTING"] as const;
export type HwAddLine = (typeof HW_ADD_LINES)[number];
export type HwAddition = { line: HwAddLine; text: string };
export const HW_ADD_MAX = 300;
export const HW_ADD_PER_LINE = 2;
/** OF11: the longest OUTFIT rewrite the read may give (its words before the line's fixed end) */
export const HW_OUTFIT_LINE_MAX = 700;
const HW_ADD_BAN = /\b(says?|said|words?|voice|music|songs?|sings?|singing|sounds?|smaller|slim|slimmer|thin|petite|flat)\b/i;
/** OF3: the reader's read of one prop: the object in words, and what it takes the place of in the reel frame ("" = nothing:
 *  it is added to the scene) */
export type HwPropSeen = { what: string; replaces: string };
/** the reader's outfit-fit words' longest length in the prompt */
export const HW_WEAR_MAX = 600;
/** which of the bust / body places hold her grey swap pictures (the grey clothes; the white circle hides the body's face) */
export type HwGrey = { bust: boolean; body: boolean };
export const HW_SORT_MODEL = "google/gemini-3.8-flash";
/** the llm step's own cap on pictures in one message */
export const HW_SORT_MAX_PICS = 10;
export const HW_SORT_SYSTEM = `You read the reference pictures for a video generator that makes a video of one woman. The message says which pictures show her body, which are other pictures of her, which are outfits and which are props.

"body": grade her body as her pictures show it, each part from 1 to 5 against an average adult woman, from the pictures only (0 when no picture shows that part):
- "bust": 1 small, 2 medium, 3 full, 4 large, 5 very large
- "waist": 1 very narrow, 2 narrow, 3 medium, 4 soft and full, 5 wide
- "hips": 1 narrow, 2 slim, 3 medium, 4 wide, 5 very wide (judge their width against her waist and her shoulders)
- "thighs": 1 thin with a wide gap, 2 slim with a gap, 3 medium, 4 full and touching, 5 very full and thick
- "butt": 1 flat, 2 small, 3 round, 4 big and round, 5 very big and round (0 when no picture shows her from the side or the back)
Grade each part on its own: a big bust or wide hips never make another part bigger. Grade what you see: never lower a grade to be modest and never raise it. Different women get different grades.

"her": one entry for each other picture of her, by its number:
- "shows": "face" when her face or head is the main subject (a close-up, a portrait, a selfie, head and shoulders); "bust" for her upper body from about the waist up with her chest clearly visible; "body" for most of her body, from the thighs or knees up or head to toe, from the front or the side; "back" for her body seen from behind; "other" when it is not a picture of her face or body (an object, a place, a pose sketch, a screenshot, another person)
- "face_visible": true when her face is clearly visible and recognisable in it, else false
- "what": a few plain words on what it shows, for example "her full body in a bikini, from the side" or "a pink phone case"

"outfits": one entry for each outfit picture, by its number: in "clothes" only the clothes, in one short phrase as a shop would list them, every piece with its colours, fabric and cut, for example "black satin slip mini dress with thin straps". Never the person, her body, the pose or the place.

"wear": how she wears the outfit (all outfit pictures together) on HER body, in one to three sentences, so her body from her pictures shows in it: how tight or loose it sits on her bust, waist, hips and butt, how deep the neckline is and how much cleavage shows, which buttons, zips or straps are open, and where it ends on her body. Fit it to her body: a large or very large bust shows clearly, and when the outfit as pictured would hide it (a shirt buttoned to the top, a high neck, a loose cut), say how it is worn to show it while it stays the same outfit, for example "the top three buttons are undone, showing deep cleavage, and the satin pulls tight across her bust"; a small or medium bust is not pushed. Any size word here matches your grade (a bust graded 4 is "large", 5 "very large"; thighs graded 3 are not "thick"). Plain clothing words, as a stylist would brief a shoot, never sexual or crude. Write "" when there is no outfit picture.

"props": one entry for each prop picture, by its number: in "what" only the object, in one short phrase with its colours, material and details, for example "a matte black sport motorcycle with red rims"; in "replaces" the object in the reel frame that it takes the place of, in a few words as it looks there, for example "the white scooter she sits on", or "" when there is no reel frame or nothing in it is the same kind of object (then it is added to the scene). Never the person, her body or her clothes.

The reel frame (when the message names one) is one frame of the video she will be put into. It is context only: it shows how the video is framed, how much of her body is in view (her face and chest, from the waist up, her whole body) and her pose. The woman in it is NOT her: never describe her, her body, her face, her hair or her clothes, never use her for the grades or the "her" list, and never take clothes from her; only the objects around her may be named in "replaces". In "wear", describe the outfit as it will be seen in that framing: what is in view first and in the most detail (in a chest-up frame: the neckline, the cleavage, how it sits across her bust and shoulders), and what is out of view only in a few words or not at all. Never mention the frame, the framing, the camera or the video in "wear": only her and the outfit.

"additions": the message also gives the scene of the reel and the prompt the generator gets, line by line (its BODY words, the "wear" sentence and where each prop goes are filled in from your answer). Add only what makes this prompt fit this reel and her better, at most two short sentences for each of these lines: "OUTFIT" (how her outfit sits and moves in what she does in this reel, for example the jacket hanging open as she leans on the handlebars), "PROPS" (how she holds, sits on or uses each prop in this reel), "MOVEMENT" (what she does in this reel, in order, in plain words, for example she sits on the bike, then rides off down the road; never what she says), "SETTING" (how she fits in the place: where she stands or sits and what the light does on her skin and her outfit). Use only the @Image and @Video tags the prompt already has. Never repeat, soften or contradict a line of the prompt: her face, hair, body and size come only from her pictures, her clothes only from the outfit pictures and the notes, the sound only from @Video1 (never add speech, words, a voice, music or sounds). Never describe the woman in the reel. An empty list when nothing would help.

"outfit_line": "" unless the prompt has a NOTES line that changes what its OUTFIT line says (for example which outfit she wears when, or only part of an outfit). Then rewrite what she wears so the OUTFIT line follows the notes: which outfit picture she wears and when, saying when only as the notes say it (never a time or a moment of your own), with each outfit's clothes in plain words and how it fits her. Name every outfit picture by its @Image tag and no other picture. Leave out what the line always ends with (her clothes come only from the outfit pictures, nothing of the clothes of the woman in the reel, no tattoos): it is added after your words. Add nothing the notes do not ask for, never change her body or her size, and never mention sound. An empty string when there is no NOTES line or it does not change what she wears.

Answer only with the JSON.`;
/** the reader's JSON (Gemini's structured output) */
export const HW_SORT_FORMAT = {
  type: "json_schema",
  json_schema: {
    name: "pictures",
    strict: true,
    schema: {
      type: "object",
      additionalProperties: false,
      required: ["body", "her", "outfits", "wear", "props", "additions", "outfit_line"],
      properties: {
        body: {
          type: "object",
          additionalProperties: false,
          required: [...HW_BODY_PARTS],
          properties: Object.fromEntries(HW_BODY_PARTS.map((k) => [k, { type: "integer", enum: [0, 1, 2, 3, 4, 5] }])),
        },
        her: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["picture", "shows", "face_visible", "what"],
            properties: { picture: { type: "integer" }, shows: { type: "string", enum: [...HW_SHOWS] }, face_visible: { type: "boolean" }, what: { type: "string" } },
          },
        },
        outfits: {
          type: "array",
          items: { type: "object", additionalProperties: false, required: ["picture", "clothes"], properties: { picture: { type: "integer" }, clothes: { type: "string" } } },
        },
        wear: { type: "string" },
        props: {
          type: "array",
          items: { type: "object", additionalProperties: false, required: ["picture", "what", "replaces"], properties: { picture: { type: "integer" }, what: { type: "string" }, replaces: { type: "string" } } },
        },
        // OF8: a few reel-specific sentences for the lines the code allows (appended, never replacing a word)
        additions: {
          type: "array",
          items: { type: "object", additionalProperties: false, required: ["line", "text"], properties: { line: { type: "string", enum: [...HW_ADD_LINES] }, text: { type: "string" } } },
        },
        outfit_line: {
          type: "string",
        },
      },
    },
  },
} as const;
/** the pictures the reader sees, in order: her bust and body places, the pictures added to her list, the outfits (all of
 *  them: it says how she wears them), one frame of the reel (the owner 12-14 04:29Z: "just context of what is supposed
 *  to be visible in the video") — at most HW_SORT_MAX_PICS: her body, the frame and the outfits first, then as many
 *  added pictures as fit (one left out stays with her face pictures). Pure. */
export type HwSortPics = { body: string[]; her: string[]; outfits: string[]; props: string[]; frame: string[] };
// OF3: the props after the outfits (it says what each replaces in the frame); the added pictures get what room is left
export function hwSortPics(refs: HwRefs, extras: readonly string[], outfits: readonly HwOutfit[], frame?: string | null, props: readonly HwProp[] = []): HwSortPics {
  const body = [refs.bust, refs.body].filter((u): u is string => !!u);
  const shot = frame ? [frame] : [];
  const room = HW_SORT_MAX_PICS - body.length - shot.length;
  const worn = outfits.map((o) => o.url).slice(0, Math.max(0, room));
  const things = props.map((o) => o.url).slice(0, Math.max(0, room - worn.length));
  const her = [...extras].slice(0, Math.max(0, room - worn.length - things.length));
  return { body, her, outfits: worn, props: things, frame: shot };
}
type HwSortLists = Pick<HwSortPics, "body" | "her" | "outfits"> & { props?: readonly string[]; frame?: readonly string[] };
/** every picture the reader gets, in its order. Pure. */
export const hwSortList = (p: HwSortLists): string[] => [...p.body, ...p.her, ...p.outfits, ...(p.props ?? []), ...(p.frame ?? [])];
/** the reader runs when it has something to read: her bust or body, a picture added to her list, an outfit, a prop. Pure. */
export const hwNeedsSort = (refs: HwRefs, extras: readonly string[], outfits: readonly HwOutfit[], props: readonly HwProp[] = []): boolean =>
  hwSortList(hwSortPics(refs, extras, outfits, null, props)).length > 0;
const span = (from: number, n: number, one: string, many: string): string =>
  n === 1 ? `Picture ${from} ${one}` : `Pictures ${from} ${n === 2 ? "and" : "to"} ${from + n - 1} ${many}`;
/** what the reader is asked for the pictures it gets (hwSortPics). Pure. */
export function hwSortAsk(p: HwSortLists): string {
  const b = p.body.length;
  const h = p.her.length;
  const o = p.outfits.length;
  const t = p.props?.length ?? 0;
  const parts = [
    b ? `${span(1, b, "shows her body", "show her body")}.` : "No picture shows only her body.",
    h ? `${span(b + 1, h, "is another picture of her", "are other pictures of her")}.` : "There are no other pictures of her: \"her\" is an empty list.",
    o ? `${span(b + h + 1, o, "is an outfit", "are outfits")}.` : "There are no outfit pictures: \"outfits\" is an empty list.",
    t ? `${span(b + h + o + 1, t, "is a prop", "are props")}.` : "There are no prop pictures: \"props\" is an empty list.",
    ...(p.frame?.length ? [`Picture ${b + h + o + t + 1} is the reel frame: context only, the woman in it is not her.`] : []),
  ];
  return `${parts.join(" ")} Answer with the JSON.`;
}
/** the reader's answer read back onto the pictures it saw (anything missing or wrong is left out: an added picture then
 *  stays one more picture of her face, an outfit stays without words, the body without its words). Pure. */
export function hwSortedOf(json: unknown, p: { body: readonly string[]; her: readonly string[]; outfits: readonly string[]; props?: readonly string[] }): HwSorted {
  const out: HwSorted = { grades: null, body: "", wear: "", her: {}, outfits: {}, props: {} };
  const o = isObj(json) ? json : {};
  if (isObj(o.body) && p.body.length + p.her.length > 0) {
    const g = Object.fromEntries(HW_BODY_PARTS.map((k) => [k, typeof o.body === "object" && Number.isInteger((o.body as Obj)[k]) ? Math.min(5, Math.max(0, (o.body as Obj)[k] as number)) : 0])) as HwBody;
    if (HW_BODY_PARTS.some((k) => g[k] > 0)) {
      out.grades = g;
      out.body = hwBodyWordsOf(g);
    }
  }
  if (p.outfits.length) out.wear = sentence(oneLine(s(o.wear), HW_WEAR_MAX));
  // by its number when it fits the list, else by its place in the answer
  const at = (n: unknown, i: number, from: number, list: readonly string[]): string | null => {
    const k = typeof n === "number" && Number.isInteger(n) ? n - from : 0;
    return list[k >= 1 && k <= list.length ? k - 1 : i] ?? null;
  };
  (Array.isArray(o.her) ? o.her : []).forEach((x, i) => {
    if (!isObj(x)) return;
    const url = at(x.picture, i, p.body.length, p.her);
    const shows = HW_SHOWS.find((v) => v === x.shows);
    if (url && shows && !out.her[url]) out.her[url] = { shows, face: x.face_visible === true, what: oneLine(s(x.what), 120).replace(/[.;,:]+$/, "") };
  });
  (Array.isArray(o.outfits) ? o.outfits : []).forEach((x, i) => {
    if (!isObj(x)) return;
    const url = at(x.picture, i, p.body.length + p.her.length, p.outfits);
    const words = outfitWordsOf(s(x.clothes));
    if (url && words && !out.outfits[url]) out.outfits[url] = words;
  });
  const props = p.props ?? [];
  (Array.isArray(o.props) ? o.props : []).forEach((x, i) => {
    if (!isObj(x) || !out.props) return;
    const url = at(x.picture, i, p.body.length + p.her.length + p.outfits.length, props);
    const what = outfitWordsOf(s(x.what));
    const replaces = oneLine(s(x.replaces), 120).replace(/[.;,:]+$/, "");
    if (url && (what || replaces) && !out.props[url]) out.props[url] = { what, replaces };
  });
  // OF8: at most two per line, each one sentence-shaped; the tags are checked when the prompt is built (hwAddTo)
  const adds: HwAddition[] = [];
  for (const x of Array.isArray(o.additions) ? o.additions : []) {
    if (!isObj(x)) continue;
    const line = HW_ADD_LINES.find((l) => l === x.line);
    const text = oneLine(s(x.text), HW_ADD_MAX + 1);
    if (!line || !text || text.length > HW_ADD_MAX || HW_ADD_BAN.test(text)) continue;
    if (adds.filter((a) => a.line === line).length >= HW_ADD_PER_LINE) continue;
    adds.push({ line, text: sentence(text) });
  }
  if (adds.length) out.additions = adds;
  // OF11 (the owner 12-14 09:24Z: "make sure if i add the note it has the power to do so"): the OUTFIT rewrite the notes
  // ask for — kept as words only here; hwPrompt uses it only beside a note, with every outfit tag and no other picture's
  const rw = oneLine(s(o.outfit_line), HW_OUTFIT_LINE_MAX + 1).replace(/^OUTFIT\s*:\s*/i, "").replace(/[\s,;:\u2013\u2014-]+$/, "");
  if (rw && rw.length <= HW_OUTFIT_LINE_MAX && !HW_ADD_BAN.test(rw)) out.outfitLine = sentence(rw);
  return out;
}
/** OF8: the read's additions put into the prompt — each at the end of its line's own words (OUTFIT before "Her clothes
 *  come only from", MOVEMENT before the cuts sentence, SETTING before "The sound of @Video1."), never replacing one; one
 *  naming a tag the prompt lacks, or a line it lacks, is left out. Pure. */
export function hwAddTo(prompt: string, additions: readonly HwAddition[] | null | undefined): string {
  if (!additions?.length) return prompt;
  const tags = new Set(prompt.match(/@(?:Image|Video|Audio)\d+/g) ?? []);
  const lines = prompt.split("\n");
  for (const a of additions) {
    if (HW_ADD_BAN.test(a.text) || (a.text.match(/@(?:Image|Video|Audio)\d+/g) ?? []).some((t) => !tags.has(t))) continue;
    const i = lines.findIndex((l) => l.startsWith(a.line === "SETTING" ? "SETTING" : `${a.line}:`));
    if (i < 0) continue;
    const at = a.line === "OUTFIT" ? " Her clothes come only from" : a.line === "MOVEMENT" ? ` ${HW_CUTS}` : a.line === "SETTING" ? " The sound of @Video1." : "";
    const l = lines[i];
    const j = at ? l.lastIndexOf(at) : -1;
    lines[i] = j >= 0 ? `${l.slice(0, j)} ${a.text}${l.slice(j)}` : `${l} ${a.text}`;
  }
  return lines.join("\n");
}
/** OF8: what the reader is told beside its pictures — the scene and the prompt as built before its read, with the
 *  pictures it sees named by their @Image tags (its picture numbers are not the prompt's). Pure. */
export function hwReadAsk(p: HwSortLists, o: { images: readonly { url: string; token: string; key: HwImageKey }[]; scene?: string | null; draft: string }): string {
  const list = hwSortList(p);
  const named = list.map((u, i) => { const x = o.images.find((m) => m.url === u); return x ? `picture ${i + 1} is ${x.token}` : `picture ${i + 1} (the reel frame) is not in the prompt`; });
  const unseen = o.images.filter((m) => !list.includes(m.url)).map((m) => `${m.token} is her ${m.key === "face" ? "face" : m.key === "angle" ? "second angle" : m.key === "expressions" ? "expressions" : "picture"}, not sent to you`);
  const scene = oneLine(o.scene ?? "", HW_SCENE_MAX);
  return [hwSortAsk(p), ...(scene && scene !== HW_SCENE_TOKEN ? [`The scene of the reel: ${scene}`] : []), `The prompt the generator gets (in it, ${[...named, ...unseen].join(", ")}):\n${o.draft}`].join("\n\n");
}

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
/** OF1 (the owner 12-14 05:03Z: "the prompt should not focus on the depth map pose but on the body from the reference more";
 *  05:22Z his pick of the final Isa try, D = pictures + skeleton, /mnt/project-files/motion-picture-jobs-1214/final-isa/):
 *  what @Video1 is, per Control — with her body pictures (`b`, "" = none) the outline in @Video1 is never her body and her
 *  movement is always made with her own body. Pure. */
type HwVideo1 = { use: string; useSound: string; looks: (b: string) => string; face: string; movement: (b: string) => string };
const wins = (b: string): string => (b.includes(" and ") ? `${b} win` : `${b} wins`);
const notHer = (b: string): string => (b ? ` The outline of the body in @Video1 is NOT her body: her body always comes from ${b}, and where the two differ, ${wins(b)}.` : "");
const withHer = (b: string): string => (b ? `, always with HER body from ${b}` : "");
/** OF3 (the owner 12-14 06:35Z: "One continuous shot, no cuts this line can be wrong sometimes in the video there are cuts"):
 *  the cuts follow @Video1's own — none where it is one shot, the same cuts at the same moments where it has some */
export const HW_CUTS = "The same shots and cuts as @Video1: a cut only where @Video1 cuts, at the same moment, and never anywhere else.";
const DEPTH_LOOKS = " @Video1 is a grayscale depth map (near = white, far = black): it gives only positions, distances and movement, never her body shape, size or proportions, and its colours never appear in the video.";
const VIDEO1: Record<HwControl, HwVideo1> = {
  skeleton: {
    use: "Use @Video1 only for the movement and the camera; do not reference the person in the video.",
    useSound: "Use @Video1 only for the movement, the camera and the sound; do not reference the person in the video.",
    looks: (b) =>
      ` In @Video1 she is marked by a dark area with a coloured pose skeleton inside it (body and arms as coloured lines, hands as small coloured lines, her face as thin white lines for the eyes, brows, nose and lips): she is where that dark area is, and the size and outline of the dark area say nothing about her body${b ? `: her body always comes from ${b}` : ""}. The dark area and the skeleton lines never appear in the video.`,
    face: "Her expressions, gaze, blinks and mouth movements follow the white face lines in @Video1 at the same moments.",
    movement: (b) =>
      `MOVEMENT: follow the movement of the skeleton in @Video1 frame by frame from its first frame to its last: the same positions, head turns, hand gestures, steps and lip-sync with the speech at the same moments, the same camera framing, distance and handheld moves${withHer(b)}. ${HW_CUTS} The video ends when @Video1 ends.`,
  },
  depth: {
    use: "Use @Video1 only for the movement, the camera and the layout of the place; do not reference the person in the video.",
    useSound: "Use @Video1 only for the movement, the camera, the layout of the place and the sound; do not reference the person in the video.",
    looks: (b) => `${DEPTH_LOOKS}${notHer(b)}`,
    face: "Her expressions, gaze and mouth movements follow @Video1 at the same moments.",
    movement: (b) =>
      `MOVEMENT: follow the movement of @Video1 frame by frame from its first frame to its last: the same positions, head turns, hand gestures, steps and mouth movement at the same moments, the same camera framing, distance and handheld moves${withHer(b)}. ${HW_CUTS} The video ends when @Video1 ends.`,
  },
  depthFace: {
    use: "Use @Video1 only for the movement, the camera and the layout of the place; do not reference the person in the video.",
    useSound: "Use @Video1 only for the movement, the camera, the layout of the place and the sound; do not reference the person in the video.",
    looks: (b) =>
      `${DEPTH_LOOKS}${notHer(b)} On her face in @Video1, thin red lines mark her lips (black inside the red lines = her mouth is open) and thin green lines and dots mark her eyelids, brows and pupils: they give only the movement of her mouth, eyes and brows, never the shape of her face, and the red and green marks never appear in the video.`,
    face: "She is speaking: her lips follow the speech in the sound of @Video1, opening, closing and shaping the words exactly as the red lip lines in @Video1 do, at the same moments. Her blinks, gaze and brows follow the green lines in @Video1 at the same moments.",
    movement: (b) =>
      `MOVEMENT: follow the movement of @Video1 frame by frame from its first frame to its last: the same positions, head turns, hand gestures, steps and lip-sync with the speech at the same moments, the same camera framing, distance and handheld moves${withHer(b)}. ${HW_CUTS} The video ends when @Video1 ends.`,
  },
  // HFD7: the 3D previs (not tested end to end yet): the depth + face lines' shape, for a clay dummy with a jaw
  clay: {
    use: "Use @Video1 only for the movement, the camera and the layout of the place; do not reference the figure in the video.",
    useSound: "Use @Video1 only for the movement, the camera, the layout of the place and the sound; do not reference the figure in the video.",
    looks: (b) =>
      ` @Video1 is a grey 3D clay previsualization: a blank grey dummy with a featureless egg-shaped head stands where she is, in a grey clay model of the place. It gives only positions, distances, her pose, her movement and the opening of her mouth, never her face, her body shape, size or proportions, and the dummy, its egg head and the grey clay never appear in the video.${b ? ` The dummy's outline is NOT her body: her body always comes from ${b}.` : ""}`,
    face: "She is speaking: her lips follow the speech in the sound of @Video1, opening and closing exactly as the dummy's jaw in @Video1 does, at the same moments. Her blinks, gaze and brows are natural for what she says.",
    movement: (b) =>
      `MOVEMENT: follow the movement of the dummy in @Video1 frame by frame from its first frame to its last: the same positions, head turns, hand gestures, steps and lip-sync with the speech at the same moments, the same camera framing, distance and handheld moves${withHer(b)}. ${HW_CUTS} The video ends when @Video1 ends.`,
  },
  none: {
    use: "Use @Video1 only for the movement and the camera; do not reference the person in the video.",
    useSound: "Use @Video1 only for the movement, the camera and the sound; do not reference the person in the video.",
    looks: (b) => ` The woman in @Video1 is someone else: only her movement is used${b ? `; her body always comes from ${b}` : ""}.`,
    face: "Her expressions, gaze, blinks and mouth movements follow the woman in @Video1 at the same moments.",
    movement: (b) =>
      `MOVEMENT: follow the movement of the woman in @Video1 frame by frame from its first frame to its last: the same positions, head turns, hand gestures, steps and lip-sync at the same moments, the same camera framing, distance and handheld moves${withHer(b)}. ${HW_CUTS} The video ends when @Video1 ends.`,
  },
};

/** OF1: the SOUND line (the body-shape test's round 4, 12-13/14, /mnt/project-files/motion-body-test-1213/p4/: the body
 *  words alone made HappyWan say new words; with this line 5 of 6 kept the reel's sound) */
export const HW_SOUND_LINE =
  "SOUND: use only the original sound of @Video1, exactly as it is, from its first second to its last: the same voice, the same words at the same moments, the same music and noises. Do not invent any new sound: no new words, no new voice, no new music, no new sound effects. When she speaks, her lips move only to the words spoken in @Video1; when no one speaks in @Video1, she does not speak.";

/** OF1: what each picture is for — a place by its place (the bust / body places' grey words only for her grey swap
 *  pictures), an added picture by the reader (not read = one more picture of her face, as before OF1), an outfit only from
 *  the Outfits group; every picture of her (`her`) is never worn. Pure. */
type HwJobs = { face: string[]; bust: string[]; body: string[]; outfit: string[]; prop: { token: string; url: string }[]; other: { token: string; what: string }[]; her: string[]; extras: string[]; grey: string[]; plain: string[]; circle: string };
function hwJobsOf(imgs: readonly { key: HwImageKey; url: string; token: string }[], sorted: HwSorted | null | undefined, grey: HwGrey | null | undefined): HwJobs {
  const j: HwJobs = { face: [], bust: [], body: [], outfit: [], prop: [], other: [], her: [], extras: [], grey: [], plain: [], circle: "" };
  // a press from before OF1 says nothing: its bust and body places were her grey swap pictures
  const g = grey ?? { bust: true, body: true };
  for (const i of imgs) {
    if (i.key === "outfit") {
      j.outfit.push(i.token);
      continue;
    }
    // OF3: a prop is never her and never worn
    if (i.key === "prop") {
      j.prop.push({ token: i.token, url: i.url });
      continue;
    }
    j.her.push(i.token);
    if (i.key === "face" || i.key === "angle" || i.key === "expressions") j.face.push(i.token);
    else if (i.key === "bust") {
      j.bust.push(i.token);
      j.body.push(i.token);
      if (g.bust) j.grey.push(i.token);
      else j.plain.push(i.token);
    } else if (i.key === "body") {
      j.body.push(i.token);
      if (g.body) {
        j.grey.push(i.token);
        j.circle = i.token;
      } else j.plain.push(i.token);
    } else {
      const seen = sorted?.her[i.url];
      if (seen?.shows !== "other") j.extras.push(i.token);
      if (!seen || seen.shows === "face") j.face.push(i.token);
      else if (seen.shows === "bust") {
        j.bust.push(i.token);
        j.body.push(i.token);
        if (seen.face) j.face.push(i.token);
      } else if (seen.shows === "body") {
        j.body.push(i.token);
        if (seen.face) j.face.push(i.token);
      } else if (seen.shows === "back") j.body.push(i.token);
      else j.other.push({ token: i.token, what: seen.what });
    }
  }
  return j;
}
/** the bust push (BODY's "never smaller than her bust picture", OUTFIT's tight fit): a large or very large bust as Gemini
 *  graded it; not read (a press from before OF1, a failed read) = on, as round 4. Pure. */
const bigBust = (sorted: HwSorted | null | undefined): boolean => !sorted?.grades || sorted.grades.bust >= 4 || sorted.grades.bust === 0;
/** the outfits' words, each its Library description or else the reader's ("" = none) */
const outfitWordsIn = (outfits: readonly HwOutfit[], sorted: HwSorted | null | undefined): string =>
  outfits.map((o) => o.words || sorted?.outfits[o.url] || "").filter(Boolean).join("; ");
/** OF1: BODY — her body pictures 1 to 1, from every angle; the grades part by part (bust, then waist, hips and thighs and
 *  the hourglass), else the parts held to her pictures; @Video1 never gives her shape or size (the owner 12-14 05:03Z: "the
 *  prompt should not focus on the depth map pose but on the body from the reference more"), with round 4's bust push for a
 *  big bust; the grey words only for the grey pictures. The Isa try D's line (final-isa/D-isa-pictures-skeleton-prompt.txt)
 *  made general. No body pictures: her body from her pictures. Pure. */
function bodyLine(o: { body: readonly string[]; bust: readonly string[]; face: readonly string[]; grey: readonly string[]; plain?: readonly string[]; circle: string; grades: HwBody | null; push: boolean }): string {
  if (!o.body.length)
    return `BODY (most important): her body is exactly her body in ${and(o.face)}, in every frame, NOT the body of the woman in @Video1: her bust, waist, hips, thighs and butt have the same size and proportions as hers. The clothes never make her smaller or flatter. Her bust moves naturally with her movements.`;
  const b = and(o.body);
  const bust = and(o.bust.length ? o.bust : o.body);
  const g = o.grades && HW_BODY_PARTS.some((k) => o.grades![k] > 0) ? o.grades : null;
  const are = (k: keyof typeof HW_BODY_ARE) => (g && g[k] >= 1 && g[k] <= 5 ? HW_BODY_ARE[k][g[k] - 1] : "");
  const sizes = are("bust") ? ` Her breasts are ${are("bust")}${g!.bust >= 4 ? ", with cleavage" : ""}, exactly the size and shape in ${bust}.` : o.push ? ` Her breasts are exactly the size and shape in ${bust}.` : "";
  const [w, h, t] = [are("waist"), are("hips"), are("thighs")];
  const said = and([
    ...(w ? [`her waist is ${w}`] : []),
    ...(h && h === t ? [`her hips and thighs are ${h}`] : [...(h ? [`her hips are ${h}`] : []), ...(t ? [`her thighs are ${t}`] : [])]),
  ]);
  const glass = hwHourglassOf(g);
  const shape = said ? ` ${said[0].toUpperCase()}${said.slice(1)}${glass ? `, a ${glass} hourglass shape` : ""}, exactly as in ${b}.` : "";
  // the push for a big bust (OF1: not for a small or medium one — "over-tuned for things where they're not necessary")
  const video1 = o.push
    ? ` @Video1 gives only where her body is and how it moves, never its shape or size: wherever @Video1 shows a smaller chest, a wider waist or narrower hips, hers are still the bust, waist and hips from ${b}.`
    : ` @Video1 gives only where her body is and how it moves, never its shape or size: hers are always the bust, waist and hips from ${b}.`;
  const greyWords = o.grey.length ? ` The grey clothes in ${and(o.grey)} are never worn and never appear${o.circle ? `; the white circle in ${o.circle} only hides a face` : ""}.` : "";
  // OF9: her References pictures in the bust / body places (06 · 08, in white underwear): their clothes only show her shape
  const plainWords = o.plain?.length ? ` The clothes in ${and(o.plain)} only show her shape: they are never worn and never appear.` : "";
  return `BODY (most important): her body is exactly the body in ${b}, 1 to 1, in every frame and from every angle, NOT the body of the woman in @Video1${g ? "." : `: her bust, waist, hips, thighs and butt have the same size and proportions as in ${b}.`}${sizes}${shape}${video1} The clothes never make her smaller or flatter.${greyWords}${plainWords} ${o.push ? "Her breasts have real weight and move naturally with her movements." : "Her bust moves naturally with her movements."}`;
}
/** the first sentence of the reader's fit words (the Isa try D kept OUTFIT short: "a short outfit line worked better") */
const firstSentence = (x: string): string => (x.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? x).trim();
/** OF1: OUTFIT — only the Outfits group's pictures (several = worn together), how she wears it on her bust (the reader's
 *  first sentence, else round 4's tight fit for a big bust); the clothes in her own pictures never worn (the owner: "it
 *  should never take outfits from her references"). Pure. */
/** OF11: the read's OUTFIT rewrite as the prompt may use it — only beside a note, naming every outfit picture and no other
 *  (@Video1 may be named); else "" (the line as built). Pure. */
function outfitRewriteOf(text: string | null | undefined, outfit: readonly string[], notes: string): string {
  const t = (text ?? "").trim();
  if (!notes || !t || HW_ADD_BAN.test(t)) return "";
  const tags: string[] = t.match(/@(?:Image|Video|Audio)\d+/g) ?? [];
  if (tags.some((x) => x !== "@Video1" && !outfit.includes(x))) return "";
  return outfit.every((x) => tags.includes(x)) ? t : "";
}
function outfitLine(o: { outfit: readonly string[]; words: string; wear: string; push: boolean; bustWord: string; body: readonly string[]; bust: readonly string[]; her: readonly string[]; rewrite?: string }): string {
  const never = o.her.length ? ` The clothes in ${and(o.her)} are never worn and never appear.` : "";
  // OF11: the notes' rewrite of what she wears, then the line's fixed end (the bust push, where her clothes come from)
  if (o.rewrite) {
    const bustTags = o.bust.length ? o.bust : o.body;
    const push = o.push && bustTags.length ? ` The full size and shape of her breasts from ${and(bustTags)} stays clearly visible in the outfit from every angle.` : "";
    const from = !o.outfit.length ? never : o.her.length ? ` Her clothes come only from ${and(o.outfit)}: the clothes in ${and(o.her)} are never worn and never appear.` : "";
    return `OUTFIT: ${o.rewrite}${push}${from} Nothing of the clothes of the woman in @Video1 remains. She has no tattoos.`;
  }
  if (!o.outfit.length) return `OUTFIT: she wears one outfit in every frame, fitted to HER body, complete from every angle.${never} Nothing of the clothes of the woman in @Video1 remains. She has no tattoos.`;
  const bust = o.bust.length ? o.bust : o.body;
  const what = o.outfit.length > 1 ? `exactly the clothes in ${and(o.outfit)} together, as one outfit,` : `exactly the outfit in ${o.outfit[0]}`;
  const fit = firstSentence(o.wear);
  const tight = fit
    ? ` ${fit}${o.push && bust.length ? ` The full size and shape of her breasts from ${and(bust)} stays clearly visible in the outfit from every angle.` : ""}`
    : o.push && bust.length ? ` The outfit fits tight to her ${o.bustWord ? `${o.bustWord} ` : ""}bust, so the full size and shape of her breasts from ${and(bust)} is clearly visible in it from every angle.` : "";
  const only = o.her.length ? ` Her clothes come only from ${and(o.outfit)}: the clothes in ${and(o.her)} are never worn and never appear.` : "";
  return `OUTFIT: she wears ${what} in every frame${o.words ? `: ${o.words}` : ""}.${tight}${only} Nothing of the clothes of the woman in @Video1 remains. She has no tattoos.`;
}
/** OUTFIT's size word for her bust ("" = not graded large) */
const bustWordOf = (sorted: HwSorted | null | undefined): string => (sorted?.grades?.bust === 5 ? "very large" : sorted?.grades?.bust === 4 ? "large" : "");
/** HER LOOK: her description, then the reader's figure sentence ("" = neither) */
const lookOf = (description: string, sorted: HwSorted | null | undefined): string => [description, sorted?.body ?? ""].filter(Boolean).join(" ");
/** OF3: PROPS — each prop takes the place of what the reader said it replaces in the reel frame (not read, a press from before
 *  the read or a failed one: the object like it in @Video1; read with nothing to replace: it is in the scene with her), its
 *  look exactly as pictured, and the look of what it replaces never stays (the skeleton's room still shows it; SETTING may
 *  describe it). Its words: its Library name, else the reader's. Pure. */
function propsLine(props: readonly HwJobs["prop"][number][], all: readonly HwProp[], sorted: HwSorted | null | undefined): string {
  const one = (p: HwJobs["prop"][number]): { said: string; swap: boolean } => {
    const seen = sorted ? (sorted.props?.[p.url] ?? { what: "", replaces: "" }) : null;
    const what = all.find((x) => x.url === p.url)?.words || seen?.what || "";
    const named = what ? `${p.token} (${what})` : p.token;
    const look = `with its shape, colours and details exactly as in ${p.token}`;
    if (!seen) return { said: `${named} takes the place of the object like it in @Video1: the same place, size and movement, ${look}`, swap: true };
    if (seen.replaces) return { said: `${named} replaces ${seen.replaces} in @Video1: the same place, size and movement, ${look}`, swap: true };
    return { said: `${named} is in the scene with her, ${look}`, swap: false };
  };
  const said = props.map(one);
  const swaps = said.filter((x) => x.swap).length;
  const gone = swaps ? ` Nothing of the look of ${swaps > 1 ? "the objects they replace" : "the object it replaces"}, in @Video1 or in SETTING, remains.` : "";
  return `PROPS: ${said.map((x) => x.said).join("; ")}.${gone} ${props.length > 1 ? "The props never change" : "It never changes"} her face, her body or her outfit.`;
}
/** the SETTING line: the scene description when there is one (HFD1: the grey drivers carry no colour or light; OF7: the
 *  Skeleton's driver shows the room itself, so the words go with it), else the plain line. Pure. */
function settingLine(control: HwControl | undefined, scene: string): string {
  if (!scene) return "SETTING: the place, light and sound of @Video1 around her.";
  return control === "skeleton"
    ? `SETTING (the place around her, as @Video1 shows it): ${scene} The sound of @Video1.`
    : `SETTING (the place, its colours and its light; @Video1 carries none of them): ${scene} The sound of @Video1.`;
}
/** OF3 (his 06:36Z note "she is wearing a jacket but underneath the jacket she is wearing black lingerie" against the
 *  OUTFIT line's top): the user's notes win over the lines above where the two differ */
export const HW_NOTES_HEAD = "NOTES (where they differ from anything above, the notes win):";
/** OF3: the bar's Notes as the prompt says them — one line, its tags (@img3, "image 3") written HappyWan's way (@Image3);
 *  "" = none. Pure. */
export function hwNotesOf(notes: string | null | undefined): string {
  const one = oneLine(notes ?? "", HW_NOTES_MAX);
  if (!one) return "";
  const kind = (k: string) => (k.toLowerCase() === "vid" ? "Video" : k.toLowerCase() === "aud" ? "Audio" : "Image");
  return sentence(normalizeTags(one).replace(TAG_RE, (_m, k: string, n: string) => `@${kind(k)}${Number(n)}`));
}
/** OF1: what the reader said is neither her face nor her body (a prop, a place …): only an extra reference. Pure. */
const otherLine = (other: HwJobs["other"]): string =>
  `OTHER: ${other.map((x) => (x.what ? `${x.token} shows ${x.what}` : x.token)).join("; ")}: ${other.length > 1 ? "these are only extra references and never change" : "it is only an extra reference and never changes"} her face, her body or her outfit.`;

/** HappyWan's prompt for the pictures sent (her places, the added ones, the outfits), what the reader read of them (OF1;
 *  none = an added picture is her face, an outfit has its Library words only, no body words), her description (her page's
 *  "Her description"; "" = none), what drives her (HW2) and the scene description (HFD1, the depth maps only; "" = none).
 *  Round 3's lines (round3-*-elena-prompt.txt) with OF1's SOUND, BODY and OUTFIT. Pure. */
export function hwPrompt(o: { refs: HwRefs; extras?: readonly string[]; outfits?: readonly HwOutfit[]; props?: readonly HwProp[]; videos?: readonly HwVideo[]; sorted?: HwSorted | null; grey?: HwGrey | null; description?: string | null; control?: HwControl; scene?: string | null; notes?: string | null }): string {
  if (o.videos?.length) return hwVideoPrompt({ ...o, videos: o.videos });
  const v = VIDEO1[o.control ?? HW_CONTROL_DEFAULT];
  const outfits = o.outfits ?? [];
  const props = o.props ?? [];
  const j = hwJobsOf(hwImagesOf(o.refs, o.extras, outfits, props), o.sorted, o.grey);
  const notes = hwNotesOf(o.notes);
  const rewrite = outfitRewriteOf(o.sorted?.outfitLine, j.outfit, notes);
  // HFD2: her face from what is there — her face places and the added pictures; else her bust (the body's face is hidden)
  const face = j.face.length ? j.face : j.bust.length ? j.bust : j.extras.length ? j.extras : j.her;
  const description = sentence(oneLine(o.description ?? "", HW_DESCRIPTION_MAX));
  // HFD2: the bar's prompt shows where the scene description will go ({scene}, never made a sentence)
  const scene = o.scene?.trim() === HW_SCENE_TOKEN ? HW_SCENE_TOKEN : sentence(oneLine(o.scene ?? "", HW_SCENE_MAX));
  const others = j.other.map((x) => x.token);
  const uses = [
    `${and(face)} for her face and identity`,
    ...(j.body.length ? [`${and(j.body)} for her body shape`] : []),
    ...(j.outfit.length ? [`${and(j.outfit)} for her ${rewrite && j.outfit.length > 1 ? "outfits" : "outfit"}`] : []),
    ...(j.prop.length ? [`${and(j.prop.map((x) => x.token))} for ${j.prop.length > 1 ? "objects" : "an object"} in the scene`] : []),
    ...(others.length ? [`${and(others)} only as ${others.length > 1 ? "extra references" : "an extra reference"}`] : []),
  ];
  return hwAddTo([
    `Create a new video. Use ${clauses(uses)}. ${v.use}${v.looks(and(j.body))}`,
    HW_SOUND_LINE,
    `FACE: she is the exact same person as in ${and(face)} in every frame, from every angle, in every expression. ${v.face} In every frame her hair is exactly as in ${face[0] ?? ""}: the same colour, length and style.`,
    // HW1: her description, between her face and her body — the pictures stay the reference, the words fill in; OF1: then
    // the reader's figure sentence (the Isa try D said her figure here and again in BODY)
    ...(lookOf(description, o.sorted) ? [`HER LOOK: ${lookOf(description, o.sorted)}`] : []),
    bodyLine({ body: j.body, bust: j.bust, face, grey: j.grey, plain: j.plain, circle: j.circle, grades: o.sorted?.grades ?? null, push: bigBust(o.sorted) }),
    outfitLine({ outfit: j.outfit, words: outfitWordsIn(outfits, o.sorted), wear: o.sorted?.wear ?? "", push: bigBust(o.sorted), bustWord: bustWordOf(o.sorted), body: j.body, bust: j.bust, her: j.her, rewrite }),
    ...(j.prop.length ? [propsLine(j.prop, props, o.sorted)] : []),
    ...(j.other.length ? [otherLine(j.other)] : []),
    v.movement(and(j.body)),
    // HFD1: the depth map carries no colour — the scene description, when there is one, says the place
    settingLine(o.control, scene),
    // OF3: the bar's Notes, as written
    ...(notes ? [`${HW_NOTES_HEAD} ${notes}`] : []),
    "No captions, text, logos or writing anywhere. She is an adult woman in her early twenties. A real phone video.",
  ].join("\n"), rewrite ? o.sorted?.additions?.filter((a) => a.line !== "OUTFIT") : o.sorted?.additions);
}
/** HFD4: the prompt with her videos (@Video2 …) — the 12-13 test's (Isa and Katzu, video-refs/N-who-prompt-sound.txt) in the
 *  engine's words: @Video1 alone gives the movement, the camera, the place and the sound (the SOUND line); her videos only
 *  show who she is and her body, are silent, and their turning, studio and light never appear; their clothes are never worn
 *  (OF1: nor those of her pictures). Her pictures, when there are any too, keep their @Image tokens beside them. Pure. */
function hwVideoPrompt(o: { refs: HwRefs; extras?: readonly string[]; outfits?: readonly HwOutfit[]; props?: readonly HwProp[]; videos: readonly HwVideo[]; sorted?: HwSorted | null; grey?: HwGrey | null; description?: string | null; control?: HwControl; scene?: string | null; notes?: string | null }): string {
  const v = VIDEO1[o.control ?? HW_CONTROL_DEFAULT];
  const outfits = o.outfits ?? [];
  const props = o.props ?? [];
  const j = hwJobsOf(hwImagesOf(o.refs, o.extras, outfits, props), o.sorted, o.grey);
  const notes = hwNotesOf(o.notes);
  const rewrite = outfitRewriteOf(o.sorted?.outfitLine, j.outfit, notes);
  const vids = hwVideosOf(o.videos);
  const vtok = (roles: readonly HwVideoRole[]) => vids.filter((x) => roles.includes(x.role)).map((x) => x.token);
  const all = vids.map((x) => x.token);
  const many = all.length > 1;
  // her face: her face / her videos and her face pictures; else her bust, else her body video (its face shows)
  const faceOwn = [...vtok(["face", "her"]), ...j.face];
  const face = faceOwn.length ? faceOwn : j.bust.length ? j.bust : vtok(["body"]).length ? vtok(["body"]) : j.her;
  const body = [...vtok(["body"]), ...j.body];
  const description = sentence(oneLine(o.description ?? "", HW_DESCRIPTION_MAX));
  const scene = o.scene?.trim() === HW_SCENE_TOKEN ? HW_SCENE_TOKEN : sentence(oneLine(o.scene ?? "", HW_SCENE_MAX));
  const others = j.other.map((x) => x.token);
  const uses = [
    `${and(face)} for her face and identity`,
    ...(body.length ? [`${and(body)} for her body shape`] : []),
    ...(j.outfit.length ? [`${and(j.outfit)} for her ${rewrite && j.outfit.length > 1 ? "outfits" : "outfit"}`] : []),
    ...(j.prop.length ? [`${and(j.prop.map((x) => x.token))} for ${j.prop.length > 1 ? "objects" : "an object"} in the scene`] : []),
    ...(others.length ? [`${and(others)} only as ${others.length > 1 ? "extra references" : "an extra reference"}`] : []),
  ];
  return hwAddTo([
    `Create a new video. Use ${clauses(uses)}. ${and(all)} ${many ? "show" : "shows"} her turning around in a studio: use ${many ? "them" : "it"} only to see who she is and her body from every angle; ${many ? "their" : "its"} turning, turntable, studio and light never appear in the video. ${v.useSound}${v.looks(and(body))}`,
    `SOUND: the sound is exactly the sound of @Video1, unchanged: the same speech and music at the same moments. ${and(all)} ${many ? "are" : "is"} silent and ${many ? "give" : "gives"} no sound.`,
    `FACE: she is the exact same person as in ${and(face)} in every frame, from every angle, in every expression. ${v.face} In every frame her hair is exactly as in ${face[0] ?? ""}: the same colour, length and style.`,
    ...(lookOf(description, o.sorted) ? [`HER LOOK: ${lookOf(description, o.sorted)}`] : []),
    bodyLine({ body, bust: j.bust, face, grey: j.grey, plain: j.plain, circle: j.circle, grades: o.sorted?.grades ?? null, push: bigBust(o.sorted) }),
    outfitLine({ outfit: j.outfit, words: outfitWordsIn(outfits, o.sorted), wear: o.sorted?.wear ?? "", push: bigBust(o.sorted), bustWord: bustWordOf(o.sorted), body, bust: j.bust, her: [...all, ...j.her], rewrite }),
    ...(j.prop.length ? [propsLine(j.prop, props, o.sorted)] : []),
    ...(j.other.length ? [otherLine(j.other)] : []),
    v.movement(and(body)),
    settingLine(o.control, scene),
    ...(notes ? [`${HW_NOTES_HEAD} ${notes}`] : []),
    "No captions, text, logos or writing anywhere. She is an adult woman in her early twenties. A real phone video.",
  ].join("\n"), rewrite ? o.sorted?.additions?.filter((a) => a.line !== "OUTFIT") : o.sorted?.additions);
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
/** a press's price: HappyWan bills the driver's seconds as well as the video's (both = the clip), the driver at `inRate`
 *  of the output rate (MP1: 1 for HappyWan, 0.6 for HappyWan Prime — hwInRateOf; `outUsd` = the catalog's / the quote's
 *  price of the output alone), + what drives her. HFD4: her reference videos' seconds (`videoSeconds`, as long as they
 *  are) at that same input rate. Pure. */
export const hwUsdOf = (seconds: number, outUsd: number, control: HwControl = HW_CONTROL_DEFAULT, videoSeconds = 0, inRate = 1): number =>
  Math.round((outUsd + outUsd * inRate + (seconds > 0 ? (outUsd / seconds) * videoSeconds * inRate : 0) + controlUsdOf(seconds, control)) * 10000) / 10000;
/** HP1 (2026-12-18, the owner: "something is wrong with the prices"): what one second of the reel it watches really
 *  costs, read off two of Atlas's own quotes — the video alone (`outUsd`) and the same body with the reel as its
 *  reference video (`withReelUsd`): their difference over the reel's seconds (Atlas measures at most 45). Atlas bills it
 *  at the output rate (HappyWan), at 60 % (Prime) and, on an ESR tier, at the source clip's rate (Prime 720p-ESR = 60 %
 *  of 480p's — `inRate` × the 720p-ESR rate showed $0.23 too much on 15 s): no table here, the quote says. null = no
 *  quote with the reel (not read yet, or Atlas could not read the file): the caller keeps `inRate`. Pure. */
export function hwWatchUsdPerS(outUsd: number | null, withReelUsd: number | null, reelSeconds: number | null | undefined): number | null {
  if (outUsd === null || withReelUsd === null || !(withReelUsd > outUsd)) return null;
  if (typeof reelSeconds !== "number" || !Number.isFinite(reelSeconds) || reelSeconds <= 0) return null;
  return (withReelUsd - outUsd) / Math.min(reelSeconds, HW_VIDEO_TOTAL_S);
}
/** PB1: Gemini 3.8 Flash's two reads on the account's OpenRouter key, what they really cost (workflow_steps.usd of the
 *  done runs, 12-06..16: the scene description ≈ $0.0027 over 13, the read of her pictures ≈ $0.0095 over 11) */
export const HW_SCENE_USD = 0.003;
export const HW_SORT_USD = 0.01;
/** PB1: a press step by step (Generate's hover; its price = their total): what drives her (SAM 3 · the depth map on the
 *  app's WaveSpeed key · the 3D previs · nothing), the scene description and the read of her pictures when the press
 *  makes them, then HappyWan — the video, the reel it watches (at `inRate`), her videos (at `inRate`). `outUsd` = the
 *  quote for the video alone (null: not read yet); `videoSeconds` null = her videos' length not read yet. HP1:
 *  `watchUsdPerS` = a second watched as Atlas quotes it (hwWatchUsdPerS) — the reel and her videos at that; absent,
 *  `inRate` × the output's rate. Pure. */
export function hwPriceLines(o: {
  seconds: number; outUsd: number | null; control: HwControl; model: string; resolution: string;
  inRate?: number; watchUsdPerS?: number | null; videos?: number; videoSeconds?: number | null; scene?: boolean; sort?: boolean;
}): PriceLine[] {
  const s = o.seconds;
  const name = hwModelName(o.model);
  const outRate = o.outUsd !== null && s > 0 ? o.outUsd / s : null;
  const quoted = typeof o.watchUsdPerS === "number" && o.watchUsdPerS > 0 ? o.watchUsdPerS : null;
  /** a second watched: Atlas's quote, else the model's share of a second made */
  const rate = outRate === null ? null : (quoted ?? outRate * (o.inRate ?? 1));
  const share = rate !== null && outRate ? rate / outRate : (o.inRate ?? 1);
  const at = share < 0.995 ? ` at ${Math.round(share * 100)} %` : "";
  const r4 = (n: number) => Math.round(n * 10000) / 10000;
  const lines: PriceLine[] = [];
  const label = HW_CONTROLS.find((c) => c.key === o.control)?.label ?? "";
  if (o.control === "skeleton") lines.push({ name: label, model: `SAM 3 video · ${s} s`, usd: samUsdOf(s), payer: "atlas" });
  else if (hwIsDepth(o.control)) lines.push({ name: label, model: `Depth Anything V3 · ${s} s`, usd: depthUsdOf(s), payer: "app" });
  else if (o.control === "clay") lines.push({ name: label, model: `Wan 3.0 · 480p · ${hwClaySecondsOf(s)} s + the ${s} s it watches`, usd: clayUsdOf(s), payer: "atlas" });
  if (o.scene) lines.push({ name: "Scene description", model: "Gemini 3.8 Flash", usd: HW_SCENE_USD, approx: true, payer: "openrouter" });
  if (o.sort) lines.push({ name: "Reads her pictures", model: "Gemini 3.8 Flash", usd: HW_SORT_USD, approx: true, payer: "openrouter" });
  lines.push({ name: "Video", model: `${name} · ${o.resolution} · ${s} s`, usd: o.outUsd, payer: "atlas" });
  lines.push({ name: "The reel it watches", model: `${name} · ${s} s${at}`, usd: rate === null ? null : r4(rate * s), payer: "atlas" });
  const n = o.videos ?? 0;
  if (n > 0) {
    const vs = o.videoSeconds;
    lines.push({
      name: n === 1 ? "Her video" : "Her videos", ...(n > 1 ? { times: n } : {}),
      model: `${name}${typeof vs === "number" ? ` · ${Math.round(vs)} s` : ""}${at}`,
      usd: rate === null || typeof vs !== "number" ? null : r4(rate * vs),
      payer: "atlas",
    });
  }
  return lines;
}
/** HappyWan Reference-to-video at 480p on Atlas, a second of video (the catalog, 12-12: $0.045, -10 %) — the Engine
 *  menu's chip; a press reads the real quote on the account's key */
export const HW_480_USD_PER_S = HW_MODELS[0].usd480;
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
  /** OF1: the Outfits group's pictures with their Library words (a press from before OF1: its one outfit) */
  outfits: HwOutfit[];
  /** OF3: the Props group's pictures with their Library words */
  props: HwProp[];
  /** OF3: the bar's Notes ("" = none) */
  notes: string;
  /** OF1: which of the bust / body places hold her grey swap pictures (null: a press from before OF1 — both did) */
  grey: HwGrey | null;
  /** OF1: Gemini reads her pictures (the press asks; only when there is something to read) */
  sort: boolean;
  samPrompt: string;
  resolution: string;
  /** MP1: the HappyWan the press calls (hwModelOf: the standard edition unless Prime was picked) */
  model: string;
  /** HW2: what drives her movement */
  control: HwControl;
  /** HFD1: the scene description asked (only with a depth map; with the bar's prompt, only where it says {scene}) */
  scene: boolean;
  /** HFD2: more pictures of her, after her five places (our storage only) */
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
  // OF1: the outfits, each with its Library words; a press from before OF1 sent one (outfit + outfitWords)
  const outfits: HwOutfit[] = [];
  const one = s(raw.outfit);
  for (const v of [...(one ? [{ url: one, words: s(raw.outfitWords) }] : []), ...(Array.isArray(raw.outfits) ? raw.outfits : [])]) {
    const url = s(isObj(v) ? v.url : v);
    if (!url) continue;
    if (!isOwnUrl(url)) return { error: "Her outfit pictures must be your own files." };
    if (outfits.some((o) => o.url === url) || extras.includes(url)) continue;
    outfits.push({ url, words: outfitWordsOf(isObj(v) ? s(v.words) : "") });
  }
  if (outfits.length > HW_OUTFITS_MAX) return { error: `At most ${HW_OUTFITS_MAX} outfit pictures.` };
  // OF3: the props, each with its Library words (a picture already sent as hers or as an outfit is not sent twice)
  const props: HwProp[] = [];
  for (const v of Array.isArray(raw.props) ? raw.props : []) {
    const url = s(isObj(v) ? v.url : v);
    if (!url) continue;
    if (!isOwnUrl(url)) return { error: "The prop pictures must be your own files." };
    if (props.some((o) => o.url === url) || outfits.some((o) => o.url === url) || extras.includes(url)) continue;
    props.push({ url, words: outfitWordsOf(isObj(v) ? s(v.words) : "") });
  }
  if (props.length > HW_PROPS_MAX) return { error: `At most ${HW_PROPS_MAX} prop pictures.` };
  const grey: HwGrey | null = Array.isArray(raw.grey) ? { bust: raw.grey.includes("bust"), body: raw.grey.includes("body") } : null;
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
    outfits,
    props,
    notes: oneLine(s(raw.notes), HW_NOTES_MAX),
    grey,
    sort: raw.sort === true && hwNeedsSort(refs, extras, outfits, props),
    samPrompt: s(raw.samPrompt).slice(0, 200) || "woman",
    resolution: s(raw.resolution) || HW_STARTS.resolution,
    model: hwModelOf(s(raw.model)),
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
  description: "A reel and her pictures → her, moving like the reel. What drives her: the skeleton (the reel's first 10 s, SAM 3's mask of her, her pose skeleton over the room), a depth map (alone or with her face marks), a grey 3D clay previs (Wan 3.0 480p), or the reel itself. Gemini 3.8 Flash reads her pictures and one reel frame (her body graded, the added pictures sorted, how the outfits fit her). Then one HappyWan (or HappyWan Prime) Reference-to-video call with her pictures and the outfits (or her 360° videos), the driver as @Video1, and Alibaba's motion-only wording with her description and her body.",
  inputs: [
    { key: "reel", type: "video", widget: "clip", label: "The reel", required: true, note: "its first 10 s with the skeleton (SAM 3 tracks 300 frames), 15 s otherwise" },
    { key: "control", type: "text", widget: "text", label: "What drives her", required: false, maxLength: 20, note: "depthFace (default) · skeleton · depth · clay · none" },
    { key: "characterId", type: "character", widget: "character", label: "Character", required: false },
    pic("face", false),
    pic("angle", false),
    pic("expressions", false),
    pic("bust", false),
    pic("body", false),
    { key: "extras", type: "json", widget: "json", label: "More pictures of her", required: false, note: `after her places, at most ${HW_EXTRAS_MAX}; a press needs one picture of her in all` },
    { key: "outfits", type: "json", widget: "json", label: "Outfits", required: false, note: `the Outfits group ({ url, words }), worn together, at most ${HW_OUTFITS_MAX}; her clothes come only from these` },
    { key: "props", type: "json", widget: "json", label: "Props", required: false, note: `the Props group ({ url, words }), at most ${HW_PROPS_MAX}; each replaces what the read finds in the reel` },
    { key: "grey", type: "json", widget: "json", label: "Her grey pictures", required: false, note: "which of bust · body hold her grey swap pictures (their grey clothes and white circle are named in the prompt)" },
    { key: "sort", type: "boolean", widget: "checkbox", label: "Read her pictures", required: false, note: "Gemini 3.8 Flash grades her body, sorts the added pictures, says how the outfits fit her (OpenRouter)" },
    { key: "outfit", type: "image", widget: "upload", label: "Outfit (before OF1)", required: false },
    { key: "videos", type: "json", widget: "json", label: "Her videos", required: false, note: `her 360° videos ({ url, role: face · body · her }) after the reel (@Video2 …), at most ${HW_VIDEOS_MAX}; their seconds billed` },
    { key: "outfitWords", type: "text", widget: "text", label: "The outfit, in words (before OF1)", required: false, maxLength: HW_OUTFIT_WORDS_MAX, note: "its Library description" },
    { key: "description", type: "text", widget: "textarea", label: "Her description", required: false, maxLength: HW_DESCRIPTION_MAX, note: "her page's description, as it was at the press" },
    { key: "notes", type: "text", widget: "textarea", label: "Notes", required: false, maxLength: HW_NOTES_MAX, note: "the bar's Notes: the prompt's NOTES line, as written (@img tags as @Image)" },
    { key: "prompt", type: "text", widget: "textarea", label: "The prompt", required: false, maxLength: HW_PROMPT_MAX, note: "the bar's own (none = the engine's, written from what is sent); {scene} = where the scene description goes" },
    { key: "scene", type: "boolean", widget: "checkbox", label: "Describe the scene", required: false, note: "the depth maps and the 3D previs: Gemini 3.8 Flash writes the place, its colours and light (OpenRouter)" },
    { key: "samPrompt", type: "text", widget: "text", label: "What SAM 3 tracks", required: false, maxLength: 200, note: "none = woman" },
    { key: "resolution", type: "text", widget: "text", label: "Resolution", required: false, maxLength: 40, note: "HappyWan's (480p by default)" },
    { key: "model", type: "select", widget: "select", label: "Model", required: false, default: HW_MODEL, options: HW_MODELS.map((m) => m.id), note: `${HW_MODELS.map((m, i) => (i ? m.name : `${m.name} (default)`)).join(" · ")}: the HappyWan the press calls` },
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
    // OF1 (the owner 12-14 04:29Z): one frame from the middle of the clip, for Gemini's read only (what is in view)
    { key: HW_STEP.frame, kind: "media", title: "One frame of the clip (for the read)", with: { op: "frame", video: `$steps.${HW_STEP.clip}.outputs.url`, at: 0 }, when: "$inputs.sort", retry: RETRY, onError: "skip" },
    {
      // OF1: Gemini reads her pictures (her body graded, the added pictures sorted, outfits without words worded); a
      // failure skips it — the prompt then has no body words, an added picture is her face, an outfit has its Library words
      key: HW_STEP.sort, kind: "llm", title: "Her pictures read · Gemini 3.8 Flash",
      with: { model: HW_SORT_MODEL, system: HW_SORT_SYSTEM, user: "Pictures 1 and 2 show her body. Answer with the JSON.", response_format: HW_SORT_FORMAT, temperature: 0, max_tokens: 4000 },
      when: "$inputs.sort", retry: RETRY, timeoutS: 300, onError: "skip",
    },
    {
      key: HW_STEP.prompt, kind: "script", title: "The prompt",
      with: {
        code: "// runs in src/lib/recipes/happywan.ts (lib/happywan/model.ts hwPrompt)",
        ports: {
          inputs: ["refs", "extras", "outfits", "props", "videos", "sorted", "grey", "description", "control", "scene", "notes", "prompt"].map((k) => ({ key: k, type: "any", optional: true })),
          outputs: ["prompt", "images"].map((k) => ({ key: k, type: "any" })),
        },
      },
    },
    {
      key: HW_STEP.video, kind: "model", title: "HappyWan Reference-to-video",
      // the estimate: the model (MP1: HappyWan or HappyWan Prime) and the resolution asked, at the longest clip — billed
      // twice (the driver's seconds and the video's)
      with: { model: "$inputs.model", resolution: "$inputs.resolution", budget: { duration: HW_REEL_MAX_S * 2 } },
      retry: RETRY, timeoutS: 5400,
    },
  ],
  outputs: [{ key: "video", from: `$steps.${HW_STEP.video}.outputs.video` }],
};
