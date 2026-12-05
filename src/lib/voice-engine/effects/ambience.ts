// Phone-like realism of voice notes. A real voice note does not sound "studio": there is the room around, a little
// movement, sometimes a TV or music far away, and the sound of a phone microphone. Here:
//   - a LIBRARY of ambiences generated once with ElevenLabs sound effects (descriptions written to sound "recorded on a
//     phone"), several takes of each, kept in the store (manifest `voices/ambience.json`; the catalogue of places is
//     src/effects/ambience-catalog.ts, the production takes are listed in data/ambience-takes.json and copied into a
//     host store by scripts/import-ambience.ts);
//   - the MIXER (src/effects/mix-args.ts + src/effects/mixer.ts, ffmpeg) puts the voice in front, the ambience under
//     it, the chosen backgrounds, phone handling at the start and the end, and colours everything like a phone mic in
//     the chosen room.
// Each voice note: a random version and a random start point, so that two notes never sound the same.
// Every value here is part of the reference setup.

import {
  AMBIENCES, EFFECT_DISTANCES, EFFECT_FILTERS, EFFECT_SPACES, ambienceDef, ambienceOptions, layerLufs, layerOffset,
  type AmbienceKind,
} from "./ambience-catalog";

// The catalogue (places, backgrounds, one-off sounds, acoustics, levels) lives in src/effects/ambience-catalog.ts.
export * from "./ambience-catalog";

/** Audio effects, as in ElevenLabs' app: Filter, Noise, Space, Distance. Filter / Space / Distance ids are those of
 *  the mixer recipe (src/effects/mix-args.ts); Noise = ids of the ambience library (3 at most). */
export const MAX_NOISES = 3;

export interface AudioEffects {
  filter: string | null;
  noises: string[];
  space: string | null;
  distance: string | null;
  level: "subtle" | "medium";
}
const has = (list: readonly (readonly [string, string])[], v: unknown) => typeof v === "string" && list.some(([id]) => id === v);
// CRM lib/voice-ambience.ts:125 `const isNoise = (id) => ambienceDef(id)?.kind !== undefined && ambienceDef(id)?.kind !== "handling";`
const isNoise = (id: string) => ambienceDef(id)?.kind !== undefined && ambienceDef(id)?.kind !== "handling";

/** Validates requested effects; null = no effect. Also reads the older "realistic render" shape ({ scenes, extras } or { scene }). */
export function parseEffects(raw: unknown): AudioEffects | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const level = r.level === "medium" ? "medium" : "subtle";
  if ("filter" in r || "noises" in r || "space" in r || "distance" in r) {
    const noises = Array.isArray(r.noises) ? [...new Set(r.noises.map(String).filter(isNoise))].slice(0, MAX_NOISES) : [];
    const fx: AudioEffects = {
      filter: has(EFFECT_FILTERS, r.filter) ? String(r.filter) : null,
      noises,
      space: has(EFFECT_SPACES, r.space) ? String(r.space) : null,
      distance: has(EFFECT_DISTANCES, r.distance) ? String(r.distance) : null,
      level,
    };
    return fx.filter || fx.noises.length || fx.space || fx.distance ? fx : null;
  }
  // Older shape: phone mic + places and backgrounds + the room of the first place.
  const ids = (v: unknown, kind: AmbienceKind) => Array.isArray(v) ? v.map(String).filter((e) => AMBIENCES.some((a) => a.id === e && a.kind === kind)) : [];
  let scenes = ids(r.scenes, "scene").slice(0, 2);
  if (!Array.isArray(r.scenes)) {
    const legacy = String(r.scene ?? "");
    if (legacy !== "phone" && !AMBIENCES.some((a) => a.id === legacy && a.kind === "scene")) return null;
    scenes = legacy === "phone" ? [] : [legacy];
  }
  const room = AMBIENCES.find((a) => a.id === scenes[0])?.room ?? "bedroom";
  return { filter: "smartphone", noises: [...scenes, ...ids(r.extras, "extra")].slice(0, 5), space: room === "outside" ? null : room, distance: null, level };
}

