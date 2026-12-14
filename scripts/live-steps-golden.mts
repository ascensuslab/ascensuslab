// LS2 (2026-12-13, docs/changes/2026-12-13-live-steps-ls2.md): an engine try's run as the shared step list.
//   H  Motion control: the planned steps per Control and Scene tick (readHwAsk's rule), waiting while the run goes on, a
//      skipped step left out, a scene that failed and was skipped says so, a stopped step on a run that ended, the files
//      HappyWan got in its order with her pictures named (driver first), its settings (seed -1 = Random, no note), the
//      model step's price from its outputs, the LLM's from its row, the total
//   S  Seedance creative: the plan only when it failed, Neon's draft and the repair only when the checker sent it back,
//      the checker's verdict and problems, the full prompt, Seedance's files and settings
//   O  LS3: the model step stands out (main) with its prompt (Show · Copy) and "Open in <model>" once its inputs are
//      known; its call as that model's own in the Studio (the app's tags, files by kind in order, plain settings only, never
//      the run's fields) and the bar's draft it opens
//   H  OF1 (docs/changes/2026-12-14-motion-picture-jobs-of1.md): the read (reel frame, Gemini) in the plan, what it read in
//      words, her pictures named grey only as the prompt named them, the outfits last
//   E  the engines that show steps
//   Q  RI2 (docs/changes/2026-12-14-run-info-queue-ri2.md): the wait for the worker as the list's first row — "Waiting in
//      line" with the account's runs ahead / going and its time while queued; "Waited in line" after a wait of 30 s or
//      more; none for a quick start, a run read without its times, or a run that ended without starting
// `npm run live-steps:golden`.
import { strict as assert } from "node:assert";
import { HW_STEP } from "@/lib/happywan/model";
import { SC_STEP } from "@/lib/seedanceCreative/model";
import { HW_ENGINE } from "@/lib/studio/happywanEngine";
import { SC_ENGINE } from "@/lib/studio/seedanceCreative";
import { ACCOUNT_RUNS_AT_ONCE, hasLiveSteps, hwLiveSteps, hwPlanOf, liveStepsOf, liveTotalOf, queueStepOf, queueWords, scLiveSteps, settingsRowsOf, standaloneOf, usdOfRow, type StepRead } from "@/lib/studio/runSteps";
import { newDraft, openedDraft } from "@/lib/studio/play";
import { liveUsd, tookOf } from "@/lib/studio/liveSteps";

let n = 0;
const ok = (name: string, fn: () => void) => {
  fn();
  n++;
  console.log(`  ✓ ${name}`);
};
const U = (s: string) => `https://storage.ascensuslab.com/uploads/u/${s}`;
const row = (key: string, status: string, o: Partial<StepRead> = {}): StepRead => ({
  key, status, usd: 0, error: null, startedAt: status === "pending" ? null : "2026-12-13T12:04:00.000Z", finishedAt: status === "done" || status === "failed" || status === "skipped" ? "2026-12-13T12:04:20.000Z" : null, inputs: null, outputs: null, ...o,
});
const keys = (l: { key: string }[]) => l.map((s) => s.key).join(",");
const states = (l: { key: string; state: string }[]) => l.map((s) => `${s.key}:${s.state}`).join(",");

console.log("H · Motion control");
ok("the plan per Control, the scene only with the tick and a Control that has one", () => {
  assert.equal(hwPlanOf({ control: "skeleton" }).join(","), "clip,points,mask,driver,prompt,video");
  // HFD9: no control = the default, the depth map + face (every run since HW1 stores its control)
  assert.equal(hwPlanOf({}).join(","), "clip,depth,depthFit,faceMarks,prompt,video");
  assert.equal(hwPlanOf({ control: "depth", scene: true }).join(","), "clip,depth,depthFit,scene,prompt,video");
  assert.equal(hwPlanOf({ control: "depthFace", scene: true }).join(","), "clip,depth,depthFit,faceMarks,scene,prompt,video");
  assert.equal(hwPlanOf({ control: "depthFace", scene: false }).join(","), "clip,depth,depthFit,faceMarks,prompt,video");
  assert.equal(hwPlanOf({ control: "clay", scene: true }).join(","), "clip,clay,clayFit,scene,prompt,video");
  assert.equal(hwPlanOf({ control: "none", scene: true }).join(","), "clip,prompt,video");
  // OF7 (the owner 12-14 07:34Z): the Skeleton gets the scene description too
  assert.equal(hwPlanOf({ control: "skeleton", scene: true }).join(","), "clip,points,mask,driver,scene,prompt,video");
  // an own prompt without {scene} asks no scene (readHwAsk)
  assert.equal(hwPlanOf({ control: "depth", scene: true, prompt: "my words" }).join(","), "clip,depth,depthFit,prompt,video");
  assert.equal(hwPlanOf({ control: "depth", scene: true, prompt: "my words {scene}" }).join(","), "clip,depth,depthFit,scene,prompt,video");
});

