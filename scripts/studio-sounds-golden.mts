// AU1 golden (2026-12-12 — docs/changes/2026-12-12-studio-sounds.md): the Studio's sounds on the real saved schemas
// (scripts/fixtures/models/schemas, normalised by lib/models/schema.ts) — which input takes them, how they go in, the
// stored list, the prompt's @aud tags, the drop's audio files, the draft and the stamp. No network, nothing paid.
//   npm run studio:sounds-golden
import { readFileSync } from "node:fs";
import { normalizeSchema } from "@/lib/models/schema";
import type { FieldSpec } from "@/lib/models/types";
import { isSoundUrl, placeSounds, readSounds, soundFieldOf, soundRoomOf, soundTagsOf, soundsLine, usedSounds } from "@/lib/studio/sounds";
import { missingTags, normalizeTags, toModelPrompt, tagWordsOf } from "@/lib/studio/tags";
import { soundFile, sortFiles } from "@/lib/mediaDrop";
import { newDraft, openedDraft, readDraft, readStudioStamp, stampOf } from "@/lib/studio/play";
import { buildStudioInputs } from "@/lib/studio/studioInputs";
import { storageBase } from "@/lib/brand";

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
const SD20 = fieldsOf("bytedance-seedance-2.0-reference-to-video");
const HW = fieldsOf("alibaba-happywan-reference-to-video");
const WAN27 = fieldsOf("alibaba-wan-2.7-image-to-video");
const WAN30 = fieldsOf("alibaba-wan-3.0-prime-reference-to-video");
const KLING = fieldsOf("kwaivgi-kling-v4.0-reference-to-video");
const OMNI = fieldsOf("bytedance-avatar-omni-human-v1.5");

const S = storageBase();
const a1 = `${S}/uploads/acc/1-a.mp3`;
const a2 = `${S}/uploads/acc/2-b.wav`;
const a3 = `${S}/uploads/acc/voices/v-123.mp3`;

// ── which input takes sounds ──
eq("Seedance 2.5 r2v: reference_audios, 10", [soundFieldOf(SD25)?.name ?? null, soundRoomOf(SD25)], ["reference_audios", 10]);
eq("Seedance 2.0 r2v: reference_audios, 3", [soundFieldOf(SD20)?.name ?? null, soundRoomOf(SD20)], ["reference_audios", 3]);
eq("HappyWan r2v: reference_audios, 10", [soundFieldOf(HW)?.name ?? null, soundRoomOf(HW)], ["reference_audios", 10]);
eq("Wan 2.7 i2v: audio, 1", [soundFieldOf(WAN27)?.name ?? null, soundRoomOf(WAN27)], ["audio", 1]);
eq("OmniHuman 1.5: audio_url, 1", [soundFieldOf(OMNI)?.name ?? null, soundRoomOf(OMNI)], ["audio_url", 1]);
eq("Wan 3.0: none", [soundFieldOf(WAN30), soundRoomOf(WAN30)], [null, 0]);
eq("Kling 4.0: voice_ids are not sounds", [soundFieldOf(KLING), soundRoomOf(KLING)], [null, 0]);
eq("count line: Seedance 2.5", soundsLine(SD25, 1), "Sounds 1 of 10");
eq("count line: none on Wan 3.0", soundsLine(WAN30, 0), "");

// ── how they go in ──
eq("placed: a list of URLs", placeSounds(SD25, [{ url: a1 }, { url: a2 }]), { ok: true, name: "reference_audios", value: [a1, a2] });
eq("placed: one file", placeSounds(WAN27, [{ url: a1 }]), { ok: true, name: "audio", value: a1 });
eq("placed: too many for one", placeSounds(WAN27, [{ url: a1 }, { url: a2 }]), { ok: false, error: "This model takes at most 1 sound; 2 are ticked." });
eq("placed: none on a model without", placeSounds(WAN30, [{ url: a1 }]), { ok: false, error: "This model takes no audio: untick the sound." });
eq("placed: nothing ticked → nothing", placeSounds(WAN30, []), { ok: true, name: null, value: null });
const built = buildStudioInputs(SD25, "she talks, voice of @Audio1", {}, [{ url: `${S}/uploads/acc/face.jpg`, kind: "image" }], [{ url: a1 }]);
eq("built: Seedance 2.5 gets the picture and the sound", built.ok ? [built.inputs.reference_images, built.inputs.reference_audios] : built, [[`${S}/uploads/acc/face.jpg`], [a1]]);
const builtNone = buildStudioInputs(SD25, "x", {}, [{ url: `${S}/uploads/acc/face.jpg`, kind: "image" }]);
eq("built: no sound → no audio input", builtNone.ok ? "reference_audios" in builtNone.inputs : builtNone, false);

