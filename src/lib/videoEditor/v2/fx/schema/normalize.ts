// Éditeur vidéo v2 — Retouch (fx) : forme CANONIQUE, validation et fusion d'un ClipFx.
//
// Forme enregistrée (canonique) :
//   - seules les valeurs différentes de leur défaut restent (entiers arrondis) ;
//   - une partie dont toutes les valeurs valent le défaut disparaît ({grain:{size:50}}
//     reste : le choix de la personne survit même si amount vaut 0) ;
//   - color.hsl ne garde que les bandes non nulles ; color.split ne garde une teinte
//     que si sa quantité est > 0 ; une courbe identité disparaît ;
//   - lut garde toujours id, name et size ; on:false reste ; v disparaît ;
//   - plus aucune partie → undefined (on et preset seuls ne comptent pas).
//
// Deux modes :
//   - "strict" : Error à message anglais (majuscule, < 120 caractères, sans null,
//     undefined, token, storage ni fetch : explain() du MCP les laisse passer) ;
//   - "lenient" : ne lève jamais ; rabote, jette l'inconnu et l'invalide. Sert aux
//     modèles, au chargement des projets, aux lectures du rendu (readFx) et à
//     l'aperçu Claude.
// Module pur, sans DOM ni Buffer (importé par le serveur via lib/editor-projects.ts).
import {
  FX_PARTS,
  HUE_BANDS,
  MAX_FX_JSON_BYTES,
  type ClipFx,
  type ClipFxPatch,
  type CurvePts,
  type FxCurves,
  type FxLut,
  type FxPart,
  type FxRangeSpec,
  stableStringify,
} from "../types";
import {
  CURVE_CHANNELS,
  CURVE_POINTS_MAX,
  CURVE_POINTS_MIN,
  CURVE_PRESET_IDS,
  FX_PART_LABELS,
  FX_RANGES,
  LUT_ID_PATTERN,
  LUT_NAME_MAX,
  LUT_SIZE_MAX,
  LUT_SIZE_MIN,
  PRESET_ID_PATTERN,
  rangeOf,
} from "./ranges";

export type FxNormalizeMode = "strict" | "lenient";
type Obj = Record<string, unknown>;

const EPS = 1e-6;

// ── Messages (phrases exactes de la spec §3.3) ──────────────────────────

const TOO_LARGE = "Retouch settings are too large.";
const INVALID = "Invalid retouch settings.";
const RESERVED = "This retouch setting is not available yet.";
const CURVE_X = "Curve points must have increasing x values.";
const LUT_ID = "LUT id must be 64 hexadecimal characters.";
const NO_LUT = "Import a LUT first.";

const rangeMsg = (label: string, min: number, max: number) => `${label} must be between ${min} and ${max}.`;
const oneOfMsg = (label: string, values: readonly (string | number)[]) => `${label} must be one of: ${values.join(", ")}.`;
const boolMsg = (label: string) => `${label} must be true or false.`;
const objectMsg = (label: string) => `${label} settings must be an object.`;
/** Chemin montré dans un message : caractères sûrs seulement, longueur bornée (message < 120). */
const unknownMsg = (path: string) => `Unknown retouch setting: ${path.replace(/[^\w.-]/g, "_").slice(0, 60)}.`;

/** Clés réservées à la phase 2 (§19) : refusées en strict, ignorées en lenient. */
const RESERVED_TOP = ["temporal", "plate", "zones"];
const RESERVED_BODY = ["zones", "plate"];

function fail(msg: string): never {
  throw new Error(msg);
}

/** Objet « simple » (littéral ou JSON.parse), jamais un tableau. */
export function isPlainObject(v: unknown): v is Obj {
  if (v === null || typeof v !== "object" || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

/** Longueur UTF-8 d'une chaîne (sans TextEncoder : sûr partout). */
function utf8Length(s: string): number {
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) { n += 4; i++; }
    else n += 3;
  }
  return n;
}
/** Octets du JSON de `v` ; −1 s'il n'est pas sérialisable (cycle, BigInt…). */
function jsonBytes(v: unknown): number {
  try {
    const s = JSON.stringify(v);
    return typeof s === "string" ? utf8Length(s) : -1;
  } catch {
    return -1;
  }
}

