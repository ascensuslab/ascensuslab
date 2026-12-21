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
//       bar); the link rules (Daniel 2026-10-13 ~07:40: togetherStartOf, followOf, linkWordOf); the phone's action bar.
//       SB1 (2026-12-03): a pair (LbItem.pair — the Studio's video swap) opens Side by side until the viewer's c / button
//       (compareOnOf), and its output loops (the original follows it round); every other item as before (off, no loop)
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
//   (r) HS1 (2026-10-25): press and hold (src/lib/ui/useHold.ts — holdMachine on a fake clock): 450 ms held still calls
//       onHold once and swallows the click after it; up before 450 ms / a cancel / a leave = nothing held (the click
//       passes); a move past 8 px = nothing held and its click swallowed (a drag); the right button / a second finger never
//       arm; contextmenu prevented while armed or held only; onHold answering false = not held; the swallow ends with
//       the next press or 600 ms after the release; dispose stops the timer. holdAction (the tiles' one rule: toggle in
//       Select mode, enter outside it on a pickable output, else nothing); the Feed's hold picks the output's ROW (a swap
//       ×2 → 2 selected), a running output never; the grid's markup is byte-identical with or without onHold
//   (s) FQ1 (2026-10-25): the queued cards (a run with no row yet — feed/queuedRuns.ts, lib/workflows/openRuns.ts): the
//       definitions in words (the four system workflows' steps: "Who is who · Gemini 3.8 Flash", "Wan 3.0", "Image edit ·
//       Nano Banana 2", no title doubled, no host named; the Prepare note pinned to prepare.ts'); the still (our storage
//       only) and the character; readOpenRuns on a fake database (the batch's children, never the batch; a run about nobody
//       skipped; an asked ended run answered; paid / failed steps only; a definition read once per instance); the route
//       (?open=1, ?ids=, 101 ids → 400, the plain list untouched); the line (Queued → the paid step that runs → its words
//       stay through the free steps → the model; a paused run draws none — NV2); Realtime (an unknown run read by id;
//       a late answer never moves a step back nor reopens an ended run; a map child); the hand-over (the row lands → no
//       card, the real card under the SAME React key, no double; a batch's landed child joins its queued sibling as the
//       batch, By run "0 finished · 2 running", no price); the picture's fallbacks (the ★ face, the glyph); the filter
//       (Running includes it), Select mode (not pickable), the lightbox walk and the snapshot (never); the end (failed →
//       ONE toast `Run failed · {step}` → /history/<run>, a batch child → its batch's, one per batch; cancelled / done /
//       handed over → none; an end the events missed comes back with the poll); paused (NV2: no card);
//       the markup (queued + running, the line, the sweep, no <video>, no button, no $;
//       bare: the glyph; Select mode: .45, aria-disabled, no checkbox)
//   (t) LT1 (2026-10-25): the lightbox's LUT toggle on the REAL Qwen swap row (scripts/fixtures/studio/qwen-swap.row.json —
//       batch 2: output_0/1 graded, raw_0/1 raw, LUT 0.3): the pairing rule (jobs.ts rawSwapImages: swapOutputs' raw ones ·
//       the raw_<i> names · the URLs after the batch · none · another count → []); the Job's rawImages; the FeedItem's raw
//       (raw k for output k; null for a video, a running swap, a swap whose raws don't pair, a non-swap row, a count that
//       differs); the LbItem's raw / lut (absent on everything else); lbShownOf (off: the graded file + "LUT · 0.3" before
//       File; on: the raw file, its name in File, "off (raw) · graded 0.3", PNG with no size, the sources kept; the strength
//       unknown → "on" / "off (raw)"; no raw → the item itself); lutText; the keys with l; the markup: the top bar's "Raw"
//       before Side by side (its tooltip, aria-pressed), the stage's file, the rail's LUT and File rows, off then on
//       (`rawOpen`), the next swap picture raw too; never on a Wan video, on Trending or a review; the phone's top-bar Raw
//       and its media; Side by side's output side = the shown file
//   (u) SP1 (2026-10-25): drag to keep selecting (useHold.ts — the machine on a fake clock and fake pointers): a MOUSE
//       press that moves past 8 px starts a paint (8 px not, 9 px yes; touch / pen / no type never; onPaint → false = a
//       plain drag; once per press; the hold never fires after; a fast drag that LEAVES the tile past the slack paints, a
//       leave within it ends the press, a leave while painting does not); the release swallows the click after it (600 ms
//       window); paintAction (the opposite of the tile's state; outside the mode the way in = picked; nothing without a
//       mode / on a tile it may not pick); paintMachine (each tile entered set once to the paint's value, never toggled
//       back; a tile it may not set skipped; another pointer ignored; nothing after the release); selectModeOn (the empty
//       set leaves the mode); setRow (in / out / unchanged = the same set); the Feed end to end on its real rules (press
//       on tile 2, drag over 3 · a swap ×2 · a running output · 3 again → `4 selected`, its click swallowed; a press on a
//       picked tile unpicks what it drags over; the last unpicked → out of the mode; a paint that unpicks the last ends
//       it on the spot; outside the mode the paint enters it with its first tile); Trash keeps an empty set (no mode);
//       the grid's markup identical with / without onPaint; the pages' wiring (FeedNext, FeedGrid, TrashView, the hook)
//   (v) VT3 (2026-10-26): Filter is the corner control's first button on the desktop too — FeedNext's control reads
//       Filter · | · shape … · | · sound on both sizes, the row holds no Filter (only `{n} outputs`, the set bar, Done);
//       the module no longer exports the row's button; the CSS (no .fd-fbtn, the popover's fallback = the corner's
//       place, right 16 / bottom 60, its height the room under the header)
//   (w) MP1 (2026-10-27 — opus5-changes/2026-10-27-made-with-paging/BRIEF.md §B): the Feed's older pages — olderKey,
//       the cursor (the raw created_at + the row's id — twins; no id after a read ordered by created_at alone), olderThan,
//       noteOldest (the lowest kept; the same map when nothing changes), olderThanFilter, olderCursor (its own → its kind's
//       → everything's; none = nothing yet), the kind mapping from the filter's picks (olderKindOf / olderTargetOf: exactly
//       one kind / one character, a name or an id; several or none → none), pickedNamesOf (/feed?character=<id> → the
//       name filterItems matches); feedKindShape on a recording builder (the kind backfill's shapes, the refused-path
//       fallback); the wiring (loadOlder's query, hydrateFilter on feedKindShape, the sentinel inside .fd-scroll)
//   (x) DL1 (2026-10-27 — opus5-changes/2026-10-27-download-set/BRIEF.md §D): Download a selection — zipBatches (the count
//       cap, the byte cap, a file over it alone, the order), leftOutWords, isSingle, readDownloadBody, exportNames' `at`
//       (a later zip counts on), downloadEntries (the pattern, a job's short id as its tag), savedEntries (the stored
//       copies only), the MCP tool on the moved rules; the verbs' markup (Download {n} / Zipping… / off; the phone's icon;
//       Saved's third verb) and where the Feed, the Trash and Saved place them; the flow (plan → one file direct / zips in
//       turn, an anchor — never a blob)
//   (y) LG1 (2026-10-28 — opus5-changes/2026-10-28-feed-lag/BRIEF.md §C): the tiles don't re-render when nothing of theirs
//       changed — FeedTile is React.memo with sameTileProps (every prop by identity, the item by what it holds: sameItem —
//       feedItemsOf rebuilds every item, so two builds over the same cards are "the same" item for item; a card changed →
//       its items differ, the others not; names / run / queued by their entries; the job by identity, else its fields),
//       FeedGrid React.memo (shallow); the markup unchanged by the memo; FeedNext's handlers stable (useCallback over a
//       ref of the items)
//   (wd) WD1 (2026-11-06 — opus5-changes/2026-11-06-who-did-it-wd1/BRIEF.md; docs/TEAM.md "Who did it"): who started an output,
//       shown once it is opened — starterOf (the row's own run, a batch child's batch, else the row's own started_by from the
//       team-mode read; a run read before WD1 or with none → nothing); lightboxItemsOf's `byOf` → the LAST Info row
//       "By | daniel · 5 Nov" (who: true) in team mode (a seeded team seed's people, team.ts whoRowOf), the rows before it
//       untouched; an individual account / a person the seed does not name / no byOf → the items byte for byte as before;
//       the markup: the desktop's rail row (data-who), the phone details sheet's line under the facts ("By daniel · 5 Nov"),
//       none outside team mode; the tiles never carry it; FeedNext's wiring (the runs read's started_by + created_at with the
//       42703 fallback, the stored entries before WD1 read again, the team-mode-only rows read, byOf only in team mode)
//   (ft) FT1 (2026-11-29 — Adam: "who made it and when" on the tiles): byTagOf = the By row's name and day ("adam · 8 Oct",
//       the tooltip "By adam · 8 Oct"); withByTags puts it on the FINISHED outputs only (a running / failed / queued one
//       and an item whose tagOf answers null stay the same object); the tile draws Saved's tag (TileTag, `tr-sv fd-by`,
//       `d` beside a video's length) only for an item that carries one — the grid without tags is byte for byte as before
//   (sd1) SD1 (2026-12-14 — docs/changes/2026-12-14-sd1-drag-selection.md): a mouse press where tiles are dragged onto folders
//       (Saved) — dragPressOf / dragAction (a selected tile's picture drags at once, its checkbox paints however long it is
//       held, an unselected one paints before 450 ms and drags after; touch = as before), holdOnDragTile and the machine's
//       "wait" (the hold of a selected tile changes nothing: its release is a click; a held checkbox still paints); the
//       tile draggable and its checkbox a target only with `onDragStart`; the Feed and the Trash never pass it
//                                                                         npm run feed:ui-golden   (exit 0 = N/N OK)
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { gpuUsd } from "@/lib/pricing";
import { feedRunOf, galleryOf, groupRuns, modelNameOf } from "@/components/feed/jobsView";
import FeedGridMod from "@/components/feed/FeedGrid";
import FeedFilterMod, { FILTER_COPY, FeedFilterSheet as FeedFilterSheetMod, feedFilterCount, filterPopStyle, phoneToggle } from "@/components/feed/FeedFilter";
import * as FeedFilterAll from "@/components/feed/FeedFilter";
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
  rawOf,
  sectionsOf,
  starterOf,
  byTagOf,
  withByTags,
  tileFlex,
  sourcesOf,
  runMediaOf,
  runFromOf,
  fromOfRun,
  withRunFrom,
  type FeedItem,
  type FeedRuns,
  type FeedKind,
  type FeedStatus,
  type ItemFrom,
  tilePreviewOf,
} from "@/components/feed/feedItems";
import { TEAM_COPY, whoRowOf } from "@/lib/team";
import LightboxMod from "@/components/lightbox/Lightbox";
import { displayUrl } from "@/lib/thumb";
import PhoneLightboxMod from "@/components/lightbox/PhoneLightbox";
import ComparePairMod from "@/components/lightbox/ComparePair";
import { LB_COPY, compareHeightOf, compareOnOf, compareSourceOf, followOf, lbShownOf, linkWordOf, lutText, shortNameOf, togetherStartOf, withLutKey, type LbItem } from "@/components/lightbox/lightboxModel";
import { rawSwapImages, rowToJob, type GenRow, type Job } from "@/lib/jobs";
import { readFileSync } from "node:fs";
import type { CharacterWithAssets } from "@/lib/characters";

// tsx loads the .tsx components as CommonJS: an ESM default import is then the whole module — take its `default`
const comp = <T,>(m: T): T => (typeof m === "function" ? m : (m as unknown as { default: T }).default);
const FeedGrid = comp(FeedGridMod);
const FeedFilter = comp(FeedFilterMod);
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
    final: null,
  });
  check("(a) a run of the user's own: no token, no item", feedRunOf({ params: stamp(SOLO) }), { runId: SOLO, itemIndex: null, tokenName: null, final: null });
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
  check("(d) wan3 → Wan 3.0 Prime; qwen21-bfs → Qwen 2.1", [modelNameOf({ model: "wan3", params: {} }), modelNameOf({ model: "qwen21-bfs", params: null })], ["Wan 3.0 Prime", "Qwen 2.1"]);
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
  check("(g) the names: the run's workflow, a bar row's system workflow", [...new Set(ITEMS.map((x) => x.name))], ["Wan 3.0 · one call", "Video · Wan 3.0 Prime", "Image · Qwen 2.1"]);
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
  check("(j) TY1 Type: videos only / images only / both = everything", [
    filterItems(ITEMS, new Set(), new Set(), new Set<FeedKind>(["video"])).every((x) => x.video),
    filterItems(ITEMS, new Set(), new Set(), new Set<FeedKind>(["image"])).some((x) => x.video),
    filterItems(ITEMS, new Set(), new Set(), new Set<FeedKind>(["image", "video"])).length,
  ], [true, false, 8]);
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
  // UF1 (2026-12-14): Made by — who made an output (FeedNext: starterOf's person); not recorded = Everyone only
  const madeById: Record<string, string> = { "c1e4/c-001": "p-dan", "c1e4/c-002": "p-dan", "41d2/p-001": "p-adam", "5f13": "p-adam" };
  const whoMade = (it: (typeof ITEMS)[number]) => madeById[it.id] ?? null;
  check("(j) UF1 Made by: one person / with a character / one with none here; an output with no recorded maker never matches a person; Everyone (null) = everything", [
    filterItems(ITEMS, new Set(), new Set(), new Set(), "p-dan", whoMade).map((x) => x.id),
    filterItems(ITEMS, new Set(["aria"]), new Set(), new Set(), "p-adam", whoMade).map((x) => x.id),
    filterItems(ITEMS, new Set(), new Set(), new Set(), "p-simon", whoMade).length,
    filterItems(ITEMS, new Set(), new Set(), new Set(), "p-dan").length,
    filterItems(ITEMS, new Set(), new Set(), new Set(), null, whoMade).length,
  ], [["c1e4/c-001", "c1e4/c-002"], ["41d2/p-001", "5f13"], 0, 0, 8]);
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
      kinds: new Set<FeedKind>(),
      onOrder: () => {},
      onKind: () => {},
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
    "By original",
    "Type",
    "Images",
    "Videos",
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
  // VT3 (2026-10-26; repinned — VT2's "the row's Filter" and "the popover under its button": Daniel "put the filter also in
  // the bottom right like the + − sound and view" — the row's button went (FeedFilterAll below: not exported), Filter is
  // the corner control's FilterTool (the shell golden renders it), and the popover opens ABOVE the control)
  check("(k) VT3 the row's Filter button is gone (FeedFilter exports no FeedFilterButton)", "FeedFilterButton" in FeedFilterAll, false);
  check("(k) VT3 the popover above the corner control (its rect at 1440 × 900: right 1424, top 848): right-aligned to it, 8 px over its top, its height the room under the header; another place; no anchor → the CSS fallback", [
    filterPopStyle({ right: 1424, top: 848 }, 1440, 900), filterPopStyle({ right: 1360, top: 700 }, 1440, 900), filterPopStyle({ right: 1424, top: 150 }, 1440, 900), filterPopStyle(null, 1440, 900),
  ], [{ right: 16, bottom: 60, maxHeight: 784 }, { right: 80, bottom: 208, maxHeight: 636 }, { right: 16, bottom: 758, maxHeight: 160 }, {}]);
  check("(k) VT2 the corner Filter's badge: the filters that differ from the defaults (Show · Character · Status; UF1 Made by)", [feedFilterCount("all", new Set(), new Set()), feedFilterCount("run", new Set(["aria"]), new Set()), feedFilterCount("day", new Set(["aria", "elena"]), new Set<FeedStatus>(["done"])), feedFilterCount("all", new Set(), new Set(), new Set(), "p-dan")], [0, 2, 3, 1]);
  check("(k) VT2 the row's words: `28 outputs` / `1 output`; Done", [FILTER_COPY.outputs(28), FILTER_COPY.outputs(1), FILTER_COPY.done], ["28 outputs", "1 output", "Done"]);
  const sheetOf = (picked: Set<string>, st: Set<FeedStatus>) =>
    renderToStaticMarkup(
      h(FeedFilterSheet, {
        order: "all",
        characters: filterCharactersOf(ITEMS, []),
        picked,
        statuses: st,
        kinds: new Set<FeedKind>(),
        onOrder: () => {},
        onKind: () => {},
        onCharacter: () => {},
        onStatus: () => {},
        onClose: () => {},
      }),
    );
  const sheet = sheetOf(new Set(), new Set());
  // VT2 (repinned: round 11 §4 — Rows / Squares left the sheet for the corner control, − / + left the phone (open point 2),
  // the sheet keeps the pinch line — the pinch is built on the Feed's grid, FeedNext)
  check("(k) the phone filter sheet's words, in order (the shell's Sheet: Filter + Done; VT2: no Shape; the pinch line last)", text(sheet.replace(/></g, ">|<")).split("|").filter((x) => x.trim()), [
    "Filter", "Done", "Show", "Everything", "By run", "By day", "By original", "Type", "Images", "Videos", "Character", "Elena/Valentine", "5", "Aria", "3", "Status", "Finished", "Running", "Pinch the grid to make the tiles bigger or smaller.",
  ]);
  check("(k) VT2 the sheet: the scrim's name; no − / +, no Rows / Squares; the pinch line", [count(sheet, 'aria-label="Close the filter"'), count(sheet, 'aria-label="Smaller"'), count(sheet, 'aria-label="Bigger"'), count(sheet, ">Rows<"), count(sheet, 'class="fd-pinch" data-pinch="true">Pinch the grid to make the tiles bigger or smaller.<')], [1, 0, 0, 0, 1]);
  check("(k) the sheet: Everything lit, 36 px segmented, full width (VT2: one — Show)", [count(sheet, 'class="on" aria-pressed="true">Everything<'), count(sheet, "hl-segc s36 fill")], [1, 1]);
  check("(k) as drawn: everything on when nothing is picked (two ticks, four toggles on — TY1 Images · Videos, AR5 Finished · Running)", [count(sheet, 'class="fd-sch" aria-pressed="true"'), count(sheet, "M5 12.5l4.5 4.5L19 7.5"), count(sheet, 'aria-pressed="true" class="on">')], [2, 2, 4]);
  const some = sheetOf(new Set(["aria"]), new Set<FeedStatus>(["running"]));
  check("(k) one picked: Aria ticked, Elena not; Running on only", [count(some, "M5 12.5l4.5 4.5L19 7.5"), count(some, 'aria-pressed="true" class="on">Running<'), count(some, 'aria-pressed="false" class="">Finished<')], [1, 1, 1]);
  check("(k) phoneToggle: from all on, a tap keeps the others; all back on → none (everything)", [
    [...phoneToggle(new Set<string>(), "a", ["a", "b", "c"])],
    [...phoneToggle(new Set(["b", "c"]), "a", ["a", "b", "c"])],
    [...phoneToggle(new Set(["b"]), "b", ["a", "b", "c"])],
  ], [["b", "c"], [], []]);
  check("(k) FILTER_COPY: the statuses (AR5: Finished · Running)", FILTER_COPY.statuses.map(([, l]) => l), ["Finished", "Running"]);
  // UF1: Made by — Saved's people dropdown (ui/filters InlinePick: Everyone, then one person), under Character, before
  // Status; none handed (not team mode) = no group
  const ppl = [{ key: "p-adam", label: "adam" }, { key: "p-dan", label: "daniel" }];
  const madeBy = (comp: typeof FeedFilter | typeof FeedFilterSheet, maker: string | null) =>
    renderToStaticMarkup(
      h(comp as typeof FeedFilter, {
        order: "all", characters: filterCharactersOf(ITEMS, []), picked: new Set<string>(), statuses: new Set<FeedStatus>(), kinds: new Set<FeedKind>(),
        people: ppl, maker, onOrder: () => {}, onKind: () => {}, onCharacter: () => {}, onMaker: () => {}, onStatus: () => {}, onClose: () => {},
      }),
    );
  const words = (html: string) => text(html.replace(/></g, ">|<")).split("|").filter((x) => x.trim());
  const ms = madeBy(FeedFilterSheet, null);
  const mp = madeBy(FeedFilter, "p-dan");
  check("(k) UF1 Made by: after Character, before Status (phone and desktop); Everyone shown with none picked, the person's name (and initial) once picked; the dropdown in the .flt box (.flt.ph on the phone), folded; no people → no group", [
    words(ms).slice(15, 18), words(mp).filter((x) => ["Character", "Made by", "Status", "Everyone", "daniel", "D"].includes(x)),
    [count(ms, 'class="flt ph"'), count(mp, 'class="flt"'), count(mp, 'class="flt-pick"'), count(mp, 'aria-expanded="false"'), count(mp, "data-feed-made-by")],
    [count(sheet, "data-feed-made-by"), count(sheetOf(new Set(), new Set()), ">Made by<")],
  ], [["Made by", "Everyone", "Status"], ["Character", "Made by", "D", "daniel", "Status"], [1, 1, 1, 1, 1], [0, 0]]);
}

