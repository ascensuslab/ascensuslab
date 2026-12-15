// The Carousel's 2×2 grid (CB4, 2026-12-02 — the owner, on the grid test: "Let's go with grid 2. It's gonna work."; "you
// need to use 4K"). His template, byte for byte from /mnt/project-files/carousel-recipe/templates/C-grid-2x2.md (copied
// into docs/carousel/C-grid-2x2.md): ONE reading of her picture (Gemini 3.8 Flash, 0.4, the picture at 1536 px, the
// strict "grid_reading" schema: the photo described + four shots) → ONE Nano Banana 2 edit-developer call per grid at
// 4K, 3:4, with [her picture, her face, her bust-up (06; NG1 2026-12-15 — before it her "Bust, clothes grey" extra)] → a plain crop into its four panels (TL, TR, BL,
// BR), each one slide. PURE and client-safe: the built-in's scripts (src/lib/workflows/builtins/scripts/carousel/
// grid-*.js) carry these texts verbatim (builtins.ts pins them to this file), the Studio's bar and the goldens read it.
// The other positions (now · big · moment · pro: src/lib/carousel/prompts.ts) are untouched; they stay at 1k.

/** the reader's prompt (the template's "Reader prompt"), verbatim */
export const GRID_READER = "You plan a 4-photo Instagram carousel from ONE photo of a woman. The four photos are one 2x2 grid that an image model will generate in one go, as a real photo set from the same shoot: the same woman, same outfit, hair and makeup, same location and light — but in each photo she has moved to a different spot in this place and is doing something different, and the camera stands somewhere clearly different.\n\nWrite 4 shots. Each shot is 1–2 sentences: where she is in the location, what she does (natural, playful, sometimes a bit comedic, sometimes sexy and attractive, always flattering), her pose and expression, and where the camera is (side, height, pitch) and the shot size.\n\nThe four shots must differ strongly in: her spot in the location, action, pose, expression, head direction, camera position, camera height, camera side, and shot size. The difference must be obvious even as small thumbnails.\n\nShot sizes (hard rule): not all the same. At least two shots clearly tighter than three-quarter body; at least one genuine close shot (close-up, head-and-shoulders or chest-up); at least one in between (waist-up, thigh-up or three-quarter); at most one full-body; no wide shot where she becomes small. One shot may keep the photo's own framing as an anchor.\n\nPlace: use anything this kind of place has, even if just off-frame in the photo (the sea and sand at a beach, wine, food and the table at a restaurant, the tub, towel and hair dryer in a bathroom, the bed in a bedroom). No other people. No view that needs a side of her or of the place the photo gives no hint of (no back view of a room only seen from the front). Same outfit; only an action that naturally needs it may make her hair or skin wet.\n\nAlso describe the photo. Answer as JSON only, following the schema.";

/** the strict response format's name and schema (the template's SCHEMA, key for key) */
export const GRID_SCHEMA_NAME = "grid_reading";
export const GRID_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["shot", "place", "framing", "keep", "shots"],
  properties: {
    shot: { type: "string", description: "e.g. mirror selfie, photo taken by someone else" },
    place: { type: "string", description: "the kind of place, e.g. 'beach at sunset', 'restaurant table'" },
    framing: { type: "string", description: "the photo's crop and camera height" },
    keep: { type: "array", items: { type: "string" }, description: "outfit pieces, jewellery and the main things of the place that must stay" },
    shots: { type: "array", items: { type: "string" }, minItems: 4, maxItems: 4 },
  },
} as const;

/** the grid prompt's fixed part (the template's first paragraph), verbatim */
export const GRID_BASE = "One image made of a 2x2 grid of four separate photos from the same photoshoot, four equal 3:4 panels, no borders, gaps, frames or text between or on them. All four show the same woman as in image 1, wearing the same outfit, with the same hair and makeup, in the same location and the same light and color grading as image 1; in each panel she is somewhere else in that location doing something else, shot from a clearly different camera position. Image roles: image 1 is the photoshoot's reference: take the woman, her outfit, the location and every object in it, the light and the color grading from image 1. Image 2 is strictly her face identity reference, showing her face from several angles and expressions: use it only to make her face match that identity in every panel, and completely ignore its backgrounds, clothing, poses, lighting, framing and grid layout. Image 3 is strictly a body reference of the same woman: use it only for her body shape and bust size; its clothes, background, pose, lighting and framing never appear in the output. Keep her face identity and her body proportions exactly the same in all four panels — breast size, waist, hip width and butt size must match images 1 and 3 and must not be reduced or reshaped. Each panel must look like a real, unedited phone photo: no other people, no text.";
/** the panels in slide order (the crop's order: top-left, top-right, bottom-left, bottom-right) */
export const GRID_PANELS = ["Top-left", "Top-right", "Bottom-left", "Bottom-right"] as const;

