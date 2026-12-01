// Blueprint mode golden (Create · Studio slice 4): the reel blueprint covers its workflow's steps in order; the page's
// rows, chips, tiles and Run buttons from a batch as read; the server's pure parts (a step's row, a reel, a summary,
// the settings, her pictures). npm run blueprint-mode:golden
import { definition } from "@/lib/reels/definition";
import { REEL_BLUEPRINT as B, blueprintOf, checkBefore, checksOf, pressSteps, pressStop, stepOrder } from "@/lib/blueprintMode/spec";
import { batchView, rowWords, runnable, type BatchRead, type ReelRead, type RowView, type StepRead } from "@/lib/blueprintMode/view";
import { okOf, readBatchStamp, settingsOf, stepRead, summaryOf } from "@/lib/blueprintMode/server";
import { herPictures, missingFor, missingWords, pictureInputs, reelPictures } from "@/lib/blueprintMode/pictures";
import type { CharacterWithAssets } from "@/lib/characters";

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got);
  const b = JSON.stringify(want);
  if (a === b) pass++;
  else {
    fail++;
    console.log(`✗ ${name}\n   got  ${a}\n   want ${b}`);
  }
}

// ── the blueprint ──
check("the reel blueprint covers every step of the reel workflow, once, in its order", stepOrder(B), definition.steps.map((s) => s.key));
check("its checks: Frame, Swap, Cut-out, Video", checksOf(B).map((c) => c.label), ["Frame", "Swap", "Cut-out", "Video"]);
check("a press of Frame runs the reel's reading and the keyframe; it stops after the keyframe", [pressSteps(B, "frame"), pressStop(B, "frame")], [["trim", "scene", "sceneCheck", "keyframe"], "keyframe"]);
check("a press of Swap runs the four chips and the swap; it stops after the take in use", [pressSteps(B, "swap"), pressStop(B, "swap")], [["describe", "descCheck", "clip", "motion", "motionCheck", "depth", "swapPrompt", "swaps", "judge", "picked"], "picked"]);
check("the last check runs on to the end (the export with it)", [pressSteps(B, "video"), pressStop(B, "video")], [["videoPrompt", "video", "export"], null]);
check("the check before", [checkBefore(B, "frame"), checkBefore(B, "cutout")?.key], [null, "swap"]);
check("a blueprint by id", [blueprintOf("reel")?.name, blueprintOf("x")], ["Video reel", null]);

