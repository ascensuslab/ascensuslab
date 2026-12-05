// RV1a (2026-12-05, docs/VOICE.md): the voice store on the local disk — SERVER ONLY. The preview's store (VOICE_STORE
// unset or "local"): a directory `.voice-store/` at the repo root (gitignored), or VOICE_STORE_DIR. It IS the engine's
// own reference store (FsStore: keys are relative paths, writes are atomic — a temporary file then a rename —, updateJson
// serialized per key, a strict read never taken as "empty", `locate(key)` = the absolute path, so ffmpeg reads the
// ambience takes from the disk). One instance per server process, so the per-key lock holds across requests.
import { resolve } from "node:path";
import { FsStore } from "@/lib/voice-engine/store/fs-store";

export const LOCAL_VOICE_STORE_DIR = ".voice-store";

/** The local store's root: VOICE_STORE_DIR, else `<cwd>/.voice-store`. */
export const localVoiceRoot = (env: Record<string, string | undefined> = process.env): string =>
  resolve(/*turbopackIgnore: true*/ env.VOICE_STORE_DIR?.trim() || LOCAL_VOICE_STORE_DIR);

export class LocalVoiceStore extends FsStore {}

const G = globalThis as typeof globalThis & { __rsLocalVoiceStore?: LocalVoiceStore };

/** The process's local store (one per root). */
export function localVoiceStore(root = localVoiceRoot()): LocalVoiceStore {
  const cur = G.__rsLocalVoiceStore;
  if (cur && cur.root === resolve(/*turbopackIgnore: true*/ root)) return cur;
  return (G.__rsLocalVoiceStore = new LocalVoiceStore(root));
}
