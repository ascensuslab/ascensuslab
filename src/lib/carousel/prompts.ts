// Carousel prompts (docs/CAROUSELS.md §1–§3) — pure, client-safe. A port of the SCRIPTS reference
// implementation, CHARACTER FOR CHARACTER (npm run carousel:golden diffs it against the doc):
//   carousel_prompts.py  ANALYSE · SINGLE_FACE (= BASE_FACE) · SINGLE_HIDDEN (= BASE_HIDDEN) · build_single
//   make_carousels.py    GEMINI_STYLES · merged_prompt · pose_sentence · slide_prompt
// Gemini never writes the slide prompt: it supplies the photo's facts and the pose sentences; the
// fixed base (§2 / §2b) + the §3 paragraph are filled here, one prompt per slide.
import { isSceneStyle, type CarouselStyle, type FaceVisible } from "./types";

export type PoseStyle = Exclude<CarouselStyle, "now">;

/** §1's first part — the tested photo-reading prompt (carousel_prompts.py ANALYSE). */
export const ANALYSE = `You prepare an AI image edit. The photo shows a young woman. An image model will turn it into a
2-panel carousel: two more photos from the same moment, as if taken a few seconds before and after on the same
phone. Everything stays as in the photo (scene, outfit, body, camera, framing, light); her face is swapped to a
fixed identity WHEN it is visible; only small natural pose changes are allowed. Nothing hidden may be revealed:
if her face is not visible, it must stay not visible.

Look at the photo and reply with one JSON object only:
{"shot": one of "mirror selfie", "front-camera selfie", "photo taken by someone else", "from behind", "distant full body", "body close-up", "other",
 "face_visible": "full" (face clearly visible), "partial" (partly hidden by phone, hair, hand, crop or a strong side/profile angle) or "hidden" (turned away, out of frame, fully covered),
 "face_notes": "one short phrase: how her face is shown, e.g. 'three-quarter view, phone covers chin' or 'not visible, she faces the mirror away'",
 "holding": "what she holds in her hands, e.g. 'phone in right hand' or 'nothing'",
 "framing": "camera distance and crop, e.g. 'close arm's-length selfie, head to chest' or 'full body from behind, mid distance'",
 "keep": ["2-4 details the edit must keep that a model could easily lose, e.g. 'phone held up covering the mouth', 'hair over the left shoulder', 'right hand on hip'"],
 "left_panel": "one small, specific, natural pose change for the first panel that stays inside what the shot already shows and does not reveal anything hidden, e.g. 'her free hand moves from her hip to her hair; head tilts slightly left'",
 "right_panel": "a different small change for the second panel, same rules",
 "reveal_left": "ONLY when face_visible is 'partial' (side/profile angle, phone or hair covering part of it): a version of the first panel's change in which she naturally turns her head somewhat more toward the camera so more of her face shows, e.g. 'she turns her head toward the mirror so her face shows in three-quarter view; free hand moves to her hair'; otherwise null",
 "reveal_right": "same for the second panel, a different natural moment; otherwise null"}
Pose changes: arm or hand position, weight shift, a slight head tilt or turn (never toward the camera when her face is
hidden), a different small expression only when the face is visible. Keep the phone, the camera position and her place
in the frame. No new objects, no new people.`;

/** The styles Gemini writes (make_carousels.py GEMINI_STYLES — A/B tested). */
export const GEMINI_STYLES: Record<PoseStyle, string> = {
  big:
    "a clearly visible pose change — different arm and hand positions, head turn or tilt, body angle or " +
    "weight shift (e.g. free hand runs through her hair, head turned to look out of frame, hip pushed out, " +
    "arm across her body)",
  moment:
    "what she naturally does a few seconds later — a candid action, not a pose (e.g. laughs and looks " +
    "down, fixes a strand of hair, glances at her phone screen, turns her head toward a sound, adjusts " +
    "her top's strap)",
  pro:
    "the next pose a confident model would strike for Instagram in this exact spot — posed, flattering, " +
    "deliberate (e.g. hand on hip with shoulders angled, chin slightly down eyes up, weight on one leg with " +
    "knee bent)",
  // SC1 (2026-11-29): the scene styles — the same shoot, the camera and her place in it move (not A/B tested yet)
  angle:
    "the same moment shot by a photographer from a clearly different camera position — e.g. from directly above, " +
    "from a low angle, from the side, from behind, or much closer on her face or body; her pose adjusts naturally to " +
    "the new view (say where the camera is, how close, and her pose)",
  spot:
    "she moves to a different place in this same location and poses there — e.g. sits on the edge of the tub, lies " +
    "back in it, kneels in it, stands beside it, leans on the wall or the counter; only furniture and surfaces that " +
    "are in the photo or plainly belong to this room (say where she is, her pose, and where the camera is)",
  prop:
    "she uses or plays with something that belongs in this scene — e.g. holds up a handful of bath foam, wraps a " +
    "towel around her shoulders, sips from a glass, pulls a curtain aside, sits on the chair in the corner; only " +
    "something that is in the photo or that this kind of place naturally has (say what she uses and how, her pose, " +
    "and where the camera is)",
};
export const isPoseStyle = (s: CarouselStyle): s is PoseStyle => s !== "now";

