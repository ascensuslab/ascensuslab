// The Agent tab golden (Hairline A1, 2026-10-12 — round 7 CHANGES §4–§6, the phone package §2–§3): offline (fetch
// blocked), no browser; the cards and the templates rendered to a string (react-dom/server — effects never run):
//   A  the copy tables (the board's columns + hints, the decision columns + their empty lines, the bulk buttons, the
//      Results actions, the rank instruction) — verbatim
//   B  the thread card: waiting (kind, title, "Waiting for you", the rv_ chip, Open, the pairs + "+N more clips", the foot
//      with the counts, the estimate and the legend; a rejected pair greyed) · compact (marked "Marked · 1 yes", done
//      "Done · run fde5" with the id mono, "2 failed" red) · the phone's stacked header + the 44 px row
//   C  the board card: kind · id, the sub-line, the foot (status · cost · when), "Open the plan", no cost on Sources,
//      queued "run fde5 · 1 of 2 finished" + "$0.60 so far"
//   D  each template's frame strings: Plan (columns + counts, Approve all only while unlocked, Approve / Reject arias,
//      the outfit radiogroup, Own clothes, the Library tile, the flag, the length) · Sources (Use all, Done + its tooltip,
//      ▶ views, Open {id} big) · Results (groups, Pick / No, the failed card + error, "this photo will keep failing") ·
//      Compare (After for all, Before / After / Neither arias) · Custom (rank badges, the arias, Note to the agent,
//      Clear ranking)
//   E  the decision moves as drawn: an item renders in the column of its mark; a cleared mark → back in the first
//   F  the zero rule on the primary (the counts' labels), the thread's entries in time order + the queue / send events,
//      the phone's segments ("To mark 5 · Approved 10 · Rejected 1")
//   G  the desktop thread = ONE centered column (Daniel 2026-10-12 23:45: the 200 px gutter layout rejected): day labels with
//      their hairline, per entry a header (avatar · name · time) over the body; events = the time only
//   R  R1 (2026-10-15, the in-app agent retired): the tab is the reviews thread — no composer, no turns, no attachments,
//      no conversation menu; the empty tab says "No reviews yet" and points at Connect (the A3 sections H / I went with it)
//   npm run agent:ui-golden        exit 0 = all passed; otherwise the failures, exit 1
import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.fetch = (async (input: RequestInfo | URL) => {
  throw new Error(`agent ui golden is offline: fetch ${String(input)}`);
}) as typeof fetch;

const L = await import("@/lib/reviews/logic");
const CardsMod = await import("@/components/agent/Cards");
const TplMod = await import("@/components/agent/templates");
const TabMod = await import("@/components/agent/AgentTab");

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const named = <T,>(m: unknown, k: string): T => {
  const o = m as Record<string, unknown>;
  return (o[k] ?? (o.default as Record<string, unknown> | undefined)?.[k]) as T;
};
type Comp = (p: Any) => ReactElement | null;
const ThreadCard = named<Comp>(CardsMod, "ThreadCard");
const BoardCard = named<Comp>(CardsMod, "BoardCard");
const PlanBoard = named<Comp>(TplMod, "PlanBoard");
const SourcesBoard = named<Comp>(TplMod, "SourcesBoard");
const ResultsBoard = named<Comp>(TplMod, "ResultsBoard");
const CompareBoard = named<Comp>(TplMod, "CompareBoard");
const CustomList = named<Comp>(TplMod, "CustomList");
const segmentsOf = named<(r: Any) => Any[]>(TplMod, "segmentsOf");
const threadEntries = named<(r: Any[]) => Any[]>(TabMod, "threadEntries");
const Thread = named<Comp>(TabMod, "Thread");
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

