// The settings Claude (or a person) hands the local editor, as plain JSON — turned into the app's own V2Recipe
// (components/lightbox/retouch/v2/types.ts: the very recipe the Edit panel builds with its sliders and its mesh).
// Pure: no browser, no engine. Tested by `npm run edit-local:test`.
//
//   {
//     "body":  { "waist": -30, "buttHips": 15 },          // -100..100, negative = smaller / slimmer / shorter
//     "skin":  { "tone": 10, "warmth": 5, "smooth": 40, "glow": 15 },
//     "mesh":  [{ "box": [0.30, 0.30, 0.70, 0.60], "moves": [{ "col": 2, "row": 2, "dx": -0.01, "dy": 0 }] }],
//     "pins":  [{ "x": 0.4, "y": 0.5, "tx": 0.39, "ty": 0.5 }],
//     "strokes": [{ "tool": "shrink", "radius": 0.06, "strength": 0.6, "points": [[0.5, 0.5], [0.52, 0.5]] }],
//     "heals": [{ "x": 0.5, "y": 0.4, "r": 0.02, "sx": 0.55, "sy": 0.4 }],
//     "zones": { "head": { … } },                         // the detected zones, replaced (see `analyze`)
//     "lockBackground": true, "bgLockStrength": 100
//   }
//
// Every position is a fraction of the picture: x / y 0..1 from the top-left, r / radius a fraction of the long side.

import {
  createEmptyRecipe,
  EMPTY_BODY,
  EMPTY_SKIN,
  type BodyAnalysis,
  type BodyValues,
  type MeshCage,
  type PushStroke,
  type PushTool,
  type SkinValues,
  type V2Recipe,
} from "@/components/lightbox/retouch/v2/types";

export type MeshMove = { col: number; row: number; dx: number; dy: number };
export type MeshSpec = {
  /** the cage's box [x0, y0, x1, y1]; its edge stays still, so the change blends into the rest */
  box: [number, number, number, number];
  /** nodes across / down (default 4 = a 5 × 5 grid, 3 × 3 of them movable) */
  cols?: number;
  rows?: number;
  label?: string;
  /** an interior node (1..cols-1, 1..rows-1) moved by dx / dy — fractions of the picture's width / height (+x right, +y down) */
  moves?: MeshMove[];
  /** or every node's [dx, dy] (row by row, (cols+1)*(rows+1) of them): what the app itself keeps */
  offsets?: Array<[number, number]>;
};
export type PinSpec = { x: number; y: number; tx: number; ty: number; locked?: boolean };
export type HealSpec = { x: number; y: number; r: number; sx: number; sy: number };
export type ZoneKey = "head" | "chest" | "waist" | "hips" | "thighs" | "arms" | "shoulders" | "legsBand" | "neckBand";
export type ZoneOverrides = Partial<Pick<BodyAnalysis, ZoneKey>>;

export type RecipeSpec = {
  body?: Partial<BodyValues>;
  skin?: Partial<SkinValues>;
  mesh?: MeshSpec[];
  /** the app's own cages, as the editor's "Copy settings" writes them (same as `mesh` with a box / offsets) */
  cages?: MeshCage[];
  pins?: PinSpec[];
  strokes?: PushStroke[];
  heals?: HealSpec[];
  zones?: ZoneOverrides;
  lockBackground?: boolean;
  bgLockStrength?: number;
};

export type ParsedRecipe = { recipe: V2Recipe; zones: ZoneOverrides };

