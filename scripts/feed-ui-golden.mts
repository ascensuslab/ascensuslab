// Feed UI golden (2026-10-07, slice U5 — design/handoff-workflows-2026-10-07/CHANGES.md "Feed"; opus5-changes/
// 2026-10-07-workflows/u5/NOTES.md): offline, no network, no browser — the Feed's pure rules and its markup rendered to a
// string (react-dom/server: effects never run, so this is what the page paints before anything loads).
//   (a) the stamp (studioJobs feedRunOf): the run, the batch item, the agent's token name; nothing on a row no workflow made
//   (b) the grouping rule (groupRuns): the rows of ONE run → one entry at the newest row's place, its items by item index
//       then oldest first; a batch's children's rows join their batch through `parents` (child run id → batch id) and
//       stay apart without it; a swap row and a carousel slide pass through; batchChildRunIds; feedOrderOf (the walk)
//   (c) the badge words (runBadgeOf): "c1e4 · 3", the agent's token name, /runs/<id>, "open run"
//   (d) the model fact (modelNameOf): "Wan 3.0", never "wan3"; a run's catalog name
//   (e) RailRun's rows from a RunView (railRunOf): the paid gate's run as stored (first build: the former switch word,
//       "Wan 3.0") and the RB2 built-in's titles ("LLM · Gemini 3.8 Flash", "Model · Wan 3.0") → the model alone; a RAW
//       system run (S4b, 2026-10-07): an LLM step by its OWN title + the model ("Who is who · Gemini 3.8 Flash"); "item 8
//       of 12" (a batch child) / "item 3 of 8" (a map step); a failed row; a skipped analysis; the markup (RailRunBlock).
//       FR (2026-10-07 — Daniel: "if it's free just don't display"): a free step (helper, script) has NO row, a failed
//       one keeps its own; no cost reads "free"; a tiny app cost prints its real figure ("$0.0002 · app", never "$0.000")
//   (f) "Run with…" (runWithOf): the workflows whose FIRST input takes the media, the ready ones first, their words —
//       with the input fields the route will carry (options / default) and with today's card (key / type / label /
//       required only)
//   (g) the "Run…" menu (runMenuOf): System "Video" · "Wan 3.0", Mine "4 steps", Presets "10 of 14 saved", the
//       requests the rows open, an empty group left out, a hidden system workflow left out
//   (h) the gallery in its Feed mode: the whole body (no bar reserve), a batch as ONE joined group with the badge on its
//       first tile, a one-row run's badge, a bar row without one, zero <video>; the Studio's gallery unchanged; the
//       empty state; the header (FeedHeader: "Feed", the counts, Clear failed, Run…, the dropdown); the Wan rail in the
//       Feed (no cost row, the run's block, "Wan 3.0") and in the Studio (its cost row, "Wan 3.0")
//                                                                         npm run feed:ui-golden   (exit 0 = N/N OK)
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import VideoGalleryMod from "@/components/studio/VideoGallery";
import FeedHeaderMod, { feedCounts } from "@/components/feed/FeedHeader";
import { WanRail } from "@/components/studio/Lightbox";
import { RailRunBlock } from "@/components/studio/RailBits";
import { fmtUsdTiny } from "@/lib/pricing";
import { StudioCtx, type StudioStore } from "@/components/studio/useStudioState";
import {
  batchChildRunIds,
  feedOrderOf,
  feedRunOf,
  groupRuns,
  llmNameOf,
  modelNameOf,
  railRunOf,
  runBadgeOf,
  runWithOf,
  stepNameOf,
} from "@/components/studio/studioJobs";
import { runMenuOf } from "@/components/feed/RunMenu";
import type { Job } from "@/lib/jobs";
import type { RunView, StepView } from "@/lib/workflows/types";
import type { LibraryCard, LibraryAnswer, PresetCard } from "@/lib/workflows/client";

// tsx loads the .tsx components as CommonJS: an ESM default import is then the whole module — take its `default`
const comp = <T,>(m: T): T => (typeof m === "function" ? m : (m as unknown as { default: T }).default);
const VideoGallery = comp(VideoGalleryMod);
const FeedHeader = comp(FeedHeaderMod);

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
const text = (html: string) => html.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&#x27;/g, "'");

const S = "https://storage.realstagram.ai";
const USER = "57ca70db-0fd8-4c77-aaf6-28ac44cef6bb";
const mp4 = (id: string) => `${S}/generations/${USER}/${id}/output_0.mp4`;
const BATCH = "c1e4a0b2-0000-4000-8000-000000000001";
const CHILD = (i: number) => `0c41d000-0000-4000-8000-00000000000${i}`;
const SOLO = "ab12c3d4-0000-4000-8000-000000000002";
const GATE_RUN = "ac66e5ae-1561-80dd-895b-802e50eb08f7";
const GATE_ROW = "325c21bf-4308-88f7-a811-3480714ac5f9";
const VIA = (tokenName: string) => ({ token: "tok", tokenName, at: "2026-10-07T20:00:00.000Z" });

