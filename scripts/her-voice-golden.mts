// RV1c golden (2026-12-05 — docs/VOICE.md "Her voice in the Studio"): the pure helpers of lib/voice/herVoice.ts on the
// real saved schemas (scripts/fixtures/models/schemas, normalised by lib/models/schema.ts) — the duration pick, the
// audio input test, the native-audio switch, the video run's inputs for both methods, the lip-sync inputs, the stamps,
// the draft reader, the public URL. No network, nothing paid.   npm run voice:her-golden
import { readFileSync } from "node:fs";
import { normalizeSchema } from "@/lib/models/schema";
import type { FieldSpec } from "@/lib/models/types";
import {
  HER_VOICE_AUDIOREF_LINE, HER_VOICE_LIPSYNC_LINE, HER_VOICE_START, LIPSYNC_ENGINES, VOICE_PASS_PAGE, audioFieldOf, herVoicePromptLine,
  lipSyncInputsOf, lipSyncModelOf, nativeAudioFieldOf, pickDuration, readHerVoiceDraft, readHerVoiceStamp, takesAudio, voiceOfStamp,
  voicePassStampOf, voicePublicUrl, withHerVoice, type HerVoiceStamp,
} from "@/lib/voice/herVoice";
import { readDraft } from "@/lib/studio/play";

let fail = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) console.log(`ok   ${name}`);
  else {
    fail++;
    console.log(`FAIL ${name}\n     got  ${g}\n     want ${w}`);
  }
};
const fieldsOf = (file: string): FieldSpec[] =>
  normalizeSchema({ id: file, kind: "video" } as never, JSON.parse(readFileSync(`scripts/fixtures/models/schemas/${file}.json`, "utf8"))).fields;

const SD25 = fieldsOf("bytedance-seedance-2.5-reference-to-video");
const SD20I = fieldsOf("bytedance-seedance-2.0-image-to-video");
const WAN = fieldsOf("alibaba-wan-3.0-prime-reference-to-video");
const VEO = fieldsOf("google-veo3.1-image-to-video");
const KLING = fieldsOf("kwaivgi-kling-v4.0-reference-to-video");
const GEM = fieldsOf("google-gemini-omni-1.2-flash-image-to-video");
const VEED = fieldsOf("veed-lipsync");
const SYNC = fieldsOf("sync-lipsync-v3");

// ── the schema tests ──
eq("audio input: Seedance 2.5 reference_audios (uploads)", audioFieldOf(SD25)?.name ?? null, "reference_audios");
eq("audio input: none on Seedance image-to-video, Wan, Veo", [takesAudio(SD20I), takesAudio(WAN), takesAudio(VEO)], [false, false, false]);
eq("audio input: Kling voice_ids is no audio file", takesAudio(KLING), false);
eq("native audio: generate_audio (Seedance, Veo), audio (Wan), none (Kling)", [nativeAudioFieldOf(SD25)?.name, nativeAudioFieldOf(VEO)?.name, nativeAudioFieldOf(WAN)?.name, nativeAudioFieldOf(KLING)?.name ?? null], ["generate_audio", "generate_audio", "audio", null]);

// ── the duration ──
const dur = (f: FieldSpec[]) => f.find((x) => x.name === "duration")!;
eq("duration: Seedance 2.5, 6.2 s → 7 (≥ 6.7, never -1)", pickDuration(dur(SD25), 6.2), { value: 7, cut: false });
eq("duration: Seedance 2.5, 1 s → 4 (its smallest)", pickDuration(dur(SD25), 1), { value: 4, cut: false });
eq("duration: Seedance 2.0, 16 s → 15, cut", pickDuration(dur(SD20I), 16), { value: 15, cut: true });
eq("duration: Veo [8,4,6], 3.6 s → 6", pickDuration(dur(VEO), 3.6), { value: 6, cut: false });
eq("duration: Veo, 7.6 s → 8 (exactly ≥ 8.1? no → largest, cut)", pickDuration(dur(VEO), 7.6), { value: 8, cut: true });
eq("duration: Gemini slider 3-15, 4.2 s → 5", pickDuration(dur(GEM), 4.2), { value: 5, cut: false });
eq("duration: Gemini slider 3-15, 20 s → 15, cut", pickDuration(dur(GEM), 20), { value: 15, cut: true });

// ── the prompt lines ──
eq("lip-sync line wording", herVoicePromptLine("lipsync", ' Hey  you, "come" here '), "She is talking to the camera, saying: \"Hey you, 'come' here\"");
eq("audio-ref line names @Audio1 (no space)", /@Audio1/.test(HER_VOICE_AUDIOREF_LINE) && !/@Audio 1/.test(HER_VOICE_AUDIOREF_LINE), true);
eq("both wordings carry {line}", [HER_VOICE_LIPSYNC_LINE.includes("{line}"), HER_VOICE_AUDIOREF_LINE.includes("{line}")], [true, true]);

