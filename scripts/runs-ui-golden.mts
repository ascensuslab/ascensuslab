// Runs UI golden — the run view's pure parts (slice U3, 2026-10-07; the designer's handoff
// design/handoff-workflows-2026-10-07/CHANGES.md "Run view `/runs/<id>`", `Run View.dc.html` 2c / 2d; RAW, slice S4a
// 2026-10-07 — docs/WORKFLOWS_RAW.md "Words" + "What a run shows"): offline, no network, no browser. The step cells built
// from the rows (src/components/runs/runModel.ts): an LLM step's own title + its model ("Who is who · Gemini 3.8 Flash"),
// the instant free steps — the helpers and the scripts — NOT shown (FR, 2026-10-07 — Daniel: "if it's free just don't
// display": no "+8 ✓", no free card, no "+ 8 free"), the ✓ / ✕ / running words and the live clock, a FAILED free step
// on its own (cell and card, with its error), a map step's count, "skipped" vs "cancelled", a model name looked up
// when the title does not carry it; the chip line ("Who is who · Gemini 3.8 Flash → Wan 3.0"); the counts line; the
// cost block in each state (running · done · one run · nothing ran) with the app line named by its LLM model; "about N
// min left"; the header's who-line and state line; the row's status and cost words; the shared settings line (the
// gating switch by its own label); what an item has of its own; the step cards of the detail; each call of an item as
// sent and as answered (`itemCalls`); the prompt that shipped; the Run sheet's values; the summaries' words (the Runs
// list / History › Runs); the cells rendered to markup (a cell as a button).
// Fixtures: the REAL system workflows (src/lib/workflows/builtins/<slug>.ts, version 3 — RAW) and an old run's snapshot
// (the first build's titles "LLM · Gemini 3.8 Flash" / "Wan 3.0", kind core.wan).
//   npm run runs:ui-golden        (exit 0 = N/N OK)
process.env.TZ = "UTC"; // "started 21:13" is the viewer's local time: pinned for the golden
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { StepStatus, WorkflowDefinition } from "@/lib/workflows/types";
import {
  appLineName,
  buildModel,
  cellText,
  cellsOf,
  chipLine,
  chipModelIds,
  costRows,
  countWords,
  countsLine,
  countsOf,
  etaSec,
  fmtClock,
  itemCalls,
  itemCostWord,
  itemId,
  itemReason,
  itemStatus,
  leftWords,
  lengthOf,
  modelIdsToName,
  nothingRan,
  nounOf,
  outputOf,
  ownOf,
  perItemKey,
  presetValuesOf,
  promptOf,
  rolesOf,
  runReason,
  settingsLine,
  sheetValuesFor,
  stateLine,
  stepCards,
  stepLabel,
  summaryCost,
  summaryCounts,
  summaryState,
  usd,
  whoLine,
  type KidRowLite,
  type RunRowLite,
  type RunSummary,
  type StepRowLite,
} from "@/components/runs/runModel";
import {
  RV_COPY,
  RV_PHONE_COPY,
  defaultStep,
  phoneParts,
  factsOf,
  fileNamesOf,
  groupSteps,
  itemFiles,
  itemOf,
  itemSecs,
  itemWord,
  pagesOf,
  price,
  runOutputs,
  stepColumns,
  stepRows,
  stepSecs,
} from "@/components/history/run/runViewModel";
import { BlockView } from "@/components/history/run/Blocks";
import { bytesWords, callView, jsonBox, scriptIo, userParts } from "@/components/runs/callView";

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

// ── fixtures ────────────────────────────────────────────────────────────────────────────────────────────────────
const VIDEO = (await import("@/lib/workflows/builtins/video")).definition as WorkflowDefinition;
const IMAGE = (await import("@/lib/workflows/builtins/image")).definition as WorkflowDefinition;
const CAR = (await import("@/lib/workflows/builtins/carousel")).definition as WorkflowDefinition;
const S = "https://storage.realstagram.ai";
const T0 = Date.parse("2026-10-07T21:13:00Z");
const at = (s: number) => new Date(T0 + s * 1000).toISOString();
const NOW = T0 + 600_000;
const RUN = "7af6c1e4-0000-4000-8000-000000000001";
const CLIP = (i: number) => `${S}/uploads/u1/clip-${i}.mp4`;
const OUT = (i: number) => `${S}/characters/u1/c1/videos/g${i}/output_0.mp4`;
const PROMPT = "Task: Reference @Video1. Replace only one person in @Video1 …";
const GEMINI = "google/gemini-3.8-flash";
/** the model names the view looks up through the routes */
const NAMES = { [GEMINI]: "Gemini 3.8 Flash" };

type StepBits = Partial<StepRowLite> & { key: string; status: StepStatus };
const KIND: Record<string, string> = Object.fromEntries([...VIDEO.steps, ...IMAGE.steps, ...CAR.steps].map((s) => [s.key, s.kind]));
function step(runId: string, b: StepBits): StepRowLite {
  return {
    run_id: runId,
    kind: KIND[b.key] ?? "script",
    map_index: null,
    attempt: 1,
    outputs: null,
    generation_id: null,
    generation_ids: null,
    usd: 0,
    error: null,
    started_at: null,
    finished_at: null,
    ...b,
  };
}
/** an llm step's outputs as the node stores them: the answer, its cost on the paid row (usdOnRow), the call itself */
const llmOut = (json: Record<string, unknown>, usd: number, name: string) => ({
  text: JSON.stringify(json),
  json,
  usd,
  model: GEMINI,
  tokens: { in: 1210, out: 14 },
  request: {
    model: GEMINI,
    messages: [
      { role: "system", content: `${name}: you read clips.` },
      { role: "user", content: [{ type: "text", text: "Person 1 is Elena." }, { type: "video_url", file: `${S}/uploads/u1/clip-0.mp4`, bytes: 1_048_576, mime: "video/mp4", seconds: 12.9 }, { type: "image_url", file: `${S}/characters/u1/c1/face.png`, bytes: 52_000, mime: "image/jpeg", width: 768, height: 1024 }] },
    ],
    temperature: 0.2,
    usage: { include: true },
    response_format: { type: "json_schema", json_schema: { name: name, strict: true, schema: { type: "object" } } },
    reasoning: { enabled: true },
  },
  response: { content: JSON.stringify(json), finish_reason: "stop", model: GEMINI, usage: { prompt_tokens: 1210, completion_tokens: 14, cost: usd } },
});
/** the Video workflow's eleven steps for one item; `shape`: how far it got */
function videoSteps(runId: string, i: number, shape: "done" | "running" | "failed-who" | "failed-wan" | "queued" | "nothing"): StepRowLite[] {
  const base = i * 1000;
  const free = (key: string, s: number, e: number, outputs: Record<string, unknown> | null = null): StepRowLite =>
    step(runId, { key, status: "done", started_at: at(base + s), finished_at: at(base + e), outputs });
  const measure = free("measure", 0, 1, { seconds: 12.92, width: 576, height: 1024, fps: 29.96 });
  const who = free("who", 1, 2, { job: { characters: [{ name: "Elena", face: { url: `${S}/f.png` }, body: { url: `${S}/b.png` }, expressions: { url: `${S}/e.png` }, ...(i === 3 ? { outfit: { url: `${S}/w/dress-02.jpg`, name: "dress-02.jpg" } } : {}) }] } });
  const whoMessage = free("whoMessage", 2, 2, { parts: [{ text: "Person 1 is Elena." }, { file: CLIP(i) }] });
  const analysisDone = step(runId, { key: "analysis", status: "done", started_at: at(base + 2), finished_at: at(base + 8), usd: 0, outputs: llmOut({ people: [], notes: [] }, 0.00964, "wan_replace_analysis") });
  const checkWho = free("checkWho", 8, 8, { analysis: {}, checks: [], dropped: [] });
  const merge = free("merge", 10, 10, { job: {}, problems: [], analysisUsd: 0.00964 });
  const prompt = free("prompt", 10, 10, { prompt: PROMPT, promptWire: PROMPT, refers: ["@Video1", "@Image1", "@Image2", "@Image3"] });
  const settings = free("settings", 10, 10, { settings: { resolution: "480p" } });
  const pending = (key: string, status: StepStatus = "pending") => step(runId, { key, status });
  const ran = [measure, who, whoMessage, analysisDone, checkWho, merge, prompt, settings];
  switch (shape) {
    case "done":
      return [...ran, step(runId, { key: "video", status: "done", started_at: at(base + 10), finished_at: at(base + 156), generation_id: `g${i}`, outputs: { usd: 0.7956, video: OUT(i), poster: `${OUT(i)}.poster.jpg`, url: OUT(i), urls: [OUT(i)] } })];
    case "running":
      return [...ran, step(runId, { key: "video", status: "running", started_at: at(base + 10), generation_id: `g${i}` })];
    case "failed-who":
      return [measure, who, whoMessage, step(runId, { key: "analysis", status: "failed", started_at: at(base + 2), finished_at: at(base + 7), error: "the clip has no person in the first second" }), ...["checkWho", "merge", "prompt", "settings", "video"].map((k) => pending(k, "cancelled"))];
    case "failed-wan":
      return [...ran, step(runId, { key: "video", status: "failed", started_at: at(base + 10), finished_at: at(base + 12), error: "the key was refused — add a key with balance in Account · API key" })];
    case "nothing":
      return [step(runId, { key: "measure", status: "failed", started_at: at(base), finished_at: at(base + 5), error: "The clip must be one of your own files on our storage." }), ...VIDEO.steps.slice(1).map((s) => pending(s.key, "cancelled"))];
    default:
      return [];
  }
}
const SHARED = { characters: [{ characterId: "c1" }], notes: "keep every outfit fully opaque", analyze: true, resolution: "480p", duration: "auto", ratio: "9:16", audio: false };
function runRow(over: Partial<RunRowLite> = {}): RunRowLite {
  return {
    id: RUN,
    status: "running",
    workflow_id: null,
    workflow_slug: "builtin:video",
    definition: VIDEO,
    inputs: SHARED,
    items: null,
    concurrency: 2,
    outputs: null,
    error: null,
    cost: { estimatedUsd: 0.8668, llmUsd: 0, paidUsd: 0 },
    params: {},
    created_at: at(0),
    started_at: at(0),
    finished_at: null,
    ...over,
  };
}
const kid = (i: number, status: KidRowLite["status"], over: Partial<KidRowLite> = {}): KidRowLite => ({
  id: `kid-${i}`,
  item_index: i,
  inputs: { ...SHARED, clip: CLIP(i) },
  status,
  error: null,
  cost: { estimatedUsd: 0.8668, llmUsd: 0, paidUsd: 0 },
  outputs: status === "done" ? { video: OUT(i), prompt: PROMPT } : null,
  started_at: at(i * 1000),
  finished_at: status === "done" ? at(i * 1000 + 156) : status === "failed" ? at(i * 1000 + 12) : null,
  ...over,
});