// ── Feuilles ────────────────────────────────────────────────────────────

/** Valeur d'une feuille selon sa ligne de FX_RANGES ; undefined = jetée (lenient). */
function leaf(s: FxRangeSpec, v: unknown, strict: boolean): number | boolean | string | undefined {
  switch (s.kind) {
    case "int":
    case "number": {
      const min = s.min ?? -Infinity, max = s.max ?? Infinity;
      if (typeof v !== "number" || !Number.isFinite(v)) {
        if (strict) fail(rangeMsg(s.label, min, max));
        return undefined;
      }
      if (strict && (v < min - EPS || v > max + EPS)) fail(rangeMsg(s.label, min, max));
      let n = Math.min(max, Math.max(min, v));
      if (s.kind === "int") n = Math.round(n);
      return n === 0 ? 0 : n; // jamais de −0
    }
    case "bool":
      if (typeof v !== "boolean") {
        if (strict) fail(boolMsg(s.label));
        return undefined;
      }
      return v;
    case "enum": {
      const values = s.values ?? [];
      if ((typeof v !== "string" && typeof v !== "number") || !values.includes(v)) {
        if (strict) fail(oneOfMsg(s.label, values));
        return undefined;
      }
      return v;
    }
  }
}

/** Lignes des enfants directs d'un groupe (« body » → waist, hips…), dans l'ordre de la table. */
function childSpecs(prefix: string): Map<string, FxRangeSpec> {
  const out = new Map<string, FxRangeSpec>();
  const depth = prefix.split(".").length + 1;
  for (const s of FX_RANGES) {
    const segs = s.path.split(".");
    if (segs.length === depth && s.path.startsWith(`${prefix}.`)) out.set(segs[depth - 1], s);
  }
  return out;
}

const FLAT_PARTS = ["body", "face", "skin", "grain", "film", "detail", "stabilize"] as const;
type FlatPart = (typeof FLAT_PARTS)[number];
const FLAT_SPECS: Record<FlatPart, Map<string, FxRangeSpec>> = {
  body: childSpecs("body"), face: childSpecs("face"), skin: childSpecs("skin"), grain: childSpecs("grain"),
  film: childSpecs("film"), detail: childSpecs("detail"), stabilize: childSpecs("stabilize"),
};
const COLOR_SCALARS = childSpecs("color");
const HSL_SPECS = childSpecs("color.hsl.red"); // h, s, l (identiques pour chaque bande)
const SPLIT_SPECS = childSpecs("color.split");
const LUT_INTENSITY = rangeOf("lut.intensity")!;

/** Groupe plat : clés inconnues d'abord (ordre brut), puis valeurs dans l'ordre de la table. */
function normGroup(specs: Map<string, FxRangeSpec>, raw: unknown, strict: boolean, path: string, label: string, reserved: readonly string[] = [], specFor?: (k: string) => FxRangeSpec | undefined): Obj | undefined {
  if (!isPlainObject(raw)) {
    if (strict) fail(objectMsg(label));
    return undefined;
  }
  if (strict) {
    for (const k of Object.keys(raw)) {
      if (raw[k] === undefined || raw[k] === null) continue;
      if (!specs.has(k)) fail(reserved.includes(k) ? RESERVED : unknownMsg(`${path}.${k}`));
    }
  }
  const out: Obj = {};
  for (const [k, s0] of specs) {
    const v = raw[k];
    if (v === undefined || v === null) continue;
    const s = specFor?.(k) ?? s0;
    const n = leaf(s, v, strict);
    if (n !== undefined && n !== s.def) out[k] = n;
  }
  return Object.keys(out).length ? out : undefined;
}

