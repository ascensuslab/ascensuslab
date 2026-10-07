// Models UI golden (2026-10-06, docs/MODELS.md §3 D "data touches"; opus5-changes/2026-10-07-models/d-data): offline, no
// network, no browser. How the existing surfaces read a model run's row (mode "model", params.run — slice B writes
// it): the feed (rowToJob's kind, isVideoJob, the Realtime merge without params), the Studio gallery (galleryOf /
// videosOf / imagesOf leave runs out — Daniel: "Studio and Bulk are for manual use"), the spend (isWanRow /
// isVideoRow / rowUsd), History's query (applyGenFilter's .or strings on the rich tries and the fallback), History's
// reading (rowFacts / rowTitle / specsOf / canReuse + reuseHref — a run's Reuse goes to the Models page since 2026-10-07 /
// runLightboxItem) and Costs' (its kind cell; its tile's glyph and its
// lightbox item / stage, read off Costs' narrower rows through the same helpers) — on a video run, an
// image run with 2 outputs, an audio run and a 3D-model run; then the tile, the side panel, the lightbox rail and
// stage rendered to a string (react-dom/server — what a page paints first): the speaker glyph instead of a broken
// <img>, one <audio controls preload="none"> in the side panel and on the stage, "n outputs" with links, never a
// <video> at rest (docs/INSTANT.md rule 1).
// RB1 (2026-10-07 — a workflow's raw `model` row read like a bespoke one): a Wan 3.0 run about Aria made by a workflow
// (character_id, params.run.characterName, params.characterIds, params.analysisUsd, params.workflow, refers + a prompt
// with @ tokens): the feed (isFeedRun, galleryOf / videosOf take it; the same run about nobody, an audio run about her
// and a run with a 3D output do not; an image run about her is in galleryOf only), subjectsOf / lengthOf, History
// (title, the who block, @Image / @Video tokens, the shipped-prompt box, "workflow run <short id>", the filters), the
// spend (the key's line + the Gemini part — the analysis, app spend), Costs' kind cell, the Studio lightbox's RunRail rendered, and the
// character page's tile target (tileHref: a run → the Models page).
//        npm run models:ui-golden   (exit 0 = N/N OK)
import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { isFeedRun, isVideoJob, mergeRows, rowToJob, workflowRunOf, type GenRow as FeedRow, type Job } from "@/lib/jobs";
import { isModelRunRow, readRunParams, type RunParams } from "@/lib/models/types";
import { isVideoRow, isWanRow, rowUsd, wanAtlasUsd } from "@/lib/useSpend";
import { galleryOf, imagesOf, lengthOf, subjectsLabel, subjectsOf, videosOf } from "@/components/studio/studioJobs";
import { RunRail } from "@/components/studio/Lightbox";
import { tileHref } from "@/components/characters/CharacterPage";
import type { CharacterWithAssets } from "@/lib/characters";
import { applyGenFilter, type GenRow } from "@/components/history/useHistoryData";
import {
  GenRail,
  HistTile,
  LightboxRail,
  RunOutputs,
  canReuse,
  reuseHref,
  fileKindOf,
  matchesGenFilter,
  runInputsOf,
  rowFacts,
  rowTitle,
  FileGlyph,
  runLightboxItem,
  runOutputKindOf,
  runStageOf,
  specsOf,
} from "@/components/history/GenerationsScope";
import { kindCellOf, reuseHrefOf } from "@/components/costs/ContentCosts";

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
const count = (html: string, needle: string | RegExp) =>
  typeof needle === "string" ? html.split(needle).length - 1 : (html.match(new RegExp(needle.source, "g")) ?? []).length;
