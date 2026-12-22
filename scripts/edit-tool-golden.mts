// The Edit tool (ED1, 2026-12-21 — src/lib/studio/edit.ts, src/lib/studio/tools.ts, src/lib/editedMediaModel.ts): the
// tool is one of the Studio's tools; the file in its bar and its saved edits read back; a stored file's generations row and
// name come out of its address. No network, no React.
//   npm run edit-tool:golden        exit 0 = all passed
import { EDIT_TRIES_MAX, EDIT_WORDS, editOn, editPic, editSourcePic, isEditEngine, isEditTry, readEditDraft, readEditTries } from "@/lib/studio/edit";
import { TOOL_KEYS, TOOL_NAME, TOOL_VERB, isBrowserTool, isToolEngine, toolId, toolKeyOf } from "@/lib/studio/tools";
import { editFileNameOf, generationRowOfUrl } from "@/lib/editedMediaModel";

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}\n  got  ${g}\n  want ${w}`);
  }
}

const S = "https://storage.example.com";
const ROW = "0f3c2a9e-1b7d-4c58-9a21-6d4e8f0b7c13";
const SESSION = "11111111-1111-4111-8111-111111111111";

// ── Edit is a tool ──
check("Edit is the sixth tool, after Draw", [TOOL_KEYS[TOOL_KEYS.length - 1], TOOL_KEYS.length], ["edit", 6]);
check("its engine id, its name, its button", [toolId("edit"), toolKeyOf("tool:edit"), isToolEngine("tool:edit"), TOOL_NAME.edit, TOOL_VERB.edit], ["tool:edit", "edit", true, "Edit", "Save as new"]);
check("a made-up tool is none; Edit's tries are kept in the browser (free, no run)", [toolKeyOf("tool:editor"), isBrowserTool("edit"), isBrowserTool("cutout")], [null, true, false]);

// ── the file in the bar ──
const pic = { url: `${S}/generations/u1/${ROW}/a.jpg`, kind: "image" as const, label: "Try 3", from: "Trending", off: true as const };
check("a picture goes in as it is (no tick, no extras)", editOn(pic), { v: 1, input: { url: pic.url, kind: "image", label: "Try 3", from: "Trending" } });
const vid = { url: `${S}/generations/u1/${ROW}/v.mp4`, kind: "video" as const, label: "Reel", from: "Saved", poster: `${S}/p.jpg` };
check("a video keeps its poster", editOn(vid).input?.poster, `${S}/p.jpg`);
check("nothing in = no file", editOn(null), { v: 1, input: null });
check("a kept draft reads back (picture and video)", [readEditDraft(editOn(pic)).input?.kind, readEditDraft(editOn(vid)).input?.kind, readEditDraft(editOn(vid)).input?.poster], ["image", "video", `${S}/p.jpg`]);
check("a kept draft with no address, or junk, is nothing to edit", [readEditDraft({ v: 1, input: { url: "blob:x", kind: "image" } }).input, readEditDraft("x").input, readEditDraft(null).input], [null, null, null]);

// ── the saved edits (tries) ──
const t = { id: "edit:abc", at: 5, url: `${S}/generations/u1/${ROW}/e.jpg`, kind: "image", row: ROW, folder: { id: "f1", path: "Aria/Generations" }, from: { url: pic.url, kind: "image", label: "Try 3", from: "Trending" }, session: SESSION };
check("a saved edit reads back whole", readEditTries([t]), [t]);
check("an edit with no row, no address, a wrong id or a bad session is dropped / cleaned", [
  readEditTries([{ ...t, row: undefined }]).length,
  readEditTries([{ ...t, url: "blob:x" }]).length,
  readEditTries([{ ...t, id: "draw:abc" }]).length,
  readEditTries([{ ...t, from: { url: "x" } }]).length,
  readEditTries([{ ...t, session: "nope" }])[0]?.session,
  readEditTries([{ ...t, folder: 5 }])[0]?.folder,
  readEditTries([{ ...t, kind: "gif" }])[0]?.kind,
], [0, 0, 0, 0, null, null, "image"]);
check("at most EDIT_TRIES_MAX are kept", readEditTries(Array.from({ length: EDIT_TRIES_MAX + 5 }, (_, i) => ({ ...t, id: `edit:${i}` }))).length, EDIT_TRIES_MAX);
check("isEditTry", [isEditTry("edit:1"), isEditTry("draw:1"), isEditTry("frame:1")], [true, false, false]);
const [et] = readEditTries([t]);
check("an edit as a picture for the bar, and its source (the original, not the edit)", [editPic(et, 4), editPic(et, null).from, editSourcePic(et)], [
  { url: t.url, kind: "image", label: "Edited", from: "Try 4" },
  "Edit",
  { url: pic.url, kind: "image", label: "Try 3", from: "Trending" },
]);

// ── a stored file's row and name ──
check("a generations file's row, any case, with or without a folder after it", [
  generationRowOfUrl(`${S}/generations/u1/${ROW}/a.jpg`),
  generationRowOfUrl(`${S}/generations/u1/${ROW.toUpperCase()}`),
  generationRowOfUrl(`${S}/generations/u1/${ROW}`),
], [ROW, ROW, ROW]);
check("another kind of key has no row", [generationRowOfUrl(`${S}/uploads/u1/${ROW}.jpg`), generationRowOfUrl(`${S}/generations/u1/not-a-uuid/a.jpg`)], [null, null]);
check("the file's name from its address (decoded, no query); a bare one gets a default", [
  editFileNameOf(`${S}/a/b%20c.png?x=1#y`, "image"),
  editFileNameOf(`${S}/`, "image"),
  editFileNameOf(`${S}/`, "video"),
], ["b c.png", "picture.jpg", "video.mp4"]);

