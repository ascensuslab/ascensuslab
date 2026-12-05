// RV1c (2026-12-05, docs/VOICE.md "Her voice in the Studio"): "Use her voice" in the Video Studio — PURE, client-safe
// (scripts/her-voice-golden.mts). What she says in the video is her line from RealVoice (POST /api/voice/say, preset
// "video"), said by her cloned voice, instead of the video model's own audio. Two methods, compared by the owner:
//   - "lipsync" (default, any video model): the video is made with its native audio off, then a lip-sync model
//     (VEED or Sync v3) re-syncs her lips to OUR MP3 — the result carries exactly our audio;
//   - "audioref" (only a model whose schema has an audio input): our MP3 goes in as the model's audio reference, one run.
// The two prompt lines below are the wording sent; they will be tuned after the paid tests — change them HERE only.
import type { FieldSpec } from "@/lib/models/types";

/** the line the prompt SENT ends with, lip-sync method ({line} = her spoken line) */
export const HER_VOICE_LIPSYNC_LINE = 'She is talking to the camera, saying: "{line}"';
/** the line the prompt SENT ends with, audio-reference method — the Seedance convention (docs/SEEDANCE25_HANDOFF.md:
 *  the audio reference is named @Audio1, no space, at submit) */
export const HER_VOICE_AUDIOREF_LINE = 'She is talking to the camera in her own voice from @Audio1, saying exactly the words of @Audio1: "{line}"';

/** the cap of "What she says" */
export const HER_VOICE_MAX_CHARS = 400;
/** the video is at least this much longer than her line */
export const HER_VOICE_TAIL_S = 0.5;

export type HerVoiceMethod = "lipsync" | "audioref";
export type LipSyncEngine = "veed" | "sync3";
export const LIPSYNC_ENGINES: readonly { id: LipSyncEngine; model: string; label: string }[] = [
  { id: "veed", model: "veed/lipsync", label: "VEED" },
  { id: "sync3", model: "sync/lipsync-v3", label: "Sync v3" },
];
export const lipSyncModelOf = (e: LipSyncEngine): string => (LIPSYNC_ENGINES.find((x) => x.id === e) ?? LIPSYNC_ENGINES[0]).model;
export const LIPSYNC_NOTE = "Her voice · lip-sync";
/** the stamp's page of a lip-sync pass run: the Studio's strip reads only pages null / "helper", so the pass is never a
 *  try of its own — it belongs to the try it voices (`voiceOf`) */
export const VOICE_PASS_PAGE = "voice";

/** the control's state, kept in the Studio draft (`herVoice`) */
export type HerVoiceDraft = { on: boolean; text: string; spoken: boolean; place: string; method: HerVoiceMethod; engine: LipSyncEngine };
export const HER_VOICE_START: HerVoiceDraft = { on: false, text: "", spoken: true, place: "auto", method: "lipsync", engine: "veed" };

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** a stored draft's herVoice read back; anything else → undefined (the draft then has no herVoice key) */
export function readHerVoiceDraft(v: unknown): HerVoiceDraft | undefined {
  if (!isObj(v)) return undefined;
  return {
    on: v.on === true,
    text: typeof v.text === "string" ? v.text.slice(0, HER_VOICE_MAX_CHARS) : "",
    spoken: v.spoken !== false,
    place: typeof v.place === "string" && v.place ? v.place : "auto",
    method: v.method === "audioref" ? "audioref" : "lipsync",
    engine: v.engine === "sync3" ? "sync3" : "veed",
  };
}

// ── the model's schema ──
/** the model's audio input (Seedance's reference_audios): an upload field taking audio — never a list of voice ids */
export const audioFieldOf = (fields: readonly FieldSpec[]): FieldSpec | null =>
  fields.find((f) => !f.hidden && f.accept === "audio" && (f.kind === "upload" || f.kind === "uploads") && !/voice_?id/i.test(f.name)) ?? null;
export const takesAudio = (fields: readonly FieldSpec[]): boolean => !!audioFieldOf(fields);
/** the model's native-audio switch (Seedance / Veo / LTX / Vidu `generate_audio`, Wan 3.0 `audio`) */
export const nativeAudioFieldOf = (fields: readonly FieldSpec[]): FieldSpec | null =>
  fields.find((f) => f.kind === "boolean" && (f.name === "generate_audio" || f.name === "audio")) ?? null;
export const durationFieldOf = (fields: readonly FieldSpec[]): FieldSpec | null => fields.find((f) => f.name === "duration" && !f.hidden) ?? null;

/** the duration to send for a line of `seconds`: the smallest allowed value ≥ seconds + 0.5 (Smart / -1 never);
 *  none large enough → the largest, `cut` true (the end of her line is cut). null: the field allows no length. */
export function pickDuration(field: FieldSpec, seconds: number): { value: number; cut: boolean } | null {
  const need = seconds + HER_VOICE_TAIL_S;
  const opts = (field.options ?? []).map((o) => Number(o.value)).filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
  if (opts.length) {
    const ok = opts.find((n) => n >= need);
    return ok !== undefined ? { value: ok, cut: false } : { value: opts[opts.length - 1], cut: true };
  }
  const lo = typeof field.min === "number" && field.min > 0 ? field.min : 1;
  const hi = typeof field.max === "number" && field.max > 0 ? field.max : null;
  const whole = field.kind === "integer" || field.kind === "slider" || field.kind === "select" || (field.step ?? 1) >= 1;
  const want = Math.max(lo, whole ? Math.ceil(need) : need);
  if (hi !== null && want > hi) return { value: hi, cut: true };
  return { value: want, cut: false };
}