// ── (l) the lightbox's item ────────────────────────────────────────────────────────────────────────────────────
{
  const lb = lightboxItemOf(ITEMS[0]);
  check("(l) LE4: an output's item is marked generated (a Lab run's row — Edit is offered)", lb.generated, true);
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
  check("(l) the file: MP4, no size known; no workflow link", [lb.file, lb.link], [{ type: "MP4", bytes: null }, null]);
  const lbs = lightboxItemsOf(ITEMS.filter((x) => x.status === "done"), ITEMS);
  check("(l) the phone details' facts line: a run's \"8 Oct · 2 finished · 1 running · $1.52 spent · run c1e4\", a one-off's \"8 Oct · Video · Wan 3.0 Prime\"", [lbs[0].facts, lbs[2].facts, lbs[3].facts], [
    "8 Oct · 2 finished · 1 running · $1.52 spent · run c1e4",
    "8 Oct · Video · Wan 3.0 Prime",
    `8 Oct · 2 finished · ${money(gpuUsd(100))} spent · run 41d2`,
  ]);
  const w = lightboxItemOf(ITEMS[3]);
  check("(l) a bar row: no Run row, the size, no workflow link", [w.info.map((r) => `${r.label}: ${r.value}`), w.link], [
    ["Date: 8 Oct", "Output: 720p · 16:9", "Length: 0:14", "Cost: ≈ $1.71 · your key", "File: output_0.mp4"],
    null,
  ]);
  const p = lightboxItemOf(ITEMS[5]);
  check("(l) a swap picture: the photo + the face, its own run, PNG, the GPU's part per picture (PK1: on the user's key)", [p.sources.map((s) => s.label), p.info.map((r) => r.label), p.info.find((r) => r.label === "Cost")?.value, p.file.type, p.info.find((r) => r.label === "Length")?.value], [
    ["Photo", "Face"],
    ["Run", "Date", "Output", "Length", "Cost", "File"],
    `≈ ${money(gpuUsd(100) / 2)} · your key`,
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
  // LE4: the open output is a Lab output, as lightboxItemOf marks it (Edit is offered only on these)
  const items = [vid(1, { generated: true }), noUrl, pic(2)];
  const top = (html: string) => html.slice(html.indexOf('<div class="lb-top"'), html.indexOf('<div class="lb-mid"'));
  const with1 = renderToStaticMarkup(h(Lightbox, { items, openKey: "k1", onOpen: () => {} }));
  const t1 = top(with1);
  check("(m) with an original: \"Side by side\" before Details (the tooltip, off, aria-pressed), the keys with c", [
    [...t1.matchAll(/title="([^"]+)"/g)].map((m) => m[1]),
    count(t1.match(/<button [^>]*data-sbs[^>]*>/)?.[0] ?? "", 'aria-pressed="false"'),
    count(t1, ">Side by side</button>"),
    count(t1, ">← → · i · c · esc<"),
    count(t1, "lb-sbs on"),
  // LE1 REPIN (2026-12-05): Edit after Side by side (a video on our storage → the video editor)
  ], [["Side by side (c)", "Edit this video — the original stays as it is", "Details · i", "Download", "Close · esc"], 1, 1, 1, 0]);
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
    // MI1 REPIN (2026-12-14): the output's tag names its stored id (read by its file — "…" here), not the Feed's "3251"
    "⇄ Swap sides", "0:00 / 0:00", "Original", "1790457200795-e3b258df", "0:00 / 0:14", "Output", "…", "0:00 / 0:14", "Together",
  ]);
  check("(m) the pair: the same height (601), each its shape (338 wide); each player's own controls (play · sound · track); one shared bar, linked, \"Play both\"", [
    [...pair.matchAll(/style="width:(\d+)px;height:(\d+)px"/g)].map((m) => `${m[1]}×${m[2]}`), count(pair, 'class="lb-ctl"'), [count(pair, 'data-own="play"'), count(pair, 'data-own="sound"'), count(pair, 'data-own="track"')],
    count(pair, 'class="lb-shared"'), count(pair, 'data-linked="1"'), count(pair, 'title="Play both"'), count(pair, 'class="link"'),
  ], [["338×601", "338×601"], 2, [2, 2, 2], 1, 1, 1, 1]);
  check("(m) the sound: the original's own control starts muted (\"Sound on\"), the output's with the sound (\"Sound off\")", [...pair.matchAll(/aria-label="(Sound (?:on|off))"/g)].map((m) => m[1]), ["Sound on", "Sound off"]);
  const ppair = renderToStaticMarkup(h(ComparePair, { item: pic(2), source: compareSourceOf(pic(2))!, maxH: compareHeightOf(3 / 4) }));
  check("(m) pictures: the two files (never thumbs), no player, no bar", [count(ppair, "<video"), [...ppair.matchAll(/<img src="([^"]+)"/g)].map((m) => m[1]), count(ppair, "lb-shared"), words(ppair)], [
    0, [photo, outUrl(2, "png")], 0, ["⇄ Swap sides", "Original", "canvas", "Output", "…" /* MI1 REPIN: was "3252" */],
  ]);
  const abar = (html: string) => (html.includes('<div class="plb-abar"') ? words(html.slice(html.indexOf('<div class="plb-abar"'))).slice(0, 2) : null);
  const pOff = renderToStaticMarkup(h(PhoneLightbox, { items, index: 0, onOpen: () => {}, onCompare: () => {} }));
  const pOn = renderToStaticMarkup(h(PhoneLightbox, { items, index: 0, onOpen: () => {}, onCompare: () => {}, compare: true }));
  const pNone = renderToStaticMarkup(h(PhoneLightbox, { items, index: 1, onOpen: () => {}, onCompare: () => {}, compare: true }));
  check("(m) phone: the action bar — Details · Side by side (✓ while on); the pair in the media area; none without an original", [
    abar(pOff), count(pOff, "data-compare"), abar(pOn), count(pOn, 'class="lb-cmp phone"'), count(pOn, "<video"), abar(pNone), count(pNone, "data-compare"),
  ], [["Details", "Side by side"], 0, ["Details", "Side by side ✓"], 1, 2, null, 0]);
  // SB1 · a pair (the Studio's video swap: the reel and the new video) opens Side by side, and goes round together
  check("(m) SB1 compareOnOf: nothing asked yet → the item's pair decides; the viewer's choice wins while open; never without an original", [
    compareOnOf(null, { pair: true }, true), compareOnOf(null, {}, true), compareOnOf(null, undefined, true), compareOnOf(false, { pair: true }, true),
    compareOnOf(true, {}, true), compareOnOf(true, { pair: true }, false), compareOnOf(null, { pair: true }, false),
  ], [true, false, false, false, true, false, false]);
  const pairItem = vid(1, { pair: true });
  const pairBox = renderToStaticMarkup(h(Lightbox, { items: [pairItem, noUrl], openKey: "k1", onOpen: () => {} }));
  const pairTop = top(pairBox);
  check("(m) SB1 a pair opens Side by side: the button on (aria-pressed), the pair drawn (two players, one shared bar), the keys with c", [
    count(pairTop, "lb-sbs on"), count(pairTop.match(/<button [^>]*data-sbs[^>]*>/)?.[0] ?? "", 'aria-pressed="true"'), count(pairBox, "data-compare"), count(pairBox, "<video"),
    count(pairBox, 'class="lb-shared"'), count(pairTop, ">← → · i · c · esc<"),
  ], [1, 1, 1, 2, 1, 1]);
  const pairVids = [...renderToStaticMarkup(h(ComparePair, { item: pairItem, source: compareSourceOf(pairItem)!, maxH: compareHeightOf(9 / 16) })).matchAll(/<video [^>]*>/g)].map((m) => m[0]);
  check("(m) SB1 a pair goes round: the output loops (the original follows it — no loop of its own); a plain item's pair: neither loops", [
    pairVids.map((v) => / loop=""/.test(v)), vids.map((v) => / loop=""/.test(v)),
  ], [[false, true], [false, false]]);
  const pairNone = renderToStaticMarkup(h(Lightbox, { items: [pairItem, { ...noUrl, pair: true }], openKey: "k7", onOpen: () => {} }));
  check("(m) SB1 a pair needs its original: one whose original has no file stays single (no button, no pair)", [count(pairNone, "data-sbs"), count(pairNone, "data-compare"), count(pairNone, "<video")], [0, 0, 1]);
  // SB1b: a source's own still (`poster` — the Studio's reel → its Keyframe): the Details row's thumb draws it, never the
  // reel's missing <key>.poster.jpg (whose chain ended in the poster route's 403 for a Trending copy)
  const kfStill = `${ST}/characters/${U}/kf.png`;
  const stillItem = vid(1, { pair: true, sources: [{ label: "Original", meta: "The reel it was made from", thumb: clipUrl, video: true, url: clipUrl, poster: kfStill }] });
  const rowOf = (html: string) => html.slice(html.indexOf('class="src"'), html.indexOf("</a>", html.indexOf('class="src"')));
  const stillRow = rowOf(renderToStaticMarkup(h(Lightbox, { items: [stillItem], openKey: "k1", onOpen: () => {} })));
  const ownRow = rowOf(renderToStaticMarkup(h(Lightbox, { items: [vid(1)], openKey: "k1", onOpen: () => {} })));
  check("(m) SB1b the Made from row: a source's own still when it has one (its picture resized), else the clip's poster by convention", [
    stillRow.includes("kf.png"), stillRow.includes(".poster.jpg"), ownRow.includes(".poster.jpg"),
  ], [true, false, true]);
  const pairPhone = renderToStaticMarkup(h(PhoneLightbox, { items: [pairItem], index: 0, onOpen: () => {}, onCompare: () => {}, compare: compareOnOf(null, pairItem, true) }));
  check("(m) SB1 the phone: the pair in the media area, Side by side ✓", [count(pairPhone, 'class="lb-cmp phone"'), abar(pairPhone)], [1, ["Details", "Side by side ✓"]]);
}