const row = (id: string, startedAt: number, params: Record<string, unknown> = {}, extra: Partial<Job> = {}): Job => ({
  id,
  dbId: id,
  seed: 0,
  prompt: "",
  width: 0,
  height: 0,
  status: "done",
  images: [mp4(id)],
  startedAt,
  mode: "video",
  model: "wan3",
  params: { wan: true, atlasUsd: 0.5, settings: { resolution: "480p", duration: 10 }, ...params },
  ...extra,
});
const stamp = (runId: string, key = "video", itemIndex?: number) => ({
  workflow: { runId, stepId: `s-${runId.slice(0, 4)}-${itemIndex ?? 0}`, key, attempt: 1, ...(itemIndex === undefined ? {} : { itemIndex }) },
});

// ── (a) the stamp ───────────────────────────────────────────────────────────────────────────────────────────────
{
  check("(a) a batch child's row: its run (lower case), its item, the agent", feedRunOf({ params: { ...stamp(CHILD(1).toUpperCase(), "video", 1), via: VIA("mac") } }), {
    runId: CHILD(1),
    itemIndex: 1,
    tokenName: "mac",
  });
  check("(a) a run of the user's own: no token, no item", feedRunOf({ params: stamp(SOLO) }), { runId: SOLO, itemIndex: null, tokenName: null });
  check("(a) no stamp / half a stamp / no params → null", [feedRunOf({ params: { wan: true } }), feedRunOf({ params: { workflow: { runId: SOLO } } }), feedRunOf({})], [null, null, null]);
  check("(a) a bad item index is no item", feedRunOf({ params: { workflow: { runId: SOLO, stepId: "s", key: "k", itemIndex: -1 } } })?.itemIndex, null);
}

// ── (b) the grouping rule ───────────────────────────────────────────────────────────────────────────────────────
const parents = new Map([0, 1, 2].map((i) => [CHILD(i), BATCH]));
// newest first, as the gallery sorts them: child 2 landed first, then the plain row, child 0, the solo run, child 1
const c2 = row("r-c2", 900, { ...stamp(CHILD(2), "video", 2), via: VIA("mac") });
const plain = row("r-plain", 800);
const c0 = row("r-c0", 700, { ...stamp(CHILD(0), "video", 0), via: VIA("mac") });
const solo = row("r-solo", 600, stamp(SOLO));
const c1 = row("r-c1", 500, { ...stamp(CHILD(1), "video", 1), via: VIA("mac") });
const swapRow = row("r-swap", 400, { ...stamp(SOLO, "swap"), swap: { batch: 2 } }, { mode: "swap" });
const slide = row("r-slide", 300, { ...stamp(SOLO, "edit"), carousel: { id: "k1", idx: 1 } }, { mode: "carousel" });
const list = [c2, plain, c0, solo, c1, swapRow, slide];
{
  const { list: out, groups } = groupRuns(list, parents);
  check("(b) the batch is ONE entry at its newest row's place; the solo run one; the bar row, the swap and the slide pass", out.map((j) => j.id), [
    "r-c2",
    "r-plain",
    "r-solo",
    "r-swap",
    "r-slide",
  ]);
  const g = groups.get("r-c2")!;
  check("(b) the batch's key is the batch, its items by item index", [g.key, g.items.map((j) => j.id), g.tokenName], [BATCH, ["r-c0", "r-c1", "r-c2"], "mac"]);
  check("(b) every run is a group (a one-row run too); a bar row is none", [groups.get("r-solo")?.items.length, groups.has("r-plain"), groups.has("r-swap"), groups.has("r-slide")], [1, false, false, false]);
  const apart = groupRuns(list);
  check("(b) without the parents a batch's children stay apart (the row names the CHILD run)", apart.list.map((j) => j.id), ["r-c2", "r-plain", "r-c0", "r-solo", "r-c1", "r-swap", "r-slide"]);
  check("(b) the walk (feedOrderOf): the batch's rows together, by item, at its place", feedOrderOf(list, parents).map((j) => j.id), [
    "r-c0",
    "r-c1",
    "r-c2",
    "r-plain",
    "r-solo",
    "r-swap",
    "r-slide",
  ]);
  check("(b) the children to ask about: each once, the known ones left out", [batchChildRunIds(list).sort(), batchChildRunIds(list, parents)], [[CHILD(0), CHILD(1), CHILD(2)], []]);
  // one run, no item index (a map step's rows): oldest first
  const m1 = row("m1", 30, stamp(SOLO, "edit"));
  const m2 = row("m2", 20, stamp(SOLO, "edit"));
  const m3 = row("m3", 10, stamp(SOLO, "edit"));
  check("(b) a map step's rows (no item index): one group, oldest first", groupRuns([m1, m2, m3]).groups.get("m1")?.items.map((j) => j.id), ["m3", "m2", "m1"]);
}

// ── (c) the badge ───────────────────────────────────────────────────────────────────────────────────────────────
{
  const { groups } = groupRuns(list, parents);
  check("(c) a batch of 3 by the agent", runBadgeOf(groups.get("r-c2")!), { text: "c1e4 · 3", agent: "mac", href: `/runs/${BATCH}`, title: "open run" });
  check("(c) a one-row run of the user's", runBadgeOf(groups.get("r-solo")!), { text: "ab12 · 1", agent: null, href: `/runs/${SOLO}`, title: "open run" });
}

