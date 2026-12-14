// HW1/HW2 (2026-12-12, docs/changes/2026-12-12-happywan-swap-hw1.md): the Motion control engine's rules.
//   P  the prompt: round 3's (the owner's approved test, Elena's two reels — scripts/fixtures/happywan/) byte for byte
//      with her six pictures and no description; her description as one "HER LOOK:" line between FACE and BODY and
//      nothing else changed; the @Image numbers follow the pictures sent; the depth map's = the depth test's byte for byte;
//      none = the reel itself, no skeleton or depth words; the depth map + face with the scene = the depth + face test's
//      byte for byte (HFD1)
//   W  the run: the system workflow valid against the real node registry, its recipe found for a new run, Atlas the only
//      provider, the press read (and refused before anything is paid), the recipe on a fake runtime (clip → points →
//      SAM 3 with her points → driver → prompt → ONE HappyWan call with the driver as @Video1, as long as the clip; the depth
//      map: depth → fit, 15 s; none: the clip itself; the steps not taken skipped; HFD1: the depth map + face: depth →
//      fit → her face marks on it → the scene → HappyWan with the marked depth as @Video1; the scene only when the press
//      asks for it, its key asked only then, a skipped scene = the plain SETTING line)
//   M  the media node: the new ops (points · driver · fit · face), the trim's frame-rate cap; the depth node
//   S  the Studio side: the engine id, the bar's settings round-trip, her pictures by default (round 3's), picks follow
//      her, the outfit's Library words, why Generate waits, the run's inputs (the engine's own fields never from the bar),
//      her description switched off on her page for this engine
//   $  the price: HappyWan bills the driver's seconds and the video's, + SAM 3 per 16 frames / the depth map per second
//   V  HFD4: her 360° videos — hers by default in place of her pictures (H.264 copies, face first), the video prompt (the
//      12-13 test's SOUND line and video-references words; the picture prompt untouched), the press read, the recipe (her
//      videos after the driver), the bar's picks, the 45 s cap, their seconds in the price
// `npm run happywan:golden`.
import { strict as assert } from "node:assert";
import { readFileSync, statSync } from "node:fs";
import {
  HW_VIDEO_TOTAL_S, HW_VIDEOS_MAX, hwVideoRoleOf, hwVideosOf,
  HW_CLAY_MODEL, HW_CLAY_USD_PER_S, clayUsdOf, hwClayPrompt, hwHasScene, HW_CLIP_MAX_S, HW_CONTROLS, HW_EXTRAS_MAX, HW_MODEL, HW_NO_HER, HW_PROMPT_MAX, HW_REEL_MAX_S, HW_REF_KEYS, HW_SAM, HW_SCENE_ASK, HW_SCENE_TOKEN, hwFillScene, HW_SCENE_MODEL, HW_SCENE_SYSTEM, HW_SLUG, HW_STEP, clipSecondsOf, controlUsdOf, depthUsdOf, hwControlOf, hwDefinition, hwDepthKey, hwImagesOf, hwIsDepth, hwMenuPrice, hwPrompt, hwUsdOf, readHwAsk, samUsdOf,
  type HwRefs,
} from "@/lib/happywan/model";
import { happywan, hwPromptOf } from "@/lib/recipes/happywan";
import { wirePrompt, wirePromptText } from "@/lib/models/promptWire";
import { RECIPES, recipeForNewRun } from "@/lib/recipes";
import { systemWorkflow } from "@/lib/workflows/system";
import { providersOfRun } from "@/lib/providers";
import { MEDIA_OPS, blurFilter, fpsCapOf, mediaNode } from "@/lib/workflows/nodes/media";
import { depthNode } from "@/lib/workflows/nodes/voice";
import { registry as NODE_REGISTRY } from "@/lib/workflows/nodes";
import { studioKindOf } from "@/lib/studio/play";
import { appTagOf, normalizeTags } from "@/lib/studio/tags";
import { promptParts, sentOfInputs, settingValueOf } from "@/lib/studio/sentView";
import { LOOK_USES } from "@/lib/characterSwap/look";
import { SWAP_BODY_LABEL, SWAP_BUST_LABEL } from "@/lib/characterSwap/herBody";
import type { CharacterWithAssets } from "@/lib/characters";
import {
  hwControlPreview, hwForHer, hwHerVideos, hwOwnOf, hwSetVids, hwVideoTagOf, hwVidsOf, hwBoxPrompt, hwSentPrompt, hwSentView, hwSceneOn, hwTagRefs,
  HW_DEFAULTS, HW_ENGINE, hwBarPrompt, hwBlocked, hwDescriptionOf, hwExtrasOf, hwHerDefaults, hwHerOf, hwRunInputs, hwSetExtra, hwSetHer, hwSettingsValue, hwTagOf, isHwEngine, readHwSettings,
} from "@/lib/studio/happywanEngine";

// the worker's own-storage check reads this (lib/brand.ts storageBase) at call time
process.env.CLOUDFLARE_R2_PUBLIC_URL ??= "https://storage.ascensuslab.com";

let n = 0;
const ok = (name: string, f: () => void | Promise<void>) =>
  Promise.resolve(f()).then(() => {
    n++;
    console.log(`  ✓ ${name}`);
  });
const S = (p: string) => `https://storage.ascensuslab.com/${p}`;
const own = (u: unknown) => typeof u === "string" && u.startsWith("https://storage.ascensuslab.com/");
/** a test's prompt as HappyWan got it (its own words: 图1 … / 视频1 …) */
const raw = (f: string) => readFileSync(`scripts/fixtures/happywan/${f}`, "utf8").replace(/\n$/, "");
/** HFD6: the same prompt in the app's tags (@Image1 … / @Video1 …): what the engine writes, the bar shows and the run keeps */
const fixture = (f: string) => raw(f).replace(/\u56fe(\d+)/g, "@Image$1").replace(/\u89c6\u9891(\d+)/g, "@Video$1");
const six: HwRefs = { face: S("e/face.png"), angle: S("e/34.png"), expressions: S("e/14.png"), bust: S("e/bust.png"), body: S("e/body.png"), outfit: S("w/outfit.jpeg") };
/** the words round 3 put after "in @Image6 in every frame: " (its Library description up to " · ") */
const outfitOf = (prompt: string) => /in @Image6 in every frame: (.*), fitted to HER body/.exec(prompt)![1];

// ── P · the prompt ──
await ok("P1 six pictures, no description: round 3's prompt byte for byte (Elena's two reels)", () => {
  for (const f of ["round3-3-elena-prompt.txt", "round3-4-elena-prompt.txt"]) {
    const want = fixture(f);
    // the Library label as the Studio has it (description · vibe): only the clothes go in
    assert.equal(hwPrompt({ control: "skeleton", refs: six, description: "", outfitWords: `${outfitOf(want)} · casual going-out` }), want, f);
  }
});
await ok("P2 her description = one HER LOOK line between FACE and BODY; every other line as round 3", () => {
  const want = fixture("round3-3-elena-prompt.txt");
  const got = hwPrompt({ control: "skeleton", refs: six, description: "  Long, straight auburn copper-brown hair;\n very large full natural bust, narrow waist  ", outfitWords: outfitOf(want) });
  const lines = got.split("\n");
  assert.equal(lines[2], "HER LOOK: Long, straight auburn copper-brown hair; very large full natural bust, narrow waist.");
  assert.ok(lines[1].startsWith("FACE:") && lines[3].startsWith("BODY (most important):"));
  assert.equal(lines.filter((_, i) => i !== 2).join("\n"), want);
  assert.equal(hwPrompt({ control: "skeleton", refs: six, description: "x".repeat(4000), outfitWords: "" }).split("\n")[2].length, "HER LOOK: ".length + 1500 + 1);
});
await ok("P3 without the optional pictures the @Image numbers follow what is sent (face @Image1, bust @Image2, body @Image3, outfit @Image4)", () => {
  const refs: HwRefs = { ...six, angle: null, expressions: null };
  assert.deepEqual(hwImagesOf(refs).map((i) => `${i.token}:${i.key}`), ["@Image1:face", "@Image2:bust", "@Image3:body", "@Image4:outfit"]);
  const p = hwPrompt({ control: "skeleton", refs, outfitWords: "" });
  assert.ok(p.startsWith("Create a new video. Use @Image1 for her face and identity, @Image2 and @Image3 for her body shape, and @Image4 for her outfit."));
  assert.match(p, /the white circle in @Image3 only hides a face/);
  assert.match(p, /OUTFIT: she wears exactly the outfit in @Image4 in every frame, fitted to HER body from @Image2 and @Image3,/);
  assert.ok(!/@Image5|@Image6/.test(p));
  assert.equal(hwPromptOf({ control: "skeleton", refs, description: "", outfitWords: "" }).images.join(), [six.face, six.bust, six.body, six.outfit].join());
});

await ok("P4 the depth map: the depth test's prompt byte for byte (Elena's 8 s reel, its 3 changed lines)", () => {
  const want = fixture("depth-3-elena-prompt.txt");
  assert.equal(hwPrompt({ refs: six, description: "", outfitWords: outfitOf(want), control: "depth" }), want);
  // the skeleton is round 3's, the default
  const r3 = fixture("round3-3-elena-prompt.txt");
  assert.equal(hwPrompt({ refs: six, outfitWords: outfitOf(r3), control: "skeleton" }), r3);
});
await ok("P5 none: HappyWan watches the reel itself — no skeleton, no depth words; BODY / OUTFIT / SETTING as round 3", () => {
  const r3 = fixture("round3-3-elena-prompt.txt").split("\n");
  const got = hwPrompt({ refs: six, outfitWords: outfitOf(r3.join("\n")), control: "none" }).split("\n");
  assert.ok(!/skeleton|depth|dark area|white face lines/i.test(got.join("\n")));
  assert.match(got[0], /Use @Video1 only for the movement and the camera; do not reference the person in the video\. The woman in @Video1 is someone else: only her movement is used\.$/);
  assert.match(got[1], /follow the woman in @Video1 at the same moments/);
  assert.match(got[4], /^MOVEMENT: follow the woman in @Video1 frame by frame/);
  assert.deepEqual([got[2], got[3], got[5], got[6]], [r3[2], r3[3], r3[5], r3[6]]);
});

