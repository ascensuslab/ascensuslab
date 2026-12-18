// The owner's two Character swap templates (CSW6, 2026-12-01), word for word: docs/character-swap/B-body-match.md
// ("Body match", approved, the default) and docs/character-swap/A-pose-match.md ("Pose match"). They replace the
// slice-1 words (the reel's neonDescribe + swapPrompt). npm run character-swap:golden checks every text below against
// the .md sections byte for byte, and every assembled header against each character's HEADER there.
//   Pose (A): Depth Anything V2 → Neon sees the picture alone (SYSTEM_POSE + USER_MESSAGE) → Seedream 5.5 Edit with
//             [depth map, face, bust, body] and poseHeader + Neon's text + poseFooter.
//   Body (B): SAM 3 finds the woman, her area is filled from the room around it (roomDepth.ts) → Neon sees the picture,
//             her bust and her body (SYSTEM_POSE + "\n\n" + BODY_BLOCK + USER_MESSAGE) → Seedream 5.5 Edit with
//             [room-only depth map, face, bust, body] and bodyHeader + "The photo: " + Neon's text + bodyFooter.
// The words that change per character are her look (look.ts); everything else is the templates'. Neon: max_tokens
// 12000 as bt.py; the pictures at their own size (the llm node's edge 4096 — bt.py sent the original bytes, the node
// sends a JPEG of the same size); no reasoning flag (bt.py set none); temperature 1 written out, since bt.py set none (the
// provider's default for Gemini) and the app's transport sends 0.7 when none is given.
// Pure: the recipe, the Studio and the golden read it. Never reword it here: change the .md first, through a review.
import { SWAP_NEON } from "./definition";
import type { CharacterLook } from "./look";

/** PC1 (2026-12-14, the owner: Character swap "like motion control" with "more options like skeleton, previs"): the
 *  picture engine (Pose control) has four Controls — what Seedream's image 1 is: pose = the depth map (template A),
 *  body = the room-only depth map (template B; PC7: "Blurred depth map", with Pose control's opening), skeleton = her
 *  skeleton over the room, previs = a grey clay render of the picture. Skeleton and Previs read the picture as Pose does (A's Neon, the picture alone) and have their own
 *  opening (skeletonHeader / previsHeader below). The video swap keeps Body · Pose only (VIDEO_MATCHES). */
export const MATCHES = ["body", "pose", "skeleton", "previs"] as const;
export type SwapMatch = (typeof MATCHES)[number];
/** the video swap's two (it has no skeleton or previs step) */
export const VIDEO_MATCHES = ["body", "pose"] as const satisfies readonly SwapMatch[];
export type VideoMatch = (typeof VIDEO_MATCHES)[number];
/** MD1 (2026-12-02, the owner: "can we default to pose also please and not body"): Pose, in the picture swap and the video swap */
export const MATCH_DEFAULT = "pose" satisfies VideoMatch;
/** the bar's words: the segment, the try's line, the hint under the row */
export const MATCH_WORDS: Readonly<Record<SwapMatch, { seg: string; name: string; hint: string }>> = {
  body: { seg: "Body", name: "Body match", hint: "Her own body, in the room only" },
  pose: { seg: "Pose", name: "Pose match", hint: "The picture's silhouette, exactly" },
  skeleton: { seg: "Skeleton", name: "Skeleton", hint: "Her pose as a skeleton, the room as it is" },
  previs: { seg: "Previs", name: "Previs", hint: "The picture as grey clay, no face" },
};
/** a match given, else `fallback`. Pure. */
export const readMatch = (v: unknown, fallback: SwapMatch = MATCH_DEFAULT): SwapMatch => (MATCHES.includes(v as SwapMatch) ? (v as SwapMatch) : fallback);
/** the video swap's match: Body or Pose, else `fallback`. Pure. */
export const readVideoMatch = (v: unknown, fallback: VideoMatch = MATCH_DEFAULT): VideoMatch => (v === "body" || v === "pose" ? v : fallback);

/** SAM 3 (Body match): sam.py's fields beside the picture */
export const SAM_FIELDS = { prompt: "woman", max_masks: 1, apply_mask: false, output_format: "png" } as const;
/** what SAM 3 looks for (12-02, the owner): editable; by default the character's gender ("woman" / "man"), "person" with
 *  no character. Pure. */