// ── A · step labels: the step's own title + its model, never an id ───────────────────────────────────────────────
{
  check("A1 an LLM step: its own title + its model (looked up)", stepLabel(VIDEO, { key: "analysis", kind: "llm" }, NAMES), { name: "Who is who", model: "Gemini 3.8 Flash" });
  check("A2 … before the name has landed: the title alone (never the id)", stepLabel(VIDEO, { key: "analysis", kind: "llm" }), { name: "Who is who", model: null });
  check("A3 a model step's title IS its model's short name", stepLabel(VIDEO, { key: "video", kind: "model" }, { "alibaba/wan-3.0-prime/reference-to-video": "Wan-3.0-Prime Reference-to-video" }), { name: "Wan 3.0 Prime", model: null });
  check("A4 Write the prompt · Gemini 3.8 Flash", stepLabel(IMAGE, { key: "write", kind: "llm" }, NAMES), { name: "Write the prompt", model: "Gemini 3.8 Flash" });
  check("A5 GPU · Qwen 2.1", stepLabel(IMAGE, { key: "swap", kind: "gpu" }), { name: "Qwen 2.1", model: null });
  const untitled = { ...VIDEO, steps: [{ key: "ask", kind: "llm", with: { model: GEMINI } }, { key: "gated", kind: "llm", when: "$inputs.analyze", with: { model: GEMINI } }] } as WorkflowDefinition;
  check("A6 an untitled LLM step: its model's name", stepLabel(untitled, { key: "ask", kind: "llm" }, NAMES), { name: "Gemini 3.8 Flash", model: null });
  check("A7 an untitled LLM step gated by a switch: the switch's own label + the model", stepLabel(untitled, { key: "gated", kind: "llm" }, NAMES), { name: "Analyze the clip with Gemini", model: "Gemini 3.8 Flash" });
  // an old run's snapshot (the first build): "LLM · Gemini 3.8 Flash" / "Wan 3.0" (core.wan) — still labelled
  const old = { name: "Video · Wan 3.0", version: 1, inputs: VIDEO.inputs, outputs: [], steps: [{ key: "analysis", kind: "llm", title: "LLM · Gemini 3.8 Flash", when: "$inputs.analyze", with: {} }, { key: "video", kind: "core.wan", title: "Wan 3.0", with: {} }] } as unknown as WorkflowDefinition;
  const outs = { model: GEMINI };
  check("A8 an old snapshot's \"LLM · <model>\" title: the gate's label + the title's model", stepLabel(old, { key: "analysis", kind: "llm", outputs: outs }), { name: "Analyze the clip with Gemini", model: "Gemini 3.8 Flash" });
  check("A9 … its core.wan step", stepLabel(old, { key: "video", kind: "core.wan" }), { name: "Wan 3.0", model: null });
  const old2 = { ...old, steps: [{ ...old.steps[0], title: "Clip analysis" }, old.steps[1]] } as WorkflowDefinition;
  check("A10 an old custom title + the model its outputs report, named through the lookup", stepLabel(old2, { key: "analysis", kind: "llm", outputs: outs }, NAMES), { name: "Clip analysis", model: "Gemini 3.8 Flash" });
  check("A11 a custom step titled by its key, a model by id → the model's name", stepLabel({ ...VIDEO, steps: [{ key: "gen", kind: "model", with: { model: "kwaivgi/kling-v3.0-pro/text-to-video" } }] } as WorkflowDefinition, { key: "gen", kind: "model" }, { "kwaivgi/kling-v3.0-pro/text-to-video": "Kling v3.0 Pro" }), { name: "Kling v3.0 Pro", model: null });
  check("A12 … unknown name: the key, never the id", stepLabel({ ...VIDEO, steps: [{ key: "gen", kind: "model", with: { model: "kwaivgi/kling-v3.0-pro/text-to-video" } }] } as WorkflowDefinition, { key: "gen", kind: "model" }).name, "gen");
  check("A13 the ids to look up: the LLM steps whose title does not carry the model (a model step's title names it)", modelIdsToName(VIDEO, buildModel(runRow(), [], videoSteps(RUN, 0, "done")).items[0].steps), [GEMINI]);
  check("A14 … an old \"LLM · model\" title carries it: nothing to look up", modelIdsToName(old, [{ key: "analysis", kind: "llm", title: "LLM · Gemini 3.8 Flash", status: "done", attempt: 1, mapIndex: null, generationId: null, generationIds: null, usd: 0, error: null, startedAt: null, finishedAt: null, outputs: outs }]), []);
  check("A15 the chip line: the one LLM call, by its title and its model", chipLine(VIDEO, NAMES), { chips: ["Who is who · Gemini 3.8 Flash", "Wan 3.0 Prime"], free: 7 });
  const line = (c: { chips: string[]; free: number }) => c.chips.join(" → ");
  check("A16 … in words (the free steps not shown — FR)", line(chipLine(VIDEO, NAMES)), "Who is who · Gemini 3.8 Flash → Wan 3.0 Prime");
  check("A17 … before the names land: the titles, never an id", chipLine(VIDEO), { chips: ["Who is who", "Wan 3.0 Prime"], free: 7 });
  check("A18 one LLM step keeps its title", [line(chipLine(IMAGE, NAMES)), line(chipLine(CAR, NAMES))], ["Write the prompt · Gemini 3.8 Flash → Qwen 2.1", "Read the photo · Gemini 3.8 Flash → Nano Banana 2 → Grid meta prompt · Gemini 3.8 Flash → Grid → Cut into 4"]); // CB4 REPIN: the carousel's 2×2 grid branch
  const two = { ...VIDEO, steps: [{ key: "a", kind: "llm", title: "Read", with: { model: GEMINI } }, { key: "b", kind: "llm", title: "Check", with: { model: "anthropic/claude-sonnet-5.5" } }, { key: "c", kind: "llm", title: "Again", with: { model: GEMINI } }] } as WorkflowDefinition;
  check("A19 two models: no fold", chipLine(two, { ...NAMES, "anthropic/claude-sonnet-5.5": "Claude Sonnet 5.5" }).chips, ["Read · Gemini 3.8 Flash", "Check · Claude Sonnet 5.5", "Again · Gemini 3.8 Flash"]);
  check("A20 the ids a chip line needs named", [chipModelIds(VIDEO), chipModelIds(old)], [[GEMINI], []]);
}

