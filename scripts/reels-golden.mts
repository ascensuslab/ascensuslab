// Reel golden (RL1, 2026-11-30) — offline, free, pure: the reel workflow as the worker will run it.
//   O  the outline validates against the REAL registry (src/lib/reels/workflow.ts), every step the recipe calls is in it
//      (no more, no fewer), every llm and paid step retries once on a transient failure, the take and the judge are
//      left out on failure (onError: skip) and nothing else is
//   W  the words: with Aria's look (the first character) the swap and video prompts are the approved batch's, byte for
//      byte, on batch b1's reel DUGb_lpjdil (scripts/fixtures/reels/: its Neon description and motion script → its
//      swap-prompt.txt and video-prompt.txt, as pipeline.py wrote them); another look changes only its own words
//   S  the scene check (usable / people / face → "Left out: …"; t inside the clip; whole seconds 2–14), the caption box
//      (Neon's fractions → one padded box in pixels), the media node's box + blur filter (= the batch's for its box)
//   P  the take: a person's pick, else Neon's (counted over the takes it was sent), else the first that came back
//   E  the launcher (scripts/reels-run.mts): its settings loader (inline comments and quotes as dotenv reads them), a
//      reel's label, the estimate counted up to --stop-after
//   R  the Reels page (RP1): a card's stage and pictures from its run (the outfit kept wins; a "Left out" error is its own
//      stage), the counts, the prices (the judge left out of a reel's; Wan by the clips' seconds), the outfit's prompt
//      (the reel's swap prompt + one sentence; a picture rides as Image 5), the outfit workflow validates, the hand-off
//   npm run reels:golden        exit 0 = all passed; otherwise the failures, exit 1
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ARIA_LOOK, readLook, swapPrompt, videoPrompt, neonJudge } from "@/lib/reels/prompts";
import { REEL_CUTOUT, REEL_DEPTH, REEL_NEON, REEL_SWAP, REEL_VIDEO, REEL_GATES } from "@/lib/reels/definition";
import { reelWorkflow } from "@/lib/reels/workflow";
import { captionBox, descCheck, motionCheck, pickTake, sceneCheck } from "@/lib/recipes/reel";
import { RECIPES, recipeForNewRun } from "@/lib/recipes";
import { blurFilter, boxIn } from "@/lib/workflows/nodes/media";
import { registry } from "@/lib/workflows/nodes";
import { moneyWords, reelPricesOf } from "@/lib/reels/estimate";
import { OUTFIT_MAX, outfitPrompt } from "@/lib/reels/outfit";
import { batchLine, cardOf, cleanReason, readHandOff, readyForVideo, skipped, toCheck, videoPrice, type OutfitTry, type RunLite, type StepLite } from "@/lib/reels/pageModel";
import { reelOutfitWorkflow } from "@/lib/reels/workflow";

const here = fileURLToPath(new URL(".", import.meta.url));
const fx = (f: string) => readFileSync(join(here, "fixtures/reels/DUGb_lpjdil", f), "utf8");
let pass = 0;
const fails: string[] = [];
const ok = (cond: unknown, what: string) => (cond ? pass++ : fails.push(what));
const throws = (fn: () => unknown, re: RegExp, what: string) => {
  try {
    fn();
    fails.push(`${what}: did not throw`);
  } catch (e) {
    ok(re.test(e instanceof Error ? e.message : String(e)), `${what}: ${e instanceof Error ? e.message : e}`);
  }
};

