// The reel recipe's words (RL1, 2026-11-30) — the approved Aria uni-girl recipe of 2026-11-30 (Bartolic: "we got approval
// on aria stuff"; the doc https://claude.ai/artifact/2JcGXwnt5sfxycX8A9rYfh, the batch's prompts.json), made generic per
// character. What was Aria's is now the character's look (`ReelLook`): her hair, her figure, her tattoos, her age line,
// and the sentence Neon writes her in with. With Aria's look (ARIA_LOOK below) the swap and video prompts are the
// batch's, word for word; Neon's three prompts differ only where the batch named files on the Mac ("./reel.mp4", "Do not
// edit any files") and in the scene reply, which also names the caption area (Apple Vision did that on the Mac).
// Change the wording here; the recipe (src/lib/recipes/reel.ts) assembles it.

/** A character's look. Her own words (describe, hair, hairVideo, tattoos) are "" when she has none: the sentence that
 *  carries them is left out and her reference pictures decide. Never another character's words (12-02: Elena got
 *  Aria's hair from a per-field fallback to Aria). */
export type ReelLook = {
  /** Neon writes her into the keyframe's description as: "…instead write that she is <describe>." */
  describe: string;
  /** "Her hair is <hair>." in the swap */
  hair: string;
  /** "Her hair is <hairVideo>." in the video (her hair "in every frame") */
  hairVideo: string;
  /** "Images 3 and 4 give only <figure>; …" */
  figure: string;
  /** "Tattoos: <tattoos>; every tattoo of the woman in @Video1 is removed." */
  tattoos: string;
  /** the closing line of both prompts */
  age: string;
};

/** Aria's (the batch's words, with its two description fixes folded into `describe`) */
export const ARIA_LOOK: ReelLook = {
  describe: "a young adult woman in her early twenties with long, straight, sleek dark black hair with a middle parting, no waves or curls, and a very large, full natural bust under her clothes, her chest covered",
  hair: "long, straight, sleek and dark black with a middle parting, no waves, no curls, never blond or light",
  hairVideo: "long, straight, sleek and dark black with a middle parting in every frame, no waves, no curls, never blond or light",
  figure: "her body shape and her very large bust",
  tattoos: "she has no tattoos",
  age: "She is an adult woman in her early twenties.",
};

/** 1 · Neon watches the trimmed reel: keyframe, usable, people, face, captions, keep / change */
export const NEON_SCENE = "Watch this video, an Instagram reel of a woman. We will regenerate it with an AI video model that puts another woman in her place and copies the camera movement and the woman's movement exactly, 1 to 1 (those can never change). Do five things.\n1) KEYFRAME: pick ONE moment that gives the most useful information about the main woman: her face clearly visible and sharp (ideally facing the camera), her chest and upper body in view, no motion blur, nothing blocking her. Prefer a moment near the start.\n2) USABLE: usable = one main woman clearly visible for most of the reel. Not usable = no woman, two or more equally main people, she is tiny or out of frame most of the time, heavy text covering her, her face is never visible (for example filmed only from behind), or a slideshow of photos.\n3) PEOPLE: how many people appear in the reel.\n4) CAPTIONS: every area of burned-in text (captions, stickers, watermarks) that appears at any time, as a box with x0, y0, x1, y1 as fractions of the frame width and height (0 = left or top, 1 = right or bottom). None = an empty list.\n5) SCENE CHANGES: the regenerated reel must look like the SAME place with a few SUBTLE, SMALL differences, so it is not a pixel copy but nobody notices at first glance: same style, same materials, same layout, same depth, same light. Think: a slightly different wall tint, one small object swapped for a similar one, one decor item added or removed, a different colour of one blanket or pillow. Only static elements may change: wall and surface colours, materials, floor, decor, furniture finishes, props, plants, bedding, curtains, signs, buildings' facades, sky, background people who do not interact with her. Signs and walls carry no writing or logos. Never mention the camera or her movement, never describe her body or her clothes, never change what she holds or touches.\nReply with ONLY a JSON object: {\"t\": seconds with 2 decimals, \"usable\": true or false, \"people\": number, \"face\": true when her face is clearly visible at t, \"why\": \"under 15 words\", \"captions\": [{\"x0\": 0.1, \"y0\": 0.7, \"x1\": 0.9, \"y1\": 0.8}], \"keep\": [what must stay because the motion or layout depends on it], \"changes\": [3 to 5 subtle, small, concrete changes, each naming one static element and what it becomes; never redesign the room]}.";