// ── (m2) SB2 · every generation Made from its original — Side by side plays it (2026-12-03, the owner: "this should be
// in any new generation that is generated; it should have side-by-side view from that original content") ───────────
{
  const P = (path: string) => `${S}/${path}`;
  const place = P("trends/media/-100_3676_s1.jpg");
  const reel = P("trends/media/-100_7876.mp4");
  const photo = P(`characters/${USER}/c1/her.png`);
  check("(m2) runFromOf: a run's place, else its photo, else its reel — a web address only", [
    runFromOf({ place, photo, reel }), runFromOf({ photo, reel }), runFromOf({ reel }), runFromOf({ place: "", photo }), runFromOf({ place: "a picture" }), runFromOf({}), runFromOf({ place: 4 }),
  ], [place, photo, reel, photo, null, null, null]);
  check("(m2) fromOfRun: the Made from row's words — a swap's \"The picture it reproduces\", a Carousel's \"Her picture\", a reel, else \"The picture it was made from\"; nothing known → null", [
    fromOfRun({ from: place, slug: "character-swap" }), fromOfRun({ from: photo, slug: "builtin:carousel" }), fromOfRun({ from: place, slug: "describe-generate" }),
    fromOfRun({ from: reel, slug: "character-swap-video" }), fromOfRun({ from: null, slug: "character-swap" }), fromOfRun(undefined),
  ], [
    { url: place, video: false, label: "Original", meta: "The picture it reproduces" }, { url: photo, video: false, label: "Her picture", meta: "The picture the slides are made from" },
    { url: place, video: false, label: "Original", meta: "The picture it was made from" }, { url: reel, video: true, label: "Original", meta: "The reel it was made from" }, null, null,
  ]);
  const ins = { prompt: "her in the mirror", reference_images: [P("a.jpg"), P("b.png")], reference_videos: [reel], reference_audios: [P("v.mp3")], refers: [{ url: P("c.jpg"), type: "image" }], mask_url: P("m.png"), size: "2K" };
  check("(m2) runMediaOf: with plain addresses — every file in the inputs' order (a video by its ending, a sound left out); without — the { url, type } entries only", [
    runMediaOf(ins, true).map((m) => `${m.type}:${m.url.slice(S.length + 1)}`), runMediaOf(ins, false).map((m) => `${m.type}:${m.url.slice(S.length + 1)}`),
  ], [["image:a.jpg", "image:b.png", "video:trends/media/-100_7876.mp4", "image:c.jpg", "image:m.png"], ["image:c.jpg"]]);
  // a model's row as the Feed reads it
  const runParams = (model: string, kind: "image" | "video", inputs: Record<string, unknown>, key?: string, extra: Record<string, unknown> = {}) => ({
    run: { model, kind, endpoint: kind === "video" ? "generateVideo" : "generateImage", inputs, estimate: { usd: 0.03 } },
    ...(key ? { workflow: { runId: "aaaa0000-5b20-4000-8000-000000000001", stepId: "s-1", key, attempt: 1 } } : {}),
    ...extra,
  });
  const fItem = (params: Record<string, unknown>, video: boolean, from?: ItemFrom): FeedItem => ({
    key: "g#0", job: row("g", 1, {}, { mode: "model", params, images: [video ? P("o/x.mp4") : P("o/x.png")] }), k: 0, url: video ? P("o/x.mp4") : P("o/x.png"), video, still: null, ar: 1, ratio: "",
    status: "done", seconds: 0, run: null, n: 1, id: "x", names: ["Aria"], at: 1, name: "", workflowRef: null, raw: null, ...(from ? { from } : {}),
  });
  const rows = (it: FeedItem) => sourcesOf(it).map((x) => `${x.label}|${(x.url ?? "").slice(S.length + 1)}|${x.original ? "orig" : ""}`);
  const cmp = (it: FeedItem) => compareSourceOf({ video: it.video, sources: sourcesOf(it) })?.url?.slice(S.length + 1) ?? null;
  const swapFrom = fromOfRun({ from: place, slug: "character-swap" })!;
  const swapRow = runParams("bytedance/seedream-v5.5/edit", "image", { reference_images: [P("x/depth.png"), P("c/face.jpg"), P("c/bust.jpg"), P("c/body.jpg")] }, "swaps");
  check("(m2) a Character swap's picture: Made from the picture to reproduce (its run's place — Original, the original), not its depth map or her pictures; Side by side = that picture; its run not read yet → as before (nothing)", [
    rows(fItem(swapRow, false, swapFrom)), cmp(fItem(swapRow, false, swapFrom)), rows(fItem(swapRow, false)), cmp(fItem(swapRow, false)),
  ], [["Original|trends/media/-100_3676_s1.jpg|orig"], "trends/media/-100_3676_s1.jpg", [], null]);
  const editRow = runParams("bytedance/seedream-v5.5/edit", "image", { prompt: "x", reference_images: [P(`characters/${USER}/c1/face.jpg`), P("trends/media/-100_6774_s3.jpg"), P(`wardrobe/${USER}/outfit/1.png`)] }, "run");
  const editNoTrend = runParams("qwen-image-3.0/edit", "image", { reference_image_urls: [P(`characters/${USER}/c1/face.jpg`), P(`wardrobe/${USER}/outfit/1.png`)] }, "run");
  check("(m2) a Studio / Playground picture edit (plain addresses): Made from every picture it was sent (Picture n · @Image n), the Trending one the original — Side by side plays it wherever it stands; none from Trending → the first, as before", [
    rows(fItem(editRow, false)), cmp(fItem(editRow, false)), cmp(fItem(editNoTrend, false)),
  ], [[`Picture 1|characters/${USER}/c1/face.jpg|`, "Picture 2|trends/media/-100_6774_s3.jpg|orig", `Picture 3|wardrobe/${USER}/outfit/1.png|`], "trends/media/-100_6774_s3.jpg", `characters/${USER}/c1/face.jpg`]);
  const magi = runParams("sand-ai/magi-2/reference-to-video", "video", { duration: 5, reference_images: [P(`characters/${USER}/c1/face.jpg`)], reference_videos: [reel] }, "run");
  check("(m2) MAGI-2 (a reel in reference_videos): Made from the reel (the Clip, the original) and her picture; Side by side = the reel", [rows(fItem(magi, true)), cmp(fItem(magi, true))],
    [["Clip|trends/media/-100_7876.mp4|orig", `Picture 1|characters/${USER}/c1/face.jpg|`], "trends/media/-100_7876.mp4"]);
  const slideFrom = fromOfRun({ from: photo, slug: "builtin:carousel" })!;
  const slide = runParams("google/nano-banana-2/edit-developer", "image", { images: [photo, P(`characters/${USER}/c1/face.jpg`)] }, "edit", { references: { face: { url: P(`characters/${USER}/c1/face.jpg`) } } });
  check("(m2) a Carousel slide: Made from her picture (its run's photo — the original) before her face; Side by side = her picture, not the face (was: the face)", [
    rows(fItem(slide, false, slideFrom)), cmp(fItem(slide, false, slideFrom)), cmp(fItem(slide, false)),
  ], [[`Her picture|characters/${USER}/c1/her.png|orig`, `Face|characters/${USER}/c1/face.jpg|`], `characters/${USER}/c1/her.png`, `characters/${USER}/c1/face.jpg`]);
  const trim = P(`uploads/${USER}/reel-dfe3b5f2-trim-1.mp4`);
  const vswap = runParams("alibaba/wan-3.0-prime/reference-to-video", "video", { refers: [{ url: P(`uploads/${USER}/reel-dfe3b5f2-cut.png`), type: "image" }, { url: trim, type: "video" }] }, "video");
  const vFrom = fromOfRun({ from: reel, slug: "character-swap-video" })!;
  check("(m2) a video swap's video: its Clip (the reel as sent — its first seconds) stays the original, no second row for the whole reel; Side by side = the Clip", [
    rows(fItem(vswap, true, vFrom)), cmp(fItem(vswap, true, vFrom)),
  ], [[`Clip|uploads/${USER}/reel-dfe3b5f2-trim-1.mp4|orig`, `Picture 1|uploads/${USER}/reel-dfe3b5f2-cut.png|`], `uploads/${USER}/reel-dfe3b5f2-trim-1.mp4`]);
  const both = runParams("bytedance/seedream-v5.5/edit", "image", { reference_images: [place, P(`characters/${USER}/c1/face.jpg`)] }, "run");
  check("(m2) an original that is already one of the rows: that row marked, never twice", rows(fItem(both, false, swapFrom)), [`Picture 1|trends/media/-100_3676_s1.jpg|orig`, `Picture 2|characters/${USER}/c1/face.jpg|`]);
  // the run's original onto the items: feedItemsOf (the Feed, Made with) and withRunFrom (Saved)
  const runs: FeedRuns = new Map([["aaaa0000-5b20-4000-8000-000000000001", { parent: null, workflowId: null, slug: "character-swap", name: "Character swap", startedBy: null, at: null, from: place }]]);
  const job = row("aaaa0000-5b20-4000-8000-0000000000a1", 5, {}, { mode: "model", params: swapRow, images: [P("o/s.png")] });
  const fed = feedItemsOf([job], runs);
  const fedNone = feedItemsOf([job], new Map());
  check("(m2) feedItemsOf: an output carries its run's original (with its words); no runs read → none", [fed.map((x) => x.from), fedNone.map((x) => x.from ?? null)], [[swapFrom], [null]]);
  const own: ItemFrom = { url: P("own.png"), video: false, label: "Original", meta: "The picture it was made from" };
  check("(m2) withRunFrom (Saved): the run's original added; an item that has one keeps it; no runs → the items as they are", [
    withRunFrom(fedNone, runs).map((x) => x.from), withRunFrom([{ ...fedNone[0], from: own }], runs).map((x) => x.from), withRunFrom(fedNone, new Map()).map((x) => x.from ?? null),
  ], [[swapFrom], [own], [null]]);
  // the wiring: the runs read takes the three inputs; Saved and Made with share it; the original's box
  const runsRead = readFileSync("src/components/feed/useFeedRuns.ts", "utf8");
  // SP-W5 2 (2026-12-12) REPIN: the columns and the row → info rule moved to lib/feedRunRows.ts (the made-with route
  // reads the same runs on the server); the store reads with them
  const runCols = readFileSync("src/lib/feedRunRows.ts", "utf8");
  const saved = readFileSync("src/components/saved/SavedPage.tsx", "utf8");
  const made = readFileSync("src/components/characters/MadeWith.tsx", "utf8");
  const box = readFileSync("src/components/originals/OriginalBox.tsx", "utf8");
  const ogView = readFileSync("src/components/originals/OriginalsView.tsx", "utf8");
  check("(m2) the wiring: the runs read takes place / photo / reel (inputs->>…) as `from`; Saved's lightbox and Made with read the runs; an original's box marks what was made from it", [
    /place:inputs->>place, photo:inputs->>photo, reel:inputs->>reel/.test(runCols) && /const \[id, info\] = runInfoOf\(r\);/.test(runsRead), /from: runFromOf\(r\),/.test(runCols),
    /const outRuns = useFeedRuns\(outJobs\);/.test(saved), /lightboxItemsOf\(withRunFrom\(outItems\.filter\(/.test(saved), /from "@\/components\/feed\/useFeedRuns"/.test(made),
    // BY1 (2026-12-18) REPIN: By original's walk takes the By row too (rowMakers.ts useByOf)
    /outputsOfRuns\(t\.runs, originalFromOf\(t\.item, t\.n\)\)/.test(box), /lightboxItemsOf\(madeFrom\(made, from\), made, byOf\)/.test(ogView),
  ], [true, true, true, true, true, true, true]);
  // the lightbox: Side by side plays the marked original even when it is not the first of its kind
  const marked = { video: false, sources: [{ label: "Face", meta: "", thumb: P("f.jpg"), url: P("f.jpg") }, { label: "Original", meta: "", thumb: place, url: place, original: true as const }] };
  check("(m2) compareSourceOf: the marked original first (of the output's kind, on our storage); unmarked → the first of the kind, as before; a marked one of the other kind is passed over", [
    compareSourceOf(marked)?.url, compareSourceOf({ video: false, sources: marked.sources.map((x) => ({ ...x, original: undefined })) })?.url,
    compareSourceOf({ video: true, sources: [{ label: "Original", meta: "", thumb: place, url: place, original: true as const }, { label: "Clip", meta: "", thumb: reel, url: reel, video: true }] })?.url,
  ], [place, P("f.jpg"), reel]);
}

// ── (o) Open in the Studio (OS1) ─────────────────────────────────────────────────────────────────────────────────
{
  const fx = (f: string) => JSON.parse(readFileSync(`scripts/fixtures/studio/${f}`, "utf8")) as GenRow;
  const rows = [fx("qwen-swap.row.json"), fx("wan-workflow.row.json"), fx("wan-bar.row.json")];
  const up: GenRow = { ...rows[2], id: "b5420746-0000-4000-8000-000000000001", mode: "upscale", model: "byteplus/video/upscaler", prompt: "[upscale]", params: { upscale: { sourceUrl: rows[2].image_urls?.[0], resolution: "1080p" }, atlasUsd: 0.1 } } as GenRow;
  const its = feedItemsOf([...rows, up].map((r) => rowToJob(r)), new Map(), []);
  const byRow = (id: string) => its.find((x) => (x.job.dbId ?? x.job.id) === id)!;
  const st = (id: string) => lightboxItemOf(byRow(id)).studio;
  check("(o) the item's studio: the Qwen swap → Image, the Wan workflow row → Video, the old Wan bar row → Video (by the row's id); an upscale → Video (OS2)", [
    st(rows[0].id)?.href, st(rows[1].id)?.href, st(rows[2].id)?.href, st(up.id)?.href, st(rows[0].id)?.hint.startsWith("Opens Character swap"),
  ], [`/studio?from=${rows[0].id}&kind=image`, `/studio?from=${rows[1].id}&kind=video`, `/studio?from=${rows[2].id}&kind=video`, `/studio?from=${up.id}&kind=video`, true]); // OS2: an upscale opens its upscaler with the source video // OS2 REPIN (2026-12-03): today's Studio by ?from=, a Qwen swap on Character swap
  const items = [lightboxItemOf(byRow(rows[0].id)), lightboxItemOf(byRow(up.id))];
  const rail = (html: string) => html.slice(html.indexOf("<aside"), html.indexOf("</aside>"));
  const a = rail(renderToStaticMarkup(h(Lightbox, { items, openKey: items[0].key, onOpen: () => {} })));
  const b = rail(renderToStaticMarkup(h(Lightbox, { items, openKey: items[1].key, onOpen: () => {} })));
  const t = rail(renderToStaticMarkup(h(Lightbox, { items, openKey: items[0].key, onOpen: () => {}, variant: "trending" })));
  // LD1 REPIN (2026-12-17, Adam: "open in studio in first imo instead of download"): the panel's first action and its black
  // one (dl mk-man main), before Download original (outlined: dl ol)
  check("(o) the rail: `Open in the Studio` (the black first action, the sliders glyph, its hint in the title) before Download (outlined) and Copy id; the upscale has it too (OS2); never on Trending", [
    count(a, "data-open-studio"), new RegExp(`<a class="dl mk-man main" title="Opens Character swap[^"]*" href="/studio\\?from=${rows[0].id}&amp;kind=image" data-open-studio="true"><svg`).test(a) || new RegExp(`href="/studio\\?from=${rows[0].id}&amp;kind=image"`).test(a),
    a.indexOf("data-open-studio") < a.indexOf(">Download") && a.indexOf("data-open-studio") < a.indexOf("data-copy"), text(a).includes("Open in Studio") /* OS2 REPIN: the label */, count(b, "data-open-studio"), count(t, "data-open-studio"),
    count(a, '<button type="button" class="dl ol">'), count(t, '<button type="button" class="dl">'),
  ], [1, true, true, true, 1, 0, 1, 1]); // OS2 REPIN: the upscale opens too
  const p1 = renderToStaticMarkup(h(PhoneLightbox, { items, index: 0, onOpen: () => {}, infoOpen: true }));
  const p2 = renderToStaticMarkup(h(PhoneLightbox, { items, index: 1, onOpen: () => {}, infoOpen: true }));
  // LD1 REPIN (2026-12-17): the sheet's black 48 px first action (dl mk-man), Download original outlined under it
  check("(o) the phone details sheet: Open in the Studio the black first action, Download outlined under it (the upscale too, OS2)", [count(p1, 'class="dl mk-man"'), /data-open-studio/.test(p1) && text(p1).includes("Open in Studio"), count(p2, "data-open-studio"), p1.indexOf("data-open-studio") < p1.indexOf('class="dl ol"')], [1, true, 1, true]); // OS2 REPIN: the upscale opens too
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

  // VT2 (2026-10-25 — Daniel's change A; repinned: the strip's Select button is gone — no Select button anywhere): the hover
  // box enters the mode — on the desktop, outside the mode, on every output the page could pick (FeedGrid's onHold)
  const hov = renderToStaticMarkup(h(FeedGrid, { sections: sectionsOf(ALL, "all", NOW), shape: "rows", size: 2, onHold: () => {} }));
  const hovTiles = [...hov.matchAll(/<div class="fd-tile[^"]*"[^>]*>[\s\S]*?(?=<div class="fd-tile|<div class="fd-filler)/g)].map((m) => m[0]);
  check("(p) VT2 the hover box: Select mode's checkbox (.tr-chk) on every finished output, `hov` + data-pickbox, titled Select; none on the running one; the tiles still open", [
    count(hov, '<span class="tr-chk hov" aria-hidden="true" data-pickbox="true" title="Select"></span>'), count(hovTiles[2], "tr-chk"), count(hov, 'aria-label="Open '), count(hov, 'class="tr-chk on"'),
  ], [6, 0, 6, 0]);
  const hovPhone = renderToStaticMarkup(h(FeedGrid, { sections: sectionsOf(ALL, "all", NOW), shape: "rows", size: 2, phone: true, onHold: () => {} }));
  const hovSel = renderToStaticMarkup(h(FeedGrid, { sections: sectionsOf(ALL, "all", NOW), shape: "rows", size: 2, select: true, selectedRows: sel, onToggle: () => {}, onHold: () => {} }));
  check("(p) VT2 no hover box on the phone (the hold enters), none without the mode (no onHold — Made with), none in Select mode (its own boxes)", [count(hovPhone, "tr-chk"), count(off, "tr-chk"), count(hovSel, "tr-chk hov"), count(hovSel, 'class="tr-chk')], [0, 0, 0, 6]);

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
  // VT2: Done — the frames' way out (the set bar's right end; the summary line's)
  const barDone = renderToStaticMarkup(h(SetBarFrame, { n: 2, hidden: 0, allN: 5, onSelectAll: () => {}, onClear: () => {}, onDone: () => {} }, h("button", { type: "button", className: "tr-copyset" }, TRASH_COPY.move(2))));
  const barSheet = renderToStaticMarkup(h(SetBarFrame, { n: 2, hidden: 0, allN: 5, sheetOpen: true, onSelectAll: () => {}, onClear: () => {}, onDone: () => {} }));
  const psumDone = renderToStaticMarkup(h(PhoneSelSummaryFrame, { n: 2, hidden: 0, allN: 5, onSelectAll: () => {}, onDone: () => {} }));
  check("(p) VT2 Done: last on the set bar (Trending's Select look, the word, \"Leave Select mode (esc)\"), hidden while a sheet is open; last on the phone's summary line", [
    text(barDone.replace(/></g, ">|<")).split("|").filter((x) => x.trim()), /<button type="button" class="tr-select tr-done" title="Leave Select mode \(esc\)" data-select-done="true" data-tip="Done" data-tip-say="[^"]+">Done<\/button><\/div>$/.test(barDone), count(barSheet, "data-select-done"),
    text(psumDone.replace(/></g, ">|<")).split("|").filter((x) => x.trim()), /<button type="button" class="all done" data-select-done="true">Done<\/button><\/div>$/.test(psumDone),
  ], [["2 selected", "Select all 5", "Clear", "Move 2 to Trash", "Done"], true, 0, ["2 selected", "Select all 5", "Done"], true]);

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
  // FG1 (2026-12-03): each row at its own place (the batch is known only once the runs read answers — pulling its
  // children together then moved tiles on screen); the batch still names their run, their ids and their count
  check("(q) the outputs: each at its row's place, the batch's ids, the run of 3", [mine.map((x) => x.id), mine.map((x) => x.status), mine.map((x) => (x.run ? `${x.run.id.slice(0, 4)}:${x.run.outputs}` : null))], [
    ["ab3c/p-002", "ab3c/p-003", "ab3c/p-001"], ["done", "done", "running"], ["ab3c:3", "ab3c:3", "ab3c:3"],
  ]);
  check("(q) FG1 the order: newest row first, the video between the batch's pictures, as the rows came", its.map((x) => x.job.id.slice(-1)), ["1", "9", "2", "3"]);
  check("(q) FG1 the order is the same before the runs read answered (nothing moves when it lands)", feedItemsOf([s1, vid, s2, s0], new Map(), []).map((x) => x.job.id.slice(-1)), ["1", "9", "2", "3"]);
  check("(q) the name: the workflow's ('Image · Qwen 2.1'); the running tile shows the post's photo", [mine[0].name, mine[2].still], ["Image · Qwen 2.1", `${S}/trending/instagram/P0/0.jpg`]);
  const byRun = sectionsOf(its, "run", NOW);
  check("(q) By run: a 'Run ab3c' section holds the three pictures", byRun.filter((x) => x.title === "Run ab3c").map((x) => x.items.length), [3]);
}

// ── (r) HS1: press and hold ──────────────────────────────────────────────────────────────────────────────────────
{
  const HM = await import("@/lib/ui/useHold");
  const FI = await import("@/components/feed/feedItems");
  // a fake clock: timers fire in order as `advance` passes them
  let now = 0;
  let seq = 0;
  const q: { at: number; fn: () => void; id: number }[] = [];
  const timers = {
    set: (fn: () => void, ms: number) => {
      q.push({ at: now + ms, fn, id: ++seq });
      return seq;
    },
    clear: (hd: unknown) => {
      const i = q.findIndex((t) => t.id === hd);
      if (i >= 0) q.splice(i, 1);
    },
  };
  const advance = (ms: number) => {
    const end = now + ms;
    for (;;) {
      q.sort((a, b) => a.at - b.at);
      const t = q[0];
      if (!t || t.at > end) break;
      q.shift();
      now = t.at;
      t.fn();
    }
    now = end;
  };
  const P = (x = 100, y = 100, o: Partial<{ pointerId: number; isPrimary: boolean; button: number }> = {}) => ({ pointerId: 1, isPrimary: true, button: 0, clientX: x, clientY: y, ...o });
  const ev = () => {
    const e = { prevented: false, stopped: false, preventDefault: () => void (e.prevented = true), stopPropagation: () => void (e.stopped = true) };
    return e;
  };
  /** a click on the tile: [prevented, stopped] — [false, false] = it reaches the tile's onClick */
  const click = (m: ReturnType<typeof HM.holdMachine>) => {
    const e = ev();
    m.click(e);
    return [e.prevented, e.stopped];
  };
  const menu = (m: ReturnType<typeof HM.holdMachine>) => {
    const e = ev();
    m.contextMenu(e);
    return e.prevented;
  };
  let held = 0;
  const m = HM.holdMachine(timers, { onHold: () => void held++ });

  check("(r) the numbers: 450 ms, 8 px, the swallow window 600 ms", [HM.HOLD_MS, HM.HOLD_MOVE, HM.HOLD_CLICK_MS], [450, 8, 600]);
  m.down(P());
  advance(449);
  const at449 = [held, m.state().phase, menu(m)];
  advance(1);
  check("(r) a hold: armed at 449 ms (the menu prevented), onHold once at 450 ms, held (the menu prevented)", [at449, held, m.state().phase, menu(m)], [[0, "armed", true], 1, "held", true]);
  m.end(P());
  check("(r) … the release: idle; the click after it swallowed (prevented + stopped), the next one passes", [m.state().phase, click(m), click(m)], ["idle", [true, true], [false, false]]);
  advance(2000);
  check("(r) … nothing more fires", held, 1);

  held = 0;
  m.down(P());
  advance(200);
  m.end(P());
  advance(1000);
  check("(r) a short press (up at 200 ms): no hold, its click passes (it opens, as before)", [held, click(m)], [0, [false, false]]);

  m.down(P());
  advance(100);
  m.move(P(130, 100));
  const movedPhase = m.state().phase;
  advance(1000);
  const movedMenu = menu(m);
  m.end(P(130, 100));
  check("(r) a 30 px move at 100 ms: no hold; the menu not prevented; its click swallowed (a drag is not a click)", [held, movedPhase, movedMenu, click(m)], [0, "moved", false, [true, true]]);

  const wander = (dx: number, dy: number) => {
    held = 0;
    m.down(P());
    advance(100);
    m.move(P(100 + dx, 100 + dy));
    advance(400);
    m.end(P());
    m.click(ev());
    advance(1000);
    return held;
  };
  check("(r) the 8 px slack: 8 px still a hold, 9 px not, 6 + 6 diagonal (8.5 px) not", [wander(8, 0), wander(0, -8), wander(9, 0), wander(6, 6)], [1, 1, 0, 0]);

  held = 0;
  m.down(P());
  advance(300);
  m.end(P());
  advance(500);
  const afterCancel = [held, click(m)];
  m.down(P());
  advance(300);
  m.end(P()); // pointerleave → the same end()
  advance(500);
  check("(r) a cancel / a leave before 450 ms: no hold, the click passes", [afterCancel, held, click(m)], [[0, [false, false]], 0, [false, false]]);

  m.down(P(100, 100, { button: 2 }));
  advance(1000);
  const right = [held, m.state().phase, menu(m)];
  m.down(P(100, 100, { isPrimary: false, pointerId: 2 }));
  advance(1000);
  check("(r) the right button and a second finger never arm (the right button's menu stays the browser's)", [right, held, m.state().phase], [[0, "idle", false], 0, "idle"]);

  m.down(P());
  advance(100);
  m.end(P(100, 100, { pointerId: 7 }));
  advance(400);
  check("(r) another pointer's up does not end the press", [held, m.state().phase], [1, "held"]);
  m.end(P());
  advance(HM.HOLD_CLICK_MS - 1);
  const inWindow = m.state().swallow;
  advance(1);
  check("(r) a held release whose click never comes: swallowing for 600 ms, then not (a later click passes)", [inWindow, m.state().swallow, click(m)], [true, false, [false, false]]);

  held = 0;
  m.down(P());
  advance(450);
  m.end(P());
  m.down(P());
  const freshSwallow = m.state().swallow;
  advance(100);
  m.end(P());
  check("(r) a new press ends the last hold's swallow: its own short click passes", [held, freshSwallow, click(m)], [1, false, [false, false]]);

  held = 0;
  m.down(P());
  advance(200);
  m.dispose();
  advance(1000);
  check("(r) dispose stops the timer (unmount)", [held, m.state().phase], [0, "idle"]);

  let other = 0;
  m.down(P());
  m.configure({ onHold: () => void other++ });
  advance(450);
  m.end(P());
  m.click(ev());
  check("(r) the onHold of the latest render runs (configure)", [held, other], [0, 1]);

  const no = HM.holdMachine(timers, { onHold: () => false });
  no.down(P());
  advance(450);
  const noPhase = no.state().phase;
  no.end(P());
  check("(r) onHold answering false (the page would not pick it): not held, the click passes", [noPhase, click(no)], ["idle", [false, false]]);
  const inert = HM.holdMachine(timers);
  inert.down(P());
  advance(1000);
  check("(r) no onHold: inert (never armed, the menu and the click untouched)", [inert.state().phase, menu(inert), click(inert)], ["idle", false, [false, false]]);

  // the tiles' one rule
  const A = (select: boolean, may: boolean, enter: boolean) => HM.holdAction({ select, may, enter });
  check("(r) holdAction: Select mode → the toggle on a pickable tile; outside → enter on a pickable tile of a page with the mode; else nothing", [A(true, true, false), A(true, true, true), A(true, false, true), A(false, true, true), A(false, true, false), A(false, false, true)], ["toggle", "toggle", null, "enter", null, null]);

  // the Feed's hold: the output's ROW picked (FeedNext onHold → toggleRow(∅, it)); a running output never
  const ALL = feedItemsOf(FI.feedJobsOf(JOBS), RUNS, []);
  const swap0 = ALL.find((x) => x.id === "41d2/p-001")!;
  const run3 = ALL.find((x) => x.id === "c1e4/c-003")!;
  const byHold = FI.feedSelOf(FI.toggleRow(new Set(), swap0), ALL, ALL);
  check("(r) a hold on a swap ×2's picture: its row picked — 2 selected; a running output is not pickable (no hold)", [byHold.rows, byHold.n, FI.selectableItem(run3), A(false, FI.selectableItem(run3), true)], [[swap0.job.dbId], 2, false, null]);
  check("(r) Saved › Trash (always selecting, restorableItem): a hold toggles any row", A(true, FI.restorableItem(run3), false), "toggle");

  // the handlers never render (VT2 repinned: out of Select mode onHold now also draws the hover box — the rest is the same)
  const g = (o: Record<string, unknown>) => renderToStaticMarkup(h(FeedGrid, { sections: sectionsOf(ALL, "all", NOW), shape: "rows", size: 2, ...o }));
  check("(r) the grid's markup with onHold = without + the hover boxes (out of Select mode); the same in it", [g({ onHold: () => {} }).replace(/<span class="tr-chk hov"[^>]*><\/span>/g, "") === g({}), g({ select: true, selectedRows: new Set(), onToggle: () => {}, onHold: () => {} }) === g({ select: true, selectedRows: new Set(), onToggle: () => {} })], [true, true]);
}

// ── (s) FQ1 (2026-10-25): the queued cards — a run with no row yet ──────────────────────────────────────────────────
{
  const Q = await import("@/components/feed/queuedRuns");
  const O = await import("@/lib/workflows/openRuns");
  const FI = await import("@/components/feed/feedItems");
  const { BUILTINS } = await import("@/lib/workflows/builtins");
  const { snapshotRowsOf } = await import("@/components/feed/useJobsFeed");
  const H = await import("@/app/api/workflows/_lib/handlers");
  type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

  // the definitions in words (the server's compaction: the step's own title + its model; free steps unnamed on the card)
  const vid = O.compactDefinition(BUILTINS.video as Any, "builtin:video", {});
  check("(s) Video · Wan 3.0 Prime in words: the steps' labels, the paid ones (the Gemini call, the model), a video", [vid.name, vid.video, vid.steps.map((s) => `${s.label}${s.paid ? " $" : ""}`)], [
    "Video · Wan 3.0 Prime",
    true,
    ["Measure the clip", "Characters", "Build the who-message", "Who is who · Gemini 3.8 Flash $", "Check the answer", "Merge the analysis", "Assemble the Wan prompt", "Video settings", "Wan 3.0 Prime $"],
  ]);
  const img = O.compactDefinition(BUILTINS.image as Any, "builtin:image", {});
  check("(s) Image · Qwen 2.1: the writer by its model, the GPU step by its title; a picture", [img.video, img.steps.filter((s) => s.paid).map((s) => s.label)], [false, ["Write the prompt · Gemini 3.8 Flash", "Qwen 2.1"]]);
  const edit = O.compactDefinition(BUILTINS["image-edit"] as Any, "builtin:image-edit", { model: "google/nano-banana-2/edit-developer" });
  check("(s) Image · Edit: a generic model title gets the run's model by its short name (the input it names)", edit.steps.filter((s) => s.paid).map((s) => s.label), ["Write the prompt · Gemini 3.8 Flash", "Image edit · Nano Banana 2"]);
  const editGpt = O.compactDefinition(BUILTINS["image-edit"] as Any, "builtin:image-edit", { model: "openai/gpt-image-2-developer/edit" });
  const editDefault = O.compactDefinition(BUILTINS["image-edit"] as Any, "builtin:image-edit", {});
  check("(s) … another model by its own name; none given → the input's declared default (Nano Banana 2); a picture", [editGpt.steps.find((s) => s.key === "edit")?.label, editDefault.steps.find((s) => s.key === "edit")?.label, editDefault.video], [
    "Image edit · GPT Image 2", "Image edit · Nano Banana 2", false,
  ]);
  const sd = O.compactDefinition(BUILTINS.seedance as Any, "builtin:seedance", {});
  check("(s) a title that names its model already is not doubled (Seedance: \"Describe the clip · Gemini 3.5 Flash\")", [sd.video, sd.steps.find((s) => s.key === "describe")?.label, sd.steps.find((s) => s.key === "video")?.label], [true, "Describe the clip · Gemini 3.5 Flash", "Seedance 2.5"]);
  const up = O.compactDefinition(BUILTINS.upscale as Any, "builtin:upscale", {});
  const car = O.compactDefinition(BUILTINS.carousel as Any, "builtin:carousel", {});
  check("(s) Upscale and Carousel: their model steps by their own titles (they name the model); their outputs' kinds", [up.video, up.steps.filter((s) => s.paid).map((s) => s.label), car.video, car.steps.filter((s) => s.paid).map((s) => s.label)], [
    true, ["BytePlus Video Upscaler"], false, ["Read the photo · Gemini 3.8 Flash", "Nano Banana 2", "Grid meta prompt · Gemini 3.8 Flash", "Grid · Nano Banana 2", "Cut into 4"], // CB4 (12-02): the grid's steps
  ]);
  check("(s) no label names a host", [vid, img, edit, sd, up, car].flatMap((d) => d.steps.map((s) => s.label)).filter((l) => /atlas|openrouter|runpod/i.test(l)), []);

  // the picture, the character
  const OWN_CLIP = `${S}/uploads/${USER}/9-clip.mp4`;
  check("(s) the run's own input picture: the first image / video input on our storage; anywhere else never passed on", [
    O.stillOf(["clip"], { clip: OWN_CLIP }),
    O.stillOf(["photo"], { photo: { url: `${S}/trending/x/slide1.jpg` } }),
    O.stillOf(["clip"], { clip: "https://example.com/x.mp4" }),
    O.stillOf(["clip", "photo"], {}),
  ], [OWN_CLIP, `${S}/trending/x/slide1.jpg`, null, null]);
  const CH = "e1e1e1e1-0000-4000-8000-000000000001";
  check("(s) the character: params.characterId, else the inputs' (characterId · characters[0]); none = no card", [
    O.runCharacterOf({ characterId: CH.toUpperCase() }, {}),
    O.runCharacterOf({}, { characters: [{ characterId: CH }] }),
    O.runCharacterOf({}, { characterId: CH }),
    O.runCharacterOf({ characterId: "nobody" }, {}),
  ], [CH, CH, CH, null]);

  // readOpenRuns on a fake database (the selects as built: the open runs, the asked ids, the steps, the definitions once)
  const R1 = "a1a1a1a1-0000-4000-8000-000000000001"; // a single Wan run, about Elena
  const B = "b0b0b0b0-0000-4000-8000-000000000000"; // a batch of 2 (Image), its children
  const K0 = "b0b0b0b0-0000-4000-8000-0000000000c0";
  const K1 = "b0b0b0b0-0000-4000-8000-0000000000c1";
  const NOBODY = "c0c0c0c0-0000-4000-8000-000000000001"; // the agent's test (about nobody)
  const OLD = "d0d0d0d0-0000-4000-8000-000000000001"; // ended (asked by id)
  const base = { user_id: USER, workflow_id: null, error: null, item_count: null };
  const RUNS_DB: Any[] = [
    { ...base, id: R1, parent_run_id: null, item_index: null, status: "running", workflow_slug: "builtin:video", inputs: { clip: OWN_CLIP, characters: [{ characterId: CH }] }, params: { source: "studio", characterId: CH }, created_at: "2026-10-08T19:30:00.000Z", definition: BUILTINS.video },
    { ...base, id: B, parent_run_id: null, item_index: null, status: "running", workflow_slug: "builtin:image", inputs: {}, params: { characterId: CH }, created_at: "2026-10-08T19:20:00.000Z", item_count: "2", definition: BUILTINS.image },
    { ...base, id: K0, parent_run_id: B, item_index: 0, status: "running", workflow_slug: "builtin:image", inputs: { photo: `${S}/trending/a/1.jpg` }, params: { characterId: CH }, created_at: "2026-10-08T19:20:00.000Z", definition: BUILTINS.image },
    { ...base, id: K1, parent_run_id: B, item_index: 1, status: "queued", workflow_slug: "builtin:image", inputs: { photo: `${S}/trending/a/2.jpg` }, params: { characterId: CH }, created_at: "2026-10-08T19:20:00.000Z", definition: BUILTINS.image },
    { ...base, id: NOBODY, parent_run_id: null, item_index: null, status: "running", workflow_slug: "builtin:image", inputs: {}, params: {}, created_at: "2026-10-08T19:10:00.000Z", definition: BUILTINS.image },
    { ...base, id: OLD, parent_run_id: null, item_index: null, status: "failed", workflow_slug: "builtin:video", inputs: {}, params: { characterId: CH }, error: "Who is who: the clip has no person", created_at: "2026-10-08T18:00:00.000Z", definition: BUILTINS.video },
  ];
  const STEPS_DB: Any[] = [
    { user_id: USER, run_id: R1, key: "measure", kind: "measure", status: "done", map_index: null, generation_id: null, generation_ids: null },
    { user_id: USER, run_id: R1, key: "analysis", kind: "llm", status: "running", map_index: null, generation_id: null, generation_ids: null },
    { user_id: USER, run_id: R1, key: "video", kind: "model", status: "pending", map_index: null, generation_id: null, generation_ids: null },
    { user_id: USER, run_id: K0, key: "write", kind: "llm", status: "done", map_index: null, generation_id: null, generation_ids: null },
    { user_id: USER, run_id: K0, key: "swap", kind: "gpu", status: "running", map_index: null, generation_id: "99990000-0000-4000-8000-000000000001", generation_ids: null },
    { user_id: USER, run_id: OLD, key: "analysis", kind: "llm", status: "failed", map_index: null, generation_id: null, generation_ids: null },
    { user_id: USER, run_id: OLD, key: "checkWho", kind: "script", status: "cancelled", map_index: null, generation_id: null, generation_ids: null },
  ];
  const log: string[] = [];
  const fakeAdmin = {
    from(table: string) {
      const filters: ((r: Any) => boolean)[] = [];
      let cols = "";
      const q: Any = {
        select: (c: string) => ((cols = c), q),
        eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), q),
        neq: (c: string, v: unknown) => (filters.push((r) => r[c] !== v), q),
        in: (c: string, vs: unknown[]) => (filters.push((r) => vs.includes(r[c])), q),
        or: (expr: string) => {
          log.push(`or ${expr}`);
          filters.push((r) => !["measure", "template", "character", "script"].includes(r.kind) || r.status === "failed");
          return q;
        },
        order: () => q,
        limit: () => q,
        range: () => q,
        then: (ok: (v: unknown) => void) => {
          log.push(`${table} ${cols.includes("definition") ? "definition" : cols.split(",")[0]}`);
          const rows = (table === "workflow_runs" ? RUNS_DB : STEPS_DB).filter((r) => filters.every((f) => f(r)));
          ok({ data: rows.map((r) => (cols.includes("definition") ? r : { ...r, definition: undefined })), error: null });
        },
      };
      return q;
    },
  };
  O.forgetOpenDefs();
  const A1 = await O.readOpenRuns(fakeAdmin as Any, USER, { open: true, ids: [OLD, NOBODY, "not-a-uuid"] });
  check("(s) readOpenRuns: the card runs — the single run, the batch's CHILDREN (never the batch), the asked ended run; the run about nobody skipped", [A1.runs.map((r) => `${r.id.slice(0, 4)}:${r.status}:${r.root.slice(0, 4)}`), A1.skip], [
    ["a1a1:running:a1a1", "b0b0:running:b0b0", "b0b0:queued:b0b0", "d0d0:failed:d0d0"],
    [NOBODY],
  ]);
  const r1 = A1.runs.find((r) => r.id === R1)!;
  const k0 = A1.runs.find((r) => r.id === K0)!;
  check("(s) … a run's view: its still (the clip on our storage), its character, its paid / failed steps' states (no pending, no free), linked", [r1.still, r1.characterId, r1.states, r1.linked, k0.parent, k0.itemIndex, k0.states, k0.linked, A1.runs.find((r) => r.id === OLD)!.states], [
    OWN_CLIP, CH, { analysis: "running" }, false, B, 0, { write: "done", swap: "running" }, true, { analysis: "failed" },
  ]);
  check("(s) … one definition per root, in words (the batch's for its children)", [Object.keys(A1.defs).sort(), A1.defs[B].steps.filter((s) => s.paid).map((s) => s.label)], [[R1, B, OLD].sort(), ["Write the prompt · Gemini 3.8 Flash", "Qwen 2.1"]]);
  const before = log.filter((l) => l === "workflow_runs definition").length;
  await O.readOpenRuns(fakeAdmin as Any, USER, { open: true, ids: [] });
  check("(s) … a definition is read once per instance (the second read asks for none); the steps' filter asks the paid kinds or a failure", [before, log.filter((l) => l === "workflow_runs definition").length, log.some((l) => l === "or kind.not.in.(measure,template,character,script),status.eq.failed")], [1, 1, true]);

  // the route: GET /api/workflows/runs?open=1 / &ids= → readOpenRuns; the plain list untouched
  const seen: Any[] = [];
  const given = { requireUser: async () => ({ id: USER }), admin: () => ({}) as Any, openRuns: async (_a: unknown, uid: string, q: Any) => (seen.push({ uid, ...q }), { runs: [], defs: {}, skip: [] }), listRuns: async () => [] } as Any;
  const rq = (qs: string) => new Request(`http://local/api/workflows/runs${qs}`);
  const g1 = await H.listRunsRoute(rq("?open=1"), given);
  const g2 = await H.listRunsRoute(rq(`?ids=${R1},${K0}`), given);
  const g3 = await H.listRunsRoute(rq(`?ids=${Array.from({ length: 101 }, () => R1).join(",")}`), given);
  const g4 = await H.listRunsRoute(rq("?status=running"), given);
  check("(s) the route: ?open=1 → open; ?ids= → by id; 101 ids → 400; a plain list never reads them", [g1.status, g2.status, g3.status, g4.status, seen], [
    200, 200, 400, 200, [{ uid: USER, open: true, ids: [] }, { uid: USER, open: false, ids: [R1, K0] }],
  ]);
  check("(s) … the answer as read by the page (readOpenAnswer: the shape kept, anything else dropped)", [Q.readOpenAnswer(await g1.json()), Q.readOpenAnswer({ runs: [{ id: 1 }], defs: { x: 2 }, skip: [3, "y"] })], [{ runs: [], defs: {}, skip: [] }, { runs: [], defs: {}, skip: ["y"] }]);

  // the page's state: the answer, Realtime, what shows, the line
  let st = Q.mergeAnswer(Q.EMPTY_QUEUED, A1).state;
  const shown0 = Q.shownQueued(st, []);
  check("(s) shownQueued: open runs about a character, newest first (the ended one not)", shown0.map((c) => c.run.id.slice(0, 4) + ":" + (c.run.itemIndex ?? "-")), ["a1a1:-", "b0b0:0", "b0b0:1"]);
  const line = (id: string) => {
    const c = Q.shownQueued(st, []).find((x) => x.run.id === id);
    return c ? Q.queuedLineOf(c.run, c.def) : null;
  };
  check("(s) the line: the paid step that runs, by its words and its model; a child the batch has not started: Queued", [line(R1), line(K0), line(K1)], ["Who is who · Gemini 3.8 Flash", "Qwen 2.1", "Queued"]);
  const fresh = { ...r1, status: "queued", states: {} };
  check("(s) … a run not started yet / one whose free steps only ran: Queued; a free step running after the call: the call's words stay", [
    Q.queuedLineOf(fresh, vid),
    Q.queuedLineOf({ status: "running", states: { measure: "done", who: "running" } }, vid),
    Q.queuedLineOf({ status: "running", states: { analysis: "done", prompt: "running" } }, vid),
    Q.queuedLineOf({ status: "running", states: { analysis: "skipped", prompt: "done", video: "running" } }, vid),
  ], ["Queued", "Queued", "Who is who · Gemini 3.8 Flash", "Wan 3.0 Prime"]);

  // Realtime
  const NEW = "e0e0e0e0-0000-4000-8000-000000000001";
  check("(s) a run the page does not know (a new one): read it by id; an ended one it never knew: nothing", [Q.applyRunRow(st, { id: NEW, status: "queued" }).unknown, Q.applyRunRow(st, { id: NEW, status: "failed" }).unknown], [NEW, null]);
  st = Q.applyStepRow(st, { run_id: R1, key: "analysis", status: "done", map_index: null });
  st = Q.applyStepRow(st, { run_id: R1, key: "prompt", status: "running", map_index: null });
  check("(s) a step event moves the line (the call done, a free step running: its words stay)", line(R1), "Who is who · Gemini 3.8 Flash");
  st = Q.applyStepRow(st, { run_id: R1, key: "video", status: "running", map_index: null });
  check("(s) … the model step running", line(R1), "Wan 3.0 Prime");
  const late = Q.mergeAnswer(st, { runs: [{ ...r1, states: { analysis: "running" } }], defs: {}, skip: [] }).state;
  check("(s) a late answer never moves a step back (the step's newest state stays)", late.runs[R1].states, { analysis: "done", prompt: "running", video: "running" });
  check("(s) a map child running marks its step running; a linked row noted", [
    Q.applyStepRow(st, { run_id: K1, key: "write", status: "running", map_index: 3 }).runs[K1].states.write,
    Q.applyStepRow(st, { run_id: K1, key: "swap", status: "running", map_index: null, generation_id: "x" }).runs[K1].linked,
  ], ["running", true]);

  // the hand-over: the run's row lands → no card; the row's first output takes the card's key
  const ROW1 = row("f1f10000-0000-4000-8000-000000000001", Date.parse("2026-10-08T19:31:00.000Z"), { ...stamp(R1), ...who("Elena/Valentine") }, { status: "generating", images: [], characterId: CH });
  const elena = { id: CH, name: "Elena/Valentine", avatar_url: FACE, assets: {} } as unknown as CharacterWithAssets;
  const cardsBefore = Q.shownQueued(st, [ROW1].slice(0, 0));
  const before1 = feedItemsOf([], new Map(), [elena], cardsBefore.filter((c) => c.run.id === R1));
  const after1 = feedItemsOf([ROW1], new Map(), [elena], Q.shownQueued(st, [ROW1]).filter((c) => c.run.id === R1));
  check("(s) the queued card: key = the run's, status running, its picture the clip, a video at 9:16, the character's name, no url", [before1.map((x) => [x.key, x.rk, x.status, x.still, x.video, x.ratio, x.names, x.url, x.queued?.line, x.id])], [
    [[`run:${R1}`, `run:${R1}`, "running", OWN_CLIP, true, "9:16", ["Elena/Valentine"], null, "Wan 3.0 Prime", "a1a1"]],
  ]);
  check("(s) the hand-over: the row in the Feed → no card, the real running card with the SAME React key, one tile (no double)", [after1.length, after1[0].key, after1[0].rk, after1[0].queued, after1[0].status, after1[0].id], [1, `${ROW1.id}#0`, `run:${R1}`, undefined, "running", "a1a1"]);
  check("(s) a run whose row is among the rows draws no card (even a row the Feed does not draw)", Q.shownQueued(st, [{ ...ROW1, mode: "model", params: { ...stamp(R1) } }]).map((c) => c.run.id).includes(R1), false);
  // a batch: the children's cards and a landed child's row in ONE run group, item order, the batch's ids
  const K0ROW = row("f0f00000-0000-4000-8000-000000000002", Date.parse("2026-10-08T19:21:00.000Z"), { ...stamp(K0, "swap", 0), swap: { batch: 1, canvasUrl: `${S}/trending/a/1.jpg`, refs: { head: FACE } } }, { mode: "swap", status: "generating", images: [], characterId: CH });
  const bItems = feedItemsOf([K0ROW], new Map(), [elena], Q.shownQueued(st, [K0ROW]), Q.queuedParentsOf(st));
  check("(s) the known parents: every batch child the page knows (shown or not)", [...Q.queuedParentsOf(st)], [[K0, B], [K1, B]]);
  const bRun = bItems.filter((x) => x.run?.id === B);
  check("(s) a batch: the landed child's swap and the queued child together as the batch (item order, the batch's ids), the single run apart", [bItems.map((x) => x.key.slice(0, 13)), bRun.map((x) => x.id), bRun.map((x) => !!x.queued)], [
    [`run:${R1.slice(0, 9)}`, "f0f00000-0000", `run:${K1.slice(0, 9)}`], ["b0b0/p-001", "b0b0/p-002"], [false, true],
  ]);
  check("(s) By run: the batch's section holds both, its facts count the queued card as running (no price)", sectionsOf(bItems, "run", NOW).map((s) => [s.title, s.items.length, s.facts.replace(/^[^·]+· /, "")]), [
    ["Run b0b0", 2, "0 finished · 2 running"],
    [`One-offs · ${dayLabel(Date.parse("2026-10-08T19:30:00.000Z"), NOW)}`, 1, "1"],
  ]);
  // the picture's fallbacks: the character's ★ face, else none (the glyph)
  const noStill = { ...st.runs[R1], still: null };
  const fb = [elena, null].map((c) => feedItemsOf([], new Map(), c ? [c] : [], [{ run: noStill, def: st.defs[R1] }])[0].still);
  check("(s) no input picture → the character's ★ face; no face → none (the tile's glyph)", fb, [FACE, null]);

  // the filter, Select mode, the lightbox, the snapshot
  const qi = before1[0];
  const mix = [qi, ...ITEMS];
  check("(s) the filter: Running includes the queued card, Finished does not", [filterItems(mix, new Set(), new Set(["running"])).some((x) => x.queued), filterItems(mix, new Set(), new Set(["done"])).some((x) => x.queued)], [true, false]);
  check("(s) Select mode: not pickable (no toggle, not counted in Select all)", [FI.selectableItem(qi), [...FI.toggleRow(new Set(), qi)], FI.feedSelOf(new Set(), mix, mix).allN === FI.feedSelOf(new Set(), ITEMS, ITEMS).allN], [false, [], true]);
  check("(s) the lightbox's walk never holds it (the page walks finished outputs); the snapshot never stores one (no row)", [mix.filter((it) => it.status === "done" && it.url).some((x) => x.queued), snapshotRowsOf([FI.queuedJobOf(cardsBefore[0])]).length], [false, 0]);

  // the end: failed → ONE toast (the card showed: no row here); cancelled / done / a row here → none; a batch → one per batch
  const failedRow = Q.applyRunRow(st, { id: R1, status: "failed", error: "x" });
  check("(s) failed: the run leaves the cards, its end reported once", [Q.shownQueued(failedRow.state, []).some((c) => c.run.id === R1), failedRow.ended?.run.status, Q.applyRunRow(failedRow.state, { id: R1, status: "failed" }).ended], [false, "failed", null]);
  const withStep = Q.applyStepRow(st, { run_id: R1, key: "video", status: "failed", map_index: null });
  const e1 = Q.applyRunRow(withStep, { id: R1, status: "failed" }).ended!;
  check("(s) the toast: `Run failed · {step}` · Open → /history/<run>", Q.failedToastOf(e1, false), { title: "Run failed · Wan 3.0 Prime", href: `/history/${R1}`, key: R1 });
  const eK = Q.applyRunRow(Q.applyStepRow(st, { run_id: K0, key: "write", status: "failed", map_index: null }), { id: K0, status: "failed" }).ended!;
  check("(s) … a batch child: its batch's run page, the batch the key (one toast per batch); a free step's failure named too", [Q.failedToastOf(eK, false), Q.failedToastOf(Q.mergeAnswer(Q.EMPTY_QUEUED, A1).ended[0] ?? { run: A1.runs.find((r) => r.id === OLD)!, def: A1.defs[OLD] }, false)?.title], [
    { title: "Run failed · Write the prompt · Gemini 3.8 Flash", href: `/history/${B}`, key: B }, "Run failed · Who is who · Gemini 3.8 Flash",
  ]);
  const cancelled = Q.applyRunRow(st, { id: R1, status: "cancelled" }).ended!;
  const done = Q.applyRunRow(st, { id: R1, status: "done" }).ended!;
  check("(s) cancelled: the card leaves, no toast; done: none; a run whose row is here (the card was handed over): none; no step known: `Run failed`", [
    Q.shownQueued(Q.applyRunRow(st, { id: R1, status: "cancelled" }).state, []).some((c) => c.run.id === R1),
    Q.failedToastOf(cancelled, false), Q.failedToastOf(done, false), Q.failedToastOf(e1, true),
    Q.failedToastOf({ run: { ...e1.run, states: {} }, def: e1.def }, false)?.title,
  ], [false, null, null, null, "Run failed"]);
  const missed = Q.mergeAnswer(st, { runs: [{ ...st.runs[R1], status: "failed", states: { ...st.runs[R1].states, video: "failed" } }], defs: {}, skip: [] });
  check("(s) an end the events missed comes back with the poll (the run asked by id): reported as ended", [missed.ended.map((x) => x.run.status), Q.failedToastOf(missed.ended[0], false)?.title], [["failed"], "Run failed · Wan 3.0 Prime"]);
  const reopened = Q.mergeAnswer(failedRow.state, { runs: [{ ...st.runs[R1], status: "running" }], defs: {}, skip: [] }).state;
  check("(s) an answer read before the end, landing after it, never opens the run again", reopened.runs[R1].status, "failed");
  // NV2: a paused run draws no card (it waits to be continued; History lists it as Paused)
  const paused = Q.applyRunRow(st, { id: R1, status: "paused" }).state;
  check("(s) NV2 paused: no card", Q.shownQueued(paused, []).some((c) => c.run.id === R1), false);

  // the markup
  const grid = (items: Any[], o: Record<string, unknown> = {}) => renderToStaticMarkup(h(FeedGrid, { sections: sectionsOf(items, "all", NOW), shape: "rows", size: 2, ...o }));
  const qHtml = grid(before1);
  check("(s) the tile: running + queued, its line, the sweep bar, the blurred still (a video still, never a <video>), no button, no price", [
    /class="fd-tile running queued"/.test(qHtml), /data-queued="1"/.test(qHtml), text(qHtml).includes("Wan 3.0 Prime"), /data-pct="sweep"/.test(qHtml), count(qHtml, "<video"), /role="button"/.test(qHtml), /\$/.test(text(qHtml)), /title="Wan 3.0 Prime"/.test(qHtml),
  ], [true, true, true, true, 0, false, false, true]);
  const bHtml = grid(feedItemsOf([], new Map(), [], [{ run: noStill, def: st.defs[R1] }]));
  check("(s) no picture: the output's glyph on the ground (bare), the bar on the ground's colours", [/class="fd-tile running queued bare"/.test(bHtml), /class="fd-qglyph"/.test(bHtml), /class="pg-bar sweep"/.test(bHtml)], [true, true, true]);
  const sHtml = grid(before1, { select: true, selectedRows: new Set(), onToggle: () => {} });
  check("(s) Select mode: .45 (off), aria-disabled, no checkbox", [/class="fd-tile running queued off"/.test(sHtml), /aria-disabled="true"/.test(sHtml), /tr-chk/.test(sHtml)], [true, true, false]);
}

// ── (t) LT1 (2026-10-25): the lightbox's LUT toggle — the raw decode ─────────────────────────────────────────────────
{
  const fx = JSON.parse(readFileSync("scripts/fixtures/studio/qwen-swap.row.json", "utf8")) as GenRow;
  const urls = fx.image_urls ?? [];
  const [o0, o1, r0, r1] = urls;
  const fp = fx.params ?? {};
  const outsOnly = { ...fp, swapOutputs: (fp.swapOutputs as { prefix: string }[]).filter((o) => o.prefix === "output") };
  const noOuts = { ...fp, swapOutputs: undefined };
  const ab = ["https://s/a.png", "https://s/b.png", "https://s/c.png", "https://s/d.png"];
  check("(t) the pairing rule: swapOutputs' raw ones · the raw_<i> names · the URLs after the batch · none · another count → []", [
    rawSwapImages(urls, fp), rawSwapImages(urls, noOuts), rawSwapImages(ab, { swap: { batch: 2 } }), rawSwapImages([o0, o1], outsOnly), rawSwapImages([o0, o1, r0], noOuts),
  ], [[r0, r1], [r0, r1], [ab[2], ab[3]], [], []]);
  const sj = rowToJob(fx);
  check("(t) the Job: the graded pictures, their raw decodes beside them", [sj.images, sj.rawImages], [[o0, o1], [r0, r1]]);
  const wan = row("7a110000-0000-4000-8000-000000000001", at(8, 9));
  const runningSwap: Job = { ...sj, id: "7a120000-0000-4000-8000-000000000001", dbId: "7a120000-0000-4000-8000-000000000001", status: "generating", images: [], rawImages: [], startedAt: at(8, 8) };
  const unpaired = rowToJob({ ...fx, id: "7a130000-0000-4000-8000-000000000001", image_urls: [o0, o1, r0], params: noOuts, created_at: new Date(at(8, 7)).toISOString() });
  const its = feedItemsOf([sj, wan, runningSwap, unpaired], new Map(), []);
  const rawBy = (id: string) => its.filter((x) => (x.job.dbId ?? x.job.id) === id).map((x) => x.raw);
  check("(t) the FeedItem's raw: raw k for output k; null for a Wan video, a running swap (×2), a swap whose raws don't pair", [rawBy(fx.id), rawBy(wan.id), rawBy(runningSwap.id), rawBy(unpaired.id), unpaired.rawImages], [
    [r0, r1], [null], [null, null], [null, null], [],
  ]);
  check("(t) rawOf's guards: a non-swap row (an edit model's picture) with raws → null; a count that differs → null; not done → null", [
    rawOf({ ...sj, mode: "model", params: { run: { kind: "image" } } }, 0), rawOf({ ...sj, rawImages: [r0] }, 0), rawOf({ ...sj, status: "generating" }, 0), rawOf(sj, 1),
  ], [null, null, null, r1]);
  const sw = its.filter((x) => x.job.dbId === fx.id);
  const lb0 = lightboxItemOf(sw[0]);
  const lb1 = lightboxItemOf(sw[1]);
  const lbW = lightboxItemOf(its.find((x) => x.job.dbId === wan.id)!);
  check("(t) the LbItem: raw + lut (params.swap.lutStrength) on a swap picture; the graded file stays its url; nothing on the Wan video", [
    [lb0.raw, lb0.lut, lb0.url, lb1.raw], ["raw" in lbW, "lut" in lbW],
  ], [[r0, 0.3, o0, r1], [false, false]]);
  const kv = (rows: readonly { label: string; value: string }[]) => rows.map((r) => `${r.label}: ${r.value}`);
  const off = lbShownOf(lb0, false);
  const on = lbShownOf(lb0, true);
  check("(t) lbShownOf off: the graded file, the LUT row before File (\"0.3\"), the rest as built", [off.url, off.thumb, kv(off.info).slice(-2), off.info.map((r) => r.label), off.file], [
    // AO2 REPIN (2026-12-17): this fixture's row was run through the connector (params.via) — its Details now say so ("Made · MCP")
    o0, o0, ["LUT: 0.3", "File: output_0.png"], ["Run", "Date", "Output", "Length", "Made", "Cost", "LUT", "File"], lb0.file,
  ]);
  check("(t) lbShownOf on: the raw file (stage, Download, the current row's thumb), File names it, \"off (raw) · graded 0.3\", PNG with no size; the id and the sources kept", [
    on.url, on.thumb, kv(on.info).slice(-2), on.file, on.id, on.sources.map((x) => x.label), on.key,
  ], [r0, r0, ["LUT: off (raw) · graded 0.3", "File: raw_0.png"], { type: "PNG", bytes: null }, lb0.id, lb0.sources.map((x) => x.label), lb0.key]);
  check("(t) the strength not known → \"on\" / \"off (raw)\"; no raw → the item itself; one LUT row however often it is shown", [
    lbShownOf({ ...lb0, lut: null }, false).info.find((r) => r.label === "LUT")?.value, lbShownOf({ ...lb0, lut: undefined }, true).info.find((r) => r.label === "LUT")?.value,
    lbShownOf(lbW, true) === lbW, lbShownOf(lbShownOf(lb0, true), true).info.filter((r) => r.label === "LUT").length,
  ], ["on", "off (raw)", true, 1]);
  check("(t) lutText: two decimals at most; \"\" when not known", [0.3, 0.25, 1, 0, 0.333, null, NaN, -1].map((x) => lutText(x)), ["0.3", "0.25", "1", "0", "0.33", "", "", ""]);
  check("(t) the words; the keys with l", [LB_COPY.raw, LB_COPY.tipRaw, withLutKey(LB_COPY.keysCompare), withLutKey(LB_COPY.keysOneCompare), withLutKey(LB_COPY.keys)], [
    "Raw", "Without the LUT (l)", "← → · i · c · l · esc", "i · c · l · esc", "← → · i · l · esc",
  ]);
  const items = [lb0, lb1, lbW];
  const top = (html: string) => html.slice(html.indexOf('<div class="lb-top"'), html.indexOf('<div class="lb-mid"'));
  const stageSrc = (html: string, cls: string) => (html.match(new RegExp(`<img [^>]*class="${cls}"[^>]*>`))?.[0].match(/src="([^"]+)"/) ?? [])[1] ?? null;
  const railRows = (html: string) => [...html.slice(html.indexOf("<aside")).matchAll(/<span class="l">([^<]+)<\/span><span class="v" title="[^"]*">([^<]*)<\/span>/g)].map((m) => `${m[1]}: ${m[2]}`);
  const lbHtml = (props: Partial<Parameters<typeof Lightbox>[0]> & { openKey: string }) => renderToStaticMarkup(h(Lightbox, { items, onOpen: () => {}, ...props }));
  const a = lbHtml({ openKey: lb0.key });
  const ta = top(a);
  check("(t) desktop, off: \"Raw\" before Side by side (its tooltip, aria-pressed false), the keys with l; the stage = output_0; the rail: LUT 0.3, File output_0.png", [
    [...ta.matchAll(/title="([^"]+)"/g)].map((m) => m[1]), /<button type="button" class="lb-btn lb-raw" title="Without the LUT \(l\)" aria-pressed="false" data-raw="true" data-tip="No LUT" data-tip-say="[^"]+"><svg[^>]*>[\s\S]*?<\/svg>No LUT<\/button>/.test(ta), // LT2 REPIN (2026-12-18): a picture graded with a known LUT (0.3) says "No LUT"
    count(ta, ">← → · i · c · l · esc<"), stageSrc(a, "lb-img lb-light lb-tile"), stageSrc(a, "lb-img lb-light lb-fade"), count(a, "data-original"), railRows(a).slice(-2),
  // LE1 REPIN (2026-12-05): Edit after Side by side (the picture on show — the raw while Raw is on)
  // OP12 REPIN (2026-12-08): the stage's first paint is the tile's preview (lb-light); the original output_0 comes after the
  // rest, in the browser (StagePicture), so the server's markup names none yet. Raw on keeps the raw file (no light).
  // LS1 REPIN (2026-12-14): the tile's preview (lb-tile) under the file's screen-sized picture (lb-mid, displayUrl; BB1 REPIN 2026-12-17: lb-fade); the
  // original still after both, in the browser
  ], [["Without the LUT (l)", "Side by side (c)", "Edit this picture — the original stays as it is", "Details · i", "Download", "Close · esc"], true, 1, tilePreviewOf(o0), displayUrl(o0), 0, ["LUT: 0.3", "File: output_0.png"]]);
  const b = lbHtml({ openKey: lb0.key, rawOpen: true });
  check("(t) desktop, on: .on + aria-pressed, the stage = raw_0, the rail: \"off (raw) · graded 0.3\", File raw_0.png, Download original's PNG", [
    count(top(b), 'class="lb-btn lb-raw on"'), count(top(b), 'aria-pressed="true" data-raw'), stageSrc(b, "lb-img lb-light"), railRows(b).slice(-2), /class="dl ol"[^>]*>[\s\S]*?Download original<span class="m">PNG<\/span>/.test(b) /* LD1 REPIN: outlined, under Open in Studio */,
  // LS1 REPIN (2026-12-14): the raw file's own screen-sized picture first (no tile: that preview is the graded one's), raw_0 after it
  ], [1, 1, displayUrl(r0), ["LUT: off (raw) · graded 0.3", "File: raw_0.png"], true]);
  const c = lbHtml({ openKey: lb1.key, rawOpen: true });
  // LS1 REPIN: raw_1's screen-sized picture first
  check("(t) the next swap picture with Raw kept: raw_1", [stageSrc(c, "lb-img lb-light"), railRows(c).slice(-1)], [displayUrl(r1), ["File: raw_1.png"]]);
  const w = lbHtml({ openKey: lbW.key, rawOpen: true });
  const tr = lbHtml({ openKey: lb0.key, rawOpen: true, variant: "trending" });
  check("(t) never on a Wan video (its own file, no l), on Trending (the graded file)", [
    count(w, "data-raw"), count(top(w), " · l · "), (w.match(/<video [^>]*src="([^"]+)"/) ?? [])[1], count(tr, "data-raw"), stageSrc(tr, "lb-img lb-light lb-tile"), stageSrc(tr, "lb-img lb-light lb-fade"),
  ], [0, 0, lbW.url, 0, tilePreviewOf(o0), displayUrl(o0)]); // OP12 REPIN: the graded file's tile preview first (Trending's variant has no Raw); LS1 REPIN: under its screen picture
  const pOff = renderToStaticMarkup(h(PhoneLightbox, { items, index: 0, onOpen: () => {}, onCompare: () => {}, onRaw: () => {} }));
  const pOn = renderToStaticMarkup(h(PhoneLightbox, { items, index: 0, onOpen: () => {}, onCompare: () => {}, onRaw: () => {}, raw: true }));
  const pNo = renderToStaticMarkup(h(PhoneLightbox, { items, index: 2, onOpen: () => {}, raw: true }));
  const pTop = (html: string) => html.slice(html.indexOf('<div class="plb-top"'), html.indexOf('<div class="plb-media"'));
  check("(t) phone: the top bar's Raw (a 44 px target, the word, aria-pressed; .on while on), the media's file; none without onRaw", [
    /<button type="button" class="plb-44 plb-raw" title="Without the LUT \(l\)" aria-pressed="false" data-raw="true"><span class="v"><svg[^>]*>[\s\S]*?<\/svg>No LUT<\/span><\/button>/.test(pTop(pOff)), stageSrc(pOff, "plb-img lb-light lb-tile"), // OP12 REPIN: the phone's first paint = the tile's preview too; LT2 REPIN: "No LUT"
    // LS1 REPIN (2026-12-14): the tile under the screen picture; Raw on → the raw's own screen picture
    stageSrc(pOff, "plb-img lb-light lb-fade"), count(pTop(pOn), 'class="plb-44 plb-raw on"'), stageSrc(pOn, "plb-img lb-light"), count(pNo, "data-raw"),
  ], [true, tilePreviewOf(o0), displayUrl(o0), 1, displayUrl(r0), 0]);
  const src0 = compareSourceOf(lb0)!;
  const pair = renderToStaticMarkup(h(ComparePair, { item: on, source: src0, maxH: compareHeightOf(on.ar) }));
  check("(t) Side by side with Raw on: the photo (the original) beside the RAW file", [src0.label, [...pair.matchAll(/<img src="([^"]+)"/g)].map((m) => m[1])], ["Photo", [src0.url, r0]]);
}

// ── (u) SP1: drag to keep selecting; the empty set leaves the mode ──────────────────────────────────────────────────
{
  const HM = await import("@/lib/ui/useHold");
  const FI = await import("@/components/feed/feedItems");
  // a fake clock (as (r))
  let now = 0;
  let seq = 0;
  const q: { at: number; fn: () => void; id: number }[] = [];
  const timers = {
    set: (fn: () => void, ms: number) => {
      q.push({ at: now + ms, fn, id: ++seq });
      return seq;
    },
    clear: (hd: unknown) => {
      const i = q.findIndex((t) => t.id === hd);
      if (i >= 0) q.splice(i, 1);
    },
  };
  const advance = (ms: number) => {
    const end = now + ms;
    for (;;) {
      q.sort((a, b) => a.at - b.at);
      const t = q[0];
      if (!t || t.at > end) break;
      q.shift();
      now = t.at;
      t.fn();
    }
    now = end;
  };
  /** a fake pointer: the mouse by default */
  const P = (x = 100, y = 100, o: Partial<{ pointerId: number; isPrimary: boolean; button: number; pointerType: string | undefined }> = {}) => ({ pointerId: 1, isPrimary: true, button: 0, clientX: x, clientY: y, pointerType: "mouse", ...o });
  const click = (m: ReturnType<typeof HM.holdMachine>) => {
    const e = { prevented: false, stopped: false, preventDefault: () => void (e.prevented = true), stopPropagation: () => void (e.stopped = true) };
    m.click(e);
    return [e.prevented, e.stopped];
  };
  let held = 0;
  let painted: unknown[] = [];
  const mk = (onPaint: ((p: unknown) => boolean | void) | null = (p) => void painted.push(p)) => HM.holdMachine(timers, { onHold: () => void held++, onPaint });

  // ── the press → a paint
  let m = mk();
  m.down(P());
  advance(100);
  m.move(P(108, 100));
  const at8 = [m.state().phase, painted.length];
  m.move(P(109, 100));
  check("(u) a mouse press: 8 px still armed (no paint); 9 px → painting, onPaint once with the pointer that crossed", [at8, m.state().phase, painted.length, (painted[0] as { clientX: number }).clientX], [["armed", 0], "painting", 1, 109]);
  m.move(P(160, 140));
  advance(2000);
  check("(u) … painting: further moves start nothing more, the hold never fires (the timer stopped at the slack)", [painted.length, held, m.state().phase], [1, 0, "painting"]);
  m.end(P(160, 140));
  check("(u) … the release: idle; the click after it swallowed (prevented + stopped — the lightbox stays shut, no toggle back), the next passes", [m.state().phase, click(m), click(m)], ["idle", [true, true], [false, false]]);
  m.down(P());
  m.move(P(130, 100));
  m.end(P(130, 100));
  advance(HM.HOLD_CLICK_MS - 1);
  const inWindow = m.state().swallow;
  advance(1);
  check("(u) … a painted release whose click never comes: swallowing for 600 ms, then not", [inWindow, m.state().swallow, click(m)], [true, false, [false, false]]);

  painted = [];
  const kinds = (["touch", "pen", undefined] as const).map((pointerType) => {
    const t = mk();
    t.down(P(100, 100, { pointerType }));
    t.move(P(140, 100, { pointerType }));
    const ph = t.state().phase;
    t.end(P(140, 100, { pointerType }));
    return [ph, click(t)];
  });
  check("(u) touch, pen, no pointer type: a 40 px move is a plain drag ('moved', no paint — a touch drag scrolls), its click swallowed as before", [kinds, painted.length], [[["moved", [true, true]], ["moved", [true, true]], ["moved", [true, true]]], 0]);
  const no = mk(() => false);
  no.down(P());
  no.move(P(140, 100));
  const noPh = no.state().phase;
  no.end(P(140, 100));
  const plain = mk(null);
  plain.down(P());
  plain.move(P(140, 100));
  check("(u) onPaint answering false (the page would not take it) or no onPaint (HS1's grids): a plain drag, its click swallowed", [noPh, click(no), plain.state().phase], ["moved", [true, true], "moved"]);

  // pointerleave: a fast drag out of the tile paints; within the slack it ends; while painting it does not
  painted = [];
  m = mk();
  m.down(P());
  m.leave(P(150, 100));
  const fast = [m.state().phase, painted.length];
  m.leave(P(400, 100));
  const stays = m.state().phase;
  m.end(P(400, 100));
  m.down(P());
  m.leave(P(106, 100));
  const slack = [m.state().phase, click(m)];
  check("(u) a leave: past the slack (a fast drag out of the tile) → painting; again while painting → still painting (the pointer is held); within the slack → the press ends (its click passes)", [fast, stays, slack], [["painting", 1], "painting", ["idle", [false, false]]]);

  // ── paintAction: the opposite of the tile's state
  const PA = (select: boolean, may: boolean, enter: boolean, picked: boolean) => HM.paintAction({ select, may, enter, picked });
  check("(u) paintAction: in the mode picked → unpick, unpicked → pick (a page without the mode — Trash — the same); outside it → pick (the way in); no mode / not pickable → no paint", [
    PA(true, true, true, true), PA(true, true, true, false), PA(true, true, false, true), PA(false, true, true, false), PA(false, true, false, false), PA(true, false, true, false), PA(false, false, true, false),
  ], [false, true, false, true, null, null, null]);
  check("(u) selectModeOn: null / an empty set → off; a set with one → on", [HM.selectModeOn(null), HM.selectModeOn(new Set()), HM.selectModeOn(new Map()), HM.selectModeOn(new Set(["r"])), HM.selectModeOn(undefined)], [false, false, false, true, false]);

  // ── paintMachine
  const applied: string[] = [];
  const pm = HM.paintMachine({ apply: (k, v) => void applied.push(`${k}:${v}`), may: (k) => k !== "X" });
  pm.start("A", true, 1);
  pm.over("A", 1);
  pm.over("B", 1);
  pm.over(null, 1);
  pm.over("B", 1);
  pm.over("X", 1);
  pm.over("C", 2);
  pm.over("C", 1);
  const mid = pm.state();
  pm.end(2);
  const afterOther = pm.active();
  pm.end(1);
  pm.over("D", 1);
  check("(u) paintMachine: the first tile not set again (the tile set it), B and C once each with the paint's value, between tiles nothing, X (may not) skipped, another pointer ignored (its over and its release), nothing after the release", [applied, mid, afterOther, pm.active(), pm.state()], [
    ["B:true", "C:true"], { value: true, seen: ["A", "B", "C"] }, true, false, { value: null, seen: [] },
  ]);
  applied.length = 0;
  pm.start("C", false, 3);
  pm.over("B", 3);
  pm.over("A", 3);
  pm.end();
  check("(u) … a new paint starts clean (B and A again, with its own value — unpick); end() with no id ends it", [applied, pm.active()], [["B:false", "A:false"], false]);
  const inert = HM.paintMachine();
  inert.start("A", true, 1);
  inert.over("B", 1);
  check("(u) … no apply (a grid without onPaint): nothing set", inert.state().seen, ["A"]);

  // ── setRow
  const ALL = feedItemsOf(FI.feedJobsOf(JOBS), RUNS, []);
  const by = (id: string) => ALL.find((x) => x.id === id)!;
  const [t1, t2, t3, run, sw1, sw2, t6] = ["c1e4/c-001", "c1e4/c-002", "a7f0", "c1e4/c-003", "41d2/p-001", "41d2/p-002", "5f13"].map(by);
  const s0: ReadonlySet<string> = new Set([FI.rowIdOf(t1)]);
  check("(u) setRow: in / out (its row), unchanged → the same set (a picked row in again, an unpicked out, a running output)", [
    [...FI.setRow(s0, t2, true)], [...FI.setRow(s0, t1, false)], FI.setRow(s0, t1, true) === s0, FI.setRow(s0, t2, false) === s0, FI.setRow(s0, run, true) === s0, [...FI.setRow(s0, sw1, true)].length,
  ], [[FI.rowIdOf(t1), FI.rowIdOf(t2)], [], true, true, true, 2]);

  // ── the Feed end to end: FeedTile's wiring (holdAction / paintAction / useHold) + FeedNext's handlers + the grid's paint
  let sel = null as ReadonlySet<string> | null;
  const page = {
    onHold: (k: string) => {
      const it = ALL.find((x) => x.key === k)!;
      if (!FI.selectableItem(it)) return false;
      sel = FI.toggleRow(new Set(), it);
    },
    onToggle: (k: string) => {
      const it = ALL.find((x) => x.key === k)!;
      sel = sel ? FI.toggleRow(sel, it) : sel;
    },
    onPaint: (k: string, v: boolean) => {
      const it = ALL.find((x) => x.key === k)!;
      sel = sel ? FI.setRow(sel, it, v) : sel;
    },
  };
  const grid = HM.paintMachine({ apply: page.onPaint, may: (k) => FI.selectableItem(ALL.find((x) => x.key === k)!) });
  type FeedItem = (typeof ALL)[number];
  const tile = (it: FeedItem) => {
    const select = HM.selectModeOn(sel);
    const may = FI.selectableItem(it);
    const on = select && may && !!sel?.has(FI.rowIdOf(it));
    const a = HM.holdAction({ select, may, enter: true });
    const act: (() => boolean | void) | null = a === "toggle" ? () => page.onToggle(it.key) : a === "enter" ? () => page.onHold(it.key) : null;
    const v = HM.paintAction({ select, may, enter: true, picked: on });
    return HM.holdMachine(timers, {
      onHold: act,
      onPaint:
        act && v !== null
          ? (p) => {
              if (act() === false) return false;
              grid.start(it.key, v, p.pointerId);
            }
          : null,
    });
  };
  const n = () => FI.feedSelOf(sel ?? new Set(), ALL, ALL).n;
  const drag = (from: FeedItem, over: (FeedItem | null)[]) => {
    const tm = tile(from);
    tm.down(P());
    tm.move(P(109, 100));
    for (const it of over) grid.over(it ? it.key : null, 1);
    tm.end(P(400, 100));
    grid.end(1);
    return click(tm);
  };
  const c1 = drag(t2, [t3, sw1, run, sw2, t3, null]);
  check("(u) out of the mode: press on tile 2, drag over 3 · a swap ×2 · a running output · 3 again → the mode on, `4 selected` (2, 3 and the swap's row — the running output skipped, 3 set once), the click after swallowed", [HM.selectModeOn(sel), n(), c1, sel ? [...sel] : null], [
    true, 4, [true, true], [FI.rowIdOf(t2), FI.rowIdOf(t3), FI.rowIdOf(sw1)],
  ]);
  const c2 = drag(t3, [sw1, sw2, t6]);
  check("(u) a press on a picked tile (3) unpicks it and what it drags over that is picked (the swap) — never toggling one back on; t6 (unpicked) stays out; `1 selected`, still in the mode", [n(), HM.selectModeOn(sel), sel ? [...sel] : null, c2], [1, true, [FI.rowIdOf(t2)], [true, true]]);
  tile(t2).down(P());
  page.onToggle(t2.key);
  check("(u) the empty set leaves the mode: a click on the last picked box → off (`{n} outputs` + Filter, the boxes hover-only)", [HM.selectModeOn(sel), n()], [false, 0]);
  sel = new Set([FI.rowIdOf(t1)]);
  drag(t1, [t2, t3]);
  check("(u) a paint that unpicks the LAST tile ends the mode on the spot; the rest of that paint changes nothing (an unpick of the unpicked)", [HM.selectModeOn(sel), sel ? [...sel] : null], [false, []]);
  drag(t6, [t1]);
  check("(u) out of the mode again: a paint from 5f13 over tile 1 → the mode on with both (the way in, then the paint)", [HM.selectModeOn(sel), n()], [true, 2]);
  const runM = tile(run);
  runM.down(P());
  runM.move(P(140, 100));
  check("(u) a press on a running output: no paint (inert — no hold, no paint)", [runM.state().phase, n()], ["idle", 2]);

  // Trash: always selecting — a paint unpicks to nothing and stays (no mode to leave)
  let tsel: ReadonlySet<string> = new Set([FI.rowIdOf(t1)]);
  const tgrid = HM.paintMachine({ apply: (k, v) => void (tsel = FI.setRow(tsel, ALL.find((x) => x.key === k)!, v, FI.restorableItem)), may: (k) => FI.restorableItem(ALL.find((x) => x.key === k)!) });
  tsel = FI.toggleRow(tsel, t1, FI.restorableItem);
  tgrid.start(t1.key, false, 1);
  tgrid.over(run.key, 1);
  const tUn = [...tsel];
  tgrid.end(1);
  tsel = FI.toggleRow(tsel, t2, FI.restorableItem);
  tgrid.start(t2.key, true, 1);
  tgrid.over(run.key, 1);
  check("(u) Saved › Trash (restorableItem): a paint unpicking the last keeps an empty set (the hint, no mode to leave); a paint picks any row there (a running output too)", [tUn, FI.feedSelOf(new Set(tUn), ALL, ALL, FI.restorableItem).n, [...tsel]], [[], 0, [FI.rowIdOf(t2), FI.rowIdOf(run)]]);

  // the handlers never render
  const g = (o: Record<string, unknown>) => renderToStaticMarkup(h(FeedGrid, { sections: sectionsOf(ALL, "all", NOW), shape: "rows", size: 2, onHold: () => {}, ...o }));
  check("(u) the grid's markup with onPaint = without (out of the mode; in it)", [g({ onPaint: () => {} }) === g({}), g({ select: true, selectedRows: new Set([FI.rowIdOf(t2)]), onToggle: () => {}, onPaint: () => {} }) === g({ select: true, selectedRows: new Set([FI.rowIdOf(t2)]), onToggle: () => {} })], [true, true]);

  // the wiring (source)
  const src = (f: string) => readFileSync(f, "utf8");
  const next = src("src/components/feed/FeedNext.tsx");
  const fg = src("src/components/feed/FeedGrid.tsx");
  const tv = src("src/components/saved/TrashView.tsx");
  const hk = src("src/lib/ui/useHold.ts");
  check("(u) FeedNext: the mode = selectModeOn(sel); Clear = Done (the phone's too); a paint sets rows (setRow); Move empties → null; the grid gets onPaint", [
    /const selOn = selectModeOn\(sel\);/.test(next), /const clearSel = endSelect;/.test(next), /setSel\(\(s\) => \(s \? setRow\(s, it, value\) : s\)\)/.test(next), /store\.dropRows\(rows\);\s*\/\/[^\n]*\n\s*setSel\(null\);/.test(next), /onHold=\{onHold\} onPaint=\{onPaint\} savedIn=\{savedIn\} onQuickSave=\{onQuickSave\} onUnsave=\{onUnsave\} ctMarks=\{ct\.connected \? ct\.marks : undefined\} keptTags=\{keptTags\} \/>/.test(next), /phone \? new Set\(\) : null/.test(next), // UN1 REPIN (2026-12-17): the grid also gets the one-click Unsave
  ], [true, true, true, true, true, false]);
  check("(u) FeedGrid: one usePaint per grid (the tile under the pointer by its data-key), handed to every tile; the tile paints through its hold's own action", [
    /const paint = usePaint\(onPaint, /.test(fg), /el\.closest\("\.fd-tile\[data-key\]"\)/.test(fg), /paint=\{paint\}/.test(fg), /if \(held\(\) === false\) return false;\s*paint\.start\(it\.key, value, p\);/.test(fg),
  ], [true, true, true, true]);
  check("(u) TrashView: a paint sets rows with restorableItem; no selectModeOn (always selecting)", [/setSel\(\(s\) => setRow\(s, it, value, restorableItem\)\)/.test(tv), /onPaint=\{onPaint\} \/>/.test(tv), /selectModeOn/.test(tv)], [true, true, false]);
  check("(u) the hook: the pressed tile holds the pointer (setPointerCapture), the paint reads document.elementFromPoint and lives on window listeners (move / up / cancel / blur) only while it runs; a move with the button up ends it", [
    /e\.currentTarget\.setPointerCapture\(e\.pointerId\)/.test(hk), /document\.elementFromPoint\(x, y\)/.test(hk), ["pointermove", "pointerup", "pointercancel"].every((t) => hk.includes(`window.addEventListener("${t}"`) && hk.includes(`window.removeEventListener("${t}"`)), /window\.addEventListener\("blur", stop\)/.test(hk), /\(e\.buttons & 1\) === 0\) return stop\(\)/.test(hk),
  ], [true, true, true, true, true]);
}

// ── (v) VT3: the Feed's Filter in the corner control (the desktop too) ──────────────────────────────────────────────
{
  const next = readFileSync("src/components/feed/FeedNext.tsx", "utf8");
  const css = readFileSync("src/components/feed/feed.css", "utf8");
  const ctl = next.slice(next.indexOf("useViewTools("), next.indexOf("</ViewToolsView>,"));
  check("(v) VT3 the control: Filter (its badge, its open state) FIRST on both sizes · | · shape · − · + · | · sound — no `phone &&` around it", [
    /<ViewToolsView phone=\{phone\}>\s*<FilterTool count=\{fCount\} open=\{filterOpen\} onFilter=\{toggleFilter\} \/>\s*<VtDivider \/>\s*<ShapeZoomTools phone=\{phone\}[^\n]*atMax=\{size >= 4\} \/>\s*<VtDivider \/>\s*<SoundTool phone=\{phone\} \/>\s*$/.test(ctl), /phone &&/.test(ctl),
  ], [true, false]);
  check("(v) VT3 the popover's place: the control's rect (the clicked button's .vt) when it opens", /const r = e\.currentTarget\.closest\("\.vt"\)\?\.getBoundingClientRect\(\);\s*setFilterAt\(r \? \{ right: r\.right, top: r\.top \} : null\);/.test(next), true);
  const row = next.slice(next.indexOf('<div className="fd-row" data-feed-row>'), next.indexOf("{phone && (\n        <div className=\"fd-pbar\""));
  check("(v) VT3 the row: `{n} outputs` (or the set bar) · spacer · Done in the mode — no Filter", [row.includes("data-feed-count"), row.includes("<SetBarFrame"), row.includes("data-select-done"), /Filter|filterBtn|fd-fbtn/.test(row)], [true, true, true, false]);
  check("(v) VT3 feed.css: no .fd-fbtn rule; the popover's fallback right 16 / bottom 60 (TY1: 320 wide, the four Show options on one line), its height 100vh − 116", [
    css.includes(".fd-fbtn"), /\.fd-filter\{position:absolute;right:16px;bottom:60px;width:320px;/.test(css), css.includes("max-height:calc(100vh - 116px)"), /\.fd-filter\{[^}]*top:/.test(css),
  ], [false, true, true, false]);
}

// ── (w) MP1: the Feed's older pages ─────────────────────────────────────────────────────────────────────────────────
{
  const O = await import("@/components/feed/olderRows");
  const { feedKindShape, FEED_BACKFILL } = await import("@/components/feed/useJobsFeed");
  const ANNA = "bb767d08-7ecf-48e6-995b-06ff2ac7f056";
  const ELENA = "b990f6fe-fa50-4ce7-a401-861e0102e6e4";
  check("(w) olderKey: `${kind ?? \"all\"}|${characterId ?? \"\"}` (UF1: `|by:<person>` after it for one maker's pages)", [O.olderKey(), O.olderKey("video"), O.olderKey(undefined, ANNA), O.olderKey("swap", ANNA), O.olderKey(null, null), O.olderKey(undefined, undefined, "p1"), O.olderKey(undefined, ANNA, "p1"), O.olderKey(null, null, null)], [
    "all|", "video|", `all|${ANNA}`, `swap|${ANNA}`, "all|", "all||by:p1", `all|${ANNA}|by:p1`, "all|",
  ]);
  const T = (d: string) => `2026-10-${d}T10:00:00.123456+00:00`;
  const C = (at: string, id: string | null = null) => ({ at, id });
  const m0: ReadonlyMap<string, { at: string; id: string | null }> = new Map();
  const r = (id: string, d: string) => ({ id, created_at: T(d) });
  const m1 = O.noteOldest(m0, "all|", [r("a", "20"), r("b", "18"), r("c", "25")]);
  const m2 = O.noteOldest(m1, "all|", [r("d", "26"), r("e", "19")]);
  const m3 = O.noteOldest(m1, "all|", [r("f", "10")]);
  check("(w) noteOldest: a read's oldest RAW created_at (microseconds kept; no id after a read ordered by created_at alone); a read of newer rows never moves it back up (the same map); an older one lowers it; no rows → the same map", [
    m1.get("all|"), m2 === m1, m3.get("all|"), O.noteOldest(m1, "all|", []) === m1, m0.size,
  ], [C(T("18")), true, C(T("10")), true, 0]);
  const tw = O.noteOldest(m0, "all|x", [r("s9", "18"), r("s2", "18"), r("s5", "18")], true);
  check("(w) an exact read (ordered by created_at, then id): the cursor keeps the lowest twin's id; at the same time an exact cursor is lower than one without an id, a lower id lower still", [
    tw.get("all|x"), O.noteOldest(m1, "all|", [r("s7", "18")], true).get("all|"), O.noteOldest(tw, "all|x", [r("s3", "18")], true) === tw, O.noteOldest(tw, "all|x", [r("s1", "18")], true).get("all|x"), O.noteOldest(tw, "all|x", [r("s1", "18")]) === tw,
  ], [C(T("18"), "s2"), C(T("18"), "s7"), true, C(T("18"), "s1"), true]);
  check("(w) olderThan: created_at first, then id; no id = above every id at that time", [
    O.olderThan(C(T("10")), C(T("11"))), O.olderThan(C(T("11"), "a"), C(T("10"))), O.olderThan(C(T("10"), "a"), C(T("10"), "b")), O.olderThan(C(T("10"), "b"), C(T("10"), "a")), O.olderThan(C(T("10"), "a"), C(T("10"))), O.olderThan(C(T("10")), C(T("10"), "a")), O.olderThan(C(T("10")), C(T("10"))),
  ], [true, false, true, false, true, false, false]);
  check("(w) olderThanFilter: below the cursor — created_at below, or the same with a lower id; no id → from its time down; the time quoted", [O.olderThanFilter(C(T("18"), "s2")), O.olderThanFilter(C(T("18")))], [
    `created_at.lt."${T("18")}",and(created_at.eq."${T("18")}",id.lt.s2)`, `created_at.lte."${T("18")}"`,
  ]);
  const cur = new Map([["all|", C(T("20"))], ["video|", C(T("05"))], [`all|${ANNA}`, C(T("01"), "z")]]);
  check("(w) olderCursor: its own key → its kind's → everything's; none → null", [
    O.olderCursor(cur, undefined, ANNA), O.olderCursor(cur, "video", ELENA), O.olderCursor(cur, "swap", ELENA), O.olderCursor(cur, undefined, ELENA), O.olderCursor(cur, "video"), O.olderCursor(cur), O.olderCursor(new Map()), O.olderCursor(new Map([["video|", C(T("05"))]]), undefined, ANNA),
  ], [C(T("01"), "z"), C(T("05")), C(T("20")), C(T("20")), C(T("05")), C(T("20")), null, null]);
  const curBy = new Map([...cur, [`all|${ANNA}|by:p1`, C(T("02"), "y")], ["all||by:p2", C(T("03"), "x")]]);
  check("(w) UF1 olderCursor with a maker: its own key → the same key without the maker → its kind's → everything's", [
    O.olderCursor(curBy, undefined, ANNA, "p1"), O.olderCursor(curBy, undefined, undefined, "p2"), O.olderCursor(curBy, undefined, ANNA, "p2"), O.olderCursor(curBy, undefined, ELENA, "p1"), O.olderCursor(curBy, undefined, undefined, "p3"), O.olderCursor(curBy, "video", undefined, "p3"),
  ], [C(T("02"), "y"), C(T("03"), "x"), C(T("01"), "z"), C(T("20")), C(T("20")), C(T("05"))]);
  check("(w) the kind from the filter's picks: exactly one of video · swap · upscale · carousel; several / none / another → none", [
    O.olderKindOf(["video"]), O.olderKindOf(["carousel", "carousel"]), O.olderKindOf(["video", "swap"]), O.olderKindOf([]), O.olderKindOf(["images"]),
  ], ["video", "carousel", undefined, undefined, undefined]);
  const chars = [{ id: ANNA, name: "Anna Lush" }, { id: ELENA, name: "elena/valentine" }, { id: "c3", name: "Twin" }, { id: "c4", name: "twin" }];
  check("(w) olderTargetOf: one picked character (her lower-case name, or her id — the link) → her id; several / none / a name of two / one not saved → none; the Feed's Filter has no kind → no kind", [
    O.olderTargetOf(new Set(["anna lush"]), chars), O.olderTargetOf(new Set([ANNA]), chars), O.olderTargetOf(new Set([ANNA.toUpperCase()]), []), O.olderTargetOf(new Set(["anna lush", "elena/valentine"]), chars),
    O.olderTargetOf(new Set(), chars), O.olderTargetOf(new Set(["twin"]), chars), O.olderTargetOf(new Set(["isa"]), chars), O.olderTargetOf(new Set(["anna lush"]), chars, ["swap"]), O.olderTargetOf(new Set(), chars, ["upscale", "video"]),
  ], [{ characterId: ANNA }, { characterId: ANNA }, { characterId: ANNA }, {}, {}, {}, {}, { kind: "swap", characterId: ANNA }, {}]);
  check("(w) UF1 olderTargetOf: the person picked under Made by → by (with her too); Everyone → no maker", [
    O.olderTargetOf(new Set(), chars, [], "p1"), O.olderTargetOf(new Set(["anna lush"]), chars, [], "p1"), O.olderTargetOf(new Set(), chars, [], null), O.olderTargetOf(new Set(), chars),
  ], [{ by: "p1" }, { characterId: ANNA, by: "p1" }, {}, {}]);
  const pickedA = new Set(["aria"]);
  check("(w) pickedNamesOf: /feed?character=<id> → that saved character's lower-case name (filterItems matches names); names stay; nothing to change → the same set", [
    [...O.pickedNamesOf(new Set([ANNA]), chars)], [...O.pickedNamesOf(new Set([ANNA, "aria"]), chars)], O.pickedNamesOf(pickedA, chars) === pickedA, [...O.pickedNamesOf(new Set([ANNA]), [])],
  ], [["anna lush"], ["anna lush", "aria"], true, [ANNA]]);
  const rec = () => {
    const calls: string[] = [];
    const q: Record<string, unknown> = {};
    for (const k of ["or", "eq", "in"]) q[k] = (...a: unknown[]) => (calls.push(`${k}(${a.map((v) => JSON.stringify(v)).join(", ")})`), q);
    return { q, calls };
  };
  const shapeOf = (kind: string | undefined, old = false) => {
    const r = rec();
    feedKindShape(r.q, kind, old);
    return r.calls;
  };
  check("(w) feedKindShape (the kind backfill's shape — hydrateFilter and loadOlder): video / swap FEED_BACKFILL, their shapes from before; upscale / carousel the mode; images not a video; no kind → nothing", [
    shapeOf("video"), shapeOf("swap"), shapeOf("video", true), shapeOf("swap", true), shapeOf("upscale"), shapeOf("carousel"), shapeOf("images"), shapeOf(undefined), shapeOf("upscale", true),
  ], [
    [`or(${JSON.stringify(FEED_BACKFILL.video)})`], [`or(${JSON.stringify(FEED_BACKFILL.swap)})`], ['in("mode", ["video","upscale"])'], ['in("mode", ["swap","krea2"])'] /* K2 REPIN (2026-12-06): Krea 2 rows are swaps too */, ['eq("mode", "upscale")'], ['eq("mode", "carousel")'], ['or("mode.is.null,mode.neq.video")'], [], ['eq("mode", "upscale")'],
  ]);
  const hook = readFileSync("src/components/feed/useJobsFeed.ts", "utf8");
  const next = readFileSync("src/components/feed/FeedNext.tsx", "utf8");
  const css = readFileSync("src/components/feed/feed.css", "utf8");
  check("(w) loadOlder's query: the Feed's filters + the kind's shape + her match + below the cursor (created_at, then id), newest first by both, 100 a page; the fallback shape when refused; a short page = done", [
    // OP8 (D1) repin: the list columns come from feedRead (lite params, whole when the database has no params_lite)
    /feedKindShape\(feedFilter\(supabase\.from\("generations"\)\.select\(cols\)\.is\("archived_at", null\)\.is\("dismissed_at", null\), trash\), kind, old\)/.test(hook),
    // OP8 (PF-8) repin: the cursor's created_at bound also as a plain filter
    /\(characterId \? q\.or\(characterRowsFilter\(characterId\)\) : q\)\s*\.or\(olderThanFilter\(cursor\)\)\s*(?:\/\/[^\n]*\n\s*)*\.lte\("created_at", cursor\.at\)\s*\.order\("created_at", \{ ascending: false \}\)\s*\.order\("id", \{ ascending: false \}\)\s*\.limit\(HYDRATE_LIMIT\)/.test(hook),
    /if \(res\.error && \(kind === "video" \|\| kind === "swap"\)\) res = await feedRead\(\(trash, cols\) => page\(trash, true, cols\), trashReady\);/.test(hook),
    /setOlderOf\(key, rows\.length < HYDRATE_LIMIT \? "done" : "more"\);/.test(hook),
  ], [true, true, true, true]);
  check("(w) every read notes its cursor: the hydrate and reread → all|, an older page → its key; FG1: no kind backfill, the floor = the target's cursor", [
    (hook.match(/noteRows\(olderKey\(\), rows as GenRow\[\]\);/g) ?? []).length, /noteRows\(key, rows, true\);/.test(hook), /hydrateFilter/.test(hook),
    // UF1 repin (2026-12-14): the floor takes the whole target (the maker too)
    /const floorOf = useCallback\(\(\{ kind, characterId, by \}: OlderTarget = \{\}\): OlderCursor \| null => olderCursor\(cursors, kind, characterId, by\), \[cursors\]\);/.test(hook),
  ], [2, true, false, true]);
  check("(w) UF1 loadOlder: one maker's pages read `started_by = by` (the person's rows), under their own key and cursor", [
    /const q = by \? shaped\.eq\("started_by", by\) : shaped;/.test(hook), /const key = olderKey\(kind, characterId, by\);/.test(hook), /const cursor = olderCursor\(cursors, kind, characterId, by\);/.test(hook),
    /const target = useMemo\(\(\) => olderTargetOf\(picked, store\.characters, \[\], maker\), \[picked, store\.characters, maker\]\);/.test(next), /store\.floorOf\(target\)/.test(next), /store\.olderOf\(target\)/.test(next),
  ], [true, true, true, true, true, true]);
  const scroll = next.slice(next.indexOf('<div className="fd-scroll"'), next.indexOf("{selOn && phone && ("));
  check("(w) FeedNext: the sentinel inside .fd-scroll after the grid, rooted at .fd-scroll, asking only on \"more\" (Running alone: never); \"Reading…\" while loading (History's word); filterItems on the resolved names", [
    /<FeedGrid [^\n]*\/>\s*\)\}\s*\{all\.length > 0 && !byOriginal && \(\s*<div className="fd-more" data-testid="feed-more" ref=\{sentinel\}>/.test(scroll),
    /useMoreSentinel\("\.fd-scroll", !runningOnly && olderState === "more", readOlder\)/.test(next), /olderState === "loading" && !runningOnly \? ACT_COPY\.loadingOlder : null/.test(next),
    // UF1 repin (2026-12-14): the person picked under Made by, matched by their By tag's person
    /filterItems\(all, pickedNames, statuses, kinds, maker, whoMade\)/.test(next), /\.fd-more:empty\{height:0;padding:0;margin-top:-2px\}/.test(css),
  ], [true, true, true, true, true]);
}

// ── (x) DL1 (2026-10-27 — opus5-changes/2026-10-27-download-set/BRIEF.md §D): Download a selection — the pure rules
//    (src/lib/downloadSet.ts zipBatches · leftOutWords · isSingle · readDownloadBody; src/lib/exportEntries.ts
//    downloadEntries · savedEntries; zip.ts exportNames' `at`), the verbs' markup (SetButtons) and where the bars place them
{
  const DS = await import("@/lib/downloadSet");
  const EE = await import("@/lib/exportEntries");
  const ZP = await import("@/lib/zip");
  const SB = await import("@/components/saved/SetButtons");
  const { TRASH_COPY } = await import("@/lib/saved/trashModel");
  const { SAVED_COPY } = await import("@/lib/saved/model");
  const MB = 1024 * 1024;
  const f = (i: number, bytes: number | null = 1 * MB) => ({ id: `r${i}#1`, url: `${S}/x/${i}.png`, name: `${i}.png`, bytes });
  const ids = (bs: { id: string }[][]) => bs.map((b) => b.map((x) => x.id.replace("#1", "")));
  check("(x) zipBatches: 120 small files → 50 · 50 · 20, in order", ids(DS.zipBatches(Array.from({ length: 120 }, (_, i) => f(i)))).map((b) => [b.length, b[0], b[b.length - 1]]), [[50, "r0", "r49"], [50, "r50", "r99"], [20, "r100", "r119"]]);
  check("(x) zipBatches: the byte cap — 3 × 200 MB → 2 + 1 (500 MB a zip)", ids(DS.zipBatches([f(1, 200 * MB), f(2, 200 * MB), f(3, 200 * MB)])), [["r1", "r2"], ["r3"]]);
  check("(x) zipBatches: a file over the cap goes alone, the order kept around it", ids(DS.zipBatches([f(1), f(2, 700 * MB), f(3), f(4)])), [["r1"], ["r2"], ["r3", "r4"]]);
  check("(x) zipBatches: bytes null counts 0; nothing → no zip; the caps given", [ids(DS.zipBatches([f(1, null), f(2, null)])), DS.zipBatches([]).length, ids(DS.zipBatches([f(1), f(2), f(3)], { maxFiles: 2, maxBytes: 10 * MB }))], [[["r1", "r2"]], 0, [["r1", "r2"], ["r3"]]]);
  check("(x) the defaults: 50 files, 500 MB", [ZP.ZIP_MAX_FILES, DS.DOWNLOAD_MAX_BYTES], [50, 500 * MB]);
  check("(x) leftOutWords (DP1: several zips are said on the tray's row, \"Zip 2 of 3\" — downloadWords' toast is gone)", [DS.leftOutWords(2), "downloadWords" in DS], ["2 not finished, left out", false]);
  check("(x) isSingle: exactly one file → the direct download", [DS.isSingle({ files: [f(1)] }), DS.isSingle({ files: [f(1), f(2)] }), DS.isSingle({ files: [] })], [true, false, false]);
  const U = "a0000000-0000-4000-8000-000000000001";
  const rb = DS.readDownloadBody({ ids: [U.toUpperCase(), `${U}#2`], plan: true });
  check("(x) readDownloadBody: rows (lower-cased, #n), a plan", "error" in rb ? rb : [rb.kind, rb.wants, rb.plan, rb.first, rb.of, rb.pattern], ["rows", [{ id: U, output: null }, { id: U, output: 2 }], true, 1, null, null]);
  const sb2 = DS.readDownloadBody({ saved: ["-1004285810078:3492#3", "profile:instagram:ABC"], first: 51, of: 120, pattern: "{n}_{source}_{tag}" });
  check("(x) readDownloadBody: saved reels, a later zip (first, of, the plan's pattern)", "error" in sb2 ? sb2 : [sb2.kind, sb2.wants, sb2.plan, sb2.first, sb2.of, sb2.pattern], ["saved", [{ id: "-1004285810078:3492", output: 3 }, { id: "profile:instagram:ABC", output: null }], false, 51, 120, "{n}_{source}_{tag}"]);
  check("(x) readDownloadBody refuses: no body, both lists, none, 201 ids, a bad id, plan false, first 0, an unknown pattern", [
    null, { ids: [U], saved: ["x"] }, { ids: [] }, { ids: Array.from({ length: 201 }, () => U) }, { ids: ["nope"] }, { ids: [U], plan: false }, { ids: [U], first: 0 }, { ids: [U], pattern: "{id}" },
  ].map((b) => "error" in DS.readDownloadBody(b)), [true, true, true, true, true, true, true, true]);
  check("(x) exportNames `at`: a later zip counts on from `first`, padded for `of`; default unchanged", [
    ZP.exportNames([{ url: `${S}/a.png`, tag: "x" }, { url: `${S}/b.mp4`, tag: "y" }], "{n}_{tag}", { first: 51, of: 120 }),
    ZP.exportNames([{ url: `${S}/a.png`, tag: "x" }], "{n}_{tag}", { first: 1, of: 120 }),
    ZP.exportNames([{ url: `${S}/a.png`, tag: "x" }, { url: `${S}/b.mp4`, tag: "y" }], "{n}_{tag}"),
  ], [["051_x.png", "052_y.mp4"], ["001_x.png"], ["01_x.png", "02_y.mp4"]]);
  const J = "fde5da06-0000-4000-8000-000000000001";
  const e = (o: Partial<Parameters<typeof EE.downloadEntries>[0][number]>) => ({ url: `${S}/g/${J}/output_0.png`, job: J, output: 1, id: J, source: null, tag: "Elena", character: "Elena", kind: "image", date: "2026-10-27", ...o });
  const withChar = EE.downloadEntries([e({}), e({ output: 2, url: `${S}/g/${J}/output_1.png` }), e({ tag: "now_1" })]);
  check("(x) downloadEntries: a character → History's pattern, a job's tag its short id (a slide keeps <style>_<n>)", [withChar.pattern, ZP.exportNames(withChar.entries, withChar.pattern)], ["{n}_{character}_{tag}", ["01_elena_fde5.png", "02_elena_fde5.png", "03_elena_now-1.png"]]);
  const noChar = EE.downloadEntries([e({ character: null, tag: "image", source: "beach-reel" })]);
  check("(x) downloadEntries: no character → the MCP's default pattern, the entries as they are", [noChar.pattern, ZP.exportNames(noChar.entries, noChar.pattern)], ["{n}_{source}_{tag}", ["01_beach-reel_image.png"]]);
  check("(x) downloadEntries: the plan's pattern given → that one", EE.downloadEntries([e({ character: null, tag: "image" })], "{n}_{character}_{tag}").entries[0].tag, "fde5");
  const reel = (id: string, media: { url: string; kind: "video" | "image" }[]) => ({ id, author_handle: "@anna.lush", created_at: "2026-10-20T00:00:00Z", media }) as unknown as import("@/lib/trending/types").TrendingItem;
  const items = new Map([
    ["-100:1", reel("-100:1", [{ url: `${S}/trending/items/a/0.mp4`, kind: "video" }])],
    ["-100:2", reel("-100:2", [{ url: `${S}/trending/items/b/0.jpg`, kind: "image" }, { url: "https://cdn.agency.example/b/1.jpg", kind: "image" }])],
  ]);
  const se = EE.savedEntries([{ id: "-100:1", output: null }, { id: "-100:2", output: null }, { id: "-100:9", output: null }, { id: "-100:1", output: 4 }], items);
  check("(x) savedEntries: the stored copies in order (source = the author, tag = the kind); a file still at the agency, an unknown reel, a missing #n skipped", [
    se.entries.map((x) => [x.job, x.output, x.url.split("/").slice(-2).join("/")]), ZP.exportNames(se.entries), se.skipped.map((s) => [s.id, s.why]),
  ], [
    [["-100:1", 1, "a/0.mp4"], ["-100:2", 1, "b/0.jpg"]], ["01_anna-lush_video.mp4", "02_anna-lush_image.jpg"],
    [["-100:2#2", "not copied to our storage yet"], ["-100:9", "no file in the store"], ["-100:1#4", "it has 1 file, not #4"]],
  ]);

  // the verbs' markup
  const noop = () => {};
  const dl = renderToStaticMarkup(h(SB.SetDownloadButton, { n: 3, busy: false, onClick: noop }));
  check("(x) desktop `Download 3`: the black set-bar verb (.tr-copyset), the glyph, the tip, data-set-download", [
    /^<button type="button" class="tr-copyset" aria-disabled="false" title="A zip of the originals, 50 files at a time" data-set-download="true" data-tip="Download 3" data-tip-say="Downloads the selected originals as a zip\."><svg width="14" height="14"/.test(dl), text(dl),
  ], [true, "Download 3"]);
  check("(x) … nothing picked: `Download`, off; busy: `Zipping…`, off", [
    /aria-disabled="true"[^>]*>.*Download<\/button>$/.test(renderToStaticMarkup(h(SB.SetDownloadButton, { n: 0, busy: false, onClick: noop }))),
    text(renderToStaticMarkup(h(SB.SetDownloadButton, { n: 3, busy: true, onClick: noop }))), count(renderToStaticMarkup(h(SB.SetDownloadButton, { n: 3, busy: true, onClick: noop })), 'aria-disabled="true"'),
  ], [true, "Zipping…", 1]);
  const pdl = renderToStaticMarkup(h(SB.PhoneSetDownloadButton, { n: 3, busy: false, label: TRASH_COPY.download(3), onClick: noop }));
  check("(x) phone: the 48 icon (clr dl-ib), labelled `Download 3`, the 18 px glyph; busy → `Zipping…`", [
    /^<button type="button" class="clr dl-ib" aria-disabled="false" aria-label="Download 3" data-set-download="true"><svg width="18" height="18"/.test(pdl),
    /aria-label="Zipping…"/.test(renderToStaticMarkup(h(SB.PhoneSetDownloadButton, { n: 3, busy: true, label: "Download 3", onClick: noop }))),
  ], [true, true]);
  const mvd = renderToStaticMarkup(h(SB.SetMoveButtons, { n: 2, onMove: noop, onRemove: noop, onDownload: noop }));
  check("(x) Saved: Move to… · Remove · Download (SB1: each a button with its icon); without onDownload as before", [
    [...mvd.matchAll(/<\/svg>([^<]*)<\/button>/g)].map((m) => m[1]), /class="ln" aria-disabled="false" title="A zip of the originals, 50 files at a time" data-set-download="true"><svg[^>]*><path[^>]*><\/path><\/svg>Download</.test(mvd),
    count(renderToStaticMarkup(h(SB.SetMoveButtons, { n: 2, onMove: noop, onRemove: noop })), "data-set-download"),
  ], [["Move to…", "Remove", "Download"], true, 0]);
  const pmv = renderToStaticMarkup(h(SB.PhoneSetMoveButtons, { n: 2, onMove: noop, onRemove: noop, onDownload: noop }));
  check("(x) Saved's phone: the download icon (`Download`) · the folder · Remove", [[...pmv.matchAll(/class="([^"]+)"[^>]*aria-label="([^"]+)"/g)].map((m) => [m[1], m[2]])], [[["clr dl-ib", "Download"], ["clr svd-ib", "Move to…"], ["clr", "Remove"]]]);
  check("(x) the words, one place each", [TRASH_COPY.download(3), TRASH_COPY.download(0), TRASH_COPY.zipping, TRASH_COPY.downloadTip, SAVED_COPY.download], ["Download 3", "Download", "Zipping…", "A zip of the originals, 50 files at a time", "Download"]);
  // where the bars place them (the sources: the verbs before the page's own primary)
  const next = readFileSync("src/components/feed/FeedNext.tsx", "utf8");
  const trash = readFileSync("src/components/saved/TrashView.tsx", "utf8");
  const saved = readFileSync("src/components/saved/SavedPage.tsx", "utf8");
  // SO1 repin (2026-10-28 — opus5-changes/2026-10-28-save-outputs/BRIEF.md §D5): the Feed's Save to… sits between Download
  // and Move to Trash (desktop + phone) — Download stays before Move to Trash
  // CT5 repin (2026-12-05 — docs/changes/2026-12-05-ct5-bar-label-and-order.md): Save to… · Send to Content Tracker ·
  // Compare · Download │ Move to Trash (last, both bars); the Trash: Restore · Compare · Download (both)
  check("(x) the Feed: Save to… · CT · Compare · Download, then Move to Trash (desktop, and the phone's primary last); the set's rows; the Trash: Restore · Compare · Download (both); Saved: onDownload on both bars, the reels' ids", [
    /<SetSaveButton [^\n]*\/>\s*\{ctTool\(false\)\}\s*<SetCompareButton [^\n]*\/>\s*<SetDownloadButton n=\{set\.n\} busy=\{dl\.busy\} onClick=\{downloadSet\} \/>\s*<button type="button" className="tr-copyset"[^\n]*data-move-trash[^\n]*>/.test(next),
    /<PhoneSetSaveButton [^\n]*\/>\s*\{ctTool\(true\)\}\s*<PhoneSetCompareButton [^\n]*\/>\s*<PhoneSetDownloadButton n=\{set\.n\} busy=\{dl\.busy\} label=\{TRASH_COPY\.download\(set\.n\)\} onClick=\{downloadSet\} \/>\s*<button type="button" className="pri"[^\n]*data-move-trash>/.test(next),
    /const downloadSet = \(\) => void dl\.download\(set\.rows\);/.test(next),
    /\{verb\("tr-copyset", 14\)\}\s*<SetCompareButton [^\n]*\/>\s*<SetDownloadButton n=\{set\.files\} busy=\{dl\.busy\} onClick=\{download\} \/>/.test(trash) /* SV4: the Trash's Download counts files */, /\{verb\("pri", 16\)\}\s*<PhoneSetCompareButton [^\n]*\/>\s*<PhoneSetDownloadButton [^\n]*\/>/.test(trash),
    count(saved, "onDownload={setDownload} busy={dl.busy}"), /useDownloadSet\("saved", "Saved"\)/.test(saved), /dl\.download\(bar\.rows\.map\(\(r\) => r\.item\.id\)\)/.test(saved),
  ], [true, true, true, true, true, 2, true, true]);
  const hook = readFileSync("src/components/feed/useDownloadSet.ts", "utf8");
  // DP1 repin: one file drops the tray row first; each zip goes through zipWithSteps (its steps on the row)
  check("(x) the flow: the plan first, one file → downloadUrl, else the zips one after another (await each, its steps on the tray row), an anchor to the URL — never a blob of the zip", [
    /plan: true/.test(hook), /if \(isSingle\(plan\)\) \{\s*job\.drop\(\);\s*await downloadUrl\(plan\.files\[0\]\.url\);/.test(hook), /for \(const \[k, b\] of batches\.entries\(\)\) \{\s*job\.set\([^\n]*\);\s*const z = await zipWithSteps\(/.test(hook), /openDownload\(z\.url\)/.test(hook), /blob|createObjectURL/i.test(hook.replace(/\/\/[^\n]*/g, "")),
  ], [true, true, true, true, false]);
}

// ── (y) LG1: the tiles don't re-render when nothing of theirs changed ───────────────────────────────────────────────
{
  const G = (await import("@/components/feed/FeedGrid")) as unknown as Record<string, unknown> & { default?: Record<string, unknown> };
  const pick = <T,>(k: string): T => (G[k] ?? G.default?.[k]) as T;
  type Memo = { $$typeof: symbol; compare: unknown; type: unknown };
  const FeedTile = pick<Memo>("FeedTile");
  const sameItem = pick<(a: unknown, b: unknown) => boolean>("sameItem");
  const sameTileProps = pick<(a: unknown, b: unknown) => boolean>("sameTileProps");
  const MEMO = Symbol.for("react.memo");
  const grid = FeedGrid as unknown as Memo;
  check("(y) FeedTile = React.memo(FeedTile, sameTileProps); the default FeedGrid = React.memo (shallow)", [FeedTile.$$typeof === MEMO, FeedTile.compare === sameTileProps, (FeedTile.type as { name?: string }).name, grid.$$typeof === MEMO, grid.compare ?? null, (grid.type as { name?: string }).name], [
    true, true, "FeedTile", true, null, "FeedGrid",
  ]);
  // two builds over the very same cards: new objects, the same items
  const a = feedItemsOf(JOBS, RUNS, []);
  const b = feedItemsOf(JOBS, RUNS, []);
  check("(y) sameItem: feedItemsOf builds new items every time (none identical) — item for item the same", [a.length, a.some((x, i) => x === b[i]), a.every((x, i) => sameItem(x, b[i])), a.every((x, i) => x.names !== b[i].names || x.names.length === 0)], [7 + 1, false, true, true]);
  // one card changed (mergeRows gives it a new object; the others stay the same objects) → its items differ, the others not
  const wideAt = JOBS.indexOf(wide);
  const jobs2 = JOBS.slice();
  jobs2[wideAt] = { ...wide, images: [mp4("a7f0-b")] };
  const c = feedItemsOf(jobs2, RUNS, []);
  const differ = c.map((x, i) => (sameItem(a[i], x) ? null : x.id)).filter(Boolean);
  check("(y) one card changed: only its tile differs (a7f0), every other item the same", differ, ["a7f0"]);
  const jobs3 = JOBS.slice();
  jobs3[wideAt] = { ...wide };
  check("(y) a card copied with the same fields (a new object): the same item (the job's fields compared, one level)", feedItemsOf(jobs3, RUNS, []).every((x, i) => sameItem(a[i], x)), true);
  const it = a.find((x) => x.run)!;
  check("(y) sameItem's entries: run / names by their entries; a changed field, a changed run, a name more, a new key, another status → different", [
    sameItem(it, { ...it, run: { ...it.run! } }), sameItem(it, { ...it, names: [...it.names] }), sameItem(it, { ...it, url: "x" }), sameItem(it, { ...it, run: { ...it.run!, outputs: it.run!.outputs + 1 } }),
    sameItem(it, { ...it, names: [...it.names, "Zoe"] }), sameItem(it, { ...it, rk: "run:x" }), sameItem(it, { ...it, job: { ...it.job, status: "generating" } }), sameItem(it, { ...it, status: "running" }),
  ], [true, true, false, false, false, false, false, false]);
  // the props: by identity, the item by what it holds
  const onOpen = () => {};
  const p = { it: a[1], shape: "rows", h: 210, open: false, onOpen, select: false, selected: false, onToggle: onOpen, onHold: onOpen, canPick: undefined, hoverBox: true, paint: null };
  check("(y) sameTileProps: the same props → same; the item rebuilt → same; another handler / open / selected / select / h / shape / paint → not", [
    sameTileProps(p, { ...p }), sameTileProps(p, { ...p, it: b[1] }), sameTileProps(p, { ...p, onOpen: () => {} }), sameTileProps(p, { ...p, open: true }), sameTileProps(p, { ...p, selected: true }),
    sameTileProps(p, { ...p, select: true }), sameTileProps(p, { ...p, h: 211 }), sameTileProps(p, { ...p, shape: "square" }), sameTileProps(p, { ...p, paint: { start: () => {} } }), sameTileProps(p, { ...p, it: c[c.findIndex((x) => x.id === "a7f0")] }),
  ], [true, true, false, false, false, false, false, false, false, false]);
  // the memo changes no markup
  const tileProps = { it: a[0], shape: "rows", h: 210, open: true };
  check("(y) the memoized tile renders what the plain one does", renderToStaticMarkup(h(FeedTile as never, tileProps as never)) === renderToStaticMarkup(h(FeedTile.type as never, tileProps as never)), true);
  // the wiring (the source)
  const fg = readFileSync("src/components/feed/FeedGrid.tsx", "utf8");
  const next = readFileSync("src/components/feed/FeedNext.tsx", "utf8");
  check("(y) FeedGrid.tsx: the tile memo with sameTileProps, the grid memo as the default export", [/export const FeedTile = memo\(function FeedTile\(/.test(fg), /\}, sameTileProps\);/.test(fg), /export default memo\(FeedGrid\);/.test(fg)], [true, true, true]);
  check("(y) FeedNext: the tiles' handlers keep their identity — useCallback over itemOf (a ref of `all`, set in a layout effect); open with no deps; the grid gets them", [
    /const allRef = useRef\(all\);\s*useLayoutEffect\(\(\) => \{\s*allRef\.current = all;\s*\}, \[all\]\);/.test(next), /const itemOf = useCallback\(\(key: string\) => allRef\.current\.find\(\(x\) => x\.key === key\), \[\]\);/.test(next),
    ["onToggle", "onHold", "onPaint"].every((f) => new RegExp(`const ${f} = useCallback\\(\\([^)]*\\) => \\{\\s*const it = itemOf\\(key\\);[\\s\\S]*?\\}, \\[itemOf\\]\\);`).test(next)),
    /const open = useCallback\(\(key: string\) => \{\s*setFilterOpen\(false\);\s*setOpenKey\(key\);\s*\}, \[\]\);/.test(next), /onOpen=\{open\} select=\{selOn\} selectedRows=\{sel \?\? NO_ROWS\} onToggle=\{onToggle\} onHold=\{onHold\} onPaint=\{onPaint\} savedIn=\{savedIn\} onQuickSave=\{onQuickSave\} onUnsave=\{onUnsave\} ctMarks=\{ct\.connected \? ct\.marks : undefined\} keptTags=\{keptTags\} \/>/.test(next), // UN1 REPIN (2026-12-17): + onUnsave (a useCallback over itemOf)
    /all\.find\(\(x\) => x\.key === key\)/.test(next),
  ], [true, true, true, true, true, false]);
}

// ── PV1 (2026-10-30): a Playground Run is a one-step workflow run — its model row carries the workflow stamp but no
//    character; since 2026-11-29 it is a Feed tile all the same (jobs.ts isFeedRun), as the same row with a character is ──
{
  const RUNP = "c0ffee00-0000-4000-8000-000000000001";
  const playRun = row("c0ffee00-1111-4000-8000-000000000001", 50, { ...stamp(RUNP, "run"), run: { model: "alibaba/wan-3.0-prime/reference-to-video", name: "Wan", kind: "video", task: "reference-to-video", endpoint: "generateVideo", resultPath: "prediction", inputs: {}, estimate: { usd: 0.3, row: "", unit: "", units: 1, estimated: true, text: "" }, note: null, characterId: null, vertical: [] } }, { mode: "model", model: "alibaba/wan-3.0-prime/reference-to-video", kind: "video", characterId: null });
  check("PV1 a stamped Playground model run is in the Feed's set (galleryOf), with a character or without", [galleryOf([playRun]).length, galleryOf([{ ...playRun, characterId: "c1" }]).length], [1, 1]);
}

// ── (wd) WD1 (2026-11-06): who started it — the lightbox's "By" row, team mode only ─────────────────────────────────
{
  const DAN = "9834611f-1c9d-4374-b6cb-e2c761cec2c4";
  const ADAM = "aaaa1111-0000-4000-8000-000000000001";
  const GONE = "dddd0000-0000-4000-8000-000000000009"; // a removed seat: the seed does not name them
  const PEOPLE: Record<string, string> = { [DAN]: "daniel", [ADAM]: "adam" }; // a seeded team: two live people
  const RUNS_T: FeedRuns = new Map([
    [RUN_ID, { parent: null, workflowId: "11112222-0000-4000-8000-000000000000", slug: "wan-one-call", name: "Wan 3.0 · one call", startedBy: DAN, at: "2026-11-05T10:00:00.000Z" }],
  ]);
  const all = feedItemsOf(JOBS, RUNS_T, []);
  const done = all.filter((x) => x.status === "done");
  const ROWS = new Map([[wide.dbId!, ADAM]]); // the run-less bar row's own generations.started_by (the team-mode read)
  const team = (it: FeedItem) => {
    const s = starterOf(it, RUNS_T, ROWS);
    return s ? whoRowOf(true, s.by, PEOPLE, s.at) : null;
  };
  const solo = (it: FeedItem) => {
    const s = starterOf(it, RUNS_T, ROWS);
    return s ? whoRowOf(false, s.by, PEOPLE, s.at) : null;
  };
  // starterOf: the row's own run · a batch child's batch · the row's own · none
  const kidRuns: FeedRuns = new Map([
    [CHILD(1), { parent: BATCH, workflowId: null, slug: null, name: "", startedBy: null, at: "2026-11-05T09:00:00.000Z" }],
    [BATCH, { parent: null, workflowId: "wf", slug: null, name: "Bulk", startedBy: ADAM, at: "2026-11-04T23:30:00.000Z" }],
  ]);
  const kid = feedItemsOf([row("0c41d111-0000-4000-8000-000000000001", 40, stamp(CHILD(1), "video", 0))], kidRuns, [])[0];
  check("(wd) starterOf: the row's own run (its started_by + created_at); a batch child with none → its batch's; a run-less row → its own (the rows read); nothing recorded → null", [
    starterOf(all[0], RUNS_T, ROWS), starterOf(kid, kidRuns), starterOf(all.find((x) => x.id === "a7f0")!, RUNS_T, ROWS), starterOf(all.find((x) => x.id === "a7f0")!, RUNS_T, new Map()) === null,
    starterOf(all.find((x) => x.id === "5f13")!, RUNS_T, ROWS) === null, starterOf(all[0], RUNS, ROWS) === null,
  ], [{ by: DAN, at: "2026-11-05T10:00:00.000Z" }, { by: ADAM, at: "2026-11-04T23:30:00.000Z" }, { by: ADAM, at: new Date(at(8, 18)).toISOString() }, true, true, true]);
  const before = lightboxItemsOf(done, all);
  const withBy = lightboxItemsOf(done, all, team);
  check("(wd) team mode: the LAST Info row is \"By | daniel · 5 Nov\" (who: true) on the run's outputs, \"By | adam · 8 Oct\" on the run-less row (its own day), none where nothing is recorded (the swap's own run, the old row); every other row untouched", [
    withBy[0].info.at(-1), withBy[1].info.at(-1), withBy.find((x) => x.id === "a7f0")?.info.at(-1), withBy.find((x) => x.id === "5f13")?.info.some((r) => r.label === TEAM_COPY.by),
    withBy.map((x) => x.info.filter((r) => !r.who)), before.map((x) => x.info), withBy.map((x) => x.info.filter((r) => r.who).length),
  ], [
    { label: "By", value: "daniel · 5 Nov", who: true }, { label: "By", value: "daniel · 5 Nov", who: true }, { label: "By", value: "adam · 8 Oct", who: true }, false,
    before.map((x) => x.info), before.map((x) => x.info), [1, 1, 1, 0, 0, 0],
  ]);
  const gone = lightboxItemsOf(done, all, (it) => whoRowOf(true, starterOf(it, new Map([[RUN_ID, { ...RUNS_T.get(RUN_ID)!, startedBy: GONE }]]))?.by, PEOPLE, null));
  check("(wd) an individual account (mode off), a person the seed does not name, no byOf → the items exactly as before (byte for byte)", [
    JSON.stringify(lightboxItemsOf(done, all, solo)) === JSON.stringify(before), JSON.stringify(gone) === JSON.stringify(before), JSON.stringify(lightboxItemsOf(done, all)) === JSON.stringify(before),
  ], [true, true, true]);
  // the markup: the desktop rail's last row; the phone sheet's line; none outside team mode
  const lbT = renderToStaticMarkup(h(Lightbox, { items: withBy, openKey: withBy[0].key, onOpen: () => {} }));
  const lbS = renderToStaticMarkup(h(Lightbox, { items: before, openKey: before[0].key, onOpen: () => {} }));
  check("(wd) the desktop: one Info row marked data-who — \"By\" · \"daniel · 5 Nov\" — after File; outside team mode none — the markup otherwise identical", [
    count(lbT, 'class="kv" data-who=""'), /<div class="kv" data-who=""><span class="l">By<\/span><span class="v" title="daniel · 5 Nov">daniel · 5 Nov<\/span><\/div>/.test(lbT),
    lbT.indexOf("data-who") > lbT.indexOf(">File<"), count(lbS, "data-who"), text(lbS).includes("daniel"), lbT.replace('<div class="kv" data-who=""><span class="l">By</span><span class="v" title="daniel · 5 Nov">daniel · 5 Nov</span></div>', "") === lbS,
  ], [1, true, true, 0, false, true]);
  const pT = renderToStaticMarkup(h(PhoneLightbox, { items: withBy, index: 0, onOpen: () => {}, infoOpen: true }));
  const pS = renderToStaticMarkup(h(PhoneLightbox, { items: before, index: 0, onOpen: () => {}, infoOpen: true }));
  const pClosed = renderToStaticMarkup(h(PhoneLightbox, { items: withBy, index: 0, onOpen: () => {} }));
  check("(wd) the phone: the details sheet's line under the facts \"By daniel · 5 Nov\" (13 --m-mute, the facts' class); none outside team mode; nothing before the sheet opens", [
    count(pT, '<span class="b" data-who="">By daniel · 5 Nov</span>'), pT.indexOf("data-who") > pT.indexOf("spent · run c1e4"), count(pS, "data-who"), count(pClosed, "data-who"), text(pClosed).includes("daniel"),
  ], [1, true, 0, 0, false]);
  // never on a tile: the grid has no person (the tiles take no byOf at all)
  const grid = renderToStaticMarkup(h(FeedGrid, { sections: sectionsOf(all, "run", NOW), shape: "rows", size: 2 }));
  check("(wd) never on a tile, a section's title or its facts: the grid names nobody", [text(grid).includes("daniel"), text(grid).includes("adam"), /\bBy\b/.test(text(grid))], [false, false, false]);
  // FeedNext's wiring
  const next = readFileSync("src/components/feed/FeedNext.tsx", "utf8");
  // SB2: the runs read lives in useFeedRuns.ts (Made with and Saved share it) — REPINNED from FeedNext.tsx; a stored
  // entry without `from` is read again too
  const runsRead = readFileSync("src/components/feed/useFeedRuns.ts", "utf8");
  // F1 (2026-12-13) REPIN: the reader (columns, the 42703 retry) moved unchanged to lib/feedRunsRead.ts — the store and
  // GET /api/feed/first share it; what the database said is the caller's `flags` (the store's: the page's life)
  const sharedRead = readFileSync("src/lib/feedRunsRead.ts", "utf8");
  // SP-W5 2 (2026-12-12) REPIN: RUN_COLS_BY lives in lib/feedRunRows.ts; the store reads with it
  const runCols = readFileSync("src/lib/feedRunRows.ts", "utf8");
  check("(wd) FeedNext: the runs read takes started_by + created_at (42703 → read again without, for the page's life); a stored entry without startedBy is read again; the rows read is team mode only and asks only rows that carry one; byOf only in team mode", [
    // SP-W5 15 REPIN: the columns are chosen in readPart (with or without the batch embedded), the same rule
    /export const RUN_COLS_BY = `\$\{RUN_COLS_BASE\}, started_by, created_at`;/.test(runCols) && /const cols = flags\.byCol \? RUN_COLS_BY : RUN_COLS_BASE;/.test(sharedRead) && /read\(colsOf\(embed\)\)/.test(sharedRead),
    /if \(error && flags\.byCol && missingColumn\(error, "started_by"\)\) \{\s*flags\.byCol = false;/.test(sharedRead) && /const flags: RunsReadFlags = \{ byCol: true, embed: true \};/.test(runsRead) && /await readRunRounds\(runsClient\(\), ids, asked, flags, /.test(runsRead),
    /typeof o\.name === "string" && "startedBy" in o && "from" in o;/.test(runsRead), /const rowsBy = useFeedRowStarters\(jobs, team\.mode\);/.test(next),
    // BY1 (2026-12-18) REPIN: the rows' read moved unchanged to rowMakers.ts (one store, shared with the other Lightboxes)
    /\.from\("generations"\)\.select\("id, started_by"\)\.in\("id", [^)]*\)\)\.not\("started_by", "is", null\)/.test(readFileSync("src/components/feed/rowMakers.ts", "utf8")) && /return useRowMakers\(ids, on\);/.test(next),
    /lightboxItemsOf\([^\n]*, all, team\.mode \? byOf : undefined\)/.test(next), /return s \? whoRowOf\(team\.mode, s\.by, people, s\.at\) : null;/.test(next),
  ], [true, true, true, true, true, true, true]);
}

// ── (ft) FT1 (2026-11-29): who made it and when, Saved's tag on the finished tiles (team mode — FeedNext) ──────────────
{
  const all = feedItemsOf(JOBS, RUNS, []);
  check("(ft) byTagOf: the name and the By row's day, the tooltip in words; no name → null", [
    byTagOf("adam", "2026-10-08T12:00:00.000Z"), byTagOf("daniel", null), byTagOf(null, "2026-10-08T12:00:00.000Z"),
  ], [{ name: "adam", date: "8 Oct", tip: "By adam · 8 Oct" }, { name: "daniel", date: "", tip: "By daniel" }, null]);
  const tag = byTagOf("adam", "2026-11-26T10:00:00.000Z")!;
  const tagged = withByTags(all, () => tag);
  check("(ft) withByTags: only the finished outputs with a file take the tag; the others, and a null tagOf, hand back the same item", [
    tagged.filter((it) => it.by).length === all.filter((it) => it.status === "done" && it.url).length,
    tagged.every((it, i) => (it.by ? it.status === "done" && !!it.url : it === all[i])),
    withByTags(all, () => null).every((it, i) => it === all[i]),
  ], [true, true, true]);
  const plain = renderToStaticMarkup(h(FeedGrid, { sections: sectionsOf(all, "all", NOW), shape: "rows", size: 2 }));
  const withTag = renderToStaticMarkup(h(FeedGrid, { sections: sectionsOf(tagged, "all", NOW), shape: "rows", size: 2 }));
  const nTags = tagged.filter((it) => it.by).length;
  const nVid = tagged.filter((it) => it.by && it.video && it.seconds > 0).length;
  check("(ft) the tile: Saved's tag (tr-sv fd-by — `d` beside a video's length) on each tagged output, the name + \"· 26 Nov\", the tooltip; the grid without tags unchanged", [
    count(withTag, 'class="tr-sv fd-by'), count(withTag, 'class="tr-sv fd-by d"'), count(withTag, /<span class="nm">adam<\/span><span class="dt">· (<!-- -->)?26 Nov<\/span>/g),
    count(withTag, 'title="By adam · 26 Nov" aria-label="By adam · 26 Nov"'), count(plain, "fd-by"), nTags > 0, nVid > 0,
  ], [nTags, nVid, nTags, nTags, 0, true, true]);
  const fg = readFileSync("src/components/feed/FeedNext.tsx", "utf8");
  check("(ft) FeedNext: the tags only in team mode, from the By row's own reads (starterOf + saverName — no new query)", [
    /if \(!team\.mode\) return items;\s*return withByTags\(items, \(it\) => \{\s*const s = starterOf\(it, runs, rowsBy\);\s*return s \? byTagOf\(saverName\(team\.mode, s\.by, people\), s\.at\) : null;/.test(fg),
  ], [true]);
}

// ── (sv) SV1 (2026-12-03): the saved tag and the quick Save on a finished tile (FeedNext → useSavedMarks) ──────────────
{
  const FI = await import("@/components/feed/feedItems");
  const SMx = (await import("@/components/feed/useSavedMarks")) as unknown as Record<string, unknown> & { default?: Record<string, unknown> };
  const SM = (SMx.savedInOf ? SMx : SMx.default) as unknown as typeof import("@/components/feed/useSavedMarks");
  const { savedInOf, savedTagOf, quickSaveHomeOf } = SM;
  const Gx = (await import("@/components/feed/FeedGrid")) as unknown as Record<string, unknown> & { default?: Record<string, unknown> };
  const sameTileProps = (Gx.sameTileProps ?? Gx.default?.sameTileProps) as (a: unknown, b: unknown) => boolean;
  type SavedFolderNode = import("@/lib/saved/model").SavedFolderNode;
  const node = (id: string, name: string, path: string, children: SavedFolderNode[] = []): SavedFolderNode => ({ id, parent_id: null, name, sort: 0, character_id: null, level: 1, path, own: 0, total: 0, outputs: 0, children });
  const tree = [node("f1", "Aria", "Aria", [node("f2", "Generations", "Aria / Generations")]), node("f3", "Picks", "Picks")];
  const marks = new Map([["r1", ["f2", "f3"]], ["r2", ["gone"]], ["r3", ["new"]]]);
  const si = savedInOf(marks, tree, new Map([["new", "Bella / Generations"]]));
  check("(sv) savedInOf: folder ids → their paths through the tree (sorted), a folder the tree lacks left out, a fresh one named", [
    si.get("r1"), si.has("r2"), si.get("r3"), savedInOf(new Map(), tree).size,
  ], [["Aria / Generations", "Picks"], false, ["Bella / Generations"], 0]);
  check("(sv) savedTagOf: the first path +N, the tooltip every path (+ the picker's line when it is a button)", [savedTagOf(["Aria / Generations", "Picks"]), savedTagOf(["Picks"], true).tip], [
    { name: "Aria / Generations", date: "+1", tip: "Saved in\nAria / Generations\nPicks" }, "Saved in\nPicks\nClick to save it in another folder too",
  ]);
  const chars = [{ id: "c1", name: "Anna Lush" }];
  check("(sv) quickSaveHomeOf (SL7 REPIN 2026-12-21: no Generations folder): her LINKED folder (CF1), not made yet → her name's, no character → nothing (\"\")", [
    quickSaveHomeOf({ characterId: "c1", params: null }, chars, [{ name: "Anna", character_id: "c1" }]), quickSaveHomeOf({ characterId: null, params: { characterIds: ["c1"] } }, chars, [{ name: "Anna", character_id: null }]), quickSaveHomeOf({ characterId: null, params: null }, chars, [{ name: "Anna", character_id: "c1" }]),
  ], ["Anna", "Anna Lush", ""]);
  const done = ITEMS.filter(FI.selectableItem);
  const one = done[0];
  const sec = sectionsOf(done, "all", NOW);
  const savedMap = new Map([[FI.rowIdOf(one), ["Aria / Generations"]]]);
  const rowsOf1 = done.filter((it) => FI.rowIdOf(it) === FI.rowIdOf(one)).length;
  const desk = renderToStaticMarkup(h(FeedGrid, { sections: sec, shape: "rows", size: 2, savedIn: savedMap, onQuickSave: () => {} }));
  const ph = renderToStaticMarkup(h(FeedGrid, { sections: sec, shape: "rows", size: 2, phone: true, savedIn: savedMap, onQuickSave: () => {} }));
  const selG = renderToStaticMarkup(h(FeedGrid, { sections: sec, shape: "rows", size: 2, select: true, savedIn: savedMap, onQuickSave: () => {} }));
  const none = renderToStaticMarkup(h(FeedGrid, { sections: sec, shape: "rows", size: 2 }));
  check("(sv) the tile: the saved tag (a button on the desktop, a span on the phone / in Select mode), the quick Save on every other finished output (desktop, outside Select mode only); none without the props", [
    count(desk, '<button type="button" class="tr-sv fd-svd"'), count(desk, "data-quick-save"), count(ph, '<span class="tr-sv fd-svd"'), count(ph, "data-quick-save"),
    count(selG, '<span class="tr-sv fd-svd"'), count(selG, "data-quick-save"), count(none, "fd-svd") + count(none, "data-quick-save"), rowsOf1 > 0,
  ], [rowsOf1, done.length - rowsOf1, rowsOf1, 0, rowsOf1, 0, 0, true]);
  // OC3 (2026-12-08): a Clean outfit's try — Kept / Not kept bottom-right, the tooltip says what it means; none without the map
  const two = done.find((it) => FI.rowIdOf(it) !== FI.rowIdOf(one))!;
  const keptG = renderToStaticMarkup(h(FeedGrid, { sections: sec, shape: "rows", size: 2, keptTags: new Map([[FI.rowIdOf(one), "kept" as const], [FI.rowIdOf(two), "not_kept" as const]]) }));
  const rowsOf2 = done.filter((it) => FI.rowIdOf(it) === FI.rowIdOf(two)).length;
  check("(oc3) the tile: Kept / Not kept on the try rows only, with their hover text", [
    (keptG.match(/class="tr-sv fd-kept kept( d)?" title="Kept: the system saved this try to the Library"/g) ?? []).length,
    (keptG.match(/class="tr-sv fd-kept not_kept( d)?" title="Not kept: the system&#x27;s check refused this try; the other one was saved"/g) ?? []).length,
    count(keptG, "fd-kept"), count(none, "fd-kept"),
  ], [rowsOf1, rowsOf2, rowsOf1 + rowsOf2, 0]);
  const base = { it: one, shape: "rows" as const, h: 200, open: false };
  check("(sv) sameTileProps: savedIn compared by its entries (a new list with the same paths skips the tile)", [
    sameTileProps({ ...base, savedIn: ["a"] }, { ...base, savedIn: ["a"] }), sameTileProps({ ...base, savedIn: ["a"] }, { ...base, savedIn: ["a", "b"] }), sameTileProps({ ...base }, { ...base, savedIn: undefined }),
  ], [true, false, false]);
  const nx = readFileSync("src/components/feed/FeedNext.tsx", "utf8");
  check("(sv) FeedNext: the quick Save's handler stable (itemOf), the picker with the row + her home; every save marks its rows (quick, set bar, lightbox)", [
    /const onQuickSave = useCallback\(\(key: string, at: DOMRect\) => \{\s*const it = itemOf\(key\);[\s\S]*?\}, \[itemOf\]\);/.test(nx),
    /mode=\{\{ kind: "save", ids: \[\], characterId: null, outputs: \[quick\.row\], home: quick\.home \}\}/.test(nx),
    (nx.match(/savedNow\(/g) ?? []).length >= 3,
  ], [true, true, true]);
}

// ── LE5 (2026-12-05): the lightbox's edits (mode "edit", model photo-editor / video-editor) — in the Feed's set (a photo
//    edit was left out: no swap, no run, no mp4), $0 (no Cost line: rowUsd priced them as a default GPU run, the video edit
//    "≈ $0.13 · your key"), a video edit's Length = params.edit.duration ──
{
  const { infoOf } = await import("@/components/feed/feedItems");
  const { editRowOf } = await import("@/lib/editedMediaModel");
  const { rowUsd } = await import("@/lib/useSpend");
  const at = "2026-12-05T10:00:00.000Z";
  const mk = (id: string, kind: "image" | "video", duration: number | null) =>
    rowToJob({
      ...editRowOf(
        { url: `${S}/uploads/${USER}/1-${id.slice(0, 4)}.${kind === "image" ? "jpg" : "mp4"}`, kind, name: "x", width: 1080, height: 1920, duration, from: { row: null, url: null, item: null } },
        { id, userId: USER, startedBy: null, characterId: null, now: at },
      ),
      created_at: at,
      error: null,
      provider_job_id: null,
    } as unknown as GenRow);
  const photo = mk("b7533e10-03b7-4ca3-b28e-0850c0805982", "image", null);
  const video = mk("f611f540-b949-410d-8dee-6a5d862420a5", "video", 12.24);
  const noLen = mk("f611f540-0000-4000-8000-000000000001", "video", null);
  check("LE5 the edits are in the Feed's set (galleryOf) — the photo edit too", galleryOf([photo, video]).map((j) => j.id), [photo.id, video.id]);
  const items = feedItemsOf([photo, video, noLen], new Map());
  const info = (id: string) => Object.fromEntries(infoOf(items.find((i) => i.job.id === id)!).map((r) => [r.label, r.value]));
  check("LE5 Details: no Cost line on an edit (photo, video); the video edit's Length from params.edit.duration, an old one without it —", [
    info(photo.id).Cost, info(video.id).Cost, info(video.id).Length, info(photo.id).Length, info(noLen.id).Length,
  ], [undefined, undefined, "0:12", "—", "—"]);
  check("LE5 an edit's name (tile, Details): Photo retouch / Video retouch", [items.find((i) => i.job.id === photo.id)!.name, items.find((i) => i.job.id === video.id)!.name, modelNameOf(photo), modelNameOf(video)], ["Photo retouch", "Video retouch", "Photo retouch", "Video retouch"]);
  check("LE5 rowUsd: an edit $0 (photo, video)", [photo, video].map((j) => rowUsd({ mode: j.mode ?? null, prompt: j.prompt, params: j.params ?? null, image_urls: j.images ?? null })), [0, 0]);
}

// ── OP8 D1b (2026-12-07): the Feed's Compare reads its lite rows whole (Compare keeps its own current item, so the
//    open-time read keyed on openKey never sees it; before this, Details stayed cut, Made from and Side by side absent)
{
  const next = readFileSync("src/components/feed/FeedNext.tsx", "utf8").replace(/\s+/g, " ");
  check("OP8 D1b FeedNext: while comparing, every compared lite row is read whole (wholeRows), keyed on compareItems", [
    next.includes("if (!comparing) return; const ids = compareItems .map((x) => itemOf(x.key)?.job) .flatMap((j) => (j?.dbId && isLiteParams(j.params) ? [j.dbId] : [])); if (ids.length) void wholeRows(ids); }, [comparing, compareItems, itemOf, wholeRows]);"),
  ], [true]);
}

// OP11 (2026-12-08): By original's tile is ONE box with two sibling controls — the open button and the "used" badge.
// A button holding the badge's button was invalid HTML and a hydration warning on All generations › By original.
// AM2 repin: the badge is given the runs (it counts their outputs itself), not a number.
{
  const { readFileSync } = await import("node:fs");
  const v = readFileSync("src/components/originals/OriginalsView.tsx", "utf8");
  const tile = /function OriginalTile[\s\S]*?\n\}\n/.exec(v)?.[0] ?? "";
  const css = readFileSync("src/components/originals/originals.css", "utf8");
  check("OP11 By original's tile: a div box, the open button closes BEFORE the badge, the badge a sibling, no pointer-events:none on it", [
    /<div className=\{`og-tile\$\{ring \? " orig" : ""\}`\} data-og-original=/.test(tile),
    /<button type="button" className="og-open" onClick=\{onOpen\}/.test(tile),
    /<\/button>\s*<UsesBadge runs=\{runs\} onOpen=\{onOpen\} \/>\s*<\/div>/.test(tile),
    (tile.match(/<button/g) ?? []).length,
    css.includes(".og-tile .og-uses{pointer-events:none}"),
    // the focus ring is drawn ABOVE the picture (::after); a box-shadow or outline on the button is covered by it
    css.includes('.og-tile .og-open:focus-visible::after{content:"";position:absolute;inset:0;border-radius:inherit;box-shadow:inset 0 0 0 2px var(--m-ink);pointer-events:none}'),
    /\.og-tile \.og-open:focus-visible\{[^}]*box-shadow/.test(css),
  ], [true, true, true, 1, false, true, false]);
}


// OP11 (2026-12-08): the Feed tile's open mark and keyboard ring sit ABOVE the picture (::after, z 2) and UNDER the
// tile's controls (z 3: the hover box .tr-chk, the quick Save, the tags .tr-sv) and the Select ring (.tr-ring, z 4).
// An outline with a negative offset was painted under the absolutely placed picture: neither showed.
{
  const { readFileSync } = await import("node:fs");
  const css = readFileSync("src/components/feed/feed.css", "utf8");
  const tcss = readFileSync("src/components/trending/trending.css", "utf8");
  const zOf = (src: string, sel: RegExp) => Number(/z-index:(\d+)/.exec(sel.exec(src)?.[0] ?? "")?.[1] ?? NaN);
  check("OP11 Feed tile ring: ::after above the picture, under the controls; no outline left on the tile", [
    css.includes('.fd-tile.open::after,.fd-tile:focus-visible::after{content:"";position:absolute;inset:0;z-index:2;border-radius:inherit;box-shadow:inset 0 0 0 2px var(--m-ink);pointer-events:none}'),
    css.includes(".fd-tile:focus-visible{outline:none}"),
    /\.fd-tile(\.open|:focus-visible)\{[^}]*outline:2px/.test(css),
    (css.match(/\.fd-tile[^{,]*::(after|before)/g) ?? []).length,
    zOf(css, /\.fd-qsave\{[^}]*\}/) > 2, zOf(tcss, /\.tr-chk\{[^}]*\}/) > 2, zOf(tcss, /\.tr-sv\{[^}]*\}/) > 2, zOf(tcss, /\.tr-ring\{[^}]*\}/) > 2,
  ], [true, true, false, 2, true, true, true, true]);
}

// ── (sp15) SP-W5 15 (2026-12-13): the runs in ONE read — each run's batch embedded, a Clean outfit's facts with it ──
{
  const FR = (await import("@/components/feed/useFeedRuns").catch(() => null)) as Record<string, unknown> | null;
  const CK = (await import("@/components/feed/useCleanKept").catch(() => null)) as Record<string, unknown> | null;
  const RR = (await import("@/lib/feedRunRows")) as Record<string, unknown>;
  type Row = { id: string; parent_run_id: string | null; workflow_id: string | null; workflow_slug: string | null; name: string | null; place?: string | null; photo?: string | null; reel?: string | null; started_by?: string | null; created_at?: string | null; status?: string; kept?: unknown };
  type T = { reset: (c: unknown) => void; read: (ids: string[]) => Promise<void>; state: () => { known: Map<string, unknown>; asked: Set<string>; embed: boolean; byCol: boolean } };
  const test = FR?.feedRunsTest as T | undefined;
  const ckTest = CK?.cleanKeptTest as { facts: () => ReadonlyMap<string, unknown>; reset: () => void } | undefined;
  if (!test || !ckTest || typeof RR.runColsWithBatch !== "function") {
    check("(sp15) the store can be read with a fake client (feedRunsTest), the Kept store read back (cleanKeptTest), runColsWithBatch exists", false, true);
  } else {
    const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
    const run = (n: number, parent: number | null, extra: Partial<Row> = {}): Row => ({ id: U(n), parent_run_id: parent === null ? null : U(parent), workflow_id: `wf-${n}`, workflow_slug: n >= 900 ? "outfit-clean" : `slug-${n}`, name: `Run ${n}`, place: n % 3 ? null : `https://storage.example/p${n}.jpg`, photo: null, reel: null, started_by: `user-${n % 2}`, created_at: `2026-12-1${n % 3}T10:00:00Z`, status: "done", kept: null, ...extra });
    // the world: what this account can see (RLS select-own); 50 = a parent it cannot see; 60 has its own parent 61
    const rows: Row[] = [
      run(1, null), run(2, 10), run(3, 10), run(4, 10), run(10, null), run(11, 50), run(12, 60), run(60, 61), run(61, null),
      ...Array.from({ length: 30 }, (_, k) => run(100 + k, 20)), run(20, null),
      run(901, null, { kept: 1 }), run(902, null, { kept: "2" }), run(903, null, { kept: null }), run(904, null, { status: "running", kept: null }), run(905, null, { status: "failed", kept: 1 }), run(906, null, { kept: 3 }),
    ];
    const visible = new Map(rows.map((r) => [r.id, r]));
    type Opt = { embedFails?: boolean; noStartedBy?: boolean };
    let reads: string[] = [];
    const client = (o: Opt) => () => ({
      from: (table: string) => ({
        select: (cols: string) => ({
          in: (_k: string, ids: string[]) => {
            const embed = cols.includes("parent:parent_run_id(");
            reads.push(`${embed ? "embed" : "plain"}:${ids.length}`);
            const fail = (code: string, message: string) => Promise.resolve({ data: null, error: { code, message, details: null, hint: null } });
            if (table !== "workflow_runs") return fail("x", "wrong table");
            if (o.noStartedBy && cols.includes("started_by")) return fail("42703", "column workflow_runs.started_by does not exist");
            if (embed && o.embedFails) return fail("PGRST200", "Could not find a relationship");
            const base = (r: Row) => { const b: Partial<Row> = { ...r }; delete b.status; delete b.kept; if (!cols.includes("started_by")) { delete b.started_by; delete b.created_at; } return b; };
            const data = ids.map((id) => visible.get(id)).filter((r): r is Row => !!r).map((r) => embed
              ? { ...base(r), status: r.status, kept: r.kept, parent: r.parent_run_id ? (visible.get(r.parent_run_id) ? base(visible.get(r.parent_run_id)!) : null) : null }
              : base(r));
            return Promise.resolve({ data, error: null });
          },
        }),
      }),
    });
    // the reference: main's two rounds, verbatim (plain reads only)
    const runInfoOf = RR.runInfoOf as (r: Row) => [string, unknown];
    const reference = (ids: string[], askedBefore: string[] = []) => {
      const known = new Map<string, unknown>();
      const asked = new Set(askedBefore);
      let todo = ids.filter((id) => !asked.has(id));
      for (let round = 0; round < 2 && todo.length; round++) {
        todo.forEach((id) => asked.add(id));
        const next: string[] = [];
        for (let i = 0; i < todo.length; i += 100) {
          for (const r of todo.slice(i, i + 100).map((id) => visible.get(id)).filter((r): r is Row => !!r)) {
            const [id, info] = runInfoOf(r);
            known.set(id, info);
            const p = (info as { parent: string | null }).parent;
            if (p && !asked.has(p)) next.push(p);
          }
        }
        todo = [...new Set(next)];
      }
      return { known, asked };
    };
    const sortMap = (m: Map<string, unknown>) => JSON.stringify([...m].sort(([a], [b]) => a.localeCompare(b)));
    const sortSet = (s: Set<string>) => JSON.stringify([...s].sort());
    const go = async (ids: string[], o: Opt = {}, askedBefore: string[] = []) => {
      test.reset(client(o));
      ckTest.reset();
      reads = [];
      if (askedBefore.length) {
        // a parent asked on an earlier page: the store already holds it (as its read left it)
        test.reset(client({ ...o }));
        await test.read(askedBefore);
        reads = [];
      }
      await test.read(ids);
      const st = test.state();
      return { known: st.known, asked: st.asked, reads: reads.slice(), embed: st.embed };
    };
    const cases: [string, string[], string[]?][] = [
      ["a single run", [U(1)]],
      ["children with their batch, the batch named by many", [U(2), U(3), U(4)]],
      ["a batch this account cannot see", [U(11)]],
      ["a run with no batch + an unknown id", [U(1), U(999)]],
      ["a batch's own batch (two levels only)", [U(12)]],
      ["a batch the rows also name (same read)", [U(10), U(2), U(3)]],
      ["a batch already asked on an earlier page", [U(2), U(3)], [U(10)]],
      ["130 ids: two parts, a batch named in part 1 and listed in part 2", [...Array.from({ length: 30 }, (_, k) => U(100 + k)), ...Array.from({ length: 99 }, (_, k) => U(2000 + k)), U(20)]],
    ];
    const parity: unknown[] = [];
    const want: unknown[] = [];
    const oneRead: unknown[] = [];
    for (const [name, ids, before] of cases) {
      const ref = reference(ids, before ?? []);
      const beforeRef = before ? reference(before) : null;
      const refKnown = beforeRef ? new Map([...beforeRef.known, ...ref.known]) : ref.known;
      const refAsked = beforeRef ? new Set([...beforeRef.asked, ...ref.asked]) : ref.asked;
      const one = await go(ids, {}, before ?? []);
      const two = await go(ids, { embedFails: true }, before ?? []);
      parity.push([name, sortMap(one.known) === sortMap(refKnown), sortSet(one.asked) === sortSet(refAsked), sortMap(two.known) === sortMap(refKnown), sortSet(two.asked) === sortSet(refAsked)]);
      want.push([name, true, true, true, true]);
      oneRead.push([name, one.reads.every((r) => r.startsWith("embed")), one.reads.length, two.reads[0]?.startsWith("embed"), two.embed]);
    }
    check("(sp15) parity: the store (every run's info, every id asked) is exactly what main's two rounds leave — with the embed, and when the embed is refused (that part again plain, then round 2)", parity, want);
    check("(sp15) one read per part with the embed (no second round); a refused embed: tried once, then plain for the page's life",
      oneRead, cases.map(([name, ids, before]) => [name, true, Math.ceil(ids.filter((id, i, a) => a.indexOf(id) === i).length / 100), !before /* refused on the earlier page already: plain */, false]));
    const nb = await go([U(2), U(3)], { noStartedBy: true });
    const nbRef = reference([U(2), U(3)]);
    const nbInfo = (nb.known.get(U(10)) as { startedBy?: unknown } | undefined);
    check("(sp15) a database without started_by: 42703 → the same read without it (embed kept), the batch still named, one embed read after the refusal",
      [nb.reads, nb.known.size === nbRef.known.size, nbInfo ? "startedBy" in nbInfo : "missing", nb.embed], [["embed:2", "embed:2"], true, true, true]);

    // G2: the Clean outfit facts go to the Kept store — ended runs whose kept names a try only
    const clean = await go([U(901), U(902), U(903), U(904), U(905), U(906)]);
    void clean;
    check("(sp15) the Kept store takes done runs whose kept is 1 / 2 from the runs read; a done run without kept (pre-OC2: its image), one going, a failed one, a kept it cannot use → left to its own read",
      [...ckTest.facts()].sort(([a], [b]) => a.localeCompare(b)), [[U(901), { status: "done", kept: 1 }], [U(902), { status: "done", kept: "2" }]]);
    const noteCleanFacts = CK!.noteCleanFacts as (rows: unknown[]) => void;
    ckTest.reset();
    let threw = false;
    try { noteCleanFacts([null as unknown as object, { id: 5 }, { id: 5, status: "done", kept: 1 }, { id: U(1), status: 7, kept: 1 }, { id: U(1) }, { id: U(1), status: "done" }, { id: U(1), status: "done", kept: 0 }].filter(Boolean)); } catch { threw = true; }
    check("(sp15) noteCleanFacts never throws and lays nothing it cannot use", [threw, ckTest.facts().size], [false, 0]);
    // (sp15b) the audit's owed pin (PR 381 read): a run still going is never laid, so its poll stays (condition 4). With
    // keptStepOf (it needs "done") the ENDED check is not seen; a step reader that takes anything shows it on its own.
    ckTest.reset();
    try {
      (CK!.noteCleanFacts as (rows: unknown[], stepOf?: () => unknown) => void)(
        [{ id: U(11), status: "running", kept: 1 }, { id: U(12), status: "queued", kept: 1 }, { id: U(13), status: "paused", kept: 2 }, { id: U(14), status: "done", kept: 1 }, { id: U(15), status: "failed", kept: 1 }, { id: U(16), status: "cancelled", kept: 2 }],
        () => "first",
      );
    } catch { /* red below */ }
    check("(sp15b) noteCleanFacts never lays a run still going (running, queued, paused), whatever the step reader says; ended ones (done, failed, cancelled) pass to it",
      [...ckTest.facts().keys()].sort(), [U(14), U(15), U(16)].sort());
    ckTest.reset();

    const store = readFileSync("src/components/feed/useFeedRuns.ts", "utf8");
    // F1 (2026-12-13) REPIN: the reader moved unchanged to lib/feedRunsRead.ts (shared with GET /api/feed/first); the
    // store hands each part's rows to the Kept store through its onPart
    const shared = readFileSync("src/lib/feedRunsRead.ts", "utf8");
    const ck = readFileSync("src/components/feed/useCleanKept.ts", "utf8");
    check("(sp15) the wiring: the select is lib/feedRunRows runColsWithBatch (the FK column parent_run_id — never workflow_runs!parent_run_id, the children), the facts the tag reads; the Kept hook still reads and polls every run not ended",
      [RR.runColsWithBatch("id"), RR.RUN_CLEAN_COLS, /return embed \? runColsWithBatch\(cols\) : cols;/.test(shared), /\(rows\) => noteCleanFacts\(rows\)\);/.test(store) && /onPart\(rows\);/.test(shared), (store + shared).includes("workflow_runs!"),
        /const open = \[\.\.\.new Set\(rows\.map\(\(r\) => r\.runId\)\)\]\.filter\(\(id\) => !ENDED\.has\(facts\.get\(id\)\?\.status \?\? ""\)\)/.test(ck), /timer = setTimeout\(tick, ids\.some\(\(id\) => !known\.has\(id\)\) \? 0 : POLL_MS\);/.test(ck),
        /export const CLEAN_RUN_COLS = "id, status, kept:outputs->clean->kept, image:outputs->>image";/.test(ck)],
      ["id, status, kept:outputs->clean->kept, parent:parent_run_id(id)", "status, kept:outputs->clean->kept", true, true, false, true, true, true]);
    test.reset(() => { throw new Error("the app's client is not used here"); });
  }
}

// ── (sd1) SD1: a press where tiles are dragged onto folders — a drag or a paint ─────────────────────────────────────
{
  const HM = await import("@/lib/ui/useHold");
  const FI = await import("@/components/feed/feedItems");
  const on = (box: boolean) => ({ closest: (s: string) => (box && s === HM.SELECT_BOX ? {} : null) });
  const ev = (pointerType: string, box = false) => ({ pointerType, target: on(box) }) as unknown as Parameters<typeof HM.dragPressOf>[0];
  check("(sd1) dragPressOf: a mouse press = when, selected or not, on a SELECTED tile's checkbox or not; touch / pen = none", [HM.dragPressOf(ev("mouse"), true, 5), HM.dragPressOf(ev("mouse", true), true, 6), HM.dragPressOf(ev("mouse", true), false, 7), HM.dragPressOf(ev("touch"), true, 5), HM.dragPressOf(ev("pen"), true, 5)], [
    { at: 5, picked: true, box: false }, { at: 6, picked: true, box: true }, { at: 7, picked: false, box: false }, null, null,
  ]);
  const act = (picked: boolean, box: boolean, after: number) => HM.dragAction({ at: 1000, picked, box }, 1000 + after);
  check("(sd1) dragAction: a selected picture drags (at once, held); its checkbox paints (at once, held); an unselected one paints before 450 ms, drags from it; no mouse press = the browser's drag", [
    act(true, false, 0), act(true, false, 900), act(true, true, 0), act(true, true, 900), act(false, false, HM.HOLD_MS - 1), act(false, false, HM.HOLD_MS), HM.dragAction(null, 0),
  ], ["drag", "drag", "paint", "paint", "paint", "drag", "drag"]);
  let toggled = 0;
  const toggle = () => void toggled++;
  check("(sd1) holdOnDragTile: a mouse held on the picture = nothing (its release is the click); on the checkbox = wait (it may still paint); touch = the hold's own action, as before", [
    HM.holdOnDragTile({ at: 0, picked: true, box: false }, toggle), HM.holdOnDragTile({ at: 0, picked: true, box: true }, toggle), toggled, HM.holdOnDragTile(null, toggle) ?? null, toggled,
  ], [false, "wait", 0, null, 1]);

  // the machine: the hold's answers, then a move or the release
  const run = (answer: boolean | "wait") => {
    let fire: (() => void) | null = null;
    let paints = 0;
    const m = HM.holdMachine({ set: (fn: () => void) => ((fire = fn), 1), clear: () => void (fire = null) }, { onHold: () => answer, onPaint: () => void paints++ });
    const P = (x: number) => ({ pointerId: 1, isPrimary: true, button: 0, clientX: x, clientY: 0, pointerType: "mouse" });
    const held = () => { m.down(P(0)); (fire as (() => void) | null)?.(); };
    const click = () => { const e = { prevented: false, preventDefault: () => void (e.prevented = true), stopPropagation: () => {} }; m.click(e); return e.prevented; };
    held();
    m.end(P(0));
    const still = click();
    held();
    m.move(P(40));
    m.end(P(40));
    return { still, paints, moved: click() };
  };
  check("(sd1) the machine: a hold answered false or \"wait\", then released = a plain click (one toggle); \"wait\" then moved = a paint (its click swallowed); false then moved = none", [run(false), run("wait")], [
    { still: false, paints: 0, moved: false }, { still: false, paints: 1, moved: true },
  ]);

  const g = (o: Record<string, unknown>) => renderToStaticMarkup(h(FeedGrid, { sections: sectionsOf(ITEMS, "all", NOW), shape: "rows", size: 2, onPaint: () => {}, onHold: () => {}, ...o }));
  const mode = { select: true, selectedRows: new Set<string>(), onToggle: () => {} };
  const n = (s: string, w: string) => s.split(w).length - 1;
  const pickable = ITEMS.filter((x) => FI.selectableItem(x)).length;
  const drag = { onDragStart: () => {} };
  check("(sd1) the grid: without onDragStart nothing is draggable (the Feed, the Trash: the markup as it was); with it every pickable output is, its checkbox a target in Select mode; never on the phone; but for those attributes the same markup", [
    n(g({}) + g(mode), "draggable=\"true\"") + n(g(mode), "data-selbox"), n(g(drag), 'draggable="true"') === pickable, n(g(drag), "data-selbox"), n(g({ ...drag, ...mode }), "data-selbox") === pickable, g({ ...drag, ...mode, phone: true }) === g({ ...mode, phone: true }),
    g({ ...drag, ...mode }).replaceAll(' draggable="true"', "").replaceAll(' data-selbox=""', "") === g(mode),
  ], [0, true, 0, true, true, true]);
  const uses = ["src/components/feed/FeedNext.tsx", "src/components/saved/TrashView.tsx", "src/components/saved/SavedPage.tsx"].map((f) => (readFileSync(f, "utf8").match(/<FeedGrid\b[\s\S]*?\/>/g) ?? []).map((x) => x.includes("onDragStart=")));
  check("(sd1) only Saved hands its grid the drag (one stable handler, none on the phone or in the Studio)", [uses.slice(0, 2).flat().includes(true), uses[2] /* SL6 REPIN: two grids — the Generated shelf's and the uploads'; UA1 REPIN: ONE grid (outShelf), drawn for every shelf */, /onDragStart=\{phone \|\| embed \? undefined : onOutDrag\}/.test(readFileSync("src/components/saved/SavedPage.tsx", "utf8")) /* SL2 REPIN: none in the Studio either */, /const onOutDrag = useCallback\([\s\S]*?\}, \[\]\);/.test(readFileSync("src/components/saved/SavedPage.tsx", "utf8"))], [false, [true], true, true]);
  const css = readFileSync("src/components/trending/trending.css", "utf8");
  check("(sd1) trending.css: the 20 px checkbox's hit zone grows 4 px each side (28), its look untouched", [/\.tr-chk\[data-selbox\]\{pointer-events:auto;cursor:pointer\}/.test(css), /\.tr-chk\[data-selbox\]::after\{content:"";position:absolute;inset:-4px\}/.test(css)], [true, true]);
}

// ── AO2 (2026-12-17): work made through the connector — the original it was made from (params.outside.source, that
//    exact file: never the request's first video, which may be a depth map), its engine, the MCP mark (tile, Details) ──
{
  const FI = await import("@/components/feed/feedItems");
  const REEL = `${S}/trends/profiles/instagram_x/DeaHQ-gSCSV.mp4`;
  const DEPTH = `${S}/generations/${USER}/a0a0/input_3.mp4`;
  const sent = { reference_videos: [DEPTH], images: [`${S}/characters/${USER}/c/face.jpg`], duration: 9 };
  const outside = (o: Record<string, unknown>) => ({
    run: { model: "atlascloud/happywan/reference-to-video", name: "HappyWan Reference-to-video", kind: "video", inputs: sent, sent },
    outside: { model: "atlascloud/happywan/reference-to-video", provider: "atlas", request: sent, copied: [], added: { token: "t1", tokenName: "Agent", at: "2026-12-17T11:15:00.000Z" }, ...o },
    atlasUsd: 1.62,
  });
  const ao = row("a0a0a0a0-0000-4000-8000-000000000001", 100, outside({ engine: "Motion control", source: REEL }), { mode: "model", model: "atlas" });
  const bare = row("a0a0a0a0-0000-4000-8000-000000000002", 90, outside({}), { mode: "model", model: "atlas" });
  const viaRow = row("a0a0a0a0-0000-4000-8000-000000000003", 80, { via: VIA("Agent") });
  check("AO2 mcpOf: an outside row (its engine, its source), a connector run (params.via), an app row (null)", [FI.mcpOf(ao.params), FI.mcpOf(bare.params), FI.mcpOf(viaRow.params), FI.mcpOf({ wan: true })], [
    { token: "Agent", outside: true, engine: "Motion control", source: REEL }, { token: "Agent", outside: true, engine: null, source: null }, { token: "Agent", outside: false, engine: null, source: null }, null,
  ]);
  const items = FI.feedItemsOf([ao, bare, viaRow], new Map());
  const it = (id: string) => items.find((x) => x.job.id === id)!;
  check("AO2 the outside row's original: its source, exact (no run read); none without a source", [it(ao.id).from, it(bare.id).from ?? null, FI.withRunFrom([{ ...it(ao.id), from: undefined }], new Map())[0].from?.url], [
    { url: REEL, video: true, label: "Original", meta: "The reel it was made from", exact: true }, null, REEL,
  ]);
  const lb = FI.lightboxItemOf(it(ao.id));
  const orig = lb.sources.find((x) => x.original);
  check("AO2 Side by side's Original = the reel itself (a row of its own first), not the request's video (the depth map's Clip stays listed)", [orig?.url, lb.sources[0].url, lb.sources.some((x) => x.url === DEPTH && !x.original)], [REEL, REEL, true]);
  const made = (id: string) => FI.infoOf(it(id)).find((r) => r.label === "Made");
  check("AO2 Details' Made row: the engine, MCP, outside the app (MCP before the cut); a connector run: MCP; an app row: none", [made(ao.id)?.value, made(bare.id)?.value, made(viaRow.id)?.value, made(viaRow.id)?.title, FI.infoOf(FI.feedItemsOf([row("a0a0a0a0-0000-4000-8000-000000000004", 70)], new Map())[0]).some((r) => r.label === "Made")], [
    "Motion control · MCP · outside the app", "MCP · outside the app", "MCP", "Run through the connector (MCP) · token Agent", false,
  ]);
  check("AO2 the tile's name: the engine said (Motion control), else the run's model name", [it(ao.id).name, it(bare.id).name], ["Motion control", "HappyWan Reference-to-video"]);
  const tagged = FI.withByTags([it(ao.id), it(viaRow.id)], () => FI.byTagOf("daniel", "2026-12-17T11:15:00.000Z"));
  check("AO2 withByTags: the MCP mark and the tooltip's words (outside / a connector run)", tagged.map((x) => [x.by?.mark, x.by?.tip]), [
    ["mcp", "By daniel · 17 Dec · made outside the app, added through MCP"], ["mcp", "By daniel · 17 Dec · through MCP"],
  ]);
  const html = renderToStaticMarkup(h(FeedGrid, { sections: sectionsOf(tagged, "all", NOW), shape: "rows", size: 2 }));
  check("AO2 the tile draws the MCP mark first in Saved's tag", [count(html, '<span class="mcp" data-mark="mcp">MCP</span><span class="nm">daniel</span>')], [2]);
}

// ── AO3 (2026-12-18): a connector run that reproduces a custom engine (run's source + recipe on params.via) shows as
//    an outside row does: Side by side = that exact original, the tile named by the engine, Details "<engine> · MCP" ──
{
  const FI = await import("@/components/feed/feedItems");
  const REEL = `${S}/trends/media/-1004285810078_8826.mp4`;
  const RUN = "a0a0a0a0-0000-4000-8000-0000000000a3";
  const sent = { reference_videos: [`${S}/uploads/${USER}/reel-faceMarks-1.mp4`], reference_images: [`${S}/characters/${USER}/c/face.jpg`], duration: 14 };
  const stamp = { workflow: { runId: RUN, stepId: "a0a0a0a0-0000-4000-8000-0000000000b3", key: "run", final: true } };
  const runP = { run: { model: "alibaba/happywan/reference-to-video", name: "HappyWan Reference-to-video", kind: "video", inputs: sent, sent } };
  const told = row("a0a0a0a0-0000-4000-8000-0000000000c3", 100, { ...stamp, ...runP, via: { ...VIA("Agent"), source: REEL, recipe: "Motion control" } }, { mode: "model", model: "atlas" });
  const plain = row("a0a0a0a0-0000-4000-8000-0000000000c4", 90, { ...stamp, ...runP, via: VIA("Agent") }, { mode: "model", model: "atlas" });
  const runs = new Map([[RUN, { parent: null, workflowId: null, slug: null, name: "HappyWan Reference-to-video", from: null }]]);
  check("AO3 mcpOf: a connector run's recipe and source (via.recipe, via.source); none told → null as before", [FI.mcpOf(told.params), FI.mcpOf(plain.params)], [
    { token: "Agent", outside: false, engine: "Motion control", source: REEL }, { token: "Agent", outside: false, engine: null, source: null },
  ]);
  const items = FI.feedItemsOf([told, plain], runs);
  const it = (id: string) => items.find((x) => x.job.id === id)!;
  check("AO3 the told run: named by the engine, its original exact; the plain run: its model's name, no original", [it(told.id).name, it(told.id).from, it(plain.id).name, it(plain.id).from ?? null], [
    "Motion control", { url: REEL, video: true, label: "Original", meta: "The reel it was made from", exact: true }, "HappyWan Reference-to-video", null,
  ]);
  const made = (id: string) => FI.infoOf(it(id)).find((r) => r.label === "Made");
  check("AO3 Details' Made row: \"Motion control · MCP\" for the told run, \"MCP\" for the plain one", [made(told.id)?.value, made(plain.id)?.value, made(told.id)?.title], [
    "Motion control · MCP", "MCP", "Run through the connector (MCP) · token Agent",
  ]);
  const lb = FI.lightboxItemOf(it(told.id));
  check("AO3 Side by side's Original = the reel told, not the request's control video", [lb.sources.find((x) => x.original)?.url], [REEL]);
}

console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