const imgSrcs = (html: string) => [...html.matchAll(/<img [^>]*src="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));
const hrefs = (html: string) => [...html.matchAll(/<a [^>]*href="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));

// useRouter (GenRail) needs the app router's context: a do-nothing router
const router = { push: () => {}, replace: () => {}, refresh: () => {}, prefetch: () => {}, back: () => {}, forward: () => {} } as unknown as AppRouterInstance;
const withRouter = (el: ReactElement) => h(AppRouterContext.Provider, { value: router }, el);

// ── the fixtures: rows as slice B's settle leaves them ──────────────────────────────────────────
const S = "https://storage.realstagram.ai";
const USER = "9834611f-1c9d-4374-b6cb-e2c761cec2c4";
const KEY = "7a1d0c2e-1111-4222-8333-99ee99ee99ee";
const gid = (n: number) => `5d0f5c2a-aaaa-4bbb-8ccc-dddd0000000${n}`;
const out = (n: number, k: number, ext: string) => `${S}/generations/${USER}/${gid(n)}/output_${k}.${ext}`;
const est = (usd: number, text: string) => ({ usd, row: text.split(" · $")[0], unit: "/s", units: 1, estimated: false, text });
const runRow = (n: number, run: Omit<RunParams, "outputs" | "characterId" | "vertical" | "resultPath"> & { resultPath?: RunParams["resultPath"] }, outs: [string, string][], over: Partial<GenRow> = {}): GenRow => ({
  id: gid(n),
  status: "completed",
  model: run.model,
  mode: "model",
  sampler_backend: null,
  prompt: `[${run.kind}] ${run.name} · ${String(run.inputs.prompt ?? run.inputs.text ?? "").slice(0, 80)}`,
  params: {
    run: {
      resultPath: "prediction",
      characterId: null,
      vertical: ["influencer"],
      ...run,
      outputs: outs.map(([url, contentType]) => ({ url, contentType, bytes: 1000, nsfw: false })),
    },
    atlasUsd: run.estimate.usd,
    atlasKey: { id: KEY, name: "Work key", last4: "99ee" },
    creditCost: 0,
    settledBy: "webhook",
  },
  image_urls: outs.map(([url]) => url),
  error: null,
  created_at: "2026-10-06T10:00:00.000Z",
  completed_at: "2026-10-06T10:01:30.000Z",
  ...over,
});

const VIDEO_NAME = "Kling v3.0 Pro Image-to-Video";
const VIDEO_EST = "1080P · Sound disabled · $0.0952 /s × 5 s ≈ $0.48";
const video = runRow(
  1,
  {
    model: "kwaivgi/kling-v3.0-pro/image-to-video",
    name: VIDEO_NAME,
    kind: "video",
    task: "image-to-video",
    endpoint: "generateVideo",
    resultPath: "result",
    inputs: {
      prompt: "she walks past the storefront and smiles",
      image: `${S}/uploads/${USER}/face.png`,
      duration: 5,
      resolution: "1080p",
      tail_image: "https://cdn.provider.example/samples/tail.png", // not ours: never listed
      refs: [{ url: `${S}/uploads/${USER}/clip.mp4`, type: "video" }],
    },
    estimate: est(0.48, VIDEO_EST),
    note: "Adam asked for a walk-in for the Monday post",
  },
  [[out(1, 0, "mp4"), "video/mp4"]],
);
const image = runRow(
  2,
  {
    model: "google/nano-banana-2/edit-developer",
    name: "Nano Banana 2 Edit Developer",
    kind: "image",
    task: "image-to-image",
    endpoint: "generateImage",
    inputs: { prompt: "the same girl at the beach", images: [`${S}/uploads/${USER}/a.jpg`, `${S}/uploads/${USER}/b.jpg`], num_images: 2 },
    estimate: est(0.056, "Per image · $0.028 /pic × 2 ≈ $0.06"),
    note: null,
  },
  [
    [out(2, 0, "png"), "image/png"],
    [out(2, 1, "png"), "image/png"],
  ],
);
const audio = runRow(
  3,
  {
    model: "minimax/speech-2.6-hd",
    name: "MiniMax Speech 2.6 HD",
    kind: "audio",
    task: "text-to-speech",
    endpoint: "generateAudio",
    inputs: { text: "Hey, it's Aria — new drop on Monday.", voice_id: "Wise_Woman" },
    estimate: est(0.004, "Per 1k characters · $0.1 /1K chars × 1 ≈ $0.004"),
    note: null,
  },
  [[out(3, 0, "mp3"), "audio/mpeg"]],
);
const mesh = runRow(
  4,
  {
    model: "tripo/image-to-3d",
    name: "Tripo Image-to-3D",
    kind: "image",
    task: "image-to-3d",
    endpoint: "generateImage",
    inputs: { image_url: `${S}/uploads/${USER}/shoe.webp` },
    estimate: est(0.2, "Per request · $0.2 /request ≈ $0.20"),
    note: null,
  },
  [[out(4, 0, "glb"), "model/gltf-binary"]],
);
const wanRow: GenRow = {
  id: gid(9),
  status: "completed",
  model: "wan3",
  mode: "video",
  sampler_backend: null,
  prompt: "[video] Aria in IMG_3649",
  params: { wan: true, atlasUsd: 0.6, settings: { duration: 10, resolution: "480p" } },
  image_urls: [`${S}/generations/${USER}/${gid(9)}/output_0.mp4`],
  error: null,
  created_at: "2026-10-06T09:00:00.000Z",
};
const feedRow = (r: GenRow): FeedRow => ({ ...r, provider_job_id: `atlas:${r.id.slice(-4)}` });

// ── the contract's readers ────────────────────────────────────────────────────────────────────
check("isModelRunRow: the four runs, a Wan row", [video, image, audio, mesh, wanRow].map(isModelRunRow), [true, true, true, true, false]);
check("isModelRunRow: a row heard without its mode (params.run)", isModelRunRow({ params: video.params }), true);
check("readRunParams: the video run's kind / name / task", [readRunParams(video.params)?.kind, readRunParams(video.params)?.name, readRunParams(video.params)?.task], ["video", VIDEO_NAME, "image-to-video"]);

// ── the feed: rowToJob's kind, isVideoJob, the merge without params ──────────────────────────────
const jv = rowToJob(feedRow(video));
const ji = rowToJob(feedRow(image));
const ja = rowToJob(feedRow(audio));
check("rowToJob: kind video / image / audio / image (3D)", [jv.kind, ji.kind, ja.kind, rowToJob(feedRow(mesh)).kind], ["video", "image", "audio", "image"]);
check("isVideoJob: the video run only", [isVideoJob(jv), isVideoJob(ji), isVideoJob(ja)], [true, false, false]);
const pendingVideo = rowToJob(feedRow({ ...video, status: "processing", image_urls: null, prompt: "Kling" }));
check("isVideoJob: a pending video run (no mp4, no [video] prefix) by its kind", [pendingVideo.kind, isVideoJob(pendingVideo)], ["video", true]);
check("rowToJob: a Wan row has no kind (unchanged)", rowToJob(feedRow(wanRow)).kind, undefined);
{
  const merged = mergeRows([ja], [{ ...feedRow(audio), params: null }]);
  check("mergeRows: a Realtime update without params keeps the audio run's kind", [merged.length, merged[0].kind, isVideoJob(merged[0])], [1, "audio", false]);
}

// ── the Studio gallery: never a model run ───────────────────────────────────────────────────────
{
  const wanJob = rowToJob(feedRow(wanRow));
  const swapJob: Job = rowToJob(feedRow({ ...wanRow, id: gid(8), mode: "swap", prompt: "", params: { swap: { batch: 1 } }, image_urls: [`${S}/x/output_0.png`] }));
  const feed = [jv, swapJob, ji, wanJob, ja];
  const ids = (l: Job[]) => l.map((j) => j.id.slice(-1));
  check("galleryOf: the Wan video and the swap, no run", ids(galleryOf(feed)), ["8", "9"]);
  check("videosOf: the Wan video only (the video run is out)", ids(videosOf(feed)), ["9"]);
  check("imagesOf: the swap only", ids(imagesOf(feed)), ["8"]);
  check("galleryOf: a video run heard without its mode is out too", galleryOf([{ ...jv, mode: undefined }]).length, 0);
}

// ── the spend: BYOK like a Wan video ─────────────────────────────────────────────────────────────
check("isWanRow: every run (on the user's own key)", [video, image, audio, mesh].map(isWanRow), [true, true, true, true]);
check("isVideoRow: the video run only", [video, image, audio, mesh].map(isVideoRow), [true, false, false, false]);
check("isVideoRow: a failed video run (no output, no [video] prefix) by its kind", isVideoRow({ ...video, prompt: "x", image_urls: null }), true);
check("rowUsd: a run is no app spend", [video, image, audio].map(rowUsd), [0, 0, 0]);
check("wanAtlasUsd: the estimate on the key's line", [video, image, audio].map(wanAtlasUsd), [0.48, 0.056, 0.004]);
check("Wan row unchanged: isWanRow, isVideoRow", [isWanRow(wanRow), isVideoRow(wanRow)], [true, true]);

// ── History's query: the .or strings ────────────────────────────────────────────────────────────
{
  const rec = () => {
    const calls: unknown[][] = [];
    const q = new Proxy({} as Record<string, unknown>, {
      get: (_t, k) => (k === "calls" ? calls : (...a: unknown[]) => (calls.push([k, ...a]), q)),
    });
    return q as unknown as { calls: unknown[][] };
  };
  const run = (filter: "all" | "images" | "video" | "failed", search: string, rich?: boolean, runKind?: boolean) => {
    const q = rec();
    applyGenFilter(q, filter, search, rich, runKind);
    return q.calls;
  };
  check("filter video (rich try): + params->run->>kind.eq.video", run("video", ""), [["or", "mode.like.video%,mode.eq.upscale,params->run->>kind.eq.video"]]);
  check("filter video (the fallback try): today's shape", run("video", "", false, false), [["or", "mode.like.video%,mode.eq.upscale"]]);
  check("filter video (rich columns, no JSON search): the run kind stays", run("video", "", false, true), [["or", "mode.like.video%,mode.eq.upscale,params->run->>kind.eq.video"]]);
  check("filter images (rich try): + run kind absent or not video", run("images", ""), [
    ["not", "mode", "like", "video%"],
    ["neq", "mode", "upscale"],
    ["neq", "status", "failed"],
    ["or", "params->run->>kind.is.null,params->run->>kind.neq.video"],
  ]);
  check("filter images (the fallback try): today's shape", run("images", "", false, false), [
    ["not", "mode", "like", "video%"],
    ["neq", "mode", "upscale"],
    ["neq", "status", "failed"],
  ]);
  check("filter failed / all: unchanged", [run("failed", ""), run("all", "")], [[["eq", "status", "failed"]], []]);
  check("filter video + search (rich): the filter's or, then the search's", run("video", "aria"), [
    ["or", "mode.like.video%,mode.eq.upscale,params->run->>kind.eq.video"],
    ["or", 'prompt.ilike."%aria%",params->>seed.eq."aria",params->job->characters->0->>name.ilike."%aria%",params->job->clip->>name.ilike."%aria%"'],
  ]);
}

// ── History's reading of a run ──────────────────────────────────────────────────────────────────
{
  const f = rowFacts(video);
  check("video run: rowTitle", rowTitle(video), `${VIDEO_NAME} · video`);
  check("video run: inputs = our files among params.run.inputs, by field name (the provider's sample left out)",
    f.inputs.map((i) => [i.token, i.url.split("/").pop(), i.video, i.kind]), [
      ["image", "face.png", false, "image"],
      ["refs", "clip.mp4", true, "video"],
    ]);
  check("video run: the prompt, length, resolution, media", [f.promptText, f.seconds, f.resolution, f.media, f.video, f.wan], [
    "she walks past the storefront and smiles", 5, "1080p", "video", true, true,
  ]);
  check("video run: the side panel's specs line", specsOf(video), `${VIDEO_NAME} · image-to-video · ${VIDEO_EST}`);
  // 2026-10-07 (slice F, Fable): a run's Reuse opens the Models page with that run
  check("video run: Reuse → the Models page (/models?run=<id>)", [canReuse(video), reuseHref(video)], [true, `/models?run=${video.id}`]);
  check("video run: the lightbox item (output 0, a video, the default stage)", [runLightboxItem(video), runStageOf(video)], [
    { id: video.id, url: out(1, 0, "mp4"), video: true },
    null,
  ]);
  check("Wan row: still reusable, not a run item, its title unchanged", [canReuse(wanRow), runLightboxItem(wanRow), rowTitle(wanRow)], [true, null, "video · 480p · 10 s"]);
  check("Wan row: specs unchanged", specsOf(wanRow), "480p · 10 s · wan3");
}
{
  const f = rowFacts(image);
  check("image run (2 outputs): rowTitle", rowTitle(image), "Nano Banana 2 Edit Developer · image");
  check("image run: inputs (a field of two → \"images 1\", \"images 2\")", f.inputs.map((i) => i.token), ["images 1", "images 2"]);
  check("image run: both outputs, output 0 first", f.outputs.map((o) => [o.kind, o.ext, o.url.split("/").pop()]), [
    ["image", "png", "output_0.png"],
    ["image", "png", "output_1.png"],
  ]);
  check("image run: specs (no note → no Why)", [specsOf(image), f.run?.note], ["Nano Banana 2 Edit Developer · image-to-image · Per image · $0.028 /pic × 2 ≈ $0.06", null]);
  check("image run: the lightbox opens output 0 (a picture)", runLightboxItem(image), { id: image.id, url: out(2, 0, "png"), video: false });
}
{
  const f = rowFacts(audio);
  check("audio run: rowTitle", rowTitle(audio), "MiniMax Speech 2.6 HD · audio");
  check("audio run: prompt = inputs.text, no input files, media audio", [f.promptText, f.inputs.length, f.media, f.video], ["Hey, it's Aria — new drop on Monday.", 0, "audio", false]);
  check("audio run: the lightbox item (no strip picture, its word)", runLightboxItem(audio), {
    id: audio.id, url: out(3, 0, "mp3"), video: false, thumb: "", statusWord: "audio",
  });
  check("3D run: output 0 is a file (glb), the strip says so", [rowFacts(mesh).media, runLightboxItem(mesh)?.statusWord], ["file", "glb"]);
}
check("fileKindOf: by extension, else the content type, else the fallback", [
  fileKindOf(`${S}/a/output_0.wav`), fileKindOf(`${S}/a/output_0.m4a?x=1`), fileKindOf(`${S}/a/output_0.mov`), fileKindOf(`${S}/a/output_0.glb`),
  fileKindOf(`${S}/a/output`, "audio/mpeg"), fileKindOf(`${S}/a/output`, "", "video"),
], ["audio", "audio", "video", "file", "audio", "video"]);
check("Costs' kind cell: model · <kind>; the others unchanged", [
  kindCellOf(video, true), kindCellOf(image, false), kindCellOf(audio, false),
  kindCellOf({ ...video, params: null }, true),
  kindCellOf(wanRow, true), kindCellOf({ ...wanRow, mode: "upscale" }, true), kindCellOf({ ...wanRow, mode: "carousel", params: {} }, false), kindCellOf({ ...wanRow, mode: null, params: {} }, false),
], ["model · video", "model · image", "model · audio", "model", "video", "upscale", "carousel", "image"]);

// ── rendered: the tile, the side panel, the lightbox rail and stage ─────────────────────────────
const tile = (r: GenRow) => renderToStaticMarkup(h(HistTile, { r, cur: false, picked: false, onClick: () => {}, onOpen: () => {} }));
{
  const t = tile(audio);
  check("audio tile: the speaker glyph, no <img>, no <video>", [count(t, 'data-glyph="audio"'), count(t, "<svg"), count(t, "<img"), count(t, "<video")], [1, 1, 0, 0]);
  check("audio tile: its extension under the glyph, no ▶", [count(t, ">mp3</span>"), count(t, "▶")], [1, 0]);
  check("audio tile: the cost badge", count(t, 'class="st-badge num cost"'), 1);
  const m = tile(mesh);
  check("3D tile: the box glyph, no <img>", [count(m, 'data-glyph="file"'), count(m, "<img"), count(m, "<video")], [1, 0, 0]);
  const v = tile(video);
  check("video tile: the poster still (400), no <video> at rest, ▶ 0:05", [imgSrcs(v), count(v, "<video"), count(v, "▶ 0:05")], [
    [`${S}/cdn-cgi/image/width=400,quality=78,format=auto${out(1, 0, "mp4").slice(S.length)}.poster.jpg`], 0, 1,
  ]);
  check("video tile: its title", count(v, `title="${VIDEO_NAME} · video"`), 1);
  const i = tile(image);
  check("image tile (2 outputs): output 0 only, no glyph", [imgSrcs(i), count(i, "data-glyph")], [
    [`${S}/cdn-cgi/image/width=400,quality=78,format=auto${out(2, 0, "png").slice(S.length)}`], 0,
  ]);
  const pend = tile({ ...audio, status: "processing", image_urls: null, completed_at: null });
  check("audio tile, pending: no glyph yet (the tint works)", [count(pend, "data-glyph"), count(pend, "<audio")], [0, 0]);
}
{
  const g = renderToStaticMarkup(withRouter(h(GenRail, { row: audio, onOpen: () => {} })));
  check("side panel, audio: the glyph in the result box, one player, no <video>", [count(g, 'data-glyph="audio"'), count(g, "<audio"), count(g, "<video")], [1, 1, 0]);
  check("side panel, audio: <audio controls preload=\"none\"> on output 0",
    count(g, `<audio controls="" preload="none" src="${out(3, 0, "mp3")}"`), 1);
  check("side panel, audio: no input files said plainly, the text as the prompt",
    [count(g, "No input files — the prompt and settings are the inputs."), count(g, "Hey, it&#x27;s Aria — new drop on Monday.")], [1, 1]);
  check("side panel, audio: Reuse on, to the Models page (2026-10-07)", count(g, /<button type="button" class="st-btn primary" title="fill the Models page with this run’s exact inputs">Reuse exact inputs<\/button>/), 1);

  const gv = renderToStaticMarkup(withRouter(h(GenRail, { row: video, onOpen: () => {} })));
  check("side panel, video: the specs line", count(gv, `<span class="num dim">${VIDEO_NAME} · image-to-video · ${VIDEO_EST}</span>`), 1);
  // the note is the Why fold's since slice G (2026-10-06: RailBits WhyFold replaced the "Why: …" line)
  check("side panel, video: the note in the Why fold (no Why line in the facts)",
    [count(gv, '<span class="ln"><b>Why:</b> Adam asked for a walk-in for the Monday post</span>'), count(gv, "data-gen-why")], [1, 0]);
  check("side panel, video: the key it ran on", count(gv, "Key: Work key ····99ee</span>"), 1);
  check("side panel, video: the inputs by field name, the clip a still", [count(gv, '<span class="tok">image</span>'), count(gv, '<span class="tok">refs</span>'), count(gv, "<video")], [1, 1, 0]);
  check("side panel, video: no player, no outputs list (one output)", [count(gv, "<audio"), count(gv, "data-run-outputs")], [0, 0]);

  const gi = renderToStaticMarkup(withRouter(h(GenRail, { row: image, onOpen: () => {} })));
  check("side panel, image ×2: \"2 outputs\" with a link to each", [count(gi, ">2 outputs</span>"), hrefs(gi).filter((u) => /output_\d\.png$/.test(u))], [
    1, [out(2, 0, "png"), out(2, 1, "png")],
  ]);
}
{
  const la = renderToStaticMarkup(h(LightboxRail, { row: audio }));
  check("lightbox rail, audio: the facts, no second player (the stage plays it)", [count(la, "<span>model</span><b>MiniMax Speech 2.6 HD</b>"), count(la, "<audio"), count(la, "<video")], [1, 0, 0]);
  const lv = renderToStaticMarkup(h(LightboxRail, { row: video }));
  check("lightbox rail, video: task, estimate, why (the Why fold since slice G), the prompt (no Wan prompt box)", [
    count(lv, "<span>task</span><b>image-to-video</b>"),
    count(lv, `<span>estimate</span><b>${VIDEO_EST}</b>`),
    count(lv, '<span class="ln"><b>Why:</b> Adam asked for a walk-in for the Monday post</span>') - count(lv, "<span>why</span>"),
    count(lv, '<p class="rs-lb-prompt">she walks past the storefront and smiles</p>'),
    count(lv, "<video"),
  ], [1, 1, 1, 1, 0]);
  const li = renderToStaticMarkup(h(LightboxRail, { row: image }));
  check("lightbox rail, image ×2: outputs 2 and the links", [count(li, "<span>outputs</span><b>2</b>"), count(li, ">2 outputs</span>"), count(li, "<audio")], [1, 1, 0]);
  const stage = renderToStaticMarkup(h("div", null, runStageOf(audio)));
  check("lightbox stage, audio: the glyph + one <audio controls preload=\"none\">, no <video>", [
    count(stage, 'data-glyph="audio"'), count(stage, `<audio controls="" preload="none" src="${out(3, 0, "mp3")}"`), count(stage, "<video"),
  ], [1, 1, 0]);
  const ms = renderToStaticMarkup(h("div", null, runStageOf(mesh)));
  check("lightbox stage, 3D: the glyph, no player", [count(ms, 'data-glyph="file"'), count(ms, "<audio")], [1, 0]);
  // Costs › Content: its rows are SpendRow + id / status / created_at (no model, no error) — the same helpers
  const costsRow = (r: GenRow) => ({ id: r.id, status: r.status, created_at: r.created_at, mode: r.mode, prompt: r.prompt, params: r.params, image_urls: r.image_urls });
  check("Costs: output 0's kind (the tile's glyph or not); null for a Wan row", [video, image, audio, mesh, wanRow].map((r) => runOutputKindOf(costsRow(r))), [
    "video", "image", "audio", "file", null,
  ]);
  check("Costs: a pending audio run (no output yet) reads its kind", runOutputKindOf(costsRow({ ...audio, image_urls: null, params: { ...audio.params, run: { ...(audio.params!.run as object), outputs: [] } } })), "audio");
  check("Costs: the lightbox item of an audio run (no strip picture) and of a video run",
    [runLightboxItem(costsRow(audio)), runLightboxItem(costsRow(video)), runLightboxItem(costsRow(wanRow))], [
      { id: audio.id, url: out(3, 0, "mp3"), video: false, thumb: "", statusWord: "audio" },
      { id: video.id, url: out(1, 0, "mp4"), video: true },
      null,
    ]);
  const cs = renderToStaticMarkup(h("div", null, runStageOf(costsRow(audio))));
  check("Costs: the audio stage (glyph + one <audio preload=\"none\">, no <video>); the default stage for a picture", [
    count(cs, 'data-glyph="audio"'), count(cs, '<audio controls="" preload="none"'), count(cs, "<video"), runStageOf(costsRow(image)),
  ], [1, 1, 0, null]);
  const ct = renderToStaticMarkup(h(FileGlyph, { kind: "audio", label: "mp3", z: 0 }));
  check("Costs: the tile's glyph sits under the tile's badges (z-index 0), no <img>", [count(ct, "z-index:0"), count(ct, "<img"), count(ct, ">mp3</span>")], [1, 0, 1]);
  check("History: the tile's glyph keeps z-index 1", count(renderToStaticMarkup(h(FileGlyph, { kind: "audio" })), "z-index:1"), 1);
  check("Costs: the lightbox's Reuse sends a model run to the Models page (/models?run=), the other rows to the Studio",
    [video, image, audio, mesh, wanRow].map((r) => reuseHrefOf(r.id, costsRow(r))).concat(reuseHrefOf("abc", undefined)),
    [`/models?run=${video.id}`, `/models?run=${image.id}`, `/models?run=${audio.id}`, `/models?run=${mesh.id}`, `/?reuse=${wanRow.id}`, "/?reuse=abc"]);
  check("RunOutputs: nothing to say for one picture", renderToStaticMarkup(h("div", null, h(RunOutputs, { outs: rowFacts(video).outputs, player: true }))), "<div></div>");
}

// ── RB1: a workflow's raw `model` row (a Wan 3.0 video about Aria) ─────────────────────────────────────────────────
{
  const ARIA = "c1a00000-0000-4000-8000-000000000001";
  const MIA = "c1a00000-0000-4000-8000-000000000002";
  const RUN_ID = "0b5e7a11-2222-4333-8444-555566667777";
  const WAN = "Wan 3.0 Prime Reference-to-Video";
  const face = `${S}/characters/${USER}/${ARIA}/face-1.jpg`;
  const prompt = "@Video1 — the woman becomes @Image1, wearing the outfit in @Image2.";
  const rawRun = runRow(
    5,
    {
      model: "alibaba/wan-3.0-prime/reference-to-video",
      name: WAN,
      kind: "video",
      task: "reference-to-video",
      endpoint: "generateVideo",
      inputs: {
        prompt,
        refers: [
          { url: face, type: "image" },
          { url: `${S}/wardrobe/${USER}/outfit/gym.jpg`, type: "image" },
          { url: `${S}/uploads/${USER}/c-014.mp4`, type: "video" },
        ],
        resolution: "480p",
        duration: 5,
        ratio: "adaptive",
        audio: true,
      },
      estimate: est(0.31, "480P · $0.0612 /s × 5 s ≈ $0.31"),
      note: "the gym series, take 2",
    },
    [[out(5, 0, "mp4"), "video/mp4"]],
  );
  const rp = rawRun.params as Record<string, unknown>;
  rp.run = { ...(rp.run as object), characterId: ARIA, characterName: "Aria" };
  rp.characterIds = [ARIA, MIA];
  rp.analysisUsd = 0.0123;
  rp.via = { token: "tok-mac", tokenName: "mac", at: "2026-10-07T20:00:00.000Z" };
  rp.workflow = { runId: RUN_ID, stepId: "9a9a9a9a-0000-4000-8000-000000000001", key: "video", attempt: 1 };
  rawRun.prompt = `[video] ${WAN} · Aria · ${prompt.slice(0, 80)}`;
  const feedRaw: FeedRow = { ...feedRow(rawRun), character_id: ARIA };
  const jr = rowToJob(feedRaw);

  // the feed
  check("RB1 rowToJob: kind video, the character from the column", [jr.kind, jr.characterId, isVideoJob(jr)], ["video", ARIA, true]);
  check("RB1 isFeedRun: the run about Aria (row and card)", [isFeedRun(feedRaw), isFeedRun(jr)], [true, true]);
  const nobody = rowToJob({ ...feedRaw, id: gid(6), character_id: null });
  const voice = rowToJob({ ...feedRow(audio), id: gid(7), character_id: ARIA });
  const meshAria = rowToJob({ ...feedRow(mesh), id: gid(8), character_id: ARIA });
  const picAria = rowToJob({ ...feedRow(image), character_id: ARIA });
  const ids = (l: Job[]) => l.map((j) => j.id.slice(-1));
  const feed = [jr, nobody, voice, meshAria, picAria, rowToJob(feedRow(wanRow))];
  check("RB1 galleryOf: the Wan run about Aria + her image run + the Wan row (nobody's run, a sound, a 3D file out)", ids(galleryOf(feed)), ["5", "2", "9"]);
  check("RB1 videosOf: the Wan run about Aria + the Wan row", ids(videosOf(feed)), ["5", "9"]);
  check("RB1 imagesOf: still the swap images only", imagesOf(feed).length, 0);
  {
    const merged = mergeRows([jr], [{ ...feedRaw, params: null, character_id: undefined, status: "completed" }]);
    check("RB1 mergeRows: a Realtime update without params / character keeps it a feed run", [merged.length, isFeedRun(merged[0]), merged[0].characterId], [1, true, ARIA]);
  }
  const chars = [{ id: ARIA, name: "Aria", avatar_url: null, assets: { face: [{ id: "f1", url: face, is_default: true }], body: [], expressions: [] } }] as unknown as CharacterWithAssets[];
  check("RB1 subjectsOf: Aria (the list) + Mia (params.characterIds, not in the list → Person 2)", subjectsOf(jr, chars).map((x) => [x.name, x.face.split("/").pop(), x.named]), [
    ["Aria", "face-1.jpg", true],
    ["Person 2", "", false],
  ]);
  check("RB1 subjectsOf without the list: the name it was made with (params.run.characterName)", subjectsLabel(subjectsOf({ ...jr, params: { ...jr.params, characterIds: undefined } })), "Aria");
  check("RB1 lengthOf: its duration input", lengthOf(jr), 5);
  check("RB1 workflowRunOf: the run's id, short form, the run view's path; null on a bar row", [workflowRunOf(rawRun.params), workflowRunOf(wanRow.params)], [
    { id: RUN_ID, short: RUN_ID.slice(0, 8), href: `/runs/${RUN_ID}` },
    null,
  ]);

  // the spend: the key's line + the Gemini part (app), as a Wan row's
  check("RB1 spend: isWanRow, isVideoRow, the key's line, the app's part (Costs' Gemini line)", [isWanRow(rawRun), isVideoRow(rawRun), wanAtlasUsd(rawRun), rowUsd(rawRun)], [true, true, 0.31, 0.0123]);
  check("RB1 Costs' kind cell", kindCellOf(rawRun, true), "model · video");

  // History
  const f = rowFacts(rawRun);
  check("RB1 History title: <character> · <the model's name> · <kind>", rowTitle(rawRun), `Aria · ${WAN} · video`);
  check("RB1 History facts: the character, the prompt, the length, the media", [f.character, f.promptText, f.seconds, f.resolution, f.media], ["Aria", prompt, 5, "480p", "video"]);
  check("RB1 History inputs: Wan's tokens — the pictures @Image1 / @Image2, the clip @Video1 (\"the clip\")",
    f.inputs.map((i) => [i.token, i.url.split("/").pop(), i.video, i.what ?? null]), [
      ["@Image1", "face-1.jpg", false, null],
      ["@Image2", "gym.jpg", false, null],
      ["@Video1", "c-014.mp4", true, "the clip"],
    ]);
  check("RB1 runInputsOf: a { url, type } list in a run whose prompt has no @ tokens keeps the field's name",
    runInputsOf({ ...(readRunParams(rawRun.params) as RunParams), inputs: { prompt: "plain", refers: [{ url: face, type: "image" }] } }).map((i) => i.token), ["refers"]);
  check("RB1 History filters: Video yes, Images no, Sent no (not marked)", [matchesGenFilter(rawRun, "video"), matchesGenFilter(rawRun, "images"), matchesGenFilter(rawRun, "sent")], [true, false, false]);
  check("RB1 History Reuse: the Models page (the Run sheet comes with the Workflows UI)", reuseHref(rawRun), `/models?run=${rawRun.id}`);
  check("RB1 the character page: a run's tile opens the Models page, never the Studio's ?reuse= (a Wan row still does)",
    [tileHref(rawRun), tileHref(wanRow)], [`/models?run=${rawRun.id}`, `/?reuse=${wanRow.id}`]);
  const lv = renderToStaticMarkup(h(LightboxRail, { row: rawRun }));
  check("RB1 History lightbox rail: who (Aria), workflow run <short id>, the cost on the key, the key", [
    count(lv, "<b>Aria</b>"),
    count(lv, `<span>workflow run</span><b>${RUN_ID.slice(0, 8)}</b>`),
    count(lv, "<span>cost</span><b>$0.31 · your key</b>"),
    count(lv, "<span>key</span><b>Work key ····99ee</b>"),
  ], [1, 1, 1, 1]);
  check("RB1 History lightbox rail: the prompt in the shipped-prompt box with chips (not the plain line), the note's fold", [
    count(lv, 'class="st-lbprompt"'), count(lv, '<span class="st-tok">@Video1</span>'), count(lv, '<p class="rs-lb-prompt">'),
    count(lv, '<span class="ln"><b>Why:</b> mac: the gym series, take 2</span>'), count(lv, "<video"),
  ], [1, 1, 0, 1, 0]);
  const gr = renderToStaticMarkup(withRouter(h(GenRail, { row: rawRun, onOpen: () => {} })));
  check("RB1 History side panel: the tokens, the money on the key, the key", [
    count(gr, '<span class="tok">@Image1</span>'), count(gr, '<span class="tok">@Video1</span>'), count(gr, "$0.31 on your key"), count(gr, "Key: Work key ····99ee</span>"),
  ], [1, 1, 1, 1]);
  const tr = renderToStaticMarkup(h(HistTile, { r: rawRun, cur: false, picked: false, onClick: () => {}, onOpen: () => {} }));
  check("RB1 History tile: its title, ▶ 0:05, the poster still, no <video>", [count(tr, `title="Aria · ${WAN} · video"`), count(tr, "▶ 0:05"), count(tr, ".poster.jpg"), count(tr, "<video")], [1, 1, 1, 0]);

  // the Studio lightbox's rail (RunRail)
  const rr = renderToStaticMarkup(h(RunRail, { job: jr, characters: chars }));
  check("RB1 Studio RunRail: who (Aria · Person 2 with her face), the model, the length, the cost on the key, the Gemini part (S4b: the old switch word is gone)", [
    count(rr, "<b>Aria · Person 2</b>"), count(rr, '<div class="st-lbwho"><img src="https://storage.realstagram.ai/cdn-cgi/image/width=64,'), count(rr, `<td>model</td><td>${WAN}</td>`),
    count(rr, "<td>resolution · length</td><td>480p · 5 s</td>"), count(rr, "<td>cost</td><td>$0.31 · your key</td>"),
    count(rr, "<td>Gemini</td><td>$0.012 · app</td>"),
  ], [1, 1, 1, 1, 1, 1]);
  check("RB1 Studio RunRail: workflow run <short id>, the inputs as @ tokens (the clip a still), the shipped prompt, the Why fold, no <video>", [
    count(rr, `data-workflow-run="${RUN_ID}">${RUN_ID.slice(0, 8)}</td>`), count(rr, '<span class="st-tok media">@Video1</span>'),
    count(rr, 'class="st-lbprompt"'), count(rr, "st-why"), count(rr, "<video"),
  ], [1, 1, 1, 1, 0]);
  const failedRun = renderToStaticMarkup(h(RunRail, { job: { ...jr, status: "error", error: "The run failed." }, characters: chars }));
  check("RB1 Studio RunRail, failed: the pill, the words, nothing charged", [count(failedRun, "failed · nothing charged"), count(failedRun, "The run failed."), count(failedRun, "$0 · nothing charged")], [1, 1, 1]);
  check("RB1 Studio RunRail: nothing for a bar row", renderToStaticMarkup(h("div", null, h(RunRail, { job: rowToJob(feedRow(wanRow)), characters: chars }))), "<div></div>");
  // FR (2026-10-07 — Daniel: "if it's free just don't display"): the rail never prints a free step, a free count or "free"
  check("FR Studio RunRail: no \"free\" anywhere (done and failed)", [/\bfree\b/i.test(rr.replace(/<[^>]+>/g, " ")), /\bfree\b/i.test(failedRun.replace(/<[^>]+>/g, " "))], [false, false]);
}

console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