// ── a batch ──
const S = "https://storage.example/";
const done = (url: string | null = null): StepRead => ({ status: "done", url, text: null, error: null });
const steps = (upTo: string, extra: Record<string, StepRead> = {}): Record<string, StepRead> => {
  const out: Record<string, StepRead> = {};
  for (const k of stepOrder(B)) {
    out[k] = done(k === "keyframe" ? `${S}f.png` : k === "picked" ? `${S}s.png` : k === "cutout" ? `${S}c.png` : k === "video" ? `${S}v.mp4` : null);
    if (k === upTo) break;
  }
  return { ...out, ...extra };
};
const reel = (i: number, r: Partial<ReelRead>): ReelRead => ({ id: `r${i}`, index: i, label: `reel ${i}`, clip: `${S}${i}.mp4`, status: "paused", stopAfter: "keyframe", error: null, ok: [], steps: {}, ...r });
const USD: Record<string, number> = { scene: 0.02, describe: 0.06, motion: 0.03, depth: 0.002, swaps: 0.054, cutout: 0.02, video: 0.49 };
const batch: BatchRead = {
  id: "b1", blueprint: "reel", status: "paused", createdAt: "2026-12-01T10:00:00Z", characterId: "c1", settings: { resolution: "480p" }, stepUsd: USD,
  reels: [
    reel(0, { steps: steps("keyframe"), ok: ["frame"] }), // OK'd at Frame, waiting there
    reel(1, { steps: steps("keyframe"), ok: ["frame"] }),
    reel(2, { steps: steps("keyframe") }), // ready, not OK'd
    reel(3, { status: "running", stopAfter: "picked", steps: steps("descCheck", { clip: { status: "running", url: null, text: null, error: null } }), ok: ["frame"] }),
    reel(4, { status: "paused", stopAfter: "picked", steps: steps("picked"), ok: ["frame"] }), // at Swap, ready
    reel(5, { status: "failed", error: "Left out: her face is not visible at the keyframe.", steps: { ...steps("scene"), sceneCheck: { status: "failed", url: null, text: null, error: "Left out: her face is not visible at the keyframe." } } }),
    reel(6, { status: "cancelled", steps: steps("keyframe") }), // left out by you, after its frame
  ],
};
const v = batchView(B, batch);
const row = (k: string) => v.items.find((i): i is RowView => i.type === "check" && i.check.key === k)!;
check("the page: a chip, Frame, four chips, Swap, Cut-out, Video, a chip", v.items.map((i) => (i.type === "check" ? i.check.label : `(${i.chip.label})`)), ["(Read the reel)", "Frame", "(Describe the frame)", "(Clean clip)", "(Motion script)", "(Depth map)", "Swap", "Cut-out", "Video", "(1×4 export)"]);
check("Frame's tiles: OK, OK, ready, OK, OK, failed with the reason, left out (its frame, dimmed)", row("frame").tiles.map((t) => [t.state, t.url ? "url" : "", t.error ?? ""]), [
  ["ok", "url", ""], ["ok", "url", ""], ["ready", "url", ""], ["ok", "url", ""], ["ok", "url", ""], ["failed", "", "Left out: her face is not visible at the keyframe."], ["out", "url", ""],
]);
check("Frame's words: 4 of 5 OK (the failed and the left-out reels not counted)", [rowWords(row("frame")), row("frame").of], ["4 of 5 OK", 5]);
check("Swap's tiles: waiting, waiting, waiting, running (Clean clip), ready, empty, empty", row("swap").tiles.map((t) => [t.state, t.doing ?? ""]), [
  ["waiting", ""], ["waiting", ""], ["waiting", ""], ["running", "Clean clip"], ["ready", ""], ["out", ""], ["out", ""],
]);
check("Swap's Run: the two OK'd at Frame and waiting there; its price = their chips and swap", [row("swap").run.reels, row("swap").run.usd], [["r0", "r1"], 2 * (0.06 + 0.03 + 0.002 + 0.054)].map((x) => (typeof x === "number" ? Math.round(x * 100) / 100 : x)));
check("Cut-out has nothing to run yet (nothing OK'd at Swap); the black button sits on Swap", [row("cutout").run.reels, v.next], [[], "swap"]);
check("in flight: one; a reel end to end ≈ $0.68", [v.running, v.perReel], [1, 0.68]);
const chip = v.items.find((i) => i.type === "chip" && i.chip.key === "clean");
check("Clean clip: running (reel 3), done for 1 of 5 (reel 4)", chip && chip.type === "chip" ? [chip.running, chip.done, chip.of] : null, [true, 1, 5]);
check("a reel OK'd at Swap can go on to Cut-out", runnable(B, { ...batch, reels: [reel(4, { status: "paused", stopAfter: "picked", steps: steps("picked"), ok: ["frame", "swap"] })] }, "cutout"), ["r4"]);
check("a reel not waiting at the check before cannot (running, or waiting elsewhere)", runnable(B, { ...batch, reels: [reel(3, { status: "running", stopAfter: "picked", ok: ["frame", "swap"] }), reel(0, { steps: steps("keyframe"), ok: ["frame", "swap"] })] }, "cutout"), []);
const draft: BatchRead = { ...batch, id: null, status: "draft", reels: [reel(0, { status: "queued", stopAfter: null }), reel(1, { status: "queued", stopAfter: null })] };
const dv = batchView(B, draft);
check("not started: Frame runs every reel in (Run for 2 · reading + frame), the rest wait", [dv.next, dv.items.filter((i): i is RowView => i.type === "check").map((r) => [r.run.reels.length, r.run.usd])], ["frame", [[2, 0.04], [0, 0], [0, 0], [0, 0]]]);
check("not started: nothing in flight, no row started, every chip waiting", [dv.running, dv.items.map((i) => (i.type === "check" ? i.started : i.running))], [0, [false, false, false, false, false, false, false, false, false, false]]);
const allOk = batchView(B, { ...batch, reels: [reel(0, { status: "done", stopAfter: null, steps: steps("export"), ok: ["frame", "swap", "cutout", "video"] })] });
check("a row with every reel OK'd: done, \"1 OK\"", [rowWords(allOk.items.find((i): i is RowView => i.type === "check" && i.check.key === "video")!), allOk.next], ["1 OK", null]);

