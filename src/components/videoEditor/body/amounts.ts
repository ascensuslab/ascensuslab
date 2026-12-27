/**
 * VB1 (2026-12-22) — the video editor's Body amounts as the photo editor's: same names on the sliders, same strength. The
 * clip keeps them in the retouch engine's own signs (fx/types.ts: "+" = smaller head, slimmer waist, …). Pure.
 */
import { buildDisplacementField, type FieldGrid } from "@/components/lightbox/retouch/v2/warpEngine";
import { createEmptyRecipe, type BodyAnalysis, type BodyValues, type V2Recipe } from "@/components/lightbox/retouch/v2/types";
import type { ClipFx, FxBody } from "@/lib/videoEditor/v2/fx/types";
import type { Zones } from "./steady";

const EMPTY = new Float32Array(0);

/** negative = smaller / slimmer / shorter, as on every slider */
export function amountsOf(b: FxBody | undefined): { body: Partial<BodyValues>; belly: number } {
  const v = (k: keyof FxBody, sign: 1 | -1) => (b?.[k] ?? 0) * sign || 0;
  return {
    body: {
      head: v("head", -1),
      neck: v("neck", 1),
      shoulders: v("shoulders", -1),
      breasts: v("breasts", 1),
      waist: v("waist", -1),
      buttHips: v("hips", 1),
      arms: v("arms", -1),
      thighs: v("thighs", -1),
      legs: v("legs", 1),
    },
    belly: v("belly", -1),
  };
}

export const hasBody = (fx: ClipFx | null | undefined): boolean => {
  if (!fx || fx.on === false || !fx.body) return false;
  const { body, belly } = amountsOf(fx.body);
  return belly !== 0 || Object.values(body).some((v) => v !== 0);
};

/** the clip's retouch without the body: what the retouch engine still does (face, skin) */
export function withoutBody(fx: ClipFx | undefined): ClipFx | undefined {
  if (!fx?.body) return fx;
  const rest = { ...fx };
  delete rest.body;
  return rest;
}

/** how the pixels of one frame move (the photo editor's field, warpEngine.ts) */
export function fieldOf(b: FxBody | undefined, z: Zones, w: number, h: number): FieldGrid {
  const { body, belly } = amountsOf(b);
  const recipe: V2Recipe = createEmptyRecipe();
  Object.assign(recipe.body, body);
  const a: BodyAnalysis = { ...z, alpha: EMPTY, skin: EMPTY, hair: EMPTY };
  const field = buildDisplacementField(recipe, a, w, h, 128);
  if (!belly || !z.waist) return field;
  // the photo editor has no Belly: her waist's own move, lower down, between her waist and her hips
  const low = z.hips ? { cx: (z.waist.cx + z.hips.cx) / 2, cy: (z.waist.cy + z.hips.cy) / 2, rx: (z.waist.rx + z.hips.rx) / 2, ry: z.waist.ry * 0.9 } : { ...z.waist, cy: z.waist.cy + z.waist.ry * 0.7 };
  const only = createEmptyRecipe();
  only.body.waist = belly * 0.8;
  const more = buildDisplacementField(only, { ...a, waist: low }, w, h, 128);
  // nothing else moved: the first field is the empty 2 × 2
  if (field.data.length !== more.data.length) return more;
  for (let i = 0; i < field.data.length; i++) field.data[i] += more.data[i];
  return field;
}