// ── B · the cells ───────────────────────────────────────────────────────────────────────────────────────────
const cellsFor = (shape: Parameters<typeof videoSteps>[2], status: KidRowLite["status"] = "running") => {
  const m = buildModel(runRow({ status }), [], videoSteps(RUN, 0, shape));
  return cellsOf(m.items[0].steps, m.def, { now: T0 + 171_000, status, names: NAMES }).map(cellText);
};
{
  check("B1 done: one cell per step that takes time or money; the seven free (helpers + scripts) none (FR)", cellsFor("done", "done"), ["Who is who · Gemini 3.8 Flash ✓ 0:06", "Wan 3.0 Prime ✓ 2:26"]);
  check("B2 running: the live clock, no ✓", cellsFor("running"), ["Who is who · Gemini 3.8 Flash ✓ 0:06", "Wan 3.0 Prime 2:41"]);
  const m = buildModel(runRow(), [], videoSteps(RUN, 0, "running"));
  check("B3 running = the ring tone", cellsOf(m.items[0].steps, m.def, { now: T0 + 171_000 }).map((c) => c.tone), ["done", "run"]);
  check("B4 failed at Who is who: ✕ 0:05, the rest skipped (the free steps that ran: no cell)", cellsFor("failed-who", "failed"), ["Who is who · Gemini 3.8 Flash ✕ 0:05", "Wan 3.0 Prime skipped"]);
  const pe = buildModel(runRow({ status: "failed" }), [], videoSteps(RUN, 0, "failed-who"));
  check("B5 failed / skipped tones", cellsOf(pe.items[0].steps, pe.def, { status: "failed" }).map((c) => c.tone), ["fail", "skip"]);
  check("B6 the key refused at Wan 3.0 Prime", cellsFor("failed-wan", "failed"), ["Who is who · Gemini 3.8 Flash ✓ 0:06", "Wan 3.0 Prime ✕ 0:02"]);
  check("B7 a failed FREE step keeps its own cell (a failure is never hidden); nothing else ran", cellsFor("nothing", "failed"), ["Measure the clip ✕ 0:05", "Who is who · Gemini 3.8 Flash skipped", "Wan 3.0 Prime skipped"]);
  check("B8 a cancelled run says cancelled", cellsOf(buildModel(runRow({ status: "cancelled" }), [], videoSteps(RUN, 0, "failed-who")).items[0].steps, VIDEO, { status: "cancelled", names: NAMES }).map(cellText)[1], "Wan 3.0 Prime cancelled");
  check("B9 queued: the steps not materialised yet = pending, no time, outlined", (() => {
    const q = buildModel(runRow({ status: "queued" }), [], []);
    const c = cellsOf(q.items[0].steps, q.def, { names: NAMES });
    return [c.map(cellText), c.map((x) => x.tone)];
  })(), [["Who is who · Gemini 3.8 Flash", "Wan 3.0 Prime"], ["queue", "queue"]]);
  // a map step (the Carousel workflow): ×8 when done, 3/8 while it runs
  const mapRows = (doneKids: number, total: number): StepRowLite[] => [
    step(RUN, { key: "edit", kind: "model", status: doneKids === total ? "done" : "running", started_at: at(10), finished_at: doneKids === total ? at(140) : null }),
    ...Array.from({ length: total }, (_, i) => step(RUN, { key: "edit", kind: "model", map_index: i, status: i < doneKids ? "done" : "running", started_at: at(10), finished_at: i < doneKids ? at(100 + i) : null, outputs: i < doneKids ? { usd: 0.028, image: `${S}/s/${i}.jpg` } : null })),
  ];
  const carM = (d: number) => buildModel(runRow({ definition: CAR, inputs: {} }), [], [step(RUN, { key: "read", kind: "llm", status: "done", started_at: at(2), finished_at: at(9), usd: 0.004 }), ...mapRows(d, 8)]);
  check("B10 a map step done: ×8", cellsOf(carM(8).items[0].steps, CAR, { now: T0 + 60_000, names: NAMES }).map(cellText), ["Read the photo · Gemini 3.8 Flash ✓ 0:07", "Nano Banana 2 ×8 ✓ 2:10", "Grid meta prompt · Gemini 3.8 Flash", "Grid", "Cut into 4"]); // CB4 REPIN: + the grid branch, not run
  check("B11 … while it runs: 3/8 and the clock", cellsOf(carM(3).items[0].steps, CAR, { now: T0 + 70_000, names: NAMES }).map(cellText)[1], "Nano Banana 2 3/8 1:00");
  // PK1 (2026-10-30): one payer — the reading's LLM money is on the user's key too ($0.22 + $0.004)
  check("B12 the map's money: each slide once (PK1: the reading on the key too)", (() => {
    const m2 = carM(8);
    return costRows({ ...m2, status: "done" }, NAMES);
  })(), [{ k: "your key", v: "$0.23" }]);
}

