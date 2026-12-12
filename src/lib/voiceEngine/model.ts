// VE1 (2026-12-12, docs/changes/2026-12-12-voice-engine-ve1.md): the Voice engine of the Video Studio — PURE, client-safe
// (scripts/voice-engine-golden.mts). One try = two steps, each shown and redone on its own:
//   1. the voice: a video → ElevenLabs Dubbing (the speaker's own voice, another language; lib/dubbing), or a typed line
//      → her CRM voice (RealVoice, lib/voice/sayServer — any agency voice may be picked);
//   2. the lip-sync: that audio onto the video (LatentSync on WaveSpeed — TEMPORARY, lib/voiceEngine/wavespeed.ts — or
//      VEED on Atlas, a run of the workflow engine on the account's own key). A typed line with no video stops at 1.
// The tries are kept like the dubs: one JSON index per account in the voice store (generations/<owner>/voice-engine/).
import { isDubLanguage } from "@/lib/dubbing/languages";
import { ownerSegment } from "@/lib/voice/keys";

/** what a try makes, from what goes in: a video alone is dubbed, a line alone is said, both = her line on the video */
export type VoiceMode = "dub" | "say" | "sayOn";
export const modeOf = (hasVideo: boolean, hasText: boolean): VoiceMode | null => (hasVideo ? (hasText ? "sayOn" : "dub") : hasText ? "say" : null);
export const MODE_WORDS: Record<VoiceMode, { name: string; out: string }> = {
  dub: { name: "Dub, then lip-sync", out: "A new video: the speech in another language, in the speaker's own voice, her lips moved to it" },
  say: { name: "Make her say", out: "An audio line in her voice" },
  sayOn: { name: "Her line on the video", out: "A new video: your line in her voice, her lips moved to it" },
};

// ── the lip-sync models ──
export type LipModel = "latentsync" | "veed";
export type LipModelInfo = {
  id: LipModel;
  name: string;
  /** who runs it */
  via: "WaveSpeed" | "Atlas";
  /** the Atlas catalog id (via Atlas only) */
  atlas: string | null;
  /** list price per second of video */
  usdPerSecond: number;
  /** TEMPORARY: on WaveSpeed until it is on Atlas (then this row becomes an Atlas one and the WaveSpeed client goes) */
  temporary: boolean;
  note: string;
};
export const LIP_MODELS: readonly LipModelInfo[] = [
  {
    id: "latentsync",
    name: "LatentSync",
    via: "WaveSpeed",
    atlas: null,
    usdPerSecond: 0.01,
    temporary: true,
    note: "Temporary: on WaveSpeed until LatentSync is on Atlas. Slow (a 37 s video took 18 min) and gives 25 fps back.",
  },
  { id: "veed", name: "VEED", via: "Atlas", atlas: "veed/lipsync", usdPerSecond: 0.013, temporary: false, note: "On your Atlas key. A 37 s video took 94 s, same fps." },
];
export const DEFAULT_LIP: LipModel = "latentsync";
export const lipInfo = (id: LipModel): LipModelInfo => LIP_MODELS.find((m) => m.id === id) ?? LIP_MODELS[0];
export const isLipModel = (v: unknown): v is LipModel => v === "latentsync" || v === "veed";
/** the lip-sync's price for a video of `seconds` (null: the length is not known) */
export const lipUsdOf = (id: LipModel, seconds: number | null): number | null =>
  seconds !== null && seconds > 0 ? Math.round(lipInfo(id).usdPerSecond * seconds * 10000) / 10000 : null;

// ── a try ──
export type StepState = "working" | "done" | "failed";
export type VoiceStep =
  | {
      kind: "dub";
      /** ElevenLabs' dubbing_id (the dub is also in the Dubbing page's list) */
      dubId: string;
      target: string;
      state: StepState;
      error: string | null;
      /** the dubbed video (the speech replaced, the lips unchanged) once copied */
      videoUrl: string | null;
      /** its audio, as an MP3, for the lip-sync */
      audioUrl: string | null;
      started_at: string;
    }
  | {
      kind: "say";
      /** RealVoice's line id (the line is also in her voice history) */
      lineId: string;
      voiceId: string;
      voiceName: string;
      spoken: string;
      seconds: number;
      state: StepState;
      error: string | null;
      audioUrl: string | null;
      started_at: string;
    };
export type LipTake = {
  id: string;
  model: LipModel;
  /** the audio it was given (a voice redone later keeps the takes made from the old one) */
  audioUrl: string;
  state: StepState;
  error: string | null;
  /** the lip-synced video, on our storage */
  url: string | null;
  /** WaveSpeed's prediction id (latentsync) */
  job: string | null;
  /** the workflow run on Atlas (veed) */
  runId: string | null;
  created_at: string;
  finished_at: string | null;
};
export type VoiceTry = {
  id: string;
  mode: VoiceMode;
  characterId: string | null;
  /** the video put in (dub, sayOn), on our storage */
  video: string | null;
  /** the typed line (say, sayOn) */
  text: string | null;
  /** what the voice step was asked (kept to redo it) */
  ask: VoiceAsk;
  /** lip-sync straight after the voice (the try's own setting) */
  auto: boolean;
  /** the lip-sync model picked at the press */
  lip: LipModel;
  /** the automatic lip-sync was claimed (once, whichever tab sees the voice done first) */
  autoClaimed: boolean;
  voice: VoiceStep;
  lips: LipTake[];
  created_at: string;
  by: string;
};

/** the voice step's request: a dub's language, or a line's voice and sound */
export type VoiceAsk = {
  target: string;
  voiceId: string | null;
  spoken: boolean;
  place: string;
  preset: "voice_note" | "video" | "dry";
};

