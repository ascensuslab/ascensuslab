// ElevenLabs engines and generation settings. Every value here is part of the reference setup
// (docs/SETUP-DE-REFERENCE.md) and frozen by test/setup-frozen.test.ts.

export const TTS_MODELS = [
  // v4: 90+ languages, audio tags, 10,000 characters; free stability, speed, forced language and [whispers] honoured.
  { id: "eleven_v4", label: "Eleven v4 · newest, 90+ languages" },
  { id: "eleven_v3", label: "Eleven v3 · most expressive" },
  { id: "eleven_multilingual_v2", label: "Multilingual v2 · highest quality" },
] as const;

/** Default engine of voice notes and of text to speech. */
export const DEFAULT_TTS_MODEL = "eleven_v3";

/** Engines that read audio tags ([whispers], [laughs]…). */
export const TAG_MODELS: ReadonlySet<string> = new Set(["eleven_v4", "eleven_v3"]);

/** Retired engines: an old setting naming them falls back to the default engine. */
export const RETIRED_TTS_MODELS: ReadonlySet<string> = new Set(["eleven_flash_v2_5"]);

export const isTtsModel = (id: unknown): boolean => TTS_MODELS.some((m) => m.id === id);

/** Engine still offered: a kept setting with a retired or unknown engine falls back to `fallback`. */
export const liveTtsModel = (id: unknown, fallback: string = DEFAULT_TTS_MODEL): string => (isTtsModel(id) ? String(id) : fallback);

/** Engine asked by "text to speech": `absent` when nothing is sent, the default for a retired engine, null for an unknown one. */
export function requestedTtsModel(raw: unknown, absent = "eleven_multilingual_v2"): string | null {
  if (raw === undefined || raw === null) return absent;
  if (RETIRED_TTS_MODELS.has(String(raw))) return DEFAULT_TTS_MODEL;
  return isTtsModel(raw) ? String(raw) : null;
}

/** Forced language (ISO 639-1); none = the language of the text. */
export const TTS_LANGUAGES = [
  ["fr", "French"], ["en", "English"], ["es", "Spanish"], ["pt", "Portuguese"], ["it", "Italian"], ["de", "German"],
  ["nl", "Dutch"], ["ar", "Arabic"], ["ru", "Russian"], ["tr", "Turkish"], ["pl", "Polish"], ["ja", "Japanese"],
] as const;

/** Slider defaults (ElevenLabs' own defaults). Speed is never sent to v3. */
export interface VoiceSliders { stability: number; similarity: number; style: number; speed: number; speakerBoost: boolean }
export const DEFAULT_SLIDERS: VoiceSliders = { stability: 0.5, similarity: 0.75, style: 0, speed: 1, speakerBoost: true };

/** v3 stability has three steps: 0 Creative, 0.5 Natural (default), 1 Robust. */
export const V3_STABILITY_STEPS: readonly [number, string][] = [[0, "Creative"], [0.5, "Natural"], [1, "Robust"]];
/** Speed range of v4 / Multilingual. */
export const SPEED_MIN = 0.7;
export const SPEED_MAX = 1.2;

/** Exact settings of a generation, kept with the audio ("same settings"). */
export interface GenSettings {
  modelId: string; language: string | null; stability: number; similarity: number; style: number; speed: number | null; speakerBoost: boolean;
  /** "auto" when the engine was picked by Auto (CRM b585ac0 note settings `engineChoice: "auto"`). */
  engineChoice?: "auto";
}

/** Options sent to ElevenLabs. */
export interface TtsOptions { modelId?: string; stability?: number; similarity?: number; style?: number; speakerBoost?: boolean; speed?: number; language?: string }

const isLanguage = (v: unknown) => typeof v === "string" && TTS_LANGUAGES.some(([c]) => c === v);

/**
 * Settings sent by a caller → validated settings (bounds, known engine, v3 with three stability steps, no speed in
 * v3). `fallback` = engine when none is sent.
 */
