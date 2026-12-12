// VE1 (2026-12-12, docs/changes/2026-12-12-voice-engine-ve1.md): the Voice engine in the Video Studio's Engine menu —
// its id, words, the bar's settings (kept in the draft as primitives, draft.settings[VOICE_ENGINE]) and the run's inputs.
// PURE. A press = one run of the system workflow "Voice" (lib/voiceEngine/model.ts), a Studio try like any engine's.
import { DEFAULT_LIP, SIMILARITY_DEFAULT, isLipModel, lipUsdOf, modeOf, similarityOf, type LipModel, type VoiceMode } from "@/lib/voiceEngine/model";
import { isDubLanguage } from "@/lib/dubbing/languages";
import type { StudioValue } from "@/lib/studio/play";

/** the "-video" ending makes it a Video Studio engine (lib/studio/play.ts studioKindOf) */
export const VOICE_ENGINE = "custom:voice-video";
export const VOICE_NAME = "Voice";
export const isVoiceEngine = (id: string | null | undefined): boolean => id === VOICE_ENGINE;

export const VOICE_WORDS = {
  tag: "Dub a reel, or put her line on it",
  pane: "The reel in the bar is dubbed into another language in the speaker's own voice, then lip-synced. With a line written, the line is said in her CRM voice and lip-synced onto the reel instead.",
  off: "Owners only",
} as const;

export type VoiceSettings = {
  text: string;
  /** "" = her own (the first of her CRM voices) */
  voiceId: string;
  spoken: boolean;
  place: string;
  target: string;
  /** Speaker similarity of the dub (ElevenLabs Dubbing v2's cloning strength, 0–10; his 10) */
  similarity: number;
  lip: LipModel;
};
export const VOICE_DEFAULTS: VoiceSettings = { text: "", voiceId: "", spoken: true, place: "auto", target: "en", similarity: SIMILARITY_DEFAULT, lip: DEFAULT_LIP };

const str = (v: unknown, d: string) => (typeof v === "string" ? v : d);
export function readVoiceSettings(raw: Record<string, StudioValue> | undefined): VoiceSettings {
  const r = raw ?? {};
  return {
    text: str(r.text, ""),
    voiceId: str(r.voiceId, ""),
    spoken: r.spoken !== false,
    place: str(r.place, "auto") || "auto",
    target: isDubLanguage(r.target) ? r.target : VOICE_DEFAULTS.target,
    similarity: similarityOf(r.similarity),
    lip: isLipModel(r.lip) ? r.lip : DEFAULT_LIP,
  };
}
export const voiceSettingsValue = (s: VoiceSettings): Record<string, StudioValue> => ({ ...s });

/** the press's mode, from the bar: the reel in it, a line typed */
export const voiceModeOf = (video: string | null, s: VoiceSettings): VoiceMode | null => modeOf(!!video, !!s.text.trim());

/** why Generate can't go (null: it can) */
export function voiceBlocked(o: { mode: VoiceMode | null; characterId: string | null; hasVoice: boolean }): string | null {
  if (!o.mode) return "Put the reel in the bar.";
  if (o.mode === "sayOn" && !o.characterId) return "Pick the character who says it.";
  if (o.mode === "sayOn" && !o.hasVoice) return "She has no voice yet (voices come from the CRM): pick another voice.";
  return null;
}

/** the run's inputs (the system workflow "Voice" — lib/voiceEngine/model.ts voiceDefinition) */
export function voiceRunInputs(o: { video: string; characterId: string | null; s: VoiceSettings; herVoiceId: string | null }): Record<string, unknown> {
  const text = o.s.text.trim();
  return {
    video: o.video,
    ...(text ? { text, voiceId: o.s.voiceId || o.herVoiceId, spoken: o.s.spoken, place: o.s.place, preset: "video" } : { target: o.s.target, similarity: similarityOf(o.s.similarity) }),
    ...(o.characterId ? { characterId: o.characterId } : {}),
    veed: o.s.lip === "veed",
  };
}

/** what Generate shows as the price: the lip-sync's (ElevenLabs is the agency's own plan, as on Make her say) */
export function voicePriceOf(mode: VoiceMode | null, lip: LipModel, videoSeconds: number | null): { usd: number | null; tip: string } {
  if (!mode) return { usd: null, tip: "" };
  const usd = lipUsdOf(lip, videoSeconds);
  const voice = mode === "dub" ? "The dub is on the agency's ElevenLabs plan" : "Her line is on the agency's ElevenLabs plan";
  return { usd, tip: usd === null ? `${voice}; the lip-sync is priced per second of video.` : `≈ $${usd.toFixed(2)} for the lip-sync. ${voice}.` };
}
