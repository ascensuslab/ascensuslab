// Progress golden (slice PG1, 2026-10-19 — opus5-changes/2026-10-19-progress/BRIEF.md; Daniel: "we're sending the state of
// the generation from RunPod, so we know exactly where the generation is … I don't see it anymore" → "yeah, do that").
// Offline (fetch blocked), no browser: src/lib/progressView.ts on the fixtures (scripts/fixtures/progress/ — the brief's
// examples + one REAL params.progress read from a swap row) and the bar's markup where it is drawn:
//   A  progressOf on the fixtures: "writing prompt" (pct 0 + the sweep), "sampling 42 of 80 · stage 2 of 3" (the worker's
//      pct), the doc's 68 of 80, the carousel's "3 of 8 slides"; one stage → no stage word; the other phases as they read
//   B  the real row's progress (scripts/fixtures/progress/real-sample.json)
//   C  pct clamped 0–100 and rounded; unreadable numbers → 0; a payload without a phase is none
//   D  rows and jobs: a swap in flight (its params.progress, else "queued" at 0), settled (done 100 / failed none); Wan,
//      Seedance, anything else → pct null (NO bar) + the time words as today ("usually 2–3 min", the Studio's own)
//   E  the clock (the card's own, else the worker's elapsed), the line, "42 %"
//   F  the bar's markup: ProgressBar (fill, media, sweep, none), the mono numbers; the Studio's Image card (the bar at
//      42 %, the line, "usually 1:50"), the Feed's running swap tile (the bar at its foot, the words in the tooltip; a Wan
//      tile: none), History's row ("42 %" + the bar for a gpu step, "3 of 8" for the carousel's edit, nothing for Wan)
//   G  the data path: the Feed still polls /api/swap/status; useImage folds the status call into its run-view tick (one
//      timer); History polls only for running gpu steps; the Video card's fake bar is gone
//                                                                          npm run progress:golden   (exit 0 = N/N OK)
import { readFileSync } from "node:fs";
import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  throw new Error(`progress golden is offline: fetch ${url}`);
}) as typeof fetch;

type AnyComp = (props: never) => ReactElement | null;
const comp = (m: unknown): AnyComp => {
  const d = (m as { default?: unknown }).default;
  return (typeof d === "function" ? d : (d as { default: unknown }).default) as AnyComp;
};
const named = <T,>(m: unknown, k: string): T => {
  const o = m as Record<string, unknown>;
  return (o[k] ?? (o.default as Record<string, unknown> | undefined)?.[k]) as T;
};

const P = await import("@/lib/progressView");
const PB = await import("@/components/ui/ProgressBar");
const ProgressBar = named<AnyComp>(PB, "ProgressBar");
const MonoNums = named<AnyComp>(PB, "MonoNums");
const SV = await import("@/components/studio/studioView");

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
const count = (html: string, needle: string) => html.split(needle).length - 1;
const text = (html: string) => html.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&#x27;/g, "'");
const section = (s: string) => console.log(`· ${s}`);

const FX = JSON.parse(readFileSync("scripts/fixtures/progress/examples.json", "utf8"));
const REAL = JSON.parse(readFileSync("scripts/fixtures/progress/real-sample.json", "utf8"));
const view = (pct: number | null, sweep: boolean, words: string, elapsed: string) => ({ pct, sweep, words, elapsed });