/** the depth + face test's scene description for Elena's 8 s reel (its SETTING line between the fixed words) */
const sceneOf = (prompt: string) => /^SETTING \(the place, its colours and its light; @Video1 carries none of them\): (.*) The sound of @Video1\.$/m.exec(prompt)![1];
await ok("P6 the depth map + face with the scene: the depth + face test's prompt byte for byte (Elena's 8 s reel); no scene = the plain SETTING", () => {
  const want = fixture("depth-face-3-elena-prompt.txt");
  assert.equal(hwPrompt({ refs: six, description: "", outfitWords: outfitOf(want), control: "depthFace", scene: sceneOf(want) }), want);
  // the depth map + face without a scene: the plain SETTING line; every other line as the test's
  const plain = hwPrompt({ refs: six, outfitWords: outfitOf(want), control: "depthFace" }).split("\n");
  assert.equal(plain[5], "SETTING: the place, light and sound of @Video1 around her.");
  assert.deepEqual(plain.filter((_, i) => i !== 5), want.split("\n").filter((_, i) => i !== 5));
  // the plain depth map with the scene: the depth test's lines + the scene's SETTING
  const depth = fixture("depth-3-elena-prompt.txt").split("\n");
  const withScene = hwPrompt({ refs: six, outfitWords: outfitOf(want), control: "depth", scene: sceneOf(want) }).split("\n");
  assert.equal(withScene[5], want.split("\n")[5]);
  assert.deepEqual(withScene.filter((_, i) => i !== 5), depth.filter((_, i) => i !== 5));
  // the recipe's prompt step: a scene with the skeleton / none is never read
  for (const control of ["skeleton", "none"] as const)
    assert.equal(hwPromptOf({ refs: six, outfitWords: "x", control, scene: "a red room" }).prompt, hwPrompt({ refs: six, outfitWords: "x", control }), control);
  assert.equal(hwPromptOf({ refs: six, outfitWords: outfitOf(want), control: "depthFace", scene: sceneOf(want) }).prompt, want);
  // a long scene is cut to one line of HW_SCENE_MAX
  assert.ok(!/\n/.test(hwPrompt({ refs: six, control: "depth", scene: "a\nb ".repeat(2000) }).split("\n")[5]));
  assert.ok(hwIsDepth("depth") && hwIsDepth("depthFace") && !hwIsDepth("skeleton") && !hwIsDepth("none"));
});
await ok("P7 HFD2: the prompt follows the pictures sent — extras after her six, no grey pictures, no outfit, no face; the bar's own prompt with {scene}", () => {
  const r3 = fixture("round3-3-elena-prompt.txt");
  const words = outfitOf(r3);
  // extras: after the outfit (the six keep their numbers), with her face pictures
  const ex = hwPrompt({ control: "skeleton", refs: six, extras: [S("x1.png"), S("x2.png")], outfitWords: words }).split("\n");
  assert.ok(ex[0].startsWith("Create a new video. Use @Image1, @Image2, @Image3, @Image7 and @Image8 for her face and identity, @Image4 and @Image5 for her body shape, and @Image6 for her outfit."));
  assert.match(ex[1], /same person as in @Image1, @Image2, @Image3, @Image7 and @Image8 in every frame/);
  assert.deepEqual([ex[2], ex[3]], [r3.split("\n")[2], r3.split("\n")[3]], "BODY / OUTFIT as round 3");
  assert.deepEqual(hwImagesOf(six, [S("x1.png")]).map((i) => `${i.token}:${i.key}`).slice(-2), ["@Image6:outfit", "@Image7:extra"]);
  // no grey bust / body: her body from her pictures; no grey or white-circle words
  const noGrey = hwPrompt({ control: "skeleton", refs: { ...six, bust: null, body: null }, outfitWords: words }).split("\n");
  assert.ok(noGrey[0].startsWith("Create a new video. Use @Image1, @Image2 and @Image3 for her face and identity, and @Image4 for her outfit."));
  assert.equal(noGrey[2], "BODY (most important): her body is exactly her body in @Image1, @Image2 and @Image3, in every frame, NOT the body of the woman in @Video1: her bust, waist, hips, thighs and butt have the same size and proportions as hers. The clothes never make her smaller or flatter. Her bust moves naturally with her movements.");
  assert.match(noGrey[3], /^OUTFIT: she wears exactly the outfit in @Image4 in every frame: .*, fitted to HER body from @Image1, @Image2 and @Image3,/);
  // the grey bust alone: no white circle; the grey body alone: the circle in it
  assert.ok(!/white circle/.test(hwPrompt({ control: "skeleton", refs: { ...six, body: null } })));
  assert.match(hwPrompt({ control: "skeleton", refs: { ...six, bust: null } }), /The grey clothes in @Image4 are never worn and never appear; the white circle in @Image4 only hides a face\./);
  // no outfit: one outfit, the reel's clothes gone; the outfit's words never without its picture
  const noOutfit = hwPrompt({ control: "skeleton", refs: { ...six, outfit: null }, outfitWords: "red dress" }).split("\n");
  assert.ok(noOutfit[0].startsWith("Create a new video. Use @Image1, @Image2 and @Image3 for her face and identity, and @Image4 and @Image5 for her body shape."));
  assert.equal(noOutfit[3], "OUTFIT: she wears one outfit in every frame, fitted to HER body, complete from every angle. Nothing of the clothes of the woman in @Video1 remains. She has no tattoos.");
  // no face places: her extras are her face; nothing but the bust: the bust is
  assert.match(hwPrompt({ control: "skeleton", refs: { ...six, face: null, angle: null, expressions: null }, extras: [S("x.png")] }), /^Create a new video\. Use @Image4 for her face and identity, @Image1 and @Image2 for her body shape, and @Image3 for her outfit\./);
  assert.match(hwPrompt({ control: "skeleton", refs: { face: null, angle: null, expressions: null, bust: S("b.png"), body: null, outfit: null } }), /^Create a new video\. Use @Image1 for her face and identity, and @Image1 for her body shape\./);
  // the bar's prompt box: {scene} as is (never a sentence), filled in at the run (none = the plain words)
  const bar = hwPrompt({ refs: six, outfitWords: words, control: "depthFace", scene: HW_SCENE_TOKEN });
  assert.equal(bar.split("\n")[5], `SETTING (the place, its colours and its light; @Video1 carries none of them): ${HW_SCENE_TOKEN} The sound of @Video1.`);
  const want = fixture("depth-face-3-elena-prompt.txt");
  assert.equal(hwFillScene(hwPrompt({ refs: six, outfitWords: outfitOf(want), control: "depthFace", scene: HW_SCENE_TOKEN }), sceneOf(want)), want, "the box's prompt + the scene = the test's");
  assert.equal(hwFillScene(`a ${HW_SCENE_TOKEN} b ${HW_SCENE_TOKEN}`, "  a red room\n "), "a a red room. b a red room.");
  assert.equal(hwFillScene(`a ${HW_SCENE_TOKEN} b`, ""), "a The place and light of @Video1 around her. b");
  assert.equal(hwPromptOf({ refs: six, prompt: `  Mine. ${HW_SCENE_TOKEN}  `, control: "depth", scene: "Night street." }).prompt, "Mine. Night street.");
  assert.equal(hwPromptOf({ refs: six, prompt: `Mine. ${HW_SCENE_TOKEN}`, control: "skeleton", scene: "Night street." }).prompt, "Mine. The place and light of @Video1 around her.", "the scene only with a depth map");
  assert.deepEqual(hwPromptOf({ refs: six, extras: [S("x.png"), 3, ""] }).images, [six.face, six.angle, six.expressions, six.bust, six.body, six.outfit, S("x.png")]);
});

