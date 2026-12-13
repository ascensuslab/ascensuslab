// Character swap · video golden (CSW4, 2026-12-01) — offline, free, pure: the Video Studio's Character swap.
//   O  the outline validates against the REAL registry, { id: null, slug, version 1 } maps to its recipe, the steps in the
//      handoff's order (keyframe → swap → cut-out ‖ gate → motion → video), every llm and paid step retries once, only
//      the swaps are left out on failure, the models are the reel's; the gate is a step of the outline
//   W  the words are the reel's, unchanged: Neon's scene and motion prompts, neonDescribe, swapPrompt, videoPrompt
//   R  the recipe on a fake runtime: straight through (trim, scene, sceneCheck, keyframe at Neon's time, clip with the
//      captions blurred, depth, describe, paragraph, swapPrompt, swaps (one), swapCheck, cutout, motion, motionCheck,
//      videoPrompt, video) with what each gets; a reuse run skips exactly what it is given (the cut-out again, the video
//      again, a new keyframe, a changed paragraph); Midjourney as the cut-out; 480p
//   B  the request (videoSwapBody): inputs, the gate (stopAfter "cutout" when ticked), the stamp; read back
//   V  a run read back as a try: stopped at the swap (five steps, the blue dot, ≈ so far), done (the Video row's line,
//      the total, Sent with it), running (the share of steps, the amber row), failed (the red row and its reason), reused
//   C  a changed step (videoNext): Swap again ≈ $0.13 (a new keyframe) · $0.074 (inside the swap) · Again $0.02 · Make the
//      video ≈ $1.06 (continued, or a new try at another quality) · Make the video again · Try it again
//   P  prices: the menu's pane, Generate ticked / unticked, 720p / 480p, no reel = no price
//   S  the page's seams: the engine files in the Video Studio, a try opens again with its reel, the routes, no Keep (12-01)
//   npm run character-swap-video:golden      exit 0 = all passed; otherwise the failures, exit 1
import { DEFAULT_CUTOUT, definition, SWAP_VIDEO_CUTOUTS, SWAP_VIDEO_GATE, SWAP_VIDEO_SIZE } from "@/lib/characterSwap/videoDefinition";
import { systemWorkflow } from "@/lib/workflows/system";
import { registry } from "@/lib/workflows/nodes";
import { RECIPES, recipeForNewRun } from "@/lib/recipes";
import { characterSwapVideo, givenScene, wanRefsOf } from "@/lib/recipes/characterSwapVideo";
import { REEL_CUTOUT, REEL_DEPTH, REEL_NEON, REEL_SWAP, REEL_VIDEO } from "@/lib/reels/definition";
import { ARIA_LOOK, NEON_MOTION, NEON_SCENE, neonDescribe, readLook, swapPrompt, videoPrompt } from "@/lib/reels/prompts";
import { SEED_LOOKS } from "@/lib/characterSwap/look";
import {
  CHARACTER_SWAP_VIDEO, VIDEO_PRICES, clock, generateUsd, makeVideoUsd, readVideoStamp, reelOf, swapPartUsd, swapVideoAccepts, toSwapUsd,
  expressionsNote, expressionsOf, videoBlocked, videoNext, videoSwapBody, videoTryOf, wanUsd,
  keyframeTrouble, pickNext, pickedAt, videoPressBodies, waitingPicksOf,
} from "@/lib/characterSwap/video";
import { sceneCheck } from "@/lib/recipes/reel";
import { usd } from "@/lib/studio/characterSwap";
import { newDraft, openedDraft, studioKindOf } from "@/lib/studio/play";
import { APP_WORDS } from "@/lib/activityWords";
import type { RunView, StepView } from "@/lib/workflows/types";
import { readFileSync } from "node:fs";
import { neonFields, samPromptFor, swapPromptFor } from "@/lib/characterSwap/templates";
import { lookOf } from "@/lib/characterSwap/look";
import { SAM_CUTOUT_MODEL, samCutoutDefinition } from "@/lib/studio/samCutout";
import { samCutout } from "@/lib/recipes/samCutout";
import { IMAGE_TOOL_SPEC } from "@/lib/studio/tools";
import { readToolStamp, toolStampOf } from "@/lib/studio/helperTools";

let pass = 0;
const fails: string[] = [];
const ok = (cond: unknown, what: string) => (cond ? pass++ : fails.push(what));

// ── O ──
const wf = systemWorkflow(definition);
const keys = wf.definition.steps.map((s) => s.key);
const ORDER = ["trim", "scene", "sceneCheck", "keyframe", "clip", "depth", "mask", "room", "describe", "paragraph", "swapPrompt", "swaps", "swapCheck", "cutout", "cleanCut", "motion", "motionCheck", "videoPrompt", "video"];
ok(JSON.stringify(keys) === JSON.stringify(ORDER), `O the steps: ${keys.join(", ")}`);
ok(wf.id === null && wf.slug === "character-swap-video" && wf.version === 2, "O { id: null, slug: character-swap-video, version 2 } (VM1: both maps, the picture swap's templates)");
ok(recipeForNewRun(wf) === RECIPES["character-swap-video"] && RECIPES["character-swap-video"] === characterSwapVideo, "O recipeForNewRun maps the outline to its recipe");
ok(characterSwapVideo.machine === "small-2x", "O the reel's machine (its ffmpeg steps)");
for (const s of wf.definition.steps) {
  const node = registry[s.kind];
  ok(!!node, `O ${s.key}: a known kind (${s.kind})`);
  if (s.kind === "llm" || node?.paid) ok(s.retry?.on === "transient" && s.retry?.times === 1, `O ${s.key}: retry once`);
  ok((s.onError === "skip") === (s.key === "swaps"), `O ${s.key}: onError ${s.onError ?? "fail"}`);
}
const modelOf = (k: string) => wf.definition.steps.find((s) => s.key === k)?.with.model;
// PR1: the frame's describe is the picture reader's (DeepSeek); the reel and the motion stay Neon's (the engine is off)
ok(modelOf("scene") === REEL_NEON && modelOf("describe") === "deepseek/deepseek-v4.1-flash-1017" && modelOf("motion") === REEL_NEON, "O Neon reads the reel and the motion, DeepSeek the frame");
ok(modelOf("mask") === "meta/sam-3/image-segmentation" && wf.definition.steps.find((s) => s.key === "room")?.with.op === "room", "O VM1 SAM 3's mask and the room-only map, as the Image Studio's");
ok(modelOf("depth") === REEL_DEPTH && modelOf("swaps") === REEL_SWAP && modelOf("cutout") === REEL_CUTOUT && modelOf("video") === REEL_VIDEO, "O Depth Anything V2, Seedream 5.5 Edit, Bria RMBG 2.0, Wan 3.0 Prime");
ok(SWAP_VIDEO_GATE === "videoPrompt" && keys.indexOf("motion") < keys.indexOf("videoPrompt") && keys.indexOf("videoPrompt") === keys.indexOf("video") - 1, "O the gate (KP3): Wan's prompt written, right before the video");
ok(SWAP_VIDEO_CUTOUTS.sam.id === "meta/sam-3/image-segmentation" && DEFAULT_CUTOUT === "sam", "O SAM 3 is the default cut-out (12-02)");
ok(SWAP_VIDEO_CUTOUTS.midjourney.id === "midjourney/v8.2/remove-background", "O Midjourney V8.2 as the other cut-out");

// ── W ──
const sceneStep = wf.definition.steps.find((s) => s.key === "scene")!;
ok(JSON.stringify((sceneStep.with.parts as { text?: string }[])[0]) === JSON.stringify({ text: NEON_SCENE }), "W Neon's scene prompt, the reel's");
const motionStep = wf.definition.steps.find((s) => s.key === "motion")!;
ok(JSON.stringify((motionStep.with.parts as { text?: string }[])[0]) === JSON.stringify({ text: NEON_MOTION }), "W Neon's motion prompt, the reel's");