// ── the stored list ──
eq("read: our storage only, each once", readSounds([{ url: a1, label: "A" }, { url: a1, label: "again" }, { url: "https://evil.example/x.mp3", label: "B" }, { url: a2, off: true, voiceId: "v1" }]), [
  { url: a1, label: "A", from: "" },
  { url: a2, label: "Sound", from: "", off: true, voiceId: "v1" },
]);
eq("used + tags: the left out get none", [usedSounds(readSounds([{ url: a1 }, { url: a2, off: true }, { url: a3 }])).map((x) => x.url), soundTagsOf([{}, { off: true }, {}])], [[a1, a3], ["aud1", "", "aud2"]]);
eq("a sound URL by its extension", [isSoundUrl(a1), isSoundUrl(a2), isSoundUrl(`${S}/x.mp4`), isSoundUrl(`${S}/x.jpg`)], [true, true, false, false]);

// ── the prompt's tags ──
eq("normalize: @Audio1 / audio 2 / aud3 → @audN", normalizeTags("voice @Audio1, then audio 2 and aud3"), "voice @aud1, then @aud2 and @aud3");
eq("normalize: 'sound' and 'voice' stay prose", normalizeTags("a sound 2 seconds long, her voice 1"), "a sound 2 seconds long, her voice 1");
eq("to a video model: @Audio1", toModelPrompt("@img1 says it in @aud1", "bytedance/seedance-2.5/reference-to-video", "video"), "@Image1 says it in @Audio1");
eq("to a picture model: audio 1", toModelPrompt("@aud1", "bytedance/seedream-v5.5/edit", "image"), "audio 1");
eq("missing: @aud2 with one sound", missingTags("@img1 @aud1 @aud2", ["img1", "aud1"]), ["aud2"]);
eq("the @ menu finds aud1 by 'audio1'", tagWordsOf("aud1"), ["audio1"]);
eq("normalize stays idempotent", normalizeTags(normalizeTags("@Audio1 image 2")), "@aud1 @img2");

// ── the drop's audio files ──
const mp3 = new File([new Uint8Array(4)], "her line.mp3", { type: "audio/mpeg" });
const m4a = new File([new Uint8Array(4)], "take.m4a", { type: "" });
const pdf = new File([new Uint8Array(4)], "notes.pdf", { type: "application/pdf" });
const jpg = new File([new Uint8Array(4)], "face.jpg", { type: "image/jpeg" });
eq("sound file: an MP3 as it is", soundFile(mp3)?.type ?? null, "audio/mpeg");
eq("sound file: an .m4a with no type gets its extension's", soundFile(m4a)?.type ?? null, "audio/mp4");
eq("sound file: a PDF is not one", soundFile(pdf), null);
const took = sortFiles([mp3, jpg, pdf, m4a], "media", true);
eq("sorted with sounds", [took.files.map((f) => f.name), took.sounds.map((f) => f.name), took.refused], [["face.jpg"], ["her line.mp3", "take.m4a"], ["notes.pdf: a picture or a video or a sound only"]]);
const no = sortFiles([mp3, jpg], "media");
eq("sorted without sounds: the MP3 refused as before", [no.files.map((f) => f.name), no.sounds.length, no.refused], [["face.jpg"], 0, ["her line.mp3: a picture or a video only"]]);

// ── the draft, the stamp, a try opened again ──
const d = readDraft({ ...newDraft(), model: "bytedance/seedance-2.5/reference-to-video", sounds: [{ url: a1, label: "Voice", from: "Her voice", voiceId: "v1" }, { url: a2, label: "Off", from: "Upload", off: true }] });
eq("draft: the sounds back", d.sounds?.map((x) => x.label), ["Voice", "Off"]);
const st = stampOf(d);
eq("stamp: the used sounds only", st.sounds?.map((x) => x.label), ["Voice"]);
eq("stamp read back", readStudioStamp(JSON.parse(JSON.stringify(st)))?.sounds?.map((x) => x.url), [a1]);
eq("a try opened again: its sounds", openedDraft({ studio: st }, newDraft())?.sounds?.map((x) => x.url), [a1]);
eq("a try without a stamp: the sound URL is a sound, not a picture", (() => {
  const o = openedDraft({ inputs: { prompt: "x", reference_images: [`${S}/uploads/acc/face.jpg`], reference_audios: [a1] }, model: "bytedance/seedance-2.5/reference-to-video" }, newDraft());
  return [o?.pictures.map((p) => p.url), o?.sounds?.map((x) => x.url)];
})(), [[`${S}/uploads/acc/face.jpg`], [a1]]);
eq("no sounds: none stamped, none in the draft", [Object.keys(stampOf(newDraft())).includes("sounds"), Object.keys(readDraft(newDraft())).includes("sounds")], [false, false]);

if (fail) {
  console.log(`\n${fail} failed`);
  process.exit(1);
}
console.log("\nall ok");