// ── Couleur : bandes, virage partiel, courbes ───────────────────────────

function normHsl(raw: unknown, strict: boolean): Obj | undefined {
  if (!isPlainObject(raw)) {
    if (strict) fail(objectMsg("Color mix"));
    return undefined;
  }
  if (strict) {
    for (const b of Object.keys(raw)) {
      if (raw[b] === undefined || raw[b] === null) continue;
      if (!(HUE_BANDS as readonly string[]).includes(b)) fail(unknownMsg(`color.hsl.${b}`));
    }
  }
  const out: Obj = {};
  for (const b of HUE_BANDS) {
    const v = raw[b];
    if (v === undefined || v === null) continue;
    const g = normGroup(HSL_SPECS, v, strict, `color.hsl.${b}`, `Color ${b}`, [], (k) => rangeOf(`color.hsl.${b}.${k}`));
    if (g) out[b] = g;
  }
  return Object.keys(out).length ? out : undefined;
}

function normSplit(raw: unknown, strict: boolean): Obj | undefined {
  const g = normGroup(SPLIT_SPECS, raw, strict, "color.split", "Split toning");
  if (!g) return undefined;
  // Une teinte sans quantité ne se voit pas : elle n'est pas gardée.
  if (!((g.shadowSat as number) > 0)) delete g.shadowHue;
  if (!((g.highlightSat as number) > 0)) delete g.highlightHue;
  return Object.keys(g).length ? g : undefined;
}

/** Points d'une courbe : 2..8 paires [x, y] dans [0, 1], x strictement croissants. */
function normPoints(raw: unknown, strict: boolean): CurvePts | undefined {
  if (strict) {
    if (!Array.isArray(raw) || raw.length < CURVE_POINTS_MIN || raw.length > CURVE_POINTS_MAX) fail(rangeMsg("Curve points", CURVE_POINTS_MIN, CURVE_POINTS_MAX));
    const pts: CurvePts = [];
    for (const p of raw) {
      if (!Array.isArray(p) || p.length !== 2 || !p.every((c) => typeof c === "number" && Number.isFinite(c) && c >= -EPS && c <= 1 + EPS)) {
        fail(rangeMsg("Curve point values", 0, 1));
      }
      pts.push([clamp01(p[0]), clamp01(p[1])]);
    }
    for (let i = 1; i < pts.length; i++) if (!(pts[i][0] > pts[i - 1][0])) fail(CURVE_X);
    return pts;
  }
  if (!Array.isArray(raw) || raw.length > 64) return undefined;
  const pts: CurvePts = [];
  for (const p of raw) {
    if (Array.isArray(p) && p.length === 2 && typeof p[0] === "number" && typeof p[1] === "number" && Number.isFinite(p[0]) && Number.isFinite(p[1])) {
      pts.push([clamp01(p[0]), clamp01(p[1])]);
    }
  }
  pts.sort((a, b) => a[0] - b[0]);
  const uniq = pts.filter((p, i) => i === 0 || p[0] > pts[i - 1][0]);
  return uniq.length >= CURVE_POINTS_MIN && uniq.length <= CURVE_POINTS_MAX ? uniq : undefined;
}
function clamp01(v: number): number {
  const n = Math.min(1, Math.max(0, v));
  return n === 0 ? 0 : n;
}

/** Courbe identité : tous les points sur la diagonale, de (0,0) à (1,1). */
export function curveIsIdentity(pts: CurvePts): boolean {
  if (pts.length < 2) return true;
  if (Math.abs(pts[0][0]) > EPS || Math.abs(pts[pts.length - 1][0] - 1) > EPS) return false;
  return pts.every(([x, y]) => Math.abs(x - y) <= EPS);
}