// ── R: the recipe on a fake runtime ──
const PARA = Array.from({ length: 130 }, (_, i) => `word${i}`).join(" ");
const MOTION = "0.0-2.0 s: the camera holds.\nOverall: one shot, 8 s.";
const SCENE = JSON.stringify({ t: 0.5, usable: true, people: 1, face: true, why: "one woman", captions: [{ x0: 0.1, y0: 0.7, x1: 0.9, y1: 0.8 }], keep: [], changes: ["a"] });
type Call = { kind: string; key: string; fields?: Record<string, unknown>; items?: unknown };
const S = (n: string) => `https://storage.ascensuslab.com/${n}`;
/** a version-1 run's outline: no mask / room step (made before VM1) */
const V1 = { ...wf.definition, version: 1, steps: wf.definition.steps.filter((s) => s.key !== "mask" && s.key !== "room") };
async function press(inputs: Record<string, unknown>, outline: typeof wf.definition = wf.definition): Promise<{ calls: Call[]; out: Record<string, unknown> }> {
  const calls: Call[] = [];
  const out = await characterSwapVideo.run({
    runId: "r",
    outline,
    input: (k) => inputs[k],
    node: async (key, fields) => {
      calls.push({ kind: "node", key, fields });
      if (key === "trim") return { url: S("trim.mp4"), width: 1080, height: 1920, seconds: 8.04, cut: 8.04 };
      if (key === "scene") return { text: SCENE };
      if (key === "keyframe") return { url: S("kf.png") };
      if (key === "clip") return { url: S("clip.mp4") };
      if (key === "depth") return { url: S("d.png") };
      if (key === "mask") return { url: S("m.png") };
      if (key === "room") return { url: S("room.png") };
      if (key === "describe") return { text: PARA };
      if (key === "cutout") return { url: S("cut.png") };
      if (key === "cleanCut") return { url: S("clean.png") };
      if (key === "motion") return { text: MOTION };
      if (key === "video") return { video: S("v.mp4") };
      return {};
    },
    // SK2: as the worker runs a script step (runtime.ts code()): only its declared input ports go in, only its declared
    // outputs come out — a field the recipe sends that the outline's ports lack never reaches it
    code: async (key, fn, fields) => {
      const spec = outline.steps.find((x) => x.key === key) as { with?: { ports?: { inputs: { key: string }[]; outputs: { key: string }[] } } } | undefined;
      const ports = spec?.with?.ports;
      const given = ports ? (Object.fromEntries(ports.inputs.map((p) => [p.key, (fields as Record<string, unknown>)[p.key] ?? null])) as typeof fields) : fields;
      calls.push({ kind: "code", key, fields: given });
      const got = fn(given) as Record<string, unknown>;
      return (ports ? Object.fromEntries(ports.outputs.map((p) => [p.key, got[p.key] ?? null])) : got) as ReturnType<typeof fn>;
    },
    map: async (key, items, fieldsOf) => {
      const list = items as number[];
      const f = list.map((x, i) => (fieldsOf as (x: number, i: number) => Record<string, unknown>)(x, i));
      calls.push({ kind: "map", key, items: list, fields: f[0] });
      return { url: list.map(() => S("swap.png")) };
    },
    skip: async (key) => {
      calls.push({ kind: "skip", key });
    },
  });
  return { calls, out };
}
const seq = (calls: Call[]) => calls.map((c) => `${c.kind}:${c.key}`).join(" ");
const base = { reel: S("reel.mp4"), face: "F", bodyRefs: ["B1", "B2"], expressions: "E", characterId: "c", resolution: "720p", cutoutModel: "bria", look: ARIA_LOOK };
{
  // VM1: a version-2 run, Pose (the default): both maps made, Neon with Pose's template, Seedream with the depth map
  const { calls, out } = await press(base);
  ok(seq(calls) === "node:trim node:scene code:sceneCheck node:keyframe node:clip node:depth node:mask node:room node:describe code:paragraph code:swapPrompt map:swaps code:swapCheck node:cutout node:cleanCut node:motion code:motionCheck code:videoPrompt node:video", `R VM1 straight through: both maps: ${seq(calls)}`);
  const f = (k: string) => calls.find((c) => c.key === k)!.fields!;
  ok(f("mask").image === S("kf.png") && f("mask").model === "meta/sam-3/image-segmentation" && f("mask").prompt === "woman" && f("room").depth === S("d.png") && f("room").mask === S("m.png"), "R VM1 SAM 3 finds the woman in the keyframe; the room-only map from the depth map and her mask");
  ok(JSON.stringify(f("describe")) === JSON.stringify(neonFields("pose", S("kf.png"), ["B1", "B2"])), "R VM1 Neon's call is the Image Studio's Pose match call, on the keyframe");
  const m = calls.find((c) => c.key === "swaps")!;
  ok(JSON.stringify(m.fields?.reference_images) === JSON.stringify([S("d.png"), "F", "B1", "B2"]) && m.fields?.prompt === swapPromptFor("pose", lookOf(ARIA_LOOK), PARA) && m.fields?.size === SWAP_VIDEO_SIZE && m.fields?.output_format === "png", "R VM1 Pose: Seedream gets the depth map and Pose's prompt — one swap");
  ok(out.video === S("v.mp4") && calls.filter((c) => c.key === "video").length === 1, "R VM1 one video");
}
{
  const { calls } = await press({ ...base, match: "body", samPrompt: "person" });
  const f = (k: string) => calls.find((c) => c.key === k)!.fields!;
  const m = calls.find((c) => c.key === "swaps")!;
  ok(JSON.stringify(f("describe")) === JSON.stringify(neonFields("body", S("kf.png"), ["B1", "B2"])) && (f("describe").parts as { file?: string }[]).filter((x) => x.file).length === 3, "R VM1 Body: Neon sees the keyframe, her bust and her body (the Image Studio's Body match call)");
  ok(JSON.stringify(m.fields?.reference_images) === JSON.stringify([S("room.png"), "F", "B1", "B2"]) && m.fields?.prompt === swapPromptFor("body", lookOf(ARIA_LOOK), PARA) && f("mask").prompt === "person", "R VM1 Body: Seedream gets the room-only map and Body's prompt; SAM 3 looks for her word");
}
{
  const { calls } = await press({ ...base, match: "body", scene: { t: 0.5, clipSeconds: 8, box: null, why: "w", clip: S("clip.mp4") }, keyframe: S("kf.png"), depth: S("d.png"), mask: S("m.png"), room: S("room.png") });
  ok(/skip:depth skip:mask skip:room node:describe/.test(seq(calls)) && JSON.stringify(calls.find((c) => c.key === "swaps")!.fields?.reference_images) === JSON.stringify([S("room.png"), "F", "B1", "B2"]), "R VM1 Use this map: both maps reused, Neon and the swap run again");
  const { calls: again } = await press({ ...base, scene: { t: 0.5, clipSeconds: 8, box: null, why: "w", clip: S("clip.mp4") }, keyframe: S("kf.png"), mask: S("m.png"), room: S("room.png") });
  ok(/node:depth skip:mask node:room/.test(seq(again)), "R VM1 a room-only map stands only with its depth map: the depth map again makes it again (the mask reused)");
}
{
  // a version-1 run (no mask / room step): the reel's words, one depth map
  const { calls, out } = await press(base, V1);
  ok(seq(calls) === "node:trim node:scene code:sceneCheck node:keyframe node:clip node:depth node:describe code:paragraph code:swapPrompt map:swaps code:swapCheck node:cutout node:cleanCut node:motion code:motionCheck code:videoPrompt node:video", `R straight through: ${seq(calls)}`);
  const f = (k: string) => calls.find((c) => c.key === k)!.fields!;
  ok(f("keyframe").at === 0.5 && f("keyframe").video === base.reel, "R the keyframe at Neon's time, from the reel");
  ok(JSON.stringify(f("clip").box) === JSON.stringify({ x: 88, y: 1324, w: 904, h: 232 }) && f("clip").seconds === 8, "R the captions blurred, the clip's whole seconds");
  ok(f("depth").image === S("kf.png") && JSON.stringify(f("describe").parts) === JSON.stringify([{ text: neonDescribe(ARIA_LOOK) }, { file: S("kf.png"), kind: "image" }]), "R the depth map and Neon on the keyframe");
  const m = calls.find((c) => c.key === "swaps")!;
  ok(JSON.stringify(m.items) === "[1]" && JSON.stringify(m.fields?.reference_images) === JSON.stringify([S("d.png"), "F", "B1", "B2"]), "R one swap with [depth, face, bust, body]");
  ok(m.fields?.prompt === swapPrompt(ARIA_LOOK, PARA) && m.fields?.size === SWAP_VIDEO_SIZE && m.fields?.model === REEL_SWAP, "R the reel's swap prompt, size and model");
  ok(f("cutout").image === S("swap.png") && f("cutout").model === REEL_CUTOUT, "R Bria cuts the swap out");
  ok(JSON.stringify(f("motion").parts) === JSON.stringify([{ text: NEON_MOTION }, { file: S("clip.mp4"), kind: "video" }]), "R Neon's motion script from the clip");
  const v = f("video");
  ok(v.prompt === videoPrompt(ARIA_LOOK, MOTION.trim()) && v.model === REEL_VIDEO, "R the reel's video prompt with the motion script");
  ok(JSON.stringify(v.refers) === JSON.stringify([{ url: S("clean.png"), type: "image" }, { url: "F", type: "image" }, { url: "E", type: "image" }, { url: S("clip.mp4"), type: "video" }]), "R Wan gets [the cleaned cut-out, face, expressions, the clip]");
  ok(v.resolution === "720p" && v.duration === 8 && v.ratio === "9:16" && v.audio === true && v.characterId === "c", "R 720p, as long as the clip, 9:16, sound, her");
  ok(out.video === S("v.mp4") && out.cutout === S("cut.png") && out.keyframe === S("kf.png") && out.motion === MOTION.trim(), "R the outputs");
}
{
  // 12-02: Elena's look (hair, no describe of hers) — Neon is never told Aria's hair; her own hair line in the swap and video
  const { calls } = await press({ ...base, look: SEED_LOOKS.elena });
  const describe = JSON.stringify(calls.find((c) => c.key === "describe")!.fields!.parts);
  const swap = String(calls.find((c) => c.key === "swaps")!.fields?.prompt);
  const video = String(calls.find((c) => c.key === "video")!.fields!.prompt);
  ok(![describe, swap, video].some((x) => /dark black|sleek/.test(x.replace(PARA, ""))) && swap.includes("Her hair is long, straight and auburn copper-brown") && video.includes("Her hair is long, straight and auburn copper-brown"), "R Elena: none of Aria's words, her own hair");
}
{
  // 12-02: SAM 3 (the default): her mask, then the free maskcut — the cut-out Wan gets and the try shows
  const { calls, out } = await press({ ...base, cutoutModel: "sam" });
  const f = (k: string) => calls.find((c) => c.key === k)!.fields!;
  ok(f("cutout").model === "meta/sam-3/image-segmentation" && f("cutout").prompt === "woman" && f("cutout").image === S("swap.png"), "R SAM 3 finds her in the swap");
  ok(f("cleanCut").op === "maskcut" && f("cleanCut").image === S("swap.png") && f("cleanCut").mask === S("cut.png"), "R the cut-out from her mask");
  const v = calls.find((c) => c.key === "video")!.fields!;
  ok((v.refers as { url: string }[])[0].url === S("clean.png") && out.cutout === S("clean.png") && calls.filter((c) => c.key === "cleanCut").length === 1, "R Wan gets that cut-out; no second pass");
}
const scene = { t: 0.5, clipSeconds: 8, box: null, why: "w", clip: S("clip.mp4") };
{
  const { calls } = await press({ ...base, resolution: "480p", cutoutModel: "midjourney", scene, keyframe: S("kf.png"), swap: S("swap.png") });
  ok(seq(calls) === "skip:trim skip:scene skip:sceneCheck skip:keyframe skip:clip skip:depth skip:mask skip:room skip:describe skip:paragraph skip:swapPrompt skip:swaps skip:swapCheck node:cutout node:cleanCut node:motion code:motionCheck code:videoPrompt node:video", `R the cut-out again: ${seq(calls)}`);
  const f = (k: string) => calls.find((c) => c.key === k)!.fields!;
  ok(f("cutout").model === "midjourney/v8.2/remove-background" && f("cutout").image === S("swap.png"), "R Midjourney V8.2 cuts the reused swap out");
  ok(f("video").resolution === "480p" && f("video").duration === 8, "R 480p, the reused clip's length");
}
{
  const { calls } = await press({ ...base, scene, keyframe: S("kf.png"), swap: S("swap.png"), cutout: S("cut.png"), motion: "Changed motion.\nOverall: x" });
  ok(seq(calls) === "skip:trim skip:scene skip:sceneCheck skip:keyframe skip:clip skip:depth skip:mask skip:room skip:describe skip:paragraph skip:swapPrompt skip:swaps skip:swapCheck skip:cutout node:cleanCut skip:motion skip:motionCheck code:videoPrompt node:video", `R Make the video again: only Wan (${seq(calls)})`);
  ok(String(calls.find((c) => c.key === "video")!.fields!.prompt).includes("Changed motion."), "R the changed motion script in the video prompt");
}
{
  const { calls } = await press({ ...base, scene, keyframe: S("kf2.png"), keyframeAt: 3.2 });
  ok(seq(calls).startsWith("skip:trim skip:scene skip:sceneCheck skip:keyframe skip:clip node:depth node:mask node:room node:describe"), `R a new keyframe: the swap from the start on it (${seq(calls)})`);
  ok(calls.find((c) => c.key === "depth")!.fields!.image === S("kf2.png"), "R the new keyframe's depth map");
}
{
  const { calls } = await press({ ...base, scene, keyframe: S("kf.png"), depth: S("d.png"), mask: S("m.png"), room: S("room.png"), paragraph: "Changed words." });
  ok(seq(calls).startsWith("skip:trim skip:scene skip:sceneCheck skip:keyframe skip:clip skip:depth skip:mask skip:room skip:describe code:paragraph code:swapPrompt map:swaps code:swapCheck node:cutout"), `R a changed paragraph: Seedream and the cut-out (${seq(calls)})`);
  ok(String(calls.find((c) => c.key === "swaps")!.fields!.prompt).includes("Changed words."), "R the changed paragraph in the swap prompt");
}
ok(givenScene({ t: 1, clipSeconds: 30, clip: "c" })?.clipSeconds === 14 && givenScene({ t: 1 }) === null && givenScene(null) === null, "R a reel's read given back: whole or not at all, at most 14 s");

