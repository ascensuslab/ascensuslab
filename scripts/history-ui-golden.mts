// History UI golden — the Hairline History + Costs (slice U2, 2026-10-12 — Hairline README §8 "History — Runs merged in",
// §9 "Costs"; round 7 CHANGES §7 "History — what changed"; History.dc.html, H-History-Board, H-History-Strips,
// Costs.dc.html): offline, no network, no browser. Pins
//   A  the row cells for a known run set — a workflow batch (28 clips, 2 failed — the designer's fde5), a running batch
//      (1 of 3), a single failed run (its error inline, linked to its run view), a single picture set (4 pictures), an
//      old bar row (a Studio Wan video), an old image row (the removed pipeline, 3:4) and an old Bulk batch;
//   B  the sections (Running first, then per day) and the title row's week, a zero spend never shown;
//   C  the three layouts rendered (react-dom/server): the List's head and rows, an expanded batch's flush 130 px tiles,
//      "Failed" as a link to the run view ("See what went wrong"), the Board's day columns and minis "+N", an opened
//      card's buttons, the Strips' 150 px tiles;
//   D  the filters (the options, Running from `?status=running`, the button words), the layout icon's cycle, the zip cap;
//   E  Costs: the stat strings for a known spend set, the hidden-at-zero rule, the by-day bars and the peak's run, the
//      shares, the range words, the CSV.
//   PG (slice PG1, 2026-10-19) the run view's Steps while a step runs: a gpu step "42 %" (the worker's, from the row's
//      progress), the carousel's edit "3 of 8", a Wan step its clock only; the row's markup (the mono words + the 2 px bar)
//   OS (slice OS1, 2026-10-19) Open in the Studio: a finished one-off run of Image / Video / Carousel (by its run id), an
//      old bar row the Studio maps (the REAL Qwen swap 4b6e and Wan bar row dded — scripts/fixtures/studio/); hidden for a
//      batch, a running run, an old image row; the List's 28 px action, the Board card's button, the phone's 44 px row, the
//      lightbox items, the run view's item action
//   TR (slice AR5, 2026-10-24) "in Trash": History lists every row the owner moved out of the Feed; a run holding one wears
//      the chip — "in Trash" (a run of one), "{n} in Trash" (of several); withTrashed counts the run's rows among the
//      owner's trashed ids; the List / Board / Strips / phone rows draw it after the result words; none → no chip
//   LT (slice LT1, 2026-11-04) the runs list without `items`: a batch is its item COUNT (phase-bx's computed field
//      `item_count(workflow_runs)` — null = a single run); the hook selects `item_count`, never the array
//   WD (slice WD1, 2026-11-06 — docs/TEAM.md "Who did it") who started a run, once an output is opened: runFromWorkflow carries
//      the run's started_by, runFromBar a bar row's own (a carousel's slides: the first that has one) — the key absent when
//      none; lbItemsOf(r, by) → the LAST Info row "By | daniel · 5 Nov" (who: true), every other row untouched; no `by` / null
//      → the items byte for byte as before; never in a row's cells or on a tile (the views render no person); the hook
//      reads started_by beside RUN_COLS / BAR_COLS (the 42703 fallback; RUN_COLS itself unchanged); HistoryPage's whoRowOf
//   npm run history:ui-golden        (exit 0 = N/N OK)
process.env.TZ = "UTC"; // the day sections and "21:40" are the viewer's local time: pinned for the golden
import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import {
  FILTER_COPY,
  LAYOUT_TITLE,
  LAYOUT_TITLE_PHONE,
  PHONE_HISTORY_COPY,
  lbFacts,
  lbItemsOf,
  phoneRowHref,
  phoneTileFlex,
  ratioWord,
  NO_FILTERS,
  ZIP_CAP,
  arCss,
  boardDaysOf,
  boardMinis,
  filterLabel,
  filterOptions,
  matchesFilters,
  holdUnreadBatches,
  mergeRuns,
  money,
  nextLayout,
  plainError,
  readLayout,
  reelIdOfClip,
  rowCells,
  runFromBar,
  runFromBatch,
  runFromWorkflow,
  sectionsOf,
  statusFromQuery,
  tileFlex,
  weekMeta,
  zipCapToast,
  zipEntriesOf,
  type BarGen,
  type CharacterIndex,
  type HistRun,
  type KidLite,
  type WfGenLite,
  type WfRunLite,
  trashChipOf,
  withTrashed,
} from "@/components/history/historyModel";
import { outputDisplayId, runShortId } from "@/lib/displayIds";
import { storageBase } from "@/lib/brand";
import * as Views from "@/components/history/HistoryViews";
import { costsCsv, costsView, rangeOf, type CostRow } from "@/components/costs/costsModel";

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
const router = { push: () => {}, replace: () => {}, refresh: () => {}, prefetch: () => {}, back: () => {}, forward: () => {} } as unknown as AppRouterInstance;
const withRouter = (el: ReactElement) => h(AppRouterContext.Provider, { value: router }, el);
const txt = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

// ── fixtures ────────────────────────────────────────────────────────────────────────────────────────────────────
const S = "https://storage.realstagram.ai";
const NOW = Date.parse("2026-10-08T21:30:00Z"); // Thursday 8 October
const ELENA = "512a3494-d65d-4f44-a413-a1ff151fae69";
const ISA = "afd2bfe1-2b07-4e35-82e6-a558e58458b5";
const IDX: CharacterIndex = {
  byId: new Map([
    [ELENA, { name: "Elena/Valentine", avatar: `${S}/characters/u/elena/face.jpg` }],
    [ISA, { name: "Isabelle", avatar: null }],
  ]),
  byName: new Map([
    ["elena/valentine", { id: ELENA, name: "Elena/Valentine", avatar: `${S}/characters/u/elena/face.jpg` }],
    ["isabelle", { id: ISA, name: "Isabelle", avatar: null }],
  ]),
};
const FDE5 = "fde5da06-1111-4000-8000-000000000001";
const C1E4 = "c1e4aa00-2222-4000-8000-000000000002";
const DE89 = "de89bb00-3333-4000-8000-000000000003";
const Q41D = "41d2cc00-4444-4000-8000-000000000004";
const OUT = (run: string, i: number) => `${S}/characters/u/c1/videos/${run.slice(0, 4)}-${i}/output_0.mp4`;
const PIC = (i: number) => `${S}/generations/u/41d2/output_${i}.png`;
const wf = (over: Partial<WfRunLite>): WfRunLite => ({
  id: FDE5,
  status: "done",
  workflow_id: "a1b2c3d4-0000-4000-8000-00000000000a",
  workflow_slug: null,
  name: "Wan 3.0 · one call",
  // LT1 repin (2026-11-04): a batch is its item COUNT (phase-bx's computed field item_count) — was the `items` array
  itemCount: null,
  error: null,
  cost: { paidUsd: 0, llmUsd: 0, estimatedUsd: 0 },
  characterId: ELENA,
  created_at: "2026-10-07T21:40:00Z",
  started_at: "2026-10-07T21:40:00Z",
  ...over,
});
const kid = (parent: string, i: number, status: string, error: string | null = null): KidLite => ({ id: `${parent.slice(0, 8)}-kid-${i}`, parent_run_id: parent, item_index: i, status, error });
const gen = (run: string, i: number, status = "completed", url: string | null = OUT(run.slice(0, 8).includes("kid") ? run : run, i)): WfGenLite => ({ id: `g-${run}-${i}`, run_id: run, status, image_urls: url ? [url] : null, error: null, created_at: `2026-10-07T21:${String(41 + (i % 18)).padStart(2, "0")}:00Z`, w: 480, h: 854 });

// fde5: 28 clips, items 5 and 21 failed, $19.84 (the designer's real batch)
const fdeKids = Array.from({ length: 28 }, (_, i) => kid(FDE5, i, i === 4 || i === 20 ? "failed" : "done", i === 4 || i === 20 ? 'Step "video": Ran out of time sending the files; nothing was generated.' : null));
const fdeGens = fdeKids.filter((k) => k.status === "done").map((k) => ({ ...gen(k.id, k.item_index!), image_urls: [OUT(FDE5, k.item_index!)] }));
const fde5 = runFromWorkflow(wf({ itemCount: 28, cost: { paidUsd: 19.6, llmUsd: 0.24 } }), fdeKids, fdeGens, IDX);
// c1e4: running, 1 of 3
const c1e4 = runFromWorkflow(
  wf({ id: C1E4, status: "running", name: "Video · Wan 3.0", workflow_id: null, workflow_slug: "builtin:video", itemCount: 3, cost: { paidUsd: 0.76, llmUsd: 0 }, created_at: "2026-10-08T21:13:00Z", started_at: "2026-10-08T21:13:00Z" }),
  [kid(C1E4, 0, "done"), kid(C1E4, 1, "running")],
  [{ ...gen(`${C1E4.slice(0, 8)}-kid-0`, 0), image_urls: [OUT(C1E4, 0)] }],
  IDX,
);
// de89: a single failed run, nothing spent
const de89 = runFromWorkflow(wf({ id: DE89, status: "failed", name: "Video · Wan 3.0", workflow_id: null, workflow_slug: "builtin:video", error: 'Step "video": Ran out of time sending the files; nothing was generated.', created_at: "2026-10-07T23:10:00Z", started_at: "2026-10-07T23:10:00Z" }), [], [], IDX);
// 41d2: one item, four pictures (Isabelle)
const q41 = runFromWorkflow(
  wf({ id: Q41D, name: "Image · Qwen 2.1", workflow_id: null, workflow_slug: "builtin:image", characterId: ISA, cost: { paidUsd: 0, llmUsd: 0.26 }, created_at: "2026-10-08T16:44:00Z", started_at: "2026-10-08T16:44:00Z" }),
  [],
  [{ id: "g-41d2", run_id: Q41D, status: "completed", image_urls: [PIC(0), PIC(1), PIC(2), PIC(3)], error: null, created_at: "2026-10-08T16:45:00Z", w: 768, h: 1024 }],
  IDX,
);
// an old bar row: a Studio Wan video (2026-09-26), on the key $0.76 + Gemini $0.01
const barMoney = (g: BarGen) => (g.params && (g.params as Record<string, unknown>).wan ? 0.76 + 0.01 : 0.002);
const BAR = "375d7834-aaaa-4bbb-8ccc-000000000001";
const barWan: BarGen = { id: BAR, status: "completed", mode: "video", model: "wan3", params: { wan: true, width: 854, height: 480, characterId: ELENA, job: { characters: [{ name: "Elena/Valentine" }] } }, image_urls: [`${S}/generations/u/${BAR}/output_0.mp4`], error: null, created_at: "2026-10-08T18:05:00Z" };
const bar = runFromBar([barWan], barMoney, IDX);
// an old image row (the removed pipeline, 2026-09-26): a picture 3:4 whatever its size
const IMG = "e58691ca-aaaa-4bbb-8ccc-000000000002";
const oldImg = runFromBar([{ id: IMG, status: "completed", mode: "i2i", model: "raw", params: { width: 1064, height: 1888, gpuSeconds: 4 }, image_urls: [`${S}/generations/u/${IMG}/output_0.png`], error: null, created_at: "2026-09-10T22:34:23Z" }], barMoney, IDX);
// an old Bulk batch (Wan, 2 clips) before its own rows were read
const BB = "bb47bb3b-aaaa-4bbb-8ccc-000000000003";
const batch = runFromBatch({ id: BB, name: "Elena/Valentine · 2 clips", total: 2, status: "done", params: { kind: "wan", characterId: ELENA, character: { name: "Elena/Valentine" } }, created_at: "2026-09-26T06:16:59Z", done: 2, failed: 0, running: 0, thumbs: [`${S}/generations/u/a/output_0.mp4`, `${S}/generations/u/b/output_0.mp4`], atlasUsd: 1.62, analysisUsd: 0.02 }, null, IDX);
const cellsOf = (r: HistRun) => {
  const c = rowCells(r);
  return [c.id, c.workflow, c.character, c.ok, c.bad, c.spent, c.started, c.multi, c.thumbs.length, c.dlTitle];
};

// ── A · the row cells ────────────────────────────────────────────────────────────────────────────────────────────
{
  check("A1 ids: the first 4 hex; an output id by its place; a single output = the run id", [runShortId(FDE5), outputDisplayId({ rowId: "x", picture: false, n: 5 }, { id: FDE5, outputs: 28 }), outputDisplayId({ rowId: "x", picture: true, n: 2 }, { id: Q41D, outputs: 4 }), outputDisplayId({ rowId: "x", picture: false, n: 1 }, { id: DE89, outputs: 1 }), outputDisplayId({ rowId: IMG, picture: true, n: 1 }, null)], ["fde5", "fde5/c-005", "41d2/p-002", "de89", "e586"]);
  check("A2 fde5 (a batch, 2 failed)", cellsOf(fde5), ["fde5", "Wan 3.0 · one call", "Elena/Valentine", "26 finished", "· 2 failed", "$19.84", "21:40", true, 3, "Download all"]);
  check("A3 c1e4 (running): \"1 of 3 finished\", the bar, \"so far\"", [...cellsOf(c1e4), rowCells(c1e4).running, rowCells(c1e4).pct], ["c1e4", "Video · Wan 3.0", "Elena/Valentine", "1 of 3 finished", "", "$0.76 so far", "21:13", true, 3, "Download all", true, "33%"]);
  check("A4 de89 (a single failed run): the error inline, nothing spent → no Spent", cellsOf(de89), ["de89", "Video · Wan 3.0", "Elena/Valentine", "Failed", "· Ran out of time sending the files; nothing was generated.", null, "23:10", false, 1, "Download"]);
  check("A5 … the error links to the run view (Fable's pick of the designer's open point)", rowCells(de89).badHref, `/history/${DE89}`);
  check("A6 the step's key in front of the run's error is dropped", plainError('Step "measure": The clip must be one of your own files on our storage.'), "The clip must be one of your own files on our storage.");
  check("A7 41d2 (four pictures of one item): p-001 … p-004, each its run view", [cellsOf(q41), q41.tiles.map((t) => t.displayId), q41.tiles[2].runHref, Number(q41.tiles[0].ar.toFixed(3))], [["41d2", "Image · Qwen 2.1", "Isabelle", "4 finished", "", "$0.26", "16:44", true, 3, "Download all"], ["41d2/p-001", "41d2/p-002", "41d2/p-003", "41d2/p-004"], `/history/${Q41D}/p-003`, 0.75]);
  check("A8 an old bar row: one run, its system workflow's name, its money (key + app), no run view", [cellsOf(bar), bar.workflowRef, bar.runHref, bar.tiles[0].runHref, Number(bar.tiles[0].ar.toFixed(3))], [["375d", "Video · Wan 3.0 Prime", "Elena/Valentine", "Finished", "", "$0.77", "18:05", false, 1, "Download"], "builtin:video", null, null, 1.779]);
  check("A9 an old image row renders as a picture 3:4 (the removed pipeline: no workflow to open)", [cellsOf(oldImg), oldImg.tiles[0].ar, oldImg.workflowRef], [["e586", "Image · Krea2", null, "Finished", "", "$0.002", "22:34", false, 1, "Download"], 0.75, null]);
  check("A10 an old Bulk batch: one run, its thumbs until its rows are read", [cellsOf(batch), batch.tilesComplete, batch.source], [["bb47", "Video · Wan 3.0 Prime", "Elena/Valentine", "2 finished", "", "$1.64", "06:16", true, 2, "Download all"], false, "batch"]);
  check("A11 fde5's failed tiles: c-005 and c-021, each linking its own run view; the done ones none of that", [fde5.tiles.filter((t) => t.state === "fail").map((t) => [t.displayId, t.runHref, t.error]), fde5.tiles.length], [[["fde5/c-005", `/history/${FDE5}/c-005`, "Ran out of time sending the files; nothing was generated."], ["fde5/c-021", `/history/${FDE5}/c-021`, "Ran out of time sending the files; nothing was generated."]], 28]);
  check("A12 the running batch: the done tile, the working one, the queued place", c1e4.tiles.map((t) => [t.displayId, t.state]), [["c1e4/c-001", "done"], ["c1e4/c-002", "work"], ["c1e4/c-003", "work"]]);
  check("A13 money: sub-cent keeps three digits, zero is never a figure", [money(0.007), money(0.0002), money(0), money(19.84)], ["$0.007", "$0.0002", null, "$19.84"]);
  check("A14 the expanded tiles' flex (130 px rows at the real shape) + the CSS ratio", [tileFlex(9 / 16), tileFlex(16 / 9), tileFlex(3 / 4), arCss(9 / 16)], ["0.5625 1 73px", "1.7778 1 231px", "0.7500 1 98px", "0.5625"]);
  check("A15 the Board's minis: 5 + \"+23\" for fde5, the one for a single", [boardMinis(fde5).minis.length, boardMinis(fde5).more, boardMinis(de89).minis.length, boardMinis(de89).more], [5, "+23", 1, null]);
  const stale = runFromBatch({ id: "44645a6b-aaaa-4bbb-8ccc-000000000004", name: null, total: 4, status: "running", params: { mp: 1 }, created_at: "2026-09-10T11:17:24Z", done: 4, failed: 0, running: 0, thumbs: [] }, null, IDX);
  const wanLive = runFromBatch({ id: "aaaa6b00-aaaa-4bbb-8ccc-000000000005", name: null, total: 4, status: "running", params: { kind: "wan" }, created_at: "2026-10-08T11:17:24Z", done: 1, failed: 0, running: 1, thumbs: [] }, null, IDX);
  const pausedRun = runFromWorkflow(wf({ id: "44645a6b-aaaa-4bbb-8ccc-000000000007", status: "paused", name: "Wan 3.0 · one call", created_at: "2026-10-11T21:15:21Z", started_at: "2026-10-11T21:15:22Z" }), [], [], IDX);
  check("A16b a paused workflow run (before its paid step) is not live — its own word, never under Running (Daniel, 2026-10-13)", [pausedRun.live, pausedRun.paused, rowCells(pausedRun).ok, rowCells(pausedRun).running], [false, true, "Paused", false]);
  check("A16 a batch of a removed pipeline left \"running\" is not running (Krea2 · 4 of 4); a Wan batch with a row working is", [stale.live, rowCells(stale).ok, wanLive.live, rowCells(wanLive).ok], [false, "4 finished", true, "1 of 4 finished"]);
}