const refs = { face: U("face.png"), angle: U("angle.png"), expressions: U("expr.png"), bust: U("bust.png"), body: U("body.png"), outfit: null };
const hwInputs = { control: "depthFace", scene: true, resolution: "720p", reel: U("reel.mp4") };
const hwDone: StepRead[] = [
  row("clip", "done", { outputs: { url: U("clip.mp4"), cut: 10 } }),
  row("points", "skipped"), row("mask", "skipped"), row("driver", "skipped"),
  row("depth", "done", { outputs: { url: U("depth.mp4"), video: U("depth.mp4") } }),
  row("depthFit", "done", { outputs: { url: U("fit.mp4") } }),
  row("faceMarks", "done", { outputs: { url: U("marks.mp4"), faces: 300 } }),
  row("clay", "skipped"), row("clayFit", "skipped"),
  row("scene", "done", { usd: 0.003156, outputs: { text: "She is filming herself in her bedroom.", usd: 0 } }),
  row("prompt", "done", { inputs: { refs, extras: [U("more.png")], control: "depthFace" }, outputs: { prompt: "Create a new video. Use @Image1 …", images: [] } }),
  row("video", "done", {
    inputs: { note: "Studio · Motion control", model: "alibaba/happywan/reference-to-video", prompt: "Create a new video. Use @Image1 …", duration: 10, watermark: false, seed: -1, resolution: "720p", characterId: "c1", aspect_ratio: "9:16", reference_videos: [U("marks.mp4")], reference_images: [refs.face, refs.angle, refs.expressions, refs.bust, refs.body, U("more.png")] },
    outputs: { url: U("out.mp4"), video: U("out.mp4"), usd: 1.800392 },
  }),
];

