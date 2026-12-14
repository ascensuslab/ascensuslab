// Recipe · Voice (VE1, 2026-12-12 — src/lib/voiceEngine/model.ts): the reel's voice (dubbed, or her line), then the
// lip-sync — LatentSync on WaveSpeed (the default, temporary) or VEED on Atlas (the model node, the account's key). The
// lip-synced reel is the run's output, a Studio try like any model's. VE8 (2026-12-14): a resumed run is given the voice
// already made (`audio`, its snapshot = voiceResumeDefinition): the voice step hands it on, ElevenLabs is never called.
import { VEED_MODEL, VOICE_SLUG, VOICE_STEP } from "@/lib/voiceEngine/model";
import type { Recipe } from "./runtime";

const str = (v: unknown) => (typeof v === "string" ? v : "");

export const voiceEngine: Recipe = {
  slug: VOICE_SLUG,
  name: "Dubbing + Lip-sync",
  settings: { veed: VEED_MODEL },
  outline: { slug: VOICE_SLUG, version: 1 },
  finals: [VOICE_STEP.latentsync, VOICE_STEP.veed],
  async run({ input, node, code, skip }) {
    const video = input("video");
    const characterId = input("characterId") ?? null;
    const kept = str(input("audio"));
    const voice = kept ? await code(VOICE_STEP.voice, (i: { audio: string }) => ({ audio: i.audio }), { audio: kept }) : await node(VOICE_STEP.voice, {
      video,
      text: input("text") ?? null,
      characterId,
      target: input("target") ?? null,
      similarity: input("similarity") ?? null,
      voiceId: input("voiceId") ?? null,
      spoken: input("spoken") ?? null,
      place: input("place") ?? null,
      preset: input("preset") ?? null,
    });
    const audio = str(voice.audio);
    if (!audio) throw new Error("The voice step gave no audio.");
    if (input("veed") === true) {
      await skip(VOICE_STEP.latentsync);
      const out = await node(VOICE_STEP.veed, { model: VEED_MODEL, video_url: video, audio_url: audio, characterId });
      return { video: out.video ?? out.url ?? null };
    }
    await skip(VOICE_STEP.veed);
    const out = await node(VOICE_STEP.latentsync, { video, audio, characterId });
    return { video: out.video ?? null };
  },
};