// ── B · sections + the title row ───────────────────────────────────────────────────────────────────────────────
const merged = mergeRuns([{ runs: [fde5, c1e4, de89, q41], more: false }, { runs: [bar, oldImg], more: false }, { runs: [batch], more: false }]).runs;
{
  check("B1 one list, newest first", merged.map((r) => r.short), ["c1e4", "375d", "41d2", "de89", "fde5", "bb47", "e586"]);
  const secs = sectionsOf(merged, NOW);
  check("B2 Running first, then each day (\"Today\" + the long day · runs · spent; no spent part at $0)", secs.map((s) => [s.label, s.meta, s.runs.map((r) => r.short)]), [
    ["Running", "1 run · started 21:13", ["c1e4"]],
    ["Today", "Thursday 8 October · 2 runs · $1.03 spent", ["375d", "41d2"]],
    ["Yesterday", "Wednesday 7 October · 2 runs · $19.84 spent", ["de89", "fde5"]],
    ["26 September", "Saturday 26 September · 1 run · $1.64 spent", ["bb47"]],
    ["10 September", "Thursday 10 September · 1 run · $0.002 spent", ["e586"]],
  ]);
  check("B3 a day within the week reads its weekday", sectionsOf([{ ...bar, at: "2026-10-05T10:00:00Z" }], NOW).map((s) => [s.label, s.meta]), [["Monday", "Monday 5 October · 1 run · $0.77 spent"]]);
  check("B4 a day of nothing spent: no \"$0.00\", no spent part", sectionsOf([de89], NOW)[0].meta, "Wednesday 7 October · 1 run");
  check("B5 the title row's week (the last 7 days, today in)", weekMeta(merged, NOW), "5 runs this week · $21.63 spent");
  check("B6 … nothing spent: the count alone", weekMeta([de89], NOW), "1 run this week");
  check("B7 the Board's days (the running run in its own day): \"8 October · 3 runs · $1.79\"", boardDaysOf(merged, NOW).map((d) => [d.label, d.meta, d.runs.length]), [
    ["Today", "8 October · 3 runs · $1.79", 3],
    ["Yesterday", "7 October · 2 runs · $19.84", 2],
    ["26 September", "26 September · 1 run · $1.64", 1],
    ["10 September", "10 September · 1 run · $0.002", 1],
  ]);
  const cut = mergeRuns([{ runs: [fde5, de89], more: true }, { runs: [bar, oldImg], more: false }]);
  check("B8 a source with more pages cuts the list at its oldest (nothing older shows out of order)", [cut.runs.map((r) => r.short), cut.more], [["375d", "de89", "fde5"], true]);
  // OP11 (2026-12-08): an old batch's figures are read only once the list reaches it
  const shorts = (x: { runs: { short: string }[] }) => x.runs.map((r) => r.short);
  const none = holdUnreadBatches(merged, new Set());
  check("B9 OP11 a batch not read yet: the list stops just before it, and it is the one to read", [shorts(none), none.want], [["c1e4", "375d", "41d2", "de89", "fde5"], [batch.id]]);
  const all = holdUnreadBatches(merged, new Set([batch.id]));
  check("B10 OP11 its figures in: the whole list, nothing to read", [shorts(all), all.want], [merged.map((r) => r.short), []]);
  const noBatch = holdUnreadBatches([fde5, de89, bar], new Set());
  check("B11 OP11 a list that has not reached a batch: unchanged, nothing read (the first screen of an account whose batches are old)", [shorts(noBatch), noBatch.want], [["fde5", "de89", "375d"], []]);
  const b2 = { ...batch, id: "b2-newer", short: "b2nw", at: "2026-10-08T09:00:00Z" };
  const two = holdUnreadBatches([c1e4, b2, bar, batch, oldImg], new Set([batch.id]));
  check("B12 OP11 two batches, the newer unread: cut at the newer, only it to read", [shorts(two), two.want], [["c1e4"], ["b2-newer"]]);
  const both = holdUnreadBatches([c1e4, b2, bar, batch, oldImg], new Set());
  check("B13 OP11 both unread: cut at the newest, both read in one go (newest first)", [shorts(both), both.want], [["c1e4"], ["b2-newer", batch.id]]);
  const hookSrc = (await import("node:fs")).readFileSync("src/components/history/useHistoryRuns.ts", "utf8");
  const readSrc = (await import("node:fs")).readFileSync("src/lib/history/read.ts", "utf8");
  check("B14 OP11 the hook: the batches' own rows on a read, their aggregates only for the held list's `want` (and a refresh of those shown)", [
    /readHistoryPage\(sb, k, keepSettled \? prev\.wf : null, full \|\| batchLive\.current\)/.test(hookSrc) && /batches \? fetchBatchList\(sb, PAGE\.batches \* k\)/.test(readSrc), // OP11 repin: the readers in lib/history/read.ts
    /return holdUnreadBatches\(merged, new Set\(Object\.keys\(aggs\)\)\);/.test(hookSrc),
    /void aggsOf\(want\)/.test(hookSrc),
    /filter\(\(id\) => id in aggsRef\.current\)/.test(hookSrc),
    hookSrc.includes("fetchBatchAggs"),
  ], [true, true, true, true, false]);
  const BA = await import("@/components/history/batchAggs");
  const fig = { done: 3, failed: 1, running: 0, thumbs: ["https://x/1.png"], atlasUsd: 0.5, analysisUsd: 0, images: 0, swapUsd: 0, slides: 0 };
  const row = { id: "b1", name: "n", total: 4, status: "done", params: null, created_at: "2026-10-01T00:00:00Z" };
  check("B15 OP11 withAgg: a row with its figures shows them; without, the empty ones (never undefined)", [
    (({ done, failed, thumbs }) => [done, failed, thumbs])(BA.withAgg(row, fig)),
    (({ done, failed, running, thumbs }) => [done, failed, running, thumbs])(BA.withAgg(row, undefined)),
  ], [[3, 1, ["https://x/1.png"]], [0, 0, 0, []]]);
  const answered = BA.aggsFor(["b1", "b-empty"], new Map([["b1", fig]]));
  check("B16 OP11 aggsFor: every asked id answered — a batch with no rows gets the empty figures (else History waits at it for good)", [[...answered.keys()], answered.get("b1")?.done, answered.get("b-empty")?.done], [["b1", "b-empty"], 3, 0]);
  check("B17 OP11 the hook draws each batch WITH its figures, and the read MERGES into the figures it has (replacing would drop asked ones for good)", [
    hookSrc.includes("runFromBatch(withAgg(b, aggs[b.id]) as unknown as BatchLite"),
    /void aggsOf\(want\)\s*\.then\(\(got\) => alive\.current && setAggs\(\(prev\) => \(\{ \.\.\.prev, \.\.\.Object\.fromEntries\(got\) \}\)\)\)/.test(hookSrc),
    /const got = await aggsOf\(shown\);\s*if \(alive\.current\) setAggs\(\(prev\) => \(\{ \.\.\.prev, \.\.\.Object\.fromEntries\(got\) \}\)\);/.test(hookSrc),
    /return aggsFor\(ids, aggregateGens\(gens\)\);/.test((await import("node:fs")).readFileSync("src/components/history/batchAggs.ts", "utf8")),
    /\}, \[wantKey, aggTry\]\);/.test(hookSrc),
  ], [true, true, true, true, true]);
  check("B18 OP11 the retry's two flags: a failed aggregates read marks it, the next good History read clears the mark and asks again", [
    /\.catch\(\(e: unknown\) => \{\s*for \(const id of want\) askedAggs\.current\.delete\(id\);\s*aggFailed\.current = true;/.test(hookSrc),
    /setError\(null\);\s*if \(aggFailed\.current\) \{\s*aggFailed\.current = false;\s*setAggTry\(\(n\) => n \+ 1\);/.test(hookSrc),
  ], [true, true]);
}

// ── C · the three layouts, rendered ────────────────────────────────────────────────────────────────────────────
{
  const a: Views.ViewActions = { expanded: new Set([FDE5]), copied: null, onToggle: () => {}, onCopy: () => {}, onDownload: () => {}, onOpenTile: () => {} };
  const secs = sectionsOf(merged, NOW);
  const list = renderToStaticMarkup(withRouter(h(Views.HistoryList, { sections: secs, a })));
  check("C1 List: the head row (Run · Character · Result · Spent · Started), one row per run", [txt(list.slice(list.indexOf('class="hh-head"') + 16, list.indexOf("</div>", list.indexOf('class="hh-head"')))), count(list, 'class="hh-row'), count(list, 'class="hh-sec"')], ["Run Character Result Spent Started", 7, 5]);
  check("C2 the section heads' words", [list.includes("Running</span><span class=\"m\">1 run · started 21:13"), list.includes("Today</span><span class=\"m\">Thursday 8 October · 2 runs · $1.03 spent")], [true, true]);
  check("C3 a chevron on the multi-output runs only (fde5 open: rotated)", [count(list, 'class="hh-chev'), count(list, 'class="hh-chev open"'), count(list, 'aria-expanded="true"')], [4, 1, 1]);
  check("C4 fde5 open: its 28 outputs as flush 130 px tiles + the filler", [count(list, 'class="hh-out '), count(list, 'class="hh-fill"'), list.includes('style="flex:0.5621 1 73px;aspect-ratio:0.5621"')], [28, 1, true]);
  check("C5 \"Failed\" on a failed tile = a link to its run view, titled \"See what went wrong\"", [count(list, `<a class="hh-failed" title="See what went wrong" href="/history/${FDE5}/c-005">Failed</a>`), count(list, `href="/history/${FDE5}/c-021">Failed</a>`)], [1, 1]);
  check("C6 de89's error inline, in red, linked to its run view", list.includes(`<a class="bad" title="See what went wrong" href="/history/${DE89}">· Ran out of time sending the files; nothing was generated.</a>`), true);
  check("C7 the actions: Copy run id, Download / Download all; no workflow link (its slot an empty placeholder on every row)", [count(list, 'title="Copy run id fde5"'), count(list, 'title="Download all"'), count(list, 'title="Download"'), count(list, 'href="/workflows/'), count(list, 'class="hh-ib off"')], [1, 4, 3, 0, 7]);
  check("C8 a zero spend is never shown: de89's Spent cell is empty", list.includes('data-run="de89" data-source="run"><div class="hh-row"') && /data-run="de89"[\s\S]*?<span class="hh-spent num"><\/span>/.test(list), true);
  check("C9 the running row: \"1 of 3 finished\" + the 2 px bar at 33%", [list.includes('<span class="ok">1 of 3 finished</span>'), list.includes('<div class="hh-bar"><i style="width:33%"></i></div>'), list.includes("$0.76 so far")], [true, true, true]);
  const copied = renderToStaticMarkup(withRouter(h(Views.HistoryList, { sections: secs, a: { ...a, copied: "fde5" } })));
  check("C10 Copy id → the tick + \"Copied\" as its title", [copied.includes('title="Copied"'), copied.includes(Views.ICON.check)], [true, true]);
  const board = renderToStaticMarkup(withRouter(h(Views.HistoryBoard, { days: boardDaysOf(merged, NOW), a })));
  check("C11 Board: a column per day, a card per run, the heads", [count(board, 'class="hh-col"'), count(board, 'class="hh-card'), board.includes('<span class="l">Today</span><span class="m">8 October · 3 runs · $1.79</span>')], [4, 7, true]);
  check("C12 an opened card (fde5): Copy id · Download all; \"+23\" after five minis", [board.includes('class="hh-card open"'), txt(board.slice(board.indexOf('class="btns"') + 13, board.indexOf("</div>", board.indexOf('class="btns"')) + 6)), board.includes('<span class="more">+23</span>')], [true, "Copy id Download all", true]);
  const strips = renderToStaticMarkup(withRouter(h(Views.HistoryStrips, { sections: secs, a: { ...a, expanded: new Set<string>() } })));
  check("C13 Strips: a row per run, every output a 150 px tile, the failed ones linked (3 tiles + de89's error line)", [count(strips, 'class="hh-srow"'), count(strips, 'class="hh-stile '), count(strips, 'title="See what went wrong" href="/history/')], [7, 28 + 3 + 1 + 4 + 1 + 1 + 2, 4]);
  check("C14 an old bar row's failed tile: the word alone (no run view to open)", (() => {
    const failedBar = runFromBar([{ ...barWan, id: "aaaa0000-1111-4000-8000-000000000009", status: "failed", image_urls: null, error: "the key was refused" }], barMoney, IDX);
    const html = renderToStaticMarkup(withRouter(h(Views.HistoryStrips, { sections: sectionsOf([failedBar], NOW), a })));
    return [html.includes('<span class="hh-failed plain" title="the key was refused">Failed</span>'), rowCells(failedBar).bad, rowCells(failedBar).badHref];
  })(), [true, "· the key was refused", null]);
}

// ── D · filters, the layout icon, Download all ─────────────────────────────────────────────────────────────────
{
  const o = filterOptions(merged);
  // WL1 (2026-11-04): a run keeps its snapshot's name (c1e4, de89: "Video · Wan 3.0"); an old bar row / batch is named by today's built-in ("Video · Wan 3.0 Prime")
  check("D1 the workflow options (most runs first)", o.workflows.map((w) => [w.label, w.count]), [["Video · Wan 3.0", 2], ["Video · Wan 3.0 Prime", 2], ["Image · Krea2", 1], ["Image · Qwen 2.1", 1], ["Wan 3.0 · one call", 1]]);
  check("D2 the character options", o.characters.map((c) => [c.label, c.count]), [["Elena/Valentine", 5], ["Isabelle", 1]]);
  check("D3 ?status=running preselects Running; junk is none", [statusFromQuery("running"), statusFromQuery("nope"), statusFromQuery(null)], ["running", null, null]);
  check("D4 Running / Failed / Finished", [merged.filter((r) => matchesFilters(r, { ...NO_FILTERS, status: "running" })).map((r) => r.short), merged.filter((r) => matchesFilters(r, { ...NO_FILTERS, status: "failed" })).map((r) => r.short), merged.filter((r) => matchesFilters(r, { ...NO_FILTERS, status: "finished" })).length], [["c1e4"], ["de89", "fde5"], 5]);
  check("D5 a workflow + a character together", merged.filter((r) => matchesFilters(r, { workflow: "Video · Wan 3.0", character: ELENA, status: null })).map((r) => r.short), ["c1e4", "de89"]);
  check("D6 the buttons' words: \"Any …\" until picked", [filterLabel("workflow", NO_FILTERS, merged), filterLabel("character", { ...NO_FILTERS, character: ISA }, merged), filterLabel("status", { ...NO_FILTERS, status: "failed" }, merged), FILTER_COPY.status], ["Any workflow", "Isabelle", "Failed", "Any status"]);
  check("D7 one icon cycles List → Board → Strips → List; junk stored = List", [nextLayout("list"), nextLayout("board"), nextLayout("strips"), readLayout("strips"), readLayout("cards"), LAYOUT_TITLE.list], ["board", "strips", "list", "strips", "list", "List · click for Board"]);
  const big = { ...fde5, tiles: Array.from({ length: 63 }, (_, i) => ({ ...fde5.tiles[0], key: `k${i}`, displayId: `fde5/c-${String(i + 1).padStart(3, "0")}` })) };
  const z = zipEntriesOf(big);
  check("D8 Download all: the first 50 originals, named by the export pattern (number, character, output id — E3's exportNames), with the toast past the cap", [ZIP_CAP, z.files.length, z.of, z.files[0].name, zipCapToast(z.of).title], [50, 50, 63, "01_elena-valentine_fde5-c-001.mp4", "Downloading the first 50 of 63"]);
  check("D9 a run under the cap: every done output", [zipEntriesOf(fde5).files.length, zipEntriesOf(fde5).of], [26, 26]);
}

// ── E · Costs ──────────────────────────────────────────────────────────────────────────────────────────────────
{
  const row = (o: Partial<CostRow>): CostRow => ({ id: "r", at: "2026-10-07T21:40:00Z", keyUsd: 0, appUsd: 0, workflow: "Video · Wan 3.0", workflowRef: "builtin:video", characterId: ELENA, character: "Elena/Valentine", avatar: null, thumb: null, group: "g", video: true, wan: null, ...o });
  const wanRow = (i: number, at: string, group: string, wf = "Wan 3.0 · one call") => row({ id: `w${i}`, at, keyUsd: 0.765, appUsd: 0.007, workflow: wf, group, wan: { seconds: 12.5, analysisUsd: 0.007 } });
  const L: CostRow[] = [
    ...Array.from({ length: 26 }, (_, i) => wanRow(i, "2026-10-07T21:40:00Z", FDE5)),
    wanRow(90, "2026-10-08T18:05:00Z", "375d"),
    row({ id: "q1", at: "2026-10-08T16:44:00Z", appUsd: 0.26, keyUsd: 0, workflow: "Image · Qwen 2.1", workflowRef: "builtin:image", characterId: ISA, character: "Isabelle", video: false, group: Q41D }),
    row({ id: "old", at: "2026-09-20T10:00:00Z", keyUsd: 5 }), // before the week and the month: not counted
  ];
  const v = costsView(L, "week", NOW, { usd: 16.34, last4: "f00d" });
  check("E1 the range words: the last 7 days / this month so far", [rangeOf("week", NOW).label, rangeOf("month", NOW).label, v.label, rangeOf("week", Date.parse("2026-10-03T12:00:00Z")).label], ["2 – 8 October", "October so far", "2 – 8 October", "27 September – 3 October"]);
  check("E2 the three stats' strings (the words follow the numbers)", v.stats.map((s) => [s.label, s.value, s.mask ?? null, s.sub]), [
    // PK1 (2026-10-30): every cost is on the user's own keys — the split names each provider (the Wan rows' Gemini on
    // OpenRouter, the swap's GPU on RunPod)
    ["This week", "$21.10", null, "$20.66 Atlas Cloud · $0.19 OpenRouter · $0.26 RunPod"],
    // PV1 (2026-10-30): the key named by its provider
    ["Left on your Atlas Cloud key", "$16.34", "····f00d", "About 21 more Wan videos at this week’s rate"],
    ["One Wan video", "$0.77", null, "12.5 s on average at $0.0612 / s · Gemini adds about $0.007"],
  ]);
  check("E3 no Top up anywhere (D13)", JSON.stringify(v).includes("Top up"), false);
  check("E4 hidden at zero: no key → that stat goes; nothing spent → no \"$0.00\" stat, no Wan stat", [costsView(L, "week", NOW, null).stats.map((s) => s.id), costsView([], "week", NOW, null).stats, JSON.stringify(costsView([], "week", NOW, null)).includes("$0.00")], [["total", "wan"], [], false]);
  check("E5 a key with balance but no Wan video this week: the balance, no \"N more\" line", costsView([row({ id: "x", at: "2026-10-08T10:00:00Z", appUsd: 0.26, keyUsd: 0, wan: null })], "week", NOW, { usd: 3, last4: "abcd" }).stats.map((s) => [s.id, s.sub]), [["total", "$0.26 RunPod"], ["key", null]]);
  check("E6 By day: 7 square bars, today in ink, values above (none on a day of nothing), max 170 px", v.days.map((d) => [d.label, d.value, d.h, d.today]), [
    ["Fri 2", null, 0, false],
    ["Sat 3", null, 0, false],
    ["Sun 4", null, 0, false],
    ["Mon 5", null, 0, false],
    ["Tue 6", null, 0, false],
    ["Wed 7", "$20.07", 170, false],
    ["Today", "$1.03", 9, true],
  ]);
  check("E7 the peak's run", v.peak, "Wednesday’s peak is run fde5: 26 clips, $20.07");
  check("E8 By workflow: name · value · bar · share (the name plain text, no link)", v.byWorkflow.map((r) => [r.name, r.value, r.pct, r.share, r.href]), [["Wan 3.0 · one call", "$20.84", "100.0%", "99%", null], ["Image · Qwen 2.1", "$0.26", "1.2%", "1%", null]]);
  check("E9 By character (rows link to the character)", v.byCharacter.map((r) => [r.name, r.value, r.share, r.href]), [["Elena/Valentine", "$20.84", "99%", `/characters/${ELENA}`], ["Isabelle", "$0.26", "1%", `/characters/${ISA}`]]);
  const m = costsView(L, "month", NOW, { usd: 16.34, last4: "f00d" });
  check("E10 Month: \"This month\", a bar per day so far, \"at this month’s rate\"", [m.stats[0].label, m.days.length, m.days[0].label, m.days[7].label, m.stats[1].sub], ["This month", 8, "1", "Today", "About 21 more Wan videos at this month’s rate"]);
  const csv = costsCsv(L, "week", NOW);
  check("E11 the CSV: its name, the header, one line per row of the range", [csv.name, csv.text.split("\n")[0], csv.text.trim().split("\n").length, csv.text.split("\n")[1]], ["costs-2026-10-02-to-2026-10-08.csv", "date,time,id,workflow,character,atlas_usd,openrouter_usd,runpod_usd", 29, "2026-10-08,18:05,w90,Wan 3.0 · one call,Elena/Valentine,0.7650,0.0070,0.0000"]);
}

// ── F · the Panel lightbox's items (U1) + the phone (design/handoff-phone-2026-10-12 CHANGES §4 "History", "Costs") ──
{
  const items = lbItemsOf(fde5);
  check("F1 the lightbox's items: the done outputs, their ids, the workflow's name, the shape, Info, no link", [items.length, items[0].id, items[0].name, items[0].ratio, items[0].info.map((r) => `${r.label}=${r.value}`), items[0].link, items[0].file.type], [26, "fde5/c-001", "Wan 3.0 · one call", "9:16", ["Run=fde5", "Date=7 Oct", "Output=9:16", "Length=—", "File=output_0.mp4"], null, "MP4"]);
  // PV1 (2026-10-30): a tile names who served its row (generations.endpoint) in the details — never on the tile itself
  const wanRun = runFromWorkflow(wf({ id: "aaaa0000-5555-4000-8000-00000000000a" }), [], [{ ...gen("aaaa0000-5555-4000-8000-00000000000a", 1), endpoint: "atlas" }], IDX);
  const swapRun = runFromBar([{ ...barWan, id: "aaaa0000-6666-4000-8000-000000000006", mode: "swap", model: "qwen21-bfs", endpoint: "runpod", params: { swap: { batch: 1 } }, image_urls: [`${S}/characters/u/c1/swaps/x/output_0.png`] }], barMoney, IDX);
  check("F1b PV1 the details' Provider: a model row (endpoint atlas) → Atlas Cloud, a swap (runpod) → RunPod; a row read without its endpoint → no row",
    [lbItemsOf(wanRun)[0].info.find((r) => r.label === "Provider")?.value, lbItemsOf(swapRun)[0].info.find((r) => r.label === "Provider")?.value, items[0].info.some((r) => r.label === "Provider"), wanRun.tiles[0].provider, "provider" in fde5.tiles[0]],
    ["Atlas Cloud", "RunPod", false, "atlas", false]);
  check("F2 the phone details sheet's facts line (no zero part)", [lbFacts(fde5), lbFacts(bar), lbFacts({ ...fde5, failed: 0, spentUsd: 0 })], ["7 Oct · 26 finished · 2 failed · $19.84 spent · run fde5", "8 Oct · Video · Wan 3.0 Prime", "7 Oct · 26 finished · run fde5"]);
  check("F3 shapes in words", [ratioWord(9 / 16), ratioWord(0.562), ratioWord(16 / 9), ratioWord(0.75), ratioWord(1), ratioWord(0.6)], ["9:16", "9:16", "16:9", "3:4", "1:1", "3:5"]);
  check("F4 the phone's layout titles (tap)", [LAYOUT_TITLE_PHONE.list, LAYOUT_TITLE_PHONE.board, LAYOUT_TITLE_PHONE.strips], ["List · tap for Board", "Board · tap for Strips", "Strips · tap for List"]);
  check("F5 a single failed workflow run is a link to its run view; the rest toggle (an old failed row too: no run view)", [phoneRowHref(de89), phoneRowHref(fde5), phoneRowHref(bar), phoneRowHref(runFromBar([{ ...barWan, status: "failed", image_urls: null }], barMoney, IDX))], [`/history/${DE89}`, null, null, null]);
  check("F6 the phone's expanded tiles grow from a 116 px basis", [phoneTileFlex(9 / 16), phoneTileFlex(16 / 9)], ["0.5625 1 65px", "1.7778 1 206px"]);
  const a: Views.ViewActions = { expanded: new Set([FDE5, BAR]), copied: null, onToggle: () => {}, onCopy: () => {}, onDownload: () => {}, onOpenTile: () => {} };
  const secs = sectionsOf(merged, NOW);
  const list = renderToStaticMarkup(withRouter(h(Views.PhoneHistoryList, { sections: secs, a })));
  check("F7 phone List: section heads, a row per run (de89 a link), three lines, no 2 px bar (counts only)", [count(list, 'class="hp-sec"'), count(list, 'class="hp-row"'), count(list, `<a class="hp-row" title="See what went wrong" href="/history/${DE89}">`), count(list, 'class="hp-lines"'), count(list, "hh-bar"), list.includes('<span class="ok">1 of 3 finished</span>'), list.includes('$0.76 so far')], [5, 7, 1, 7, 0, true, true]);
  check("F8 an opened row: the tiles + Copy id · Download / Download all (44 px buttons); a single finished run opens too (375d: Download), fde5 Download all", [count(list, 'class="hp-open"'), txt(list.slice(list.indexOf('class="hp-acts"'), list.indexOf("</div>", list.indexOf('class="hp-acts"')))), count(list, 'data-act="download">Download<'), count(list, 'data-act="download">Download all<')], [2, 'class="hp-acts"> Copy id Download', 1, 1]);
  check("F9 a failed tile = a link over the whole tile, its aria-label the output id", [count(list, `aria-label="See what went wrong · fde5/c-005"`), list.includes(`<a class="hp-fail" style="padding:0 0 6px 7px" title="See what went wrong" aria-label="See what went wrong · fde5/c-021" href="/history/${FDE5}/c-021"><span>Failed</span></a>`)], [1, true]);
  check("F10 the 92 × 52 thumb box, thumbs 52 tall", [count(list, 'class="hp-thumbs"'), list.includes("height:52px")], [7, true]);
  const board = renderToStaticMarkup(withRouter(h(Views.PhoneHistoryBoard, { days: boardDaysOf(merged, NOW), a })));
  check("F11 phone Board: day columns (300 px, snapping, in CSS) side by side; cards; de89's a link; an opened card (375d, the first): Copy id · Download", [count(board, 'class="hp-col"'), count(board, 'class="hp-card"'), count(board, `<a class="hp-card" title="See what went wrong" href="/history/${DE89}">`), txt(board.slice(board.indexOf('class="hp-acts board"'), board.indexOf("</div>", board.indexOf('class="hp-acts board"'))))], [4, 7, 1, 'class="hp-acts board"> Copy id Download']);
  const strips = renderToStaticMarkup(withRouter(h(Views.PhoneHistoryStrips, { sections: secs, a: { ...a, copied: "fde5" } })));
  check("F12 phone Strips: the facts above, only Copy id (44 × 44, \"Copy run id …\" / \"Copied\"), 150 px tiles", [count(strips, 'class="hp-srow"'), count(strips, 'class="hp-copy"'), count(strips, 'aria-label="Copied"'), count(strips, 'aria-label="Copy run id c1e4"'), count(strips, 'class="hp-stile '), count(strips, 'data-act="download"')], [7, 7, 1, 1, 40, 0]);
  check("F13 the phone's strings", [PHONE_HISTORY_COPY.failLabel("fde5/c-005"), PHONE_HISTORY_COPY.copyRun("fde5"), PHONE_HISTORY_COPY.downloadAll], ["See what went wrong · fde5/c-005", "Copy run id fde5", "Download all"]);
  // Costs on the phone: the bars at most 130 px (desktop 170)
  const L: CostRow[] = [
    { id: "a", at: "2026-10-07T21:40:00Z", keyUsd: 20, appUsd: 0, workflow: "W", workflowRef: null, characterId: null, character: null, avatar: null, thumb: null, group: "g", video: true, wan: null },
    { id: "b", at: "2026-10-08T10:00:00Z", keyUsd: 5, appUsd: 0, workflow: "W", workflowRef: null, characterId: null, character: null, avatar: null, thumb: null, group: "h", video: true, wan: null },
  ];
  check("F14 phone Costs: bars ≤ 130 px", costsView(L, "week", NOW, null, { barMax: 130 }).days.slice(5).map((d) => d.h), [130, 33]);
}

// ── PG the run view's live steps (PG1) ─────────────────────────────────────────────────────────────────────────────
{
  const RV = await import("@/components/history/run/runViewModel");
  const SL = await import("@/components/history/run/StepLive");
  const StepLive = (SL as unknown as { StepLive?: unknown; default?: { StepLive: unknown } }).StepLive ?? (SL as unknown as { default: { StepLive: unknown } }).default.StepLive;
  const sv = (o: Record<string, unknown>) => ({ key: "k", kind: "script", title: "t", status: "done", attempt: 1, mapIndex: null, generationId: null, generationIds: null, usd: 0, error: null, startedAt: "2026-10-19T10:00:00Z", finishedAt: "2026-10-19T10:00:01Z", outputs: null, ...o });
  const GID = "a1b20000-0000-4000-8000-0000000000aa";
  const P42 = { phase: "sampling", stage: 2, stages: 3, step: 2, stage_steps: 40, steps_done: 42, steps_total: 80, pct: 42, elapsed: 48 };
  const steps = [
    sv({ key: "who", kind: "character" }),
    sv({ key: "swap", kind: "gpu", status: "running", finishedAt: null, generationId: GID }),
    sv({ key: "edit", kind: "model", status: "running", finishedAt: null }),
    ...Array.from({ length: 8 }, (_, i) => sv({ key: "edit", kind: "model", status: i < 3 ? "done" : i === 3 ? "running" : "pending", mapIndex: i, finishedAt: i < 3 ? "2026-10-19T10:00:20Z" : null })),
    sv({ key: "video", kind: "model", status: "running", finishedAt: null }),
  ];
  const NOWR = Date.parse("2026-10-19T10:00:48Z");
  const live = RV.stepRows({ def: null }, { steps: steps as never, status: "running" }, {}, NOWR, { [GID]: P42 as never }).rows;
  check("PG the Steps while it runs: gpu → \"42 %\" beside 0:48; the carousel's edit → \"3 of 8\"; a Wan step → its clock only; a done step nothing", live.map((r) => [r.key, r.time, r.live?.text ?? null, r.live?.pct ?? null]), [
    ["who", "1 s", null, null], ["swap", "0:48", "42 %", 42], ["edit", "0:48", "3 of 8", 38], ["video", "0:48", null, null],
  ]);
  check("PG a finished item: no live part anywhere", RV.stepRows({ def: null }, { steps: steps.map((x) => ({ ...x, status: "done", finishedAt: "2026-10-19T10:01:00Z" })) as never, status: "done" }, {}, NOWR, { [GID]: P42 as never }).rows.map((r) => r.live), [null, null, null, null]);
  const html = renderToStaticMarkup(h(StepLive as never, { live: live[1].live } as never));
  check("PG the row's markup: the mono \"42 %\" (.pg) + the 2 px bar (ink on edge) at 42", [/^<span class="pg" data-live="42 %">42 %<\/span><span class="pg-bar" role="progressbar"[^>]*aria-valuenow="42"[^>]*><span style="width:42%"><\/span><\/span>$/.test(html), count(html, "media")], [true, 0]);
}

// ── OS (slice OS1): Open in the Studio ──────────────────────────────────────────────────────────────────────────────
{
  const { readFileSync } = await import("node:fs");
  const fx = (f: string) => JSON.parse(readFileSync(`scripts/fixtures/studio/${f}`, "utf8")) as BarGen;
  const qw = fx("qwen-swap.row.json");
  const wb = fx("wan-bar.row.json");
  const swapRun = runFromBar([qw], barMoney, IDX);
  const wanBar = runFromBar([wb], barMoney, IDX);
  check("OS a finished one-off Image run (41d2) opens by its run id; a batch (fde5, c1e4), a failed run with nothing made (de89), an old image row, a bar row without what was sent (375d) do not; the REAL Qwen swap row and Wan bar row do (by the row's id)", [
    q41.studio?.href, [fde5.studio, c1e4.studio, de89.studio, oldImg.studio, bar.studio], swapRun.studio?.href, wanBar.studio?.href,
  ], [`/studio?from=${Q41D}&kind=image`, [null, null, null, null, null], `/studio?from=${qw.id}&kind=image`, `/studio?from=${wb.id}&kind=video`]); // OS2 REPIN (2026-12-03): today's Studio by ?from= (the old /studio/image · /studio/wan are gone)
  check("OS the lightbox items carry it (each output of the run)", [lbItemsOf(swapRun).map((x) => x.studio?.href), lbItemsOf(q41).length, lbItemsOf(q41).every((x) => x.studio?.href === q41.studio?.href)], [[`/studio?from=${qw.id}&kind=image`, `/studio?from=${qw.id}&kind=image`], 4, true]);
  const a: Views.ViewActions = { expanded: new Set([swapRun.id]), copied: null, onToggle: () => {}, onCopy: () => {}, onDownload: () => {}, onOpenTile: () => {} };
  const secs = sectionsOf([swapRun, q41, fde5], NOW);
  const list = renderToStaticMarkup(withRouter(h(Views.HistoryList, { sections: secs, a })));
  check("OS the List: a 28 px sliders action after Open workflow (titled with its hint) on the runs it opens; an empty place on the others (the column keeps its width)", [
    count(list, 'data-act="studio"'), new RegExp(`<a class="hh-ib" title="Open in Studio — Opens Character swap[^"]*" aria-label="Open in Studio" data-act="studio" href="/studio\\?from=${qw.id}&amp;kind=image">`).test(list) || list.includes(`href="/studio?from=${qw.id}&amp;kind=image"`), count(list, 'class="hh-ib nost"'),
  ], [2, true, 1]);
  const board = renderToStaticMarkup(withRouter(h(Views.HistoryBoard, { days: boardDaysOf([swapRun, fde5], NOW), a })));
  check("OS the Board: an opened card's buttons end with Studio", [count(board, 'data-act="studio"'), /data-act="studio"[^>]*>Studio</.test(board)], [1, true]);
  const phone = renderToStaticMarkup(withRouter(h(Views.PhoneHistoryList, { sections: secs, a })));
  check("OS the phone: an opened row's 44 px `Open in the Studio` under its actions (no Open workflow among them)", [count(phone, 'class="hp-studio"'), /class="hp-studio"[\s\S]*?data-act="studio"[^>]*>[\s\S]*?Open in Studio</.test(phone) /* OS2 REPIN: the label "Open in Studio" */, count(phone, 'class="hp-ab"')], [1, true, 3]);
  const rv = readFileSync("src/components/history/run/RunView.tsx", "utf8");
  check("OS the run view: the item's `Open in the Studio` (desktop's bar + the phone's row) for a finished item of a built-in the Studio makes, by the item's own run", [
    // BP9 repin (2026-11-26): a Blueprints try's item opens in Blueprints first (its note), else the Studio's target
    /const studio = bpOpen \?\? \(it && it\.status === "done" \? studioTargetOfRun\(\{ id: it\.runId, slug: m\.ref, batch: false \}\) : null\);/.test(rv), (rv.match(/data-rv="studio"/g) ?? []).length,
    (rv.match(/\{studio\.label \?\? OPEN_COPY\.row\}/g) ?? []).length,
  ], [true, 2, 2]);
}

// ── TR (slice AR5): "in Trash" ─────────────────────────────────────────────────────────────────────────────────────
{
  const TRASHED = new Set([BAR, "g-41d2", fdeGens[0].id, fdeGens[3].id, "not-in-history"]);
  const barT = withTrashed(bar, [BAR], TRASHED);
  const q41T = withTrashed(q41, ["g-41d2"], TRASHED);
  const fdeT = withTrashed(fde5, fdeGens.map((g) => g.id), TRASHED);
  const c1e4T = withTrashed(c1e4, [`g-${C1E4.slice(0, 8)}-kid-0-0`], TRASHED);
  check("TR1 withTrashed: the run's rows among the owner's trashed ids (a row counted once; none → the run as it was)", [barT.trashed, q41T.trashed, fdeT.trashed, c1e4T === c1e4, withTrashed(bar, [BAR, BAR], TRASHED).trashed, withTrashed(bar, [BAR], new Set()) === bar], [1, 1, 2, true, 1, true]);
  check("TR2 the chip's words: a run of one / of several (41d2's 4 pictures are one row: \"1 in Trash\") / none", [rowCells(barT).trash, rowCells(q41T).trash, rowCells(fdeT).trash, rowCells(c1e4).trash, trashChipOf({ trashed: 0, items: 1 })], ["in Trash", "1 in Trash", "2 in Trash", null, null]);
  check("TR3 the run stays whole in History (its tiles, its counts, its spend)", [fdeT.tiles.length, fdeT.done, fdeT.failed, fdeT.spentUsd], [fde5.tiles.length, fde5.done, fde5.failed, fde5.spentUsd]);
  const a: Views.ViewActions = { expanded: new Set<string>(), copied: null, onToggle: () => {}, onCopy: () => {}, onDownload: () => {}, onOpenTile: () => {} };
  const runs = [barT, fdeT, c1e4];
  const secs = sectionsOf(runs, NOW);
  const chips = (html: string) => [...html.matchAll(/<span class="hh-trash"[^>]*>([^<]*)<\/span>/g)].map((m) => m[1]);
  const list = renderToStaticMarkup(withRouter(h(Views.HistoryList, { sections: secs, a })));
  const board = renderToStaticMarkup(withRouter(h(Views.HistoryBoard, { days: boardDaysOf(runs, NOW), a })));
  const strips = renderToStaticMarkup(withRouter(h(Views.HistoryStrips, { sections: secs, a })));
  const plist = renderToStaticMarkup(withRouter(h(Views.PhoneHistoryList, { sections: secs, a })));
  const pboard = renderToStaticMarkup(withRouter(h(Views.PhoneHistoryBoard, { days: boardDaysOf(runs, NOW), a })));
  const pstrips = renderToStaticMarkup(withRouter(h(Views.PhoneHistoryStrips, { sections: secs, a })));
  check("TR4 the chip in every layout (List · Board · Strips · the phone's three), only on the runs holding one", [list, board, strips, plist, pboard, pstrips].map((x) => chips(x).sort()), Array.from({ length: 6 }, () => ["2 in Trash", "in Trash"]));
  check("TR5 the chip sits after the result words, titled", [/<span class="ok">Finished<\/span><span class="hh-trash" title="Moved out of the Feed — Saved › Trash has Restore" data-trash-chip="true">in Trash<\/span>/.test(list)], [true]);
}

// ── VT2 (2026-10-25 — round 11 §2–§4): the layout glyph left the title row and the phone's strip — the floating control
//    (ViewTools CycleTool · | · the sound); the content's foot keeps 68 px (72 on the phone) clear of it ──
{
  const { readFileSync } = await import("node:fs");
  const page = readFileSync("src/components/history/HistoryPage.tsx", "utf8");
  const css = readFileSync("src/components/history/history.css", "utf8");
  check("VT2 the page: the layout glyph in the floating control (CycleTool + the sound); none in the title row or the strip", [
    /<CycleTool phone=\{phone\} d=\{LAYOUT_ICON\[layout\]\} label=\{\(phone \? LAYOUT_TITLE_PHONE : LAYOUT_TITLE\)\[layout\]\} onCycle=\{cycle\} view=\{layout\} \/>\s*<VtDivider \/>\s*<SoundTool phone=\{phone\} \/>/.test(page),
    /hh-lay|hp-lay|useStripTools|className="dv"/.test(page),
  ], [true, false]);
  check("VT2 the css: the title row's divider and the old buttons gone; the foot 68 (desktop) / 72 (the phone)", [/\.hh-lay|\.hp-lay|\.hh-title \.dv/.test(css), css.includes(".hh-page{position:absolute;inset:0;overflow:auto;padding:0 0 68px;"), css.includes("scrollbar-width:none;padding-bottom:72px;box-sizing:border-box}")], [false, true, true]);
}

// ── LT1 (2026-11-04 — opus5-changes/2026-11-04-load-time/BRIEF.md §B): the runs list reads a batch's COUNT ──
{
  const { readFileSync } = await import("node:fs");
  const hook = readFileSync("src/components/history/useHistoryRuns.ts", "utf8") + readFileSync("src/lib/history/read.ts", "utf8"); // OP11: the readers moved to lib/history/read.ts
  const cols = /const RUN_COLS =\s*"([^"]*)"/.exec(hook)?.[1].split(",").map((c) => c.trim()) ?? [];
  const empty = runFromWorkflow(wf({ id: "aaaa0000-6666-4000-8000-00000000000b", itemCount: 0, status: "queued" }), [], [], IDX);
  const one = runFromWorkflow(wf({ id: "aaaa0000-6666-4000-8000-00000000000c", itemCount: null }), [], [gen("aaaa0000-6666-4000-8000-00000000000c", 1)], IDX);
  check("LT1 a batch = itemCount not null (0 too: a batch of none, as an empty `items` array read); null = a single run; the children count when more", [
    empty.items, empty.tiles.length, one.items, fde5.items, c1e4.items, runFromWorkflow(wf({ itemCount: 2 }), fdeKids, fdeGens, IDX).items,
  ], [0, 0, 1, 28, 3, 28]);
  check("LT1 the hook selects the computed field item_count (never the items array) and reads it as a number", [
    cols.includes("item_count"), cols.includes("items"), hook.includes('itemCount: typeof r.item_count === "number" ? r.item_count : null,'), /runs\.filter\(\(r\) => r\.itemCount !== null( && !settled\.has\(r\.id\))?\)/.test(hook), // OP4 repin: a settled batch keeps its children
  ], [true, false, true, true]);
}

