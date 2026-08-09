// Atlas Cloud transport for Carousel v2 — two calls, per the pipeline spec
// (ATLAS_CLOUD_API/CAROUSEL/REALSTAGRAM_PIPELINE.md):
//   1. Luna (openai/gpt-5.6-luna, chat completions) reads the source photo and
//      writes the scene manifest with six prompts (~30 s, one per carousel).
//   2. Nano Banana (google/nano-banana-2/edit-developer, async generateImage)
//      renders one slide per prompt — ALWAYS from the original source image.
// Settling: Atlas HAS webhooks (docs/en/webhooks) — submits carry webhook_url
// when ATLAS_WEBHOOK_BASE_URL is set (prod), and /api/webhooks/atlas settles
// slides the moment they finish. Polling /prediction/{id} remains the local-dev
// path (Atlas requires a public https callback) and the documented fallback.
// Signed output URLs are never logged; settling mirrors them to R2 immediately.
//
// BYOK (Phase Z3): every call takes the CALLER's Atlas key explicitly — there
// is no ambient env key. Routes resolve it per user via atlasKeyStore; keys
// are never logged.

const CHAT_BASE = "https://api.atlascloud.ai/v1";
const IMAGE_BASE = "https://api.atlascloud.ai/api/v1";
const LUNA_MODEL = "openai/gpt-5.6-luna";
const NANO_MODEL = "google/nano-banana-2/edit-developer";

/** Save-time key check: hit an authenticated endpoint with a throwaway id.
 *  ONLY 401/403 mean "bad key" — 404/400/200 all prove the key authenticated.
 *  Network trouble is its own answer (don't store a key we couldn't test). */