// ── ED2: Edit is listed under Custom (the owner, 12-21: "i want custom engine editor instead"), its id stays tool:edit ──
{
  const { customRows, toolRows } = await import("@/components/studio/play/engineCustom");
  const row = customRows("image").find((r) => r.id === toolId("edit"));
  check("Edit is a Custom row of the Image Studio (the app's mark, ready, free) and no longer a Tools row", [row?.name, row?.tag, row?.price, row?.custom, row?.ready, toolRows().some((r) => r.id === "tool:edit"), toolRows("video").some((r) => r.id === "tool:edit")], ["Edit", EDIT_WORDS.tag, "Free", true, true, false, false]);
  // ED4 REPIN (2026-12-21, the owner: "show it at the bottom of custom engines always" + "a different icon … and different color"):
  // always the last row, after the Testing ones, on its own tile (sliders on the app's blue)
  check("not in the Video Studio's Custom; always the last row, after the Testing ones, on its own tile", [customRows("video").some((r) => r.id === "tool:edit"), customRows("image").map((r) => r.id), row?.tile], [false, ["custom:character-swap", "custom:describe", "custom:qwen21", "custom:carousel", "custom:krea2", "tool:edit"], "edit"]);
  check("isEditEngine: the tool's id alone", [isEditEngine("tool:edit"), isEditEngine("tool:draw"), isEditEngine("custom:edit"), isEditEngine(null)], [true, false, false, false]);
}

// ── BP1 (2026-12-21): the breast circles sit on the body-part detector's boxes (the owner: "did we improve the breasts
// detection? even when shes like on the side"; "we need detctors like this on everything") ──
{
  const { chestFromParts } = await import("@/components/lightbox/retouch/v2/detectSubject");
  const alpha = new Float32Array(100).fill(1); // a 10 × 10 matte, all her
  const box = (x0: number, y0: number, x1: number, y1: number, score = 0.8) => ({ kind: "breast" as const, score, x0, y0, x1, y1 });
  const r3 = (n: number) => Math.round(n * 1000) / 1000;
  const two = chestFromParts([box(0.3, 0.4, 0.4, 0.5), box(0.42, 0.41, 0.54, 0.51, 0.7)], alpha, 10, 10, 0.5, 0.3, 0.7, 0);
  check("two boxes: a circle on each breast (left to right), the boxes' middle height, 1.5 × their half size (warp radius = rx·0.72, ry·0.92)", [two?.leftCx, two?.rightCx, r3(two?.cy ?? 0), r3((two?.rx ?? 0) * 0.72), r3((two?.ry ?? 0) * 0.92)], [0.35, 0.48, 0.455, 0.083, 0.075]);
  const one = chestFromParts([box(0.3, 0.4, 0.4, 0.5)], alpha, 10, 10, 0.5, 0.3, 0.7, 1);
  check("one box (turned): the other circle one box-width toward the shoulders' middle; facing kept", [one?.leftCx, r3(one?.rightCx ?? 0), one?.facingSide], [0.35, 0.45, 1]);
  const out = new Float32Array(100); // no her anywhere
  check("no box, a box outside her, above her shoulders, below her hips or a weak one → the pose guess (null)", [
    chestFromParts(null, alpha, 10, 10, 0.5, 0.3, 0.7, 0), chestFromParts([], alpha, 10, 10, 0.5, 0.3, 0.7, 0),
    chestFromParts([box(0.3, 0.4, 0.4, 0.5)], out, 10, 10, 0.5, 0.3, 0.7, 0), chestFromParts([box(0.3, 0.1, 0.4, 0.2)], alpha, 10, 10, 0.5, 0.3, 0.7, 0),
    chestFromParts([box(0.3, 0.75, 0.4, 0.85)], alpha, 10, 10, 0.5, 0.3, 0.7, 0), chestFromParts([box(0.3, 0.4, 0.4, 0.5, 0.2)], alpha, 10, 10, 0.5, 0.3, 0.7, 0),
  ], [null, null, null, null, null, null]);
  const far = chestFromParts([box(0.3, 0.4, 0.4, 0.5), box(0.42, 0.62, 0.54, 0.72)], alpha, 10, 10, 0.5, 0.3, 0.9, 0);
  check("a second box far lower is not her other breast (one box's rule)", [far?.leftCx, r3(far?.rightCx ?? 0)], [0.35, 0.45]);
}