// ── O ──
const wf = reelWorkflow();
const def = wf.definition;
const keys = def.steps.map((s) => s.key);
const CALLED = ["trim", "scene", "sceneCheck", "keyframe", "describe", "descCheck", "clip", "motion", "motionCheck", "depth", "swapPrompt", "swaps", "judge", "picked", "cutout", "videoPrompt", "video", "export"];
ok(JSON.stringify(keys) === JSON.stringify(CALLED), `O the steps in order: ${keys.join(", ")}`);
ok(wf.id === null && wf.slug === "reel" && wf.version === 1, "O { id: null, slug: reel, version 1 }");
ok(recipeForNewRun(wf) === RECIPES.reel, "O recipeForNewRun maps the outline to the reel recipe");
ok(Object.isFrozen(def) && Object.isFrozen(def.steps), "O frozen");
for (const s of def.steps) {
  const node = registry[s.kind];
  ok(!!node, `O ${s.key}: a known kind (${s.kind})`);
  if (s.kind === "llm" || node?.paid) ok(s.retry?.on === "transient" && s.retry?.times === 1, `O ${s.key}: retry { on: transient, times: 1 }`);
  ok((s.onError === "skip") === ["swaps", "judge", "export"].includes(s.key), `O ${s.key}: onError ${s.onError ?? "fail"}`);
}
const modelOf = (k: string) => def.steps.find((s) => s.key === k)?.with.model;
ok(modelOf("scene") === REEL_NEON && modelOf("describe") === REEL_NEON && modelOf("motion") === REEL_NEON && modelOf("judge") === REEL_NEON, "O Neon on every read");
ok(modelOf("depth") === REEL_DEPTH && modelOf("swaps") === REEL_SWAP && modelOf("cutout") === REEL_CUTOUT && modelOf("video") === REEL_VIDEO, "O the Atlas models");
ok(keys.includes(REEL_GATES.source) && keys.includes(REEL_GATES.pick), "O the gates are steps");
ok(def.inputs.find((i) => i.key === "resolution")?.default === "480p", "O 480p unless asked");
ok(def.inputs.find((i) => i.key === "takes")?.default === 1, "O one swap take unless asked (RL1d): no judge, three Neon calls a reel");
ok(RECIPES.reel.machine === "small-2x", "O a reel run asks for the 1 GB machine (its ffmpeg encodes)");

// ── W ──
const desc = fx("desc.txt");
const motion = fx("motion.txt");
ok(swapPrompt(ARIA_LOOK, desc) === fx("swap-prompt.txt"), "W the swap prompt = the batch's, byte for byte");
ok(videoPrompt(ARIA_LOOK, motion) === fx("video-prompt.txt"), "W the video prompt = the batch's, byte for byte");
ok(swapPrompt(readLook(undefined), desc) === fx("swap-prompt.txt") && videoPrompt(readLook({}), motion) === fx("video-prompt.txt"), "W no look = Aria's");
const other = readLook({ hair: "short and red", tattoos: "a small rose on her left wrist" });
ok(other.hairVideo === "short and red, in every frame", "W a hair line without its video form");
const v2 = videoPrompt(other, motion);
ok(v2.includes("Her hair is short and red, in every frame.") && v2.includes("Tattoos: a small rose on her left wrist;") && !v2.includes("dark black"), "W another look: its own words only");
ok(v2.replace("short and red, in every frame", ARIA_LOOK.hairVideo).replace("a small rose on her left wrist", ARIA_LOOK.tattoos) === fx("video-prompt.txt"), "W another look: nothing else changes");
ok(neonJudge(ARIA_LOOK, 2).includes("Images 3 to 4 are 2 takes") && neonJudge(ARIA_LOOK, 3).includes("Images 3 to 5 are 3 takes"), "W the judge counts the takes sent");
ok(motionCheck({ text: motion }).motion === motion.trim(), "W the batch's motion script passes the check");
throws(() => motionCheck({ text: "0.0-1.0 s: she waves." }), /Overall:/, "W a motion script without Overall:");
ok(descCheck({ text: desc }).description === desc.trim(), "W the batch's description passes the check");
throws(() => descCheck({ text: "too short" }), /too short/, "W a short description");

