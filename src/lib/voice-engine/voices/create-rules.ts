// Creating and editing a voice (screens modelled on ElevenLabs'):
//   • Instant Voice Clone: the ONLY way to create a voice (creation by description, "Design a voice", was retired:
//     it measured far less realistic, see docs/SAVOIR-FAIRE.md);
//   • Edit voice: name + description (POST /v1/voices/{id}/edit);
//   • Remix voice: POST /v1/text-to-voice/{id}/remix → previews → POST /v1/text-to-voice (generated_voice_id).
// Pure rules, tested by test/voices.test.ts. Who may create or delete voices is YOUR access control (not here).
import { isOwnVoice, type OwnershipFields } from "./ownership";

// ---------- Instant Voice Clone ----------

/** 10 MB per file, like ElevenLabs' screen ("Max 10MB per file"). */
export const MAX_SAMPLE_BYTES = 10 * 1024 * 1024;
/** Gauge: "Min 10 sec" → "Best 3 min". */
export const MIN_CLONE_SECONDS = 10;
export const BEST_CLONE_SECONDS = 180;
/** ElevenLabs accepts up to 25 samples per voice. */
export const MAX_CLONE_SAMPLES = 25;

export interface CloneGauge {
  /** Arc fill, 0 → 1 (1 = 3 min or more). */
  fraction: number;
  /** Position of the "Min 10 sec" mark on the arc, 0 → 1. */
  minMark: number;
  /** At least 10 s: cloning is possible. */
  enough: boolean;
  /** 3 min or more: best quality. */
  best: boolean;
}

/** Instant Voice Clone gauge from the TOTAL duration of the samples (seconds). */
export function cloneGauge(totalSeconds: number): CloneGauge {
  const s = Number.isFinite(totalSeconds) && totalSeconds > 0 ? totalSeconds : 0;
  return { fraction: Math.min(1, s / BEST_CLONE_SECONDS), minMark: MIN_CLONE_SECONDS / BEST_CLONE_SECONDS, enough: s >= MIN_CLONE_SECONDS, best: s >= BEST_CLONE_SECONDS };
}

/** Sum of known durations (an unknown or invalid duration counts as 0). */
export function totalDuration(samples: readonly { seconds: number | null | undefined }[]): number {
  return samples.reduce((n, x) => n + (typeof x.seconds === "number" && Number.isFinite(x.seconds) && x.seconds > 0 ? x.seconds : 0), 0);
}