// ── BP2 (2026-12-21): Arms, Waist and Thighs fitted to her body-part map (FASHN + SCHP), trimmed to her cut-out (the owner:
// "everything needs to be super precise"; "dont we have like segmentation models on hugging face that are like super
// accurate??") ──
{
  const { armFromMap, waistFromMap, thighsFromMap, trimToCutout } = await import("@/components/lightbox/retouch/v2/partZones");
  const { PART } = await import("@/components/lightbox/retouch/v2/partMap");
  const { buildDisplacementField } = await import("@/components/lightbox/retouch/v2/warpEngine");
  const { createEmptyRecipe } = await import("@/components/lightbox/retouch/v2/types");
  const r3 = (n: number) => Math.round(n * 1000) / 1000;
  // a 200 × 400 map (aspect 0.5): paint(id, x0, x1, y0, y1) in 0..1 picture units
  const W = 200;
  const H = 400;
  const blank = () => ({ w: W, h: H, data: new Uint8Array(W * H) });
  const paint = (m: { data: Uint8Array }, id: number, x0: number, x1: number, y0: number, y1: number) => {
    for (let y = Math.round(y0 * H); y < Math.round(y1 * H); y++) for (let x = Math.round(x0 * W); x < Math.round(x1 * W); x++) m.data[y * W + x] = id;
  };
  // an upright arm 0.08 wide (0.04 tall-units at aspect 0.5) whose pose line runs 0.02 off its middle
  const am = blank();
  paint(am, PART.upperArm, 0.28, 0.36, 0.2, 0.6);
  paint(am, PART.torso, 0.4, 0.7, 0.2, 0.6);
  const wide = { x0: 0.3, y0: 0.2, x1: 0.3, y1: 0.6, r: 0.06 };
  const arm = armFromMap(wide, am, 0.5);
  check("Arms: the capsule moves onto her arm's middle, radius = her arm's half thickness (height units), fit; the torso beside it is not arm", [r3(arm.x0), r3(arm.x1), r3(arm.r), arm.fit], [0.32, 0.32, 0.02, true]);
  check("Arms: never wider than the pose zone; no arm pixels → the pose zone as it was", [armFromMap({ ...wide, r: 0.012 }, am, 0.5).r, armFromMap(wide, blank(), 0.5)], [0.012, wide]);
  // a torso 0.2 wide at the waist line with an arm hanging against it
  const wm = blank();
  paint(wm, PART.torso, 0.4, 0.6, 0.3, 0.7);
  paint(wm, PART.upperArm, 0.6, 0.66, 0.3, 0.7);
  const waist = { cx: 0.53, cy: 0.5, rx: 0.15, ry: 0.06 };
  const wf = waistFromMap(waist, wm, 0, 1);
  check("Waist: her torso's middle and half width × 1.15 (the arm beside her is not waist); height kept", [r3(wf.cx), r3(wf.rx), wf.cy, wf.ry], [0.5, 0.115, 0.5, 0.06]);
  const hidden = blank();
  paint(hidden, PART.torso, 0.45, 0.5, 0.3, 0.7);
  check("Waist: a torso read under 40 % of the pose width (hidden behind a hand) or not found → the pose zone", [waistFromMap(waist, hidden, 0, 1), waistFromMap(waist, blank(), 0, 1)], [waist, waist]);
  // two thighs touching: one run of thigh pixels 0.3 → 0.7
  const tm = blank();
  paint(tm, PART.upperLeg, 0.3, 0.7, 0.55, 0.85);
  const th = thighsFromMap({ left: { cx: 0.62, cy: 0.7, rx: 0.09, ry: 0.12 }, right: { cx: 0.42, cy: 0.7, rx: 0.09, ry: 0.12 } }, tm);
  check("Thighs touching: the run is split halfway between the pose thighs (0.52); each its own middle and half width × 1.15; height kept", [r3(th.left!.cx), r3(th.left!.rx), r3(th.right!.cx), r3(th.right!.rx), th.left!.cy, th.left!.ry], [0.61, 0.104, 0.413, 0.129, 0.7, 0.12]);
  // a parser's "lower leg" patch inside the pose thigh's rows is still her thigh
  const blob = blank();
  paint(blob, PART.upperLeg, 0.3, 0.7, 0.55, 0.85);
  paint(blob, PART.lowerLeg, 0.55, 0.65, 0.6, 0.8);
  const tb = thighsFromMap({ left: { cx: 0.62, cy: 0.7, rx: 0.09, ry: 0.12 }, right: { cx: 0.42, cy: 0.7, rx: 0.09, ry: 0.12 } }, blob);
  check("Thighs: a patch read as lower leg inside the hip → knee rows does not cut the thigh", [r3(tb.left!.cx), r3(tb.left!.rx)], [0.61, 0.104]);
  // FASHN + SCHP merged (SCHP's ids): FASHN says where she is and, on skin, which part; SCHP under clothes
  const { mergePartMaps, FASHN } = await import("@/components/lightbox/retouch/v2/partMap");
  const one = (ids: number[]) => ({ w: ids.length, h: 1, data: new Uint8Array(ids) });
  const f = one([FASHN.arms, FASHN.arms, FASHN.top, FASHN.dress, FASHN.background, FASHN.legs, FASHN.hair, FASHN.hands, FASHN.pants]);
  const sc = one([PART.lowerArm, PART.torso, PART.upperArm, PART.background, PART.torso, PART.lowerLeg, PART.background, PART.background, PART.background]);
  check("merge: bare arm = SCHP's upper / lower split; a sleeve = SCHP's arm; a dress SCHP missed = torso; FASHN's background wins; legs split by SCHP; hair = head; hands = forearm; pants SCHP missed = thigh", [...mergePartMaps(sc, f)!.data], [PART.lowerArm, PART.upperArm, PART.upperArm, PART.torso, PART.background, PART.lowerLeg, PART.head, PART.lowerArm, PART.upperLeg]);
  check("merge: one model alone still gives a map; none → null", [mergePartMaps(sc, null) === sc, mergePartMaps(null, f)?.data[0], mergePartMaps(null, null)], [true, PART.upperArm, null]);
  // hips: her torso + thighs at the hip line, a hand resting on her hip left out
  const { hipsFromMap, chestFromMap } = await import("@/components/lightbox/retouch/v2/partZones");
  const hm = blank();
  paint(hm, PART.torso, 0.35, 0.65, 0.5, 0.7);
  paint(hm, PART.lowerArm, 0.65, 0.75, 0.55, 0.65);
  const hips0 = { cx: 0.55, cy: 0.6, rx: 0.26, ry: 0.1, backBias: 0 };
  const hf = hipsFromMap(hips0, hm, null, "front");
  check("Hips: her torso's middle and half width × 1.18 at the hip line (the hand on her hip is not hip); height kept", [r3(hf.cx), r3(hf.rx), hf.cy, hf.backBias], [0.5, 0.177, 0.6, 0]);
  check("Hips: a turned view takes its lean from the butt box; a hidden hip keeps the pose zone", [r3(hipsFromMap(hips0, hm, { x0: 0.55, x1: 0.65 }, "side").backBias), hipsFromMap(hips0, blank(), null, "front")], [0.667, hips0]);
  // breasts: the detector's box cut to her body; BP1's circle size kept
  const cm = blank();
  paint(cm, PART.torso, 0.3, 0.6, 0.3, 0.5);
  const bx = (x0: number, x1: number) => ({ kind: "breast" as const, score: 0.8, x0, y0: 0.35, x1, y1: 0.45 });
  const an = {
    width: 200, height: 400, maskW: 10, maskH: 10, alpha: new Float32Array(100).fill(1), view: "front",
    shoulders: { y: 0.28, leftX: 0.3, rightX: 0.6, width: 0.3 }, legsBand: { hipY: 0.7, footY: 0.98 },
    chest: { cx: 0.5, cy: 0.4, rx: 0.2, ry: 0.1, leftCx: 0.4, rightCx: 0.6, facingSide: 0 },
    parts: [bx(0.32, 0.44), bx(0.5, 0.7)],
  } as unknown as Parameters<typeof chestFromMap>[0];
  const ch = chestFromMap(an, cm);
  check("Breasts: a box reaching past her outline is cut to her body (the right circle moves in); BP1's size kept", [r3(ch!.leftCx), r3(ch!.rightCx), ch!.rx, ch!.ry], [0.38, 0.55, 0.2, 0.1]);
  // trimmed to her cut-out: a 2 × 1 matte, her on the left half only
  const tr = trimToCutout({ w: 4, h: 1, data: new Uint8Array([PART.torso, PART.torso, PART.torso, PART.torso]) }, new Float32Array([1, 0]), 2, 1);
  check("the map counts only inside her cut-out (alpha ≥ 0.5)", [...tr.data], [PART.torso, PART.torso, PART.background, PART.background]);
  // the fitted arm in the warp: the whole arm moves (0.9 at its edge), her chest 3 radii away does not; the wide pose arm moved it
  const fieldAt = (a: { x0: number; y0: number; x1: number; y1: number; r: number; fit?: boolean }, u: number) => {
    const rec = createEmptyRecipe();
    rec.body.arms = -100;
    const an = { hasPose: true, arms: { left: a, right: null }, thighs: { left: null, right: null } } as unknown as Parameters<typeof buildDisplacementField>[1];
    const f = buildDisplacementField(rec, an, 1000, 1000, 101);
    const x = Math.round(u * (f.w - 1));
    const y = Math.round(0.5 * (f.h - 1));
    return f.data[(y * f.w + x) * 2];
  };
  const fitArm = { x0: 0.5, y0: 0.3, x1: 0.5, y1: 0.7, r: 0.03, fit: true };
  check("warp: a fitted arm moves its edge like the pose capsule did (≈ 0.9 × the full squeeze), nothing 3 r away; the wide pose arm reached it", [r3(fieldAt(fitArm, 0.53) / (0.03 * 0.42)), fieldAt(fitArm, 0.59), Math.abs(fieldAt({ ...fitArm, r: 0.1, fit: false }, 0.59)) > 0.01], [0.896, 0, true]);
}