// ── C · a batch: the counts line, the ETA, the cost block, the rows' words ───────────────────────────────────
const batchRow = (status: RunRowLite["status"], items: Record<string, unknown>[]) => runRow({ status, items, inputs: SHARED, cost: { estimatedUsd: 0.8668 * items.length, llmUsd: 0, paidUsd: 0 } });
const ITEMS = [
  { clip: CLIP(0) },
  { clip: CLIP(1), notes: "she looks straight into the camera at the end" },
  { clip: CLIP(2) },
  { clip: CLIP(3), characters: [{ characterId: "c1", outfitId: "w2" }] },
];
{
  const kids = [kid(0, "done"), kid(1, "done", { finished_at: at(1000 + 216) }), kid(2, "failed"), kid(3, "running")];
  const steps = [...videoSteps("kid-0", 0, "done"), ...videoSteps("kid-1", 1, "done"), ...videoSteps("kid-2", 2, "failed-who"), ...videoSteps("kid-3", 3, "running")];
  const m = buildModel(batchRow("running", ITEMS), kids, steps);
  const c = countsOf(m.items);
  check("C1 the counts line", countsLine(c), "2 of 4 done · 1 running · 0 queued · 1 failed");
  check("C2 the failed count is --bad only when there are any", [countWords(c).map((w) => w.tone), countWords(countsOf([{ status: "done" }])).map((w) => w.tone)], [["on", "", "", "bad"], ["on", "", "", ""]]);
  check("C3 the ETA: the mean of the done items (156 s, 216 s) × ⌈1 left ÷ 2⌉", [etaSec(m.items, m.concurrency), leftWords(etaSec(m.items, m.concurrency))], [186, "about 4 min left"]);
  check("C4 nothing done yet: about — left", leftWords(etaSec([{ status: "running", startedAt: at(0), finishedAt: null }], 2)), "about — left");
  check("C5 three left at 2 at once: two rounds", etaSec([...m.items.slice(0, 2), { status: "queued", startedAt: null, finishedAt: null }, { status: "queued", startedAt: null, finishedAt: null }, { status: "running", startedAt: at(0), finishedAt: null }], 2), 372);
  check("C6 the cost block while it runs: one payer (PK1 — the LLM's $0.03 on the key: $1.59 + $0.03)", costRows(m, NAMES), [
    { k: "so far · your key", v: "$1.62" },
    { k: "when done", v: "≈ $2.48", dim: true },
  ]);
  const done = buildModel(batchRow("done", ITEMS), [kids[0], kids[1], kids[2], kid(3, "done")], [...steps.filter((s) => s.run_id !== "kid-3"), ...videoSteps("kid-3", 3, "done")]);
  check("C7 the cost block when done: the failed one charged nothing (PK1: one payer, $2.39 + $0.03)", costRows(done, NAMES), [
    { k: "your key", v: "$2.42" },
    { k: "1 failed", v: "nothing charged", dim: true },
  ]);
  check("C7b the app line: one model named · several = LLM · not named yet = LLM · our GPU too = app", [
    appLineName(VIDEO, NAMES),
    appLineName({ ...VIDEO, steps: [{ key: "a", kind: "llm", with: { model: GEMINI } }, { key: "b", kind: "llm", with: { model: "anthropic/claude-sonnet-5.5" } }] } as WorkflowDefinition, NAMES),
    appLineName(VIDEO),
    appLineName(IMAGE, NAMES),
  ], ["Gemini 3.8 Flash", "LLM", "LLM", null]);
  check("C8 the rows' status words", m.items.map((i) => itemStatus(i).word), ["done", "done", "failed · nothing charged", "running"]);
  check("C9 the rows' cost words (PK1: the item's LLM call on the key too — $0.80 + $0.01)", m.items.map((i) => itemCostWord(i, m.def)), ["$0.81 · your key", "$0.81 · your key", null, "≈ $0.87 · your key"]);
  check("C10 the failure, verbatim", itemReason(m.items[2]), "the clip has no person in the first second");
  check("C11 the ids and the noun", [nounOf(VIDEO), m.items.map((i) => itemId(i.index, "clip"))], ["clip", ["c-001", "c-002", "c-003", "c-004"]]);
  check("C12 the length from the measure step", lengthOf(m.items[0]), "0:13");
  const src = perItemKey(m.def, m.items.map((i) => i.own));
  check("C13 the per-item key + what an item has of its own", [src, m.items.map((i) => ownOf(m.def, i, m.inputs, src).map((b) => `${b.label}${b.outfit ? "*" : ""}`))], ["clip", [[], ["notes"], [], ["outfit*"]]]);
  check("C14 the output: the declared video, its poster from the step", outputOf(m.def, m.items[0]), { url: OUT(0), video: true, poster: `${OUT(0)}.poster.jpg` });
  check("C15 the prompt shipped once the paid step took it; a preview before", [promptOf(m.items[0])?.shipped, promptOf(m.items[3])?.shipped, promptOf(m.items[2])], [true, true, null]);
  check("C16 Retry 2 failed → the shared inputs + the failed items' own values", sheetValuesFor(m, "failed"), { values: SHARED, items: [{ clip: CLIP(2) }] });
  check("C17 Run again → every item", sheetValuesFor(m, "all").items?.length, 4);
  const p = presetValuesOf(m);
  check("C18 Save as preset: the shared values, the clip stays empty", [p.saved, p.of, p.empty.slice(0, 3)], [7, 25, ["clip", "background", "props"]]);
  check("C19 the detail's step cards: one per step that costs — the free ones (helpers, scripts) none (FR); the one call", stepCards(m.items[0], m.def, { now: NOW, names: NAMES }).map((x) => [x.name, x.time, x.out]), [
    ["Who is who · Gemini 3.8 Flash", "✓ 0:06", "people · notes · $0.010 · your key"],
    ["Wan 3.0 Prime", "✓ 2:26", "video · 0:13 · 480p · $0.80 · your key"],
  ]);
  check("C20 a failed item's cards", stepCards(m.items[2], m.def, { now: NOW, names: NAMES }).map((x) => [x.name, x.time, x.out]), [
    ["Who is who · Gemini 3.8 Flash", "✕ 0:05", "nothing charged"],
    ["Wan 3.0 Prime", "skipped", "skipped"],
  ]);
  // two LLM steps on one model with nothing between them: one card
  const back = { ...VIDEO, steps: [{ key: "a", kind: "llm", title: "Read", with: { model: GEMINI } }, { key: "b", kind: "llm", title: "Check", with: { model: GEMINI } }] } as WorkflowDefinition;
  const bm = buildModel(runRow({ definition: back, status: "done" }), [], [step(RUN, { key: "a", kind: "llm", status: "done", started_at: at(0), finished_at: at(3), outputs: { json: { a: 1 }, usd: 0.001 } }), step(RUN, { key: "b", kind: "llm", status: "done", started_at: at(3), finished_at: at(5), outputs: { text: "ok", usd: 0.002 } })]);
  check("C21 consecutive LLM cards on one model fold", stepCards(bm.items[0], back, { now: NOW, names: NAMES }).map((x) => [x.name, x.time, x.out]), [["Gemini 3.8 Flash × 2", "✓ 0:05", "a · $0.001 · your key · text · $0.002 · your key"]]);
}

// ── D · one run · nothing ran ───────────────────────────────────────────────────────────────────────────────
{
  const one = buildModel(runRow({ status: "done", finished_at: at(156), outputs: { video: OUT(0), prompt: PROMPT } }), [], videoSteps(RUN, 0, "done"));
  check("D1 one run = one item", [one.batch, one.items.length], [false, 1]);
  check("D2 one run's cost block: your key (PK1 — the one call on it too)", costRows(one, NAMES), [{ k: "your key", v: "$0.81" }]);
  check("D3 one run while it runs: + when done", costRows(buildModel(runRow(), [], videoSteps(RUN, 0, "running")), NAMES).map((r) => `${r.k} ${r.v}`), ["your key $0.010", "when done ≈ $0.87"]);
  const noCalls = (runId: string, i: number) => videoSteps(runId, i, "failed-wan").map((s) => (s.kind === "llm" ? { ...s, outputs: null, status: "skipped" as StepStatus } : s));
  const none = buildModel(batchRow("failed", ITEMS.slice(0, 2)), [kid(0, "failed"), kid(1, "failed")], [...noCalls("kid-0", 0), ...noCalls("kid-1", 1)]);
  check("D4 failed before anything ran", nothingRan(none), true);
  check("D5 … the banner's reason, verbatim", runReason(none), "the key was refused — add a key with balance in Account · API key");
  check("D6 … the cost block: $0.00 (PK1: one payer)", costRows(none, NAMES), [{ k: "your key", v: "$0.00" }]);
  check("D7 a failure after money moved is not 'nothing ran'", nothingRan(buildModel(batchRow("failed", ITEMS.slice(0, 1)), [kid(0, "failed")], videoSteps("kid-0", 0, "failed-wan"))), false);
  check("D8 a failed item that spent on the key says 'failed'", itemStatus({ status: "failed", steps: buildModel(runRow(), [], videoSteps(RUN, 0, "done")).items[0].steps }).word, "failed");
  const nothingSingle = buildModel(runRow({ status: "failed", error: 'Step "measure": The clip must be one of your own files on our storage.' }), [], videoSteps(RUN, 0, "nothing"));
  check("D9 the paid gate's failed run: nothing ran, the step's words", [nothingRan(nothingSingle), runReason(nothingSingle)], [true, "The clip must be one of your own files on our storage."]);
}

