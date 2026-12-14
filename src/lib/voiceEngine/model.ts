// VE1 (2026-12-12, docs/changes/2026-12-12-voice-engine-ve1.md): the Voice engine of the Video Studio — PURE, client-safe
// (scripts/voice-engine-golden.mts). One try = ONE run of the system workflow "Voice" (its recipe
// src/lib/recipes/voiceEngine.ts), so it is a Studio try like every other engine's: the strip, the sessions, All
// generations, the Lightbox, Save. Its steps:
//   voice    a reel → ElevenLabs Dubbing v2 (the speaker's own voice, another language, at the bar's Speaker similarity;
//            dubV2.ts — VE2), or a reel + a typed line
//            → her CRM voice (RealVoice, lib/voice/sayServer — any agency voice may be picked)
//   lipsync  that audio onto the reel: LatentSync on WaveSpeed (TEMPORARY, lib/voiceEngine/wavespeed.ts; the default) or
//            VEED on Atlas (the model node, the account's own key). The lip-synced video is the try's output.
// The owner (12-12): "you're just adding an engine" — nothing of the Output side is the engine's own.
import { isDubLanguage } from "@/lib/dubbing/languages";
import { ownerSegment } from "@/lib/voice/keys";
import type { WorkflowDefinition } from "@/lib/workflows/types";