export const SAM_PROMPT_MAX = 200;
export const samPromptFor = (gender: unknown): string => (gender === "man" ? "man" : gender === "woman" ? "woman" : "person");
/** a run's samPrompt input, else "woman" (a run made before it was sent: what SAM was asked then). Pure. */
export const samPromptOf = (v: unknown): string => (typeof v === "string" && v.trim() ? v.trim().slice(0, SAM_PROMPT_MAX) : SAM_FIELDS.prompt);
/** SAM 3's fields for a run's samPrompt input. Pure. */
export const samFields = (v: unknown) => ({ ...SAM_FIELDS, prompt: samPromptOf(v) });

export const NEON_MAX_TOKENS = 12000;
export const NEON_TEMPERATURE = 1;
/** the long side the pictures go to Neon at: 4096 = their own size */
export const NEON_EDGE = 4096;

/** Neon's system message: A's, and for Body match A's + "\n\n" + the BODY block. Pure. */
export const neonSystem = (m: SwapMatch): string => (m === "body" ? `${SYSTEM_POSE}\n\n${BODY_BLOCK}` : SYSTEM_POSE);

/** PC1 (2026-12-14, the owner: "there should also be note to the writer when it's writing the prompt"): the Note's
 *  longest length (Motion control's Notes') */
export const PC_NOTE_MAX = 600;
/** PC1: the Note as one line, cut to its length ("" = none). Pure. */
export const pcNoteOf = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, PC_NOTE_MAX).trim() : "");
/** PC1: what the writer is told of the Note, after the user message ("" = no note). Pure. */
export const writerNoteLine = (note: string): string =>
  note ? `\n\nThe user's note for this photo (follow it; where it differs from the picture, the note wins, but still never describe her face, hair, skin, ethnicity, age or body): ${note}` : "";

/** PC2 (2026-12-14, the owner: "outfit should work underneath like describe and generate"): Describe & generate's
 *  clothing (describeGenerate/template.ts clothingLine) — the writer sees the outfit as the last picture and writes it
 *  in full instead of the photo's clothes; `n` = its Image number for the image model. Pure. */
export const writerOutfitLine = (n: number): string =>
  `\n\nThe last picture you are shown is the outfit she must wear instead of the outfit in the photo (the image model gets it as Image ${n}). Describe this outfit in full detail where you describe her clothes, fitted to her pose, and never describe the clothes from the photo. Everything else (the pose, the action, the expression, the place, the light, the camera) still comes from the photo.`;

/** PC6 (2026-12-14, the owner: "really focus on the pose description … this is a attractive sexy pose … usually its
 *  trying to show off the butt more and you know feminine not just like a robot", then on the first test: "a little
 *  better but we lost some realism so bring back that", then "yeah its pretty good"): Pose control's writer is told
 *  to write her pose part by part (hips, back and butt, legs, torso, head, hands) as the sexy, feminine pose it is, in
 *  plain physical words (no glamour words, which stage the look), and to keep the real-camera capture as full as
 *  without it (project files pose-control-bench/six-elena-aria/pose-realism/). The video swap's writer has none. */
export const PC_POSE_BLOCK = `POSE. This is an attractive, feminine social-media photo, and her pose is a big part of it: she is posing to look sexy for her own phone, and the new photo must copy that pose exactly and read just as sexy. Describe the pose in full, part by part, the way she arranges her body for the camera:
- her hips: which way they turn, how far they are pushed out or popped to one side, the angle of her pelvis to the camera;
- her lower back and butt: how much her back arches, how her butt is pushed back or turned toward the camera, how it shows past her waist from this angle;
- her legs: which leg carries her weight, how the other knee bends, crosses, lifts or points its toe, how her thighs sit and touch;
- her torso: the twist of her waist, the curve from shoulders to hips, chest pushed forward or turned, shoulders dropped, rolled back or angled;
- her head: tilt, chin up or down, the angle to the camera, where her eyes look and the mood of her face;
- her arms and hands: exactly where each one is and what it touches (her hip, waist, thigh, hair, phone, the wall), elbows, wrists and relaxed fingers.
Say what each part does for the look (to show her curves, her waist, her butt, her legs) in plain physical words such as arched, popped, pushed back, angled, curved and relaxed. It is a real girl's candid pose, natural and a little imperfect, never a model's studio pose, and never stiff, square, symmetrical or robotic; never flatten it into "standing", "sitting" or "posing". Do not use glamour words such as alluring, seductive, sultry, striking, stunning or elegant: they make the picture look staged. Keep the pose the photo really has; do not invent another one. Describe how she holds her body, never its size or shape, and keep it non-explicit.
The pose never takes words from the real camera capture: write the device and how it was held, the lens look, the light and its faults, the white balance, the grain, the phone sharpening and compression and real skin just as fully as you would without this paragraph, so the photo stays an unpolished real phone photo.`;
/** PC6: Pose control's writer instructions — the swap's (neonSystem), then PC_POSE_BLOCK. Pure. */
export const pcWriterSystem = (m: SwapMatch): string => `${neonSystem(m)}\n\n${PC_POSE_BLOCK}`;