// ── E · the header, the shared inputs ───────────────────────────────────────────────────────────────────────
{
  check("E1 the who-line", [whoLine("Elena", 12, "clip"), whoLine("Elena", 1, "clip"), whoLine(null, 3, "photo")], ["Elena · 12 clips", "Elena · 1 clip", "3 photos"]);
  check("E2 the state line", stateLine({ id: RUN, status: "running", startedAt: at(0), createdAt: at(0) }), "run 7af6 · running · started 21:13");
  check("E3 the settings line: the choices, then the switches (an off switch said only when on by default), the analysis switch by its own label, last", settingsLine(VIDEO, SHARED), "picture only · medium · average · average · medium · 480p · auto · 9:16 · outfit picture = design only on · butt natural, never exaggerated on · smooth, clear skin on · hands keep what they hold on · sound off · Analyze the clip with Gemini on");
  check("E4 defaults fill what the run did not send", settingsLine(VIDEO, {}), "picture only · medium · average · average · medium · 480p · auto · adaptive · outfit picture = design only on · butt natural, never exaggerated on · smooth, clear skin on · hands keep what they hold on · sound on · Analyze the clip with Gemini on");
  check("E4b the switch off (on by default) is said", settingsLine(VIDEO, { ...SHARED, analyze: false }), "picture only · medium · average · average · medium · 480p · auto · 9:16 · outfit picture = design only on · butt natural, never exaggerated on · smooth, clear skin on · hands keep what they hold on · sound off · Analyze the clip with Gemini off");
  check("E5 the roles line + ★ default", [rolesOf({ characters: [{ name: "Elena", face: { url: "x" }, body: { url: "y" }, expressions: { url: "z" } }] }, SHARED), rolesOf(null, { characters: [{ characterId: "c1", refAssets: { face: "a1" } }] })], [{ roles: "face · body · expressions", isDefault: true }, { roles: "face · body · expressions", isDefault: false }]);
  check("E6 money words", [usd(0.7956), usd(0.00964), usd(0), usd(6.61)], ["$0.80", "$0.010", "$0.00", "$6.61"]);
  check("E6b FR: a tiny call keeps its first significant digit — never \"$0.000\"", [usd(0.0002), usd(0.000031), usd(0.0009), usd(0.004)], ["$0.0002", "$0.00003", "$0.0009", "$0.004"]);
  check("E7 the clock", [fmtClock(6), fmtClock(161), fmtClock(838)], ["0:06", "2:41", "13:58"]);
}

// ── G · each call of an item, as sent and as answered (the item detail's folds) ──────────────────────────────
{
  const m = buildModel(runRow({ status: "done" }), [], videoSteps(RUN, 0, "done"));
  const calls = itemCalls(m.items[0], m.def, NAMES, { whoMessage: { job: { characters: [] }, seconds: 12.92 } });
  check("G1 the calls in the steps' order: every LLM step and every script", calls.map((c) => `${c.kind}:${c.key}`), ["script:whoMessage", "llm:analysis", "script:checkWho", "script:merge", "script:prompt", "script:settings"]);
  check("G2 the folds' words", [calls[1].inLabel, calls[1].outLabel, calls[0].ioLabel], ["Who is who · what went in", "what came out", "Build the who-message · inputs → outputs"]);
  const who = calls[1].call!;
  check("G3 what went in: the facts, the system text, the parts in order", [who.head, who.system, who.user.map((p) => (p.t === "text" ? p.text : p.chip))], [
    "Gemini 3.8 Flash · temperature 0.2 · reasoning on · response_format wan_replace_analysis",
    "wan_replace_analysis: you read clips.",
    ["Person 1 is Elena.", "video · clip-0.mp4 · 1.0 MB · 12.9 s", "image · face.png · 51 KB"],
  ]);
  check("G4 what came out: the raw answer and its line", who.response, { content: '{"people":[],"notes":[]}', line: "finish stop · 1210 → 14 tokens · $0.0096" });
  check("G5 a script's inputs (read on demand) → its outputs", [JSON.parse(calls[0].io!.inputs!.full), JSON.parse(calls[0].io!.outputs!.full).parts.length], [{ job: { characters: [] }, seconds: 12.92 }, 2]);
  check("G6 … a script whose inputs are not read yet: outputs only", [calls[2].io!.inputs, !!calls[2].io!.outputs], [null, true]);
  const failed = itemCalls(buildModel(runRow({ status: "failed" }), [], videoSteps(RUN, 0, "failed-who")).items[0], VIDEO, NAMES);
  check("G7 a failed call: no request stored, its words kept", [failed[1].call, failed[1].status, failed[1].error], [null, "failed", "the clip has no person in the first second"]);
}

// ── F · the summaries (the Runs list, the popover, History › Runs) ───────────────────────────────────────────
{
  const sum = (over: Partial<RunSummary>): RunSummary => ({
    id: RUN,
    status: "done",
    workflow: { ref: "builtin:video", id: null, slug: "builtin:video", name: "Video · Wan 3.0", version: 2 },
    itemCount: null,
    counts: { steps: 7, done: 7 },
    cost: { estimatedUsd: 0.8668, llmUsd: 0, paidUsd: 0.80524 },
    error: null,
    note: null,
    source: "mcp",
    characterId: null,
    createdAt: at(0),
    startedAt: at(0),
    finishedAt: at(838),
    ...over,
  });
  check("F1 a single run's counts and cost", [summaryCounts(sum({})).line, summaryCost(sum({}))], ["1 of 1 done", "$0.81"]);
  check("F2 a batch's counts", summaryCounts(sum({ itemCount: 12, counts: { items: 12, itemsDone: 9, itemsRunning: 1, itemsFailed: 2, itemsQueued: 0 } })).line, "9 of 12 done · 2 failed");
  check("F3 a live run's cost is the estimate", summaryCost(sum({ status: "running", cost: { estimatedUsd: 8.81, llmUsd: 0, paidUsd: 6.61 } })), "≈ $8.81");
  check("F4 the summary's state line", summaryState(sum({})), "run 7af6 · done · 21:13");
}

