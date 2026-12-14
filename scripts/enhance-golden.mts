// EP3 (2026-12-13, docs/changes/2026-12-13-enhance-prompt-ep3.md): Enhance prompt's rules (lib/studio/enhance.ts).
//   R  which references the reader gets: a kind it can't read left out with the reason, the call's limits, Neon's clips off
//   M  the message: the facts, the references with their tags (attached or not), the prompt as typed (or none)
//   D  the one-step definition: the system message, the files after their tags, a clip's seconds only with a clip
//   A  the answer as the box takes it (a fence, a "Prompt:" head, quotes off)
//   B  why Enhance can't go
//   K  TB1: the bar it was pressed from — kept in the stamp (left out when too big), read back, its setup key, the bar opened
//      with the enhanced prompt
// `npm run enhance:golden`.
import { strict as assert } from "node:assert";
import {
  ENHANCE_DEFAULT, ENHANCE_LIMITS, ENHANCE_STAMP_MAX, enhanceBarKey, enhanceBarOf, enhanceBlocked, enhanceDefinition, enhancedDraftOf, enhancedPrompt, enhanceInstructions, enhanceParts,
  enhanceRefsOf, enhanceStampOf, enhanceText, isEnhanceStamp,
  type EnhanceAsk, type EnhanceReader, type EnhanceRef,
} from "@/lib/studio/enhance";
import { MODELS } from "@/lib/llm-models";
import { newDraft, stampOf, type StudioDraft } from "@/lib/studio/play";
import { studioOfUse } from "@/lib/originals";

let n = 0;
const ok = (name: string, f: () => void) => {
  f();
  n++;
  console.log(`  ✓ ${name}`);
};

const U = (k: string) => `https://storage.ascensuslab.com/generations/u/${k}`;
const pic = (i: number): EnhanceRef => ({ tag: `img${i}`, url: U(`p${i}.png`), kind: "image", label: `Picture ${i}`, from: "Her photos" });
const vid = (i: number): EnhanceRef => ({ tag: `vid${i}`, url: U(`v${i}.mp4`), kind: "video" });
const DEEPSEEK: EnhanceReader = { modelId: MODELS.pictureReader, name: "DeepSeek V4.1 Flash", vision: true, video: false, audio: false };
const GEMINI: EnhanceReader = { modelId: "google/gemini-3.8-flash", name: "Gemini 3.8 Flash", vision: true, video: true, audio: true };
const NEON: EnhanceReader = { modelId: "google/gemini-4-neon", name: "Gemini 4 Neon", vision: true, video: true, audio: true };

