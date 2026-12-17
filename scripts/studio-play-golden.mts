// ST1 · the Studio page's pure logic (src/lib/studio/play.ts) and its "Open in Studio" (studio/fromRow.ts): the draft
// read back, pictures added once and capped, the run's stamp written and read back, a try opened again (from its stamp,
// else from what the model got), and which page a result opens in. No network, no React.
import { LIKE_PICTURE, NOTE_HEAD, STARTS_V, characterOfMedia, countsReset, readTemplateCharacters, readTemplateEngines, readTemplateKind, readTemplateModel, templateModelFor, templateModelSwitch, templatesByEngine, readTemplateRef, studioKindOf, templateRefusal, templateTries, templatesFor, triesByTemplate, studioDefaults, followsPicture, nearestShape, SHAPE_ORDER, SHAPE_USES, orderShapeTiles, shapeKeyOf, shapeOf, shapeRank, startShapeOf, newDraft, openedDraft, picNumbers, ratioOf, readDraft, readStudioStamp, sentSettings, stampOf, studioNoteOf, withPicture, type StudioPic } from "@/lib/studio/play";
import { readdirSync, readFileSync } from "node:fs";
import { normalizeSchema } from "@/lib/models/schema";
import { imageListed } from "@/lib/models/imagePicker";
import { videoListed } from "@/lib/models/videoPicker";
import { initialValues } from "@/components/models/modelsView";
import { panelOf } from "@/components/playground/modelPageView";
import { buildStudioInputs } from "@/components/studio/play/shared";
import { LIKE_VIDEO, autoDurationLabel, autoDurationOf, durationLengths, durationRange, rangeLength, withAutoDuration, isShapeField, nearestLength, studioStarts } from "@/lib/studio/play";
import { buildInputs, placeMedia } from "@/lib/blueprints/model";
import type { FieldSpec, PriceRow } from "@/lib/models/types";
import { pickerPriceOf, priceChipOf } from "@/lib/models/pickerPrice";
import { madeInTargetOf, studioPageTargetOf, studioTargetOf } from "@/components/studio/fromRow";
import { familyByKey, familyOf } from "@/lib/models/videoPicker";
import { imageFamilyByKey, imageFamilyOf, imageVersionOf } from "@/lib/models/imagePicker";
import { modelKeyOf, modelsOf, variantLabels } from "@/lib/models/engineVariants";
import type { CatalogEntry, CatalogModel } from "@/lib/models/types";
import { engineChoicesFor, engineFamily, fitsKind, templateKindOf } from "@/lib/studio/templateKind";
import { FREE_SHAPES, WAN27_RULE, freeSizeRule, obeys, studioFieldsOf, isWan27ImageEdit } from "@/lib/studio/freeSize";
import { classicLabels, offeredSizeField, showsOddSize } from "@/lib/models/sizeClass";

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
const pic = (n: string, kind: "image" | "video" = "image"): StudioPic => ({ url: `${S}/${n}`, kind, label: n, from: "test" });

// TR1 repin: no Tries in the draft (one press = one run)
check("a fresh draft: Seedream 5.5 edit, nothing picked, today's start rules (ST6)", newDraft(), { v: 1, model: "bytedance/seedream-v5.5/edit", prompt: "", pictures: [], settings: {}, characterId: null, template: null, starts: STARTS_V });
check("junk reads back as a fresh draft", [readDraft(null), readDraft({ v: 2 }), readDraft("x")].every((d) => JSON.stringify(d) === JSON.stringify(newDraft())), true);
// NR1 repin: the kept n: 2 is dropped on read-back (no model's N comes back on a later visit). TR1 repin: a kept
// Tries (pages kept before 2026-12-17) is dropped
check("a stored draft reads back: bad pictures dropped, a repeated one once, kinds from the file, an old Tries dropped, no N", readDraft({
  v: 1, model: "m/x", prompt: "hi", tries: 3, characterId: "c1",
  pictures: [{ url: `${S}/a.jpg` }, { url: `${S}/a.jpg` }, { url: "data:x" }, { url: `${S}/r.mp4`, label: "Reel" }, 7],
  settings: { "m/x": { size: "2K", n: 2, bad: { x: 1 } }, other: "nope" },
}), {
  v: 1, model: "m/x", prompt: "hi",
  pictures: [{ url: `${S}/a.jpg`, kind: "image", label: "", from: "" }, { url: `${S}/r.mp4`, kind: "video", label: "Reel", from: "" }],
  settings: { "m/x": { size: "2K" }, other: {} }, characterId: "c1", template: null, starts: STARTS_V,
});
// NR1 (2026-12-17, Adam: "the N should reset … this can be an issue and make multiple photos by mistake"): a model switch
// leaves the model behind on N = 1 (its other settings kept); the model in use keeps its N; a try opened again brings its own
{
  const gpt = "openai/gpt-image-2.6-sunburst/edit";
  const sd = "bytedance/seedream-v5.5/edit";
  const on = { ...newDraft(), model: gpt, settings: { [gpt]: { n: 6, quality: "high", size: "1K" }, other: { num_images: 3, batch_size: 2, seed: 7 } } };
  const away = countsReset(on, { ...on, model: sd })!;
  const back = countsReset(away, { ...away, model: gpt })!;
  const same = { ...on, prompt: "x" };
  const opened = { ...on, model: "other", settings: { ...on.settings, other: { num_images: 4 } } };
  check("NR1 switching away drops N (GPT's n, another model's num_images / batch_size), keeps the rest; back on GPT it starts on 1; the same model keeps N (the same draft); a try opened keeps its own N; nothing to drop → the same draft", [
    away.settings, back.settings[gpt], countsReset(on, same) === same, countsReset(on, opened)!.settings, countsReset(null, on) === on,
  ], [
    { [gpt]: { quality: "high", size: "1K" }, other: { seed: 7 } }, { quality: "high", size: "1K" }, true, { [gpt]: { quality: "high", size: "1K" }, other: { num_images: 4 } }, true,
  ]);
  const kept = readDraft({ v: 1, model: gpt, prompt: "", settings: { [gpt]: { n: 6, quality: "high" } }, starts: STARTS_V });
  check("NR1 a later visit: the kept page's GPT N = 6 is dropped (starts on 1), Quality stays", kept.settings, { [gpt]: { quality: "high" } });
}
// ST6 (2026-12-17, Adam: "it creates in medium quality"): a page kept before ST6 drops a GPT Image model's "medium" once (the
// new start, high, shows); another model's medium, a GPT max, and a medium kept after ST6 stay
{
  const gpt = "openai/gpt-image-2.6-sunburst/edit";
  const kept = { [gpt]: { quality: "medium", moderation: "low", size: "768x1024" }, "openai/gpt-image-2-developer/edit": { quality: "max" }, "xai/grok-imagine-image-2.0/edit": { quality: "medium" } };
  const before = readDraft({ v: 1, model: gpt, prompt: "", settings: kept });
  const after = readDraft({ ...before, settings: { ...before.settings, [gpt]: { ...before.settings[gpt], quality: "medium" } } });
  check("ST6 a page kept before ST6: GPT's medium dropped once (moderation, size, a GPT max and Grok's medium stay); picked again after ST6 it stays", [before.settings, before.starts, after.settings[gpt].quality], [
    { [gpt]: { moderation: "low", size: "768x1024" }, "openai/gpt-image-2-developer/edit": { quality: "max" }, "xai/grok-imagine-image-2.0/edit": { quality: "medium" } }, STARTS_V, "medium",
  ]);
}

const two = [pic("a.jpg"), pic("b.jpg")];
check("a picture goes last, once", [withPicture(two, pic("c.jpg"), 4)?.map((p) => p.label), withPicture(two, pic("a.jpg"), 2)?.map((p) => p.label)], [["a.jpg", "b.jpg", "c.jpg"], ["a.jpg", "b.jpg"]]);
check("a frame goes first; a full model refuses (null)", [withPicture(two, pic("f.png"), 3, true)?.map((p) => p.label), withPicture(two, pic("c.jpg"), 2)], [["f.png", "a.jpg", "b.jpg"], null]);

const d = { ...newDraft(), model: "alibaba/wan-3.0-prime/reference-to-video", prompt: "@Image1 walks", pictures: [pic("f.png"), pic("r.mp4", "video")], settings: { "alibaba/wan-3.0-prime/reference-to-video": { resolution: "720p", duration: 9 }, x: { a: 1 } }, characterId: "anna" };
const st = stampOf(d);
check("the stamp: the model, the prompt as typed, the pictures, this model's settings, the character", st, {
  v: 1, model: "alibaba/wan-3.0-prime/reference-to-video", prompt: "@Image1 walks", pictures: d.pictures, settings: { resolution: "720p", duration: 9 }, characterId: "anna", template: null, edited: false,
});
check("the stamp reads back as written; a blueprint's stamp or junk → null", [JSON.stringify(readStudioStamp(JSON.parse(JSON.stringify(st)))) === JSON.stringify(st), readStudioStamp({ v: 1, bp: "general", step: "swap" }), readStudioStamp(null)], [true, null, null]);

const opened = openedDraft({ studio: st }, newDraft());
check("a try opens again from its stamp (its settings under its model)", [opened?.model, opened?.prompt, opened?.pictures.length, opened?.settings[st.model], opened?.characterId], [st.model, "@Image1 walks", 2, { resolution: "720p", duration: 9 }, "anna"]);
check("a try with no stamp opens from what the model got (prompt, the files, the plain settings)", openedDraft({ inputs: { prompt: "p", images: [`${S}/a.jpg`, `${S}/b.jpg`], size: "2K", refers: [{ url: `${S}/v.mp4`, type: "video" }] }, model: "m/x" }, newDraft()), {
  ...newDraft(), model: "m/x", prompt: "p",
  pictures: [
    { url: `${S}/a.jpg`, kind: "image", label: "From the run", from: "Run" },
    { url: `${S}/b.jpg`, kind: "image", label: "From the run", from: "Run" },
    { url: `${S}/v.mp4`, kind: "video", label: "From the run", from: "Run" },
  ],
  settings: { "m/x": { size: "2K" } },
  // AU1 (#356) repin: a draft carries its sounds (none here)
  sounds: [],
});
check("no stamp and no model → not opened", openedDraft({ inputs: { prompt: "p" } }, newDraft()), null);

// ── where a result opens ──
const RUN = "0f3c2a4e-1b2c-4d5e-8f90-123456789abc";
const ROW = "11111111-2222-4333-8444-555555555555";
check("the note", [studioNoteOf("Seedream 5.5"), NOTE_HEAD], ["Studio · Seedream 5.5", "Studio · "]);
const studioRow = { id: ROW, model: "bytedance/seedream-v5.5/edit", params: { note: "Studio · Seedream 5.5", workflow: { runId: RUN } } };
const bpRow = { id: ROW, model: "x/y", params: { note: "Blueprint · General · Swap", workflow: { runId: RUN } } };
check("a Studio try opens in the Studio (Open in Studio, ?open=<run>)", [studioPageTargetOf(studioRow)?.href, studioPageTargetOf(studioRow)?.label, studioTargetOf(studioRow)?.href], [`/studio?open=${RUN}`, "Open in Studio", `/studio?open=${RUN}`]);
check("a Blueprints try (BK1: the page is gone) opens in the Studio from its run; a row with no run or another note opens in neither", [
  madeInTargetOf(bpRow)?.label, studioPageTargetOf(bpRow), madeInTargetOf({ id: ROW, params: { note: "Studio · X" } }), madeInTargetOf({ id: ROW, params: { note: "Why not", workflow: { runId: RUN } } }),
], ["Open in Studio", null, null, null]);