// ── (d) the model fact ──────────────────────────────────────────────────────────────────────────────────────────
{
  check("(d) wan3 → Wan 3.0; qwen21-bfs → Qwen 2.1", [modelNameOf({ model: "wan3", params: {} }), modelNameOf({ model: "qwen21-bfs", params: null })], ["Wan 3.0", "Qwen 2.1"]);
  const run = {
    model: "alibaba/wan-3.0-prime/reference-to-video",
    name: "Wan 3.0 Prime Reference-to-Video",
    kind: "video",
    endpoint: "generateVideo",
    inputs: { prompt: "x" },
    estimate: { usd: 0.31, row: "x", unit: "/s", units: 5, estimated: false, text: "x" },
  };
  check("(d) a model run: its catalog name", modelNameOf({ model: "alibaba/wan-3.0-prime/reference-to-video", params: { run } }), "Wan 3.0 Prime Reference-to-Video");
  check("(d) an LLM id in words", [llmNameOf("google/gemini-3.8-flash"), llmNameOf("anthropic/claude-sonnet-5.5"), llmNameOf("openai/gpt-6.1-sol")], [
    "Gemini 3.8 Flash",
    "Claude Sonnet 5.5",
    "GPT 6.1 Sol",
  ]);
}

// ── (e) RailRun ─────────────────────────────────────────────────────────────────────────────────────────────────
const step = (key: string, kind: string, title: string, status: StepView["status"], startedAt: string | null, finishedAt: string | null, extra: Partial<StepView> = {}): StepView => ({
  key,
  kind,
  title,
  status,
  attempt: 1,
  mapIndex: null,
  generationId: null,
  generationIds: null,
  usd: 0,
  error: null,
  startedAt,
  finishedAt,
  outputs: null,
  ...extra,
});
const view = (id: string, steps: StepView[], extra: Partial<RunView> = {}): RunView => ({
  id,
  status: "done",
  workflow: { id: null, slug: "builtin:video", name: "Video · Wan 3.0", version: 1 },
  presetId: null,
  parentRunId: null,
  itemIndex: null,
  counts: { steps: steps.length, done: steps.length, running: 0, failed: 0, skipped: 0, pending: 0 },
  cost: { estimatedUsd: 0.8668, llmUsd: 0, paidUsd: 0.80524 },
  inputs: {},
  outputs: null,
  error: null,
  stopAfter: null,
  steps,
  note: null,
  createdAt: "2026-10-06T20:16:32.057Z",
  startedAt: "2026-10-06T20:16:32.057Z",
  finishedAt: "2026-10-06T20:43:05.300Z",
  ...extra,
});
// the paid gate's run as stored (2026-10-07: the first build — the LLM step titled by the former switch word, "Wan 3.0",
// kind core.wan; the word is built here so no source holds it)
const FORMER_SWITCH = ["Prompt", "enhance"].join(" ");
const gateView = view(GATE_RUN, [
  step("measure", "measure", "Measure", "done", "2026-10-06T20:16:32.748Z", "2026-10-06T20:16:37.505Z"),
  step("who", "character", "Characters", "done", "2026-10-06T20:16:37.609Z", "2026-10-06T20:16:38.000Z"),
  step("analysis", "llm", FORMER_SWITCH, "done", "2026-10-06T20:28:51.859Z", "2026-10-06T20:29:06.777Z", { outputs: { usd: 0.00964, model: "google/gemini-3.8-flash" } }),
  step("merge", "template", "Merge", "done", "2026-10-06T20:29:07.064Z", "2026-10-06T20:29:07.140Z"),
  step("compose", "template", "Compose the prompt", "done", "2026-10-06T20:29:07.274Z", "2026-10-06T20:29:07.336Z"),
  step("video", "core.wan", "Wan 3.0", "done", "2026-10-06T20:29:07.408Z", "2026-10-06T20:43:05.259Z", { generationId: GATE_ROW, outputs: { usd: 0.7956 } }),
]);
const gateJob = row(GATE_ROW, 1000, { ...stamp(GATE_RUN), via: VIA("workflows-paid-gate"), atlasUsd: 0.7956, analysisUsd: 0.00964 });
const GATE_RAIL = {
  title: "Video · Wan 3.0",
  runId: GATE_RUN,
  short: "ac66",
  href: `/runs/${GATE_RUN}`,
  rows: [
    { key: "analysis", name: "Gemini 3.8 Flash", time: "✓ 0:15", cost: "$0.0096 · app" },
    { key: "video", name: "Wan 3.0", time: "✓ 13:58", cost: "$0.80 · key" },
  ],
  cost: "$0.80 · your key",
};
{
  check("(e) the paid gate's run: its steps in product words (the former switch word → the model alone), no row for the free helpers (FR), the cost line", railRunOf(gateView, gateJob), GATE_RAIL);
  // RB2's raw built-in: the same words from the node-prefixed titles; the model node's row carries the key's money
  const rb2 = view(GATE_RUN, [
    step("measure", "measure", "Measure the clip", "done", "2026-10-07T10:00:00.000Z", "2026-10-07T10:00:00.800Z"),
    step("who", "character", "Characters", "done", "2026-10-07T10:00:01.000Z", "2026-10-07T10:00:01.200Z"),
    step("analysis", "llm", "LLM · Gemini 3.8 Flash", "done", "2026-10-07T10:00:01.200Z", "2026-10-07T10:00:07.200Z", { outputs: { usd: 0.00964, model: "google/gemini-3.8-flash" } }),
    step("merge", "template", "Template · merge the analysis", "done", "2026-10-07T10:00:07.200Z", "2026-10-07T10:00:07.300Z"),
    step("compose", "template", "Template · the Wan prompt", "done", "2026-10-07T10:00:07.300Z", "2026-10-07T10:00:07.400Z"),
    step("settings", "template", "Template · the video settings", "done", "2026-10-07T10:00:07.400Z", "2026-10-07T10:00:07.500Z"),
    step("video", "model", "Model · Wan 3.0", "done", "2026-10-07T10:00:07.500Z", "2026-10-07T10:02:33.500Z", { generationId: GATE_ROW }),
  ]);
  const r = railRunOf(rb2, { ...gateJob, params: { ...gateJob.params, atlasUsd: 0.86 } });
  check("(e) RB2's built-in: the model alone for its \"LLM · …\" title, the row's money on the key — its 5 helpers have no row (FR)", r.rows, [
    { key: "analysis", name: "Gemini 3.8 Flash", time: "✓ 0:06", cost: "$0.0096 · app" },
    { key: "video", name: "Wan 3.0", time: "✓ 2:26", cost: "$0.86 · key" },
  ]);
  check("(e) the cost line", r.cost, "$0.86 · your key");
  // a RAW system run (version 3, S4b): two LLM steps by their own titles + the model that served each; the six scripts
  // and the helpers have no row (FR); a body-size call that failed and was skipped (onError skip) reads skipped · —
  const raw = view(GATE_RUN, [
    step("measure", "measure", "Measure the clip", "done", "2026-10-07T10:00:00.000Z", "2026-10-07T10:00:00.800Z"),
    step("who", "character", "Characters", "done", "2026-10-07T10:00:01.000Z", "2026-10-07T10:00:01.200Z"),
    step("whoMessage", "script", "Build the who-message", "done", "2026-10-07T10:00:01.200Z", "2026-10-07T10:00:01.300Z"),
    step("analysis", "llm", "Who is who", "done", "2026-10-07T10:00:01.300Z", "2026-10-07T10:00:07.300Z", { outputs: { usd: 0.00964, model: "google/gemini-3.8-flash" } }),
    step("checkWho", "script", "Check the answer", "done", "2026-10-07T10:00:07.300Z", "2026-10-07T10:00:07.400Z"),
    step("bodyMessage", "script", "Build the body message", "done", "2026-10-07T10:00:07.400Z", "2026-10-07T10:00:07.500Z"),
    step("bodies", "llm", "Body sizes", "skipped", null, null),
    step("merge", "script", "Merge the analysis", "done", "2026-10-07T10:00:07.500Z", "2026-10-07T10:00:07.600Z"),
    step("prompt", "script", "Assemble the Wan prompt", "done", "2026-10-07T10:00:07.600Z", "2026-10-07T10:00:07.700Z"),
    step("settings", "script", "Video settings", "done", "2026-10-07T10:00:07.700Z", "2026-10-07T10:00:07.800Z"),
    step("video", "model", "Wan 3.0", "done", "2026-10-07T10:00:07.800Z", "2026-10-07T10:02:33.800Z", { generationId: GATE_ROW }),
  ]);
  check("(e) a RAW system run: \"<title> · <model>\" per LLM step; the scripts and the helpers: no row, no \"free\" (FR)", railRunOf(raw, { ...gateJob, params: { ...gateJob.params, atlasUsd: 0.86 } }).rows.map((x) => [x.name, x.time, x.cost]), [
    ["Who is who · Gemini 3.8 Flash", "✓ 0:06", "$0.0096 · app"],
    ["Body sizes", "skipped", "—"],
    ["Wan 3.0", "✓ 2:26", "$0.86 · key"],
  ]);
  // FR: a FAILED free step keeps its own row (a failure is never hidden) — its title and ✕, no cost; the others none
  const failedScript = view(GATE_RUN, raw.steps.map((s) => (s.key === "settings" ? { ...s, status: "failed" as const, error: "settings: resolution must be 480p or 720p" } : s)));
  check("(e) FR: a failed script keeps its row (title · ✕ · no cost); the free steps that ran fine have none", railRunOf(failedScript, { ...gateJob, params: { ...gateJob.params, atlasUsd: 0.86 } }).rows.map((x) => [x.key, x.name, x.time, x.cost]), [
    ["analysis", "Who is who · Gemini 3.8 Flash", "✓ 0:06", "$0.0096 · app"],
    ["bodies", "Body sizes", "skipped", "—"],
    ["settings", "Video settings", "✕ 0:00", ""],
    ["video", "Wan 3.0", "✓ 2:26", "$0.86 · key"],
  ]);
  // FR: a tiny app cost prints its real figure (Daniel saw "$0.000 · app") — never rounded to nothing
  const tiny = view(GATE_RUN, [
    step("check", "llm", "Check the answer", "done", "2026-10-07T10:00:00.000Z", "2026-10-07T10:00:01.000Z", { outputs: { usd: 0.0002, model: "google/gemini-3.8-flash" } }),
    step("again", "llm", "Again", "done", "2026-10-07T10:00:01.000Z", "2026-10-07T10:00:02.000Z", { outputs: { usd: 0.000031, model: "google/gemini-3.8-flash" } }),
    step("video", "model", "Wan 3.0", "done", "2026-10-07T10:00:02.000Z", "2026-10-07T10:02:28.000Z", { generationId: GATE_ROW }),
  ]);
  check("(e) FR: a tiny LLM cost reads its real figure (\"$0.0002 · app\", \"$0.00003 · app\"), never \"$0.000\" / \"free\"", railRunOf(tiny, gateJob).rows.map((x) => x.cost), ["$0.0002 · app", "$0.00003 · app", "$0.80 · key"]);
  check("(e) FR: fmtUsdTiny — 4 decimals below a cent, more when the first digit needs them; a cent and up as fmtUsd", [0.0002, 0.000031, 0.00964, 0.0021, 0.084, 0.86, 0].map(fmtUsdTiny), ["$0.0002", "$0.00003", "$0.0096", "$0.0021", "$0.084", "$0.860", "$0"]);
  // a batch child: item 8 of 12, the link to the batch
  const child = view(CHILD(7), rb2.steps, { parentRunId: BATCH, itemIndex: 7 });
  const parentView = view(BATCH, [], { children: Array.from({ length: 12 }, (_, i) => ({ id: CHILD(i), itemIndex: i, status: "done", error: null, cost: rb2.cost, counts: rb2.counts })) });
  const b = railRunOf(child, gateJob, parentView);
  check("(e) a batch child: \"item 8 of 12\", the batch's link", [b.title, b.short, b.href], ["Video · Wan 3.0 · item 8 of 12", "c1e4", `/runs/${BATCH}`]);
  check("(e) a batch child before the batch's view: \"item 8\"", railRunOf(child, gateJob).title, "Video · Wan 3.0 · item 8");
  // a map step's child (a carousel's slide 3 of 8 — the raw built-in's model node)
  const SLIDE = "5a1de000-0000-4000-8000-000000000003";
  const slides = Array.from({ length: 8 }, (_, i) =>
    step("edit", "model", "Model · Nano Banana 2", "done", "2026-10-07T10:00:10.000Z", "2026-10-07T10:00:40.000Z", { mapIndex: i, generationId: i === 2 ? SLIDE : `g-${i}` }),
  );
  const carousel = view(SOLO, [
    step("who", "character", "Character", "done", "2026-10-07T10:00:00.000Z", "2026-10-07T10:00:00.500Z"),
    step("read", "llm", "LLM · Gemini 3.8 Flash", "done", "2026-10-07T10:00:00.500Z", "2026-10-07T10:00:08.500Z", { outputs: { usd: 0.0021 } }),
    step("slides", "template", "Template · the slide prompts", "done", "2026-10-07T10:00:08.500Z", "2026-10-07T10:00:08.600Z"),
    step("edit", "model", "Model · Nano Banana 2", "done", "2026-10-07T10:00:08.600Z", "2026-10-07T10:00:41.000Z"),
    ...slides,
  ], { workflow: { id: null, slug: "builtin:carousel", name: "Carousel · Nano Banana", version: 1 } });
  const slideJob = row(SLIDE, 50, { ...stamp(SOLO, "edit"), atlasUsd: 0.028 }, { mode: "model" });
  const c = railRunOf(carousel, slideJob);
  check("(e) a map step's child: \"item 3 of 8\", its own row and time", [c.title, c.rows.map((x) => [x.name, x.time, x.cost])], [
    "Carousel · Nano Banana · item 3 of 8",
    [
      ["Gemini 3.8 Flash", "✓ 0:08", "$0.0021 · app"],
      ["Nano Banana 2", "✓ 0:30", "$0.03 · key"],
    ],
  ]);
  // a failed row: nothing charged; a skipped analysis: "—" (never "free")
  const failedView = view(GATE_RUN, [
    step("analysis", "llm", "LLM · Gemini 3.8 Flash", "skipped", null, null),
    step("video", "model", "Model · Wan 3.0", "failed", "2026-10-07T10:00:00.000Z", "2026-10-07T10:00:40.000Z", { generationId: GATE_ROW }),
  ]);
  const f = railRunOf(failedView, { ...gateJob, status: "error" });
  check("(e) a failed row: ✕ and $0, \"$0 · nothing charged\"; a skipped analysis: skipped · —", [f.rows.map((x) => [x.name, x.time, x.cost]), f.cost], [
    [
      ["Gemini 3.8 Flash", "skipped", "—"],
      ["Wan 3.0", "✕ 0:40", "$0"],
    ],
    "$0 · nothing charged",
  ]);
  check("(e) a step still to come and one running", railRunOf(view(SOLO, [step("video", "model", "Model · Wan 3.0", "running", "2026-10-07T10:00:00.000Z", null, { generationId: GATE_ROW }), step("up", "model", "Model · BytePlus Video Upscaler", "pending", null, null)]), gateJob).rows.map((x) => [x.name, x.time, x.cost]), [
    ["Wan 3.0", "running", "$0.80 · key"],
    ["BytePlus Video Upscaler", "—", "—"],
  ]);
  check("(e) a user's LLM step: its title + the model it ran on; an old \"LLM · …\" title: the model alone; a GPU step: its worker", [
    stepNameOf(step("cap", "llm", "Caption", "done", null, null, { outputs: { model: "anthropic/claude-sonnet-5.5" } })),
    stepNameOf(step("cap", "llm", "LLM · Claude Sonnet 5.5", "done", null, null)),
    stepNameOf(step("cap", "llm", "Caption", "pending", null, null)),
    stepNameOf(step("swap", "gpu", "GPU · Qwen 2.1", "done", null, null)),
  ], ["Caption · Claude Sonnet 5.5", "Claude Sonnet 5.5", "Caption", "Qwen 2.1"]);

  const block = renderToStaticMarkup(h(RailRunBlock, { runId: GATE_RUN, model: railRunOf(gateView, gateJob) }));
  check("(e) RailRun's markup: the head, two rows (the steps that cost — FR), the cost line, the link; no \"free\", no helper row", [
    text(block.match(/<div class="hd">.*?<\/div>/)?.[0] ?? ""),
    count(block, 'class="rw"'),
    text(block.match(/<div class="tot">.*?<\/div>/)?.[0] ?? ""),
    count(block, `href="/runs/${GATE_RUN}"`),
    /\bfree\b/i.test(text(block)),
    block.includes("Measure") || block.includes("template"),
  ], ["RunVideo · Wan 3.0ac66 ↗", 2, "cost$0.80 · your key", 1, false, false]);
  const loading = renderToStaticMarkup(h(RailRunBlock, { runId: GATE_RUN, model: null }));
  check("(e) before the view lands: the head and its link only", [text(loading), count(loading, 'class="rw"')], ["Run…ac66 ↗", 0]);
}

