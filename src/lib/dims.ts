// The studio's output-dimension model, shared with /bulk (Phase O): a target
// megapixel count × an aspect ratio × an orientation → /8-aligned width/height.

export const MAX_MP = 16;

// Ratios written portrait-form (w ≤ h); orientation toggle swaps them.
export const RATIOS = [
  { label: "1:1", w: 1, h: 1 },
  { label: "3:4", w: 3, h: 4 },
  { label: "2:3", w: 2, h: 3 },
  { label: "4:5", w: 4, h: 5 },
  { label: "9:16", w: 9, h: 16 },
];

const round8 = (n: number) => Math.max(8, Math.round(n / 8) * 8);

// From target megapixels + ratio + orientation → width/height (multiples of 8).
export function computeDims(
  mp: number,
  ratio: { w: number; h: number },
  portrait: boolean,
) {
  const [rw, rh] = portrait ? [ratio.w, ratio.h] : [ratio.h, ratio.w];
  const area = mp * 1_000_000;
  const r = rw / rh;
  return {
    width: round8(Math.sqrt(area * r)),
    height: round8(Math.sqrt(area / r)),
  };
}
