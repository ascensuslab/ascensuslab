import type { PartBox } from "./bodyParts";
export type V2Tab = "body" | "mesh" | "skin" | "steps";
export type MeshMode = "grid" | "pins" | "push";
export type PushTool = "push" | "bloat" | "shrink" | "restore";

/** Consistent polarity: negative = smaller / slimmer / shorter, positive = bigger / fuller / longer */
export type BodyValues = {
  head: number;      // -100..100  (negative = smaller head, positive = bigger head)
  breasts: number;   // -100..100
  waist: number;     // -100..100  (negative = slimmer waist, positive = wider waist)
  buttHips: number;  // -100..100  (negative = smaller, positive = fuller hips/butt)
  thighs: number;    // -100..100
  legs: number;      // -100..100  (negative = shorter, positive = longer)
  arms: number;      // -100..100
  shoulders: number; // -100..100
  neck: number;      // -100..100
  height: number;    // -100..100  (negative = shorter, positive = taller; HT1, heightMap.ts)
};

export type SkinValues = {
  tone: number;      // -100..100 (negative = paler, positive = tanner)
  warmth: number;    // -100..100 (negative = cooler/rosy, positive = golden/warm)
  smooth: number;    // 0..100
  glow: number;      // 0..100
};

export type HealSpot = {
  id: string;
  x: number;  // normalized 0..1
  y: number;  // normalized 0..1
  r: number;  // normalized radius (relative to long side)
  sx: number; // source patch normalized 0..1
  sy: number;
};

/** Deformable localized B-spline mesh cage (outer ring stays locked so edits stay localized) */
export type MeshCage = {
  id: string;
  label: string;
  x0: number; // normalized bounds 0..1
  y0: number;
  x1: number;
  y1: number;
  cols: number; // e.g. 4 (5x5 nodes; outer ring pinned, inner 3x3 draggable)
  rows: number;
  /** MF1: where the points stand on her (meshCage.ts), x per row and column, y per row, rising; absent = the even grid */
  xs?: number[][];
  ys?: number[];
  /** Per-node displacement [dx, dy] in normalized image coords, length = (cols+1)*(rows+1) */
  offsets: Array<[number, number]>;
};

/** Free Pin for Rigid Moving Least Squares warp */
export type WarpPin = {
  id: string;
  x: number;      // rest position 0..1
  y: number;
  tx: number;     // target position 0..1 (equals x,y when locked)
  ty: number;
  locked: boolean;
};

/** Push/Bloat/Shrink brush stroke */
export type PushStroke = {
  tool: PushTool;
  radius: number;   // normalized (relative to long side)
  strength: number; // 0..1
  points: Array<[number, number]>;
};

export type V2Recipe = {
  lockBackground: boolean;
  bgLockStrength: number; // 0..100 (100 = full two-layer foreground-only warp)
  body: BodyValues;
  /** HT1: the band of the picture Height shortens, [top, bottom] 0..1; absent = her legs (heightMap.ts heightBand) */
  heightBand?: [number, number];
  skin: SkinValues;
  heals: HealSpot[];
  cages: MeshCage[];
  pins: WarpPin[];
  strokes: PushStroke[];
};

export const EMPTY_BODY: BodyValues = {
  head: 0,
  breasts: 0,
  waist: 0,
  buttHips: 0,
  thighs: 0,
  legs: 0,
  arms: 0,
  shoulders: 0,
  neck: 0,
  height: 0,
};

export const EMPTY_SKIN: SkinValues = {
  tone: 0,
  warmth: 0,
  smooth: 0,
  glow: 0,
};

export function createEmptyRecipe(): V2Recipe {
  return {
    lockBackground: true,
    bgLockStrength: 100,
    body: { ...EMPTY_BODY },
    skin: { ...EMPTY_SKIN },
    heals: [],
    cages: [],
    pins: [],
    strokes: [],
  };
}

export function isRecipeDirty(r: V2Recipe): boolean {
  for (const v of Object.values(r.body)) if (v !== 0) return true;
  if (r.skin.tone !== 0 || r.skin.warmth !== 0 || r.skin.smooth !== 0 || r.skin.glow !== 0) return true;
  if (r.heals.length > 0 || r.strokes.length > 0) return true;
  if (r.pins.some((p) => !p.locked && (Math.hypot(p.tx - p.x, p.ty - p.y) > 1e-4))) return true;
  if (r.cages.some((c) => c.offsets.some(([dx, dy]) => Math.hypot(dx, dy) > 1e-4))) return true;
  return false;
}

export type Pt = { x: number; y: number; vis: number };

export type BodyAnalysis = {
  width: number;
  height: number;
  maskW: number;
  maskH: number;
  /** Refined hair-inclusive foreground alpha 0..1 (length = maskW * maskH) */
  alpha: Float32Array;
  /** Skin probability 0..1 (face + body skin from multiclass segmenter) */
  skin: Float32Array;
  /** Hair probability 0..1 */
  hair: Float32Array;
  /** Detected pose view */
  view: "front" | "back" | "side" | "closeup";
  /** BP1: the body-part detector's boxes (NudeNet 320n; bodyParts.ts); absent when it could not run */
  parts?: readonly PartBox[];
  /** True when pose landmarks were detected */
  hasPose: boolean;
  /** Normalized key body regions (works for full-body, seated, 3/4 back, AND close-ups!) */
  head: {
    cx: number;
    cy: number;
    rx: number;
    ry: number;
    chinY: number;
    boxLeft: number;
    boxRight: number;
    boxTop: number;
    neckEnd: number;
    hairMinX: number;
    hairMaxX: number;
    hairMinY: number;
    hairMaxY: number;
    /** BP4, from the part map: whether the picture's top edge cuts her head (absent = not known, judged by boxTop) */
    cutTop?: boolean;
  } | null;
  chest: { cx: number; cy: number; rx: number; ry: number; leftCx: number; rightCx: number; facingSide: number } | null;
  waist: { cx: number; cy: number; rx: number; ry: number } | null;
  hips: { cx: number; cy: number; rx: number; ry: number; backBias: number } | null;
  thighs: { left: { cx: number; cy: number; rx: number; ry: number } | null; right: { cx: number; cy: number; rx: number; ry: number } | null };
  /** shoulder → elbow capsules; r = the falloff radius's base, or (fit, BP2) her arm's own half thickness from the part map */
  arms: {
    left: { x0: number; y0: number; x1: number; y1: number; r: number; fit?: boolean } | null;
    right: { x0: number; y0: number; x1: number; y1: number; r: number; fit?: boolean } | null;
  };
  shoulders: { y: number; leftX: number; rightX: number; width: number } | null;
  legsBand: { hipY: number; footY: number } | null;
  neckBand: { chinY: number; shoulderY: number; cx: number; rx: number } | null;
};
