// RV1a (2026-12-05, docs/VOICE.md): which voice store this server uses — env VOICE_STORE = "local" | "r2".
// Default: "local" outside production (the preview), "r2" in production. Anything else is refused by name.
import type { FileStore } from "@/lib/voice-engine/ports";
import { localVoiceStore } from "@/lib/voice/localStore";
import { R2VoiceStore } from "@/lib/voice/r2Store";

export type VoiceStoreMode = "local" | "r2";

/** The mode the env asks for (PURE — scripts/voice-golden.mts). */
export function voiceStoreMode(env: Record<string, string | undefined> = process.env): VoiceStoreMode {
  const raw = (env.VOICE_STORE ?? "").trim().toLowerCase();
  if (raw === "local" || raw === "r2") return raw;
  if (raw) throw new Error(`VOICE_STORE must be "local" or "r2".`);
  return env.NODE_ENV === "production" ? "r2" : "local";
}

let r2: R2VoiceStore | null = null;

/** This server's voice store. */
export function voiceStore(env: Record<string, string | undefined> = process.env): FileStore {
  return voiceStoreMode(env) === "local" ? localVoiceStore() : (r2 ??= new R2VoiceStore());
}
