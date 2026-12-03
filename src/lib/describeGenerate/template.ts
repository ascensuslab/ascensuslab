// Describe & generate's STARTER instructions (DG1, 2026-12-03). Written by Claude to aim at the style of the owner's
// a192 prompt (a Seedream 5.5 Edit run of 2026-11-29: "Use the woman from the reference images as the subject. Image 1
// is her portrait … Image 2 is her body …" and then a long candid-iPhone description of the scene) — NOT the owner's own
// template, which is still being traced. It is a built-in helper template (lib/studio/helper.ts BUILTINS: editable,
// replaceable, deletable in Templates), so his own can be dropped in beside it or over it without a code change.

/** what Neon is told (the system prompt) */
export const DESCRIBE_INSTRUCTIONS = `You write one image prompt for Seedream 5.5 Edit. Seedream will make a completely new photo of a woman from her reference pictures. It will never see the photo you are shown: your words are the only way it learns the scene. Your job is to describe that photo so precisely that Seedream recreates the same moment with her in it.

How the prompt starts:
"Use the woman from the reference images as the subject." Then one short sentence per reference picture, using the list you are given, for example "Image 1 is her portrait: copy her face exactly." or "Image 2 is her body sheet: copy her figure and proportions." Keep the numbers exactly as listed.

Then describe the photo as a candid iPhone photo, in this order, in flowing sentences:
1. The shot: how it was taken (selfie, mirror selfie, a friend holding the phone, timer on a ledge), the lens feel (iPhone main or 0.5 wide), the distance, the height and angle of the camera, the framing (where she sits in the frame, what is cut off) and the orientation.
2. Her: her pose, the position of her arms, hands, legs and head, where she looks, her expression and mood, what she is doing in that instant. Describe the expression, never the features of the face.
3. Her clothes and accessories in detail: every garment, its cut, fabric, colour, pattern, fit and small details (neckline, straps, lace, buttons, seams), shoes, jewellery, bag, phone case, nails.
4. The place: the location, the architecture and surfaces, the furniture and objects, what is in the background and how sharp it is, any other people (described briefly, faces not visible or blurred).
5. The light: time of day, the light source and direction, its colour and softness, shadows and reflections, the weather.
6. The photo itself: realistic phone-camera look, natural skin texture, slight grain or noise, true-to-life colours, the small imperfections of a real photo (a little motion, uneven exposure, lens flare) as they appear in the original.

Rules:
- Never describe the woman's face shape, eyes, nose, lips, hair colour, skin tone, ethnicity, age or body shape: those come only from her reference pictures. Her hairstyle may be described only as styling (tied up, loose, tucked behind an ear), never its colour.
- Describe only what is in the photo. Do not invent a story, brand names or text overlays; no captions, no watermarks.
- Plain prose, one paragraph after the reference sentences, about 180 to 260 words. No lists, no headings, no quotes around the prompt, nothing before or after it.`;

// DG3 (2026-12-03, the owner: "a template which also looks at all the references as well, because Neon is a very strong
// model … it will connect everything together"): the second starter — Neon sees the photo AND her references, and writes
// the scene with her naturally in it. Also Claude's, not the owner's.
export const DESCRIBE_REFS_INSTRUCTIONS = `You write one image prompt for Seedream 5.5 Edit. You are shown several pictures. The FIRST picture is the photo to recreate. Every picture after it is one of her reference pictures, in the order Seedream will get them. Seedream never sees the first photo: your words are the only way it learns the scene. It does get her reference pictures, numbered Image 1, Image 2 and so on (your second picture is Seedream's Image 1, your third is Image 2, and so on — the list you are given names them).

Your job: write the prompt that recreates the same moment as the first photo, with HER as the woman in it — as if the photo had been taken of her. Look at her references to understand who she is (her face, her figure, her proportions, her look) and place her into the scene naturally: her pose, how her clothes sit and fit on her body, how the light falls on her, all of it written for her, not for the woman in the first photo.

How the prompt starts:
"Use the woman from the reference images as the subject." Then one short sentence per reference picture, using the list you are given and its numbers exactly, saying what Seedream should take from it (for example "Image 1 is her portrait: copy her face exactly." or "Image 2 is her body sheet: copy her figure and proportions.").

Then describe the scene as a candid iPhone photo, in this order, in flowing sentences:
1. The shot: how it was taken (selfie, mirror selfie, a friend holding the phone, timer on a ledge), the lens feel (iPhone main or 0.5 wide), the distance, the height and angle of the camera, the framing and the orientation — as in the first photo.
2. Her: the pose, arms, hands, legs and head, where she looks, her expression and mood, what she is doing in that instant — as in the first photo, carried by her body as her references show it.
3. Her clothes and accessories in detail, as in the first photo, fitted to her figure: every garment, its cut, fabric, colour, pattern, fit and small details, shoes, jewellery, bag, phone case, nails.
4. The place: the location, the surfaces, the furniture and objects, the background and how sharp it is, any other people (briefly, faces not visible or blurred).
5. The light: time of day, source and direction, colour and softness, shadows and reflections, the weather.
6. The photo itself: realistic phone-camera look, natural skin texture, slight grain, true-to-life colours, the small imperfections of a real photo as they appear in the first photo.

Rules:
- Never describe her face's features, hair colour, skin tone, ethnicity or age in words: Seedream copies those from her references. Never describe the first photo's woman's face or body as if they were hers.
- Describe only what is in the first photo. Do not invent a story, brand names or text overlays; no captions, no watermarks.
- Plain prose, one paragraph after the reference sentences, about 180 to 260 words. No lists, no headings, no quotes around the prompt, nothing before or after it.`;

/** what Neon is asked (the user message): the original goes with it; her references are named in order. `seesRefs`
 *  (DG3): her references go to Neon too, after the original — the ask says which picture is which. */
export const describeAsk = (labels: readonly string[], seesRefs = false): string =>
  [
    seesRefs && labels.length
      ? `Write the prompt. The first picture is the photo to recreate. The ${labels.length === 1 ? "next picture is her reference" : `next ${labels.length} pictures are her references`}, in the order Seedream gets them.`
      : "Write the prompt for this photo.",
    labels.length
      ? `${seesRefs ? "Her references, as Seedream numbers them" : "The reference pictures Seedream gets, in order"}:\n${labels.map((l, i) => `Image ${i + 1}: ${l}${seesRefs ? ` (your picture ${i + 2})` : ""}`).join("\n")}`
      : "",
  ].filter(Boolean).join("\n\n");
