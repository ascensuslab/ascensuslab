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

/** what Neon is asked (the user message): the original goes with it; her references are named in order */
export const describeAsk = (labels: readonly string[]): string =>
  [
    "Write the prompt for this photo.",
    labels.length ? `The reference pictures Seedream gets, in order:\n${labels.map((l, i) => `Image ${i + 1}: ${l}`).join("\n")}` : "",
  ].filter(Boolean).join("\n\n");
