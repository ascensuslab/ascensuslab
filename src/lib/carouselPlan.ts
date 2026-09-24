// The carousel planner (2026-09-24): the source photo → a four-slide scene
// manifest. Moved here from atlas.ts when the call left Atlas chat (GPT-5.6
// Luna, on the user's Atlas key) for OpenRouter / Gemini 3.8 Flash (on the
// app's key — a fraction of a cent per set). The metaprompt is unchanged; the
// reply is now a strict structured output, so the fence-stripping retry of the
// Luna days is gone. The Nano Banana slide edits still run on the user's Atlas
// key — only the planning moved.

import { chatJson } from "@/lib/openrouter";
import { MODELS } from "@/lib/llm-models";

// ── the metaprompt (spec: verbatim, deliberately example-free) ─────────────
export const METAPROMPT = `You are planning a controlled four-slide social-media carousel edit from the attached reference photo of an AI influencer.

Return valid JSON only. No Markdown fences, no commentary, no keys beyond the schema below.

Analysis rules:
- Describe only what is visibly present in the photo.
- Do not guess or state identity, ethnicity, nationality, or any other sensitive personal attribute.
- "anchors" must list 3-8 visible elements that establish scene continuity.
- "continuity_lock" must list the visible facts that must never change across slides.
- If the subject is not clearly an adult, set "adult_confirmed" to false and write all four prompts using only neutral, non-body-emphasizing poses and framing.

JSON schema to fill:
{
  "adult_confirmed": true,
  "subject": {
    "face": "",
    "expression": "",
    "hair": "",
    "body_and_posture": "",
    "wardrobe": "",
    "accessories": [],
    "hands": ""
  },
  "scene": {
    "location_type": "",
    "anchors": [],
    "foreground": "",
    "background": "",
    "lighting": "",
    "weather": "",
    "color": ""
  },
  "camera": {
    "orientation": "",
    "aspect_ratio": "",
    "framing": "",
    "viewpoint": "",
    "lens_character": "",
    "depth_of_field": ""
  },
  "props": [],
  "continuity_lock": [],
  "prompts": {
    "subtle_variation": "",
    "side_profile": "",
    "pose_change": "",
    "back_view": ""
  }
}

Each value under "prompts" must be a complete, standalone instruction for a photorealistic image-editing model that will receive the ORIGINAL photo as its edit input. Write them specifically for this photo, quoting its actual visible subject details, wardrobe, scene anchors, lighting, and camera characteristics. Do not use placeholders or template variables.

Every prompt must explicitly instruct the editing model to preserve:
- Recognizable facial identity and facial proportions
- Apparent age
- Hair color, length, texture, and part
- The subject's actual figure, curves, and proportions exactly as in the source - never slimmed, flattened, or averaged toward a generic body
- Skin appearance and makeup
- Every garment, pattern, fit, tie, and coverage level
- Jewelry and accessories
- Existing props
- Subject scale and placement in the frame
- Location and scene anchors
- Lighting direction and intensity
- Weather and time-of-day appearance
- Camera height, lens character, exposure, crop, and depth of field

Every prompt must explicitly prohibit:
- Identity drift or age changes
- Wardrobe redesign or changed garment coverage
- Added jewelry, added props, or invented objects
- Exaggerated body proportions
- Extra limbs or malformed hands
- Background replacement
- Beauty-filter appearance
- Text, logos, or watermarks

Wording rules for the prompts: use neutral, matter-of-fact photography language. The editing model sees the source photo, so do not verbally re-describe the subject's body or clothing in detail. Refer to clothing only as the complete outfit to keep exactly as shown, without naming garment types, cuts, or coverage. Avoid enumerating individual body areas, except where a slide recipe explicitly directs a specific silhouette emphasis - carry that emphasis into the prompt using the recipe's own terms. State that the subject's figure, curves, and proportions must stay consistent with the source - never slimmed, flattened, or averaged. Express all other preservation requirements as continuity with the source photo rather than as physical descriptions of the subject, and convey flattering presentation through posture, angle, and framing language.

Slide recipes:

1. "subtle_variation": Another frame that appears captured one second later, from the same burst of photographs rather than another photoshoot. Rotate the torso only 10-20 degrees, keep the subject in nearly the same place at the same scale, use a natural hand arrangement different from the original, and make only a single small step of expression change while keeping the same mood.

2. "side_profile": Keep the camera and setting fixed. Rotate the subject's torso and hips approximately 45 degrees into an almost-profile or side/back three-quarter pose while keeping the feet and position nearly unchanged. Turn the head toward the camera so the face remains recognizable, with confident, flattering posture. Arrange the hands naturally for the new pose. Keep the outfit exactly as shown and render a side silhouette true to the source subject's figure, with her heart-shape/pear-shape booty shown fully and roundly, never slimmed or flattened.

3. "pose_change": The subject stays fully in frame in the same location with the same camera setup, but in a clearly different, natural pose from the same session — distinct from the original photo and from every other slide. Choose one relaxed, believable change that fits the visible scene, like a weight shift, a lean or light touch on an existing scene anchor, a step, or a glance with the head turned differently. Keep the face clearly visible and recognizable, the outfit exactly as shown, and body proportions natural and unchanged. Do not add props or move the subject to a different spot in the scene.

4. "back_view": Keep the camera and setting fixed. The subject turns fully away from the camera into a confident, flattering back pose while staying in the same spot at the same scale: weight shifted onto one hip, a slight natural arch of the back, posture that presents her silhouette at its best, looking back at the camera over one shoulder so the recognizable face stays clearly visible. Arrange the arms and hands naturally and gracefully for the turned stance. Keep the outfit exactly as shown from behind with its fit unchanged, and render her figure generously from this angle - show a full, rounded, heart-shape booty silhouette consistent with the source subject's curves, never slimmed or flattened.`;