ok("a finished run: the steps it took, in order, skipped ones left out", () => {
  const l = hwLiveSteps({ inputs: hwInputs, steps: hwDone, ended: true });
  assert.equal(keys(l), "clip,depth,depthFit,faceMarks,scene,prompt,video");
  assert.ok(l.every((s) => s.state === "done"));
  assert.equal(l[0].line, "First 10 s · 30 fps");
  assert.deepEqual(l[0].media, [{ url: U("clip.mp4"), kind: "video", label: "The clip" }]);
  assert.equal(l.find((s) => s.key === "faceMarks")!.line, "On 300 frames");
  assert.equal(l.find((s) => s.key === "scene")!.text, "She is filming herself in her bedroom.");
  assert.equal(l.find((s) => s.key === "prompt")!.text, "Create a new video. Use @Image1 …");
});
ok("HappyWan: the driver first, her pictures named in its order, its settings, its price", () => {
  const v = hwLiveSteps({ inputs: hwInputs, steps: hwDone, ended: true }).find((s) => s.key === HW_STEP.video)!;
  assert.deepEqual(v.media!.map((m) => `${m.kind}:${m.label}`), [
    "video:@Video1 · the depth map with her face marks", "image:@Image1 · Face", "image:@Image2 · Angle", "image:@Image3 · Expression", "image:@Image4 · Bust, grey", "image:@Image5 · Body, grey", "image:@Image6 · More of her",
  ]);
  assert.deepEqual(v.rows, [
    { label: "Duration", value: "10 s" }, { label: "Watermark", value: "Off" }, { label: "Seed", value: "Random" }, { label: "Resolution", value: "720p" }, { label: "Aspect ratio", value: "9:16" },
  ]);
  assert.equal(v.line, "Reference-to-video · 720p");
  assert.equal(v.main, true);
  assert.equal(v.text, "Create a new video. Use @Image1 …");
  assert.equal(v.textLabel, "Prompt");
  assert.equal(v.open?.label, "Open in HappyWan");
});
ok("costs: a model step's from its outputs, an LLM step's from its row; the total", () => {
  assert.equal(usdOfRow(0, { usd: 1.800392 }), 1.800392);
  assert.equal(usdOfRow("0.003156", { usd: 0 }), 0.003156);
  assert.equal(usdOfRow(null, null), 0);
  const steps = hwDone.map((r) => ({ ...r, usd: usdOfRow(r.usd, r.outputs) }));
  assert.equal(liveTotalOf(steps), 1.8035);
  assert.equal(liveTotalOf([row("clip", "done")]), null);
  assert.equal(liveUsd(1.8035), "$1.80");
  assert.equal(liveUsd(0.003156), "$0.0032");
  assert.equal(tookOf("2026-12-13T12:07:18Z", "2026-12-13T12:22:21Z"), "took 15 min 3 s");
});
ok("while it runs: done, running, then every planned step waiting; HappyWan at Atlas", () => {
  const mid = hwDone.filter((r) => ["clip", "points", "mask", "driver"].includes(r.key)).concat(row("depth", "running"));
  assert.equal(states(hwLiveSteps({ inputs: hwInputs, steps: mid, ended: false })), "clip:done,depth:running,depthFit:waiting,faceMarks:waiting,scene:waiting,prompt:waiting,video:waiting");
  const atAtlas = hwDone.slice(0, -1).concat(row("video", "running", { inputs: hwDone[hwDone.length - 1].inputs }));
  const v = hwLiveSteps({ inputs: hwInputs, steps: atAtlas, ended: false }).find((s) => s.key === HW_STEP.video)!;
  assert.equal(v.state, "running");
  assert.equal(v.line, "720p · Generating at Atlas");
  assert.equal(v.startedAt, "2026-12-13T12:04:00.000Z");
  assert.equal(v.media!.length, 7);
  // nothing read yet: every planned step waits
  assert.equal(states(hwLiveSteps({ inputs: { control: "none" }, steps: [], ended: false })), "clip:waiting,prompt:waiting,video:waiting");
});
ok("a scene that failed and was skipped says so; the run went on", () => {
  const steps = hwDone.map((r) => (r.key === "scene" ? row("scene", "skipped", { error: "No OpenRouter key" }) : r));
  const sc = hwLiveSteps({ inputs: hwInputs, steps, ended: true }).find((s) => s.key === HW_STEP.scene)!;
  assert.equal(sc.state, "failed");
  assert.equal(sc.error, "Skipped · No OpenRouter key");
});
ok("a run that ended: no step waits; a step still running was stopped; a failed step says why", () => {
  const steps = [hwDone[0], row("points", "failed", { error: "No pose" })];
  assert.equal(states(hwLiveSteps({ inputs: { control: "skeleton" }, steps, ended: true })), "clip:done,points:failed");
  assert.equal(hwLiveSteps({ inputs: { control: "skeleton" }, steps, ended: true })[1].error, "No pose");
  const stopped = hwLiveSteps({ inputs: { control: "skeleton" }, steps: [hwDone[0], row("points", "running")], ended: true });
  assert.equal(states(stopped), "clip:done,points:failed");
  assert.equal(stopped[1].error, "Stopped");
});
ok("OF1: the read (one reel frame, then Gemini) before the prompt; what it read in words; her pictures named as the prompt named them, the outfits last", () => {
  assert.equal(hwPlanOf({ control: "depthFace", scene: false, sort: true }).join(","), "clip,depth,depthFit,faceMarks,frame,sort,prompt,video");
  assert.equal(hwPlanOf({ control: "none", sort: true, prompt: "my words" }).join(","), "clip,prompt,video");
  const outfits = [{ url: U("top.png"), words: "a white top" }, { url: U("skirt.png"), words: "" }];
  const steps: StepRead[] = [
    row("clip", "done", { outputs: { url: U("clip.mp4"), cut: 10 } }),
    row("frame", "done", { outputs: { url: U("frame.png") } }),
    row("sort", "done", {
      usd: 0.005,
      inputs: { images: [U("bust.png"), U("body.png"), U("top.png"), U("frame.png")] },
      outputs: { json: { body: { bust: 5, waist: 2, hips: 4, thighs: 3, butt: 3 }, wear: "The top sits tight across her bust.", her: [], outfits: [{ picture: 3, clothes: "a white top" }] } },
    }),
    row("prompt", "done", { inputs: { refs: { ...refs, angle: null, expressions: null }, extras: [], outfits, grey: { bust: false, body: true } } }),
    row("video", "done", { inputs: { reference_videos: [U("drv.mp4")], reference_images: [refs.face, refs.bust, refs.body, U("top.png"), U("skirt.png")] } }),
  ];
  const l = hwLiveSteps({ inputs: { control: "none", sort: true }, steps, ended: true });
  assert.equal(keys(l), "clip,frame,sort,prompt,video");
  const read = l.find((s) => s.key === HW_STEP.sort)!;
  assert.equal(read.textLabel, "What it read");
  assert.match(read.text!, /^Body \(bust 5, waist 2, hips 4, thighs 3, butt 3\): She has /);
  assert.match(read.text!, /\nOutfit on her: The top sits tight across her bust\.\nOutfit picture 3: a white top$/);
  assert.deepEqual(read.media!.map((m) => m.label), ["Picture 1", "Picture 2", "Picture 3", "The reel frame (context only)"]);
  assert.deepEqual(l.find((s) => s.key === HW_STEP.video)!.media!.map((m) => m.label).slice(1), ["@Image1 · Face", "@Image2 · Bust", "@Image3 · Body, grey", "@Image4 · Outfit", "@Image5 · Outfit"]);
});
ok("OF3: the props read in words (what each replaces) and named Prop after the outfits", () => {
  const steps: StepRead[] = [
    row("sort", "done", { outputs: { json: { body: {}, wear: "", her: [], outfits: [], props: [{ picture: 3, what: "a black motorcycle", replaces: "the white scooter" }, { picture: 4, what: "a pink cup", replaces: "" }] } } }),
    row("prompt", "done", { inputs: { refs: { ...refs, angle: null, expressions: null, bust: null }, extras: [], outfits: [{ url: U("top.png"), words: "" }], props: [{ url: U("bike.png"), words: "" }], grey: { bust: false, body: false } } }),
    row("video", "done", { inputs: { reference_videos: [U("drv.mp4")], reference_images: [refs.face, refs.body, U("top.png"), U("bike.png")] } }),
  ];
  const l = hwLiveSteps({ inputs: { control: "none", sort: true }, steps, ended: true });
  assert.match(l.find((s) => s.key === HW_STEP.sort)!.text!, /Prop picture 3: a black motorcycle · replaces the white scooter\nProp picture 4: a pink cup · added to the scene$/);
  assert.deepEqual(l.find((s) => s.key === HW_STEP.video)!.media!.map((m) => m.label).slice(1), ["@Image1 · Face", "@Image2 · Body", "@Image3 · Outfit", "@Image4 · Prop"]);
});
ok("OF8: what the read adds to the prompt's lines, after the props", () => {
  const steps: StepRead[] = [
    row("sort", "done", { outputs: { json: { body: {}, wear: "", her: [], outfits: [], props: [], additions: [{ line: "MOVEMENT", text: "She sits on the bike, then rides off." }, { line: "SETTING", text: "  " }, "x"] } } }),
  ];
  const l = hwLiveSteps({ inputs: { control: "none", sort: true }, steps, ended: true });
  assert.match(l.find((s) => s.key === HW_STEP.sort)!.text!, /^Added to MOVEMENT: She sits on the bike, then rides off\.$/);
});
ok("OF11: the read's OUTFIT rewrite for the notes, last", () => {
  const steps: StepRead[] = [row("sort", "done", { outputs: { json: { body: {}, wear: "", her: [], outfits: [], props: [], additions: [], outfit_line: "she first wears @Image4, then @Image5" } } })];
  assert.equal(hwLiveSteps({ inputs: { control: "none", sort: true }, steps, ended: true }).find((s) => s.key === HW_STEP.sort)!.text, "OUTFIT rewritten for your notes: she first wears @Image4, then @Image5");
});
ok("the skeleton's steps; the 3D previs shows its own prompt; her 360° videos after the driver", () => {
  const sk = hwLiveSteps({
    inputs: { control: "skeleton", videos: [{ url: U("v360.mp4"), role: "face" }] },
    steps: [row("clip", "done", { outputs: { url: U("c.mp4"), cut: 8 } }), row("points", "done", { outputs: { points: [{ x: 1, y: 2 }, { x: 3, y: 4 }] } }), row("mask", "done", { outputs: { video: U("mask.mp4"), usd: 0.0055 } }), row("driver", "running")],
    ended: false,
  });
  assert.equal(states(sk), "clip:done,points:done,mask:done,driver:running,prompt:waiting,video:waiting");
  assert.equal(sk[1].line, "2 points on the first frame");
  assert.deepEqual(sk[2].media, [{ url: U("mask.mp4"), kind: "video", label: "Her mask" }]);
  const vid = hwLiveSteps({ inputs: { control: "skeleton", videos: [{ url: U("v360.mp4"), role: "face" }] }, steps: [row("video", "done", { inputs: { reference_videos: [U("drv.mp4"), U("v360.mp4")], reference_images: [] } })], ended: true })[0];
  assert.deepEqual(vid.media!.map((m) => m.label), ["@Video1 · the skeleton driver", "@Video2 · her face video"]);
  const clay = hwLiveSteps({ inputs: { control: "clay" }, steps: [row("clay", "done", { inputs: { prompt: "A grey clay dummy …", duration: 6, refers: [{ url: U("clip.mp4"), type: "video" }] }, outputs: { video: U("clay.mp4") } })], ended: true })[0];
  assert.equal(clay.text, "A grey clay dummy …");
  // LS3c: Show prompt lists the clip its @Video1 names, not the previs it made
  assert.deepEqual(clay.refs, [{ url: U("clip.mp4"), kind: "video", label: "The clip" }]);
  assert.equal(clay.media?.[0].url, U("clay.mp4"));
  assert.equal(clay.textLabel, "Prompt");
  assert.equal(clay.line, "Wan 3.0 480p · 6 s");
});