/** "0:42", "3:05". */
export function formatSeconds(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Is a dropped file accepted? null = yes, else the message. */
export function sampleFileError(f: { size: number; type: string }): string | null {
  if (!/^audio\/|^video\/(mp4|quicktime|webm)$/.test(f.type || "")) return "Audio or video files only.";
  if (f.size > MAX_SAMPLE_BYTES) return "This file is larger than 10 MB: cut it or export it smaller, then add it again.";
  return null;
}

/** The create button lights up: a name, at least 10 s of audio, the rights box ticked. */
export function cloneReady(x: { name: string; seconds: number; consent: boolean; samples: number }): boolean {
  return x.name.trim().length > 0 && x.samples > 0 && x.samples <= MAX_CLONE_SAMPLES && x.seconds >= MIN_CLONE_SECONDS && x.consent;
}

/** Mandatory consent message (the rights box, as at ElevenLabs). */
export const CONSENT_REQUIRED = "Confirm that you have the rights or consents to clone this voice.";

// ---------- Edit voice ----------

export const MAX_VOICE_NAME = 100;
export const MAX_VOICE_DESCRIPTION = 1000;

export type Parsed<T> = { ok: true; value: T } | { ok: false; status: number; error: string };
const fail = (status: number, error: string): { ok: false; status: number; error: string } => ({ ok: false, status, error });

/** Body of "rename" (Edit voice): voiceId, required name, optional description. */
export function parseEditVoice(body: Record<string, unknown>): Parsed<{ voiceId: string; name: string; description: string | undefined }> {
  const voiceId = String(body.voiceId ?? "").trim();
  const name = String(body.name ?? "").trim();
  if (!voiceId) return fail(400, "Pick a voice first.");
  if (!name) return fail(400, "Give the voice a name.");
  if (name.length > MAX_VOICE_NAME) return fail(400, `A voice name is limited to ${MAX_VOICE_NAME} characters.`);
  const description = body.description == null ? undefined : String(body.description).trim();
  if (description && description.length > MAX_VOICE_DESCRIPTION) return fail(400, `A description is limited to ${MAX_VOICE_DESCRIPTION} characters.`);
  return { ok: true, value: { voiceId, name, description } };
}

// ---------- Remix voice ----------

/** ElevenLabs' four steps (Low / Medium / High / Max) → API `prompt_strength` (0 → 1). The doc gives no value per
 *  step: regular quarters, Max = full transformation. */
export const REMIX_STRENGTHS = [
  { id: "low", label: "Low", value: 0.25, hint: "Subtle changes, keeps most of the original voice." },
  { id: "medium", label: "Medium", value: 0.5, hint: "Changes key traits, keeps the voice recognisable." },
  { id: "high", label: "High", value: 0.75, hint: "Follows the prompt closely; the tone can change a lot." },
  { id: "max", label: "Max", value: 1, hint: "Full transformation: the voice can change entirely." },
] as const;
export type RemixStrength = (typeof REMIX_STRENGTHS)[number]["id"];
export const DEFAULT_REMIX_STRENGTH: RemixStrength = "medium";

export function strengthValue(id: unknown): number | null {
  return REMIX_STRENGTHS.find((s) => s.id === id)?.value ?? null;
}

/** Text read by the previews: 100 to 1,000 characters (API doc); empty = text written by ElevenLabs. */
export const REMIX_SCRIPT_MIN = 100;
export const REMIX_SCRIPT_MAX = 1000;
export const REMIX_PROMPT_MIN = 5;
export const REMIX_PROMPT_MAX = 1000;

export interface RemixPreviewsRequest { voiceId: string; prompt: string; strength: RemixStrength; promptStrength: number; script: string | null }

export function parseRemixPreviews(body: Record<string, unknown>): Parsed<RemixPreviewsRequest> {
  const voiceId = String(body.voiceId ?? "").trim();
  const prompt = String(body.prompt ?? "").trim();
  const script = String(body.script ?? "").trim();
  if (!voiceId) return fail(400, "Pick the voice to remix.");
  if (prompt.length < REMIX_PROMPT_MIN) return fail(400, "Describe how the voice should change.");
  if (prompt.length > REMIX_PROMPT_MAX) return fail(400, `The prompt is limited to ${REMIX_PROMPT_MAX} characters.`);
  if (script && (script.length < REMIX_SCRIPT_MIN || script.length > REMIX_SCRIPT_MAX)) {
    return fail(400, `The script must be between ${REMIX_SCRIPT_MIN} and ${REMIX_SCRIPT_MAX} characters, or empty.`);
  }
  const strength = (body.strength ?? DEFAULT_REMIX_STRENGTH) as RemixStrength;
  const promptStrength = strengthValue(strength);
  if (promptStrength === null) return fail(400, "Unknown strength.");
  return { ok: true, value: { voiceId, prompt, strength, promptStrength, script: script || null } };
}

/** Only our voices can be remixed (cloned, designed or remixed in the account). */
export function canRemixVoice(v: (OwnershipFields & { voice_id?: string }) | null | undefined): boolean {
  return Boolean(v) && isOwnVoice(v!);
}

export interface RemixCreateRequest { previewId: string; name: string; description: string; sourceVoiceId: string | null }

export function parseRemixCreate(body: Record<string, unknown>): Parsed<RemixCreateRequest> {
  const previewId = String(body.previewId ?? "").trim();
  const name = String(body.name ?? "").trim();
  if (!previewId) return fail(400, "Pick a preview first.");
  if (!name) return fail(400, "Give the voice a name.");
  if (name.length > MAX_VOICE_NAME) return fail(400, `A voice name is limited to ${MAX_VOICE_NAME} characters.`);
  const raw = String(body.description ?? "").trim();
  if (raw.length > MAX_VOICE_DESCRIPTION) return fail(400, `A description is limited to ${MAX_VOICE_DESCRIPTION} characters.`);
  const sourceVoiceId = typeof body.sourceVoiceId === "string" && body.sourceVoiceId.trim() ? body.sourceVoiceId.trim() : null;
  return { ok: true, value: { previewId, name, description: remixDescription(raw, name), sourceVoiceId } };
}

/** ElevenLabs requires a description (the old endpoint wanted 20 characters at least). */
export function remixDescription(description: string, name: string): string {
  const d = description.trim();
  if (d.length >= 20) return d.slice(0, MAX_VOICE_DESCRIPTION);
  return `Remixed voice made in the CRM: ${d || name}`.slice(0, MAX_VOICE_DESCRIPTION);
}

/** Quick suggestions of the remix screen (ElevenLabs' three + accent, age, pace, breath, energy). */
export const REMIX_SUGGESTIONS = [
  "Give this voice a thick British accent.",
  "Create the female equivalent of this voice",
  "Make this voice very deep, husky, and seductive.",
  "Make this voice sound five years younger.",
  "Make her speak slower, softer and more breathy, almost whispering.",
  "Give this voice more energy: bubbly, upbeat and playful.",
] as const;

/** How to write a good remix prompt (from ElevenLabs' Voice Remixing doc). */
export const REMIX_GUIDE = [
  "Describe the change, not the whole voice: accent, age, gender, pitch, pace, tone or emotion.",
  "One or two changes at a time give the cleanest result; remix the remix to go further.",
  "Strength: Low keeps most of the voice, Medium is balanced, High follows the prompt closely, Max can change the voice entirely.",
  "The original voice is never modified: each saved remix is a new voice.",
  "Remixing uses ElevenLabs credits, based on the length of the script the previews read.",
] as const;

// ---------- Design a voice: retired ----------

export const RETIRED_VOICE_ACTIONS: ReadonlySet<string> = new Set(["design-previews", "design-create"]);
export function retiredVoiceAction(action: string): string | null {
  return RETIRED_VOICE_ACTIONS.has(action) ? "Design a voice was removed: clone a voice, or remix one of ours instead." : null;
}

// ---------- ElevenLabs errors in plain English ----------

export function friendlyVoiceError(message: string): string {
  const m = String(message ?? "");
  if (/voice_limit_reached|voice limit|maximum (amount|number) of (custom )?voices|too many voices|no (free )?voice slot/i.test(m)) {
    return "The ElevenLabs plan has no free voice slot left. Delete a voice you no longer use, then try again.";
  }
  if (/quota_exceeded|insufficient|not enough credits|credits? (left|remaining)/i.test(m)) return "Not enough ElevenLabs credits left this month for this.";
  if (/ElevenLabs 409/.test(m)) return "ElevenLabs is still working on the previous remix. Try again in a few seconds.";
  if (/voice_not_found|ElevenLabs 404/i.test(m)) return "That voice no longer exists on ElevenLabs.";
  if (/remix/i.test(m) && /not (allowed|supported|eligible)|cannot|can't/i.test(m)) return "This voice can't be remixed: only voices cloned, designed or remixed in our account can be.";
  if (/ElevenLabs 401|invalid_api_key|missing_permissions/i.test(m)) return "The ElevenLabs key doesn't allow this. Tell the account owner.";
  if (/exceeds your user quota/i.test(m)) return "This ElevenLabs member has reached their personal credit limit (Workspace settings › Members): raise it or wait for the reset.";
  return m;
}
