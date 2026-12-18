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
//   OF1 (2026-12-14, docs/changes/2026-12-14-motion-picture-jobs-of1.md): the Outfits group, Gemini's read (R), the SOUND
//      line, and the owner's pick of the final Isa try (D = her pictures + skeleton): her body always from her body pictures
//      (the opening and MOVEMENT), her figure in HER LOOK and part by part in BODY, OUTFIT short; Skeleton without "Testing"
// OF3 (12-14): a Props group (read with the frame: what each replaces → the PROPS line) and the Notes box (NOTES)
// `npm run happywan:golden`.
import { strict as assert } from "node:assert";
import { readFileSync, statSync } from "node:fs";
import {
  HW_VIDEO_TOTAL_S, HW_VIDEOS_MAX, hwVideoRoleOf, hwVideosOf,
  HW_CLAY_MODEL, HW_CLAY_USD_PER_S, clayUsdOf, hwPriceLines, HW_SCENE_USD, HW_SORT_USD, hwClayPrompt, hwHasScene, HW_CLIP_MAX_S, HW_CONTROL_DEFAULT, HW_CONTROLS, HW_EXTRAS_MAX, HW_MODEL, HW_NO_HER, HW_PROMPT_MAX, HW_REEL_MAX_S, HW_REF_KEYS, HW_SAM, HW_SCENE_ASK, HW_SCENE_TOKEN, hwFillScene, HW_SCENE_MODEL, HW_SCENE_SYSTEM, HW_SLUG, HW_STEP, clipSecondsOf, controlUsdOf, depthUsdOf, hwControlOf, hwDefinition, hwDepthKey, hwImagesOf, hwIsDepth, hwMenuPrice, hwPrompt, hwUsdOf, readHwAsk, samUsdOf,
  HW_NOTES_MAX, HW_PROPS_MAX, hwNotesOf,
  HW_BODY_PARTS, HW_BODY_WORDS, HW_OUTFITS_MAX, HW_SORT_FORMAT, HW_SORT_MAX_PICS, HW_SORT_MODEL, HW_SORT_SYSTEM, HW_SOUND_LINE, hwBodyWordsOf, hwHourglassOf, hwNeedsSort, hwSortAsk, hwSortList, hwSortPics, hwSortedOf,
  HW_ADD_MAX, hwAddTo, hwReadAsk, HW_OUTFIT_LINE_MAX,
  HW_MODELS, HW_PRIME_MODEL, hwInRateOf, hwModelName, hwModelOf, hwModelTip, hwWatchUsdPerS,
  type HwAsk, type HwOutfit, type HwRefs,
} from "@/lib/happywan/model";
import { happywan, hwPromptOf } from "@/lib/recipes/happywan";
import { wirePrompt, wirePromptText } from "@/lib/models/promptWire";
import { RECIPES, recipeForNewRun } from "@/lib/recipes";
import { systemWorkflow } from "@/lib/workflows/system";
import { providersOfRun } from "@/lib/providers";
import { estimateRun } from "@/lib/workflows/estimate";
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
  hwGreyOf, hwIsOutfitPic, hwOutfitPicksOf, hwOutfitsOf, hwSetOutfit, hwIsPropPic, hwPropsOf, hwSetProp,
  hwControlPreview, hwForHer, hwHerVideos, hwOwnOf, hwSetVids, hwVideoTagOf, hwVidsOf, hwBoxPrompt, hwSentPrompt, hwSentView, hwSceneOn, hwTagRefs,
  HW_DEFAULTS, HW_ENGINE, HW_WORDS, hwBarPrompt, hwBlocked, hwDescriptionOf, hwExtrasOf, hwHerDefaults, hwHerOf, hwRunInputs, hwSetExtra, hwSetHer, hwSettingsValue, hwTagOf, isHwEngine, readHwSettings,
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
/** her five places (OF1: the outfit is no longer one of them — the Outfits group's) */
/** every tested prompt: round 3's and the depth tests' (approved), OF1's (theirs with the lines OF1 rewrote) */
const FIXTURES = ["round3-3-elena-prompt.txt", "round3-4-elena-prompt.txt", "round3-5-isa-prompt.txt", "round3-6-isa-prompt.txt", "depth-3-elena-prompt.txt", "depth-face-3-elena-prompt.txt", "of1-3-elena-prompt.txt", "of1-depth-3-elena-prompt.txt", "of1-depth-face-3-elena-prompt.txt"];
const six: HwRefs = { face: S("e/face.png"), angle: S("e/34.png"), expressions: S("e/14.png"), bust: S("e/bust.png"), body: S("e/body.png") };
const OUTFIT = S("w/outfit.jpeg");
/** OF1: one outfit (the Outfits group's, its Library words) */
const fit = (words = ""): HwOutfit[] => [{ url: OUTFIT, words }];
/** her grey swap pictures in both places (the press says so) */
const GREY = { bust: true, body: true };
/** the words round 3 (and OF1) put after "in @Image6 in every frame: " (its Library description up to " · ") */
const outfitOf = (prompt: string) => /in @Image6 in every frame: (.*?)(?:, fitted to HER body|\. )/.exec(prompt)![1];
/** OF1: the lines OF1 rewrote — the opening (her body always from her body pictures), SOUND (new), BODY, OUTFIT, MOVEMENT
 *  (always with her body: the owner's pick of the Isa try D, 12-14 05:22Z); every other line is the approved test's */
const OF1_LINES = /^(Create a new video\.|SOUND:|BODY \(most important\):|OUTFIT:|MOVEMENT:)/;
const kept = (p: string) => p.split("\n").filter((l) => !OF1_LINES.test(l));

// ── P · the prompt ──
await ok("P1 OF1: her five places + one Library outfit, before Gemini's read: the OF1 prompt byte for byte; every line but the opening / SOUND / BODY / OUTFIT / MOVEMENT = round 3's, the depth test's, the depth + face test's", () => {
  const cases = [["round3-3-elena-prompt.txt", "of1-3-elena-prompt.txt", "skeleton"], ["depth-3-elena-prompt.txt", "of1-depth-3-elena-prompt.txt", "depth"], ["depth-face-3-elena-prompt.txt", "of1-depth-face-3-elena-prompt.txt", "depthFace"]] as const;
  for (const [test, of1, control] of cases) {
    const was = fixture(test);
    const scene = /^SETTING \(the place, its colours and its light; @Video1 carries none of them\): (.*) The sound of @Video1\.$/m.exec(was)?.[1] ?? "";
    // the Library label as the Studio has it (description · vibe): only the clothes go in
    const got = hwPrompt({ control, refs: six, outfits: fit(outfitOf(was)), grey: GREY, description: "", scene });
    assert.equal(got, fixture(of1), of1);
    assert.deepEqual(kept(got), kept(was), `${test}: the lines OF1 left alone`);
    const lines = got.split("\n");
    assert.equal(lines[1], HW_SOUND_LINE, "round 4's SOUND line right after the opening");
    assert.match(lines[3], /Her breasts are exactly the size and shape in @Image4\. @Video1 gives only where her body is and how it moves, never its shape or size: wherever @Video1 shows a smaller chest, a wider waist or narrower hips, hers are still the bust, waist and hips from @Image4 and @Image5\./, "not read yet: round 4's bust push, her whole body from her body pictures");
    // the Isa try D (the owner's pick 12-14 05:22Z): her body above the driver's outline, her movement with her own body
    assert.match(lines[0], control === "skeleton" ? /say nothing about her body: her body always comes from @Image4 and @Image5\. / : / The outline of the body in @Video1 is NOT her body: her body always comes from @Image4 and @Image5, and where the two differ, @Image4 and @Image5 win\./);
    assert.match(lines[5], /^MOVEMENT: follow the movement of .*the same positions, .*, always with HER body from @Image4 and @Image5\. The same shots and cuts as @Video1: a cut only where @Video1 cuts, at the same moment, and never anywhere else\. The video ends when @Video1 ends\.$/);
    assert.match(lines[4], / Her clothes come only from @Image6: the clothes in @Image1, @Image2, @Image3, @Image4 and @Image5 are never worn and never appear\./, "the owner: outfits only come from the outfit reference");
  }
  // round 3's second reel: the same lines left alone
  const r4 = fixture("round3-4-elena-prompt.txt");
  assert.deepEqual(kept(hwPrompt({ control: "skeleton", refs: six, outfits: fit(`${outfitOf(r4)} · casual going-out`.split(" · ")[0]), grey: GREY, description: "" })), kept(r4));
  // a press from before OF1 (no grey said): both places count as her grey pictures
  assert.equal(hwPrompt({ control: "depth", refs: six, outfits: fit("x"), description: "" }), hwPrompt({ control: "depth", refs: six, outfits: fit("x"), grey: GREY, description: "" }));
});
await ok("P2 her description = one HER LOOK line between FACE and BODY; every other line as without it", () => {
  const want = fixture("of1-3-elena-prompt.txt");
  const got = hwPrompt({ control: "skeleton", refs: six, outfits: fit(outfitOf(want)), grey: GREY, description: "  Long, straight auburn copper-brown hair;\n very large full natural bust, narrow waist  " });
  const lines = got.split("\n");
  assert.equal(lines[3], "HER LOOK: Long, straight auburn copper-brown hair; very large full natural bust, narrow waist.");
  assert.ok(lines[2].startsWith("FACE:") && lines[4].startsWith("BODY (most important):"));
  assert.equal(lines.filter((_, i) => i !== 3).join("\n"), want);
  assert.equal(hwPrompt({ control: "skeleton", refs: six, description: "x".repeat(4000) }).split("\n")[3].length, "HER LOOK: ".length + 1500 + 1);
});
await ok("P3 without the optional pictures the @Image numbers follow what is sent (face @Image1, bust @Image2, body @Image3, outfit @Image4)", () => {
  const refs: HwRefs = { ...six, angle: null, expressions: null };
  assert.deepEqual(hwImagesOf(refs, [], fit()).map((i) => `${i.token}:${i.key}`), ["@Image1:face", "@Image2:bust", "@Image3:body", "@Image4:outfit"]);
  const p = hwPrompt({ control: "skeleton", refs, outfits: fit(), grey: GREY });
  assert.ok(p.startsWith("Create a new video. Use @Image1 for her face and identity, @Image2 and @Image3 for her body shape, and @Image4 for her outfit."));
  assert.match(p, /the white circle in @Image3 only hides a face/);
  assert.match(p, /OUTFIT: she wears exactly the outfit in @Image4 in every frame\. The outfit fits tight to her bust, so the full size and shape of her breasts from @Image2 is clearly visible/);
  assert.ok(!/@Image5|@Image6/.test(p));
  assert.equal(hwPromptOf({ control: "skeleton", refs, outfits: fit(), description: "" }).images.join(), [six.face, six.bust, six.body, OUTFIT].join());
});
await ok("P4 OF1: several outfits worn together, after her pictures; their words; her grey words only for her grey pictures", () => {
  const two = [...fit("pink cami top"), { url: S("w/skirt.jpg"), words: "" }];
  assert.deepEqual(hwImagesOf(six, [S("x1.png")], two).map((i) => `${i.token}:${i.key}`).slice(-3), ["@Image6:extra", "@Image7:outfit", "@Image8:outfit"]);
  const o = hwPrompt({ control: "depth", refs: six, extras: [S("x1.png")], outfits: two, grey: GREY }).split("\n")[4];
  assert.match(o, /^OUTFIT: she wears exactly the clothes in @Image7 and @Image8 together, as one outfit, in every frame: pink cami top\. The outfit fits tight/);
  assert.match(o, / Her clothes come only from @Image7 and @Image8: the clothes in @Image1, @Image2, @Image3, @Image4, @Image5 and @Image6 are never worn and never appear\./);
  // her bust / body places not her grey swap pictures: no grey or white-circle words
  const plain = hwPrompt({ control: "depth", refs: six, outfits: fit(), grey: { bust: false, body: false } });
  assert.ok(!/grey clothes|white circle/.test(plain));
  assert.match(hwPrompt({ control: "depth", refs: six, outfits: fit(), grey: { bust: true, body: false } }), /The grey clothes in @Image4 are never worn and never appear\. /);
  assert.equal(hwPromptOf({ refs: six, outfits: [...two, { url: 3 }, { url: S("w/skirt.jpg"), words: "again" }], control: "depth" }).images.slice(-2).join(), [OUTFIT, S("w/skirt.jpg")].join(), "malformed or repeated outfits left out");
});
await ok("P5 none: HappyWan watches the reel itself — no skeleton, no depth words; HER LOOK / BODY / OUTFIT / SETTING as the skeleton's", () => {
  const sk = hwPrompt({ refs: six, outfits: fit("x"), grey: GREY, control: "skeleton", description: "Dark hair." }).split("\n");
  const got = hwPrompt({ refs: six, outfits: fit("x"), grey: GREY, control: "none", description: "Dark hair." }).split("\n");
  assert.ok(!/skeleton|depth|dark area|white face lines/i.test(got.join("\n")));
  assert.match(got[0], /Use @Video1 only for the movement and the camera; do not reference the person in the video\. The woman in @Video1 is someone else: only her movement is used; her body always comes from @Image4 and @Image5\.$/);
  assert.match(got[2], /follow the woman in @Video1 at the same moments/);
  assert.match(got[6], /^MOVEMENT: follow the movement of the woman in @Video1 frame by frame.*, always with HER body from @Image4 and @Image5\. /);
  assert.deepEqual([got[1], got[3], got[4], got[5], got[7]], [sk[1], sk[3], sk[4], sk[5], sk[7]]);
});

