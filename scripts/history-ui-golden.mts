// History UI golden — sent + notes (2026-10-06, opus5-changes/2026-10-07-models/g-sent-notes; the designer's round 4
// "History (small)" + "Job notes"): offline, no network, no browser. The filter seg (All · Images · Video · Sent ·
// Failed), matchesGenFilter / applyGenFilter on "sent" (the .not on the rich tries, the fallback's shape), then the
// pieces rendered to a string (react-dom/server — what a page paints first): the tile's "↗ sent" chip and its title
// (a plain row, an upscale under its badge, a carousel on its first cell), the side panel (the sent line, "Mark sent" /
// "Unmark" on done rows only — a carousel's done slides —, the Why fold under the prompt), the lightbox rail (the fold
// after the shipped prompt; model runs: no "why" meta row any more), WhyFold closed / open / absent.
// RB1 (2026-10-07): a workflow's raw `model` row (a Wan 3.0 video about Aria, sent by the agent, its note in
// params.run.note): the filters, the tile's chip and title, the panel's sent line + Unmark + the Why fold, the lightbox
// rail's fold after the shipped-prompt box, its "workflow run" line and who; the tile's money on the key.
//   npm run history:ui-golden        (exit 0 = N/N OK)
process.env.TZ = "UTC"; // the chip's "26 Sep 18:52" is the viewer's local time: pinned for the golden
import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { applyGenFilter, type GenFilter, type GenRow } from "@/components/history/useHistoryData";
import { GenRail, HistTile, LightboxRail, SentChip, matchesGenFilter } from "@/components/history/GenerationsScope";
import { FILTERS } from "@/components/history/HistoryNext";
import { WhyFold } from "@/components/studio/RailBits";
import { groupCarousels } from "@/components/carousel/carouselJobs";
import { jobNotes, type SentMark } from "@/lib/jobNotes";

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
const at = (html: string, needle: string) => html.indexOf(needle);
const router = { push: () => {}, replace: () => {}, refresh: () => {}, prefetch: () => {}, back: () => {}, forward: () => {} } as unknown as AppRouterInstance;
const withRouter = (el: ReactElement) => h(AppRouterContext.Provider, { value: router }, el);