// ── B ──
const reel = { url: S("reel.mp4"), kind: "video" as const, label: "@aria · reel", from: "Trending" };
const her = { face: "F", bust: "B1", body: "B2" };
const body = videoSwapBody({ id: "1", reel, characterId: "c", her, expressions: "E", quality: "720p", cutout: "bria", stop: true, seconds: 8.04 });
ok(JSON.stringify(body.inputs) === JSON.stringify({ reel: reel.url, characterId: "c", face: "F", bodyRefs: ["B1", "B2"], expressions: "E", resolution: "720p", match: "pose", cutoutModel: "bria" }), "B the inputs (VM1: Pose unless picked)");
ok(body.stopAfter === "videoPrompt" && videoSwapBody({ ...{ id: "1", reel, characterId: "c", her, expressions: "E", quality: "720p", cutout: "bria", seconds: 8 }, stop: false }).stopAfter === undefined, "B ticked = stopAfter videoPrompt (KP3: stop before the video); unticked = straight through");
ok(body.studio.model === CHARACTER_SWAP_VIDEO && body.studio.pictures[0].kind === "video" && body.studio.settings.quality === "720p" && body.note === "Studio · Character swap · video", "B the stamp and the note");
const again = videoSwapBody({ id: "2", reel, characterId: "c", her, expressions: "E", quality: "480p", cutout: "midjourney", stop: false, seconds: 8, reuse: { scene, swap: S("swap.png") }, from: { runId: "r0", no: 3 } });
ok(JSON.stringify(again.inputs.scene) === JSON.stringify(scene) && again.inputs.swap === S("swap.png") && again.inputs.cutout === undefined, "B a new try: what it reuses");
ok(JSON.stringify(readVideoStamp(again.studio)) === JSON.stringify({ stop: false, seconds: 8, from: { runId: "r0", no: 3 }, reused: ["scene", "swap"], kept: null }), "B the stamp read back");
ok(readVideoStamp({ model: "x" }) === null, "B a plain try has no video stamp");
ok(videoBlocked(null, "c", her, "E", "Aria") === "Add the reel to reproduce" && videoBlocked(reel, null, her, "E", "Aria") === "Pick her", "B Generate off: no reel, no her");
ok(videoBlocked(reel, "c", her, null, "Aria") === "Aria has no expressions picture yet (Characters)" && videoBlocked(reel, "c", her, "E", "Aria") === null, "B her pictures (the expressions one too)");
// the owner, 12-01 14:10Z ("my models have no expression pictures yet??"): her Expressions picture, else her Faces sheet,
// else her face — Generate is no longer off for a character without one; the bar's note says what goes in its place
{
  const asset = (role: string, url: string) => ({ id: url, character_id: "c", role, url, name: null, width: null, height: null, is_default: true, sort: 0, created_at: "2026-12-01T00:00:00Z" });
  const ch = (assets: Record<string, unknown[]>, templates: Record<string, string> | null) => ({ id: "c", name: "Anna", assets, templates }) as unknown as Parameters<typeof expressionsOf>[0];
  const own = expressionsOf(ch({ expressions: [asset("expressions", S("exp.png"))] }, { faces: S("faces.png") }), S("face.png"));
  const sheet = expressionsOf(ch({}, { faces: S("faces.png") }), S("face.png"));
  const face = expressionsOf(ch({}, null), S("face.png"));
  ok(own.url === S("exp.png") && own.from === "expressions" && sheet.url === S("faces.png") && sheet.from === "faces" && face.url === S("face.png") && face.from === "face" && expressionsOf(null, null).url === null,
    `B @Image3: her Expressions picture, else her Faces sheet, else her face (${own.from} · ${sheet.from} · ${face.from})`);
  ok(expressionsNote("expressions", "Anna") === null && expressionsNote("faces", "Anna") === "Anna has no Expressions picture: her Faces sheet goes to Wan in its place." && expressionsNote("face", null) === "She has no Expressions picture: her face goes to Wan in its place.",
    "B the bar's note when it is not her own");
}
ok(swapVideoAccepts({ kind: "video" }) && !swapVideoAccepts({ kind: "image" }), "B the place takes a reel, not a picture");
ok(reelOf([{ url: "p", kind: "image", label: "", from: "" }, { url: "v", kind: "video", label: "", from: "", off: true }, { url: "w", kind: "video", label: "", from: "" }])?.url === "w", "B the reel in use");

