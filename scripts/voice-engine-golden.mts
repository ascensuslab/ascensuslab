// VE1 (2026-12-12, docs/changes/2026-12-12-voice-engine-ve1.md): the Voice engine's pure rules — the mode from what goes
// in, the press body read (and refused before anything is paid), the bar's settings, the index helpers, the try's state,
// the automatic lip-sync's due rule, WaveSpeed's answer read. `npm run voice-engine:golden`.
import { strict as assert } from "node:assert";
import {
  DEFAULT_LIP, LIP_MODELS, autoLipDue, findTry, lipUsdOf, modeOf, patchLip, readTries, readVoiceBody, tryResultOf, tryStateOf, withLip, withTry, withoutTry,
  type VoiceTry,
} from "@/lib/voiceEngine/model";
import { jobOf } from "@/lib/voiceEngine/wavespeed";
import { VOICE_ENGINE, isVoiceEngine, readVoiceSettings, voiceBlocked, voicePressBody, voicePriceOf } from "@/lib/studio/voiceEngine";
import { studioKindOf } from "@/lib/studio/play";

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
ok("the mode follows what goes in", () => {
  assert.equal(modeOf(true, false), "dub");
  assert.equal(modeOf(false, true), "say");
  assert.equal(modeOf(true, true), "sayOn");
  assert.equal(modeOf(false, false), null);
});
ok("the body: nothing in → refused; a foreign video → refused; a dub needs a language", () => {
  assert.ok("error" in readVoiceBody({}, own));
  assert.ok("error" in readVoiceBody({ video: "https://evil.example/a.mp4" }, own));
  assert.ok("error" in readVoiceBody({ video: VID, ask: { target: "xx" } }, own));
  const d = readVoiceBody({ video: VID, ask: { target: "es" } }, own);
  assert.ok(!("error" in d) && d.text === null && d.ask.target === "es" && d.lip === DEFAULT_LIP && d.auto);
});
ok("the body: a line needs her; a line on a video is always the video sound", () => {
  assert.ok("error" in readVoiceBody({ text: "hi" }, own));
  const s = readVoiceBody({ text: "hi", characterId: HER, ask: { preset: "dry" } }, own);
  assert.ok(!("error" in s) && s.ask.preset === "dry");
  const on = readVoiceBody({ text: "hi", characterId: HER, video: VID, ask: { preset: "dry" }, lip: "veed", auto: false }, own);
  assert.ok(!("error" in on) && on.ask.preset === "video" && on.lip === "veed" && !on.auto);
});
ok("the bar: settings read back, blocked words, the press body", () => {
  const s = readVoiceSettings({ text: " hey ", lip: "nope", target: "fr", auto: false });
  assert.equal(s.lip, DEFAULT_LIP);
  assert.equal(s.target, "fr");
  assert.equal(s.auto, false);
  assert.equal(s.spoken, true);
  assert.match(voiceBlocked({ mode: null, characterId: null, hasVoice: false }) ?? "", /video/);
  assert.match(voiceBlocked({ mode: "say", characterId: null, hasVoice: true }) ?? "", /character/);
  assert.equal(voiceBlocked({ mode: "dub", characterId: null, hasVoice: false }), null);
  const b = voicePressBody({ characterId: HER, video: null, s, herVoiceId: "v1" });
  assert.equal(b.text, "hey");
  assert.equal((b.ask as { voiceId: string }).voiceId, "v1");
});
ok("the price: lip-sync per second; a line alone is free here", () => {
  assert.equal(lipUsdOf("veed", 10), 0.13);
  assert.equal(lipUsdOf("latentsync", null), null);
  assert.equal(voicePriceOf("say", "veed", 10).usd, null);
  assert.equal(voicePriceOf("dub", "latentsync", 37).usd, 0.37);
  assert.ok(LIP_MODELS.find((m) => m.id === "latentsync")?.temporary);
});

const base = (p: Partial<VoiceTry> = {}): VoiceTry => ({
  id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
  mode: "dub",
  characterId: null,
  video: VID,
  text: null,
  ask: { target: "en", voiceId: null, spoken: true, place: "auto", preset: "voice_note" },
  auto: true,
  lip: "latentsync",
  autoClaimed: false,
  voice: { kind: "dub", dubId: "dub_123456", target: "en", state: "working", error: null, videoUrl: null, audioUrl: null, started_at: "2026-12-12T08:00:00Z" },
  lips: [],
  created_at: "2026-12-12T08:00:00Z",
  by: "x",
  ...p,
});
ok("the try's state and result", () => {
  const t = base();
  assert.equal(tryStateOf(t), "working");
  const done = base({ voice: { ...(t.voice as Extract<VoiceTry["voice"], { kind: "dub" }>), state: "done", videoUrl: VID, audioUrl: "https://s/a.mp3" } });
  assert.ok(autoLipDue(done));
  assert.equal(tryStateOf(done), "working");
  assert.ok(!autoLipDue({ ...done, autoClaimed: true }));
  assert.ok(!autoLipDue({ ...done, auto: false }));
  assert.deepEqual(tryResultOf(done), { url: VID, kind: "video" });
  const lipped = withLip(done, { id: "l1", model: "veed", audioUrl: "https://s/a.mp3", state: "working", error: null, url: null, job: null, runId: "r", created_at: "x", finished_at: null });
  assert.equal(tryStateOf(lipped), "working");
  const fin = patchLip(lipped, "l1", { state: "done", url: "https://s/l.mp4" });
  assert.equal(tryStateOf(fin), "done");
  assert.deepEqual(tryResultOf(fin), { url: "https://s/l.mp4", kind: "video" });
});
ok("the index: newest first, bad rows dropped, add / find / remove", () => {
  const a = base({ id: "aaaaaaaa-0000-0000-0000-000000000001", created_at: "2026-12-12T08:00:00Z" });
  const b = base({ id: "aaaaaaaa-0000-0000-0000-000000000002", created_at: "2026-12-12T09:00:00Z" });
  const idx = withTry(withTry([{ junk: 1 }], a), b);
  assert.deepEqual(readTries(idx).map((t) => t.id), [b.id, a.id]);
  assert.equal(findTry(idx, a.id)?.id, a.id);
  assert.deepEqual(readTries(withoutTry(idx, b.id)).map((t) => t.id), [a.id]);
});
ok("WaveSpeed's answer read", () => {
  assert.equal(jobOf({ status: "processing" }).state, "working");
  assert.deepEqual(jobOf({ status: "completed", outputs: ["https://x/y.mp4"] }), { state: "done", url: "https://x/y.mp4", error: null });
  assert.equal(jobOf({ status: "completed", outputs: [] }).state, "failed");
  assert.equal(jobOf({ status: "failed", error: "bad audio" }).error, "bad audio");
});
console.log(`voice-engine golden: ${n}/${n}`);