const BODY_KEYS = Object.keys(EMPTY_BODY) as Array<keyof BodyValues>;
const SKIN_KEYS = Object.keys(EMPTY_SKIN) as Array<keyof SkinValues>;
const ZONE_KEYS: ZoneKey[] = ["head", "chest", "waist", "hips", "thighs", "arms", "shoulders", "legsBand", "neckBand"];
const TOP_KEYS = ["body", "skin", "mesh", "cages", "pins", "strokes", "heals", "zones", "lockBackground", "bgLockStrength"];
const PUSH_TOOLS: PushTool[] = ["push", "bloat", "shrink", "restore"];
/** the words people use for the app's names */
const BODY_ALIASES: Record<string, keyof BodyValues> = {
  hips: "buttHips",
  hip: "buttHips",
  butt: "buttHips",
  bust: "breasts",
  chest: "breasts",
  boobs: "breasts",
  thigh: "thighs",
  leg: "legs",
  arm: "arms",
  shoulder: "shoulders",
};

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function num(v: unknown, path: string, min: number, max: number): number {
  if (typeof v !== "number" || !Number.isFinite(v)) throw new Error(`${path}: a number is needed (got ${JSON.stringify(v)})`);
  if (v < min || v > max) throw new Error(`${path}: ${v} is outside ${min}..${max}`);
  return v;
}

function unknownKey(path: string, key: string, known: readonly string[]): never {
  const near = known.find((k) => k.toLowerCase().startsWith(key.toLowerCase().slice(0, 3)));
  throw new Error(`${path}: "${key}" is not a setting${near ? ` (did you mean "${near}"?)` : ""}. Known: ${known.join(", ")}`);
}

function parseBody(raw: unknown): BodyValues {
  const out = { ...EMPTY_BODY };
  if (raw === undefined) return out;
  if (!isObj(raw)) throw new Error("body: an object is needed, e.g. { \"waist\": -30 }");
  for (const [k, v] of Object.entries(raw)) {
    const key = (BODY_KEYS as string[]).includes(k) ? (k as keyof BodyValues) : BODY_ALIASES[k.toLowerCase()];
    if (!key) unknownKey("body", k, BODY_KEYS);
    out[key] = num(v, `body.${k}`, -100, 100);
  }
  return out;
}

function parseSkin(raw: unknown): SkinValues {
  const out = { ...EMPTY_SKIN };
  if (raw === undefined) return out;
  if (!isObj(raw)) throw new Error("skin: an object is needed, e.g. { \"smooth\": 40 }");
  for (const [k, v] of Object.entries(raw)) {
    if (!(SKIN_KEYS as string[]).includes(k)) unknownKey("skin", k, SKIN_KEYS);
    const key = k as keyof SkinValues;
    out[key] = num(v, `skin.${k}`, key === "smooth" || key === "glow" ? 0 : -100, 100);
  }
  return out;
}

function meshId(i: number): string {
  return `cage-${i + 1}`;
}

