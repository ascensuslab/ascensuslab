// The reviews UI golden (was agent-ui-golden — Hairline A1, 2026-10-12, round 7 CHANGES §4–§6, the phone package §2–§3;
// R2, 2026-10-17: the Agent tab went — the reviews board is /reviews, an opened review /reviews/<id>, Connect is the
// "Claude connector" box on Costs): offline (fetch blocked), no browser; the board, the cards, the templates and the
// connector box rendered to a string (react-dom/server — effects never run):
//   A  the copy tables (the board's columns + hints, the decision columns + their empty lines, the bulk buttons, the
//      Results actions, the rank instruction) — verbatim
//   C  the board card: kind · id, the sub-line, the foot (status · cost · when), "Open the plan", no cost on Sources,
//      queued "run fde5 · 1 of 2 finished" + "$0.60 so far"; it opens /reviews/<id>
//   D  each template's frame strings: Plan (columns + counts, Approve all only while unlocked, Approve / Reject arias,
//      the outfit radiogroup, Own clothes, the Library tile, the flag, the length) · Sources (Use all, Done + its tooltip,
//      ▶ views, Open {id} big) · Results (groups, Pick / No, the failed card + error, "this photo will keep failing") ·
//      Compare (After for all, Before / After / Neither arias) · Custom (rank badges, the arias, Note to the agent,
//      Clear ranking)
//   E  the decision moves as drawn: an item renders in the column of its mark; a cleared mark → back in the first
//   F  the zero rule on the primary (the counts' labels), the phone's segments ("To mark 5 · Approved 10 · Rejected 1")
//   P  R2 the board page /reviews: "Reviews" + the meta + the filters, the four columns, the cards → /reviews/<id>; no
//      Thread, no switch, no Connect button; the empty board ("No reviews yet" + Connect → /settings#connect — ST1); the phone's
//      sections by state (no title row — the pushed strip carries it); the module exports no Thread / threadEntries
//   V  R2 the opened review: Back, "Reviews" and Esc go to /reviews (no /agent left in the page's source)
//   K  R2 the Claude connector box (Settings since ST1; Costs before): the title + Connected / Off, the four sections (Connector URL · How to
//      connect · Safety · Status) as the panel had them, the masked URL + New token, the switch, the cap, Revoke; no
//      token → Create connector URL; not set up → the words; the anchor id "connect"
// (the A1 sections B / G — the thread's cards and the thread — and R1's R went with the Agent tab's Thread)
//   npm run reviews:ui-golden        exit 0 = all passed; otherwise the failures, exit 1
import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.fetch = (async (input: RequestInfo | URL) => {
  throw new Error(`reviews ui golden is offline: fetch ${String(input)}`);
}) as typeof fetch;

const L = await import("@/lib/reviews/logic");
const CardsMod = await import("@/components/reviews/Cards");
const TplMod = await import("@/components/reviews/templates");
const BoardMod = await import("@/components/reviews/ReviewsBoard");
const ConnMod = await import("@/components/costs/ConnectPanel");

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const named = <T,>(m: unknown, k: string): T => {
  const o = m as Record<string, unknown>;
  return (o[k] ?? (o.default as Record<string, unknown> | undefined)?.[k]) as T;
};
type Comp = (p: Any) => ReactElement | null;
const BoardCard = named<Comp>(CardsMod, "BoardCard");
const PlanBoard = named<Comp>(TplMod, "PlanBoard");
const SourcesBoard = named<Comp>(TplMod, "SourcesBoard");
const ResultsBoard = named<Comp>(TplMod, "ResultsBoard");
const CompareBoard = named<Comp>(TplMod, "CompareBoard");
const CustomList = named<Comp>(TplMod, "CustomList");
const segmentsOf = named<(r: Any) => Any[]>(TplMod, "segmentsOf");
const ReviewsView = named<Comp>(BoardMod, "ReviewsView");
const ConnectBoxView = named<Comp>(ConnMod, "ConnectBoxView");
const LbMod = await import("@/components/lightbox/Lightbox");
const PlbMod = await import("@/components/lightbox/PhoneLightbox");
const unwrap = (m: Any): Comp => (typeof m === "function" ? m : typeof m.default === "function" ? m.default : m.default.default);
const Lightbox = unwrap(LbMod);
const PhoneLightbox = unwrap(PlbMod);