// ── fixtures ────────────────────────────────────────────────────────────────────────────────────────────────────
const S = "https://storage.realstagram.ai";
const USER = "9834611f-1c9d-4374-b6cb-e2c761cec2c4";
const gid = (n: number) => `6e0f5c2a-aaaa-4bbb-8ccc-${String(n).padStart(12, "0")}`;
const AGENT_MARK: SentMark = { at: "2026-09-26T18:52:00.000Z", by: "agent", name: "mac" };
const USER_MARK: SentMark = { at: "2026-10-06T09:05:00.000Z", by: "user", name: "daniel" };
const VIA = { token: "tok-mac", tokenName: "mac", at: "2026-09-26T18:40:00.000Z" };
const wanParams = (over: Record<string, unknown> = {}) => ({
  wan: true,
  atlasUsd: 0.31,
  prompt: "@Video1 the woman becomes @Image1 …",
  settings: { resolution: "480p", duration: 5, ratio: "adaptive" },
  job: {
    clip: { url: `${S}/uploads/${USER}/c-014.mp4`, name: "c-014.mp4" },
    goal: "she waves at the end",
    user: "soft natural daylight",
    characters: [{ name: "Aria", gender: "woman", face: { url: `${S}/characters/${USER}/aria/face.jpg` }, outfit: { url: `${S}/wardrobe/${USER}/outfit/gym.jpg`, name: "gym top" } }],
  },
  ...over,
});
const row = (n: number, params: Record<string, unknown>, over: Partial<GenRow> = {}): GenRow => ({
  id: gid(n),
  status: "completed",
  model: "wan3",
  mode: "video",
  sampler_backend: null,
  prompt: "[video] Aria in c-014",
  params,
  image_urls: [`${S}/generations/${USER}/${gid(n)}/output_0.mp4`],
  error: null,
  created_at: "2026-10-06T10:00:00.000Z",
  completed_at: "2026-10-06T10:02:00.000Z",
  ...over,
});
const sentAgent = row(1, wanParams({ via: VIA, sent: AGENT_MARK, note: "Adam: redo c-014 with the gym top, keep her hands" }));
const sentUser = row(2, wanParams({ sent: USER_MARK }));
const plain = row(3, wanParams());
const running = row(4, wanParams(), { status: "processing", image_urls: null, completed_at: null });
const failed = row(5, wanParams(), { status: "failed", image_urls: null, error: "the model refused" });
const upSent = row(6, { upscale: { resolution: "1080p", fps: 60, sourceId: null, sourceUrl: `${S}/uploads/${USER}/v.mp4`, sourceSeconds: 8, usdPerSecond: 0.003 }, atlasUsd: 0.024, sent: USER_MARK }, { mode: "upscale", model: null, prompt: "[upscale]" });
const swap = row(7, { swap: { batch: 1, seed: 7 } }, { mode: "swap", model: "qwen", prompt: "she in the red dress", image_urls: [`${S}/generations/${USER}/${gid(7)}/output_0.png`] });
const CID = "ca000000-0000-4000-8000-000000000001";
const slide = (n: number, idx: number, over: Record<string, unknown> = {}, rowOver: Partial<GenRow> = {}): GenRow =>
  row(n, {
    carousel: { id: CID, idx, of: 2, style: "moment", n: idx, plan: { styles: ["moment"], perStyle: 2 }, photoUrl: `${S}/uploads/${USER}/p.jpg`, characterName: "Elena", faceAssetId: null, faceVisible: "full", shot: "half body", sentence: `pose ${idx}`, useRef: true, retried: 0 },
    atlasUsd: 0.028,
    ...over,
  }, { mode: "carousel", model: "nano-banana-2", prompt: `[carousel] ${idx}`, image_urls: [`${S}/generations/${USER}/${gid(n)}/output_0.jpg`], ...rowOver });
const s1 = slide(11, 1);
const s2 = slide(12, 2, { sent: AGENT_MARK });

// ── the filter seg and the query ─────────────────────────────────────────────────────────────────────────────────
check("the seg: All · Images · Video · Sent · Failed (the designer's order)", FILTERS.map((f) => `${f.value}:${f.label}`), [
  "all:All", "images:Images", "video:Video", "sent:Sent", "failed:Failed",
]);
const f = (r: GenRow, x: GenFilter) => matchesGenFilter(r, x);
check("matchesGenFilter sent: the marked rows only (a bad mark is no mark)", [sentAgent, sentUser, plain, running, failed, upSent, row(8, wanParams({ sent: { at: "never" } }))].map((r) => f(r, "sent")), [
  true, true, false, false, false, true, false,
]);
check("matchesGenFilter: a sent video is still a video, not an image, not failed", [f(sentAgent, "video"), f(sentAgent, "images"), f(sentAgent, "failed"), f(sentAgent, "all")], [true, false, false, true]);
{
  const rec = () => {
    const calls: unknown[][] = [];
    const q = new Proxy({} as Record<string, unknown>, { get: (_t, k) => (k === "calls" ? calls : (...a: unknown[]) => (calls.push([k, ...a]), q)) });
    return q as unknown as { calls: unknown[][] };
  };
  const run = (filter: GenFilter, search: string, rich?: boolean, runKind?: boolean) => {
    const q = rec();
    applyGenFilter(q, filter, search, rich, runKind);
    return q.calls;
  };
  check("applyGenFilter sent (the rich tries): params->sent->>at is not null", [run("sent", ""), run("sent", "", false, true)], [
    [["not", "params->sent->>at", "is", null]], [["not", "params->sent->>at", "is", null]],
  ]);
  check("applyGenFilter sent (the fallback try): no filter — matchesGenFilter keeps the sent rows", run("sent", "", false, false), []);
  check("applyGenFilter sent + search: the .not, then the search's or", run("sent", "aria"), [
    ["not", "params->sent->>at", "is", null],
    ["or", 'prompt.ilike."%aria%",params->>seed.eq."aria",params->job->characters->0->>name.ilike."%aria%",params->job->clip->>name.ilike."%aria%"'],
  ]);
  check("the other filters unchanged", [run("failed", ""), run("all", "")], [[["eq", "status", "failed"]], []]);
}

