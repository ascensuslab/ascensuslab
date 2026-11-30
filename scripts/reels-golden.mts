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
//   B  backing "room" (RL2): Neon's plate check, the cut-out laid on the room (one opaque PNG; the hidden pixels gone)
//   E  the launcher's settings loader (scripts/reels-run.mts envValue): inline comments and quotes as dotenv reads them
//   npm run reels:golden        exit 0 = all passed; otherwise the failures, exit 1
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ARIA_LOOK, PLATE_PROMPT, readBacking, readLook, swapPrompt, videoPrompt, neonJudge } from "@/lib/reels/prompts";
import { REEL_CUTOUT, REEL_DEPTH, REEL_NEON, REEL_SWAP, REEL_VIDEO, REEL_GATES } from "@/lib/reels/definition";
import { reelWorkflow } from "@/lib/reels/workflow";
import { captionBox, descCheck, motionCheck, pickTake, plateOk, sceneCheck } from "@/lib/recipes/reel";
import { RECIPES, recipeForNewRun } from "@/lib/recipes";
import sharp from "sharp";
import { backingPng, blurFilter, boxIn } from "@/lib/workflows/nodes/media";
import { registry } from "@/lib/workflows/nodes";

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
const CALLED = ["trim", "scene", "sceneCheck", "keyframe", "describe", "descCheck", "clip", "motion", "motionCheck", "depth", "plate", "plateCheck", "plateOk", "swapPrompt", "swaps", "judge", "picked", "cutout", "backed", "videoPrompt", "video", "export"];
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
ok(modelOf("plate") === REEL_SWAP && modelOf("plateCheck") === REEL_NEON, "O the plate: Seedream, checked by Neon");
ok(def.inputs.find((i) => i.key === "backing")?.default === "cutout", "O the backing: the approved cut-out unless asked");
ok(modelOf("depth") === REEL_DEPTH && modelOf("swaps") === REEL_SWAP && modelOf("cutout") === REEL_CUTOUT && modelOf("video") === REEL_VIDEO, "O the Atlas models");
ok(keys.includes(REEL_GATES.source) && keys.includes(REEL_GATES.pick), "O the gates are steps");
ok(def.inputs.find((i) => i.key === "resolution")?.default === "480p", "O 480p unless asked");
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
const OLD_LINE = "@Image1 is a cut-out of her on a transparent background: it shows only her and her clothes, never the place.";
const ROOM_LINE = "@Image1 shows only her and her clothes, placed in the empty room of @Video1; take the place from @Video1.";
const vRoom = videoPrompt(ARIA_LOOK, motion, "room");
ok(videoPrompt(ARIA_LOOK, motion, "cutout") === fx("video-prompt.txt") && fx("video-prompt.txt").includes(OLD_LINE), "W backing cutout = the batch's prompt");
ok(vRoom.includes(ROOM_LINE + " The place is exactly the place of @Video1:") && !vRoom.includes("transparent") && vRoom.replace(ROOM_LINE, OLD_LINE) === fx("video-prompt.txt"), "W backing room: only @Image1's line changes");
const WHITE_LINE = "@Image1 is a cut-out of her on a plain white background: it shows only her and her clothes, never the place.";
ok(videoPrompt(ARIA_LOOK, motion, "white").replace(WHITE_LINE, OLD_LINE) === fx("video-prompt.txt") && videoPrompt(ARIA_LOOK, motion, "white").includes(WHITE_LINE + " The place is exactly"), "W backing white: only @Image1's line changes");
ok(readBacking("room") === "room" && readBacking("white") === "white" && readBacking(undefined) === "cutout" && readBacking("grey") === "cutout", "W readBacking");
ok(PLATE_PROMPT === "Remove the woman completely, and any captions, stickers or text. Show the same empty room behind her: the same walls, furniture, objects, colours, light and camera framing. Change nothing else. No people.", "W the plate prompt (= the Mac's)");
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

// ── B (backing room: the plate check, the cut-out laid on the room) ──
ok(plateOk({ answer: "No" }).empty === true && plateOk({ answer: " no." }).empty === true, "B Neon says no person: the room passes");
throws(() => plateOk({ answer: "Yes, a woman on the left" }), /^Left out: Neon still sees a person/, "B a person in the plate");
throws(() => plateOk({ answer: "" }), /^Left out/, "B no answer");
{
  // a 40×80 cut-out: a red 20×40 block, opaque in the middle, half see-through at its edge column; see-through
  // pixels hold a hidden "room" (green) as Bria's do. The plate: a blue 80×160 picture (2×, so it is scaled down).
  const W = 40, H = 80, px = Buffer.alloc(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4, inside = x >= 10 && x < 30 && y >= 20 && y < 60, edge = inside && x === 10;
    px.set(inside ? [255, 0, 0, edge ? 128 : 255] : [0, 255, 0, 0], i);
  }
  const cut = await sharp(px, { raw: { width: W, height: H, channels: 4 } }).png().toBuffer();
  const room = await sharp({ create: { width: 80, height: 160, channels: 3, background: { r: 0, g: 0, b: 255 } } }).png().toBuffer();
  const out = await backingPng(cut, room);
  const raw = await sharp(out.bytes).raw().toBuffer({ resolveWithObject: true });
  const at = (x: number, y: number) => Array.from(raw.data.subarray((y * W + x) * raw.info.channels, (y * W + x) * raw.info.channels + 3));
  ok(out.width === W && out.height === H && raw.info.channels === 3, `B one opaque picture at the cut-out's size (${out.width}×${out.height}, ${raw.info.channels} channels)`);
  ok(JSON.stringify(at(0, 0)) === "[0,0,255]" && JSON.stringify(at(39, 79)) === "[0,0,255]", `B outside her: the room, never the hidden pixels (${at(0, 0)})`);
  ok(JSON.stringify(at(20, 40)) === "[255,0,0]", `B her: as cut (${at(20, 40)})`);
  const e = at(10, 40);
  ok(e[0] > 100 && e[0] < 160 && e[1] === 0 && e[2] > 100 && e[2] < 160, `B her soft edge blends into the room (${e})`);
  const white = await sharp((await backingPng(cut, null)).bytes).raw().toBuffer({ resolveWithObject: true });
  ok(white.info.channels === 3 && JSON.stringify(Array.from(white.data.subarray(0, 3))) === "[255,255,255]" && white.data[(40 * W + 20) * 3] === 255 && white.data[(40 * W + 20) * 3 + 1] === 0, "B backing white: outside her plain white, her as cut");
  let refused = false;
  try { await backingPng(room, room); } catch (err) { refused = /no see-through/.test(String(err)); }
  ok(refused, "B a picture without alpha is refused");
}

// ── E (the launcher's settings: .env.local's inline comments are not part of a value) ──
const { envValue } = (await import(new URL("./reels-run.mts", import.meta.url).href)) as { envValue: (raw: string) => string };
ok(envValue(" abc123 # the service key") === "abc123" && envValue('"a # b"  # note') === "a # b" && envValue("'x'") === "x", "E inline comments and quotes");
ok(envValue("https://x.example/a#b") === "https://x.example/a#b" && envValue("") === "", "E a # inside a value stays");

if (fails.length) {
  console.log(`reels golden: ${pass} passed, ${fails.length} FAILED`);
  for (const f of fails) console.log(`  ✗ ${f}`);
  process.exit(1);
}
console.log(`reels golden: ${pass}/${pass} passed`);