/** SC1: the scene styles' rules, after the pose styles' lines — they lift the "same spot, same camera" rule for the
 *  scene styles alone. */
export const SCENE_RULES =
  "The scene styles below are different: it is the same photoshoot in the same location — the same room and its " +
  "objects, the same outfit, hair, makeup and light — but the camera may move anywhere in the room and she may move " +
  "within it, like the next shots of a real photo set. Never add other people, never change the location or her " +
  "outfit. Each scene instruction is one or two sentences: where the camera is (angle and distance), where she is in " +
  "the location, what she holds or uses, and her body, arms, hands and head.";

/** The ONE reading request: ANALYSE + the pose instructions for the chosen styles, n per style
 *  (make_carousels.py merged_prompt). No styles (a `now`-only plan) → ANALYSE alone. A plan with scene styles (SC1)
 *  lists them after the pose styles, under SCENE_RULES; a plan without them reads exactly as before. */
export function mergedPrompt(styles: PoseStyle[], n: number): string {
  return mergedPromptWith(styles, n);
}
/** CB5b (the Carousel templates): mergedPrompt with the account's texts — `base` in place of ANALYSE (Now's "What Gemini
 *  is asked"), `asks[s]` in place of GEMINI_STYLES[s]; a style not in GEMINI_STYLES (an account's own position) is read
 *  as a pose style. With no overrides it IS mergedPrompt, byte for byte (the same code; the wording above unchanged). */
export function mergedPromptWith(styles: readonly string[], n: number, o: { base?: string; asks?: Readonly<Record<string, string>> } = {}): string {
  const ANALYSE_ = o.base ?? ANALYSE;
  const askOf = (s: string): string => o.asks?.[s] ?? GEMINI_STYLES[s as PoseStyle] ?? "";
  const isScene = (s: string) => isSceneStyle(s as CarouselStyle);
  if (!styles.length) return ANALYSE_;
  const scene = styles.filter((s) => isScene(s));
  if (scene.length) {
    const pose = styles.filter((s) => !isScene(s));
    const ordered = [...pose, ...scene];
    const line = (s: string) => `- "${s}": ${askOf(s)}`;
    const example = ordered.map((s) => `"${s}": [` + Array<string>(Math.max(0, n)).fill('"..."').join(", ") + "]").join(", ");
    return (
      ANALYSE_ +
      "\n\n" +
      `Also add the key "poses" to the same JSON object: instructions for the new photos in ` +
      `${styles.length} style${styles.length > 1 ? "s" : ""}, ${n} per style (all must differ from each other and ` +
      "from the photo)." +
      (pose.length
        ? " For the pose styles, each is one sentence describing her body, arms, hands and head, specific enough to " +
          "draw. Same rules as above: she stays in the same spot, the camera and framing stay, she keeps holding what " +
          "she holds, and if her face is not visible she never turns toward the camera.\n" +
          pose.map(line).join("\n")
        : "") +
      "\n" +
      SCENE_RULES +
      "\n" +
      scene.map(line).join("\n") +
      "\n" +
      '"poses": {' +
      example +
      "}"
    );
  }
  const lines = styles.map((s) => `- "${s}": ${askOf(s)}`).join("\n");
  const example = styles.map((s) => `"${s}": [` + Array<string>(Math.max(0, n)).fill('"..."').join(", ") + "]").join(", ");
  return (
    ANALYSE_ +
    "\n\n" +
    `Also add the key "poses" to the same JSON object: pose instructions for the new photos in ` +
    `${styles.length} style${styles.length > 1 ? "s" : ""}, ${n} per style (all must differ from each other and ` +
    "from the photo). Each is one sentence describing her body, arms, hands and head, specific enough to draw. " +
    "Same rules as above: she stays in the same spot, the camera and framing stay, she keeps holding what she " +
    "holds, and if her face is not visible she never turns toward the camera.\n" +
    lines +
    "\n" +
    '"poses": {' +
    example +
    "}"
  );
}