// ── V: a run read back ──
let at = 0;
const stepV = (key: string, status: StepView["status"], outputs: Record<string, unknown> | null = null, extra: Partial<StepView> = {}): StepView => ({
  key, kind: "x", title: key, status, attempt: 1, mapIndex: null, generationId: null, generationIds: null, usd: 0, error: null, startedAt: null, finishedAt: null, outputs, inputs: null, ...extra, ...(at++ ? {} : {}),
});
const upToCut = (): StepView[] => [
  stepV("trim", "done", { url: S("trim.mp4") }), stepV("scene", "done", { text: SCENE }, { usd: 0.05 }), stepV("sceneCheck", "done", { t: 0.5, clipSeconds: 8, box: null, why: "w" }),
  stepV("keyframe", "done", { url: S("kf.png") }), stepV("clip", "skipped"), stepV("depth", "done", { url: S("d.png") }, { usd: 0.002 }),
  stepV("describe", "done", { text: PARA }, { usd: 0.05 }), stepV("paragraph", "done", { paragraph: PARA }), stepV("swapPrompt", "done", { prompt: swapPrompt(ARIA_LOOK, PARA), takes: [1] }),
  stepV("swaps", "done"), { ...stepV("swaps", "done", { url: S("swap.png") }, { usd: 0.054 }), mapIndex: 0 }, stepV("swapCheck", "done", { urls: [S("swap.png")], count: 1 }),
  stepV("cutout", "done", { url: S("cut.png") }, { usd: 0.02 }),
  stepV("cleanCut", "done", { url: S("clean.png") }),
];
// these fixtures are version-1 runs (no `match`, no mask / room step: the reel's words); VM1's version 2 is read below
const v1Inputs = Object.fromEntries(Object.entries(body.inputs).filter(([k]) => k !== "match"));
const run = (status: RunView["status"], steps: StepView[], stop = true): Pick<RunView, "status" | "steps" | "inputs" | "error" | "stopAfter" | "studio"> => ({
  status, steps, inputs: v1Inputs, error: status === "failed" ? "The run failed." : null, stopAfter: stop && status === "paused" ? "cutout" : null,
  studio: { ...body.studio, swapVideo: { ...body.studio.swapVideo, stop } } as unknown as Record<string, unknown>,
});
const stopped = videoTryOf(run("paused", [...upToCut(), stepV("motion", "pending"), stepV("motionCheck", "pending"), stepV("videoPrompt", "pending"), stepV("video", "pending")]));
ok(stopped.status === "stopped" && stopped.steps.map((x) => x.name).join(" · ") === "Keyframe · Swap · Cut-out · Motion prompt · Video", "V stopped at the swap: the five steps");
ok(stopped.steps[0].line === "At 0:00.50 · picked by Neon" && stopped.steps[1].line === "Character swap · 4 steps" && stopped.steps[2].line === "Bria RMBG 2.0 · $0.02", `V the lines: ${stopped.steps.map((x) => x.line).join(" | ")}`);
ok(stopped.steps[2].state === "check" && stopped.steps[3].state === "waiting" && stopped.steps[3].line === "Neon writes it from the reel" && stopped.steps[4].line === "Wan 3.0 Prime · 720p · 0:08", "V the cut-out to check; Motion prompt and Video waiting");
ok(usd(stopped.total) === "$0.18" && stopped.progress === 1 && stopped.cutout === S("cut.png") && stopped.video === null, `V ≈ ${usd(stopped.total)} so far, every step up to the gate done`);
{
  // VM1: a version-2 run (its `match`, both maps): the Room only row shows in Pose too; Use this map = a new try with the
  // other match, both maps reused, Neon and the swap again (one swap, one video)
  const v2Steps = upToCut().flatMap((x) => (x.key === "depth" ? [x, stepV("mask", "done", { url: S("m.png") }, { usd: 0.0055 }), stepV("room", "done", { url: S("room.png") })] : [x]));
  const v2 = videoTryOf({ ...run("paused", [...v2Steps, stepV("motion", "pending")]), inputs: body.inputs });
  ok(v2.bothMaps && v2.match === "pose" && v2.inner.steps.map((x) => x.key).join(",") === "source,depth,room,paragraph,swap" && v2.inner.steps[2].url === S("room.png") && v2.steps[1].line === "Character swap · Pose match", `VM1 a version-2 try: both maps shown, Pose used (${v2.steps[1].line})`);
  const nb = videoNext(v2, { match: "body" })!;
  ok(nb.button === "Swap again" && nb.match === "body" && nb.reuse.depth === S("d.png") && nb.reuse.mask === S("m.png") && nb.reuse.room === S("room.png") && !nb.reuse.paragraph && !nb.reuse.swap && nb.stop && usd(nb.usd) === "$0.11",
    `VM1 Use this map (Body): both maps reused, the meta prompt, the swap and the cut-out again ≈ ${usd(nb.usd)} — ${nb.line}`);
  ok(videoNext(v2, { match: "pose" })!.button === "Make the video" && videoNext(v2, {})!.match === "pose", "VM1 its own map changes nothing; a new try keeps the try's match");
  const npar = videoNext(v2, { paragraph: "Changed." })!;
  ok(npar.reuse.depth === S("d.png") && npar.reuse.room === S("room.png") && npar.reuse.mask === S("m.png"), "VM1 a changed paragraph reuses both maps");
  const nd = videoNext(v2, { depthAgain: true })!;
  ok(!nd.reuse.depth && !nd.reuse.room && nd.reuse.mask === S("m.png"), "VM1 the depth map again: the room-only map made again from it, the mask reused");
  // SA1: Swap again as it is — both maps and the paragraph reused; the swap and the cut-out run (the video once made)
  const ns = videoNext(v2, { swapAgain: true })!;
  ok(ns.button === "Swap again" && ns.reuse.depth === S("d.png") && ns.reuse.room === S("room.png") && !!ns.reuse.paragraph && !ns.reuse.swap && ns.stop && /new take/.test(ns.line), `SA1 Swap again as it is: ${ns.line} ${usd(ns.usd)}`);
  const vb = videoSwapBody({ id: "2", reel, characterId: "c", her, expressions: "E", quality: "720p", match: "body", cutout: "sam", stop: true, seconds: 8 });
  ok(vb.inputs.match === "body" && (vb.studio.settings as Record<string, unknown>).match === "body", "VM1 the press sends and stamps its match");
}
const samV = videoTryOf({ ...run("paused", upToCut()), inputs: { ...v1Inputs, cutoutModel: "sam" } });
ok(samV.cutout === S("clean.png") && samV.steps[2].state === "check" && samV.steps[2].line.startsWith("SAM 3 · "), `V a SAM 3 try shows the cut-out, not the mask: ${samV.steps[2].line}`);
{
  // 12-02: what SAM 3 cuts out is editable: her gender's word by default ("person" with no character); a changed word = Cut out again
  ok(samPromptFor("woman") === "woman" && samPromptFor("man") === "man" && samPromptFor(undefined) === "person", "S SAM 3's default: her gender's word, person with none");
  ok(samV.samPrompt === "woman", "S a try sent before the box existed reads woman (what SAM was asked)");
  const asked = videoTryOf({ ...run("paused", upToCut()), inputs: { ...v1Inputs, cutoutModel: "sam", samPrompt: "man" } });
  ok(asked.samPrompt === "man", "S the try reads what SAM was asked");
  const n = videoNext(samV, { samPrompt: "  woman with the bag " })!;
  ok(n.button === "Cut out again" && n.samPrompt === "woman with the bag" && n.reuse.swap === S("swap.png") && !n.reuse.cutout && n.stop && n.line === "SAM 3 looks for “woman with the bag”.", `S a changed word: the cut-out again on the same swap (${n.line})`);
  ok(videoNext(samV, { samPrompt: "woman" })!.button === "Make the video" && videoNext(samV, { samPrompt: "  " })!.button === "Make the video", "S the same word (or none) changes nothing");
  const bs = videoNext(stopped, { samPrompt: "girl" })!;
  ok(bs.button === "Cut out again" && bs.cutout === "sam" && bs.samPrompt === "girl", "S a word on a Bria try: SAM 3 cuts it out again with it");
  const b1 = videoSwapBody({ id: "9", reel, characterId: "c", her, expressions: "E", quality: "720p", cutout: "sam", samPrompt: " man ", stop: true, seconds: 8 });
  const b2 = videoSwapBody({ id: "9", reel, characterId: "c", her, expressions: "E", quality: "720p", cutout: "bria", samPrompt: "man", stop: true, seconds: 8 });
  ok(b1.inputs.samPrompt === "man" && b2.inputs.samPrompt === "man", "S sent with every try (VM1: SAM 3 also finds her in the keyframe for the room-only map)");
  ok(definition.inputs.some((i) => i.key === "samPrompt" && i.required === false), "S the outline takes samPrompt");
}
{
  // 12-02: SAM 3 in the Cut-out tool: its mask, then the free mask cut; the try reads the cut-out, not the mask
  const wf = systemWorkflow(samCutoutDefinition);
  ok(wf.slug === "sam-cutout" && RECIPES["sam-cutout"] === samCutout && recipeForNewRun({ id: null, slug: "sam-cutout", version: 1 }) === samCutout, "T the Cut-out tool's SAM 3 is its own system workflow and recipe");
  const got: { key: string; fields: Record<string, unknown> }[] = [];
  const inputs: Record<string, unknown> = { image: S("pic.png"), samPrompt: "man" };
  const out = await samCutout.run({
    input: (k: string) => inputs[k],
    node: async (key: string, fields: Record<string, unknown>) => (got.push({ key, fields }), { url: key === "mask" ? S("mask.png") : S("cutout.png") }),
  } as unknown as Parameters<typeof samCutout.run>[0]);
  ok(got.map((g) => g.key).join(",") === "mask,cut" && got[0].fields.model === "meta/sam-3/image-segmentation" && got[0].fields.prompt === "man" && got[0].fields.image === S("pic.png"), "T SAM 3 on the picture, with the word typed");
  ok(got[1].fields.op === "maskcut" && got[1].fields.image === S("pic.png") && got[1].fields.mask === S("mask.png") && out.url === S("cutout.png"), "T the mask cuts it out; the run gives the cut-out");
  ok(IMAGE_TOOL_SPEC.cutout.models[0].id === SAM_CUTOUT_MODEL && IMAGE_TOOL_SPEC.cutout.models[0].name === "SAM 3" && IMAGE_TOOL_SPEC.cutout.models.length === 3, "T SAM 3 first in Cut out with, Bria and Midjourney still there");
  const st = readToolStamp(toolStampOf(IMAGE_TOOL_SPEC.cutout, SAM_CUTOUT_MODEL, S("pic.png"), "man"));
  ok(st?.samPrompt === "man" && st.model === SAM_CUTOUT_MODEL, "T the try's stamp keeps the word (Use again puts it back)");
}
ok(stopped.inner.steps.map((x) => x.key).join(",") === "source,depth,paragraph,swap" && stopped.inner.steps[0].line === "At 0:00.50" && stopped.inner.result === S("swap.png"), "V Swap's four steps on the keyframe");
// MP1: Swap's Meta prompt is what the reel's describe step sent (its words with her look, the keyframe, no instructions) —
// not the picture swap's template
{
  const sentCall = { model: REEL_NEON, parts: [{ text: "Describe her, as sent." }, { file: S("kf.png"), kind: "image" }], reasoning: true };
  const withCall = videoTryOf(run("paused", upToCut().map((x) => (x.key === "describe" ? { ...x, inputs: sentCall } : x))));
  ok(withCall.inner.asked === "Describe her, as sent." && withCall.inner.system === "" && withCall.inner.neon === sentCall && JSON.stringify(withCall.inner.neonSaw) === JSON.stringify([S("kf.png")]), "V Swap's meta prompt: the describe step's own call");
  ok(stopped.motionAsked === NEON_MOTION && /bounce and jiggle naturally/.test(NEON_MOTION) && /If neither is visible in the frame, leave this out\./.test(NEON_MOTION), "V the Motion prompt shows what Neon is asked (with the body-movement line)");
  ok(stopped.inner.asked === neonDescribe(readLook(undefined)) && !stopped.inner.asked.includes("dark black") && stopped.inner.system === "", "V … not sent yet: the reel's words with her look (none: no Aria words), no instructions");
}
ok(stopped.reuse.scene?.clip === S("trim.mp4") && stopped.reuse.keyframe === S("kf.png") && stopped.reuse.swap === S("swap.png") && stopped.reuse.cutout === S("cut.png") && !stopped.reuse.motion, "V what it can reuse (the clip = the trim when no captions)");
const doneSteps = [...upToCut(), stepV("motion", "done", { text: MOTION }, { usd: 0.05 }), stepV("motionCheck", "done", { motion: MOTION }), stepV("videoPrompt", "done", { prompt: "p" }),
  stepV("video", "done", { video: S("v.mp4") }, { usd: 1.008, inputs: { refers: [{ url: S("cut.png"), type: "image" }, { url: "F", type: "image" }, { url: "E", type: "image" }, { url: S("trim.mp4"), type: "video" }] } })];