// ── W · the run ──
const ask = () => ({ reel: S("u/reel.mp4"), ...six, description: "Her hair is long and dark.", outfitWords: "white cami top · casual", samPrompt: "woman", resolution: "480p", params: { aspect_ratio: "9:16", generate_audio: true, prompt: "nope", duration: 45, reference_videos: ["x"], resolution: "1080p" } });
await ok("W1 the system workflow is valid, its slug maps to the recipe, and only Atlas is billed", () => {
  const wf = systemWorkflow(hwDefinition);
  assert.equal(wf.slug, HW_SLUG);
  assert.equal(recipeForNewRun({ id: null, slug: wf.slug, version: wf.version, definition: wf.definition })?.slug, HW_SLUG);
  assert.equal(RECIPES[HW_SLUG], happywan);
  assert.deepEqual(wf.definition.steps.map((s) => s.key), [HW_STEP.clip, HW_STEP.points, HW_STEP.mask, HW_STEP.driver, HW_STEP.depth, HW_STEP.fit, HW_STEP.marks, HW_STEP.clay, HW_STEP.clayFit, HW_STEP.scene, HW_STEP.prompt, HW_STEP.video]);
  assert.deepEqual(wf.definition.steps.filter((s) => s.kind === "model").map((s) => (s.with as Record<string, unknown>).model), [HW_SAM, HW_CLAY_MODEL, HW_MODEL]);
  assert.deepEqual(providersOfRun(wf.definition.steps, ask()), ["atlas"]);
  // HFD1: the scene (an llm step) only when the press asks for it — then the account's OpenRouter key is asked for too
  assert.deepEqual(providersOfRun(wf.definition.steps, { ...ask(), control: "depthFace", scene: true }), ["atlas", "openrouter"]);
  assert.deepEqual(providersOfRun(wf.definition.steps, { ...ask(), control: "depth", scene: false }), ["atlas"]);
  const sc = wf.definition.steps.find((s) => s.key === HW_STEP.scene)!;
  assert.equal(sc.kind, "llm");
  assert.equal(sc.onError, "skip", "a failed or refused scene skips: SETTING stays the plain line");
  assert.deepEqual(sc.with, { model: HW_SCENE_MODEL, system: HW_SCENE_SYSTEM, user: HW_SCENE_ASK, video: `$steps.${HW_STEP.clip}.outputs.url`, maxSeconds: HW_REEL_MAX_S, max_tokens: 2000 });
  assert.equal(HW_SCENE_SYSTEM, readFileSync("scripts/fixtures/happywan/describer-prompt.txt", "utf8").replace(/\n$/, ""), "the describe test's prompt, as it ran");
  assert.equal(happywan.machine, "medium-1x");
  assert.deepEqual(happywan.finals, [HW_STEP.video]);
});
await ok("W2 the press read: foreign files and missing pictures refused; the engine's own fields never from its settings", () => {
  const a = readHwAsk(ask(), own);
  assert.ok(!("error" in a));
  if ("error" in a) return;
  assert.deepEqual(a.params, { aspect_ratio: "9:16", generate_audio: true });
  assert.equal(a.resolution, "480p");
  assert.equal(a.outfitWords, "white cami top");
  assert.equal(readHwAsk({ ...ask(), samPrompt: "", resolution: "" }, own).hasOwnProperty("error"), false);
  assert.equal((readHwAsk({ ...ask(), samPrompt: "" }, own) as { samPrompt: string }).samPrompt, "woman");
  assert.match((readHwAsk({ ...ask(), reel: "https://evil.example/r.mp4" }, own) as { error: string }).error, /your own files/);
  assert.match((readHwAsk({ ...ask(), outfit: "https://evil.example/o.jpg" }, own) as { error: string }).error, /outfit picture must be one of your own/);
  // HFD2: her places are suggestions — any one picture of her is enough; nothing of her (the body's face is hidden) refused
  assert.ok(!("error" in readHwAsk({ ...ask(), bust: "", outfit: "" }, own)), "bust and outfit are optional");
  assert.ok(!("error" in readHwAsk({ ...ask(), angle: "", expressions: "" }, own)), "the second angle and expressions are optional");
  const bare = { ...ask(), face: "", angle: "", expressions: "", bust: "", body: "", outfit: "" };
  assert.equal((readHwAsk(bare, own) as { error: string }).error, HW_NO_HER);
  assert.equal((readHwAsk({ ...bare, body: S("b.png"), outfit: S("o.png") }, own) as { error: string }).error, HW_NO_HER, "the grey body hides her face");
  for (const k of ["face", "angle", "expressions", "bust"]) assert.ok(!("error" in readHwAsk({ ...bare, [k]: S("x.png") }, own)), k);
  const ex = readHwAsk({ ...bare, extras: [S("x1.png"), S("x1.png"), " ", S("x2.png")] }, own) as { extras: string[] };
  assert.deepEqual(ex.extras, [S("x1.png"), S("x2.png")], "the extras once each, in order");
  assert.match((readHwAsk({ ...bare, extras: ["https://evil.example/x.png"] }, own) as { error: string }).error, /your own files/);
  assert.match((readHwAsk({ ...ask(), extras: Array.from({ length: HW_EXTRAS_MAX + 1 }, (_, i) => S(`x${i}.png`)) }, own) as { error: string }).error, /At most 6 more/);
  // the bar's own prompt: kept as typed (cut to its cap); the scene only where it says {scene}
  const typed = readHwAsk({ ...ask(), control: "depth", scene: true, prompt: "  Her, dancing.  " }, own) as { prompt: string; scene: boolean };
  assert.deepEqual([typed.prompt, typed.scene], ["Her, dancing.", false]);
  assert.equal((readHwAsk({ ...ask(), control: "depth", scene: true, prompt: `x ${HW_SCENE_TOKEN} y` }, own) as { scene: boolean }).scene, true);
  assert.equal((readHwAsk({ ...ask(), prompt: "x".repeat(HW_PROMPT_MAX + 50) }, own) as { prompt: string }).prompt.length, HW_PROMPT_MAX);
  assert.equal(a.control, "depthFace", "HFD9: no control = the depth map + face (the default)");
  assert.equal((readHwAsk({ ...ask(), control: "depth" }, own) as { control: string }).control, "depth");
  assert.equal((readHwAsk({ ...ask(), control: "rm -rf" }, own) as { control: string }).control, "depthFace", "an unknown control = the default");
  const sceneAsk = (o: Record<string, unknown>) => (readHwAsk({ ...ask(), ...o }, own) as { scene: boolean }).scene;
  assert.equal(sceneAsk({ control: "depthFace", scene: true }), true);
  assert.equal(sceneAsk({ control: "depth", scene: true }), true);
  assert.equal(sceneAsk({ control: "skeleton", scene: true }), false, "the scene only with a depth map");
  assert.equal(sceneAsk({ control: "none", scene: true }), false);
  assert.equal(sceneAsk({ control: "depthFace", scene: "yes" }), false, "only true asks for it");
  assert.equal(sceneAsk({ control: "depthFace" }), false);
});
await ok("W3 the recipe: clip → points → SAM 3 (her points) → driver → prompt → ONE HappyWan call, the driver as @Video1", async () => {
  const wf = systemWorkflow(hwDefinition);
  const run = async (o: { points: unknown[]; cut: number; control?: string }) => {
    const calls: { kind: string; key: string; fields?: Record<string, unknown> }[] = [];
    const answers: Record<string, Record<string, unknown>> = {
      clip: { url: S("u/clip.mp4"), cut: o.cut, seconds: o.cut },
      points: { points: o.points },
      mask: { video: S("g/mask.mp4") },
      driver: { url: S("u/driver.mp4"), seconds: o.cut },
      depth: { url: S("u/depth-raw.mp4"), video: S("u/depth-raw.mp4") },
      depthFit: { url: S("u/depth.mp4"), seconds: o.cut },
      video: { video: S("g/out.mp4") },
    };
    const inputs: Record<string, unknown> = { ...ask(), characterId: "c1", control: o.control ?? "skeleton" };
    const out = await happywan.run({
      runId: "r",
      outline: wf.definition,
      input: (k) => inputs[k],
      node: async (key, fields) => (calls.push({ kind: "node", key, fields }), answers[key] ?? {}),
      code: async (key, fn, fields) => (calls.push({ kind: "code", key }), fn(fields)),
      map: async () => ({}),
      skip: async (key) => void calls.push({ kind: "skip", key }),
    });
    return { calls, out, seq: calls.map((c) => `${c.kind}:${c.key}`).join(" "), f: (k: string) => calls.find((c) => c.key === k)!.fields! };
  };
  const pts = [{ x: 421, y: 711, label: 1 }, { x: 654, y: 980, label: 1 }];
  const a = await run({ points: pts, cut: 9 });
  assert.equal(a.seq, "node:clip node:points node:mask node:driver skip:depth skip:depthFit skip:faceMarks skip:clay skip:clayFit skip:scene code:prompt node:video");
  assert.deepEqual(a.f("clip"), { op: "trim", video: S("u/reel.mp4"), seconds: HW_CLIP_MAX_S, fps: 30 });
  assert.deepEqual(a.f("mask"), { model: HW_SAM, video: S("u/clip.mp4"), prompt: "woman", point_prompts: pts, apply_mask: false, characterId: "c1" });
  assert.deepEqual(a.f("driver"), { op: "driver", video: S("u/clip.mp4"), mask: S("g/mask.mp4"), grow: 10 });
  const v = a.f("video");
  assert.equal(v.model, HW_MODEL);
  assert.deepEqual(v.reference_images, [six.face, six.angle, six.expressions, six.bust, six.body, six.outfit]);
  assert.deepEqual(v.reference_videos, [S("u/driver.mp4")]);
  assert.equal(v.duration, 9, "as long as the clip");
  assert.equal(v.resolution, "480p");
  assert.equal(v.aspect_ratio, "9:16");
  assert.equal(v.generate_audio, true);
  assert.ok(!("reference_audios" in v));
  const lines = String(v.prompt).split("\n");
  assert.equal(lines[2], "HER LOOK: Her hair is long and dark.");
  assert.match(lines[4], /: white cami top, fitted to HER body/);
  assert.deepEqual(a.out, { video: S("g/out.mp4") });
  // no pose on the first frame: SAM 3 gets its words alone (never an empty list, never a box — round 3: a box = an empty mask)
  const b = await run({ points: [], cut: 6 });
  assert.ok(!("point_prompts" in b.f("mask")) && !("box_prompts" in b.f("mask")));
  assert.equal(b.f("video").duration, 6);
  await assert.rejects(run({ points: pts, cut: 1 }), /shorter than 2 s/);
});
await ok("W4 the depth map: clip (15 s) → depth → fit to the clip → prompt → HappyWan with the fitted depth as @Video1; none: the clip itself", async () => {
  const wf = systemWorkflow(hwDefinition);
  const run = async (control: string, cut: number) => {
    const calls: { kind: string; key: string; fields?: Record<string, unknown> }[] = [];
    const answers: Record<string, Record<string, unknown>> = {
      clip: { url: S("u/clip.mp4"), cut, seconds: cut },
      depth: { url: S("u/depth-raw.mp4"), video: S("u/depth-raw.mp4") },
      depthFit: { url: S("u/depth.mp4"), seconds: cut },
      video: { video: S("g/out.mp4") },
    };
    const inputs: Record<string, unknown> = { ...ask(), characterId: "c1", control };
    await happywan.run({
      runId: "r", outline: wf.definition, input: (k) => inputs[k],
      node: async (key, fields) => (calls.push({ kind: "node", key, fields }), answers[key] ?? {}),
      code: async (key, fn, fields) => (calls.push({ kind: "code", key }), fn(fields)),
      map: async () => ({}),
      skip: async (key) => void calls.push({ kind: "skip", key }),
    });
    return { seq: calls.map((c) => `${c.kind}:${c.key}`).join(" "), f: (k: string) => calls.find((c) => c.key === k)!.fields! };
  };
  const d = await run("depth", 12);
  assert.equal(d.seq, "node:clip skip:points skip:mask skip:driver node:depth node:depthFit skip:faceMarks skip:clay skip:clayFit skip:scene code:prompt node:video");
  assert.equal(d.f("clip").seconds, 15, "only SAM 3 stops at 10 s");
  assert.deepEqual(d.f("depth"), { video: S("u/clip.mp4") });
  assert.deepEqual(d.f("depthFit"), { op: "fit", video: S("u/depth-raw.mp4"), like: S("u/clip.mp4") });
  assert.deepEqual(d.f("video").reference_videos, [S("u/depth.mp4")]);
  assert.equal(d.f("video").duration, 12);
  assert.match(String(d.f("video").prompt), /@Video1 is a grayscale depth map/);
  const z = await run("none", 14);
  assert.equal(z.seq, "node:clip skip:points skip:mask skip:driver skip:depth skip:depthFit skip:faceMarks skip:clay skip:clayFit skip:scene code:prompt node:video");
  assert.deepEqual(z.f("video").reference_videos, [S("u/clip.mp4")]);
  assert.match(String(z.f("video").prompt), /The woman in @Video1 is someone else/);
});

