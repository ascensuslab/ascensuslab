// Blueprints golden (CS4 Blueprint mode; CSW5 the Blueprints page): the reel blueprint covers its workflow's steps in
// order; the page's bands, chips, tiles, counts, what is out of date and the one black button from a batch as read; the
// server's pure parts (a step's row, a reel, a summary, the settings, her pictures). npm run blueprint-mode:golden
import { definition } from "@/lib/reels/definition";
import { REEL_BLUEPRINT as B, bandOf, bandsOf, blueprintOf, checkBefore, checksOf, pressSteps, pressStop, spanOf, stepOrder } from "@/lib/blueprintMode/spec";
import { againSteps, bandWords, batchView, isStale, runnable, type BandView, type BatchRead, type ReelRead, type StepRead } from "@/lib/blueprintMode/view";
import { okOf, readBatchStamp, settingsOf, stepRead, summaryOf } from "@/lib/blueprintMode/server";
import { SWAP_BODY_LABEL, swapBodyRefs } from "@/lib/characterSwap/herBody";
import { herPictures, missingFor, missingForPress, missingWords, pictureInputs, reelPictures } from "@/lib/blueprintMode/pictures";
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
check("its bands: Keyframe, Swap, Cut-out, Video; its checks: Cut-out, Video (one check before the video)", [bandsOf(B).map((c) => c.label), checksOf(B).map((c) => c.label)], [["Keyframe", "Swap", "Cut-out", "Video"], ["Cut-out", "Video"]]);
check("Generate runs every reel from the start to its cut-out and stops there", [pressSteps(B, "cutout"), pressStop(B, "cutout")], [stepOrder(B).slice(0, stepOrder(B).indexOf("cutout") + 1), "cutout"]);
check("Make N videos runs on to the end (the export with it)", [pressSteps(B, "video"), pressStop(B, "video")], [["videoPrompt", "video", "export"], null]);
check("the check before", [checkBefore(B, "cutout"), checkBefore(B, "video")?.key], [null, "cutout"]);
check("a band's span: Swap = Neon's paragraph, the clean clip, the motion script, the depth map, the swap", spanOf(B, "swap"), ["describe", "descCheck", "clip", "motion", "motionCheck", "depth", "swapPrompt", "swaps", "judge", "picked"]);
check("Swap again = Seedream only; out of date = Neon's paragraph, the depth map and the swap", [bandOf(B, "swap")?.again, bandOf(B, "swap")?.redo], [["swaps", "judge", "picked"], ["describe", "descCheck", "depth", "swapPrompt", "swaps", "judge", "picked"]]);
check("the chips drawn: Neon's paragraph, Depth map", B.groups.filter((g) => g.type === "chip" && !g.hidden).map((g) => g.label), ["Neon's paragraph", "Depth map"]);
check("a blueprint by id", [blueprintOf("reel")?.name, blueprintOf("x")], ["Character swap", null]);