export async function validateAtlasKey(key: string): Promise<{ valid: boolean; reason?: string }> {
  let res: Response;
  try {
    res = await fetch(`${IMAGE_BASE}/model/prediction/key-check`, {
      headers: { Authorization: `Bearer ${key}` },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    return { valid: false, reason: "could not reach Atlas Cloud to verify the key — try again" };
  }
  if (res.status === 401 || res.status === 403) {
    return { valid: false, reason: "Atlas rejected this key" };
  }
  return { valid: true };
}

// ── the metaprompt (spec: verbatim, deliberately example-free) ─────────────
const METAPROMPT = `You are planning a controlled four-slide social-media carousel edit from the attached reference photo of an AI influencer.

Return valid JSON only. No Markdown fences, no commentary, no keys beyond the schema below.

Analysis rules:
- Describe only what is visibly present in the photo.
- Do not guess or state identity, ethnicity, nationality, or any other sensitive personal attribute.
- "anchors" must list 3-8 visible elements that establish scene continuity.
- "continuity_lock" must list the visible facts that must never change across slides.
- "safe_context_cutaway" must describe a natural first-person or scenery-only shot built exclusively from elements already visible in this photo.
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
  "safe_context_cutaway": "",
  "prompts": {
    "near_original": "",
    "subtle_variation": "",
    "side_profile": "",
    "context_cutaway": "",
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

1. "near_original": Keep the original body angle, head position, gaze, expression, camera position, crop, and background almost unchanged. Change only the hands and the forearm positions required by them. If the subject holds a prop, retain the exact same prop and move it slightly closer to the torso; otherwise place one hand naturally near the waist and let the other hang comfortably.

2. "subtle_variation": Another frame that appears captured one second later, from the same burst of photographs rather than another photoshoot. Rotate the torso only 10-20 degrees, keep the subject in nearly the same place at the same scale, use a natural hand arrangement different from both the original and the near_original slide, and make only a single small step of expression change while keeping the same mood.

3. "side_profile": Keep the camera and setting fixed. Rotate the subject's torso and hips approximately 45 degrees into an almost-profile or side/back three-quarter pose while keeping the feet and position nearly unchanged. Turn the head toward the camera so the face remains recognizable, with confident, flattering posture. Arrange the hands naturally for the new pose. Keep the outfit exactly as shown and render a side silhouette true to the source subject's figure, with her heart-shape/pear-shape booty shown fully and roundly, never slimmed or flattened.

4. "context_cutaway": If the photo contains a handheld prop, describe a first-person point-of-view shot with one anatomically correct hand holding or using that exact prop, with the recognizable setting behind it. If no prop exists, describe the scenery-only or first-person detail shot from "safe_context_cutaway". Never invent food, drinks, bags, sunglasses, products, vehicles, or any object not visible in the source. Keep the same place, weather, time-of-day appearance, color response, and camera style.

5. "pose_change": The subject stays fully in frame in the same location with the same camera setup, but in a clearly different, natural pose from the same session — distinct from the original photo and from every other slide. Choose one relaxed, believable change that fits the visible scene, like a weight shift, a lean or light touch on an existing scene anchor, a step, or a glance with the head turned differently. Keep the face clearly visible and recognizable, the outfit exactly as shown, and body proportions natural and unchanged. Do not add props or move the subject to a different spot in the scene.

6. "back_view": Keep the camera and setting fixed. The subject turns fully away from the camera into a confident, flattering back pose while staying in the same spot at the same scale: weight shifted onto one hip, a slight natural arch of the back, posture that presents her silhouette at its best, looking back at the camera over one shoulder so the recognizable face stays clearly visible. Arrange the arms and hands naturally and gracefully for the turned stance. Keep the outfit exactly as shown from behind with its fit unchanged, and render her figure generously from this angle - show a full, rounded, heart-shape booty silhouette consistent with the source subject's curves, never slimmed or flattened.`;

const CORRECTIVE_SUFFIX =
  "\n\nYour previous response could not be parsed as JSON matching the required schema. Respond again with valid JSON only: no Markdown fences, no commentary, and every schema field present and non-empty.";

export type LunaManifest = {
  adult_confirmed: boolean;
  prompts: Record<string, string>;
  [k: string]: unknown;
};

/** Fence-strip then parse; on failure take first-{ to last-} and parse that. */
export function parseManifestText(text: string): LunaManifest | null {
  const stripped = text.replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "").trim();
  for (const candidate of [stripped, sliceBraces(stripped)]) {
    if (!candidate) continue;
    try {
      const obj = JSON.parse(candidate);
      if (validManifest(obj)) return obj as LunaManifest;
    } catch { /* try the next form */ }
  }
  return null;
}
function sliceBraces(s: string): string | null {
  const a = s.indexOf("{");
  const b = s.lastIndexOf("}");
  return a >= 0 && b > a ? s.slice(a, b + 1) : null;
}
const PROMPT_KEYS = ["near_original", "subtle_variation", "side_profile", "context_cutaway", "pose_change", "back_view"];
function validManifest(obj: unknown): boolean {
  if (!obj || typeof obj !== "object") return false;
  const prompts = (obj as { prompts?: unknown }).prompts;
  if (!prompts || typeof prompts !== "object") return false;
  return PROMPT_KEYS.every((k) => {
    const v = (prompts as Record<string, unknown>)[k];
    return typeof v === "string" && v.trim().length > 0;
  });
}

export type LunaResult =
  | { ok: true; manifest: LunaManifest }
  | { ok: false; error: string };

/** One Luna call (+ one corrective retry on unparseable JSON). ~30 s. */
export async function lunaAnalyze(key: string, sourceDataUri: string): Promise<LunaResult> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const text = attempt === 0 ? METAPROMPT : METAPROMPT + CORRECTIVE_SUFFIX;
    let res: Response;
    try {
      res = await fetch(`${CHAT_BASE}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify({
          model: LUNA_MODEL,
          max_tokens: 6000,
          temperature: 0.2,
          messages: [{
            role: "user",
            content: [
              { type: "image_url", image_url: { url: sourceDataUri } },
              { type: "text", text },
            ],
          }],
        }),
        signal: AbortSignal.timeout(120_000),
      });
    } catch (e) {
      return { ok: false, error: `luna call failed: ${e instanceof Error ? e.message : String(e)}` };
    }
    const body = await res.text();
    if (!res.ok) return { ok: false, error: `luna ${res.status}: ${body.slice(0, 200)}` };
    let content = "";
    try {
      content = JSON.parse(body)?.choices?.[0]?.message?.content ?? "";
    } catch {
      return { ok: false, error: "luna returned non-JSON envelope" };
    }
    const manifest = parseManifestText(String(content));
    if (manifest) return { ok: true, manifest };
    // else: one corrective retry, then give up
  }
  return { ok: false, error: "luna response failed schema validation twice" };
}

// ── Nano Banana: submit + poll ─────────────────────────────────────────────
export type AtlasSubmit =
  | { ok: true; id: string }
  | { ok: false; error: string; status: number };

export async function submitNano(key: string, args: {
  prompt: string;
  imageDataUri: string;
  aspectRatio: string; // "4:5" | "3:4" | "9:16"
  /** public https callback — when set, Atlas POSTs the terminal event there */
  webhookUrl?: string;
}): Promise<AtlasSubmit> {
  let res: Response;
  try {
    res = await fetch(`${IMAGE_BASE}/model/generateImage`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: NANO_MODEL,
        prompt: args.prompt,
        images: [args.imageDataUri],
        aspect_ratio: args.aspectRatio,
        resolution: "2k",
        enable_sync_mode: false,
        enable_base64_output: false,
        ...(args.webhookUrl ? { webhook_url: args.webhookUrl } : {}),
      }),
      signal: AbortSignal.timeout(120_000),
    });
  } catch (e) {
    return { ok: false, error: `atlas submit failed: ${e instanceof Error ? e.message : String(e)}`, status: 502 };
  }
  const body = await res.text();
  if (!res.ok) return { ok: false, error: `atlas ${res.status}: ${body.slice(0, 300)}`, status: 502 };
  try {
    const id = JSON.parse(body)?.data?.id;
    if (typeof id === "string" && id) return { ok: true, id };
    return { ok: false, error: `atlas returned no prediction id: ${body.slice(0, 200)}`, status: 502 };
  } catch {
    return { ok: false, error: `atlas returned non-JSON: ${body.slice(0, 200)}`, status: 502 };
  }
}

export type AtlasPrediction =
  | { state: "processing" }
  | { state: "done"; url: string; nsfw: boolean }
  | { state: "failed"; error: string }
  | { state: "error"; error: string }; // transient — next tick retries

export async function getPrediction(key: string, id: string): Promise<AtlasPrediction> {
  let res: Response;
  try {
    res = await fetch(`${IMAGE_BASE}/model/prediction/${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${key}` },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
  } catch (e) {
    return { state: "error", error: e instanceof Error ? e.message : String(e) };
  }
  if (!res.ok) return { state: "error", error: `atlas /prediction ${res.status}` };
  let data: {
    status?: string;
    outputs?: string[];
    has_nsfw_contents?: boolean[];
    error?: unknown;
    error_message?: string;
  };
  try {
    data = (await res.json())?.data ?? {};
  } catch {
    return { state: "error", error: "atlas returned non-JSON prediction" };
  }
  switch (data.status) {
    case "completed":
    case "succeeded": {
      const url = data.outputs?.[0];
      if (!url) return { state: "failed", error: "completed with no output" };
      return { state: "done", url, nsfw: data.has_nsfw_contents?.[0] === true };
    }
    case "failed":
      return { state: "failed", error: atlasFailureReason(data) };
    default:
      return { state: "processing" }; // created / processing / unknown
  }
}

/** Atlas puts the human reason in error_message; `error` can be a whole task
 *  object. Surface the sentence, never a JSON blob — it lands on the tile. */
export function atlasFailureReason(data: { error?: unknown; error_message?: string }): string {
  if (data.error_message) return String(data.error_message).slice(0, 300);
  const err = data.error;
  if (err && typeof err === "object") {
    const inner = (err as { error_message?: string; message?: string }).error_message ??
      (err as { message?: string }).message;
    if (inner) return String(inner).slice(0, 300);
    return JSON.stringify(err).slice(0, 200);
  }
  if (err) return String(err).slice(0, 300);
  return "generation failed";
}

/** Server-side: fetch our R2 source and inline it as a data URI (the spec's
 *  input form for both Luna and Nano). ~2 MB images → ~2.7 MB base64. */
export async function fetchAsDataUri(url: string): Promise<{ ok: true; dataUri: string } | { ok: false; error: string }> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
    if (!res.ok) return { ok: false, error: `source fetch ${res.status}` };
    const mime = res.headers.get("content-type")?.split(";")[0] || "image/png";
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength > 15_000_000) return { ok: false, error: "source image too large (15 MB cap)" };
    return { ok: true, dataUri: `data:${mime};base64,${buf.toString("base64")}` };
  } catch (e) {
    return { ok: false, error: `source fetch failed: ${e instanceof Error ? e.message : String(e)}` };
  }
}
