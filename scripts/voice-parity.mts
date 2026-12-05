// RealVoice parity test (2026-12-05): the Lab engine says the SAME lines as the agency CRM, with the same voice, the
// same engine (forced), the same sliders (ElevenLabs defaults, as the CRM's `generate`), `spoken: false` (no Claude
// call) and the voice_note preset on a FIXED place (no scene Auto call) — for a blind A/B listening page.
//   npm run voice:parity [-- --lines scripts/fixtures/voice-parity-lines.json] [-- --only 1,4] [-- --dry]
//   npm run voice:parity -- --remix 10   (FREE: mixes again the kept dry voice of line 10 — new random takes — when the
//                                         first mix failed; updates results.json)
// PAID: one ElevenLabs text-to-speech per line (its characters). Nothing else is called. The MP3s go to the configured
// voice store (VOICE_STORE, from the environment or .env.local; no value is printed) under generations/parity/voice/,
// and a summary (what was really used per line) to <store>/generations/parity/results.json.
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const envFile = resolve(root, ".env.local");
if (existsSync(envFile)) process.loadEnvFile(envFile);

const { say } = await import("@/lib/voice-engine/pipeline/say");
const { labEngineFor } = await import("@/lib/voice/engine");
const { voiceStore, voiceStoreMode } = await import("@/lib/voice/store");
const { localVoiceRoot } = await import("@/lib/voice/localStore");

interface ParityLine { n: number; creator: string; voiceId: string; voiceName?: string; engine: string; lang: string; place: string; text: string }

const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const linesFile = resolve(root, arg("--lines") ?? "scripts/fixtures/voice-parity-lines.json");
const only = arg("--only")?.split(",").map((s) => Number(s.trim())).filter((n) => Number.isFinite(n));
const dry = process.argv.includes("--dry");
const all = (JSON.parse(readFileSync(linesFile, "utf8")) as { lines: ParityLine[] }).lines;
const lines = only?.length ? all.filter((l) => only.includes(l.n)) : all;

const mode = voiceStoreMode();
const store = voiceStore();
const prefix = "generations/parity/voice";
console.log(`voice:parity · ${lines.length} line(s) · store ${mode}${mode === "local" ? ` (${localVoiceRoot()})` : ""}${dry ? " · dry run" : ""}`);
if (!process.env.ELEVENLABS_API_KEY) throw new Error("ELEVENLABS_API_KEY is missing.");

const remix = Number(arg("--remix"));
if (Number.isFinite(remix) && remix > 0) {
  const { renderEffects } = await import("@/lib/voice-engine/effects/mixer");
  const { presetEffects } = await import("@/lib/voice-engine/effects/presets");
  const { LabMixer } = await import("@/lib/voice/mixer");
  const { newId } = await import("@/lib/voice-engine/ports");
  const doc = await store.getJson<{ results: Record<string, unknown>[] }>("generations/parity/results.json");
  const row = doc?.results.find((r) => r.n === remix);
  const line = all.find((l) => l.n === remix);
  if (!doc || !row?.dryKey || !line) throw new Error(`No kept dry voice for line ${remix}.`);
  const dryBytes = await store.getBytes(String(row.dryKey));
  if (!dryBytes) throw new Error("The dry voice is missing from the store.");
  const fx = presetEffects("voice_note", line.place)!;
  const out = await renderEffects({ store, mixer: new LabMixer() }, dryBytes, fx);
  if (!out) throw new Error("The mixer failed again.");
  const id = newId();
  const audioKey = `${prefix}/${id}.mp3`;
  await store.putBytes(audioKey, out, "audio/mpeg");
  Object.assign(row, { remixedFrom: row.id, id, audioKey, file: mode === "local" ? store.locate(audioKey) : null, effects: fx, effectsFailed: false, place: line.place, remixed: true });
  await store.putJson("generations/parity/results.json", doc);
  console.log(`#${remix} remixed → ${id} · ${fx.filter} ${fx.noises.join("+")} ${fx.space} ${fx.level} (no ElevenLabs call)`);
  process.exit(0);
}

const results: Record<string, unknown>[] = [];
let failed = 0;
for (const l of lines) {
  const chars = l.text.length;
  if (dry) {
    console.log(`#${l.n} ${l.creator} ${l.voiceId} ${l.engine} ${l.place} · ${chars} chars (dry: nothing sent)`);
    continue;
  }
  const t0 = Date.now();
  try {
    const deps = labEngineFor(store, l.creator, [l.voiceId]);
    const r = await say(deps, {
      creator: l.creator, creatorName: l.creator, text: l.text, lang: l.lang, voiceId: l.voiceId,
      engine: l.engine, preset: "voice_note", place: l.place, spoken: false, by: "parity", prefix,
    });
    const id = r.audioKey.split("/").pop()!.replace(/\.mp3$/, "");
    const row = {
      n: l.n, id, audioKey: r.audioKey, dryKey: r.dryKey, file: mode === "local" ? store.locate(r.audioKey) : null,
      voiceId: r.voiceId, voiceName: r.voiceName, engine: r.engine.used, engineChoice: r.engine.choice, settings: r.settings,
      preset: r.preset, place: r.place, placeAuto: r.placeAuto, effects: r.effects, effectsFailed: r.effectsFailed,
      said: r.said, saidIsText: r.said === l.text, chars: r.chars, notice: r.notice, seconds: Math.round((Date.now() - t0) / 100) / 10,
    };
    results.push(row);
    const fx = r.effects ? `${r.effects.filter} ${r.effects.noises.join("+")} ${r.effects.space} ${r.effects.level}` : "NO EFFECTS";
    console.log(`#${l.n} ${id} · ${r.voiceId} ${r.engine.used} · ${fx}${r.effectsFailed ? " · MIX FAILED" : ""} · ${r.chars} chars · said==text ${row.saidIsText} · ${row.seconds}s`);
    if (r.effectsFailed || r.voiceId !== l.voiceId || r.engine.used !== l.engine || r.place !== l.place) failed++;
  } catch (e) {
    failed++;
    results.push({ n: l.n, error: (e as Error).message });
    console.error(`#${l.n} failed: ${(e as Error).message}`);
  }
}
if (!dry) await store.putJson("generations/parity/results.json", { at: new Date().toISOString(), linesFile, results });
console.log(`done · ${results.length - failed} ok, ${failed} not as asked`);
process.exit(failed ? 1 : 0);