// ── A ──
section("A the fixtures");
check("A writing prompt: pct 0, the sweep, no clock (the worker's elapsed is 0)", P.progressOf(FX.writing), view(0, true, "writing prompt", ""));
check("A sampling 42 of 80 in three stages: the worker's 42, the stage word, its elapsed 48.3 s → 0:48", P.progressOf(FX.sampling42), view(42, false, "sampling 42 of 80 · stage 2 of 3", "0:48"));
check("A the doc's status example: 68 of 80 · stage 2 of 3 at 85, 61.2 s → 1:01", P.progressOf(FX.doc68), view(85, false, "sampling 68 of 80 · stage 2 of 3", "1:01"));
check("A the carousel: 3 of 8 slides → 38 (37.5 rounded)", P.progressOf(FX.carousel), view(38, false, "3 of 8 slides", ""));
check("A one stage (stages 1, or none): no stage word — \"Qwen 2.1 · sampling 42 of 80 · 0:48\"", [
  P.progressOf({ ...FX.sampling42, stage: 1, stages: 1 }).words, P.progressOf({ ...FX.sampling42, stage: null, stages: null }).words,
  P.progressLine("Qwen 2.1", P.progressOf({ ...FX.sampling42, stages: 1 })),
], ["sampling 42 of 80", "sampling 42 of 80", "Qwen 2.1 · sampling 42 of 80 · 0:48"]);
check("A the other phases read as the worker names them, at its pct", ["loading", "encoding", "extracting LUT", "decoding", "grading", "saving", "done"].map((phase) => {
  const v = P.progressOf({ ...FX.doc68, phase, pct: phase === "loading" ? 0 : phase === "done" ? 100 : 97 });
  return `${v.words}:${v.pct}:${v.sweep}`;
}), ["loading:0:false", "encoding:97:false", "extracting LUT:97:false", "decoding:97:false", "grading:97:false", "saving:97:false", "done:100:false"]);
check("A the carousel: 0 of 0 (still planning) → 0; 8 of 8 → 100; done never past total", [P.progressOf({ done: 0, total: 0 }).pct, P.progressOf({ done: 8, total: 8 }).pct, P.progressOf({ done: 9, total: 8 }).words], [0, 100, "8 of 8 slides"]);

// ── B ──
section("B the real row");
check("B the real params.progress (a one-click swap row, 70 steps): the writer's phase, as the card drew it", [REAL.progress.phase, P.progressOf(REAL.progress), P.readProgress(REAL.progress)?.steps_total], [
  "writing prompt", view(0, true, "writing prompt", ""), 70,
]);
check("B it is the row-level phase swapProgress.ts writes (the same keys)", Object.keys(REAL.progress).sort(), ["elapsed", "pct", "phase", "stage", "stage_steps", "stages", "step", "steps_done", "steps_total"]);

// ── C ──
section("C clamped");
check("C pct clamped 0–100, rounded; a string or NaN → 0", [140, -5, 41.6, Number.NaN, "42"].map((pct) => P.progressOf({ ...FX.doc68, pct }).pct), [100, 0, 42, 0, 0]);
check("C clampPct", [P.clampPct(100.4), P.clampPct(-0.1), P.clampPct(null), P.clampPct(Infinity)], [100, 0, 0, 0]);
check("C no phase → not a progress (readProgress null; progressOf falls back to the time words, no bar)", [P.readProgress({ pct: 50 }), P.readProgress({ phase: "" }), P.progressOf({ pct: 50 }).pct], [null, null, null]);
check("C sampling steps: done never past total, never below 0", [P.progressOf({ ...FX.doc68, steps_done: 99 }).words, P.progressOf({ ...FX.doc68, steps_done: -3 }).words], ["sampling 80 of 80 · stage 2 of 3", "sampling 0 of 80 · stage 2 of 3"]);