// ── BP4 (2026-12-22): the head box round all her hair, and the strip of real background beside her outline ──
{
  const { headFromMap } = await import("@/components/lightbox/retouch/v2/partZones");
  const { PART } = await import("@/components/lightbox/retouch/v2/partMap");
  const { distanceInside, holeAround, layRim, rimMap } = await import("@/components/lightbox/retouch/v2/rimFill");
  const r3 = (n: number) => Math.round(n * 1000) / 1000;
  const W = 200;
  const H = 400;
  const map = () => ({ w: W, h: H, data: new Uint8Array(W * H) });
  const paint = (m: { data: Uint8Array }, id: number, x0: number, x1: number, y0: number, y1: number) => {
    for (let y = Math.round(y0 * H); y < Math.round(y1 * H); y++) for (let x = Math.round(x0 * W); x < Math.round(x1 * W); x++) m.data[y * W + x] = id;
  };
  const head = { cx: 0.6, cy: 0.2, rx: 0.1, ry: 0.06, chinY: 0.26, boxLeft: 0.48, boxRight: 0.72, boxTop: 0.12, neckEnd: 0.32, hairMinX: 0.5, hairMaxX: 0.7, hairMinY: 0.13, hairMaxY: 0.28 };
  // a turned head: her hair reaches back to 0.3; someone else's head stands apart at 0.85
  const hm = map();
  paint(hm, PART.head, 0.3, 0.7, 0.1, 0.35);
  paint(hm, PART.head, 0.85, 0.95, 0.1, 0.3);
  const hf = headFromMap(head, hm);
  check("Head: the box takes in all her hair (not another head beside her), never shrinks; chin, middle and neck kept", [r3(hf.boxLeft), hf.boxRight, r3(hf.boxTop), hf.cutTop, hf.chinY, hf.cx, hf.neckEnd], [0.292, 0.72, 0.092, false, 0.26, 0.6, 0.32]);
  const cut = map();
  paint(cut, PART.head, 0.5, 0.7, 0, 0.3);
  check("Head: one the picture's top cuts says so; nothing found on her face keeps the pose box", [headFromMap(head, cut).cutTop, headFromMap(head, map())], [true, head]);

  // a 40 × 20 strip: her in columns 10..29 → the exact distance to the background
  const w = 40;
  const h = 20;
  const her = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 10; x < 30; x++) her[y * w + x] = 1;
  const d = distanceInside(her, w, h);
  check("the distance to the background is exact; 0 outside her", [d[5 * w + 9], d[5 * w + 10], d[5 * w + 19], d[5 * w + 29]], [0, 1, 10, 1]);
  // two parts of her with a 7 px gap (columns 10..16): the ring would swallow it, its middle stays background
  const two = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) two[y * w + x] = (x >= 3 && x < 10) || (x >= 17 && x < 30) ? 1 : 0;
  const hole = holeAround(two, w, h, 5);
  check("a narrow gap keeps its middle; beside open background the whole ring is filled", [hole[5 * w + 10], hole[5 * w + 13], hole[5 * w + 16], hole[5 * w + 30], hole[5 * w + 34], hole[5 * w + 35]], [1, 0, 1, 1, 1, 0]);
  // a plain grey gap 6 px wide in a 400 px picture, MI-GAN's fill blue: the grey goes on; far from any gap the blue stays
  const GW = 400;
  const GH = 60;
  const g = new Uint8Array(GW * GH);
  const px = new Uint8ClampedArray(GW * GH * 4);
  const blue = new Uint8ClampedArray(GW * GH * 4);
  for (let y = 0; y < GH; y++) {
    for (let x = 0; x < GW; x++) {
      const i = y * GW + x;
      const inGap = x >= 100 && x < 106;
      g[i] = (x >= 40 && x < 260 && !inGap) ? 1 : 0;
      px.set([110, 112, 108, 255], i * 4);
      blue.set([20, 90, 140, 255], i * 4);
    }
  }
  const m = rimMap(g, px, blue, GW, GH);
  const plate = Uint8ClampedArray.from(blue);
  layRim(plate, px, GW, GH, m);
  const at = (x: number) => [...plate.slice((30 * GW + x) * 4, (30 * GW + x) * 4 + 3)];
  check("a plain gap's own background goes on beside it; at her open side and deep behind her MI-GAN's fill stays", [at(108), at(256), at(180)], [[110, 112, 108], [20, 90, 140], [20, 90, 140]]);
}

