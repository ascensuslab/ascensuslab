// Feed UI golden (Hairline, slice U1, 2026-10-12 — rewritten for the Hairline Feed: Hairline README §1–2, Feed.dc.html,
// FeedFilter.dc.html; opus5-changes/2026-10-12-hairline/u1/NOTES.md. First written 2026-10-07, slice U5): offline, no
// network, no browser — the Feed's pure rules and its markup rendered to a string (react-dom/server: effects never run,
// so this is what the page paints before anything loads).
//   (a), (b), (d) the run rules the Feed still stands on (feed/jobsView): the stamp, the grouping (a batch's rows as ONE
//       run through its parents), the model fact. ((c) the badge, (e) RailRun and (f) "Run with…" went with the Studio's
//       gallery and lightbox — Hairline U8, 2026-10-13.)
//   (g) the outputs (feedItems feedItemsOf): one per output, the real shapes (9:16 · 16:9 · 3:4 · a swap ×4), the
//       statuses (done / running / failed), the run and the ids ("c1e4/c-001" · the run id alone · the row's own), the
//       names (a bar row → its system workflow's; a run → its workflow's), the order (a run's rows together)
//   (h) the grid's numbers: the flex values for a 6-item list at size 2 (H 210), the row heights, the squares N, the
//       filler, the phone's
//   (i) the sections for a known set: By day ("Today" · "Thursday 8 October · 6 made · 1 running · 1 failed"), By run
//       ("Run c1e4" · "Today · 2 finished · 1 running · $1.52 spent", "One-offs · Today"), Everything (no heading)
//   (j) the filter (filterItems, filterCharactersOf) and the ambient (ambientOf)
//   (k) the markup: the tiles' states (the length, Failed, the running blur class, the open outline), rows vs squares,
//       the headings, zero <video>; the filter popover's strings; the tools' tooltips
//   (l) the lightbox's item (lightboxItemOf): Made from, the Info rows, the file, Open workflow
//   (m) U9 (2026-10-13) the lightbox's "Side by side": compareSourceOf (a video → its own-storage Clip, a picture → its
//       first own-storage picture, else none), the words, the top bar's button + the keys hint only with an original
//       (never on Trending), off on open; ComparePair's markup (two players — the original muted, the output with the
//       sound — each with its own controls, the tags, "⇄ Swap sides", the shared "Together" bar; pictures: two files, no
//       bar); the link rules (Daniel 2026-10-13 ~07:40: togetherStartOf, followOf, linkWordOf); the phone's action bar
//   (o) OS1 (2026-10-19): the lightbox's "Open in the Studio" on the three REAL rows (scripts/fixtures/studio/): present for the
//       Qwen swap, the Wan workflow row and the old Wan bar row (their addresses), hidden for an upscale; the rail's row
//       (desktop, under Open workflow) and the phone details sheet's; never on Trending
//   (n) PG1 (2026-10-19): a running swap tile's 2 px bar at its foot by the worker's percent (the words in its tooltip,
//       none on the tile; the sweep while the prompt is written); a running Wan tile: none
//   (p) AR5 (2026-10-24): failed cards out (feedJobsOf — and the rows moved to Trash here); Select mode's rules (a click
//       picks the ROW — a swap ×2 lights both; a running output cannot be picked; `n` counts the outputs that leave;
//       hidden; Select all); the grid in Select mode (the checkboxes, the rings, a running tile .45 and aria-disabled,
//       no "Open"); the strip's Select (desktop after a divider; the phone Select / Done); the set bar (`2 selected` ·
//       `Select all 5` · `Clear` · `Move 2 to Trash`; nothing selected: the hint, the verb off); the phone's summary and
//       action bar; the Feed's query (useJobsFeed feedFilter: `status not in (failed,error,cancelled)` + `trashed_at is
//       null` once phase-bk is there; feedRead: refused for the column → asked again without it; not ready → never asked)
//   (q) AR3 (2026-10-24): a bulk Image run (Trending's Recreate … with Qwen — one batch, a child per post): its swap rows
//       join their batch (groupRuns — the carousel group's rule: together, one run), the pictures in item order with the
//       batch's ids ("ab3c/p-001" …), the workflow's name, a "Run ab3c" section By run; a swap of a run with no batch
//       and a swap whose batch the Feed has not read stay as before
//                                                                         npm run feed:ui-golden   (exit 0 = N/N OK)
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { gpuUsd } from "@/lib/pricing";
import { feedRunOf, groupRuns, modelNameOf } from "@/components/feed/jobsView";
import FeedGridMod from "@/components/feed/FeedGrid";
import FeedFilterMod, { FILTER_COPY, FeedFilterSheet as FeedFilterSheetMod, FeedTools as FeedToolsMod, phoneToggle } from "@/components/feed/FeedFilter";
import {
  ROW_H,
  ROW_H_PHONE,
  SQUARE_N,
  SQUARE_N_PHONE,
  ambientOf,
  dayLabel,
  feedItemsOf,
  filterCharactersOf,
  filterItems,
  lightboxItemOf,
  lightboxItemsOf,
  money,
  ratioWords,
  sectionsOf,
  tileFlex,
  type FeedRuns,
  type FeedStatus,
} from "@/components/feed/feedItems";
import LightboxMod from "@/components/lightbox/Lightbox";
import PhoneLightboxMod from "@/components/lightbox/PhoneLightbox";
import ComparePairMod from "@/components/lightbox/ComparePair";
import { LB_COPY, compareHeightOf, compareSourceOf, followOf, linkWordOf, shortNameOf, togetherStartOf, type LbItem } from "@/components/lightbox/lightboxModel";
import { rowToJob, type GenRow, type Job } from "@/lib/jobs";
import { readFileSync } from "node:fs";
import type { CharacterWithAssets } from "@/lib/characters";

// tsx loads the .tsx components as CommonJS: an ESM default import is then the whole module — take its `default`
const comp = <T,>(m: T): T => (typeof m === "function" ? m : (m as unknown as { default: T }).default);
const FeedGrid = comp(FeedGridMod);
const FeedFilter = comp(FeedFilterMod);
const FeedTools = comp(FeedToolsMod);
const FeedFilterSheet = comp(FeedFilterSheetMod);
const Lightbox = comp(LightboxMod);
const PhoneLightbox = comp(PhoneLightboxMod);
const ComparePair = comp(ComparePairMod);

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
  // one run, no item index (a map step's rows): oldest first
  const m1 = row("m1", 30, stamp(SOLO, "edit"));
  const m2 = row("m2", 20, stamp(SOLO, "edit"));
  const m3 = row("m3", 10, stamp(SOLO, "edit"));
  check("(b) a map step's rows (no item index): one group, oldest first", groupRuns([m1, m2, m3]).groups.get("m1")?.items.map((j) => j.id), ["m3", "m2", "m1"]);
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
}

// ── (g) the outputs ──
// local times (the labels read the machine's day): Thursday 8 October 2026, 20:00
const at = (d: number, hh: number, mm = 0) => new Date(2026, 9, d, hh, mm).getTime();
const NOW = at(8, 20);
const RUN_ID = "c1e4a0b2-0000-4000-8000-0000000000aa";
const CLIP = `${S}/uploads/${USER}/1-clip01.mp4`;
const FACE = `${S}/characters/${USER}/elena/face.jpg`;
const png = (id: string, k: number) => `${S}/generations/${USER}/${id}/output_${k}.png`;
const who = (name: string) => ({ job: { clip: { url: CLIP, name: "clip01.mp4" }, characters: [{ name, face: { url: FACE } }] } });
const item = (i: number, status: Job["status"], startedAt: number) =>
  row(`0c41d000-0000-4000-8000-00000000000${i}`, startedAt, { ...stamp(RUN_ID, "video", i), ...who("Elena/Valentine"), atlasUsd: 0.76, references: { face: { assetId: "a1", url: FACE } } }, {
    status,
    ...(status === "done" ? {} : { images: [] }),
  });