/** the depth + face test's scene description for Elena's 8 s reel (its SETTING line between the fixed words) */
const sceneOf = (prompt: string) => /^SETTING \(the place, its colours and its light; @Video1 carries none of them\): (.*) The sound of @Video1\.$/m.exec(prompt)![1];
await ok("P6 the depth map + face with the scene: the OF1 depth + face prompt byte for byte; no scene = the plain SETTING", () => {
  const want = fixture("of1-depth-face-3-elena-prompt.txt");
  const words = outfitOf(want);
  const base = { refs: six, outfits: fit(words), grey: GREY, description: "" };
  assert.equal(hwPrompt({ ...base, control: "depthFace", scene: sceneOf(want) }), want);
  const plain = hwPrompt({ ...base, control: "depthFace" }).split("\n");
  assert.equal(plain[6], "SETTING: the place, light and sound of @Video1 around her.");
  assert.deepEqual(plain.filter((_, i) => i !== 6), want.split("\n").filter((_, i) => i !== 6));
  const depth = fixture("of1-depth-3-elena-prompt.txt").split("\n");
  const withScene = hwPrompt({ ...base, control: "depth", scene: sceneOf(want) }).split("\n");
  assert.equal(withScene[6], want.split("\n")[6]);
  assert.deepEqual(withScene.filter((_, i) => i !== 6), depth.filter((_, i) => i !== 6));
  // the recipe's prompt step: a scene with None is never read; OF7 (the owner 12-14 07:34Z "setting text should also be
  // in the skeleton"): the Skeleton's SETTING says the scene, the room being its own driver's
  assert.equal(hwPromptOf({ ...base, control: "none", scene: "a red room" }).prompt, hwPrompt({ ...base, control: "none" }), "none");
  const skel = hwPromptOf({ ...base, control: "skeleton", scene: "a red room" }).prompt.split("\n");
  assert.equal(skel.find((l) => l.startsWith("SETTING")), "SETTING (the place around her, as @Video1 shows it): a red room. The sound of @Video1.");
  assert.deepEqual(skel.filter((l) => !l.startsWith("SETTING")), hwPrompt({ ...base, control: "skeleton" }).split("\n").filter((l) => !l.startsWith("SETTING")), "only SETTING changes");
  assert.equal(hwPromptOf({ ...base, control: "depthFace", scene: sceneOf(want) }).prompt, want);
  assert.ok(!/\n/.test(hwPrompt({ refs: six, control: "depth", scene: "a\nb ".repeat(2000) }).split("\n")[6]));
  assert.ok(hwIsDepth("depth") && hwIsDepth("depthFace") && !hwIsDepth("skeleton") && !hwIsDepth("none"));
});
await ok("P7 HFD2: the prompt follows the pictures sent — extras after her places (OF1: before the outfits), with her face pictures until Gemini reads them; no grey pictures, no outfit, no face; the bar's own prompt with {scene}", () => {
  const ex = hwPrompt({ control: "skeleton", refs: six, extras: [S("x1.png"), S("x2.png")], outfits: fit("red dress"), grey: GREY }).split("\n");
  assert.ok(ex[0].startsWith("Create a new video. Use @Image1, @Image2, @Image3, @Image6 and @Image7 for her face and identity, @Image4 and @Image5 for her body shape, and @Image8 for her outfit."));
  assert.match(ex[2], /same person as in @Image1, @Image2, @Image3, @Image6 and @Image7 in every frame/);
  assert.deepEqual(hwImagesOf(six, [S("x1.png")], fit()).map((i) => `${i.token}:${i.key}`).slice(-2), ["@Image6:extra", "@Image7:outfit"]);
  // no grey bust / body: her body from her pictures
  const noGrey = hwPrompt({ control: "skeleton", refs: { ...six, bust: null, body: null }, outfits: fit("red dress"), grey: GREY }).split("\n");
  assert.ok(noGrey[0].startsWith("Create a new video. Use @Image1, @Image2 and @Image3 for her face and identity, and @Image4 for her outfit."));
  assert.match(noGrey[3], /^BODY \(most important\): her body is exactly her body in @Image1, @Image2 and @Image3, in every frame, NOT the body of the woman in @Video1:/);
  assert.match(noGrey[4], /^OUTFIT: she wears exactly the outfit in @Image4 in every frame: red dress\. Her clothes come only from @Image4:/);
  assert.match(noGrey[0], /say nothing about her body\. The dark area/, "no body pictures: no body-first words");
  assert.ok(!/always with HER body/.test(noGrey[5]));
  // the grey bust alone: no white circle; the grey body alone: the circle in it
  assert.ok(!/white circle/.test(hwPrompt({ control: "skeleton", refs: { ...six, body: null }, grey: GREY })));
  assert.match(hwPrompt({ control: "skeleton", refs: { ...six, bust: null }, grey: GREY }), /The grey clothes in @Image4 are never worn and never appear; the white circle in @Image4 only hides a face\./);
  // no outfit: one outfit, never her pictures' clothes, the reel's clothes gone
  const noOutfit = hwPrompt({ control: "skeleton", refs: six, grey: GREY }).split("\n");
  assert.ok(noOutfit[0].startsWith("Create a new video. Use @Image1, @Image2 and @Image3 for her face and identity, and @Image4 and @Image5 for her body shape."));
  assert.equal(noOutfit[4], "OUTFIT: she wears one outfit in every frame, fitted to HER body, complete from every angle. The clothes in @Image1, @Image2, @Image3, @Image4 and @Image5 are never worn and never appear. Nothing of the clothes of the woman in @Video1 remains. She has no tattoos.");
  // no face places: her extras are her face; nothing but the bust: the bust is
  assert.match(hwPrompt({ control: "skeleton", refs: { ...six, face: null, angle: null, expressions: null }, extras: [S("x.png")], outfits: fit() }), /^Create a new video\. Use @Image3 for her face and identity, @Image1 and @Image2 for her body shape, and @Image4 for her outfit\./);
  assert.match(hwPrompt({ control: "skeleton", refs: { face: null, angle: null, expressions: null, bust: S("b.png"), body: null } }), /^Create a new video\. Use @Image1 for her face and identity, and @Image1 for her body shape\./);
  // the bar's prompt: {scene} as is (never a sentence), filled in at the run
  const want = fixture("of1-depth-face-3-elena-prompt.txt");
  const bar = hwPrompt({ refs: six, outfits: fit(outfitOf(want)), grey: GREY, control: "depthFace", scene: HW_SCENE_TOKEN });
  assert.equal(bar.split("\n")[6], `SETTING (the place, its colours and its light; @Video1 carries none of them): ${HW_SCENE_TOKEN} The sound of @Video1.`);
  assert.equal(hwFillScene(bar, sceneOf(want)), want, "the bar's prompt + the scene = the test's");
  assert.equal(hwFillScene(`a ${HW_SCENE_TOKEN} b ${HW_SCENE_TOKEN}`, "  a red room\n "), "a a red room. b a red room.");
  assert.equal(hwFillScene(`a ${HW_SCENE_TOKEN} b`, ""), "a The place and light of @Video1 around her. b");
  assert.equal(hwPromptOf({ refs: six, prompt: `  Mine. ${HW_SCENE_TOKEN}  `, control: "depth", scene: "Night street." }).prompt, "Mine. Night street.");
  assert.equal(hwPromptOf({ refs: six, prompt: `Mine. ${HW_SCENE_TOKEN}`, control: "none", scene: "Night street." }).prompt, "Mine. The place and light of @Video1 around her.", "no scene with None");
  assert.equal(hwPromptOf({ refs: six, prompt: `Mine. ${HW_SCENE_TOKEN}`, control: "skeleton", scene: "Night street." }).prompt, "Mine. Night street.", "OF7: the Skeleton's scene");
  assert.deepEqual(hwPromptOf({ refs: six, extras: [S("x.png"), 3, ""], outfits: fit() }).images, [six.face, six.angle, six.expressions, six.bust, six.body, S("x.png"), OUTFIT]);
});

// ── R · OF1: Gemini reads her pictures ──
const READ = { bust: S("e/bust.png"), body: S("e/body.png") };
await ok("R1 her body graded 1 to 5 → fixed words (never Gemini's own); hourglass from bust, waist and hips; nothing seen = no words", () => {
  // the Isa try D's HER LOOK: "She has a very curvy hourglass figure: large, full, round natural breasts, …"
  assert.equal(hwBodyWordsOf({ bust: 5, waist: 2, hips: 4, thighs: 4, butt: 0 }), "She has a very curvy hourglass figure: very large, full, heavy natural breasts, a narrow waist, wide, curvy hips and full thighs.");
  assert.equal(hwBodyWordsOf({ bust: 5, waist: 1, hips: 5, thighs: 0, butt: 4 }), "She has a very curvy hourglass figure: very large, full, heavy natural breasts, a very narrow waist, very wide, round hips and a big, round butt.");
  assert.equal(hwHourglassOf({ bust: 5, waist: 1, hips: 5, thighs: 0, butt: 4 }), "very strong");
  assert.equal(hwHourglassOf({ bust: 4, waist: 2, hips: 4, thighs: 0, butt: 0 }), "strong");
  assert.equal(hwHourglassOf({ bust: 4, waist: 3, hips: 4, thighs: 0, butt: 0 }), "");
  assert.equal(hwBodyWordsOf({ bust: 4, waist: 3, hips: 4, thighs: 3, butt: 0 }), "She has large, full, round breasts, a medium waist, wide, curvy hips and medium thighs.", "a medium waist: no hourglass");
  assert.equal(hwBodyWordsOf({ bust: 0, waist: 0, hips: 0, thighs: 0, butt: 0 }), "");
  for (const k of HW_BODY_PARTS) assert.equal(HW_BODY_WORDS[k].length, 5, k);
});
await ok("R2 what the reader sees: her bust and body, the pictures added (as many as fit), every outfit, one reel frame — 10 at most; what it is told", () => {
  const p = hwSortPics(six, [S("x1.png")], fit(), S("f.png"));
  assert.deepEqual(p, { body: [READ.bust, READ.body], her: [S("x1.png")], outfits: [OUTFIT], props: [], frame: [S("f.png")] });
  assert.deepEqual(hwSortList(p), [READ.bust, READ.body, S("x1.png"), OUTFIT, S("f.png")]);
  assert.equal(hwSortAsk(p), "Pictures 1 and 2 show her body. Picture 3 is another picture of her. Picture 4 is an outfit. There are no prop pictures: \"props\" is an empty list. Picture 5 is the reel frame: context only, the woman in it is not her. Answer with the JSON.");
  // 2 + 5 + 3 + 1 = 11: her body, the frame and the outfits first; the last added picture is left out (it stays a face picture)
  const many = hwSortPics(six, [1, 2, 3, 4, 5].map((i) => S(`x${i}.png`)), [1, 2, 3].map((i) => ({ url: S(`o${i}.png`), words: "" })), S("f.png"));
  assert.equal(hwSortList(many).length, HW_SORT_MAX_PICS);
  assert.deepEqual([many.her.length, many.outfits.length, many.frame.length], [4, 3, 1]);
  assert.equal(HW_EXTRAS_MAX + HW_OUTFITS_MAX + 2, HW_SORT_MAX_PICS, "her places' two + every added picture + every outfit fit without the frame");
  assert.equal(hwSortAsk(hwSortPics({ ...six, bust: null, body: null }, [], [])), "No picture shows only her body. There are no other pictures of her: \"her\" is an empty list. There are no outfit pictures: \"outfits\" is an empty list. There are no prop pictures: \"props\" is an empty list. Answer with the JSON.");
  // it runs when there is something to read; a frame alone is not
  assert.ok(hwNeedsSort(six, [], []) && hwNeedsSort({ ...six, bust: null, body: null }, [S("x.png")], []) && hwNeedsSort({ ...six, bust: null, body: null }, [], fit()));
  assert.ok(!hwNeedsSort({ ...six, bust: null, body: null }, [], []));
  // the system words: grades not words, the outfit's fit, the frame is never her
  assert.match(HW_SORT_SYSTEM, /grade her body as her pictures show it, each part from 1 to 5/);
  assert.match(HW_SORT_SYSTEM, /"wear": how she wears the outfit/);
  assert.match(HW_SORT_SYSTEM, /The woman in it is NOT her: never describe her/);
  assert.match(HW_SORT_SYSTEM, /Never mention the frame, the framing, the camera or the video in "wear"/);
  assert.equal(HW_SORT_MODEL, "google/gemini-3.8-flash");
  assert.deepEqual((HW_SORT_FORMAT.json_schema.schema as unknown as { required: string[] }).required, ["body", "her", "outfits", "wear", "props", "additions", "outfit_line"]);
});
await ok("R3 the answer read back: by picture number (else by order), anything wrong left out; the push only for a large bust; the fit sentence; the added pictures' jobs; an OTHER line", () => {
  const pics = hwSortPics(six, [S("x1.png"), S("x2.png"), S("x3.png")], fit(), S("f.png"));
  const got = hwSortedOf({
    body: { bust: 3, waist: 9, hips: "4", thighs: 3, butt: 0 },
    wear: "  The cami\nsits close  ",
    her: [{ picture: 3, shows: "body", face_visible: true, what: "her in a bikini." }, { picture: 9, shows: "other", face_visible: false, what: "a pink phone case" }, { picture: 5, shows: "nope", what: "x" }],
    outfits: [{ picture: 6, clothes: "red satin slip dress · sexy" }],
  }, pics);
  assert.deepEqual(got.grades, { bust: 3, waist: 5, hips: 0, thighs: 3, butt: 0 }, "out of range clamped, a string is no grade");
  assert.equal(got.wear, "The cami sits close.");
  assert.deepEqual(got.her, { [S("x1.png")]: { shows: "body", face: true, what: "her in a bikini" }, [S("x2.png")]: { shows: "other", face: false, what: "a pink phone case" } }, "a number out of range falls back to its place; a wrong job is left out");
  assert.deepEqual(got.outfits, { [OUTFIT]: "red satin slip dress" });
  assert.deepEqual(hwSortedOf("nope", pics), { grades: null, body: "", wear: "", her: {}, outfits: {}, props: {} });
  // the prompt with the read: a medium bust, no push; x1 her body and face; x2 an OTHER line; x3 not read = a face picture
  const p = hwPrompt({ control: "depth", refs: six, extras: [S("x1.png"), S("x2.png"), S("x3.png")], outfits: fit("red dress"), grey: GREY, sorted: got }).split("\n");
  assert.ok(p[0].startsWith("Create a new video. Use @Image1, @Image2, @Image3, @Image6 and @Image8 for her face and identity, @Image4, @Image5 and @Image6 for her body shape, @Image9 for her outfit, and @Image7 only as an extra reference."));
  // the figure sentence in HER LOOK, then BODY part by part (the Isa try D)
  assert.equal(p[3], "HER LOOK: She has full, round breasts, a wide waist and medium thighs.");
  assert.match(p[4], /NOT the body of the woman in @Video1\. Her breasts are full and round, exactly the size and shape in @Image4\. Her waist is wide and her thighs are medium, exactly as in @Image4, @Image5 and @Image6\. @Video1 gives only where her body is and how it moves, never its shape or size: hers are always the bust, waist and hips from @Image4, @Image5 and @Image6\. The clothes never make her smaller or flatter\./);
  assert.ok(!/with cleavage|smaller chest|real weight/.test(p[4]), "a medium bust: no push");
  assert.match(p[5], /: red dress\. The cami sits close\. Her clothes come only from @Image9:/);
  assert.ok(!/stays clearly visible|fits tight/.test(p[5]));
  assert.equal(p[6], "OTHER: @Image7 shows a pink phone case: it is only an extra reference and never changes her face, her body or her outfit.");
  // a large bust read: cleavage, the push, the hourglass; only the fit's first sentence, tied to her bust picture
  const bigRead = { ...got, wear: "The cami sits close. Its hem pulls over her midriff.", grades: { bust: 4, waist: 1, hips: 4, thighs: 4, butt: 0 }, body: "She has x." };
  const big = hwPrompt({ control: "depth", refs: six, outfits: fit("red dress"), grey: GREY, description: "Blonde.", sorted: bigRead }).split("\n");
  assert.equal(big[3], "HER LOOK: Blonde. She has x.");
  assert.match(big[4], / Her breasts are large, full and round, with cleavage, exactly the size and shape in @Image4\. Her waist is very narrow, her hips are wide and her thighs are full, a strong hourglass shape, exactly as in @Image4 and @Image5\. @Video1 gives only where her body is and how it moves, never its shape or size: wherever @Video1 shows a smaller chest, a wider waist or narrower hips, hers are still the bust, waist and hips from @Image4 and @Image5\./);
  assert.match(big[5], /: red dress\. The cami sits close\. The full size and shape of her breasts from @Image4 stays clearly visible in the outfit from every angle\. Her clothes/);
  assert.ok(!/midriff/.test(big[5]), "the fit's first sentence only (D kept OUTFIT short)");
  assert.match(hwPrompt({ control: "depth", refs: six, grey: GREY, sorted: { ...bigRead, grades: { bust: 2, waist: 0, hips: 3, thighs: 3, butt: 0 } } }), / Her breasts are medium and natural, exactly the size and shape in @Image4\. Her hips and thighs are medium, exactly as in @Image4 and @Image5\. /, "the same word for hips and thighs: said once");
  // a large bust read with no fit sentence: round 4's tight line with her bust's size word
  assert.match(hwPrompt({ control: "depth", refs: six, outfits: fit("red dress"), grey: GREY, sorted: { ...bigRead, wear: "", grades: { ...bigRead.grades, bust: 5 } } }), /: red dress\. The outfit fits tight to her very large bust, so the full size and shape of her breasts from @Image4 is clearly visible in it from every angle\./);
  // an outfit without Library words: the reader's
  assert.match(hwPrompt({ control: "depth", refs: six, outfits: fit(), grey: GREY, sorted: got }), /in @Image6 in every frame: red satin slip dress\. The cami sits close\./);
});

