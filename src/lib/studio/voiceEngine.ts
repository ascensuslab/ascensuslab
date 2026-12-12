// VE1 (2026-12-12, docs/changes/2026-12-12-voice-engine-ve1.md): the Voice engine in the Video Studio's Engine menu —
// its id, words, the bar's settings (kept in the draft as primitives, draft.settings[VOICE_ENGINE]) and the run's inputs.
// PURE. A press = one run of the system workflow "Dubbing + Lip-sync" (lib/voiceEngine/model.ts), a Studio try like any engine's.
import { DEFAULT_LIP, LIP_MODELS, SIMILARITY_DEFAULT, isLipModel, lipInfo, lipUsdOf, modeOf, similarityOf, type LipModel, type VoiceMode } from "@/lib/voiceEngine/model";
import { isDubLanguage } from "@/lib/dubbing/languages";
import { DUB_CREDIT_USD, DUB_V2_CREDITS_PER_SEC, dubCreditsText, dubMoney, dubPriceOf } from "@/lib/dubbing/price";
import type { StudioValue } from "@/lib/studio/play";

/** the "-video" ending makes it a Video Studio engine (lib/studio/play.ts studioKindOf) */
export const VOICE_ENGINE = "custom:voice-video";
/** VE5 (Adam 12-12): the name the user sees — named for what it does; the id, slug and keys stay "voice" */
export const VOICE_NAME = "Dubbing + Lip-sync";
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

/** the run's inputs (the system workflow "Dubbing + Lip-sync" — lib/voiceEngine/model.ts voiceDefinition) */
export function voiceRunInputs(o: { video: string; characterId: string | null; s: VoiceSettings; herVoiceId: string | null }): Record<string, unknown> {
  const text = o.s.text.trim();
  return {
    video: o.video,
    ...(text ? { text, voiceId: o.s.voiceId || o.herVoiceId, spoken: o.s.spoken, place: o.s.place, preset: "video" } : { target: o.s.target, similarity: similarityOf(o.s.similarity) }),
    ...(o.characterId ? { characterId: o.characterId } : {}),
    veed: o.s.lip === "veed",
  };
}

/** VE6 (Adam 12-12: the true price everywhere): the Engine menu row's chip and hover — a dub run per second of video =
 *  the dub (lib/dubbing/price.ts' rate) + the cheapest lip-sync (LIP_MODELS); computed, never typed. `fmt` = the Studio's
 *  money formatter. A line in her CRM voice has no credits rate, so it is priced on the lip-sync alone. */
export function voiceMenuPrice(fmt: (usd: number) => string = dubMoney): { chip: string; tip: string } {
  const dubPerSec = DUB_V2_CREDITS_PER_SEC * DUB_CREDIT_USD;
  const lipPerSec = Math.min(...LIP_MODELS.map((m) => m.usdPerSecond));
  return {
    chip: `≈ ${fmt(dubPerSec + lipPerSec)}/s · dub + lip-sync`,
    tip: `Dub ≈ ${fmt(dubPerSec)}/s (${dubCreditsText(DUB_V2_CREDITS_PER_SEC)} ElevenLabs credits a second) + lip-sync from ${fmt(lipPerSec)}/s. A line said in her CRM voice is priced on the lip-sync alone.`,
  };
}

/** VE4 · what Generate shows (Adam 12-12: the true cost): in dub mode the TOTAL in dollars — the dub's ElevenLabs credits
 *  at the plan's credit value (lib/dubbing/price.ts, the ONE place the rate lives) + the lip-sync — and the credits the
 *  run will use (`credits`, shown next to the button). A line said in her voice (sayOn) has no credits rate in RealVoice:
 *  only the lip-sync is priced, as before. Unknown length: no number, the per-second rates in the tip. `fmt` = the
 *  Studio's money formatter (the button's). */
export function voicePriceOf(mode: VoiceMode | null, lip: LipModel, videoSeconds: number | null, fmt: (usd: number) => string = dubMoney): { usd: number | null; credits: number | null; tip: string } {
  if (!mode) return { usd: null, credits: null, tip: "" };
  const lipUsd = lipUsdOf(lip, videoSeconds);
  const info = lipInfo(lip);
  if (mode === "sayOn") {
    const voice = "Her line is on the agency's ElevenLabs plan";
    return { usd: lipUsd, credits: null, tip: lipUsd === null ? `${voice}; the lip-sync is priced per second of video.` : `≈ $${lipUsd.toFixed(2)} for the lip-sync. ${voice}.` };
  }
  if (lipUsd === null || videoSeconds === null) {
    const perSec = dubPriceOf(1);
    return { usd: null, credits: null, tip: `The dub uses ${dubCreditsText(DUB_V2_CREDITS_PER_SEC)} ElevenLabs credits (${fmt(perSec.usd)}) a second; the lip-sync (${info.name}) ${fmt(info.usdPerSecond)} a second of video.` };
  }
  const dub = dubPriceOf(videoSeconds);
  const usd = Math.round((dub.usd + lipUsd) * 10000) / 10000;
  return { usd, credits: dub.credits, tip: `Dub ≈ ${dubCreditsText(dub.credits)} credits (${fmt(dub.usd)}) + lip-sync ${fmt(lipUsd)} (${info.name}) = ≈ ${fmt(usd)}.` };
}
