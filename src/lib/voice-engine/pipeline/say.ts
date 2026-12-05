// The full pipeline of one voice note, shared by the phrase library and the chatting integration:
//   written text → name token + French tags (speakableText) → spoken rewrite (primary, then backup; both failing = NO
//   audio, zero credit) → engine choice (Auto / v4 / v3) → ElevenLabs synthesis (settings validated per engine) →
//   effects (default: bedroom voice note) → audio file + metadata (script said, engine, settings, effects).
//
// Effects, the way to ask for them: `preset` ("voice_note" | "video" | "dry", src/effects/presets.ts) + `place`
// ("auto" by default, or a place id of the catalogue). With place "auto" the scene (where she is while she talks) is
// chosen as CRM prod does (Beta tab, app/api/voices/beta/route.ts + lib/voice-scene.ts): by the SAME call as the
// spoken rewrite (`sceneChoices`), or, rewrite off, by a "scene only" call made while the voice is generated (25 s
// budget); any failure → Bedroom, the audio never waits or fails on the scene. `dry` asks for no scene at all.
// The older `effects` input still works (used when no preset is given).
import type { ChatModel, FileStore } from "../ports";
import { newId } from "../ports";
import type { ElevenLabs } from "../elevenlabs/client";
import { DEFAULT_SLIDERS, settingsFromBody, ttsOptionsOf, type GenSettings, type VoiceSliders } from "../elevenlabs/settings";
import { autoEngine, choiceOf, type AutoDecision, type EngineChoice } from "../elevenlabs/engine-auto";
import { speakableText } from "../tags/v3";
import { spokenScene, spokenScript, SpokenUnavailableError, SPOKEN_UNAVAILABLE_MESSAGE, spokenFailureStatus, type SpokenBy } from "../spoken/rewrite";
import { autoScene, placeOfScene, sceneChoicesOf, withTimeout, SCENE_BUDGET_MS, type AutoScene, type SceneBy, type SceneChoices } from "../spoken/scene";
import { ambienceDef } from "../effects/ambience-catalog";
import { BETA_AUTO_DEFAULT, isOutputPreset, presetEffects, type OutputPreset } from "../effects/presets";
import { applyEffects, type AudioMixer } from "../effects/mixer";
import { FX_BEDROOM, type AudioEffects } from "../effects/ambience";
import type { VoiceNotice, VoiceService } from "../voices/service";

export interface EngineDeps {
  store: FileStore;
  eleven: ElevenLabs;
  voices: VoiceService;
  mixer: AudioMixer | null;
  rewriter: { primary: ChatModel | null; backup: ChatModel | null; configError?: string };
}

/** "US" for English, else the language code: Auto picks v4 only for "US" (English) lines. */
export function teamOfLanguage(lang: string | null | undefined): string {
  const l = String(lang ?? "").trim().toLowerCase();
  if (l === "us" || l === "en" || l.startsWith("en-") || l === "english") return "US";
  // CRM lib/model-vocal-core.ts:42 `if (l === "fr" || l.startsWith("fr-") || l === "french") return "FR";`
  if (l === "fr" || l.startsWith("fr-") || l === "french") return "FR";
  return l.toUpperCase() || "FR";
}

export interface SayInput {
  /** Creator id (the key of the voice assignments). */
  creator: string;
  /** First name said in the line (replaces {name}); default = creator id. */
  creatorName?: string | null;
  /** Written text (may contain {name} and French tags). */
  text: string;
  /** Library family or chat moment (given to the rewrite), and the situation (or null). */
  family?: string;
  situation?: string | null;
  /** Line language: "US"/"en" = English, "FR"/"fr", or any ISO code. */
  lang: string;
  /** Requested voice (else the creator's default living voice). */
  voiceId?: string | null;
  /** Engine: "auto" (default), "eleven_v4" or "eleven_v3". */
  engine?: EngineChoice | string;
  /** Sliders (default: ElevenLabs defaults, v3 Natural). */
  sliders?: Partial<VoiceSliders>;
  /** Forced language of the voice (ISO), none by default. */
  language?: string | null;
  /** Output preset — THE way to ask for effects: "voice_note" (phone voice note, CRM Beta RealVoice), "video" (same
   *  place and acoustics, no phone filter) or "dry" (no effect, no scene detection). See docs/PRESETS.md. */
  preset?: OutputPreset;
  /** With a preset: "auto" (default: the scene follows the line) or a place id of the catalogue ("bus", "bed-night"…). */
  place?: "auto" | string;
  /** Older input, used only when no `preset` is given: effects by hand (default: bedroom voice note), `null` = clean voice. */
  effects?: AudioEffects | null;
  /** Rewrite the line "the way she'd say it out loud" first (default true). */
  spoken?: boolean;
  /** Who asked (history, daily cap). */
  by?: string;
  /** Store prefix of the audio. */
  prefix?: string;
}

export interface SayResult {
  audioKey: string;
  audio: Uint8Array;
  /** Text actually sent to the voice engine. */
  said: string;
  written: string;
  spoken: string | null;
  spokenBy: SpokenBy | null;
  voiceId: string;
  voiceName: string;
  engine: { choice: EngineChoice; used: "eleven_v4" | "eleven_v3" | string; auto: AutoDecision | null };
  settings: GenSettings;
  effects: AudioEffects | null;
  /** The preset used (null = older `effects` input). */
  preset: OutputPreset | null;
  /** The place under the voice (first noise of the scene, or the fixed place); null = none (dry, room only, older input). */
  place: string | null;
  /** True when the place was chosen by the scene Auto. */
  placeAuto: boolean;
  /** Who chose the Auto scene: the primary model, the backup, or "default" (Bedroom); null when not Auto. */
  sceneBy: SceneBy | null;
  effectsFailed: boolean;
  dryKey: string | null;
  notice: VoiceNotice | null;
  chars: number;
}