const done = videoTryOf(run("done", doneSteps));
ok(done.status === "done" && done.video === S("v.mp4") && done.steps[4].line === "Wan 3.0 Prime · 720p · 0:08 · $1.01" && done.steps[3].line === "Gemini 4 Neon · ≈ $0.05", `V done: ${done.steps[4].line}`);
ok(usd(done.total) === "$1.23" && done.steps.every((x) => x.state === "done") && done.sent.map((x) => x.kind).join(",") === "image,image,image,video", `V the total ≈ ${usd(done.total)}; Sent with it`);
const runningV = videoTryOf(run("running", [...upToCut().slice(0, 7).map((x, i) => (i === 6 ? { ...x, status: "running" as const, outputs: null } : x))], true));
ok(runningV.status === "running" && runningV.steps[1].state === "running" && runningV.steps[0].state === "done" && runningV.steps[2].state === "waiting", "V running: the swap's row runs");
ok(Math.abs(runningV.progress - 6 / 16) < 1e-9, `V the real share of the steps up to the gate: ${runningV.progress}`);
const failedV = videoTryOf(run("failed", [...upToCut().slice(0, 7).map((x, i) => (i === 6 ? { ...x, status: "failed" as const, outputs: null, error: "Neon's description came back too short; run it again." } : x))]));
ok(failedV.status === "failed" && failedV.steps[1].state === "failed" && failedV.steps[1].line.startsWith("Neon's description") && failedV.failed?.step.key === "swap", "V failed: the red row and its reason");
ok(failedV.steps.slice(2).every((x) => x.state === "waiting") && failedV.steps[2].line === "Bria RMBG 2.0" && failedV.steps[4].line === "Wan 3.0 Prime · 720p · 0:08", `V failed: the rows after it stay waiting: ${failedV.steps.slice(2).map((x) => x.line).join(" | ")}`);
const lostV = videoTryOf(run("failed", [...upToCut().slice(0, 7).map((x, i) => (i === 6 ? { ...x, status: "running" as const, outputs: null } : x))]));
ok(lostV.steps[1].state === "failed" && lostV.steps[1].line === "The run failed." && lostV.steps.slice(2).every((x) => x.state === "waiting"), "V a run that failed with no step marked: the first row not done is red");
const reusedV = videoTryOf({ ...run("paused", [stepV("trim", "skipped"), stepV("scene", "skipped"), stepV("sceneCheck", "skipped"), stepV("keyframe", "skipped"), stepV("clip", "skipped"), ...["depth", "describe", "paragraph", "swapPrompt", "swaps", "swapCheck"].map((k) => stepV(k, "skipped")), stepV("cutout", "done", { url: S("cut2.png") }, { usd: 0.086 })]), inputs: { ...again.inputs, cutoutModel: "midjourney" } });
ok(reusedV.steps[1].state === "reused" && reusedV.steps[1].line === "Character swap · reused" && reusedV.inner.steps[3].state === "reused" && reusedV.steps[2].line === "Midjourney V8.2 · $0.086" && reusedV.cutout === S("cut2.png"), `V a reused swap, Midjourney's cut-out: ${reusedV.steps.map((x) => x.line).join(" | ")}`);

// ── C: the black button ──
const n0 = videoNext(stopped, {})!;
ok(n0.button === "Make the video" && usd(n0.usd) === "$1.06" && n0.approx && n0.resume, `C Make the video ≈ ${usd(n0.usd)}: the run continued`);
const oldTry = videoTryOf(run("paused", upToCut().filter((x) => x.key !== "cleanCut")));
const nOld = videoNext(oldTry, {})!;
ok(!oldTry.clean && nOld.button === "Make the video" && !nOld.resume && nOld.reuse.cutout === S("cut.png") && nOld.reuse.swap === S("swap.png"), "C a try made before the clean cut-out: a new try reusing everything, so Wan gets it clean");
const nq = videoNext(stopped, { quality: "480p" })!;
ok(nq.button === "Make the video" && !nq.resume && usd(nq.usd) === "$0.54" && nq.reuse.cutout === S("cut.png") && nq.quality === "480p" && !nq.stop, `C another quality: a new try reusing up to the cut-out, ≈ ${usd(nq.usd)}`);
const nk = videoNext(stopped, { keyframe: { url: S("kf2.png"), at: 3.2 } })!;
ok(nk.button === "Swap again" && `≈ ${usd(nk.usd)}` === "≈ $0.12" && nk.reuse.keyframe === S("kf2.png") && nk.reuse.keyframeAt === 3.2 && !!nk.reuse.scene && !nk.reuse.swap && nk.stop, "C a new keyframe: Swap again ≈ $0.12 (both maps, VM1; SAM 3 cuts it out, 12-02), it stops at the swap again");
const np = videoNext(stopped, { paragraph: "Changed words." })!;
ok(np.button === "Swap again" && usd(np.usd) === "$0.059" && !np.approx && np.reuse.paragraph === "Changed words." && np.reuse.depth === S("d.png") && np.line === "The meta prompt's result changed. The swap and the cut-out run again.", `C a change inside the swap: Swap again ${usd(np.usd)}`); // MP1 repin
const nc = videoNext(stopped, { cutoutAgain: true })!;
ok(nc.button === "Cut out again" && usd(nc.usd) === "$0.0055" && nc.cutout === "sam" && nc.reuse.swap === S("swap.png") && !nc.reuse.cutout && nc.stop && nc.line === "Cut out with SAM 3, looking for “woman”.", `C Again on a Bria try: the cut-out alone, with SAM 3 (12-02: the default): ${nc.line}`);
const nb = videoNext(stopped, { cutoutAgain: true, cutout: "bria" })!;
ok(nb.cutout === "bria" && usd(nb.usd) === "$0.02" && nb.line === "The cut-out runs again.", "C Bria picked again: the cut-out again with Bria");
ok(videoNext(stopped, { cutout: "bria" })!.button === "Make the video", "C picking the try's own model is no change");
const nm = videoNext(stopped, { cutout: "midjourney" })!;
ok(nm.cutout === "midjourney" && usd(nm.usd) === "$0.086", "C Cut out with Midjourney V8.2");
// the owner, 12-01 14:28Z ("make it again is kinda redundant … the keep button is kinda useless"): a finished video has no
// Next of its own; a changed step makes it again
ok(videoNext(done, {}) === null, "C a finished video: no Make it again (a changed step makes it again)");
const dm = videoNext(done, { motion: "New motion.\nOverall: y" })!;
ok(dm.button === "Make the video again" && usd(dm.usd) === "$1.01" && dm.reuse.motion === "New motion.\nOverall: y", "C a changed motion prompt: Make the video again $1.01 (Wan only)");
const dq = videoNext(done, { quality: "480p" })!;
ok(dq.button === "Make the video again" && usd(dq.usd) === "$0.49" && dq.reuse.motion === MOTION, "C another quality after the video: Wan only");
const dp = videoNext(done, { paragraph: "Changed." })!;
ok(dp.button === "Swap again" && usd(dp.usd) === "$1.07" && dp.reuse.motion === MOTION && !dp.stop, "C a swap change after the video: swap, cut-out and the video (the reel's motion kept)");
const f0 = videoNext(failedV, {})!;
ok(f0.button === "Try again" && !!f0.reuse.scene && f0.reuse.keyframe === S("kf.png") && !f0.reuse.swap && f0.stop && `≈ ${usd(f0.usd)}` === "≈ $0.17", `C Try it again reuses the finished steps: ≈ ${usd(f0.usd)}`);
ok(videoNext(runningV, {}) === null, "C nothing while it runs");

