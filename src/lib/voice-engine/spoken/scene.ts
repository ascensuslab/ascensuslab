// Scene "Auto (from the situation)": where she is while she talks decides the effects (CRM lib/voice-scene.ts, Adam
// 23/11/2026: "the effects must adapt to the situation"). No network here: what is offered to the AI and what is kept
// of its answer.
//
// The scene is chosen by the SAME call as the spoken rewrite (src/spoken/rewrite.ts, task `voice_spoken`): one call
// when the rewrite runs; a small "scene only" call (same task, `scene_only`) when the rewrite is off. The AI picks ONLY
// among the offered ids (CRM `realismOptions` of lib/voice-ambience.ts → `sceneChoicesFrom`); here:
//   • the filter is always "smartphone" (it is a phone voice note);
//   • unknown id → removed; 3 noises at most, no duplicate;
//   • nothing valid (no noise and no room), no answer or AI down → Bedroom (FX_BEDROOM): audio never blocks on the scene;
//   • only READY sounds offered to Auto (`auto` ≠ false) are offered; the acoustics follow the chosen place (its
//     `room`) whatever the AI said for "space": a bus sounds like a bus, never like a bedroom.
import type { FileStore } from "../ports";
import { EFFECT_DISTANCES, EFFECT_SPACES, ambienceOptions, ambienceRoom } from "../effects/ambience-catalog";
import { FX_BEDROOM, type AudioEffects } from "../effects/ambience";
import { loadAmbience } from "../effects/mixer";
import type { SpokenBy } from "./rewrite";

// CRM lib/voice-scene.ts:20-27
export interface SceneChoice { id: string; label: string; kind?: string }
/** What is offered to the AI: ready noises (an ambience without a take adds nothing), spaces, distances. */
export interface SceneChoices { noises: SceneChoice[]; spaces: SceneChoice[]; distances: SceneChoice[] }
/** Who chose the scene: the primary model, the backup, or the default (Bedroom). The CRM says "claude" / "gemini". */
export type SceneBy = SpokenBy | "default";
export interface AutoScene { effects: AudioEffects; by: SceneBy }

/** CRM lib/voice-scene.ts:29 `export const SCENE_FILTER = "smartphone";` */
export const SCENE_FILTER = "smartphone";
/** CRM lib/voice-scene.ts:30 `export const MAX_SCENE_NOISES = 3;` */
export const MAX_SCENE_NOISES = 3;
/** CRM app/api/voices/beta/route.ts:57 `const SCENE_BUDGET_MS = 25_000;`: a "scene only" call never makes the voice
 *  note wait longer; past it → Bedroom. */
export const SCENE_BUDGET_MS = 25_000;

const bedroom = (): AudioEffects => ({ ...FX_BEDROOM, noises: [...FX_BEDROOM.noises] });

/** Panel options (realismOptions) → choices offered to the AI. CRM lib/voice-scene.ts:35-45 `sceneChoicesFrom`. */
export function sceneChoicesFrom(opts: {
  noises: { id: string; label: string; ready?: boolean; kind?: string; auto?: boolean }[];
  spaces: { id: string; label: string }[];
  distances: { id: string; label: string }[];
} | null | undefined): SceneChoices {
  return {
    noises: (opts?.noises ?? []).filter((n) => n.ready && n.auto !== false).map((n) => ({ id: n.id, label: n.label, ...(n.kind ? { kind: n.kind } : {}) })),
    spaces: (opts?.spaces ?? []).map((s) => ({ id: s.id, label: s.label })),
    distances: (opts?.distances ?? []).map((d) => ({ id: d.id, label: d.label })),
  };
}

/** The options of the effects panel from the ambience manifest of the store (CRM lib/voice-ambience.ts:237-245
 *  `realismOptions`, filters left out: the scene never picks one). */
export function realismOptions(manifest: Record<string, string[]>) {
  return {
    spaces: EFFECT_SPACES.map(([id, label]) => ({ id, label })),
    distances: EFFECT_DISTANCES.map(([id, label]) => ({ id, label })),
    ...ambienceOptions(manifest),
  };
}

/** Choices offered to the AI for a store (CRM route `sceneChoices`: unreadable store → no choice → Bedroom). */
export async function sceneChoicesOf(store: FileStore): Promise<SceneChoices> {
  return sceneChoicesFrom(await loadAmbience(store).then(realismOptions).catch(() => null));
}

/** Scene returned by the AI → valid effects, or null (nothing usable). Only offered ids pass.
 *  CRM lib/voice-scene.ts:48-60 `checkSpokenScene`. */
export function checkSpokenScene(raw: unknown, choices: SceneChoices): AudioEffects | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const ok = (list: SceneChoice[], v: unknown) => (typeof v === "string" && list.some((c) => c.id === v) ? v : null);
  const noises = Array.isArray(r.noises)
    ? [...new Set(r.noises.map((n) => ok(choices.noises, n)).filter((n): n is string => Boolean(n)))].slice(0, MAX_SCENE_NOISES)
    : [];
  // CRM :53-54 — the acoustics of the place (the 1st noise that has a room) win over the AI's "space", if offered.
  const room = noises.map(ambienceRoom).find((x): x is NonNullable<typeof x> => Boolean(x));
  const space = (room ? ok(choices.spaces, room) : null) ?? ok(choices.spaces, r.space);
  if (!noises.length && !space) return null;
  return { filter: SCENE_FILTER, noises, space, distance: ok(choices.distances, r.distance), level: "subtle" };
}

/** Scene to apply: the AI's when valid, else Bedroom (`by` = "default"). CRM lib/voice-scene.ts:63-66 `autoScene`. */
export function autoScene(raw: unknown, choices: SceneChoices, by: SpokenBy | null): AutoScene {
  const effects = by ? checkSpokenScene(raw, choices) : null;
  return effects && by ? { effects, by } : { effects: bedroom(), by: "default" };
}

/** A scene already chosen (returned by an earlier rewrite, sent back by a client) → revalidated; null if unusable.
 *  CRM lib/voice-scene.ts:69-76 `sceneFromClient`. */
export function sceneFromClient(raw: unknown, choices: SceneChoices): AutoScene | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { effects?: unknown; by?: unknown };
  const by = r.by === "primary" || r.by === "backup" || r.by === "default" ? r.by : null;
  if (!by) return null;
  const effects = checkSpokenScene(r.effects, choices);
  return effects ? { effects, by } : by === "default" ? { effects: bedroom(), by } : null;
}

/** The place of a scene: its first noise (the place, kind "scene", comes first), else null (room only). */
export const placeOfScene = (fx: AudioEffects | null | undefined): string | null => fx?.noises[0] ?? null;

/** CRM lib/server-resilience.ts:124-133 `withTimeout`: the promise, or `fallback` after `ms` (never throws on lateness). */
export async function withTimeout<T, F>(promise: Promise<T>, ms: number, fallback: F): Promise<T | F> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<F>((resolve) => { timer = setTimeout(() => resolve(fallback), ms); });
  promise.catch(() => undefined);
  try {
    return await Promise.race([promise, late]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