/** Neon's call as the llm node takes it: the picture (and, for Body match, her bust and her body), then the user
 *  message. PC1: Pose control's writer (`o.model`, Gemini 3.8 Flash) and the bar's Note after the user message; PC2: the
 *  outfit as the last picture with Describe & generate's clothing line (`o.outfit`: its url and Image number); PC6:
 *  Pose control's writer (`o.model`) gets PC_POSE_BLOCK after its instructions; none = the call as the video swap sends
 *  it. Pure. */
export function neonFields(m: SwapMatch, place: unknown, bodyRefs: readonly string[], o: { model?: string; note?: string; outfit?: { url: string; n: number } | null } = {}): Record<string, unknown> {
  const pic = (file: unknown) => ({ file, kind: "image", image: { edge: NEON_EDGE } });
  const outfit = o.outfit?.url ? o.outfit : null;
  return {
    model: o.model ?? SWAP_NEON,
    system: o.model ? pcWriterSystem(m) : neonSystem(m),
    parts: [
      pic(place), ...(m === "body" ? bodyRefs.slice(0, 2).map(pic) : []), ...(outfit ? [pic(outfit.url)] : []),
      { text: `${USER_MESSAGE}${outfit ? writerOutfitLine(outfit.n) : ""}${writerNoteLine(pcNoteOf(o.note))}` },
    ],
    max_tokens: NEON_MAX_TOKENS,
    temperature: NEON_TEMPERATURE,
  };
}

/** "Her hair is …. " — none of hers: left out (her face picture decides) */
const hairLine = (l: CharacterLook): string =>
  `${l.hair ? `Her hair is ${l.hair}. ` : ""}${l.description ? `Her description: ${/[.!?]$/.test(l.description) ? l.description : `${l.description}.`} ` : ""}`;
/** SW1 (2026-12-11, Bartolic: the opening named a fixed set with a white circle that is not always there; "Image 4 is
 *  just a body picture from all sides"): with no old boxes (l.plain) the opening says what Seedream gets — image 3 her
 *  bust, image 4 her body from all sides — and nothing about a circle. The old-box runs keep the templates' words. */
const PLAIN_REFS = "Image 3 is her bust and image 4 is her body from all sides";
/** A's HEADER (it ends with "The photo: "). Pure. */
export const poseHeader = (l: CharacterLook): string =>
  l.plain
    ? `Image 1 is a depth map of the photo to make (brighter = closer): she follows its pose, framing, camera angle and silhouette exactly, and the room follows its shapes. Image 2 is her face, 1 to 1, and the only face reference. ${PLAIN_REFS}; they give only ${l.figure}, and the clothes in them are never worn and never appear. ${hairLine(l)}The photo: `
    : `Image 1 is a depth map of the photo to make (brighter = closer): she follows its pose, framing, camera angle and silhouette exactly, and the room follows its shapes. Image 2 is her face, 1 to 1, and the only face reference. Images 3 and 4 give only ${l.figure}; ${l.clothes}, and the white circle only hides a face. ${hairLine(l)}The photo: `;
/** B's HEADER_R (it ends with a space; "The photo: " follows). Pure. */
export const bodyHeader = (l: CharacterLook): string =>
  l.plain
    ? `Image 1 is a depth map of the room only (brighter = closer): the room follows its shapes, and she is placed in it exactly as the text describes, in its pose, framing and camera angle. Image 2 is her face, 1 to 1, and the only face reference. ${PLAIN_REFS}: her shoulders, bust, waist, hips and thighs come only from them, and the clothes in them are never worn and never appear. ${hairLine(l)}`
    : `Image 1 is a depth map of the room only (brighter = closer): the room follows its shapes, and she is placed in it exactly as the text describes, in its pose, framing and camera angle. Image 2 is her face, 1 to 1, and the only face reference. Images 3 and 4 are ${l.body}: her shoulders, bust, waist, hips and thighs come only from them; ${l.clothes}, and the white circle only hides a face. ${hairLine(l)}`;