export type VoiceBody = {
  characterId: string | null;
  video: string | null;
  text: string | null;
  ask: VoiceAsk;
  auto: boolean;
  lip: LipModel;
};

export const VOICE_TEXT_MAX = 1500;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** POST /api/voice/engine's body → the try to start, or the sentence that refuses it (nothing is paid before this
 *  passes). `isOwnUrl`: the video must be on our storage (the providers read it there). */
export function readVoiceBody(raw: unknown, isOwnUrl: (u: unknown) => boolean): VoiceBody | { error: string } {
  const b = isObj(raw) ? raw : {};
  const characterId = typeof b.characterId === "string" && UUID_RE.test(b.characterId) ? b.characterId.toLowerCase() : null;
  const video = typeof b.video === "string" && b.video.trim() ? b.video.trim() : null;
  if (video && !isOwnUrl(video)) return { error: "The video isn't on our storage yet. Put it in the bar again." };
  const text = typeof b.text === "string" && b.text.trim() ? b.text.trim() : null;
  if (text && text.length > VOICE_TEXT_MAX) return { error: `A line is at most ${VOICE_TEXT_MAX} characters.` };
  const mode = modeOf(!!video, !!text);
  if (!mode) return { error: "Put a video in the bar, or write what she says." };
  if (mode !== "dub" && !characterId) return { error: "Pick the character who says it." };
  const a = isObj(b.ask) ? b.ask : {};
  const target = typeof a.target === "string" ? a.target : "";
  if (mode === "dub" && !isDubLanguage(target)) return { error: "Choose the language to dub into." };
  const preset = mode === "sayOn" ? "video" : a.preset === "video" || a.preset === "dry" ? a.preset : "voice_note";
  const place = typeof a.place === "string" && a.place ? a.place : "auto";
  const voiceId = typeof a.voiceId === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(a.voiceId) ? a.voiceId : null;
  return {
    characterId,
    video,
    text: mode === "dub" ? null : text,
    ask: { target: isDubLanguage(target) ? target : "en", voiceId, spoken: a.spoken !== false, place, preset },
    auto: b.auto !== false,
    lip: isLipModel(b.lip) ? b.lip : DEFAULT_LIP,
  };
}

// ── the stored index ──
export const VOICE_TRIES_MAX = 200;
export const voiceEnginePrefix = (ownerId: string): string => `generations/${ownerSegment(ownerId)}/voice-engine`;
export const voiceEngineIndexKey = (ownerId: string): string => `${voiceEnginePrefix(ownerId)}/index.json`;
export const dubAudioKey = (ownerId: string, tryId: string, dubId: string): string => `${voiceEnginePrefix(ownerId)}/${tryId}/dub-${dubId}.mp3`;
export const lipFileKey = (ownerId: string, tryId: string, takeId: string): string => `${voiceEnginePrefix(ownerId)}/${tryId}/lipsync-${takeId}.mp4`;
export const isTryId = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);

const isTry = (v: unknown): v is VoiceTry => isObj(v) && isTryId(v.id) && isObj(v.voice) && Array.isArray(v.lips) && typeof v.created_at === "string";
export function readTries(raw: unknown): VoiceTry[] {
  return (Array.isArray(raw) ? raw.filter(isTry) : []).sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0));
}
export const findTry = (raw: unknown, id: string): VoiceTry | null => readTries(raw).find((t) => t.id === id) ?? null;
export const withTry = (raw: unknown, t: VoiceTry): VoiceTry[] => [t, ...readTries(raw).filter((x) => x.id !== t.id)].slice(0, VOICE_TRIES_MAX);
export const patchTry = (raw: unknown, id: string, f: (t: VoiceTry) => VoiceTry): VoiceTry[] => readTries(raw).map((t) => (t.id === id ? f(t) : t));
export const withoutTry = (raw: unknown, id: string): VoiceTry[] => readTries(raw).filter((t) => t.id !== id);
export const patchLip = (t: VoiceTry, takeId: string, p: Partial<LipTake>): VoiceTry => ({ ...t, lips: t.lips.map((l) => (l.id === takeId ? { ...l, ...p } : l)) });

/** a try's state as one word: the lip-sync's when there is one (or one is due), else the voice's */
export function tryStateOf(t: VoiceTry): StepState {
  if (t.voice.state !== "done") return t.voice.state;
  if (t.mode === "say") return "done";
  const last = t.lips[0];
  if (!last) return t.auto && !t.autoClaimed ? "working" : "done";
  return last.state;
}
/** the try's result: the newest lip-synced video, else the voice step's own file */
export function tryResultOf(t: VoiceTry): { url: string; kind: "video" | "audio" } | null {
  const lip = t.lips.find((l) => l.state === "done" && l.url);
  if (lip?.url) return { url: lip.url, kind: "video" };
  if (t.voice.kind === "dub" && t.voice.videoUrl) return { url: t.voice.videoUrl, kind: "video" };
  if (t.voice.audioUrl) return { url: t.voice.audioUrl, kind: "audio" };
  return null;
}
/** the automatic lip-sync is due: the voice is done, the try asked for it, nobody claimed it yet */
export const autoLipDue = (t: VoiceTry): boolean => t.mode !== "say" && t.auto && !t.autoClaimed && t.voice.state === "done" && !!t.voice.audioUrl && !t.lips.length;

/** the newest take first */
export const withLip = (t: VoiceTry, l: LipTake): VoiceTry => ({ ...t, lips: [l, ...t.lips.filter((x) => x.id !== l.id)] });

/** an error in plain words that names the step and the model */
export const stepError = (step: "Dub" | "Her line" | "Lip-sync", model: string, why: string): string => `${step} (${model}): ${why.replace(/\s+/g, " ").trim().slice(0, 300) || "it failed"}`;
