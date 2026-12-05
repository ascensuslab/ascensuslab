// Éditeur vidéo v2 — Retouch (fx) : RÉSUMÉ d'un ClipFx pour le connecteur Claude.
//
// Seules les parties actives apparaissent, avec leurs valeurs différentes du défaut,
// sous les noms snake_case que Claude envoie (FX_RANGES.snake : « even_tone »,
// « bloom_radius », « split_toning.shadow_hue »…), plus `needsAnalysis` quand une
// analyse est nécessaire. Exemple :
//   {body:{waist:24}, grain:{amount:30}, lut:{name:"Kodak 2383", id:"…"}, needsAnalysis:"body"}
// Un fx neutre → null. Une retouche en pause garde son résumé avec `paused: true`
// (Claude sait alors pourquoi rien ne se voit). Module pur.
import { FX_PARTS, type ClipFx, type FxPart } from "../types";
import { fxNeeds, partActive } from "./needs";
import { readFx } from "./normalize";
import { cardActive, cardById } from "./presets";
import { FX_RANGES } from "./ranges";

type Obj = Record<string, unknown>;

/** Valeur d'un chemin pointé (« color.hsl.red.h ») dans un objet, ou undefined. */
function at(o: Obj, path: string[]): unknown {
  let v: unknown = o;
  for (const k of path) {
    if (!v || typeof v !== "object") return undefined;
    v = (v as Obj)[k];
  }
  return v;
}
/** Pose une valeur sous un chemin snake pointé (« split_toning.shadow_hue »). */
function put(o: Obj, snake: string, v: unknown): void {
  const segs = snake.split(".");
  let cur = o;
  for (let i = 0; i < segs.length - 1; i++) {
    const next = cur[segs[i]];
    cur = (next && typeof next === "object" ? next : (cur[segs[i]] = {})) as Obj;
  }
  cur[segs[segs.length - 1]] = v;
}

function summarisePart(part: FxPart, v: Obj): unknown {
  if (part === "lut") {
    const out: Obj = { name: v.name, id: v.id };
    if (typeof v.intensity === "number") out.intensity = v.intensity;
    return out;
  }
  const out: Obj = {};
  for (const s of FX_RANGES) {
    if (s.part !== part) continue;
    const val = at(v, s.path.split(".").slice(1));
    if (val !== undefined && val !== s.def) put(out, s.snake, val);
  }
  if (part === "color" && v.curves) {
    const cv = v.curves as Obj;
    out.curve = typeof cv.preset === "string" ? cv.preset : "custom";
  }
  return out;
}

/** Résumé lisible d'un fx (parties actives, valeurs non par défaut, analyse nécessaire), ou null si neutre. */
export function fxSummary(fx: ClipFx | null | undefined): Record<string, unknown> | null {
  const c = readFx({ fx });
  if (!c) return null;
  const out: Obj = {};
  for (const part of FX_PARTS) {
    const v = c[part] as Obj | undefined;
    if (!v || !partActive(part, v)) continue;
    out[part] = summarisePart(part, v);
  }
  if (!Object.keys(out).length) return null;
  const card = cardById(c.preset);
  if (card && cardActive(c, card)) out.preset = card.id;
  if (c.on === false) out.paused = true;
  // Besoin d'analyse des valeurs elles-mêmes (même en pause : c'est ce qu'il faudra au retour).
  const level = fxNeeds({ ...c, on: true }).level;
  if (level) out.needsAnalysis = level;
  return out;
}