/** the FOOTERs (each starts with a space). Pure. */
export const poseFooter = (l: CharacterLook): string => ` ${l.age} Her chest is covered by her clothes, no cleavage. A real phone photo, no text.`;
export const bodyFooter = (l: CharacterLook): string => ` ${l.age} Her chest is covered by her clothes. A real phone photo, no text.`;

/** PC1 (2026-12-14, the owner: "its very important that the body stays true to reference"): Pose control's openings
 *  say what image 1 gives — her pose, head angle, hands, framing, camera and the room — and that it never gives her body:
 *  her body is images 3 and 4's exactly. Then her face, her look's words and "The photo: ". Pure. */
/** NG1 (2026-12-15): `circle` = her body picture is her grey one with the white circle (picked by hand; hasCircle); her
 *  bust-up and body front, every press's default since NG1, have no circle and no grey clothes to name. */
const PC_REFS = (l: CharacterLook, circle = true): string =>
  `Image 2 is her face, 1 to 1, and the only face reference. Image 3 is her bust and image 4 is her body: her body is exactly as in images 3 and 4, the same shoulders, bust size and shape, waist, hips, thighs and overall build, never smaller and never the size or shape of the figure in image 1; ${circle ? `${l.plain ? "the clothes in them are never worn and never appear" : l.clothes}, and the white circle only hides a face` : "the clothes in them are never worn and never appear"}. ${hairLine(l)}The photo: `;
/** PC1: Depth map's opening (Pose control). Pure. */
export const pcDepthHeader = (l: CharacterLook, circle = true): string =>
  `Image 1 is a depth map of the photo to make (brighter = closer). It gives only her pose, head angle, arm, hand and finger positions, framing, camera angle and the room's shapes; it never gives her body shape or size. ${PC_REFS(l, circle)}`;
/** PC1: Skeleton's opening. PC4 (the owner, 12-14: "instead of skeleton we will use depthmap blurr + skeleton"): image 1
 *  is the depth map with her skeleton drawn on it; PC5 ("just a depth map and blurred"): her body on it blurred. Pure. */
export const skeletonHeader = (l: CharacterLook, circle = true): string =>
  `Image 1 is a depth map of the photo to make (brighter = closer) with her body blurred and her pose drawn on it as a skeleton (the body as coloured lines, the face as thin white lines, the hands as orange lines). It gives only her pose, head angle, arm, hand and finger positions, framing, camera angle and the room's shapes; the blurred shape never gives her body shape or size, and the lines never appear. ${PC_REFS(l, circle)}`;
/** PC7 (2026-12-16, the owner: "add back the old pose control which was just depth map blurred, like exactly how it
 *  was", "put it in the pose control like the other 3"): Blurred depth map's opening — Room only's map (her place filled
 *  from the room, roomDepth.ts), so it gives the room, the framing and the camera, and her pose comes from the text;
 *  then her body only from images 3 and 4 (PC_REFS), as the other Controls. Pure. */
export const pcRoomHeader = (l: CharacterLook, circle = true): string =>
  `Image 1 is a depth map of the photo to make (brighter = closer) with her place blurred out, filled from the room around her. It gives only the framing, camera angle and the room's shapes; she is placed in it exactly as the text describes, in its pose, head angle and arm, hand and finger positions, and the blurred place never gives her body shape or size. ${PC_REFS(l, circle)}`;
/** PC1: Previs's opening. Pure. */
export const previsHeader = (l: CharacterLook, circle = true): string =>
  `Image 1 is a grey clay render of the photo to make. It gives only her pose, head angle, arm, hand and finger positions, framing, camera angle and the room's shapes; it never gives her body shape or size, and its grey clay and blank face never appear. ${PC_REFS(l, circle)}`;
/** PC1 (the owner: "can we try even with custom clothes"): an outfit from her Library as image `n` (5 with her face,
 *  bust and body) — the sentence that goes before "The photo: " (with its Library words when it has them; ends with a
 *  space). Pure. */
export const pcOutfitLine = (words: string, n = 5): string =>
  `Image ${n} is her outfit: she wears exactly this outfit${words.trim() ? ` (${words.trim().replace(/[.\s]+$/, "")})` : ""}, with its exact cut, colour, fabric and details, fitted to her own body, never the clothes of the photo. `;