// ── D ──
section("D rows and jobs");
const swapRow = (status: string, progress?: unknown) => ({ id: "r", status, mode: "swap", model: "qwen21-bfs", params: { swap: { batch: 1, steps: 80 }, ...(progress ? { progress } : {}) } });
check("D a swap row in flight: its params.progress; nothing heard yet → \"queued\" at 0 (no sweep)", [
  P.progressOf(swapRow("processing", FX.sampling42)), P.progressOf(swapRow("pending")), P.progressOf(swapRow("pending", FX.writing)),
], [view(42, false, "sampling 42 of 80 · stage 2 of 3", "0:48"), view(0, false, "queued", ""), view(0, true, "writing prompt", "")]);
check("D a feed Job (generating / queued / submitting) reads the same; a gpu-step row (params.swap, mode swap) too", [
  P.progressOf({ ...swapRow("x", FX.sampling42), status: "generating" }).pct, P.progressOf({ ...swapRow("x"), status: "queued" }).words, P.progressOf({ ...swapRow("x", FX.writing), status: "submitting" }).sweep,
  P.progressOf({ status: "processing", mode: null, params: { swap: {}, progress: FX.doc68 } }).pct,
], [42, "queued", true, 85]);
check("D settled: completed / done → 100 \"done\"; failed / error → none", [P.progressOf(swapRow("completed")), P.progressOf({ ...swapRow("x"), status: "done" }).pct, P.progressOf(swapRow("failed")), P.progressOf({ ...swapRow("x"), status: "error" }).pct], [
  view(100, false, "done", ""), 100, view(null, false, "", ""), null,
]);
const wan = { id: "w", status: "generating", mode: "video", model: "wan3", params: { job: {}, settings: { duration: 14 } } };
const seedance = { id: "s", status: "processing", mode: "model", model: "bytedance/seedance-2.5", params: { run: { kind: "video" } } };
check("D Wan, Seedance, nothing: pct null (no bar), the time words as today, the clock when given", [
  P.progressOf(wan), P.progressOf(seedance), P.progressOf(null), P.progressOf(wan, { now: 48_000, startedAt: 0 }),
], [view(null, false, "usually 2–3 min", ""), view(null, false, "usually 2–3 min", ""), view(null, false, "usually 2–3 min", ""), view(null, false, "usually 2–3 min", "0:48")]);
check("D the time words are the Studio's own (STUDIO_COPY.runningTime)", SV.STUDIO_COPY.runningTime("0:48"), `0:48 · ${P.TIME_USUAL}`);

// ── E ──
section("E the clock, the line, the percent");
check("E the card's clock wins over the worker's elapsed; m:ss; never negative", [
  P.progressOf(FX.sampling42, { now: 125_000, startedAt: 0 }).elapsed, P.clockOf(0), P.clockOf(59.9), P.clockOf(61.2), P.clockOf(-3), P.clockOf(Number.NaN), P.clockOf(3600),
], ["2:05", "0:00", "0:59", "1:01", "0:00", "0:00", "60:00"]);
check("E the line: the model, the words, the clock (empty parts left out)", [
  P.progressLine("Qwen 2.1", P.progressOf(FX.sampling42)), P.progressLine("Qwen 2.1", P.progressOf(FX.writing)), P.progressLine("Nano Banana 2", P.progressOf(FX.carousel)),
], ["Qwen 2.1 · sampling 42 of 80 · stage 2 of 3 · 0:48", "Qwen 2.1 · writing prompt", "Nano Banana 2 · 3 of 8 slides"]);
check("E \"42 %\" (History); none without a number", [P.pctText(P.progressOf(FX.sampling42)), P.pctText(P.progressOf(wan))], ["42 %", ""]);

// ── F ──
section("F the markup");
const bar = (p: Record<string, unknown>) => renderToStaticMarkup(h(ProgressBar as never, p as never));
check("F the bar: 2 px Hairline element — the fill's width, the aria numbers, the label", bar({ pct: 42, label: "Qwen 2.1 · sampling 42 of 80" }),
  '<span class="pg-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="42" aria-label="Qwen 2.1 · sampling 42 of 80" data-pct="42"><span style="width:42%"></span></span>');
check("F on media; clamped; the sweep (no number, no width); none at all for pct null", [
  bar({ pct: 42, media: true }).startsWith('<span class="pg-bar media"'), /width:100%/.test(bar({ pct: 160 })), bar({ pct: 0, sweep: true }), bar({ pct: null }),
], [true, true, '<span class="pg-bar sweep" role="progressbar" aria-valuemin="0" aria-valuemax="100" data-pct="sweep"><span></span></span>', ""]);
check("F the mono numbers: every number (a clock, a percent) in .pg-n, the words as they are", renderToStaticMarkup(h(MonoNums as never, { text: "sampling 42 of 80 · stage 2 of 3 · 0:48" } as never)),
  'sampling <span class="pg-n">42</span> of <span class="pg-n">80</span> · stage <span class="pg-n">2</span> of <span class="pg-n">3</span> · <span class="pg-n">0:48</span>');