// ── (f) "Run with…" ─────────────────────────────────────────────────────────────────────────────────────────────
const card = (ref: string, name: string, inputs: LibraryCard["inputs"], steps = 1): LibraryCard => ({
  ref,
  id: ref.startsWith("builtin:") ? null : ref,
  slug: ref.startsWith("builtin:") ? ref : "mine",
  name,
  version: 1,
  readOnly: ref.startsWith("builtin:"),
  description: null,
  inputs,
  steps: Array.from({ length: steps }, (_, i) => ({ key: `s${i}`, kind: "model" })),
  outputs: [],
});
const BUILTINS: LibraryCard[] = [
  card("builtin:carousel", "Carousel · Nano Banana", [
    { key: "photo", type: "image", widget: "photo", label: "Photo", required: true },
    { key: "characterId", type: "character", widget: "character", label: "Character", required: true },
  ], 4),
  card("builtin:image", "Image · Qwen 2.1", [
    { key: "photo", type: "image", widget: "photo", label: "Photo", required: true },
    { key: "characterId", type: "character", widget: "character", label: "Character", required: true },
  ], 3),
  card("builtin:upscale", "Upscale · BytePlus", [
    { key: "source", type: "video", widget: "clip", label: "Clip", required: true },
    { key: "characterId", type: "character", widget: "character", label: "Character", required: false },
    { key: "resolution", type: "select", widget: "cells", label: "Resolution", required: false, options: ["720p", "1080p"], default: "720p" },
  ], 2),
  card("builtin:video", "Video · Wan 3.0", [
    { key: "clip", type: "video", widget: "clip", label: "Clip", required: true },
    { key: "characters", type: "list", item: "character", widget: "character", label: "People", required: true },
    { key: "resolution", type: "select", widget: "cells", label: "Resolution", required: false, options: ["480p", "720p", "1080p"], default: "480p" },
  ], 7),
];
{
  check("(f) a video: Upscale first (the video alone runs it), then Video — the handoff's words", runWithOf(BUILTINS, "video").map((r) => [r.ref, r.name, r.meta, r.inputKey, r.list, r.characterKey]), [
    ["builtin:upscale", "Upscale", "BytePlus · 720p or 1080p", "source", false, "characterId"],
    ["builtin:video", "Video", "Wan 3.0 · as the clip", "clip", false, null],
  ]);
  check("(f) a picture: Carousel and Image, as the photo, each with its character input", runWithOf(BUILTINS, "image").map((r) => [r.name, r.meta, r.characterKey]), [
    ["Carousel", "Nano Banana · as the photo", "characterId"],
    ["Image", "Qwen 2.1 · as the photo", "characterId"],
  ]);
  const bare = BUILTINS.map((c) => ({ ...c, inputs: c.inputs.map(({ key, type, label, required, widget }) => ({ key, type, label, required, widget })) }));
  check("(f) today's card (no options / default): the role instead of the choice", runWithOf(bare, "video").map((r) => r.meta), ["BytePlus · as the clip", "Wan 3.0 · as the clip"]);
  const listFirst = card("wf-1", "Reels → 1080p", [{ key: "clips", type: "list", item: "video", label: "Clips", required: true }], 4);
  check("(f) a saved workflow whose first input is a list of videos: as its one item", runWithOf([listFirst], "video").map((r) => [r.name, r.meta, r.list]), [["Reels → 1080p", "as the clips", true]]);
}