function normCurves(raw: unknown, strict: boolean): FxCurves | undefined {
  if (!isPlainObject(raw)) {
    if (strict) fail(objectMsg("Curve"));
    return undefined;
  }
  const keys = [...CURVE_CHANNELS, "preset"] as string[];
  if (strict) {
    for (const k of Object.keys(raw)) {
      if (raw[k] === undefined || raw[k] === null) continue;
      if (!keys.includes(k)) fail(unknownMsg(`color.curves.${k}`));
    }
  }
  const out: FxCurves = {};
  for (const ch of CURVE_CHANNELS) {
    const v = raw[ch];
    if (v === undefined || v === null) continue;
    const pts = normPoints(v, strict);
    if (pts && !curveIsIdentity(pts)) out[ch] = pts;
  }
  const pr = raw.preset;
  if (pr !== undefined && pr !== null) {
    if (typeof pr === "string" && (CURVE_PRESET_IDS as readonly string[]).includes(pr)) out.preset = pr;
    else if (strict) fail(oneOfMsg("Curve", CURVE_PRESET_IDS));
  }
  // Un repère sans point ne fait rien : la courbe disparaît.
  return CURVE_CHANNELS.some((ch) => out[ch]) ? out : undefined;
}

function normColor(raw: unknown, strict: boolean): Obj | undefined {
  if (!isPlainObject(raw)) {
    if (strict) fail(objectMsg("Color"));
    return undefined;
  }
  if (strict) {
    for (const k of Object.keys(raw)) {
      if (raw[k] === undefined || raw[k] === null) continue;
      if (!COLOR_SCALARS.has(k) && k !== "hsl" && k !== "split" && k !== "curves") fail(unknownMsg(`color.${k}`));
    }
  }
  const scalars: Obj = {};
  for (const k of COLOR_SCALARS.keys()) if (raw[k] !== undefined && raw[k] !== null) scalars[k] = raw[k];
  const out: Obj = normGroup(COLOR_SCALARS, scalars, strict, "color", "Color") ?? {};
  if (raw.hsl !== undefined && raw.hsl !== null) { const h = normHsl(raw.hsl, strict); if (h) out.hsl = h; }
  if (raw.split !== undefined && raw.split !== null) { const s = normSplit(raw.split, strict); if (s) out.split = s; }
  if (raw.curves !== undefined && raw.curves !== null) { const c = normCurves(raw.curves, strict); if (c) out.curves = c; }
  return Object.keys(out).length ? out : undefined;
}

// ── LUT ─────────────────────────────────────────────────────────────────

const LUT_KEYS = ["id", "name", "size", "intensity"];

function normLut(raw: unknown, strict: boolean): FxLut | undefined {
  if (!isPlainObject(raw)) {
    if (strict) fail(objectMsg("LUT"));
    return undefined;
  }
  if (strict) {
    for (const k of Object.keys(raw)) {
      if (raw[k] === undefined || raw[k] === null) continue;
      if (!LUT_KEYS.includes(k)) fail(unknownMsg(`lut.${k}`));
    }
  }
  let id = raw.id;
  if (!strict && typeof id === "string") id = id.trim().toLowerCase();
  if (typeof id !== "string" || !LUT_ID_PATTERN.test(id)) {
    if (strict) fail(LUT_ID);
    return undefined;
  }
  // Nom : caractères de contrôle retirés, espaces aux bords rognés.
  let name = typeof raw.name === "string" ? raw.name.replace(/[\u0000-\u001f\u007f]/g, "").trim() : "";
  if (strict && (typeof raw.name !== "string" || !name || name.length > LUT_NAME_MAX)) fail(`LUT name must be 1 to ${LUT_NAME_MAX} characters long.`);
  if (!name) name = "LUT";
  if (name.length > LUT_NAME_MAX) {
    // Coupe sans séparer une paire de substitution (émoji).
    const cut = /[\ud800-\udbff]/.test(name.charAt(LUT_NAME_MAX - 1)) ? LUT_NAME_MAX - 1 : LUT_NAME_MAX;
    name = name.slice(0, cut);
  }
  const sz = raw.size;
  if (typeof sz !== "number" || !Number.isFinite(sz) || (strict && (sz < LUT_SIZE_MIN - EPS || sz > LUT_SIZE_MAX + EPS))) {
    if (strict) fail(rangeMsg("LUT size", LUT_SIZE_MIN, LUT_SIZE_MAX));
    return undefined;
  }
  const size = Math.round(Math.min(LUT_SIZE_MAX, Math.max(LUT_SIZE_MIN, sz)));
  const out: FxLut = { id, name, size };
  if (raw.intensity !== undefined && raw.intensity !== null) {
    const n = leaf(LUT_INTENSITY, raw.intensity, strict);
    if (n !== undefined && n !== LUT_INTENSITY.def) out.intensity = n as number;
  }
  return out;
}