// ── a batch ──
const S = "https://storage.example/";
const T = (min: number) => `2026-12-01T10:${String(min).padStart(2, "0")}:00Z`;
const done = (url: string | null = null, min = 0): StepRead => ({ status: "done", url, text: null, error: null, finishedAt: T(min) });
const steps = (upTo: string, extra: Record<string, StepRead> = {}): Record<string, StepRead> => {
  const out: Record<string, StepRead> = {};
  for (const k of stepOrder(B)) {
    out[k] = done(k === "keyframe" ? `${S}f.png` : k === "picked" ? `${S}s.png` : k === "cutout" ? `${S}c.png` : k === "video" ? `${S}v.mp4` : null, stepOrder(B).indexOf(k));
    if (k === upTo) break;
  }
  return { ...out, ...extra };
};
const reel = (i: number, r: Partial<ReelRead>): ReelRead => ({ id: `r${i}`, index: i, label: `reel ${i}`, clip: `${S}${i}.mp4`, status: "paused", stopAfter: "cutout", error: null, ok: [], steps: {}, ...r });
const USD: Record<string, number> = { scene: 0.02, describe: 0.06, motion: 0.03, depth: 0.002, swaps: 0.054, cutout: 0.02, video: 0.49 };
const batch: BatchRead = {
  id: "b1", blueprint: "reel", status: "paused", createdAt: "2026-12-01T10:00:00Z", characterId: "c1", settings: { resolution: "480p" }, stepUsd: USD,
  reels: [
    reel(0, { steps: steps("cutout"), ok: ["cutout"] }), // ticked at the cut-out, waiting there
    reel(1, { steps: steps("cutout"), ok: ["cutout"] }),
    reel(2, { steps: steps("cutout") }), // made, not ticked
    reel(3, { status: "running", steps: steps("descCheck", { clip: { status: "running", url: null, text: null, error: null } }) }),
    reel(4, { steps: { ...steps("cutout"), picked: done(`${S}s2.png`, 59) }, ok: [] , stopAfter: "picked" }), // swapped again: its cut-out out of date
    reel(5, { status: "failed", error: "Left out: her face is not visible at the keyframe.", steps: { ...steps("scene"), sceneCheck: { status: "failed", url: null, text: null, error: "Left out: her face is not visible at the keyframe." } } }),
    reel(6, { status: "cancelled", steps: steps("keyframe") }), // left out by you, after its frame
  ],
};
const v = batchView(B, batch);
const band = (k: string) => v.items.find((i): i is BandView => i.type === "band" && i.band.key === k)!;
check("the page: Keyframe, two chips, Swap, Cut-out, Video (hidden chips in the order)", v.items.map((i) => (i.type === "band" ? i.band.label : i.chip.hidden ? `-` : `(${i.chip.label})`)), ["-", "Keyframe", "(Neon's paragraph)", "-", "-", "(Depth map)", "Swap", "Cut-out", "Video", "-"]);
check("Keyframe's tiles: made, made, made, made, made, failed with the reason, left out (its frame, dimmed)", band("keyframe").tiles.map((t) => [t.state, t.url ? "url" : "", t.error ?? ""]), [
  ["ok", "url", ""], ["ok", "url", ""], ["ok", "url", ""], ["ok", "url", ""], ["ok", "url", ""], ["failed", "", "Left out: her face is not visible at the keyframe."], ["out", "url", ""],
]);
check("Swap's tiles: made ×3, running (its share of the press done), made, empty, empty", band("swap").tiles.map((t) => [t.state, t.pct]), [
  ["ok", null], ["ok", null], ["ok", null], ["running", Math.round((100 * 6) / pressSteps(B, "cutout").length)], ["ok", null], ["out", null], ["out", null],
]);
check("Cut-out's tiles: ticked, ticked, to tick, waiting, out of date (swapped again), empty, empty", band("cutout").tiles.map((t) => [t.state, t.stale]), [
  ["ok", false], ["ok", false], ["ready", false], ["waiting", false], ["ready", true], ["out", false], ["out", false],
]);
check("Cut-out's count: 2 of 4 OK (the running reel is upstream)", bandWords(band("cutout")), "2 of 4 OK");
check("Swap's count: 1 running", bandWords(band("swap")), "1 running");
check("Keyframe's count: 1 failed", bandWords(band("keyframe")), "1 failed");
check("Cut out again for 1: the swapped reel, at the cut-out's price", [band("cutout").stale.reels, band("cutout").stale.usd], [["r4"], 0.02]);
check("Make 2 videos: the two ticked and up to date; the price = videoPrompt + video + export each", v.next, { check: "video", reels: ["r0", "r1"], usd: 0.98 });
check("the Video band is a slot until it has run", band("video").slot, true);
check("in flight: one", v.running, 1);
const chip = v.items.find((i) => i.type === "chip" && i.chip.key === "clean");
check("Clean clip: running (reel 3), done for 4 of 5", chip && chip.type === "chip" ? [chip.running, chip.done, chip.of] : null, [true, 4, 5]);
check("an out-of-date reel: Swap again would run the redo steps after a new keyframe", againSteps(B, reel(0, { steps: { ...steps("cutout"), keyframe: done(`${S}f2.png`, 59) } }), bandOf(B, "swap")!), bandOf(B, "swap")!.redo);
check("an up-to-date reel: Swap again runs Seedream only", againSteps(B, reel(0, { steps: steps("cutout") }), bandOf(B, "swap")!), ["swaps", "judge", "picked"]);
check("isStale: a cut-out made before the swap was made again", [isStale(B, batch.reels[4], bandOf(B, "cutout")!), isStale(B, batch.reels[0], bandOf(B, "cutout")!)], [true, false]);
check("a reel of an older batch, stopped at its swap, runs on to the cut-out", runnable(B, { ...batch, reels: [reel(7, { stopAfter: "picked", steps: steps("picked") })] }, "cutout"), ["r7"]);
check("a reel running, or ticked but out of date, does not go on to the video", runnable(B, { ...batch, reels: [reel(3, { status: "running", ok: ["cutout"] }), batch.reels[4]] }, "video"), []);
const draft: BatchRead = { ...batch, id: null, status: "draft", reels: [reel(0, { status: "queued", stopAfter: null }), reel(1, { status: "queued", stopAfter: null })] };
const dv = batchView(B, draft);
check("not started: Generate 2 runs every reel to the cut-out, at that price", dv.next, { check: "cutout", reels: ["r0", "r1"], usd: 0.37 });
check("not started: nothing in flight, every tile waiting", [dv.running, dv.items.flatMap((i) => (i.type === "band" ? i.tiles.map((t) => t.state) : []))], [0, Array(8).fill("waiting")]);

