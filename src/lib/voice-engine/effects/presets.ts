// Output presets: what a host asks for, in one word, instead of building the effects by hand.
//   • `voice_note` = what the CRM's Beta RealVoice does today (CRM lib/voice-beta-realism.ts): filter "smartphone"
//     (phone mic + handling + room silence), the PLACE of the scene (its ambience under the voice and its acoustics,
//     `room` of the catalogue), level "medium" (BETA_LEVEL: noises +6 dB). No place → Bedroom (FX_BEDROOM), as the
//     scene Auto falls back to it (CRM lib/voice-scene.ts `autoScene`).
//   • `video` = for a voice laid under a video: the same place's acoustics and noises, same level, but NO smartphone
//     filter (so no phone mic colour, no handling, short silences 0.15 s / 0.2 s). Not a CRM preset: new for the Lab.
//   • `dry` = no effect at all (the voice as generated).
// See docs/PRESETS.md.
import { ambienceDef, ambienceRoom } from "./ambience-catalog";
import { FX_BEDROOM, type AudioEffects } from "./ambience";

/** CRM lib/voice-beta-realism.ts:28 `export const BETA_LEVEL = "medium" as const;` */
export const BETA_LEVEL = "medium" as const;
/** CRM lib/voice-beta-realism.ts:24 `export const BETA_AUTO_DEFAULT = true;` (effects follow the situation of the line). */
export const BETA_AUTO_DEFAULT = true;
/** CRM lib/voice-beta-realism.ts:30 `betaStrength`: the chosen effects (Auto or by hand), at Beta's level. */
export const betaStrength = <T extends { level?: string }>(fx: T): T & { level: typeof BETA_LEVEL } => ({ ...fx, level: BETA_LEVEL });

export const OUTPUT_PRESETS = ["voice_note", "video", "dry"] as const;
export type OutputPreset = (typeof OUTPUT_PRESETS)[number];
export const isOutputPreset = (v: unknown): v is OutputPreset => typeof v === "string" && (OUTPUT_PRESETS as readonly string[]).includes(v);

/** The scene: a place id of the catalogue ("bus", "bed-night"…), or effects already chosen (e.g. by the scene Auto:
 *  up to 3 noises, the space of the first place that has one). */
export type PresetScene = string | Pick<AudioEffects, "noises" | "space"> & Partial<Pick<AudioEffects, "distance">>;

function sceneOf(scene: PresetScene | null | undefined): { noises: string[]; space: string | null; distance: string | null } {
  if (typeof scene === "string") {
    const def = ambienceDef(scene);
    if (!def || def.kind === "handling") return { noises: [...FX_BEDROOM.noises], space: FX_BEDROOM.space, distance: null };
    // CRM lib/voice-scene.ts:53-54: the place's acoustics (its `room`) wins.
    return { noises: [scene], space: ambienceRoom(scene), distance: null };
  }
  if (scene && Array.isArray(scene.noises) && (scene.noises.length || scene.space)) {
    const room = scene.noises.map(ambienceRoom).find((x) => Boolean(x)) ?? null;
    return { noises: [...scene.noises], space: room ?? scene.space ?? null, distance: scene.distance ?? null };
  }
  // CRM lib/voice-scene.ts:62: nothing valid → Bedroom.
  return { noises: [...FX_BEDROOM.noises], space: FX_BEDROOM.space, distance: null };
}

/** Effects of a preset for a scene; null = no effect (dry). Pass the result as `effects` to `say` / `applyEffects`. */
export function presetEffects(preset: OutputPreset, scene?: PresetScene | null): AudioEffects | null {
  if (preset === "dry") return null;
  const s = sceneOf(scene);
  if (preset === "video") return { filter: null, noises: s.noises, space: s.space, distance: s.distance, level: BETA_LEVEL };
  return betaStrength({ filter: "smartphone", noises: s.noises, space: s.space, distance: s.distance, level: "subtle" as AudioEffects["level"] });
}
