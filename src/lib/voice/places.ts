// RV1a (2026-12-05, docs/VOICE.md): the places a line can happen in, for the UI — PURE (scripts/voice-golden.mts).
// The engine's catalogue holds 51 entries; 50 are places one may ask for (`say` refuses the phone-handling one, which
// the mixer adds by itself). `auto` = offered to the scene Auto; `ready` = its takes are in the store (the imported
// manifest), so the place is heard and not only its room echo.
import { AMBIENCES, AMBIENCE_GROUPS, offeredToAuto, type AmbienceManifest } from "@/lib/voice-engine/effects/ambience";

export type VoicePlace = { id: string; label: string; group: string; kind: string; auto: boolean; ready: boolean };

/** Every place `say` accepts, in the catalogue's group order. */
export function voicePlaces(manifest: AmbienceManifest = {}): VoicePlace[] {
  return AMBIENCE_GROUPS.flatMap((g) =>
    AMBIENCES.filter((a) => a.group === g && a.kind !== "handling").map((a) => ({
      id: a.id,
      label: a.label,
      group: a.group,
      kind: a.kind,
      auto: offeredToAuto(a),
      ready: (manifest[a.id] ?? []).length > 0,
    })),
  );
}