// ── the server's pure parts ──
check("a step's row: the video, else the url, else the first of urls; an LLM's text", [
  stepRead({ status: "done", outputs: { video: `${S}v.mp4`, url: `${S}x.png` } }).url,
  stepRead({ status: "done", outputs: { urls: [null, `${S}2.png`] } }).url,
  stepRead({ status: "done", outputs: { text: "Neon wrote this" } }).text,
  stepRead({ status: "weird", outputs: null }).status,
  stepRead({ status: "done", outputs: { t: 0.5 }, finished_at: T(3) }).at,
  stepRead({ status: "done", outputs: {}, finished_at: T(3) }).finishedAt,
], [`${S}v.mp4`, `${S}2.png`, "Neon wrote this", "pending", 0.5, T(3)]);
check("the checks OK'd on a reel; junk → none", [okOf({ ok: ["frame", 3, "swap"] }), okOf(null)], [["frame", "swap"], []]);
check("a batch's stamp; another run's → null", [readBatchStamp({ source: "batch", batch: { v: 1, blueprint: "reel", settings: { resolution: "720p", x: 3 } } }), readBatchStamp({ source: "studio" })], [{ v: 1, blueprint: "reel", settings: { resolution: "720p" } }, null]);
check("settings: an option kept, anything else → the default", [settingsOf(B, { resolution: "480p" }), settingsOf(B, { resolution: "4k" }), settingsOf(B, null)], [{ resolution: "480p" }, { resolution: "720p" }, { resolution: "720p" }]);
check("the batch menu: her, where its reels wait", summaryOf(B, { id: "b1", created_at: "t", status: "paused", characterId: "c1" }, [{ status: "paused", stop_after: "cutout" }, { status: "paused", stop_after: "cutout" }, { status: "paused", stop_after: "picked" }, { status: "running", stop_after: "cutout" }, { status: "cancelled", stop_after: "keyframe" }]), {
  id: "b1", createdAt: "t", reels: 5, status: "paused", characterId: "c1", waits: [{ check: "cutout", label: "Cut-out", n: 2 }], running: 1,
});
const asset = (role: string, url: string, extra: Record<string, unknown> = {}) => ({ id: url, character_id: "c", role, url, name: null, width: 1, height: 1, is_default: false, sort: 0, created_at: "t", ...extra });
const aria = { id: "c", name: "Aria v2", assets: { face: [asset("face", `${S}face.jpg`, { is_default: true })], expressions: [asset("expressions", `${S}ex.jpg`)], body: [asset("body", `${S}b1.jpg`, { sort: 1 }), asset("body", `${S}b2.jpg`, { sort: 0, is_default: true }), asset("body", `${S}b3.jpg`, { sort: 2 })], extra: [] } } as unknown as CharacterWithAssets;
check("her pictures: the face, the expressions, the body pictures (★ first)", reelPictures(aria), { face: `${S}face.jpg`, bodyRefs: [`${S}b2.jpg`, `${S}b1.jpg`, `${S}b3.jpg`], expressions: `${S}ex.jpg`, expressionsFrom: "expressions" });
// Bartolic, 2026-12-01: her greyed bust and body (the reel recipe's two body pictures) go first, bust then body
const greyed = { ...aria, assets: { ...aria.assets, extra: [asset("extra", `${S}gbody.png`, { label: SWAP_BODY_LABEL }), asset("extra", `${S}other.png`, { label: "Bust-up, no face" }), asset("extra", `${S}gbust.png`, { label: " bust, CLOTHES grey " })] } } as unknown as CharacterWithAssets;
check("her greyed bust and body first, then her body pictures ★ first; the swap's two", [reelPictures(greyed).bodyRefs, swapBodyRefs(greyed, 2), swapBodyRefs(aria, 2), swapBodyRefs(null, 2)], [[`${S}gbust.png`, `${S}gbody.png`, `${S}b2.jpg`, `${S}b1.jpg`], [`${S}gbust.png`, `${S}gbody.png`], [`${S}b2.jpg`, `${S}b1.jpg`], []]);
const noEx = { ...aria, assets: { ...aria.assets, expressions: [] } } as unknown as CharacterWithAssets;
check("no Expressions picture: her Faces template, else none", [reelPictures({ ...noEx, templates: { faces: `${S}faces.png`, bodies: `${S}bodies.png` } } as CharacterWithAssets).expressions, reelPictures(noEx).expressions], [`${S}faces.png`, null]);
// Bartolic, 2026-12-01: a batch refused at the Frame because Katzu had no expressions picture, which only the Video step sends
check("each press asks only for the pictures its steps send: Generate face + body (the swap), the videos face + expressions", [
  missingForPress(B, "cutout", pictureInputs(B, { assets: { face: [], body: [], expressions: [], extra: [] } } as unknown as CharacterWithAssets)).map((n) => n.key),
  missingForPress(B, "cutout", pictureInputs(B, noEx)).map((n) => n.key),
  missingForPress(B, "video", pictureInputs(B, noEx)).map((n) => n.key),
  missingFor(B, "keyframe", {}).map((n) => n.key),
  missingFor(B, "swap", { face: "f" }).map((n) => n.key),
], [["face", "bodyRefs"], [], ["expressions"], [], ["bodyRefs"]]);
check("the words: what to add, which step sends it, nothing run", missingWords("Katzu", "Video", missingFor(B, "video", pictureInputs(B, noEx))), "Katzu has no Expressions picture (or Faces template) yet, and Video sends it. Add it on her Characters page, then press Run again. Nothing was run.");
check("the page's line: each picture, where it is needed, how it was found", herPictures(B, { ...noEx, templates: { faces: `${S}faces.png` } } as CharacterWithAssets).map((p) => [p.need.key, p.urls.length, p.at, p.from]), [["face", 1, "Swap · Video", null], ["bodyRefs", 3, "Swap", null], ["expressions", 1, "Video", "Faces template"]]);

console.log(`blueprint-mode golden: ${pass}/${pass + fail}`);
if (fail) process.exit(1);