function parseMesh(raw: unknown, name: "mesh" | "cages", from = 0): MeshCage[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) throw new Error(`${name}: a list of cages is needed`);
  return raw.map((m0, k): MeshCage => {
    const i = from + k;
    const p = `${name}[${k}]`;
    if (!isObj(m0)) throw new Error(`${p}: an object is needed`);
    // a cage as the app keeps it (x0 y0 x1 y1) is the same cage with a box
    const m: Record<string, unknown> = name === "cages" && m0.box === undefined ? { ...m0, box: [m0.x0, m0.y0, m0.x1, m0.y1] } : m0;
    for (const key of name === "cages" ? ["id", "x0", "y0", "x1", "y1"] : []) delete m[key];
    for (const k of Object.keys(m)) if (!["box", "cols", "rows", "label", "moves", "offsets"].includes(k)) unknownKey(p, k, ["box", "cols", "rows", "label", "moves", "offsets"]);
    const box = m.box;
    if (!Array.isArray(box) || box.length !== 4) throw new Error(`${p}.box: [x0, y0, x1, y1] is needed`);
    const [x0, y0, x1, y1] = box.map((v, j) => num(v, `${p}.box[${j}]`, 0, 1));
    const cols = m.cols === undefined ? 4 : Math.round(num(m.cols, `${p}.cols`, 2, 12));
    const rows = m.rows === undefined ? 4 : Math.round(num(m.rows, `${p}.rows`, 2, 12));
    // the app's own limits (makeCage): the box is at least 0.1 across and inside 0.02..0.98
    const cx0 = Math.max(0.02, Math.min(0.88, Math.min(x0, x1)));
    const cy0 = Math.max(0.02, Math.min(0.88, Math.min(y0, y1)));
    const cx1 = Math.max(cx0 + 0.1, Math.min(0.98, Math.max(x0, x1)));
    const cy1 = Math.max(cy0 + 0.1, Math.min(0.98, Math.max(y0, y1)));
    const count = (cols + 1) * (rows + 1);
    let offsets: Array<[number, number]> = Array.from({ length: count }, () => [0, 0] as [number, number]);
    if (m.offsets !== undefined) {
      if (!Array.isArray(m.offsets) || m.offsets.length !== count) throw new Error(`${p}.offsets: ${count} pairs [dx, dy] are needed (${cols + 1} × ${rows + 1})`);
      offsets = m.offsets.map((o, j) => {
        if (!Array.isArray(o) || o.length !== 2) throw new Error(`${p}.offsets[${j}]: [dx, dy] is needed`);
        return [num(o[0], `${p}.offsets[${j}][0]`, -0.5, 0.5), num(o[1], `${p}.offsets[${j}][1]`, -0.5, 0.5)];
      });
    }
    if (m.moves !== undefined) {
      if (!Array.isArray(m.moves)) throw new Error(`${p}.moves: a list is needed`);
      m.moves.forEach((mv, j) => {
        const q = `${p}.moves[${j}]`;
        if (!isObj(mv)) throw new Error(`${q}: { col, row, dx, dy } is needed`);
        const col = Math.round(num(mv.col, `${q}.col`, 1, cols - 1));
        const row = Math.round(num(mv.row, `${q}.row`, 1, rows - 1));
        offsets[row * (cols + 1) + col] = [num(mv.dx, `${q}.dx`, -0.5, 0.5), num(mv.dy, `${q}.dy`, -0.5, 0.5)];
      });
    }
    return {
      id: meshId(i),
      label: typeof m.label === "string" ? m.label : `Mesh ${i + 1}`,
      x0: cx0,
      y0: cy0,
      x1: cx1,
      y1: cy1,
      cols,
      rows,
      offsets,
    };
  });
}

function parsePins(raw: unknown): V2Recipe["pins"] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) throw new Error("pins: a list is needed");
  return raw.map((p, i) => {
    const q = `pins[${i}]`;
    if (!isObj(p)) throw new Error(`${q}: { x, y, tx, ty } is needed`);
    const x = num(p.x, `${q}.x`, 0, 1);
    const y = num(p.y, `${q}.y`, 0, 1);
    const locked = p.locked === true;
    return {
      id: `pin-${i + 1}`,
      x,
      y,
      tx: locked ? x : num(p.tx, `${q}.tx`, 0, 1),
      ty: locked ? y : num(p.ty, `${q}.ty`, 0, 1),
      locked,
    };
  });
}

function parseStrokes(raw: unknown): PushStroke[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) throw new Error("strokes: a list is needed");
  return raw.map((s, i) => {
    const q = `strokes[${i}]`;
    if (!isObj(s)) throw new Error(`${q}: { tool, radius, strength, points } is needed`);
    if (!PUSH_TOOLS.includes(s.tool as PushTool)) throw new Error(`${q}.tool: one of ${PUSH_TOOLS.join(", ")}`);
    if (!Array.isArray(s.points) || s.points.length < 1) throw new Error(`${q}.points: [[x, y], …] is needed`);
    return {
      tool: s.tool as PushTool,
      radius: num(s.radius, `${q}.radius`, 0.005, 0.5),
      strength: num(s.strength, `${q}.strength`, 0, 1),
      points: s.points.map((pt, j): [number, number] => {
        if (!Array.isArray(pt) || pt.length !== 2) throw new Error(`${q}.points[${j}]: [x, y] is needed`);
        return [num(pt[0], `${q}.points[${j}][0]`, 0, 1), num(pt[1], `${q}.points[${j}][1]`, 0, 1)];
      }),
    };
  });
}