/** §2 — face visible: image 1 = the photo, image 2 = the face reference (carousel_prompts.py SINGLE_FACE). */
export const BASE_FACE =
  "A single photo from the same photoshoot as image 1. Image roles: image 1 is the base photo being edited — " +
  "reproduce image 1's exact scene, location, outfit, lighting and color grading. Image 2 is strictly a face " +
  "identity reference, showing her face from several angles and expressions: use it only to make the person's face " +
  "match that identity, and completely ignore its backgrounds, clothing, poses, lighting, framing and grid layout. " +
  "Nothing from image 2 other than the face identity may appear in the output. Keep her body exactly as it is in " +
  "image 1: her body shape and proportions — breast size, waist, hip width and butt size — must match image 1 " +
  "exactly and must not be reduced or reshaped; take no body proportions from image 2, only the face. Only the body " +
  "proportions stay fixed — the pose, arms, hands and head angle change as described for this photo below. Show the " +
  "person from image 1 with her face exactly matching the identity in image 2, a natural, candid variation as if " +
  "taken moments before or after image 1. Same background and color grading as image 1, no borders, no text.";

/** §2b — face hidden: the photo only, no reference sent (carousel_prompts.py SINGLE_HIDDEN). */
export const BASE_HIDDEN =
  "A single photo from the same photoshoot as image 1. Image roles: image 1 is the base photo being edited — " +
  "reproduce image 1's exact scene, location, outfit, lighting and color grading. Keep her body exactly as it is in " +
  "image 1: her body shape and proportions — breast size, waist, hip width and butt size — must match image 1 " +
  "exactly and must not be reduced or reshaped. Only the body proportions stay fixed — the pose, arms, hands and " +
  "head angle change as described for this photo below. Show the person from image 1, a natural, candid variation " +
  "as if taken moments before or after image 1. Same background and color grading as image 1, no borders, no text.";

/** §2c (SC1) — a scene style: the same shoot from another camera position, her face reference always sent (a new angle
 *  may show the face the photo hid). */
export const BASE_SCENE_FACE =
  "A new photo from the same photoshoot as image 1: the same woman in the same location, wearing the same outfit, with " +
  "the same hair and makeup, in the same light and color grading, taken a little later from a different camera " +
  "position. Image roles: image 1 is the photoshoot's reference: take the location and every object in it, the " +
  "outfit, the light and the color grading from image 1, but not its camera angle, her place in the room or her pose. " +
  "Image 2 is strictly a face identity reference, showing her face from several angles and expressions: use it only " +
  "to make her face match that identity wherever it shows, and completely ignore its backgrounds, clothing, poses, " +
  "lighting, framing and grid layout. Nothing from image 2 other than the face identity may appear in the output. " +
  "Keep her body exactly as it is in image 1: her body shape and proportions — breast size, waist, hip width and butt " +
  "size — must match image 1 exactly and must not be reduced or reshaped; take no body proportions from image 2, only " +
  "the face. The camera position, her place in the location and her pose change as described below. It must look " +
  "like a real, unedited photo from the same shoot: no other people, no new location, no borders, no text.";
/** §2c without a face reference (she has no face picture): the photo only. */
export const BASE_SCENE =
  "A new photo from the same photoshoot as image 1: the same woman in the same location, wearing the same outfit, with " +
  "the same hair and makeup, in the same light and color grading, taken a little later from a different camera " +
  "position. Image roles: image 1 is the photoshoot's reference: take the location and every object in it, the " +
  "outfit, the light and the color grading from image 1, but not its camera angle, her place in the room or her pose. " +
  "Keep her body exactly as it is in image 1: her body shape and proportions — breast size, waist, hip width and butt " +
  "size — must match image 1 exactly and must not be reduced or reshaped. The camera position, her place in the " +
  "location and her pose change as described below. It must look like a real, unedited photo from the same shoot: no " +
  "other people, no new location, no borders, no text.";

/** The reader's answer (§1's JSON fields). `poses` comes separately (Poses). */
export type Analysis = {
  shot: string;
  face_visible: FaceVisible;
  face_notes: string;
  holding: string;
  framing: string;
  keep: string[];
  left_panel: string;
  right_panel: string;
  reveal_left?: string | null;
  reveal_right?: string | null;
};
export type Poses = Partial<Record<PoseStyle, string[]>>;

/** This slide's pose sentence (make_carousels.py pose_sentence): `now` → left_panel (n 1) /
 *  right_panel (n 2); else poses[style][n-1]. null when missing or empty (the script would skip the
 *  slide on a missing one; an empty one is refused here rather than sent as "The change …: ."). */