// ── H · FR (2026-10-07 — Daniel: "in the runs don't display if the node is free … if it's free just don't display,
//        if it costs display"): every surface of the run view, a free step absent, a failed one present ─────────────
{
  // the item detail: a failed script keeps its card, its error verbatim (the first line); the free steps that ran: none
  const scriptFail = videoSteps(RUN, 0, "done").map((s) => (s.key === "checkWho" ? { ...s, status: "failed" as StepStatus, error: "checkWho: Person 2 is not in the clip\nat line 4" } : s));
  const fm = buildModel(runRow({ status: "failed" }), [], scriptFail);
  check("H1 a failed SCRIPT keeps its card (its title, ✕, its error) — the other free steps none", stepCards(fm.items[0], fm.def, { now: NOW, names: NAMES }).map((x) => [x.name, x.time, x.out]), [
    ["Who is who · Gemini 3.8 Flash", "✓ 0:06", "people · notes · $0.010 · your key"],
    ["Check the answer", "✕ 0:00", "checkWho: Person 2 is not in the clip"],
    ["Wan 3.0 Prime", "✓ 2:26", "video · 0:13 · 480p · $0.80 · your key"],
  ]);
  check("H2 … and its cell (a failure is never hidden)", cellsOf(fm.items[0].steps, fm.def, { now: NOW, names: NAMES, status: "failed" }).map(cellText), ["Who is who · Gemini 3.8 Flash ✓ 0:06", "Check the answer ✕ 0:00", "Wan 3.0 Prime ✓ 2:26"]);
  const all = stepCards(buildModel(runRow({ status: "done" }), [], videoSteps(RUN, 0, "done")).items[0], VIDEO, { now: NOW, names: NAMES });
  check("H3 no card says \"free\", none is a helper group", [all.some((c) => /\bfree\b/.test(`${c.name} ${c.out}`)), all.some((c) => /Measure|Character|scripts?\b|templates?\b/.test(c.name))], [false, false]);
  // the chip line (the editor / the agent read it): the steps that cost, no "+ 8 free"; a free-only workflow: none
  check("H4 the chip line names what costs, no free count", [chipLine(VIDEO, NAMES).chips.join(" → "), chipLine(VIDEO, NAMES).chips.some((c) => /free/.test(c))], ["Who is who · Gemini 3.8 Flash → Wan 3.0 Prime", false]);
  const FREE_ONLY = { ...VIDEO, steps: VIDEO.steps.filter((s) => ["measure", "character", "template", "script"].includes(s.kind)) } as WorkflowDefinition;
  check("H5 a workflow of free steps only: no chips", chipLine(FREE_ONLY, NAMES).chips, []);
  const freeRun = buildModel(runRow({ status: "done", definition: FREE_ONLY, finished_at: at(10) }), [], videoSteps(RUN, 0, "done").filter((s) => s.kind !== "llm" && s.kind !== "model"));
  check("H7 a free-only run: no cost rows", costRows(freeRun, NAMES), []);
}