// ── (g) the "Run…" menu ─────────────────────────────────────────────────────────────────────────────────────────
{
  const VIDEO14 = card("builtin:video", "Video · Wan 3.0", Array.from({ length: 14 }, (_, i) => ({ key: `k${i}`, type: "text" as const, required: false })), 7);
  const mine = card("0f0f0f0f-0000-4000-8000-000000000009", "Trending → Wan → 1080p", [{ key: "clip", type: "video", required: true }], 4);
  const preset: PresetCard = {
    id: "p1",
    name: "Elena gym reels",
    workflow: "builtin:video",
    workflowId: null,
    workflowSlug: "builtin:video",
    values: Object.fromEntries([
      ...Array.from({ length: 10 }, (_, i): [string, unknown] => [`k${i}`, i === 0 ? ["x"] : "v"]),
      ["k10", ""],
      ["k11", null],
      ["k12", []],
      ["k13", {}],
    ] as [string, unknown][]),
    characterId: null,
    createdAt: "2026-10-07T00:00:00.000Z",
    updatedAt: "2026-10-07T00:00:00.000Z",
  };
  const lib: Pick<LibraryAnswer, "builtins" | "workflows" | "presets"> = { builtins: [BUILTINS[3], BUILTINS[1], BUILTINS[2], BUILTINS[0]].map((c) => (c.ref === "builtin:video" ? VIDEO14 : c)), workflows: [mine], presets: [preset] };
  const groups = runMenuOf(lib);
  check("(g) the groups and their rows (name · meta)", groups.map((g) => [g.head, g.rows.map((r) => [r.name, r.meta])]), [
    ["System", [["Video", "Wan 3.0"], ["Image", "Qwen 2.1"], ["Upscale", "BytePlus"], ["Carousel", "Nano Banana"]]],
    ["Mine", [["Trending → Wan → 1080p", "4 steps"]]],
    ["Presets", [["Elena gym reels", "10 of 14 saved"]]],
  ]);
  check("(g) what a row opens: the workflow (+ the preset), from the Feed", [groups[0].rows[0].request, groups[1].rows[0].request, groups[2].rows[0].request], [
    { workflow: "builtin:video", source: "feed" },
    { workflow: mine.ref, source: "feed" },
    { workflow: "builtin:video", presetId: "p1", source: "feed" },
  ]);
  check("(g) no saved workflow, no preset: the System group alone", runMenuOf({ builtins: BUILTINS, workflows: [], presets: [] }).map((g) => g.head), ["System"]);
  check("(g) a hidden system workflow is left out of Run…", runMenuOf({ builtins: BUILTINS.map((c) => (c.ref === "builtin:image" ? { ...c, hidden: true } : c)), workflows: [], presets: [] })[0].rows.map((r) => r.name).includes("Image"), false);
}