/** the prompt's last line for a method */
export const herVoicePromptLine = (method: HerVoiceMethod, spoken: string): string =>
  (method === "audioref" ? HER_VOICE_AUDIOREF_LINE : HER_VOICE_LIPSYNC_LINE).replace("{line}", spoken.replace(/\s+/g, " ").trim().replace(/"/g, "'"));

/** the video run's inputs with her voice: the duration, the prompt's last line, the audio input (audioref) or the
 *  native audio off (lipsync). Everything else stays as built. */
export function withHerVoice(
  fields: readonly FieldSpec[],
  inputs: Record<string, unknown>,
  line: { method: HerVoiceMethod; spoken: string; seconds: number; publicUrl: string },
): { ok: true; inputs: Record<string, unknown>; cut: boolean } | { ok: false; error: string } {
  const out = { ...inputs };
  const promptName = fields.find((f) => f.name === "prompt" && !f.hidden)?.name ?? fields.find((f) => f.kind === "textarea" && !f.hidden)?.name;
  if (!promptName || typeof out[promptName] !== "string") return { ok: false, error: "This model takes no prompt." };
  out[promptName] = `${String(out[promptName]).replace(/\s+$/, "")}\n${herVoicePromptLine(line.method, line.spoken)}`;
  let cut = false;
  const dur = durationFieldOf(fields);
  if (dur) {
    const d = pickDuration(dur, line.seconds);
    if (d) {
      out[dur.name] = d.value;
      cut = d.cut;
    }
  }
  if (line.method === "audioref") {
    const a = audioFieldOf(fields);
    if (!a) return { ok: false, error: "This model takes no audio: use Lip-sync pass." };
    out[a.name] = a.kind === "upload" ? line.publicUrl : a.itemObject ? [{ [a.itemObject.urlKey]: line.publicUrl, ...(a.itemObject.typeKey ? { [a.itemObject.typeKey]: "audio" } : {}) }] : [line.publicUrl];
  } else {
    const n = nativeAudioFieldOf(fields);
    if (n) out[n.name] = false;
  }
  return { ok: true, inputs: out, cut };
}

/** the lip-sync model's inputs: the video, our audio, every other required setting at its default (Sync v3's
 *  sync_mode "cut_off") */
export function lipSyncInputsOf(fields: readonly FieldSpec[], videoUrl: string, audioUrl: string): { ok: true; inputs: Record<string, unknown> } | { ok: false; error: string } {
  const shown = fields.filter((f) => !f.hidden);
  const vid = shown.find((f) => f.name === "video_url") ?? shown.find((f) => (f.kind === "upload" || f.kind === "uploads") && f.accept === "video");
  const aud = shown.find((f) => f.name === "audio_url") ?? shown.find((f) => (f.kind === "upload" || f.kind === "uploads") && f.accept === "audio");
  if (!vid || !aud) return { ok: false, error: "The lip-sync model takes no video and audio." };
  const inputs: Record<string, unknown> = {
    [vid.name]: vid.kind === "uploads" ? [videoUrl] : videoUrl,
    [aud.name]: aud.kind === "uploads" ? [audioUrl] : audioUrl,
  };
  for (const f of shown) {
    if (f.name in inputs || !f.required || f.default === undefined || f.default === null) continue;
    inputs[f.name] = f.default;
  }
  return { ok: true, inputs };
}

// ── the stamps ──
/** what a video try records about her voice (its run's params.studio.herVoice) */
export type HerVoiceStamp = { lineId: string; method: HerVoiceMethod; engine: LipSyncEngine | null; audioUrl: string; spoken: string; seconds: number };
export function readHerVoiceStamp(studio: unknown): HerVoiceStamp | null {
  const h = isObj(studio) ? studio.herVoice : null;
  if (!isObj(h) || typeof h.lineId !== "string" || typeof h.audioUrl !== "string" || !/^https:\/\//.test(h.audioUrl)) return null;
  const method: HerVoiceMethod = h.method === "audioref" ? "audioref" : "lipsync";
  return {
    lineId: h.lineId,
    method,
    engine: method === "lipsync" ? (h.engine === "sync3" ? "sync3" : "veed") : null,
    audioUrl: h.audioUrl,
    spoken: typeof h.spoken === "string" ? h.spoken : "",
    seconds: typeof h.seconds === "number" ? h.seconds : 0,
  };
}
/** a lip-sync pass's own stamp (params.studio): its page, the try it voices, the model */
export const voicePassStampOf = (tryId: string, model: string, h: HerVoiceStamp): Record<string, unknown> => ({ v: 1, page: VOICE_PASS_PAGE, model, voiceOf: tryId, herVoice: h });
/** the try a run voices (a lip-sync pass's stamp), else null */
export function voiceOfStamp(studio: unknown): string | null {
  return isObj(studio) && studio.page === VOICE_PASS_PAGE && typeof studio.voiceOf === "string" ? studio.voiceOf : null;
}

/** the public https URL of a stored line — only when the voice store is R2 (the local store's files are not reachable
 *  by a provider) */
export const voicePublicUrl = (mode: "local" | "r2", publicBase: string, key: string): string | null =>
  mode === "r2" && /^https:\/\//.test(publicBase) ? `${publicBase.replace(/\/+$/, "")}/${key}` : null;

export const HER_VOICE_NEEDS_R2 = "Her voice in a video needs the R2 voice store (VOICE_STORE=r2)";
