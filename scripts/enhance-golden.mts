// EP3 (2026-12-13, docs/changes/2026-12-13-enhance-prompt-ep3.md): Enhance prompt's rules (lib/studio/enhance.ts).
//   R  which references the reader gets: a kind it can't read left out with the reason, the call's limits, Neon's clips off
//   M  the message: the facts, the references with their tags (attached or not), the prompt as typed (or none)
//   D  the one-step definition: the system message, the files after their tags, a clip's seconds only with a clip
//   A  the answer as the box takes it (a fence, a "Prompt:" head, quotes off)
//   B  why Enhance can't go
// `npm run enhance:golden`.
import { strict as assert } from "node:assert";
import {
  ENHANCE_DEFAULT, ENHANCE_LIMITS, enhanceBlocked, enhanceDefinition, enhancedPrompt, enhanceInstructions, enhanceParts, enhanceRefsOf, enhanceText,
  type EnhanceAsk, type EnhanceReader, type EnhanceRef,
} from "@/lib/studio/enhance";
import { MODELS } from "@/lib/llm-models";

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
ok("the defaults: pictures → the picture reader, videos → a reader that watches them", () => {
  assert.equal(ENHANCE_DEFAULT.image, MODELS.pictureReader);
  assert.equal(ENHANCE_DEFAULT.video, "google/gemini-3.8-flash");
});

const ask = (o: Partial<EnhanceAsk> = {}): EnhanceAsk => ({
  studio: "image",
  model: "Seedream v5.5 Edit",
  settings: [{ label: "Aspect ratio", value: "9:16" }],
  her: { name: "Aria", description: "Long dark hair." },
  refs: enhanceRefsOf([pic(1), vid(1)], DEEPSEEK),
  prompt: "her on a balcony",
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
  assert.match(t, /<<<\nher on a balcony\n>>>/);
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
});

console.log(`\nenhance golden: ${n}/${n} ✓`);