// ── S ──
const scene = JSON.stringify({ ...JSON.parse(fx("scene.json")), face: true, captions: [{ x0: 0.1, y0: 0.31, x1: 0.85, y1: 0.42 }] });
const sc = sceneCheck({ answer: "Here it is:\n```json\n" + scene + "\n```", width: 720, height: 1280, seconds: 11 });
ok(sc.t === 0.2 && sc.clipSeconds === 11 && Array.isArray(sc.changes) && (sc.changes as string[]).length === 4, `S the batch's scene: t ${sc.t}, ${sc.clipSeconds} s`);
ok(JSON.stringify(sc.box) === JSON.stringify({ x: 52, y: 377, w: 580, h: 181 }), `S the caption box ${JSON.stringify(sc.box)}`);
ok(sceneCheck({ answer: JSON.stringify({ t: 40, usable: true, people: 1, face: true }), width: 720, height: 1280, seconds: 30 }).t === 13.9, "S t stays inside the clip");
ok(sceneCheck({ answer: JSON.stringify({ t: 0, usable: true }), seconds: 1 }).clipSeconds === 2, "S at least 2 s");
throws(() => sceneCheck({ answer: JSON.stringify({ t: 1, usable: false, why: "a slideshow" }) }), /^Left out: a slideshow/, "S not usable");
throws(() => sceneCheck({ answer: JSON.stringify({ t: 1, usable: true, people: 2, why: "two girls" }) }), /^Left out: Neon counted 2 people/, "S two people");
throws(() => sceneCheck({ answer: JSON.stringify({ t: 1, usable: true, people: 1, face: false, why: "from behind" }) }), /^Left out: her face is not visible/, "S no face");
throws(() => sceneCheck({ answer: "no json" }), /^Left out: Neon's answer had no JSON/, "S no JSON");
ok(captionBox([], 720, 1280, 20) === null && captionBox([{ x0: 0.5, y0: 0.5, x1: 0.505, y1: 0.6 }], 720, 1280, 20) === null, "S no caption = no box");
ok(JSON.stringify(captionBox([{ x0: -1, y0: 0.9, x1: 2, y1: 1.5 }], 720, 1280, 20)) === JSON.stringify({ x: 0, y: 1132, w: 720, h: 148 }), "S a box clamped to the frame");
// the batch's own box for this reel ([x0, y0, w, h] = [79, 604, 572, 220]) → its filter, with the output label
const b = boxIn({ x: 79, y: 604, w: 572, h: 220 }, 720, 1280);
ok(JSON.stringify(b) === JSON.stringify({ x: 79, y: 604, w: 572, h: 220 }), "S boxIn keeps an even box");
ok(b !== null && blurFilter(b) === "[0:v]split[a][b];[b]crop=572:220:79:604,boxblur=lr=16:lp=3:cr=8:cp=3[bl];[a][bl]overlay=79:604[v]", "S the batch's blur");
ok(JSON.stringify(boxIn({ x: 700, y: 10, w: 101, h: 9 }, 720, 1280)) === JSON.stringify({ x: 700, y: 10, w: 20, h: 8 }), "S boxIn: clipped, even");
ok(boxIn({ x: 0, y: 0, w: 4, h: 100 }, 720, 1280) === null && boxIn(null, 720, 1280) === null, "S boxIn: too small / none");

// ── P ──
const U = ["https://s/1.png", "https://s/2.png"];
ok(pickTake({ urls: U, judge: '{"take": 2, "why": "closer face"}', sent: [1, 2] }).take === 2, "P Neon's take");
ok(pickTake({ urls: U, judge: '{"take": 2}', sent: [1, 2], pick: 1 }).by === "you", "P a person's pick wins");
ok(pickTake({ urls: [null, "https://s/2.png", "https://s/3.png"], judge: '{"take": 1}', sent: [2, 3] }).take === 2, "P Neon's number counts the takes sent");
ok(pickTake({ urls: U, judge: "no idea", sent: [1, 2] }).by === "first", "P no verdict: the first take");
ok(pickTake({ urls: [null, "https://s/2.png"], judge: null, sent: [2], pick: 1 }).take === 2, "P a pick of a failed take: the first that came back");
throws(() => pickTake({ urls: [null, null], sent: [] }), /Every swap take failed/, "P every take failed");

// ── E (the launcher's settings: .env.local's inline comments are not part of a value) ──
const { envValue } = (await import(new URL("./reels-run.mts", import.meta.url).href)) as { envValue: (raw: string) => string };
ok(envValue(" abc123 # the service key") === "abc123" && envValue('"a # b"  # note') === "a # b" && envValue("'x'") === "x", "E inline comments and quotes");
ok(envValue("https://x.example/a#b") === "https://x.example/a#b" && envValue("") === "", "E a # inside a value stays");
const { reelLabel, upTo } = (await import(new URL("./reels-run.mts", import.meta.url).href)) as {
  reelLabel: (u: string) => string;
  upTo: <E extends { usd: number; llmUsd: number; paidUsd: number; steps: { key: string; usd: number; kind: string }[]; text: string }>(e: E, order: string[], stop: string | null) => E;
};
ok(reelLabel("https://storage.ascensuslab.com/trends/profiles/instagram_hyerks/DUGb_lpjdil.mp4") === "DUGb_lpjdil · @hyerks" && reelLabel("https://storage.ascensuslab.com/trends/profiles/tiktok_more.alisaa/7706070901078478102.mp4") === "7706070901078478102 · @more.alisaa", "E a reel's label: its id and account");
const EST = { usd: 2.5, llmUsd: 0.2, paidUsd: 2.3, text: "", steps: [{ key: "trim", kind: "media", usd: 0 }, { key: "scene", kind: "llm", usd: 0.1 }, { key: "swaps", kind: "model", usd: 0.08 }, { key: "cutout", kind: "model", usd: 0.02 }, { key: "judge", kind: "llm", usd: 0.1 }, { key: "video", kind: "model", usd: 2.2 }] };
const ORDER = ["trim", "scene", "swaps", "judge", "cutout", "video"];
const cut = upTo(EST, ORDER, "cutout");
ok(cut.usd === 0.3 && cut.llmUsd === 0.2 && Math.abs(cut.paidUsd - 0.1) < 1e-9 && cut.steps.length === 5 && !cut.steps.some((x) => x.key === "video"), `E the estimate until the cut-out: $${cut.usd}`);
ok(upTo(EST, ORDER, null) === EST && upTo(EST, ORDER, "nope") === EST, "E no stop: the whole estimate");
ok(reelWorkflow().definition.steps.some((x) => x.key === "cutout") && keys.indexOf("cutout") < keys.indexOf("video"), "E the cut-out comes before Wan (--stop-after cutout renders nothing)");

// ── R ── the Reels page
{
  const U = (n: string) => `https://storage.ascensuslab.com/w/${n}.jpg`;
  const run = (over: Partial<RunLite> = {}): RunLite => ({ id: "r1", parentId: "b1", status: "paused", error: null, label: "DffDBMBI21b · @madison", resolution: "480p", reels: null, spent: 0.16, ...over });
  const done = (key: string, outputs: Record<string, unknown>): StepLite => ({ key, status: "done", outputs, error: null });
  const STEPS: StepLite[] = [done("keyframe", { url: U("kf") }), done("depth", { url: U("depth") }), done("picked", { url: U("swap") }), done("cutout", { url: U("cut") }), done("sceneCheck", { clipSeconds: 9 })];
  const c = cardOf(run(), STEPS, []);
  ok(c.stage === "check" && c.check === null && c.keyframe === U("kf") && c.swap === U("swap") && c.cutout === U("cut") && c.firstCutout === U("cut") && c.seconds === 9 && c.use === null, `R a reel paused after its cut-out is to check: ${JSON.stringify(c)}`);
  ok(cardOf(run(), STEPS.filter((x) => x.key !== "cutout"), []).stage === "working", "R paused before the cut-out = still working");
  ok(cardOf(run({ status: "queued" }), [], []).stage === "waiting" && cardOf(run({ status: "running" }), STEPS, []).stage === "rendering" && cardOf(run({ status: "done" }), [...STEPS, done("video", { url: "https://storage.ascensuslab.com/w/v.mp4" })], []).video === "https://storage.ascensuslab.com/w/v.mp4", "R queued = waiting, running after the cut-out = rendering, done = its video");
  const left = cardOf(run({ status: "failed", error: 'Step "sceneCheck": Left out: two people in the reel' }), [], []);
  ok(left.stage === "left-out" && left.error === "two people in the reel", `R a "Left out" reel is its own stage, its reason plain: ${left.error}`);
  ok(cardOf(run({ status: "failed", error: "Atlas said no" }), [], []).stage === "failed" && cleanReason('Step "describe": Neon\'s answer is too short') !== null, "R any other failure = failed");
  const tries: OutfitTry[] = [{ id: "o1", outfit: "a red dress", picture: null, status: "done", swap: U("o1s"), cutout: U("o1c"), error: null, at: "" }, { id: "o2", outfit: "jeans", picture: null, status: "running", swap: null, cutout: null, error: null, at: "" }];
  const kept = cardOf(run({ reels: { check: "ok", use: "o1" } }), STEPS, tries);
  ok(kept.swap === U("o1s") && kept.cutout === U("o1c") && kept.firstCutout === U("cut") && kept.use === "o1" && kept.check === "ok", "R the outfit kept is what the card (and the video) uses; the first stays");
  ok(cardOf(run({ reels: { use: "o2" } }), STEPS, tries).use === null, "R an outfit not finished is never in use");
  const applied = cardOf(run(), [...STEPS.filter((x) => x.key !== "picked" && x.key !== "cutout"), done("picked", { url: U("o1s"), first: U("swap") }), done("cutout", { url: U("o1c"), first: U("cut") })], []);
  ok(applied.firstSwap === U("swap") && applied.firstCutout === U("cut") && applied.cutout === U("o1c"), "R once put in at Make videos, the reel's own swap and cut-out stay readable as first");
  const cards = [cardOf(run({ reels: { check: "ok", use: "o1" } }), STEPS, [tries[0]]), cardOf(run({ id: "r2", reels: { check: "skip" } }), STEPS, []), { ...c, id: "r4" }, cardOf(run({ id: "r3", reels: { check: "ok" } }), STEPS, [tries[1]])];
  ok(toCheck(cards).length === 1 && readyForVideo(cards).map((x) => x.id).join() === "r1" && skipped(cards).length === 1, "R the counts: to check, ready (no outfit still being made), skipped");
  ok(batchLine(cards) === "1 to check · 2 OK · 1 skipped", `R the batch's line: ${batchLine(cards)}`);
  const P = reelPricesOf(["trim", "scene", "swaps", "judge", "cutout", "video"], { "480p": { steps: [{ key: "scene", usd: 0.03 }, { key: "swaps", usd: 0.034 }, { key: "judge", usd: 0.02 }, { key: "cutout", usd: 0.02 }, { key: "video", usd: 0.84 }] }, "720p": { steps: [{ key: "video", usd: 1.68 }] } }, 14);
  ok(P.cutout === 0.084 && P.outfit === 0.054 && P.perSecond["480p"] === 0.06 && P.perSecond["720p"] === 0.12, `R the prices (no judge with one take): ${JSON.stringify(P)}`);
  ok(Math.abs(videoPrice([kept, { ...c, seconds: null }], "720p", P, 14) - (9 + 14) * 0.12) < 1e-9, "R Wan's price = the clips' seconds (unknown = the longest) × the price a second");
  ok(moneyWords(0.084) === "8¢" && moneyWords(0.001) === "1¢" && moneyWords(2.76) === "$2.76" && moneyWords(0) === "$0", "R money in words");
  const SP = "Image 1 is a depth map. Her outfit is a grey hoodie. no text.";
  ok(outfitPrompt(SP, "  a red  dress. ", false) === `${SP} Her outfit: a red dress. She wears this outfit instead of the clothes described above.`, "R the outfit's words added to the reel's own swap prompt");
  ok(outfitPrompt(SP, "", true).endsWith("Image 5 shows only the outfit she wears: she wears it instead of the clothes described above, and nothing else of Image 5 appears.") && outfitPrompt(SP, "the jeans", true).includes("she wears (the jeans):"), "R an outfit picture is Image 5");
  ok(OUTFIT_MAX === 300, "R the outfit's words: at most 300");
  const ow = reelOutfitWorkflow();
  ok(ow.definition.steps.map((x) => x.key).join() === "swap,cutout" && !!RECIPES["reel-outfit"] && recipeForNewRun({ id: null, slug: "reel-outfit", version: 1 }) === RECIPES["reel-outfit"], "R the outfit workflow: a swap then a cut-out, its recipe registered");
  const h = readHandOff("?reels=ig:a,ig:b,ig:a&for=c1");
  ok(h?.ids.join() === "ig:a,ig:b" && h.forId === "c1" && readHandOff("?x=1") === null, "R the hand-off: the reels once each, the character");
}

if (fails.length) {
  console.log(`reels golden: ${pass} passed, ${fails.length} FAILED`);
  for (const f of fails) console.log(`  ✗ ${f}`);
  process.exit(1);
}
console.log(`reels golden: ${pass}/${pass} passed`);
