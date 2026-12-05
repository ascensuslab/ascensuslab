// RealVoice's ambience import (RV1a, 2026-12-05 — docs/VOICE.md). Copies the agency's 138 public ambience takes (51
// places, ~66 MB, plain downloads: no ElevenLabs call, nothing paid) ONCE into the configured voice store under
// voices/ambience/<file>.mp3 (a take already there is skipped), then writes the manifest voices/ambience.json that the
// mixer and the scene Auto read. A place enters the manifest only when all its takes are in.
//   npm run voice:import-ambience [-- --only bed-night,bus] [-- --dry]
// The store: VOICE_STORE ("local" = .voice-store/ at the repo root, the default outside production; "r2" = Lab's
// buckets) — from the environment, else .env.local (read here; no value is printed).
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const envFile = resolve(root, ".env.local");
if (existsSync(envFile)) process.loadEnvFile(envFile);

const { importAmbience } = await import("@/lib/voice-engine/import-ambience");
const { voiceStore, voiceStoreMode } = await import("@/lib/voice/store");
const { localVoiceRoot } = await import("@/lib/voice/localStore");

const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const mode = voiceStoreMode();
const dry = process.argv.includes("--dry");
console.log(`voice:import-ambience · store ${mode}${mode === "local" ? ` (${localVoiceRoot()})` : ""}${dry ? " · dry run" : ""}`);
const r = await importAmbience({
  store: voiceStore(),
  only: arg("--only")?.split(",").map((s) => s.trim()).filter(Boolean),
  dry,
  log: (l) => console.log(l),
});
console.log(`downloaded ${r.downloaded.length}, already there ${r.skipped.length}, failed ${r.failed.length}, places in the manifest ${r.places.length}`);
for (const f of r.failed) console.error(`failed ${f.key}: ${f.error}`);
process.exit(r.failed.length ? 1 : 0);