// ── the video run's inputs ──
const URL = "https://storage.ascensuslab.com/generations/u/voice/abc123.mp3";
const base = { prompt: "She walks in the park", duration: 5, generate_audio: true, reference_images: ["https://x/a.png"] };
const lip = withHerVoice(SD25, base, { method: "lipsync", spoken: "Hi babe", seconds: 3.1, publicUrl: URL });
eq("lipsync on Seedance: duration 4, native audio off, the line appended, no audio input", lip, {
  ok: true,
  inputs: { prompt: 'She walks in the park\nShe is talking to the camera, saying: "Hi babe"', duration: 4, generate_audio: false, reference_images: ["https://x/a.png"] },
  cut: false,
});
const ref = withHerVoice(SD25, base, { method: "audioref", spoken: "Hi babe", seconds: 9.8, publicUrl: URL });
eq("audioref on Seedance: duration 11, reference_audios = [url], native audio kept", ref.ok && [ref.inputs.duration, ref.inputs.reference_audios, ref.inputs.generate_audio, String(ref.inputs.prompt).endsWith(herVoicePromptLine("audioref", "Hi babe"))], [11, [URL], true, true]);
eq("audioref on a model without audio → refused", withHerVoice(VEO, { prompt: "x" }, { method: "audioref", spoken: "a", seconds: 1, publicUrl: URL }).ok, false);
eq("lipsync on Wan: audio false", (() => { const w = withHerVoice(WAN, { prompt: "x", audio: true, duration: 5 }, { method: "lipsync", spoken: "a", seconds: 2, publicUrl: URL }); return w.ok && [w.inputs.audio, w.inputs.duration]; })(), [false, 3]);
eq("the input object is not changed", base.prompt, "She walks in the park");

// ── the lip-sync models ──
eq("engines: VEED veed/lipsync, Sync v3 sync/lipsync-v3", LIPSYNC_ENGINES.map((e) => [e.id, e.model, lipSyncModelOf(e.id)]), [["veed", "veed/lipsync", "veed/lipsync"], ["sync3", "sync/lipsync-v3", "sync/lipsync-v3"]]);
eq("VEED inputs: video_url + audio_url", lipSyncInputsOf(VEED, "https://v/1.mp4", URL), { ok: true, inputs: { video_url: "https://v/1.mp4", audio_url: URL } });
eq("Sync v3 inputs: + sync_mode cut_off (its default)", lipSyncInputsOf(SYNC, "https://v/1.mp4", URL), { ok: true, inputs: { video_url: "https://v/1.mp4", audio_url: URL, sync_mode: "cut_off" } });
eq("a model without video + audio → refused", lipSyncInputsOf(SD20I, "a", "b").ok, false);

// ── the stamps ──
const st: HerVoiceStamp = { lineId: "abc123", method: "lipsync", engine: "sync3", audioUrl: URL, spoken: "Hi babe", seconds: 3.1 };
eq("try stamp read back", readHerVoiceStamp({ v: 1, model: "m", herVoice: st }), st);
eq("try stamp: audioref has no engine", readHerVoiceStamp({ herVoice: { ...st, method: "audioref" } })?.engine ?? null, null);
eq("try stamp: none / not https → null", [readHerVoiceStamp({ v: 1 }), readHerVoiceStamp({ herVoice: { ...st, audioUrl: "/api/voice/file/abc123" } })], [null, null]);
const pass = voicePassStampOf("run-1", "sync/lipsync-v3", st);
eq("pass stamp: page voice, voiceOf the try", [pass.page, voiceOfStamp(pass), voiceOfStamp({ v: 1, model: "m" })], [VOICE_PASS_PAGE, "run-1", null]);

// ── the draft ──
eq("draft: absent → no herVoice key (the default draft is unchanged)", "herVoice" in readDraft({ v: 1, model: "m", prompt: "", pictures: [], settings: {}, characterId: null, tries: 1, template: null }), false);
eq("draft: read back, clamped", readDraft({ v: 1, model: "m", herVoice: { on: true, text: "x".repeat(500), spoken: false, place: "", method: "audioref", engine: "sync3" } }).herVoice, { on: true, text: "x".repeat(400), spoken: false, place: "auto", method: "audioref", engine: "sync3" });
eq("draft: start values", HER_VOICE_START, { on: false, text: "", spoken: true, place: "auto", method: "lipsync", engine: "veed" });
eq("draft: junk → defaults", readHerVoiceDraft({ method: "x", engine: 3 }), { on: false, text: "", spoken: true, place: "auto", method: "lipsync", engine: "veed" });

// ── the public URL ──
eq("public URL: r2 → base/key, local → null", [voicePublicUrl("r2", "https://storage.ascensuslab.com/", "generations/u/voice/a.mp3"), voicePublicUrl("local", "https://storage.ascensuslab.com", "k")], ["https://storage.ascensuslab.com/generations/u/voice/a.mp3", null]);
const say = readFileSync("src/app/api/voice/say/route.ts", "utf8");
eq("say route answers publicUrl from the store mode", /publicUrl: voicePublicUrl\(mode,/.test(say), true);

console.log(fail ? `\n${fail} FAILED` : "\nall passed");
process.exit(fail ? 1 : 0);