const css = readFileSync("src/app/hairline.css", "utf8");
check("F hairline.css: 2 px, ink on edge, white on .3 white on media, the 300 ms width, the reduced-motion rule; no token of its own", [
  /\.pg-bar\{[^}]*height:2px[^}]*background:var\(--m-edge\)/.test(css), /\.pg-bar>span\{[^}]*background:var\(--m-ink\);transition:width \.3s/.test(css),
  /\.pg-bar\.media\{background:rgba\(255,255,255,\.3\)\}/.test(css), /prefers-reduced-motion:reduce\)\{\.pg-bar/.test(css), /PG1[\s\S]*--m-[a-z-]+\s*:/.test(css.slice(css.indexOf("PG1 (2026-10-19)"))),
], [true, true, true, true, false]);

// the Studio's Image card
{
  const IV = await import("@/components/studio/imageView");
  const ImMod = await import("@/components/studio/useImage");
  const Im = ((ImMod as unknown as { default?: typeof ImMod }).default ?? ImMod) as typeof ImMod;
  const IT = Im.imageTestHooks;
  const ImageMode = comp(await import("@/components/studio/ImageMode"));
  const t0 = Date.parse("2026-10-19T10:00:00Z");
  const RUNI = "9b1c0000-0000-4000-8000-0000000000a1";
  const PH = "https://storage.realstagram.ai/uploads/u/photos/car-selfie.jpg";
  const PHOTO = { url: PH, source: "history" as const, id: "abc#1", title: "Elena/Valentine", runId: null, characterId: null };
  const irun = (o: Record<string, unknown> = {}) => ({ runId: RUNI, status: "running" as const, startedAt: t0, images: [] as string[], error: null, characterName: "Elena/Valentine", steps: 80, batch: 1, usd: 0.064, photo: PH, ...o });
  const stage = (run: Record<string, unknown>) => IV.imageStageOf({ hasPhoto: true, run: irun(run) as never, batch: 1, now: t0 + 48_000 });
  check("F the Image stage: the worker's line on the card + \"usually 1:50\", the bar at 42; nothing heard → the card as before, the bar at 0; writing → the sweep", [
    stage({ progress: FX.sampling42 }), (({ card, time, pct, sweep }) => ({ card, time, pct, sweep }))(stage({}) as never), (({ pct, sweep }) => ({ pct, sweep }))(stage({ progress: FX.writing }) as never),
  ], [
    { kind: "running", title: "Stage", sub: "run 9b1c · Qwen 2.1", card: "Qwen 2.1 · sampling 42 of 80 · stage 2 of 3 · 0:48", time: "usually 1:50", n: 1, pct: 42, sweep: false },
    { card: "Qwen 2.1 · running", time: "0:48 · usually 1:50", pct: 0, sweep: false }, { pct: 0, sweep: true },
  ]);
  check("F the run view's running gpu step → its row; none when it is not running or has no row yet", [
    IV.gpuRowOf({ steps: [{ key: "who", kind: "character", status: "done", generationId: null }, { key: "swap", kind: "gpu", status: "running", generationId: "aa11" }] }),
    IV.gpuRowOf({ steps: [{ key: "swap", kind: "gpu", status: "done", generationId: "aa11" }] }), IV.gpuRowOf({ steps: [{ key: "swap", kind: "gpu", status: "running", generationId: null }] }), IV.gpuRowOf({}),
  ], ["aa11", null, null, null]);
  IT.set((x) => ({ ...x, user: null, photoBusy: false, photoError: null, askCharacter: false, rates: {}, now: t0 + 48_000, session: [irun({ progress: FX.sampling42, batch: 2 })] as never, draft: { ...IT.empty(), photo: PHOTO, prompt: "P", runId: RUNI } as never }));
  const html = renderToStaticMarkup(h(ImageMode as never, { phone: false } as never));
  const cards = html.match(/<div class="si-card run">[\s\S]*?<span class="tl">/g) ?? [];
  check("F the Studio card: two running cards, each its bar at 42 % on media; the line once (mono numbers), \"usually 3:40\"; the session tile's bar at its foot", [
    cards.length, cards.map((c) => count(c, 'class="pg-bar media"') + ":" + count(c, 'style="width:42%"')), text(html).includes("Qwen 2.1 · sampling 42 of 80 · stage 2 of 3 · 0:48usually 3:40"),
    /data-live-line="true">Qwen 2\.1 · sampling <span class="pg-n">42<\/span>/.test(html), /class="t on run"[^>]*>[\s\S]*?<span class="pg-bar media"[^>]*data-pct="42"/.test(html),
  ], [2, ["1:1", "1:1"], true, true, true]);
}