console.log("S · Seedance creative");
const neonIn = { model: "google/gemini-4-neon", system: "his system prompt", parts: [{ text: "preamble" }, { text: "[ATTACHMENT @Video1 — the clip]" }, { file: U("clip.mp4"), kind: "video" }, { text: "[ATTACHMENT @Image1 — her face]" }, { file: U("face.png"), kind: "image" }] };
const report = (ok: boolean) => ({ ok, wordCount: 182, errors: ok ? [] : [{ message: "@Image3 is not in the manifest" }], warnings: [{ message: "Over 8 images" }] });
ok("a check that passed: written · checked · full prompt · Seedance; no plan, no repair, no draft", () => {
  const steps = [
    row("plan", "done"), row("write", "done", { usd: 0.04, inputs: neonIn, outputs: { text: "draft" } }),
    row("check", "done", { outputs: { prompt: "draft", ok: true, report: report(true) } }), row("repair", "skipped"),
    row("final", "done", { outputs: { prompt: "The full prompt", repaired: false } }),
    row("video", "running", { inputs: { prompt: "The full prompt", reference_images: [U("face.png")], duration: 8, resolution: "720p" } }),
  ];
  const l = scLiveSteps({ inputs: {}, steps, ended: false });
  assert.equal(states(l), "write:done,check:done,final:done,video:running");
  assert.deepEqual(l[0].media!.map((m) => `${m.kind}:${m.label}`), ["video:@Video1 — the clip", "image:@Image1 — her face"]);
  assert.equal(l[0].text, null);
  assert.equal(l[1].line, "Passed · 182 words · 1 warning");
  assert.equal(l[1].text, "Over 8 images");
  assert.equal(l[2].text, "The full prompt");
  assert.equal(l[3].line, "Generating at Atlas");
  assert.deepEqual(l[3].rows, [{ label: "Duration", value: "8 s" }, { label: "Resolution", value: "720p" }]);
  assert.equal(l[3].media![0].label, "@Image1");
});
ok("a check that failed: Neon's first prompt, the problems, the repair", () => {
  const steps = [
    row("plan", "done"), row("write", "done", { inputs: neonIn, outputs: { text: "first draft" } }),
    row("check", "done", { outputs: { prompt: "first draft", ok: false, report: report(false) } }),
    row("repair", "done", { usd: 0.05 }), row("final", "done", { outputs: { prompt: "Fixed prompt", repaired: true } }),
  ];
  const l = scLiveSteps({ inputs: {}, steps, ended: false });
  assert.equal(states(l), "write:done,check:done,repair:done,final:done,video:waiting");
  assert.equal(l[0].text, "first draft");
  assert.equal(l[1].line, "1 problem · 182 words · 1 warning");
  assert.equal(l[1].text, "@Image3 is not in the manifest\nOver 8 images");
  assert.equal(l[3].line, "After the repair");
  // the check failed and the repair has not started yet: it waits
  const waiting = scLiveSteps({ inputs: {}, steps: steps.slice(0, 3), ended: false });
  assert.equal(states(waiting), "write:done,check:done,repair:waiting,final:waiting,video:waiting");
});
ok("the plan shows only when it failed (a bad request); nothing else waits on an ended run", () => {
  const l = scLiveSteps({ inputs: {}, steps: [row("plan", "failed", { error: "The clip must be your own file." })], ended: true });
  assert.equal(states(l), "plan:failed");
  assert.equal(l[0].error, "The clip must be your own file.");
  assert.equal(states(scLiveSteps({ inputs: {}, steps: [], ended: false })), "write:waiting,check:waiting,final:waiting,video:waiting");
});
ok("settings rows: plain values only, no prompt / model / files / character / note", () => {
  assert.deepEqual(settingsRowsOf({ prompt: "x", model: "m", characterId: "c", note: "n", reference_images: [U("a")], generate_audio: true, ratio: "9:16", seed: 42 }), [
    { label: "Generate audio", value: "On" }, { label: "Ratio", value: "9:16" }, { label: "Seed", value: "42" },
  ]);
  assert.deepEqual(settingsRowsOf(null), []);
});