// ── P ──
ok(usd(swapPartUsd()) === "$0.11" && usd(toSwapUsd("bria")) === "$0.18" && usd(toSwapUsd()) === "$0.17" && usd(makeVideoUsd(8, "720p")) === "$1.06" && usd(wanUsd(8, "720p")) === "$1.01", "P the parts: ≈ $0.11 swap (both maps, VM1), ≈ $0.18 to Bria's cut-out (SAM 3's ≈ $0.17), ≈ $1.06 the video, $1.01 Wan");
ok(usd(generateUsd({ stop: true, seconds: 8, quality: "720p", tries: 1 , cutout: "bria" })!) === "$0.23" && usd(generateUsd({ stop: false, seconds: 8.04, quality: "720p", tries: 1 , cutout: "bria" })!) === "$1.24", "P Generate ticked (up to Wan's prompt) ≈ $0.23 · unticked ≈ $1.24 (8 s at 720p)");
ok(usd(generateUsd({ stop: false, seconds: 8, quality: "480p", tries: 2 , cutout: "bria" })!) === "$1.44" && generateUsd({ stop: false, seconds: null, quality: "720p", tries: 1 }) === null, "P 480p × 2 tries; no length = no price");
ok(usd(generateUsd({ stop: false, seconds: 11, quality: "720p", tries: 1 , cutout: "bria" })!) === "$1.62", "P an 11 s reel ≈ $1.62 (the menu's ≈ $1.60, the brief's figure)");
ok(VIDEO_PRICES.wan["720p"] === 0.126 && VIDEO_PRICES.wan["480p"] === 0.061 && VIDEO_PRICES.cutout.bria === 0.02, "P the rates");
ok(clock(0.5, true) === "0:00.50" && clock(8) === "0:08" && clock(63.2) === "1:03", "P the clock");
const custom = readFileSync("src/components/studio/play/engineCustom.tsx", "utf8");
// HFD7 REPIN (2026-12-13, the owner: "remove character swap please"): the menu no longer lists the video Character swap
ok(!/tag: "Her, in your reel"/.test(custom) && /remove character swap please/.test(custom) && /a second at 720p/.test(custom) && /at 480p/.test(custom), "P HFD7: no menu row for the video Character swap (its pane's words stay for old tries)");
// PR1 (12-03): while NEON_VIDEO_OFF is set the row is listed, not pickable, chip "Unavailable"; the recipe and the reel
// recipe say why they may not run; the route refuses a new run
{
  const { customRows } = await import("@/components/studio/play/engineCustom");
  const { NEON_VIDEO_OFF } = await import("@/lib/reels/definition");
  const { reel } = await import("@/lib/recipes/reel");
  const listed = customRows("video").some((r) => r.id === CHARACTER_SWAP_VIDEO);
  const route = readFileSync("src/app/api/studio/swap/video/route.ts", "utf8");
  // HFD7 REPIN (2026-12-13): not in the menu at all now (was: listed "Unavailable")
  ok(!!NEON_VIDEO_OFF && !listed && characterSwapVideo.off?.() === NEON_VIDEO_OFF && reel.off?.() === NEON_VIDEO_OFF &&
    /if \(NEON_VIDEO_OFF\) return Response\.json\(\{ error: NEON_VIDEO_OFF \}, \{ status: 409 \}\)/.test(route),
    "PR1 the engine is off: not in the menu (HFD7), both recipes off, the route refuses");
}

// ── S ──
ok(studioKindOf(CHARACTER_SWAP_VIDEO) === "video", "S the engine files in the Video Studio");
const opened = openedDraft({ studio: body.studio, inputs: body.inputs, model: null, characterId: null }, newDraft());
ok(opened?.model === CHARACTER_SWAP_VIDEO && opened.pictures[0]?.url === reel.url && opened.pictures[0].kind === "video" && opened.characterId === "c" && opened.settings[CHARACTER_SWAP_VIDEO]?.quality === "720p", "S a try opens again with its reel, her and its quality");
const route = readFileSync("src/app/api/studio/swap/video/route.ts", "utf8");
ok(/const \{ user, refusal \} = await requireActiveUser\(\);\n  if \(!user\) return refusal;/.test(route) && /runSystemRoute\(req, systemWorkflow\(definition\), CHARACTER_SWAP_VIDEO, \{ requireUser: async \(\) => user \}\)/.test(route), "S the route: the session gate, then the run route's order");
// Keep is gone (12-01 14:28Z): no route, no button, no mark
const vtry = readFileSync("src/components/studio/play/swapVideo/SwapVideoTry.tsx", "utf8");
ok(APP_WORDS["POST /api/studio/swap/video"] === "Started a Character swap of a reel" && APP_WORDS["POST /api/studio/swap/video/keep"] === undefined, "S the Activity words (Keep's gone)");
ok(!/onKeep|Make it again|"Keep"|title="Kept"/.test(vtry) && !/swap\/video\/keep/.test(readFileSync("src/components/studio/play/swapVideo/useSwapVideo.ts", "utf8")), "S no Keep and no Make it again on a try");

// CSW8 repin (the bar's block): the reel is the first place of the picture swap's panel, ▶ and its length on its tag
const studioPage = readFileSync("src/components/studio/play/StudioPlay.tsx", "utf8");
ok(/<SwapPics\s+video=\{videoSwapOn\}/.test(studioPage) && !/SwapVideoBlock/.test(studioPage + readFileSync("src/components/studio/play/swapVideo/SwapVideoBar.tsx", "utf8")), "S the bar: the reel first in the pictures panel, then her three");


