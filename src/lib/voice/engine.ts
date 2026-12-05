// RV1a (2026-12-05, docs/VOICE.md): the voice engine wired for Lab — SERVER ONLY.
//   store   = voiceStore() (local preview / R2)          mixer = LabMixer (ffmpeg-static, no ffprobe)
//   rewrite = the Claude gateway (CLAUDE_GATEWAY_URL + CLAUDE_GATEWAY_TOKEN, task voice_spoken — the CRM's prompt)
//   voices  = ELEVENLABS_API_KEY (Adam's workspace, key "Ascensus Lab")
// Only these env names reach the engine (an explicit list, so no other Lab variable is picked up by the package — no
// OpenAI-compatible backup is configured: when the gateway fails, the line fails cleanly, nothing is spoken).
// Which voice belongs to which model is the agency's listing (agencyVoices), not the engine's assignments file:
// LabVoiceService answers the engine's assignment reads with the character's voices for that one call, and never
// unlinks a voice (voices are managed in the CRM only).
import { createVoiceEngine } from "@/lib/voice-engine/engine";
import type { EngineDeps } from "@/lib/voice-engine/pipeline/say";
import type { FileStore } from "@/lib/voice-engine/ports";
import type { AssignmentsLike } from "@/lib/voice-engine/voices/resolve";
import { VoiceService, type RemovedLink } from "@/lib/voice-engine/voices/service";
import type { ElevenLabs } from "@/lib/voice-engine/elevenlabs/client";
import { LabMixer } from "@/lib/voice/mixer";

/** The env names the engine is given (values read at call time, never logged). */
export const VOICE_ENV_NAMES = [
  "ELEVENLABS_API_KEY",
  "ELEVENLABS_BASE_URL",
  "ELEVENLABS_MENU_COLLECTION_ID",
  "ELEVENLABS_MENU_COLLECTION_NAME",
  "CLAUDE_GATEWAY_URL",
  "CLAUDE_GATEWAY_TOKEN",
] as const;

export function voiceEnv(env: Record<string, string | undefined> = process.env): Record<string, string | undefined> {
  return Object.fromEntries(VOICE_ENV_NAMES.map((n) => [n, env[n]]));
}

/** The engine's assignments for one creator: her voices, in order (the first = her default). PURE. */
export function assignmentsOf(creator: string, voiceIds: readonly string[]): AssignmentsLike {
  const out: AssignmentsLike = {};
  for (const id of voiceIds) if (id && !out[id]) out[id] = { creators: [creator] };
  return out;
}

export class LabVoiceService extends VoiceService {
  private readonly fixed: AssignmentsLike;
  constructor(deps: { store: FileStore; eleven: ElevenLabs }, fixed: AssignmentsLike) {
    super(deps);
    this.fixed = fixed;
  }
  override async assignments(): Promise<AssignmentsLike> {
    return this.fixed;
  }
  override async assignmentsStrict(): Promise<AssignmentsLike> {
    return this.fixed;
  }
  override async cleanDeadVoices(): Promise<RemovedLink[]> {
    return [];
  }
}

/** The engine's dependencies for one call, `creator` speaking with `voiceIds` (hers, in order). */
export function labEngineFor(store: FileStore, creator: string, voiceIds: readonly string[], env: Record<string, string | undefined> = process.env): EngineDeps {
  const base = createVoiceEngine({ env: voiceEnv(env), store, mixer: new LabMixer() });
  return {
    store: base.store,
    eleven: base.eleven,
    mixer: base.mixer,
    rewriter: base.rewriter,
    voices: new LabVoiceService({ store, eleven: base.eleven }, assignmentsOf(creator, voiceIds)),
  };
}