// ── normalizeFx ─────────────────────────────────────────────────────────

/** Une partie, en forme canonique (undefined = neutre ou invalide). Toujours lenient. */
export function normalizePart(part: FxPart, raw: unknown): ClipFx[FxPart] | undefined {
  try {
    return normPart(part, raw, false) as ClipFx[FxPart] | undefined;
  } catch {
    return undefined;
  }
}

function normPart(part: FxPart, raw: unknown, strict: boolean): Obj | FxLut | undefined {
  switch (part) {
    case "color": return normColor(raw, strict);
    case "lut": return normLut(raw, strict);
    default: return normGroup(FLAT_SPECS[part], raw, strict, part, FX_PART_LABELS[part], part === "body" ? RESERVED_BODY : []);
  }
}

const TOP_KEYS = new Set<string>(["v", "on", "preset", ...FX_PARTS]);

function normalize(raw: unknown, strict: boolean): ClipFx | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (!isPlainObject(raw)) {
    if (strict) fail("Retouch settings must be an object.");
    return undefined;
  }
  if (strict) {
    const n = jsonBytes(raw);
    if (n < 0) fail(INVALID);
    if (n > MAX_FX_JSON_BYTES) fail(TOO_LARGE);
    for (const k of Object.keys(raw)) {
      if (raw[k] === undefined || raw[k] === null) continue;
      if (!TOP_KEYS.has(k)) fail(RESERVED_TOP.includes(k) ? RESERVED : unknownMsg(k));
    }
    if (raw.v !== undefined && raw.v !== null && raw.v !== 1) fail(oneOfMsg("Retouch settings version", [1]));
  }
  const out: Obj = {};
  const on = raw.on;
  if (on !== undefined && on !== null) {
    if (typeof on !== "boolean") { if (strict) fail(boolMsg("Retouch on/off")); }
    else if (on === false) out.on = false;
  }
  const pr = raw.preset;
  if (pr !== undefined && pr !== null) {
    if (typeof pr === "string" && PRESET_ID_PATTERN.test(pr)) out.preset = pr;
    else if (strict) fail("Retouch preset must be a short id (lowercase letters, digits, dashes).");
  }
  let parts = 0;
  for (const part of FX_PARTS) {
    const v = raw[part];
    if (v === undefined || v === null) continue;
    const n = normPart(part, v, strict);
    if (n) { out[part] = n; parts++; }
  }
  if (!parts) return undefined;
  if (strict && jsonBytes(out) > MAX_FX_JSON_BYTES) fail(TOO_LARGE);
  return out as ClipFx;
}

/** Forme canonique d'un ClipFx. "strict" lève une Error lisible ; "lenient" ne lève jamais. */
export function normalizeFx(raw: unknown, mode: FxNormalizeMode): ClipFx | undefined {
  if (mode === "strict") return normalize(raw, true);
  try {
    return normalize(raw, false);
  } catch {
    return undefined;
  }
}