// ── R · the run view (slice U2, 2026-10-12 — round 7 CHANGES §7 "Run view", Run.dc.html): one item per page; the Steps
//        sidebar's rows, the step's two columns (Went in | Came out) as typed blocks, the error block's strings ─────────
{
  const FACE = `${S}/characters/u1/c1/face.png`;
  const BODY = `${S}/characters/u1/c1/body.png`;
  const SHEET = `${S}/characters/u1/c1/sheet.png`;
  const DRESS = `${S}/wardrobe/u1/red-cropped-zip-hoodie.jpg`;
  const JOB = { clip: { url: CLIP(4), name: "clip-4.mp4" }, characters: [{ name: "Elena/Valentine", face: { url: FACE }, body: { url: BODY }, expressions: { url: SHEET }, outfit: { url: DRESS, name: "red-cropped-zip-hoodie-black-biker-shorts" } }] };
  const ERR = "Ran out of time sending the files; nothing was generated.";
  // item 5 of a 28-clip batch: every step ran; the Wan step failed after 11.2 s, mid-upload
  const steps5 = videoSteps("kid-4", 4, "failed-wan").map((s) => {
    if (s.key === "measure") return { ...s, outputs: { seconds: 13.1, width: 576, height: 1024, fps: 30 } };
    if (s.key === "who") return { ...s, outputs: { job: JOB, characterId: "c1" } };
    if (s.key === "video") return { ...s, error: ERR, started_at: at(4000 + 10), finished_at: new Date(Date.parse(at(4000 + 10)) + 11_200).toISOString() };
    return s;
  });
  const items = Array.from({ length: 28 }, (_, i) => ({ clip: CLIP(i) }));
  const kids = Array.from({ length: 28 }, (_, i) => kid(i, i === 4 || i === 20 ? "failed" : "done"));
  const m = buildModel(batchRow("failed", items), kids, steps5.map((s) => ({ ...s, run_id: "kid-4" })));
  const ref = itemOf(m, "c-005")!;
  check("R1 the item: its id, \"5 of 28\", prev / next", [ref.id, RV_COPY.position(ref.n!, ref.total), ref.prevSeg, ref.nextSeg, ref.it.index], ["7af6/c-005", "5 of 28", "c-004", "c-006", 4]);
  check("R2 the bar's status: \"Failed\" in red (a done item says nothing)", [itemWord(ref.it), itemWord({ status: "done" }), itemWord({ status: "running" })], [{ word: "Failed", red: true }, null, { word: "Running", red: false }]);
  check("R3 an unknown item / the run alone (a batch → its run-level page)", [itemOf(m, "c-099"), itemOf(m, null), pagesOf(m).segs.length, runOutputs(m).filter((o) => o.state === "fail").map((o) => o.id)], [null, null, 28, ["7af6/c-005", "7af6/c-021"]]);
  const names = { ...NAMES, "alibaba/wan-3.0-prime/reference-to-video": "Wan 3.0 Prime" };
  const sr = stepRows(m, ref.it, names, NOW);
  check("R4 the Steps sidebar: number · title · kind · time, the failed one red with \"Failed\"", sr.rows.map((r) => [r.n, r.title, r.kind, r.time, r.failed]), [
    [1, "Measure the clip", "Measure", "1 s", false],
    [2, "Characters", "Character", "1 s", false],
    [3, "Build the who-message", "Script", "< 0.1 s", false],
    [4, "Who is who", "LLM · Gemini 3.8 Flash", "6 s", false],
    [5, "Check the answer", "Script", "< 0.1 s", false],
    [6, "Merge the analysis", "Script", "< 0.1 s", false],
    [7, "Assemble the Wan prompt", "Script", "< 0.1 s", false],
    [8, "Video settings", "Script", "< 0.1 s", false],
    [9, "Wan 3.0 Prime", "Model · Wan 3.0 Prime", "Failed", true],
  ]);
  check("R5 the page opens on the failed step", defaultStep(sr.rows), 8);
  const files = itemFiles(ref.it);
  check("R6 the files' names: the tags the prompt uses + the captions", [...files.entries()].map(([u, v]) => [u.split("/").pop(), v.tag, v.cap]), [["clip-4.mp4", "@Video1", "Clip · 0:13"], ["face.png", "@Image1", "Face"], ["body.png", "@Image2", "Body"], ["sheet.png", "@Image3", "Expression sheet"], ["red-cropped-zip-hoodie.jpg", "@Image4", "Outfit"]]);
  const ctx = (key: string, inputs: Record<string, unknown> | null) => ({ def: m.def, names, inputs, files, now: NOW, groups: sr.groups, key });
  const g = (key: string) => sr.groups.find((x) => x.key === key)!;
  const wanIn = { model: "alibaba/wan-3.0-prime/reference-to-video", prompt: PROMPT, videos: [CLIP(4)], images: [FACE, BODY, SHEET, DRESS], resolution: "480p", duration: 13, audio: true, characterId: "c1", analysisUsd: 0.01164, budget: { duration: 14 } };
  const wan = stepColumns(g("video"), ctx("video", wanIn));
  check("R7 the failed Wan step's header: title · kind · \"Failed after 11.2 s\"", [wan.title, wan.kind, wan.meta], ["Wan 3.0 Prime", "Model · Wan 3.0 Prime", "Failed after 11.2 s"]);
  // PV1 (2026-10-30): a paid step names who served it — "Provider = Atlas Cloud" after the model
  check("R8 Went in: Files sent (the @tags, the captions) · the model and its provider (PV1) · the settings (Seed random) · the Prompt (200)", wan.wentIn.map((b) => (b.type === "files" ? [b.type, b.title, b.files.map((f) => `${f.tag} ${f.cap}`)] : b.type === "kv" ? [b.type, b.rows.map((r) => `${r.k} = ${r.v}`)] : b.type === "text" ? [b.type, b.title, b.maxH, b.mono] : [b.type])), [
    ["files", "Files sent", ["@Video1 Clip · 0:13", "@Image1 Face", "@Image2 Body", "@Image3 Expression sheet", "@Image4 Outfit"]],
    ["kv", ["Model = Wan 3.0 Prime", "Provider = Atlas Cloud", "Resolution = 480p", "Length = 13 s", "Sound = on", "Seed = random"]],
    ["text", "Prompt", 200, false],
  ]);
  check("R9 Came out: only the error block — \"Failed after 11.2 s · try 1 of 2\" (the step retries once), the line verbatim, what it was doing", wan.cameOut, [{ type: "error", title: "", head: "Failed after 11.2 s · try 1 of 2", line: ERR, sub: "The 5 files above were being sent when it stopped." }]);
  const llm = stepColumns(g("analysis"), ctx("analysis", null));
  // PV1: the model row names who served the call ("Gemini 3.8 Flash · OpenRouter"); the step's kind keeps the model alone
  check("R10 the LLM step: Model (· OpenRouter — PV1) · Temperature · Answer shape, System (200), the message + its files, then Took · Cost · the Answer (JSON, 380)", [llm.kind, llm.meta, llm.wentIn.map((b) => (b.type === "kv" ? b.rows.map((r) => `${r.k} = ${r.v}`) : `${b.type}:${b.title}`)), llm.cameOut.map((b) => (b.type === "kv" ? b.rows.map((r) => `${r.k} = ${r.v}`) : b.type === "text" ? `${b.type}:${b.title}:${b.mono}:${b.maxH}` : b.type))], [
    "LLM · Gemini 3.8 Flash",
    "6 s",
    [["Model = Gemini 3.8 Flash · OpenRouter", "Temperature = 0.2", "Answer shape = wan_replace_analysis"], "text:System", "text:Message: text and 2 files", "files:"],
    [["Took = 6 s", "Cost = $0.010"], "text:Answer:true:380"],
  ]);
  // PV1: who served it, as data — the call view's `provider`; a model the lookups name (useRunData's providers) wins
  // over the step kind's
  const wanRp = stepColumns(g("video"), { ...ctx("video", wanIn), providers: { "alibaba/wan-3.0-prime/reference-to-video": "runpod" } });
  check("R10b PV1 the call view carries its provider (openrouter); a looked-up model's provider wins over the kind's; the kind lines keep the model alone",
    [callView(g("analysis").lead)?.provider, (wanRp.wentIn.find((b) => b.type === "kv") as { rows: { k: string; v: string }[] } | undefined)?.rows.find((r) => r.k === "Provider")?.v, llm.kind, wan.kind],
    ["openrouter", "RunPod", "LLM · Gemini 3.8 Flash", "Model · Wan 3.0 Prime"]);
  const measure = stepColumns(g("measure"), ctx("measure", { video: CLIP(4), maxSeconds: 14 }));
  check("R11 Measure the clip: the clip @Video1 + Longest = 14 s → Length · Size · Frames", [measure.wentIn.map((b) => (b.type === "files" ? b.files.map((f) => `${f.tag} ${f.cap}`) : b.type === "kv" ? b.rows.map((r) => `${r.k} = ${r.v}`) : b.type)), measure.cameOut.map((b) => (b.type === "kv" ? b.rows.map((r) => `${r.k} = ${r.v}`) : b.type))], [[["@Video1 Clip · 0:13"], ["Longest = 14 s"]], [["Length = 13.1 s", "Size = 480p", "Frames = 30 a second"]]]);
  const who = stepColumns(g("who"), ctx("who", { characters: [{ characterId: "c1" }], notes: "Remove every text overlay." }));
  check("R12 Characters: Character · Outfit · Background, the Notes (160) → \"Pictures it found\" @Image1–4", [who.wentIn.map((b) => (b.type === "kv" ? b.rows.map((r) => `${r.k} = ${r.v}`) : b.type === "text" ? `${b.title}:${b.maxH}` : b.type)), who.cameOut.map((b) => (b.type === "files" ? [b.title, b.files.map((f) => f.tag)] : b.type))], [[["Character = Elena/Valentine", "Outfit = red-cropped-zip-hoodie-black-biker-shorts", "Background = none"], "Notes:160"], [["Pictures it found", ["@Image1", "@Image2", "@Image3", "@Image4"]]]]);
  const script = stepColumns(g("whoMessage"), ctx("whoMessage", null));
  check("R13 a script: From = the steps it reads (+ the switch that gates it) → the message for Gemini + its files", [script.wentIn.map((b) => (b.type === "kv" ? b.rows.map((r) => `${r.k} = ${r.v}`) : b.type)), script.cameOut.map((b) => (b.type === "text" ? `${b.title}:${b.maxH}` : b.type === "files" ? `${b.title}:${b.files.length}` : b.type))], [[["From = Characters, Measure the clip", "Analyze = on"]], ["Message for Gemini:240", "Files in the message:1"]]);
  const prompt = stepColumns(g("prompt"), ctx("prompt", null));
  check("R14 Assemble the Wan prompt: the Prompt where it is made (480)", prompt.cameOut.filter((b) => b.type === "text").map((b) => (b.type === "text" ? `${b.title}:${b.maxH}` : "")), ["Prompt:480"]);
  // EX2 (2026-10-25): the live Video built-in is version 5 (the who step's extrasAsProps; was 4)
  check("R15 the facts row: the workflow + version, the date · start · length; Spent = the one Gemini call (the key paid nothing)", factsOf(m, ref.it, NOW), { workflow: "Video · Wan 3.0 Prime", version: "v5", date: "Wed 7 Oct · 22:19 · 12 s", spent: "$0.010" });
  check("R16 times + prices: one decimal under a minute, m:ss over; never \"$0.00\"", [stepSecs(0.4), stepSecs(14.62), stepSecs(0.01), stepSecs(161), itemSecs(27.4), price(0), price(0.007), price(0.76)], ["0.4 s", "14.6 s", "< 0.1 s", "2:41", "27 s", null, "$0.007", "$0.76"]);
  // a finished item: the Wan step's Came out shows the media (opens the lightbox) + Took · Cost on the key
  const done = buildModel(batchRow("done", items), [kid(0, "done")], videoSteps("kid-0", 0, "done").map((s) => ({ ...s, run_id: "kid-0" })));
  const dref = itemOf(done, "c-001")!;
  const dsr = stepRows(done, dref.it, names, NOW);
  const dw = stepColumns(dsr.groups.find((x) => x.key === "video")!, { def: done.def, names, inputs: null, files: itemFiles(dref.it), now: NOW, groups: dsr.groups });
  check("R17 a finished model step: the media, Took, Cost on the key", dw.cameOut.map((b) => (b.type === "media" ? `media:${b.files.length}` : b.type === "kv" ? b.rows.map((r) => `${r.k} = ${r.v}`) : b.type)), ["media:1", ["Took = 2:26", "Cost = $0.80 · your key"]]);
  // a live item: every step listed, the ones not reached dimmed; a not-reached step says so
  const live = buildModel(runRow({ status: "running" }), [], videoSteps(RUN, 0, "running").filter((s) => s.key !== "settings").concat([step(RUN, { key: "settings", status: "pending" })]));
  const lr = stepRows(live, live.items[0], names, T0 + 171_000);
  check("R18 a live item: the running step's clock, a pending one dimmed", [lr.rows.find((r) => r.key === "video")?.time, lr.rows.find((r) => r.key === "settings")?.dim, stepColumns(groupSteps(live.items[0].steps).find((x) => x.key === "settings")!, { def: live.def, names, inputs: null, files: new Map(), now: NOW, groups: lr.groups }).wentIn], ["2:41", true, [{ type: "note", title: "", text: "Not reached yet." }]]);
  check("R19 a finished item lists only the steps that ran (a cancelled helper is not one of its steps)", stepRows(m, buildModel(runRow({ status: "failed" }), [], videoSteps(RUN, 0, "nothing")).items[0], names, NOW).rows.map((r) => [r.title, r.time]), [["Measure the clip", "Failed"]]);
  check("R20 the file names of a job with two people + props", [...fileNamesOf({ clip: CLIP(1), characters: [{ face: FACE }, { face: BODY, outfit: DRESS }], props: [{ url: SHEET, label: "the handbag" }] }, null).values()].map((v) => `${v.tag} ${v.cap}`), ["@Video1 Clip", "@Image1 Face · 1", "@Image2 Face · 2", "@Image3 Outfit · 2", "@Image4 the handbag"]);
  // the blocks, drawn
  const html = renderToStaticMarkup(h("div", null, ...wan.wentIn.concat(wan.cameOut).map((b, i) => h(BlockView, { key: i, b }))));
  check("R21 markup: the files 84 px with their tags, the kv rows, the prompt box at 200 px, the error block", [(html.match(/class="rv-file"/g) ?? []).length, html.includes('<span class="tag">@Image4</span>'), html.includes('<span class="cap">Outfit</span>'), (html.match(/class="r"><span class="k">/g) ?? []).length, html.includes('style="max-height:200px"'), html.includes(`<span class="h">Failed after 11.2 s · try 1 of 2</span><span class="l">${ERR}</span><span class="s">The 5 files above were being sent when it stopped.</span>`)], [5, true, true, 6, true, true]);
  // the phone (design/handoff-phone-2026-10-12 CHANGES §4 "Run view"): the open step's parts stacked — the paid step's
  // Prompt after the error (untitled), every text box in full
  const pw = phoneParts(wan, "model");
  check("R23 phone: Wan 3.0 → Went in (files, settings) · Came out (the error) · Prompt (its box untitled)", pw.map((p) => [p.label, p.blocks.map((b) => `${b.type}:${b.title}`)]), [
    ["Went in", ["files:Files sent", "kv:"]],
    ["Came out", ["error:"]],
    ["Prompt", ["text:"]],
  ]);
  check("R24 phone: an LLM step keeps its two parts (no Prompt part)", phoneParts(llm, "llm").map((p) => p.label), ["Went in", "Came out"]);
  check("R25 phone: a part with nothing is left out (a step not reached)", phoneParts({ wentIn: [{ type: "note", title: "", text: "Not reached yet." }], cameOut: [] }, "script").map((p) => p.label), ["Went in"]);
  const ph = renderToStaticMarkup(h("div", null, ...pw.flatMap((p) => p.blocks).map((b, i) => h(BlockView, { key: i, b, phone: true }))));
  check("R26 phone markup: the files at 112 px (the still's own shape, tag inset 4), no max height on the text box", [(ph.match(/class="rvp-fthumb"/g) ?? []).length, ph.includes("max-height"), ph.includes('<span class="tag">@Video1</span>')], [5, false, true]);
  check("R27 the phone's strings", [RV_PHONE_COPY.steps, RV_PHONE_COPY.prompt, RV_PHONE_COPY.copyId, RV_PHONE_COPY.spent], ["Steps", "Prompt", "Copy id", "Spent"]);
  check("R22 the fixed strings", [RV_COPY.back, RV_COPY.crumb, RV_COPY.prev, RV_COPY.next, RV_COPY.copyId, RV_COPY.copied, RV_COPY.steps, RV_COPY.wentIn, RV_COPY.cameOut, RV_COPY.spent], ["Back (esc)", "History", "Previous item", "Next item", "Copy id", "Copied", "Steps", "Went in", "Came out", "Spent"]);
}