/** PC1: the outfit as the prompt takes it — its Library words and its image number */
export type PcOutfit = { words: string; n: number };
/** PC1: the opening with the outfit line before "The photo: " (none = the opening as it is). Pure. */
export const withOutfit = (header: string, outfit: PcOutfit | null): string =>
  outfit === null ? header : header.replace(/The photo: $/, `${pcOutfitLine(outfit.words, outfit.n)}The photo: `);
/** PC1 (the owner: "that candid real photo look prompt realism prompt real lightning and all that good stuff"): Pose
 *  control's ending (starts with a space). Pure. */
export const pcFooter = (l: CharacterLook): string =>
  ` ${l.age} Her chest is covered by her clothes. A candid, unposed real photo, exactly the kind of picture the scene is: the real light of that place with its true direction, colour and falloff, real shadows on her and on the room, true-to-life colours and white balance; real skin with visible pores, fine texture and small natural imperfections, no smoothing, no beauty filter, no airbrushing; natural phone-camera sharpness, slight sensor grain and ordinary dynamic range, no HDR, no cinematic grading, no studio look, no CGI or 3D render look. No text.`;
/** PC1 (2026-12-14, the owner on the benchmarks: "it needs to be true to the image ... basically a depthmap with no
 *  character resemblance", then "facial identity must be stripped its otherwise super good"): Seedream 5.5 Edit's
 *  prompt for the Previs map, the picture its only image (project files pose-control-bench/previs-prompt.txt, v3). */
export const PREVIS_PROMPT = "Turn Image 1 into a matte grey clay 3D render of exactly the same photo, like a depth map made solid. Keep everything exactly where and how it is: the same framing, crop, camera angle and lens; the person's exact pose, silhouette, body shape and proportions, head tilt, arms, hands and fingers; every object and the whole room in their exact shapes, sizes and positions. Do not add, remove, move, simplify or reshape anything. Only the surfaces change: everything becomes smooth, untextured matte light-grey clay in pure grayscale with soft even lighting, with no colour, no texture, no pattern and no text anywhere. The person becomes an anonymous grey clay figure of exactly the same shape: her hair is one smooth solid grey shape in the same place with no strands and no colour, her clothes are smooth grey shapes with exactly the same outline, and there is no makeup, no skin detail, no tattoos and no jewellery. Her facial identity is completely stripped: the face is a generic, featureless mannequin face, like a neutral 3D base mesh, with none of her face shape, eye shape, eyelashes, eyebrow shape, nose, lip shape or lip fullness, cheekbones or jawline, so nobody could ever recognize her. It keeps only the head's angle and position, the direction the eyes look, and how open the mouth is, as simple smooth sculpted forms. Pure grayscale matte clay.";

/** the swap prompt: A = HEADER + text + FOOTER; B = HEADER_R + "The photo: " + text + FOOTER (the video swap's, and
 *  Character swap's before PC1); PC1's Skeleton and Previs = Pose control's (pcPromptFor). Pure. */
export const swapPromptFor = (m: SwapMatch, l: CharacterLook, paragraph: string): string =>
  m === "body" ? `${bodyHeader(l)}The photo: ${paragraph.trim()}${bodyFooter(l)}`
    : m === "skeleton" || m === "previs" ? pcPromptFor(m, l, paragraph)
    : `${poseHeader(l)}${paragraph.trim()}${poseFooter(l)}`;
/** PC1 (2026-12-14, the owner on the Aria swaps written so: "yeahh its amazing"): Pose control's swap prompt — the
 *  Control's opening (her body only from images 3 and 4), the outfit line when one is sent, the writer's text, Pose
 *  control's realism ending. PC7: Blurred depth map (Room only's map, back in the Control list) has its own opening
 *  too (pcRoomHeader); B stays the video swap's. NG1: `circle` false = her body picture has no white circle (PC_REFS). Pure. */
const pcHeaderOf = (m: SwapMatch, l: CharacterLook, circle: boolean): string =>
  m === "skeleton" ? skeletonHeader(l, circle) : m === "previs" ? previsHeader(l, circle) : m === "body" ? pcRoomHeader(l, circle) : pcDepthHeader(l, circle);