export function poseSentence(a: Analysis, poses: Poses, style: CarouselStyle, n: number): string | null {
  let s: unknown;
  if (style === "now") s = n === 1 ? a.left_panel : n === 2 ? a.right_panel : undefined;
  else s = Number.isInteger(n) && n >= 1 ? poses[style]?.[n - 1] : undefined;
  return typeof s === "string" && s.trim() ? s : null;
}

/** Python's str.rstrip(".") — every trailing dot. */
const rstripDots = (s: string) => s.replace(/\.+$/, "");

/** One slide's prompt (make_carousels.py slide_prompt = build_single(dict(a, left_panel=sentence), 1)):
 *  the base (§2 when the face shows — full | partial — else §2b), a blank line, the §3 paragraph.
 *  `useRef` = the face reference goes with it as image 2. */
export function buildSlidePrompt(a: Analysis, sentence: string, style?: CarouselStyle, hasFace = true): { prompt: string; useRef: boolean } {
  if (style && isSceneStyle(style)) return buildScenePrompt(a, sentence, hasFace);
  const useRef = a.face_visible === "full" || a.face_visible === "partial";
  const s: string[] = [`This photo: ${a.shot ?? "photo"}, ${rstripDots(a.framing ?? "")}.`];
  const holding = (a.holding ?? "").trim();
  if (holding && !["nothing", "none"].includes(holding.toLowerCase())) {
    s.push(`In image 1 she holds: ${rstripDots(holding)}; she keeps holding it the same way.`);
  }
  const keep = (a.keep ?? []).filter((k) => typeof k === "string" && !!k);
  if (keep.length) s.push("Keep these details from image 1: " + keep.join("; ") + ".");
  const notes = rstripDots(a.face_notes ?? "");
  if (useRef) {
    s.push(`Her face in image 1: ${notes}; show her face only as much as image 1 does.`);
  } else {
    s.push(
      `Her face is not visible in image 1 (${notes}) and stays hidden: she ` +
        "does not turn toward the camera and no face is shown or invented.",
    );
  }
  s.push(`The change in this photo: ${rstripDots(sentence)}.`);
  return { prompt: (useRef ? BASE_FACE : BASE_HIDDEN) + "\n\n" + s.join(" "), useRef };
}

/** SC1 — a scene slide's prompt: §2c (with the face reference when she has one), a blank line, the photo's facts (no
 *  "keep" details or "holds it the same way": the pose and the camera are meant to change) and the new photo. */
export function buildScenePrompt(a: Analysis, sentence: string, hasFace = true): { prompt: string; useRef: boolean } {
  const s: string[] = [`Image 1: ${a.shot ?? "photo"}, ${rstripDots(a.framing ?? "")}.`];
  s.push("Keep her outfit, hair, jewellery and the location exactly as in image 1.");
  s.push(`The new photo: ${rstripDots(sentence)}.`);
  return { prompt: (hasFace ? BASE_SCENE_FACE : BASE_SCENE) + "\n\n" + s.join(" "), useRef: hasFace };
}

/** The `response_format` name for the reading (chatJson's JsonSchemaFormat.name). */
export const ANALYSIS_SCHEMA_NAME = "carousel_reading";

/** The STRICT json_schema for the reader's answer (src/lib/openrouter.ts chatJson supports only
 *  json_schema): the §1 fields + `poses` with exactly the chosen styles (each an array of strings —
 *  the count is asked for in the prompt, not enforced: fewer poses fail only those slides) when
 *  styles is non-empty. Every object `additionalProperties: false`, every key required (strict mode);
 *  `reveal_*` nullable. `n` is unused by the schema; it is taken for symmetry with mergedPrompt. */
export function analysisJsonSchema(styles: readonly string[], n: number): Record<string, unknown> {
  void n;
  const str = { type: "string" };
  const strList = { type: "array", items: str };
  const properties: Record<string, unknown> = {
    shot: str,
    face_visible: { type: "string", enum: ["full", "partial", "hidden"] },
    face_notes: str,
    holding: str,
    framing: str,
    keep: strList,
    left_panel: str,
    right_panel: str,
    reveal_left: { type: ["string", "null"] },
    reveal_right: { type: ["string", "null"] },
  };
  const uniq = [...new Set(styles)];
  if (uniq.length) {
    properties.poses = {
      type: "object",
      additionalProperties: false,
      required: uniq,
      properties: Object.fromEntries(uniq.map((s) => [s, strList])),
    };
  }
  return { type: "object", additionalProperties: false, required: Object.keys(properties), properties };
}