export type CarouselManifest = {
  adult_confirmed: boolean;
  prompts: Record<string, string>;
  [k: string]: unknown;
};

// The four fired recipes — must match RECIPES in lib/carousels.ts and the
// metaprompt's "prompts" block (near_original/context_cutaway were dropped
// 2026-08-10: the planner writes only what the app actually submits).
export const PROMPT_KEYS = ["subtle_variation", "side_profile", "pose_change", "back_view"] as const;

const S = { type: "string" } as const;
const A = { type: "array", items: { type: "string" } } as const;
const obj = (properties: Record<string, unknown>) => ({
  type: "object",
  additionalProperties: false,
  required: Object.keys(properties),
  properties,
});
// Strict schema mirroring the metaprompt's JSON block, field for field.
const MANIFEST_SCHEMA = obj({
  adult_confirmed: { type: "boolean" },
  subject: obj({ face: S, expression: S, hair: S, body_and_posture: S, wardrobe: S, accessories: A, hands: S }),
  scene: obj({ location_type: S, anchors: A, foreground: S, background: S, lighting: S, weather: S, color: S }),
  camera: obj({ orientation: S, aspect_ratio: S, framing: S, viewpoint: S, lens_character: S, depth_of_field: S }),
  props: A,
  continuity_lock: A,
  prompts: obj(Object.fromEntries(PROMPT_KEYS.map((k) => [k, S]))),
});

export function validManifest(obj: unknown): obj is CarouselManifest {
  if (!obj || typeof obj !== "object") return false;
  const prompts = (obj as { prompts?: unknown }).prompts;
  if (!prompts || typeof prompts !== "object") return false;
  return PROMPT_KEYS.every((k) => {
    const v = (prompts as Record<string, unknown>)[k];
    return typeof v === "string" && v.trim().length > 0;
  });
}

export type PlanResult =
  | { ok: true; manifest: CarouselManifest; usd: number }
  | { ok: false; error: string };

/** One planner call on the app's OpenRouter key (+ one retry when the answer
 *  fails validation — never on a refusal). The photo goes in as a data URI,
 *  exactly as it did for Luna. ~10–30 s. */
export async function planCarousel(sourceDataUri: string): Promise<PlanResult> {
  let lastError = "the planner's manifest failed validation twice";
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await chatJson<CarouselManifest>({
      model: MODELS.carouselPlan,
      temperature: 0.2,
      maxTokens: 6000,
      timeoutMs: 120_000,
      messages: [
        {
          role: "user",
          content: [
            { type: "image_url", image_url: { url: sourceDataUri } },
            { type: "text", text: METAPROMPT },
          ],
        },
      ],
      responseFormat: { name: "carousel_manifest", schema: MANIFEST_SCHEMA },
    });
    if (!r.ok) {
      lastError = r.error;
      if (r.refused || !r.transient) return { ok: false, error: r.error };
      continue;
    }
    if (validManifest(r.data)) return { ok: true, manifest: r.data, usd: r.usage.usd };
    lastError = "the planner's manifest failed validation";
  }
  return { ok: false, error: lastError };
}