// ── OP4 (2026-12-07, audit PF-5): live updates patch the held row; a settled run keeps its children and outputs ──
{
  const { patchRows, settledRunIds } = await import("@/components/history/historyLive");
  const g1 = { ...gen("aaaa0000-8888-4000-8000-00000000000a", 1), id: "aaaa0000-8888-4000-8000-0000000000a1", status: "processing", image_urls: null };
  const b1 = { ...barWan, id: "aaaa0000-8888-4000-8000-0000000000b1", status: "processing" };
  const held = { wf: { runs: [], kids: [], gens: [g1], more: false }, bar: { rows: [b1], more: false }, trashed: new Set<string>() };
  const settledGen = patchRows(held, { id: g1.id, status: "done", image_urls: ["https://x/1.png"], params: { workflow: { runId: "other" } } });
  const settledBar = patchRows(held, { id: b1.id, status: "done" });
  const archived = patchRows(held, { id: g1.id, archived_at: "2026-12-07T10:00:00Z" });
  check("OP4 a held output is patched (only its columns; run_id kept), a held bar row too, an archived one leaves, an unknown id → null (re-read)", [
    settledGen?.wf.gens[0]?.status, settledGen?.wf.gens[0]?.image_urls?.[0], settledGen?.wf.gens[0]?.run_id, settledBar?.bar.rows[0]?.status, settledBar?.bar.rows[0]?.mode, archived?.wf.gens.length, patchRows(held, { id: "nope" }),
  ], ["done", "https://x/1.png", g1.run_id, "done", b1.mode, 0, null]);
  const toTrash = patchRows(held, { id: b1.id, trashed_at: "2026-12-07T10:00:00Z" });
  const restored = toTrash && patchRows(toTrash, { id: b1.id, trashed_at: null });
  check("OP4 a held row's trashed_at moves its \"in Trash\" mark (another tab's Trash / restore); a payload without it leaves the mark", [
    toTrash?.trashed.has(b1.id), restored?.trashed.has(b1.id), patchRows(toTrash!, { id: b1.id, status: "done" })?.trashed.has(b1.id), held.trashed.size,
  ], [true, false, true, 0]);
  const prev = { runs: [wf({ id: "r-done", status: "done" }), wf({ id: "r-run", status: "running" }), wf({ id: "r-moved", status: "running" })], kids: [], gens: [], more: false };
  const now = [{ id: "r-done", status: "done" }, { id: "r-run", status: "running" }, { id: "r-moved", status: "done" }, { id: "r-new", status: "done" }];
  check("OP4 settled = read before with the same status and not live (a live one, a changed one and a new one are read again); no last read → none", [
    [...settledRunIds(prev, now)], settledRunIds(null, now).size,
  ], [["r-done"], 0]);
  // a cancelled run whose output is still settling, and a done batch whose child still runs: read again
  const prev2 = {
    runs: [wf({ id: "r-cancel", status: "cancelled" }), wf({ id: "r-batch", status: "done", itemCount: 1 })],
    kids: [{ id: "k-1", parent_run_id: "r-batch", item_index: 0, status: "running", error: null }],
    gens: [{ ...g1, run_id: "r-cancel", status: "processing" }],
    more: false,
  };
  check("OP4 not settled while a held output or child of the run is still live", [
    settledRunIds(prev2, [{ id: "r-cancel", status: "cancelled" }, { id: "r-batch", status: "done" }]).size,
  ], [0]);
  // OP11 (12-12): a paused run or item moves only when someone continues it (its status changes): settled while unchanged
  const prev3 = {
    runs: [wf({ id: "r-paused", status: "paused", itemCount: 2 }), wf({ id: "r-holds", status: "running", itemCount: 1 }), wf({ id: "r-was", status: "paused" })],
    kids: [{ id: "k-p1", parent_run_id: "r-paused", item_index: 0, status: "paused", error: null }, { id: "k-p2", parent_run_id: "r-paused", item_index: 1, status: "done", error: null }, { id: "k-h", parent_run_id: "r-holds", item_index: 0, status: "paused", error: null }],
    gens: [],
    more: false,
  };
  check("OP4 paused: an unchanged paused run (its paused children too) is settled; a running parent of a paused child, and a paused run continued since, are read again", [
    [...settledRunIds(prev3, [{ id: "r-paused", status: "paused" }, { id: "r-holds", status: "running" }, { id: "r-was", status: "running" }])],
  ], [["r-paused"]]);
  const hook = (await import("node:fs")).readFileSync("src/components/history/useHistoryRuns.ts", "utf8");
  check("OP4 a row patched while a read is in flight → the next pass reads every run's outputs again (the patch cannot be overwritten for good)", [
    /if \(reading\(\)\) rereadRuns\.current = true;/.test(hook) /* condition 7 repin: the queue's busy */, /const all = wantAll\.current;\s*const reread = rereadRuns\.current;\s*const keepSettled = !!prev && !all && !reread;/.test(hook) /* OP11 repins: Show older keeps what settled (OL); the flags kept for an aborted route read */, hook.includes("keepSettled ? prev.wf : null"),
  ], [true, true, true]);
}