// ── BP5 + SP1 (2026-12-22): the squares LaMa fills her place from, and whether a map from the graphics chip lies on her ──
{
  const { boxOf, fillTiles } = await import("@/components/lightbox/retouch/v2/fillTiles");
  const { mapOnMatte, PART } = await import("@/components/lightbox/retouch/v2/partMap");
  const mark = new Uint8Array(20 * 10);
  mark[3 * 20 + 4] = 1;
  mark[7 * 20 + 15] = 1;
  check("the hole's box; nothing marked is no box", [boxOf(mark, 20, 10), boxOf(new Uint8Array(200), 20, 10)], [{ x0: 4, y0: 3, x1: 16, y1: 8 }, null]);

  const W = 896;
  const H = 1600;
  const holes = [
    { x0: 100, y0: 200, x1: 800, y1: 1600 }, // standing, cut at the knees
    { x0: 0, y0: 0, x1: 896, y1: 1600 }, // the whole picture
    { x0: 400, y0: 300, x1: 520, y1: 420 }, // far away
  ];
  const covers = holes.map((b) => {
    const tiles = fillTiles(b, W, H);
    const inside = tiles.every((t) => t.x >= 0 && t.y >= 0 && t.x + t.side <= W && t.y + t.side <= H);
    let all = true;
    for (let y = b.y0; y < b.y1; y += 20) for (let x = b.x0; x < b.x1; x += 20) if (!tiles.some((t) => x >= t.x && x < t.x + t.side && y >= t.y && y < t.y + t.side)) all = false;
    return [tiles.length, inside, all, tiles.every((t, i) => !i || t.y >= tiles[i - 1].y)];
  });
  check("at most three squares, inside the picture, over the whole hole, from her head down", covers, [[2, true, true, true], [3, true, true, true], [1, true, true, true]]);
  check("she is small: the square stays close to her, so the fill stays sharp", fillTiles(holes[2], W, H)[0].side, 493);

  const map = { w: 10, h: 10, data: new Uint8Array(100) };
  const alpha = new Float32Array(20 * 20);
  for (let y = 0; y < 10; y++) for (let x = 2; x < 6; x++) map.data[y * 10 + x] = PART.torso;
  for (let y = 0; y < 20; y++) for (let x = 4; x < 12; x++) alpha[y * 20 + x] = 1;
  const off = { ...map, data: new Uint8Array(100).fill(PART.torso) };
  check("a map on her matte scores 1; one that calls everything her scores her share of the picture", [mapOnMatte(map, alpha, 20, 20), mapOnMatte(off, alpha, 20, 20)], [1, 0.4]);
}

// ── SF1 (2026-12-22): only what shows is filled sharp, and the models share one memory limit ──
{
  const { fillTiles, pasteBox, squaresFor, uncovered } = await import("@/components/lightbox/retouch/v2/fillTiles");
  const { fitsBudget } = await import("@/components/lightbox/retouch/v2/modelWorker");
  const w = 90;
  const h = 160;
  // she stands in the middle, 40 wide, from row 20 down; the matte is the hole itself
  const hole = new Uint8Array(w * h);
  const alpha = new Float32Array(w * h);
  for (let y = 20; y < h; y++) for (let x = 25; x < 65; x++) alpha[y * w + x] = hole[y * w + x] = 1;
  const field = { w, h, data: new Float32Array(w * h * 2) };
  const count = (m: Uint8Array) => m.reduce((a, b) => a + b, 0);
  check("nothing moved shows nothing", count(uncovered(hole, w, h, field, alpha, w, h)), 0);
  // her right edge moves in by 5 px in rows 30..50: a pixel there shows what is 5 px further right
  for (let y = 30; y < 50; y++) for (let x = 55; x < 65; x++) field.data[(y * w + x) * 2] = 5 / w;
  const shows = uncovered(hole, w, h, field, alpha, w, h);
  check("what she leaves at one edge shows, nothing else", [count(shows), shows[40 * w + 62], shows[40 * w + 57], shows[100 * w + 62]], [100, 1, 0, 0]);
  const tiles = fillTiles({ x0: 25, y0: 20, x1: 65, y1: h }, w, h);
  const boxes = tiles.map((t) => pasteBox(t, tiles, w, h));
  check("only her head's square is made for it, and never twice", [tiles.length, squaresFor(shows, w, h, boxes, new Set()), squaresFor(shows, w, h, boxes, new Set([0]))], [3, [0], []]);
  check("everything shows: every square, from her head down", squaresFor(hole, w, h, boxes, new Set()), [0, 1, 2]);
  check("the squares' pastes leave no hole pixel out", count(hole.map((v, i) => (v && !boxes.some((b) => (i % w) + 0.5 >= b.x0 && (i % w) + 0.5 < b.x1 && Math.floor(i / w) + 0.5 >= b.y0 && Math.floor(i / w) + 0.5 < b.y1) ? 1 : 0))), 0);
  check("the two outline models fit side by side, the sharp fill only alone", [fitsBudget([50, 290], 480, 850), fitsBudget([50], 1150, 850), fitsBudget([], 1150, 850), fitsBudget([290], 480, 500)], [true, false, true, false]);
}