/** a look with no words of her own: the structural words neutral, her own words empty */
export const NO_LOOK: ReelLook = {
  describe: "",
  hair: "",
  hairVideo: "",
  figure: "her body shape",
  tattoos: "",
  age: "She is an adult woman.",
};

/** 2 · Neon describes the keyframe with her in it (no face words): the swap's scene. No describe of hers: Neon writes
 *  her as a woman only, and her pictures decide her hair and body. */
export const neonDescribe = (look: ReelLook) =>
  `Look at this picture, a frame from a phone video of a woman. Write ONE paragraph (120 to 180 words) that describes this exact photo so an image model can recreate it from a depth map, but with a different woman in it. Describe precisely: the place and every visible object, wall and floor colours and materials, the light (direction, colour temperature, brightness, where shadows fall), the camera (phone selfie or held by someone, height, angle, how much of her is in frame), her pose, arms and hands, head angle and tilt, her facial expression (mouth, eyes, gaze, eyebrows), and her clothes (garments, colours, fabric, fit). Do NOT describe the original woman's face, hair colour or hairstyle, skin tone or body; ${look.describe ? `instead write that she is ${look.describe}` : "call her only a woman, with no words on her hair or body"}. Reply with only the paragraph, no headings.`;

/** 3 · Neon's second-by-second motion script of the clip as sent */
export const NEON_MOTION = "Watch this video from the first frame to the last. Write a precise, time-stamped MOTION SCRIPT so a video model can copy the motion 1 to 1: one line per beat, like '0.0-1.5 s: ...'. For each beat describe only (a) the camera: where it is, how it moves (pan, tilt, push in, pull out, orbit, handheld shake), what part of her body is in frame and how big; and (b) the woman's movement: her pose, which body parts move and how, head turns, gaze, gestures, steps. Say explicitly what does NOT happen (for example: she stays seated the whole time; she never stands up; the camera never leaves the room). Treat her body as soft and weighted, never rigid. Whenever her breasts or butt are visible in the frame and she moves, they move with her: they bounce and jiggle naturally with each step, turn and shift of weight, follow gravity, and settle a beat after the motion stops. Make this clearly visible and describe it in the script at the moments it happens, matched to how much she actually moves in the reel. Never leave her chest or butt static or stiff while the rest of her is moving. If neither is visible in the frame, leave this out. End with one line 'Overall:' that sums up the shot in one sentence and states the total length. Do not describe her face, hair, body shape, skin or clothes, and do not describe the room's decor. Reply with only the script, no headings.";

/** 3b · Neon picks the better swap take (one click: the choice Claude made by eye on batch b1, in the same order —
 *  her face, her hair, the framing, her clothes, no cleavage, a real photo). The images: the keyframe, her face, then
 *  each take. New wording (RL1); the swap and video prompts below stay the approved ones. */
export const neonJudge = (look: ReelLook, takes: number) =>
  `Image 1 is a frame from a phone video. Image 2 is the face of the woman who must be in it. Images 3 to ${takes + 2} are ${takes} takes of the same photo remade with her in it (take 1 is image 3, take 2 is image 4, and so on). Pick the ONE best take, judged in this order: 1) her face matches image 2 most closely, the same person (eyes, nose, lips, jaw, brows, age); 2) her hair ${look.hair ? `is ${look.hair}` : "matches image 2"}; 3) the framing, pose, camera angle and place match image 1; 4) she wears the clothes of image 1, never plain grey clothes; 5) her chest is covered, no cleavage; 6) it looks like a real phone photo: no text, no extra people, no deformed hands or face. Reply with ONLY a JSON object: {"take": the take's number, "why": "under 15 words"}.`;