console.log("O · the model step");
ok("the model step: main while it waits too, Open only once its inputs are known", () => {
  const waiting = hwLiveSteps({ inputs: hwInputs, steps: [], ended: false }).find((s) => s.key === HW_STEP.video)!;
  assert.equal(waiting.main, true);
  assert.equal(waiting.open, undefined);
  assert.equal(waiting.text, null);
  const sc = scLiveSteps({ inputs: {}, steps: [row("video", "running", { inputs: { model: "bytedance/seedance-2.5/reference-to-video", prompt: "@Image1 smiles", reference_images: [U("f.png")] } })], ended: false }).find((s) => s.key === SC_STEP.video)!;
  assert.equal(sc.open?.label, "Open in Seedance 2.5");
  assert.equal(sc.text, "@Image1 smiles");
  // only the model step is main
  assert.equal(hwLiveSteps({ inputs: hwInputs, steps: hwDone, ended: true }).filter((s) => s.main).length, 1);
  // MP1: a run with HappyWan Prime names it, and opens it on its own (a run from before MP1 = HappyWan)
  const std = hwLiveSteps({ inputs: hwInputs, steps: hwDone, ended: true }).find((s) => s.key === HW_STEP.video)!;
  assert.deepEqual([std.name, std.open?.label], ["HappyWan", "Open in HappyWan"]);
  const PRIME = "alibaba/happywan-prime/reference-to-video";
  const primeDone = hwDone.map((r) => (r.key === HW_STEP.video ? { ...r, inputs: { ...r.inputs, model: PRIME } } : r));
  const pv = hwLiveSteps({ inputs: { ...hwInputs, model: PRIME }, steps: primeDone, ended: true }).find((s) => s.key === HW_STEP.video)!;
  assert.deepEqual([pv.name, pv.open?.label, pv.line], ["HappyWan Prime", "Open in HappyWan Prime", "Reference-to-video · 720p"]);
  assert.equal(standaloneOf(primeDone[primeDone.length - 1].inputs)!.model, PRIME);
});
ok("its call as that model's own: the app's tags, pictures then videos, plain settings, no run fields", () => {
  const got = standaloneOf(hwDone[hwDone.length - 1].inputs)!;
  assert.equal(got.model, "alibaba/happywan/reference-to-video");
  assert.equal(got.inputs.prompt, "Create a new video. Use @img1 …");
  assert.deepEqual(Object.keys(got.inputs), ["prompt", "reference_images", "reference_videos", "duration", "watermark", "seed", "resolution", "aspect_ratio"]);
  assert.equal(standaloneOf({ model: "custom:happywan-video" }), null);
  assert.equal(standaloneOf(null), null);
  assert.equal(standaloneOf({ prompt: "x" }), null);
  assert.equal(standaloneOf({ model: "m", prompt: "Use @Video1 for the movement and @Image2 for her" })!.inputs.prompt, "Use @vid1 for the movement and @img2 for her");
});
ok("Open in: the bar's draft = that model, her, the prompt, every file in order, the settings", () => {
  const got = standaloneOf(hwDone[hwDone.length - 1].inputs)!;
  const d = openedDraft({ inputs: got.inputs, model: got.model, characterId: "c1" }, newDraft())!;
  assert.equal(d.model, "alibaba/happywan/reference-to-video");
  assert.equal(d.characterId, "c1");
  assert.equal(d.prompt, "Create a new video. Use @img1 …");
  assert.deepEqual(d.pictures.map((p) => `${p.kind}:${p.url.split("/").pop()}`), ["image:face.png", "image:angle.png", "image:expr.png", "image:bust.png", "image:body.png", "image:more.png", "video:marks.mp4"]);
  assert.deepEqual(d.settings[d.model], { duration: 10, watermark: false, seed: -1, resolution: "720p", aspect_ratio: "9:16" });
});