// ── the tile's chip ──────────────────────────────────────────────────────────────────────────────────────────────
const tile = (r: GenRow, group?: ReturnType<typeof groupCarousels<GenRow>>["groups"] extends Map<string, infer G> ? G : never) =>
  renderToStaticMarkup(h(HistTile, { r, group, cur: false, picked: false, onClick: () => {}, onOpen: () => {} }));
{
  const a = tile(sentAgent);
  check("tile, sent by the agent: one \"↗ sent\" chip, .st-badge, titled \"sent · agent · mac · 26 Sep 18:52\"",
    count(a, '<span class="st-badge sent" title="sent · agent · mac · 26 Sep 18:52" data-sent="true">↗ sent</span>'), 1);
  check("tile, sent by the owner: titled \"sent · you · 6 Oct 09:05\"", count(tile(sentUser), 'title="sent · you · 6 Oct 09:05"'), 1);
  check("tile, not sent / running / failed: no chip", [plain, running, failed].map((r) => count(tile(r), "data-sent")), [0, 0, 0]);
  const u = tile(upSent);
  check("tile, an upscale: the chip after its badge (the CSS puts it under)", [count(u, "st-ubadge"), at(u, "st-ubadge") < at(u, 'class="st-badge sent"')], [1, true]);
  check("SentChip alone", renderToStaticMarkup(h(SentChip, { mark: AGENT_MARK })), '<span class="st-badge sent" title="sent · agent · mac · 26 Sep 18:52" data-sent="true">↗ sent</span>');
  const { groups } = groupCarousels([s1, s2]);
  const g = groups.get(s1.id)!;
  const c = tile(s1, g);
  check("carousel, one slide sent: one chip, on the first cell", [count(c, "data-sent"), at(c, "data-sent") < at(c, gid(12).slice(-4)) || at(c, gid(12).slice(-4)) < 0], [1, true]);
  const { groups: none } = groupCarousels([s1, slide(13, 2)]);
  check("carousel, none sent: no chip", count(tile(s1, none.get(s1.id)!), "data-sent"), 0);
}

// ── the side panel ───────────────────────────────────────────────────────────────────────────────────────────────
const rail = (r: GenRow, group?: GenRow[]) => renderToStaticMarkup(withRouter(h(GenRail, { row: r, group, onOpen: () => {} })));
{
  const a = rail(sentAgent);
  check("panel, sent: the line \"↗ sent · agent · mac · 26 Sep 18:52\" and \"Unmark\"", [
    count(a, '<span class="dim" data-gen-sent="true">↗ sent · agent · mac · 26 Sep 18:52</span>'),
    count(a, ">Unmark</button>"), count(a, "↗ Mark sent"),
  ], [1, 1, 0]);
  const p = rail(plain);
  check("panel, done, not sent: \"↗ Mark sent\", no sent line", [count(p, ">↗ Mark sent</button>"), count(p, "data-gen-sent="), count(p, 'class="st-btn st-hsent"')], [1, 0, 1]);
  check("panel, running / failed: no Mark sent (only done rows)", [running, failed].map((r) => count(rail(r), "data-gen-mark-sent")), [0, 0]);
  check("panel: the sent row sits above Reuse · Download", at(p, "data-gen-mark-sent") < at(p, "Reuse exact inputs"), true);
  const cg1 = rail(s1, [s1, s2]);
  const cg2 = rail(s1, [{ ...s1, params: { ...s1.params, sent: USER_MARK } }, s2]);
  const cg3 = rail(s1, [s1, { ...s2, status: "processing", image_urls: null }]);
  check("panel, a carousel: one slide sent → \"Mark sent\" (the rest) + the line; all sent → \"Unmark\"; none done but one → Mark sent",
    [count(cg1, ">↗ Mark sent</button>"), count(cg1, "data-gen-sent="), count(cg2, ">Unmark</button>"), count(cg3, ">↗ Mark sent</button>")], [1, 1, 1, 1]);
  check("panel, a carousel: the title says \"this carousel\"", count(cg1, 'title="mark this carousel sent'), 1);
}