export class SayError extends Error {
  status: number;
  code: string;
  constructor(message: string, status: number, code: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function say(deps: EngineDeps, input: SayInput): Promise<SayResult> {
  // 0. Preset and place, checked before any paid call.
  if (input.preset !== undefined && !isOutputPreset(input.preset)) throw new SayError(`Unknown preset "${String(input.preset)}": use voice_note, video or dry.`, 400, "bad_preset");
  const preset: OutputPreset | null = input.preset ?? null;
  const place = preset && preset !== "dry" ? (input.place ?? (BETA_AUTO_DEFAULT ? "auto" : null)) : null;
  if (place && place !== "auto") {
    const def = ambienceDef(place);
    if (!def || def.kind === "handling") throw new SayError(`Unknown place "${place}".`, 400, "bad_place");
  }
  const autoPlace = place === "auto";
  // 1. A living voice BEFORE any paid call: a creator without one costs nothing.
  const picked = await deps.voices.pickCreatorVoice(input.creator, input.voiceId ?? null, { write: true, where: "voice library" });
  if (!picked.ok) throw new SayError(picked.error, 400, picked.reason);
  // 2. Engine: forced, or Auto decided with the details of the voice that really speaks and the line's language.
  const choice = choiceOf(input.engine ?? "auto");
  let auto: AutoDecision | null = null;
  let used: string = choice;
  if (choice === "auto") {
    auto = autoEngine(await deps.voices.voiceDetails(picked.voiceId), teamOfLanguage(input.lang));
    used = auto.engine;
  }
  const sl = { ...DEFAULT_SLIDERS, ...(input.sliders ?? {}) };
  const settings = settingsFromBody({ modelId: used, stability: sl.stability, similarity: sl.similarity, style: sl.style, speakerBoost: sl.speakerBoost, ...(used === "eleven_v3" ? {} : { speed: sl.speed }), language: input.language ?? undefined });
  // 3. Spoken rewrite (default on). Both models failing: NO audio, nothing sent to ElevenLabs.
  const written = speakableText(input.text, input.creatorName ?? input.creator);
  let spoken: string | null = null;
  let spokenBy: SpokenBy | null = null;
  const family = input.family ?? "Chat";
  const situation = input.situation ?? null;
  // Scene Auto: the ids offered to the AI (ready places of the store's ambience manifest offered to Auto).
  const choices: SceneChoices | null = autoPlace ? await sceneChoicesOf(deps.store) : null;
  let scene: AutoScene | null = null;
  if (input.spoken !== false) {
    if (deps.rewriter.configError) throw new SayError(deps.rewriter.configError, 503, "not_configured");
    try {
      // CRM beta route "rewrite": with Auto the scene comes from the SAME call (no second AI call).
      const r = await spokenScript({ text: written, family, situation, ...(choices ? { sceneChoices: choices } : {}) }, deps.rewriter);
      spoken = r.script; spokenBy = r.by;
      if (choices) scene = autoScene(r.scene, choices, r.scene ? r.by : null);
    } catch (e) {
      const code = e instanceof SpokenUnavailableError ? e.code : "failed";
      throw new SayError(SPOKEN_UNAVAILABLE_MESSAGE, spokenFailureStatus(code), code);
    }
  }
  const said = spoken ?? written;
  // 4. Synthesis; rewrite off + Auto: the scene is chosen while the voice is generated (CRM beta route "speak" →
  //    `sceneFor`: scene-only call, 25 s budget, any failure → Bedroom; never an extra wait or a failure).
  const sceneOnly = (): Promise<AutoScene> => {
    if (!choices) return Promise.resolve(autoScene(null, { noises: [], spaces: [], distances: [] }, null));
    if (deps.rewriter.configError) return Promise.resolve(autoScene(null, choices, null));
    return withTimeout(spokenScene({ text: written, family, situation, sceneChoices: choices }, deps.rewriter).catch(() => null), SCENE_BUDGET_MS, null)
      .then((r) => autoScene(r?.scene ?? null, choices, r?.scene ? r.by : null));
  };
  const [ttsAudio, sceneLate] = await Promise.all([
    deps.eleven.textToSpeech(picked.voiceId, said, ttsOptionsOf(settings)),
    autoPlace && !scene ? sceneOnly() : Promise.resolve(null),
  ]);
  if (sceneLate) scene = sceneLate;
  const dry = new Uint8Array(ttsAudio);
  // 5. Effects (dry voice kept apart; a failed mixer keeps the dry voice and says so).
  const wanted: AudioEffects | null = preset
    ? presetEffects(preset, autoPlace ? (scene?.effects ?? null) : place)
    : input.effects === undefined ? FX_BEDROOM : input.effects;
  const fx = await applyEffects({ store: deps.store, mixer: deps.mixer }, dry, wanted, input.prefix ?? "voices/said");
  const audioKey = `${input.prefix ?? "voices/said"}/${newId()}.mp3`;
  await deps.store.putBytes(audioKey, fx.audio, "audio/mpeg");
  return {
    audioKey, audio: fx.audio, said, written, spoken, spokenBy, voiceId: picked.voiceId, voiceName: picked.voiceName,
    engine: { choice, used, auto }, settings, effects: fx.effects, preset,
    place: preset === "dry" || !preset ? null : autoPlace ? placeOfScene(scene?.effects) : place, placeAuto: autoPlace, sceneBy: scene?.by ?? null,
    effectsFailed: fx.failed, dryKey: fx.dryKey, notice: picked.notice, chars: said.length,
  };
}

/** Line shown when effects failed (the clean voice was kept). */
export const EFFECTS_FAILED_MESSAGE = "The audio effects didn't work this time: the clean voice was kept. Try again.";