// ── §I what went in / what came out: callView on an LLM step's `request` / `response`, a script's inputs → outputs ──
{
  const S = "https://storage.realstagram.ai/uploads/u1";
  // the llm node's own `request` / `response` (docs/WORKFLOWS_RAW.md "The contract"; S2's example)
  const request = {
    model: "google/gemini-3.8-flash",
    messages: [
      { role: "system", content: "You describe clips." },
      {
        role: "user",
        content: [
          { type: "text", text: "Who is in the clip?" },
          { type: "image_url", file: `${S}/face.png`, bytes: 293, mime: "image/jpeg", width: 64, height: 64 },
          { type: "video_url", file: `${S}/clip.mp4`, bytes: 17204, mime: "video/mp4", seconds: 2 },
          { type: "input_audio", file: `${S}/voice%20memo.mp3`, bytes: 1_572_864, mime: "audio/mpeg", format: "mp3" },
        ],
      },
    ],
    temperature: 0.2,
    usage: { include: true },
    response_format: { type: "json_schema", json_schema: { name: "who", strict: true, schema: { type: "object" } } },
    reasoning: { enabled: true },
  };
  const response = { content: '```json\n{"who": "a woman"}\n```', finish_reason: "stop", model: "google/gemini-3.8-flash", usage: { prompt_tokens: 1210, completion_tokens: 14, cost: 0.0042 } };
  const names = (id: string) => (id === "google/gemini-3.8-flash" ? "Gemini 3.8 Flash" : null);
  const cv = callView({ outputs: { text: response.content, json: { who: "a woman" }, usd: 0, request, response } }, names)!;
  check("I the facts line: the model by name, the request's own fields", cv.head, "Gemini 3.8 Flash · temperature 0.2 · reasoning on · response_format who");
  check("I the system text, whole", cv.system, "You describe clips.");
  check(
    "I the user message's parts in order: text as text, files as chips",
    cv.user.map((p) => (p.t === "text" ? `text: ${p.text}` : p.chip)),
    ["text: Who is in the clip?", "image · face.png · 293 B", "video · clip.mp4 · 17 KB · 2 s", "audio · voice memo.mp3 · 1.5 MB"],
  );
  check("I what came out: the raw answer and its line", cv.response, { content: '```json\n{"who": "a woman"}\n```', line: "finish stop · 1210 → 14 tokens · $0.0042" });
  check("I the user text to copy", cv.userText, "Who is in the clip?");
  const full = callView({ outputs: { request: { ...request, max_tokens: 8192, seed: 0, reasoning: undefined, response_format: undefined, temperature: 0.4 }, response: { ...response, model: "google/gemini-3.8-pro" } } }, (id) => (id === "google/gemini-3.8-pro" ? "Gemini 3.8 Pro" : names(id)))!;
  check("I max_tokens · seed when set; another model that answered is named", [full.head, full.response?.line], ["Gemini 3.8 Flash · temperature 0.4 · max_tokens 8192 · seed 0", "finish stop · 1210 → 14 tokens · $0.0042 · answered by Gemini 3.8 Pro"]);
  check("I a plain user string = one text part", userParts("Describe it."), [{ t: "text", text: "Describe it." }]);
  check("I an unknown model is never an id", callView({ outputs: { request: { model: "x/unknown", messages: [] } } })!.model, "LLM");
  check("I no request (not run yet, an old run) = nothing to show", callView({ outputs: { text: "x" } }), null);
  check("I bytes", [bytesWords(0), bytesWords(1023), bytesWords(17204), bytesWords(3_500_000)], ["0 B", "1023 B", "17 KB", "3.3 MB"]);
  // a script's inputs → outputs: code / ports never shown; a long string folded
  const long = "x".repeat(2500);
  const io = scriptIo({ outputs: { parts: [{ text: long }], any: true } }, { code: "(i) => …", ports: {}, job: { characters: [] }, seconds: 12.9 });
  check("I a script's inputs without its code", JSON.parse(io.inputs!.full), { job: { characters: [] }, seconds: 12.9 });
  check("I a string over 2 000 characters is folded (… show all = the whole)", [io.outputs!.folded, io.outputs!.text.length < io.outputs!.full.length, io.outputs!.text.includes(`${"x".repeat(2000)}…`), JSON.parse(io.outputs!.full).parts[0].text.length], [true, true, true, 2500]);
  check("I a short value is not folded", jsonBox({ a: 1 }), { text: '{\n  "a": 1\n}', full: '{\n  "a": 1\n}', folded: false });
  check("I the inputs not read yet: outputs only", scriptIo({ outputs: { a: 1 } }).inputs, null);
}

console.log(`runs:ui-golden ${pass}/${pass + fail} ${fail ? "FAILED" : "OK"}`);
process.exit(fail ? 1 : 0);
