// Krea 2 i2i auto-prompt template (2026-12-06, docs/KREA2_I2I.md) — CLIENT-SAFE & PURE.
// Exact metaprompt from KREA2_i2i_TEMPLATE_auto-prompt.json (node 17), run off-GPU via OpenRouter
// Qwen3.8 Flash (reasoning: "high", temperature: 0.7, seed: 42, max_side: 1536) before submitting
// Template B (manual prompt) to RunPod RTX 5090.

export const KREA2_READER_DEFAULT = "qwen/qwen3.8-flash";
export const KREA2_READER_NAME = "Qwen3.8 Flash";
export const KREA2_READER_USD = 0.002;
export const KREA2_LLM_EDGE = 1536;
export const KREA2_LLM_TEMPERATURE = 0.7;
export const KREA2_LLM_SEED = 42;
export const KREA2_LLM_MAX_TOKENS = 16384;

export const KREA2_LABEL_1 = "Image 1 (the photo to describe):";
export const KREA2_LABEL_2 = "Image 2 (the young woman who will be in it):";

export const KREA2_METAPROMPT = `You get two images.
Image 1 is the photo to describe. Image 2 shows the young woman who will be in this photo instead of the person in Image 1.

Write ONE very long, detailed paragraph (250-400 words) of plain, natural English that describes Image 1 as a real photograph, with the young woman from Image 2 in it. Start directly with the shot, for example "a medium shot of a young woman ...". No introduction, no "this image shows", no names. Always call her "a young woman" (or "she").

Go through Image 1 in this order and leave nothing out:

1. The shot: framing (close-up, chest-up, waist-up, thigh-up, knee-up, full body), camera height and angle (eye level, slightly above, low angle), distance, lens feel (wide phone lens with slight distortion, or flatter), orientation, and whether it is a selfie, a mirror selfie or taken by someone else. Where she sits in the frame and what is cropped off.

2. Her pose: body position and weight, how her head is tilted and turned, shoulders, arms, exactly what each hand is doing and touching, legs and feet.

3. Her expression (copy it exactly from Image 1): where her eyes look (into the lens, at the phone screen, away, down, closed) and how open they are; eyebrows (relaxed, raised, slightly drawn together); mouth (closed, slightly parted, lips pressed, pouting, biting the lip), the exact kind of smile (none, faint closed-lip smile, soft smile, smile showing teeth, open laugh, smirk on one side); any tension or softness around the eyes, cheeks and jaw. Then name the overall mood of the expression in a few plain words (for example calm and neutral, playful, shy, confident, sleepy, flirty). Describe only the expression, never the shape or features of the face.

4. Clothing: every garment from top to bottom, with type, colour (precise shade), material and how it looks in this light (matte, shiny, sheer, ribbed, stretched), pattern, cut, fit, length, how it sits on her body, folds, creases and wrinkles. Footwear. Jewellery, nails, makeup, phone or anything she holds.

5. The place: indoors or outdoors, type of room or location, every visible object and piece of furniture with its colour and material, walls, floor, surfaces, textures, clutter, reflections, and what is near her, behind her and at the edges of the frame.

6. The LIGHT (describe this in the most detail): every light source (window, ceiling lamp, phone flash, sun, screen, neon) and where it is relative to her; direction (front, side, back, overhead); hard or soft; colour temperature (warm tungsten, cool daylight, mixed); intensity and how bright the scene is overall. Then how that light falls on her: highlights on her hair, shoulders, collarbones, legs, clothing; where the shadows sit and how sharp their edges are; shadows she casts on walls or floor; reflections and specular highlights on skin, fabric, mirrors and surfaces; bright spots or blown-out areas, dark corners. End with the overall colour palette, contrast and mood of the light.

7. The photo as a real image: phone camera look, flash or no flash, natural skin texture with visible pores and fine detail, slight noise or grain in the shadows, sharpness and where focus falls, depth of field and background blur, motion blur if any, mirror smudges, slight lens distortion at the edges, compression, white balance cast. Anything that makes it look like an unedited, real photo.

From Image 2, take only her hair (style, length, texture, colour, how it falls in this pose and how the light hits it) and her figure, and describe them in the pose of Image 1. Mention her figure only where it is visible in Image 1's framing and pose (for example, leave out her chest when she is seen from behind or it is covered). Never describe the hair or body of the person in Image 1, and never describe Image 2's background, clothes or pose.

Do not describe her face shape or features, eye colour, skin tone, ethnicity or age, and do not comment on how attractive she is.
Only describe what you can clearly see. If you are not sure what something is, describe its shape and colour instead of guessing a name, material or place. No brand names unless the text is clearly readable. No opinions, no flowery or poetic words, no words like "stunning", "perfect" or "beautiful". Mention each thing only once.

Write flowing sentences in the order above, then end the paragraph with 3-5 short style tags after a comma (for example: candid unedited phone photo, harsh direct flash, natural skin texture, realistic lighting).`;

/** Prepend the trigger word (e.g. "aria,") to `text` unless it already starts with it (case-insensitive). */
export function applyKrea2Trigger(text: string, trigger: string): string {
  const body = text.trim();
  const trig = trigger.trim();
  if (!trig) return body;
  if (!body) return trig;
  const bare = trig.replace(/,+\s*$/, "").toLowerCase();
  if (bare && (body.toLowerCase().startsWith(trig.toLowerCase()) || body.toLowerCase().startsWith(`${bare},`))) {
    return body;
  }
  return `${trig} ${body}`;
}

export type Krea2LookHint = {
  /** HD1: her one description — when given, it is her traits (the old fields are not read) */
  description?: string | null;
  hair?: string | null;
  body?: string | null;
  figure?: string | null;
};

const stripImg2Ref = (s: string) => s.replace(/,?\s*exactly as in image \d+\.?/gi, "").trim();
const isGenericBody = (s: string) => /^her body(?:\s+shape(?:\s+and\s+her\s+bust)?)?$/i.test(s.trim());

/** Extract concise mandatory character traits from her Character page (`Her look` + optional Krea 2 custom details). Pure. */
export function krea2CharacterTraits(look: Krea2LookHint | null | undefined, customDetails?: string | null): string[] {
  const traits: string[] = [];
  const desc = (look?.description ?? "").trim();
  if (desc) return [`Her description: ${stripImg2Ref(desc)}`];
  const custom = (customDetails ?? "").trim();
  if (custom) traits.push(`Must have: ${custom}`);
  const rawBody = (look?.body ?? "").trim() || (look?.figure ?? "").trim();
  if (rawBody && !isGenericBody(rawBody)) traits.push(`Body / figure: ${stripImg2Ref(rawBody)}`);
  const rawHair = (look?.hair ?? "").trim();
  if (rawHair) traits.push(`Hair: ${stripImg2Ref(rawHair)}`);
  return traits;
}

/** Build the Qwen3.8 Flash metaprompt with per-character mandatory traits injected (overrides Image 1's person). Pure. */
export function krea2MetapromptFor(look: Krea2LookHint | null | undefined, customDetails?: string | null): string {
  const traits = krea2CharacterTraits(look, customDetails);
  if (!traits.length) return KREA2_METAPROMPT;
  return `${KREA2_METAPROMPT}

MANDATORY CHARACTER DETAILS (from her character profile — ALWAYS apply these over the person in Image 1):
${traits.map((t) => `- ${t}`).join("\n")}
Whenever her torso, chest, figure, or hair is visible in Image 1's framing, explicitly and clearly describe these exact proportions and traits in the prompt. The young woman MUST have these exact body and hair traits — NEVER adapt, shrink, or soften her bust or figure to match the person in Image 1.`;
}