// ── WD1 (2026-11-06): who started it — the lightbox's "By" row (team mode: HistoryPage's whoRowOf) ─────────────────────
{
  const { readFileSync } = await import("node:fs");
  const { whoRowOf } = await import("@/lib/team");
  const DAN = "9834611f-1c9d-4374-b6cb-e2c761cec2c4";
  const ADAM = "aaaa1111-0000-4000-8000-000000000001";
  const PEOPLE = { [DAN]: "daniel", [ADAM]: "adam" }; // a seeded team: two live people
  const runBy = runFromWorkflow(wf({ id: "aaaa0000-7777-4000-8000-00000000000a", startedBy: DAN, created_at: "2026-11-05T10:00:00Z", started_at: "2026-11-05T10:00:01Z" }), [], [gen("aaaa0000-7777-4000-8000-00000000000a", 1)], IDX);
  const slides = runFromBar([{ ...barWan, id: "aaaa0000-7777-4000-8000-00000000000b", started_by: null, created_at: "2026-11-05T11:00:00Z" }, { ...barWan, id: "aaaa0000-7777-4000-8000-00000000000c", started_by: ADAM, created_at: "2026-11-05T11:00:05Z" }], barMoney, IDX);
  check("WD1 the runs carry who started them: a workflow run's started_by, a bar run's first row that has one; none recorded → no key at all (the old shapes)", [
    runBy.startedBy, slides.startedBy, "startedBy" in fde5, "startedBy" in bar, "startedBy" in runFromBar([{ ...barWan, started_by: null }], barMoney, IDX),
  ], [DAN, ADAM, false, false, false]);
  const by = whoRowOf(true, runBy.startedBy, PEOPLE, runBy.at);
  const items = lbItemsOf(runBy, by);
  const plain = lbItemsOf(runBy);
  check("WD1 lbItemsOf(r, by): the LAST Info row \"By | daniel · 5 Nov\" (who: true) on every output, the rows before it untouched; no by / null / an individual account → the items as before", [
    items[0].info.at(-1), items.map((x) => x.info.slice(0, -1)), plain.map((x) => x.info), JSON.stringify(lbItemsOf(runBy, null)) === JSON.stringify(plain),
    JSON.stringify(lbItemsOf(runBy, whoRowOf(false, runBy.startedBy, PEOPLE, runBy.at))) === JSON.stringify(plain), JSON.stringify(lbItemsOf(fde5)) === JSON.stringify(lbItemsOf(fde5, whoRowOf(true, fde5.startedBy, PEOPLE, fde5.at))),
    lbItemsOf(slides, whoRowOf(true, slides.startedBy, PEOPLE, slides.at))[0].info.at(-1),
  ], [{ label: "By", value: "daniel · 5 Nov", who: true }, plain.map((x) => x.info), plain.map((x) => x.info), true, true, true, { label: "By", value: "adam · 5 Nov", who: true }]);
  const a: Views.ViewActions = { expanded: new Set([runBy.id, slides.id]), copied: null, onToggle: () => {}, onCopy: () => {}, onDownload: () => {}, onOpenTile: () => {} };
  const secs = sectionsOf([runBy, slides], NOW);
  const list = renderToStaticMarkup(withRouter(h(Views.PhoneHistoryList, { sections: secs, a })));
  check("WD1 never in a row or on a tile: the views carry no person (neither the id nor a name)", [list.includes(DAN), list.includes(ADAM), /\bBy\b/.test(txt(list))], [false, false, false]);
  const hook = readFileSync("src/components/history/useHistoryRuns.ts", "utf8") + readFileSync("src/lib/history/read.ts", "utf8"); // OP11: the readers moved to lib/history/read.ts
  const page = readFileSync("src/components/history/HistoryPage.tsx", "utf8");
  check("WD1 the hook reads started_by beside the columns (RUN_COLS itself unchanged), a 42703 for it → the same read without, for the page's life; the page's By is whoRowOf(team.mode, …)", [
    /const RUN_COLS_BY = `\$\{RUN_COLS\}, started_by`;/.test(hook), /const BAR_COLS_BY = `\$\{BAR_COLS\}, started_by`;/.test(hook), /const RUN_COLS =\s*"[^"]*"/.exec(hook)?.[0].includes("started_by"),
    /if \(error && byCol && missingColumn\(error, "started_by"\)\) \{\s*byCol = false;/.test(hook), /if \(res\.error && byCol && missingColumn\(res\.error, "started_by"\)\) \{\s*byCol = false;/.test(hook),
    /startedBy: r\.started_by/.test(hook), /const lbBy = lbRun \? whoRowOf\(team\.mode, lbRun\.startedBy, people, lbRun\.at\) : null;/.test(page), /lbItemsOf\(lbRun, lbBy\)/.test(page),
  ], [true, true, false, true, true, true, true, true]);
}

// ── UX1 · a run made from a reel is named by its handle (2026-11-21) ──
{
  const B = storageBase();
  check("UX1 reelIdOfClip: the shared copy's and a per-user copy's key give the reel id; anything else none", [
    reelIdOfClip(`${B}/trending/instagram/DQx_ab12/0.mp4`), reelIdOfClip(`${B}/uploads/u1/trending/DQx_ab12/0.mp4`), reelIdOfClip(`${B}/trending/highlights/anna/c1/0.mp4`),
    reelIdOfClip(`${B}/uploads/u1/clip.mp4`), reelIdOfClip("https://example.com/trending/instagram/x/0.mp4"), reelIdOfClip(null),
  ], ["DQx_ab12", "DQx_ab12", null, null, null, null]);
  const named = runFromWorkflow(wf({ reel: "lena.moves" }), [], []);
  const plain = runFromWorkflow(wf({}), [], []);
  const a: Views.ViewActions = { expanded: new Set<string>(), copied: null, onToggle: () => {}, onCopy: () => {}, onDownload: () => {}, onOpenTile: () => {} };
  const html = renderToStaticMarkup(h(Views.HistoryList as never, { sections: [{ key: "t", label: "Today", meta: "", runs: [named, plain] }], a } as never));
  check("UX1 the row: \"@handle\" in place of the run id (its title the id); a run with no reel keeps its id", [
    rowCells(named).reel, rowCells(plain).reel, named.reel, "reel" in plain, /<span class="reel" title="Run [0-9a-f]{4}">@lena\.moves<\/span>/.test(html), /<span class="id">[0-9a-f]{4}<\/span>/.test(html),
  ], ["@lena.moves", null, "lena.moves", false, true, true]);
}

// ── OL · OP11 (2026-12-08): Show older keeps what settled — readWorkflowRuns on a fake client: with the last read, only the
// runs it adds (and the unsettled ones) are asked, and the answer equals a full read ──
{
  const { readWorkflowRuns } = await import("@/lib/history/read");
  type Row = Record<string, unknown>;
  const db: Record<string, Row[]> = { workflow_runs: [], generations: [], trending_items: [] };
  const T0 = Date.parse("2026-12-01T00:00:00Z");
  let g = 0;
  for (let i = 0; i < 400; i++) {
    const id = `run-${String(i).padStart(4, "0")}`, t = T0 - i * 60_000, batch = i % 3 === 1;
    db.workflow_runs.push({ id, parent_run_id: null, status: i === 2 ? "running" : "done", workflow_id: "wf", workflow_slug: "s", name: `R${i}`, item_count: batch ? 3 : null, error: null, cost: null, params: {}, created_at: new Date(t).toISOString(), started_at: null, clip: null });
    const owners = batch ? [0, 1, 2].map((k) => { const kid = `${id}-k${k}`; db.workflow_runs.push({ id: kid, parent_run_id: id, item_index: k, status: "done", error: null }); return kid; }) : [id];
    for (const o of owners) for (let n = 0; n < 1 + (i % 2); n++) db.generations.push({ id: `gen-${g++}`, status: i === 2 ? "running" : "done", image_urls: [], error: null, created_at: new Date(t + n * 1000).toISOString(), endpoint: null, run_id: o, archived_at: null });
  }
  const asked: { table: string; n: number }[] = [];
  const sb = { from: (table: string) => {
    const f: [string, string, unknown][] = []; let order: [string, boolean] | null = null; let range: [number, number] = [0, 999];
    const q: Record<string, unknown> = {
      select: () => q, in: (c: string, v: unknown[]) => (f.push(["in", c, v]), q), is: (c: string, v: unknown) => (f.push(["is", c, v]), q),
      // RS1: History leaves the Raw sort runs out (`col.is.null,col.neq.<slug>`)
      or: (expr: string) => (f.push(["or", expr, null]), q),
      order: (c: string, o?: { ascending?: boolean }) => ((order = [c, o?.ascending !== false]), q), range: (a: number, b: number) => ((range = [a, b]), q), returns: () => q,
      then: (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => {
        const inF = f.find(([k]) => k === "in"); if (inF) asked.push({ table, n: (inF[2] as unknown[]).length });
        const orOk = (r: Record<string, unknown>, expr: string) => expr.split(",").some((t) => { const [c, op, ...v] = t.split("."); const want = v.join("."); return op === "is" ? (r[c] ?? null) === null : op === "neq" ? r[c] !== want : false; });
        let rows = db[table]!.filter((r) => f.every(([k, c, v]) => (k === "in" ? (v as unknown[]).includes(r[c]) : k === "or" ? orOk(r, c) : (r[c] ?? null) === v)));
        if (order) { const [c, asc] = order; rows = rows.slice().sort((a, b) => ((a[c] as string) < (b[c] as string) ? (asc ? -1 : 1) : (a[c] as string) > (b[c] as string) ? (asc ? 1 : -1) : 0)); }
        return Promise.resolve({ data: rows.slice(range[0], Math.min(range[1] + 1, range[0] + 1000)).map((r) => ({ ...r })), error: null }).then(res, rej);
      },
    };
    return q;
  } } as unknown as Parameters<typeof readWorkflowRuns>[0];
  const byOwner = (gens: { run_id: string; id: string }[]) => { const m: Record<string, string[]> = {}; for (const x of gens) (m[x.run_id] ??= []).push(x.id); return Object.keys(m).sort().map((k) => `${k}:${m[k]!.join(",")}`); };
  const ids = (xs: { id: string }[]) => xs.map((x) => x.id).sort();
  const genAsks = () => asked.filter((a) => a.table === "generations").reduce((n, a) => n + a.n, 0);
  const first = await readWorkflowRuns(sb, 120);
  asked.length = 0; const full = await readWorkflowRuns(sb, 300); const fullAsk = genAsks();
  asked.length = 0; const older = await readWorkflowRuns(sb, 300, first); const olderAsk = genAsks();
  check("OL1 Show older with the last read: the same runs, children and every owner's outputs (in order) as a full read", [
    full.runs.map((r) => r.id).join() === older.runs.map((r) => r.id).join(), ids(full.kids).join() === ids(older.kids).join(), byOwner(full.gens).join("|") === byOwner(older.gens).join("|"), older.gens.length,
  ], [true, true, true, full.gens.length]);
  // the owners a Show older must ask: those of the runs it adds, and of a run that was still running (run-0002)
  const firstIds = new Set(first.runs.map((r) => r.id));
  const ownersOf = (r: { id: string; itemCount: number | null }) => (r.itemCount === null ? 1 : full.kids.filter((k) => k.parent_run_id === r.id).length);
  const want = full.runs.filter((r) => !firstIds.has(r.id) || r.status === "running").reduce((n, r) => n + ownersOf(r), 0);
  const keptN = older.gens.length - (older.gens.length - first.gens.filter((x) => x.status !== "running").length);
  check("OL2 it asks only the owners it adds + the running run's; the settled runs keep their outputs (kept rows first, then the new ones)", [
    olderAsk, fullAsk > olderAsk, older.gens.slice(0, keptN).map((x) => x.id).join() === first.gens.filter((x) => x.status !== "running").map((x) => x.id).join(),
  ], [want, true, true]);
  const hook = (await import("node:fs")).readFileSync("src/components/history/useHistoryRuns.ts", "utf8");
  check("OL3 the hook: Show older reads 'older' (a full read that keeps what settled); the mount / a resubscribe ('full') read everything again", [
    /void load\("older"\)\.then\(/.test(hook) /* condition 7 repin */, /if \(mode !== "live"\) wantFull\.current = true;\s*if \(mode === "full"\) wantAll\.current = true;/.test(hook),
    /const all = wantAll\.current;\s*const reread = rereadRuns\.current;\s*const keepSettled = !!prev && !all && !reread;/.test(hook), /wantAll\.current = false;/.test(hook),
    /readHistoryPage\(sb, k, keepSettled \? prev\.wf : null, full \|\| batchLive\.current\)/.test(hook), // OP11 repin: lib/history/read.ts
  ], [true, true, true, true, true]);
}

// ── DR · OP11 (2026-12-08): History draws only the rows near the screen; a memoised row redraws only for its own change ──
{
  const M = await import("@/components/history/historyModel");
  const { readFileSync } = await import("node:fs");
  const key = M.histDrawKeyOf("list", NO_FILTERS);
  const k0 = M.histKeptOf(null, key, [-1, -1]);
  check("DR1 a view opens at HIST_FIRST (60); another layout / filter is another view; the same kept object when nothing changes", [
    k0.n, M.HIST_FIRST, M.HIST_STEP, M.HIST_MARGIN, M.histKeptOf(k0, key, [-1]) === k0,
    M.histDrawKeyOf("board", NO_FILTERS) === key, M.histDrawKeyOf("list", { ...NO_FILTERS, status: "failed" }) === key,
    M.histKeptOf({ key: "other", n: 500 }, key, []).n,
  ], [60, 60, 120, 20, true, false, false, 60]);
  check("DR2 the Lightbox's run / the ?run= row past the drawn count: drawn with 20 after it; one before it changes nothing", [
    M.histKeptOf(k0, key, [300, -1]).n, M.histKeptOf(k0, key, [-1, 60]).n, M.histKeptOf(k0, key, [59]).n, M.histKeptOf({ key, n: 400 }, key, [300]).n,
  ], [321, 81, 60, 400]);
  check("DR3 the end came near: 120 more; all drawn: the same object; Show older (a longer list) draws on from the kept count", [
    M.histMoreOf(1000, k0).n, M.histMoreOf(60, k0) === k0, M.histMoreOf(2018, { key, n: 1273 }).n,
  ], [180, true, 1393]);
  const mk = (id: string) => ({ ...fde5, id, short: id.slice(0, 4) });
  const groups = [{ key: "a", label: "A", meta: "3 runs", runs: [mk("a1"), mk("a2"), mk("a3")] }, { key: "b", label: "B", meta: "2 runs", runs: [mk("b1"), mk("b2")] }, { key: "c", label: "C", meta: "1 run", runs: [mk("c1")] }];
  const p4 = M.drawPrefixOf(groups, 4);
  check("DR4 drawPrefixOf: the first n runs in order, a cut group keeps its whole head, later groups not drawn, a whole group the same object", [
    p4.map((g) => `${g.key}:${g.runs.map((r) => r.id).join(",")}:${g.meta}`), p4[0] === groups[0], M.drawPrefixOf(groups, 99).every((g, i) => g === groups[i]), M.drawPrefixOf(groups, 0).length, M.drawPrefixOf([], 5).length,
  ], [["a:a1,a2,a3:3 runs", "b:b1:2 runs"], true, true, 0, 0]);
  const fn = () => {};
  const A = { expanded: new Set<string>(), copied: null as string | null, onToggle: fn, onCopy: fn, onDownload: fn, onOpenTile: fn };
  const r1 = mk("r1"), r1copy = JSON.parse(JSON.stringify(r1)), r1done = { ...r1, done: r1.done + 1 };
  check("DR5 sameRow: an equal re-read run keeps its row; a changed run, its own expand / copy, a new callback redraw it; another row's expand / copy does not", [
    M.sameRow({ r: r1, a: A }, { r: r1copy, a: A }), M.sameRow({ r: r1, a: A }, { r: r1done, a: A }),
    M.sameRow({ r: r1, a: A }, { r: r1, a: { ...A, expanded: new Set(["r1"]) } }), M.sameRow({ r: r1, a: A }, { r: r1, a: { ...A, expanded: new Set(["zz"]) } }),
    M.sameRow({ r: r1, a: A }, { r: r1, a: { ...A, copied: "r1" } }), M.sameRow({ r: r1, a: A }, { r: r1, a: { ...A, copied: "zz" } }),
    M.sameRow({ r: r1, a: A }, { r: r1, a: { ...A, onDownload: () => {} } }),
  ], [true, false, false, true, false, true, false]);
  const v = readFileSync("src/components/history/HistoryViews.tsx", "utf8");
  const pg = readFileSync("src/components/history/HistoryPage.tsx", "utf8");
  check("DR6 the six rows memoised with sameRow; the page draws the prefix in all six layouts, Show older only once all is drawn; actions one memo", [
    (v.match(/^const (ListRow|Card|StripRow|PhoneRow|PhoneCard|PhoneStripRow) = memo\(function \1\(/gm) ?? []).length, (v.match(/^\}, sameRow\);$/gm) ?? []).length,
    (pg.match(/sections=\{drawnSections\}/g) ?? []).length, (pg.match(/days=\{days\}/g) ?? []).length, /sections=\{sections\}|drawnDays|drawPrefixOf\(days/.test(pg),
    /const foot = !allDrawn \? \(\s*<HistDrawMore n=\{drawn\} onMore=\{drawMore\} \/>\s*\) : data\.more \? \(/.test(pg),
    /const must = \[lb \? order\.findIndex\(\(r\) => r\.id === lb\.run\) : -1, qRun \? order\.findIndex\(\(r\) => r\.id === qRun\) : -1\];/.test(pg),
    /const a: ViewActions = useMemo\(\(\) => \(\{ expanded, copied, onToggle, onCopy, onDownload: onDownloadRun, onOpenTile \}\)/.test(pg),
    /\[loadBatches, setExpanded\],\s*\);/.test(pg) /* BK1 REPIN: the opened rows come back on Back (useBackState) */, /const lbRun = lb \? all\.find\(/.test(pg),
  ], [6, 6, 4, 2, false, true, true, true, true, true]);
  // the Board's days stand side by side: never cut by run order (a prefix would draw one long day, the others empty)
  check("DR7 the Board is not cut: windowed only for List / Strips, the order from the sections, every day drawn", [
    /const windowed = layout !== "board";/.test(pg), /const order = useMemo\(\(\) => sections\.flatMap\(\(g\) => g\.runs\), \[sections\]\);/.test(pg),
    /const drawn = windowed \? Math\.min\(order\.length, drawnNow\.n\) : order\.length;/.test(pg),
  ], [true, true, true]);
  check("DR8 the end marker re-arms after each step; more is asked with the real total; the view key is built from the layout and the filters", [
    /\}, \[n, onMore\]\);\s*return <div ref=\{end\} className="hh-drawmore"/.test(v), /rootMargin: `\$\{HIST_AHEAD_PX\}px 0px`/.test(v),
    /useEffect\(\(\) => \{\s*orderLen\.current = order\.length;\s*\}\);/.test(pg), /histMoreOf\(orderLen\.current, k\)/.test(pg),
    /const drawKey = histDrawKeyOf\(layout, filters\);/.test(pg), /histKeptOf\(drawnKept, drawKey, must\)/.test(pg),
  ], [true, true, true, true, true, true]);
  check("DR9 the desktop fill: an idle step of HIST_FILL_STEP (30) in a transition while not everything is drawn, never on the phone, re-armed by each draw", [
    M.HIST_FILL_STEP, M.HIST_FILL_WAIT_MS, M.histMoreOf(1000, { key, n: 60 }, M.HIST_FILL_STEP).n, M.histMoreOf(70, { key, n: 70 }, 30).n,
    /if \(phone \|\| allDrawn\) return;/.test(pg),
    /const step = \(\) => startTransition\(\(\) => setDrawnKept\(\(k\) => \(k \? histMoreOf\(orderLen\.current, k, HIST_FILL_STEP\) : k\)\)\);/.test(pg),
    /requestIdleCallback\(step, \{ timeout: HIST_FILL_WAIT_MS \}\) : window\.setTimeout\(step, 60\)/.test(pg),
    /cancelIdleCallback\(h\) : window\.clearTimeout\(h\)/.test(pg), /\}, \[phone, drawn, allDrawn, setDrawnKept\]\);/.test(pg),
  ], [30, 300, 90, 70, true, true, true, true, true]);
}

// ── OP11 (2026-12-08): a load asked while a read runs waits for that read and its queued pass (Show older's "Reading…"
// ended at once when a live read was in flight); the run view's tiles and Studio buttons do not prefetch ──
{
  const { readFileSync } = await import("node:fs");
  const hook = readFileSync("src/components/history/useHistoryRuns.ts", "utf8");
  const rv = readFileSync("src/components/history/run/RunView.tsx", "utf8");
  // LS1 (condition 7, 2026-12-08): the read queue itself — real passes on a clock, not text pins
  const { passQueue } = await import("@/components/history/passQueue");
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const held: (() => void)[] = [];
  const fails = new Set<number>();
  let passes = 0;
  const errs: string[] = [];
  const log: string[] = [];
  const q = passQueue(
    () => new Promise<void>((res, rej) => { const n = ++passes; log.push(`start ${n}`); held.push(() => { log.push(`end ${n}`); if (fails.has(n)) rej(new Error(`pass ${n}`)); else res(); }); }),
    (e) => errs.push(String(e)),
  );
  const done: string[] = [];
  const mark = (name: string, p: Promise<boolean>) => void p.then((ok) => done.push(`${name}:${ok}`), () => done.push(`${name}:REJECTED`));
  mark("mount", q.ask()); await tick();
  mark("press", q.ask()); mark("live1", q.ask()); await tick(); // asked during pass 1: ONE more pass serves both
  const busyIn = q.busy();
  held.shift()!(); await tick(); await tick();
  const afterP1 = [...done];
  mark("live2", q.ask()); await tick(); // asked during pass 2 (a batch runs): pass 3 — the press must not wait for it
  held.shift()!(); await tick(); await tick();
  const afterP2 = [...done];
  held.shift()!(); await tick(); await tick();
  check("LS1 the queue: a call while busy waits for ITS pass (the next to begin), calls during a pass make one more pass, Reading ends with the press's own pass even when a live re-read queues behind it; busy released", [
    busyIn, afterP1, afterP2, done, passes, q.busy(),
  ], [true, ["mount:true"], ["mount:true", "press:true", "live1:true"], ["mount:true", "press:true", "live1:true", "live2:true"], 3, false]);
  fails.add(4);
  mark("older", q.ask()); await tick();
  mark("next", q.ask()); await tick();
  held.shift()!(); await tick(); await tick(); // pass 4 fails
  const afterFail = [...done];
  const busyAfterFail = q.busy();
  held.shift()!(); await tick(); await tick();
  check("LS1 a failed pass answers its waiters false (never a rejection), reports once, and the pass queued behind it still runs; busy released after", [
    afterFail.slice(4), busyAfterFail, done.slice(4), errs, passes, q.busy(), log.slice(-4),
  ], [["older:false"], true, ["older:false", "next:true"], ["Error: pass 4"], 5, false, ["start 4", "end 4", "start 5", "end 5"]]);
  let up = true;
  const q2 = passQueue(() => new Promise<void>((res) => held.push(res)), () => {}, () => up);
  const d2: string[] = [];
  void q2.ask().then((ok) => d2.push(`a:${ok}`)); await tick();
  void q2.ask().then((ok) => d2.push(`b:${ok}`)); await tick();
  up = false; // the page left during pass 1
  held.shift()!(); await tick(); await tick();
  check("LS1 the page left: no new pass begins, the waiters left are answered false, busy released", [d2, held.length, q2.busy()], [["a:true", "b:false"], 0, false]);
  check("LS1 the hook: every load asks the queue; only the latest press ends Reading; a failed press puts the scale back to the rows held", [
    /const queue = queueOf\(\);[\s\S]{0,200}?return queue\.ask\(\);/.test(hook),
    /if \(!alive\.current \|\| scaleRef\.current !== k\) return;\s*if \(!ok && keptScale\.current < k\) \{\s*scaleRef\.current = Math\.max\(1, keptScale\.current\);/.test(hook),
    /keep\(\{ wf, bar, batches, chars, trashed: got\.trashed \}\);\s*keptScale\.current = k;/.test(hook),
    /busy\.current|again\.current|pass\.current/.test(hook),
  ], [true, true, true, false]);
  check("LS2 the run view: the output tiles (2) and the Studio buttons (2) never prefetch; the crumbs / Back do", [
    (rv.match(/<Link key=\{o\.seg\} prefetch=\{false\} href=\{`\/history\/\$\{m\.id\}\/\$\{o\.seg\}`\}/g) ?? []).length,
    (rv.match(/<Link prefetch=\{false\} href=\{studio\.href\}/g) ?? []).length,
    (rv.match(/<Link href="\/history"/g) ?? []).length,
  ], [2, 2, 3]);
}

// OC3 (2026-12-08): a Clean outfit child shows the try its verdict kept (outputs.clean.kept), not its last one
{
  const CL = "0c3c1ea0-aaaa-4bbb-8ccc-000000000003";
  const k0 = `${CL.slice(0, 8)}-kid-0`;
  const k1 = `${CL.slice(0, 8)}-kid-1`;
  const tries = [
    { ...gen(k0, 0), id: "t0a", step: "first", image_urls: [OUT(CL, 1)], created_at: "2026-12-08T10:00:00Z" },
    { ...gen(k0, 0), id: "t0b", step: "retry", image_urls: [OUT(CL, 2)], created_at: "2026-12-08T10:01:00Z" },
    { ...gen(k1, 1), id: "t1a", step: "first", image_urls: [OUT(CL, 3)], created_at: "2026-12-08T10:00:00Z" },
    { ...gen(k1, 1), id: "t1b", step: "retry", image_urls: [OUT(CL, 4)], created_at: "2026-12-08T10:01:00Z" },
  ];
  const clean = runFromWorkflow(
    wf({ id: CL, name: "Clean outfit", workflow_id: null, workflow_slug: "outfit-clean", itemCount: 2, created_at: "2026-12-08T10:00:00Z", started_at: "2026-12-08T10:00:00Z" }),
    [{ ...kid(CL, 0, "done"), kept: 1 }, { ...kid(CL, 1, "done"), kept: 2 }],
    tries,
    IDX,
  );
  const noKept = runFromWorkflow(wf({ id: CL, itemCount: 1 }), [kid(CL, 0, "done")], tries.slice(0, 2), IDX);
  check("OC3 a Clean outfit child's tile = its kept try (1 → first, 2 → retry); without kept: the last", [clean.tiles.map((t) => t.url), noKept.tiles.map((t) => t.url)], [[OUT(CL, 1), OUT(CL, 4)], [OUT(CL, 2)]]);
}

// ── SL · RD · OP11 (2026-12-08): History's full read as one same-origin request (GET /api/history/read, lib/history/read.ts)
//   SL  the bar rows' params lose SLIM_DROPPED (by name) — the builders never touch a dropped path (a Proxy throws if one
//       does), the built runs are byte-equal with and without, the input is not changed;
//   RD  k is a power of two up to 64; the answer's shape; readHistoryRoute: ok / failed (status, JSON, shape, network) /
//       aborted (never a fallback); the hook's route → once the direct read; the route's own rules (session client, only
//       k and trash, streamed, Server-Timing with the body's bytes, no-store)
{
  const { readFileSync } = await import("node:fs");
  const R = await import("@/lib/history/read");
  const { readHistoryRoute, historyReadUrl } = await import("@/components/history/historyRoute");
  const { barMoney: realMoney } = await import("@/components/history/useHistoryRuns");
  const { groupCarousels } = await import("@/components/carousel/carouselJobs");
  const fxRow = (f: string) => JSON.parse(readFileSync(`scripts/fixtures/studio/${f}`, "utf8")) as BarGen;
  const kb = (n: number) => "x".repeat(n * 1024);
  const every = { prompt: kb(100), run: { sent: { a: kb(50) }, estimate: { usd: 1 }, outputs: [kb(10)], kind: "image", inputs: { ratio: "3:4" } }, promptMeta: { t: kb(40) }, swap: { refs: [kb(30)], task: { id: kb(20) }, batch: "b1" }, via: "studio", analysis: { text: kb(25) }, atlasKey: "own", width: 768, height: 1024 };
  const rows: BarGen[] = [
    fxRow("qwen-swap.row.json"), fxRow("wan-bar.row.json"), barWan,
    { ...barWan, id: "aaaa0000-9999-4000-8000-0000000000a1", mode: "image", model: "seedream", params: { ...every } },
    { ...barWan, id: "aaaa0000-9999-4000-8000-0000000000a2", mode: "image", model: "upscale", params: { ...every, upscale: { from: "x", usd: 0.01 } } },
    { ...barWan, id: "aaaa0000-9999-4000-8000-0000000000a3", mode: "image", model: "nano", params: { ...every, carousel: { id: "c1", index: 0, total: 2 } } },
    { ...barWan, id: "aaaa0000-9999-4000-8000-0000000000a4", mode: "image", model: "nano", params: { ...every, carousel: { id: "c1", index: 1, total: 2 } } },
  ];
  const dropped = new Set<string>(R.SLIM_DROPPED);
  const touched: string[] = [];
  const guard = (v: unknown, path: string): unknown =>
    !v || typeof v !== "object" ? v : new Proxy(v as object, {
      get(o, k, r) {
        if (typeof k !== "string") return Reflect.get(o, k, r);
        const p = path ? `${path}.${k}` : k;
        if (dropped.has(p)) { touched.push(p); throw new Error(`a History builder read the dropped params.${p}`); }
        return guard(Reflect.get(o, k, r), Array.isArray(o) ? path : p);
      },
    });
  const build = (rs: BarGen[]) => { const { list, groups } = groupCarousels(rs); return list.map((x) => runFromBar(groups.get(x.id)?.slides ?? [x], realMoney, IDX)); };
  const before = JSON.stringify(rows);
  let threw = "";
  let guarded = "";
  try { guarded = JSON.stringify(build(rows.map((r) => ({ ...r, params: guard(R.slimParams(r.params), "") as BarGen["params"] })))); } catch (e) { threw = String(e); }
  const slim = rows.map((r) => ({ ...r, params: R.slimParams(r.params) as BarGen["params"] }));
  const has = (p: unknown, path: string) => path.split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined), p) !== undefined;
  check("SL1 the ten dropped subtrees by name; the builders over the slim rows never touch one (guard), runs byte-equal to the full rows'; the input untouched", [
    [...R.SLIM_DROPPED], threw, touched.length, guarded === JSON.stringify(build(rows)), JSON.stringify(rows) === before,
  ], [["prompt", "run.sent", "promptMeta", "swap.refs", "via", "run.estimate", "run.outputs", "swap.task", "analysis", "atlasKey"], "", 0, true, true]);
  const s3 = slim[3]!.params as Record<string, unknown>;
  check("SL2 slimParams keeps everything else (run.kind / run.inputs / swap.batch / width) and the saving is the dropped subtrees: 275 kB of strings + their 170 bytes of keys and structure", [
    R.SLIM_DROPPED.map((p) => has(s3, p)), ["run.kind", "run.inputs.ratio", "swap.batch", "width", "height"].map((p) => has(s3, p)),
    JSON.stringify(rows[3]!.params).length - JSON.stringify(s3).length, R.slimParams(null), R.slimParams("x"),
  ], [R.SLIM_DROPPED.map(() => false), [true, true, true, true, true], 281_770, null, "x"]);
  check("RD1 k: a power of two from 1 to 64; anything else (0, 3, 128, 01, 1.0, -2, 1e1, none) → null", [
    ["1", "2", "8", "16", "64"].map(R.readK), ["0", "3", "128", "01", "1.0", "-2", "1e1", "", null].map(R.readK), R.HISTORY_K_MAX,
  ], [[1, 2, 8, 16, 64], [null, null, null, null, null, null, null, null, null], 64]);
  const good = { wf: { runs: [], kids: [], gens: [], more: false }, bar: { rows: [], more: true }, batches: { list: [], more: false }, trashed: ["t1"] };
  check("RD2 the answer's shape: all three lists + their more flags; trashed (strings) when asked", [
    R.isHistoryAnswer(good, true), R.isHistoryAnswer({ ...good, trashed: undefined }, true), R.isHistoryAnswer({ ...good, trashed: undefined }, false),
    R.isHistoryAnswer({ ...good, wf: { ...good.wf, more: "no" } }, false), R.isHistoryAnswer({ ...good, bar: null }, false), R.isHistoryAnswer({ ...good, trashed: [1] }, true), R.isHistoryAnswer([], false),
  ], [true, false, true, false, false, false, false]);
  const urls: string[] = [];
  const fake = (answer: () => Response | Promise<Response>) => (async (u: string | URL | Request) => { urls.push(String(u)); return answer(); }) as typeof fetch;
  const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { "Content-Type": "application/json" } });
  const sig = () => new AbortController().signal;
  const kinds = async (rs: Promise<unknown>[]) => (await Promise.all(rs)).map((r) => Object.keys(r as object)[0]);
  const late = new AbortController();
  const lateFetch = (async () => { late.abort(); return json(good); }) as typeof fetch;
  const early = new AbortController();
  early.abort();
  const throwsAbort = (async (_u: unknown, init?: RequestInit) => { if (init?.signal?.aborted) throw new DOMException("aborted", "AbortError"); return json(good); }) as typeof fetch;
  check("RD3 readHistoryRoute: a clean 200 → ok; 500 / 401 / not JSON / wrong shape / a network error / k 128 → failed (the hook reads itself once); an abort before or during → aborted (no fallback)", [
    await kinds([
      readHistoryRoute(8, true, sig(), fake(() => json(good))),
      readHistoryRoute(8, true, sig(), fake(() => json({ error: "x" }, 500))),
      readHistoryRoute(8, true, sig(), fake(() => json({ error: "x" }, 401))),
      readHistoryRoute(8, true, sig(), fake(() => new Response("<html>", { status: 200 }))),
      readHistoryRoute(8, true, sig(), fake(() => json({ ...good, trashed: undefined }))),
      readHistoryRoute(8, true, sig(), fake(() => { throw new TypeError("Failed to fetch"); })),
      readHistoryRoute(128, true, sig(), fake(() => json(good))),
      readHistoryRoute(8, true, early.signal, throwsAbort),
      readHistoryRoute(8, true, late.signal, lateFetch),
    ]),
    urls, historyReadUrl(1, false),
  ], [["ok", "failed", "failed", "failed", "failed", "failed", "failed", "aborted", "aborted"], Array(6).fill("/api/history/read?k=8&trash=1"), "/api/history/read?k=1"]);
  const hook = readFileSync("src/components/history/useHistoryRuns.ts", "utf8");
  check("RD4 the hook: a full read up to k 64 asks the route (Trash ids folded in); aborted → the queued pass with this pass's asks, no fallback; not ok → the direct read once; the unmount aborts", [
    /if \(full && k <= HISTORY_K_MAX\) \{\s*const ctl = new AbortController\(\);\s*route\.current = \{ ctl, k \};[\s\S]{0,160}?const r = !prev && k === 1 \? await readHistoryFirst\(ctl\.signal\) : await readHistoryRoute\(k, true, ctl\.signal\);/.test(hook), // EB repin: the first pass may take the early read
    /if \("aborted" in r\) \{[\s\S]{0,300}?wantFull\.current = true;\s*if \(all\) wantAll\.current = true;\s*if \(reread\) rereadRuns\.current = true;\s*void charsP\.catch\(\(\) => \{\}\);\s*return;\s*\}/.test(hook),
    /if \("ok" in r\) got = \{ page: r\.ok, trashed: new Set\(r\.ok\.trashed \?\? \[\]\) \};\s*\}\s*if \(!got\) \{/.test(hook),
    /alive\.current = false;\s*route\.current\?\.ctl\.abort\(\);/.test(hook),
    (hook.match(/readHistoryRoute\(/g) ?? []).length, (hook.match(/readHistoryPage\(/g) ?? []).length,
  ], [true, true, true, true, 1, 1]);
  const route = readFileSync("src/app/api/history/read/route.ts", "utf8");
  check("RD5 the route: the session's client (never the service role), the account from the session, only k + trash, streamed, Server-Timing with bytes, no-store", [
    /import \{ createClient \} from "@\/lib\/supabase\/server";/.test(route), route.includes("createAdminClient"), /readTrashedIdsOf\(sb, user\.id\)/.test(route),
    /const ASKED = new Set\(\["k", "trash"\]\);/.test(route), /if \(k === null \|\| extra\.length \|\| \(trashRaw !== null && trashRaw !== "1"\)\)/.test(route),
    /return jsonStream\(bytes, \{ \.\.\.NO_STORE, "Server-Timing": timing \}\);/.test(route) && !/NextResponse\.json\(\{ wf|new Response\(text/.test(route), route.includes("`bytes;dur=${bytes.byteLength}`"), route.includes('"Cache-Control": "no-store"'),
  ], [true, false, true, true, true, true, true, true]);
}

// ── CAP · OP11 (2026-12-12): Show older reads past PostgREST's 1,000-row clamp — at scale 16 the bar rows asked 1,920,
//   got 1,000, `more` read false and the older rows were never reached; the runs at 32, the old batches past 25
{
  const { readBarRows, readWorkflowRuns } = await import("@/lib/history/read");
  type Row = Record<string, unknown>;
  const T0 = Date.parse("2026-12-01T00:00:00Z");
  const fake = (db: Record<string, Row[]>) => ({ from: (table: string) => {
    const f: [string, string, unknown][] = []; let order: [string, boolean] | null = null; let range: [number, number] = [0, 999];
    const q: Record<string, unknown> = {
      select: () => q, in: (c: string, v: unknown[]) => (f.push(["in", c, v]), q), is: (c: string, v: unknown) => (f.push(["is", c, v]), q), or: () => q,
      order: (c: string, o?: { ascending?: boolean }) => ((order = [c, o?.ascending !== false]), q), range: (a: number, b: number) => ((range = [a, b]), q), returns: () => q,
      then: (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => {
        let rows = (db[table] ?? []).filter((r) => f.every(([k, c, v]) => (k === "in" ? (v as unknown[]).includes(r[c]) : (r[c] ?? null) === v)));
        if (order) { const [c, asc] = order; rows = rows.slice().sort((a, b) => ((a[c] as string) < (b[c] as string) ? (asc ? -1 : 1) : (a[c] as string) > (b[c] as string) ? (asc ? 1 : -1) : 0)); }
        return Promise.resolve({ data: rows.slice(range[0], Math.min(range[1] + 1, range[0] + 1000)).map((r) => ({ ...r })), error: null }).then(res, rej); // the clamp
      },
    };
    return q;
  } }) as unknown as Parameters<typeof readBarRows>[0];
  const bars = (n: number): Row[] => Array.from({ length: n }, (_, i) => ({ id: `bar-${String(i).padStart(5, "0")}`, status: "completed", mode: "image", model: "m", prompt: null, params: { width: 1 }, image_urls: [], error: null, created_at: new Date(T0 - i * 60_000).toISOString(), character_id: null, endpoint: null, started_by: null, archived_at: null, batch_id: null }));
  const runs = (n: number): Row[] => Array.from({ length: n }, (_, i) => ({ id: `run-${String(i).padStart(5, "0")}`, parent_run_id: null, status: "done", workflow_id: "wf", workflow_slug: "s", name: `R${i}`, item_count: null, error: null, cost: null, params: {}, created_at: new Date(T0 - i * 60_000).toISOString(), started_at: null, started_by: null }));
  const many = await readBarRows(fake({ generations: bars(2500) }), 1920);
  const all = await readBarRows(fake({ generations: bars(1500) }), 1920);
  const wf = await readWorkflowRuns(fake({ workflow_runs: runs(2500), generations: [], trending_items: [] }), 1920);
  check("CAP1 bar rows at scale 16 (1,920): 2,500 → 1,920 newest first + more; 1,500 → all 1,500, no more (was 1,000, no more)", [
    many.rows.length, many.more, many.rows[1919]?.id, all.rows.length, all.more,
  ], [1920, true, "bar-01919", 1500, false]);
  check("CAP2 workflow runs at scale 32 (1,920): 2,500 → 1,920 + more (was 1,000, no more)", [wf.runs.length, wf.more, wf.runs[1919]?.id], [1920, true, "run-01919"]);
  // 324 hold: a row written at the top during the read — page 2 starts with page 1's last row; the copy is dropped, so
  // 1,919 rows come back from a FULL read: `more` must still say so (from readTopRows' full, not the length)
  const shiftFake = (rows: Row[]) => ({ from: () => {
    let range: [number, number] = [0, 999];
    const q: Record<string, unknown> = {
      select: () => q, in: () => q, is: () => q, or: () => q, order: () => q, returns: () => q, range: (a: number, b: number) => ((range = [a, b]), q),
      then: (res: (v: unknown) => unknown) => { const sh = range[0] >= 1000 ? 1 : 0; return Promise.resolve({ data: rows.slice(range[0] - sh, Math.min(range[1] + 1, range[0] + 1000) - sh).map((r) => ({ ...r })), error: null }).then(res); },
    };
    return q;
  } }) as unknown as Parameters<typeof readBarRows>[0];
  const shiftedBar = await readBarRows(shiftFake(bars(2500)), 1920);
  const shiftedRuns = await readWorkflowRuns(shiftFake(runs(2500)), 1920);
  const { fetchBatchList } = await import("@/components/history/batchAggs");
  const shiftedBatches = await fetchBatchList(shiftFake(runs(2500)) as never, 1920);
  const fewBatches = await fetchBatchList(shiftFake(runs(30)) as never, 40);
  check("CAP4 a full read whose page 2 shifted by one (a row written during it): 1,919 rows, each once, and more stays true (bar rows, runs, the old batches' list); a short list: more false", [
    shiftedBar.rows.length, new Set(shiftedBar.rows.map((r) => r.id)).size, shiftedBar.more, shiftedRuns.runs.length, shiftedRuns.more, shiftedBatches.list.length, shiftedBatches.more, fewBatches.list.length, fewBatches.more,
  ], [1919, 1919, true, 1919, true, 1919, true, 30, false]);
  const ba = (await import("node:fs")).readFileSync("src/components/history/batchAggs.ts", "utf8");
  check("CAP3 the old batches' list reads in pages too (40 × scale passes 1,000 at 26)", [/const \{ data: batches, error, full \} = await readTopRows\(limit, \(from, to\) => \{/.test(ba) && /return \{ list: \(batches \?\? \[\]\) as BatchRow\[\], more: full \};/.test(ba) /* 324 hold: more from full */, /\.limit\(limit\)/.test(ba)], [true, false]);
}

// ── ST · OP11 (2026-12-12): the route's answer is a stream (jsonStream), and readBarRows' rows come out slimmed
{
  const { jsonStream, STREAM_PART } = await import("@/lib/history/stream");
  const text = JSON.stringify({ a: "x".repeat(600 * 1024) });
  const res = jsonStream(new TextEncoder().encode(text), { "Cache-Control": "no-store", "Server-Timing": "bytes;dur=1" });
  const parts: number[] = [];
  const rd = res.body!.getReader();
  let joined = "";
  const dec = new TextDecoder();
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value.byteLength); joined += dec.decode(value, { stream: true }); }
  check("ST1 jsonStream: a 200 whose body is a ReadableStream in 256 kB parts, the text whole, JSON content type, the headers kept", [
    res.status, res.body instanceof ReadableStream, parts.length, parts[0], joined === text, res.headers.get("content-type"), res.headers.get("cache-control"), res.headers.get("server-timing"), STREAM_PART,
  ], [200, true, 3, 262144, true, "application/json; charset=utf-8", "no-store", "bytes;dur=1", 262144]);
  const { readBarRows } = await import("@/lib/history/read");
  const row = { id: "bar-slim", status: "completed", mode: "image", model: "m", prompt: "own prompt column", params: { prompt: "p", run: { sent: { a: 1 }, kind: "image" }, via: "x", width: 3 }, image_urls: [], error: null, created_at: "2026-12-01T00:00:00Z", character_id: null, endpoint: null, started_by: null };
  const q: Record<string, unknown> = { select: () => q, is: () => q, or: () => q, order: () => q, range: () => q, then: (res2: (v: unknown) => unknown) => Promise.resolve({ data: [structuredClone(row)], error: null }).then(res2) };
  const got = (await readBarRows({ from: () => q } as unknown as Parameters<typeof readBarRows>[0], 120)).rows[0]!;
  check("ST2 readBarRows: params.prompt / run.sent / via gone after the read, run.kind / width and the row's own prompt column kept", [
    got.params, got.prompt,
  ], [{ run: { kind: "image" }, width: 3 }, "own prompt column"]);
}

// ── EB · OP11 cold open (2026-12-12): a document load of /history starts its full read with the document
//   (lib/early/historyEarly.ts); the hook's first pass takes it once, only a clean answer of the right shape
{
  const vm = await import("node:vm");
  const E = await import("@/lib/early/historyEarly");
  const C = await import("@/lib/early/charactersEarly");
  const { readHistoryFirst } = await import("@/components/history/historyRoute");
  const goodBody = { wf: { runs: [], kids: [], gens: [], more: false }, bar: { rows: [], more: false }, batches: { list: [], more: false }, trashed: [] };
  const boot = async (path: string, answer: "ok" | "500" | "bad" | "throw" | "nofetch", win: Record<string, unknown> = {}) => {
    const calls: { url: string; init: unknown }[] = [];
    const fetch = (url: string, init: unknown) => {
      calls.push({ url, init });
      if (answer === "throw") return Promise.reject(new TypeError("Failed to fetch"));
      if (answer === "500") return Promise.resolve({ ok: false, json: () => Promise.resolve({ error: "x" }) });
      if (answer === "bad") return Promise.resolve({ ok: true, json: () => Promise.reject(new SyntaxError("bad")) });
      return Promise.resolve({ ok: true, json: () => Promise.resolve(goodBody) });
    };
    const ctx: Record<string, unknown> = { location: { pathname: path }, window: win, Date };
    if (answer !== "nofetch") ctx.fetch = fetch;
    let threw = false;
    // the layout runs it as an async MODULE: strict code (a sloppy-only assignment would throw there)
    try { vm.runInNewContext(`"use strict";${E.HISTORY_EARLY_BOOT}`, ctx); } catch { threw = true; }
    const settle = async (key: string) => {
      const p = win[key] as Promise<unknown> | undefined;
      let value: unknown = "none";
      let rejected = false;
      if (p) await p.then((v) => (value = v), () => (rejected = true));
      return { value: value === goodBody ? "body" : value, rejected };
    };
    const h = await settle(E.HISTORY_EARLY_KEYS.answer);
    const c = await settle(C.CHARACTERS_EARLY_KEYS.answer);
    return { threw, calls, value: h.value, rejected: h.rejected || c.rejected, chars: c.value, at: typeof win[E.HISTORY_EARLY_KEYS.at], charsAt: typeof win[C.CHARACTERS_EARLY_KEYS.at] };
  };
  const ok = await boot("/history", "ok");
  const others = await Promise.all([boot("/history/abc", "ok"), boot("/studio", "ok"), boot("/history", "nofetch")]);
  const fails = await Promise.all([boot("/history", "500"), boot("/history", "bad"), boot("/history", "throw")]);
  check("EB1 the boot script: /history starts TWO reads, the hook's own URL (k 1 + trash) and fetchCharacters' GET /api/characters (no-store, same-origin), and keeps their start times; another path or no fetch: nothing", [
    ok.calls.map((c) => c.url), ok.calls.map((c) => c.init), ok.value, ok.chars, ok.at, ok.charsAt, others.map((r) => [r.calls.length, r.value, r.chars, r.threw]),
  ], [["/api/history/read?k=1&trash=1", "/api/characters"], Array(2).fill({ cache: "no-store", credentials: "same-origin" }), "body", "body", "number", "number", Array(3).fill([0, "none", "none", false])]);
  check("EB2 the boot never throws and never rejects: a 500, bad JSON, a network error → null (both reads)", [fails.map((r) => [r.threw, r.rejected, r.value, r.chars])], [Array(3).fill([false, false, null, null])]);
  // a boot that runs late: each read is started only without its own taken mark (History's first pass and
  // fetchCharacters' first read leave theirs, even with nothing to take)
  const lateWin: Record<string, unknown> = {};
  const tookNothing = [E.takeHistoryEarly(lateWin, 1000), C.takeCharactersEarly(lateWin, 1000)];
  const late = await boot("/history", "ok", lateWin);
  const hOnly: Record<string, unknown> = { [E.HISTORY_EARLY_KEYS.taken]: true };
  const cOnly: Record<string, unknown> = { [C.CHARACTERS_EARLY_KEYS.taken]: true };
  const lateH = await boot("/history", "ok", hOnly);
  const lateC = await boot("/history", "ok", cOnly);
  check("EB2 a boot that runs after both takes starts no read and writes no key; with one mark only the other read starts", [
    tookNothing, lateWin[E.HISTORY_EARLY_KEYS.taken], lateWin[C.CHARACTERS_EARLY_KEYS.taken], late.calls.length, late.threw, late.value, late.chars, late.at, late.charsAt,
    lateH.calls.map((c) => c.url), lateH.at, lateC.calls.map((c) => c.url), lateC.charsAt,
  ], [[null, null], true, true, 0, false, "none", "none", "undefined", "undefined", ["/api/characters"], "undefined", ["/api/history/read?k=1&trash=1"], "undefined"]);
  const host = (at: unknown) => ({ [E.HISTORY_EARLY_KEYS.answer]: Promise.resolve(goodBody), [E.HISTORY_EARLY_KEYS.at]: at }) as Record<string, unknown>;
  const h1 = host(1000);
  const first = E.takeHistoryEarly(h1, 1500);
  const again = E.takeHistoryEarly(h1, 1600);
  check("EB3 takeHistoryEarly: once (both keys cleared, the taken mark left), only under 10 s; older, from the future or without a time → none", [
    !!first, again, h1[E.HISTORY_EARLY_KEYS.answer], h1[E.HISTORY_EARLY_KEYS.at], h1[E.HISTORY_EARLY_KEYS.taken], E.takeHistoryEarly(host(1000), 11_001), E.takeHistoryEarly(host(1000), 999), E.takeHistoryEarly(host(undefined), 1000), E.takeHistoryEarly(undefined), E.HISTORY_EARLY_MAX_MS,
  ], [true, null, undefined, undefined, true, null, null, null, null, 10_000]);
  const urls: string[] = [];
  const net = (async (u: string | URL | Request) => { urls.push(String(u)); return new Response(JSON.stringify(goodBody), { status: 200 }); }) as typeof fetch;
  const sig = () => new AbortController().signal;
  const kinds = async (rs: Promise<unknown>[]) => (await Promise.all(rs)).map((r) => Object.keys(r as object)[0]);
  const gone = new AbortController();
  const early = (v: unknown) => Promise.resolve(v);
  const usedEarly = await kinds([readHistoryFirst(sig(), net, early(goodBody))]);
  const n0 = urls.length;
  const fellBack = await kinds([readHistoryFirst(sig(), net, early(null)), readHistoryFirst(sig(), net, early({ wf: {} })), readHistoryFirst(sig(), net, Promise.reject(new Error("x"))), readHistoryFirst(sig(), net, null)]);
  const n1 = urls.length;
  const abortedWhile = readHistoryFirst(gone.signal, net, new Promise((r) => setTimeout(() => r(goodBody), 5)));
  gone.abort();
  check("EB4 readHistoryFirst: a clean early answer is used with no request; null / wrong shape / a rejection / none → the route read (one each); the page left while it waited → aborted", [
    usedEarly, n0, fellBack, n1 - n0, urls.slice(n0), await kinds([abortedWhile]),
  ], [["ok"], 0, ["ok", "ok", "ok", "ok"], 4, Array(4).fill("/api/history/read?k=1&trash=1"), ["aborted"]]);
  const { readFileSync } = await import("node:fs");
  const hook = readFileSync("src/components/history/useHistoryRuns.ts", "utf8");
  const lay = readFileSync("src/app/layout.tsx", "utf8");
  const rt = readFileSync("src/components/history/historyRoute.ts", "utf8");
  // the boot is an async inline module ahead of every plain inline script: a plain one waits for every stylesheet ahead of
  // it and holds the parser there (the theme's does), so a boot after one would leave only once the stylesheets are in
  const modAt = lay.indexOf('<script type="module" async dangerouslySetInnerHTML={{ __html: HISTORY_EARLY_BOOT }} />');
  const plainAt = lay.search(/<script dangerouslySetInnerHTML=/);
  check("EB5 the wiring: the layout runs the boot as an async module ahead of every plain inline script, once; the hook's first pass (nothing held, k 1) takes it, every other route read does not; one URL builder", [
    modAt > lay.indexOf("<body") && plainAt > modAt && (lay.match(/__html: HISTORY_EARLY_BOOT/g) ?? []).length === 1 && !/\bthis\b/.test(E.HISTORY_EARLY_BOOT),
    /const r = !prev && k === 1 \? await readHistoryFirst\(ctl\.signal\) : await readHistoryRoute\(k, true, ctl\.signal\);/.test(hook),
    (hook.match(/readHistoryFirst\(/g) ?? []).length, (hook.match(/takeHistoryEarly/g) ?? []).length,
    /import \{ historyReadUrl, takeHistoryEarly \} from "@\/lib\/early\/historyEarly";/.test(rt), /=> `\/api\/history\/read/.test(rt),
  ], [true, true, 1, 0, true, false]);
}

// ── EB6 · the early snapshot is read before the Realtime channel joins: a run it shows running that finishes before the
//   join sends no event. The net is the hook's 10 s poll: the early answer is kept on the SAME path as the route's (one
//   `got`, one keep), a running run is `live`, and while any run is live the poll asks a live re-read (direct reads,
//   never the early answer again). React renders the boot as written; a build newer than the layout carries it ahead of
//   every plain inline script.
{
  const { readFileSync, existsSync, statSync } = await import("node:fs");
  const E = await import("@/lib/early/historyEarly");
  const hook = readFileSync("src/components/history/useHistoryRuns.ts", "utf8");
  const running = runFromWorkflow(wf({ id: "44645a6b-aaaa-4bbb-8ccc-0000000000e6", status: "running", name: "Wan 3.0 · one call", created_at: "2026-10-11T21:15:21Z", started_at: "2026-10-11T21:15:22Z" }), [], [], IDX);
  const finished = runFromWorkflow(wf({ id: "44645a6b-aaaa-4bbb-8ccc-0000000000e6", status: "succeeded", name: "Wan 3.0 · one call", created_at: "2026-10-11T21:15:21Z", started_at: "2026-10-11T21:15:22Z" }), [], [], IDX);
  check("EB6 a run the early snapshot shows running is live (the poll runs), the same run read again finished is not", [running.live, finished.live], [true, false]);
  check("EB6 the wiring: the first pass's answer (early or route) lands in one got; the poll: 10 s, while any run is live, a live re-read; the live pass takes no early answer", [
    /if \("ok" in r\) got = \{ page: r\.ok, trashed: new Set\(r\.ok\.trashed \?\? \[\]\) \};/.test(hook),
    (hook.match(/keep\(\{ wf, bar, batches, chars, trashed: got\.trashed \}\)/g) ?? []).length,
    /const POLL_MS = 10_000;/.test(hook),
    /const live = \(runs \?\? \[\]\)\.some\(\(r\) => r\.live\);/.test(hook),
    /if \(!live\) return;\s*const t = setInterval\(\(\) => \{\s*if \([^)]*visibilityState !== "hidden"\) void load\("live"\);\s*\}, POLL_MS\);[^]*?\}, \[live, load\]\);/.test(hook),
    /const full = wantFull\.current \|\| !prev;/.test(hook) && /if \(mode !== "live"\) wantFull\.current = true;/.test(hook),
  ], [true, 1, true, true, true, true]);
  const html = renderToStaticMarkup(h("div", null, h("script", { type: "module", async: true, dangerouslySetInnerHTML: { __html: E.HISTORY_EARLY_BOOT } })));
  check("EB6 React renders the boot in place, type=module and async kept", html, `<div><script type="module" async="">${E.HISTORY_EARLY_BOOT}</script></div>`);
  // the built page, when a `next build` newer than the layout and the boot is in .next (a stale or missing build says
  // nothing about this source: not checked, and said so)
  const BUILT = ".next/server/app/login.html";
  const builtAt = existsSync(BUILT) ? statSync(BUILT).mtimeMs : 0;
  if (builtAt > Math.max(statSync("src/app/layout.tsx").mtimeMs, statSync("src/lib/early/historyEarly.ts").mtimeMs)) {
    const built = readFileSync(BUILT, "utf8");
    const mod = built.indexOf(`<script type="module" async="">${E.HISTORY_EARLY_BOOT}</script>`);
    const firstInline = built.search(/<script>(?!<\/script>)/);
    check("EB6 the built page carries the boot once, as the async module, ahead of every plain inline script", [built.split(E.HISTORY_EARLY_BOOT).length - 1, mod > 0, firstInline > mod], [1, true, true]);
  } else console.log("  (EB6: no build newer than the layout in .next, the built-page check is not run)");
}

// ── EB7 · an early read waiting → the first pass runs at mount (no wait for the channel's user check); the channel's
//   own pass is then a live re-read, once; a later (re)subscribe is a full read again
{
  const { readFileSync } = await import("node:fs");
  const E = await import("@/lib/early/historyEarly");
  const K = E.HISTORY_EARLY_KEYS;
  const box = (over: Record<string, unknown>) => ({ [K.answer]: Promise.resolve(null), [K.at]: 1000, ...over }) as Record<string, unknown>;
  const kept = box({});
  const looks = [E.hasHistoryEarly(kept, 1500), E.hasHistoryEarly(kept, 1600)];
  check("EB7 hasHistoryEarly: a waiting read under 10 s → true, and the look clears nothing; taken, older, from the future, no time, no promise, no window → false", [
    looks, typeof kept[K.answer], kept[K.at], kept[K.taken],
    E.hasHistoryEarly(box({ [K.taken]: true }), 1500), E.hasHistoryEarly(box({}), 11_001), E.hasHistoryEarly(box({}), 999),
    E.hasHistoryEarly(box({ [K.at]: undefined }), 1500), E.hasHistoryEarly(box({ [K.answer]: null }), 1500), E.hasHistoryEarly(box({ [K.answer]: {} }), 1500), E.hasHistoryEarly(undefined),
  ], [[true, true], "object", 1000, undefined, false, false, false, false, false, false, false]);
  const hook = readFileSync("src/components/history/useHistoryRuns.ts", "utf8");
  const mountAt = hook.search(/useEffect\(\(\) => \{\s*if \(!hasHistoryEarly\(\)\) return;\s*earlyFirst\.current = true;\s*void load\(\);\s*\}, \[load\]\);/);
  const chanAt = hook.indexOf('useUserRowsChannel<{ id: string }>("workflow_runs"');
  check("EB7 the wiring: the mount asks the first pass when an early read waits, ahead of the channel; the channel's pass is live once, then full", [
    mountAt > 0 && chanAt > mountAt,
    // HB1 REPIN (2026-12-14): the channel's call takes a fifth argument (forgetRunImages: a (re)join forgets the run
    // events' images — historyLive.runEventMovesNothing); the pass is unchanged
    /async \(\{ cancelled \}\) => \{\s*const mode = earlyFirst\.current \? "live" : "full";\s*earlyFirst\.current = false;\s*if \(!cancelled\(\)\) await load\(mode\);\s*\}, forgetRunImages\);/.test(hook),
    // HK1 REPIN (2026-12-13): a second one — a kept list's paint starts the first pass at mount too, only when none
    // started yet (historyKept.ts); the channel's pass is then live once, as after the boot's read
    (hook.match(/earlyFirst\.current = true/g) ?? []).length,
    /if \(!earlyFirst\.current && !reading\(\)\) \{\s*earlyFirst\.current = true;\s*void load\(\);\s*\}/.test(hook),
  ], [true, true, 2, true]);
}

// ── EB8 · the character list from the boot: fetchCharacters' read (readCharacterList) takes it once, under 10 s, a clean
//   answer only, the taken mark set first; anything else is the GET. With nothing early — every other page — it is the
//   same GET as before (the same URL and init), and only that
{
  const { readFileSync } = await import("node:fs");
  const C = await import("@/lib/early/charactersEarly");
  const { readCharacterList } = await import("@/lib/characters");
  const K = C.CHARACTERS_EARLY_KEYS;
  const was = globalThis.fetch;
  const asked: { url: string; init: unknown }[] = [];
  globalThis.fetch = (async (u: string | URL | Request, init?: RequestInit) => {
    asked.push({ url: String(u), init });
    return new Response(JSON.stringify({ characters: [{ id: "net" }] }), { status: 200 });
  }) as typeof fetch;
  try {
    const now = Date.now();
    const run = async (host: Record<string, unknown> | undefined) => {
      const n = asked.length;
      const list = (await readCharacterList(host)) as unknown as { id: string }[];
      return [list.map((c) => c.id).join(","), asked.length - n];
    };
    const early = (v: unknown, at: unknown = now) => ({ [K.answer]: v, [K.at]: at }) as Record<string, unknown>;
    const plain = await run(undefined);
    const emptyHost: Record<string, unknown> = {};
    const empty = await run(emptyHost);
    const clean = early(Promise.resolve({ characters: [{ id: "early" }] }));
    const used = await run(clean);
    const again = await run(clean);
    const rest = [];
    for (const host of [
      early(Promise.resolve(null)), early(Promise.resolve({ list: [] })), early(Promise.reject(new Error("x"))),
      early(Promise.resolve({ characters: [{ id: "early" }] }), now - 11_000), early(Promise.resolve({ characters: [{ id: "early" }] }), null),
    ]) rest.push(await run(host));
    check("EB8 readCharacterList: no early read (every other page) → the GET alone, the same init as before; a clean early answer → no GET, once, the mark set; null / wrong shape / a rejection / 11 s old / no time → the GET", [
      plain, asked[0]?.url, asked[0]?.init, empty, emptyHost[K.taken], used, clean[K.taken], clean[K.answer], again, rest,
    ], [["net", 1], "/api/characters", { method: "GET", cache: "no-store" }, ["net", 1], true, ["early", 0], true, undefined, ["net", 1], Array(5).fill(["net", 1])]);
  } finally {
    globalThis.fetch = was;
  }
  const src = readFileSync("src/lib/characters.ts", "utf8");
  check("EB8 the wiring: fetchCharacters reads through readCharacterList (the cache unchanged around it); a character write drops the early list before it is sent", [
    /cachedFetch\(CHARACTERS_KEY, \(\) => readCharacterList\(\), \{ focusFresh: true \}\)/.test(src),
    // REPIN (C1 / C2, 12-13): the write drops both early reads (the list, her Made with page — characterEarly.ts
    // dropCharacterEarly, which leaves the list's mark as takeCharactersEarly did) at its start AND when it answers; the
    // list's GET is CHARACTERS_READ_PATH (the boots' URL, the same "/api/characters" — asked[0] above)
    /const write = <T>\(method: ApiMethod, url: string, body: unknown\) => \{\s*dropCharacterEarly\(\);\s*return call<T>\(method, url, body\)\.finally\(\(\) => \{\s*dropCharacterEarly\(\);\s*invalidate\(CHARACTERS_KEY\);\s*\}\);/.test(src),
    (src.match(/"GET", CHARACTERS_READ_PATH\)/g) ?? []).length, C.CHARACTERS_READ_PATH,
  ], [true, true, 1, "/api/characters"]);
}

// ── AO2 (2026-12-17): a row added from outside the app (lib/mcp/appAdd.ts params.outside) — its bar name = the engine
//    it was said to be made the way of, else the run's model name, marked MCP ──
{
  const { barWorkflowOf } = await import("@/components/history/historyModel");
  const run = { model: "atlascloud/happywan/reference-to-video", name: "HappyWan Reference-to-video", kind: "video", inputs: {}, sent: {} };
  check("AO2 barWorkflowOf: an outside row = \"<engine> · MCP\" (else the run's name · MCP); a plain model run keeps its name", [
    barWorkflowOf({ mode: "model", model: "atlas", params: { run, outside: { engine: "Motion control" } } }).name,
    barWorkflowOf({ mode: "model", model: "atlas", params: { run, outside: {} } }).name,
    barWorkflowOf({ mode: "model", model: "atlas", params: { run } }).name,
  ], ["Motion control · MCP", "HappyWan Reference-to-video · MCP", "HappyWan Reference-to-video"]);
}

console.log(`history:ui-golden ${pass}/${pass + fail} ${fail ? "FAILED" : "OK"}`);
process.exit(fail ? 1 : 0);
