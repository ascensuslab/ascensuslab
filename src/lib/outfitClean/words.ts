// OC1 (2026-12-07, Adam) · Clean outfits' readers: the three prompts and their JSON schemas, VERBATIM from the tests of
// 07/12 (`_pinterest-outfits/extraction-test/judge-prompts.md` on Adam's machine: CHOOSE, CHECK v2). Changing a
// word here changes what was tested: re-run the judges first. Pure and client-safe (no imports).
//   CHOOSE  the photo → { view: front | back, bottom, why } — which template (Front / Front + back), and whether the
//           bottom is micro (then GPT Image 2.6 makes it: OC2)
//   CHECK   the photo + one extraction → describe both, then the CLEAR problems only (issues[]), ok, reason
// OC2 (2026-12-07, Adam): the LENGTH prompt is gone with the length check (it called "longer" 6 micro bottoms out of 7).
// OC3 (2026-12-08, Adam): the extraction templates now keep a bag she carries as a SEPARATE product item to the right
//   of the outfit — CHECK no longer flags that bag (accessory_kept: only a bag worn, held or hanging on the clothes); a bag
//   the photo does not show is an invented_item.
// OC4 (2026-12-08, Adam): the issues split into MAJOR (retry) and MINOR (kept, flaws noted) — MAJOR_ISSUES / MINOR_ISSUES.
//   The prompts are unchanged.

export const CHOOSE_SYSTEM = `You look at a photo of an outfit and pick how to extract it as a product image.
view: "back" when the person is shown mostly from behind or three-quarter from behind (the rear or the back of the outfit is visible, often a mirror selfie over the shoulder); "front" when the person is seen from the front or the side, or for a flat-lay or product board. When in doubt between the two, answer "back".
bottom: the lower garment as one of: "micro_shorts" (shorts ending at or just below the crotch), "micro_skirt" (skirt ending at the upper thigh), "mini_dress", "shorts", "skirt", "dress", "pants", "swim_bottom", "none".`;

export const CHECK_SYSTEM = `You check an outfit extraction. Image 1 is the original photo of a woman wearing an outfit. Image 2 is an AI-made product image of that outfit alone on a plain background (one front view, or a front view on the left and a back view on the right).
First describe what you see, then judge. Fill the fields in order:
- photo_outfit: each garment in image 1 (top: straps or strapless or halter or sleeves, neckline; bottom: type; shoes if the feet are visible, else "feet not visible").
- extraction_outfit: the same for image 2.
- photo_bottom_end / extraction_bottom_end: where the shorts, skirt or dress ends on the leg, as worn in image 1 and as it would sit on a body in image 2 (judge from the bottom's height compared with the top's height).
- issues: only problems that are CLEAR at a glance. When unsure, leave it out. Small differences in fabric, texture, wrinkles, light, shade, logos on a cap, and the garment's own rounded 3D volume are fine.
  body_or_mannequin: visible skin, legs, arms, neck, feet or a mannequin stand or body form outside the clothes.
  garment_changed: straps added or removed, strapless became straps, a different neckline, a skirt turned into shorts or the reverse, a different color or print.
  shoes_changed: the shoes are a clearly different type than in the photo.
  invented_item: shoes when the feet are not visible in the photo, added text, a back cutout or a bag the photo does not show.
  accessory_kept: jewelry, a phone or sunglasses in image 2, or a bag worn, held or hanging on the clothes. A bag shown on its own beside the outfit is fine.
- ok: true when issues is empty.
- reason: one short sentence.`;

/** the user message's words around the pictures (CHOOSE: the photo; CHECK: the photo, then the extraction) */
export const CHOOSE_PHOTO_LABEL = "The photo:";
export const CHECK_PHOTO_LABEL = "Image 1, the photo:";
export const CHECK_RESULT_LABEL = "Image 2, the extraction:";

export const VIEWS = ["front", "back"] as const;
export const BOTTOMS = ["micro_shorts", "micro_skirt", "mini_dress", "shorts", "skirt", "dress", "pants", "swim_bottom", "none"] as const;
/** the micro bottoms: GPT Image 2.6 makes their first try (OC2 — Seedream lengthened them 16 times out of 16) */
export const MICRO_BOTTOMS = ["micro_shorts", "micro_skirt", "mini_dress"] as const;
export const BOTTOM_ENDS = ["crotch", "upper_thigh", "mid_thigh", "knee", "below_knee", "ankle", "no_bottom", "not_visible"] as const;
export const ISSUES = ["body_or_mannequin", "garment_changed", "shoes_changed", "invented_item", "accessory_kept"] as const;
/** OC4 (2026-12-08, Adam: "relaunch only on a MAJOR error; a small flaw I redo by hand"). MAJOR = the picture is not the
 *  product (a body or mannequin shows, or the garment itself changed): the one retry, and « To check » if it stays.
 *  MINOR = shoes, an invented item, an accessory kept: no retry, the try is kept as passing with the flaws in its reason.
 *  (CHECK gives about one false alarm in four.) The two lists split ISSUES exactly (the golden checks it). */
export const MAJOR_ISSUES = ["body_or_mannequin", "garment_changed"] as const;
export const MINOR_ISSUES = ["shoes_changed", "invented_item", "accessory_kept"] as const;

export type OutfitView = (typeof VIEWS)[number];
export type OutfitBottom = (typeof BOTTOMS)[number];
export type OutfitIssue = (typeof ISSUES)[number];

const strict = (name: string, properties: Record<string, unknown>) => ({
  type: "json_schema",
  json_schema: { name, strict: true, schema: { type: "object", properties, required: Object.keys(properties), additionalProperties: false } },
});
const en = (values: readonly string[]) => ({ type: "string", enum: [...values] });

/** CHOOSE's answer: { view, bottom, why } */
export const CHOOSE_FORMAT = strict("choice", { view: en(VIEWS), bottom: en(BOTTOMS), why: { type: "string" } });
/** CHECK v2's answer, the fields in the order the prompt fills them */
export const CHECK_FORMAT = strict("check", {
  photo_outfit: { type: "string" },
  extraction_outfit: { type: "string" },
  photo_bottom_end: en(BOTTOM_ENDS),
  extraction_bottom_end: en(BOTTOM_ENDS),
  issues: { type: "array", items: en(ISSUES) },
  ok: { type: "boolean" },
  reason: { type: "string" },
});