console.log("R · what the reader gets");
ok("a picture reader leaves the video out, with the reason", () => {
  const v = enhanceRefsOf([pic(1), vid(1)], DEEPSEEK);
  assert.deepEqual(v.map((r) => r.sent), [true, false]);
  assert.match(v[1].why ?? "", /can't watch videos/);
});
ok("a reader that watches videos gets both", () => assert.deepEqual(enhanceRefsOf([pic(1), vid(1)], GEMINI).map((r) => r.sent), [true, true]));
ok("Neon's clips stay off (its cost)", () => assert.match(enhanceRefsOf([vid(1)], NEON)[0].why ?? "", /off for its cost/));
ok("past the call's limits: left out, the first ones kept", () => {
  const v = enhanceRefsOf([...Array.from({ length: 12 }, (_, i) => pic(i + 1)), vid(1), vid(2)], GEMINI);
  assert.equal(v.filter((r) => r.kind === "image" && r.sent).length, ENHANCE_LIMITS.pictures);
  assert.equal(v[10].sent, false);
  assert.match(v[10].why ?? "", /At most 10 pictures/);
  assert.deepEqual(v.filter((r) => r.kind === "video").map((r) => r.sent), [true, false]);
});
ok("no reader yet: all shown as sent", () => assert.ok(enhanceRefsOf([pic(1), vid(1)], null).every((r) => r.sent)));
ok("the defaults: Gemini 3.8 Flash in both Studios (DG12)", () => {
  assert.equal(ENHANCE_DEFAULT.image, "google/gemini-3.8-flash");
  assert.equal(ENHANCE_DEFAULT.video, "google/gemini-3.8-flash");
});

const ask = (o: Partial<EnhanceAsk> = {}): EnhanceAsk => ({
  studio: "image",
  model: "Seedream v5.5 Edit",
  settings: [{ label: "Aspect ratio", value: "9:16" }],
  her: { name: "Aria", description: "Long dark hair." },
  refs: enhanceRefsOf([pic(1), vid(1)], DEEPSEEK),
  prompt: "her on a balcony",
  note: "",
  ...o,
});

console.log("M · the message");
ok("the facts, the tags, the prompt", () => {
  const t = enhanceText(ask());
  assert.match(t, /^Studio: the Image Studio/);
  assert.match(t, /Model: Seedream v5\.5 Edit\./);
  assert.match(t, /Settings: Aspect ratio 9:16\./);
  assert.match(t, /Character: Aria\. Her description: Long dark hair\./);
  assert.match(t, /@img1 — picture, Her photos · Picture 1 — attached below/);
  assert.match(t, /@vid1 — video — not attached \(DeepSeek V4\.1 Flash can't watch videos\); the model still gets it/);
  assert.match(t, /The owner's draft prompt:\n<<<\nher on a balcony\n>>>/);
  assert.match(t, /\nNo note\.$/);
});
ok("EN1: a note and no draft: written from the note", () => {
  const t = enhanceText(ask({ prompt: "", note: "  make her sit on the bed " }));
  assert.match(t, /draft prompt is empty: write it from the note and the references/);
  assert.match(t, /The owner's note to you \(do what it asks; it wins over the draft\):\n<<<\nmake her sit on the bed\n>>>$/);
});
ok("EN1: a draft and a note: both, the draft first", () => {
  const t = enhanceText(ask({ note: "night instead" }));
  assert.ok(t.indexOf("her on a balcony") < t.indexOf("night instead"));
  assert.doesNotMatch(t, /No note/);
});
ok("EN1: the instructions know the three cases and that the note wins", () => {
  const s = enhanceInstructions("image");
  assert.match(s, /The note is the owner telling you what to do: it is never prompt text\./);
  assert.match(s, /A note and no draft: write the prompt from the note/);
  assert.match(s, /Where the note and the draft differ, the note wins\./);
  assert.match(s, /A draft and no note: improve the draft\./);
});
ok("an empty prompt asks for one from the references; no her, no line", () => {
  const t = enhanceText(ask({ prompt: "  ", her: null, settings: [] }));
  assert.match(t, /empty: write it from the references/);
  assert.doesNotMatch(t, /Character:|Settings:/);
});
ok("the files go after their tags, the unread ones not at all", () => {
  const p = enhanceParts(ask());
  assert.equal(p.length, 3);
  assert.deepEqual(p.slice(1), [{ text: "@img1" }, { file: U("p1.png"), kind: "image" }]);
});

console.log("D · the definition");
ok("one llm step: the model, the system message, the parts; no clip, no seconds", () => {
  const d = enhanceDefinition({ modelId: DEEPSEEK.modelId, name: DEEPSEEK.name }, ask());
  assert.equal(d.steps.length, 1);
  const w = d.steps[0].with as Record<string, unknown>;
  assert.equal(w.model, DEEPSEEK.modelId);
  assert.equal(w.system, enhanceInstructions("image"));
  assert.ok(Array.isArray(w.parts));
  assert.equal(w.maxSeconds, undefined);
  assert.equal(d.outputs?.[0]?.from, "$steps.run.outputs.text");
});
ok("a clip sent: its seconds up to the node's cap", () => {
  const d = enhanceDefinition({ modelId: GEMINI.modelId, name: GEMINI.name }, ask({ studio: "video", refs: enhanceRefsOf([vid(1)], GEMINI) }));
  assert.equal((d.steps[0].with as Record<string, unknown>).maxSeconds, ENHANCE_LIMITS.clipSeconds);
  assert.match((d.steps[0].with as Record<string, unknown>).system as string, /AI video model/);
});

console.log("A · the answer");
ok("plain text as it is", () => assert.equal(enhancedPrompt("  @img1 stands on a balcony. "), "@img1 stands on a balcony."));
ok("a fence, a head, quotes off", () => {
  assert.equal(enhancedPrompt("```\n@img1 on a balcony\n```"), "@img1 on a balcony");
  assert.equal(enhancedPrompt("Enhanced prompt: @img1 on a balcony"), "@img1 on a balcony");
  assert.equal(enhancedPrompt('"@img1 on a balcony"'), "@img1 on a balcony");
  assert.equal(enhancedPrompt("**Prompt:** @img1 on a balcony"), "@img1 on a balcony");
});
ok("nothing → empty", () => {
  assert.equal(enhancedPrompt(null), "");
  assert.equal(enhancedPrompt("   "), "");
});

console.log("B · why not");
ok("no model, loading, nothing to read", () => {
  assert.equal(enhanceBlocked({ reader: null, loading: true, prompt: "x", refs: [] }), "The models are still loading.");
  assert.equal(enhanceBlocked({ reader: null, loading: false, prompt: "x", refs: [] }), "Pick a model.");
  assert.match(enhanceBlocked({ reader: DEEPSEEK, loading: false, prompt: " ", refs: enhanceRefsOf([vid(1)], DEEPSEEK) }) ?? "", /Write a few words/);
  assert.equal(enhanceBlocked({ reader: DEEPSEEK, loading: false, prompt: "", refs: enhanceRefsOf([pic(1)], DEEPSEEK) }), null);
  assert.equal(enhanceBlocked({ reader: DEEPSEEK, loading: false, prompt: "", note: "her on a beach", refs: [] }), null);
});

console.log("K · TB1: the bar it was pressed from");
const HER = "44444444-4444-4444-8444-444444444444";
const TPL = { id: "55555555-5555-4555-8555-555555555555", name: "Outfit fix" };
const ORIGIN = { id: "abcdefabcdef", n: 2 };
const pressed: StudioDraft = {
  ...newDraft(),
  model: "openai/gpt-image-2.6/edit",
  prompt: "@img1 in the outfit of @img2",
  pictures: [
    { url: U("her.png"), kind: "image", label: "Her picture", from: "Library" },
    { url: U("outfit.png"), kind: "image", label: "Outfit", from: "Library", origin: ORIGIN },
    { url: U("spare.png"), kind: "image", label: "Spare", from: "Her photos", off: true },
  ],
  settings: { "openai/gpt-image-2.6/edit": { quality: "high", size: "1024x1536" }, "bytedance/seedream-v5.5/edit": { size: "2K" } },
  characterId: HER,
  template: TPL,
};
const bar = { ...stampOf(pressed, { prompt: pressed.prompt }), pictures: pressed.pictures };
ok("the stamp keeps the bar, every picture (the left-out one too), and reads it back", () => {
  const st = enhanceStampOf({ studio: "image", llm: "google/gemini-3.8-flash", forModel: "GPT Image 2.6 Edit", bar });
  assert.equal(st.page, "enhance");
  assert.equal(st.model, "google/gemini-3.8-flash");
  assert.equal(isEnhanceStamp(st), true);
  const back = enhanceBarOf(JSON.parse(JSON.stringify(st)));
  assert.ok(back);
  assert.equal(back.model, "openai/gpt-image-2.6/edit");
  assert.deepEqual(back.pictures.map((p) => [p.url, p.off === true]), [[U("her.png"), false], [U("outfit.png"), false], [U("spare.png"), true]]);
  assert.deepEqual(back.pictures[1].origin, ORIGIN);
  assert.deepEqual(back.settings, { quality: "high", size: "1024x1536" });
  assert.equal(back.characterId, HER);
  assert.deepEqual(back.template, TPL);
});
ok("a bar too big for the run's page is left out (the call still goes); none → none; not an Enhance → none", () => {
  const big = enhanceStampOf({ studio: "image", llm: "x", forModel: "y", bar: { ...bar, prompt: "a".repeat(ENHANCE_STAMP_MAX) } });
  assert.equal("bar" in big, false);
  assert.equal(enhanceBarOf(big), null);
  assert.equal(enhanceBarOf(enhanceStampOf({ studio: "video", llm: "x", forModel: "y", bar: null })), null);
  assert.equal(enhanceBarOf({ ...bar, page: undefined }), null);
  assert.equal(isEnhanceStamp({ v: 1, model: "m", prompt: "" }), false);
});
ok("the setup's key: model, her, the pictures in use in order — not the prompt, the settings or a left-out picture", () => {
  const k = enhanceBarKey(bar);
  const retyped = { ...bar, prompt: "other", settings: {} };
  assert.equal(enhanceBarKey(retyped), k);
  assert.equal(enhanceBarKey({ ...bar, pictures: bar.pictures.slice(0, 2) }), k);
  assert.notEqual(enhanceBarKey({ ...bar, model: "bytedance/seedream-v5.5/edit" }), k);
  assert.notEqual(enhanceBarKey({ ...bar, characterId: null }), k);
  assert.notEqual(enhanceBarKey({ ...bar, pictures: [bar.pictures[1], bar.pictures[0]] }), k);
});
ok("opened: the bar as pressed over what is open, the enhanced prompt in the box, the template gone with it", () => {
  const open: StudioDraft = { ...newDraft(), model: "bytedance/seedream-v5.5/edit", prompt: "something else", characterId: "66666666-6666-4666-8666-666666666666", tries: 2, settings: { "bytedance/seedream-v5.5/edit": { size: "4K" } } };
  const d = enhancedDraftOf(bar, "@img1 wears the dress of @img2, candid mirror selfie", open);
  assert.equal(d.model, "openai/gpt-image-2.6/edit");
  assert.equal(d.prompt, "@img1 wears the dress of @img2, candid mirror selfie");
  assert.equal(d.template, null);
  assert.equal(d.characterId, HER);
  assert.equal(d.pictures.length, 3);
  assert.deepEqual(d.settings["openai/gpt-image-2.6/edit"], { quality: "high", size: "1024x1536" });
  assert.deepEqual(d.settings["bytedance/seedream-v5.5/edit"], { size: "4K" });
  assert.equal(d.tries, 2);
  assert.equal(enhanceBarKey({ model: d.model, characterId: d.characterId, pictures: d.pictures }), enhanceBarKey(bar));
  // still writing: the prompt as typed, the template as it counted
  const w = enhancedDraftOf(bar, "", open);
  assert.equal(w.prompt, "@img1 in the outfit of @img2");
  assert.deepEqual(w.template, TPL);
  // nobody picked when pressed: nobody now
  assert.equal(enhancedDraftOf({ ...bar, characterId: null }, "x", open).characterId, null);
});
ok("the bar is no use of the Trending originals in it (its Generate counts them)", () => {
  const st = { ...enhanceStampOf({ studio: "image", llm: "x", forModel: "y", bar }), session: "s" };
  assert.deepEqual(studioOfUse(st), { v: 1, page: "enhance", tool: "image", model: "x", for: "y", session: "s" });
  const plain = { v: 1, model: "m", pictures: [] };
  assert.equal(studioOfUse(plain), plain);
});

console.log(`\nenhance golden: ${n}/${n} ✓`);