await ok("R4 OF8 the finisher: the read also sees the scene and the draft; its additions (OUTFIT, PROPS, MOVEMENT, SETTING, 2 a line) go at the end of their line's own words and change no word; a sound or body-shrinking word, an unknown tag, a line it may not add to or the prompt lacks = left out", () => {
  const props = [{ url: S("w/misc/bike.png"), words: "" }];
  const pics = hwSortPics(six, [], fit("white cami"), S("f.png"), props);
  const got = hwSortedOf({ body: { bust: 4, waist: 2, hips: 4, thighs: 3, butt: 0 }, her: [], outfits: [], wear: "", props: [], additions: [
    { line: "OUTFIT", text: "The jacket hangs open as she leans forward" },
    { line: "MOVEMENT", text: "She sits on the bike, then rides off down the road." },
    { line: "SETTING", text: "The low sun lights her skin from the left." },
    { line: "PROPS", text: "She grips the handlebars of @Image7 with both hands." },
    { line: "SETTING", text: "She says hello to the camera." },
    { line: "MOVEMENT", text: "She looks slimmer from the side." },
    { line: "SETTING", text: "x".repeat(HW_ADD_MAX + 1) },
    { line: "OUTFIT", text: "  " },
    { line: "OUTFIT", text: "Its collar flaps in the wind." },
    { line: "OUTFIT", text: "A third one." },
    { line: "BODY", text: "Her breasts are bigger." },
    "nope",
  ] }, pics);
  assert.deepEqual(got.additions, [
    { line: "OUTFIT", text: "The jacket hangs open as she leans forward." },
    { line: "MOVEMENT", text: "She sits on the bike, then rides off down the road." },
    { line: "SETTING", text: "The low sun lights her skin from the left." },
    { line: "PROPS", text: "She grips the handlebars of @Image7 with both hands." },
    { line: "OUTFIT", text: "Its collar flaps in the wind." },
  ], "sound / body-shrinking words, too long, empty, a 3rd on a line, BODY and junk left out");
  assert.ok(!("additions" in hwSortedOf({ body: {}, her: [], outfits: [], wear: "", props: [], additions: [] }, pics)), "none = no key");
  const o = { refs: six, outfits: fit("white cami"), props, control: "depthFace" as const, scene: "A street at sunset.", grey: GREY };
  const base = hwPrompt({ ...o, sorted: { ...got, additions: undefined } });
  const withAdds = hwPrompt({ ...o, sorted: got });
  const line = (t: string, k: string) => t.split("\n").find((l) => l.startsWith(k))!;
  assert.match(line(withAdds, "OUTFIT:"), / white cami\.( .+)? The jacket hangs open as she leans forward\. Its collar flaps in the wind\. Her clothes come only from @Image6:/);
  assert.ok(line(withAdds, "PROPS:").endsWith(" her face, her body or her outfit. She grips the handlebars of @Image7 with both hands."));
  assert.ok(line(withAdds, "MOVEMENT:").includes(" She sits on the bike, then rides off down the road. The same shots and cuts as @Video1:"));
  assert.equal(line(withAdds, "SETTING"), "SETTING (the place, its colours and its light; @Video1 carries none of them): A street at sunset. The low sun lights her skin from the left. The sound of @Video1.");
  let back = withAdds;
  for (const a of got.additions!) back = back.replace(` ${a.text}`, "");
  assert.equal(back, base, "taking the additions out gives the prompt back word for word");
  assert.equal(withAdds.split("\n").length, base.split("\n").length);
  // hwAddTo on its own: an unknown tag, a ban word, a line the prompt lacks = left out; nothing = the same prompt
  const noProps = hwPrompt({ ...o, props: [] });
  assert.equal(hwAddTo(noProps, [{ line: "PROPS", text: "She holds it." }, { line: "SETTING", text: "She leans on @Image9." }, { line: "MOVEMENT", text: "She sings along." }]), noProps);
  assert.equal(hwAddTo(noProps, undefined), noProps);
  assert.equal(hwAddTo("SETTING: the place.", [{ line: "SETTING", text: "Warm light." }]), "SETTING: the place. Warm light.", "no anchor = at the end of the line");
  // what the reader is told: its ask, the scene, then the draft with its pictures named by @Image tag
  const images = hwImagesOf(six, [], fit("white cami"), props);
  const told = hwReadAsk(pics, { images, scene: "A street at sunset.", draft: base }).split("\n\n");
  assert.deepEqual(told.slice(0, 2), [hwSortAsk(pics), "The scene of the reel: A street at sunset."]);
  assert.equal(told[2].split("\n")[0], "The prompt the generator gets (in it, picture 1 is @Image4, picture 2 is @Image5, picture 3 is @Image6, picture 4 is @Image7, picture 5 (the reel frame) is not in the prompt, @Image1 is her face, not sent to you, @Image2 is her second angle, not sent to you, @Image3 is her expressions, not sent to you):");
  assert.equal(told[2].split("\n").slice(1).join("\n"), base.split("\n\n").join("\n\n"));
  assert.ok(!/The scene of the reel/.test(hwReadAsk(pics, { images, scene: null, draft: base })));
  // the reader is told what it may and may not add
  assert.match(HW_SORT_SYSTEM, /"additions": .*at most two short sentences for each of these lines: "OUTFIT".*"PROPS".*"MOVEMENT".*"SETTING".*Never repeat, soften or contradict a line of the prompt.*never add speech, words, a voice, music or sounds/);
  assert.deepEqual((HW_SORT_FORMAT as { json_schema: { schema: { properties: { additions: { items: { properties: { line: { enum: readonly string[] } } } } } } } }).json_schema.schema.properties.additions.items.properties.line.enum, ["OUTFIT", "PROPS", "MOVEMENT", "SETTING"]);
});

await ok("R5 OF11: with a note, the read may rewrite what she wears in OUTFIT — every outfit picture named and no other picture, the line's fixed end kept, its OUTFIT additions dropped; no note (or a wrong tag) = the line as built", () => {
  const two = [{ url: S("w/o1.jpg"), words: "black t-shirt, grey sweat shorts" }, { url: S("w/o2.jpg"), words: "cream cardigan, cropped jeans" }];
  const pics = hwSortPics(six, [], two, S("f.png"));
  const read = (outfit_line: unknown) => hwSortedOf({ body: { bust: 5, waist: 2, hips: 4, thighs: 4, butt: 0 }, her: [], outfits: [], wear: "The top pulls tight.", props: [], additions: [{ line: "OUTFIT", text: "The fabric stretches." }, { line: "SETTING", text: "Soft light on her skin." }], outfit_line }, pics);
  // read back: "OUTFIT:" and a dangling comma off, a sentence; too long, a sound or body-shrinking word, not a string = none
  assert.equal(read("OUTFIT: she first wears the outfit in @Image6 and then the outfit in @Image7,").outfitLine, "she first wears the outfit in @Image6 and then the outfit in @Image7.");
  for (const bad of ["x".repeat(HW_OUTFIT_LINE_MAX + 1), "she sings in @Image6 and @Image7", "she looks slimmer in @Image6 and @Image7", 4, ""]) assert.ok(!("outfitLine" in read(bad)), String(bad).slice(0, 30));
  const sorted = read("she first wears the outfit in @Image6, the t-shirt tight across her very large bust, and then the outfit in @Image7");
  const o = { refs: six, outfits: two, grey: GREY, control: "depthFace" as const, scene: "A bedroom.", sorted };
  const note = "she first wears the outfit in img6 and then the outfit in img7";
  const p = hwPrompt({ ...o, notes: note }).split("\n");
  assert.match(p[0], /, and @Image6 and @Image7 for her outfits\. /);
  assert.equal(p.find((l) => l.startsWith("OUTFIT")), "OUTFIT: she first wears the outfit in @Image6, the t-shirt tight across her very large bust, and then the outfit in @Image7. The full size and shape of her breasts from @Image4 stays clearly visible in the outfit from every angle. Her clothes come only from @Image6 and @Image7: the clothes in @Image1, @Image2, @Image3, @Image4 and @Image5 are never worn and never appear. Nothing of the clothes of the woman in @Video1 remains. She has no tattoos.");
  assert.ok(!p.join("\n").includes("The fabric stretches."), "its OUTFIT additions were written for the old line: dropped");
  assert.ok(p.find((l) => l.startsWith("SETTING"))!.includes("Soft light on her skin."), "the other additions stay");
  // no note: the rewrite is never used — the prompt as without it, byte for byte
  const plain = hwPrompt({ ...o, sorted: { ...sorted, outfitLine: undefined } });
  assert.equal(hwPrompt(o), plain);
  assert.equal(hwPrompt({ ...o, notes: "   " }), plain);
  assert.match(plain, /exactly the clothes in @Image6 and @Image7 together, as one outfit, in every frame/);
  // a rewrite naming another picture, or leaving an outfit out: the line as built (the note still goes in)
  const asBuilt = (outfitLine: string) => hwPrompt({ ...o, notes: note, sorted: { ...sorted, outfitLine } }).split("\n").find((l) => l.startsWith("OUTFIT"))!;
  const built = hwPrompt({ ...o, notes: note, sorted: { ...sorted, outfitLine: undefined } }).split("\n").find((l) => l.startsWith("OUTFIT"))!;
  assert.match(built, /together, as one outfit/);
  assert.equal(asBuilt("She wears the outfit in @Image6, then the clothes in @Image3."), built, "her own picture's clothes are never worn");
  assert.equal(asBuilt("She first wears the outfit in @Image8 and then the outfit in @Image9."), built, "pictures that are not sent");
  assert.equal(asBuilt("She wears only the outfit in @Image6."), built, "every outfit picture is named");
  assert.ok(asBuilt("She wears @Image6 until @Video1 cuts, then @Image7.").startsWith("OUTFIT: She wears @Image6 until @Video1 cuts, then @Image7. "), "@Video1 may be named");
  // the reader is told when it may and may not
  assert.match(HW_SORT_SYSTEM, /"outfit_line": "" unless the prompt has a NOTES line that changes what its OUTFIT line says/);
  assert.match(HW_SORT_SYSTEM, /saying when only as the notes say it \(never a time or a moment of your own\)/);
});