/** what a try makes: the reel alone is dubbed; the reel + a line = her line on the reel */
export type VoiceMode = "dub" | "sayOn";
export const modeOf = (hasVideo: boolean, hasText: boolean): VoiceMode | null => (hasVideo ? (hasText ? "sayOn" : "dub") : null);
export const MODE_WORDS: Record<VoiceMode, { name: string; out: string }> = {
  dub: { name: "Dub, then lip-sync", out: "The speech in another language, in the speaker's own voice, the lips moved to it" },
  sayOn: { name: "Her line on the reel", out: "Your line in her voice, her lips moved to it" },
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
/** LatentSync first and the default (the owner, 12-12: "set latency as default") */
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
export const VEED_MODEL = "veed/lipsync";
export const LATENTSYNC_MODEL = "wavespeed-ai/latentsync";
export const lipInfo = (id: LipModel): LipModelInfo => LIP_MODELS.find((m) => m.id === id) ?? LIP_MODELS[0];
export const isLipModel = (v: unknown): v is LipModel => v === "latentsync" || v === "veed";
/** the lip-sync's price for a video of `seconds` (null: the length is not known) */
export const lipUsdOf = (id: LipModel, seconds: number | null): number | null =>
  seconds !== null && seconds > 0 ? Math.round(lipInfo(id).usdPerSecond * seconds * 10000) / 10000 : null;

export const VOICE_TEXT_MAX = 1500;
const PRESETS = ["voice_note", "video", "dry"] as const;

// ── the dub: ElevenLabs Dubbing v2 (VE2 — the web Dubbing page's "v2"; the server half is dubV2.ts) ──
export const DUB_V2_MODEL = "dubbing_v2";
export const DUB_V2_NAME = "ElevenLabs Dubbing v2";
/** Speaker similarity = Dubbing v2's cloning_strength: 0–10 (ElevenLabs' default 7; his 10) */
export const SIMILARITY_MIN = 0;
export const SIMILARITY_MAX = 10;
export const SIMILARITY_DEFAULT = 10;
/** a similarity as sent: a whole number 0–10, anything else → 10 */
export function similarityOf(v: unknown): number {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  if (!Number.isFinite(n)) return SIMILARITY_DEFAULT;
  return Math.min(SIMILARITY_MAX, Math.max(SIMILARITY_MIN, Math.round(n)));
}

// ── the system workflow ──
export const VOICE_SLUG = "voice-engine";
export const VOICE_STEP = { voice: "voice", latentsync: "lipsync", veed: "lipsyncVeed" } as const;
const RETRY = { on: "transient", times: 1 } as const;
export const voiceDefinition: WorkflowDefinition = {
  name: "Dubbing + Lip-sync", // VE5: display only — runs and recipes find it by slug ("voice-engine")
  slug: VOICE_SLUG,
  version: 1,
  description: "A reel → its voice (dubbed by ElevenLabs Dubbing v2 into another language in the speaker's own voice, or her line in her CRM voice) → lip-synced onto the reel (LatentSync on WaveSpeed, or VEED).",
  inputs: [
    { key: "video", type: "video", widget: "upload", label: "The reel", required: true },
    { key: "text", type: "text", widget: "text", label: "What she says", required: false, maxLength: VOICE_TEXT_MAX, note: "none = the reel's own speech is dubbed" },
    { key: "characterId", type: "character", widget: "character", label: "Character", required: false },
    { key: "target", type: "text", widget: "text", label: "Dub into", required: false, maxLength: 12 },
    { key: "similarity", type: "number", widget: "slider", label: "Speaker similarity", required: false, min: SIMILARITY_MIN, max: SIMILARITY_MAX, step: 1, note: "ElevenLabs Dubbing v2's cloning strength; 10 = closest" },
    { key: "voiceId", type: "text", widget: "text", label: "Her voice", required: false, maxLength: 80 },
    { key: "spoken", type: "boolean", widget: "checkbox", label: "Rewrite out loud", required: false },
    { key: "place", type: "text", widget: "text", label: "Place", required: false, maxLength: 80 },
    { key: "preset", type: "text", widget: "text", label: "Sound", required: false, maxLength: 20 },
    { key: "veed", type: "boolean", widget: "checkbox", label: "Lip-sync with VEED (else LatentSync)", required: false },
  ],
  steps: [
    {
      key: VOICE_STEP.voice, kind: "voice", title: "Voice · ElevenLabs",
      with: { video: "$inputs.video", text: "$inputs.text", characterId: "$inputs.characterId", target: "$inputs.target", similarity: "$inputs.similarity", voiceId: "$inputs.voiceId", spoken: "$inputs.spoken", place: "$inputs.place", preset: "$inputs.preset" },
      timeoutS: 3600,
    },
    {
      key: VOICE_STEP.latentsync, kind: "lipsync", title: "Lip-sync · LatentSync (WaveSpeed, temporary)",
      with: { video: "$inputs.video", audio: `$steps.${VOICE_STEP.voice}.outputs.audio`, characterId: "$inputs.characterId" },
      timeoutS: 5400,
    },
    { key: VOICE_STEP.veed, kind: "model", title: "Lip-sync · VEED", with: { model: VEED_MODEL, video_url: "$inputs.video", audio_url: `$steps.${VOICE_STEP.voice}.outputs.audio`, characterId: "$inputs.characterId" }, when: "$inputs.veed", retry: RETRY, timeoutS: 5400 },
  ],
  outputs: [{ key: "video", from: `$steps.${VOICE_STEP.latentsync}.outputs.video` }],
};

// ── VE8 (2026-12-14, docs/changes/2026-12-14-dub-resume-ve8.md): a try whose lip-sync failed, resumed with its dub ──
/** The outline a RESUMED run snapshots: the same workflow (slug, recipe, lip-sync steps) with one more input, the audio
 *  already paid for, which only the server writes (lib/voiceEngine/resume.ts); voiceDefinition does not have it, so a
 *  plain press that sends one is refused. Its `voice` step is a `script` that hands that audio on, not the ElevenLabs
 *  node, ON PURPOSE: the app and the worker deploy separately, and a worker that does not know `audio` yet runs the
 *  step as a node, which a script refuses at once, free. So such a run fails at its first step; it never dubs again. */
export const voiceResumeDefinition: WorkflowDefinition = {
  ...voiceDefinition,
  description: "A reel whose voice was already made by an earlier run → that voice, kept → lip-synced onto the reel (LatentSync on WaveSpeed, or VEED). Nothing is asked of ElevenLabs.",
  inputs: [
    voiceDefinition.inputs.find((i) => i.key === "video")!,
    { key: "audio", type: "audio", widget: "upload", label: "The voice already made", required: true, note: "kept from the run it resumes" },
    voiceDefinition.inputs.find((i) => i.key === "characterId")!,
    voiceDefinition.inputs.find((i) => i.key === "veed")!,
  ],
  steps: [
    {
      key: VOICE_STEP.voice, kind: "script", title: "Voice · already made, kept",
      with: { code: "// runs in src/lib/recipes/voiceEngine.ts", ports: { inputs: [{ key: "audio", type: "any", optional: true }], outputs: [{ key: "audio", type: "any" }] }, audio: "$inputs.audio" },
    },
    ...voiceDefinition.steps.filter((x) => x.key !== VOICE_STEP.voice),
  ],
};

/** the voice step's ask, read from the run's inputs (the worker trusts nothing it is handed) */
export type VoiceAsk = {
  mode: VoiceMode;
  video: string;
  text: string | null;
  characterId: string | null;
  target: string;
  /** Speaker similarity (ElevenLabs Dubbing v2's cloning_strength, 0–10) */
  similarity: number;
  voiceId: string | null;
  spoken: boolean;
  place: string;
  preset: (typeof PRESETS)[number];
};
const s = (v: unknown) => (typeof v === "string" ? v.trim() : "");
export function readVoiceAsk(raw: Record<string, unknown>, isOwnUrl: (u: unknown) => boolean): VoiceAsk | { error: string } {
  const video = s(raw.video);
  if (!video || !isOwnUrl(video)) return { error: "The reel must be one of your own files." };
  const text = s(raw.text).slice(0, VOICE_TEXT_MAX) || null;
  const characterId = s(raw.characterId) || null;
  const target = s(raw.target) || "en";
  if (!text && !isDubLanguage(target)) return { error: "Pick the language to dub into." };
  if (text && !characterId) return { error: "Pick the character who says it." };
  const preset = text ? "video" : (PRESETS as readonly string[]).includes(s(raw.preset)) ? (s(raw.preset) as VoiceAsk["preset"]) : "video";
  return { mode: text ? "sayOn" : "dub", video, text, characterId, target, similarity: similarityOf(raw.similarity), voiceId: s(raw.voiceId) || null, spoken: raw.spoken !== false, place: s(raw.place) || "auto", preset };
}

// ── its files (the voice store's folder, beside the dubs and the lines) ──
export const voiceEnginePrefix = (ownerId: string): string => `generations/${ownerSegment(ownerId)}/voice-engine`;
const safe = (id: string) => id.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 80) || "x";
export const dubAudioKey = (ownerId: string, runId: string, dubId: string): string => `${voiceEnginePrefix(ownerId)}/${safe(runId)}/dub-${safe(dubId)}.mp3`;
export const lipFileKey = (ownerId: string, runId: string, job: string): string => `${voiceEnginePrefix(ownerId)}/${safe(runId)}/lipsync-${safe(job)}.mp4`;

/** an error that names the step and the model */
export const stepError = (step: "Dub" | "Her line" | "Lip-sync" | "Depth map", model: string, why: string): string => `${step} (${model}): ${why.replace(/\s+/g, " ").trim().slice(0, 300) || "it failed"}`;