export function settingsFromBody(body: Record<string, unknown>, fallback = "eleven_v3"): GenSettings {
  const n = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);
  const unit = (v: unknown, d: number) => Math.min(1, Math.max(0, n(v, d)));
  const modelId = liveTtsModel(body.modelId, fallback);
  let stability = unit(body.stability, DEFAULT_SLIDERS.stability);
  if (modelId === "eleven_v3") stability = Math.round(stability * 2) / 2;
  return {
    modelId, stability, similarity: unit(body.similarity, DEFAULT_SLIDERS.similarity), style: unit(body.style, DEFAULT_SLIDERS.style),
    speakerBoost: body.speakerBoost !== false,
    language: isLanguage(body.language) ? String(body.language) : null,
    speed: typeof body.speed === "number" && modelId !== "eleven_v3" ? Math.min(SPEED_MAX, Math.max(SPEED_MIN, body.speed)) : null,
  };
}

/** Kept settings → send options. A setting kept with a retired engine goes back to v3 (three steps, no speed). */
export function ttsOptionsOf(s: GenSettings): TtsOptions {
  const modelId = liveTtsModel(s.modelId);
  const stability = modelId !== s.modelId && modelId === "eleven_v3" ? Math.round(s.stability * 2) / 2 : s.stability;
  return { modelId, stability, similarity: s.similarity, style: s.style, speakerBoost: s.speakerBoost, speed: s.speed ?? undefined, language: s.language ?? undefined };
}

/** Request body of POST /v1/text-to-speech/{voice_id} (pure). Same rules as the original client. */
export function ttsRequestBody(text: string, opts: TtsOptions = {}): Record<string, unknown> {
  const settings: Record<string, unknown> = {
    stability: opts.stability ?? DEFAULT_SLIDERS.stability, similarity_boost: opts.similarity ?? DEFAULT_SLIDERS.similarity,
    style: opts.style ?? DEFAULT_SLIDERS.style, use_speaker_boost: opts.speakerBoost ?? DEFAULT_SLIDERS.speakerBoost,
  };
  // Speed (0.7 → 1.2): a v4 / Multilingual setting, absent from v3 at ElevenLabs.
  if (opts.speed !== undefined && opts.modelId !== "eleven_v3") settings.speed = Math.min(SPEED_MAX, Math.max(SPEED_MIN, opts.speed));
  const body: Record<string, unknown> = { text, model_id: opts.modelId ?? "eleven_multilingual_v2", voice_settings: settings };
  // Forced language: ignored by Multilingual v2 (it reads it from the text).
  const lang = opts.language && isLanguage(opts.language) ? opts.language : null;
  if (lang && body.model_id !== "eleven_multilingual_v2") body.language_code = lang;
  return body;
}

/** Output format of every generation. */
export const TTS_OUTPUT_FORMAT = "mp3_44100_128";

/** Help text of each setting (shown next to the sliders in the original screens). */
export const SETTINGS_HELP = {
  engine: "v4: ElevenLabs' newest engine, 90+ languages, understands audio tags like [laughs] or [whispers] — try it on each voice. v3: the most expressive, understands the same tags — best for voice notes. Multilingual v2: very natural and steady, no tags.",
  language: "Forces the language and accent she speaks with. Auto: the language of the text. Useful when a short text could be read in the wrong language. Multilingual v2 ignores it.",
  speed: "How fast the voice speaks. 1.00× is her natural pace; lower slows her down, higher speeds her up. Extreme values can sound unnatural.",
  stabilityV3: "Creative: the most emotional and expressive, follows tags the most, but can drift or say odd things. Natural: closest to her original voice, balanced — the best default. Robust: very steady, but reacts less to tags like [whispers].",
  stability: "How consistent the voice is from one generation to the next. Lower: more emotion and variety, but less predictable. Higher: steady and reliable, but can sound flat and monotonous. 50% (ElevenLabs default) is a good start.",
  similarity: "How closely the result sticks to the model's original voice (her timbre, her accent). Higher: closer to her voice, but if the original recording was noisy its flaws can come back. 75% (ElevenLabs default) works well.",
  style: "Amplifies the speaking style of the original voice (intonation, attitude). More theatrical, but less stable and a bit slower to generate. ElevenLabs recommends leaving it at 0% most of the time.",
  boost: "Boosts the resemblance to the model's original voice. Slightly slower to generate. Leave it on unless the voice sounds harsh.",
  sfx: "Generates a sound from a description: breathing, a door, rain, a room ambience… Download it and lay it under a voice note. Write in English for the best results.",
  influence: "How strictly the sound follows your description. Higher: closer to the words, less variety. Lower: more creative. 30% (ElevenLabs default) is a good start.",
} as const;