// ── BP6 (2026-12-22): a head the picture's top cuts shrinks towards that edge, in proportion ──
{
  const { buildDisplacementField, cutHeadLift } = await import("@/components/lightbox/retouch/v2/warpEngine");
  const { createEmptyRecipe } = await import("@/components/lightbox/retouch/v2/types");
  const r3 = (n: number) => Math.round(n * 1000) / 1000;
  const head = { cx: 0.5, cy: 0.12, rx: 0.1, ry: 0.12, chinY: 0.25, boxLeft: 0.38, boxRight: 0.62, boxTop: 0, neckEnd: 0.32, hairMinX: 0.4, hairMaxX: 0.6, hairMinY: 0, hairMaxY: 0.28, cutTop: true };
  const lift = cutHeadLift(-50, head, true)!;
  const s = 1 - 0.27 / 2;
  check("Cut head: the cut stays at the edge, the chin comes up to s times its height, the bottom edge stays", [lift(0), r3(0.25 * s + lift(0.25 * s)), r3(lift(1))], [0, 0.25, 0]);
  check("only a cut head that gets smaller: whole, bigger, untouched and headless are left alone", [cutHeadLift(-50, { ...head, cutTop: false }, true), cutHeadLift(50, head, true), cutHeadLift(0, head, true), cutHeadLift(-50, null, true)], [null, null, null, null]);
  const rec = createEmptyRecipe();
  rec.body.head = -50;
  const f = buildDisplacementField(rec, { hasPose: true, head } as unknown as Parameters<typeof buildDisplacementField>[1], 1000, 1000, 201);
  const at = (u: number, v: number) => {
    const i = (Math.round(v * 200) * f.w + Math.round(u * 200)) * 2;
    return [f.data[i], f.data[i + 1]];
  };
  const [du] = at(0.58, 0.1);
  const [, dv] = at(0.5, 0.1);
  check("in her head it is as much narrower as it is shorter", [r3(du / 0.08), r3(dv / 0.1)], [r3(1 / s - 1), r3(1 / s - 1)]);
}