// ── W · the run ──
const ask = () => ({ reel: S("u/reel.mp4"), ...six, outfits: fit("white cami top · casual"), grey: ["bust", "body"], description: "Her hair is long and dark.", samPrompt: "woman", resolution: "480p", params: { aspect_ratio: "9:16", generate_audio: true, prompt: "nope", duration: 45, reference_videos: ["x"], resolution: "1080p" } });
await ok("W1 the system workflow is valid, its slug maps to the recipe, and only Atlas is billed", () => {
  const wf = systemWorkflow(hwDefinition);
  assert.equal(wf.slug, HW_SLUG);
  assert.equal(recipeForNewRun({ id: null, slug: wf.slug, version: wf.version, definition: wf.definition })?.slug, HW_SLUG);
  assert.equal(RECIPES[HW_SLUG], happywan);
  assert.deepEqual(wf.definition.steps.map((s) => s.key), [HW_STEP.clip, HW_STEP.points, HW_STEP.mask, HW_STEP.driver, HW_STEP.depth, HW_STEP.fit, HW_STEP.marks, HW_STEP.clay, HW_STEP.clayFit, HW_STEP.scene, HW_STEP.frame, HW_STEP.sort, HW_STEP.prompt, HW_STEP.video]);
  // MP1: the video step calls the press's Model pick (HappyWan by default)
  assert.deepEqual(wf.definition.steps.filter((s) => s.kind === "model").map((s) => (s.with as Record<string, unknown>).model), [HW_SAM, HW_CLAY_MODEL, "$inputs.model"]);
  const mi = wf.definition.inputs.find((i) => i.key === "model")!;
  assert.deepEqual([mi.type, mi.required, mi.default, mi.options], ["select", false, HW_MODEL, [HW_MODEL, HW_PRIME_MODEL]]);
  assert.deepEqual(providersOfRun(wf.definition.steps, ask()), ["atlas"]);
  // HFD1: the scene (an llm step) only when the press asks for it — then the account's OpenRouter key is asked for too
  assert.deepEqual(providersOfRun(wf.definition.steps, { ...ask(), control: "depthFace", scene: true }), ["atlas", "openrouter"]);
  assert.deepEqual(providersOfRun(wf.definition.steps, { ...ask(), control: "depth", scene: false }), ["atlas"]);
  // OF1: Gemini's read of her pictures (an llm step) only when the press asks — the OpenRouter key then too; the frame is free
  assert.deepEqual(providersOfRun(wf.definition.steps, { ...ask(), control: "depth", sort: true }), ["atlas", "openrouter"]);
  const so = wf.definition.steps.find((s) => s.key === HW_STEP.sort)!;
  assert.deepEqual([so.kind, so.onError, so.when], ["llm", "skip", "$inputs.sort"], "a failed or refused read skips: no body words, extras with her face, the Library words");
  assert.deepEqual(so.with, { model: HW_SORT_MODEL, system: HW_SORT_SYSTEM, user: "Pictures 1 and 2 show her body. Answer with the JSON.", response_format: HW_SORT_FORMAT, temperature: 0, max_tokens: 4000 });
  const fr = wf.definition.steps.find((s) => s.key === HW_STEP.frame)!;
  assert.deepEqual([fr.kind, fr.onError, fr.when, (fr.with as { op: string }).op], ["media", "skip", "$inputs.sort", "frame"]);
  assert.ok(wf.definition.inputs.some((i) => i.key === "outfits" && i.type === "json") && wf.definition.inputs.some((i) => i.key === "sort" && i.type === "boolean"));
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
  assert.deepEqual(a.outfits, fit("white cami top"), "OF1: each outfit with its Library words (before \" · \")");
  assert.deepEqual(a.grey, GREY);
  assert.equal(a.sort, false, "the read only when the press asks");
  assert.equal((readHwAsk({ ...ask(), sort: true }, own) as { sort: boolean }).sort, true);
  assert.equal((readHwAsk({ ...ask(), sort: "yes" }, own) as { sort: boolean }).sort, false, "only true asks for it");
  assert.equal((readHwAsk({ ...ask(), grey: undefined }, own) as { grey: unknown }).grey, null, "a press from before OF1: not said");
  // a press from before OF1: one outfit and its words
  const was = readHwAsk({ ...ask(), outfits: undefined, outfit: S("w/o.jpg"), outfitWords: "red dress · sexy" }, own) as { outfits: HwOutfit[] };
  assert.deepEqual(was.outfits, [{ url: S("w/o.jpg"), words: "red dress" }]);
  // once each, never one of her pictures added, at most 3
  const dup = readHwAsk({ ...ask(), extras: [S("x.png")], outfits: [...fit("a"), { url: OUTFIT, words: "b" }, { url: S("x.png") }, " "] }, own) as { outfits: HwOutfit[] };
  assert.deepEqual(dup.outfits, fit("a"));
  assert.match((readHwAsk({ ...ask(), outfits: [1, 2, 3, 4].map((i) => ({ url: S(`o${i}.png`) })) }, own) as { error: string }).error, /At most 3 outfit pictures/);
  assert.equal(readHwAsk({ ...ask(), samPrompt: "", resolution: "" }, own).hasOwnProperty("error"), false);
  assert.equal((readHwAsk({ ...ask(), samPrompt: "" }, own) as { samPrompt: string }).samPrompt, "woman");
  assert.match((readHwAsk({ ...ask(), reel: "https://evil.example/r.mp4" }, own) as { error: string }).error, /your own files/);
  assert.match((readHwAsk({ ...ask(), outfits: [{ url: "https://evil.example/o.jpg" }] }, own) as { error: string }).error, /outfit pictures must be your own files/);
  assert.match((readHwAsk({ ...ask(), outfit: "https://evil.example/o.jpg" }, own) as { error: string }).error, /outfit pictures must be your own files/);
  // HFD2: her places are suggestions — any one picture of her is enough; nothing of her (the body's face is hidden) refused
  assert.ok(!("error" in readHwAsk({ ...ask(), bust: "", outfits: [] }, own)), "bust and outfit are optional");
  assert.ok(!("error" in readHwAsk({ ...ask(), angle: "", expressions: "" }, own)), "the second angle and expressions are optional");
  const bare = { ...ask(), face: "", angle: "", expressions: "", bust: "", body: "", outfits: [] };
  assert.equal((readHwAsk(bare, own) as { error: string }).error, HW_NO_HER);
  assert.equal((readHwAsk({ ...bare, body: S("b.png"), outfits: [{ url: S("o.png") }] }, own) as { error: string }).error, HW_NO_HER, "the grey body hides her face; an outfit is not her");
  for (const k of ["face", "angle", "expressions", "bust"]) assert.ok(!("error" in readHwAsk({ ...bare, [k]: S("x.png") }, own)), k);
  const ex = readHwAsk({ ...bare, extras: [S("x1.png"), S("x1.png"), " ", S("x2.png")] }, own) as { extras: string[] };
  assert.deepEqual(ex.extras, [S("x1.png"), S("x2.png")], "the extras once each, in order");
  assert.match((readHwAsk({ ...bare, extras: ["https://evil.example/x.png"] }, own) as { error: string }).error, /your own files/);
  assert.match((readHwAsk({ ...ask(), extras: Array.from({ length: HW_EXTRAS_MAX + 1 }, (_, i) => S(`x${i}.png`)) }, own) as { error: string }).error, new RegExp(`At most ${HW_EXTRAS_MAX} more`));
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
  assert.equal(sceneAsk({ control: "skeleton", scene: true }), true, "OF7: the Skeleton asks for it too");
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
  assert.equal(a.seq, "node:clip node:points node:mask node:driver skip:depth skip:depthFit skip:faceMarks skip:clay skip:clayFit skip:scene skip:frame skip:sort code:prompt node:video");
  assert.deepEqual(a.f("clip"), { op: "trim", video: S("u/reel.mp4"), seconds: HW_CLIP_MAX_S, fps: 30 });
  assert.deepEqual(a.f("mask"), { model: HW_SAM, video: S("u/clip.mp4"), prompt: "woman", point_prompts: pts, apply_mask: false, characterId: "c1" });
  assert.deepEqual(a.f("driver"), { op: "driver", video: S("u/clip.mp4"), mask: S("g/mask.mp4"), grow: 10 });
  const v = a.f("video");
  assert.equal(v.model, HW_MODEL);
  assert.deepEqual(v.reference_images, [six.face, six.angle, six.expressions, six.bust, six.body, OUTFIT]);
  assert.deepEqual(v.reference_videos, [S("u/driver.mp4")]);
  assert.equal(v.duration, 9, "as long as the clip");
  assert.equal(v.resolution, "480p");
  assert.equal(v.aspect_ratio, "9:16");
  assert.equal(v.generate_audio, true);
  assert.ok(!("reference_audios" in v));
  const lines = String(v.prompt).split("\n");
  assert.equal(lines[3], "HER LOOK: Her hair is long and dark.");
  assert.match(lines[5], /: white cami top\. The outfit fits tight to her bust/);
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
  assert.equal(d.seq, "node:clip skip:points skip:mask skip:driver node:depth node:depthFit skip:faceMarks skip:clay skip:clayFit skip:scene skip:frame skip:sort code:prompt node:video");
  assert.equal(d.f("clip").seconds, 15, "only SAM 3 stops at 10 s");
  assert.deepEqual(d.f("depth"), { video: S("u/clip.mp4") });
  assert.deepEqual(d.f("depthFit"), { op: "fit", video: S("u/depth-raw.mp4"), like: S("u/clip.mp4") });
  assert.deepEqual(d.f("video").reference_videos, [S("u/depth.mp4")]);
  assert.equal(d.f("video").duration, 12);
  assert.match(String(d.f("video").prompt), /@Video1 is a grayscale depth map/);
  const z = await run("none", 14);
  assert.equal(z.seq, "node:clip skip:points skip:mask skip:driver skip:depth skip:depthFit skip:faceMarks skip:clay skip:clayFit skip:scene skip:frame skip:sort code:prompt node:video");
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
  const setting = (r: { f: (k: string) => Record<string, unknown> }) => String(r.f("video").prompt).split("\n")[7];
  const a = await run({ control: "depthFace", scene: true });
  assert.equal(a.seq, "node:clip skip:points skip:mask skip:driver node:depth node:depthFit node:faceMarks skip:clay skip:clayFit node:scene skip:frame skip:sort code:prompt node:video");
  assert.equal(a.f("clip").seconds, 15);
  assert.deepEqual(a.f("faceMarks"), { op: "face", video: S("u/depth.mp4"), like: S("u/clip.mp4") }, "the marks from the clip, on the fitted depth map");
  assert.deepEqual(a.f("scene"), { model: HW_SCENE_MODEL, system: HW_SCENE_SYSTEM, user: HW_SCENE_ASK, video: S("u/clip.mp4"), maxSeconds: HW_REEL_MAX_S, max_tokens: 2000 }, "Gemini watches the clip, not the depth map");
  assert.deepEqual(a.f("video").reference_videos, [S("u/depth-face.mp4")]);
  assert.equal(a.f("video").duration, 8);
  assert.match(String(a.f("video").prompt), /thin red lines mark her lips/);
  assert.equal(setting(a), "SETTING (the place, its colours and its light; @Video1 carries none of them): She sits on a bed in a white bedroom. Soft daylight. The sound of @Video1.");
  // no scene asked: the step skipped, the plain SETTING
  const b = await run({ control: "depthFace" });
  assert.equal(b.seq, "node:clip skip:points skip:mask skip:driver node:depth node:depthFit node:faceMarks skip:clay skip:clayFit skip:scene skip:frame skip:sort code:prompt node:video");
  assert.equal(setting(b), "SETTING: the place, light and sound of @Video1 around her.");
  // the scene step skipped on a failure ({} — no key, a refusal) or an empty answer: the plain SETTING, the run goes on
  for (const ans of [{}, { text: "   " }]) assert.equal(setting(await run({ control: "depthFace", scene: true, sceneAnswer: ans })), "SETTING: the place, light and sound of @Video1 around her.");
  // the plain depth map with the scene: no marks
  const c = await run({ control: "depth", scene: true });
  assert.equal(c.seq, "node:clip skip:points skip:mask skip:driver node:depth node:depthFit skip:faceMarks skip:clay skip:clayFit node:scene skip:frame skip:sort code:prompt node:video");
  assert.deepEqual(c.f("video").reference_videos, [S("u/depth.mp4")]);
  assert.match(setting(c), /^SETTING \(the place/);
  await assert.rejects(run({ control: "depthFace", marks: {} }), /face marks were not drawn/);
  // a run started before HFD1 (its outline without the two steps; HFD7: nor the 3D previs's two): no skip asked for a step
  // it has no row for
  const old = { ...wf.definition, steps: wf.definition.steps.filter((x) => ![HW_STEP.marks, HW_STEP.scene, HW_STEP.clay, HW_STEP.clayFit, HW_STEP.frame, HW_STEP.sort].includes(x.key as never)) };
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
  assert.equal(a.seq, "node:clip skip:points skip:mask skip:driver skip:depth skip:depthFit skip:faceMarks node:clay node:clayFit node:scene skip:frame skip:sort code:prompt node:video");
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
  assert.equal((await run({})).seq, "node:clip skip:points skip:mask skip:driver skip:depth skip:depthFit skip:faceMarks node:clay node:clayFit skip:scene skip:frame skip:sort code:prompt node:video");
  await assert.rejects(run({ clay: {} }), /The 3D previs was not made\./);
  // the press: only Atlas billed (+ OpenRouter for the scene); the scene flag kept for the clay
  assert.deepEqual(providersOfRun(wf.definition.steps, { ...ask(), control: "clay", scene: false }), ["atlas"]);
  assert.deepEqual(providersOfRun(wf.definition.steps, { ...ask(), control: "clay", scene: true }), ["atlas", "openrouter"]);
  const r = readHwAsk({ ...ask(), control: "clay", scene: true }, own);
  assert.ok(!("error" in r) && r.control === "clay" && r.scene === true);
  assert.ok(hwHasScene("clay") && !hwIsDepth("clay"));
  // the price (the owner: "when that is selected it should reflect in the cost"): Wan 3.0 480p $0.04/s of the video made
  // PB1 (Atlas's quotes 12-16): and of the clip it watches, at most 15 s of it
  assert.equal(HW_CLAY_USD_PER_S, 0.04);
  assert.equal(clayUsdOf(8), 0.64);
  assert.equal(clayUsdOf(15), 1.2);
  assert.equal(controlUsdOf(8, "clay"), 0.64);
  assert.equal(hwUsdOf(8, 0.36, "clay"), 1.36, "HappyWan 8 s (+ the driver's 8 s) $0.72 + the 3D previs $0.64 (8 s made + the 8 s it watches)");
  // nothing of WaveSpeed in it (the owner 12-13: "dont ever use wavespeed except for that dubbing model"): a model step on
  // the account's Atlas key
  const st = wf.definition.steps.find((x) => x.key === HW_STEP.clay)!;
  assert.equal(st.kind, "model");
  assert.equal((st.with as Record<string, unknown>).model, HW_CLAY_MODEL);
  assert.ok(!/wavespeed/i.test(HW_CONTROLS.find((c) => c.key === "clay")!.says + st.title));
});

// ── M · the media node ──
await ok("W7 OF1: the read — one frame from the middle of the clip, then Gemini on her bust, body, added pictures, outfits and the frame; its answer in the prompt; a failed read or a run outlined before it reads without", async () => {
  const wf = systemWorkflow(hwDefinition);
  const run = async (o: { sortAnswer?: Record<string, unknown>; frame?: Record<string, unknown>; outline?: typeof wf.definition; prompt?: string }) => {
    const calls: { kind: string; key: string; fields?: Record<string, unknown> }[] = [];
    const answers: Record<string, Record<string, unknown>> = {
      clip: { url: S("u/clip.mp4"), cut: 9, seconds: 9 },
      depth: { url: S("u/d.mp4") }, depthFit: { url: S("u/fit.mp4") }, faceMarks: { url: S("u/marks.mp4") },
      frame: o.frame ?? { url: S("u/frame.png") },
      sort: o.sortAnswer ?? { json: { body: { bust: 5, waist: 2, hips: 4, thighs: 0, butt: 0 }, her: [{ picture: 3, shows: "other", face_visible: false, what: "a pink phone case" }], outfits: [], wear: "The top buttons are open, showing deep cleavage." } },
      video: { video: S("g/out.mp4") },
    };
    const inputs: Record<string, unknown> = { ...ask(), extras: [S("x1.png")], characterId: "c1", control: "depthFace", sort: true, ...(o.prompt ? { prompt: o.prompt } : {}) };
    await happywan.run({
      runId: "r", outline: o.outline ?? wf.definition, input: (k) => inputs[k],
      node: async (key, fields) => (calls.push({ kind: "node", key, fields }), answers[key] ?? {}),
      code: async (key, fn, fields) => (calls.push({ kind: "code", key }), fn(fields)),
      map: async () => ({}),
      skip: async (key) => void calls.push({ kind: "skip", key }),
    });
    return { seq: calls.map((c) => `${c.kind}:${c.key}`).join(" "), f: (k: string) => calls.find((c) => c.key === k)?.fields };
  };
  const a = await run({});
  assert.equal(a.seq, "node:clip skip:points skip:mask skip:driver node:depth node:depthFit node:faceMarks skip:clay skip:clayFit skip:scene node:frame node:sort code:prompt node:video");
  assert.deepEqual(a.f("frame"), { op: "frame", video: S("u/clip.mp4"), at: 4.5 }, "the middle of the clip");
  const sf = a.f("sort")!;
  assert.deepEqual(sf.images, [six.bust, six.body, S("x1.png"), OUTFIT, S("u/frame.png")]);
  // OF8: the read also gets the draft prompt (built before the read, without its answer) so it can add to it
  const [askPart, draftPart] = String(sf.user).split("\n\nThe prompt the generator gets ");
  assert.equal(askPart, "Pictures 1 and 2 show her body. Picture 3 is another picture of her. Picture 4 is an outfit. There are no prop pictures: \"props\" is an empty list. Picture 5 is the reel frame: context only, the woman in it is not her. Answer with the JSON.");
  assert.ok(draftPart.startsWith("(in it, picture 1 is @Image4, picture 2 is @Image5, picture 3 is @Image6, picture 4 is @Image7, picture 5 (the reel frame) is not in the prompt, @Image1 is her face, not sent to you, @Image2 is her second angle, not sent to you, @Image3 is her expressions, not sent to you):\nCreate a new video."), draftPart);
  assert.ok(!/buttons are open|The scene of the reel/.test(String(sf.user)), "the draft is built before the read; no scene on a run without one");
  assert.deepEqual([sf.model, sf.system, sf.response_format, sf.temperature], [HW_SORT_MODEL, HW_SORT_SYSTEM, HW_SORT_FORMAT, 0]);
  const p = String(a.f("video")!.prompt).split("\n");
  assert.match(p[0], /@Image7 for her outfit, and @Image6 only as an extra reference\./);
  assert.match(p[3], /^HER LOOK: .*She has a very curvy hourglass figure: very large, full, heavy natural breasts, a narrow waist and wide, curvy hips\.$/);
  assert.match(p[4], / Her breasts are very large, full and heavy, with cleavage, exactly the size and shape in @Image4\. Her waist is narrow and her hips are wide, a strong hourglass shape, exactly as in @Image4 and @Image5\./);
  assert.match(p[5], /: white cami top\. The top buttons are open, showing deep cleavage\. The full size and shape of her breasts from @Image4 stays clearly visible in the outfit from every angle\./);
  assert.equal(p[6], "OTHER: @Image6 shows a pink phone case: it is only an extra reference and never changes her face, her body or her outfit.");
  // a failed read ({}): the prompt as before the read; a failed frame: the read without it
  const b = await run({ sortAnswer: {} });
  assert.equal(String(b.f("video")!.prompt), hwPrompt({ refs: six, extras: [S("x1.png")], outfits: fit("white cami top"), grey: GREY, description: "Her hair is long and dark.", control: "depthFace" }));
  const c = await run({ frame: {} });
  assert.deepEqual(c.f("sort")!.images, [six.bust, six.body, S("x1.png"), OUTFIT]);
  // her own prompt typed into the API: nothing would read the answer — skipped
  assert.match((await run({ prompt: "Mine." })).seq, /skip:frame skip:sort code:prompt/);
  // a run outlined before the frame step: the read alone
  const old = { ...wf.definition, steps: wf.definition.steps.filter((x) => x.key !== HW_STEP.frame) };
  assert.match((await run({ outline: old })).seq, /skip:scene node:sort code:prompt/);
});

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
  asset({ url: S("e/06.png"), role: "extra", slot: 6, label: "Bust-up" }),
  asset({ url: S("e/bust.png"), role: "extra", label: SWAP_BUST_LABEL }),
  asset({ url: S("e/body.png"), role: "extra", label: SWAP_BODY_LABEL }),
]);
await ok("S1 the engine: a Video Studio engine; her pictures by default as round 3 sent them", () => {
  assert.equal(HW_ENGINE, "custom:happywan-video");
  assert.ok(isHwEngine(HW_ENGINE));
  assert.equal(studioKindOf(HW_ENGINE), "video");
  // OF6 (the owner 12-14 07:27Z: "by default append img1, img4 (the front bust up) and img 5 (the circled out knee up)"):
  // three places only — the angle and expressions places start empty, whatever she has. OF9 (08:48Z "i rather have the
  // references from the references page be used"): her face 01, her bust-up 06 and her body front 08, not the grey swap pair
  assert.deepEqual(hwHerDefaults(elena), { face: S("e/face.png"), angle: null, expressions: null, bust: S("e/06.png"), body: S("e/b8.png") }, "OF9: 01 · 06 · 08 by default");
  // NG1 (the owner 12-15: no default shows her grey bikini pair): an empty 06 = no bust, an empty 08 = her body ★ — never the grey pair
  const noSlots = her(elena.assets!.extra!.filter((a) => a.slot !== 6) as unknown as Asset[], { body: [asset({ url: S("e/b-star.png"), role: "body", is_default: true })] });
  assert.deepEqual(hwHerDefaults(noSlots), { face: S("e/face.png"), angle: null, expressions: null, bust: null, body: S("e/b-star.png") }, "NG1: never the grey pair when 06 / 08 are empty");
  // Aria: no 06, no grey pair → no bust; her 08; her three-quarter and her Expressions ★ are not picked
  const aria = her([asset({ url: S("a/13.png"), role: "extra", label: "Face three-quarter" }), asset({ url: S("a/14.png"), role: "extra", slot: 14, label: "Soft smile" })], { expressions: [asset({ url: S("a/x.png"), role: "expressions", is_default: true })] });
  assert.deepEqual(hwHerDefaults(aria), { face: S("e/face.png"), angle: null, expressions: null, bust: null, body: S("e/b8.png") });
  assert.equal(hwHerDefaults(her([], { body: [asset({ url: S("e/b-star.png"), role: "body", is_default: true })] })).body, S("e/b-star.png"), "no 08, no grey body: her body ★");
  assert.equal(hwHerDefaults(her([asset({ url: S("p/03.png"), role: "extra", slot: 3 }), asset({ url: S("p/02.png"), role: "extra", slot: 2 })])).angle, null);
  // the prompt of the three: @Image1 her face, @Image2 + @Image3 her body
  assert.match(hwPrompt({ control: "depthFace", refs: hwHerDefaults(elena), outfits: [{ url: S("w/o.jpg"), words: "pink top" }], grey: GREY }), /^Create a new video\. Use @Image1 for her face and identity, @Image2 and @Image3 for her body shape, and @Image4 for her outfit\./);
  // KU1 (the owner 12-15: "I want the default to be the knee-up instead of the full body for the third image"): her
  // knee-up 07 first, then her body front 08
  const knee = her([...(elena.assets!.extra! as unknown as Asset[]), asset({ url: S("e/07.png"), role: "extra", slot: 7, label: "Half body" })]);
  assert.deepEqual(hwHerDefaults(knee), { face: S("e/face.png"), angle: null, expressions: null, bust: S("e/06.png"), body: S("e/07.png") }, "KU1: 01 · 06 · 07 by default");
  assert.deepEqual(hwGreyOf(knee, hwHerDefaults(knee)), { bust: false, body: false }, "KU1: her knee-up is not grey");
  assert.deepEqual(hwHerDefaults(null), { face: null, angle: null, expressions: null, bust: null, body: null });
  // OF1: her grey words only for her grey swap pictures (her "Bust, clothes grey" / "Body, no face, clothes grey")
  assert.deepEqual(hwGreyOf(elena, hwHerDefaults(elena)), { bust: false, body: false }, "OF9: her 06 and 08 are not grey");
  assert.deepEqual(hwGreyOf(elena, hwHerDefaults(noSlots)), { bust: false, body: false }, "NG1: no default is grey");
  assert.deepEqual(hwGreyOf(elena, { bust: S("e/bust.png"), body: S("e/body.png") }), GREY, "her grey pair picked by hand is grey");
  assert.deepEqual(hwGreyOf(elena, { bust: S("x.png"), body: S("e/body.png") }), { bust: false, body: true });
  // OF9: her References pictures there: no grey words; BODY says their clothes only show her shape, OUTFIT never wears them
  const refsPrompt = hwPrompt({ control: "depthFace", refs: hwHerDefaults(elena), outfits: [{ url: S("w/o.jpg"), words: "pink top" }], grey: { bust: false, body: false } }).split("\n");
  assert.ok(!/grey|white circle/.test(refsPrompt.join("\n")));
  assert.ok(refsPrompt.find((l) => l.startsWith("BODY"))!.endsWith(" The clothes never make her smaller or flatter. The clothes in @Image2 and @Image3 only show her shape: they are never worn and never appear. Her breasts have real weight and move naturally with her movements."), refsPrompt.join("\n"));
  assert.match(refsPrompt.find((l) => l.startsWith("OUTFIT"))!, /Her clothes come only from @Image4: the clothes in @Image1, @Image2 and @Image3 are never worn and never appear\./);
  // the grey pair: the grey words as before, no "only show her shape"
  assert.ok(!/only show her shape/.test(hwPrompt({ control: "depthFace", refs: hwHerDefaults(noSlots), grey: GREY })));
  assert.deepEqual(hwGreyOf(aria, hwHerDefaults(aria)), { bust: false, body: false }, "her body ★ is not grey");
  assert.deepEqual(hwGreyOf(null, hwHerDefaults(elena)), { bust: false, body: false });
});
await ok("S2 the bar's settings round-trip; picks are hers only while she is picked; the outfit keeps its Library words", () => {
  assert.deepEqual(readHwSettings(undefined), HW_DEFAULTS);
  assert.equal(HW_DEFAULTS.control, "depthFace", "HFD9: the depth map + face is the default");
  // OF2 (12-14 05:55Z "add a star to depth map plus face and skeleton … put them on the top"): the two ★ first
  assert.deepEqual(HW_CONTROLS.map((c) => c.key), ["depthFace", "skeleton", "depth", "clay", "none"]);
  assert.deepEqual(HW_CONTROLS.map((c) => c.label), ["Depth map + face", "Skeleton", "Depth map", "3D previs", "None"]);
  assert.deepEqual(HW_CONTROLS.map((c) => !!c.star), [true, true, false, false, false]);
  // HFD9: Depth map + face is the default; OF1 (05:25Z "I think both are useful"): Skeleton loses "Testing" too, and both
  // say when each is the better one; OF2: the other three keep "Testing"
  assert.deepEqual(HW_CONTROLS.map((c) => c.tag ?? ""), ["", "", "Testing", "Testing", "Testing"]);
  assert.equal(HW_CONTROLS[0].key, HW_CONTROL_DEFAULT, "the default on top");
  assert.match(HW_CONTROLS[1].says, /DWPose skeleton/);
  assert.match(HW_CONTROLS[1].says, /Best when her body is very different from the reel girl's/);
  assert.match(HW_CONTROLS[0].says, /Best when her body is close to the reel girl's: the movement follows the reel more exactly\./);
  assert.equal(readHwSettings(hwSettingsValue({ ...HW_DEFAULTS, control: "clay" })).control, "clay");
  assert.equal(readHwSettings(hwSettingsValue({ ...HW_DEFAULTS, control: "depthFace" })).control, "depthFace");
  assert.equal(readHwSettings(hwSettingsValue({ ...HW_DEFAULTS, control: "depth" })).control, "depth");
  assert.ok(!("control" in hwSettingsValue(HW_DEFAULTS)), "the default is not stored");
  assert.equal(readHwSettings({ control: "nope" }).control, "depthFace");
  assert.equal(readHwSettings(hwSettingsValue({ ...HW_DEFAULTS, control: "skeleton" })).control, "skeleton", "the skeleton is stored now");
  assert.equal(hwControlOf(undefined), "depthFace");
  // OF1: the Outfits group — up to 3, once each, their Library labels kept
  let s = hwSetOutfit(HW_DEFAULTS, "c1", S("w/o.jpeg"), true, "white cami top · casual");
  s = hwSetHer(s, "c1", "angle", null);
  s = { ...s, params: { aspect_ratio: "1:1" } };
  const back = readHwSettings(hwSettingsValue(s));
  assert.deepEqual(back, s);
  assert.deepEqual(hwOutfitPicksOf(back, "c1"), [{ url: S("w/o.jpeg"), label: "white cami top · casual" }]);
  assert.deepEqual(hwOutfitsOf(hwOutfitPicksOf(back, "c1")), [{ url: S("w/o.jpeg"), words: "white cami top" }], "the prompt's words: before \" · \"");
  assert.deepEqual(hwOutfitPicksOf(back, "c2"), [], "another character: none");
  const refs = hwHerOf(back, "c1", hwHerDefaults(elena));
  assert.equal(refs.angle, null, "taken out");
  // OF6: by default only her face, grey bust and grey body: @Image1-3, the outfit @Image4
  assert.equal(hwTagOf(refs, refs.bust), "@Image2", "the @Image numbers skip what is taken out");
  assert.equal(hwTagOf(refs, S("w/o.jpeg"), [], hwOutfitsOf(hwOutfitPicksOf(back, "c1"))), "@Image4", "the outfit after her pictures");
  // a second angle picked again goes in after her face
  const picked = hwHerOf(hwSetHer(back, "c1", "angle", S("e/34.png")), "c1", hwHerDefaults(elena));
  assert.equal(hwTagOf(picked, S("e/34.png")), "@Image2");
  assert.equal(hwTagOf(picked, picked.bust), "@Image3");
  assert.deepEqual(hwHerOf(back, "c2", hwHerDefaults(elena)), hwHerDefaults(elena), "another character: hers again");
  assert.deepEqual(hwSetOutfit(s, "c1", S("w/o.jpeg"), false).outfits, [], "taken out");
  assert.deepEqual(hwSetHer(s, "c1", "bust", S("x.png")).outfits, s.outfits, "another pick keeps the outfits");
  assert.deepEqual(hwSetHer(s, "c2", "bust", S("x.png")).outfits, [], "a pick for another character starts fresh");
  let three = HW_DEFAULTS;
  for (const i of [1, 2, 1, 3, 4]) three = hwSetOutfit(three, "c1", S(`o${i}.png`), true);
  assert.deepEqual(three.outfits.map((o) => o.url), [S("o2.png"), S("o1.png"), S("o3.png")], "once each, at most 3");
  // a draft from before OF1: its one outfit (her.outfit + its label) comes back in Outfits
  const was = readHwSettings({ herFor: "c1", "her.outfit": S("w/old.jpg"), "her.face": S("f.png"), outfitLabel: "red dress · sexy" } as never);
  assert.deepEqual([was.outfits, was.her], [[{ url: S("w/old.jpg"), label: "red dress · sexy" }], { face: S("f.png") }]);
  // which pictures go to Outfits by themselves: a Library outfit only
  assert.ok(hwIsOutfitPic({ from: "Library", url: S("x.png"), lib: "outfit" }));
  assert.ok(!hwIsOutfitPic({ from: "Library", url: S("x.png"), lib: "background" }) && !hwIsOutfitPic({ from: "Library", url: S("x.png"), lib: "misc" }));
  assert.ok(hwIsOutfitPic({ from: "Library", url: S("wardrobe/u1/outfit/a.jpg") }), "no kind: its file says");
  assert.ok(!hwIsOutfitPic({ from: "Saved", url: S("wardrobe/u1/outfit/a.jpg") }) && !hwIsOutfitPic({ from: "Library", url: S("wardrobe/u1/misc/a.jpg") }));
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
  const bodyOnly = { face: null, angle: null, expressions: null, bust: null, body: S("e/body.png") };
  assert.equal(hwBlocked({ reel, reading: false, characterId: "c1", refs: bodyOnly }), HW_NO_HER);
  assert.equal(hwBlocked({ reel, reading: false, characterId: "c1", refs: bodyOnly, extras: [S("x.png")] }), null, "one more of her is enough");
  assert.match(hwBlocked({ reel, reading: false, characterId: "c1", refs, extras: [1, 2, 3, 4, 5, 6].map((i) => S(`x${i}.png`)) })!, /Her list takes 5 more pictures/, "OF1: 5 more (a draft from before kept 6)");
});
await ok("S4 the run's inputs: her pictures, the outfits with their words, her grey places, Gemini's read, her description (unless switched off for HappyWan), her SAM word", () => {
  // OF6: expressions picked by hand (the defaults leave it empty); OF9: her grey pair picked by hand (the defaults are 06 · 08)
  const refs = { ...hwHerDefaults(elena), expressions: S("e/14.png"), bust: S("e/bust.png"), body: S("e/body.png") };
  const outfits = hwOutfitsOf([{ url: S("w/o.jpeg"), label: "white cami top · casual" }]);
  const grey = hwGreyOf(elena, refs);
  const s = { ...HW_DEFAULTS, control: "skeleton" as const };
  const sent = { resolution: "480p", aspect_ratio: "9:16", generate_audio: true, prompt: "x", duration: 45 };
  // HFD9: a new bar (its defaults) sends the depth map + face with the scene description
  const fresh = hwRunInputs({ reel: S("u/r.mp4"), characterId: "c1", refs, grey, s: HW_DEFAULTS, description: "", gender: "woman", sent });
  assert.deepEqual([fresh.control, fresh.scene, "samPrompt" in fresh], ["depthFace", true, false]);
  const ins = hwRunInputs({ reel: S("u/r.mp4"), characterId: "c1", refs, outfits, grey, s, description: "Long dark hair.", gender: "woman", sent });
  assert.deepEqual(ins, {
    reel: S("u/r.mp4"), characterId: "c1", face: refs.face, expressions: refs.expressions, bust: refs.bust, body: refs.body,
    outfits: [{ url: S("w/o.jpeg"), words: "white cami top" }], grey: ["bust", "body"], sort: true,
    description: "Long dark hair.", control: "skeleton", scene: true, samPrompt: "woman", resolution: "480p", model: HW_MODEL, params: { aspect_ratio: "9:16", generate_audio: true },
  });
  const back = readHwAsk(ins, own) as HwAsk;
  assert.ok(!("error" in back), "what the bar sends, the worker reads");
  assert.deepEqual([back.outfits, back.grey, back.sort], [outfits, GREY, true]);
  // nothing for Gemini to read (no bust, body, added picture or outfit): no read asked
  assert.ok(!("sort" in hwRunInputs({ reel: S("u/r.mp4"), characterId: "c1", refs: { ...refs, bust: null, body: null }, grey, s, description: "", gender: "woman", sent })));
  const dep = hwRunInputs({ reel: S("u/r.mp4"), characterId: "c1", refs, grey, s: { ...s, control: "depth" }, description: "", gender: "woman", sent });
  assert.equal(dep.control, "depth");
  assert.ok(!("samPrompt" in dep), "SAM 3's word only with the skeleton");
  assert.equal(dep.scene, true, "HFD1: the depth maps ask for the scene");
  const df = hwRunInputs({ reel: S("u/r.mp4"), characterId: "c1", refs, grey, s: { ...s, control: "depthFace" }, description: "", gender: "woman", sent });
  assert.equal(df.control, "depthFace");
  assert.equal(df.scene, true);
  assert.ok(!("samPrompt" in df));
  assert.equal(ins.scene, true, "OF7: the skeleton asks for it too");
  assert.ok(!("error" in readHwAsk(df, own)));
  assert.ok(LOOK_USES.some((u) => u.key === "happywan"), "her page lists HappyWan under Used by");
  const desc = { description: "Long dark hair." };
  assert.equal(hwDescriptionOf(her([], {}, desc)), "Long dark hair.");
  assert.equal(hwDescriptionOf(her([], {}, { ...desc, off: ["happywan"] })), "", "switched off on her page");
  assert.equal(hwDescriptionOf(her([], {}, { ...desc, off: ["swap", "krea2"] })), "Long dark hair.", "the other engines' switches are theirs");
  assert.equal(hwDescriptionOf(her([], {}, { hair: "long, sleek and dark" })), "Her hair is long, sleek and dark.", "seeded from the old box, as her page shows it");
  assert.equal(hwDescriptionOf(null), "");
});

await ok("S5 HFD2: more of her (kept per character, once each, at most 5 since OF1), the prompt box (the engine's until typed over), what a press sends", () => {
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
  const refs = hwHerDefaults(elena);
  const outfits = fit("white cami top");
  const box = hwBarPrompt({ refs, extras: [S("x1.png")], outfits, grey: GREY, s: { control: "depth" }, description: "" });
  assert.equal(box, hwPrompt({ refs, extras: [S("x1.png")], outfits, grey: GREY, control: "depth", scene: HW_SCENE_TOKEN }), "before Gemini's read");
  assert.ok(box.includes(HW_SCENE_TOKEN));
  assert.ok(!hwBarPrompt({ refs, extras: [], outfits: [], grey: GREY, s: { control: "none" }, description: "" }).includes(HW_SCENE_TOKEN));
  assert.ok(hwBarPrompt({ refs, extras: [], outfits: [], grey: GREY, s: { control: "skeleton" }, description: "" }).includes(HW_SCENE_TOKEN), "OF7: the Skeleton's {scene}");
  // a press: the extras; ET2: never a prompt (the worker writes the engine's), the Scene description's tick alone decides
  const sent = { resolution: "480p", aspect_ratio: "9:16" };
  const run = (o: Partial<typeof HW_DEFAULTS>) => hwRunInputs({ reel: S("u/r.mp4"), characterId: "c1", refs, extras: [S("x1.png")], grey: GREY, s: { ...HW_DEFAULTS, ...o }, description: "", gender: "woman", sent });
  assert.deepEqual(run({}).extras, [S("x1.png")]);
  assert.ok(!("prompt" in run({})), "the engine's prompt: written on the worker");
  assert.equal(run({ control: "depth" }).scene, true);
  assert.ok(!("scene" in run({ control: "depth", noScene: true })), "ticked off: no scene, no OpenRouter key");
  const back = readHwAsk(run({ control: "depthFace" }), own) as { extras: string[]; prompt: string; scene: boolean };
  assert.deepEqual([back.extras, back.prompt, back.scene], [[S("x1.png")], "", true], "what the bar sends, the worker reads");
  // OF6: her three default places (@Image1-3), then the added picture, then the outfit
  assert.equal(hwTagOf(refs, S("x1.png"), [S("x1.png")]), "@Image4");
  assert.equal(hwTagOf(refs, OUTFIT, [S("x1.png")], outfits), "@Image5", "OF1: the outfits after the added pictures");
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
  assert.match(m.tip, /^A 10 s reel at 480p with the depth map \+ face ≈ \$0\.95: .* \+ the depth map \$0\.05 .* Skeleton: \+ SAM 3 \$0\.10 instead; 3D previs: \+ \$0\.80; None: HappyWan alone\.$/);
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
const none6: HwRefs = { face: null, angle: null, expressions: null, bust: null, body: null };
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
  const outfitOnly: HwRefs = none6;
  const p = hwPrompt({ refs: outfitOnly, videos: isaVids, outfits: fit("pink top"), control: "depthFace", scene: "A hotel room." });
  const lines = p.split("\n");
  assert.equal(lines[0], "Create a new video. Use @Video2 for her face and identity, @Video3 for her body shape, and @Image1 for her outfit. @Video2 and @Video3 show her turning around in a studio: use them only to see who she is and her body from every angle; their turning, turntable, studio and light never appear in the video. Use @Video1 only for the movement, the camera, the layout of the place and the sound; do not reference the person in the video. @Video1 is a grayscale depth map (near = white, far = black): it gives only positions, distances and movement, never her body shape, size or proportions, and its colours never appear in the video. The outline of the body in @Video1 is NOT her body: her body always comes from @Video3, and where the two differ, @Video3 wins. On her face in @Video1, thin red lines mark her lips (black inside the red lines = her mouth is open) and thin green lines and dots mark her eyelids, brows and pupils: they give only the movement of her mouth, eyes and brows, never the shape of her face, and the red and green marks never appear in the video.");
  assert.equal(lines[1], SOUND_LINE, "the 12-13 test's SOUND line (video-refs/2-isa-prompt-sound.txt)");
  assert.match(lines[2], /^FACE: she is the exact same person as in @Video2 in every frame.* In every frame her hair is exactly as in @Video2: the same colour, length and style\.$/);
  assert.match(p, /^BODY \(most important\): her body is exactly the body in @Video3, 1 to 1, in every frame and from every angle, NOT the body of the woman in @Video1:/m);
  assert.ok(!p.includes("grey clothes"), "no grey pictures: no grey words");
  assert.match(p, /^OUTFIT: she wears exactly the outfit in @Image1 in every frame: pink top\. The outfit fits tight to her bust, so the full size and shape of her breasts from @Video3 is clearly visible in it from every angle\. Her clothes come only from @Image1: the clothes in @Video2 and @Video3 are never worn and never appear\. Nothing of the clothes of the woman in @Video1 remains\. She has no tattoos\.$/m);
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
  const mixed = hwPrompt({ refs: six, videos: isaVids, outfits: fit(), control: "depth" });
  assert.match(mixed, /^Create a new video\. Use @Video2, @Image1, @Image2 and @Image3 for her face and identity, @Video3, @Image4 and @Image5 for her body shape, and @Image6 for her outfit\./);
  assert.match(mixed, /The grey clothes in @Image4 and @Image5 are never worn and never appear; the white circle in @Image5 only hides a face\./);
  // no videos: the picture prompt exactly as before (P1–P6 pin it to the tests)
  for (const control of ["skeleton", "depth", "depthFace", "none"] as const) assert.equal(hwPrompt({ refs: six, videos: [], control, scene: "x" }), hwPrompt({ refs: six, control, scene: "x" }));
  assert.equal(hwPrompt({ refs: six, control: "depthFace", scene: "x" }).split("\n")[1], HW_SOUND_LINE, "OF1: the picture prompt has round 4's SOUND line; the video prompt keeps the 12-13 test's");
  // the prompt step passes them through
  assert.equal(hwPromptOf({ refs: outfitOnly, videos: isaVids, control: "depthFace", scene: "A hotel room.", outfits: fit("pink top") }).prompt, p);
  assert.deepEqual(hwPromptOf({ refs: outfitOnly, outfits: fit(), videos: [{ url: 3 }, { url: V2, role: "x" }, "y"] }).prompt, hwPrompt({ refs: outfitOnly, outfits: fit() }), "malformed videos left out");
  assert.deepEqual(hwPromptOf({ refs: outfitOnly, videos: isaVids, outfits: fit() }).images, [S("w/outfit.jpeg")]);
});
await ok("V3 the press read: her videos own files only, once each, roles kept or read from the name, at most 3; a video of her is enough", () => {
  const bare = { ...ask(), face: "", angle: "", expressions: "", bust: "", body: "", outfits: [{ url: S("w/o.jpg") }] };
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
  const inputs: Record<string, unknown> = { ...ask(), face: "", angle: "", expressions: "", bust: "", body: "", outfits: [{ url: S("w/o.jpg") }], control: "depthFace", videos: isaVids, characterId: "c1" };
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
  assert.equal(hwSetOutfit(s1, "c2", S("o.png"), true).vids, null, "a pick for another character drops the videos picked for her");
  assert.deepEqual(hwSetOutfit(s1, "c1", S("o.png"), true).vids, [V3], "a pick for her keeps them");
  assert.equal(hwSetExtra(s1, "c2", S("x.png"), true).vids, null);
  assert.deepEqual(hwVidsOf(hwSetVids(s0, "c1", [S("old/face-360-x-h264.mp4")]), "c1", isaVids), [{ url: S("old/face-360-x-h264.mp4"), role: "face" }], "a url her page no longer has keeps its name's role");
  assert.equal(hwVideoTagOf(isaVids, V3), "@Video3");
  // the run's inputs carry them; the engine's prompt in the box is the video one
  const run = hwRunInputs({ reel: S("u/r.mp4"), characterId: "c1", refs: none6, outfits: [{ url: S("w/o.jpg"), words: "" }], grey: { bust: false, body: false }, videos: isaVids, s: { ...HW_DEFAULTS, control: "depthFace" }, description: "", gender: "woman", sent: {} });
  assert.deepEqual(run.videos, isaVids);
  assert.ok(!("videos" in hwRunInputs({ reel: S("u/r.mp4"), characterId: "c1", refs: six, grey: GREY, s: HW_DEFAULTS, description: "", gender: "woman", sent: {} })));
  assert.match(hwBarPrompt({ refs: none6, extras: [], outfits: [], grey: { bust: false, body: false }, videos: isaVids, s: { control: "depthFace" }, description: "" }), /^SOUND: the sound is exactly the sound of @Video1/m);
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
  const full = hwSetVids(hwSetExtra(hwSetOutfit(out, "aria", S("o.png"), true, "pink top"), "aria", S("x.png"), true), "aria", [V2]);
  assert.deepEqual(hwForHer(full, "elena"), { ...full, her: {}, herFor: "", outfits: [], extras: [], vids: null }, "her picks, extras, outfits and videos go");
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
  for (const f of FIXTURES) {
    assert.ok(!/[\u56fe\u89c6]/.test(fixture(f)) && /@Image1/.test(fixture(f)) && /@Video1/.test(fixture(f)), `${f}: the app's tags only`);
    assert.equal(wirePromptText(HW_MODEL, fixture(f)), raw(f), f);
  }
  // the OF1 prompt as the engine writes it → as HappyWan gets it
  const want = raw("of1-3-elena-prompt.txt");
  assert.equal(wirePromptText(HW_MODEL, hwPrompt({ control: "skeleton", refs: six, outfits: fit(outfitOf(fixture("of1-3-elena-prompt.txt"))), grey: GREY, description: "" })), want);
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
  for (const f of FIXTURES) {
    const box = normalizeTags(fixture(f));
    assert.ok(!/@Image\d|@Video\d/.test(box) && /@img1/.test(box) && /@vid1/.test(box), `${f}: the box's tags`);
    assert.equal(hwSentPrompt(box), fixture(f), `${f}: box → run`);
    assert.equal(wirePromptText(HW_MODEL, hwSentPrompt(box)), raw(f), `${f}: box → HappyWan`);
  }
  // the engine's own, for every control, with and without her videos
  const vids = [{ url: S("c/face-360-h264.mp4"), role: "face" as const }, { url: S("c/full-body-360-h264.mp4"), role: "body" as const }];
  for (const control of ["skeleton", "depth", "depthFace", "none"] as const)
    for (const videos of [[], vids]) {
      const o = { refs: six, extras: [S("e/x.png")], outfits: fit("red dress"), grey: GREY, videos, s: { control }, description: "Long dark hair." };
      assert.equal(hwSentPrompt(hwBoxPrompt(o)), hwBarPrompt(o), `${control} ${videos.length}`);
      assert.equal(hwBoxPrompt(o), normalizeTags(hwBoxPrompt(o)), "idempotent");
    }
});
await ok("E2 ET2 (the owner 12-13 10:18Z: \"there should not be a need to write the prompt in motion control\"): no prompt is ever sent — the worker writes the engine's; an older draft's typed prompt or template is not read", () => {
  const base = { reel: S("r/reel.mp4"), characterId: "c1", refs: six, grey: GREY, s: { ...HW_DEFAULTS }, description: "", gender: "female", sent: {} };
  assert.equal(hwRunInputs(base).prompt, undefined, "the engine's prompt: none sent, the worker writes it");
  const old = readHwSettings({ prompt: "Mine @img1 {scene}", tpl: "t1", tplName: "Elena video swap", control: "depth" });
  assert.deepEqual(old, { ...HW_DEFAULTS, control: "depth" }, "nothing unseen is sent");
  assert.equal(hwRunInputs({ ...base, s: old }).prompt, undefined);
  assert.ok(!("prompt" in hwSettingsValue(old)) && !("tpl" in hwSettingsValue(old)));
});
await ok("E3 EP1: every reference's tag as the tiles and the chips show it — the reel vid1, her videos vid2 …, her pictures img1 … in the order HappyWan gets them", () => {
  const vids = [{ url: S("c/face.mp4"), role: "face" as const }, { url: S("c/body.mp4"), role: "body" as const }];
  const refs: HwRefs = { ...six, angle: null, bust: null };
  const got = hwTagRefs({ reel: S("r/reel.mp4"), videos: vids, refs, extras: [S("e/x.png")], outfits: fit() });
  assert.deepEqual(got.map((r) => `${r.tag}=${r.url.split("/").pop()}`), ["vid1=reel.mp4", "vid2=face.mp4", "vid3=body.mp4", "img1=face.png", "img2=14.png", "img3=body.png", "img4=x.png", "img5=outfit.jpeg"]);
  // the same tags the engine's prompt names (its tokens, in the app's form)
  for (const i of hwImagesOf(refs, [S("e/x.png")], fit())) assert.equal(got.find((r) => r.url === i.url)?.tag, appTagOf(i.token));
  for (const v of hwVideosOf(vids)) assert.equal(got.find((r) => r.url === v.url)?.tag, appTagOf(v.token));
  assert.deepEqual(hwTagRefs({ reel: null, videos: [], refs: none6, extras: [] }), []);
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
  // OF3 (the owner 12-14 06:19Z: "something like in seedance creative where we can add extras to the prompt as user
  // notes"): one text box, the Notes — still no prompt box of its own
  assert.equal((bar.match(/<textarea/g) ?? []).length, 1, "one text box: the Notes, never a prompt box");
  assert.match(bar, /aria-label="Anything to add to the prompt"/);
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
  const o = { refs: six, extras: [S("e/x.png")], outfits: fit("red dress"), grey: GREY, videos: vids, s: { control: "depthFace" as const }, description: "" };
  const box = hwBoxPrompt(o);
  const v = hwSentView({ reel: S("r/reel.mp4"), videos: vids, refs: six, extras: [S("e/x.png")], outfits: fit("red dress"), box, control: "depthFace", seconds: 8, sent: { resolution: "480p", seed: -1, generate_audio: true }, preview: hwControlPreview("depthFace") });
  assert.equal(v.model, "HappyWan Reference-to-video");
  // the order HappyWan gets them: reference_images, then reference_videos (the driver first)
  assert.deepEqual(v.refs.map((r) => r.tag), [...hwImagesOf(six, [S("e/x.png")], fit()).map((i) => appTagOf(i.token)), "vid1", "vid2"]);
  // OF1: the note on what Gemini's read changes during the run
  assert.deepEqual(v.notes, [HW_WORDS.readNote]);
  assert.match(HW_WORDS.readNote, /grades her body into the BODY line, writes how she wears the outfit into the OUTFIT line/);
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
  const none = hwSentView({ reel: S("r/reel.mp4"), videos: [], refs: none6, extras: [], box: hwBoxPrompt({ ...o, refs: none6, videos: [], extras: [], outfits: [], s: { ...o.s, control: "none" } }), control: "none", seconds: 12, sent: {} });
  assert.deepEqual(none.notes, [], "nothing to read: no note");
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
await ok("E7 ET2: the Scene description tick — on by default for the grey drivers and (OF7) the Skeleton; off = no {scene}, no Gemini; hidden for None", () => {
  for (const control of ["depth", "depthFace", "clay", "skeleton"] as const) {
    assert.ok(hwSceneOn({ control }) && !hwSceneOn({ control, noScene: true }), control);
    const o = { refs: six, extras: [], outfits: fit("red dress"), grey: GREY, s: { control }, description: "" };
    assert.ok(hwBarPrompt(o).includes("{scene}"), `${control}: on = the token`);
    assert.ok(!hwBarPrompt({ ...o, s: { ...o.s, noScene: true } }).includes("{scene}"), `${control}: off = the plain SETTING`);
    const base = { reel: S("r/reel.mp4"), characterId: "c1", refs: six, grey: GREY, description: "", gender: "female", sent: {} };
    assert.equal(hwRunInputs({ ...base, s: { ...HW_DEFAULTS, control } }).scene, true);
    assert.equal(hwRunInputs({ ...base, s: { ...HW_DEFAULTS, control, noScene: true } }).scene, undefined, "off: Gemini never runs");
    const v = hwSentView({ reel: S("r/reel.mp4"), videos: [], refs: six, extras: [], box: hwBoxPrompt(o), control, noScene: true, seconds: 8, sent: {} });
    assert.equal(v.later.length, 0, "the popup marks nothing as written during the run");
  }
  assert.ok(!hwSceneOn({ control: "none" }), "none");
  // kept with the bar: the default writes no key
  assert.equal(readHwSettings(hwSettingsValue({ ...HW_DEFAULTS, noScene: true })).noScene, true);
  assert.ok(!("noScene" in hwSettingsValue(HW_DEFAULTS)));
  // the foot: Control on top, the tick beside it only for the grey drivers
  const bar = readFileSync("src/components/studio/play/happywan/HappyWanBar.tsx", "utf8");
  // (MP1: the Model row after it, the two in one fragment)
  assert.match(bar, /top=\{\s*<>\s*<div className="cp-top hw-ctl" role="group" aria-label="What drives her movement">/);
  // OF4 (the owner 12-14 06:50Z "make the control a little bigger like settings"): the picker fills the row as Settings does
  assert.match(bar, /<Menu wide label="What drives her movement"/);
  assert.match(readFileSync("src/components/studio/play/composer/composer.css", "utf8"), /\.cp-top\.hw-ctl>\.bp-mbtn\{flex:1 1 220px;width:auto;max-width:none;font-weight:500\}/);
  assert.match(bar, /hwHasScene\(c\.settings\.control\) \? \(\s*<span className="cp-scene">/);
  assert.ok(!/<section className="bp-sec hv"/.test(bar), "no Control section under the references");
  const foot = readFileSync("src/components/studio/play/composer/PromptFoot.tsx", "utf8");
  assert.ok(foot.indexOf("{top}") > 0 && foot.indexOf("{top}") < foot.indexOf("<TemplatePicker"), "top sits above the Template row (a plain model's)");
});
await ok("O3 OF3 (12-14 06:17–06:19Z): Props — after the outfits, read with the frame (what each replaces), the PROPS line; the Notes box → NOTES as written (@img tags as @Image)", () => {
  const outfits = [{ url: OUTFIT, words: "black leather jacket" }];
  const props = [{ url: S("w/misc/bike.png"), words: "" }, { url: S("w/misc/cup.png"), words: "pink tumbler" }];
  // the order HappyWan gets them: her places, the added ones, the outfits, the props
  assert.deepEqual(hwImagesOf(six, [], outfits, props).map((i) => `${i.key} ${i.token}`).slice(5), ["outfit @Image6", "prop @Image7", "prop @Image8"]);
  // the read: the props after the outfits, before the frame; what it is told
  const pics = hwSortPics(six, [], outfits, S("f.png"), props);
  assert.deepEqual(pics.props, [S("w/misc/bike.png"), S("w/misc/cup.png")]);
  assert.equal(hwSortAsk(pics), "Pictures 1 and 2 show her body. There are no other pictures of her: \"her\" is an empty list. Picture 3 is an outfit. Pictures 4 and 5 are props. Picture 6 is the reel frame: context only, the woman in it is not her. Answer with the JSON.");
  assert.match(HW_SORT_SYSTEM, /"props": one entry for each prop picture, by its number: in "what" only the object/);
  assert.match(HW_SORT_SYSTEM, /only the objects around her may be named in "replaces"/);
  assert.ok(hwNeedsSort({ ...six, bust: null, body: null }, [], [], props), "a prop alone is read");
  // the props take room before the added pictures (10 at most)
  const full = hwSortPics(six, [1, 2, 3, 4, 5].map((i) => S(`x${i}.png`)), [1, 2, 3].map((i) => ({ url: S(`o${i}.png`), words: "" })), S("f.png"), [1, 2, 3].map((i) => ({ url: S(`p${i}.png`), words: "" })));
  assert.deepEqual([full.body.length, full.her.length, full.outfits.length, full.props.length, full.frame.length], [2, 1, 3, 3, 1]);
  // the answer read back by number
  const sorted = hwSortedOf({ body: { bust: 4, waist: 2, hips: 4, thighs: 3, butt: 0 }, her: [], outfits: [], wear: "", props: [{ picture: 4, what: "a matte black sport motorcycle with red rims.", replaces: "the white scooter she sits on" }, { picture: 5, what: "a pink tumbler", replaces: "" }] }, pics);
  assert.deepEqual(sorted.props, { [S("w/misc/bike.png")]: { what: "a matte black sport motorcycle with red rims", replaces: "the white scooter she sits on" }, [S("w/misc/cup.png")]: { what: "a pink tumbler", replaces: "" } });
  // the prompt: the opening names them, PROPS swaps them in (the Library name before the read's words), NOTES as written
  const lines = hwPrompt({ refs: six, outfits, props, sorted, control: "depthFace", scene: "A street.", notes: "the bike in @img7 is red, keep image 8 in her hand" }).split("\n");
  assert.match(lines[0], /, @Image6 for her outfit, and @Image7 and @Image8 for objects in the scene\. /);
  assert.equal(lines.find((l) => l.startsWith("PROPS:")), "PROPS: @Image7 (a matte black sport motorcycle with red rims) replaces the white scooter she sits on in @Video1: the same place, size and movement, with its shape, colours and details exactly as in @Image7; @Image8 (pink tumbler) is in the scene with her, with its shape, colours and details exactly as in @Image8. Nothing of the look of the object it replaces, in @Video1 or in SETTING, remains. The props never change her face, her body or her outfit.");
  assert.equal(lines.at(-2), "NOTES (where they differ from anything above, the notes win): the bike in @Image7 is red, keep @Image8 in her hand.");
  assert.ok(lines.indexOf(lines.find((l) => l.startsWith("PROPS:"))!) < lines.findIndex((l) => l.startsWith("MOVEMENT:")), "PROPS before MOVEMENT");
  assert.ok(lines.findIndex((l) => l.startsWith("SETTING")) < lines.length - 2, "NOTES after SETTING");
  // not read (before the read, a failed one): each takes the place of the object like it
  const plain = hwPrompt({ refs: six, outfits, props: props.slice(0, 1), control: "skeleton" }).split("\n").find((l) => l.startsWith("PROPS:"));
  assert.equal(plain, "PROPS: @Image7 takes the place of the object like it in @Video1: the same place, size and movement, with its shape, colours and details exactly as in @Image7. Nothing of the look of the object it replaces, in @Video1 or in SETTING, remains. It never changes her face, her body or her outfit.");
  // none = no PROPS / NOTES line
  assert.ok(!/^(PROPS|NOTES):/m.test(hwPrompt({ refs: six, outfits, control: "depthFace", notes: "  " })));
  assert.equal(hwNotesOf("  @vid1 and @img3  "), "@Video1 and @Image3.");
  assert.equal(hwNotesOf("x".repeat(HW_NOTES_MAX + 50)).length, HW_NOTES_MAX + 1);
  // the worker: own files only, at most 3, a picture already sent is not sent twice; the Notes kept
  const a = readHwAsk({ reel: S("r.mp4"), face: six.face, outfits, props: [...props, { url: OUTFIT, words: "" }, props[0]], notes: "  keep the bike red  " }, own) as HwAsk;
  assert.deepEqual(a.props, [{ url: S("w/misc/bike.png"), words: "" }, { url: S("w/misc/cup.png"), words: "pink tumbler" }]);
  assert.equal(a.notes, "keep the bike red");
  assert.match((readHwAsk({ reel: S("r.mp4"), face: six.face, props: [1, 2, 3, 4].map((i) => ({ url: S(`p${i}.png`), words: "" })) }, own) as { error: string }).error, new RegExp(`At most ${HW_PROPS_MAX} prop pictures`));
  assert.ok("error" in readHwAsk({ reel: S("r.mp4"), face: six.face, props: [{ url: "https://elsewhere.com/p.png", words: "" }] }, own));
  assert.ok(hwDefinition.inputs.some((i) => i.key === "props") && hwDefinition.inputs.some((i) => i.key === "notes"));
  const sorter = hwDefinition.steps.find((x) => x.key === HW_STEP.prompt)!;
  assert.ok(JSON.stringify(sorter.with).includes('"props"') && JSON.stringify(sorter.with).includes('"notes"'));
  // the recipe's prompt step reads them back (a picture already sent is not sent twice)
  const r = hwPromptOf({ refs: six, outfits, props: [...props, { url: OUTFIT, words: "" }], notes: "hello", control: "depthFace" });
  assert.deepEqual(r.images.slice(5), [OUTFIT, S("w/misc/bike.png"), S("w/misc/cup.png")]);
  assert.ok(r.prompt.includes("\nNOTES (where they differ from anything above, the notes win): hello.\n"));
  // the bar: a Library Props picture goes to Props by itself; kept across a character switch; the draft keeps them
  assert.ok(hwIsPropPic({ from: "Library", url: S("wardrobe/u/misc/a.png"), lib: "misc" }) && hwIsPropPic({ from: "Library", url: S("wardrobe/u/misc/a.png") }));
  assert.ok(!hwIsPropPic({ from: "Library", url: S("wardrobe/u/outfit/a.png"), lib: "outfit" }) && !hwIsPropPic({ from: "Saved", url: S("wardrobe/u/misc/a.png") }));
  let st = hwSetProp(HW_DEFAULTS, S("p1.png"), true, "Red Ducati · garage");
  for (const i of [2, 3, 4]) st = hwSetProp(st, S(`p${i}.png`), true);
  assert.equal(st.props.length, HW_PROPS_MAX);
  assert.deepEqual(hwPropsOf(st.props)[0], { url: S("p1.png"), words: "Red Ducati" });
  st = { ...st, note: "keep the bike red" };
  assert.deepEqual(readHwSettings(hwSettingsValue(st)), st, "props and notes round-trip");
  assert.deepEqual(hwSetExtra({ ...st, herFor: "a" }, "b", S("x.png"), true).props, st.props, "a character switch keeps the props");
  // the run gets them, and a prop alone asks for the read
  const ins = hwRunInputs({ reel: S("r.mp4"), characterId: "a", refs: { ...six, bust: null, body: null }, props: hwPropsOf(st.props.slice(0, 1)), grey: { bust: false, body: false }, s: st, description: "", gender: "female", sent: {} });
  assert.deepEqual(ins.props, [{ url: S("p1.png"), words: "Red Ducati" }]);
  assert.equal(ins.notes, "keep the bike red");
  assert.equal(ins.sort, true);
  const bar = readFileSync("src/components/studio/play/happywan/HappyWanBar.tsx", "utf8");
  assert.match(bar, /\{ key: "props", title: "Props"/);
});
// ── MP · the Model pick (MP1, 2026-12-14: "make sure i can select which one i want in motion control") ──
await ok("MP1 the Model pick: HappyWan by default, HappyWan Prime when picked — the same body, its own price", async () => {
  // the two editions, the standard first (the default); anything else = the default
  assert.deepEqual(HW_MODELS.map((m) => [m.id, m.name, m.tag ?? null, m.inRate]), [[HW_MODEL, "HappyWan", null, 1], [HW_PRIME_MODEL, "HappyWan Prime", "Faster", 0.6]]);
  assert.equal(HW_PRIME_MODEL, "alibaba/happywan-prime/reference-to-video");
  assert.deepEqual([hwModelOf(undefined), hwModelOf(""), hwModelOf("openai/sora"), hwModelOf(HW_PRIME_MODEL)], [HW_MODEL, HW_MODEL, HW_MODEL, HW_PRIME_MODEL]);
  assert.deepEqual([hwModelName(null), hwModelName(HW_PRIME_MODEL), hwInRateOf(undefined), hwInRateOf(HW_PRIME_MODEL)], ["HappyWan", "HappyWan Prime", 1, 0.6]);
  // the bar: a new draft = HappyWan, kept only when another is picked; the run always says which
  assert.equal(HW_DEFAULTS.model, HW_MODEL);
  assert.equal(readHwSettings({}).model, HW_MODEL);
  assert.ok(!("model" in hwSettingsValue(HW_DEFAULTS)), "the default is not written into the draft");
  const prime = { ...HW_DEFAULTS, model: HW_PRIME_MODEL };
  assert.deepEqual(readHwSettings(hwSettingsValue(prime)), prime, "Prime round-trips");
  assert.equal(readHwSettings({ model: "x/y" }).model, HW_MODEL, "an unknown id = HappyWan");
  assert.equal(readHwSettings({ "p.model": HW_PRIME_MODEL }).params.model, undefined, "never from HappyWan's own settings rows");
  const base = { reel: S("u/r.mp4"), characterId: "c1", refs: six, grey: GREY, description: "", gender: "woman", sent: { resolution: "480p", model: HW_PRIME_MODEL } };
  assert.equal(hwRunInputs({ ...base, s: HW_DEFAULTS }).model, HW_MODEL);
  const ins = hwRunInputs({ ...base, s: prime });
  assert.equal(ins.model, HW_PRIME_MODEL);
  assert.ok(!("model" in (ins.params as Record<string, unknown>)));
  // the worker reads it (a press from before MP1 = HappyWan; an id it doesn't know = HappyWan)
  assert.equal((readHwAsk(ins, own) as HwAsk).model, HW_PRIME_MODEL);
  assert.equal((readHwAsk({ ...ins, model: undefined }, own) as HwAsk).model, HW_MODEL);
  assert.equal((readHwAsk({ ...ins, model: "bytedance/seedance-2.5/reference-to-video" }, own) as HwAsk).model, HW_MODEL);
  // the recipe calls the picked one with the very same body
  const wf = systemWorkflow(hwDefinition);
  const call = async (model: string | undefined) => {
    const got: Record<string, Record<string, unknown>> = {};
    const answers: Record<string, Record<string, unknown>> = { clip: { url: S("u/clip.mp4"), cut: 8, seconds: 8 }, video: { video: S("g/out.mp4") } };
    const inputs: Record<string, unknown> = { ...ask(), characterId: "c1", control: "none", ...(model ? { model } : {}) };
    await happywan.run({
      runId: "r", outline: wf.definition, input: (k) => inputs[k],
      node: async (key, fields) => ((got[key] = fields), answers[key] ?? {}),
      code: async (_key, fn, fields) => fn(fields), map: async () => ({}), skip: async () => {},
    });
    return got.video;
  };
  const std = await call(undefined);
  const pri = await call(HW_PRIME_MODEL);
  assert.equal(std.model, HW_MODEL);
  assert.equal(pri.model, HW_PRIME_MODEL);
  assert.deepEqual({ ...pri, model: HW_MODEL }, std, "only the model differs");
  // its prompt words on the wire are HappyWan's (its schema: 图1 / 视频1)
  assert.equal(wirePromptText(HW_PRIME_MODEL, "@Video1 moves like @Image1."), wirePromptText(HW_MODEL, "@Video1 moves like @Image1."));
  assert.equal(wirePromptText(HW_PRIME_MODEL, "@Image2"), "\u56fe2");
  assert.equal(hwSentPrompt("@vid1 and @img1", HW_PRIME_MODEL), hwSentPrompt("@vid1 and @img1"));
  // the price: Prime bills the video it watches at 60 % of its output rate (10 s at 480p: $0.646 + $0.3876)
  assert.equal(hwUsdOf(10, 0.45, "none"), 0.9, "HappyWan 480p, 10 s: the video + the reel it watches");
  assert.equal(hwUsdOf(10, 0.646, "none", 0, 0.6), 1.0336);
  assert.equal(hwUsdOf(10, 1.33, "none", 0, 0.6), 2.128, "Prime 720p, 10 s");
  assert.equal(hwUsdOf(10, 0.646, "depthFace", 5, 0.6), Math.round((0.646 + 0.3876 + 0.0646 * 5 * 0.6 + depthUsdOf(10)) * 10000) / 10000, "her videos at the input rate too, + the depth map");
  assert.equal(hwUsdOf(10, 0.45, "depthFace", 5), Math.round((0.9 + 0.225 + depthUsdOf(10)) * 10000) / 10000, "HappyWan unchanged");
  const fmt = (u: number) => `$${u.toFixed(2)}`;
  assert.equal(hwModelTip(HW_MODEL, fmt).say, "The standard edition. 10 s at 480p ≈ $0.90.");
  assert.equal(hwModelTip(HW_PRIME_MODEL, fmt).say, "Faster, the same inputs and prompt. The reel it watches is billed at 60 %. 10 s at 480p ≈ $1.03.");
  assert.equal(hwMenuPrice(fmt).full, hwUsdOf(HW_CLIP_MAX_S, 0.45, "depthFace"), "the Engine menu's chip stays HappyWan's");
  // the run's estimate prices the picked model (the definition's video step reads $inputs.model)
  const est = (model?: string) => estimateRun(wf.definition, { ...ask(), control: "none", ...(model ? { model } : {}) }, [], NODE_REGISTRY).steps.find((x) => x.key === HW_STEP.video)!;
  assert.ok(est().usd > 0 && est(HW_PRIME_MODEL).usd > est().usd, `${est().usd} < ${est(HW_PRIME_MODEL).usd}`);
  // the Inputs popup names it
  const view = (model?: string) => hwSentView({ reel: S("r.mp4"), videos: [], refs: six, extras: [], box: "x", control: "none", model, seconds: 8, sent: { resolution: "480p" } });
  assert.deepEqual([view().model, view(HW_PRIME_MODEL).model], ["HappyWan Reference-to-video", "HappyWan Prime Reference-to-video"]);
  // the foot: the Studio's dropdown on a Model row like Control's, the tag on Prime
  const bar = readFileSync("src/components/studio/play/happywan/HappyWanBar.tsx", "utf8");
  assert.match(bar, /<span className="l">Model<\/span>\s*<Menu wide label="Which HappyWan makes the video" value=\{c\.settings\.model\} options=\{MODEL_OPTIONS\}/);
  assert.match(bar, /const MODEL_OPTIONS = HW_MODELS\.map\(\(m\) => \(\{ value: m\.id, label: m\.name, note: m\.tag, tip: hwModelTip\(m\.id, money\) \}\)\);/);
});
await ok("PB1 Generate's breakdown: the Control, Gemini's reads, the video, the reel it watches, her videos — their total = the price", async () => {
  const { linesTotal } = await import("../src/lib/studio/priceLines");
  const l = hwPriceLines({ seconds: 10, outUsd: 0.45, control: "depthFace", model: HW_MODEL, resolution: "480p", scene: true, sort: true });
  assert.deepEqual(l.map((x) => x.name), ["Depth map + face", "Scene description", "Reads her pictures", "Video", "The reel it watches"]);
  assert.deepEqual(l.map((x) => x.payer), ["app", "openrouter", "openrouter", "atlas", "atlas"]);
  assert.equal(linesTotal(l), Math.round((hwUsdOf(10, 0.45, "depthFace") + HW_SCENE_USD + HW_SORT_USD) * 10000) / 10000);
  // the 3D previs: what it makes and the clip it watches
  const clay = hwPriceLines({ seconds: 10, outUsd: 0.45, control: "clay", model: HW_MODEL, resolution: "480p" });
  assert.equal(clay[0].usd, 0.8);
  assert.equal(clay[0].model, "Wan 3.0 · 480p · 10 s + the 10 s it watches");
  assert.equal(linesTotal(clay), hwUsdOf(10, 0.45, "clay"));
  // Prime: the reel it watches and her videos at 60 %; her videos' length not read yet = no total
  const pri = hwPriceLines({ seconds: 10, outUsd: 0.646, control: "none", model: HW_PRIME_MODEL, resolution: "480p", inRate: 0.6, videos: 2, videoSeconds: 12 });
  assert.equal(linesTotal(pri), hwUsdOf(10, 0.646, "none", 12, 0.6));
  assert.equal(pri[1].model, "HappyWan Prime · 10 s at 60 %");
  assert.equal(pri[2].times, 2);
  assert.equal(linesTotal(hwPriceLines({ seconds: 10, outUsd: 0.646, control: "none", model: HW_PRIME_MODEL, resolution: "480p", inRate: 0.6, videos: 1, videoSeconds: null })), null);
  assert.equal(linesTotal(hwPriceLines({ seconds: 10, outUsd: null, control: "skeleton", model: HW_MODEL, resolution: "480p" })), null, "the quote not read yet");
});
await ok("HP1 a second watched = Atlas's own quotes (video alone vs with the reel), Prime on ESR included", async () => {
  const { linesTotal } = await import("../src/lib/studio/priceLines");
  // Atlas's calculate on the team key, 12-18, a 15 s reel: Prime 720p-ESR 15 s alone $1.35, with the reel $1.932692
  // (the reel at 60 % of 480p's rate, not of 720p-ESR's — inRate × the output rate said $2.16)
  const w = hwWatchUsdPerS(1.35, 1.932692, 15)!;
  assert.ok(Math.abs(w - 0.0388461) < 1e-6);
  const esr = hwPriceLines({ seconds: 15, outUsd: 1.35, control: "none", model: HW_PRIME_MODEL, resolution: "720p-esr", inRate: 0.6, watchUsdPerS: w });
  assert.equal(linesTotal(esr), 1.9327, "Atlas's own $1.932692");
  assert.equal(esr[1].model, "HappyWan Prime · 15 s at 43 %");
  // HappyWan 720p 15 s: $1.35 alone, $2.703 with the reel → the reel at the output rate, no "at …"
  const hw = hwPriceLines({ seconds: 15, outUsd: 1.35, control: "none", model: HW_MODEL, resolution: "720p", watchUsdPerS: hwWatchUsdPerS(1.35, 2.703, 15.0333) });
  assert.equal(hw[1].model, "HappyWan · 15 s");
  assert.ok(Math.abs(linesTotal(hw)! - 2.7) < 0.001);
  // a longer reel than the clip kept: billed per second watched, the clip's seconds only; her videos at the same rate
  const long = hwPriceLines({ seconds: 15, outUsd: 0.675, control: "none", model: HW_MODEL, resolution: "480p", watchUsdPerS: hwWatchUsdPerS(0.675, 0.675 + 0.045 * 40, 40), videos: 1, videoSeconds: 8 });
  assert.equal(long[1].usd, 0.675);
  assert.equal(long[2].usd, 0.36);
  // no quote with the reel (not read yet, unreadable, the list's figure): the model's share as before
  assert.equal(hwWatchUsdPerS(1.35, null, 15), null);
  assert.equal(hwWatchUsdPerS(1.35, 1.35, 15), null, "a quote that ignored the reel");
  assert.equal(hwWatchUsdPerS(null, 2, 15), null);
  assert.equal(hwWatchUsdPerS(1.35, 2.7, null), null);
  assert.ok(Math.abs(hwWatchUsdPerS(0.675, 0.675 + 0.045 * 45, 60)! - 0.045) < 1e-9, "Atlas measures 45 s at most");
  const fall = hwPriceLines({ seconds: 10, outUsd: 0.646, control: "none", model: HW_PRIME_MODEL, resolution: "480p", inRate: 0.6, watchUsdPerS: null });
  assert.equal(linesTotal(fall), hwUsdOf(10, 0.646, "none", 0, 0.6));
});
console.log(`happywan:golden ${n}/${n}`);