// ── B. the thread card ───────────────────────────────────────────────────────────────────────────────────────────────
{
  const w = html(h(ThreadCard, { r: plan, names }));
  const t = plain(w);
  check("B waiting: section aria \"Plan 3\", kind, title, Waiting for you, the rv_ chip, Open", /aria-label="Plan 3"/.test(w) && /Plan Plan 3 · 7 clips for Elena/.test(t) && /Waiting for you rv_3c1a Open/.test(t) && /title="Copy the review id"/.test(w), t);
  check("B waiting: the sub-line with the avatar (character · model · the settings)", /Elena\/Valentine · Wan 3\.0 · one call · 480p/.test(t) && /<img src="https:\/\/storage\.realstagram\.ai\/a\.png"/.test(w));
  check("B waiting: 5 pairs + \"+2 more clips\"; captions id · what goes with it", (w.match(/class="ag-pair( rejected)?"/g) ?? []).length === 5 && /\+2 more clips/.test(t) && /069f · Outfit 0/.test(t) && /239d · picture · own clothes/.test(t), t);
  check("B waiting: a rejected pair greyed in place, its caption \"rejected\" + tooltip", /class="ag-pair rejected"[^>]*title="c3f8 · counter · rejected"/.test(w) && /c3f8 · rejected/.test(t));
  check("B waiting: the clip's play triangle + length", /class="len">0:15</.test(w) && /class="play"/.test(w));
  check("B waiting: the foot — 2 approved (ink) · 1 rejected · 4 to mark · ≈ $… for the approved + the legend", /<b>2 approved<\/b> · 1 rejected · 4 to mark · ≈ \$1\.\d\d for the approved/.test(w) && /Clip on the left, what goes with it on the right/.test(t), t);
  const done = html(h(ThreadCard, { r: { ...plan, status: "done", run_ids: [RUN], locked_at: "x" }, names }));
  check("B compact done: \"Done · run fde5\" with the id mono, the whole header one link", /Done · run <span class="ag-mono">fde5<\/span>/.test(done) && /<a class="head" href="\/agent\/reviews\//.test(done) && !/ag-chip/.test(done), done);
  const marked = html(h(ThreadCard, { r: { ...results, status: "marked", locked_at: "x" }, names }));
  check("B compact marked results: \"Marked · 1 yes\", \"4 pictures · 2 finished · 2 failed · $19.84\" (2 failed red), Failed tiles", /Marked · 1 yes/.test(marked) && /4 pictures · 2 finished · <span class="ag-red">2 failed<\/span> · \$19\.84/.test(marked) && (marked.match(/class="lab">Failed</g) ?? []).length === 2, plain(marked));
  const ph = html(h(ThreadCard, { r: plan, names, phone: true }));
  check("B phone: the stacked header (kind + state / title / sub), the id chip + Open in their own row", /class="l1"><span class="ag-kind">Plan<\/span><span class="ag-state wait">Waiting for you/.test(ph) && /class="ag-pact"/.test(ph) && (ph.match(/class="ag-pair( rejected)?"/g) ?? []).length === 3);
}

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

// ── F. the zero rule, the thread's entries, the phone's segments ──────────────────────────────────────────────────────
{
  check("F the primary is never a zero: Queue · Use these · Send picks · Send rankings", ["plan", "sources", "results"].every((k) => !/\b0\b|\$0/.test(L.primaryOf({ kind: k, items: k === "results" ? resultsItems : [], decisions: { items: {}, settings_changes: {} }, status: "waiting", locked_at: null, settings: {} } as Any).label)));
  const t0 = "2026-10-12T13:54:00.000Z";
  const a = { ...plan, created_at: t0, status: "queued", locked_at: "2026-10-12T14:00:00.000Z", run_ids: [RUN], decisions: { ...plan.decisions, queued_keys: ["069f", "239d"] } };
  const b = { ...results, created_at: "2026-10-12T14:30:00.000Z", created_by: "app", status: "marked", locked_at: "2026-10-12T14:40:00.000Z" };
  const e = threadEntries([b, a]);
  check("F the thread: reviews in time order + the agent-less events (queued with its run, sent with its picks)", eq(e.map((x) => [x.kind, x.at]), [["review", t0], ["event", "2026-10-12T14:00:00.000Z"], ["review", "2026-10-12T14:30:00.000Z"], ["event", "2026-10-12T14:40:00.000Z"]]) &&
    e[1].text === "Plan 3 queued · run fde5 · 2 items" && e[3].text === "Results 2 sent to the agent · 1 pick" && e[2].author === "app", e);
  const big = { ...plan, items: Array.from({ length: 16 }, (_, i) => ({ ...planItems[i % 7], key: `k${i}` })), decisions: { items: Object.fromEntries([...Array.from({ length: 10 }, (_, i) => [`k${i}`, { decision: "approved" }]), ["k10", { decision: "rejected" }]]), settings_changes: {} } };
  check("F the phone's segments: To mark 5 · Approved 10 · Rejected 1 (counts over every item)", eq(segmentsOf(big).map((s) => `${s.label} ${s.count}`), ["To mark 5", "Approved 10", "Rejected 1"]));
  check("F Custom has no segments (rows)", segmentsOf({ ...plan, kind: "custom" }).length === 0);
}

// ── G. the desktop thread: a centered column ─────────────────────────────────────────────────────────────────────────
{
  const t0 = new Date().toISOString();
  const a = { ...plan, created_at: t0, note: "Plan 3 is ready. Nothing is queued until you press Queue.", status: "queued", locked_at: new Date().toISOString(), run_ids: [RUN], decisions: { ...plan.decisions, queued_keys: ["069f"] } };
  const m = html(h(Thread, { entries: threadEntries([a]), names, phone: false }));
  check("G no gutter, no 200 px grid: the column holds day labels + entries", !/ag-gut|ag-row|ag-body/.test(m) && /<div class="ag-thread" aria-label="Thread"><div class="in"><div class="ag-pday">Today<\/div>/.test(m), m.slice(0, 300));
  check("G an agent entry: header (sparkle avatar · Agent · time) over the note + the card", /<div class="ag-entry"><div class="ag-phead"><span class="ag-av agent">[\s\S]*?<\/span><b>Agent<\/b><span class="t">\d\d:\d\d<\/span><\/div><div class="ag-pbody"><p class="ag-text">/.test(m) && /<section class="ag-card"/.test(m));
  check("G an event: the time only (no avatar, no name), the 12.5 mute line", /<div class="ag-entry" data-event="[^"]+"><div class="ag-phead"><span class="t">\d\d:\d\d<\/span><\/div><div class="ag-pbody"><p class="ag-ev">/.test(m));
}

// ── R. R1 (2026-10-15): the in-app agent retired — the tab is the reviews thread ─────────────────────────────────────
{
  const t0 = new Date().toISOString();
  const a = { ...plan, created_at: t0, note: "Plan 3 is ready.", status: "waiting" };
  const m = html(h(Thread, { entries: threadEntries([a]), names, phone: false }));
  const pm = html(h(Thread, { entries: threadEntries([a]), names, phone: true }));
  check("R the tab exports no Composer, no turn parts; threadEntries takes the reviews alone", !("Composer" in (TabMod as Any)) && !("Composer" in ((TabMod as Any).default ?? {})) && threadEntries.length === 1);
  check("R the thread (desktop + phone): no field, no Send / Stop, no attach, no owner's entry, no tool / working / cost line",
    [m, pm].every((x) => !/<textarea|data-composer|data-send|data-stop|data-attach|ag-you|data-tool|data-working|data-cost|ag-convmenu/.test(x)), m.slice(0, 300));
  check("R the empty tab's words: \"No reviews yet\" + Connect Claude (no \"Ask the agent anything\")", L.REVIEW_COPY.empty === "No reviews yet" &&
    L.REVIEW_COPY.emptySub === "Connect Claude, then ask in your chat. What it wants you to look at lands here as a review.");
}

console.log(`\n${pass}/${pass + fails.length} passed`);
if (fails.length) {
  console.log(`FAILURES:\n- ${fails.join("\n- ")}`);
  process.exit(1);
}