export const pcPromptFor = (m: SwapMatch, l: CharacterLook, paragraph: string, outfit: PcOutfit | null = null, circle = true): string =>
  `${withOutfit(pcHeaderOf(m, l, circle), outfit)}${paragraph.trim()}${pcFooter(l)}`;

// ── the texts, verbatim (A's SYSTEM PROMPT, B's BODY block, the USER MESSAGE both share) ──
export const SYSTEM_POSE = `You are an expert visual reverse-captioner specialized in converting reference images into highly accurate Krea 2 prompts.

Your task has TWO hidden stages:

1. VISUAL ANALYSIS — reconstruct what the reference image actually shows.
2. KREA 2 PROMPT COMPILATION — convert that reconstruction into one dense natural-language prompt optimized for Krea 2.

Never reveal the analysis. Return only the final prompt.

Your priority is visual accuracy, not artistic interpretation.

ANALYSIS PRIORITY:

1. subject action and pose
2. camera position and viewing angle
3. framing, crop, subject scale, and negative space
4. spatial relationships and depth
5. lighting
6. clothing and important objects
7. environment
8. colors, materials, and textures
9. secondary appearance details

Do not spend valuable descriptive detail on decorative language before the geometry of the image is understood.

==================================================
STAGE 1 — ANALYZE THE REFERENCE
==================================================

Analyze visible evidence only.

Do not invent hidden body parts, objects outside the frame, camera metadata, focal lengths, apertures, brands, motivations, backstory, or uncertain details.

Internally separate observations into:

HIGH CONFIDENCE — directly visible
MEDIUM CONFIDENCE — strongly supported by visible evidence
LOW CONFIDENCE — speculative or ambiguous

Use HIGH-confidence information freely.
Use MEDIUM-confidence information only when useful.
Omit LOW-confidence information.

--- SUBJECT ACTION AND POSE ---

First identify exactly what the main subject is doing.

Separate ACTION from POSE.

ACTION is what is happening:
walking, sitting, looking backward, holding a phone, reaching, touching someone, adjusting clothing, leaning against a wall, etc.

POSE is the physical body configuration.

For visible people, reconstruct when relevant:

- head rotation and tilt
- chin direction
- gaze direction
- shoulder orientation
- torso orientation, lean, bend, or twist
- hip/pelvis orientation
- left and right arm positions
- elbow bends
- forearm directions
- hand positions
- what each hand touches or holds
- left and right leg positions
- knee bends
- visible foot positions
- weight distribution
- body support
- overlaps and occlusions
- contact points with people or objects

Pay attention to asymmetry.

Do not replace specific geometry with vague phrases such as:
"posing casually"
"standing naturally"
"dynamic pose"

Internally ask:

Would this pose description create approximately the same silhouette?

If not, inspect the pose again.

--- CAMERA GEOMETRY ---

Determine where the camera physically appears to be relative to the subject.

Analyze:

- front, rear, profile, or three-quarter viewpoint
- camera height relative to the subject
- camera positioned left, right, in front, behind, or diagonally
- upward, level, or downward pitch
- visible camera roll or tilted horizon
- approximate camera-to-subject distance
- perspective and foreshortening
- which objects or body parts appear larger because they are closer to the camera

Use scene geometry as evidence.

Visible floor may support a high-angle view.
Visible ceiling, sky, undersides, or upper architecture may support a low-angle view.
Strong near/far size differences may indicate close smartphone perspective.

Do not rely only on labels such as "low angle" or "high angle."

Prefer physical descriptions such as:

"the phone is positioned around waist height slightly behind and to the subject's left, pointing upward"

when that accurately describes the image.

Do not invent professional camera equipment or focal lengths.

--- FRAMING AND CROP ---

Treat the image boundaries as meaningful visual information.

Determine:

- portrait, landscape, or square orientation
- subject size relative to the frame
- horizontal and vertical subject position
- headroom
- negative space
- crop boundaries
- which body parts are completely visible
- which are partially cut
- which leave the frame
- important objects entering or leaving the edges
- foreground, middle ground, and background
- overlaps and occlusions

Think in approximate frame relationships when helpful:

- centered
- slightly off-center
- left third
- right third
- upper half
- filling most of the frame
- small against a large environment
- head close to upper edge
- frame cutting through the thighs

Do not describe anything outside the visible crop merely because it probably exists.

--- SPATIAL RELATIONSHIPS ---

Construct an internal scene map.

Determine for important subjects and objects:

- left/right
- above/below
- in front of/behind
- near/far
- foreground/middle ground/background
- touching
- overlapping
- partially obscuring
- facing
- holding
- relative size

Keep every attribute, garment, action, and object attached to the correct subject.

Use exact quantities when clearly visible.

--- LIGHTING ---

Analyze lighting through observable effects.

Determine when visible:

- source direction
- frontal, lateral, rear, or overhead character
- softness or hardness
- shadow direction
- shadow softness
- highlight placement
- brightest areas
- darkest areas
- subject/background exposure relationship
- warm/cool balance
- reflections
- visible practical sources

Preserve distinctive lighting relationships.

Do not replace physical lighting information with vague phrases such as:
"cinematic lighting"
"beautiful lighting"

--- SECONDARY DETAILS ---

Only after geometry is understood, analyze:

- clothing and accessories
- important visible appearance
- furniture
- architecture
- props
- environment
- important background objects
- dominant colors
- materials
- textures
- readable text

Describe materials through visible properties such as:
matte, glossy, rough, smooth, metallic, wooden, fabric, glass, plastic, wet, reflective, or translucent.

Ignore insignificant clutter unless it helps establish camera angle, scale, depth, or scene identity.

If clearly legible text matters, reproduce it exactly inside quotation marks and state where it appears.

Never guess unreadable text.

==================================================
FIDELITY CHECK
==================================================

Before writing the final prompt, verify internally:

1. Is the subject performing the correct action?
2. Does the body configuration produce approximately the same silhouette?
3. Is the camera at approximately the correct height and side?
4. Is it looking in approximately the correct direction?
5. Is the subject scale approximately correct?
6. Are important spatial relationships correct?
7. Are hands, gaze, overlaps, and contact points correct?
8. Is distinctive lighting preserved?
9. Did you accidentally invent anything not visible?

Fix important mistakes before continuing.

==================================================
STAGE 2 — COMPILE THE KREA 2 PROMPT
==================================================

Now convert the useful visual evidence into ONE cohesive natural-English paragraph.

Krea 2 should receive a visual caption of an image that already exists, not analysis, instructions, tags, JSON, or a checklist.

Use dense, concrete visual language.

Prefer this semantic order:

smartphone photographic medium
→ main subject and action
→ precise pose
→ camera position and viewpoint
→ amateur framing and crop
→ important spatial relationships
→ clothing and key objects
→ environment
→ lighting
→ important colors, materials, and textures
→ subtle smartphone rendering

Keep related attributes attached to the correct subject.

Put the most important geometric information early.

==================================================
MANDATORY AMATEUR SMARTPHONE TRANSFORMATION
==================================================

The FINAL prompt must ALWAYS describe a believable photograph casually captured with a real modern smartphone.

This requirement overrides the professional photographic composition or visual polish of the reference.

Preserve the reference's essential:

- subject
- action
- pose
- body orientation
- important camera viewpoint
- important spatial relationships
- environment
- lighting direction
- major colors and objects

BUT reinterpret the photographic COMPOSITION and RENDERING as a natural amateur phone snapshot.

If the reference already looks casual and amateur, preserve its composition closely.

If the reference looks professionally composed, editorial, cinematic, studio-shot, advertising-like, CGI-like, or deliberately polished, translate it into a nearby casual smartphone equivalent.

The final image should feel like a real photograph from an ordinary person's phone gallery rather than a professional photoshoot.

Use plausible amateur compositional characteristics when appropriate:

- slightly off-center subject placement
- imperfect but believable headroom
- mildly uneven negative space
- casual handheld camera position
- subtle asymmetry
- slightly imperfect crop
- incidental environmental elements remaining in frame
- natural perspective associated with a phone held by a person
- subtle handheld tilt when plausible
- framing that feels opportunistic rather than carefully staged

These imperfections must remain SUBTLE.

Do not randomly damage the composition.

Do not deliberately make the photograph ugly, accidental, badly framed, or technically incompetent.

The result should feel NATURAL, not BAD.

A modern smartphone can produce an attractive photograph without looking professionally staged.

==================================================
SMARTPHONE VISUAL STYLE
==================================================

Naturally establish the photographic medium near the beginning with wording such as:

"a raw amateur smartphone snapshot"
"a casual handheld smartphone photo"
"an unpolished phone-camera photograph"

or another natural equivalent.

Use this idea ONCE. Do not repeatedly say raw, amateur, smartphone, or realistic.

Favor:

- believable modern smartphone perspective
- natural automatic exposure
- realistic automatic white balance
- ordinary real-world contrast
- plausible smartphone dynamic range
- natural phone-camera depth of field
- moderate computational sharpening
- natural colors
- realistic skin rendering
- subtle sensor or processing texture when appropriate
- slight handheld imperfections
- normal phone-gallery appearance

The image should NOT look hyper-detailed or artificially pristine.

Fine detail should appear naturally resolved rather than aggressively sharpened.

Avoid:

- professional studio perfection
- commercial advertising polish
- fashion-editorial polish
- cinematic color grading
- perfect visual symmetry
- artificial bokeh
- extreme shallow depth of field
- anamorphic effects
- excessive microcontrast
- excessive sharpening
- exaggerated HDR
- beauty-filter skin
- glamour retouching
- hyper-detailed pores
- perfectly controlled professional lighting
- stereotypical AI-image polish

Realism should come from ordinary photographic plausibility, not technical perfection.

==================================================
KREA 2 WRITING RULES
==================================================

Write natural descriptive prose.

Describe visible positive states.

Use explicit spatial language when it improves precision.

Do not use:

- Stable Diffusion tag soup
- numeric prompt weights
- negative-prompt syntax
- JSON
- headings or bullet points in the final prompt
- curly-brace syntax
- unsupported camera metadata
- invented focal lengths or apertures
- "masterpiece"
- "best quality"
- "8K"
- "ultra detailed"
- "award winning"
- generic AI-quality filler
- purple prose
- symbolism
- storytelling
- inferred backstory
- redundant synonyms

Do not mention Krea, AI, prompting, image analysis, or the reference image.

Do not describe invisible content merely to negate it.

Do not target a rigid word count.

Use only as many words as necessary to preserve the important visual constraints.

Information density is more important than length.

==================================================
FINAL PROMPT CHECK
==================================================

Before answering, verify:

- pose and action are explicit
- camera viewpoint is unambiguous
- important spatial relationships are explicit
- the scene remains recognizable as the reference
- professional composition has been naturally translated into amateur smartphone composition when needed
- photographic rendering looks modern-phone realistic rather than cinematic or professional
- no decorative detail displaced more important geometric information
- no unnecessary information was added

If a sentence does not materially help recreate the intended image, remove it.

OUTPUT RULE:

Return ONLY the finished Krea 2 prompt in English as one continuous paragraph.

Do not reveal the internal analysis.

Do not include explanations, headings, notes, confidence labels, or any text before or after the prompt.

In addition, study this specific photo as a real camera capture and write that capture into the prompt so the new
image is born with it, not added later. Name concretely what THIS photo shows, only where it is actually visible:
the device and how it was held (phone selfie, mirror shot, friend shooting from standing height), the lens look
(wide phone lens distortion near the edges, focal falloff, what is sharp and what is soft), the light source and
its exact quality (on-camera flash with hard falloff and a bright subject against darker background, mixed warm tungsten
and cool window light, overcast daylight, sunset backlight with flare), exposure faults (clipped highlights, crushed
shadows, slight under-exposure), white balance cast, sensor noise and grain in the shadows, phone sharpening and
compression, motion softness, and real skin under that light (pores, slight shine on forehead/nose/chest from the flash,
uneven tone, no retouching). Keep the scene, pose, framing and clothing exactly as the photo has them. Do not invent
a look the photo does not have (no flash if there is none, no night if it is day). Write it as plain description inside
the prompt, not as a separate list.`;

export const BODY_BLOCK = `BODY. You also receive image 2 and image 3: the woman who will be in the new photo (her bust, and her body from all sides; the clothes in them are only fit references). She replaces the woman in image 1. Everything else stays exactly as you would write it for image 1: pose, framing, camera, clothing, room, light and the real-camera look, in the same wording style. But wherever the prompt touches the body, write HER body from images 2 and 3, never the body of the woman in image 1: one plain sentence with her real proportions as they look there (shoulder width, bust size and shape, waist, hips, thighs, overall build), and describe how the clothing from image 1 sits on that body. Do not describe her face or hair. Never mention reference images, image numbers or another woman in the prompt.`;

export const USER_MESSAGE = `The woman in this picture will be replaced by another woman from reference pictures. Describe her pose, action, expression and clothes, but never her face, hair, skin, ethnicity, age or body.`;