// ── (h) the markup ──────────────────────────────────────────────────────────────────────────────────────────────
const storeOf = (jobs: Job[], extra: Record<string, unknown> = {}) =>
  ({
    jobs,
    mode: "video",
    videoFilter: { kind: "all" },
    video: { characters: [] },
    setLightboxId: () => {},
    setVideoFilter: () => {},
    dismissCard: () => {},
    retrySwap: () => {},
    clearFailed: async () => 0,
    carousel: { retrySlide: () => {} },
    ...extra,
  }) as unknown as StudioStore;
{
  const jobs = [c2, plain, c0, solo, c1];
  const feed = renderToStaticMarkup(h(StudioCtx.Provider, { value: storeOf(jobs) }, h(VideoGallery, { feed: { parents } })));
  check("(h) Feed: the whole body (no bar reserve)", [count(feed, 'class="st-body"'), count(feed, "st-body bar")], [1, 0]);
  check("(h) Feed: the batch is ONE joined group of 3 cards", [count(feed, 'class="st-vgroup fd-rungroup"'), count(feed, /class="st-tile st-vtile done st-gpic/)], [1, 3]);
  check("(h) Feed: the group's outside corners on its first and last card", [count(feed, "st-gpic l"), count(feed, /st-gpic( l)? r"/)], [1, 1]);
  // Daniel, 2026-10-07: the badge is the plug glyph alone — its words (open run · the agent · "c1e4 · 3") in the tooltip
  check("(h) Feed: two badges — the plug alone on the batch's first card (the agent's words in the tooltip) and on the solo run's", [
    count(feed, "fd-runbadge"),
    count(feed, `href="/runs/${BATCH}"`),
    count(feed, `href="/runs/${SOLO}"`),
    count(feed, 'title="open run · mac · c1e4 · 3"'),
    count(feed, 'title="open run · ab12 · 1"'),
    count(feed, ">c1e4 · 3<") + count(feed, ">ab12 · 1<") + count(feed, 'class="who"'),
    (feed.match(/fd-runbadge[^>]*>\s*<svg/g) ?? []).length,
  ], [2, 1, 1, 1, 1, 0, 2]);
  const firstCard = feed.match(/<div class="st-tile st-vtile done st-gpic l"[^>]*data-id="([^"]+)"/)?.[1];
  check("(h) Feed: the badge rides the first item (item 1)", [firstCard, feed.indexOf('data-run="c1e4 · 3"') > feed.indexOf('data-id="r-c0"'), feed.indexOf('data-run="c1e4 · 3"') < feed.indexOf('data-id="r-c1"')], ["r-c0", true, true]);
  check("(h) Feed: the bar row has no badge; zero <video>", [count(feed, 'data-id="r-plain"'), count(feed, "<video")], [1, 0]);
  const studio = renderToStaticMarkup(h(StudioCtx.Provider, { value: storeOf(jobs) }, h(VideoGallery)));
  check("(h) Studio: as built — the bar reserve, five tiles, no group, no badge", [
    count(studio, "st-body bar"),
    count(studio, /class="st-tile st-vtile done"/),
    count(studio, "st-vgroup"),
    count(studio, "fd-runbadge"),
  ], [1, 5, 0, 0]);
  const empty = renderToStaticMarkup(h(StudioCtx.Provider, { value: storeOf([]) }, h(VideoGallery, { feed: {} })));
  check("(h) Feed: the empty state", text(empty), "Nothing yet — runs from the agent and yours land here");
  const filtered = renderToStaticMarkup(h(StudioCtx.Provider, { value: storeOf([], { videoFilter: { kind: "character", name: "Aria" } }) }, h(VideoGallery, { feed: {} })));
  check("(h) Feed: a filter with nothing", text(filtered), "Nothing hereSwitch the filter to All to see the rest.");

  const failedRow = row("r-fail", 50, {}, { status: "error", error: "the clip has no person in the first second" });
  const running = row("r-run", 40, {}, { status: "generating", images: [] });
  const hjobs = [...jobs, failedRow, running];
  check("(h) the counts: rows (a carousel would be one), running, what Clear failed clears", feedCounts(hjobs), { items: 7, running: 1, failed: 1 });
  const head = renderToStaticMarkup(h(StudioCtx.Provider, { value: storeOf(hjobs) }, h(FeedHeader)));
  check("(h) the header: title, sub, Clear failed, Run…, the dropdown — no sending pill", [
    text(head.match(/<span class="st-title">.*?<\/span>/)?.[0] ?? ""),
    text(head.slice(head.indexOf('<span class="st-sub"'), head.indexOf('<span class="st-spacer"'))).replace(/\s+/g, " ").trim(),
    text(head.match(/<button[^>]*data-testid="feed-clear-failed"[^>]*>.*?<\/button>/)?.[0] ?? ""),
    text(head.match(/<button[^>]*data-testid="feed-run-menu"[^>]*>.*?<\/button>/)?.[0] ?? ""),
    text(head.match(/<button[^>]*data-testid="feed-char-filter"[^>]*>.*?<\/button>/)?.[0] ?? ""),
    count(head, "st-sendpill"),
    count(head, "st-spend"),
  ], ["Feed", "7 items · 1 running", "Clear failed (1)", "Run…", "All characters ▾", 0, 1]);
  check("(h) the header's order: Clear failed · Run… · the dropdown · the spend chip", [
    head.indexOf("feed-clear-failed") < head.indexOf("feed-run-menu"),
    head.indexOf("feed-run-menu") < head.indexOf("feed-char-filter"),
    head.indexOf("feed-char-filter") < head.indexOf("st-spend"),
  ], [true, true, true]);

  const wanFeed = renderToStaticMarkup(h(WanRail, { job: gateJob, characters: [], feed: true }));
  const cells = (html: string) => [...html.matchAll(/<tr><td>([^<]*)<\/td><td>([^<]*)<\/td><\/tr>/g)].map((m) => m[1]);
  check("(h) the Wan rail in the Feed: the model's name, no cost row, the run's block", [
    count(wanFeed, "<td>model</td><td>Wan 3.0</td>"),
    cells(wanFeed).includes("cost"),
    count(wanFeed, 'class="fd-railrun"'),
    count(wanFeed, `data-run="${GATE_RUN}"`),
    count(wanFeed, "wan3"),
  ], [1, false, 1, 1, 0]);
  const wanStudio = renderToStaticMarkup(h(WanRail, { job: gateJob, characters: [] }));
  check("(h) the Wan rail in the Studio: \"Wan 3.0\" too, its cost row, no run block", [
    count(wanStudio, "<td>model</td><td>Wan 3.0</td>"),
    cells(wanStudio).includes("cost"),
    count(wanStudio, "fd-railrun"),
  ], [1, true, 0]);
}

console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