const wide = row("a7f00000-0000-4000-8000-000000000001", at(8, 18), { ...who("Elena/Valentine"), width: 1280, height: 720, settings: { resolution: "720p", duration: 14 }, atlasUsd: 1.71 });
const swapJob: Job = {
  id: "41d20000-0000-4000-8000-000000000001",
  dbId: "41d20000-0000-4000-8000-000000000001",
  seed: 1,
  prompt: "",
  width: 0,
  height: 0,
  status: "done",
  images: [png("41d2", 0), png("41d2", 1)],
  startedAt: at(8, 17),
  mode: "swap",
  model: "qwen21-bfs",
  params: { swap: { batch: 2, canvasUrl: `${S}/uploads/${USER}/2-canvas.jpg`, refs: { head: FACE }, characterName: "Aria" }, gpuSeconds: 100 },
};
const failed = row("de890000-0000-4000-8000-000000000001", at(8, 16), who("Elena/Valentine"), { status: "error", images: [], error: "the clip has no person in the first second" });
const yday = row("5f130000-0000-4000-8000-000000000001", at(7, 12), { ...who("Aria"), settings: { resolution: "480p", duration: 12, ratio: "9:16" } });
const JOBS = [item(1, "done", at(8, 19, 1)), wide, item(2, "generating", at(8, 19, 2)), swapJob, item(0, "done", at(8, 19, 0)), failed, yday];
const RUNS: FeedRuns = new Map([[RUN_ID, { parent: null, workflowId: "11112222-0000-4000-8000-000000000000", slug: "wan-one-call", name: "Wan 3.0 · one call" }]]);
const ITEMS = feedItemsOf(JOBS, RUNS, []);
{
  check("(g) every output, in the page's order: the run's rows together by item, a swap's two pictures, newest first", ITEMS.map((x) => x.id), [
    "c1e4/c-001",
    "c1e4/c-002",
    "c1e4/c-003",
    "a7f0",
    "41d2/p-001",
    "41d2/p-002",
    "de89",
    "5f13",
  ]);
  check("(g) the statuses", ITEMS.map((x) => x.status), ["done", "done", "running", "done", "done", "done", "failed", "done"]);
  check("(g) the real shapes", ITEMS.map((x) => x.ratio), ["9:16", "9:16", "9:16", "16:9", "3:4", "3:4", "9:16", "9:16"]);
  check("(g) the names: the run's workflow, a bar row's system workflow", [...new Set(ITEMS.map((x) => x.name))], ["Wan 3.0 · one call", "Video · Wan 3.0", "Image · Qwen 2.1"]);
  check("(g) the runs: the workflow's (3 outputs), the swap's own (2), none for a one-output bar row", ITEMS.map((x) => (x.run ? `${x.run.id.slice(0, 4)}:${x.run.outputs}` : null)), [
    "c1e4:3",
    "c1e4:3",
    "c1e4:3",
    null,
    "41d2:2",
    "41d2:2",
    null,
    null,
  ]);
  check("(g) the originals on finished outputs, the source on a running / failed one", ITEMS.map((x) => [x.url ? "url" : null, x.still ? "still" : null]), [
    ["url", null],
    ["url", null],
    [null, "still"],
    ["url", null],
    ["url", null],
    ["url", null],
    [null, "still"],
    ["url", null],
  ]);
  check("(g) the lengths (a picture has none)", ITEMS.map((x) => x.seconds), [10, 10, 10, 14, 0, 0, 10, 12]);
  check("(g) the workflow it opens", [ITEMS[0].workflowRef, ITEMS[3].workflowRef], ["11112222-0000-4000-8000-000000000000", null]);
  check("(g) ratioWords: snaps within 3 %, else w:h", [ratioWords(480 / 854), ratioWords(704 / 1280), ratioWords(1), ratioWords(2.5), ratioWords(0)], ["9:16", "9:16", "1:1", "2.50:1", ""]);
  const solo = feedItemsOf([row("b07e0000-0000-4000-8000-000000000001", 10, stamp("b07e1111-0000-4000-8000-000000000000"))], new Map());
  check("(g) a single-output run: the run id alone", solo.map((x) => x.id), ["b07e"]);
}