/** Presets of the reference setup. Default of voice notes AND of the phrase library = FX_BEDROOM (a real voice note
 *  at home: phone mic + handling, the room's ambience under it, its reverb). */
export const EFFECTS_NONE: AudioEffects = { filter: null, noises: [], space: null, distance: null, level: "subtle" };
export const FX_BEDROOM: AudioEffects = { filter: "smartphone", noises: ["bed-night"], space: "bedroom", distance: null, level: "subtle" };
export const FX_LIVING: AudioEffects = { filter: "smartphone", noises: ["couch"], space: "living", distance: null, level: "subtle" };
export const ROOM_PRESETS: { id: string; label: string; state: AudioEffects }[] = [
  { id: "bedroom", label: "Bedroom", state: FX_BEDROOM },
  { id: "living", label: "Living room", state: FX_LIVING },
  { id: "clean", label: "Clean voice", state: EFFECTS_NONE },
];

/** Ambience manifest: ambience id → stored file keys (versions). */
export type AmbienceManifest = Record<string, string[]>;

export interface MixLayer { file: string; lufs: number; offset: number; loop: boolean }
export interface MixRecipe {
  filter: string | null; space: string | null; distance: string | null; layers: MixLayer[];
  handleIn?: string | null; handleOut?: string | null; preRoll?: number; tail?: number;
}

/** Mixer recipe: layers drawn at random from the library. `locate` turns a stored key into a readable file.
 *  Mirror of CRM lib/voice-ambience.ts:158-180 (`mixRecipe`), same order of random draws: per noise a take then a start
 *  point; then handling in, handling out, pre-roll, tail. */
export function mixRecipe(fx: AudioEffects, lib: AmbienceManifest, locate: (key: string) => string = (k) => k, random: () => number = Math.random): MixRecipe {
  // CRM :158 `const pick = <T,>(xs: T[]): T | undefined => xs[Math.floor(Math.random() * xs.length)];`
  const pick = <T,>(xs: T[]): T | undefined => xs[Math.floor(random() * xs.length)];
  const loud = fx.level === "medium" ? 6 : 0; // CRM :163 dB more for "medium" ("More present noise")
  const layers: MixLayer[] = [];
  fx.noises.forEach((id, i) => {
    const u = pick(lib[id] ?? []);
    const def = ambienceDef(id);
    // The 1st noise at ambience level, the next ones a step below, backgrounds (TV, music…) always discreet, + the
    // place's own presence (`mixDb`). A one-off sound (door, zipper) plays once, at the start: just before she talks.
    // CRM :171 `if (u) layers.push({ url: u, lufs: layerLufs(def, i, loud), offset: layerOffset(def), loop: def?.loop !== false });`
    if (u) layers.push({ file: locate(u), lufs: layerLufs(def, i, loud), offset: layerOffset(def, random()), loop: def?.loop !== false });
  });
  const smartphone = fx.filter === "smartphone";
  const handling = lib.handling ?? [];
  const h = (x: string | undefined) => (x ? locate(x) : null);
  return {
    filter: fx.filter, space: fx.space, distance: fx.distance, layers,
    // "Smartphone voice note": phone handling and room silence before / after.
    // CRM :178 `...(smartphone ? { handleIn: pick(handling) ?? null, handleOut: pick(handling) ?? null, preRoll: 0.6 + Math.random() * 0.6, tail: 0.5 + Math.random() * 0.5 } : {}),`
    ...(smartphone ? { handleIn: h(pick(handling)), handleOut: h(pick(handling)), preRoll: 0.6 + random() * 0.6, tail: 0.5 + random() * 0.5 } : {}),
  };
}

/** Choices offered to a UI (labels + availability in the library). Mirror of CRM lib/voice-ambience.ts:237-245
 *  (`realismOptions`): filters, spaces, distances + `noises` / `scenes` / `extras` by group (ambienceOptions). */
export function effectsOptions(lib: AmbienceManifest) {
  return {
    filters: EFFECT_FILTERS.map(([id, label]) => ({ id, label })),
    spaces: EFFECT_SPACES.map(([id, label]) => ({ id, label })),
    distances: EFFECT_DISTANCES.map(([id, label]) => ({ id, label })),
    ...ambienceOptions(lib),
  };
}