// the Feed's running tiles
{
  const FeedGrid = comp(await import("@/components/feed/FeedGrid"));
  const FeedTile = named<AnyComp>(await import("@/components/feed/FeedGrid"), "FeedTile");
  void FeedGrid;
  const base = { key: "k", k: 0, url: null, video: false, still: null, ar: 0.75, ratio: "3:4", status: "running", seconds: 0, run: null, n: 1, id: "41d2/p-001", names: [], at: 0, name: "Image · Qwen 2.1", workflowRef: null };
  const job = (o: Record<string, unknown>) => ({ id: "41d2", dbId: "41d2", seed: 1, prompt: "", width: 0, height: 0, status: "generating", images: [], startedAt: 0, ...o });
  const tile = (it: Record<string, unknown>) => renderToStaticMarkup(h(FeedTile as never, { it, shape: "rows", h: 210, open: false } as never));
  const swapT = tile({ ...base, job: job({ mode: "swap", model: "qwen21-bfs", params: { swap: { batch: 1 }, progress: FX.sampling42 } }) });
  const wanT = tile({ ...base, video: true, ratio: "9:16", ar: 0.5625, job: job({ mode: "video", model: "wan3", params: { job: {} } }) });
  const doneT = tile({ ...base, status: "done", url: "https://storage.realstagram.ai/x.png", job: job({ status: "done", mode: "swap", model: "qwen21-bfs", params: { swap: {} } }) });
  check("F the Feed: a running swap tile — the bar at its foot (42, on media), no text on it, the words in the tooltip; a Wan tile: no bar; a finished one: none", [
    count(swapT, 'class="pg-bar media"'), /style="width:42%"/.test(swapT), text(swapT), /title="Qwen 2\.1 · sampling 42 of 80 · stage 2 of 3"/.test(swapT), count(wanT, "pg-bar"), /title=/.test(wanT), count(doneT, "pg-bar"),
  ], [1, true, "", true, 0, false, 0]);
}