let pass = 0;
const fails: string[] = [];
function check(name: string, ok: boolean, detail: unknown = ""): void {
  const d = typeof detail === "string" ? detail : JSON.stringify(detail);
  if (ok) pass++;
  else fails.push(`${name}${d ? ` — ${d.slice(0, 500)}` : ""}`);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && d ? ` — ${d.slice(0, 500)}` : ""}`);
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const html = (el: ReactElement) => renderToStaticMarkup(el);
const plain = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
const S3 = "https://storage.realstagram.ai";
const ELENA = "22222222-2222-4222-8222-222222222222";
const RUN = "fde5da06-0000-4000-8000-000000000001";
const names: Any = { characters: { [ELENA]: { name: "Elena/Valentine", avatar: `${S3}/a.png` } }, workflows: { "builtin:video": "Video · Wan 3.0" }, runs: {} };

const PL = [["069f", "street", 14.5], ["239d", "café", 9.6], ["7b02", "sidewalk", 11.2], ["c3f8", "counter", 8.4], ["5e1d", "balcony", 12], ["a1f0", "mirror", 10.1], ["b27c", "bathroom", 13.3]] as const;
const outfit = (n: number) => ({ id: `o-${n}`, name: `Outfit ${n}`, url: `${S3}/w/${n}.jpeg` });
const planItems: Any[] = PL.map(([k, p, s], i) => ({
  key: k, label: `${k} · ${p}`, source: { kind: "clip", url: `${S3}/u/${k}.mp4`, poster: `${S3}/u/${k}.jpg`, seconds: s },
  ...(i === 1 ? { keep_own_clothes: true, outfit: null, companion: { url: `${S3}/c.png`, label: "frame" } } : { outfit: outfit(i) }),
  outfit_alternatives: [outfit(i + 10), outfit(i + 20)], ...(i === 3 ? { flag: "Two people in frame" } : {}),
  estimate_usd: s * 0.0612 + 0.007, choice: "approve",
}));
const base = (over: Any): Any => ({
  id: "3c1a0000-0000-4000-8000-000000000003", user_id: "u", number: 3, character_id: ELENA, workflow_id: "builtin:video", model: "Wan 3.0 · one call",
  settings: { fields: [{ key: "resolution", label: "Resolution", kind: "seg", options: ["480p", "720p", "1080p"], value: "480p" }] },
  decisions: { items: {}, settings_changes: {} }, status: "waiting", run_ids: [], note: null, created_by: "agent",
  created_at: new Date().toISOString(), updated_at: new Date().toISOString(), marked_at: null, locked_at: null, ...over,
});
const plan = base({ kind: "plan", title: "Plan 3 · 7 clips for Elena", items: planItems,
  decisions: { items: { "069f": { decision: "approved" }, "239d": { decision: "approved" }, c3f8: { decision: "rejected" } }, settings_changes: {} } });
const resultsItems: Any[] = [
  { key: "069f", label: "069f · street", source: { url: `${S3}/s1.jpg`, poster: `${S3}/s1.jpg` }, choice: "yes_no",
    outputs: [{ id: "41d2/p-001", url: `${S3}/g1.png`, status: "done", label: "before" }, { id: "41d2/p-002", url: `${S3}/g2.png`, status: "done", label: "corrected · 28 Sep sheet" }] },
  { key: "239d", label: "239d · café", source: { url: `${S3}/s2.jpg`, poster: `${S3}/s2.jpg` }, choice: "yes_no",
    outputs: [{ id: "41d2/p-003", url: null, status: "failed", error: "Content violates platform security policy and has been blocked" }, { id: "41d2/p-004", url: null, status: "failed", error: "declined by the moderation" }] },
];
const results = base({ id: "2d180000-0000-4000-8000-000000000002", kind: "results", number: 2, title: "Results 2 · run 41d2", model: "Qwen 2.1", items: resultsItems,
  settings: { fields: [{ key: "spent_usd", label: "Spent", kind: "value", value: 19.84 }] }, decisions: { items: { "41d2/p-001": { decision: "yes" } }, settings_changes: {} } });
const tp = (r: Any, over: Any = {}): Any => ({ r, locked: false, phone: false, col: "todo", mark: () => {}, openBig: () => {}, ...over });

// ── A. the copy ──────────────────────────────────────────────────────────────────────────────────────────────────────
check("A the board's columns + hints (CHANGES §4)", eq(L.BOARD_COLUMNS.map((c) => [c.label, c.hint]), [["Waiting for you", "the agent is blocked"], ["Queued", "runs going"], ["Marked", "the agent has your picks"], ["Done", null]]));
check("A Plan columns + empty lines (CHANGES §5)", eq(L.DECISION_COLUMNS.plan.map((c) => [c.label, c.empty]), [["To mark", "All marked."], ["Approved", "Nothing approved yet."], ["Rejected", "Nothing rejected."]]));
check("A Sources / Results / Compare columns + empty lines", eq(L.DECISION_COLUMNS.sources.map((c) => c.label), ["To look at", "Use", "Skip"]) && eq(L.DECISION_COLUMNS.results.map((c) => c.empty), ["All looked at.", "Nothing picked yet.", "Everything not picked ends up here."]) && eq(L.DECISION_COLUMNS.compare.map((c) => [c.label, c.empty]), [["To compare", "All compared."], ["Picked", "Nothing picked yet."], ["Neither", "Nothing here."]]));
check("A the bulk buttons: Approve all · Pick all (U10) · After for all; Results none", L.BULK_LABEL.plan === "Approve all" && L.BULK_LABEL.sources === "Pick all" && L.BULK_LABEL.compare === "After for all" && !L.BULK_LABEL.results);
check("A U10 Sources: the filter All · Picked · Skipped + its empty lines; the tile words; \"3 picked · 27 not\", nothing at 0", eq(L.SOURCES_FILTERS.map((f) => [f.label, f.empty]), [["All", "No reels."], ["Picked", "Nothing picked yet."], ["Skipped", "Nothing skipped."]]) && eq(L.SOURCES_STATE, { todo: "", yes: "Picked", no: "Skipped" }) && L.sourcesCountLine(3, 30) === "3 picked · 27 not" && L.sourcesCountLine(0, 30) === "");
check("A the Results actions in order", eq(L.RESULTS_ACTIONS, ["Download", "Make carousels", "Upscale", "Redo the rest"]));
check("A the rank instruction + Clear ranking + the frame words", L.RANK_INSTRUCTION === "Click in order: first click is 1, the best. Click again to clear." && L.CLEAR_RANKING === "Clear ranking" && L.REVIEW_COPY.backTitle === "Back (esc)" && L.REVIEW_COPY.crumb === "Reviews" && L.REVIEW_COPY.sent === "Sent to the agent");
check("A no composer copy (R1: the chat is retired) + the legend", !("composerPlaceholder" in L.REVIEW_COPY) && !("keyHint" in L.REVIEW_COPY) && L.REVIEW_COPY.legend === "Clip on the left, what goes with it on the right");
check("A the title row meta: zeros left out", eq(L.tabMeta([{ status: "waiting" }, { status: "queued" }, { status: "done" }] as Any), { total: "3 reviews", waiting: "1 waiting for you", running: "1 running" }) && eq(L.tabMeta([{ status: "done" }] as Any), { total: "1 review", waiting: null, running: null }));
check("A ids set in mono in text (fde5, fde5/c-005, rv_3c1a; not 'cafe' / '2026')", eq(L.idParts("Run fde5 settled; fde5/c-005 and rv_3c1a, cafe 2026").filter((p) => p.id).map((p) => p.t), ["fde5", "fde5/c-005", "rv_3c1a"]));

// ── C. the board card ────────────────────────────────────────────────────────────────────────────────────────────────
{
  const now = new Date();
  const b = plain(html(h(BoardCard, { r: plan, names, now })));
  check("C kind · id, title, sub-line, the foot (status · ≈ cost · when), Open the plan", /^Plan rv_3c1a Plan 3 · 7 clips for Elena Elena\/Valentine · Wan 3\.0 · one call 2 approved · 1 rejected · 4 to mark ≈ \$1\.\d\d \d\d:\d\d Open the plan$/.test(b), b);
  const src = base({ kind: "sources", number: 2, title: "Sources 2 · @chxrryxft", model: null, workflow_id: null, items: [{ key: "a", label: "069f", source: { url: `${S3}/v.mp4`, poster: `${S3}/v.jpg` }, choice: "use" }], decisions: { items: { a: { decision: "use" } }, settings_changes: {} }, status: "done", locked_at: "x" });
  const sb = html(h(BoardCard, { r: src, names, now }));
  check("C a free review prints no cost (Sources); its status \"1 of 1 used\"", !/class="c"/.test(sb) && /1 of 1 used/.test(plain(sb)), plain(sb));
  const q = { ...plan, status: "queued", run_ids: [RUN], locked_at: "x" };
  const qb = html(h(BoardCard, { r: q, names: { ...names, runs: { [RUN]: { id: RUN, status: "running", parentRunId: null, items: 2, itemsDone: 1, paidUsd: 0.6, estimatedUsd: 1.4 } } }, now }));
  check("C queued: \"run fde5 · 1 of 2 finished\", \"$0.60 so far\", running tiles, no bar", /run <\/span><span class="ag-mono">fde5<\/span><span> · 1 of 2 finished/.test(qb) && /\$0\.60 so far/.test(qb) && /class="tl[^"]* run/.test(qb) && !/Open the plan/.test(qb), plain(qb));
  check("C failed tiles on the board: greyed, no label", /class="tl failed"/.test(html(h(BoardCard, { r: results, names, now }))) && !/>Failed</.test(html(h(BoardCard, { r: results, names, now }))));
  check("C the other kinds' bar: Open the results / sources / compare / review", L.openWord("results") === "Open the results" && L.openWord("custom") === "Open the review");
  check("C when: today hh:mm · Yesterday · a weekday · a date", /^\d\d:\d\d$/.test(L.whenWord(new Date().toISOString())) && L.whenWord(new Date(Date.now() - 86_400_000).toISOString()) === "Yesterday");
}

// ── D. the templates' strings ────────────────────────────────────────────────────────────────────────────────────────
{
  const p = html(h(PlanBoard, tp(plan)));
  const t = plain(p);
  check("D plan: To mark 4 · Approved 2 · Rejected 1, Approve all, the Approved figure", /To mark 4 Approve all/.test(t) && /Approved 2 ≈ \$1\.\d\d/.test(t) && /Rejected 1/.test(t), t.slice(0, 200));
  check("D plan: Approve / Reject arias and tooltips per place", /title="Approve" aria-label="Approve Street"/.test(p) && /title="Reject" aria-label="Reject Street"/.test(p));
  check("D plan: the outfit radiogroup (aria-checked), Own clothes, the Library tile", /role="radiogroup" aria-label="Outfit for Street"/.test(p) && /aria-checked="true" class="o" title="Outfit 0"/.test(p) && /title="Own clothes"/.test(p) && /title="More from the Library" aria-label="Pick from the Library"/.test(p));
  check("D plan: own clothes with a companion picture shows it; the flag on the media; the length", /alt="frame"/.test(p) && /class="rv-flag">Two people in frame</.test(p) && /class="rv-len">0:15</.test(p));
  check("D plan: a rejected card's media + outfits greyed, the place at .5, its buttons live", /data-item="c3f8" data-col="no"><div class="rv-pair rv-no"/.test(p) && /class="place dim">Counter</.test(p));
  check("D plan: the id is Copy id (mono)", /class="rv-id" title="Copy the id"[^>]*>069f</.test(p));
  const locked = html(h(PlanBoard, tp({ ...plan, status: "queued", locked_at: "x" }, { locked: true })));
  check("D plan locked: no Approve all; the approved clips blurred while the run goes", !/Approve all/.test(locked) && /rv-media big run/.test(locked));
  const sources = base({ kind: "sources", title: "Sources 2 · @chxrryxft", items: [
    { key: "069f", label: "069f", source: { url: `${S3}/v.mp4`, poster: `${S3}/v.jpg`, seconds: 15, views: 2100000, handle: "@chxrryxft" }, done_for: [ELENA], choice: "use" },
    { key: "c3f8", label: "c3f8", source: { url: `${S3}/w.mp4`, poster: `${S3}/w.jpg` }, flag: "Two people in frame", choice: "use" }] });
  const s = html(h(SourcesBoard, { ...tp(sources), characterName: "Elena" }));
  check("D sources: Pick all; the Done badge + \"Already made for Elena\"; 2.1M views; ▶ 0:15; Open 069f big; Pick / Skip arias; the handle", /Pick all/.test(s) && /title="Already made for Elena"/.test(s) && />Done</.test(s) && /2\.1M views/.test(s) && /class="rv-play rest"[^]*?<i>0:15<\/i>/.test(s) && /title="Open 069f big"/.test(s) && /aria-label="Pick 069f"/.test(s) && /aria-label="Skip 069f"/.test(s) && /<b>@chxrryxft<\/b>/.test(s));
  check("D U10 sources: ONE grid (no columns), the filter All 2 · Picked · Skipped (no zero), no <video> at rest", /data-sources-grid/.test(s) && !/class="rv-col/.test(s) && /class="rv-sgrid"/.test(s) && /All<span class="n">2<\/span>/.test(s) && />Picked<\/button>/.test(s) && />Skipped<\/button>/.test(s) && !/<video/.test(s), plain(s).slice(0, 200));
  const marked = { ...sources, decisions: { items: { "069f": { decision: "use" }, c3f8: { decision: "skip" } }, settings_changes: {} } };
  const sm = html(h(SourcesBoard, { ...tp(marked), characterName: "Elena" }));
  check("D U10 sources: a pick — the ring class, the disc, \"Picked\"; a skip — dimmed class, the ✕ disc, \"Skipped\"; both stay in All", /class="rv-card rv-src yes" data-item="069f" data-col="yes" data-picked="true"/.test(sm) && /class="rv-pkd"/.test(sm) && /data-state="true">Picked</.test(sm) && /class="rv-card rv-src no" data-item="c3f8"/.test(sm) && /class="rv-skd"/.test(sm) && />Skipped</.test(sm) && /Picked<span class="n">1<\/span>/.test(sm));
  const onlyPicked = html(h(SourcesBoard, { ...tp(marked, { col: "yes" }), characterName: "Elena" }));
  check("D U10 sources: the Picked filter shows the pick only", /data-item="069f"/.test(onlyPicked) && !/data-item="c3f8"/.test(onlyPicked));
  const phoneS = html(h(SourcesBoard, { ...tp(sources, { phone: true }), characterName: "Elena" }));
  check("D U10 sources phone: two across, the ▶ is a tap-to-play button (Play 069f), still no <video> at rest", /rv-pcards two/.test(phoneS) && /aria-label="Play 069f"[^>]*data-play/.test(phoneS) && !/<video/.test(phoneS));
  check("D U10 sources phone: segments All 2 · Picked 1 · Skipped 1", eq(segmentsOf(marked).map((x: Any) => [x.label, x.count]), [["All", 2], ["Picked", 1], ["Skipped", 1]]));
  // the lightbox's review variant: Pick / Picked ✓ (aria-pressed), the keys with space, the panel's first row = label + handle, the strip rings the picks
  const AG = "https://ascensus-storage.adam-mgmt-pro.workers.dev";
  const lbItems = ["069f", "c3f8"].map((k) => ({ key: `${k}:source`, url: `${AG}/${k}.mp4`, video: true, ar: 9 / 16, ratio: "9:16", id: k, name: "@chxrryxft", sub: `${k} · street`, seconds: 12, sources: [], info: [], file: { type: "MP4" }, poster: `${AG}/${k}.jpg`, thumb: `${AG}/${k}.jpg` }));
  const pick = { picked: (k: string) => k === "c3f8:source", toggle: () => {} };
  const lb1 = html(h(Lightbox, { items: lbItems, openKey: "069f:source", onOpen: () => {}, variant: "review", pick }));
  const lb2 = html(h(Lightbox, { items: lbItems, openKey: "c3f8:source", onOpen: () => {}, variant: "review", pick }));
  check("D U10 lightbox review: \"Pick\" (not pressed) on an unpicked reel, \"Picked ✓\" (.on, pressed) on a picked one — top bar + panel row", /class="lb-btn lb-pick" title="Pick · space" aria-pressed="false" data-pick="true">Pick</.test(lb1) && /class="lb-btn lb-pick on" title="Pick · space" aria-pressed="true" data-pick="true">Picked ✓</.test(lb2) && /class="lb-pk on"[^>]*>Picked ✓</.test(lb2));
  check("D U10 lightbox review: the keys \"← → · space · i · esc\", no Side by side, the panel's first row = label + handle", /class="keys">← → · space · i · esc</.test(lb1) && !/data-sbs/.test(lb1) && /<span class="a">069f · street<\/span><span class="b">@chxrryxft<\/span>/.test(lb1));
  check("D U10 lightbox review: the strip rings the picked thumb (+ its check disc), not the other", /class="lb-th picked"[^]*?class="lb-pkd"/.test(lb1) && !/class="lb-th on picked"/.test(lb1));
  const plb = html(h(PhoneLightbox, { items: lbItems, index: 1, onOpen: () => {}, variant: "review", pick }));
  check("D U10 phone lightbox review: the action bar carries Picked ✓ + Details; the strip rings the pick", /data-pick-bar/.test(plb) && /Picked ✓/.test(plb) && /Details/.test(plb) && /class="plb-th on picked"/.test(plb));
  const r = html(h(ResultsBoard, tp(results)));
  const rt = plain(r);
  check("D results: To look at 1 · Picked 1 · Not picked 2, group headers id + place", /To look at 1/.test(rt) && /Picked 1/.test(rt) && /Not picked 2/.test(rt) && /069f Street/.test(rt) && /239d Café/.test(rt), rt.slice(0, 300));
  check("D results: Pick / No titles + arias, the source inset, the label line", /title="Pick" aria-label="Pick 41d2\/p-002"/.test(r) && /title="No" aria-label="No to 41d2\/p-002"/.test(r) && /class="rv-inset" title="Source"/.test(r) && /class="rv-olab">corrected · 28 Sep sheet</.test(r));
  check("D results: the failed card — Failed + the error, no buttons, \"This photo will keep failing.\"", /<b>Failed<\/b><span>Content violates platform security policy and has been blocked<\/span><span>This photo will keep failing\.<\/span>/.test(r) && !/aria-label="Pick 41d2\/p-003"/.test(r));
  const comp = base({ kind: "compare", title: "Compare 2 · before vs 28 Sep sheet", items: [0, 1].map((i) => ({ key: `k${i}`, label: `${["069f", "7b02"][i]} · street`, before: { id: `3c07/p-00${i}`, url: `${S3}/b${i}.png`, poster: `${S3}/b${i}.png`, label: "before" }, after: { id: `41d2/p-00${i}`, url: `${S3}/a${i}.png`, poster: `${S3}/a${i}.png`, label: "28 Sep sheet" }, choice: "pick_one" })),
    decisions: { items: { k1: { pick: "after" } }, settings_changes: {} } });
  const c = html(h(CompareBoard, tp(comp)));
  check("D compare: After for all; Before / After / Neither arias; the picked side ringed + badged, the other dimmed", /After for all/.test(c) && /aria-label="Before for 069f"/.test(c) && /aria-label="After for 069f"/.test(c) && /aria-label="Neither for 069f"/.test(c) && /class="rv-side dim" aria-pressed="false" aria-label="Before for 7b02"/.test(c) && /class="rv-side picked" aria-pressed="true"/.test(c) && /class="rv-badge"/.test(c));
  const cust = base({ kind: "custom", title: "Rank the outfits · 1 clip for Elena", items: [{ key: "069f", label: "069f · street", media: { url: `${S3}/v.mp4`, poster: `${S3}/v.jpg`, seconds: 15 }, options: [1, 2, 3, 4].map((n) => ({ id: `o${n}`, url: `${S3}/o${n}.jpg`, label: `Outfit ${n}` })), choice: "rank", note: true }],
    decisions: { items: { "069f": { rank: ["o3", "o1"] } }, settings_changes: {} } });
  const cu = html(h(CustomList, tp(cust)));
  check("D custom: rank badges in click order, rank 1 heavier ring, the arias, the unranked dimmed", /class="rv-copt rn"[^>]*aria-label="Outfit 1, ranked 2\. Click to clear"/.test(cu) && /class="rv-copt r1"[^>]*aria-label="Outfit 3, ranked 1\. Click to clear"/.test(cu) && /class="rv-copt dim"[^>]*aria-label="Rank Outfit 2"/.test(cu) && /class="rv-rank">1</.test(cu));
  check("D custom: the place, \"069f · 0:15\", Note to the agent, Clear ranking", /class="pl">Street</.test(cu) && /069f<\/button> · 0:15/.test(cu) && /placeholder="Note to the agent"/.test(cu) && /Clear ranking/.test(cu), plain(cu));
  check("D custom sent: Clear ranking hidden", !/Clear ranking/.test(html(h(CustomList, tp({ ...cust, status: "marked", locked_at: "x" }, { locked: true })))));
}

// ── E. the decision moves as drawn ───────────────────────────────────────────────────────────────────────────────────
{
  const at = (r: Any, key: string) => {
    const m = html(h(PlanBoard, tp(r)));
    for (const col of ["todo", "yes", "no"]) {
      const sec = m.split(`data-col="${col}"><div class="rv-ch">`)[1]?.split("</section>")[0] ?? "";
      if (sec.includes(`data-item="${key}"`)) return col;
    }
    return null;
  };
  const d0 = plan.decisions;
  const yes = { ...plan, decisions: { ...d0, items: { ...d0.items, "7b02": L.pressYesNo("plan", d0.items["7b02"], "yes") } } };
  const undo = { ...yes, decisions: { ...yes.decisions, items: { ...yes.decisions.items, "7b02": L.pressYesNo("plan", yes.decisions.items["7b02"], "yes") } } };
  const toNo = { ...plan, decisions: { ...d0, items: { ...d0.items, "069f": L.pressYesNo("plan", d0.items["069f"], "no") } } };
  check("E approve 7b02 → it renders in Approved; press again → back in To mark", at(plan, "7b02") === "todo" && at(yes, "7b02") === "yes" && at(undo, "7b02") === "todo");
  check("E reject an approved one → straight to Rejected (greyed, visible)", at(toNo, "069f") === "no");
  const all = { ...plan, decisions: { ...d0, items: { ...d0.items, ...L.bulkYes("plan", plan.items, d0) } } };
  check("E Approve all → To mark empty (\"All marked.\"), the rejected one stays rejected", /All marked\./.test(html(h(PlanBoard, tp(all)))) && at(all, "c3f8") === "no");
}

// ── F. the zero rule, the phone's segments ──────────────────────────────────────────────────────────────────────────
{
  check("F the primary is never a zero: Queue · Use these · Send picks · Send rankings", ["plan", "sources", "results"].every((k) => !/\b0\b|\$0/.test(L.primaryOf({ kind: k, items: k === "results" ? resultsItems : [], decisions: { items: {}, settings_changes: {} }, status: "waiting", locked_at: null, settings: {} } as Any).label)));
  const big = { ...plan, items: Array.from({ length: 16 }, (_, i) => ({ ...planItems[i % 7], key: `k${i}` })), decisions: { items: Object.fromEntries([...Array.from({ length: 10 }, (_, i) => [`k${i}`, { decision: "approved" }]), ["k10", { decision: "rejected" }]]), settings_changes: {} } };
  check("F the phone's segments: To mark 5 · Approved 10 · Rejected 1 (counts over every item)", eq(segmentsOf(big).map((s) => `${s.label} ${s.count}`), ["To mark 5", "Approved 10", "Rejected 1"]));
  check("F Custom has no segments (rows)", segmentsOf({ ...plan, kind: "custom" }).length === 0);
}

// ── P. R2: the board page /reviews ───────────────────────────────────────────────────────────────────────────────────
{
  const now = new Date().toISOString();
  const queued = { ...plan, id: "5e350000-0000-4000-8000-000000000005", number: 4, status: "queued", run_ids: [RUN], locked_at: now };
  const marked = { ...results, status: "marked", locked_at: now };
  const done = { ...plan, id: "7a110000-0000-4000-8000-000000000007", number: 1, status: "done", run_ids: [RUN], locked_at: now };
  const rows = [plan, queued, marked, done];
  const d = html(h(ReviewsView, { reviews: rows, names, phone: false }));
  const t = plain(d);
  check("P the title row: \"Reviews\" + \"4 reviews · 1 waiting for you · 1 running\" (the waiting count bold) + Any kind · Any character",
    /<div class="ag-title board"><h1>Reviews<\/h1><span class="ag-meta">4 reviews · <b>1 waiting for you<\/b> · 1 running<\/span>/.test(d) &&
    /data-filter="kind">Any kind/.test(d) && /data-filter="character">Any character/.test(d), d.slice(0, 400));
  check("P the board: Waiting for you · Queued · Marked · Done, a card in each, every card opens /reviews/<id>",
    eq(["waiting", "queued", "marked", "done"].map((c) => (d.split(`data-col="${c}"`)[1]?.split("</section>")[0]?.match(/class="ag-bcard"/g) ?? []).length), [1, 1, 1, 1]) &&
    eq([...d.matchAll(/href="([^"]+)"/g)].map((m) => m[1]), rows.map((r) => `/reviews/${r.id}`)), t.slice(0, 300));
  check("P no Thread, no Thread | Reviews switch, no Connect button, no /agent link",
    !/role="tablist"|ag-switch|ag-thread|data-connect|ag-status/.test(d) && !/\bThread\b/.test(t) && !/href="\/agent/.test(d));
  const empty = html(h(ReviewsView, { reviews: [], names, phone: false }));
  const link = empty.match(/<a [^>]*data-connect-link[^>]*>[\s\S]*?<\/a>/)?.[0] ?? "";
  // ST1 REPIN (2026-11-05): the Claude connector box moved to Settings — Connect → /settings#connect (was /credits#connect)
  check("P the empty board: \"No reviews yet\" + the line + Connect → /settings#connect (the box on Settings); no filters",
    /<h2>No reviews yet<\/h2><p>Connect Claude, then ask in your chat\. What it wants you to look at lands here as a review\.<\/p>/.test(empty) &&
    /href="\/settings#connect"/.test(link) && /<span class="lbl">Connect<\/span>/.test(link) && !/data-filter/.test(empty) && /0 reviews/.test(plain(empty)), empty.slice(0, 500));
  check("P not read yet: the title row only (no board, no empty words); a failed read shows its words",
    !/ag-board|data-empty/.test(html(h(ReviewsView, { reviews: null, names, phone: false }))) &&
    /<p>Could not read the reviews<\/p>/.test(html(h(ReviewsView, { reviews: null, names, phone: false, error: "Could not read the reviews" }))));
  const f = html(h(ReviewsView, { reviews: rows, names, phone: false, kind: "results" }));
  check("P a filter: Any kind → Results keeps the Results card only, the button says Results",
    (f.match(/class="ag-bcard"/g) ?? []).length === 1 && /data-filter="kind">Results/.test(f) && f.includes(`/reviews/${results.id}`));
  const ph = html(h(ReviewsView, { reviews: rows, names, phone: true }));
  check("P the phone: no title row (the pushed strip carries \"Reviews\"), the filters, four sections by state, one scroller",
    !/ag-title/.test(ph) && /<div class="ag-plist"><div class="ag-pfilters">/.test(ph) && (ph.match(/class="ag-psec /g) ?? []).length === 4 && (ph.match(/class="ag-bcard"/g) ?? []).length === 4);
  check("P the module: the board + its view, no Thread / threadEntries / Composer (the Agent tab's parts went)",
    typeof named(BoardMod, "Board") === "function" && typeof ReviewsView === "function" &&
    !["Thread", "threadEntries", "Composer", "ConnectButton"].some((k) => k in (BoardMod as Any) || k in (((BoardMod as Any).default ?? {}) as Any)));
}

// ── V. R2: the opened review goes back to /reviews ───────────────────────────────────────────────────────────────────
{
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../src/components/reviews/ReviewPage.tsx", import.meta.url), "utf8");
  check("V the URLs: REVIEWS_HREF /reviews, reviewHref → /reviews/<id>, CONNECT_HREF /settings#connect (ST1 REPIN)",
    named<string>(CardsMod, "REVIEWS_HREF") === "/reviews" && named<(r: Any) => string>(CardsMod, "reviewHref")({ id: "abc" }) === "/reviews/abc" && named<string>(CardsMod, "CONNECT_HREF") === "/settings#connect");
  check("V the review page: Back, the \"Reviews\" crumb, \"No such review\" and Esc all go to REVIEWS_HREF; no /agent left; no ?from=thread",
    !/\/agent/.test(src.replace(/^\s*\/\/.*$/gm, "")) && !/from"?\)? === "thread"/.test(src) && /const backHref = REVIEWS_HREF;/.test(src) && (src.match(/href=\{REVIEWS_HREF\}/g) ?? []).length === 2 && /router\.push\(backHref\)/.test(src));
}

// ── K. R2: the Claude connector box (on Settings since ST1, 2026-11-05) ─────────────────────────────────────────────────────────────────────
{
  const tok = (over: Any = {}): Any => ({ id: "t1", name: "Claude", hint: "rs_ab12…wxyz", createdAt: "2026-10-02T10:00:00.000Z", lastUsedAt: null, dailyUsdCap: 5, maxInFlight: 3, paused: false, spentTodayUsd: 1.2, ...over });
  const box = (st: Any, notSetUp: string | null = null) => html(h(ConnectBoxView, { st, notSetUp, take: () => {} }));
  const on = box({ tokens: [tok()], inFlight: 1 });
  const t = plain(on);
  check("K the title row: \"Claude connector\" + Connected", /<div class="cn-head"><span class="st-ch">Claude connector<\/span><span class="cn-word on" data-connect-word="connected">Connected<\/span><\/div>/.test(on), on.slice(0, 300));
  check("K the four sections as the panel had them: Connector URL · How to connect · Safety · Status",
    eq([...on.matchAll(/data-agent-box="(\w+)"><span class="l">([^<]+)</g)].map((m) => [m[1], m[2]]), [["url", "Connector URL"], ["howto", "How to connect"], ["safety", "Safety"], ["status", "Status"]]));
  check("K a live token: the masked URL + New token, never the full URL; the claude mcp add line with the placeholder",
    /data-agent-url-masked="true">…\/api\/mcp\/rs_ab12…wxyz</.test(on) && /data-agent-rotate="true">New token</.test(on) && !/data-agent-url="true"/.test(on) &&
    on.includes("claude mcp add --transport http realstagram &lt;your connector URL&gt;"), t.slice(0, 400));
  check("K Safety: the switch on (aria-checked), the daily cap 5, jobs in flight 3; Status: Today's spend $1.20 of $5.00 · In flight 1 of 3; Revoke",
    /role="switch" aria-checked="true" aria-label="Agent on" class="cn-tog on"/.test(on) && /aria-label="Daily cap in dollars \(empty = no cap\)" placeholder="none" value="5"/.test(on) &&
    /value="3"/.test(on) && /Today's spend \$1\.20 of \$5\.00/.test(t) && /In flight 1 of 3/.test(t) && /data-agent-revoke="true">Revoke</.test(on), t);
  const off = box({ tokens: [tok({ paused: true })], inFlight: 0 });
  check("K switched off: the title says Off, the switch unchecked, \"Agent off\"", /data-connect-word="off">Off</.test(off) && /aria-checked="false"/.test(off) && /Agent off/.test(plain(off)));
  const two = box({ tokens: [tok({ id: "t0" }), tok()], inFlight: 0 });
  check("K an older URL: \"An older connector URL still works. Revoke it\"", /An older connector URL still works\. Revoke it/.test(plain(two)));
  const none = box({ tokens: [], inFlight: 0 });
  check("K no token: no state word, \"No connector yet…\" + Create connector URL, the switch and the cap disabled",
    !/data-connect-word/.test(none) && /No connector yet\. Make one, then add it to Claude\./.test(plain(none)) && /data-agent-create="true">Create connector URL</.test(none) && /disabled="" data-agent-switch/.test(none));
  check("K not read yet: Loading…; not set up: the route's words", /Loading…/.test(plain(box(null))) && /data-agent-not-set-up="true">Run phase-ak first\.</.test(box({ tokens: [], inFlight: 0 }, "Run phase-ak first.")));
  check("K the anchor: the box carries id \"connect\" (/settings#connect); ConnectBox + useConnection exported; no ConnectButton",
    named<string>(ConnMod, "CONNECT_ANCHOR") === "connect" && typeof named(ConnMod, "ConnectBox") === "function" && typeof named(ConnMod, "useConnection") === "function" && !("ConnectButton" in (ConnMod as Any)));
}

console.log(`\n${pass}/${pass + fails.length} passed`);
if (fails.length) {
  console.log(`FAILURES:\n- ${fails.join("\n- ")}`);
  process.exit(1);
}