// ── BK1 (2026-12-01, the owner: "remove blueprint entirely and just use that engine but in like bulk mode … drop from
// the trending more videos and then it runs the char swap on all"): several reels, one run per reel per try ──
{
  const bk = await import("@/lib/characterSwap/video");
  const { SWAP_BULK_MAX, countOf, generateWords } = await import("@/lib/studio/characterSwap");
  const r1 = { ...reel, url: S("r1.mp4") };
  const r2 = { ...reel, url: S("r2.mp4") };
  const r3 = { ...reel, url: S("r3.mp4") };
  const pics = [{ url: S("p.png"), kind: "image" as const, label: "", from: "" }, r1, { ...r2, off: true as const }, r2, r3];
  ok(JSON.stringify(bk.reelsOf(pics).map((p) => p.url)) === JSON.stringify([r1.url, r2.url, r3.url]), "K the reels in the place: every video in use, in order (a left-out one and a picture are not)");
  let n = 0;
  const bodies = bk.videoPressBodies([{ reel: r1, seconds: 8 }, { reel: r2, seconds: 11.2 }, { reel: r3, seconds: null }], { characterId: "c", her, expressions: "E", quality: "720p", cutout: "bria", stop: true }, 2, () => `id-${++n}`);
  ok(bodies.length === 6, `K a bulk press: one body per reel per try (3 reels × 2 tries = 6; ${bodies.length})`);
  ok(JSON.stringify(bodies.map((b) => b.inputs.reel)) === JSON.stringify([r1.url, r1.url, r2.url, r2.url, r3.url, r3.url]), "K the reels in order, each reel's tries together");
  ok(new Set(bodies.map((b) => b.id)).size === 6 && bodies.every((b) => b.stopAfter === "videoPrompt"), "K each its own run id; Stop before the video goes with every run of the press");
  ok(bodies.every((b) => b.inputs.expressions === "E" && b.inputs.face === "F" && JSON.stringify(b.inputs.bodyRefs) === '["B1","B2"]'), "K her face, bust, body and the same expressions picture go with every reel");
  ok(JSON.stringify(bodies.map((b) => b.studio.swapVideo.seconds)) === JSON.stringify([8, 8, 11.2, 11.2, null, null]) && bodies.every((b, i) => b.studio.pictures[0].url === b.inputs.reel && i >= 0), "K each run's stamp: its own reel and length (a tap on a try puts that one reel back)");
  ok(JSON.stringify(bodies[0]) === JSON.stringify(videoSwapBody({ id: "id-1", reel: r1, characterId: "c", her, expressions: "E", quality: "720p", cutout: "bria", stop: true, seconds: 8 })), "K a bulk body is the one-reel body (the same route, the same workflow)");
  // the price: each reel its own length, summed, × tries
  const want = generateUsd({ stop: false, seconds: 8, quality: "720p", tries: 2 })! + generateUsd({ stop: false, seconds: 11.2, quality: "720p", tries: 2 })! + generateUsd({ stop: false, seconds: 5, quality: "720p", tries: 2 })!;
  const got = bk.bulkVideoUsd({ stop: false, seconds: [8, 11.2, 5], quality: "720p", tries: 2 })!;
  ok(Math.abs(got - want) < 1e-9 && usd(got) === "$7.35", `K the price: per reel (its own length) summed × tries — 8 s + 11 s + 5 s, 2 tries, unticked ≈ ${usd(got)}`);
  ok(usd(bk.bulkVideoUsd({ stop: true, seconds: [8, 11.2, 5], quality: "720p", tries: 1 })!) === "$0.65" && bk.bulkVideoUsd({ stop: false, seconds: [8, null], quality: "720p", tries: 1 }) === null && bk.bulkVideoUsd({ stop: true, seconds: [], quality: "720p", tries: 1 }) === null,
    "K ticked (SAM 3, up to Wan's prompt): 3 × ≈ $0.22 = $0.65; a reel's length not read = no price; no reel = no price");
  ok(generateWords(6) === "Generate 6" && generateWords(1) === "Generate" && countOf(6, "try", "tries") === "6 tries" && countOf(1, "reel") === "1 reel" && countOf(3, "reel") === "3 reels",
    "K Generate says how many tries a press makes; on its way how far it is; the count \"3 reels\"");
  ok(SWAP_BULK_MAX === 20, "K the cap: 20 reels a press (× 4 tries = 80 runs)");
  // the hand-off (Trending's and Saved's Select, the old /blueprints links)
  ok(bk.swapHandoffHref(["a", "b"], "11111111-1111-4111-8111-111111111111") === "/studio?engine=character-swap&reels=a%2Cb&for=11111111-1111-4111-8111-111111111111&kind=video" && bk.swapHandoffHref([]) === "/studio?engine=character-swap&kind=video",
    "K Select → Character swap: the Video Studio, the engine picked, the reels' ids, her");
  ok(JSON.stringify(bk.handedReels(" a,b,,bad id,c ")) === '["a","b","c"]' && bk.handedReels(null).length === 0, "K the reels handed over read back (a malformed id dropped)");
  const studioSrc = readFileSync("src/components/studio/play/StudioPlay.tsx", "utf8");
  const hook = readFileSync("src/components/studio/play/swapVideo/useSwapVideo.ts", "utf8");
  ok(/id: "swap-reel", order: 0, accepts: reelAccepts\(SWAP_VIDEO_REFUSAL\), put: \(p\) => void vswap\.receive\(p\), maxSeconds: SWAP_VIDEO_MAX_SECONDS, many: true, room: vswap\.room/.test(studioSrc),
    "K the reel place takes several (Put N in the bar), its room the cap");
  ok(/if \(!have\.has\(item\.url\) && have\.size >= SWAP_BULK_MAX\)/.test(hook) && /\[\.\.\.d\.pictures\.filter\(\(p\) => p\.url !== item\.url\), picUsed\(item, true\)\]/.test(hook), "K a drop ADDS a reel after the others; over the cap it is refused with a toast");
  ok(!/Continue all/.test(studioSrc) && !/continueAll/.test(hook), "K Continue all is gone (12-02, the owner)");
  // US1 REPIN (2026-12-05): ?engine=character-swap with ?kind=video or ?reels= picks CHARACTER_SWAP_VIDEO in unified Studio
  // HR1 REPIN (2026-12-12): the reels land once the bar's places are there (any place that takes a reel), and while the
  // engine is off (NEON_VIDEO_OFF) the hand-off goes to the Video Studio as it was left, her picked, the reels in its drop box
  ok(/const eng = q\.get\("engine"\);[\s\S]{0,400}engine = eng === "character-swap" \? \(wantVideoSwap \? \(reelsIn \? null : CHARACTER_SWAP_VIDEO\) : CHARACTER_SWAP\)/.test(studioSrc) && /void landAll\(items\);/.test(studioSrc), "K ?engine=character-swap picks it; ?reels= land in its place");
  ok(/reelsIn = swapVideo && !!NEON_VIDEO_OFF;/.test(studioSrc) && /reels = swapVideo \? rawReels : \[\];/.test(studioSrc) && /reelsIn && !open\s*\?\s*\{ \.\.\.fitKind\(base, "video", vids\), \.\.\.\(forId \? \{ characterId: forId \} : \{\}\) \}/.test(studioSrc) && /if \(\(tool \|\| engine \|\| reelsIn\) && !open\)/.test(studioSrc),
    "HR1 engine off: ?reels= go to the Video Studio as left (fitKind), her picked, the reels kept for its drop box");
  ok(/const placesReady = !!draft && \(!modelId \|\| !!model\);/.test(studioSrc) && /if \(!wantReels \|\| !placesReady\) return;/.test(studioSrc) && !/if \(!wantReels \|\| !videoSwapOn\) return;/.test(studioSrc),
    "HR1 the handed reels land once the places are there (a model's once its fields are read), not only in the video swap's");
  // REPIN (12-12): UA2 d9f63d03 (12-03, the owner: "we only want that if we want that by clicking use again") made EVERY tap
  // on a try only show it — the several-in-the-bar case (bulkBar) is now the only case, so bulkBar is gone: the tap sets
  // the try on show and nothing else (no draft write, no restore)
  ok(/const backTo = \(t: Tile\) => \{\s*setSel\(t\.key\);\s*tapped\.current = t\.key;\s*\};/.test(studioSrc) && !/\bbulkBar\b/.test(studioSrc),
    "K while the bar holds several reels or pictures, a tap on a try only shows it (the bar keeps them) — UA2: so does every tap");
  const bp = readFileSync("src/app/(app)/blueprints/page.tsx", "utf8");
  ok(/redirect\(studioHref\("video", to\)\)/.test(bp) /* OP8 D5: straight to /studio?…&kind=video */ && /engine: "character-swap"/.test(bp) && !/BlueprintsPage/.test(bp), "K /blueprints redirects to the Video Studio's Character swap (its ?reels= and ?for= along)");
}
// ── KP1: the keyframe picked by hand (default), Neon's pick refused = wait at Keyframe ──
{
  // the recipe: a time picked by hand — Neon still reads the captions, its verdict is not checked, the frame at that time
  const ELEVEN = JSON.stringify({ t: 2, usable: false, people: 11, face: true, why: "a crowd", captions: [{ x0: 0.1, y0: 0.7, x1: 0.9, y1: 0.8 }] });
  const r = sceneCheck({ answer: ELEVEN, width: 1080, height: 1920, seconds: 8.04, picked: 3.256 });
  ok(r.t === 3.26 && JSON.stringify(r.box) === JSON.stringify({ x: 88, y: 1324, w: 904, h: 232 }), "KP sceneCheck with a hand pick: its time, Neon's captions, no refusal");
  ok(sceneCheck({ answer: "no json", seconds: 8, picked: 1 }).box === null, "KP a hand pick with Neon's answer unreadable: no blur, no refusal");
  let threw = "";
  try {
    sceneCheck({ answer: ELEVEN.replace("\"usable\":false", "\"usable\":true"), seconds: 8 });
  } catch (e) {
    threw = (e as Error).message;
  }
  ok(threw === "Left out: Neon counted 11 people. a crowd", "KP Neon's own pick still refuses a crowd");
  const { calls } = await press({ ...base, keyframeAt: 3.5 });
  // SK1 (12-02, the owner: "i manually pick, there should never be another neon call there"): no Neon on the reel
  ok(seq(calls).startsWith("node:trim skip:scene code:sceneCheck node:keyframe skip:clip node:depth"), `SK1 a hand pick: no Neon call on the reel (${seq(calls)})`);
  ok(calls.find((c) => c.key === "keyframe")!.fields!.at === 3.5 && calls.find((c) => c.key === "sceneCheck")!.fields!.picked === 3.5, "KP the frame taken at the time picked");
  const reused = await press({ ...base, keyframeAt: 20, sceneAnswer: ELEVEN });
  ok(seq(reused.calls).startsWith("node:trim skip:scene code:sceneCheck node:keyframe"), `KP Neon's read given back: the scene call not paid again (${seq(reused.calls)})`);
  ok(reused.calls.find((c) => c.key === "keyframe")!.fields!.at === 7.9, "KP a time past the clip: inside it");
  const withScene = await press({ ...base, scene, keyframeAt: 2.2 });
  ok(withScene.calls.find((c) => c.key === "keyframe")!.fields!.at === 2.2, "KP another frame on a read reel: the time picked over the read's");

  // the press: each reel's time in its inputs
  const bodies = videoPressBodies([{ reel, seconds: 8, keyframeAt: 1.5 }, { reel: { ...reel, url: S("r2.mp4") }, seconds: 9, keyframeAt: null }], { characterId: "c", her, expressions: "E", quality: "720p", cutout: "bria", stop: true }, 1, () => "x");
  ok(bodies[0].inputs.keyframeAt === 1.5 && bodies[1].inputs.keyframeAt === undefined, "KP the press: a reel's hand pick in its inputs, Neon's none");
  ok(pickedAt(20, 30) === 13.9 && pickedAt(1.234, 8) === 1.23 && pickedAt(-1, 8) === 0, "KP a picked time kept inside what the run uses");

  // a run whose Neon pick was refused: wait at Keyframe, no red anywhere
  const refused = run("failed", [
    stepV("trim", "done", { url: S("trim.mp4") }), stepV("scene", "done", { text: ELEVEN }, { usd: 0.05 }),
    stepV("sceneCheck", "failed", null, { error: "Left out: Neon counted 11 people. Front-facing view with sharp face." }),
    ...["keyframe", "clip", "depth", "describe", "paragraph", "swapPrompt", "swaps", "swapCheck", "cutout", "cleanCut", "motion", "motionCheck", "videoPrompt", "video"].map((k) => stepV(k, "cancelled", null, { error: 'Step "sceneCheck": Left out: Neon counted 11 people.' })),
  ]);
  const w = videoTryOf(refused);
  ok(w.status === "pick" && w.failed === null && w.steps[0].state === "pick" && w.steps.slice(1).every((x) => x.state === "waiting"), `KP refused: Keyframe waits for a pick, the rest not started (${w.steps.map((x) => x.state).join(",")})`);
  ok(w.pick === "Neon skipped it: 11 people" && w.steps[0].line === w.pick, `KP one plain line: ${w.pick}`);
  ok(w.reuse.sceneAnswer === ELEVEN && !w.reuse.scene, "KP Neon's paid read kept for the hand pick");
  ok(videoNext(w, {}) === null, "KP no Try it again on a refused pick");
  const pn = pickNext(w, 3.2);
  ok(pn.button === "Use this frame" && pn.reuse.keyframeAt === 3.2 && pn.reuse.sceneAnswer === ELEVEN && pn.stop && usd(pn.usd) === usd(swapPartUsd() + VIDEO_PRICES.cutout.sam) && pn.cutout === "sam", `KP Use this frame: the swap and the cut-out, Neon's read reused, ≈ ${usd(pn.usd)}`);
  ok(JSON.stringify(waitingPicksOf([{ ...refused, id: "a" } as RunView, undefined])) === '["a"]', "KP the tries waiting for a pick");
  const pd = pickNext(done, 4);
  ok(pd.button === "Swap again" && !pd.stop && pd.reuse.motion === MOTION && !!pd.reuse.scene && pd.reuse.keyframeAt === 4, "KP Pick another frame on a made try: Swap again, then the video");
  const handPicked = videoTryOf({ ...run("paused", [...upToCut(), stepV("motion", "pending")]), inputs: { ...v1Inputs, keyframeAt: 0.5 } });
  ok(handPicked.steps[0].line === "At 0:00.50 · picked by you", `KP a hand pick's line: ${handPicked.steps[0].line}`);
  ok(keyframeTrouble('Step "sceneCheck": Left out: her face is not visible at the keyframe. x') === "Neon skipped it: no clear face" && keyframeTrouble("Left out: filmed only from behind") === "Neon skipped it: filmed only from behind", "KP the plain lines");
  // a cancelled run: the rows it cancelled are not red, the first not done says Cancelled
  const cancelled = videoTryOf(run("cancelled", [...upToCut().slice(0, 5), ...upToCut().slice(5).map((x) => ({ ...x, status: "cancelled" as const, outputs: null }))]));
  ok(cancelled.status === "cancelled" && cancelled.failed === null && !cancelled.steps.some((x) => x.state === "failed") && cancelled.steps[1].line === "Cancelled", `KP Cancel: calm, one row says so (${cancelled.steps.map((x) => x.state).join(",")})`);
  const cn = videoNext(cancelled, {})!;
  ok(cn.button === "Carry on" && cn.line === "Cancelled at Swap. Nothing after it ran." && cn.reuse.keyframe === S("kf.png"), `KP Carry on from where it stopped: ${cn.line}`);
  // a hand pick cancelled before its frame was taken keeps its time
  const early = videoTryOf({ ...run("cancelled", [stepV("trim", "done", { url: S("trim.mp4") }), stepV("scene", "cancelled")]), inputs: { ...v1Inputs, keyframeAt: 2.5 } });
  ok(videoNext(early, {})!.reuse.keyframeAt === 2.5, "KP Carry on keeps the time picked by hand");
  ok(!failedV.steps[1].line.startsWith("Step "), "KP a failed step's reason without the engine's prefix");
}