// History's step rows
{
  const RV = await import("@/components/history/run/runViewModel");
  const StepLive = named<AnyComp>(await import("@/components/history/run/StepLive"), "StepLive");
  const sv = (o: Record<string, unknown>) => ({ key: "k", kind: "script", title: "t", status: "done", attempt: 1, mapIndex: null, generationId: null, generationIds: null, usd: 0, error: null, startedAt: "2026-10-19T10:00:00Z", finishedAt: null, outputs: null, ...o });
  const GID = "a1b20000-0000-4000-8000-000000000001";
  const steps = [
    sv({ key: "who", kind: "character", finishedAt: "2026-10-19T10:00:01Z" }),
    sv({ key: "swap", kind: "gpu", title: "Qwen 2.1", status: "running", generationId: GID }),
    sv({ key: "edit", kind: "model", title: "Nano Banana 2", status: "running" }),
    ...Array.from({ length: 8 }, (_, i) => sv({ key: "edit", kind: "model", title: "Nano Banana 2", status: i < 3 ? "done" : i < 5 ? "running" : "pending", mapIndex: i })),
    sv({ key: "video", kind: "model", title: "Wan 3.0", status: "running" }),
  ];
  const rows = RV.stepRows({ def: null }, { steps: steps as never, status: "running" }, {}, Date.parse("2026-10-19T10:00:48Z"), { [GID]: FX.sampling42 }).rows;
  check("F History: the gpu step \"42 %\" (the worker's), the carousel's edit \"3 of 8\", a Wan step and a finished one none — beside the clock", rows.map((r) => [r.key, r.time, r.live]), [
    ["who", "1 s", null], ["swap", "0:48", { pct: 42, text: "42 %", sweep: false }], ["edit", "0:48", { pct: 38, text: "3 of 8", sweep: false }], ["video", "0:48", null],
  ]);
  const before = RV.stepRows({ def: null }, { steps: steps as never, status: "running" }, {}, 0).rows.find((r) => r.key === "swap")?.live;
  const quiet = RV.stepRows({ def: null }, { steps: steps as never, status: "running" }, {}, 0, { [GID]: null }).rows.find((r) => r.key === "swap")?.live;
  check("F History: before the first answer nothing; an answer without progress (queued) → \"0 %\"", [before, quiet], [null, { pct: 0, text: "0 %", sweep: false }]);
  const live = renderToStaticMarkup(h(StepLive as never, { live: rows[1].live } as never));
  check("F History's row markup: \"42 %\" (mono, .pg) + the 2 px bar (ink on edge, not media); none for null", [live, renderToStaticMarkup(h(StepLive as never, { live: null } as never))], [
    '<span class="pg" data-live="42 %">42 %</span><span class="pg-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="42" aria-label="42 %" data-pct="42"><span style="width:42%"></span></span>', "",
  ]);
  const runCss = readFileSync("src/components/history/run/run.css", "utf8");
  check("F run.css: the row is the bar's anchor; the percent mono", [/\.rv-step,\.rvp-step\{position:relative\}/.test(runCss), /\.rv-step \.pg,\.rvp-step \.pg\{font-family:var\(--font-num\)/.test(runCss)], [true, true]);
}

// ── G ──
section("G the data path");
{
  const feed = readFileSync("src/components/feed/useJobsFeed.ts", "utf8");
  const img = readFileSync("src/components/studio/useImage.ts", "utf8");
  const rv = readFileSync("src/components/history/run/RunView.tsx", "utf8");
  const video = readFileSync("src/components/studio/VideoMode.tsx", "utf8");
  const scss = readFileSync("src/components/studio/studio.css", "utf8");
  check("G the Feed still polls /api/swap/status for running swaps and merges the progress (mergeSwapStatus)", [/fetch\(`\/api\/swap\/status\?ids=\$\{ids\.join\(","\)\}`/.test(feed), /mergeSwapStatus\(prev, rows\)/.test(feed), /setInterval\(tick, SWAP_POLL_MS\)/.test(feed)], [true, true, true]);
  check("G useImage: the status call rides the run-view tick (one setInterval in watch, fetchSwapProgress inside it)", [/function watch[\s\S]*?setInterval\(async[\s\S]*?fetchSwapProgress\(\[gid\]\)[\s\S]*?\}, POLL_MS\);/.test(img), (img.match(/setInterval\(/g) ?? []).length], [true, 2]);
  check("G History polls only for running gpu steps (useSwapProgress on their generation ids)", /s\.kind === "gpu" && s\.status === "running" && !!s\.generationId/.test(rv) && /useSwapProgress\(gpuIds\)/.test(rv), true);
  check("G the Video card's fake bar is gone (no .pb, no sv-grow); Wan keeps the time words", [/className="pb"/.test(video), /sv-grow|\.pb\{|\.pb span/.test(scss), /\{view\.time\}/.test(video)], [false, false, true]);
  check("G the docs: SWAP_QWEN21.md and STUDIO.md each say it is drawn again (PG1)", [/drawn again \(PG1/i.test(readFileSync("docs/SWAP_QWEN21.md", "utf8")), /PG1/.test(readFileSync("docs/STUDIO.md", "utf8"))], [true, true]);
  const words = JSON.stringify([P.TIME_USUAL, P.QUEUED_WORDS]);
  check("G no host name, no price, no \"free\" in the progress words", [/atlas|openrouter|runpod/i.test(words), /\$/.test(words), /\bfree\b/i.test(words)], [false, false, false]);
}

console.log(`${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);