// ── ST1c: each model's own inputs, the shape settings ──
const sizeOpts = ["2048*2048", "2368*1776", "1776*2368", "2816*1584", "1584*2816", "1536*1536", "1152*2048", "800*1424", "3136*1344"].map((v) => ({ value: v, label: v }));
const seedreamSize = { name: "size", kind: "select", label: "Size", default: "2048*2048", options: sizeOpts } as FieldSpec;
const nanoAspect = { name: "aspect_ratio", kind: "select", label: "Aspect ratio", options: ["1:1", "3:4", "9:16", "16:9"].map((v) => ({ value: v, label: v })) } as FieldSpec;
const wanRatio = { name: "ratio", kind: "select", label: "Ratio", default: "adaptive", options: ["adaptive", "16:9", "9:16"].map((v) => ({ value: v, label: v })) } as FieldSpec;
check("ratios read as people say them", [ratioOf(1584, 2816), ratioOf(2368, 1776), ratioOf(3136, 1344), ratioOf(2048, 2048), ratioOf(1000, 700)], ["9:16", "4:3", "21:9", "1:1", "10:7"]);
check("a reel frame (720×1280) → the largest 9:16 size; a square → 2048*2048; Nano 9:16", [
  nearestShape(sizeOpts, 720, 1280)?.value, nearestShape(sizeOpts, 1000, 1000)?.value, nearestShape(nanoAspect.options!, 1080, 1920)?.value,
], ["1584*2816", "2048*2048", "9:16"]);
check("which shape settings follow picture 1: Seedream's size and Nano's aspect yes, Wan's adaptive ratio no", [followsPicture(seedreamSize), followsPicture(nanoAspect), followsPicture(wanRatio)], [true, true, false]);
check("sent: unset size follows picture 1; a hand-set one stays (SZ1b: a hidden in-between one, 1536², goes as its class's kept 2048²); waiting while picture 1 is read; dropped with no picture", [
  sentSettings([seedreamSize], {}, { w: 720, h: 1280 }),
  sentSettings([seedreamSize], { size: "1536*1536", seed: 7 }, { w: 720, h: 1280 }),
  sentSettings([seedreamSize], { size: "800*1424", seed: 7 }, { w: 720, h: 1280 }),
  sentSettings([seedreamSize, wanRatio], { size: LIKE_PICTURE }, undefined),
  sentSettings([seedreamSize, wanRatio], {}, null),
], [
  { settings: { size: "1584*2816" }, waiting: false },
  { settings: { size: "2048*2048", seed: 7 }, waiting: false },
  { settings: { size: "800*1424", seed: 7 }, waiting: false },
  { settings: {}, waiting: true },
  { settings: {}, waiting: false },
]);
// AR1 · most-used first, the tips, where the Studios start
// AR2 repin: "auto" left the lists (it is always first now); the lists' first is still the start shape
check("AR1 the two orders", [SHAPE_ORDER.image, SHAPE_ORDER.video], [["3:4", "9:16", "4:5", "1:1", "2:3"], ["9:16", "3:4", "1:1", "16:9"]]);
check("AR1 an option's key: a size reads as its ratio, auto / adaptive as auto, the rest none", [shapeKeyOf("1584*2816"), shapeKeyOf("3:4"), shapeKeyOf("4:1"), shapeKeyOf("adaptive"), shapeKeyOf("auto"), shapeKeyOf("custom")], ["9:16", "3:4", "4:1", "auto", "auto", null]);
const allRatios = ["auto", "1:1", "3:2", "2:3", "3:4", "4:3", "4:5", "5:4", "9:16", "16:9", "21:9", "4:1", "1:4", "8:1", "1:8"];
const byRank = (kind: "image" | "video") => allRatios.map((v, i) => ({ v, i, r: shapeRank(shapeKeyOf(v), kind) })).sort((a, b) => a.r - b.r || a.i - b.i).map((x) => x.v);
// AR2 repin (Adam 2026-11-30: adaptive always first, then the order defined): auto moved from after the most-used to first
check("AR1/AR2 pictures: auto, 3:4, 9:16, 4:5, 1:1, 2:3, then today's order", byRank("image"), ["auto", "3:4", "9:16", "4:5", "1:1", "2:3", "3:2", "4:3", "5:4", "16:9", "21:9", "4:1", "1:4", "8:1", "1:8"]);
check("AR1/AR2 videos: auto, 9:16, 3:4, 1:1, 16:9, then today's order", byRank("video"), ["auto", "9:16", "3:4", "1:1", "16:9", "3:2", "2:3", "4:3", "4:5", "5:4", "21:9", "4:1", "1:4", "8:1", "1:8"]);
// AR2 · the picker's tiles as ShapePicker lays them out (one tile per shape, "Picture 1" when the setting follows picture 1)
const tilesOf = (f: FieldSpec, kind: "image" | "video" | undefined, noPicture = false) => {
  const groups: { key: string; at: number }[] = [];
  for (const o of f.options ?? []) {
    const sh = shapeOf(o.value);
    const key = sh ? ratioOf(sh.w, sh.h) : String(o.value);
    if (!groups.some((g) => g.key === key)) groups.push({ key, at: shapeRank(shapeKeyOf(o.value), kind) });
  }
  return orderShapeTiles(groups, kind, !noPicture && followsPicture(f)).map((t) => (t === "picture-1" ? "Picture 1" : t.key));
};
const opt = (vs: string[]) => vs.map((v) => ({ value: v, label: v }));
const wanVideoRatio = { name: "ratio", kind: "select", label: "Ratio", default: "adaptive", options: opt(["16:9", "9:16", "1:1", "adaptive", "21:9", "3:4", "4:3"]) } as FieldSpec;
const autoImage = { name: "aspect_ratio", kind: "select", label: "Aspect ratio", default: "auto", options: opt(["1:1", "16:9", "auto", "9:16", "3:4", "4:3", "2:3"]) } as FieldSpec;
const autoAndPicture = { name: "aspect_ratio", kind: "select", label: "Aspect ratio", default: "1:1", options: opt(["1:1", "16:9", "auto", "9:16", "3:4", "4:3"]) } as FieldSpec;
check("AR2 video with adaptive: adaptive, 9:16, 3:4, 1:1, 16:9, then the model's order", tilesOf(wanVideoRatio, "video"), ["adaptive", "9:16", "3:4", "1:1", "16:9", "21:9", "4:3"]);
check("AR2 picture with auto (its default adapts, no Picture 1): auto, 3:4, 9:16, 1:1, 2:3, then the rest", tilesOf(autoImage, "image"), ["auto", "3:4", "9:16", "1:1", "2:3", "16:9", "4:3"]);
check("AR2 picture with Picture 1 (Seedream, no auto): Picture 1 first, then the most-used, then the rest", tilesOf(seedreamSize, "image"), ["Picture 1", ...tilesOf(seedreamSize, "image", true)]);
check("AR2 Seedream's shapes after Picture 1, unchanged", tilesOf(seedreamSize, "image", true).slice(0, 2), ["3:4", "9:16"]);
check("AR2 both auto and Picture 1: auto, Picture 1, then the most-used", tilesOf(autoAndPicture, "image"), ["auto", "Picture 1", "3:4", "9:16", "1:1", "16:9", "4:3"]);
check("AR2 neither (no auto, no Picture 1 — the Playground): unchanged, the most-used then the model's order", tilesOf(nanoAspect, "image", true), ["3:4", "9:16", "1:1", "16:9"]);
check("AR2 no kind: the model's own order, Picture 1 first as before", [tilesOf(wanRatio, undefined), tilesOf(seedreamSize, undefined)[0]], [["adaptive", "16:9", "9:16"], "Picture 1"]);
check("AR2 the start shape unchanged: 3:4 pictures, 9:16 videos (auto first does not move it)", [startShapeOf(autoImage, "image"), startShapeOf(wanVideoRatio, "video"), startShapeOf(autoAndPicture, "image")], ["3:4", "9:16", "3:4"]);
check("AR1 every tile has its use", allRatios.map((v) => SHAPE_USES[shapeKeyOf(v)!] ?? null).filter((x) => !x), []);
check("AR1 start: Seedream pictures 1776*2368 (3:4), Nano 3:4 / 9:16, Wan 9:16, none for a model without it, none without a kind", [
  startShapeOf(seedreamSize, "image"), startShapeOf(nanoAspect, "image"), startShapeOf(nanoAspect, "video"), startShapeOf(wanRatio, "video"), startShapeOf(wanRatio, "image"), startShapeOf(seedreamSize, undefined),
], ["1776*2368", "3:4", "9:16", "9:16", undefined, undefined]);
check("AR1 sent with a start: unset → the start shape; a hand-set one (SZ1b: 1536² → the kept 2048²) and Like picture 1 stay; no start shape → as before", [
  sentSettings([seedreamSize], {}, { w: 720, h: 1280 }, "image"),
  sentSettings([seedreamSize], { size: "1536*1536" }, { w: 720, h: 1280 }, "image"),
  sentSettings([seedreamSize], { size: LIKE_PICTURE }, { w: 720, h: 1280 }, "image"),
  sentSettings([wanRatio], {}, null, "video"),
  sentSettings([wanRatio], {}, null, "image"),
], [
  { settings: { size: "1776*2368" }, waiting: false },
  { settings: { size: "2048*2048" }, waiting: false },
  { settings: { size: "1584*2816" }, waiting: false },
  { settings: { ratio: "9:16" }, waiting: false },
  { settings: {}, waiting: false },
]);
const F = (o: Partial<FieldSpec>) => ({ kind: "uploads", label: o.name, ...o }) as FieldSpec;
const seedance = [F({ name: "reference_images", accept: "image", maxItems: 30 }), F({ name: "reference_videos", accept: "video", maxItems: 10 }), F({ name: "reference_audios", accept: "audio", maxItems: 10 }), { name: "prompt", kind: "textarea", label: "Prompt" } as FieldSpec];
const im = (n: string) => ({ url: `${S}/${n}.jpg`, kind: "image" as const });
const vd = (n: string) => ({ url: `${S}/${n}.mp4`, kind: "video" as const });
check("Seedance: pictures → reference_images, the reel → reference_videos, in order", buildInputs(seedance, { prompt: "P", settings: {} }, [vd("r"), im("a"), im("b")], null), {
  ok: true, inputs: { prompt: "P", reference_videos: [`${S}/r.mp4`], reference_images: [`${S}/a.jpg`, `${S}/b.jpg`] },
});
const seedream = [{ name: "prompt", kind: "textarea", label: "Prompt" } as FieldSpec, F({ name: "reference_images", accept: "image", maxItems: 2, required: true })];
check("room: a third picture or a video does not fit Seedream; an empty required list is only refused on send", [
  placeMedia(seedream, [im("a"), im("b"), im("c")], false), placeMedia(seedream, [vd("r")], false), placeMedia(seedream, [], false).ok, buildInputs(seedream, { prompt: "P", settings: {} }, [], null),
], [
  { ok: false, error: "This model takes at most 2 files; 3 are ticked." }, { ok: false, error: "This model takes pictures only: untick the reel." }, true, { ok: false, error: "Tick at least one picture." },
]);