/** 4 · the swap (Seedream 5.5 edit): depth map · face · two body pictures */
export const swapPrompt = (look: ReelLook, description: string) =>
  `Image 1 is a depth map of the photo to make (brighter = closer): she follows its pose, framing, camera angle and silhouette exactly, and the room follows its shapes. Image 2 is her face, 1 to 1, and the only face reference. Images 3 and 4 give only ${look.figure}; the grey clothes in them are never worn and never appear, and the white circle only hides a face.${look.hair ? ` Her hair is ${look.hair}.` : ""} The photo: `
  + description.trim()
  + ` ${look.age} Her chest is covered by her clothes, no cleavage. A real phone photo, no text.`;

/** 5 · the video (Wan 3.0 Prime): the motion lock, Neon's script, then her */
export const VIDEO_LOCK = "MOTION CONTROL: @Video1 is the motion reference and the video copies it 1 to 1, frame by frame, from its first frame to its last. The video starts exactly like the first frame of @Video1 (the same camera position, angle, framing and what part of her is in view), not like @Image1; @Image1 only shows how she looks and what she wears. The camera moves exactly as in @Video1 at the same moments: the same pans, tilts, push-ins, pull-backs, orbits, rolls and handheld shake. She does only what the woman in @Video1 does, at the same moments, with the same pose, the same body position and the same gestures. One continuous shot: no cuts, no new places, no new actions, no new poses; she never stands up, sits down, walks or turns unless the woman in @Video1 does. The video ends when @Video1 ends.";
const VIDEO_SCRIPT_JOINT = "\nWhat happens in @Video1, second by second (copy exactly):\n";

export const videoPrompt = (look: ReelLook, motion: string) =>
  VIDEO_LOCK + VIDEO_SCRIPT_JOINT + motion.trim() + "\n" + [
    "Reference the video. Replace the woman in @Video1 with the woman in @Image1, exactly as she looks in @Image1: her face, hair, body shape and the outfit she wears. Replace only the person and her clothes; keep the action, the movement trajectory, the camera, the background layout and the sound of @Video1 completely unchanged.",
    `Her face is locked to @Image1 and @Image2, 1 to 1. @Image3 shows that same face with other expressions; her expressions follow the woman in @Video1.${look.hairVideo ? ` Her hair is ${look.hairVideo}.` : ""}`,
    "Her body keeps exactly the shape and proportions of @Image1 in every frame: the same bust, waist, hips and butt. The clothes never make her smaller.",
    "Her bust moves naturally and visibly with her movements: a soft, realistic bounce and jiggle, weighty and natural, in every frame where her chest is visible.",
    "She wears exactly the clothes she wears in @Image1, in every frame. Nothing of the clothes of the woman in @Video1 remains.",
    look.tattoos ? `Tattoos: ${look.tattoos}; every tattoo of the woman in @Video1 is removed.` : "Every tattoo of the woman in @Video1 is removed.",
    "Her outfit is complete from every angle, also from the side and from behind.",
    "Strictly keep her face, hair, body and outfit the same from the first frame to the last.",
    "@Image1 is a cut-out of her on a transparent background: it shows only her and her clothes, never the place. The place is exactly the place of @Video1: the same room, walls, furniture, objects, colours and light in every frame. Do not restyle, redecorate or change the background.",
    "No captions, text, logos or writing anywhere in the video.",
    "The blurred patches in @Video1 are removed captions: never show them, never show any text; show the scene clean and sharp there.",
    look.age,
  ].join("\n");

/** the look as the run stores it: each field hers, else NO_LOOK's (never another character's words). Pure. */
export function readLook(v: unknown): ReelLook {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  const s = (k: keyof ReelLook) => (typeof o[k] === "string" && (o[k] as string).trim() ? (o[k] as string).trim() : NO_LOOK[k]);
  const hair = s("hair");
  // a hair line given without its video form: the same words, "in every frame"
  const hairVideo = typeof o.hairVideo === "string" && o.hairVideo.trim() ? o.hairVideo.trim() : hair === ARIA_LOOK.hair ? ARIA_LOOK.hairVideo : hair ? `${hair}, in every frame` : "";
  return { describe: s("describe"), hair, hairVideo, figure: s("figure"), tattoos: s("tattoos"), age: s("age") };
}