// ── mergeFx ─────────────────────────────────────────────────────────────
// Partie par partie, clé par clé ; null retire (une partie, une bande, une valeur) ;
// undefined = non fourni. hsl fusionné par bande, split clé par clé, courbes
// remplacées en entier. lut {intensity} ne change que l'intensité de la LUT en
// place ; lut {id, name, size, intensity?} la remplace.

function mergeFlat(cur: unknown, patch: Obj): Obj {
  const o: Obj = isPlainObject(cur) ? { ...cur } : {};
  for (const k of Object.keys(patch)) {
    const v = patch[k];
    if (v === undefined) continue;
    if (v === null) delete o[k];
    else o[k] = v;
  }
  return o;
}

function mergeColor(cur: unknown, patch: Obj): Obj {
  const o: Obj = isPlainObject(cur) ? { ...cur } : {};
  for (const k of Object.keys(patch)) {
    const v = patch[k];
    if (v === undefined) continue;
    if (v === null) { delete o[k]; continue; }
    if (k === "hsl" && isPlainObject(v)) {
      const hs: Obj = isPlainObject(o.hsl) ? { ...o.hsl } : {};
      for (const b of Object.keys(v)) {
        const bv = v[b];
        if (bv === undefined) continue;
        if (bv === null) delete hs[b];
        else hs[b] = isPlainObject(bv) ? mergeFlat(hs[b], bv) : bv;
      }
      o.hsl = hs;
    } else if (k === "split" && isPlainObject(v)) {
      o.split = mergeFlat(o.split, v);
    } else {
      o[k] = v; // scalaires, courbes (remplacées en entier), ou valeur invalide que la validation stricte refusera
    }
  }
  return o;
}

/** Applique un patch à un ClipFx (le courant est d'abord relu en lenient), puis valide en strict. */
export function mergeFx(cur: ClipFx | undefined, patch: ClipFxPatch): ClipFx | undefined {
  if (!isPlainObject(patch)) fail("Retouch settings must be an object.");
  const base: Obj = { ...(normalizeFx(cur, "lenient") ?? {}) };
  const out: Obj = { ...base };
  const p = patch as Obj;
  for (const key of Object.keys(p)) {
    const pv = p[key];
    if (pv === undefined) continue;
    if (key === "on" || key === "preset") {
      if (pv === null) delete out[key];
      else out[key] = pv;
      continue;
    }
    if (!(FX_PARTS as readonly string[]).includes(key)) { out[key] = pv; continue; } // refusé par la validation stricte
    if (pv === null) { delete out[key]; continue; }
    if (!isPlainObject(pv)) { out[key] = pv; continue; }
    if (key === "lut") {
      const curLut = base.lut as FxLut | undefined;
      if (pv.id !== undefined && pv.id !== null) out.lut = curLut && curLut.id === pv.id ? mergeFlat(curLut, pv) : { ...pv };
      else if (!curLut) fail(NO_LUT);
      else out.lut = mergeFlat(curLut, pv);
    } else if (key === "color") {
      out.color = mergeColor(base.color, pv);
    } else {
      out[key] = mergeFlat(base[key], pv);
    }
  }
  return normalizeFx(out, "strict");
}

/** Patch qui, fusionné sur N'IMPORTE QUEL fx, donne exactement `next` (null = tout retirer).
 *  Usage : setFx(p, { id, fx: replaceFxPatch(applyCard(readFx(item), card)) }). */
