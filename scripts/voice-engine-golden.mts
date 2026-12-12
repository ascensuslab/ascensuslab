// VE1 (2026-12-12, docs/changes/2026-12-12-voice-engine-ve1.md): the Voice engine's rules — the mode from what goes in,
// the bar's settings and the run's inputs, the system workflow "Voice" valid against the real node registry (and its
// recipe found for a new run), the worker's step ask read (and refused before anything is paid), the signed step call,
// WaveSpeed's answer read. `npm run voice-engine:golden`.
import { strict as assert } from "node:assert";
import { DEFAULT_LIP, LIP_MODELS, VOICE_SLUG, lipUsdOf, modeOf, readVoiceAsk, voiceDefinition } from "@/lib/voiceEngine/model";
import { jobOf } from "@/lib/voiceEngine/wavespeed";
import { signStep, verifyStep } from "@/lib/voiceEngine/stepCall";
import { VOICE_ENGINE, isVoiceEngine, readVoiceSettings, voiceBlocked, voicePriceOf, voiceRunInputs } from "@/lib/studio/voiceEngine";
import { studioKindOf } from "@/lib/studio/play";
import { systemWorkflow } from "@/lib/workflows/system";
import { recipeForNewRun } from "@/lib/recipes";
import { providersOfRun } from "@/lib/providers";

let n = 0;
const ok = (name: string, f: () => void) => {
  f();
  n++;
  console.log(`  ✓ ${name}`);
};
const HER = "11111111-2222-3333-4444-555555555555";
const own = (u: unknown) => typeof u === "string" && u.startsWith("https://storage.ascensuslab.com/");
const VID = "https://storage.ascensuslab.com/uploads/a.mp4";

ok("the engine is a Video Studio engine", () => {
  assert.equal(studioKindOf(VOICE_ENGINE), "video");
  assert.ok(isVoiceEngine(VOICE_ENGINE) && !isVoiceEngine("custom:character-swap-video"));
});
ok("the mode follows what goes in (the reel is always needed)", () => {
  assert.equal(modeOf(true, false), "dub");
  assert.equal(modeOf(true, true), "sayOn");
  assert.equal(modeOf(false, true), null);
  assert.equal(modeOf(false, false), null);
});
ok("the bar: settings read back, LatentSync the default, blocked words", () => {
  const s = readVoiceSettings({ text: " hey ", lip: "nope", target: "fr" });
  assert.equal(s.lip, DEFAULT_LIP);
  assert.equal(DEFAULT_LIP, "latentsync");
  assert.equal(LIP_MODELS[0].id, "latentsync");
  assert.equal(s.target, "fr");
  assert.equal(s.spoken, true);
  assert.match(voiceBlocked({ mode: null, characterId: null, hasVoice: false }) ?? "", /reel/);
  assert.match(voiceBlocked({ mode: "sayOn", characterId: null, hasVoice: true }) ?? "", /character/);
  assert.equal(voiceBlocked({ mode: "dub", characterId: null, hasVoice: false }), null);
});
ok("the run's inputs: a dub sends the language, a line sends her voice; VEED only when picked", () => {
  const dub = voiceRunInputs({ video: VID, characterId: null, s: readVoiceSettings({ target: "es" }), herVoiceId: "v1" });
  assert.deepEqual(dub, { video: VID, target: "es", veed: false });
  const line = voiceRunInputs({ video: VID, characterId: HER, s: readVoiceSettings({ text: " hi ", lip: "veed" }), herVoiceId: "v1" });
  assert.equal(line.text, "hi");
  assert.equal(line.voiceId, "v1");
  assert.equal(line.preset, "video");
  assert.equal(line.veed, true);
});
ok("the system workflow is valid, its recipe runs it, and only VEED asks for the Atlas key", () => {
  const wf = systemWorkflow(voiceDefinition);
  assert.equal(wf.slug, VOICE_SLUG);
  assert.equal(recipeForNewRun({ id: null, slug: wf.slug, version: wf.version, definition: wf.definition })?.slug, VOICE_SLUG);
  assert.deepEqual(providersOfRun(wf.definition.steps, { video: VID, veed: false }), []);
  assert.deepEqual(providersOfRun(wf.definition.steps, { video: VID, veed: true }), ["atlas"]);
});
ok("the step ask: a foreign reel, a bad language, a line without her → refused", () => {
  assert.ok("error" in readVoiceAsk({ video: "https://evil.example/a.mp4" }, own));
  assert.ok("error" in readVoiceAsk({ video: VID, target: "xx" }, own));
  assert.ok("error" in readVoiceAsk({ video: VID, text: "hi" }, own));
  const d = readVoiceAsk({ video: VID, target: "es" }, own);
  assert.ok(!("error" in d) && d.mode === "dub" && d.target === "es" && d.text === null);
  const s = readVoiceAsk({ video: VID, text: "hi", characterId: HER, preset: "dry" }, own);
  assert.ok(!("error" in s) && s.mode === "sayOn" && s.preset === "video");
});
ok("the price: the lip-sync per second", () => {
  assert.equal(lipUsdOf("veed", 10), 0.13);
  assert.equal(lipUsdOf("latentsync", null), null);
  assert.equal(voicePriceOf("dub", "latentsync", 37).usd, 0.37);
  assert.equal(voicePriceOf(null, "veed", 10).usd, null);
  assert.ok(LIP_MODELS.find((m) => m.id === "latentsync")?.temporary);
});
ok("the step call: signed, checked, refused when changed, old or unsigned", () => {
  const env = { ATLAS_KEY_SECRET: "x".repeat(32) };
  const body = JSON.stringify({ op: "lipStatus", userId: HER, job: "j1", runId: "r1" });
  const ts = String(Date.now());
  const sig = signStep(ts, body, env);
  assert.ok(verifyStep(ts, sig, body, Date.now(), env));
  assert.ok(!verifyStep(ts, sig, body + " ", Date.now(), env));
  assert.ok(!verifyStep(ts, sig, body, Date.now() + 10 * 60_000, env));
  assert.ok(!verifyStep(null, sig, body, Date.now(), env));
  assert.ok(!verifyStep(ts, sig, body, Date.now(), { ATLAS_KEY_SECRET: "y".repeat(32) }));
});
ok("WaveSpeed's answer read", () => {
  assert.equal(jobOf({ status: "processing" }).state, "working");
  assert.deepEqual(jobOf({ status: "completed", outputs: ["https://x/y.mp4"] }), { state: "done", url: "https://x/y.mp4", error: null });
  assert.equal(jobOf({ status: "completed", outputs: [] }).state, "failed");
  assert.equal(jobOf({ status: "failed", error: "bad audio" }).error, "bad audio");
});
console.log(`voice-engine golden: ${n}/${n}`);
