// Recipe · Voice (VE1, 2026-12-12 — src/lib/voiceEngine/model.ts): the reel's voice (dubbed, or her line), then the
// lip-sync — LatentSync on WaveSpeed (temporary, until it is on Atlas; VX1 2026-12-17: VEED removed, an old run's
// `lipsyncVeed` step is never called, so it ends skipped). The lip-synced reel is the run's output, a Studio try like any
// model's. VE8 (2026-12-14): a resumed run is given the voice
// already made (`audio`, its snapshot = voiceResumeDefinition): the voice step hands it on, ElevenLabs is never called.
// VX2 (2026-12-17): the dub's model (`dubModel`: v2.5, or none = v2) goes to the voice step.
// ELS1 (2026-12-22): a run made for Eleven Lipsync (`lip`) has that step in its outline instead of LatentSync's; the recipe
// calls the one picked, never the other.
import { DEFAULT_LIP, LATENTSYNC_MODEL, VOICE_SLUG, VOICE_STEP, isLipModel } from "@/lib/voiceEngine/model";
import type { Recipe } from "./runtime";

const str = (v: unknown) => (typeof v === "string" ? v : "");

export const voiceEngine: Recipe = {
  slug: VOICE_SLUG,
  name: "Dubbing + Lip-sync",
  settings: { lipsync: LATENTSYNC_MODEL },
  outline: { slug: VOICE_SLUG, version: 1 },
  finals: [VOICE_STEP.latentsync, VOICE_STEP.eleven],
  async run({ input, node, code }) {
    const video = input("video");
    const characterId = input("characterId") ?? null;
    const kept = str(input("audio"));
    const voice = kept ? await code(VOICE_STEP.voice, (i: { audio: string }) => ({ audio: i.audio }), { audio: kept }) : await node(VOICE_STEP.voice, {
      video,
      text: input("text") ?? null,
      characterId,
      target: input("target") ?? null,
      similarity: input("similarity") ?? null,
      dubModel: input("dubModel") ?? null, // VX2: none = Dubbing v2
      voiceId: input("voiceId") ?? null,
      spoken: input("spoken") ?? null,
      place: input("place") ?? null,
      preset: input("preset") ?? null,
    });
    const audio = str(voice.audio);
    if (!audio) throw new Error("The voice step gave no audio.");
    const picked = input("lip");
    const lip = isLipModel(picked) ? picked : DEFAULT_LIP;
    const out = await node(VOICE_STEP[lip], { video, audio, characterId, ...(lip === DEFAULT_LIP ? {} : { lip }) });
    return { video: out.video ?? null };
  },
};