// ── DV1 (2026-12-22): "Show detected" — her parts in colours, one per slider, with their names beside her ──
{
  const { detectedView, paintView, placeLabels, viewIds, chipWidth, VIEW_PARTS } = await import("@/components/lightbox/retouch/v2/partView");
  const { dropLoosePatches, PART } = await import("@/components/lightbox/retouch/v2/partMap");
  const { sliderFill } = await import("@/components/lightbox/retouch/sliderFill");
  type Analysis = Parameters<typeof viewIds>[0];
  const w = 100;
  const h = 200;
  const data = new Uint8Array(w * h);
  const box = (d: Uint8Array, x0: number, y0: number, x1: number, y1: number, id: number) => {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) d[y * w + x] = id;
  };
  box(data, 40, 10, 60, 40, PART.head);
  box(data, 30, 40, 70, 110, PART.torso);
  box(data, 18, 44, 30, 110, PART.upperArm);
  box(data, 30, 110, 70, 160, PART.upperLeg);
  box(data, 30, 160, 70, 195, PART.lowerLeg);
  const alpha = new Float32Array(w * h);
  data.forEach((p, i) => (alpha[i] = p ? 1 : 0));
  const a = {
    width: 1000, height: 2000, maskW: w, maskH: h, alpha, view: "front", hasPose: true,
    head: null, arms: { left: null, right: null }, thighs: { left: null, right: null }, legsBand: null,
    chest: { cx: 0.5, cy: 0.35, rx: 0.2, ry: 0.05, leftCx: 0.42, rightCx: 0.58, facingSide: 0 },
    waist: { cx: 0.5, cy: 0.45, rx: 0.2, ry: 0.04 },
    hips: { cx: 0.5, cy: 0.57, rx: 0.25, ry: 0.06, backBias: 0 },
    shoulders: { y: 0.25, leftX: 0.28, rightX: 0.72, width: 0.44 },
    neckBand: { chinY: 0.2, shoulderY: 0.25, cx: 0.5, rx: 0.08 },
    parts: [
      { kind: "breast", score: 0.8, x0: 0.34, y0: 0.31, x1: 0.5, y1: 0.39 },
      { kind: "breast", score: 0.8, x0: 0.5, y0: 0.31, x1: 0.66, y1: 0.39 },
      { kind: "belly", score: 0.8, x0: 0.4, y0: 0.4, x1: 0.6, y1: 0.5 },
    ],
  } as unknown as Analysis;
  const map = { w, h, data };
  const ids = viewIds(a, map);
  const name = (x: number, y: number) => VIEW_PARTS[ids.data[y * w + x] - 1]?.key ?? null;
  check(
    "each part of her is the slider that moves it",
    [name(50, 20), name(50, 41), name(35, 50), name(42, 70), name(58, 70), name(50, 90), name(50, 108), name(50, 112), name(50, 150), name(50, 180), name(22, 90), name(5, 5)],
    ["head", "neck", "shoulders", "breasts", "breasts", "waist", "buttHips", "buttHips", "thighs", "legs", "arms", null],
  );
  const view = detectedView(a, map, 400);
  check("drawn larger, the same parts; each has a mark, only the sliver of neck has none", [view.w, view.h, VIEW_PARTS[view.ids[50 * 200 + 100] - 1].key, VIEW_PARTS.map((p) => p.key).filter((k) => !view.marks.some((m) => m.key === k))], [200, 400, "head", ["neck"]]);
  check("a mark lies inside its part", view.marks.every((m) => VIEW_PARTS[ids.data[Math.floor(m.v * h) * w + Math.floor(m.u * w)] - 1].key === m.key), true);
  const cover = (px: Uint8Array, x: number, y: number) => px[(y * view.w + x) * 4 + 3];
  const all = paintView(view);
  const waist = paintView(view, "waist");
  check("nothing on the background; the pointed slider's part stands out, the others step back", [cover(all, 5, 5), cover(waist, 100, 180) > cover(all, 100, 180), cover(waist, 100, 320) < cover(all, 100, 320)], [0, true, true]);
  const labels = placeLabels(view, 300, 600);
  const clear = labels.every((l, i) => labels.every((m, j) => i === j || l.side !== m.side || Math.abs(l.y - m.y) >= 26));
  const within = labels.every((l) => (l.side === "left" ? l.x - chipWidth(l.label) >= 0 : l.x + chipWidth(l.label) <= 300) && l.y >= 11 && l.y <= 589);
  check("the names stand on the picture, none on top of another, on both sides of her", [labels.length, clear, within, new Set(labels.map((l) => l.side)).size], [8, true, true, 2]);

  const loose = { w, h, data: new Uint8Array(data) };
  box(loose.data, 45, 120, 55, 130, PART.lowerLeg); // a "lower leg" in the middle of her thighs
  box(loose.data, 45, 90, 52, 95, PART.lowerArm); // a hand on her belly
  const cleaned = dropLoosePatches(loose);
  check("a loose patch of leg takes the part around it; a hand on her belly and her real lower legs stay", [cleaned.data[125 * w + 50], cleaned.data[92 * w + 48], cleaned.data[180 * w + 50]], [PART.upperLeg, PART.lowerArm, PART.lowerLeg]);
  check("a slider's ink runs from its rest to its knob", [sliderFill(-60), sliderFill(50), sliderFill(0), sliderFill(30, 0), sliderFill(5, 5, 40)], [{ "--a": "20%", "--b": "50%" }, { "--a": "50%", "--b": "75%" }, { "--a": "50%", "--b": "50%" }, { "--a": "0%", "--b": "30%" }, { "--a": "0%", "--b": "0%" }]);
}

// ── MF1 (2026-12-22): the mesh's points on her outline, and a point carries the picture under it ──
{
  const { cageMover, cageRest, carryCage, fitCage, fitDrawn, makeCage } = await import("@/components/lightbox/retouch/v2/meshCage");
  const { buildDisplacementField, shownFrom } = await import("@/components/lightbox/retouch/v2/warpEngine");
  const { createEmptyRecipe } = await import("@/components/lightbox/retouch/v2/types");
  const { PART } = await import("@/components/lightbox/retouch/v2/partMap");
  type Analysis = NonNullable<Parameters<typeof fitCage>[1]>;
  const r2 = (n: number) => Math.round(n * 100) / 100;
  // her trunk is an hourglass: 0.6 wide at the top and the bottom, 0.4 at the waist (v = 0.5)
  const w = 200;
  const h = 400;
  const data = new Uint8Array(w * h);
  const half = (v: number) => 0.2 + 0.1 * Math.min(1, Math.abs(v - 0.5) / 0.15);
  for (let y = 40; y < 380; y++) for (let x = 0; x < w; x++) if (Math.abs((x + 0.5) / w - 0.5) < half((y + 0.5) / h)) data[y * w + x] = PART.torso;
  const map = { w, h, data };
  const a = { width: 1000, height: 2000, maskW: 0, maskH: 0, alpha: null, waist: { cx: 0.5, cy: 0.52, rx: 0.2, ry: 0.08 }, chest: null, hips: null, head: null, thighs: { left: null, right: null }, shoulders: null, neckBand: null } as unknown as Analysis;
  const waist = fitCage("waist", a, map)!;
  const at = (c: number, r: number, cage = waist) => cageRest(cage, c, r).map(r2);
  // half a step of the row search
  const within = (got: number[], want: number[]) => got.every((g, i) => Math.abs(g - want[i]) < 0.015);
  check("the waist's middle points stand on her edges at its narrowest line", [within(at(1, 2), [0.3, 0.5]), within(at(2, 2), [0.5, 0.5]), within(at(3, 2), [0.7, 0.5])], [true, true, true]);
  check("the rows above and below follow her outline out", [at(1, 1)[0] < 0.27, at(3, 3)[0] > 0.73, waist.x0 < 0.2, waist.x1 > 0.8], [true, true, true, true]);
  check("a part her map does not show has no fitted box", [fitCage("head", a, map), fitCage("thighs", a, map)], [null, null]);

  const rec = createEmptyRecipe();
  const pull = structuredClone(waist);
  pull.offsets[2 * 5 + 1] = [0.05, 0]; // her left edge in by 5 % of the picture
  rec.cages = [pull];
  const near = (got: [number, number], want: [number, number]) => Math.hypot(got[0] - want[0], got[1] - want[1]) < 0.004;
  const field = buildDisplacementField(rec, a, 1000, 2000, 201);
  const from = shownFrom(field);
  const [lx, ly] = cageRest(waist, 1, 2);
  check("a pulled point carries what lay under it; the points beside it hold; nothing moves at the box's border", [near(from(lx + 0.05, ly), [lx, ly]), near(from(...cageRest(waist, 2, 2)), cageRest(waist, 2, 2)), near(from(...cageRest(waist, 1, 1)), cageRest(waist, 1, 1)), cageMover(pull)(waist.x0 + 1e-9, ly)[0] < 1e-6], [true, true, true, true]);
  const even = makeCage("Region", 0.2, 0.2, 0.8, 0.8);
  even.offsets[2 * 5 + 2] = [0.04, -0.03];
  const move = cageMover(even);
  check("the same in an even box", [move(0.5, 0.5).map(r2), move(0.65, 0.5).map(r2), move(0.5, 0.35).map(r2)], [[0.04, -0.03], [0, 0], [0, 0]]);

  const again = carryCage(waist, from);
  check("a box laid after an edit stands on her as she looks now", [within([cageRest(again, 1, 2)[0]], [0.35]), within([cageRest(again, 3, 2)[0]], [0.7])], [true, true]);
  const drawn = fitDrawn(0.55, 0.3, 0.95, 0.7, a, map);
  const inside = fitDrawn(0.35, 0.4, 0.65, 0.6, a, map);
  check("a drawn box puts its middle points on the edge that runs through it, and is named by what it covers; inside her it stays even", [r2(cageRest(drawn, 2, 2)[0]), drawn.label, inside.xs === undefined, inside.label], [0.7, "Waist", true, "Waist"]);
}