console.log("E · the engines");
ok("Motion control and Seedance creative show steps; plain models don't", () => {
  assert.equal(hasLiveSteps(HW_ENGINE), true);
  assert.equal(hasLiveSteps(SC_ENGINE), true);
  assert.equal(hasLiveSteps("bytedance/seedance-2.5/reference-to-video"), false);
  assert.equal(liveStepsOf("google/nano-banana", { inputs: {}, steps: [], ended: true }), null);
  assert.equal(keys(liveStepsOf(SC_ENGINE, { inputs: {}, steps: [], ended: false })!), [SC_STEP.write, SC_STEP.check, SC_STEP.final, SC_STEP.video].join(","));
});

console.log("Q · the wait for the worker");
// Try 44 (run 70a7c098, 12-14): pressed 10:39:48Z, the worker took it 10:43:36Z (66 Krea 2 runs of the account ahead);
// at 10:41:24Z 9 were going and 11 were ahead of it
const Q0 = "2026-12-14T10:39:48.653Z";
ok("while it waits: the first row runs from the press, with the runs ahead and going; the planned steps wait under it", () => {
  const run = { inputs: { control: "depthFace", scene: true, sort: true }, steps: [], ended: false, queue: { createdAt: Q0, startedAt: null, going: 9, ahead: 11 } };
  const l = liveStepsOf(HW_ENGINE, run)!;
  assert.equal(l[0].key, "queue");
  assert.equal(l[0].name, "Waiting in line");
  assert.equal(l[0].state, "running");
  assert.equal(l[0].startedAt, Q0);
  assert.equal(l[0].line, `11 of your runs ahead of it · 9 going, ${ACCOUNT_RUNS_AT_ONCE} at a time`);
  assert.ok(l.slice(1).every((s) => s.state === "waiting"));
  assert.equal(keys(l.slice(1)), hwPlanOf(run.inputs).join(","));
});
ok("the words: runs ahead · the places full · the worker starting it", () => {
  assert.equal(queueWords(10, 3), `3 of your runs ahead of it · 10 going, ${ACCOUNT_RUNS_AT_ONCE} at a time`);
  assert.equal(queueWords(10, 0), `10 of your runs going, ${ACCOUNT_RUNS_AT_ONCE} at a time`);
  assert.equal(queueWords(2, 0), "The worker is starting it");
});
ok("after: a wait of 30 s or more stays as a done row with its time; a quick start leaves none", () => {
  const long = queueStepOf({ inputs: {}, steps: [], ended: false, queue: { createdAt: Q0, startedAt: "2026-12-14T10:43:36.266Z", going: 0, ahead: 0 } })!;
  assert.equal(long.name, "Waited in line");
  assert.equal(long.state, "done");
  assert.equal(tookOf(long.startedAt, long.finishedAt), "took 3 min 48 s");
  assert.equal(queueStepOf({ inputs: {}, steps: [], ended: true, queue: { createdAt: Q0, startedAt: "2026-12-14T10:40:05.000Z", going: 0, ahead: 0 } }), null);
});
ok("none for a run read without its times, or one that ended before the worker took it", () => {
  assert.equal(queueStepOf({ inputs: {}, steps: [], ended: false }), null);
  assert.equal(queueStepOf({ inputs: {}, steps: [], ended: true, queue: { createdAt: Q0, startedAt: null, going: 0, ahead: 0 } }), null);
  assert.equal(liveStepsOf(SC_ENGINE, { inputs: {}, steps: [], ended: false, queue: null })![0].key, SC_STEP.write);
});

console.log(`live-steps golden: ${n}/${n}`);