/** one grid = four slides; at most three grids a carousel */
export const GRID_SLIDES = 4;
export const GRID_MAX = 3;
/** the grid's call: Nano Banana 2 edit-developer at 4k (the owner: "keep 1k only the 2x2 is 4k"), 3:4 */
export const GRID_MODEL = "google/nano-banana-2/edit-developer";
export const GRID_RESOLUTION = "4k";
export const GRID_ASPECT = "3:4";
/** a 4k grid on the user's Atlas key (the list's 4K row) — the price until the dry run answers */
export const CAROUSEL_GRID_USD = 0.056;
/** the grid's own reading (one LLM call per run with a grid) — an estimate */
export const GRID_READ_USD = 0.004;

/** the reader's answer, checked */
export type GridReading = { shot: string; place: string; framing: string; keep: string[]; shots: [string, string, string, string] };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** the reader's JSON → the reading, or why it is the wrong shape. Pure. */
export function checkGridReading(v: unknown): { reading: GridReading } | { error: string } {
  if (!isObj(v)) return { error: "the answer is not a JSON object" };
  for (const k of ["shot", "place", "framing"]) if (typeof v[k] !== "string") return { error: `${k} is not a string` };
  if (!Array.isArray(v.keep) || !v.keep.every((x) => typeof x === "string")) return { error: "keep is not a list of strings" };
  const shots = Array.isArray(v.shots) ? v.shots.filter((x): x is string => typeof x === "string" && !!x.trim()) : [];
  if (shots.length !== 4) return { error: `the reader gave ${shots.length} shots, not 4` };
  return { reading: { shot: v.shot as string, place: v.place as string, framing: v.framing as string, keep: [...(v.keep as string[])], shots: shots as GridReading["shots"] } };
}

const rstripDots = (s: string) => s.trim().replace(/\.+$/, "");
/** the grid prompt: GRID_BASE, a blank line, "Image 1: {shot}, {place}, {framing}. Keep these details from image 1 in
 *  every panel: {keep…}." ({keep…} = keep joined with "; "; a field's own closing dot dropped before the template's;
 *  no keep → that sentence left out), a blank line, then the four panels' lines in order, joined with "\n". Pure. */
export function gridPrompt(r: GridReading): string {
  const keep = r.keep.map((k) => k.trim()).filter(Boolean);
  const image1 = `Image 1: ${r.shot.trim()}, ${r.place.trim()}, ${rstripDots(r.framing)}.` + (keep.length ? ` Keep these details from image 1 in every panel: ${rstripDots(keep.join("; "))}.` : "");
  const panels = GRID_PANELS.map((p, i) => `${p} panel: ${r.shots[i].trim()}`).join("\n");
  return `${GRID_BASE}\n\n${image1}\n\n${panels}`;
}

/** the grid's request, in the template's key order (generateImage; the run core sends the same keys and values in the
 *  model's schema order, as it does a slide's) */
export function gridRequestBody(prompt: string, images: string[]): Obj {
  return {
    model: GRID_MODEL,
    prompt,
    images,
    resolution: GRID_RESOLUTION,
    aspect_ratio: GRID_ASPECT,
    seed: -1,
    top_p: 0.95,
    temperature: 1,
    thinking_level: "default",
    enable_sync_mode: false,
    enable_web_search: false,
    enable_base64_output: false,
  };
}

export type CropBox = { left: number; top: number; width: number; height: number };
/** the crop rule: a plain crop into four equal panels, nothing else — width floor(W/2), height floor(H/2); the left /
 *  top panels at 0, the right / bottom ones flush with the far edge (W − width, H − height: an odd middle column or row,
 *  the seam, is the one left out). Order: TL, TR, BL, BR (3584×4800 → 4 × 1792×2400). Pure. */
export function gridCrops(W: number, H: number): CropBox[] {
  const width = Math.floor(W / 2);
  const height = Math.floor(H / 2);
  if (width < 1 || height < 1) return [];
  const xs = [0, W - width];
  const ys = [0, H - height];
  return [
    { left: xs[0], top: ys[0], width, height },
    { left: xs[1], top: ys[0], width, height },
    { left: xs[0], top: ys[1], width, height },
    { left: xs[1], top: ys[1], width, height },
  ];
}