check("ST1e: a duration with Smart (-1) starts on Smart; one without, and no duration, keep the model's default", [
  studioDefaults([{ name: "duration", options: [{ value: -1, label: "Smart" }, { value: 5, label: "5 s" }] }]),
  studioDefaults([{ name: "duration", options: [{ value: 5, label: "5 s" }, { value: 10, label: "10 s" }] }]),
  studioDefaults([{ name: "size", options: [] }]),
], [{ duration: -1 }, {}, {}]);
// DU1: the Duration's "Auto" = the reference video's length, the allowed length nearest it (a tie → the longer)
{
  const dur4to15 = { name: "duration", options: [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map((n) => ({ value: n, label: `${n} s` })) };
  const smart = { name: "duration", options: [{ value: -1, label: "Smart" }, ...dur4to15.options] };
  const pick = (a: ReturnType<typeof autoDurationOf>) => ({ offered: a.offered, on: a.on, seconds: a.seconds, waiting: a.waiting, label: autoDurationLabel(a), shown: a.shown.duration ?? null, sent: a.sent.duration ?? null });
  check("DU1: Auto → the nearest allowed length, clamped (9.4 s → 9, 22 s → 15, 2 s → 4)", [9.4, 22, 2].map((v) => pick(autoDurationOf([dur4to15], {}, v))), [
    { offered: true, on: true, seconds: 9, waiting: false, label: "Auto · 9 s", shown: LIKE_VIDEO, sent: 9 },
    { offered: true, on: true, seconds: 15, waiting: false, label: "Auto · 15 s", shown: LIKE_VIDEO, sent: 15 },
    { offered: true, on: true, seconds: 4, waiting: false, label: "Auto · 4 s", shown: LIKE_VIDEO, sent: 4 },
  ]);
  check("DU1: a tie takes the longer (7 s on 4 / 6 / 8 / 10 → 8; 9.5 s on 4–15 → 10)", [
    nearestLength([4, 6, 8, 10], 7), autoDurationOf([dur4to15], {}, 9.5).seconds,
  ], [8, 10]);
  check("DU1: still reading → \"Auto\" alone, Generate waits, nothing sent for the duration", pick(autoDurationOf([dur4to15], {}, undefined)), { offered: true, on: true, seconds: null, waiting: true, label: "Auto", shown: LIKE_VIDEO, sent: null });
  check("DU1: a length picked by hand stays (Auto offered, not on); Auto picked by hand stays on", [
    pick(autoDurationOf([dur4to15], { duration: 6 }, 9.4)), pick(autoDurationOf([dur4to15], { duration: LIKE_VIDEO }, 9.4)),
  ], [
    { offered: true, on: false, seconds: 9, waiting: false, label: "Auto · 9 s", shown: 6, sent: 6 },
    { offered: true, on: true, seconds: 9, waiting: false, label: "Auto · 9 s", shown: LIKE_VIDEO, sent: 9 },
  ]);
  check("DU1: no reference video (or an unreadable one) → no Auto; a stored Auto falls back to the model's default (left out)", [
    pick(autoDurationOf([dur4to15], {}, false)), pick(autoDurationOf([dur4to15], { duration: LIKE_VIDEO }, false)), pick(autoDurationOf([dur4to15], { duration: LIKE_VIDEO }, null)),
  ], [
    { offered: false, on: false, seconds: null, waiting: false, label: "Auto", shown: null, sent: null },
    { offered: false, on: false, seconds: null, waiting: false, label: "Auto", shown: null, sent: null },
    { offered: false, on: false, seconds: null, waiting: false, label: "Auto", shown: null, sent: null },
  ]);
  check("DU1: a model without a duration setting (or a hidden one, or one typed as a number) → no Auto", [
    autoDurationOf([{ name: "resolution", options: [{ value: "720p", label: "720p" }] }], {}, 9.4).offered,
    autoDurationOf([{ ...dur4to15, hidden: true }], {}, 9.4).offered,
    autoDurationOf([{ name: "duration" }], {}, 9.4).offered,
  ], [false, false, false]);
  // AD1: a duration given as a range (DR1's slider) offers Auto too — the length snapped to the step, clamped
  const range4to30 = { name: "duration", min: 4, max: 30, step: 1 };
  check("AD1: a range Duration → Auto (9.4 s → 9, 9.5 s → 10, 2 s → 4, 40 s → 30; step 0.5: 9.3 → 9.5)", [
    pick(autoDurationOf([range4to30], {}, 9.4)), [9.5, 2, 40].map((v) => autoDurationOf([range4to30], {}, v).seconds), rangeLength({ min: 1, max: 10, step: 0.5 }, 9.3),
  ], [{ offered: true, on: true, seconds: 9, waiting: false, label: "Auto · 9 s", shown: LIKE_VIDEO, sent: 9 }, [10, 4, 30], 9.5]);
  check("AD1: a range picked by hand stays; no video → no Auto; a list of lengths is not a range", [
    pick(autoDurationOf([range4to30], { duration: 12 }, 9.4)).sent, autoDurationOf([range4to30], {}, false).offered, durationRange(dur4to15), durationRange(range4to30),
  ], [12, false, null, { min: 4, max: 30, step: 1 }]);
  check("DU1: Smart (-1) is never an Auto candidate; Auto starts over Smart with a video, Smart picked by hand stays", [
    durationLengths(smart)[0], pick(autoDurationOf([smart], {}, 0.5)).sent, pick(autoDurationOf([smart], { duration: -1 }, 9.4)).sent,
  ], [4, 4, -1]);
}
const ACC = "561c2781-1ac1-4914-8501-82ccb4669f37", VAL = "22c3723c-eb50-47ec-9d88-a4d26c81e7aa", ARIA = "5f2aa9bc-399b-4e0b-a563-0819c914d363";
const ch = (who: string, f: string) => `https://storage.ascensuslab.com/characters/${ACC}/${who}/templates/${f}`;
check("ST1g: the character a try is about — one character's pictures (a reel and an outfit beside them) → her; none or two → nobody", [
  characterOfMedia(["https://storage.ascensuslab.com/trends/media/x.mp4", ch(VAL, "bodies.png"), ch(VAL, "faces.png"), `https://storage.ascensuslab.com/wardrobe/${ACC}/outfit/1.jpeg`]),
  characterOfMedia(["https://storage.ascensuslab.com/trends/media/x.mp4"]),
  characterOfMedia([ch(VAL, "a.png"), ch(ARIA, "b.png")]),
  characterOfMedia([]),
], [VAL, null, null, null]);
// ST2 · prompt templates
const T1 = { id: "0b1f6a64-1d2e-4c3b-9a8b-7c6d5e4f3a21", name: "Anna swap" }, T2 = { id: "1c2a7b75-2e3f-4d4c-8b9c-8d7e6f5a4b32", name: "Walk" };
const dt = { ...d, template: T1 };
check("ST2 the stamp carries the template; edited when the prompt differs from its saved text; reads back; opens with it", [
  stampOf(dt, "@Image1 walks").template, stampOf(dt, "@Image1 walks").edited, stampOf(dt, "@Image1 walks slowly").edited, stampOf(d, "x").edited,
  JSON.stringify(readStudioStamp(JSON.parse(JSON.stringify(stampOf(dt, "y"))))) === JSON.stringify(stampOf(dt, "y")),
  openedDraft({ studio: stampOf(dt, "y") }, newDraft())?.template, readDraft({ ...dt }).template, readDraft({ ...d, template: { id: "nope", name: "x" } }).template,
], [T1, false, true, false, true, null, T1, null]); // TPR1 REPIN: an edited try opens with no template (it is basedOn it)
check("ST2 a template ref: an id and a name, trimmed; junk → null", [readTemplateRef({ id: T2.id.toUpperCase(), name: "  Walk " }), readTemplateRef({ id: T2.id, name: " " }), readTemplateRef("x")], [T2, null, null]);
check("ST2 the note names the template", [studioNoteOf("Wan 3.0", "Walk"), studioNoteOf("Wan 3.0", null), studioNoteOf("Wan 3.0")], ["Studio · Wan 3.0 · Walk", "Studio · Wan 3.0", "Studio · Wan 3.0"]);
check("ST2 a template needs a name and a prompt", [templateRefusal(" ", "p"), templateRefusal("n", " "), templateRefusal("x".repeat(81), "p"), templateRefusal("Walk", "@Image1 walks")], [
  "Give the template a name.", "The template's prompt is empty.", "A template's name is at most 80 characters.", null,
]);
check("ST2 the tries by template (the strip's filter): each template's count in first-seen order, and those with none", triesByTemplate([{ template: T1 }, { template: null }, { template: T2 }, { template: T1 }]), {
  none: 1, by: [{ ...T1, n: 2 }, { ...T2, n: 1 }],
});
// ST2c · character tags
check("ST2c a template's characters: ids, lowercased, once each; junk dropped; not a list → none", [
  readTemplateCharacters([VAL.toUpperCase(), VAL, "anna", 3, ARIA]), readTemplateCharacters("x"), readTemplateCharacters(null),
  readTemplateCharacters(Array.from({ length: 40 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`)).length,
], [[VAL, ARIA], [], [], 30]);
const TA = { id: "a", characters: [VAL] }, TB = { id: "b", characters: [] as string[] }, TC = { id: "c", characters: [ARIA, VAL] };
check("ST2c with a character picked her templates come first, the rest after, each in list order; none picked → all in rest", [
  templatesFor([TA, TB, TC], VAL.toUpperCase()), templatesFor([TA, TB, TC], ARIA), templatesFor([TA, TB, TC], null),
], [{ hers: [TA, TC], rest: [TB] }, { hers: [TC], rest: [TA, TB] }, { hers: [], rest: [TA, TB, TC] }]);
const TP = [{ id: T1.id, name: T1.name, prompt: "Swap her." }, { id: T2.id, name: T2.name, prompt: "Walk." }, { id: "c", name: "Copy", prompt: "Swap her." }];
check("ST2c the tries a template made: its stamp; else the same prompt word for word (each such template, marked same); else none", templateTries([
  { id: "r1", template: T2, prompt: "Swap her." }, { id: "r2", template: null, prompt: "Swap her." }, { id: "r3", template: null, prompt: "Swap her. " }, { id: "r4", template: null, prompt: "" },
], TP).map((t) => [t.id, t.template.name, t.same]), [["r1", "Walk", false], ["r2", "Anna swap", true], ["r2", "Copy", true]]);
// TE1 · engine tags (Video Studio)
check("TE1 a template's engines: family keys, lowercased, once each; junk dropped; not a list → none", [
  readTemplateEngines(["Wan", "wan", " seedance ", "x:van", "", 3, "bad key!", "-x"]), readTemplateEngines("wan"), readTemplateEngines(null),
  readTemplateEngines(Array.from({ length: 14 }, (_, i) => `e${i}`)).length,
], [["wan", "seedance", "x:van"], [], [], 10]);
const EW = { id: "w", characters: [VAL], engines: ["wan"] }, ES = { id: "s", characters: [] as string[], engines: ["seedance"] }, EA = { id: "a", characters: [] as string[], engines: [] as string[] }, EB = { id: "b", characters: [VAL], engines: ["seedance", "wan"] };
check("TE1 the menu by engine: this engine's + the untagged (hers first), the others apart; no engine → all here", [
  templatesByEngine([EW, ES, EA, EB], "wan", null), templatesByEngine([EW, ES, EA, EB], "Seedance", VAL), templatesByEngine([EW, ES, EA, EB], "kling", null), templatesByEngine([EW, ES], null, null),
], [
  { here: [EW, EA, EB], other: [ES] }, { here: [EB, ES, EA], other: [EW] }, { here: [EA], other: [EW, ES, EB] }, { here: [EW, ES], other: [] },
]);
check("TE1 an engine key names its family: curated, else the fallback's words; junk → null", [
  familyByKey("wan")?.name, familyByKey("SEEDANCE")?.name, familyByKey("x:van")?.name, familyByKey("nope"), familyOf({ id: "alibaba/wan-3.0/reference-to-video", family: "", vendor: "" }).key, familyOf({ id: "bytedance/seedance-2.5/reference-to-video", family: "", vendor: "" }).key,
], ["Wan", "Seedance", "Van", null, "wan", "seedance"]);
// TE2 · a template's Studio (image / video)
check("TE2 a template's kind reads back: image or video, else none", [readTemplateKind("image"), readTemplateKind("video"), readTemplateKind("Video"), readTemplateKind(null), readTemplateKind(3)], ["image", "video", null, null, null]);
const KV = { kind: "video" as const, engines: ["wan"] }, KI = { kind: "image" as const, engines: ["wan"] }, KIS = { kind: "image" as const, engines: ["seedream"] }, OLDW = { kind: null, engines: ["wan"] }, OLD = { kind: null, engines: [] as string[] }, KI0 = { kind: "image" as const, engines: [] as string[] };
check("TE2 its Studio: its own kind; before TE2 an engine tag means video (TE1 tagged only there), none = both", [KV, KI, KIS, OLDW, OLD, KI0].map(templateKindOf), ["video", "image", "image", "video", null, "image"]);
check("TE2 a video template never in Image Studio, an image one never in Video Studio — the same key (wan) in both; kind-less untagged in both", [
  [KV, KI, KIS, OLDW, OLD, KI0].map((t) => fitsKind(t, "image")), [KV, KI, KIS, OLDW, OLD, KI0].map((t) => fitsKind(t, "video")),
], [[false, true, true, false, true, true], [true, false, false, true, true, false]]);
const IS = { id: "is", characters: [] as string[], engines: ["seedream"], kind: "image" as const }, IN = { id: "in", characters: [VAL], engines: ["nano-banana"], kind: "image" as const }, IA = { id: "ia", characters: [] as string[], engines: [] as string[], kind: "image" as const };
const VW = { id: "vw", characters: [VAL], engines: ["wan"], kind: "video" as const }, VS = { id: "vs", characters: [] as string[], engines: ["seedance"], kind: "video" as const }, OA = { id: "oa", characters: [] as string[], engines: [] as string[], kind: null };
const LIST = [VW, IS, VS, IN, OA, IA];
const menu = (kind: "image" | "video", engine: string, who: string | null) => {
  const r = templatesByEngine(LIST.filter((t) => fitsKind(t, kind)), engine, who);
  return { here: r.here.map((t) => t.id), other: r.other.map((t) => t.id) };
};
check("TE2 the menus: Image Studio with Seedream / Nano Banana (Valentine picked) / Wan image; Video Studio with Wan — no video template in Image Studio", [
  menu("image", "seedream", null), menu("image", "nano-banana", VAL), menu("image", "wan", null), menu("video", "wan", null),
], [
  { here: ["is", "oa", "ia"], other: ["in"] }, { here: ["in", "oa", "ia"], other: ["is"] }, { here: ["oa", "ia"], other: ["is", "in"] }, { here: ["vw", "oa"], other: ["vs"] },
]);
// TM2 · a template's own model (Bartolic 12-17: "we assign that prompt a model")
check("TM2 a template's model reads back: a catalog id, trimmed; junk → none", [
  readTemplateModel(" google/nano-banana-3/edit "), readTemplateModel("openai/gpt-image-2.6-sunburst/edit"), readTemplateModel("bad id!"), readTemplateModel("/x"), readTemplateModel(3), readTemplateModel(null), readTemplateModel("a".repeat(130)),
], ["google/nano-banana-3/edit", "openai/gpt-image-2.6-sunburst/edit", "", "", "", "", ""]);
const NB3 = "google/nano-banana-3/edit", GPT = "openai/gpt-image-2.6-sunburst/edit", SD = "bytedance/seedream-v5.5/edit";
check("TM2 picking switches to its model: listed + not in use → it; in use / none → no switch; not listed → refused; list not read → trusted", [
  templateModelSwitch({ model: NB3 }, SD, new Set([NB3, SD])), templateModelSwitch({ model: NB3 }, NB3, new Set([NB3])), templateModelSwitch({}, SD, new Set([SD])),
  templateModelSwitch({ model: NB3 }, SD, new Set([SD])), templateModelSwitch({ model: GPT }, SD, null), templateModelSwitch({ model: "bad id!" }, SD, null),
], [{ to: NB3, refused: false }, { to: null, refused: false }, { to: null, refused: false }, { to: null, refused: true }, { to: GPT, refused: false }, { to: null, refused: false }]);
const MN = { id: "mn", characters: [] as string[], engines: [] as string[], model: NB3 }, MG = { id: "mg", characters: [VAL], engines: [] as string[], model: GPT }, MS = { id: "ms", characters: [] as string[], engines: ["seedream"] }, MA = { id: "ma", characters: [] as string[], engines: [] as string[] };
const byModel = (engine: string, model: string | null, who: string | null = null) => {
  const r = templatesByEngine([MN, MG, MS, MA], engine, who, model);
  return { here: r.here.map((t) => t.id), other: r.other.map((t) => t.id) };
};
check("TM2 the menu with the exact model in use: its own templates + the model-less that fit (as before); another model's apart; no model given → families as before", [
  byModel("nano-banana", NB3), byModel("gpt-image", GPT, VAL), byModel("seedream", SD), byModel("nano-banana", null),
], [
  { here: ["mn", "ma"], other: ["mg", "ms"] }, { here: ["mg", "ma"], other: ["mn", "ms"] }, { here: ["ms", "ma"], other: ["mn", "mg"] }, { here: ["mn", "mg", "ma"], other: ["ms"] },
]);
const VERS = new Map([[SD, { family: { key: "seedream" } }], ["bytedance/seedream-v4", { family: { key: "seedream" } }], [GPT, { family: { key: "gpt-image" } }], [NB3, { family: { key: "nano-banana" } }]]);
check("TM2 Set a model: the first favourite of its family tags (any when none), then that family's first listed, then the first favourite; nothing listed → none", [
  templateModelFor(["nano-banana"], [SD, GPT, NB3], VERS), templateModelFor([], [GPT, SD], VERS), templateModelFor(["seedream"], [GPT], VERS), templateModelFor(["flux"], ["x/y", GPT], VERS), templateModelFor(["flux"], null, VERS), templateModelFor([], [SD], null), templateModelFor([], [SD], new Map()),
], [NB3, GPT, SD, GPT, SD, null, null]);
check("TE2 a tag is read in its kind's families (same key, other family where they differ); the choices are that kind's Featured", [
  engineFamily("image", "minimax")?.name, engineFamily("video", "minimax")?.name, engineFamily("image", "seedream")?.name, engineFamily("video", "seedream")?.name, imageFamilyByKey("x:van")?.name, imageFamilyByKey("nope"),
  imageFamilyOf({ id: "bytedance/seedream-v5.5/edit", family: "", vendor: "" }).key, imageFamilyOf({ id: "google/nano-banana-2/edit-developer", family: "", vendor: "" }).key,
  engineChoicesFor("image", "flux", "seedream"), engineChoicesFor("video", "wan").slice(0, 2),
], ["MiniMax Image", "MiniMax Hailuo", "Seedream", null, "Van", null, "seedream", "nano-banana", ["seedream", "nano-banana", "gpt-image", "grok", "flux"], ["seedance", "wan"]]);
// ST2d · a try's references numbered as the Studio's tiles show them
check("ST2d pictures 1, 2…, videos Video 1, Video 2…, each counted on its own", picNumbers([{ kind: "video" }, { kind: "image" }, { kind: "image" }, { kind: "video" }]), ["Video 1", "1", "2", "Video 2"]);
// SP1 · the two Studios
const VIDS = new Set(["minimax/hailuo-02/fast"]);
check("SP1 which Studio a model belongs in: the catalog's video models, else its id; the rest image", [
  studioKindOf("alibaba/wan-3.0-prime/reference-to-video"), studioKindOf("bytedance/seedance-2.5-flash/reference-to-video"), studioKindOf("kwaivgi/kling-v2.6-pro/image-to-video"),
  studioKindOf("minimax/hailuo-02/fast"), studioKindOf("minimax/hailuo-02/fast", VIDS), studioKindOf("bytedance/seedream-v5.5/edit", VIDS), studioKindOf("openai/gpt-image-2.6-flare/edit"), studioKindOf("google/nano-banana-2/edit-developer"),
], ["video", "video", "video", "image", "video", "image", "image", "image"]);
// OP8 D5: the two addresses only redirect; a hand-off goes straight to /studio with the kind (the redirect's own query)
{
  const { studioHref } = await import("@/lib/studio/studioHref");
  check("SP1 the two Studios' addresses (/studio?…&kind=)", [studioHref("image"), studioHref("video"), studioHref("video", "open=r1&model=a%2Fb"), studioHref("image", "kind=video&from=x")], ["/studio?kind=image", "/studio?kind=video", "/studio?open=r1&model=a%2Fb&kind=video", "/studio?kind=video&from=x"]);
}
// PR2 · the engine menu's price chip (lib/models/pickerPrice.ts): the kind's unit, the native range, extras → "from"
const tier = (label: string, usd: number, unit: string, extra: Partial<PriceRow> = {}): PriceRow => ({ label, unit, usd, officialUsd: usd, discountText: "", estimated: false, quoteDefaults: null, ...extra });
const chip = (rows: PriceRow[], kind: "video" | "image") => priceChipOf(pickerPriceOf({ rows }, kind))?.label ?? null;
check("PR2 price chips: Wan (upscaled tiers out), sound on/off, estimated, per video, extras, per image, per run, none", [
  chip([tier("480P", 0.04, "/s"), tier("720P-ESR", 0.064, "/s"), tier("4K", 0.16, "/s"), tier("4K-ESR", 0.59168, "/s")], "video"),
  chip([tier("Standard · Sound disabled", 0.0952, "/s"), tier("Standard · Sound enabled", 0.119, "/s")], "video"),
  chip([tier("480p", 0.13971204, "/s (estimated)", { estimated: true }), tier("4k", 1.225297125, "/s (estimated)", { estimated: true }), tier("Video tokens · with reference video", 8.32, "/1M video tokens")], "video"),
  chip([tier("720P", 1.2, "/video"), tier("4K", 1.8, "/video")], "video"),
  chip([tier("768P", 0.08, "/s"), tier("2K", 0.13, "/s"), tier("Additional reference image (after first 5)", 0.04, "/image")], "video"),
  chip([tier("Standard", 0.0344, "/pic")], "image"),
  chip([tier("1K + Web Search disabled", 0.08, "/pic"), tier("4K + Web Search enabled", 0.19, "/pic")], "image"),
  chip([tier("HD disabled", 0.0857142857, "/task"), tier("HD enabled", 0.12857142855, "/task")], "image"),
  chip([tier("Price for the output image", 0.05, "/pic", { estimated: true }), tier("Price for the input image", 0.008, "/pic", { estimated: true })], "image"),
  chip([tier("Calculated from inputs", 0, "/s", { estimated: true })], "video"),
  chip([tier("Generated image", 0.05, "/MP")], "image"),
], ["$0.04–0.16/s", "$0.095–0.12/s", "≈$0.14–1.23/s", "$1.20–1.80/video", "from $0.08/s", "$0.034/image", "$0.08–0.19/image", "$0.086–0.13/run", "from $0.05/image", null, null]);
check("PR2 the chip's tooltip names the upscaled top and an estimate", [
  priceChipOf(pickerPriceOf({ rows: [tier("480P", 0.04, "/s"), tier("4K", 0.16, "/s"), tier("4K-ESR", 0.59168, "/s")] }, "video"))?.title,
  priceChipOf(pickerPriceOf({ rows: [tier("480p", 0.14, "/s (estimated)", { estimated: true })] }, "video"))?.title,
], ["$0.04–0.16 per second, by the settings picked · list price", "About $0.14 per second · list price, estimated: the exact price is shown before it runs"]);
// PR2b · "/MP" tiers labelled "Per image, …" (GPT Image 2.5 Dev builds): a flat price per image, the unit mislabelled
const GPT_MP = [
  tier("Per image, 1K (total pixels <= 2 MP)", 0.03, "/MP", { estimated: true }),
  tier("Per image, 2K (total pixels <= 5 MP)", 0.05, "/MP", { estimated: true }),
  tier("Per image, 4K (total pixels <= 8.29 MP)", 0.08, "/MP", { estimated: true }),
];
check("PR2b \"Per image\" /MP chips: GPT Image 2.5 Dev tiers, one tier, per-image tiers win, before per-run, extras, other /MP out, video ignores /MP", [
  chip(GPT_MP, "image"),
  chip([GPT_MP[1]], "image"),
  chip([tier("Square · 576×576", 0.00912384, "/pic"), tier("Square HD 2K · 2048×2048", 0.11534336, "/pic"), tier("Per image, 1K", 0.5, "/MP")], "image"),
  chip([tier("Base", 0.05, "/task"), tier("Per image, 1K", 0.03, "/MP")], "image"),
  chip([...GPT_MP, tier("Price for the input image", 0.008, "/pic")], "image"),
  chip([tier("Generated image", 0.05, "/MP"), tier("Custom size · per megapixel", 0.0275, "/MP"), tier("Output, up to 4 MP", 0.01, "/MP")], "image"),
  chip(GPT_MP, "video"),
], ["≈$0.03–0.08/image", "≈$0.05/image", "$0.0091–0.12/image", "≈$0.03/image", "from ≈$0.03/image", null, null]);
check("PR2b the chip's tooltip says how the /MP list was read", [
  priceChipOf(pickerPriceOf({ rows: GPT_MP }, "image"))?.title,
], [
  "About $0.03–0.08 per image, by the settings picked · list says /MP, read as a flat price per image · list price, estimated: the exact price is shown before it runs",
]);
// EV1 · the engine menu's models and variants (lib/models/engineVariants.ts): one row per model, its default variant
check("EV1 a model's key: the developer mark and the mode segment dropped; a model-named last segment kept", [
  modelKeyOf("google/nano-banana-2/edit-developer"), modelKeyOf("google/nano-banana-2.1-developer/reference-to-image"), modelKeyOf("xai/grok-imagine-image-2.0-developer/edit"),
  modelKeyOf("google/nano-banana-pro/edit-ultra"), modelKeyOf("black-forest-labs/flux-kontext-dev"), modelKeyOf("qwen-image-3.0/edit"),
], ["google/nano-banana-2", "google/nano-banana-2.1", "xai/grok-imagine-image-2.0", "google/nano-banana-pro/edit-ultra", "black-forest-labs/flux-kontext-dev", "qwen-image-3.0"]);
const ent = (id: string, name: string, developer = false) => ({ id, name, developer, kind: "image", task: "image-to-image", family: "", vendor: "" }) as unknown as CatalogEntry;
const EV = [
  ent("google/nano-banana-2.1/edit", "Nano Banana 2.1 Edit"), ent("google/nano-banana-2.1/reference-to-image", "Nano Banana 2.1 Reference to Image"),
  ent("google/nano-banana-2.1-developer/edit", "Nano Banana 2.1 Developer Edit", true), ent("google/nano-banana-2.1-developer/reference-to-image", "Nano Banana 2.1 Developer Reference to Image", true),
  ent("openai/gpt-image-2.5-flare/edit", "GPT Image 2.5 Flare Edit"), ent("openai/gpt-image-2.5-flare-developer/edit", "GPT Image 2.5 Flare Developer Edit", true),
  ent("openai/gpt-image-2.6-sunburst/edit", "GPT Image 2.6 Sunburst Edit"), ent("bytedance/seedream-v5.5/layer-decomposition", "Seedream v5.5 Layer Decomposition"), ent("bytedance/seedream-v5.5/edit", "Seedream v5.5 Edit"),
].map(imageVersionOf);
const evm = modelsOf(EV);
check("EV1 models: one per model; the default = a daily pick, else Dev where it matches (Nano Banana), else plain (GPT Image 2.5); Edit first", evm.map((m) => [m.name, m.preferred.id, m.variants.map((v) => variantLabels(m).get(v.id))]), [
  ["Nano Banana 2.1", "google/nano-banana-2.1-developer/edit", ["Edit · Dev", "Edit", "From video", "From video · Dev"]],
  ["GPT Image 2.5 Flare", "openai/gpt-image-2.5-flare/edit", ["Edit", "Edit · Dev"]],
  ["GPT Image 2.6 Sunburst", "openai/gpt-image-2.6-sunburst/edit", ["Edit"]],
  ["Seedream 5.5", "bytedance/seedream-v5.5/edit", ["Edit", "Layers"]],
]);

// ── AP1 (2026-12-04, Bartolic: "all models must have all parameters same from atlas") — every Studio model in the saved
// schemas: the Settings fold shows every setting of the schema (the Seed included); ST1's rule table = the starting values ──
{
  const snap = JSON.parse(readFileSync("src/lib/models/catalog.snapshot.json", "utf8")) as { models: CatalogEntry[] };
  const dir = "scripts/fixtures/models/schemas";
  const studio = new Map<string, { kind: "image" | "video"; fields: FieldSpec[] }>();
  for (const file of readdirSync(dir)) {
    const m = snap.models.find((e) => `${e.id.replaceAll("/", "-")}.json` === file);
    if (!m || !(imageListed(m) || videoListed(m))) continue;
    const k = m.kind === "video" ? "video" : "image";
    // FM1: the Studio's view — a free-text size becomes its formats × classes (lib/studio/freeSize)
    studio.set(m.id, { kind: k, fields: studioFieldsOf(m.id, normalizeSchema(m, JSON.parse(readFileSync(`${dir}/${file}`, "utf8"))).fields, k) });
  }
  /** what the Studio shows and sends for a model, `saved` = the page's (or an old try's) settings for it — as StudioPlay does */
  const studioOf = (id: string, saved: Record<string, string | number | boolean> = {}) => {
    const { kind, fields } = studio.get(id)!;
    const set = { ...studioStarts(fields, kind), ...saved };
    const values = { ...initialValues(fields), ...studioDefaults(fields), ...set };
    const panel = panelOf({ fields, kind }, values);
    const shown = [...panel.settings.map((r) => r.field.name), ...(panel.seed ? [panel.seed.name] : [])];
    const sent = sentSettings(fields, set, null, kind).settings;
    const tries: { url: string; kind: "image" | "video" }[][] = [[{ url: `${S}/a.jpg`, kind: "image" }], [{ url: `${S}/v.mp4`, kind: "video" }], [{ url: `${S}/a.jpg`, kind: "image" }, { url: `${S}/v.mp4`, kind: "video" }], []];
    let b = buildStudioInputs(fields, "x", sent, tries[0]);
    for (const media of tries.slice(1)) if (!b.ok) b = buildStudioInputs(fields, "x", sent, media);
    return { kind, shown, body: b.ok ? b.inputs : ({ error: b.error } as Record<string, unknown>) };
  };
  // DU1: on Seedance 2.0 reference-to-video (Smart + 4–15 s), a 9.4 s @Video1 → the panel's Duration and the sent body
  // (= the estimate's inputs, builtKey) carry 9, never the word
  {
    const id = "bytedance/seedance-2.0/reference-to-video";
    const { kind, fields } = studio.get(id)!;
    const a = autoDurationOf(fields, {}, 9.4);
    const values = { ...initialValues(fields), ...studioDefaults(fields), ...a.shown };
    const row = withAutoDuration(panelOf({ fields, kind }, values).settings, a).find((r) => r.field.name === "duration")!;
    const sent = sentSettings(fields, { ...studioStarts(fields, kind), ...a.sent }, null, kind).settings;
    const b = buildStudioInputs(fields, "x", sent, [{ url: `${S}/a.jpg`, kind: "image" }, { url: `${S}/v.mp4`, kind: "video" }]);
    check("DU1 Seedance 2.0 r2v: Auto on a 9.4 s video → \"Auto · 9 s\" first and the only one on, Smart after it, the body (and so the estimate) sends duration 9", [
      a.on, row.options.filter((o) => o.on).map((o) => o.label), row.options[1].label, b.ok ? b.inputs.duration : b.error,
    ], [true, ["Auto · 9 s"], "Smart", 9]);
  }
  // AD1: on a real range Duration (MAGI 2 / Kling 4.0…), a 9.4 s @Video1 → the row's Auto button on at 9, the body sends 9
  {
    const hit = [...studio].find(([, m]) => m.kind === "video" && m.fields.some((f) => f.name === "duration" && !f.hidden && durationRange(f)));
    if (!hit) check("AD1: the catalog has a range Duration", false, true);
    else {
      const [id, { kind, fields }] = hit;
      const a = autoDurationOf(fields, {}, 9.4);
      const values = { ...initialValues(fields), ...studioDefaults(fields), ...a.shown };
      const row = withAutoDuration(panelOf({ fields, kind }, values).settings, a).find((r) => r.field.name === "duration")!;
      const sent = sentSettings(fields, { ...studioStarts(fields, kind), ...a.sent }, null, kind).settings;
      const want = rangeLength(durationRange(fields.find((f) => f.name === "duration")!)!, 9.4);
      const tries: { url: string; kind: "image" | "video" }[][] = [[{ url: `${S}/v.mp4`, kind: "video" }], [{ url: `${S}/a.jpg`, kind: "image" }], [{ url: `${S}/a.jpg`, kind: "image" }, { url: `${S}/v.mp4`, kind: "video" }], []];
      const b = tries.map((m) => buildStudioInputs(fields, "x", sent, m)).find((x) => x.ok);
      check(`AD1 ${id}: a range Duration's Auto → the slider's button on, the body sends ${want}`, [row.control, row.auto, b?.ok ? b.inputs.duration : "no body"], ["range", { on: true, seconds: want }, want]);
    }
  }
  const bad: string[] = [];
  const ruleBad: string[] = [];
  for (const [id, { kind, fields }] of studio) {
    const r = studioOf(id);
    const panel = panelOf({ fields, kind }, initialValues(fields));
    const media = new Set(panel.media.map((g) => g.field.name));
    // OW1 (2026-12-14): a setting that only matters with another's value (frame_count with a gif) is shown only then
    const shownWith = (f: FieldSpec) => r.shown.includes(f.name) || (!!f.onlyWith && studioOf(id, { [f.onlyWith.field]: f.onlyWith.value }).shown.includes(f.name));
    for (const f of fields) if (!f.hidden && f !== panel.prompt && !media.has(f.name) && f.options?.length !== 1 && !shownWith(f)) bad.push(`${id} ${f.name}`);
    for (const f of fields) if (f.onlyWith && (r.shown.includes(f.name) || f.name in r.body)) bad.push(`${id} ${f.name}: shown or sent without ${f.onlyWith.field} ${f.onlyWith.value}`);
    if ("error" in r.body) { ruleBad.push(`${id}: ${String(r.body.error)}`); continue; }
    for (const f of fields.filter((x) => !x.hidden)) {
      const v = r.body[f.name];
      if (/^(n|num_images|number_of_images|batch_size|max_images)$/.test(f.name) && v !== 1) ruleBad.push(`${id} ${f.name}=${String(v)}`);
      if (f.name === "watermark" && v !== false) ruleBad.push(`${id} watermark=${String(v)}`);
      if (f.name === "seed" && v !== undefined && v !== -1) ruleBad.push(`${id} seed=${String(v)}`);
      if (f.name === "output_format" && kind === "image" && f.options?.some((o) => o.value === "png") && v !== "png") ruleBad.push(`${id} output_format=${String(v)}`);
    }
  }
  check(`AP1 every Studio model (${studio.size} in the saved schemas): the fold shows every setting of its schema`, bad, []);
  check("AP1 every Studio model starts on: one picture per request, no watermark, a random seed, PNG pictures", ruleBad, []);
  const pick = (id: string, keys: string[], saved?: Record<string, string | number | boolean>) => {
    const b = studioOf(id, saved).body;
    return Object.fromEntries(keys.map((k) => [k, b[k] ?? null]));
  };
  // ── OW1 (2026-12-14): GPT Image 2.6 Flare Edit's try refused ("inputs[6].default: the default must be one of: …") — its
  // schema's size default 1024x1024 is not in its own list; a carried choice a model does not offer never reaches the run;
  // frame_count / frame_duration_ms only with a gif ──
  {
    const { modelDefinition } = await import("@/lib/workflows/oneStep");
    const { fittingSettings } = await import("@/lib/studio/play");
    const { validateInputs } = await import("@/lib/models/validate");
    const defBad: string[] = [];
    for (const [id, { kind, fields }] of studio) {
      for (const i of modelDefinition({ id, name: id, kind, fields }, { advanced: true }).inputs) {
        if (i.type === "select" && i.default !== undefined && !(i.options ?? []).some((o) => o === i.default)) defBad.push(`${id} ${i.key}=${String(i.default)}`);
      }
    }
    check(`OW1 every Studio model's one-step definition (${studio.size}): no default outside its options`, defBad, []);
    const flare = "openai/gpt-image-2.6-flare/edit";
    const size = studio.get(flare)!.fields.find((f) => f.name === "size")!;
    const flareFields = studio.get(flare)!.fields;
    check("OW1 Flare Edit: the schema's size 1024x1024 (not in its list) is no default; his 1K · 4:3 goes as 1024x768; an old 1024x1024 is never sent — the page (fittingSettings) starts it on the start shape, the form alone (inputsOf) leaves it out", [
      size.default ?? null, size.options!.some((o) => o.value === "1024x1024"),
      pick(flare, ["size"], { size: "1024x768" }), pick(flare, ["size"], { size: "1024x1024" }),
      fittingSettings(flareFields, { size: "1024x1024", quality: "high", output_format: "tiff" }),
      sentSettings(flareFields, { ...studioStarts(flareFields, "image"), ...fittingSettings(flareFields, { size: "1024x1024" }) }, null, "image").settings.size,
    ], [null, false, { size: "1024x768" }, { size: null }, { quality: "high" }, "2160x2880"]);
    const frames = (saved: Record<string, string>) => {
      const r = studioOf(flare, saved);
      return [r.shown.filter((n) => n.startsWith("frame_")), r.body.frame_count ?? null, r.body.frame_duration_ms ?? null];
    };
    const body = (inputs: Record<string, unknown>) => {
      const r = validateInputs({ id: flare, fields: studio.get(flare)!.fields.filter((f) => f.name !== "images") } as unknown as CatalogModel, inputs, { userId: "u" });
      return r.ok ? [r.body.frame_count ?? null, r.body.frame_duration_ms ?? null] : r.errors;
    };
    check("OW1 GPT Image 2.6 Frame count / Frame duration: rows and sent only with a gif; the provider's body leaves a filled one out otherwise", [
      frames({}), frames({ output_format: "webp" }), frames({ output_format: "gif" }),
      body({ prompt: "x", frame_count: 9, frame_duration_ms: 200 }), body({ prompt: "x", output_format: "gif", frame_count: 17, frame_duration_ms: 100 }),
      ["openai/gpt-image-2.6-flare/text-to-image", "openai/gpt-image-2.6-sunburst/edit", "openai/gpt-image-2.6-sunburst/text-to-image"].map((id) => studio.get(id)!.fields.filter((f) => f.onlyWith).map((f) => f.name)),
    ], [
      [[], null, null], [[], null, null], [["frame_count", "frame_duration_ms"], 9, 200],
      [null, null], [17, 100],
      [["frame_count", "frame_duration_ms"], ["frame_count", "frame_duration_ms"], ["frame_count", "frame_duration_ms"]],
    ]);
  }
  check("AP1 Wan 2.7 Pro image: the fold = every setting; n 1, thinking on, seed random", [studioOf("alibaba/wan-2.7-pro/image-edit").shown.includes("thinking_mode"), pick("alibaba/wan-2.7-pro/image-edit", ["n", "thinking_mode", "seed"])], [true, { n: 1, thinking_mode: true, seed: -1 }]);
  // ST6 (2026-12-17, Bartolic): GPT Image 2.6 starts on high, not max (xhigh / max are picked by hand); moderation low
  check("ST1/ST6 GPT Image 2: quality high, PNG; GPT Image 2.6: quality high (not max), moderation low; 2.5 Sunburst Dev: moderation low", [pick("openai/gpt-image-2-developer/edit", ["quality", "output_format", "moderation"]), pick("openai/gpt-image-2.6-sunburst/edit", ["quality", "n", "moderation"]), pick("openai/gpt-image-2.6-flare/text-to-image", ["quality", "moderation"]), pick("openai/gpt-image-2.5-sunburst-developer/edit", ["moderation"])], [{ quality: "high", output_format: "png", moderation: "low" }, { quality: "high", n: 1, moderation: "low" }, { quality: "high", moderation: "low" }, { moderation: "low" }]);
  check("ST1 Nano Banana 2.1: thinking high, its pictures read in high detail, web search as before (off)", pick("google/nano-banana-2.1-developer/edit", ["thinking_level", "media_resolution", "enable_web_search"]), { thinking_level: "high", media_resolution: "high", enable_web_search: false });
  check("ST1 Seedream 5.5: the background stays the model's (auto); Seedream 5.0 Pro's prompt-thinking keeps its default", [pick("bytedance/seedream-v5.5/edit", ["background", "output_format"]), pick("bytedance/seedream-v5.0-pro/edit", ["thinking", "output_format"])], [{ background: "auto", output_format: "png" }, { thinking: "enabled", output_format: "png" }]);
  check("ST1 Seedance 2.0: bitrate high, no watermark; Seedance 2.5: no watermark, no draft, mp4", [pick("bytedance/seedance-2.0/reference-to-video", ["bitrate_mode", "watermark"]), pick("bytedance/seedance-2.5/reference-to-video", ["watermark", "draft", "output_format"])], [{ bitrate_mode: "high", watermark: false }, { watermark: false, draft: false, output_format: "mp4" }]);
  check("AP1 GPT Image 2.6's fold has its quality and complexity, starting on high / high (ST6)", [["quality", "complexity"].map((n) => studioOf("openai/gpt-image-2.6-sunburst/edit").shown.includes(n)), pick("openai/gpt-image-2.6-sunburst/edit", ["quality", "complexity"])], [[true, true], { quality: "high", complexity: "high" }]);
  check("ST1 Wan 3.0's thinking (it parses files, \"not recommended\" without one) keeps each model's default", [pick("alibaba/wan-3.0/reference-to-video", ["enable_thinking"]), pick("alibaba/wan-3.0-prime/reference-to-video", ["enable_thinking"])], [{ enable_thinking: false }, { enable_thinking: true }]);
  check("ST1 Qwen 3.0's seed (no random value) is not sent (was 0, a fixed seed); Grok: one picture, its best quality (medium)", [pick("qwen-image-3.0/edit", ["seed", "n"]), pick("xai/grok-imagine-image-2.0/edit", ["num_images", "quality"])], [{ seed: null, n: 1 }, { num_images: 1, quality: "medium" }]);
  check("AP1 a saved value wins over the starting one, for every setting", pick("alibaba/wan-2.7-pro/image-edit", ["n", "thinking_mode", "seed", "size"], { n: 4, thinking_mode: false, seed: 7, size: "2048*2048" }), { n: 4, thinking_mode: false, seed: 7, size: "2048*2048" });
  check("AP1 GPT Image 2 with a picked quality low and JPEG: sent as picked", pick("openai/gpt-image-2-developer/edit", ["quality", "output_format"], { quality: "low", output_format: "jpeg" }), { quality: "low", output_format: "jpeg" });
  check("AP1 GPT Image 2.6 with a picked quality medium: sent medium", pick("openai/gpt-image-2.6-sunburst/edit", ["quality"], { quality: "medium" }), { quality: "medium" });

  // ── FM1 (2026-11-30, Adam: every Image Studio model offers a format AND a size) — the free-text sizes ──
  {
    const raw = (id: string) => normalizeSchema(snap.models.find((e) => e.id === id)!, JSON.parse(readFileSync(`${dir}/${id.replaceAll("/", "-")}.json`, "utf8"))).fields.find((f) => f.name === "size")!;
    const FREE = ["black-forest-labs/flux-2-pro/edit", "black-forest-labs/flux-2-pro/text-to-image", "minimax/h3-image-developer/edit", "minimax/h3-image-developer/text-to-image", "qwen-image-3.0/edit", "qwen-image-3.0/text-to-image", "qwen-image-3.0-pro/edit"];
    const rules = Object.fromEntries(FREE.map((id) => [id, freeSizeRule(id, raw(id))]));
    check("FM1 each free size's rules, as its schema states them (Flux: sides 256–2048 from the raw min/max; MiniMax: ×32, area 655,360–20,000,000, 1:3–3:1, sides 480–7712; Qwen 3.0 512*512–1440*1440 read BOTH ways: sides 512–1440 AND pixel count 512²–1440²; t2i …2048)", FREE.map((id) => {
      const r = rules[id]!;
      return [id, r.sep, r.step, r.side[0], r.side[1] === Infinity ? null : r.side[1], r.area[0], r.area[1] === Infinity ? null : r.area[1], +r.ratio[0].toFixed(4), r.ratio[1] === Infinity ? null : r.ratio[1]];
    }), [
      ["black-forest-labs/flux-2-pro/edit", "*", 16, 256, 2048, 1, null, 0, null],
      ["black-forest-labs/flux-2-pro/text-to-image", "*", 16, 256, 2048, 1, null, 0, null],
      ["minimax/h3-image-developer/edit", "*", 32, 480, 7712, 655360, 20000000, 0.3333, 3],
      ["minimax/h3-image-developer/text-to-image", "*", 32, 480, 7712, 655360, 20000000, 0.3333, 3],
      ["qwen-image-3.0/edit", "*", 16, 512, 1440, 262144, 2073600, 0, null],
      ["qwen-image-3.0/text-to-image", "*", 16, 512, 2048, 262144, 4194304, 0, null],
      ["qwen-image-3.0-pro/edit", "*", 16, 512, 1440, 262144, 2073600, 0, null],
    ]);
    const bad: string[] = [];
    const by34: Record<string, string[]> = {};
    for (const id of FREE) {
      const f = studioFieldsOf(id, [raw(id)], "image")[0];
      if (!f.options?.length) { bad.push(`${id}: no options`); continue; }
      if (offeredSizeField(f, "image").options!.length !== f.options.length) bad.push(`${id}: SZ1b hides some`);
      const seen = new Set<string>();
      for (const o of f.options) {
        const m = /^(\d+)\*(\d+)$/.exec(String(o.value));
        if (!m) { bad.push(`${id} ${o.value}: not W*H`); continue; }
        const w = Number(m[1]), h = Number(m[2]);
        if (!obeys(rules[id]!, w, h)) bad.push(`${id} ${o.value}: breaks the schema`);
        const key = ratioOf(w, h);
        if (!FREE_SHAPES.some(([a, b]) => ratioOf(a, b) === key)) bad.push(`${id} ${o.value}: odd format ${key}`);
        const [l] = classicLabels([{ value: o.value, label: o.label }], "image", "size");
        if (!["1K", "2K", "4K"].includes(l.label) || showsOddSize(l.label)) bad.push(`${id} ${o.value}: label ${l.label}`);
        if (seen.has(`${key}|${l.label}`)) bad.push(`${id} ${o.value}: twice ${key} ${l.label}`);
        seen.add(`${key}|${l.label}`);
        if (key === "3:4") (by34[id] ??= []).push(`${l.label} ${o.value}`);
      }
      if (f.default !== f.options[0].value || ratioOf(...(String(f.default).split("*").map(Number) as [number, number])) !== "3:4") bad.push(`${id}: default ${String(f.default)}`);
    }
    check("FM1 every (format, class) offered for a free size is W*H inside its schema's rules, reads 1K/2K/4K, one per class in a format", bad, []);
    check("FM1 3:4 at each class (high → low)", by34, {
      "black-forest-labs/flux-2-pro/edit": ["2K 1536*2048", "1K 880*1184"],
      "black-forest-labs/flux-2-pro/text-to-image": ["2K 1536*2048", "1K 880*1184"],
      "minimax/h3-image-developer/edit": ["4K 3552*4736", "2K 1760*2368", "1K 896*1184"],
      "minimax/h3-image-developer/text-to-image": ["4K 3552*4736", "2K 1760*2368", "1K 896*1184"],
      "qwen-image-3.0/edit": ["1K 1088*1440"],
      "qwen-image-3.0/text-to-image": ["2K 1536*2048", "1K 880*1184"],
      "qwen-image-3.0-pro/edit": ["1K 1088*1440"],
    });
    check("FM1 Qwen 3.0 / 3.0 Pro edit: every size valid under both readings of 512*512–1440*1440 (each side AND the pixel count); a format with only 1K gets its largest size", ["qwen-image-3.0/edit", "qwen-image-3.0-pro/edit"].map((id) => studioFieldsOf(id, [raw(id)], "image")[0].options!.map((o) => String(o.value)).filter((v) => { const [w, h] = v.split("*").map(Number); return !(w >= 512 && h >= 512 && w <= 1440 && h <= 1440 && w * h >= 512 * 512 && w * h <= 1440 * 1440); })), [[], []]);
    check("FM1 the formats offered, in the Studio's order (Qwen 3.0 edit)", [...new Set(studioFieldsOf("qwen-image-3.0/edit", [raw("qwen-image-3.0/edit")], "image")[0].options!.map((o) => { const [w, h] = String(o.value).split("*").map(Number); return ratioOf(w, h); }))], ["3:4", "9:16", "1:1", "2:3", "4:3", "3:2", "16:9"]);
    check("FM1 the Studio's fold for a free size has Size; unset it sends 3:4 at the top class; a picked one as picked; picture 1 (1080×1920) → 9:16 at the top class", [
      studioOf("qwen-image-3.0/edit").shown.includes("size"), pick("qwen-image-3.0/edit", ["size"]), pick("minimax/h3-image-developer/edit", ["size"]), pick("black-forest-labs/flux-2-pro/edit", ["size"]),
      pick("minimax/h3-image-developer/edit", ["size"], { size: "2720*1536" }),
      sentSettings(studio.get("minimax/h3-image-developer/edit")!.fields, { size: LIKE_PICTURE }, { w: 1080, h: 1920 }, "image").settings.size,
    ], [true, { size: "1088*1440" }, { size: "3552*4736" }, { size: "1536*2048" }, { size: "2720*1536" }, "3072*5472"]);
    check("FM1 the Playground's field is untouched (studioFieldsOf only in the Studio); a video model's fields as they are", [raw("qwen-image-3.0/edit").kind, raw("qwen-image-3.0/edit").options ?? null, studioFieldsOf("x/v", [raw("qwen-image-3.0/edit")], "video")[0].options ?? null], ["text", null, null]);
    // ── FM2: Wan 2.7 / 2.7 Pro image-edit always offer the format tiles + 1K / 2K, sent as "W*H" (verified on Atlas 2026-11-30) ──
    const wanRaw = (id: string) => normalizeSchema(snap.models.find((e) => e.id === id)!, JSON.parse(readFileSync(`${dir}/${id.replaceAll("/", "-")}.json`, "utf8"))).fields;
    const wanBad: string[] = [];
    const wan34: Record<string, string[]> = {};
    for (const id of ["alibaba/wan-2.7/image-edit", "alibaba/wan-2.7-pro/image-edit"]) {
      if (JSON.stringify(wanRaw(id).find((f) => f.name === "size")!.options?.map((o) => o.value)) !== JSON.stringify(["1K", "2K"])) wanBad.push(`${id}: the Playground's field changed`);
      const fields = studioFieldsOf(id, wanRaw(id), "image");
      const f = fields.find((x) => x.name === "size")!;
      if (!isShapeField(f)) wanBad.push(`${id}: no tiles`);
      for (const o of f.options ?? []) {
        const m = /^(\d+)\*(\d+)$/.exec(String(o.value));
        if (!m || !obeys(WAN27_RULE, Number(m[1]), Number(m[2]))) { wanBad.push(`${id} ${o.value}`); continue; }
        const [l] = classicLabels([{ value: o.value, label: o.label }], "image", "size");
        if (!["1K", "2K"].includes(l.label)) wanBad.push(`${id} ${o.value}: ${l.label}`);
        if (ratioOf(Number(m[1]), Number(m[2])) === "3:4") (wan34[id] ??= []).push(`${l.label} ${o.value}`);
      }
      const sent = sentSettings(fields, studioStarts(fields, "image"), null, "image").settings;
      if (sent.size !== f.options?.[0]?.value) wanBad.push(`${id}: sent ${String(sent.size)}`);
    }
    check("FM2 Wan 2.7 / 2.7 Pro image-edit: tiles + 1K/2K always, every W*H inside 768²–2048², ×16; unset sends 3:4 2K; the Playground keeps 1K / 2K", [wanBad, wan34], [[], {
      "alibaba/wan-2.7/image-edit": ["2K 1776*2352", "1K 880*1184"],
      "alibaba/wan-2.7-pro/image-edit": ["2K 1776*2352", "1K 880*1184"],
    }]);
    // OW1 (2026-12-14) repin: an old saved 1K / 2K was sent as saved, but the Studio's run definition offers only the W*H
    // sizes, so that run was refused ("Size (size) is one of 1776*2352, … — not "1K""); now a choice the field does not
    // offer goes as its default (the start: 3:4 2K)
    check("FM2 Wan 2.7 / 2.7 Pro image-edit in the Studio: unset 3:4 2K, a picked W*H as picked, an old saved 1K / 2K (not offered: the run refused it) as the default 3:4 2K; which models", [
      pick("alibaba/wan-2.7/image-edit", ["size"]), pick("alibaba/wan-2.7-pro/image-edit", ["size"], { size: "1536*2720" }),
      pick("alibaba/wan-2.7-pro/image-edit", ["size"], { size: "1K" }), pick("alibaba/wan-2.7-pro/image-edit", ["size"], { size: "2K" }),
      [isWan27ImageEdit("alibaba/wan-2.7/image-edit"), isWan27ImageEdit("alibaba/wan-2.7-pro/image-edit"), isWan27ImageEdit("alibaba/wan-2.7/text-to-image"), isWan27ImageEdit("qwen-image-3.0/edit")],
    ], [{ size: "1776*2352" }, { size: "1536*2720" }, { size: "1776*2352" }, { size: "1776*2352" }, [true, true, false, false]]);
    // FM2: the Lab's own input check lets Wan 2.7 / 2.7 Pro image-edit's "W*H" through to Atlas
    const { validateInputs } = await import("@/lib/models/validate");
    const sizeErrs = (id: string, fields: FieldSpec[], size: string) => {
      const r = validateInputs({ id, fields } as unknown as CatalogModel, { size }, { userId: "u" });
      return r.ok ? [] : r.errors.filter((e) => e.startsWith('"size"'));
    };
    const pro = "alibaba/wan-2.7-pro/image-edit";
    const verdicts = (id: string, fields: FieldSpec[], sizes: string[]) => sizes.map((z) => `${z}:${sizeErrs(id, fields, z).length ? "no" : "ok"}`);
    const other = snap.models.find((e) => !isWan27ImageEdit(e.id) && (() => {
      try {
        const f = normalizeSchema(e, JSON.parse(readFileSync(`${dir}/${e.id.replaceAll("/", "-")}.json`, "utf8"))).fields.find((x) => x.name === "size");
        return f?.kind === "select" && !!f.options?.length;
      } catch {
        return false;
      }
    })())!;
    check("FM2 validateInputs: Wan 2.7 Pro image-edit takes 1K / 2K / 1536*2720, refuses 4K / 100*100 / 4096*4096 / abc; another model's enum size still refuses 1536*2720", [
      verdicts(pro, wanRaw(pro), ["1K", "2K", "1536*2720", "4K", "100*100", "4096*4096", "abc"]),
      verdicts("alibaba/wan-2.7/image-edit", wanRaw("alibaba/wan-2.7/image-edit"), ["1536*2720"]),
      verdicts(other.id, normalizeSchema(other, JSON.parse(readFileSync(`${dir}/${other.id.replaceAll("/", "-")}.json`, "utf8"))).fields, ["1536*2720"]),
    ], [["1K:ok", "2K:ok", "1536*2720:ok", "4K:no", "100*100:no", "4096*4096:no", "abc:no"], ["1536*2720:ok"], ["1536*2720:no"]]);
  }
}

// LB1 · the output's media in THE lightbox (the owner, 12-02: "Every time we wanna open a media fully, Lightbox")
{
  const ol = await import("@/lib/studio/outputLightbox");
  const at = Date.UTC(2026, 11, 2, 9, 5);
  // a plain try list: the strip's made tries in strip order, keyed by their file; the one on show carries its prompt and pictures
  const plain = ol.plainTryItems([
    { no: 3, url: `${S}/out/c.png`, video: false, model: "Nano Banana 2", at, template: "Mirror", prompt: " her in the mirror ", sources: [{ url: `${S}/in/a.jpg`, video: false, label: "Picture", from: "Trending" }] },
    { no: 2, url: `${S}/out/b.mp4?v=1`, video: true, model: "Wan 3.0", at },
    { no: 1, url: `${S}/out/c.png`, video: false, model: "Nano Banana 2", at },
  ]);
  check("LB1 plain tries: one item per file, in strip order, the original's URL as key and file, Try n · the model, its type",
    plain.map((x) => [x.key, x.url, x.video, x.id, x.name, x.file.type, x.ar]),
    [[`${S}/out/c.png`, `${S}/out/c.png`, false, "Try 3", "Nano Banana 2", "PNG", 3 / 4], [`${S}/out/b.mp4?v=1`, `${S}/out/b.mp4?v=1`, true, "Try 2", "Wan 3.0", "MP4", 9 / 16]]);
  check("LB1 plain try: Model · Template · Made · Prompt; Made from = the pictures it was sent with (Side by side's original)",
    [plain[0].info.map((r) => r.label), plain[0].info[3].value, plain[0].sources.map((s) => [s.label, s.url]), plain[1].info.map((r) => r.label), plain[1].sources.length],
    [["Model", "Template", "Made", "Prompt"], "her in the mirror", [["1 · Picture", `${S}/in/a.jpg`]], ["Model", "Made"], 0]);
  // a Character swap try's steps: its pictures in step order (the Meta prompt is words: left out)
  const swapT = { steps: [
    { name: "To reproduce", line: "A frame from Trending", url: `${S}/in/place.jpg` },
    { name: "Depth map", line: "Depth Anything V2 · $0.002", url: `${S}/x/depth.png` },
    { name: "Room only", line: "SAM 3 · $0.01", url: `${S}/x/room.png` },
    { name: "Meta prompt", line: "Gemini 4 Neon", url: null },
    { name: "Swap", line: "Seedream 5.5 Edit · $0.035", url: `${S}/x/swap.png` },
  ], sent: [`${S}/x/room.png`, `${S}/c/face.jpg`, `${S}/c/bust.jpg`, `${S}/c/body.jpg`], neonSaw: [`${S}/in/place.jpg`, `${S}/c/bust.jpg`, `${S}/c/body.jpg`] } as unknown as Parameters<typeof ol.swapSteps>[0];
  const swapI = ol.stepItems(ol.swapSteps(swapT), { no: 7, engine: "Character swap", character: "Aria" });
  check("LB1 a swap try's steps: To reproduce · Depth map · Room only · Swap, then her face · bust · body sent (MP1: Looks at / Sent with it open here), each 'Try n · Character swap'; Step · Made with · Character",
    [swapI.map((x) => [x.id, x.key]), swapI[0].name, swapI[1].info.map((r) => `${r.label}=${r.value}`)],
    [[["To reproduce", `${S}/in/place.jpg`], ["Depth map", `${S}/x/depth.png`], ["Room only", `${S}/x/room.png`], ["Swap", `${S}/x/swap.png`], ["Her face", `${S}/c/face.jpg`], ["Her bust", `${S}/c/bust.jpg`], ["Her body", `${S}/c/body.jpg`]], "Try 7 · Character swap", ["Step=Depth map", "Made with=Depth Anything V2 · $0.002", "Character=Aria"]]);
  // a video swap try: Keyframe, the swap's depth map, Swap, Cut-out, the Video (the motion prompt is words)
  const vt = {
    steps: [
      { key: "keyframe", name: "Keyframe", line: "At 0:03.20", url: `${S}/x/kf.png` }, { key: "swap", name: "Swap", line: "4 steps", url: `${S}/x/sw.png` },
      { key: "cutout", name: "Cut-out", line: "Bria", url: `${S}/x/cut.png` }, { key: "motion", name: "Motion prompt", line: "Neon", url: null },
      { key: "video", name: "Video", line: "Wan 3.0 Prime", url: `${S}/x/v.mp4` },
    ],
    inner: { steps: [{ key: "source", name: "To reproduce", line: "", url: `${S}/x/kf.png` }, { key: "depth", name: "Depth map", line: "", url: `${S}/x/d.png` }, { key: "paragraph", name: "Meta prompt", line: "", url: null }, { key: "swap", name: "Swap", line: "", url: `${S}/x/sw.png` }], sent: [`${S}/x/d.png`, `${S}/c/face.jpg`, "", ""] },
  } as unknown as Parameters<typeof ol.videoSwapSteps>[0];
  check("LB1 a video swap try: Keyframe · Depth map · Swap · Cut-out · Video (the video a video)",
    ol.stepItems(ol.videoSwapSteps(vt), { no: 2, engine: "Character swap" }).map((x) => [x.id, x.video]),
    [["Keyframe", false], ["Depth map", false], ["Swap", false], ["Cut-out", false], ["Video", true], ["Her face", false]]);
  // SB1 · the Video beside its reel (the owner, 12-03: "here we have side by side, but when i click on lightbox we dont have
  // side by side anymore"): Made from the reel, a pair (Side by side on open, the two going round together); the rest single
  // the reel on OUR storage (the Studio's clip from a reel is our stored copy; Side by side plays own-storage files only)
  const reelUrl = `${(await import("@/lib/brand")).storageBase()}/trends/r1.mp4`;
  const vtReel = { ...vt, reel: reelUrl } as Parameters<typeof ol.videoSwapSteps>[0];
  const vItems = ol.stepItems(ol.videoSwapSteps(vtReel), { no: 19, engine: "Character swap", character: "Aria" });
  const lbm = await import("@/components/lightbox/lightboxModel");
  const vVideo = vItems.find((x) => x.id === "Video")!;
  // REPINNED by SB2 (12-03): the other steps stay single (no pair) but are Made from what they were made from — the
  // swap's pictures from the Keyframe, the Cut-out from the Swap (was: Made from nothing)
  check("SB1 the video swap's Video: Made from the reel (Original · its words, a video, its file), a pair; Side by side's original = the reel; every other step single (SB2: Depth map and Swap Made from the Keyframe, Cut-out from the Swap)",
    [vVideo.sources.map((x) => [x.label, x.meta, x.video, x.url]), vVideo.pair, lbm.compareSourceOf(vVideo)?.url, lbm.compareOnOf(null, vVideo, true),
      vItems.filter((x) => x.id !== "Video").map((x) => [x.id, x.pair ?? null, x.sources.length])],
    [[["Original", "The reel it was made from", true, reelUrl]], true, reelUrl, true,
      [["Keyframe", null, 0], ["Depth map", null, 1], ["Swap", null, 1], ["Cut-out", null, 1], ["Her face", null, 0]]]);
  const noKf = { ...vtReel, steps: (vtReel.steps as unknown as { key: string }[]).filter((x) => x.key !== "keyframe") } as unknown as typeof vtReel;
  const noKfSrc = ol.stepItems(ol.videoSwapSteps(noKf), { no: 2, engine: "Character swap" }).find((x) => x.id === "Video")?.sources[0];
  check("SB1b the reel's Made from thumb: its Keyframe as the still (a Trending copy has no poster of its own and the poster route refuses it — a console error per open); no Keyframe → its own, as before",
    [vVideo.sources[0].poster, noKfSrc?.url === reelUrl, !!noKfSrc && "poster" in noKfSrc],
    [`${S}/x/kf.png`, true, false]);
  // SB1b: the Video Studio's live state names the video Character swap (modelLabel gave "" for its custom: id → the PUT's
  // custom was "" → 400 "model or custom: the engine that is open." on every change; Claude's get_studio went stale)
  {
    const live = await import("@/lib/studio/live");
    const playSrc = readFileSync("src/components/studio/play/StudioPlay.tsx", "utf8");
    const base = { studio: "video", model: null, settings: {}, characterId: null, pics: [], leftOut: 0, prompt: "", template: null };
    // AM2 repin: engineLabel moved to lib/studio/engineLabel.ts ("Made from this" names the engines by it too)
    check("SB1b the live state: the video Character swap is named (StudioPlay engineLabel), so its PUT is taken; an empty custom is still refused",
      [/import \{ engineLabel \} from "@\/lib\/studio\/engineLabel"/.test(playSrc) && (await import("@/lib/studio/engineLabel")).engineLabel("custom:character-swap-video") === "Character swap", live.readLiveState({ ...base, custom: "Character swap" }, Date.now()).ok, live.readLiveState({ ...base, custom: "" }, Date.now()).ok],
      [true, true, false]);
  }
  check("SB1 an old try without its reel: the Video alone (no Made from, no pair) — as before",
    [ol.stepItems(ol.videoSwapSteps(vt), { no: 2, engine: "Character swap" }).map((x) => [x.id, x.pair ?? null, x.sources.length]).find((x) => x[0] === "Video"),
      ol.stepItems(ol.videoSwapSteps({ ...vtReel, reel: "" }), { no: 2, engine: "Character swap" }).find((x) => x.id === "Video")?.pair ?? null],
    [["Video", null, 0], null]);
  // ── SB2 (12-03, the owner: "this should be in any new generation … it should have side-by-side view from that original
  // content"): every made picture is Made from what it was made from (LbSource.original — Side by side plays it) ──
  {
    // Side by side plays files on OUR storage only: the fixtures whose compare is checked live there
    const O = (await import("@/lib/brand")).storageBase();
    const keyed = { kind: "swap", steps: [
      { key: "source", name: "To reproduce", line: "A frame from Trending", url: `${O}/in/place.jpg` },
      { key: "depth", name: "Depth map", line: "Depth Anything V2 · $0.002", url: `${O}/x/depth.png` },
      { key: "room", name: "Room only", line: "SAM 3 · $0.01", url: `${O}/x/room.png` },
      { key: "paragraph", name: "Meta prompt", line: "Gemini 4 Neon", url: null },
      { key: "swap", name: "Swap", line: "Seedream 5.5 Edit · $0.035", url: `${O}/x/swap.png` },
    ], sent: [`${O}/x/room.png`, `${O}/c/face.jpg`, "", ""], neonSaw: [] } as unknown as Parameters<typeof ol.swapSteps>[0];
    const si = ol.stepItems(ol.swapSteps(keyed), { no: 7, engine: "Character swap", character: "Aria" });
    const sw = si.find((x) => x.id === "Swap")!;
    check("SB2 a Character swap try: Swap, Depth map, Room only Made from the picture to reproduce (Original · \"The picture it reproduces\", the original), never a pair; To reproduce and her pictures from nothing; Side by side = the picture",
      [si.map((x) => [x.id, x.sources.map((y) => `${y.label}|${y.meta}|${y.url}|${y.original ?? false}|${y.video ?? false}`).join(), x.pair ?? null]), lbm.compareSourceOf(sw)?.url, lbm.compareOnOf(null, sw, true)],
      [[["To reproduce", "", null], ["Depth map", `Original|The picture it reproduces|${O}/in/place.jpg|true|false`, null], ["Room only", `Original|The picture it reproduces|${O}/in/place.jpg|true|false`, null],
        ["Swap", `Original|The picture it reproduces|${O}/in/place.jpg|true|false`, null], ["Her face", "", null]], `${O}/in/place.jpg`, false]);
    const desc = ol.stepItems(ol.swapSteps({ ...keyed, kind: "describe" } as typeof keyed), { no: 8, engine: "Describe & generate" });
    check("SB2 Describe & generate: its picture Made from the original (\"The picture it was made from\")", desc.find((x) => x.id === "Swap")?.sources.map((y) => [y.label, y.meta, y.url]), [["Original", "The picture it was made from", `${O}/in/place.jpg`]]);
    const noPlace = ol.stepItems(ol.swapSteps({ ...keyed, steps: (keyed.steps as unknown as { key: string }[]).filter((x) => x.key !== "source") } as unknown as typeof keyed), { no: 9, engine: "Character swap" });
    check("SB2 a swap try without its picture: as before (Made from nothing)", noPlace.map((x) => x.sources.length), [0, 0, 0, 0]);
    const vs = ol.stepItems(ol.videoSwapSteps(vtReel), { no: 19, engine: "Character swap" });
    const vtO = JSON.parse(JSON.stringify(vtReel).split(S).join(O)) as typeof vtReel;
    const vsO = ol.stepItems(ol.videoSwapSteps(vtO), { no: 19, engine: "Character swap" });
    check("SB2 the video swap's pictures: Depth map and Swap Made from the Keyframe (\"The reel's frame it was made from\"), the Cut-out from the Swap; Side by side for the Swap = the Keyframe; the Video still the reel's pair",
      [vs.map((x) => [x.id, x.sources.map((y) => `${y.label}|${y.url}|${y.original ?? false}`).join()]), lbm.compareSourceOf(vsO.find((x) => x.id === "Swap")!)?.url, vs.find((x) => x.id === "Video")?.pair, vs.find((x) => x.id === "Swap")?.sources[0].meta],
      [[["Keyframe", ""], ["Depth map", `Keyframe|${S}/x/kf.png|true`], ["Swap", `Keyframe|${S}/x/kf.png|true`], ["Cut-out", `Swap|${S}/x/sw.png|true`], ["Video", `Original|${reelUrl}|true`], ["Her face", ""]], `${O}/x/kf.png`, true, "The reel's frame it was made from"]);
    // a plain try: the original among what it was sent — a Trending one first (its origin, its file, where it came from),
    // else the first that is not hers; of the output's kind
    const P = (url: string, from: string, extra: Record<string, unknown> = {}) => ({ url, kind: (/\.mp4$/.test(url) ? "video" : "image") as "image" | "video", label: "", from, ...extra });
    check("SB2 originalIndexOf: a Trending picture first (by origin · its file on OUR storage under trends/, trending/ or uploads/<u>/trending/ · from \"Trending\"), else the first not hers; a video output → a video; none → -1",
      [ol.originalIndexOf([P(`${O}/c/face.jpg`, "Her photos"), P(`${O}/trends/media/p_s3.jpg`, "")], false),
        ol.originalIndexOf([P(`${O}/c/face.jpg`, "Her photos"), P(`${O}/trending/instagram/abc/3.jpg`, "")], false),
        ol.originalIndexOf([P(`${O}/c/face.jpg`, "Her photos"), P(`${O}/uploads/u-1/trending/abc/0.jpg`, "")], false),
        ol.originalIndexOf([P(`${O}/c/face.jpg`, "Her photos"), P(`https://elsewhere.example/trends/media/p.jpg`, "")], false),
        ol.originalIndexOf([P(`${S}/c/face.jpg`, "Her photos"), P(`${S}/uploads/u/frame.png`, "", { origin: { id: "x", n: 0 } })], false),
        ol.originalIndexOf([P(`${S}/c/face.jpg`, "Her photos"), P(`${S}/uploads/u/p.png`, "A slide from Trending")], false),
        ol.originalIndexOf([P(`${S}/c/face.jpg`, "Her photos", { her: { id: "a", ref: "slot:1" } }), P(`${S}/uploads/u/up.png`, "Uploaded")], false),
        ol.originalIndexOf([P(`${S}/c/face.jpg`, "Her photos", { her: { id: "a", ref: "slot:1" } })], false),
        ol.originalIndexOf([P(`${S}/trends/media/p.jpg`, ""), P(`${S}/trends/media/r.mp4`, "")], true),
        ol.originalIndexOf([P(`${S}/trends/media/p.jpg`, "")], true)],
      [1, 1, 1, 0, 1, 1, 1, -1, 1, -1]);
    const pt = ol.plainTryItems([{ no: 4, url: `${O}/out/x.png`, video: false, model: "Seedream 5.5 Edit", at: 0, sources: [
      { url: `${O}/c/face.jpg`, video: false, label: "Face", from: "Her photos" }, { url: `${O}/trends/media/p_s3.jpg`, video: false, label: "Frame", from: "Trending", original: true },
    ] }]);
    check("SB2 a plain try: its original marked, Side by side plays it even when it is not the first picture (unmarked: the first, as before)",
      [pt[0].sources.map((x) => x.original ?? false), lbm.compareSourceOf(pt[0])?.url, lbm.compareSourceOf({ ...pt[0], sources: pt[0].sources.map((x) => ({ ...x, original: undefined })) })?.url],
      [[false, true], `${O}/trends/media/p_s3.jpg`, `${O}/c/face.jpg`]);
    const playSrc = readFileSync("src/components/studio/play/StudioPlay.tsx", "utf8");
    check("SB2 the Studio: every plain try read so far is Made from what it was sent (usedOf), the try the lightbox walks onto is read (getRun), its original by originalIndexOf",
      [/const mine = t\.key === shown\.key && shownUsed \? shownUsed : usedOf\(t\.id, t\.model\);/.test(playSrc), /getRun\(lbTryId\)/.test(playSrc), /const at = originalIndexOf\(pics, tv\.kind === "video"\);/.test(playSrc)],
      [true, true, true]);
  }
  // a carousel: her picture, then the made slides in plan order
  const car = ol.carouselItems({ photo: `${S}/in/her.jpg`, slides: [
    { i: 0, style: "now", n: 1, tag: "Now 1", sentence: "Standing by the window", state: "made", url: `${S}/x/s1.png`, error: null, grid: null },
    { i: 1, style: "big", n: 1, tag: "Big 1", sentence: null, state: "failed", url: null, error: "declined", grid: null },
    { i: 2, style: "pro", n: 2, tag: "Pro 2", sentence: null, state: "made", url: `${S}/x/s3.png`, error: null, grid: null },
    { i: 3, style: "grid", n: 2, tag: "Grid 1 · 2/4", sentence: null, state: "made", url: `${S}/x/g2.png`, error: null, grid: { n: 1, panel: 2, reading: false } },
  ] }, { no: 5, engine: "Carousel", model: "Nano Banana 2", character: "Aria" });
  check("LB1 a carousel: Her picture, then the made slides in plan order — \"Slide 3/4 · Pro 2\", 3:4; Position · Sentence · Made with (a grid's slide: the 4K grid)",
    [car.map((x) => [x.id, x.key, x.name]), car[2].ar, car[1].info.map((r) => r.label), car[2].info.map((r) => r.label), car[3].info.map((r) => r.value)],
    [[["Her picture", `${S}/in/her.jpg`, "Try 5 · Carousel"], ["Slide 1/4 · Now 1", `${S}/x/s1.png`, "Try 5 · Carousel"], ["Slide 3/4 · Pro 2", `${S}/x/s3.png`, "Try 5 · Carousel"], ["Slide 4/4 · Grid 1 · 2/4", `${S}/x/g2.png`, "Try 5 · Carousel"]], 3 / 4,
      ["Position", "Sentence", "Made with"], ["Position", "Made with"], ["Grid 1 · 2/4", "Nano Banana 2 · a 4K grid, cut in four"]]);
  check("SB2 a carousel's slides: Made from her picture (\"Her picture\" · \"The picture the slides are made from\", the original) — Side by side = her picture; her picture itself from nothing",
    [car.map((x) => x.sources.map((y) => `${y.label}|${y.meta}|${y.url}|${y.original ?? false}`).join()),
      (await import("@/components/lightbox/lightboxModel")).compareSourceOf(ol.carouselItems({ photo: `${reelUrl.replace(/\/trends\/r1\.mp4$/, "")}/in/her.jpg`, slides: [{ i: 0, style: "now", n: 1, tag: "Now 1", sentence: null, state: "made", url: `${reelUrl.replace(/\/trends\/r1\.mp4$/, "")}/x/s1.png`, error: null, grid: null }] }, { no: 5, engine: "Carousel", model: "Nano Banana 2" })[1])?.url],
    [["", `Her picture|The picture the slides are made from|${S}/in/her.jpg|true`, `Her picture|The picture the slides are made from|${S}/in/her.jpg|true`, `Her picture|The picture the slides are made from|${S}/in/her.jpg|true`], `${reelUrl.replace(/\/trends\/r1\.mp4$/, "")}/in/her.jpg`]);
  // a tool try: its result, Made from the picture (Side by side against it); nothing made → no item
  const tool = ol.toolItems({ no: 4, tool: "Cut-out", url: `${S}/x/cut.png`, madeWith: "Cut-out · Bria RMBG 2.0", from: { url: `${S}/in/p.jpg`, video: false, label: "The picture", meta: "Cut-out" } });
  check("LB1 a tool try: its result, Made from its picture; none without a result",
    [tool.map((x) => [x.id, x.name, x.sources[0]?.url]), ol.toolItems({ no: 1, tool: "Depth map", url: null, madeWith: "Depth map" }).length],
    [[["Try 4", "Cut-out", `${S}/in/p.jpg`]], 0]);
  // the sizes read in the browser: the shape, its words, a video's seconds
  const sized = ol.outSized(plain, (u) => (u.endsWith(".png") ? { w: 1080, h: 1920, seconds: null } : u.includes("b.mp4") ? { w: 720, h: 1280, seconds: 5 } : undefined), ratioOf);
  check("LB1 outSized: the read shape and its words, a video's seconds; unread = the guess by kind",
    [sized.map((x) => [x.ratio, Math.round(x.ar * 1000) / 1000, x.seconds]), ol.outSized(plain, () => null, ratioOf)[0].ar],
    [[["9:16", 0.563, 0], ["9:16", 0.563, 5]], 3 / 4]);
  // the page: one lightbox (the references' or the output's), the stage's media and the tries' stages open it
  const pageL = readFileSync("src/components/studio/play/StudioPlay.tsx", "utf8");
  const carL = readFileSync("src/components/studio/play/carousel/CarouselTry.tsx", "utf8");
  const swapL = readFileSync("src/components/studio/play/swap/SwapTry.tsx", "utf8");
  const vidL = readFileSync("src/components/studio/play/swapVideo/SwapVideoTry.tsx", "utf8");
  const toolL = readFileSync("src/components/studio/play/tools/ToolTry.tsx", "utf8");
  check("LB1 the page: ONE <Lightbox>, given the output's items while lbOut is set, else the references'",
    [(pageL.match(/<Lightbox\b/g) ?? []).length, // LB2 (#292) repin: the sent-with thumbs' items come first (sentLb), then the output's (lbOut), else the references'
      /<Lightbox\s+items=\{sentLb \? sentLb\.items : lbOut \? outItems : lbItems\}\s+openKey=\{sentLb \? sentLb\.at : \(lbOut \?\? lb\)\}\s+onOpen=\{sentLb \? \(k\) => setSentLb\(k \? \{ \.\.\.sentLb, at: k \} : null\) : lbOut \? setLbOut : setLb\}/.test(pageL), (pageL.match(/onZoom=\{zoomOut\}/g) ?? []).length,
      // CB5a repin: the Carousel try hands its own items over (its slides in place, or a step's pictures), then zoomOut
      /setCarLb\(items \?\? null\);\s*zoomOut\(url\);/.test(pageL), /outItems = carLb \?\? carouselItems\(/.test(pageL)],
    [1, true, 3, true, true]);
  // LB3 (12-13, Bartolic: the try panel's "Sent with it" thumbs "cant be opened in lightbox"): the page renders the
  // SentZoomProvider, so it never calls the useSentZoom hook (it reads the context ABOVE the page: none); its thumbs call openSent
  check("LB3 the page's own Sent with it thumbs open the lightbox: no useSentZoom() on the provider's page; sentZoom → openSent",
    [/useSentZoom\(/.test(pageL), /<SentZoomProvider value=\{openSent\}>/.test(pageL),
      /const sentZoom = useCallback\(\(list: readonly SentPic\[\], url: string, label: string\) => zoomProps\(\(\) => openSent\(list, url\), label\), \[openSent\]\);/.test(pageL),
      /<span key=\{p\.url\} className="th" \{\.\.\.sentZoom\(all, p\.url,/.test(pageL)],
    [false, true, true, true]);
  check("LB1 the plain try's stage: zoomProps → the lightbox; a video a muted preview there (no native controls)",
    // RD4 (8be730e) repin: the stage shows `outUrl` (keyed, so a new output remounts the player)
    /\{\.\.\.zoomProps\(\(\) => zoomOut\(outUrl\), `Try \$\{shownNo\}`\)\}>\s*<Media key=\{outUrl\} url=\{outUrl\} kind=\{v\.kind\} big controls=\{false\} \/>/.test(pageL), true);
  check("LB1 the swap / video swap / tool stages open it (StagePic onZoom; the video's click)",
    [/onZoom \? zoomProps\(\(\) => onZoom\(url\), alt\)/.test(swapL), /* RD4 (8be730e) repin: the live progress */ /<StagePic url=\{url\} alt=\{alt\} progress=\{wait \? liveProgress : null\} onZoom=\{p\.onZoom\} \/>/.test(swapL),
      /onZoom \? zoomProps\(\(\) => onZoom\(url\), "The video"\)/.test(vidL), /onZoom=\{p\.onZoom\} \/>/.test(vidL), /<StagePic url=\{result\} checker=\{tool === "cutout"\} onZoom=\{p\.onZoom\} \/>/.test(toolL)],
    [true, true, true, true, true]);
  check("SB1 the stage's pair: a click on the original opens THE lightbox on the new video (its pair), never on the reel's own URL (no item: nothing opened)",
    [/zoomProps\(\(\) => onZoom\(url\), "The original and the video, side by side"\)/.test(vidL), /onZoom\(original\)/.test(vidL)],
    [true, false]);
  // PS1 repin (2026-12-17 — the owner: "everything should be displayed in sessions separately … separate images"): the
  // try is ONE slide (the tile's `slide`), big on the stage; a click opens THE lightbox over her picture and the slides;
  // no grid of every slide (no tiles, no ring)
  check("LB1 CarouselTry: no focus viewer of its own (no ‹ › arrows, no dots, no grid button, no keys of its own); PS1: its one slide opens THE lightbox over the slides; no grid",
    [/cb-arrow|cb-dots|cb-gridbtn|setFocus|addEventListener\("keydown"/.test(carL), /zoomProps\(\(\) => onZoom\(open\.url, carouselItems\(r, head\)\), open\.label\)/.test(carL),
      /const s = r\.slides\[slide\] \?\? null;/.test(carL), /cb-grid|cb-tile|setLast/.test(carL), /slide=\{\(shown\.part \?\? 1\) - 1\}/.test(pageL)],
    [false, true, true, false, true]);
  // PS1: a try of N pictures and a Carousel try are a tile per picture / slide (`<run>:<part>`, newest first), each its
  // own try on the stage; PN1's grid of all and its count badge are gone; a run opened by its id shows its first
  check("PS1 the strip: a tile per picture / slide (`<run>:<part>`, the last on top); N asked = the tiles while it works; a key a split try no longer holds → its first",
    [/key: `\$\{t\.id\}:\$\{k \+ 1\}`, take: null, part: k \+ 1, parts: n \}\)\)\.reverse\(\)/.test(pageL), /if \(files\.length\) return files\.length;/.test(pageL),
      /return askedN\[t\.id\] \?\? askedNOf\(usedViewOf\(t\)\?\.inputs\);/.test(pageL), /if \(isCarouselEngine\(t\.model\)\) return carouselSlidesOf\(carouselRuns\.byId\[t\.id\]\);/.test(pageL),
      /list\.find\(\(t\) => t\.id === selBase && \(t\.take \?\? 1\) === 1 && \(t\.part \?\? 1\) === 1\)/.test(pageL), /st-many|st-tcount|shownMany/.test(pageL)],
    [true, true, true, true, true, false]);
  // PS2 (12-17, the owner: "there should be a visual indicator that the N is equal to five tries are all from the same
  // tries"): the tiles of one try in one group (close together, a line under them) and each its place ("2/5")
  check("PS2 one try's tiles grouped (.st-grp, by run id, only tiles of N) and each marked k/N",
    [/const stripGroups = groupsOfParts\(strip\);/.test(pageL), /if \(t\.parts && last\?\.\[0\]\.parts && last\[0\]\.id === t\.id\) last\.push\(t\);/.test(pageL),
      /className="st-grp" role="group"/.test(pageL), (pageL.match(/<PartMark t=\{t\} \/>/g) ?? []).length, /\{t\.part\}\/\{t\.parts\}/.test(pageL)],
    [true, true, true, 2, true]);
  check("PS1 a tile's picture: its part's file (stage, strip, Save, Download, the lightbox's \"Try 4 · 2/5\")",
    [/const plainFileOf = \(t: Tile\): string \| null => tryFilesOf\(tries\.byId\[t\.id\]\)\[\(t\.part \?\? 1\) - 1\] \?\? null;/.test(pageL),
      /const shownUrl = v\?\.status === "done" && shown \? \(plainFileOf\(shown\) \?\? v\.url\) : null;/.test(pageL), /return one\(plainFileOf\(t\)\);/.test(pageL),
      /\.\.\.\(t\.part && t\.parts \? \{ part: \{ k: t\.part, of: t\.parts \} \} : \{\}\)/.test(pageL)],
    [true, true, true, true]);
}

// TG1 · the tags' one way (the owner, 12-03: "one specific design … @img and then the number … if there's like at image,
// it should be replaced automatically by this nice looking image tag"; the @ menu's arrows "lag to the left")
{
  const { normalizeTags, tagWordsOf, toModelPrompt } = await import("@/lib/studio/tags");
  check("TG1 normalizeTags: people's ways (image 1, Image1, @image 1, img_2, img-5, Image #3, #img4, ＠image3), the models' (Qwen <image2>, Grok <IMAGE_0> from 0, Seedream Image 2, the video models' @Image2 / @Video1), picture / pic / photo, video / vid / clip → @img / @vid", [
    normalizeTags("swap the girl in image 1 with Image2, the body of Image #3 and #img4"),
    normalizeTags("@image 1 img_2 img-5 ＠image3 <image2> <IMAGE_0> <VIDEO_1> Image 2 @Image2 @Video1"),
    normalizeTags("Picture 3, pic 4, photo 5; video 1, vid 2, clip 3"),
  ], [
    "swap the girl in @img1 with @img2, the body of @img3 and @img4",
    "@img1 @img2 @img5 @img3 @img2 @img1 @vid2 @img2 @img2 @vid1",
    "@img3, @img4, @img5; @vid1, @vid2, @vid3",
  ]);
  check("TG1 … a tag's own brackets go ([img1], {image 2}, {{image 3}}), parentheses and unpaired ones stay; not a place: 1080p, 3:4, a file name, IMG_1234, inside a word, a plural, a decimal, a range, an address, a line break", [
    normalizeTags("[img1] {image 2} {{image 3}} (image 1) [image 2"),
    normalizeTags("image 1080p, img 3:4, image1.png, IMG_1234, myimage1, images 1, image 1.5x, image 1-2, x@img1, image\n1"),
  ], ["@img1 @img2 @img3 (@img1) [@img2", "image 1080p, img 3:4, image1.png, IMG_1234, myimage1, images 1, image 1.5x, image 1-2, x@img1, image\n1"]);
  const mixed = "@img1 and image 2 in <image3>, then [vid1]";
  check("TG1 … idempotent; the canonical tags as they were; then each model's way as before (Seedream Image 2, Qwen <image2>)", [
    normalizeTags(normalizeTags(mixed)) === normalizeTags(mixed), normalizeTags("@img1 @vid2 @img12"), toModelPrompt(normalizeTags("image 2"), "bytedance/seedream-v5.5/edit", "image"), toModelPrompt(normalizeTags("image 2"), "qwen/qwen-image-edit", "image"),
  ], [true, "@img1 @vid2 @img12", "Image 2", "<image2>"]);
  check("TG1 tagWordsOf: the @ menu finds a picture by image / picture / pic / photo, a reel by video / clip", [tagWordsOf("img2"), tagWordsOf("vid1"), tagWordsOf("x")], [["image2", "picture2", "pic2", "photo2"], ["video1", "clip1"], []]);
  const chip = readFileSync("src/components/studio/play/composer/ChipText.tsx", "utf8");
  const tagp = readFileSync("src/components/studio/play/composer/TagPrompt.tsx", "utf8");
  const pg = readFileSync("src/components/studio/play/StudioPlay.tsx", "utf8");
  const tpk = readFileSync("src/components/studio/play/TemplatePicker.tsx", "utf8");
  check("TG1 the @ menu: a key it took (the arrows, Enter, Tab, Escape, a word's end) is not looked at again on its release — the highlight stays where the arrows moved it", [
    /const took = \(\) => \(e\.preventDefault\(\), \(menuKey\.current = true\)\);/.test(chip), /if \(e\.key === "ArrowDown" \|\| e\.key === "ArrowRight"\) return took\(\), setHi/.test(chip), /if \(e\.key === "ArrowUp" \|\| e\.key === "ArrowLeft"\) return took\(\), setHi/.test(chip),
    /if \(menuKey\.current\) return void \(menuKey\.current = false\);/.test(chip),
  ], [true, true, true, true]);
  check("TG1 … a tile found by its other words; \"@image2\" typed in full, then a space or a stop → its chip; pasted text in the grammar's words (the prompt: normalizeTags)", [
    /wordsOf\(r\)\.some\(\(w\) => w\.includes\(at\.q\)\)/.test(chip), /if \(whole\) return took\(\), put\(whole\.token, e\.key\);/.test(chip), /g\.current\.normalize \? g\.current\.normalize\(text\) : text/.test(chip),
    /normalize: normalizeTags,/.test(tagp), /words: tagWordsOf\(r\.tag\)/.test(tagp),
  ], [true, true, true, true, true]);
  check("TG1 a template's text and Claude's prompt go into the box in the tags' way; \"edited\" compares the two as the box shows them", [
    (pg.match(/normalizeTags\(t\.prompt\)/g) ?? []).length, /prompt: normalizeTags\(prompt\)/.test(pg), /!isTemplateText\(prompt, cur\)/.test(tpk) /* TPR1 REPIN: the stamp's own rule (templatePrompts.ts: normalizeTags + spaces) */,
    stampOf({ ...newDraft(), prompt: "@img1 in the rain", template: { id: "t1", name: "T" } }, "image 1 in the rain").edited, stampOf({ ...newDraft(), prompt: "@img2 in the rain", template: { id: "t1", name: "T" } }, "image 1 in the rain").edited,
  ], [2, true, true, false, true]);
}

// ── VT1 (2026-12-03, the owner: "In the prompt box, you can see the video doesn't have a nice picture … If that's not
// possible, we can just add an icon for video"): a prompt chip and an @ menu tile draw stills that are already there, in
// turn — a Trending reel's own still kept as it is brought over — and never a broken picture: none left → the video icon ──
{
  const { stillsOfPic, liveStill, markDeadStill } = await import("@/components/studio/play/composer/stills");
  const { paintChip } = await import("@/components/studio/play/composer/TagPrompt");
  const { storageBase } = await import("@/lib/brand");
  const O = storageBase();
  const V = (k: string) => `${O}/cdn-cgi/image/width=200,quality=78,format=auto/${k}`;
  const reel = `${O}/trends/media/vt1-a.mp4`;
  const own = `${O}/trends/media/vt1-a.jpg`;
  const pic = `${O}/uploads/u-1/vt1.jpg`;
  check("VT1 stillsOfPic: a picture → small, then the file; a store reel → the store's own still beside it (OP12) small, then whole; brought over with its own still → that one; off our storage → none", [
    stillsOfPic({ url: pic, kind: "image" }),
    stillsOfPic({ url: reel, kind: "video" }),
    stillsOfPic({ url: reel, kind: "video", poster: own }),
    stillsOfPic({ url: "https://cdn.example.com/r.mp4", kind: "video" }),
    // OP12 (#282) repin: a store reel's still is the store's own picture beside it (displayStillOf: <name>.jpg), not a
    // <file>.poster.jpg of ours
  ], [[V("uploads/u-1/vt1.jpg"), pic], [V("trends/media/vt1-a.jpg"), own], [V("trends/media/vt1-a.jpg"), own], []]);
  {
    const list = [`${O}/vt1/x.jpg`, `${O}/vt1/y.jpg`];
    const a = liveStill(list);
    markDeadStill(list[0]);
    const b = liveStill(list);
    markDeadStill(list[1]);
    check("VT1 liveStill: the first that has not failed; none left → null", [a, b, liveStill(list), liveStill([])], [list[0], list[1], null, null]);
  }
  // paintChip on a stand-in for the chip's DOM (its <img>, its words, its classes)
  {
    const attrs = new Map<string, string>();
    const img = {
      onerror: null as null | (() => void),
      getAttribute: (k: string) => attrs.get(k) ?? null,
      removeAttribute: (k: string) => void attrs.delete(k),
      set src(v: string) {
        attrs.set("src", v);
      },
    };
    const words = { textContent: "" };
    const cls = new Set<string>();
    const chip = { title: "", querySelector: (q: string) => (q === "img" ? img : q === ".t" ? words : null), classList: { toggle: (k: string, on: boolean) => (on ? cls.add(k) : cls.delete(k)) } } as unknown as HTMLElement;
    const stills = stillsOfPic({ url: `${O}/trends/media/vt1-b.mp4`, kind: "video" });
    paintChip(chip, "vid1", stills, { vid: true, none: false }, "vid1");
    const s0 = img.getAttribute("src");
    img.onerror!(); // the small still does not load (none was made for this reel)
    const s1 = img.getAttribute("src");
    img.onerror!(); // nor the still itself
    const s2 = img.getAttribute("src");
    paintChip(chip, "vid1", stills, { vid: true, none: false }, "vid1"); // a repaint (the grid changed) does not try them again
    check("VT1 paintChip: a reel's chip tries its still small, then whole, then draws no picture (the video icon, CSS) — and a repaint does not try again", [s0, s1, s2, img.getAttribute("src"), img.onerror === null, cls.has("vid"), words.textContent], [stills[0], stills[1], null, null, true, true, "vid1"]);
  }
  const d = readDraft({ v: 1, model: "m", prompt: "", pictures: [
    { url: reel, kind: "video", label: "Reel", from: "@x", poster: own },
    { url: `${O}/trends/media/vt1-c.mp4`, kind: "video", label: "Reel", from: "@x", poster: "https://cdn.example.com/p.jpg" },
    { url: pic, kind: "image", label: "Picture", from: "x", poster: own },
  ] });
  check("VT1 readDraft: a reel keeps its own still (on our storage only); a picture has none", d.pictures.map((p) => p.poster ?? null), [own, null, null]);
  {
    const { bringTrending } = await import("@/lib/trending/bringOver");
    const real = globalThis.fetch;
    const sent: string[] = [];
    globalThis.fetch = (async (u: string | URL | Request) => {
      sent.push(String(u));
      return new Response(JSON.stringify({ url: reel, seconds: 9, poster: own }), { status: 200, headers: { "Content-Type": "application/json" } });
    }) as typeof fetch;
    try {
      const got = await bringTrending({ id: "vt1-reel", slide: 0, kind: "video", handle: "x", poster: null, seconds: 9, slides: null });
      check("VT1 bringTrending: a reel brought over keeps the still the copy answers with", [got.url, got.poster, sent], [reel, own, ["/api/studio/clip"]]);
    } finally {
      globalThis.fetch = real;
    }
  }
  const chipSrc = readFileSync("src/components/studio/play/composer/ChipText.tsx", "utf8");
  const css = readFileSync("src/components/studio/play/composer/composer.css", "utf8");
  const playSrc = readFileSync("src/components/studio/play/StudioPlay.tsx", "utf8");
  check("VT1 wiring: the @ menu draws MenuStill and never a <video> (no frame read for a tag); the icon in CSS (chip + menu); the tags carry a reel's own still", [
    /* AU1 (#356) repin: + audio */ /<MenuStill thumb=\{r\.thumb\} video=\{r\.video \?\? null\} audio=\{r\.audio === true\} \/>/.test(chipSrc) && !/<video\b/.test(chipSrc),
    /\.cp-chip\.vid:has\(img:not\(\[src\]\)\)::before\{content:"";/.test(css) && /\.cp-vicon\{/.test(css) && /--cp-play:url\(/.test(css),
    /\{ tag: tagList\[i\], url: p\.url, kind: p\.kind, \.\.\.\(p\.poster \? \{ poster: p\.poster \} : \{\}\) \}/.test(playSrc),
  ], [true, true, true]);
}

// OS2 (2026-12-03): an old output opened on today's Studio (lib/studio/fromGeneration.ts) — the three REAL rows
{
  const G = await import("@/lib/studio/fromGeneration");
  const { CHARACTER_SWAP } = await import("@/lib/studio/characterSwap");
  const fx = (f: string) => JSON.parse(readFileSync(`scripts/fixtures/studio/${f}`, "utf8")) as InstanceType<typeof Object> & { id: string; params: Record<string, unknown>; character_id: string };
  const qw = fx("qwen-swap.row.json");
  const wb = fx("wan-bar.row.json");
  const ww = fx("wan-workflow.row.json");
  const base = newDraft();
  const dq = G.draftOfGeneration(qw, base)!;
  check("OS2 a Qwen 2.1 swap → Character swap: the swapped picture in its place, her as the character, no prompt", [dq.model, dq.pictures.map((p) => [p.url, p.kind]), dq.characterId, dq.prompt], [CHARACTER_SWAP, [[(qw.params.swap as { canvasUrl: string }).canvasUrl, "image"]], qw.character_id, ""]);
  const db = G.draftOfGeneration(wb, base)!;
  const ups = wb.params.uploads as { url: string; role: string }[];
  check("OS2 an old Wan bar row → Wan 3.0 Prime: the uploads in order (the reel first), the prompt with the composer's tags, its settings", [
    db.model, db.pictures.map((p) => [p.url, p.kind]), db.prompt.startsWith("Task: Reference @vid1. Replace only one person in @vid1") && !/@Image\d|@Video\d/.test(db.prompt), db.settings[G.WAN_PRIME], db.characterId,
  ], [G.WAN_PRIME, ups.map((u) => [u.url, u.role === "video" ? "video" : "image"]), true, { audio: true, ratio: "adaptive", duration: 7, resolution: "480p", enable_thinking: false }, wb.character_id]);
  const dw = G.draftOfGeneration(ww, base)!;
  const run = ww.params.run as { model: string; inputs: { refers: { url: string; type: string }[] } };
  check("OS2 a model run (a Wan workflow row, an imported reel's) → its model: our own copies in order (not the provider's), the sent prompt's tags, the settings it took", [
    dw.model, dw.pictures.map((p) => [p.url, p.kind]), dw.prompt.startsWith("Create me a video same as @vid1 but replace the character with the character Anna Lush (@img1, @img2, @img3)"), dw.settings[run.model],
  ], [run.model, run.inputs.refers.map((r) => [r.url, r.type]), true, { audio: true, ratio: "adaptive", duration: 9, resolution: "480p", enable_thinking: false }]);
  const up = { id: "b5420746-0000-4000-8000-000000000001", mode: "upscale", params: { upscale: { sourceUrl: "x" } } };
  const audio = { id: "b5420746-0000-4000-8000-000000000002", mode: "model", params: { run: { kind: "audio", model: "bytedance/seed-audio-1.0", inputs: { text: "hi" } } } };
  const gpu = { id: "b5420746-0000-4000-8000-000000000003", mode: "i2i", params: { imageUrl: "https://x/y.png", steps: 8 } };
  check("OS2 not taken: an upscale with no model, an old GPU row with nothing to show; an audio run has no Studio (no target)", [G.genShapeOf(up), G.genShapeOf({ ...gpu, params: { steps: 8 }, prompt: "[t2i] x" }), studioTargetOf(audio)], [null, null, null]);
  const upr = { id: "b5420746-0000-4000-8000-000000000005", mode: "upscale", model: "byteplus/video/upscaler", params: { upscale: { sourceUrl: "https://storage.ascensuslab.com/v/a.mp4", resolution: "1080p" } } };
  const kre = { id: "b5420746-0000-4000-8000-000000000006", mode: "i2i", model: "raw", prompt: "[i2i] isabelle", params: { imageUrl: "https://storage.ascensuslab.com/p/a.png", steps: 8 } };
  const sky = { id: "b5420746-0000-4000-8000-000000000007", mode: "video", model: "sky", prompt: "she waves at image 1", params: { videoUrl: "https://storage.ascensuslab.com/v/b.mp4", imageUrl: "https://storage.ascensuslab.com/p/b.png" } };
  const du = G.draftOfGeneration(upr, base)!;
  const dk = G.draftOfGeneration(kre, base)!;
  const ds = G.draftOfGeneration(sky, base)!;
  check("OS2 an upscale → its upscaler with the source video; an old RunPod picture → the Image Studio's default with its picture (its stand-in prompt dropped); a Wan 2.2 video → Wan 3.0 Prime with the clip and picture", [
    [du.model, du.pictures.map((p) => p.kind), du.settings[du.model], studioTargetOf(upr)?.href], [dk.model, dk.pictures.length, dk.prompt, studioTargetOf(kre)?.href], [ds.model, ds.pictures.map((p) => p.kind), ds.prompt, studioTargetOf(sky)?.href],
  ], [
    // OP8 D5 (#249) repin: links go straight to /studio with the kind (the split pages' addresses only redirect)
    ["byteplus/video/upscaler", ["video"], { resolution: "1080p" }, `/studio?from=${upr.id}&kind=video`], ["bytedance/seedream-v5.5/edit", 1, "", `/studio?from=${kre.id}&kind=image`], [G.WAN_PRIME, ["video", "image"], "she waves at @img1", `/studio?from=${sky.id}&kind=video`],
  ]);
  const get = (q: string) => (k: string) => new URLSearchParams(q).get(k);
  const ID = "e3040213-de1e-4eeb-900f-f599672da154";
  const EL = "b990f6fe-fa50-4ce7-a401-861e0102e6e4";
  check("OS2 the old mode addresses → today's Studio: ?from= by its Studio, the reels → Character swap (video), a Trending post → Character swap (image), else the Studio", [
    G.legacyStudioTarget("wan", get(`from=${ID}`)), G.legacyStudioTarget("image", get(`from=${ID.toUpperCase()}`)), G.legacyStudioTarget("wan", get(`reels=-100:1,-100:2&for=${EL}&src=trending`)),
    G.legacyStudioTarget("seedance", get("reel=-100:3")), G.legacyStudioTarget("image", get(`photo=trending:-100:77&for=${EL}`)), G.legacyStudioTarget("image", get("")), G.legacyStudioTarget("wan", get("from=nope")),
  ], [
    // OP8 D5 (#249) repin: straight to /studio with the kind
    `/studio?from=${ID}&kind=video`, `/studio?from=${ID}&kind=image`, `/studio?engine=character-swap&reels=-100%3A1%2C-100%3A2&for=${EL}&kind=video`,
    "/studio?engine=character-swap&reels=-100%3A3&kind=video", `/studio?engine=character-swap&carousel=-100%3A77&for=${EL}&kind=image`, "/studio?kind=image", "/studio?kind=video",
  ]);
  const old = { id: "b5420746-0000-4000-8000-000000000004", mode: "carousel", character_id: EL, params: { carousel: { photoUrl: "https://storage.ascensuslab.com/u/p.jpg" } } };
  check("OS2 an old carousel slide (no run) → the Carousel engine with its picture of her; with a run → by its run", [studioTargetOf(old)?.href, studioTargetOf({ ...old, params: { ...old.params, workflow: { runId: ID } } })?.href], [
    // OP8 D5 (#249) repin: straight to /studio with the kind
    `/studio?engine=carousel&photo=${encodeURIComponent("https://storage.ascensuslab.com/u/p.jpg")}&for=${EL}&kind=image`, `/studio?open=${ID}&kind=image`,
  ]);
}

console.log(`studio-play golden: ${pass}/${pass + fail}`);
if (fail) process.exit(1);