// ── the Why fold ─────────────────────────────────────────────────────────────────────────────────────────────────
{
  const a = rail(sentAgent);
  check("panel: the Why fold, closed (no open attribute), \"Why: mac: <note>\" on one line", [
    count(a, '<details class="st-lbwritten st-why" data-why="true"><summary><span class="ln"><b>Why:</b> mac: Adam: redo c-014 with the gym top, keep her hands</span></summary>'),
    count(a, "<details class=\"st-lbwritten st-why\" data-why=\"true\" open"),
  ], [1, 0]);
  check("panel: open, the author line then Notes · Extra instruction · Outfit", count(a,
    '<div class="bd"><span class="by">agent · mac</span><dl class="st-lbrows"><dt>Notes</dt><dd>she waves at the end</dd><dt>Extra instruction</dt><dd>soft natural daylight</dd><dt>Outfit</dt><dd>gym top</dd></dl></div>'), 1);
  check("panel: the fold under the prompt, above the actions", [at(a, "st-hprompt") < at(a, "st-why"), at(a, "st-why") < at(a, "data-gen-mark-sent")], [true, true]);
  check("panel: a Studio row's pairs, \"you\", no note (the closed line = the pairs)", count(rail(plain),
    '<span class="ln"><b>Why:</b> Notes: she waves at the end · Extra instruction: soft natural daylight · Outfit: gym top</span></summary><div class="bd"><span class="by">you</span>'), 1);
  check("panel: absent when there is nothing (a swap, an upscale without a note)", [count(rail(swap), "st-why"), count(rail(upSent), "st-why")], [0, 0]);
  check("panel, a carousel: the pose left out → absent without a note; with one, the note alone", [
    count(rail(s1, [s1, s2]), "st-why"),
    count(rail({ ...s1, params: { ...s1.params, note: "for Monday" } }, [s1]), '<span class="ln"><b>Why:</b> for Monday</span>'),
    count(rail({ ...s1, params: { ...s1.params, note: "for Monday" } }, [s1]), "<dt>Pose</dt>"),
  ], [0, 1, 0]);
  check("panel: no \"Why:\" line in the facts any more (the fold replaced it)", count(a, "data-gen-why"), 0);

  const lb = renderToStaticMarkup(h(LightboxRail, { row: sentAgent }));
  check("lightbox rail: the fold after the shipped prompt", [count(lb, 'class="st-lbprompt"'), count(lb, "st-why"), at(lb, "st-lbprompt") < at(lb, "st-why")], [1, 1, true]);
  check("lightbox rail: absent on a swap / an upscale without a note", [count(renderToStaticMarkup(h(LightboxRail, { row: swap })), "st-why"), count(renderToStaticMarkup(h(LightboxRail, { row: upSent })), "st-why")], [0, 0]);

  check("WhyFold: null → nothing drawn", renderToStaticMarkup(h("div", null, h(WhyFold, { notes: null }))), "<div></div>");
  check("WhyFold: a note without a name or pairs → the note, the author, no rows",
    renderToStaticMarkup(h(WhyFold, { notes: jobNotes({ note: "for the Monday post" }) })),
    '<details class="st-lbwritten st-why" data-why="true"><summary><span class="ln"><b>Why:</b> for the Monday post</span></summary><div class="bd"><span class="by">you</span></div></details>');
  const slideNotes = jobNotes(s1.params);
  check("WhyFold: a slide's pose as a row where it is shown (jobNotes default)", slideNotes?.pairs, [{ label: "Pose", value: "pose 1" }]);
}

