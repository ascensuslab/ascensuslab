// VE1 (2026-12-12, docs/changes/2026-12-12-voice-engine-ve1.md): the Voice engine in the Video Studio's Engine menu —
// its id, words and the bar's settings (kept in the draft as primitives, draft.settings[VOICE_ENGINE]). PURE.
import { DEFAULT_LIP, isLipModel, lipUsdOf, modeOf, type LipModel, type VoiceAsk, type VoiceMode } from "@/lib/voiceEngine/model";
import { isDubLanguage } from "@/lib/dubbing/languages";
import type { StudioValue } from "@/lib/studio/play";

/** the "-video" ending makes it a Video Studio engine (lib/studio/play.ts studioKindOf) */
export const VOICE_ENGINE = "custom:voice-video";
export const VOICE_NAME = "Voice";
export const isVoiceEngine = (id: string | null | undefined): boolean => id === VOICE_ENGINE;

export const VOICE_WORDS = {
  tag: "Dub a video, or make her say a line",
  pane: "A video in the bar is dubbed into another language in the speaker's own voice, then lip-synced. A line typed alone is said in her CRM voice. Both: her line, lip-synced onto the video.",
  empty: "Put a video in the bar to dub it, or write what she says, then Generate.",
  off: "Owners only",
} as const;

export type VoiceSettings = {
  text: string;
  /** "" = her own (the first of her CRM voices) */
  voiceId: string;
  spoken: boolean;
  place: string;
  preset: "voice_note" | "video" | "dry";
  target: string;
  lip: LipModel;
  /** lip-sync straight after the voice step */
  auto: boolean;
};
export const VOICE_DEFAULTS: VoiceSettings = { text: "", voiceId: "", spoken: true, place: "auto", preset: "voice_note", target: "en", lip: DEFAULT_LIP, auto: true };

const str = (v: unknown, d: string) => (typeof v === "string" ? v : d);
export function readVoiceSettings(raw: Record<string, StudioValue> | undefined): VoiceSettings {
  const r = raw ?? {};
  return {
    text: str(r.text, ""),
    voiceId: str(r.voiceId, ""),
    spoken: r.spoken !== false,
    place: str(r.place, "auto") || "auto",
    preset: r.preset === "video" || r.preset === "dry" ? r.preset : "voice_note",
    target: isDubLanguage(r.target) ? r.target : VOICE_DEFAULTS.target,
    lip: isLipModel(r.lip) ? r.lip : DEFAULT_LIP,
    auto: r.auto !== false,
  };
}
export const voiceSettingsValue = (s: VoiceSettings): Record<string, StudioValue> => ({ ...s });

/** the press's mode, from the bar: a video in it, a line typed */
export const voiceModeOf = (video: string | null, s: VoiceSettings): VoiceMode | null => modeOf(!!video, !!s.text.trim());

/** why Generate can't go (null: it can) */
export function voiceBlocked(o: { mode: VoiceMode | null; characterId: string | null; hasVoice: boolean }): string | null {
  if (!o.mode) return "Put a video in the bar, or write what she says.";
  if (o.mode !== "dub" && !o.characterId) return "Pick the character who says it.";
  if (o.mode !== "dub" && !o.hasVoice) return "She has no voice yet (voices come from the CRM): pick another voice.";
  return null;
}

/** POST /api/voice/engine's body */
export function voicePressBody(o: { characterId: string | null; video: string | null; s: VoiceSettings; herVoiceId: string | null }): Record<string, unknown> {
  const ask: VoiceAsk = { target: o.s.target, voiceId: o.s.voiceId || o.herVoiceId, spoken: o.s.spoken, place: o.s.place, preset: o.s.preset };
  return { characterId: o.characterId, video: o.video, text: o.s.text.trim() || null, ask, auto: o.s.auto, lip: o.s.lip };
}

/** what Generate shows as the price: the lip-sync's (ElevenLabs is the agency's own plan, as on Make her say) */
export function voicePriceOf(mode: VoiceMode | null, lip: LipModel, videoSeconds: number | null): { usd: number | null; tip: string } {
  if (!mode) return { usd: null, tip: "" };
  if (mode === "say") return { usd: null, tip: "Her line is on the agency's ElevenLabs plan." };
  const usd = lipUsdOf(lip, videoSeconds);
  const voice = mode === "dub" ? "The dub is on the agency's ElevenLabs plan" : "Her line is on the agency's ElevenLabs plan";
  return { usd, tip: usd === null ? `${voice}; the lip-sync is priced per second of video.` : `≈ $${usd.toFixed(2)} for the lip-sync. ${voice}.` };
}