// ── (h) the grid's numbers ─────────────────────────────────────────────────────────────────────────────────────
{
  check("(h) the row heights and the squares' columns (README)", [ROW_H, SQUARE_N], [[120, 160, 210, 270, 340], [16, 13, 10, 8, 6]]);
  check("(h) the phone (phone CHANGES §1 Grid): rows at 132 px and squares 4 across at the default level; the levels around them", [ROW_H_PHONE, SQUARE_N_PHONE, ROW_H_PHONE[2], SQUARE_N_PHONE[2]], [[75, 101, 132, 170, 214], [6, 5, 4, 3, 2], 132, 4]);
  const six = ITEMS.slice(0, 6);
  check("(h) the flex values for a 6-item list at size 2 (H 210)", six.map((x) => tileFlex(x.ar, ROW_H[2])), [
    "0.5625 1 118px",
    "0.5625 1 118px",
    "0.5625 1 118px",
    "1.7778 1 373px",
    "0.7500 1 158px",
    "0.7500 1 158px",
  ]);
  const grid = renderToStaticMarkup(h(FeedGrid, { sections: sectionsOf(six, "all", NOW), shape: "rows", size: 2 }));
  check("(h) rendered: each tile's flex + its real aspect-ratio, then the filler", [
    [...grid.matchAll(/style="flex:([^;]+);aspect-ratio:([^"]+)"/g)].map((m) => `${m[1]} | ${m[2]}`),
    count(grid, 'style="flex:100000 1 0px;height:0"'),
  ], [
    [
      "0.5625 1 118px | 0.5625",
      "0.5625 1 118px | 0.5625",
      "0.5625 1 118px | 0.5625",
      "1.7778 1 373px | 1.7778",
      "0.7500 1 158px | 0.7500",
      "0.7500 1 158px | 0.7500",
    ],
    1,
  ]);
  const sq = renderToStaticMarkup(h(FeedGrid, { sections: sectionsOf(six, "all", NOW), shape: "square", size: 2 }));
  check("(h) squares at size 2: 10 columns, 1:1 tiles, no flex, no filler", [
    count(sq, "grid-template-columns:repeat(10, minmax(0, 1fr))"),
    count(sq, "aspect-ratio:1 / 1"),
    count(sq, "flex:"),
    count(sq, "fd-filler"),
  ], [1, 6, 0, 0]);
  const sizes = [0, 1, 2, 3, 4].map((z) => renderToStaticMarkup(h(FeedGrid, { sections: sectionsOf(six, "all", NOW), shape: "square", size: z })).match(/repeat\((\d+),/)?.[1]);
  check("(h) squares N by size", sizes, ["16", "13", "10", "8", "6"]);
  const phoneRows = renderToStaticMarkup(h(FeedGrid, { sections: sectionsOf(six, "all", NOW), shape: "rows", size: 2, phone: true }));
  check("(h) the phone's rows: flex <ar> 1 <ar × 132>px", [...phoneRows.matchAll(/style="flex:([^;]+);/g)].map((m) => m[1]).slice(0, 5), [
    "0.5625 1 74px",
    "0.5625 1 74px",
    "0.5625 1 74px",
    "1.7778 1 235px",
    "0.7500 1 99px",
  ]);
  const phoneSq = renderToStaticMarkup(h(FeedGrid, { sections: sectionsOf(six, "all", NOW), shape: "square", size: 2, phone: true }));
  check("(h) the phone's squares: 4 across", count(phoneSq, "grid-template-columns:repeat(4, minmax(0, 1fr))"), 1);
  const small = renderToStaticMarkup(h(FeedGrid, { sections: sectionsOf(six.slice(0, 1), "all", NOW), shape: "rows", size: 0 }));
  const big = renderToStaticMarkup(h(FeedGrid, { sections: sectionsOf(six.slice(0, 1), "all", NOW), shape: "rows", size: 4 }));
  check("(h) − / + move H: 120 at the smallest, 340 at the biggest", [small.match(/flex:([^;]+);/)?.[1], big.match(/flex:([^;]+);/)?.[1]], ["0.5625 1 68px", "0.5625 1 191px"]);
}

// ── (i) the sections ───────────────────────────────────────────────────────────────────────────────────────────
{
  check("(i) dayLabel: Today · Yesterday · the weekday in the week · the date before", [dayLabel(at(8, 1), NOW), dayLabel(at(7, 23), NOW), dayLabel(at(5, 9), NOW), dayLabel(at(1, 9), NOW), dayLabel(new Date(2025, 11, 31).getTime(), NOW)], [
    "Today",
    "Yesterday",
    "Monday",
    "1 October",
    "31 December 2025",
  ]);
  const old = row("26ab0000-0000-4000-8000-000000000001", at(8, 9), who("Aria"), { startedAt: new Date(2026, 8, 26, 14).getTime() });
  check("(i) an older day's heading reads its date once (Fable 2026-10-12): \"Saturday 26 September\" + \"1 made\"", sectionsOf(feedItemsOf([old], new Map()), "day", NOW).map((s) => [s.title, s.facts]), [["Saturday 26 September", "1 made"]]);
  check("(i) …and a recent weekday keeps its word + the long date", sectionsOf(feedItemsOf([row("26ab0000-0000-4000-8000-000000000002", at(5, 9))], new Map()), "day", NOW).map((s) => [s.title, s.facts]), [["Monday", "Monday 5 October · 1 made"]]);
  check("(i) By run on an older day: \"One-offs · 26 September\"", sectionsOf(feedItemsOf([old], new Map()), "run", NOW).map((s) => s.title), ["One-offs · 26 September"]);
  const all = sectionsOf(ITEMS, "all", NOW);
  check("(i) Everything: one section, no heading", all.map((s) => [s.title, s.facts, s.items.length]), [["", "", 8]]);
  const day = sectionsOf(ITEMS, "day", NOW);
  check("(i) By day: the headings", day.map((s) => [s.title, s.facts, s.items.length]), [
    ["Today", "Thursday 8 October · 7 made · 1 running · 1 failed", 7],
    ["Yesterday", "Wednesday 7 October · 1 made", 1],
  ]);
  const run = sectionsOf(ITEMS, "run", NOW);
  check("(i) By run: a section per multi-output run, then the one-offs, per day", run.map((s) => [s.title, s.facts, s.items.map((x) => x.id)]), [
    ["Run c1e4", "Today · 2 finished · 1 running · $1.52 spent", ["c1e4/c-001", "c1e4/c-002", "c1e4/c-003"]],
    ["Run 41d2", `Today · 2 finished · ${money(gpuUsd(100))} spent`, ["41d2/p-001", "41d2/p-002"]],
    ["One-offs · Today", "2", ["a7f0", "de89"]],
    ["One-offs · Yesterday", "1", ["5f13"]],
  ]);
  const free = sectionsOf(feedItemsOf([item(0, "done", at(8, 9)), item(1, "error", at(8, 9, 1))].map((j) => ({ ...j, params: { ...j.params, atlasUsd: 0 } })), RUNS), "run", NOW);
  check("(i) nothing spent → no spent words (a zero price is never shown)", free[0].facts, "Today · 1 finished · 1 failed");
  const html = renderToStaticMarkup(h(FeedGrid, { sections: run, shape: "rows", size: 2 }));
  check("(i) rendered headings: the title (600) and the facts", [...html.matchAll(/<div class="fd-head"><span class="t">([^<]*)<\/span><span class="f">([^<]*)<\/span><\/div>/g)].map((m) => `${m[1]} | ${text(m[2])}`), [
    "Run c1e4 | Today · 2 finished · 1 running · $1.52 spent",
    `Run 41d2 | Today · 2 finished · ${money(gpuUsd(100))} spent`,
    "One-offs · Today | 2",
    "One-offs · Yesterday | 1",
  ]);
}

// ── (j) the filter and the ambient ─────────────────────────────────────────────────────────────────────────────
{
  check("(j) no filter: everything", filterItems(ITEMS, new Set(), new Set()).length, 8);
  check("(j) a character (lower case, any subject)", filterItems(ITEMS, new Set(["aria"]), new Set()).map((x) => x.id), ["41d2/p-001", "41d2/p-002", "5f13"]);
  check("(j) statuses (several at once)", filterItems(ITEMS, new Set(), new Set(["running", "failed"])).map((x) => x.id), ["c1e4/c-003", "de89"]);
  check("(j) both", filterItems(ITEMS, new Set(["elena/valentine"]), new Set(["done"])).map((x) => x.id), ["c1e4/c-001", "c1e4/c-002", "a7f0"]);
  check("(j) the Character rows: the names the outputs carry, their counts", filterCharactersOf(ITEMS, []).map((c) => [c.name, c.n, c.avatar]), [
    ["Elena/Valentine", 5, null],
    ["Aria", 3, null],
  ]);
  const elena = { id: "e1", name: "Elena/Valentine", assets: [] } as unknown as CharacterWithAssets;
  check("(j) a saved character comes first, its count from the outputs", filterCharactersOf(ITEMS, [elena]).map((c) => [c.name, c.n]), [
    ["Elena/Valentine", 5],
    ["Aria", 3],
  ]);
  check("(j) the ambient: the newest finished output's still (a video's poster)", ambientOf(ITEMS), `${mp4("0c41d000-0000-4000-8000-000000000001")}.poster.jpg`);
  check("(j) no finished output → none", ambientOf(ITEMS.filter((x) => x.status !== "done")), null);
}

// ── (k) the markup ─────────────────────────────────────────────────────────────────────────────────────────────
{
  const html = renderToStaticMarkup(h(FeedGrid, { sections: sectionsOf(ITEMS, "all", NOW), shape: "rows", size: 2, openKey: ITEMS[1].key }));
  const tile = (key: string) => html.match(new RegExp(`<div class="fd-tile[^"]*"[^>]*data-key="${key.replace(/[#]/g, "\\$&")}"[\\s\\S]*?(?=<div class="fd-tile|<div class="fd-filler)`))?.[0] ?? "";
  check("(k) the tiles' classes: status + the open one", [...html.matchAll(/<div class="(fd-tile[^"]*)"/g)].map((m) => m[1]), [
    "fd-tile done",
    "fd-tile done open",
    "fd-tile running",
    "fd-tile done",
    "fd-tile done",
    "fd-tile done",
    "fd-tile failed",
    "fd-tile done",
  ]);
  check("(k) finished: the length bottom-right, clickable", [text(tile(ITEMS[3].key).match(/<span class="fd-dur">[^<]*<\/span>/)?.[0] ?? ""), count(tile(ITEMS[3].key), 'role="button"')], ["0:14", 1]);
  check("(k) a picture: no length", count(tile(ITEMS[4].key), "fd-dur"), 0);
  check("(k) running: its source still, no length, not clickable", [count(tile(ITEMS[2].key), "fd-media"), count(tile(ITEMS[2].key), "fd-dur"), count(tile(ITEMS[2].key), 'role="button"')], [1, 0, 0]);
  check("(k) failed: \"Failed\", no length, not clickable", [text(tile(ITEMS[6].key).match(/<span class="fd-fail">[^<]*<\/span>/)?.[0] ?? ""), count(tile(ITEMS[6].key), "fd-dur"), count(tile(ITEMS[6].key), 'role="button"')], ["Failed", 0, 0]);
  check("(k) the ids ride the tiles", count(html, 'data-id="c1e4/c-002"'), 1);
  check("(k) zero <video> at rest (INSTANT: stills only)", count(html, "<video"), 0);
  check("(k) a picture's 400 variant; a video's poster variant", [
    count(html, `/cdn-cgi/image/width=400,quality=78,format=auto/generations/${USER}/41d2/output_0.png`),
    count(html, `/cdn-cgi/image/width=400,quality=78,format=auto/generations/${USER}/a7f00000-0000-4000-8000-000000000001/output_0.mp4.poster.jpg`),
  ], [1, 1]);
  const pop = renderToStaticMarkup(
    h(FeedFilter, {
      order: "run",
      characters: filterCharactersOf(ITEMS, []),
      picked: new Set(["aria"]),
      statuses: new Set<FeedStatus>(["running"]),
      onOrder: () => {},
      onCharacter: () => {},
      onStatus: () => {},
      onClose: () => {},
    }),
  );
  check("(k) the filter popover's strings, in order (AR5: no Failed — a failed row is never in the Feed)", [...pop.matchAll(/<span class="lab">([^<]*)<\/span>|<button[^>]*>([^<]*)<\/button>|<span class="nm">([^<]*)<\/span>/g)].map((m) => m[1] ?? m[2] ?? m[3]), [
    "Show",
    "Everything",
    "By run",
    "By day",
    "Character",
    "Elena/Valentine",
    "Aria",
    "Status",
    "Finished",
    "Running",
  ]);
  check("(k) the picked ones: By run, Aria ✓ (with her count), Running on", [
    count(pop, 'aria-checked="true" class="on">By run<'),
    text(pop.match(/<button[^>]*aria-pressed="true"[^>]*class="ch"[^>]*>[\s\S]*?<\/button>|<button type="button" class="ch" aria-pressed="true">[\s\S]*?<\/button>/)?.[0] ?? ""),
    count(pop, 'aria-pressed="true" class="on">Running<'),
  ], [1, "Aria3✓", 1]);
  const toolsHtml = (shape: "rows" | "square", open: boolean) =>
    renderToStaticMarkup(h(FeedTools, { shape, filterOpen: open, onShape: () => {}, onSmaller: () => {}, onBigger: () => {}, onFilter: () => {} }));
  check("(k) the tools' tooltips (CHANGES §1 Copy)", [...toolsHtml("rows", false).matchAll(/title="([^"]+)"/g)].map((m) => m[1]), ["Rows · switch to squares", "Smaller", "Bigger", "Filter"]);
  check("(k) squares: the toggle's tooltip; Filter lit while open", [toolsHtml("square", true).match(/title="([^"]+)"/)?.[1], count(toolsHtml("square", true), 'class="fd-tool on"'), count(toolsHtml("rows", false), "fd-tooldiv")], [
    "Squares · switch to rows",
    1,
    1,
  ]);
  const ptools = (open: boolean) => renderToStaticMarkup(h(FeedTools, { shape: "rows", filterOpen: open, phone: true, onShape: () => {}, onSmaller: () => {}, onBigger: () => {}, onFilter: () => {} }));
  check("(k) the phone strip: the Filter alone (44 with a 32 visual, --m-sel while open)", [[...ptools(false).matchAll(/aria-label="([^"]+)"/g)].map((m) => m[1]), count(ptools(false), 'class="fd-ptool"'), count(ptools(true), 'class="fd-ptool on"'), count(ptools(false), 'class="v"')], [["Filter"], 1, 1, 1]);
  const sheetOf = (picked: Set<string>, st: Set<FeedStatus>, shape: "rows" | "square" = "rows") =>
    renderToStaticMarkup(
      h(FeedFilterSheet, {
        order: "all",
        shape,
        characters: filterCharactersOf(ITEMS, []),
        picked,
        statuses: st,
        onOrder: () => {},
        onShape: () => {},
        onSmaller: () => {},
        onBigger: () => {},
        onCharacter: () => {},
        onStatus: () => {},
        onClose: () => {},
      }),
    );
  const sheet = sheetOf(new Set(), new Set());
  check("(k) the phone filter sheet's words, in order (the shell's Sheet: Filter + Done)", text(sheet.replace(/></g, ">|<")).split("|").filter((x) => x.trim()), [
    "Filter", "Done", "Show", "Everything", "By run", "By day", "Shape", "Rows", "Squares", "Character", "Elena/Valentine", "5", "Aria", "3", "Status", "Finished", "Running",
  ]);
  check("(k) the sheet: the scrim's name, − / + kept (pinch not built), the drawn pinch hint left out", [count(sheet, 'aria-label="Close the filter"'), count(sheet, 'aria-label="Smaller"'), count(sheet, 'aria-label="Bigger"'), count(sheet, "Pinch")], [1, 1, 1, 0]);
  check("(k) the sheet: Everything and Rows lit, 36 px segmented, full width", [count(sheet, 'class="on" aria-pressed="true">Everything<'), count(sheet, 'class="on" aria-pressed="true">Rows<'), count(sheet, "hl-segc s36 fill")], [1, 1, 2]);
  check("(k) as drawn: everything on when nothing is picked (two ticks, two toggles on — AR5: Finished · Running)", [count(sheet, 'class="fd-sch" aria-pressed="true"'), count(sheet, "M5 12.5l4.5 4.5L19 7.5"), count(sheet, 'aria-pressed="true" class="on">')], [2, 2, 2]);
  const some = sheetOf(new Set(["aria"]), new Set<FeedStatus>(["running"]), "square");
  check("(k) one picked: Aria ticked, Elena not; Running on only; Squares lit", [count(some, "M5 12.5l4.5 4.5L19 7.5"), count(some, 'aria-pressed="true" class="on">Running<'), count(some, 'aria-pressed="false" class="">Finished<'), count(some, 'class="on" aria-pressed="true">Squares<')], [1, 1, 1, 1]);
  check("(k) phoneToggle: from all on, a tap keeps the others; all back on → none (everything)", [
    [...phoneToggle(new Set<string>(), "a", ["a", "b", "c"])],
    [...phoneToggle(new Set(["b", "c"]), "a", ["a", "b", "c"])],
    [...phoneToggle(new Set(["b"]), "b", ["a", "b", "c"])],
  ], [["b", "c"], [], []]);
  check("(k) FILTER_COPY: the statuses (AR5: Finished · Running)", FILTER_COPY.statuses.map(([, l]) => l), ["Finished", "Running"]);
}

// ── (l) the lightbox's item ────────────────────────────────────────────────────────────────────────────────────
{
  const lb = lightboxItemOf(ITEMS[0]);
  check("(l) a run's clip: id, name, shape, the original", [lb.id, lb.name, lb.ratio, lb.url, lb.video], ["c1e4/c-001", "Wan 3.0 · one call", "9:16", mp4("0c41d000-0000-4000-8000-000000000000"), true]);
  check("(l) Made from: the clip (its name · the length), the face (references, the character's name)", lb.sources.map((s) => [s.label, s.meta, s.thumb]), [
    ["Clip", "clip01.mp4 · 0:10", CLIP],
    ["Face", "Elena/Valentine", FACE],
  ]);
  check("(l) Info: Run, Date, Output, Length, Cost (the key's part), File", lb.info.map((r) => `${r.label}: ${r.value}`), [
    "Run: c1e4",
    "Date: 8 Oct",
    "Output: 9:16",
    "Length: 0:10",
    "Cost: ≈ $0.76 · your key",
    "File: output_0.mp4",
  ]);
  check("(l) the file: MP4, no size known; Open workflow → /workflows/<id>", [lb.file, lb.link], [{ type: "MP4", bytes: null }, { href: "/workflows/11112222-0000-4000-8000-000000000000" }]);
  const lbs = lightboxItemsOf(ITEMS.filter((x) => x.status === "done"), ITEMS);
  check("(l) the phone details' facts line: a run's \"8 Oct · 2 finished · 1 running · $1.52 spent · run c1e4\", a one-off's \"8 Oct · Video · Wan 3.0\"", [lbs[0].facts, lbs[2].facts, lbs[3].facts], [
    "8 Oct · 2 finished · 1 running · $1.52 spent · run c1e4",
    "8 Oct · Video · Wan 3.0",
    `8 Oct · 2 finished · ${money(gpuUsd(100))} spent · run 41d2`,
  ]);
  const w = lightboxItemOf(ITEMS[3]);
  check("(l) a bar row: no Run row, the size, no workflow link", [w.info.map((r) => `${r.label}: ${r.value}`), w.link], [
    ["Date: 8 Oct", "Output: 1280 × 720 · 16:9", "Length: 0:14", "Cost: ≈ $1.71 · your key", "File: output_0.mp4"],
    null,
  ]);
  const p = lightboxItemOf(ITEMS[5]);
  check("(l) a swap picture: the photo + the face, its own run, PNG, the app's part per picture", [p.sources.map((s) => s.label), p.info.map((r) => r.label), p.info.find((r) => r.label === "Cost")?.value, p.file.type, p.info.find((r) => r.label === "Length")?.value], [
    ["Photo", "Face"],
    ["Run", "Date", "Output", "Length", "Cost", "File"],
    `≈ ${money(gpuUsd(100) / 2)} · app`,
    "PNG",
    "—",
  ]);
  const old = lightboxItemOf(feedItemsOf([row("2fd00000-0000-4000-8000-000000000001", 5, { wan: undefined, atlasUsd: undefined, settings: undefined, width: 704, height: 1280 }, { model: "sky" })], new Map())[0]);
  check("(l) an old row: nothing known to make it from → no Made from; its name; no zero cost", [old.sources.length, old.name, old.info.find((r) => r.label === "Cost")?.value.match(/\$0(?:\.0+)?(?:\s|$)/) ?? null], [0, "SKY", null]);
}

// ── (m) Side by side ──────────────────────────────────────────────────────────────────────────────────────────
{
  const ST = "https://storage.realstagram.ai";
  const U = "9834611f-1c9d-4374-b6cb-e2c761cec2c4";
  const clipUrl = `${ST}/uploads/${U}/1790457200795-e3b258df.mp4`;
  const outUrl = (k: number, ext = "mp4") => `${ST}/generations/${U}/r${k}/output_0.${ext}`;
  const vid = (k: number, extra: Partial<LbItem> = {}): LbItem => ({
    key: `k${k}`, url: outUrl(k), video: true, ar: 9 / 16, ratio: "9:16", id: `325${k}`, name: "Video · Wan 3.0", seconds: 14,
    sources: [
      { label: "Clip", meta: "1790457200795-e3b258df.mp4 · 0:14", thumb: clipUrl, video: true, url: clipUrl },
      { label: "Face", meta: "Elena/Valentine · @Image1", thumb: `${ST}/characters/${U}/face.jpg`, url: `${ST}/characters/${U}/face.jpg` },
    ],
    info: [], file: { type: "MP4", bytes: null }, link: null, thumb: outUrl(k), ...extra,
  });
  const photo = `${ST}/uploads/${U}/canvas.png`;
  const pic = (k: number, extra: Partial<LbItem> = {}): LbItem => vid(k, {
    url: outUrl(k, "png"), video: false, ar: 3 / 4, ratio: "3:4", name: "Image · Qwen 2.1", thumb: outUrl(k, "png"),
    sources: [{ label: "Photo", meta: "canvas.png", thumb: photo, url: photo }, { label: "Face", meta: "Elena/Valentine", thumb: `${ST}/characters/${U}/face.jpg`, url: `${ST}/characters/${U}/face.jpg` }],
    ...extra,
  });
  const noUrl = vid(7, { sources: [{ label: "Clip", meta: "clip01.mp4", thumb: clipUrl, video: true }] });
  const foreign = vid(8, { sources: [{ label: "Clip", meta: "r.mp4", thumb: null, video: true, url: "https://cdn.agency.example/r.mp4" }] });
  const picsOnly = vid(9, { sources: [{ label: "Face", meta: "Elena/Valentine", thumb: photo, url: photo }] });
  check("(m) compareSourceOf: a video → its Clip; a picture → its first picture (the photo); no file / another host / no clip → none", [
    compareSourceOf(vid(1))?.label, compareSourceOf(pic(2))?.url, compareSourceOf(noUrl), compareSourceOf(foreign), compareSourceOf(picsOnly),
    compareSourceOf(pic(3, { sources: [{ label: "Clip", meta: "c", thumb: clipUrl, video: true, url: clipUrl }] })),
  ], ["Clip", photo, null, null, null, null]);
  check("(m) the words", [LB_COPY.sideBySide, LB_COPY.tipCompare, LB_COPY.swapSides, LB_COPY.original, LB_COPY.output, LB_COPY.together, LB_COPY.separate, LB_COPY.playBoth, LB_COPY.pauseBoth, LB_COPY.keysCompare, LB_COPY.keysOneCompare], [
    "Side by side", "Side by side (c)", "⇄ Swap sides", "Original", "Output", "Together", "Separate", "Play both", "Pause both", "← → · i · c · esc", "i · c · esc",
  ]);
  check("(m) the link rules: the shared ▶ starts from the output's time, from 0 when either has ended", [
    togetherStartOf({ t: 4.2, ended: false }, { ended: false }), togetherStartOf({ t: 14, ended: true }, { ended: false }), togetherStartOf({ t: 9, ended: false }, { ended: true }),
  ], [4.2, 0, 0]);
  check("(m) the link rules: a linked original follows the output's time, and rests at its end past it (lengths differ)", [
    followOf(3, 10), followOf(12, 10), followOf(9.97, 10), followOf(5, NaN),
  ], [{ t: 3, rest: false }, { t: 10, rest: true }, { t: 10, rest: true }, { t: 5, rest: false }]);
  check("(m) the shared bar's word: Together while linked, Separate once a player's own controls were used", [linkWordOf(true), linkWordOf(false)], ["Together", "Separate"]);
  check("(m) the tag's short name; the pair's height (the mock's 601 at 900 for a 9:16)", [shortNameOf(clipUrl), shortNameOf(`${ST}/a/My%20clip.MOV?x=1`), compareHeightOf(9 / 16), compareHeightOf(3 / 4), compareHeightOf(16 / 9)], [
    "1790457200795-e3b258df", "My clip", 601, 548, 442,
  ]);
  const items = [vid(1), noUrl, pic(2)];
  const top = (html: string) => html.slice(html.indexOf('<div class="lb-top"'), html.indexOf('<div class="lb-mid"'));
  const with1 = renderToStaticMarkup(h(Lightbox, { items, openKey: "k1", onOpen: () => {} }));
  const t1 = top(with1);
  check("(m) with an original: \"Side by side\" before Details (the tooltip, off, aria-pressed), the keys with c", [
    [...t1.matchAll(/title="([^"]+)"/g)].map((m) => m[1]),
    count(t1.match(/<button [^>]*data-sbs[^>]*>/)?.[0] ?? "", 'aria-pressed="false"'),
    count(t1, ">Side by side</button>"),
    count(t1, ">← → · i · c · esc<"),
    count(t1, "lb-sbs on"),
  ], [["Side by side (c)", "Details · i", "Download", "Close · esc"], 1, 1, 1, 0]);
  check("(m) off on open: the one stage player, no pair", [count(with1, "<video"), count(with1, "data-compare"), count(with1, 'class="lb-ctl"')], [1, 0, 1]);
  const without = top(renderToStaticMarkup(h(Lightbox, { items, openKey: "k7", onOpen: () => {} })));
  check("(m) without an original (no file): no button, the keys as before", [count(without, "data-sbs"), count(without, ">← → · i · esc<")], [0, 1]);
  const one = top(renderToStaticMarkup(h(Lightbox, { items: [vid(1)], openKey: "k1", onOpen: () => {} })));
  check("(m) one item with an original: \"i · c · esc\"", [count(one, ">i · c · esc<"), count(one, "data-sbs")], [1, 1]);
  const picTop = top(renderToStaticMarkup(h(Lightbox, { items, openKey: "k2", onOpen: () => {} })));
  check("(m) a picture made from a picture: the button too", count(picTop, "data-sbs"), 1);
  const tr = top(renderToStaticMarkup(h(Lightbox, { items, openKey: "k1", onOpen: () => {}, variant: "trending" })));
  check("(m) Trending: never", [count(tr, "data-sbs"), count(tr, ">← → · i · esc<")], [0, 1]);
  const pair = renderToStaticMarkup(h(ComparePair, { item: vid(1), source: compareSourceOf(vid(1))!, maxH: compareHeightOf(9 / 16) }));
  const vids = [...pair.matchAll(/<video [^>]*>/g)].map((m) => m[0]);
  check("(m) the pair: two players — Original (its own file, its poster, muted) then Output (its file, the sound)", [
    vids.length,
    vids.map((v) => v.match(/src="([^"]+)"/)?.[1]),
    vids.map((v) => v.match(/poster="([^"]+)"/)?.[1]),
    vids.map((v) => / muted=""/.test(v)),
  ], [2, [clipUrl, outUrl(1)], [`${clipUrl}.poster.jpg`, `${outUrl(1)}.poster.jpg`], [true, false]]);
  const words = (html: string) => html.replace(/<[^>]+>/g, "|").split("|").filter((x) => x.trim());
  check("(m) the pair's words: Swap · each player's own time + its tag · the shared bar (the output's time, \"Together\")", words(pair), [
    "⇄ Swap sides", "0:00 / 0:00", "Original", "1790457200795-e3b258df", "0:00 / 0:14", "Output", "3251", "0:00 / 0:14", "Together",
  ]);
  check("(m) the pair: the same height (601), each its shape (338 wide); each player's own controls (play · sound · track); one shared bar, linked, \"Play both\"", [
    [...pair.matchAll(/style="width:(\d+)px;height:(\d+)px"/g)].map((m) => `${m[1]}×${m[2]}`), count(pair, 'class="lb-ctl"'), [count(pair, 'data-own="play"'), count(pair, 'data-own="sound"'), count(pair, 'data-own="track"')],
    count(pair, 'class="lb-shared"'), count(pair, 'data-linked="1"'), count(pair, 'title="Play both"'), count(pair, 'class="link"'),
  ], [["338×601", "338×601"], 2, [2, 2, 2], 1, 1, 1, 1]);
  check("(m) the sound: the original's own control starts muted (\"Sound on\"), the output's with the sound (\"Sound off\")", [...pair.matchAll(/aria-label="(Sound (?:on|off))"/g)].map((m) => m[1]), ["Sound on", "Sound off"]);
  const ppair = renderToStaticMarkup(h(ComparePair, { item: pic(2), source: compareSourceOf(pic(2))!, maxH: compareHeightOf(3 / 4) }));
  check("(m) pictures: the two files (never thumbs), no player, no bar", [count(ppair, "<video"), [...ppair.matchAll(/<img src="([^"]+)"/g)].map((m) => m[1]), count(ppair, "lb-shared"), words(ppair)], [
    0, [photo, outUrl(2, "png")], 0, ["⇄ Swap sides", "Original", "canvas", "Output", "3252"],
  ]);
  const abar = (html: string) => (html.includes('<div class="plb-abar"') ? words(html.slice(html.indexOf('<div class="plb-abar"'))).slice(0, 2) : null);
  const pOff = renderToStaticMarkup(h(PhoneLightbox, { items, index: 0, onOpen: () => {}, onCompare: () => {} }));
  const pOn = renderToStaticMarkup(h(PhoneLightbox, { items, index: 0, onOpen: () => {}, onCompare: () => {}, compare: true }));
  const pNone = renderToStaticMarkup(h(PhoneLightbox, { items, index: 1, onOpen: () => {}, onCompare: () => {}, compare: true }));
  check("(m) phone: the action bar — Details · Side by side (✓ while on); the pair in the media area; none without an original", [
    abar(pOff), count(pOff, "data-compare"), abar(pOn), count(pOn, 'class="lb-cmp phone"'), count(pOn, "<video"), abar(pNone), count(pNone, "data-compare"),
  ], [["Details", "Side by side"], 0, ["Details", "Side by side ✓"], 1, 2, null, 0]);
}

// ── (o) Open in the Studio (OS1) ─────────────────────────────────────────────────────────────────────────────────
{
  const fx = (f: string) => JSON.parse(readFileSync(`scripts/fixtures/studio/${f}`, "utf8")) as GenRow;
  const rows = [fx("qwen-swap.row.json"), fx("wan-workflow.row.json"), fx("wan-bar.row.json")];
  const up: GenRow = { ...rows[2], id: "b5420746-0000-4000-8000-000000000001", mode: "upscale", model: "byteplus/video/upscaler", prompt: "[upscale]", params: { upscale: { sourceUrl: rows[2].image_urls?.[0], resolution: "1080p" }, atlasUsd: 0.1 } } as GenRow;
  const its = feedItemsOf([...rows, up].map((r) => rowToJob(r)), new Map(), []);
  const byRow = (id: string) => its.find((x) => (x.job.dbId ?? x.job.id) === id)!;
  const st = (id: string) => lightboxItemOf(byRow(id)).studio;
  check("(o) the item's studio: the Qwen swap → Image, the Wan workflow row → Video, the old Wan bar row → Video (by the row's id); an upscale → none", [
    st(rows[0].id)?.href, st(rows[1].id)?.href, st(rows[2].id)?.href, st(up.id), st(rows[0].id)?.hint.startsWith("Opens Image with the photo"),
  ], [`/studio?mode=image&from=${rows[0].id}`, `/studio?mode=video&from=${rows[1].id}`, `/studio?mode=video&from=${rows[2].id}`, null, true]);
  const items = [lightboxItemOf(byRow(rows[0].id)), lightboxItemOf(byRow(up.id))];
  const rail = (html: string) => html.slice(html.indexOf("<aside"), html.indexOf("</aside>"));
  const a = rail(renderToStaticMarkup(h(Lightbox, { items, openKey: items[0].key, onOpen: () => {} })));
  const b = rail(renderToStaticMarkup(h(Lightbox, { items, openKey: items[1].key, onOpen: () => {} })));
  const t = rail(renderToStaticMarkup(h(Lightbox, { items, openKey: items[0].key, onOpen: () => {}, variant: "trending" })));
  check("(o) the rail: `Open in the Studio` (outline, the sliders glyph, its hint in the title) after Download, before Copy id; hidden for the upscale; never on Trending", [
    count(a, "data-open-studio"), new RegExp(`<a class="dl ol mk-man" title="Opens Image[^"]*" href="/studio\\?mode=image&amp;from=${rows[0].id}" data-open-studio="true"><svg`).test(a) || new RegExp(`href="/studio\\?mode=image&amp;from=${rows[0].id}"`).test(a),
    a.indexOf("data-open-studio") > a.indexOf(">Download") && a.indexOf("data-open-studio") < a.indexOf("data-copy"), text(a).includes("Open in the Studio"), count(b, "data-open-studio"), count(t, "data-open-studio"),
  ], [1, true, true, true, 0, 0]);
  const p1 = renderToStaticMarkup(h(PhoneLightbox, { items, index: 0, onOpen: () => {}, infoOpen: true }));
  const p2 = renderToStaticMarkup(h(PhoneLightbox, { items, index: 1, onOpen: () => {}, infoOpen: true }));
  check("(o) the phone details sheet: the 48 px outline row under Download (none for the upscale)", [count(p1, 'class="ol big mk-man"'), /data-open-studio/.test(p1) && text(p1).includes("Open in the Studio"), count(p2, "data-open-studio")], [1, true, 0]);
}

// ── (n) the live progress (PG1) ──────────────────────────────────────────────────────────────────────────────────
{
  const P42 = { phase: "sampling", stage: 2, stages: 3, step: 2, stage_steps: 40, steps_done: 42, steps_total: 80, pct: 42, elapsed: 48 };
  const runningSwap = (id: string, progress: unknown): Job => ({ ...swapJob, id, dbId: id, status: "generating", images: [], params: { ...swapJob.params, progress } });
  const live = feedItemsOf([runningSwap("41d30000-0000-4000-8000-000000000001", P42), runningSwap("41d40000-0000-4000-8000-000000000001", { ...P42, phase: "writing prompt", pct: 0 }), item(2, "generating", at(8, 19, 2))], RUNS, []);
  const html = renderToStaticMarkup(h(FeedGrid, { sections: sectionsOf(live, "all", NOW), shape: "rows", size: 2 }));
  const tiles = [...html.matchAll(/<div class="fd-tile[^"]*"[^>]*>[\s\S]*?(?=<div class="fd-tile|<div class="fd-filler)/g)].map((m) => m[0]);
  check("(n) the running tiles (newest first): the Wan clip none, a swap ×2 at 42 (both its pictures), a swap writing its prompt (×2, the sweep)", tiles.map((t) => (t.match(/data-pct="(\w+)"/) ?? [])[1] ?? null), [null, "42", "42", "sweep", "sweep"]);
  check("(n) the bar on media at the foot; the words only in the tooltip (no text on the tile)", [count(tiles[1], 'class="pg-bar media"'), /title="Qwen 2\.1 · sampling 42 of 80 · stage 2 of 3"/.test(tiles[1]), text(tiles[1]), /title=/.test(tiles[0])], [1, true, "", false]);
}

// ── (p) AR5: failed rows out, Select mode, Move to Trash ────────────────────────────────────────────────────────────
{
  const FI = await import("@/components/feed/feedItems");
  const { feedFilter, feedRead } = await import("@/components/feed/useJobsFeed");
  const TSm = await import("@/components/trending/TrendingSelect");
  const SetBarFrame = comp(TSm.SetBarFrame);
  const PhoneSelBarFrame = comp(TSm.PhoneSelBarFrame);
  const PhoneSelSummaryFrame = comp(TSm.PhoneSelSummaryFrame);
  const { TRASH_COPY } = await import("@/lib/saved/trashModel");

  // the cards the Feed shows
  const shownJobs = FI.feedJobsOf(JOBS);
  check("(p) feedJobsOf: the failed card out (its row stays in History), the rest in order", shownJobs.map((j) => j.id.slice(0, 4)), ["0c41", "a7f0", "0c41", "41d2", "0c41", "5f13"]);
  check("(p) … and the rows moved to Trash here", FI.feedJobsOf(JOBS, new Set([wide.dbId!, swapJob.dbId!])).map((j) => j.id.slice(0, 4)), ["0c41", "0c41", "0c41", "5f13"]);
  const ALL = feedItemsOf(shownJobs, RUNS, []);
  check("(p) the outputs: no failed tile left", [ALL.length, ALL.some((x) => x.status === "failed")], [7, false]);

  // the rules
  const swap0 = ALL.find((x) => x.id === "41d2/p-001")!;
  const run3 = ALL.find((x) => x.id === "c1e4/c-003")!; // running
  const wideIt = ALL.find((x) => x.id === "a7f0")!;
  check("(p) selectable: finished outputs only (a running one waits)", ALL.map((x) => FI.selectableItem(x)), [true, true, false, true, true, true, true]);
  let sel = FI.toggleRow(new Set(), swap0);
  sel = FI.toggleRow(sel, wideIt);
  sel = FI.toggleRow(sel, run3);
  const set = FI.feedSelOf(sel, ALL, ALL);
  check("(p) a click picks the ROW: the swap's two pictures + the wide one = 3 outputs leaving, 2 rows; the running click ignored", [set.rows, set.n, set.hidden, set.allN], [[wideIt.job.dbId, swap0.job.dbId], 3, 0, 6]);
  const narrowed = ALL.filter((x) => x.id !== "a7f0");
  const hid = FI.feedSelOf(sel, ALL, narrowed);
  const hidLine = renderToStaticMarkup(h(SetBarFrame, { n: hid.n, hidden: hid.hidden, allN: hid.allN, onSelectAll: () => {}, onClear: () => {} })).match(/data-sel-line="true">([^<]*)</)?.[1];
  check("(p) a filter hides one: `3 selected · 1 hidden`, Select all counts what the filter leaves", [hid.hidden, hid.allN, hidLine], [1, 5, "3 selected · 1 hidden"]);
  check("(p) a second click on the swap: out again (both pictures)", FI.feedSelOf(FI.toggleRow(sel, swap0), ALL, ALL).n, 1);
  check("(p) Select all: every finished output's row", FI.feedSelOf(FI.selectAllRows(new Set(), ALL), ALL, ALL).rows.length, 5);

  // the grid in Select mode
  const grid = renderToStaticMarkup(h(FeedGrid, { sections: sectionsOf(ALL, "all", NOW), shape: "rows", size: 2, select: true, selectedRows: sel, onToggle: () => {} }));
  const tiles = [...grid.matchAll(/<div class="fd-tile[^"]*"[^>]*>[\s\S]*?(?=<div class="fd-tile|<div class="fd-filler)/g)].map((m) => m[0]);
  check("(p) the grid: a checkbox on every finished tile, the rings on the picked row's outputs (the swap's two + the wide one)", [count(grid, 'class="tr-chk'), count(grid, 'class="tr-chk on"'), count(grid, 'class="tr-ring"')], [6, 3, 3]);
  check("(p) the running tile: .45 (off), aria-disabled, no checkbox, not a button", [/class="fd-tile running off"/.test(tiles[2]), /aria-disabled="true"/.test(tiles[2]), count(tiles[2], "tr-chk"), /role="button"/.test(tiles[2])], [true, true, 0, false]);
  check("(p) a picked tile: aria-pressed, 'Unselect …'; no 'Open' and no lightbox outline while selecting", [/aria-pressed="true"/.test(tiles[3]), /aria-label="Unselect a7f0"/.test(tiles[3]), count(grid, 'aria-label="Open '), count(grid, "fd-tile done open")], [true, true, 0, 0]);
  const off = renderToStaticMarkup(h(FeedGrid, { sections: sectionsOf(ALL, "all", NOW), shape: "rows", size: 2 }));
  check("(p) out of Select mode: no checkbox, the tiles open the lightbox as before", [count(off, "tr-chk"), count(off, 'aria-label="Open ')], [0, 6]);

  // the strip's Select
  const tools = (phone: boolean, on: boolean) => renderToStaticMarkup(h(FeedTools, { shape: "rows", filterOpen: false, phone, onShape: () => {}, onSmaller: () => {}, onBigger: () => {}, onFilter: () => {}, select: on, onSelect: () => {} }));
  check("(p) the strip: Select after Filter (a divider between), lit while on; the phone: Select / Done", [
    text(tools(false, false)).trim(), count(tools(false, false), "fd-tooldiv"), count(tools(false, true), 'class="tr-select on"'), text(tools(true, false)).trim(), text(tools(true, true)).trim(),
  ], ["Select", 2, 1, "Select", "Done"]);

  // the set bar, the phone's parts
  const bar = (n: number) =>
    renderToStaticMarkup(
      h(SetBarFrame, { n, hidden: 0, allN: 5, none: TRASH_COPY.selectNone, onSelectAll: () => {}, onClear: () => {} }, h("button", { type: "button", className: "tr-copyset", "aria-disabled": n === 0 }, TRASH_COPY.move(n))),
    );
  check("(p) the set bar: `2 selected` · `Select all 5` · `Clear` · `Move 2 to Trash`", text(bar(2).replace(/></g, ">|<")).split("|").filter((x) => x.trim()), ["2 selected", "Select all 5", "Clear", "Move 2 to Trash"]);
  check("(p) nothing selected: the hint, Clear and the verb off", [text(bar(0).replace(/></g, ">|<")).split("|").filter((x) => x.trim()), count(bar(0), 'aria-disabled="true"')], [["Click outputs to select them", "Select all 5", "Clear", "Move to Trash"], 2]);
  const pbar = renderToStaticMarkup(h(PhoneSelBarFrame, { n: 2, onClear: () => {} }, h("button", { type: "button", className: "pri" }, TRASH_COPY.move(2))));
  const psum = renderToStaticMarkup(h(PhoneSelSummaryFrame, { n: 0, hidden: 0, allN: 5, none: TRASH_COPY.selectNonePhone, onSelectAll: () => {} }));
  check("(p) the phone: the action bar Clear · Move 2 to Trash; the summary line's hint + Select all", [text(pbar.replace(/></g, ">|<")).split("|").filter((x) => x.trim()), count(pbar, 'class="hl-abar tr-abar"'), text(psum.replace(/></g, ">|<")).split("|").filter((x) => x.trim())], [
    ["Clear", "Move 2 to Trash"], 1, ["Tap outputs to select them", "Select all 5"],
  ]);

  // the Feed's query
  const rec = () => {
    const calls: string[] = [];
    const q: Record<string, unknown> = {};
    for (const k of ["not", "is"]) q[k] = (...a: unknown[]) => (calls.push(`${k}(${a.map((v) => JSON.stringify(v)).join(", ")})`), q);
    return { q, calls };
  };
  const a1 = rec();
  feedFilter(a1.q, true);
  const a2 = rec();
  feedFilter(a2.q, false);
  check("(p) the Feed's filters: no failed / error / cancelled; `trashed_at is null` once phase-bk is there", [a1.calls, a2.calls], [
    ['not("status", "in", "(failed,error,cancelled)")', 'is("trashed_at", null)'], ['not("status", "in", "(failed,error,cancelled)")'],
  ]);
  const asked: boolean[] = [];
  const NOCOL = { code: "42703", message: "column generations.trashed_at does not exist" };
  const r1 = await feedRead(async (trash) => (asked.push(trash), trash ? { data: null, error: NOCOL } : { data: [], error: null }), true);
  check("(p) feedRead: refused for the column → asked again without it (the Feed renders)", [asked, r1.error], [[true, false], null]);
  const asked2: boolean[] = [];
  await feedRead(async (trash) => (asked2.push(trash), { data: [], error: null }), true);
  check("(p) … then not asked with the column for a while (no second refusal)", asked2, [false]);
  const asked3: boolean[] = [];
  await feedRead(async (trash) => (asked3.push(trash), { data: [], error: null }), false);
  check("(p) before phase-bk (the page says so): never asked with the column — the browser sees no refused read", asked3, [false]);
}

// ── (q) AR3: a bulk Image run's children together as the batch ──────────────────────────────────────────────────
{
  const IB = "ab3c0000-0000-4000-8000-0000000000b0";
  const IC = (i: number) => `ab3c0000-0000-4000-8000-0000000000c${i}`;
  const ip = new Map([0, 1, 2].map((i) => [IC(i), IB]));
  const pic = (id: string) => `${S}/generations/${USER}/${id}/output_0.png`;
  const sw = (id: string, startedAt: number, child: number, status: Job["status"] = "done"): Job => ({
    id, dbId: id, seed: 0, prompt: "", width: 0, height: 0, status, images: status === "done" ? [pic(id)] : [], startedAt, mode: "swap", model: "qwen21-bfs",
    params: { ...stamp(IC(child), "swap", child), swap: { batch: 1, canvasUrl: `${S}/trending/instagram/P${child}/0.jpg`, refs: { head: `${S}/characters/${USER}/elena/face.jpg` }, characterName: "Elena/Valentine" } },
  });
  // newest first, as the Feed sorts: child 1 landed first, a video between, child 2, child 0 still running
  const s1 = sw("5a000000-0000-4000-8000-000000000001", 900, 1);
  const vid = row("5a000000-0000-4000-8000-000000000009", 850);
  const s2 = sw("5a000000-0000-4000-8000-000000000002", 800, 2);
  const s0 = sw("5a000000-0000-4000-8000-000000000003", 700, 0, "generating");
  const lone = sw("5a000000-0000-4000-8000-000000000004", 600, 7);
  const g = groupRuns([s1, vid, s2, s0, lone], ip);
  check("(q) the batch's swap rows: ONE entry at the newest row's place; a swap of an unknown run passes", g.list.map((j) => j.id.slice(-1)), ["1", "9", "4"]);
  check("(q) the group: the batch's key, the rows by item index", [g.groups.get(s1.id)?.key, g.groups.get(s1.id)?.items.map((j) => j.id.slice(-1))], [IB, ["3", "1", "2"]]);
  check("(q) without the parents (the runs not read yet) a child's swap stays apart, as before", groupRuns([s1, s2], new Map()).list.length, 2);
  check("(q) a single Studio swap run (no batch) is still its own ×n group (unchanged)", groupRuns([swapRow], ip).groups.has("r-swap"), false);
  const RUNS_I: FeedRuns = new Map<string, { parent: string | null; workflowId: string | null; slug: string | null; name: string }>([
    [IB, { parent: null, workflowId: null, slug: "builtin:image", name: "Image · Qwen 2.1" }],
    ...[0, 1, 2].map((i) => [IC(i), { parent: IB, workflowId: null, slug: "builtin:image", name: "Image · Qwen 2.1" }] as [string, { parent: string | null; workflowId: string | null; slug: string | null; name: string }]),
  ]);
  const its = feedItemsOf([s1, vid, s2, s0], RUNS_I, []);
  const mine = its.filter((x) => x.job.mode === "swap");
  check("(q) the outputs: together, by item (the running child first, its place kept), the batch's ids, the run of 3", [mine.map((x) => x.id), mine.map((x) => x.status), mine.map((x) => (x.run ? `${x.run.id.slice(0, 4)}:${x.run.outputs}` : null))], [
    ["ab3c/p-001", "ab3c/p-002", "ab3c/p-003"], ["running", "done", "done"], ["ab3c:3", "ab3c:3", "ab3c:3"],
  ]);
  check("(q) the order: the batch at its newest row's place, before the video that landed after its first picture", its.map((x) => x.job.id.slice(-1)), ["3", "1", "2", "9"]);
  check("(q) the name: the workflow's ('Image · Qwen 2.1'); the running tile shows the post's photo", [mine[0].name, mine[0].still], ["Image · Qwen 2.1", `${S}/trending/instagram/P0/0.jpg`]);
  const byRun = sectionsOf(its, "run", NOW);
  check("(q) By run: a 'Run ab3c' section holds the three pictures", byRun.filter((x) => x.title === "Run ab3c").map((x) => x.items.length), [3]);
}

console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