// ── the server's pure parts ──
check("a step's row: the video, else the url, else the first of urls; an LLM's text", [
  stepRead({ status: "done", outputs: { video: `${S}v.mp4`, url: `${S}x.png` } }).url,
  stepRead({ status: "done", outputs: { urls: [null, `${S}2.png`] } }).url,
  stepRead({ status: "done", outputs: { text: "Neon wrote this" } }).text,
  stepRead({ status: "weird", outputs: null }).status,
], [`${S}v.mp4`, `${S}2.png`, "Neon wrote this", "pending"]);
check("the checks OK'd on a reel; junk → none", [okOf({ ok: ["frame", 3, "swap"] }), okOf(null)], [["frame", "swap"], []]);
check("a batch's stamp; another run's → null", [readBatchStamp({ source: "batch", batch: { v: 1, blueprint: "reel", settings: { resolution: "720p", x: 3 } } }), readBatchStamp({ source: "studio" })], [{ v: 1, blueprint: "reel", settings: { resolution: "720p" } }, null]);
check("settings: an option kept, anything else → the default", [settingsOf(B, { resolution: "720p" }), settingsOf(B, { resolution: "4k" }), settingsOf(B, null)], [{ resolution: "720p" }, { resolution: "480p" }, { resolution: "480p" }]);
check("the batch pick: where its reels wait", summaryOf(B, { id: "b1", created_at: "t", status: "paused" }, [{ status: "paused", stop_after: "keyframe" }, { status: "paused", stop_after: "picked" }, { status: "paused", stop_after: "picked" }, { status: "running", stop_after: "picked" }, { status: "cancelled", stop_after: "keyframe" }]), {
  id: "b1", createdAt: "t", reels: 5, status: "paused", waits: [{ check: "frame", label: "Frame", n: 1 }, { check: "swap", label: "Swap", n: 2 }], running: 1,
});
const asset = (role: string, url: string, extra: Record<string, unknown> = {}) => ({ id: url, character_id: "c", role, url, name: null, width: 1, height: 1, is_default: false, sort: 0, created_at: "t", ...extra });
const aria = { id: "c", name: "Aria v2", assets: { face: [asset("face", `${S}face.jpg`, { is_default: true })], expressions: [asset("expressions", `${S}ex.jpg`)], body: [asset("body", `${S}b1.jpg`, { sort: 1 }), asset("body", `${S}b2.jpg`, { sort: 0, is_default: true }), asset("body", `${S}b3.jpg`, { sort: 2 })], extra: [] } } as unknown as CharacterWithAssets;
check("her pictures: the face, the expressions, the body pictures (★ first)", reelPictures(aria), { face: `${S}face.jpg`, bodyRefs: [`${S}b2.jpg`, `${S}b1.jpg`, `${S}b3.jpg`], expressions: `${S}ex.jpg`, expressionsFrom: "expressions" });
const noEx = { ...aria, assets: { ...aria.assets, expressions: [] } } as unknown as CharacterWithAssets;
check("no Expressions picture: her Faces template, else none", [reelPictures({ ...noEx, templates: { faces: `${S}faces.png`, bodies: `${S}bodies.png` } } as CharacterWithAssets).expressions, reelPictures(noEx).expressions], [`${S}faces.png`, null]);
// Bartolic, 2026-12-01: a batch refused at the Frame because Katzu had no expressions picture, which only the Video step sends
check("each press asks only for the pictures its steps send: the Frame none, the Swap face + body, the Video face + expressions", [
  missingFor(B, "frame", pictureInputs(B, { assets: { face: [], body: [], expressions: [], extra: [] } } as unknown as CharacterWithAssets)).map((n) => n.key),
  missingFor(B, "swap", pictureInputs(B, noEx)).map((n) => n.key),
  missingFor(B, "video", pictureInputs(B, noEx)).map((n) => n.key),
  missingFor(B, "video", { face: "f", expressions: "e" }).map((n) => n.key),
], [[], [], ["expressions"], []]);
check("the words: what to add, which step sends it, nothing run", missingWords("Katzu", "Video", missingFor(B, "video", pictureInputs(B, noEx))), "Katzu has no Expressions picture (or Faces template) yet, and Video sends it. Add it on her Characters page, then press Run again. Nothing was run.");
check("the page's line: each picture, where it is needed, how it was found", herPictures(B, { ...noEx, templates: { faces: `${S}faces.png` } } as CharacterWithAssets).map((p) => [p.need.key, p.urls.length, p.at, p.from]), [["face", 1, "Swap · Video", null], ["bodyRefs", 3, "Swap", null], ["expressions", 1, "Video", "Faces template"]]);

console.log(`blueprint-mode golden: ${pass}/${pass + fail}`);
if (fail) process.exit(1);