await ok("W5 the depth map + face: clip → depth → fit → her face marks on it → the scene → prompt → HappyWan with the marked depth as @Video1", async () => {
  const wf = systemWorkflow(hwDefinition);
  const run = async (o: { control: string; scene?: unknown; sceneAnswer?: Record<string, unknown>; marks?: Record<string, unknown> }) => {
    const calls: { kind: string; key: string; fields?: Record<string, unknown> }[] = [];
    const answers: Record<string, Record<string, unknown>> = {
      clip: { url: S("u/clip.mp4"), cut: 8, seconds: 8 },
      depth: { url: S("u/depth-raw.mp4"), video: S("u/depth-raw.mp4") },
      depthFit: { url: S("u/depth.mp4"), seconds: 8 },
      faceMarks: o.marks ?? { url: S("u/depth-face.mp4"), faces: 173, seconds: 8 },
      scene: o.sceneAnswer ?? { text: "  She sits on a bed in a white bedroom.\n Soft daylight.  " },
      video: { video: S("g/out.mp4") },
    };
    const inputs: Record<string, unknown> = { ...ask(), characterId: "c1", control: o.control, ...(o.scene === undefined ? {} : { scene: o.scene }) };
    await happywan.run({
      runId: "r", outline: wf.definition, input: (k) => inputs[k],
      node: async (key, fields) => (calls.push({ kind: "node", key, fields }), answers[key] ?? {}),
      code: async (key, fn, fields) => (calls.push({ kind: "code", key }), fn(fields)),
      map: async () => ({}),
      skip: async (key) => void calls.push({ kind: "skip", key }),
    });
    return { seq: calls.map((c) => `${c.kind}:${c.key}`).join(" "), f: (k: string) => calls.find((c) => c.key === k)!.fields! };
  };
  const setting = (r: { f: (k: string) => Record<string, unknown> }) => String(r.f("video").prompt).split("\n")[6];
  const a = await run({ control: "depthFace", scene: true });
  assert.equal(a.seq, "node:clip skip:points skip:mask skip:driver node:depth node:depthFit node:faceMarks skip:clay skip:clayFit node:scene code:prompt node:video");
  assert.equal(a.f("clip").seconds, 15);
  assert.deepEqual(a.f("faceMarks"), { op: "face", video: S("u/depth.mp4"), like: S("u/clip.mp4") }, "the marks from the clip, on the fitted depth map");
  assert.deepEqual(a.f("scene"), { model: HW_SCENE_MODEL, system: HW_SCENE_SYSTEM, user: HW_SCENE_ASK, video: S("u/clip.mp4"), maxSeconds: HW_REEL_MAX_S, max_tokens: 2000 }, "Gemini watches the clip, not the depth map");
  assert.deepEqual(a.f("video").reference_videos, [S("u/depth-face.mp4")]);
  assert.equal(a.f("video").duration, 8);
  assert.match(String(a.f("video").prompt), /thin red lines mark her lips/);
  assert.equal(setting(a), "SETTING (the place, its colours and its light; @Video1 carries none of them): She sits on a bed in a white bedroom. Soft daylight. The sound of @Video1.");
  // no scene asked: the step skipped, the plain SETTING
  const b = await run({ control: "depthFace" });
  assert.equal(b.seq, "node:clip skip:points skip:mask skip:driver node:depth node:depthFit node:faceMarks skip:clay skip:clayFit skip:scene code:prompt node:video");
  assert.equal(setting(b), "SETTING: the place, light and sound of @Video1 around her.");
  // the scene step skipped on a failure ({} — no key, a refusal) or an empty answer: the plain SETTING, the run goes on
  for (const ans of [{}, { text: "   " }]) assert.equal(setting(await run({ control: "depthFace", scene: true, sceneAnswer: ans })), "SETTING: the place, light and sound of @Video1 around her.");
  // the plain depth map with the scene: no marks
  const c = await run({ control: "depth", scene: true });
  assert.equal(c.seq, "node:clip skip:points skip:mask skip:driver node:depth node:depthFit skip:faceMarks skip:clay skip:clayFit node:scene code:prompt node:video");
  assert.deepEqual(c.f("video").reference_videos, [S("u/depth.mp4")]);
  assert.match(setting(c), /^SETTING \(the place/);
  await assert.rejects(run({ control: "depthFace", marks: {} }), /face marks were not drawn/);
  // a run started before HFD1 (its outline without the two steps; HFD7: nor the 3D previs's two): no skip asked for a step
  // it has no row for
  const old = { ...wf.definition, steps: wf.definition.steps.filter((x) => ![HW_STEP.marks, HW_STEP.scene, HW_STEP.clay, HW_STEP.clayFit].includes(x.key as never)) };
  const seen: string[] = [];
  const oldIns: Record<string, unknown> = { ...ask(), characterId: "c1", control: "depth" };
  const oldAns: Record<string, Record<string, unknown>> = { clip: { url: S("u/clip.mp4"), cut: 8, seconds: 8 }, depth: { url: S("u/d.mp4") }, depthFit: { url: S("u/df.mp4") }, video: { video: S("g/o.mp4") } };
  await happywan.run({
    runId: "r", outline: old, input: (k) => oldIns[k],
    node: async (key) => (seen.push(`node:${key}`), oldAns[key] ?? {}),
    code: async (key, fn, fields) => (seen.push(`code:${key}`), fn(fields)),
    map: async () => ({}),
    skip: async (key) => void seen.push(`skip:${key}`),
  });
  assert.equal(seen.join(" "), "node:clip skip:points skip:mask skip:driver node:depth node:depthFit code:prompt node:video");
});

await ok("W6 HFD7 the 3D previs: clip → Wan 3.0 480p on Atlas (the clip as @Video1, the mouth version) → fit → the scene → prompt → HappyWan with the clay as @Video1", async () => {
  const wf = systemWorkflow(hwDefinition);
  const run = async (o: { scene?: unknown; clay?: Record<string, unknown> }) => {
    const calls: { kind: string; key: string; fields?: Record<string, unknown> }[] = [];
    const answers: Record<string, Record<string, unknown>> = {
      clip: { url: S("u/clip.mp4"), cut: 8, seconds: 8 },
      clay: o.clay ?? { video: S("u/clay.mp4"), url: S("u/clay.mp4") },
      clayFit: { url: S("u/clay-fit.mp4"), seconds: 8 },
      scene: { text: "She sits on a bed in a white bedroom. Soft daylight." },
      video: { video: S("g/out.mp4") },
    };
    const inputs: Record<string, unknown> = { ...ask(), characterId: "c1", control: "clay", ...(o.scene === undefined ? {} : { scene: o.scene }) };
    await happywan.run({
      runId: "r", outline: wf.definition, input: (k) => inputs[k],
      node: async (key, fields) => (calls.push({ kind: "node", key, fields }), answers[key] ?? {}),
      code: async (key, fn, fields) => (calls.push({ kind: "code", key }), fn(fields)),
      map: async () => ({}),
      skip: async (key) => void calls.push({ kind: "skip", key }),
    });
    return { seq: calls.map((c) => `${c.kind}:${c.key}`).join(" "), f: (k: string) => calls.find((c) => c.key === k)!.fields! };
  };
  const a = await run({ scene: true });
  assert.equal(a.seq, "node:clip skip:points skip:mask skip:driver skip:depth skip:depthFit skip:faceMarks node:clay node:clayFit node:scene code:prompt node:video");
  assert.equal(a.f("clip").seconds, 15);
  assert.deepEqual(a.f("clay"), { model: HW_CLAY_MODEL, prompt: hwClayPrompt(8), refers: [{ url: S("u/clip.mp4"), type: "video" }], resolution: "480p", duration: 8, ratio: "adaptive", audio: false, characterId: "c1" });
  assert.equal(HW_CLAY_MODEL, "alibaba/wan-3.0/reference-to-video", "Wan 3.0 on Atlas (the owner: \"use atlas\")");
  assert.deepEqual(a.f("clayFit"), { op: "fit", video: S("u/clay.mp4"), like: S("u/clip.mp4") }, "the clip's size, 30 fps and its sound");
  assert.deepEqual(a.f("video").reference_videos, [S("u/clay-fit.mp4")]);
  const p = String(a.f("video").prompt);
  assert.match(p, /@Video1 is a grey 3D clay previsualization/);
  assert.match(p, /as the dummy's jaw in @Video1 does/);
  assert.match(p, /^SETTING \(the place, its colours and its light; @Video1 carries none of them\): She sits on a bed/m);
  // the mouth version: a blank egg head, ONLY the jaw opening; the clip is @Video1; the clip's seconds
  const cp = hwClayPrompt(8);
  assert.match(cp, /egg-shaped head with a flat unbroken front plane and completely blank surface keeping only minimal neutral lower-jaw opening strictly synced to speech timing, so the jaw opening is the only feature on the head/);
  assert.ok(!/\beyes?\b|eyelid|brow/i.test(cp) && !/Video 1/.test(cp) && /the 8-second timing frame for frame from @Video1\./.test(cp));
  assert.match(hwClayPrompt(40), /the 15-second timing/);
  // no scene asked: skipped; no clay made: the run stops in words
  assert.equal((await run({})).seq, "node:clip skip:points skip:mask skip:driver skip:depth skip:depthFit skip:faceMarks node:clay node:clayFit skip:scene code:prompt node:video");
  await assert.rejects(run({ clay: {} }), /The 3D previs was not made\./);
  // the press: only Atlas billed (+ OpenRouter for the scene); the scene flag kept for the clay
  assert.deepEqual(providersOfRun(wf.definition.steps, { ...ask(), control: "clay", scene: false }), ["atlas"]);
  assert.deepEqual(providersOfRun(wf.definition.steps, { ...ask(), control: "clay", scene: true }), ["atlas", "openrouter"]);
  const r = readHwAsk({ ...ask(), control: "clay", scene: true }, own);
  assert.ok(!("error" in r) && r.control === "clay" && r.scene === true);
  assert.ok(hwHasScene("clay") && !hwIsDepth("clay"));
  // the price (the owner: "when that is selected it should reflect in the cost"): Wan 3.0 480p $0.04/s of the video made
  assert.equal(HW_CLAY_USD_PER_S, 0.04);
  assert.equal(clayUsdOf(8), 0.32);
  assert.equal(clayUsdOf(15), 0.6);
  assert.equal(controlUsdOf(8, "clay"), 0.32);
  assert.equal(hwUsdOf(8, 0.36, "clay"), 1.04, "HappyWan 8 s (+ the driver's 8 s) $0.72 + the 3D previs $0.32");
  // nothing of WaveSpeed in it (the owner 12-13: "dont ever use wavespeed except for that dubbing model"): a model step on
  // the account's Atlas key
  const st = wf.definition.steps.find((x) => x.key === HW_STEP.clay)!;
  assert.equal(st.kind, "model");
  assert.equal((st.with as Record<string, unknown>).model, HW_CLAY_MODEL);
  assert.ok(!/wavespeed/i.test(HW_CONTROLS.find((c) => c.key === "clay")!.says + st.title));
});

// ── M · the media node ──
await ok("M1 the media node: points + driver + fit ops, fps / grow / like inputs, the trim's frame-rate cap; the depth node", () => {
  assert.ok(MEDIA_OPS.includes("points") && MEDIA_OPS.includes("driver") && MEDIA_OPS.includes("fit") && MEDIA_OPS.includes("face"));
  assert.ok(mediaNode.outputs.some((o) => o.key === "faces"), "face: the frames where her face was found");
  const names = mediaNode.inputs.map((f) => f.name);
  assert.ok(names.includes("fps") && names.includes("grow") && names.includes("like"));
  assert.equal(NODE_REGISTRY.depth, depthNode);
  assert.equal(depthNode.paid, false, "the app's WaveSpeed key, no generations row");
  assert.ok(depthNode.resume, "a stopped task looks at the same job");
  assert.equal(hwDepthKey("u-1", "0123456789ab/..", "job/../x"), "uploads/u-1/reel-01234567-depth-jobx.mp4");
  assert.ok(mediaNode.outputs.some((o) => o.key === "points"));
  assert.equal(fpsCapOf(59.94, 30), 30);
  assert.equal(fpsCapOf(60, 30), 30);
  assert.equal(fpsCapOf(30, 30), null);
  assert.equal(fpsCapOf(30.3, 30), null);
  assert.equal(fpsCapOf(25, 30), null);
  assert.equal(fpsCapOf(60, undefined), null, "no fps = as before");
  assert.equal(fpsCapOf(null, 30), null);
  const box = { x: 0, y: 1000, w: 720, h: 120 };
  assert.equal(blurFilter(box), "[0:v]split[a][b];[b]crop=720:120:0:1000,boxblur=lr=16:lp=3:cr=8:cp=3[bl];[a][bl]overlay=0:1000[v]", "as before");
  assert.equal(blurFilter(box, 30), "[0:v]split[a][b];[b]crop=720:120:0:1000,boxblur=lr=16:lp=3:cr=8:cp=3[bl];[a][bl]overlay=0:1000,fps=30[v]");
});

// ── S · the Studio side ──
type Asset = { id: string; url: string; role: string; label: string | null; name: string | null; slot: number | null; is_default: boolean; sort: number };
const asset = (o: Partial<Asset> & Pick<Asset, "url" | "role">): Asset => ({ id: o.url, label: null, name: null, slot: null, is_default: false, sort: 0, ...o });
const her = (extra: Asset[], more: Partial<Record<"face" | "body" | "expressions", Asset[]>> = {}, look?: unknown) =>
  ({
    id: "c1", name: "Elena", gender: "woman", settings: look === undefined ? {} : { look }, templates: {},
    assets: { face: more.face ?? [asset({ url: S("e/face.png"), role: "face", slot: 1, is_default: true })], body: more.body ?? [asset({ url: S("e/b8.png"), role: "body", slot: 8, is_default: true })], expressions: more.expressions ?? [], extra },
  }) as unknown as CharacterWithAssets;
const elena = her([
  asset({ url: S("e/02.png"), role: "extra", slot: 2, label: "Left profile" }),
  asset({ url: S("e/34.png"), role: "extra", label: "Three quarter left" }),
  asset({ url: S("e/14.png"), role: "extra", slot: 14, label: "Soft smile" }),
  asset({ url: S("e/bust.png"), role: "extra", label: SWAP_BUST_LABEL }),
  asset({ url: S("e/body.png"), role: "extra", label: SWAP_BODY_LABEL }),
]);
await ok("S1 the engine: a Video Studio engine; her pictures by default as round 3 sent them", () => {
  assert.equal(HW_ENGINE, "custom:happywan-video");
  assert.ok(isHwEngine(HW_ENGINE));
  assert.equal(studioKindOf(HW_ENGINE), "video");
  assert.deepEqual(hwHerDefaults(elena), { face: S("e/face.png"), angle: S("e/34.png"), expressions: S("e/14.png"), bust: S("e/bust.png"), body: S("e/body.png"), outfit: null });
  // Aria: her Expressions ★ over slot 14; a three-quarter extra named so; no grey body → her body ★
  const aria = her([asset({ url: S("a/13.png"), role: "extra", label: "Face three-quarter" }), asset({ url: S("a/14.png"), role: "extra", slot: 14, label: "Soft smile" })], { expressions: [asset({ url: S("a/x.png"), role: "expressions", is_default: true })] });
  assert.deepEqual(hwHerDefaults(aria), { face: S("e/face.png"), angle: S("a/13.png"), expressions: S("a/x.png"), bust: null, body: S("e/b8.png"), outfit: null });
  // no three-quarter: the left profile (slot 02), else the right (03)
  assert.equal(hwHerDefaults(her([asset({ url: S("p/03.png"), role: "extra", slot: 3 }), asset({ url: S("p/02.png"), role: "extra", slot: 2 })])).angle, S("p/02.png"));
  assert.equal(hwHerDefaults(her([asset({ url: S("p/03.png"), role: "extra", slot: 3 })])).angle, S("p/03.png"));
  assert.deepEqual(hwHerDefaults(null), { face: null, angle: null, expressions: null, bust: null, body: null, outfit: null });
});
await ok("S2 the bar's settings round-trip; picks are hers only while she is picked; the outfit keeps its Library words", () => {
  assert.deepEqual(readHwSettings(undefined), HW_DEFAULTS);
  assert.equal(HW_DEFAULTS.control, "depthFace", "HFD9: the depth map + face is the default");
  assert.deepEqual(HW_CONTROLS.map((c) => c.key), ["skeleton", "depth", "depthFace", "clay", "none"]);
  assert.deepEqual(HW_CONTROLS.map((c) => c.label), ["Skeleton", "Depth map", "Depth map + face", "3D previs", "None"]);
  // HFD9: every Control but the default wears "Testing"
  assert.deepEqual(HW_CONTROLS.map((c) => c.tag ?? ""), ["Testing", "Testing", "", "Testing", "Testing"]);
  assert.equal(readHwSettings(hwSettingsValue({ ...HW_DEFAULTS, control: "clay" })).control, "clay");
  assert.equal(readHwSettings(hwSettingsValue({ ...HW_DEFAULTS, control: "depthFace" })).control, "depthFace");
  assert.equal(readHwSettings(hwSettingsValue({ ...HW_DEFAULTS, control: "depth" })).control, "depth");
  assert.ok(!("control" in hwSettingsValue(HW_DEFAULTS)), "the default is not stored");
  assert.equal(readHwSettings({ control: "nope" }).control, "depthFace");
  assert.equal(readHwSettings(hwSettingsValue({ ...HW_DEFAULTS, control: "skeleton" })).control, "skeleton", "the skeleton is stored now");
  assert.equal(hwControlOf(undefined), "depthFace");
  let s = hwSetHer(HW_DEFAULTS, "c1", "outfit", S("w/o.jpeg"), "white cami top · casual");
  s = hwSetHer(s, "c1", "angle", null);
  s = { ...s, params: { aspect_ratio: "1:1" } };
  const back = readHwSettings(hwSettingsValue(s));
  assert.deepEqual(back, s);
  const refs = hwHerOf(back, "c1", hwHerDefaults(elena));
  assert.equal(refs.outfit, S("w/o.jpeg"));
  assert.equal(refs.angle, null, "taken out");
  assert.equal(hwTagOf(refs, refs.bust), "@Image3", "the @Image numbers skip what is taken out");
  assert.deepEqual(hwHerOf(back, "c2", hwHerDefaults(elena)), hwHerDefaults(elena), "another character: hers again");
  assert.equal(hwSetHer(s, "c1", "outfit", undefined).outfitLabel, "", "the outfit taken back: no words");
  assert.equal(hwSetHer(s, "c1", "bust", S("x.png")).outfitLabel, "white cami top · casual", "another pick keeps the outfit's words");
  assert.equal(hwSetHer(s, "c2", "bust", S("x.png")).outfitLabel, "", "a pick for another character starts fresh");
  assert.ok(!("p.prompt" in hwSettingsValue({ ...s, params: { ...s.params } })) && !("prompt" in readHwSettings({ "p.prompt": "x", "p.duration": 5 }).params));
});
await ok("S3 why Generate waits, in plain words", () => {
  const refs = hwHerDefaults(elena);
  const reel = { url: S("u/r.mp4"), seconds: 12.3 };
  assert.match(hwBlocked({ reel: null, reading: false, characterId: "c1", refs })!, /Put the reel/);
  assert.equal(hwBlocked({ reel: { ...reel, seconds: null }, reading: true, characterId: "c1", refs }), "Reading the reel's length.");
  assert.match(hwBlocked({ reel: { ...reel, seconds: 1.5 }, reading: false, characterId: "c1", refs })!, /shorter than 2 s/);
  assert.equal(hwBlocked({ reel, reading: false, characterId: null, refs }), "Pick her.");
  // HFD2: her places are suggestions — no outfit is fine; nothing of her (the grey body hides her face) is not
  assert.equal(hwBlocked({ reel, reading: false, characterId: "c1", refs }), null);
  assert.equal(hwBlocked({ reel, reading: false, characterId: "c1", refs: { ...refs, outfit: S("w/o.jpeg") } }), null);
  const bodyOnly = { face: null, angle: null, expressions: null, bust: null, body: S("e/body.png"), outfit: null };
  assert.equal(hwBlocked({ reel, reading: false, characterId: "c1", refs: bodyOnly }), HW_NO_HER);
  assert.equal(hwBlocked({ reel, reading: false, characterId: "c1", refs: bodyOnly, extras: [S("x.png")] }), null, "one more of her is enough");
});
await ok("S4 the run's inputs: her pictures, the outfit's words, her description (unless switched off for HappyWan), her SAM word", () => {
  const refs = { ...hwHerDefaults(elena), angle: null, outfit: S("w/o.jpeg") };
  const s = { ...HW_DEFAULTS, control: "skeleton" as const, outfitLabel: "white cami top · casual" };
  const sent = { resolution: "480p", aspect_ratio: "9:16", generate_audio: true, prompt: "x", duration: 45 };
  // HFD9: a new bar (its defaults) sends the depth map + face with the scene description
  const fresh = hwRunInputs({ reel: S("u/r.mp4"), characterId: "c1", refs, s: HW_DEFAULTS, description: "", gender: "woman", sent });
  assert.deepEqual([fresh.control, fresh.scene, "samPrompt" in fresh], ["depthFace", true, false]);
  const ins = hwRunInputs({ reel: S("u/r.mp4"), characterId: "c1", refs, s, description: "Long dark hair.", gender: "woman", sent });
  assert.deepEqual(ins, {
    reel: S("u/r.mp4"), characterId: "c1", face: refs.face, expressions: refs.expressions, bust: refs.bust, body: refs.body, outfit: refs.outfit,
    outfitWords: "white cami top · casual", description: "Long dark hair.", control: "skeleton", samPrompt: "woman", resolution: "480p", params: { aspect_ratio: "9:16", generate_audio: true },
  });
  assert.ok(!("error" in readHwAsk(ins, own)), "what the bar sends, the worker reads");
  const dep = hwRunInputs({ reel: S("u/r.mp4"), characterId: "c1", refs, s: { ...s, control: "depth" }, description: "", gender: "woman", sent });
  assert.equal(dep.control, "depth");
  assert.ok(!("samPrompt" in dep), "SAM 3's word only with the skeleton");
  assert.equal(dep.scene, true, "HFD1: the depth maps ask for the scene");
  const df = hwRunInputs({ reel: S("u/r.mp4"), characterId: "c1", refs, s: { ...s, control: "depthFace" }, description: "", gender: "woman", sent });
  assert.equal(df.control, "depthFace");
  assert.equal(df.scene, true);
  assert.ok(!("samPrompt" in df));
  assert.ok(!("scene" in ins), "the skeleton never asks for it");
  assert.ok(!("error" in readHwAsk(df, own)));
  assert.ok(LOOK_USES.some((u) => u.key === "happywan"), "her page lists HappyWan under Used by");
  const desc = { description: "Long dark hair." };
  assert.equal(hwDescriptionOf(her([], {}, desc)), "Long dark hair.");
  assert.equal(hwDescriptionOf(her([], {}, { ...desc, off: ["happywan"] })), "", "switched off on her page");
  assert.equal(hwDescriptionOf(her([], {}, { ...desc, off: ["swap", "krea2"] })), "Long dark hair.", "the other engines' switches are theirs");
  assert.equal(hwDescriptionOf(her([], {}, { hair: "long, sleek and dark" })), "Her hair is long, sleek and dark.", "seeded from the old box, as her page shows it");
  assert.equal(hwDescriptionOf(null), "");
});

await ok("S5 HFD2: more of her (kept per character, once each, at most 6), the prompt box (the engine's until typed over), what a press sends", () => {
  let s = hwSetExtra(HW_DEFAULTS, "c1", S("x1.png"), true);
  s = hwSetExtra(s, "c1", S("x2.png"), true);
  s = hwSetExtra(s, "c1", S("x1.png"), true);
  assert.deepEqual(hwExtrasOf(s, "c1"), [S("x2.png"), S("x1.png")], "once, the last pick last");
  assert.deepEqual(hwExtrasOf(s, "c2"), [], "another character: none");
  assert.deepEqual(hwExtrasOf(hwSetExtra(s, "c1", S("x2.png"), false), "c1"), [S("x1.png")]);
  assert.deepEqual(hwExtrasOf(hwSetExtra(s, "c2", S("y.png"), true), "c2"), [S("y.png")], "a pick for another character starts fresh");
  assert.equal(hwSetHer(s, "c2", "face", S("f.png")).extras.length, 0, "her places for another character drop these");
  let full = HW_DEFAULTS;
  for (let i = 0; i < HW_EXTRAS_MAX + 2; i++) full = hwSetExtra(full, "c1", S(`x${i}.png`), true);
  assert.equal(full.extras.length, HW_EXTRAS_MAX);
  assert.deepEqual(readHwSettings(hwSettingsValue(s)), s, "round-trips");
  assert.ok(!("extras" in hwSettingsValue(HW_DEFAULTS)) && !("prompt" in hwSettingsValue(HW_DEFAULTS)));
  // the engine's prompt for what is in the bar ({scene} with a depth map)
  const refs = { ...hwHerDefaults(elena), outfit: S("w/o.jpeg") };
  const box = hwBarPrompt({ refs, extras: [S("x1.png")], s: { outfitLabel: "white cami top · casual", control: "depth" }, description: "" });
  assert.equal(box, hwPrompt({ refs, extras: [S("x1.png")], outfitWords: "white cami top · casual", control: "depth", scene: HW_SCENE_TOKEN }));
  assert.ok(box.includes(HW_SCENE_TOKEN));
  assert.ok(!hwBarPrompt({ refs, extras: [], s: { outfitLabel: "", control: "skeleton" }, description: "" }).includes(HW_SCENE_TOKEN));
  // a press: the extras; ET2: never a prompt (the worker writes the engine's), the Scene description's tick alone decides
  const sent = { resolution: "480p", aspect_ratio: "9:16" };
  const run = (o: Partial<typeof HW_DEFAULTS>) => hwRunInputs({ reel: S("u/r.mp4"), characterId: "c1", refs, extras: [S("x1.png")], s: { ...HW_DEFAULTS, ...o }, description: "", gender: "woman", sent });
  assert.deepEqual(run({}).extras, [S("x1.png")]);
  assert.ok(!("prompt" in run({})), "the engine's prompt: written on the worker");
  assert.equal(run({ control: "depth" }).scene, true);
  assert.ok(!("scene" in run({ control: "depth", noScene: true })), "ticked off: no scene, no OpenRouter key");
  const back = readHwAsk(run({ control: "depthFace" }), own) as { extras: string[]; prompt: string; scene: boolean };
  assert.deepEqual([back.extras, back.prompt, back.scene], [[S("x1.png")], "", true], "what the bar sends, the worker reads");
  assert.equal(hwTagOf(refs, S("x1.png"), [S("x1.png")]), "@Image7");
});

// ── $ · the price ──
await ok("$1 the price: the video and the driver at HappyWan's rate, + SAM 3 per 16 frames (30 fps)", () => {
  assert.equal(clipSecondsOf(12.4, "skeleton"), 10);
  assert.equal(clipSecondsOf(9.87, "skeleton"), 9);
  assert.equal(clipSecondsOf(1.9), null);
  assert.equal(clipSecondsOf(null), null);
  assert.equal(samUsdOf(10), 19 * 0.0055);
  assert.equal(hwUsdOf(10, 0.45, "skeleton"), 1.0045);
  assert.equal(hwUsdOf(9, 0.405, "skeleton"), Math.round((0.81 + 17 * 0.0055) * 10000) / 10000);
  // HFD9: no control = the default, the depth map + face (15 s, the depth map's price)
  assert.equal(clipSecondsOf(12.4), 12);
  assert.equal(hwUsdOf(10, 0.45), hwUsdOf(10, 0.45, "depthFace"));
  // HW2: depth / none clips up to 15 s; the depth map $0.005/s (3 s at least), none = HappyWan alone
  assert.equal(HW_REEL_MAX_S, 15);
  assert.equal(clipSecondsOf(12.4, "depth"), 12);
  assert.equal(clipSecondsOf(20, "none"), 15);
  assert.equal(clipSecondsOf(20, "skeleton"), HW_CLIP_MAX_S);
  assert.equal(depthUsdOf(10), 0.05);
  assert.equal(depthUsdOf(2), 0.015);
  assert.equal(hwUsdOf(10, 0.45, "depth"), 0.95);
  assert.equal(hwUsdOf(10, 0.45, "none"), 0.9);
  assert.equal(hwUsdOf(10, 0.45, "depthFace"), 0.95, "the face marks are free (this task's machine)");
  assert.equal(controlUsdOf(12, "depthFace"), depthUsdOf(12));
  assert.equal(clipSecondsOf(20, "depthFace"), 15);
  // HFD9: the Engine menu's chip and hover price the default, the depth map + face
  const m = hwMenuPrice((u) => `$${u.toFixed(2)}`);
  assert.equal(m.full, 0.95);
  assert.equal(m.chip, "480p ≈ $0.10/s");
  assert.match(m.tip, /^A 10 s reel at 480p with the depth map \+ face ≈ \$0\.95: .* \+ the depth map \$0\.05 .* Skeleton: \+ SAM 3 \$0\.10 instead; 3D previs: \+ \$0\.40; None: HappyWan alone\.$/);
});

// ── V · HFD4: her 360° videos ──
const turnOf = (videos: { url: string; label: string; h264?: string }[]) => ({ base: S("t/base"), frames: 60, width: 600, height: 800, videos });
const isaTurn = turnOf([
  { url: S("c/isa/turn-videos/full-body-360-882ece6e.mp4"), label: "Full body 360°", h264: S("c/isa/turn-videos/full-body-360-882ece6e-h264.mp4") },
  { url: S("c/isa/turn-videos/face-360-6efd5278.mp4"), label: "Face 360°", h264: S("c/isa/turn-videos/face-360-6efd5278-h264.mp4") },
]);
const isa = { ...elena, turn: isaTurn } as unknown as CharacterWithAssets;
const V2 = S("c/isa/turn-videos/face-360-6efd5278-h264.mp4");
const V3 = S("c/isa/turn-videos/full-body-360-882ece6e-h264.mp4");
const isaVids = [{ url: V2, role: "face" as const }, { url: V3, role: "body" as const }];
const none6: HwRefs = { face: null, angle: null, expressions: null, bust: null, body: null, outfit: null };
await ok("V1 her 360° videos: the H.264 copies, her face first; HFD8: her pictures by default, not her videos", () => {
  assert.equal(hwVideoRoleOf("Face 360°", "x.mp4"), "face");
  assert.equal(hwVideoRoleOf("Full body 360°", "x.mp4"), "body");
  assert.equal(hwVideoRoleOf("", S("u/face-360-1.mp4")), "face");
  assert.equal(hwVideoRoleOf("", S("u/full-body-360-1-h264.mp4")), "body");
  assert.equal(hwVideoRoleOf("Her walk", S("u/walk.mp4")), "her");
  assert.deepEqual(hwHerVideos(isa), isaVids, "face then body (the test's order), the H.264 copies");
  assert.deepEqual(hwHerVideos({ turn: turnOf([{ url: S("x/face-360.mp4"), label: "Face 360°" }]) } as unknown as CharacterWithAssets), [{ url: S("x/face-360.mp4"), role: "face" }], "no H.264 copy = the original");
  assert.deepEqual(hwHerVideos(elena), []);
  assert.deepEqual(hwHerVideos(null), []);
  // HFD8 (the owner 12-13 09:56Z: "make sure the defaults that get added are always images not videos")
  assert.deepEqual(hwOwnOf(isa), { refs: hwHerDefaults(isa), videos: [] }, "HFD8: her pictures by default, never her videos");
  assert.deepEqual(hwOwnOf(elena), { refs: hwHerDefaults(elena), videos: [] }, "no videos: her pictures as before");
  assert.ok(hwHerVideos({ turn: turnOf([1, 2, 3, 4].map((i) => ({ url: S(`x/v${i}.mp4`), label: `V${i}` }))) } as unknown as CharacterWithAssets).length === HW_VIDEOS_MAX);
  assert.deepEqual(hwVideosOf(isaVids).map((v) => v.token), ["@Video2", "@Video3"], "after the driver (@Video1)");
});
const SOUND_LINE = "SOUND: the sound is exactly the sound of @Video1, unchanged: the same speech and music at the same moments. @Video2 and @Video3 are silent and give no sound.";
await ok("V2 the video prompt: @Video1 alone for the movement, the place and the sound; her videos only show her; the picture prompt untouched", () => {
  const outfitOnly: HwRefs = { ...none6, outfit: S("w/outfit.jpeg") };
  const p = hwPrompt({ refs: outfitOnly, videos: isaVids, outfitWords: "pink top · cute", control: "depthFace", scene: "A hotel room." });
  const lines = p.split("\n");
  assert.equal(lines[0], "Create a new video. Use @Video2 for her face and identity, @Video3 for her body shape, and @Image1 for her outfit. @Video2 and @Video3 show her turning around in a studio: use them only to see who she is and her body from every angle; their turning, turntable, studio and light never appear in the video. Use @Video1 only for the movement, the camera, the layout of the place and the sound; do not reference the person in the video. @Video1 is a grayscale depth map (near = white, far = black): it gives only positions, distances and movement, never her body shape, size or proportions, and its colours never appear in the video. On her face in @Video1, thin red lines mark her lips (black inside the red lines = her mouth is open) and thin green lines and dots mark her eyelids, brows and pupils: they give only the movement of her mouth, eyes and brows, never the shape of her face, and the red and green marks never appear in the video.");
  assert.equal(lines[1], SOUND_LINE, "the 12-13 test's SOUND line (video-refs/2-isa-prompt-sound.txt)");
  assert.match(lines[2], /^FACE: she is the exact same person as in @Video2 in every frame.* In every frame her hair is exactly as in @Video2: the same colour, length and style\.$/);
  assert.match(p, /^BODY \(most important\): her body is exactly the body in @Video3, 1 to 1, in every frame and from every angle, NOT the body of the woman in @Video1:/m);
  assert.ok(!p.includes("grey clothes"), "no grey pictures: no grey words");
  assert.match(p, /^OUTFIT: she wears exactly the outfit in @Image1 in every frame: pink top, fitted to HER body from @Video3, complete from every angle\. Nothing of the clothes of the woman in @Video1 and nothing of the clothes in @Video2 and @Video3 remains\. She has no tattoos\.$/m);
  assert.match(p, /^SETTING \(the place, its colours and its light; @Video1 carries none of them\): A hotel room\. The sound of @Video1\.$/m);
  assert.ok(!/@Image2/.test(p));
  // one video; the skeleton's own first line with the sound
  const one = hwPrompt({ refs: none6, videos: [isaVids[0]], control: "skeleton" });
  assert.match(one, /^Create a new video\. Use @Video2 for her face and identity\. @Video2 shows her turning around in a studio: use it only to see who she is and her body from every angle; its turning, turntable, studio and light never appear in the video\. Use @Video1 only for the movement, the camera and the sound;/);
  assert.match(one, /\n@Video2 is silent and gives no sound\.|SOUND: .* @Video2 is silent and gives no sound\./);
  assert.match(one, /^BODY \(most important\): her body is exactly her body in @Video2,/m, "no body video: her body from her face video");
  assert.match(one, /^OUTFIT: she wears one outfit in every frame/m);
  // her body video alone: her face from it too
  assert.match(hwPrompt({ refs: none6, videos: [isaVids[1]], control: "depth" }), /^Create a new video\. Use @Video2 for her face and identity, and @Video2 for her body shape\./);
  // with her pictures too: their @Image tokens beside the videos, the grey words only for the grey pictures
  const mixed = hwPrompt({ refs: six, videos: isaVids, control: "depth" });
  assert.match(mixed, /^Create a new video\. Use @Video2, @Image1, @Image2 and @Image3 for her face and identity, @Video3, @Image4 and @Image5 for her body shape, and @Image6 for her outfit\./);
  assert.match(mixed, /The grey clothes in @Image4 and @Image5 are never worn and never appear; the white circle in @Image5 only hides a face\./);
  // no videos: the picture prompt exactly as before (P1–P6 pin it to the tests)
  for (const control of ["skeleton", "depth", "depthFace", "none"] as const) assert.equal(hwPrompt({ refs: six, videos: [], control, scene: "x" }), hwPrompt({ refs: six, control, scene: "x" }));
  assert.ok(!hwPrompt({ refs: six, control: "depthFace", scene: "x" }).includes("SOUND:"), "the picture prompt has no SOUND line");
  // the prompt step passes them through
  assert.equal(hwPromptOf({ refs: outfitOnly, videos: isaVids, control: "depthFace", scene: "A hotel room.", outfitWords: "pink top" }).prompt, p);
  assert.deepEqual(hwPromptOf({ refs: outfitOnly, videos: [{ url: 3 }, { url: V2, role: "x" }, "y"] }).prompt, hwPrompt({ refs: outfitOnly }), "malformed videos left out");
  assert.deepEqual(hwPromptOf({ refs: outfitOnly, videos: isaVids }).images, [S("w/outfit.jpeg")]);
});
await ok("V3 the press read: her videos own files only, once each, roles kept or read from the name, at most 3; a video of her is enough", () => {
  const bare = { ...ask(), face: "", angle: "", expressions: "", bust: "", body: "", outfit: S("w/o.jpg") };
  const a = readHwAsk({ ...bare, videos: [isaVids[0], isaVids[0], { url: V3 }, " "] }, own) as { videos: unknown; error?: string };
  assert.equal(a.error, undefined, "her videos alone are enough");
  assert.deepEqual(a.videos, isaVids, "once each; a missing role read from the file's name");
  assert.deepEqual((readHwAsk({ ...bare, videos: [V2] }, own) as { videos: unknown }).videos, [isaVids[0]], "a bare url too");
  assert.match((readHwAsk({ ...bare, videos: ["https://evil.example/v.mp4"] }, own) as { error: string }).error, /your own files/);
  assert.match((readHwAsk({ ...bare, videos: [1, 2, 3, 4].map((i) => S(`v${i}.mp4`)) }, own) as { error: string }).error, /At most 3 videos/);
  assert.equal((readHwAsk({ ...bare, videos: [] }, own) as { error: string }).error, HW_NO_HER);
  assert.deepEqual((readHwAsk(ask(), own) as { videos: unknown }).videos, [], "none = none (old presses)");
  const wf = systemWorkflow(hwDefinition);
  assert.ok(wf.definition.inputs.some((i) => i.key === "videos" && i.type === "json" && !i.required));
  const ports = (wf.definition.steps.find((s) => s.key === HW_STEP.prompt)!.with as { ports: { inputs: { key: string }[] } }).ports.inputs.map((p) => p.key);
  assert.ok(ports.includes("videos"), "the prompt step's ports let them in");
});
await ok("V4 the recipe: her videos after the driver (@Video1 = the driver, @Video2 … hers), the video prompt", async () => {
  const wf = systemWorkflow(hwDefinition);
  const calls: { key: string; fields?: Record<string, unknown> }[] = [];
  const inputs: Record<string, unknown> = { ...ask(), face: "", angle: "", expressions: "", bust: "", body: "", outfit: S("w/o.jpg"), control: "depthFace", videos: isaVids, characterId: "c1" };
  const answers: Record<string, Record<string, unknown>> = { clip: { url: S("u/clip.mp4"), cut: 10 }, depth: { url: S("u/d.mp4") }, depthFit: { url: S("u/fit.mp4") }, faceMarks: { url: S("u/marks.mp4") }, video: { video: S("g/out.mp4") } };
  await happywan.run({
    runId: "r", outline: wf.definition, input: (k) => inputs[k],
    node: async (key, fields) => (calls.push({ key, fields }), answers[key] ?? {}),
    code: async (key, fn, fields) => (calls.push({ key, fields }), fn(fields)),
    map: async () => ({}), skip: async () => undefined,
  });
  const v = calls.find((c) => c.key === HW_STEP.video)!.fields!;
  assert.deepEqual(v.reference_videos, [S("u/marks.mp4"), V2, V3]);
  assert.deepEqual(v.reference_images, [S("w/o.jpg")]);
  assert.equal(v.duration, 10);
  assert.ok(String(v.prompt).split("\n")[1] === SOUND_LINE);
});
await ok("V5 the bar: her videos follow her; × takes one out, ↶ (null) puts hers back; the picks round-trip; another character = hers", () => {
  const s0 = { ...HW_DEFAULTS };
  assert.deepEqual(hwVidsOf(s0, "c1", isaVids), isaVids);
  const s1 = hwSetVids(s0, "c1", [V3]);
  assert.deepEqual(hwVidsOf(s1, "c1", isaVids), [isaVids[1]]);
  assert.deepEqual(hwVidsOf(readHwSettings(hwSettingsValue(s1)), "c1", isaVids), [isaVids[1]], "round-trip");
  const s2 = hwSetVids(s1, "c1", []);
  assert.deepEqual(hwVidsOf(s2, "c1", isaVids), [], "all taken out");
  assert.deepEqual(readHwSettings(hwSettingsValue(s2)).vids, [], "all taken out stays so after a reload");
  assert.equal(readHwSettings(hwSettingsValue(s0)).vids, null, "none picked = hers");
  assert.deepEqual(hwVidsOf(hwSetVids(s1, "c1", null), "c1", isaVids), isaVids, "↶ = hers");
  assert.deepEqual(hwVidsOf(s1, "c2", []), [], "another character: hers (none)");
  assert.equal(hwSetHer(s1, "c2", "outfit", S("o.png")).vids, null, "a pick for another character drops the videos picked for her");
  assert.deepEqual(hwSetHer(s1, "c1", "outfit", S("o.png")).vids, [V3], "a pick for her keeps them");
  assert.equal(hwSetExtra(s1, "c2", S("x.png"), true).vids, null);
  assert.deepEqual(hwVidsOf(hwSetVids(s0, "c1", [S("old/face-360-x-h264.mp4")]), "c1", isaVids), [{ url: S("old/face-360-x-h264.mp4"), role: "face" }], "a url her page no longer has keeps its name's role");
  assert.equal(hwVideoTagOf(isaVids, V3), "@Video3");
  // the run's inputs carry them; the engine's prompt in the box is the video one
  const run = hwRunInputs({ reel: S("u/r.mp4"), characterId: "c1", refs: { ...none6, outfit: S("w/o.jpg") }, videos: isaVids, s: { ...HW_DEFAULTS, control: "depthFace" }, description: "", gender: "woman", sent: {} });
  assert.deepEqual(run.videos, isaVids);
  assert.ok(!("videos" in hwRunInputs({ reel: S("u/r.mp4"), characterId: "c1", refs: six, s: HW_DEFAULTS, description: "", gender: "woman", sent: {} })));
  assert.match(hwBarPrompt({ refs: none6, extras: [], videos: isaVids, s: { outfitLabel: "", control: "depthFace" }, description: "" }), /^SOUND: /m);
});
await ok("V6 Generate: a video of her is enough; 45 s of videos at most; their seconds billed at HappyWan's rate", () => {
  const reel = { url: S("u/r.mp4"), seconds: 12 };
  assert.equal(hwBlocked({ reel, reading: false, characterId: "c1", refs: none6, videos: isaVids, clipSeconds: 12, videoSeconds: 20.08 }), null);
  assert.equal(hwBlocked({ reel, reading: false, characterId: "c1", refs: none6, videos: [], clipSeconds: 12, videoSeconds: 0 }), HW_NO_HER);
  assert.match(hwBlocked({ reel, reading: false, characterId: "c1", refs: none6, videos: isaVids, clipSeconds: 15, videoSeconds: 30.5 })!, /45 s of videos in all: the reel's 15 s and her videos' 31 s are 46 s/);
  assert.equal(hwBlocked({ reel, reading: false, characterId: "c1", refs: none6, videos: isaVids, clipSeconds: 15, videoSeconds: null }), null, "not read yet: not blocked");
  assert.equal(HW_VIDEO_TOTAL_S, 45);
  // the 12-13 quote: Elena's 8 s reel, her two 360s (8.04 + 10.04 s) — Atlas $1.534; the output alone $0.36
  assert.equal(hwUsdOf(8, 0.36, "none", 18.08), Math.round((0.72 + 0.045 * 18.08) * 10000) / 10000);
  assert.ok(Math.abs(hwUsdOf(8, 0.36, "none", 18.08) - 1.534) < 0.002);
  assert.equal(hwUsdOf(10, 0.45, "depth", 0), hwUsdOf(10, 0.45, "depth"), "no videos: as before");
});

await ok("V7 HFD5: every Control has its preview clip and poster in public/ (the reel beside what the control makes)", () => {
  for (const c of HW_CONTROLS) {
    const p = hwControlPreview(c.key);
    assert.ok(p, c.key);
    for (const u of [p.src, p.poster]) assert.ok(statSync(`public${u}`).size > 1000, `${c.key}: ${u}`);
  }
});

await ok("V8 HFD8: a character switch starts her from her own suggested pictures — what was picked or taken out for another character goes, a character picked again too", () => {
  // the owner's 12-13 recording: Aria's pictures taken out earlier (herFor Aria, all ""), Isa → Anna → Elena → Aria = no references, only ↶
  const own = hwOwnOf(elena).refs;
  const out = HW_REF_KEYS.reduce((s, k) => hwSetHer(s, "aria", k, null), { ...HW_DEFAULTS });
  assert.deepEqual(hwHerOf(out, "aria", own), none6, "taken out for her: gaps");
  const back = hwForHer(hwForHer(out, "elena"), "aria");
  assert.deepEqual(hwHerOf(back, "aria", own), own, "switched away and back: hers again");
  const full = hwSetVids(hwSetExtra(hwSetHer(out, "aria", "outfit", S("o.png"), "pink top"), "aria", S("x.png"), true), "aria", [V2]);
  assert.deepEqual(hwForHer(full, "elena"), { ...full, her: {}, herFor: "", outfitLabel: "", extras: [], vids: null }, "her picks, extras, outfit and videos go");
  const kept = { ...full, control: "depthFace" as const, noScene: true, params: { resolution: "480p" } };
  const moved = hwForHer(kept, null);
  assert.deepEqual([moved.control, moved.noScene, moved.params], [kept.control, kept.noScene, kept.params], "Control, the Scene description and HappyWan's settings stay");
  assert.equal(hwForHer(full, "aria"), full, "the same character: untouched");
  const none = { ...HW_DEFAULTS, control: "clay" as const };
  assert.equal(hwForHer(none, "elena"), none, "nothing picked: untouched");
  const follow = readFileSync("src/components/studio/play/keep/followHer.ts", "utf8");
  assert.match(follow, /hwForHer\(hw, o\.id\)/, "the character menu's switch (followHer) runs it");
  assert.match(follow, /scForHer\(sc, o\.id\)/, "Seedance creative's too");
});

await ok("H1 HFD6: the app writes @Image1 / @Video1; HappyWan gets its own words (图1 / 视频1) — every tested prompt byte for byte", () => {
  for (const f of ["round3-3-elena-prompt.txt", "round3-4-elena-prompt.txt", "round3-5-isa-prompt.txt", "round3-6-isa-prompt.txt", "depth-3-elena-prompt.txt", "depth-face-3-elena-prompt.txt"]) {
    assert.ok(!/[\u56fe\u89c6]/.test(fixture(f)) && /@Image1/.test(fixture(f)) && /@Video1/.test(fixture(f)), `${f}: the app's tags only`);
    assert.equal(wirePromptText(HW_MODEL, fixture(f)), raw(f), f);
  }
  // round 3's prompt as the engine writes it → as HappyWan got it
  const want = raw("round3-3-elena-prompt.txt");
  assert.equal(wirePromptText(HW_MODEL, hwPrompt({ control: "skeleton", refs: six, description: "", outfitWords: `${outfitOf(fixture("round3-3-elena-prompt.txt"))} · casual going-out` })), want);
  // the engine, the bar and the recipe's prompt step write the app's tags only
  for (const control of ["skeleton", "depth", "depthFace", "none"] as const) {
    const p = hwPromptOf({ refs: six, control, scene: "A room." }).prompt;
    assert.ok(!/[\u56fe\u89c6\u97f3]/.test(p), control);
  }
});
await ok("H2 the wire: only HappyWan's prompt changes; any case, an optional space, images, videos and audios apart", () => {
  assert.equal(wirePromptText(HW_MODEL, "Use @Image1, @image 2 and @IMAGE12; @Video1 moves, @video3 shows her; @Audio1 is her voice."), "Use \u56fe1, \u56fe2 and \u56fe12; \u89c6\u98911 moves, \u89c6\u98913 shows her; \u97f3\u98911 is her voice.");
  assert.equal(wirePromptText(HW_MODEL, "@Images, @Video, email@Image.com"), "@Images, @Video, email@Image.com", "a tag needs its number");
  assert.equal(wirePromptText(HW_MODEL, "already \u56fe1 and \u89c6\u98911"), "already \u56fe1 and \u89c6\u98911", "the model's own words pass as they are");
  for (const m of ["alibaba/wan-3.0/reference-to-video", "bytedance/seedance-2.5/reference-to-video", "alibaba/happywan/text-to-video"]) assert.equal(wirePromptText(m, "@Image1 @Video1"), "@Image1 @Video1", m);
  const body = { model: HW_MODEL, prompt: "@Video1 and @Image1", reference_images: [S("a.png")] };
  assert.deepEqual(wirePrompt(HW_MODEL, body), { ...body, prompt: "\u89c6\u98911 and \u56fe1" });
  assert.equal(body.prompt, "@Video1 and @Image1", "the body the app keeps is not touched");
  const other = { model: "x/y", prompt: "@Image1" };
  assert.equal(wirePrompt("x/y", other), other, "the same object when nothing changes");
  const noPrompt = { model: HW_MODEL, text: 3 };
  assert.equal(wirePrompt(HW_MODEL, noPrompt), noPrompt);
  // the one place it runs: the submit's wire (run.sent keeps the app's tags)
  const run = readFileSync("src/lib/models/run.ts", "utf8");
  assert.match(run, /const wire = JSON\.stringify\(wirePrompt\(model\.id, webhook \? \{ \.\.\.sent, webhook_url: webhook \} : sent\)\);/);
  assert.match(run, /const stampedParams = \{ \.\.\.params, run: \{ \.\.\.run, sent \} \};/);
});

// ── E · EP1: the Studio's own foot (composer/PromptFoot) — the app's tags in the Inputs popup, HappyWan's on the wire ──
await ok("E1 EP1: the engine's prompt in the app's tags (@img1 / @vid1) reads back every tested prompt byte for byte", () => {
  for (const f of ["round3-3-elena-prompt.txt", "round3-4-elena-prompt.txt", "round3-5-isa-prompt.txt", "round3-6-isa-prompt.txt", "depth-3-elena-prompt.txt", "depth-face-3-elena-prompt.txt"]) {
    const box = normalizeTags(fixture(f));
    assert.ok(!/@Image\d|@Video\d/.test(box) && /@img1/.test(box) && /@vid1/.test(box), `${f}: the box's tags`);
    assert.equal(hwSentPrompt(box), fixture(f), `${f}: box → run`);
    assert.equal(wirePromptText(HW_MODEL, hwSentPrompt(box)), raw(f), `${f}: box → HappyWan`);
  }
  // the engine's own, for every control, with and without her videos
  const vids = [{ url: S("c/face-360-h264.mp4"), role: "face" as const }, { url: S("c/full-body-360-h264.mp4"), role: "body" as const }];
  for (const control of ["skeleton", "depth", "depthFace", "none"] as const)
    for (const videos of [[], vids]) {
      const o = { refs: six, extras: [S("e/x.png")], videos, s: { outfitLabel: "red dress", control }, description: "Long dark hair." };
      assert.equal(hwSentPrompt(hwBoxPrompt(o)), hwBarPrompt(o), `${control} ${videos.length}`);
      assert.equal(hwBoxPrompt(o), normalizeTags(hwBoxPrompt(o)), "idempotent");
    }
});
await ok("E2 ET2 (the owner 12-13 10:18Z: \"there should not be a need to write the prompt in motion control\"): no prompt is ever sent — the worker writes the engine's; an older draft's typed prompt or template is not read", () => {
  const base = { reel: S("r/reel.mp4"), characterId: "c1", refs: six, s: { ...HW_DEFAULTS }, description: "", gender: "female", sent: {} };
  assert.equal(hwRunInputs(base).prompt, undefined, "the engine's prompt: none sent, the worker writes it");
  const old = readHwSettings({ prompt: "Mine @img1 {scene}", tpl: "t1", tplName: "Elena video swap", control: "depth" });
  assert.deepEqual(old, { ...HW_DEFAULTS, control: "depth" }, "nothing unseen is sent");
  assert.equal(hwRunInputs({ ...base, s: old }).prompt, undefined);
  assert.ok(!("prompt" in hwSettingsValue(old)) && !("tpl" in hwSettingsValue(old)));
});
await ok("E3 EP1: every reference's tag as the tiles and the chips show it — the reel vid1, her videos vid2 …, her pictures img1 … in the order HappyWan gets them", () => {
  const vids = [{ url: S("c/face.mp4"), role: "face" as const }, { url: S("c/body.mp4"), role: "body" as const }];
  const refs: HwRefs = { ...six, angle: null, bust: null };
  const got = hwTagRefs({ reel: S("r/reel.mp4"), videos: vids, refs, extras: [S("e/x.png")] });
  assert.deepEqual(got.map((r) => `${r.tag}=${r.url.split("/").pop()}`), ["vid1=reel.mp4", "vid2=face.mp4", "vid3=body.mp4", "img1=face.png", "img2=14.png", "img3=body.png", "img4=outfit.jpeg", "img5=x.png"]);
  // the same tags the engine's prompt names (its tokens, in the app's form)
  for (const i of hwImagesOf(refs, [S("e/x.png")])) assert.equal(got.find((r) => r.url === i.url)?.tag, appTagOf(i.token));
  for (const v of hwVideosOf(vids)) assert.equal(got.find((r) => r.url === v.url)?.tag, appTagOf(v.token));
  assert.deepEqual(hwTagRefs({ reel: null, videos: [], refs: { ...six, face: null, angle: null, expressions: null, bust: null, body: null, outfit: null }, extras: [] }), []);
  assert.equal(appTagOf("@Image12"), "img12");
  assert.equal(appTagOf("@Video2"), "vid2");
  assert.equal(appTagOf("@aud1"), "aud1");
  assert.equal(appTagOf(""), "");
  assert.equal(appTagOf("Face"), "");
});
await ok("E4 ET2: no template — the stamp carries none, the hook reads none", () => {
  const hook = readFileSync("src/components/studio/play/happywan/useHappyWan.ts", "utf8");
  assert.ok(!/templateStampOf|pickTemplate|setPrompt|resetPrompt/.test(hook), "no template, no box to type in");
  assert.match(hook, /settings: hwSettingsValue\(frozen\), template: null, edited: false \}/);
  // a try opened again keeps the page's template (an engine's lived in its settings)
  const play = readFileSync("src/lib/studio/play.ts", "utf8");
  assert.match(play, /s\.model\.startsWith\("custom:"\) \? base\.template :/);
});
await ok("E5 EP1: the bar's foot is the Studio's own — PromptFoot, the same as a plain model's; ET2: Control on top, Settings, Generate, no Template button, no prompt box", () => {
  const bar = readFileSync("src/components/studio/play/happywan/HappyWanBar.tsx", "utf8");
  assert.match(bar, /<PromptFoot\n\s+\{\.\.\.shared\}/);
  assert.ok(!/<textarea/.test(bar), "no prompt box of its own");
  const foot = bar.slice(bar.indexOf("export function HwFoot"));
  assert.ok(!/template=\{|prompt=\{|side=\{/.test(foot), "no Template button, no box, no Reset");
  const pf = readFileSync("src/components/studio/play/composer/PromptFoot.tsx", "utf8");
  assert.match(pf, /\{template && prompt \? \(/, "the Template row only with a box");
  assert.match(pf, /\{prompt \? \(\n\s+<TagPrompt/, "the box only when given");
  // the owner 12-13 07:37Z ("remove this redundant useless text"): no line under the prompt explaining the tags or {scene}
  assert.ok(!/cp-pnote|left to right|what Control makes of the reel/.test(bar), "no tag legend under the prompt");
  const play = readFileSync("src/components/studio/play/StudioPlay.tsx", "utf8");
  assert.match(play, /<PromptFoot\n\s+\{\.\.\.foot\}/, "the plain model's foot");
  assert.match(play, /<HwFoot c=\{hw\} shared=\{foot\} \/>/);
  assert.equal((play.match(/<TagPrompt\b/g) ?? []).length, 0, "the prompt box lives in PromptFoot only");
});
await ok("E6 EP2: the Inputs popup shows what HappyWan gets — her pictures img1 …, the driver vid1 made during the run, her videos, the prompt in @Image / @Video (never 图), {scene} marked", () => {
  const vids = [{ url: S("c/face.mp4"), role: "face" as const }];
  const o = { refs: six, extras: [S("e/x.png")], videos: vids, s: { outfitLabel: "red dress", control: "depthFace" as const }, description: "" };
  const box = hwBoxPrompt(o);
  const v = hwSentView({ reel: S("r/reel.mp4"), videos: vids, refs: six, extras: [S("e/x.png")], box, control: "depthFace", seconds: 8, sent: { resolution: "480p", seed: -1, generate_audio: true }, preview: hwControlPreview("depthFace") });
  assert.equal(v.model, "HappyWan Reference-to-video");
  // the order HappyWan gets them: reference_images, then reference_videos (the driver first)
  assert.deepEqual(v.refs.map((r) => r.tag), [...hwImagesOf(six, [S("e/x.png")]).map((i) => appTagOf(i.token)), "vid1", "vid2"]);
  const drv = v.refs.find((r) => r.tag === "vid1")!;
  assert.equal(drv.url, S("r/reel.mp4"));
  assert.match(drv.made ?? "", /made from the reel during the run/);
  assert.ok(!v.refs.find((r) => r.tag === "vid2")?.made, "her video is sent as it is");
  // the prompt: what the run sends, the app's English tags
  assert.equal(v.prompt, hwBarPrompt(o));
  assert.ok(!/[图视频音]/.test(v.prompt) && /@Image1/.test(v.prompt) && /@Video1/.test(v.prompt));
  assert.ok(v.prompt.includes("{scene}") && v.later.length === 1 && v.later[0].token === "{scene}", "the scene written in during the run");
  assert.deepEqual(promptParts("a {scene} b", v.later), [{ text: "a ", later: false }, { text: "{scene}", later: true }, { text: " b", later: false }]);
  assert.deepEqual(v.settings.map((r) => `${r.label}=${r.value}`), ["Resolution=480p", "Duration=8 s (the clip)", "Seed=Random", "Generate audio=On"]);
  assert.equal(v.control?.label, HW_CONTROLS.find((c) => c.key === "depthFace")!.label);
  assert.ok(v.control?.preview && "src" in v.control.preview && v.control.preview.src.endsWith(".mp4"));
  // None: the reel itself is the video, nothing made
  const none = hwSentView({ reel: S("r/reel.mp4"), videos: [], refs: six, extras: [], box: hwBoxPrompt({ ...o, videos: [], extras: [], s: { ...o.s, control: "none" } }), control: "none", seconds: 12, sent: {} });
  assert.ok(!none.refs.find((r) => r.tag === "vid1")?.made && /first 12 s/.test(none.refs.find((r) => r.tag === "vid1")?.label ?? ""));
  assert.equal(none.later.length, 0);
  // a plain call read the same way (StudioPlay: the inputs the price is read from)
  const p = sentOfInputs({ model: "Wan 3.0", inputs: { prompt: "@Image1 walks", images: [S("a.png"), S("b.png")], video: S("v.mp4"), seed: -1, duration: 5, enable: false, empty: "" }, tags: new Map([[S("a.png"), "img1"], [S("b.png"), "img2"], [S("v.mp4"), "vid1"]]), fields: [{ name: "duration", label: "Duration" }] });
  assert.equal(p.prompt, "@Image1 walks");
  assert.deepEqual(p.refs.map((r) => `${r.tag}:${r.kind}`), ["img1:image", "img2:image", "vid1:video"]);
  assert.deepEqual(p.settings.map((r) => `${r.label}=${r.value}`), ["Seed=Random", "Duration=5", "Enable=Off"]);
  assert.equal(settingValueOf("seed", 42), "42");
  // the popup sits beside Generate in the one foot (plain models and engines alike)
  const foot = readFileSync("src/components/studio/play/composer/PromptFoot.tsx", "utf8");
  assert.match(foot, /<SentPop view=\{sent\} price=\{gen\.price\}/);
  const play = readFileSync("src/components/studio/play/StudioPlay.tsx", "utf8");
  assert.match(play, /sent=\{plainSent\}/);
  assert.match(readFileSync("src/components/studio/play/happywan/HappyWanBar.tsx", "utf8"), /sent=\{c\.sentView\}/);
});
await ok("E7 ET2: the Scene description tick — on by default for the grey drivers; off = no {scene}, no Gemini; hidden for Skeleton / None", () => {
  for (const control of ["depth", "depthFace", "clay"] as const) {
    assert.ok(hwSceneOn({ control }) && !hwSceneOn({ control, noScene: true }), control);
    const o = { refs: six, extras: [], s: { outfitLabel: "red dress", control }, description: "" };
    assert.ok(hwBarPrompt(o).includes("{scene}"), `${control}: on = the token`);
    assert.ok(!hwBarPrompt({ ...o, s: { ...o.s, noScene: true } }).includes("{scene}"), `${control}: off = the plain SETTING`);
    const base = { reel: S("r/reel.mp4"), characterId: "c1", refs: six, description: "", gender: "female", sent: {} };
    assert.equal(hwRunInputs({ ...base, s: { ...HW_DEFAULTS, control } }).scene, true);
    assert.equal(hwRunInputs({ ...base, s: { ...HW_DEFAULTS, control, noScene: true } }).scene, undefined, "off: Gemini never runs");
    const v = hwSentView({ reel: S("r/reel.mp4"), videos: [], refs: six, extras: [], box: hwBoxPrompt(o), control, noScene: true, seconds: 8, sent: {} });
    assert.equal(v.later.length, 0, "the popup marks nothing as written during the run");
  }
  for (const control of ["skeleton", "none"] as const) assert.ok(!hwSceneOn({ control }), control);
  // kept with the bar: the default writes no key
  assert.equal(readHwSettings(hwSettingsValue({ ...HW_DEFAULTS, noScene: true })).noScene, true);
  assert.ok(!("noScene" in hwSettingsValue(HW_DEFAULTS)));
  // the foot: Control on top, the tick beside it only for the grey drivers
  const bar = readFileSync("src/components/studio/play/happywan/HappyWanBar.tsx", "utf8");
  assert.match(bar, /top=\{\s*<div className="cp-top"/);
  assert.match(bar, /hwHasScene\(c\.settings\.control\) \? \(\s*<span className="cp-scene">/);
  assert.ok(!/<section className="bp-sec hv"/.test(bar), "no Control section under the references");
  const foot = readFileSync("src/components/studio/play/composer/PromptFoot.tsx", "utf8");
  assert.ok(foot.indexOf("{top}") > 0 && foot.indexOf("{top}") < foot.indexOf("<TemplatePicker"), "top sits above the Template row (a plain model's)");
});
console.log(`happywan:golden ${n}/${n}`);