function parseHeals(raw: unknown): V2Recipe["heals"] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) throw new Error("heals: a list is needed");
  if (raw.length > 24) throw new Error("heals: at most 24 spots");
  return raw.map((h, i) => {
    const q = `heals[${i}]`;
    if (!isObj(h)) throw new Error(`${q}: { x, y, r, sx, sy } is needed`);
    return {
      id: `heal-${i + 1}`,
      x: num(h.x, `${q}.x`, 0, 1),
      y: num(h.y, `${q}.y`, 0, 1),
      r: num(h.r, `${q}.r`, 0.002, 0.2),
      sx: num(h.sx, `${q}.sx`, 0, 1),
      sy: num(h.sy, `${q}.sy`, 0, 1),
    };
  });
}

function parseZones(raw: unknown): ZoneOverrides {
  if (raw === undefined) return {};
  if (!isObj(raw)) throw new Error("zones: an object is needed");
  for (const k of Object.keys(raw)) if (!ZONE_KEYS.includes(k as ZoneKey)) unknownKey("zones", k, ZONE_KEYS);
  // the shapes are the ones `analyze` prints; they are taken as given
  return raw as ZoneOverrides;
}

/** a spec (parsed JSON, or what the command line built) → the app's recipe; throws a plain sentence on a mistake */
export function parseRecipe(spec: unknown): ParsedRecipe {
  if (spec === undefined || spec === null) spec = {};
  if (!isObj(spec)) throw new Error("the settings must be a JSON object");
  // a key starting with "_" is a note for people ("_comment"), never a setting
  for (const k of Object.keys(spec)) if (!k.startsWith("_") && !TOP_KEYS.includes(k)) unknownKey("settings", k, TOP_KEYS);
  const r = createEmptyRecipe();
  r.body = parseBody(spec.body);
  r.skin = parseSkin(spec.skin);
  r.cages = [...parseMesh(spec.cages, "cages"), ...parseMesh(spec.mesh, "mesh", Array.isArray(spec.cages) ? spec.cages.length : 0)];
  r.pins = parsePins(spec.pins);
  r.strokes = parseStrokes(spec.strokes);
  r.heals = parseHeals(spec.heals);
  if (spec.lockBackground !== undefined) {
    if (typeof spec.lockBackground !== "boolean") throw new Error("lockBackground: true or false");
    r.lockBackground = spec.lockBackground;
  }
  if (spec.bgLockStrength !== undefined) r.bgLockStrength = num(spec.bgLockStrength, "bgLockStrength", 0, 100);
  return { recipe: r, zones: parseZones(spec.zones) };
}

/** does the recipe move any pixel's place (body, mesh, pins, strokes)? then the background plate matters */
export function warps(r: V2Recipe): boolean {
  return (
    Object.values(r.body).some((v) => v !== 0) ||
    r.cages.some((c) => c.offsets.some(([dx, dy]) => Math.hypot(dx, dy) > 1e-4)) ||
    r.pins.some((p) => !p.locked && Math.hypot(p.tx - p.x, p.ty - p.y) > 1e-4) ||
    r.strokes.length > 0
  );
}

/** "waist=-30,buttHips=15" → { waist: -30, buttHips: 15 } (the command line's --body / --skin) */
export function parsePairs(text: string, what: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const part of text.split(/[,\s]+/).filter(Boolean)) {
    const m = /^([A-Za-z]+)[=:](-?\d+(?:\.\d+)?)$/.exec(part);
    if (!m) throw new Error(`${what}: "${part}" should look like waist=-30`);
    out[m[1]] = Number(m[2]);
  }
  return out;
}