export function replaceFxPatch(next: ClipFx | undefined): ClipFxPatch | null {
  const n = normalizeFx(next, "lenient");
  if (!n) return null;
  const patch: Obj = { on: n.on !== false, preset: n.preset ?? null };
  const full = (specs: Map<string, FxRangeSpec>, v: Obj | undefined): Obj => {
    const o: Obj = {};
    for (const k of specs.keys()) o[k] = v?.[k] ?? null;
    return o;
  };
  for (const part of FX_PARTS) {
    const v = n[part] as Obj | undefined;
    if (!v) { patch[part] = null; continue; }
    if (part === "lut") {
      patch.lut = { ...v, intensity: (v.intensity as number | undefined) ?? LUT_INTENSITY.def };
    } else if (part === "color") {
      const c = full(COLOR_SCALARS, v);
      const hsl = v.hsl as Obj | undefined;
      if (hsl) {
        const h: Obj = {};
        for (const b of HUE_BANDS) h[b] = hsl[b] ? full(HSL_SPECS, hsl[b] as Obj) : null;
        c.hsl = h;
      } else c.hsl = null;
      c.split = v.split ? full(SPLIT_SPECS, v.split as Obj) : null;
      c.curves = v.curves ? JSON.parse(JSON.stringify(v.curves)) : null;
      patch.color = c;
    } else {
      patch[part] = full(FLAT_SPECS[part], v);
    }
  }
  return patch as ClipFxPatch;
}

/** Même rendu (formes canoniques identiques, lenient des deux côtés). */
export function fxEqual(a: unknown, b: unknown): boolean {
  return stableStringify(normalizeFx(a, "lenient") ?? null) === stableStringify(normalizeFx(b, "lenient") ?? null);
}

// ── fxShapeError (serveur) ──────────────────────────────────────────────
// Contrôle STRUCTUREL et tolérant (compatible avec les versions futures) : objet
// simple, JSON ≤ 8 Ko, profondeur ≤ 4, feuilles = nombres finis, chaînes ≤ 100,
// booléens, tableaux ≤ 16 de nombres ou de paires. Les clés inconnues passent
// (les lectures lenient les ignorent) : une sauvegarde n'est jamais bloquée pour
// une question de sens.

const SHAPE_MAX_DEPTH = 4;
const SHAPE_MAX_STRING = 100;
const SHAPE_MAX_ARRAY = 16;

function finiteNumber(v: unknown): boolean {
  return typeof v === "number" && Number.isFinite(v);
}
function shapeLeafOk(v: unknown): boolean {
  if (v === undefined) return true; // absent du JSON
  if (typeof v === "number") return Number.isFinite(v);
  if (typeof v === "string") return v.length <= SHAPE_MAX_STRING;
  if (typeof v === "boolean") return true;
  if (Array.isArray(v)) {
    return v.length <= SHAPE_MAX_ARRAY && v.every((x) => finiteNumber(x) || (Array.isArray(x) && x.length === 2 && finiteNumber(x[0]) && finiteNumber(x[1])));
  }
  return false;
}
function shapeOk(o: Obj, depth: number): boolean {
  if (depth > SHAPE_MAX_DEPTH) return false;
  for (const k of Object.keys(o)) {
    const v = o[k];
    if (isPlainObject(v)) {
      if (!shapeOk(v, depth + 1)) return false;
    } else if (!shapeLeafOk(v)) return false;
  }
  return true;
}

/** Contrôle serveur d'un `fx` de clip : message anglais, ou null si la forme est acceptable. */
export function fxShapeError(raw: unknown): string | null {
  if (!isPlainObject(raw)) return INVALID;
  if (!shapeOk(raw, 1)) return INVALID;
  const n = jsonBytes(raw);
  if (n < 0) return INVALID;
  if (n > MAX_FX_JSON_BYTES) return TOO_LARGE;
  return null;
}

// ── readFx ──────────────────────────────────────────────────────────────

const READ_CACHE = new WeakMap<object, ClipFx | null>();

/** fx d'un clip en forme canonique (lenient), mémorisé par objet fx. Les projets sont
 *  immuables : le résultat est partagé, ne jamais le modifier. */
export function readFx(item: { fx?: unknown } | null | undefined): ClipFx | undefined {
  const raw = item?.fx;
  if (!raw || typeof raw !== "object") return undefined;
  let c = READ_CACHE.get(raw);
  if (c === undefined) {
    c = normalizeFx(raw, "lenient") ?? null;
    READ_CACHE.set(raw, c);
  }
  return c ?? undefined;
}