// ── HT1 (2026-12-22): Height makes one band of the picture shorter or taller ──
{
  const { BAND_MIN, dragBand, heightBand, heightMap, moveBand, zonesThrough } = await import("@/components/lightbox/retouch/v2/heightMap");
  const { createEmptyRecipe } = await import("@/components/lightbox/retouch/v2/types");
  type Analysis = Parameters<typeof heightBand>[0];
  const r3 = (n: number) => Math.round(n * 1000) / 1000;
  const her = { hasPose: true, legsBand: { hipY: 0.5, footY: 0.9 }, waist: { cx: 0.5, cy: 0.42, rx: 0.1, ry: 0.05 }, chest: null, head: null } as unknown as Analysis;
  const cut = { ...her, legsBand: null } as Analysis;
  check("the band until he drags his own: her legs; to the picture's end when they are cut; under her waist without legs", [heightBand(her).map(r3), heightBand({ ...her, legsBand: { hipY: 0.5, footY: 0.99 } } as Analysis).map(r3), heightBand(cut).map(r3)], [[0.532, 0.9], [0.54, 1], [0.42, 1]]);

  const rec = createEmptyRecipe();
  check("at rest, or without her, the picture's rows are its own", [heightMap(rec, her, 1600), heightMap({ ...rec, body: { ...rec.body, height: -50 } }, null, 1600)], [null, null]);
  const at = (height: number, band?: [number, number]) => heightMap({ ...rec, body: { ...rec.body, height }, ...(band ? { heightBand: band } : {}) }, her, 1600)!;
  const short = at(-100);
  const tall = at(100);
  const whole = (n: number) => Math.abs(n - Math.round(n)) < 1e-6;
  check("shorter makes the picture shorter by whole pixels, taller as much taller", [short.size < 0.95, whole(short.size * 1600), r3(short.size + tall.size)], [true, true, 2]);
  const px = (m: typeof short, y: number) => Math.round(m.from((y + 0.5) / (m.size * 1600)) * 1600 * 1000) / 1000;
  const newH = Math.round(short.size * 1600);
  check("the rows above and below the band are the picture's own, pixel for pixel", [px(short, 0), px(short, 700), px(short, newH - 1), px(short, newH - 100)], [0.5, 700.5, 1599.5, 1500.5]);
  const rows = Array.from({ length: 101 }, (_, i) => i / 100);
  check("seen and from undo each other, and no row overtakes another", [rows.every((v) => Math.abs(short.from(short.seen(v)) - v) < 1e-6), rows.every((v, i) => !i || short.seen(v) > short.seen(rows[i - 1]))], [true, true]);
  check("a band of his own: only it changes", [r3(at(-60, [0.1, 0.3]).seen(0.1) * at(-60, [0.1, 0.3]).size), r3((1 - at(-60, [0.1, 0.3]).seen(0.3)) * at(-60, [0.1, 0.3]).size)], [0.1, 0.7]);
  check("dragging the band: its ends keep a distance, the picture's edge is easy to reach, moving keeps its height", [dragBand([0.4, 0.8], 0, 0.79).map(r3), dragBand([0.4, 0.8], 1, 0.99), dragBand([0.4, 0.8], 1, 0.1).map(r3), moveBand([0.4, 0.8], 0.5).map(r3), moveBand([0.4, 0.8], -0.1).map(r3)], [[r3(0.8 - BAND_MIN), 0.8], [0.4, 1], [0.4, r3(0.4 + BAND_MIN)], [0.6, 1], [0.3, 0.7]]);
  const there = zonesThrough({ legsBand: her.legsBand, waist: her.waist }, short.seen);
  const back = zonesThrough(there, short.from);
  check("a zone drawn where it is seen comes back to its place", [there.legsBand!.footY !== her.legsBand!.footY, r3(back.legsBand!.hipY), r3(back.legsBand!.footY), r3(back.waist!.cy), r3(back.waist!.ry)], [true, 0.5, 0.9, 0.42, 0.05]);
}

console.log(`edit-tool golden: ${pass}/${pass + fail}`);
if (fail) process.exit(1);