ok(done.wan?.prompt === "p" && done.wan.settings[0].v === "Wan 3.0 Prime" && stopped.wan === null, "V Wan's prompt read from the run (the Video step's Prompt); none before the video step");
// ── KP3: stop before the video; Wan's prompt and inputs edited ──
{
  const refs = [{ url: S("cut9.png"), type: "image" }, { url: S("clip.mp4"), type: "video" }];
  const { calls } = await press({ ...base, scene, keyframe: S("kf.png"), swap: S("swap.png"), cutout: S("cut.png"), videoPrompt: "My own prompt.", wanRefs: refs });
  ok(seq(calls).endsWith("node:cleanCut skip:motion skip:motionCheck code:videoPrompt node:video"), `KP3 an edited Wan prompt: the motion script not written again (${seq(calls)})`);
  const v = calls.find((c) => c.key === "video")!.fields!;
  ok(v.prompt === "My own prompt." && JSON.stringify(v.refers) === JSON.stringify(refs), "KP3 Wan gets the prompt and the inputs as edited");
  ok(wanRefsOf([{ url: "x" }, { url: S("a.png"), type: "video" }])?.length === 1 && wanRefsOf([]) === null && wanRefsOf("no") === null, "KP3 Wan's inputs read back: a URL each");
  const plain = await press(base);
  const vp = plain.calls.find((c) => c.key === "videoPrompt")!;
  ok(Array.isArray(vp.fields!.refers) && (vp.fields!.refers as unknown[]).length === 4, "KP3 Wan's inputs written with its prompt (the stop shows them)");
  // a run stopped before the video
  const beforeSteps = [...upToCut().filter((x) => x.key !== "cleanCut"), stepV("cleanCut", "done", { url: S("clean.png") }), stepV("motion", "done", { text: MOTION }, { usd: 0.05 }), stepV("motionCheck", "done", { motion: MOTION }),
    stepV("videoPrompt", "done", { prompt: "THE PROMPT", refers: [{ url: S("clean.png"), type: "image" }, { url: "F", type: "image" }, { url: "E", type: "image" }, { url: S("trim.mp4"), type: "video" }] }), stepV("video", "pending")];
  const bv = videoTryOf({ ...run("paused", beforeSteps), stopAfter: "videoPrompt" });
  ok(bv.status === "stopped" && bv.beforeVideo && bv.steps[4].state === "check" && bv.steps[2].state === "done" && bv.steps[3].state === "done", `KP3 stopped before the video: the Video step to check (${bv.steps.map((x) => x.state).join(",")})`);
  ok(bv.wan?.prompt === "THE PROMPT" && bv.sent.length === 4 && bv.sent[0].url === S("clean.png") && bv.wan.settings.some((x) => x.k === "Length" && x.v === "8 s"), "KP3 the Prompt view reads what Wan will be sent");
  const go = videoNext(bv, {})!;
  ok(go.button === "Make the video" && go.resume && usd(go.usd) === "$1.01", `KP3 Make the video: the run continued, Wan only ≈ ${usd(go.usd)}`);
  const ed = videoNext(bv, { wanPrompt: "Edited.", wanRefs: [{ url: "F", type: "image" }] })!;
  ok(!ed.resume && !ed.stop && ed.reuse.videoPrompt === "Edited." && ed.reuse.wanRefs?.length === 1 && ed.reuse.motion === MOTION && ed.reuse.cutout === S("cut.png") && ed.line === "The prompt and the inputs changed. Only the video runs.", `KP3 edited before the video: a new try, only Wan (${ed.line})`);
}

if (fails.length) {
  console.error(`character-swap-video golden: ${fails.length} failed, ${pass} passed`);
  for (const f of fails) console.error(`  ✗ ${f}`);
  process.exit(1);
}
console.log(`character-swap-video golden: ${pass}/${pass} passed`);