// ── RB1: a workflow's raw `model` row ────────────────────────────────────────────────────────────────────────────
{
  const RUN_ID = "0b5e7a11-2222-4333-8444-555566667777";
  const WAN = "Wan 3.0 Prime Reference-to-Video";
  const raw = row(21, {
    run: {
      model: "alibaba/wan-3.0-prime/reference-to-video", name: WAN, kind: "video", task: "reference-to-video", endpoint: "generateVideo",
      resultPath: "prediction", characterId: "c1a00000-0000-4000-8000-000000000001", characterName: "Aria", vertical: [],
      inputs: { prompt: "@Video1 — the woman becomes @Image1.", refers: [{ url: `${S}/characters/${USER}/aria/face.jpg`, type: "image" }, { url: `${S}/uploads/${USER}/c-014.mp4`, type: "video" }], resolution: "480p", duration: 5 },
      estimate: { usd: 0.31, row: "480P", unit: "/s", units: 5, estimated: false, text: "480P · $0.0612 /s × 5 s ≈ $0.31" },
      note: "the gym series, take 2",
    },
    atlasUsd: 0.31, analysisUsd: 0.0123, creditCost: 0, via: VIA, sent: AGENT_MARK,
    workflow: { runId: RUN_ID, stepId: "s", key: "video", attempt: 1 },
  }, { mode: "model", model: "alibaba/wan-3.0-prime/reference-to-video", prompt: `[video] ${WAN} · Aria · @Video1 — the woman becomes @Image1.` });
  check("RB1 filters: Video, Sent; not Images, not Failed", [f(raw, "video"), f(raw, "sent"), f(raw, "images"), f(raw, "failed")], [true, true, false, false]);
  const t = tile(raw);
  check("RB1 tile: the sent chip, its title, the money on the key", [
    count(t, 'data-sent="true">↗ sent</span>'), count(t, `title="Aria · ${WAN} · video"`), count(t, '<span class="st-badge num cost">$0.31</span>'),
  ], [1, 1, 1]);
  const p = rail(raw);
  check("RB1 panel: the sent line, Unmark, the Why fold with the run's note by the agent", [
    count(p, "↗ sent · agent · mac · 26 Sep 18:52</span>"), count(p, ">Unmark</button>"),
    count(p, '<span class="ln"><b>Why:</b> mac: the gym series, take 2</span>'), count(p, '<span class="by">agent · mac</span>'),
  ], [1, 1, 1, 1]);
  check("RB1 panel: the workflow run line (its short id); none on a bar row", [
    count(p, `<span class="dim num" data-gen-workflow="${RUN_ID}">workflow run ${RUN_ID.slice(0, 8)}</span>`), count(rail(plain), "data-gen-workflow"),
  ], [1, 0]);
  const upWf = renderToStaticMarkup(h(LightboxRail, { row: { ...upSent, params: { ...upSent.params, workflow: { runId: RUN_ID, stepId: "s", key: "upscale", attempt: 1 } } } }));
  check("RB1 lightbox rail: any row a workflow stamped says it (an upscale by a built-in)", count(upWf, `<span>workflow run</span><b>${RUN_ID.slice(0, 8)}</b>`), 1);
  const lb = renderToStaticMarkup(h(LightboxRail, { row: raw }));
  check("RB1 lightbox rail: the shipped-prompt box, then the fold; the workflow run line; who", [
    count(lb, 'class="st-lbprompt"'), at(lb, "st-lbprompt") < at(lb, "st-why"), count(lb, `<span>workflow run</span><b>${RUN_ID.slice(0, 8)}</b>`), count(lb, "<b>Aria</b>"),
  ], [1, true, 1, 1]);
  check("RB1 a raw row heard without its params: no workflow line, no fold (nothing to read)", (() => {
    const bare = renderToStaticMarkup(h(LightboxRail, { row: { ...raw, params: null } }));
    return [count(bare, "workflow run"), count(bare, "st-why")];
  })(), [0, 0]);
}

console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
