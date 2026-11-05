// The Studio golden (slice ST1, 2026-10-17 — design/handoff-studio-2026-10-17/CHANGES.md §2–§6, §8, §9, §11;
// opus5-changes/2026-10-17-studio/st1/BRIEF.md §4). Offline (fetch blocked), no browser: the pure view model
// (studioView.ts, prepareView.ts) and the panes rendered to a string (react-dom/server — effects never run) from states
// set through the store's test door.
//   A  the URL: ?mode=video&reel=&for= / ?mode=carousel&photo=source:id, the hrefs, the Playground's old hand-off redirected
//   B  the two models pinned to the built-ins (workflow, model step, clip cap, citation order, tokens), the preparation's
//      named steps against the definitions' step keys and their models, the step Prepare stops after
//   C  the default picture per slot per model (tagged with the model → "video" → ★)
//   D  the thumb rows (widths, ★ badge, the selected ring, +N / +, a Library pick shown first, the tooltip) + their markup
//   E  the slot menu's rows ("6 of hers", "★ her default · any", the selected one)
//   F  the Outfit row (AN1, 2026-10-29: no Auto, no pick): the default rule (her ★ default outfit, else None), what each
//      mode sends, a draft saved with the old Auto, its lines, its markup (Pick… · Own clothes · None)
//   G  the prompt pane's states with CHANGES §4's strings: before (clip / no clip), preparing (the named steps), prepared,
//      edited, failed, running; the notes (Seedance's clip, the model switch, the outfit changed); Prepare's button
//   H  the prompt: the headings of the two real prompts, the tokens → their slots, the chips' thumbs follow a swap, an
//      empty slot's chip, the text joined back unchanged
//   I  the edit marks against the prepared text + Revert
//   J  the settings per model (Wan five rows, Seedance three with the fixed ratio), a changed setting marked
//   K  the breakdown + Run strings (prices.md), the rate from the dry run's words, the model table per resolution
//   L  the refused blocks (balance, no key)
//   M  the stage states and the session strip
//   N  the phone: the tabs (the dot on Stage), the action bar (Prepare ≈ $0.01 · Run black), refused in Prepare's place
//   O  what Run sends: promptOverride + analyze:false + the character entry + the note as extra + the settings
//   P  §11.1: the Copy price counts at most 14 s (≈ $0.87 for a 0:15 reel)
//   Q  the files: the M1 layer gone from the Playground, the studio routes, the tracing key; no host name, no "$0", no "free"
//   R  (ST2) the Carousel: the plan rules → the count and the price (carousel-plan.json's three examples), the tiles' states,
//      the poses before / after, the stage states, the declined slot + Retry, the zip, what Run and a Retry send, the photo
//      and face, the panes rendered (desktop + the phone's Plan and Stage tabs)
//   S  (ST3) the Image mode: the switch's three segments, the pins to builtins/image.ts, Head · Body · Expressions for kind
//      image, Clothing (Pick… ∣ None; her default outfit's rule), Extras (≤ 5, their <imageN>), the price at each steps /
//      batch, Prepare's and Run's bodies, the prepared answer, the status block, the stage, Reuse, the shared photo, the
//      panes rendered (desktop + the phone's tabs)
//   V  (ST3 scope extension) Video · Props (≤ 6, labelled) and Background (Wan only): the @ order, the bodies, the chips
//   OS (slice OS1, 2026-10-19) Open in the Studio: three REAL rows (scripts/fixtures/studio/ — this morning's Qwen swap 4b6e,
//      a Wan workflow row of run e304 + its run view, an old Wan bar row): the exact prompt per shape, the slots (by asset id,
//      a removed picture "from the run"), the clothing / outfit as sent, the props, the settings (the exact seed), Run's body,
//      the status line, the hidden rows (an upscale, Seedance, two people), the panes rendered
//   CS1 (2026-10-25) the Carousel stage as ONE big slide + a strip: the strip's order (the photo first, then every slot),
//      which one is big (the photo until the first slide lands, then the newest while the set is made; a click is kept; no
//      jump at the end; a set opened after it finished → its first slide), ← / →, the "3 / 8" words, the lightbox's items,
//      the stage rendered (desktop + the phone's Stage tab) with the big slide's actions and the set's
//   PG (slice PG1, 2026-10-19) the live progress on the stage: Video's running card has NO bar (Wan sends no number);
//      Image's card fills by the worker's percent with its line, the session tile's bar; Carousel's header bar by slides
//      made / planned (desktop + the phone's Stage tab) and its stack tile's
//   npm run studio:ui-golden        exit 0 = N/N OK; otherwise the failures, exit 1
import { readFileSync, existsSync } from "node:fs";
import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  throw new Error(`studio golden is offline: fetch ${url}`);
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

const SV = await import("@/components/studio/studioView");
const PV = await import("@/components/studio/prepareView");
const StMod = await import("@/components/studio/useStudio");
const St = ((StMod as unknown as { default?: typeof StMod }).default ?? StMod) as typeof StMod;
const VideoMode = comp(await import("@/components/studio/VideoMode"));
const EdMod = await import("@/components/studio/PromptEditor");
const promptHtml = named<(t: string, p: string | null, s: Record<string, unknown>, e: string, byTok?: Record<string, { thumb: string | null; title: string }> | null) => string>(EdMod, "promptHtml");
const CM = await import("@/components/trending/copy/copyModel");
const { definition: WAN_DEF } = await import("@/lib/workflows/builtins/video");
const { definition: SD_DEF, SEEDANCE_LLM } = await import("@/lib/workflows/builtins/seedance");
const { getLlmModel } = await import("@/lib/workflows/llmCatalog");
const { MODELS } = await import("@/lib/llm-models");
const { WAN_USD_PER_SECOND } = await import("@/lib/pricing");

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
const count = (html: string, needle: string | RegExp) => (typeof needle === "string" ? html.split(needle).length - 1 : (html.match(new RegExp(needle.source, "g")) ?? []).length);
const text = (html: string) =>
  html.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const RENDERS: { name: string; html: string }[] = [];
// round 11 (SR2): the mode IS the model — the route passes `model` to VideoMode (BRIEF SR1 §2); here, the draft's
const render = (name: string, phone = false): string => {
  const html = renderToStaticMarkup(h(VideoMode as never, { phone, model: St.studioTestHooks.get().draft.model } as never));
  RENDERS.push({ name, html });
  return html;
};
const section = (s: string) => console.log(`· ${s}`);

// ── fixtures (reference-data/character-pictures.json: Elena's pictures; all "any", ★ per role) ────────────────────────
const U = "57ca70db-0fd8-4c77-aaf6-28ac44cef6bb";
const ELENA = "b990f6fe-fa50-4ce7-a401-861e0102e6e4";
const S3 = `https://storage.realstagram.ai/characters/${U}/${ELENA}/refs`;
let seq = 0;
const asset = (id: string, role: "face" | "body" | "expressions", name: string, star: boolean, forUse = "any") => ({
  id, character_id: ELENA, role, url: `${S3}/${id}.png`, name, width: 1000, height: 1000, is_default: star, sort: seq++, created_at: `2026-09-2${seq % 9}T10:00:00Z`, for_use: forUse, label: null,
});
const ELENA_C = {
  id: ELENA, user_id: U, name: "Elena/Valentine", gender: "woman", template_id: null, notes: "", extra: "", settings: {}, default_outfit_id: null, avatar_url: null,
  created_at: "2026-09-23T10:00:00Z", updated_at: "2026-10-16T10:00:00Z",
  assets: {
    face: [asset("f44", "face", "Frame 44.png", false), asset("f23", "face", "ChatGPT Image 23. sep. 2026, 17_58_31 1-Photoroom 1.png", true)],
    body: [asset("b45", "body", "Frame 45 (1).png", true), asset("b5f", "body", "5f900ecf3bd843f99747bda17dc8b2e4.png", false)],
    expressions: [
      asset("e2", "expressions", "ChatGPT Image 23. sep. 2026, 17_58_31 2.png", false), asset("ecp", "expressions", "ChatGPT Image 23. sep. 2026, 17_58_31 copy.png", false),
      asset("e46", "expressions", "Frame 46.png", true), asset("e28", "expressions", "ChatGPT Image 28. sep. 2026, 21_59_14.png", false),
      asset("eim", "expressions", "IMAGES · expressions (28 Sep) — Qwen swaps + carousels", false), asset("evi", "expressions", "VIDEO · expressions (Frame 46) — Wan videos", false),
    ],
  },
  default_outfit: null,
};
const WAN = SV.STUDIO_MODELS[0];
const SD = SV.STUDIO_MODELS[1];
const REEL = "-1004285810078:3517";
const CLIP = `https://storage.realstagram.ai/trending/instagram/${REEL}/0.mp4`;
const RUN = "5e35aa00-0000-4000-8000-000000000001";
const RUN2 = "7a1f0000-0000-4000-8000-000000000002";

// ── A ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
section("A the URL");
check("A ?mode=video&reel=&for= → the hand-off; junk dropped; no mode + photo → carousel", [
  SV.readStudioParams(`?mode=video&reel=${encodeURIComponent(REEL)}&for=${ELENA}`),
  SV.readStudioParams("?mode=video&reel=../x&for=elena"),
  SV.readStudioParams("?photo=history:3c90aa00"),
  SV.readStudioParams("?mode=carousel&photo=trending:-100:77"),
  SV.readStudioParams("?photo=elsewhere:1"),
], [
  { mode: "video", reel: REEL, for: ELENA, photo: null },
  { mode: "video", reel: null, for: null, photo: null },
  { mode: "carousel", reel: null, for: null, photo: { source: "history", id: "3c90aa00" } },
  { mode: "carousel", reel: null, for: null, photo: { source: "trending", id: "-100:77" } },
  { mode: "video", reel: null, for: null, photo: null },
]);
// round 11 (SR1, 2026-10-31) REPIN: the hrefs are the mode's path (/studio/wan · /studio/carousel), the query kept
check("A the hrefs: Do manually's, a carousel post's, a mode's (round 11: the paths)", [SV.studioVideoHref(REEL, ELENA), SV.studioVideoHref(REEL), SV.studioCarouselHref("trending", "-100:77"), SV.modeHref("carousel")], [
  `/studio/wan?reel=${encodeURIComponent(REEL)}&for=${ELENA}`, `/studio/wan?reel=${encodeURIComponent(REEL)}`, `/studio/carousel?photo=${encodeURIComponent("trending:-100:77")}`, "/studio/carousel",
]);
const nextCfg = readFileSync("next.config.ts", "utf8");
// round 11 (SR1) REPIN: the Playground's old hand-off lands on /studio/wan
check("A M1's /playground/<model>?clip=&character= → /studio/wan?reel=&for= (next.config.ts)", /destination: "\/studio\/wan\?reel=:clip&for=:character"/.test(nextCfg), true);
// round 11 (SR1, 2026-10-31 — BRIEF decisions 1–2): the paths, the legacy query read and redirected, the bulk's address
check("A SR1 the paths: wan | seedance | image | carousel (nothing else); each → its panes; a legacy mode → its path (video → wan)", [
  SV.STUDIO_PATHS, ["wan", "seedance", "image", "carousel", "video", "", "WAN"].map((p) => SV.isStudioPath(p)), SV.STUDIO_PATHS.map((p) => SV.modeOfPath(p)),
  (["video", "image", "carousel", "seedance"] as const).map((m) => SV.modeHref(m)),
], [["wan", "seedance", "image", "carousel"], [true, true, true, true, false, false, false], ["video", "video", "image", "carousel"], ["/studio/wan", "/studio/image", "/studio/carousel", "/studio/seedance"]]);
check("A SR1 a path's query: the path wins over a stray mode=; ?reels= (in order, junk and repeats dropped) → reel = the first until the bulk lands; ?src=", [
  SV.readStudioParams(`?reel=${encodeURIComponent(REEL)}&for=${ELENA}&mode=image`, "seedance"),
  SV.readStudioParams(`?reels=${encodeURIComponent(REEL)},../x,-100:2,${encodeURIComponent(REEL)}&for=${ELENA}&src=saved`, "wan"),
  SV.readStudioParams("?photo=history:abc&src=elsewhere", "image"),
  SV.readStudioParams(`?mode=video&reel=${encodeURIComponent(REEL)}`).path,
], [
  { mode: "video", reel: REEL, for: ELENA, photo: null, path: "seedance" },
  { mode: "video", reel: REEL, for: ELENA, photo: null, path: "wan", reels: [REEL, "-100:2"], src: "saved" },
  { mode: "image", reel: null, for: null, photo: { source: "history", id: "abc" }, path: "image" },
  undefined,
]);
check("A SR1 the bulk's address: /studio/wan?reels=<id,id>&for=&src= (the ids each encoded, a plain comma) — and it reads back", [
  SV.studioReelsHref([REEL, "-100:2"], ELENA, "trending"), SV.studioReelsHref([REEL]), SV.readStudioParams(SV.studioReelsHref([REEL, "-100:2"], ELENA, "trending").split("?")[1], "wan").reels,
], [`/studio/wan?reels=${encodeURIComponent(REEL)},-100%3A2&for=${ELENA}&src=trending`, `/studio/wan?reels=${encodeURIComponent(REEL)}`, [REEL, "-100:2"]]);
check("A SR1 a legacy address → its path, the other params kept (the old reader's rule: a photo with no mode → Carousel); the bare door → null", [
  SV.legacyStudioHref(`?mode=video&reel=${encodeURIComponent(REEL)}&for=${ELENA}`), SV.legacyStudioHref("?mode=carousel&photo=trending%3A-100%3A77%231"), SV.legacyStudioHref("?mode=image&from=e3040213-de1e-4eeb-900f-f599672da154"),
  SV.legacyStudioHref("?photo=history:abc"), SV.legacyStudioHref(`?for=${ELENA}`), SV.legacyStudioHref("?mode=seedance"), SV.legacyStudioHref(""), SV.legacyStudioHref("?utm=x"),
], [
  `/studio/wan?reel=${encodeURIComponent(REEL)}&for=${ELENA}`, "/studio/carousel?photo=trending%3A-100%3A77%231", "/studio/image?from=e3040213-de1e-4eeb-900f-f599672da154",
  "/studio/carousel?photo=history%3Aabc", `/studio/wan?for=${ELENA}`, "/studio/seedance", null, null,
]);

// ── SR1 (round 11, 2026-10-31 — the handoff studio-round-11/CHANGES §1.3, §2): the front door, the mode row ────────────
section("SR1 the front door (tiles · Continue · Recent runs), the mode row");
{
  const DV = await import("@/components/studio/door/doorView");
  const DoorView = named<AnyComp>(await import("@/components/studio/door/StudioDoor"), "DoorView");
  const ModeRow = named<AnyComp>(await import("@/components/studio/StudioPage"), "ModeRow");
  const { statSync } = await import("node:fs");
  check("SR1 the tiles (§2.2, verbatim; Seedance's takes line = Up to 30 s — BRIEF decision 3): name · line · takes · href · picture · dots; the pictures are WebP ≤ 120 KB", [
    DV.DOOR_TILES.map((t) => [t.name, t.line, t.takes, t.href, t.picture, t.dots]), DV.DOOR_TILES.map((t) => existsSync(`public${t.picture}`) && statSync(`public${t.picture}`).size <= 120 * 1024),
  ], [[
    ["Wan 3.0 Prime", "Copy a reel. She does what the woman in the clip does.", "From a reel, up to 14 s", "/studio/wan", "/studio/door/wan.webp", 0],
    ["Seedance 2.5", "Make an original from a template.", "Up to 30 s", "/studio/seedance", "/studio/door/seedance.webp", 0],
    ["Image", "Put her in a photo.", "From a photo · Qwen 2.1 swap", "/studio/image", "/studio/door/image.webp", 0],
    ["Carousel", "Her version of a post.", "From a post’s slides", "/studio/carousel", "/studio/door/carousel.webp", 4],
  ], [true, true, true, true]]);
  const NOW = Date.parse("2026-10-31T18:00:00Z");
  const MIN = 60_000;
  check("SR1 the times (§2.3 / §2.4): just now · 12 min ago · 1 h ago · Yesterday · 2 days ago", [30_000, 12 * MIN, 61 * MIN, 25 * 60 * MIN, 50 * 60 * MIN].map((d) => DV.agoOf(NOW - d, NOW)), ["just now", "12 min ago", "1 h ago", "Yesterday", "2 days ago"]);
  check("SR1 the drafts' keys (Wan keeps round 10's .video — no draft lost; Seedance its own) and the person part", [SV.STUDIO_PATHS.map((p) => DV.draftKeyOf("d@x.com", p)), DV.studioUserOf({ email: "D@X.com", name: "Dan" }), DV.studioUserOf({ email: null, name: "" })], [
    ["rs.studio.v1.d@x.com.video", "rs.studio.v1.d@x.com.seedance", "rs.studio.v1.d@x.com.image", "rs.studio.v1.d@x.com.carousel"], "d@x.com", "me",
  ]);
  const POSTER = `${CLIP}.poster.jpg`;
  const wanD = { v: 1, model: "wan", clip: { url: CLIP, seconds: 12, poster: POSTER, source: "trending", reelId: REEL, handle: "lena.moves", network: "instagram" }, characterId: ELENA, prompt: "x", prepared: { runId: RUN, cancelled: false }, runId: null, savedAt: NOW - 12 * MIN };
  const sdD = { v: 1, model: "seedance", clip: { url: CLIP, seconds: 12, poster: null, source: "history", runId: RUN2 }, characterId: null, prompt: "typed", prepared: null, runId: null };
  const imD = { v: 1, photo: { url: "https://storage.realstagram.ai/u/p.jpg", source: "trending", id: "-100:7#2", title: "x", handle: "@ana" }, characterId: ELENA, prompt: "", prepared: null, runId: RUN2, savedAt: NOW - 25 * 60 * MIN };
  const carEmpty = { v: 1, photo: null, characterId: null, runId: null, savedAt: NOW };
  const names = (id: string) => (id === ELENA ? "Elena/Valentine" : null);
  const rows = DV.continueRowsOf({ wan: wanD, seedance: sdD, image: imD, carousel: carEmpty }, names, NOW);
  check("SR1 Continue (§2.3): one row per mode with a draft, newest first (no savedAt last); line 1 the mode · where it came from; line 2 for <her> · its state; the time; the thumb; an emptied draft has no row", rows.map((r) => [r.path, r.href, r.mode, r.rest, r.line, r.when, r.thumb]), [
    ["wan", "/studio/wan", "Wan 3.0 Prime", "From Trending · @lena.moves", "for Elena/Valentine · prepared, not run", "12 min ago", POSTER],
    ["image", "/studio/image", "Image", "From Trending · @ana", "for Elena/Valentine · run 7a1f", "Yesterday", "https://storage.realstagram.ai/u/p.jpg"],
    ["seedance", "/studio/seedance", "Seedance 2.5", "From History · run 7a1f", "The prompt is in, not run", "", POSTER],
  ]);
  // SR4 (2026-10-31) REPIN: the bulk's row is SR4's now — line 2 says its state (an SR1-shaped draft: no clip in yet → not prepared yet)
  check("SR1 Continue: a bulk draft (Wan 3.0 Prime · Bulk · n reels · its state — SR4's row); a Wan draft with only her picked; junk → no row", [
    DV.continueRowOf("wan", { kind: "bulk", reels: [{ url: CLIP }, { url: CLIP }], for: ELENA, savedAt: NOW - 2 * MIN }, names, NOW),
    DV.continueRowOf("wan", { v: 1, clip: null, characterId: ELENA, prompt: "" }, names, NOW)?.rest, DV.continueRowOf("wan", { v: 1, clip: null, characterId: ELENA, prompt: "" }, names, NOW)?.line,
    [DV.continueRowOf("wan", "x", names, NOW), DV.continueRowOf("image", { v: 2, photo: imD.photo }, names, NOW), DV.continueRowOf("carousel", { kind: "bulk", reels: [] }, names, NOW)],
  ], [
    { path: "wan", href: "/studio/wan", mode: "Wan 3.0 Prime", when: "2 min ago", savedAt: NOW - 2 * MIN, rest: "Bulk · 2 reels", line: "for Elena/Valentine · not prepared yet", thumb: POSTER },
    "No clip yet", "for Elena/Valentine · not prepared yet", [null, null, null],
  ]);
  const run = (id: string, slug: string | null, status: string, at: number, extra: Record<string, unknown> = {}) => ({ id, status, workflow: { ref: slug, id: null, slug, name: "", version: 1 }, itemCount: null, presetId: null, counts: {}, cost: {}, error: null, note: null, source: "studio", characterId: ELENA, stopAfter: null, createdAt: new Date(at).toISOString(), startedAt: null, finishedAt: null, updatedAt: new Date(at).toISOString(), ...extra });
  const rid = (n: number) => `${n.toString(16).padStart(4, "0")}aa00-0000-4000-8000-00000000000${n % 10}`;
  const runs = [
    run(rid(1), "builtin:video", "running", NOW - 1 * MIN), run(rid(2), "builtin:video", "paused", NOW - 2 * MIN, { stopAfter: "prompt" }), run(rid(3), "builtin:seedance", "done", NOW - 70 * MIN),
    run(rid(4), "builtin:image-edit", "failed", NOW - 3 * 60 * MIN), run(rid(5), "builtin:upscale", "done", NOW - 4 * MIN), run(rid(6), null, "done", NOW - 5 * MIN), run(rid(7), "builtin:carousel", "done", NOW - 26 * 60 * MIN),
    run(rid(8), "builtin:image", "done", NOW - 49 * 60 * MIN), run(rid(9), "builtin:video", "done", NOW - 50 * 60 * MIN), run(rid(10), "builtin:video", "done", NOW - 51 * 60 * MIN), run(rid(11), "builtin:video", "done", NOW - 52 * 60 * MIN),
    run(rid(12), "builtin:image", "failed", NOW - 53 * 60 * MIN), run(rid(13), "builtin:video", "queued", NOW - 54 * 60 * MIN),
  ];
  const OUTV = "https://storage.realstagram.ai/workflows/u/r/output_0.mp4";
  const recent = DV.recentRunsOf(runs as never, { [rid(3)]: [OUTV], [rid(8)]: ["https://storage.realstagram.ai/swaps/u/r/output_0.png"] }, NOW);
  // SR1 follow-up (Fable 2026-10-31) REPIN: only the four Studio built-ins — an edit model's run (builtin:image-edit) left out too
  check("SR1 Recent runs (§2.4): the four Studio built-ins only (a prepared run, an edit model's run, Upscale and a saved workflow left out), newest 8; the label by the built-in; Running / Failed / the time; the title; History's run; a video's poster", [
    recent.length, recent.map((r) => [r.mode, r.when, r.running, r.failed]), recent[0].title, recent[0].href, recent[1].thumb, recent[3].thumb, recent[0].thumb,
  ], [8, [["Wan 3.0 Prime", "Running", true, false], ["Seedance 2.5", "1 h ago", false, false], ["Carousel", "Yesterday", false, false], ["Image", "2 days ago", false, false], ["Wan 3.0 Prime", "2 days ago", false, false], ["Wan 3.0 Prime", "2 days ago", false, false], ["Wan 3.0 Prime", "2 days ago", false, false], ["Image", "Failed", false, true]],
    `Wan 3.0 Prime · run 0001 · Open the run`, `/history/${rid(1)}`, `${OUTV}.poster.jpg`, "https://storage.realstagram.ai/swaps/u/r/output_0.png", null]);
  const door = renderToStaticMarkup(h(DoorView as never, { rows, runs: recent } as never));
  const empty = renderToStaticMarkup(h(DoorView as never, { rows: [], runs: [] } as never));
  const reading = renderToStaticMarkup(h(DoorView as never, { rows: null, runs: null } as never));
  RENDERS.push({ name: "door", html: door }, { name: "door empty", html: empty });
  // SR1b REPIN (Daniel 2026-10-31): the tiles are Characters cards — class sd-card; + no chevron on a tile, door/door.css loaded
  // by the door's route (not by StudioDoor.tsx: tsx cannot load CSS), door.css defines no token of its own
  check("SR1 the door rendered (§2.1–2.4): the h1 + its line; the 4 tiles → their paths with their pictures, the Carousel's 4 dots; Continue's rows + One draft per mode; the 8 runs (the running one spins), All in History", [
    /<h1>Studio<\/h1><span>One thing at a time, by hand\. Pick what to make\.<\/span>/.test(door), [...door.matchAll(/class="sd-card" data-tile="(\w+)" href="([^"]+)"|href="([^"]+)" class="sd-card" data-tile="(\w+)"/g)].map((m) => m[2] ?? m[3]),
    count(door, /<img src="\/studio\/door\/\w+\.webp" alt=""\/>/), count(door, /<span class="dots" aria-hidden="true"><i><\/i><i><\/i><i><\/i><i><\/i><\/span>/), text(door).includes("One draft per mode"), count(door, /data-continue="/), text(door).includes("Wan 3.0 Prime · From Trending · @lena.moves"),
    count(door, /data-run="/), count(door, /class="spin"/), /href="\/history"[^>]*>All in History<|>All in History</.test(door), count(door, /title="Wan 3\.0 Prime · run 0001 · Open the run"/),
    /class="go"/.test(door), readFileSync("src/app/(app)/studio/page.tsx", "utf8").includes('import "@/components/studio/door/door.css";'),
    /(^|[{;\s])--[a-z0-9-]+\s*:/m.test(readFileSync("src/components/studio/door/door.css", "utf8")),
  ], [true, ["/studio/wan", "/studio/seedance", "/studio/image", "/studio/carousel"], 4, 1, true, 3, true, 8, 1, true, 1, false, true, false]);
  // SR1b (Daniel 2026-10-31: "add icons for Seedance and Wan … a small logo on the card"): the model's logo before the name
  const markOf = (p: string) => {
    const m = door.match(new RegExp(`data-tile="${p}"[^>]*>(?:(?!</a>)[\\s\\S])*?<span class="name">(?:<img class="mark" src="([^"]+)" alt="" draggable="false"/>)?<span class="t">`));
    return m ? (m[1] ?? "none") : null; // null = the card's name not found
  };
  check("SR1b the marks: Wan 3.0 and Seedance 2.5 carry their logo before the name (public/studio/marks/), Image and Carousel none", [
    DV.DOOR_TILES.map((t) => t.mark ?? null), DV.DOOR_TILES.map((t) => markOf(t.path)), DV.DOOR_TILES.filter((t) => t.mark).map((t) => existsSync(`public${t.mark}`)),
  ], [["/studio/marks/wan.png", "/studio/marks/seedance.svg", null, null], ["/studio/marks/wan.png", "/studio/marks/seedance.svg", "none", "none"], [true, true]]);
  check("SR1 the door empty (§2.3 / §2.4 verbatim) and while reading (no empty words yet, no jump)", [
    text(empty).includes("Nothing in progress. Each mode keeps a draft of what you were making until you start over."), text(empty).includes("Runs you start in the Studio line up here, newest first."), text(empty).includes("One draft per mode"),
    count(reading, /class="sd-wait"/), /Nothing in progress|line up here/.test(text(reading)),
  ], [true, true, false, 2, false]);
  const rowWan = renderToStaticMarkup(h(ModeRow as never, { path: "wan", source: "From Trending · @lena.moves · 0:12 · for Elena/Valentine", empty: false, onStartOver: () => {}, tag: "Bulk" } as never));
  const rowSd = renderToStaticMarkup(h(ModeRow as never, { path: "seedance", source: "", empty: true, onStartOver: () => {} } as never));
  RENDERS.push({ name: "mode row", html: rowWan });
  check("SR1 the mode row (§1.3): ‹ Studio (its title), the divider, the name as the h1, the Bulk tag, the source line, Start over (hidden when empty); Seedance with nothing loaded reads Wan's line", [
    /title="Back to the Studio’s front door"/.test(rowWan), count(rowWan, /class="sv-div"/), /<h1>Wan 3\.0 Prime<\/h1><span class="sv-tag">Bulk<\/span><span class="src">From Trending · @lena\.moves · 0:12 · for Elena\/Valentine<\/span>/.test(rowWan),
    count(rowWan, /data-start-over/), /<h1>Seedance 2\.5<\/h1><span class="src">Copy a reel\. She does what the woman in the clip does\.<\/span>/.test(rowSd), count(rowSd, /data-start-over/),
  ], [true, 1, true, 1, true, 0]);
  // SR1 follow-up (Fable 2026-10-31): the phone's pushed strip — Back → the door, the name, Start over on its right; the tab lit
  const phoneStripOf = named<(p: string, empty: boolean, f: () => void) => Record<string, unknown>>(await import("@/components/studio/StudioPage"), "phoneStripOf");
  const PushedStripView = named<AnyComp>(await import("@/components/shell/PhoneStrip"), "PushedStripView");
  const pFull = phoneStripOf("wan", false, () => {});
  const pEmpty = phoneStripOf("seedance", true, () => {});
  const phFull = renderToStaticMarkup(h(PushedStripView as never, pFull as never));
  const phEmpty = renderToStaticMarkup(h(PushedStripView as never, pEmpty as never));
  RENDERS.push({ name: "phone strip", html: phFull });
  check("SR1 the phone's strip: Back → /studio, the mode's name, Start over (the quiet button) on its right — none when the page is empty; it keeps the Studio tab lit (AppShell)", [
    [pFull.title, pFull.back, pFull.tab, pEmpty.title], /href="\/studio"[^>]*aria-label="Back"|aria-label="Back"[^>]*href="\/studio"/.test(phFull) || /class="hl-p44" aria-label="Back" href="\/studio"/.test(phFull),
    /<span class="hl-ptitle push">Wan 3\.0 Prime<\/span><span class="hl-spacer"><\/span><button type="button" class="sv-startover" data-start-over="true">Start over<\/button>/.test(phFull), count(phEmpty, /data-start-over/),
    /const pushed = !!pushedProps && !pushedProps\.tab;/.test(readFileSync("src/components/shell/AppShell.tsx", "utf8")),
  ], [["Wan 3.0 Prime", "/studio", true, "Seedance 2.5"], true, true, 0, true]);
  const pageSrc = readFileSync("src/components/studio/StudioPage.tsx", "utf8");
  check("SR1 the wiring: the [mode] route 404s anything but the four; the door redirects a legacy address; Seedance begins as <user>|seedance and useStudio's keyOf maps it to .seedance; VideoMode mounts only once the store holds that draft; VideoMode gets `model`; the phone strip is a pushed one back to the door", [
    /if \(!isStudioPath\(mode\)\) notFound\(\);/.test(readFileSync("src/app/(app)/studio/[mode]/page.tsx", "utf8")), /legacyStudioHref\(/.test(readFileSync("src/app/(app)/studio/page.tsx", "utf8")),
    /const videoUser = path === "seedance" \? `\$\{user\}\|seedance` : user;/.test(pageSrc) && /St\.begin\(videoUser, q\)/.test(pageSrc) && /const videoReady = s\.user === videoUser;/.test(pageSrc), /user\.endsWith\("\|seedance"\) \? `rs\.studio\.v1\.\$\{user\.slice\(0, -"\|seedance"\.length\)\}\.seedance`/.test(readFileSync("src/components/studio/useStudio.ts", "utf8")),
    /videoReady \? <VideoMode key=\{path\} phone=\{phone\} model=\{model\} \/> : null/.test(pageSrc), /title: MODE_NAMES\[path\], back: "\/studio"/.test(pageSrc), /ModeSwitch|useStripSwitch/.test(pageSrc),
  ], [true, true, true, true, true, true, false]);
}

// ── B ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
section("B the two models against the built-ins");
const modelStep = (d: { steps: { kind: string; with?: Record<string, unknown> }[] }) => d.steps.find((s) => s.kind === "model")?.with?.model;
const measureCap = (d: { steps: { kind: string; with?: Record<string, unknown> }[] }) => d.steps.find((s) => s.kind === "measure")?.with?.maxSeconds;
check("B Wan 3.0 = builtin:video (model step, the 14 s cap); Seedance 2.5 = builtin:seedance (its model, the 30 s cap)", [
  [WAN.workflow, WAN.model === modelStep(WAN_DEF), WAN.cap === measureCap(WAN_DEF), WAN.order],
  [SD.workflow, SD.model === modelStep(SD_DEF), SD.cap === measureCap(SD_DEF), SD.order],
], [["builtin:video", true, true, ["face", "body", "expressions", "outfit"]], ["builtin:seedance", true, true, ["face", "expressions", "body", "outfit"]]]);
check("B the tokens per slot (CHANGES §3.2 + studio-page.json)", [WAN.tokens, SD.tokens], [
  { clip: "@Video1", face: "@Image1", body: "@Image2", expressions: "@Image3", outfit: "@Image4", voice: "" },
  { clip: "", face: "@Image 1", expressions: "@Image 2", body: "@Image 3", outfit: "@Image 4", voice: "@Audio 1" },
]);
const keysOf = (d: { steps: { key: string }[] }) => new Set(d.steps.map((s) => s.key));
check("B every named preparation step covers real step keys of its workflow", [
  SV.PREP_STEPS.wan.flatMap((g) => g.keys).filter((k) => !keysOf(WAN_DEF).has(k)),
  SV.PREP_STEPS.seedance.flatMap((g) => g.keys).filter((k) => !keysOf(SD_DEF).has(k)),
], [[], []]);
check("B the models in the step names are the definitions' own (Wan's analysis · Seedance's describe)", [
  SV.PREP_STEPS.wan[2].model === getLlmModel(MODELS.wanAnalyze)?.name, SV.PREP_STEPS.seedance[0].model === getLlmModel(SEEDANCE_LLM.describe)?.name,
], [true, true]);
check("B Prepare stops after Wan's `prompt`, Seedance's `settings` (prepareStopOf on the real definitions)", [PV.prepareStopOf(WAN_DEF), PV.prepareStopOf(SD_DEF)], ["prompt", "settings"]);

// ── C ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
section("C the default picture per slot per model");
const ids = (p: Record<string, { assetId: string | null } | null | undefined>) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v?.assetId]));
check("C Elena (all `any`): ★ wins in every slot, for both models", [ids(PV.defaultPicks(ELENA_C as never, WAN.model)), ids(PV.defaultPicks(ELENA_C as never, SD.model))], [
  { face: "f23", body: "b45", expressions: "e46" }, { face: "f23", body: "b45", expressions: "e46" },
]);
const TAGGED = JSON.parse(JSON.stringify(ELENA_C));
TAGGED.assets.face[0].for_use = "video";
TAGGED.assets.expressions[5].for_use = "alibaba/wan-3.0-prime";
TAGGED.assets.body[1].for_use = "image";
check("C tagged for the model → wins; else tagged `video`; else ★ (an `image` tag never wins for a video)", [ids(PV.defaultPicks(TAGGED, WAN.model)), ids(PV.defaultPicks(TAGGED, SD.model))], [
  { face: "f44", body: "b45", expressions: "evi" }, { face: "f44", body: "b45", expressions: "e46" },
]);

// ── state helpers ───────────────────────────────────────────────────────────────────────────────────────────────────
const T = St.studioTestHooks;
const picks = PV.defaultPicks(ELENA_C as never, WAN.model);
const clip = (seconds = 15) => ({ url: CLIP, seconds, poster: `${CLIP}.poster.jpg`, source: "trending" as const, reelId: REEL, handle: "lena.moves", network: "instagram" });
const WAN_TEXT = "Task: Reference @Video1. Replace only one person in @Video1, and nobody else. Subject 1 is built from @Image1, @Image2 and @Image3, wearing the outfit of @Image4.\n\nReferences:\n@Video1 — source.\n@Image1 — her face.\n\nExtra instruction, which overrides anything above that it contradicts: Same walk. Swap the ball for a coffee cup.";
const prepared = (o: Record<string, unknown> = {}) => ({
  runId: RUN, model: "wan" as const, text: WAN_TEXT, cost: 0.005071, notes: [] as string[], clipUsed: `${CLIP}.trim-14.mp4`, clipAsked: CLIP, outfitSig: "own",
  settings: { ...SV.DEFAULT_SETTINGS.wan }, ...o,
});
function state(d: Record<string, unknown> = {}, s: Record<string, unknown> = {}) {
  T.set((x) => ({
    ...x, user: null, clipBusy: null, clipError: null, askCharacter: false, session: [], now: Date.parse("2026-10-17T10:00:48Z"), characters: [ELENA_C as never], charError: null, ...s,
    draft: { ...T.empty("wan"), clip: clip(), characterId: ELENA, picks, outfit: { mode: "own", byHand: null }, ...d } as never,
  }));
}

// ── D ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
section("D the thumb rows");
const rowF = SV.slotRowOf(WAN, ELENA_C as never, "face", picks.face!);
const rowB = SV.slotRowOf(WAN, ELENA_C as never, "body", picks.body!);
const rowE = SV.slotRowOf(WAN, ELENA_C as never, "expressions", picks.expressions!);
// EX2 (2026-10-25): `+N` = her pictures NOT on the row, every kind (the menu lists them all — EX1's rule for both modes):
// Elena has 10 — each row shows 2 → "+8" (was the row's own kind only: "+", "+", "+4")
check("D per slot: ★ first then her order, the selected lit, the widths 40 / 52 / 84, +N of her pictures not on the row", [
  rowF.thumbs.map((t) => [t.assetId, t.on, t.star, t.width]), rowF.more, rowB.thumbs.length, rowB.more, rowE.thumbs.map((t) => [t.assetId, t.on, t.width]), rowE.more, rowE.moreLabel, rowF.moreLabel,
], [[["f23", true, true, 40], ["f44", false, false, 40]], "+8", 2, "+8", [["e46", true, 84], ["e2", false, 84]], "+8", "8 more of hers · Library · Upload", "8 more of hers · Library · Upload"]); // round 11 (RULE-actions): no "…"
check("D the tooltip: name · ★ her default · tag (CHANGES §3.2)", [rowE.thumbs[0].title, rowE.thumbs[1].title], ["Frame 46.png · ★ her default · any", "ChatGPT Image 23. sep. 2026, 17_58_31 2.png · any"]);
const libPick = { url: "https://storage.realstagram.ai/wardrobe/u/misc/sheet.png", assetId: null, name: "sheet.png", forUse: "any", star: false, rule: "picked" as const };
const rowL = SV.slotRowOf(WAN, ELENA_C as never, "expressions", libPick);
check("D a Library / Upload pick shows first and lit; the hidden count grows (EX2: 9 of her 10 not on the row)", [rowL.thumbs[0].key.startsWith("picked:"), rowL.thumbs[0].on, rowL.thumbs.length, rowL.more], [true, true, 2, "+9"]);
const deep = PV.pickOfAsset(ELENA_C.assets.expressions[5] as never, "picked");
const rowDeep = SV.slotRowOf(WAN, ELENA_C as never, "expressions", deep);
check("D the selected one beyond the visible is swapped in (always on screen)", [rowDeep.thumbs.map((t) => t.assetId), rowDeep.thumbs.filter((t) => t.on).length], [["e46", "evi"], 1]);
check("D Seedance's tokens on the rows (@Image 1 face, @Image 3 body, @Image 2 expressions)", ["face", "body", "expressions"].map((r) => SV.slotRowOf(SD, ELENA_C as never, r as never, picks[r as "face"]).token), ["@Image 1", "@Image 3", "@Image 2"]); // ST4: a filled row (an empty one shows no token)
// round 11 (SR2): the slot rows are Seedance 2.5's now (Wan 3.0's pictures are one grid — section SR2); the same rows,
// drawn on a Seedance draft (its tokens: @Image 2 for the expressions)
state({ model: "seedance" });
const filled = render("filled");
check("D markup (Seedance): one radiogroup per slot with the label + token, the selected thumb ringed (sv-th on), the ★ badge, +8 (EX2)", [
  count(filled, /<div class="sv-slot" role="radiogroup" aria-label="(Face|Body|Expressions)" data-slot=/), count(filled, 'class="sv-th on"'), count(filled, 'aria-label="her default">★</span>'),
  /aria-label="8 more of hers · Library · Upload" title="8 more of hers · Library · Upload" data-more="expressions">\+8</.test(filled),
  /<span class="lab">Expressions<span class="tok">@Image 2<\/span><\/span>/.test(filled), /style="width:84px"/.test(filled),
], [3, 3, 3, true, true, true]);

// ── E ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
section("E the slot menu");
const menu = SV.slotMenuOf(WAN, ELENA_C as never, "expressions", picks.expressions!);
// EX2 (2026-10-25): a slot is a POSITION — the menu lists ALL her pictures, grouped (the slot's kind first): "10 of hers"
// (was "6 of hers": the expressions alone)
const exprRows = menu.groups[0].rows;
check("E Expressions @Image3 · 10 of hers, grouped (Expressions first, then Face, Body); rows by name with ★ her default · any; the selected one", [menu.title, menu.token, menu.count, menu.groups.map((g) => [g.kind, g.rows.length]), exprRows[0].name, exprRows[0].meta, exprRows[0].on, exprRows[5].name, exprRows[5].meta], [
  "Expressions", "@Image3", "10 of hers", [["expressions", 6], ["face", 2], ["body", 2]], "Frame 46.png", "★ her default · any", true, "VIDEO · expressions (Frame 46) — Wan videos", "any",
]);

// ── F ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
section("F the Outfit row");
const DEF = { id: "0f000000-0000-4000-8000-000000000001", url: "https://storage.realstagram.ai/wardrobe/u/outfit/gym.jpeg", name: "black crop tee" };
const HAND = { id: "0f000000-0000-4000-8000-000000000002", url: "https://storage.realstagram.ai/wardrobe/u/outfit/crew.png", name: "white crewneck, black biker shorts" };
check("F the default rule (copyModel.outfitNowOf): nothing chosen → her ★ default outfit (Pick… with it), none of hers → None; a mode chosen stays; Pick… with no hand pick wears her ★ default", [
  CM.outfitNowOf(null, null, DEF), CM.outfitNowOf(null, null, null), CM.outfitNowOf(null, HAND, null).mode, CM.outfitNowOf("own", null, DEF), CM.outfitNowOf("pick", HAND, DEF), CM.outfitNowOf("pick", null, DEF).isDefault, CM.outfitNowOf("pick", null, null).outfit,
], [
  { mode: "pick", outfit: DEF, isDefault: true }, { mode: "none", outfit: null, isDefault: false }, "none", { mode: "own", outfit: null, isDefault: false }, { mode: "pick", outfit: HAND, isDefault: false }, true, null,
]);
const DEF_ITEM = { ...DEF, user_id: U, kind: "outfit", folder: "outfits", name: "x", description: DEF.name };
const choice = (mode: string | null, byHand: unknown = null, def: unknown = null) => {
  state({ outfit: { mode, byHand } }, { characters: [{ ...ELENA_C, default_outfit: def } as never] });
  return St.outfitChoiceOf(T.get().draft);
};
check("F what each mode sends: the default = her ★ default's id (none of hers → no outfit); Pick… = the Library outfit's id; Own clothes / None = no outfit (null)", [
  choice(null, null, DEF_ITEM), choice(null), choice("pick", { id: "w1", url: "u1", name: "n" }), choice("pick", null, DEF_ITEM), choice("own", null, DEF_ITEM), choice("none"),
], [
  { mode: "pick", id: DEF.id, url: DEF.url }, { mode: "none", id: null, url: null }, { mode: "pick", id: "w1", url: "u1" }, { mode: "pick", id: DEF.id, url: DEF.url }, { mode: "own", id: null, url: null }, { mode: "none", id: null, url: null },
]);
// round 11 (SR2 — CHANGES §3.4): the one row's words replace round 10's Own clothes / None lines (the Copy sheet keeps its
// three modes)
check("F the lines (CHANGES §3.4; AN1: her ★ default's line, no Auto words left in either table)", [
  SV.STUDIO_COPY.outfitNoPicture, SV.STUDIO_COPY.outfitNoPictureLine, SV.STUDIO_COPY.outfitBefore, SV.STUDIO_COPY.outfitBeforeLine, CM.CS_COPY.defaultLine, CM.CS_COPY.modes, /\bAuto\b.*(outfit|wardrobe)|Try again|under \$0\.01/.test(JSON.stringify(SV.STUDIO_COPY) + JSON.stringify(CM.CS_COPY)),
], [
  "No outfit picture", "She wears what the woman in the clip wears, or what the note says.", "Her ★ default outfit", "It comes with her when you pick her.", "★ her default", { pick: "Pick…", own: "Own clothes", none: "None" }, false,
]);
state({ outfit: { mode: "own", byHand: null } });
const own = render("outfit own");
state({ outfit: { mode: null, byHand: null }, clip: null }, { characters: [{ ...ELENA_C, default_outfit: DEF_ITEM } as never] });
const starred = render("outfit her default");
state({ outfit: { mode: null, byHand: null } });
const noDefault = render("outfit no default (None)");
state({ outfit: { mode: "pick", byHand: HAND } });
const byHand = render("outfit by hand");
// round 11 (SR2 — CHANGES §3.4): the outfit is ONE row — her ★ default · Library · ×; Own clothes and None are one state
// ("No outfit picture"); no switch (was: the three-way Pick… · Own clothes · None)
// SR6 REPIN (BRIEF-SR6 "Outfit / Background / Props rows"): the name and `★ her default` / `Chosen by hand in the Library.`
// are the picture's title (were drawn beside it); `No outfit picture` keeps its word, its line is the title (was drawn under it)
check("F markup (round 11; SR6): the one row — a draft left on Own clothes reads No outfit picture (its line the title), Library, no ×; her ★ default (the picture titled `its name · ★ her default`, no words beside it, Library, × \"No outfit picture\", its token) — no clip needed; none of hers → No outfit picture; a hand pick: titled `its name · Chosen by hand in the Library.`; no switch, no Try again, no cost", [
  /data-outfit="none"/.test(own), /<span class="tx" title="She wears what the woman in the clip wears, or what the note says\."><span class="h">No outfit picture<\/span><\/span>/.test(own) && !text(own).includes(SV.STUDIO_COPY.outfitNoPictureLine), /data-open-library="true">Library</.test(own), /data-outfit-none/.test(own),
  /data-outfit="default"/.test(starred), /class="or-pic on" title="black crop tee · ★ her default"><img src="https:\/\/storage\.realstagram\.ai\/cdn-cgi\/image\/width=200,quality=78,format=auto\/wardrobe\/u\/outfit\/gym\.jpeg" alt="black crop tee"/.test(starred), !text(starred).includes("black crop tee") && !text(starred).includes("★ her default"),
  /aria-label="No outfit picture" title="No outfit picture" data-outfit-none="true"/.test(starred), /data-open-library="true">Library</.test(starred),
  /data-outfit="none"/.test(noDefault),
  /data-outfit="picked"/.test(byHand) && /title="white crewneck, black biker shorts · Chosen by hand in the Library\."/.test(byHand) && !text(byHand).includes("Chosen by hand in the Library."),
  [own, starred, noDefault, byHand].some((x) => /data-mode=|data-try-again|Try again|under \$0\.01|Own clothes/.test(x)),
], [true, true, true, false, true, true, true, true, true, true, true, false]);
{
  // a draft saved with the old Auto (localStorage, before AN1) reads as not chosen — the default rule
  const KEY = `rs.studio.v1.${U}.video`;
  const mem = new Map<string, string>([[KEY, JSON.stringify({ ...T.empty("wan"), characterId: ELENA, outfit: { mode: "auto", byHand: null } })]]);
  const g = globalThis as unknown as { localStorage?: unknown };
  const had = g.localStorage;
  g.localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
  T.set((x) => ({ ...x, user: null }));
  St.begin(U, "");
  const loaded = T.get().draft.outfit;
  g.localStorage = had;
  check("F a draft saved with the retired Auto reads as not chosen (mode null → the default rule)", loaded, { mode: null, byHand: null });
}
{
  // round 11 (SR2): a draft saved with Own clothes reads as the one "No outfit picture" state; the modes the Studio keeps
  const KEY = `rs.studio.v1.${U}.video`;
  const mem = new Map<string, string>([[KEY, JSON.stringify({ ...T.empty("wan"), characterId: ELENA, outfit: { mode: "own", byHand: null } })]]);
  const g = globalThis as unknown as { localStorage?: unknown };
  const had = g.localStorage;
  g.localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
  T.set((x) => ({ ...x, user: null }));
  St.begin(U, "");
  const loaded = T.get().draft.outfit;
  g.localStorage = had;
  check("F round 11: a draft saved with Own clothes reads as None (one state); the Studio's modes pick · none; own / auto / junk → none / null / null", [
    loaded, St.STUDIO_OUTFIT_MODES, ["own", "none", "pick", "auto", 7, null].map((m) => St.studioOutfitModeOf(m)),
  ], [{ mode: "none", byHand: null }, ["pick", "none"], ["none", "none", "pick", null, null, null]]);
}

// ── G ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
section("G the prompt pane's states (CHANGES §4.1–§4.2)");
const st = (o: Partial<Parameters<typeof SV.statusOf>[0]>) => SV.statusOf({ model: WAN, hasClip: true, prep: { state: "idle" }, prepared: null, edited: false, outfitSig: "own", running: null, runFailed: null, ...o });
const view = { id: RUN, steps: [
  { key: "measure", title: "Measure the clip", status: "done" }, { key: "who", title: "Characters", status: "done" }, { key: "whoMessage", title: "Build the who-message", status: "done" },
  { key: "analysis", title: "Who is who", status: "running" }, { key: "prompt", title: "Assemble the Wan prompt", status: "pending" },
] };
const steps = SV.prepStepsOf(WAN, view.steps);
check("G before: with a clip / with none", [st({}), st({ hasClip: false })], [
  { kind: "before", text: "Prepare writes it from the clip, or type your own." }, { kind: "before", text: "Pick a clip first. Prepare writes the prompt from it, or type your own." },
]);
check("G preparing: \"Preparing with Wan 3.0 Prime…\" and the steps named — done ✓, the current …, the waiting ones", [st({ prep: { state: "preparing", runId: RUN, model: "wan", steps } }).kind, steps], ["preparing", [
  { text: "Measure the clip ✓", state: "done" }, { text: "Characters ✓", state: "done" }, { text: "Analyze the clip · Gemini 3.8 Flash…", state: "current" }, { text: "Assemble the prompt", state: "waiting" },
]]);
check("G … Seedance's steps (the models are its own steps')", SV.prepStepsOf(SD, null).map((s) => s.text), ["Describe · Gemini 3.5 Flash…", "Transcribe", "Observe", "Brief", "Write"]);
const prep = st({ prepared: prepared(), edited: true });
// round 11 (CHANGES §3.7): Open the run moved to the second line (with Open the workflow) — the line ends at the cost
check("G prepared: \"Prepared with Wan 3.0 Prime · run 5e35 · $0.0051\" + Open the run (/history/<run>), Edited", [prep.kind, prep.kind === "prepared" && prep.text, prep.kind === "prepared" && prep.href, prep.kind === "prepared" && prep.edited], [
  "prepared", "Prepared with Wan 3.0 Prime · run 5e35 · $0.0051", `/history/${RUN}`, true,
]);
check("G Seedance's prepared line, its cost to the tenth of a cent; its note (the clip not sent)", (() => {
  const v = st({ model: SD, prepared: prepared({ model: "seedance", cost: 0.031, notes: [PV.PREPARE_NOTES.clipNotSent] }) });
  return v.kind === "prepared" ? [v.text, v.notes] : v;
})(), ["Prepared with Seedance 2.5 · run 5e35 · $0.031", [{ text: "The clip is not sent to Seedance 2.5 — Gemini watched it and wrote the prompt.", ink: false }]]);
check("G the model switched after Prepare → the note keeps the text (ink)", (() => {
  const v = st({ model: SD, prepared: prepared() });
  return v.kind === "prepared" ? v.notes : v;
})(), [{ text: "Written for Wan 3.0 Prime. Prepare again for Seedance 2.5 (≈ $0.05), or edit it yourself.", ink: true }]);
check("G the outfit changed since Prepare → the note (ink)", (() => {
  const v = st({ prepared: prepared({ outfitSig: "pick:w1" }), outfitSig: "none" });
  return v.kind === "prepared" ? v.notes : v;
})(), [{ text: "The outfit changed since Prepare: the prompt still dresses her from @Image4. Prepare again, or edit it.", ink: true }]);
check("G failed: Not prepared — the step's words. Nothing in the form changed. (+ Open the run)", (() => {
  const v = st({ prep: { state: "failed", words: "Analyze the clip · Gemini 3.8 Flash: no answer after 3 tries", runId: RUN } });
  return v.kind === "failed" ? [v.head + v.words, v.href] : v;
})(), ["Not prepared — Analyze the clip · Gemini 3.8 Flash: no answer after 3 tries. Nothing in the form changed.", `/history/${RUN}`]);
check("G running: Sent as it reads · run 7a1f · only Wan 3.0 Prime is paid; the prepared run is cancelled", [st({ running: { runId: RUN2, cancelledPrepared: true } }), st({ running: { runId: RUN2, cancelledPrepared: false } })].map((v) => (v.kind === "running" ? v.text : v)), [
  "Sent as it reads · run 7a1f · only Wan 3.0 Prime is paid; the prepared run is cancelled", "Sent as it reads · run 7a1f · only Wan 3.0 Prime is paid",
]);
check("G Prepare's button: Prepare / Prepare again, ≈ $0.01 / ≈ $0.05, the tooltip", [SV.STUDIO_COPY.prepare, SV.STUDIO_COPY.prepareAgain, SV.STUDIO_COPY.prepPrice, SV.STUDIO_COPY.prepTip("≈ $0.01")], [
  "Prepare", "Prepare again", { wan: "≈ $0.01", seedance: "≈ $0.05" }, "Gemini watches the clip and writes the prompt and the settings · ≈ $0.01 on your key · never the video",
]);
// the renders
state({ clip: null, characterId: ELENA, outfit: { mode: null, byHand: null } });
const empty = render("empty");
state({ outfit: { mode: "own", byHand: null } });
const fill = render("filled 2");
state({ prompt: "", prep: { state: "preparing", runId: RUN, model: "wan", steps } });
const preparing = render("preparing");
state({ prompt: WAN_TEXT + " Keep the goal behind her in frame.", prepared: prepared() });
const prepd = render("prepared + edited");
state({ prep: { state: "failed", words: "Analyze the clip · Gemini 3.8 Flash: no answer after 3 tries", runId: RUN } });
const failed = render("failed");
// round 11 (RULE-actions): the clip's header button reads `Pick ▾` (no "…")
check("G empty: Prepare disabled, Pick on the clip, the drop target, \"Pick a clip to see the price.\", Run disabled without a price", [
  /aria-disabled="true"[^>]*data-prepare/.test(empty), /data-change-clip="true">Pick<svg/.test(empty) && !/>Pick…</.test(empty), text(empty).includes("Drop a clip here"), text(empty).includes("Pick a clip to see the price."), /aria-disabled="true"[^>]*data-run/.test(empty), /data-run="true">[\s\S]*?<span class="p">/.test(empty),
], [true, true, true, true, true, false]);
// SR6 REPIN (BRIEF-SR6 "The footer", "The prompt pane"): the price line without the arithmetic — `480p · 14 s · on your key ·
// Run needs a prompt`, the arithmetic its title (was the line); the before line is gone — the status block holds Open the
// workflow alone (was `Prepare writes it from the clip, or type your own.` before it)
check("G filled (SR6): Prepare ≈ $0.01 enabled; \"480p · 14 s · on your key · Run needs a prompt\" (titled with the arithmetic); Run ≈ $0.86 disabled; no before line, Open the workflow", [
  /aria-disabled="false"[^>]*data-prepare="true"><svg[\s\S]*?<\/svg>Prepare<span class="p">≈ \$0.01<\/span>/.test(fill),
  /<span class="sv-price" title="480p · 14 s × \$0\.0612 · on your key · Run needs a prompt">480p · 14 s · on your key · Run needs a prompt<\/span>/.test(fill),
  /aria-disabled="true"[^>]*data-run="true">[\s\S]*?Run<span class="p">≈ \$0.86<\/span>/.test(fill), /data-status="before"><div class="l1"><span class="sp"><\/span><a class="ul" title="Video · Wan 3.0 Prime, in Workflows" data-open-workflow="true" href="\/workflows\/builtin:video">Open the workflow<\/a>/.test(fill) && !text(fill).includes(SV.STUDIO_COPY.before),
], [true, true, true, true]);
check("G preparing: the status steps, the skeleton where the text lands, Prepare and Run disabled", [
  text(preparing).includes("Preparing with Wan 3.0 Prime…"), text(preparing).includes("Analyze the clip · Gemini 3.8 Flash…"), count(preparing, /<span style="width:\d+%"><\/span>/) >= 9,
  /aria-disabled="true"[^>]*data-prepare/.test(preparing), /aria-disabled="true"[^>]*data-run/.test(preparing),
], [true, true, true, true, true]);
// round 11 (CHANGES §3.7, §8): the second line `Open the run · Open the workflow` (links in the sentence); Revert a quiet
// button (outlined, never underlined)
// SR6 REPIN (BRIEF-SR6 "The prompt pane"): the prompt's header has no character count (was `<n> characters`)
check("G prepared + edited: the line (the run id mono), the second line (Open the run · Open the workflow), Edited + Revert (a quiet button), no count (SR6), Prepare again, Run ≈ $0.86 enabled", [
  /Prepared with Wan 3.0 Prime · run <span class="mono">5e35<\/span> · \$0.0051<\/span>/.test(prepd) &&
    /<div class="lk" data-doors="true"><a class="ul" title="The run in History" data-open-run="true" href="\/history\/5e35aa00-0000-4000-8000-000000000001">Open the run<\/a><a class="ul" title="Video · Wan 3.0 Prime, in Workflows" data-open-workflow="true" href="\/workflows\/builtin:video">Open the workflow<\/a><\/div>/.test(prepd),
  /<span class="sv-edited" data-edited="true">Edited<\/span><button type="button" class="sv-ol q sv-rv" data-revert="true">Revert<\/button>/.test(prepd),
  !text(prepd).includes(`${(WAN_TEXT.length + 35).toLocaleString("en-US")} characters`) && !/<span class="c">/.test(prepd.slice(prepd.indexOf('class="sv-phd"'), prepd.indexOf("data-prepare"))), />Prepare again</.test(prepd), /aria-disabled="false"[^>]*data-run="true">[\s\S]*?Run<span class="p">≈ \$0.86<\/span>/.test(prepd),
], [true, true, true, true, true]);
check("G failed: the red block with the words and Open the run; the earlier form as it was", [
  /class="sv-red"><span class="w"><b>Not prepared<\/b> — Analyze the clip · Gemini 3.8 Flash: no answer after 3 tries. Nothing in the form changed.<\/span><a class="ul" href="\/history\//.test(failed),
], [true]);

// ── H ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
section("H the prompt: headings, tokens, chips");
const REF = "design/handoff-studio-2026-10-17/reference-data";
const wanReal = readFileSync(`${REF}/wan-prompt-example.txt`, "utf8");
const sdReal = readFileSync(`${REF}/seedance-prompt-example.txt`, "utf8");
const heads = (t: string) => SV.headingRanges(t).map(([s, e]) => t.slice(s, e));
check("H the section headings of the two real prompts (styled, still the text)", [heads(wanReal), heads(sdReal)], [
  ["Task:", "References:", "Subjects:", "Sound:", "Constraints:", "Extra instruction, which overrides anything above that it contradicts:"], ["Asset bindings:", "Summary:", "Subjects:", "Style:", "Shot list:", "Sound:", "Notes:"],
]);
const toks = (t: string) => [...new Set([...t.matchAll(SV.TOKEN_RE)].map((m) => `${m[0]}→${SV.slotOfToken(m[0])}`))];
check("H the tokens → the slot each points at (Wan's @ImageN, Seedance's @Image N + @Audio 1 — their orders differ)", [toks(wanReal), toks(sdReal)], [
  ["@Video1→clip", "@Image1→face", "@Image2→body", "@Image3→expressions", "@Image4→outfit"], ["@Image 1→face", "@Image 2→expressions", "@Image 3→body", "@Image 4→outfit", "@Audio 1→voice"],
]);
check("H the segments join back to the text exactly (both real prompts, edited or not)", [
  SV.segmentsOf(wanReal, null).map((s) => s.text).join("") === wanReal, SV.segmentsOf(sdReal, sdReal.slice(0, 2000)).map((s) => s.text).join("") === sdReal,
], [true, true]);
const thumbs = (expr: string) => ({ clip: { thumb: "p.jpg", title: "the clip" }, face: { thumb: "face.png", title: "Face" }, body: { thumb: "body.png", title: "Body" }, expressions: { thumb: expr, title: "Expressions" }, outfit: { thumb: null, title: "Outfit" } });
const before = promptHtml(WAN_TEXT, null, thumbs("e46.png"), SV.STUDIO_COPY.emptySlot);
const after = promptHtml(WAN_TEXT, null, thumbs("e28.png"), SV.STUDIO_COPY.emptySlot);
check("H a chip: contenteditable=false, its token in data-tok, the 14 px thumb of the picture NOW in the slot; a swap changes only the thumb", [
  /<span class="tk" contenteditable="false" data-tok="@Image3" title="Expressions"><img src="e46.png" alt="" draggable="false">@Image3<\/span>/.test(before),
  /data-tok="@Image3" title="Expressions"><img src="e28.png"/.test(after), before.replace(/e46\.png/g, "e28.png") === after,
], [true, true, true]);
check("H an empty slot's token (the outfit at None) is red with \"No picture in this slot\"", /<span class="tk empty" contenteditable="false" data-tok="@Image4" title="No picture in this slot">@Image4<\/span>/.test(before), true);
check("H the headings drawn as blocks; the space after the colon kept but not drawn", [/<span class="h">Task:<\/span><span class="hs"> <\/span>Reference /.test(before), /<span class="h">References:<\/span><span class="hs">\n<\/span>/.test(before)], [true, true]);
// round 11 (CHANGES §3.7): the numbers are the tiles' (her pictures are open)
check("H the placeholders (typed by hand; no clip)", [SV.STUDIO_COPY.placeholder.wan, SV.STUDIO_COPY.placeholderNoClip], [
  "Describe the copy, or press Prepare. Type @ to cite a picture: @Video1 the clip, then her pictures as their tiles show.", "The prompt lands here.",
]);

// ── I ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
section("I the edit marks + Revert");
const add = WAN_TEXT + " Keep the goal behind her in frame.";
const cut = (t: string, r: [number, number][]) => r.map(([s, e]) => t.slice(s, e));
check("I a sentence added at the end → only it is marked", cut(add, SV.markRanges(WAN_TEXT, add)), [" Keep the goal behind her in frame."]);
const swap = WAN_TEXT.replace("coffee cup", "green smoothie");
check("I a word swapped in the middle → only the new words", cut(swap, SV.markRanges(WAN_TEXT, swap)), ["green smoothie"]);
check("I a deletion marks nothing (Edited still shows); the same text marks nothing", [SV.markRanges(WAN_TEXT, WAN_TEXT.replace(" and nobody else", "")), SV.markRanges(WAN_TEXT, WAN_TEXT)], [[], []]);
const marked = promptHtml(add, WAN_TEXT, thumbs("e46.png"), SV.STUDIO_COPY.emptySlot);
check("I the mark in the markup (--m-mark: class mk)", /<span class="mk"> Keep the goal behind her in frame.<\/span>$/.test(marked), true);
state({ prompt: add, prepared: prepared(), settings: { wan: { ...SV.DEFAULT_SETTINGS.wan, resolution: "720p" }, seedance: { ...SV.DEFAULT_SETTINGS.seedance } } });
St.revert();
check("I Revert puts the prepared text and settings back", [T.get().draft.prompt === WAN_TEXT, T.get().draft.settings.wan.resolution], [true, "480p"]);

// ── J ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
section("J the settings per model");
const wanRows = SV.settingsRows(WAN, SV.DEFAULT_SETTINGS.wan, 14, null);
const sdRows = SV.settingsRows(SD, SV.DEFAULT_SETTINGS.seedance, 15, null);
check("J Wan: Resolution 480p · Length Auto · 14 s · Ratio adaptive · Sound On · Seed random; Seedance: 720p · Auto · 15 s · 9:16 · its only ratio (no menu)", [
  wanRows.map((r) => [r.label, r.value, r.menu]), sdRows.map((r) => [r.label, r.value, r.menu]),
], [
  [["Resolution", "480p", true], ["Length", "Auto · 14 s", true], ["Ratio", "adaptive", true], ["Sound", "On", true], ["Seed", "random", true]],
  [["Resolution", "720p", true], ["Length", "Auto · 15 s", true], ["Ratio", "9:16 · its only ratio", false]],
]);
check("J the options: Wan 2–14 s + Auto, the six ratios; Seedance 4–30 s + Auto", [
  wanRows[1].options.length, wanRows[1].options[1].label, wanRows[2].options.map((o) => o.value), sdRows[1].options.length, sdRows[1].options.at(-1)?.label,
], [14, "2 s", ["adaptive", "9:16", "16:9", "1:1", "4:3", "3:4"], 28, "30 s"]);
check("J a setting changed after Prepare is marked", SV.settingsRows(WAN, { ...SV.DEFAULT_SETTINGS.wan, resolution: "720p" }, 14, SV.DEFAULT_SETTINGS.wan).filter((r) => r.edited).map((r) => r.key), ["resolution"]);
check("J Prepare writes the settings (the seed back to random when it sends none)", SV.settingsFromPrepared(WAN, { ...SV.DEFAULT_SETTINGS.wan, seed: "42" }, { resolution: "720p", duration: 11, ratio: "9:16", audio: false }), { resolution: "720p", duration: "auto", ratio: "9:16", audio: false, seed: "" });

// ── K ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
section("K the price and Run (prices.md)");
const pw = SV.priceOf(WAN, { clipSeconds: 15, settings: SV.DEFAULT_SETTINGS.wan, rate: null, hasPrompt: true });
check("K Wan, a 0:15 clip: 480p · 14 s × $0.0612 · on your key · Run ≈ $0.86", [pw.breakdown, pw.runPrice, pw.seconds], ["480p · 14 s × $0.0612 · on your key", "≈ $0.86", 14]);
check("K … no prompt yet → \" · Run needs a prompt\"; no clip → \"Pick a clip to see the price.\" and no estimate", [
  SV.priceOf(WAN, { clipSeconds: 15, settings: SV.DEFAULT_SETTINGS.wan, rate: null, hasPrompt: false }).breakdown, SV.priceOf(WAN, { clipSeconds: null, settings: SV.DEFAULT_SETTINGS.wan, rate: null, hasPrompt: false }),
], ["480p · 14 s × $0.0612 · on your key · Run needs a prompt", { seconds: 0, rate: 0, usd: 0, breakdown: "Pick a clip to see the price.", runPrice: null }]);
const ps = SV.priceOf(SD, { clipSeconds: 15, settings: SV.DEFAULT_SETTINGS.seedance, rate: null, hasPrompt: true });
check("K Seedance, 0:15 at 720p: \"720p · 15 s × ≈ $0.30 · on your key\" (its own table: ≈ $0.300456 / s → ≈ $4.51 — §12.1, not the mock's flat $0.30)", [ps.breakdown, ps.runPrice], ["720p · 15 s × ≈ $0.30 · on your key", "≈ $4.51"]);
check("K the chosen length wins over the clip's; Wan's resolution tiers from the model table (720p $0.126, 1080p $0.252)", [
  SV.priceOf(WAN, { clipSeconds: 15, settings: { ...SV.DEFAULT_SETTINGS.wan, duration: 9 }, rate: null, hasPrompt: true }).breakdown,
  SV.priceOf(WAN, { clipSeconds: 11, settings: { ...SV.DEFAULT_SETTINGS.wan, resolution: "720p" }, rate: null, hasPrompt: true }).breakdown,
  SV.FALLBACK_RATE.wan["1080p"] === WAN_USD_PER_SECOND["1080p"],
], ["480p · 9 s × $0.0612 · on your key", "720p · 11 s × $0.126 · on your key", true]);
// QP1 (2026-10-21): the dry run's model step QUOTED on the user's key — the breakdown reads the quote
{
  const wq = [{ key: "video", kind: "model", usd: 1.764, paidBy: "key", text: "720P · $0.126 /s × 14 s · quoted on your key $1.76", quoted: true }];
  const sq = [{ key: "video", kind: "model", usd: 1.265472, paidBy: "key", text: "720p · without reference video · $0.1808 /s (estimated) × 7 s · quoted on your key ≈ $1.27", quoted: true, partial: true }];
  const wanQ = SV.priceOf(WAN, { clipSeconds: 10, settings: { ...SV.DEFAULT_SETTINGS.wan, resolution: "720p", duration: "auto" }, rate: SV.rateFromEstimate(wq), hasPrompt: true, quote: SV.quoteFromEstimate(wq) });
  const sdQ = SV.priceOf(SD, { clipSeconds: 7, settings: { ...SV.DEFAULT_SETTINGS.seedance, resolution: "720p", duration: "auto" }, rate: SV.rateFromEstimate(sq), hasPrompt: true, quote: SV.quoteFromEstimate(sq) });
  check("K (QP1) Wan quoted: \"720p · $0.126 /s × 10 s · quoted on your key $1.26\", Run $1.26, the tooltip", [wanQ.breakdown, wanQ.runPrice, wanQ.quoted, wanQ.tip], ["720p · $0.126 /s × 10 s · quoted on your key $1.26", "$1.26", true, "Quoted on your key — the price your key pays."]);
  check("K (QP1) Seedance quoted, partial: \"720p · quoted on your key ≈ $1.27 · 7 s\", Run ≈ $1.27, \"estimated from the clip\" in the tooltip", [sdQ.breakdown, sdQ.runPrice, /estimated from the clip/.test(sdQ.tip ?? "")], ["720p · quoted on your key ≈ $1.27 · 7 s", "≈ $1.27", true]);
  check("K (QP1) an unquoted dry run keeps the old words; quoteFromEstimate null", [SV.quoteFromEstimate([{ kind: "model", usd: 0.86, text: "480P · $0.0612 /s × 14 s ≈ $0.86 · your key" }]), SV.priceOf(WAN, { clipSeconds: 15, settings: SV.DEFAULT_SETTINGS.wan, rate: 0.0612, hasPrompt: true, quote: null }).breakdown], [null, "480p · 14 s × $0.0612 · on your key"]);
}
check("K the rate from the run route's dry run (the model step's words); none → null", [
  SV.rateFromEstimate([{ kind: "llm", usd: 0.01, text: "≈ $0.01" }, { kind: "model", usd: 0.8568, text: "480P · $0.0612 /s × 14 s ≈ $0.86 · your key" }]),
  SV.rateFromEstimate([{ kind: "model", usd: 4.5, text: "720p · $0.300456 /s (estimated) × 15 s ≈ $4.51 · your key" }]), SV.rateFromEstimate([]),
], [0.0612, 0.300456, null]);
check("K Run's label follows the state: Run → Running → Run again; the tooltip", [SV.STUDIO_COPY.run, SV.STUDIO_COPY.runningBtn, SV.STUDIO_COPY.runAgain, SV.STUDIO_COPY.runTip], ["Run", "Running", "Run again", "Run · ⌘⏎"]);

// ── L ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
section("L the refused blocks");
// ST1 REPIN (2026-11-05): the keys and the balance moved to Settings › Keys — "Top up on Settings" / "Connect it on Settings" → /settings#keys (was Costs, /credits)
check("L over the balance → its words + Top up on Settings; no key → Connect it on Settings; enough → none", [
  SV.refusalOf(WAN, { hasKey: true, balance: { usd: 0.41, text: "$0.41" }, usd: 0.8568 }), SV.refusalOf(SD, { hasKey: false, balance: null, usd: 4.5 }), SV.refusalOf(WAN, { hasKey: true, balance: { usd: 5, text: "$5.00" }, usd: 0.86 }),
], [
  { kind: "balance", text: "More than the $0.41 left on your key. This run needs ≈ $0.86.", phone: "More than the $0.41 left on your key.", action: "Top up on Settings", href: "/settings#keys" },
  { kind: "nokey", text: "No key for Seedance 2.5 yet. Runs are paid on your own key.", phone: "No key for Seedance 2.5 yet. Runs are paid on your own key.", action: "Connect it on Settings", href: "/settings#keys" },
  null,
]);

// ── M ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
section("M the stage and the session strip");
const t0 = Date.parse("2026-10-17T10:00:00Z");
const run = (o: Record<string, unknown> = {}) => ({ runId: RUN2, model: "wan" as const, status: "running" as const, startedAt: t0, video: null, error: null, characterName: "Elena/Valentine", resolution: "480p", seconds: 14, usd: 0.86, clip: { url: CLIP, poster: `${CLIP}.poster.jpg`, seconds: 15 }, ...o });
check("M the stage's header per state (CHANGES §5)", [
  SV.stageOf({ model: WAN, hasClip: false, run: null, now: t0 }), SV.stageOf({ model: WAN, hasClip: true, run: null, now: t0 }),
  SV.stageOf({ model: WAN, hasClip: true, run: run(), now: t0 + 48_000 }), SV.stageOf({ model: WAN, hasClip: true, run: run({ status: "done", video: `${CLIP}.out.mp4` }), now: t0 }),
], [
  { kind: "drop" }, { kind: "clip", title: "Stage", sub: "The clip, until you run" },
  { kind: "running", title: "Stage", sub: "run 7a1f · Wan 3.0 Prime", card: "Wan 3.0 Prime · running", time: "0:48 · usually 2–3 min" },
  { kind: "done", title: "Side by side", sub: "Elena/Valentine · run 7a1f · 0:14 · 480p · $0.86" },
]);
const ses = SV.sessionOf([run({ runId: "a1", startedAt: t0 - 9e5, status: "done", video: "x.mp4" }), run(), run({ runId: "b2", startedAt: t0 - 5e5, status: "done", video: "y.mp4", model: "seedance" })], RUN2);
check("M the session strip: \"This session · 3 runs · 1 running\", newest first, the current ringed, a running one blurred", [ses.head, ses.tiles.map((t) => [t.runId, t.current, t.running])], [
  "This session · 3 runs · 1 running", [[RUN2, true, true], ["b2", false, false], ["a1", false, false]],
]);
check("M empty session: its line", [SV.sessionOf([], null).head, SV.STUDIO_COPY.sessionEmpty], ["This session · 0 runs", "Your runs from this visit line up here."]);
state({ prompt: add, prepared: prepared({ cancelled: true }), runId: RUN2 }, { session: [run()] });
const running = render("running");
state({ prompt: add, prepared: prepared({ cancelled: true }), runId: RUN2 }, { session: [run({ status: "done", video: `${CLIP}.out.mp4` })] });
const done = render("done");
state({});
const clipStage = render("clip on stage");
// SR6 REPIN (BRIEF-SR6 "The stage"): no `Her version lands next to it when you run.` under the original (was drawn), the
// header `Stage` alone (was `Stage` + `The clip, until you run`), no session strip until a run (was `This session · 0 runs` +
// `Your runs from this visit line up here.`); with a run the strip is there
check("M the original: 0:15 · uses 0:00–0:14, the 3 px bar at 93.3 %; SR6: no wait line, `Stage` alone, no session strip before a run (one with a run)", [
  text(clipStage).includes("The original0:15 · uses 0:00–0:14"), /<span style="width:93.3%"><\/span>/.test(clipStage),
  !text(clipStage).includes(SV.STUDIO_COPY.waitLine) && /<div class="sv-shd"><span class="t">Stage<\/span><\/div>/.test(clipStage) && !/data-session=/.test(clipStage) && !text(clipStage).includes(SV.STUDIO_COPY.sessionEmpty),
  /data-session="true"/.test(running) && text(running).includes("This session · 1 run · 1 running"),
], [true, true, true, true]);
check("M running: the second card (Wan 3.0 Prime · running, 0:48 · usually 2–3 min), the leave line, the prompt dimmed, Run → Running (disabled)", [
  text(running).includes("Wan 3.0 Prime · running0:48 · usually 2–3 min"), text(running).includes("You can leave the page: it lands in Feed and History too."), /class="sv-pbody dim"/.test(running),
  /aria-disabled="true"[^>]*data-run="true">[\s\S]*?Running/.test(running), text(running).includes("Sent as it reads · run 7a1f · only Wan 3.0 Prime is paid; the prepared run is cancelled"),
], [true, true, true, true, true]);
check("PG Video running: no bar on the card (Wan sends no progress — never a bar that pretends), the time words as today; no bar on its session tile", [count(running, "pg-bar"), count(running, 'class="pb"'), text(running).includes("0:48 · usually 2–3 min")], [0, 0, true]);
check("M done: Side by side, her version beside the original (with the clip's tile: three players, none playing at rest), Open in History · Reuse · Download, Run again", [
  text(done).includes("Side by sideElena/Valentine · run 7a1f · 0:14 · 480p · $0.86"), count(done, "<video"), /href="\/history\/7a1f0000-0000-4000-8000-000000000002"[^>]*>Open in History</.test(done) || /data-open-history="true" href="\/history\/7a1f/.test(done),
  />Reuse</.test(done), />Download</.test(done), /data-run="true">[\s\S]*?Run again/.test(done),
], [true, 3, true, true, true, true]);
check("M the session strip in the markup: the head, the tile ringed + its title", [text(done).includes("This session · 1 run"), /class="t on" data-session-run="7a1f/.test(done)], [true, true]);

// ── N ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
section("N the phone (§9)");
check("N the tabs Inputs ∣ Prompt ∣ Stage; the dot on Stage while a result is new or running and another tab is lit", [SV.phoneTabsOf("inputs", true), SV.phoneTabsOf("stage", true).find((t) => t.key === "stage")?.dot], [
  [{ key: "inputs", label: "Inputs", on: true, dot: false }, { key: "prompt", label: "Prompt", on: false, dot: false }, { key: "stage", label: "Stage", on: false, dot: true }], false,
]);
state({ outfit: { mode: "own", byHand: null } });
const phone = render("phone inputs", true);
check("N the phone: the tabs (Inputs lit), the inputs at phone sizes, the action bar (Prepare ≈ $0.01 outline · Run ≈ $0.86 black)", [
  [...phone.matchAll(/data-pane="(inputs|prompt|stage)">([A-Za-z]+)/g)].map((m) => m[2]), /aria-selected="true" class="on" data-pane="inputs"/.test(phone), /class="sv-charbtn phone"/.test(phone),
  /class="sv-pprep"[^>]*data-prepare="true">Prepare<span class="p">≈ \$0.01<\/span>/.test(phone), /class="sv-prun"[^>]*data-run="true">[\s\S]*?Run<span class="p">≈ \$0.86<\/span>/.test(phone),
  /data-action-bar="true"><span class="hl-glass up"/.test(phone), /data-change-clip="true">Change</.test(phone),
], [["Inputs", "Prompt", "Stage"], true, true, true, true, true, true]);
// round 11 (CHANGES §3.1): the Model section went — the mode is the model (no switch, no line, on either screen)
check("N round 11: no Model section, no model line (phone)", [/data-section="model"|data-model=/.test(phone), text(phone).includes("Clips up to 14 s · $0.0612 / s on your key.")], [false, false]);

// ── O ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
section("O what Run sends");
const body = SV.runBodyOf({
  model: WAN, clip: `${CLIP}.trim-14.mp4`, characterId: ELENA, picks, outfit: { mode: "pick", id: HAND.id, url: HAND.url }, note: " Same walk.  Swap the ball for a coffee cup. ",
  prompt: add, settings: { ...SV.DEFAULT_SETTINGS.wan, seed: "4242" }, voice: null,
}, RUN2);
check("O Wan: builtin:video, ONE run: promptOverride = the prompt as on the page, analyze:false, the character entry (asset ids + the outfit), extra = the note, the settings", [body.ref, body.body], ["builtin:video", {
  inputs: {
    clip: `${CLIP}.trim-14.mp4`, characters: [{ characterId: ELENA, outfitId: HAND.id, refAssets: { face: "f23", body: "b45", expressions: "e46" } }], extra: "Same walk. Swap the ball for a coffee cup.",
    promptOverride: add, resolution: "480p", duration: "auto", analyze: false, ratio: "adaptive", audio: true, seed: 4242,
  },
  characterId: ELENA, id: RUN2,
}]);
const sdBody = SV.runBodyOf({ model: SD, clip: CLIP, characterId: ELENA, picks, outfit: { mode: "none", id: null, url: null }, note: "", prompt: "P", settings: SV.DEFAULT_SETTINGS.seedance, voice: "data:audio/mp4;base64,AAA" }, RUN2);
check("O Seedance: builtin:seedance, promptOverride, no analyze input (an override skips its every LLM step), ratio 9:16, the voice, None = outfitId null", [sdBody.ref, Object.keys(sdBody.body.inputs).sort(), sdBody.body.inputs.ratio, (sdBody.body.inputs.characters as { outfitId: unknown }[])[0].outfitId], [
  "builtin:seedance", ["characters", "clip", "duration", "promptOverride", "ratio", "resolution", "voice"], "9:16", null,
]);
// round 11: Own clothes and None are one state — one signature ("none"); a preparation saved with "own" is not a change
check("O the outfit signature (a change after Prepare adds the note); round 11: own = none", [SV.outfitSigOf({ mode: "own", id: null, url: null }), SV.outfitSigOf({ mode: "none", id: null, url: null }), SV.outfitSigOf({ mode: "pick", id: "x", url: "u" }), SV.outfitSigOf({ mode: "pick", id: null, url: "u" })], ["none", "none", "pick:x", "pick:u"]);

// ── P ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
section("P §11.1 the Copy price caps at 14 s");
const DRY = {
  steps: [{ key: "analysis", kind: "llm", usd: 0.01, paidBy: "app", text: "≈ $0.01" }, { key: "video", kind: "model", usd: 0.8568, paidBy: "key", text: "480P · $0.0612 /s × 14 s ≈ $0.86 · your key" }],
  names: [{ key: "analysis", kind: "llm", name: "Gemini 3.8 Flash" }, { key: "video", kind: "model", name: "Wan 3.0 Prime", bySeconds: true }], capSeconds: 14,
};
check("P a 0:15 reel: min(15, 14) × $0.0612 + $0.01 = ≈ $0.87 (the lightbox's Copy, the sheets — copyModel.priceOf)", CM.priceOf(DRY, [15]).totalText, "≈ $0.87");

// ── R ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
// (ST2, 2026-10-17 — the brief's "section C"; ST1 had used the letter C for the default pictures)
section("R the Carousel (ST2 — CHANGES §7, §9; carousel-plan.json, prices.md)");
{
  const CV = await import("@/components/studio/carouselView");
  const CarMod = await import("@/components/studio/useCarousel");
  const Car = ((CarMod as unknown as { default?: typeof CarMod }).default ?? CarMod) as typeof CarMod;
  const CarouselMode = comp(await import("@/components/studio/CarouselMode"));
  const { definition: CAR_DEF } = await import("@/lib/workflows/builtins/carousel");
  const PLANJ = JSON.parse(readFileSync("design/handoff-studio-2026-10-17/reference-data/carousel-plan.json", "utf8"));
  const D = CV.DEFAULT_PLAN_STATE;
  const step = (p: typeof D, s: "now" | "big" | "moment" | "pro", by: 1 | -1, times: number) => { let x = p; for (let i = 0; i < times; i++) x = CV.stepPlan(x, s, by); return x; };
  const ex2 = step(step(step(D, "big", 1, 1), "moment", 1, 1), "pro", 1, 1);
  const ex3 = step(step(step(D, "big", 1, 9), "moment", 1, 9), "pro", 1, 9);
  const priceOfState = (p: typeof D) => CV.carouselPriceOf({ n: CV.plannedOf(CV.planOf(p)).length, hasPhoto: true });
  check("R the plan's rules → the count and Run's estimate: carousel-plan.json's three examples (8 → ≈ $0.23, 11 → ≈ $0.31, 20 → ≈ $0.56)",
    [D, ex2, ex3].map((p) => [priceOfState(p).n, priceOfState(p).runPrice]), PLANJ.examples.map((e: { slides: number; run: string }) => [e.slides, e.run]));
  check("R the styles, their meanings and caps are carousel-plan.json's", CV.tilesOf(D).map((t) => [t.style, t.name, t.meaning, t.n]), PLANJ.styles.map((s: { key: string; name: string; meaning: string }) => [s.key, s.name, s.meaning, 2]));
  check("R the plan the run takes (types.ts's shape): default = { all four, perStyle 2 }; a tile's own count only where it differs; every tile off = none", [
    CV.planOf(D), CV.planOf(ex2), CV.planOf(CV.togglePlan(D, "now")), CV.planOf(["now", "big", "moment", "pro"].reduce((p, s) => CV.togglePlan(p, s as "now"), D)),
  ], [
    { styles: ["now", "big", "moment", "pro"], perStyle: 2 }, { styles: ["now", "big", "moment", "pro"], perStyle: 2, counts: { big: 3, moment: 3, pro: 3 } }, { styles: ["big", "moment", "pro"], perStyle: 2 }, null,
  ]);
  check("R Now runs 1–2, the others 1–6 (max 20); − fades at 1, + at the cap", [
    step(D, "now", 1, 3).counts.now, step(D, "big", 1, 9).counts.big, step(D, "pro", -1, 5).counts.pro, CV.tilesOf(D).map((t) => [t.canDec, t.canInc]), CV.tilesOf(step(D, "big", -1, 1)).find((t) => t.style === "big")?.canDec, CV.plannedOf(CV.planOf(ex3)).length,
  ], [2, 6, 1, [[true, false], [true, true], [true, true], [true, true]], false, 20]);
  check("R the price strings (prices.md): the breakdown; no photo; no style (not drawn); the tooltip says the read is app-paid", [
    priceOfState(D).breakdown, CV.carouselPriceOf({ n: 8, hasPhoto: false }).breakdown, CV.carouselPriceOf({ n: 0, hasPhoto: true }).breakdown, CV.carouselPriceOf({ n: 8, hasPhoto: true }).tip,
    CV.carouselPriceOf({ n: 8, hasPhoto: true, rate: 0.028 }).runPrice, CV.slideRateFromEstimate({ steps: [{ key: "read", kind: "llm", usd: 0.0009 }, { key: "edit", kind: "model", usd: 0.224 }] }, 8),
  ], [
    "8 slides × $0.028 · Nano Banana 2 · on your key", "Pick a photo to see the price.", "Pick at least one style.", "Run · ⌘⏎ — 8 × $0.028 on your key, plus the read ≈ $0.004 (Gemini 3.8 Flash, on your key)", "≈ $0.23", 0.028,
  ]);
  check("R (QP1) the Carousel's count line quoted: \"8 slides × $0.028 · Nano Banana 2 · quoted on your key\", Run ≈ $0.23", [CV.carouselPriceOf({ n: 8, hasPhoto: true, rate: 0.028, quoted: true }).breakdown, CV.carouselPriceOf({ n: 8, hasPhoto: true, rate: 0.028, quoted: true }).runPrice, CV.slideQuotedFromEstimate({ steps: [{ key: "edit", kind: "model", quoted: true }] })], ["8 slides × $0.028 · Nano Banana 2 · quoted on your key", "≈ $0.23", true]);
  check("R the slot keys in plan order (\"now · 1\" …)", CV.plannedOf(CV.planOf(D)).map((s) => s.key).join(), "now · 1,now · 2,big · 1,big · 2,moment · 1,moment · 2,pro · 1,pro · 2");

  // the run view → the stage, the poses
  const PH = "https://storage.realstagram.ai/uploads/u/photo.jpg";
  const RUNC = "8d2a0000-0000-4000-8000-0000000000c1";
  const sent = ["The hand slides to her cheek.", "Head tilts, soft smile.", "Arms up on the headrest.", "Leans back, phone up.", "Laughs off-camera.", "Pulls a sleeve over her hand and looks down.", "Chin on her shoulder.", "One arm up."];
  const order: ["now" | "big" | "moment" | "pro", number][] = [["now", 1], ["now", 2], ["big", 1], ["big", 2], ["moment", 1], ["moment", 2], ["pro", 1], ["pro", 2]];
  const view = (made: number, o: { status?: string; declined?: number; running?: number[]; read?: string; noPlan?: boolean } = {}) => ({
    id: RUNC, status: o.status ?? "running", inputs: { photo: PH, characterId: ELENA, faceAssetId: "f23", plan: { styles: ["now", "big", "moment", "pro"], perStyle: 2 } }, error: null,
    steps: [
      { key: "read", mapIndex: null, status: o.read ?? "done" },
      ...(o.noPlan ? [] : [{ key: "plan", mapIndex: null, status: "done", outputs: { slides: order.map(([style, n], i) => ({ idx: i + 1, style, n, sentence: sent[i], prompt: `P${i}`, images: [PH, `${S3}/f23.png`] })) } }]),
      { key: "edit", mapIndex: null, status: "running" },
      ...order.map((_, i) => ({
        key: "edit", mapIndex: i,
        status: i === o.declined ? "failed" : i < made ? "done" : o.running?.includes(i) ? "running" : "pending",
        error: i === o.declined ? "Content violates platform security policy and has been blocked." : null,
        outputs: i < made && i !== o.declined ? { image: `${PH}.slide-${i}.jpg` } : null,
      })),
    ],
  });
  const runR = CV.carouselRunOf(RUNC, view(3, { running: [3, 4] }), null);
  const doneR = CV.carouselRunOf(RUNC, view(8, { status: "done", declined: 5 }), null);
  const readingR = CV.carouselRunOf(RUNC, view(0, { read: "running", noPlan: true }), null);
  check("R the poses (§7.3): before Run the line; while reading (not drawn); after the read one row per slide, the declined one red", [
    CV.posesOf(null), CV.posesOf(readingR), (() => { const p = CV.posesOf(doneR); return p.kind === "lines" ? [p.sub, p.rows.length, p.rows[0], p.rows[5]] : p; })(), (() => { const p = CV.posesOf(runR); return p.kind === "lines" ? [p.sub, p.rows[2].tone, p.rows[3].tone] : p; })(),
  ], [
    { kind: "wait", text: "Written when you run: Gemini 3.8 Flash reads the photo and writes one line per slide (≈ $0.004, on your key). They show here, next to their slide." },
    { kind: "reading", sub: "Gemini 3.8 Flash · read · run 8d2a", text: "Gemini 3.8 Flash is reading the photo…" },
    ["8 lines · Gemini 3.8 Flash", 8, { key: "now · 1", text: "The hand slides to her cheek.", tone: "ink" }, { key: "moment · 2", text: "Pulls a sleeve over her hand and looks down. — declined, retry to try again", tone: "red" }],
    ["Gemini 3.8 Flash · read · run 8d2a", "ink", "mute"],
  ]);
  const planned8 = CV.plannedOf(CV.planOf(D));
  const sv = (run: typeof runR | null, hasPhoto = true) => CV.carouselStageOf({ hasPhoto, planned: planned8, run, characterName: "Elena/Valentine" });
  check("R the stage (§7.5): empty → the drop target; filled → 8 dashed slots + the hint; running 3 of 8 → \"run 8d2a · Nano Banana 2 · 3 of 8\", Making 4 of 8, the next ones sweep; done with a declined slide → The set, 7 of 8 slides · $0.20", [
    sv(null, false).kind, [sv(null).kind, sv(null).sub, sv(null).hint, sv(null).slots.length, sv(null).slots.every((x) => x.state === "waiting")],
    [sv(runR).kind, sv(runR).sub, sv(runR).making, sv(runR).hint, sv(runR).slots.map((x) => x.state).join()],
    [sv(doneR).kind, sv(doneR).title, sv(doneR).sub, sv(doneR).subPhone, sv(doneR).slots[5]],
  ], [
    "drop", ["filled", "8 slides land next to the original", "Change the plan and the slots and the price follow.", 8, true],
    ["running", "run 8d2a · Nano Banana 2 · 3 of 8", "Making 4 of 8", "You can leave the page: the set lands in Feed and History too.", "made,made,made,making,making,waiting,waiting,waiting"],
    ["done", "The set", "Elena/Valentine · run 8d2a · 7 of 8 slides · $0.20", "run 8d2a · 7 of 8 slides · $0.20", { key: "moment · 2", i: 5, state: "declined", url: null, words: "Declined by Nano Banana 2", retry: true }],
  ]);
  const fullR = CV.carouselRunOf(RUNC, view(8, { status: "done" }), null);
  const retried = CV.carouselRunOf(RUNC, view(8, { status: "done", declined: 5 }), { 5: { generationId: "g", status: "done", url: `${PH}.retry.jpg`, error: null } });
  const retrying = CV.carouselRunOf(RUNC, view(8, { status: "done", declined: 5 }), { 5: { generationId: "g", status: "running", url: null, error: null } });
  check("R all 8 made → \"8 of 8 slides · $0.23\"; a Retry running → the slot sweeps; a Retry landed → the slot filled, 8 of 8", [
    sv(fullR).sub, [sv(retrying).kind, sv(retrying).slots[5].state], [sv(retried).kind, sv(retried).sub, sv(retried).slots[5].url],
  ], ["Elena/Valentine · run 8d2a · 8 of 8 slides · $0.23", ["running", "making"], ["done", "Elena/Valentine · run 8d2a · 8 of 8 slides · $0.23", `${PH}.retry.jpg`]]);
  check("R the zip: the original first (00-original.jpg), then 01-now_1.jpg … (the declined one left out)", CV.setZipFiles(PH, doneR.slides).map((f) => f.name), ["00-original.jpg", "01-now_1.jpg", "02-now_2.jpg", "03-big_1.jpg", "04-big_2.jpg", "05-moment_1.jpg", "07-pro_1.jpg", "08-pro_2.jpg"]);

  // what Run sends; what a Retry sends
  const rb = CV.carouselRunBodyOf({ photo: PH, characterId: ELENA, faceAssetId: "f23", plan: CV.planOf(ex2)! }, RUNC);
  check("R Run = ONE run of builtin:carousel with the four inputs (photo, characterId, faceAssetId — an asset id —, plan), the page's id", [rb.ref, rb.body], ["builtin:carousel", {
    inputs: { photo: PH, characterId: ELENA, faceAssetId: "f23", plan: { styles: ["now", "big", "moment", "pro"], perStyle: 2, counts: { big: 3, moment: 3, pro: 3 } } }, characterId: ELENA, id: RUNC,
  }]);
  check("R the run's inputs are the definition's own keys (nothing else is sent)", Object.keys(rb.body.inputs).every((k) => CAR_DEF.inputs.some((i) => i.key === k)) && CAR_DEF.inputs.every((i) => i.key in rb.body.inputs), true);
  const edit = CAR_DEF.steps.find((s) => s.key === "edit")!;
  const fixed = Object.fromEntries(Object.entries(edit.with).filter(([k, v]) => !["model", "prompt", "images", "characterId", "analysisUsd"].includes(k) && !(typeof v === "string" && v.startsWith("$"))));
  const retry = CV.retryBodyOf({ prompt: "P5", images: [PH, `${S3}/f23.png`], characterId: ELENA, runId: RUNC, label: "moment · 2" }, "a0000000-0000-4000-8000-000000000005");
  check("R a slide's Retry = ONE model run of Nano Banana 2: the plan step's prompt + pictures for that slide, the edit step's fixed fields (pinned to the definition), her, a note", [retry.model, edit.with.model, retry.inputs, retry.note], [
    "google/nano-banana-2/edit-developer", "google/nano-banana-2/edit-developer", { prompt: "P5", images: [PH, `${S3}/f23.png`], ...fixed }, "Retry of moment · 2 · carousel run 8d2a (the Studio)",
  ]);
  check("R a slide the reader gave no pose (no prompt) has no Retry", CV.canRetry({ ...doneR.slides[5], prompt: null }), false);

  // the photo, the face, the hand-off words
  check("R the photo's lines and the mode row's source line per source", [
    CV.photoLinesOf({ url: PH, source: "history", id: "x#1", title: "Elena/Valentine", runId: "3c900000-0000-4000-8000-000000000001" }), CV.carouselSourceLineOf({ url: PH, source: "history", id: "x", title: "", runId: "3c900000-0000-4000-8000-000000000001" }, "Elena/Valentine"),
    CV.carouselSourceLineOf({ url: PH, source: "trending", id: "t#2", title: "@lena.moves", handle: "lena.moves", n: 2 }, null), CV.photoLinesOf({ url: PH, source: "trending", id: "t#2", title: "@lena.moves", handle: "lena.moves", n: 2 }).meta,
    CV.splitPick("abc#3"), CV.splitPick("-1004:3649"), CV.handleOfCopyName("lena.moves-3"),
  ], [
    { title: "Elena/Valentine", meta: "From History · run 3c90" }, "From History · run 3c90 · for Elena/Valentine", "From Trending · @lena.moves", "From Trending · photo 2", { id: "abc", n: 3 }, { id: "-1004:3649", n: 1 }, "@lena.moves",
  ]);
  check("R the face: her face pictures only, ★ first, the chosen one ringed (else the ★); faceIdOf falls back to the ★", [
    CV.faceThumbsOf(ELENA_C.assets.face, null).map((t) => [t.id, t.star, t.on]), CV.faceThumbsOf(ELENA_C.assets.face, "f44").map((t) => t.on), CV.faceIdOf(ELENA_C.assets.face, "gone"), CV.faceIdOf([], null),
  ], [[["f23", true, true], ["f44", false, false]], [false, true], "f23", null]);
  check("R the URL: ?mode=carousel&photo=history:<id>#<n> reads back; a photo alone means Carousel", [SV.readStudioParams("?mode=carousel&photo=history%3Aabc%231").photo, SV.readStudioParams("?photo=trending:-1004285810078:3649").mode], [{ source: "history", id: "abc#1" }, "carousel"]);

  // the panes rendered (the store's test door)
  const CT = Car.carouselTestHooks;
  T.set((x) => ({ ...x, characters: [ELENA_C as never], charError: null }));
  const photo = { url: PH, source: "history" as const, id: "abc#1", title: "Elena/Valentine", runId: "3c900000-0000-4000-8000-000000000001", characterId: ELENA };
  const cstate = (d: Record<string, unknown> = {}, s: Record<string, unknown> = {}) =>
    CT.set((x) => ({ ...x, user: null, photoBusy: false, photoError: null, askCharacter: false, runs: {}, rates: {}, ...s, draft: { ...CT.empty(), ...d } as never }));
  const crender = (name: string, phone = false, pane0: "inputs" | "plan" | "stage" = "inputs") => {
    const html = renderToStaticMarkup(h(CarouselMode as never, { phone, pane0 } as never));
    RENDERS.push({ name, html });
    return html;
  };
  cstate();
  const empty = crender("carousel empty");
  // round 11 (SR2 follow-up — RULE-actions): `Pick ▾`, no "…"
  check("R empty: Photo Pick / No photo yet; Plan · 8 slides + Default · 4 × 2; the poses' line; \"Pick a photo to see the price.\" with Run off; Drop a photo here + Upload · Library · History · Trending", [
    /data-change-photo="true">Pick<svg/.test(empty), text(empty).includes("No photo yetUpload · Library · History · a Trending post"), /data-plan-count="true">8 slides</.test(empty), />Default · 4 × 2</.test(empty),
    text(empty).includes("Written when you run: Gemini 3.8 Flash reads the photo"), /data-price="true">Pick a photo to see the price\.</.test(empty), /aria-disabled="true"[^>]*data-run="true"/.test(empty),
    text(empty).includes("Drop a photo hereOne photo becomes a set of her, seconds before and after it.UploadLibraryHistoryTrending"),
  ], [true, true, true, true, true, true, true, true]);
  cstate({ photo, characterId: ELENA });
  const filled = crender("carousel filled");
  // CS1 (2026-10-25) repinned: the 8 dashed slots are the strip's thumbs now (the old 3-column grid is gone)
  check("R filled: the photo's lines, her face thumbs (★ first and ringed, 40 wide, no +), the four tiles (checkbox on, name, cap, meaning, Poses − 2 +), 8 dashed slots in the strip, the breakdown + Run ≈ $0.23", [
    text(filled).includes("Elena/ValentineFrom History · run 3c90The original rides with the set as its first picture."), [...filled.matchAll(/data-face="(\w+)"/g)].map((m) => m[1]), /class="sv-th on" style="width:40px" data-face="f23"/.test(filled), /data-more/.test(filled),
    [...filled.matchAll(/class="sc-tile" data-tile="(\w+)" data-on="true"/g)].length, text(filled).includes("Nowup to 2A small change: the same moment, a breath later.Poses−2+"), /aria-disabled="true" class="fade"[^>]*data-inc="now"/.test(filled),
    [...filled.matchAll(/class="sc-th wait"[^>]*data-state="waiting"/g)].length, /data-price="true">8 slides × \$0\.028 · Nano Banana 2 · on your key</.test(filled), /aria-disabled="false"[^>]*data-run="true">[\s\S]*?Run<span class="p">≈ \$0\.23<\/span>/.test(filled),
    text(filled).includes("Her face pictures only. Sent only when her face shows in the photo."),
  ], [true, ["f23", "f44"], true, false, 4, true, true, 8, true, true, true]);
  cstate({ photo, characterId: ELENA, plan: CV.togglePlan(D, "big") });
  const offT = crender("carousel a tile off");
  check("R a tile off: transparent (class off), its box empty, the count and the price follow (6 slides, ≈ $0.17)", [/class="sc-tile off" data-tile="big" data-on="false"/.test(offT), /aria-checked="false" aria-label="Big" class="sc-box off"[^>]*><\/button>/.test(offT), /data-plan-count="true">6 slides</.test(offT), /Run<span class="p">≈ \$0\.17<\/span>/.test(offT)], [true, true, true, true]);
  cstate({ photo, characterId: ELENA, runId: RUNC }, { runs: { [RUNC]: { startedAt: t0, view: view(3, { running: [3, 4] }), sent: null, inSession: true, characterName: "Elena/Valentine" } } });
  const crun = crender("carousel running");
  // CS1 repinned: the states are read off the strip (the photo first), not the old grid
  check("R running: the stage's sub, the strip's slots made / sweeping after the photo, Making 4 of 8 (off, a spinner), the plan locked, the session strip's stack (its count, a spinner)", [
    text(crun).includes("Stagerun 8d2a · Nano Banana 2 · 3 of 8"), [...crun.matchAll(/class="sc-th [^"]*"[^>]*data-state="(\w+)"/g)].map((m) => m[1]).join(), /aria-disabled="true"[^>]*data-run="true"><span class="sv-spin on"[^>]*><\/span>Making 4 of 8<\/button>/.test(crun),
    /class="sc-tiles lock"/.test(crun), /class="t stack on run"[^>]*>[\s\S]*?<span class="c">8<\/span>/.test(crun), text(crun).includes("This session · 1 run · 1 running"),
  ], [true, "photo,made,made,made,making,making,waiting,waiting,waiting", true, true, true, true]);
  const crunP = crender("carousel running phone stage", true, "stage");
  check("PG Carousel running 3 of 8: the header's 2 px bar at 38 (ink on edge, labelled \"3 of 8 slides\") on desktop and the phone's Stage tab; the stack tile's bar on media", [
    /<div class="sv-shd">[\s\S]*?<span class="pg-bar" role="progressbar"[^>]*aria-valuenow="38" aria-label="3 of 8 slides" data-pct="38"><span style="width:38%"><\/span><\/span><\/div>/.test(crun),
    /<div class="hd">[\s\S]*?<span class="pg-bar"[^>]*data-pct="38">/.test(crunP), /class="t stack on run"[\s\S]*?<span class="pg-bar media"[^>]*data-pct="38">/.test(crun),
  ], [true, true, true]);
  cstate({ photo, characterId: ELENA, runId: RUNC }, { runs: { [RUNC]: { startedAt: t0, view: view(8, { status: "done", declined: 5 }), sent: null, inSession: true, characterName: "Elena/Valentine" } } });
  const cdone = crender("carousel done");
  // CS1 repinned: the declined slot is a red thumb in the strip (its words in the tooltip); its Retry sits under the big
  // slide when that slide is the big one (section CS1)
  check("R done + declined: The set + its sub, the red thumb (\"moment · 2 · Declined by Nano Banana 2\"), Download all · Open in History · Reuse, Run again ≈ $0.23, the red pose line", [
    text(cdone).includes("The setElena/Valentine · run 8d2a · 7 of 8 slides · $0.20"), /class="sc-th bad" title="moment · 2 · Declined by Nano Banana 2" aria-label="moment · 2" data-entry="moment · 2" data-state="declined"><\/button>/.test(cdone),
    text(cdone).includes("Download allOpen in HistoryReuse"), /data-run="true">[\s\S]*?Run again<span class="p">≈ \$0\.23<\/span>/.test(cdone), /class="t red">Pulls a sleeve over her hand and looks down\. — declined, retry to try again</.test(cdone),
    /href="\/history\/8d2a0000-0000-4000-8000-0000000000c1"/.test(cdone),
  ], [true, true, true, true, true, true]);
  cstate({ photo, characterId: ELENA });
  const pplan = crender("carousel phone plan", true, "plan");
  check("R the phone's Plan tab (§9): Inputs ∣ Plan ∣ Stage (Plan lit), \"8 slides\" + Default · 4 × 2, four rows with the 44 targets (a 22 px box) and the 44 stepper, the phone's meanings, the poses line; the action bar: the breakdown + Run ≈ $0.23", [
    [...pplan.matchAll(/data-pane="(\w+)">(\w+)/g)].map((m) => m[2]).join(), /aria-selected="true" class="on" data-pane="plan"/.test(pplan), [...pplan.matchAll(/class="box44"/g)].length, [...pplan.matchAll(/class="sc-box big"/g)].length, [...pplan.matchAll(/class="sc-pstep"/g)].length,
    text(pplan).includes("NowThe same moment, a breath later."), text(pplan).includes("MomentWhat she does a few seconds later."), text(pplan).includes("The poses are written when you run (Gemini 3.8 Flash, ≈ $0.004, on your key) and show under each slide on the Stage."),
    /data-action-bar="true"><span class="hl-glass up"[^>]*><\/span><span class="sc-pprice" data-price="true">8 slides × \$0\.028 · Nano Banana 2 · on your key<\/span><button[^>]*class="sv-prun sc"/.test(pplan), /Run<span class="p">≈ \$0\.23<\/span>/.test(pplan),
  ], ["Inputs,Plan,Stage", true, 4, 4, 4, true, true, true, true, true]);
  cstate({ photo, characterId: ELENA, runId: RUNC }, { runs: { [RUNC]: { startedAt: t0, view: view(8, { status: "done", declined: 5 }), sent: null, inSession: true, characterName: "Elena/Valentine" } } });
  const pstage = crender("carousel phone stage", true, "stage");
  // CS1 repinned: the big slide (the set's first), then the strip with the photo first (the old 3-column grid is gone)
  check("R the phone's Stage: the big slide, then the strip with the photo first; Download all · History · Reuse; then the poses", [
    /<div class="sc-bigwrap phone"><div class="sc-big made open" data-big="now · 1"[\s\S]*?<div class="sc-strip phone"[^>]*><button[^>]*class="sc-th photo"/.test(pstage), text(pstage).includes("Download allHistoryReuse"), text(pstage).includes("The poses · Gemini 3.8 Flash"), text(pstage).includes("The setrun 8d2a · 7 of 8 slides · $0.20"),
  ], [true, true, true, true]);
  const cwords = JSON.stringify(CV.CAROUSEL_COPY) + JSON.stringify(CV.STYLE_COPY);
  check("R every step names its model; no host name; free never shown in the Carousel's words", [/atlas|openrouter|runpod/i.test(cwords), /\$0(\.0+)?(?![.\d])/.test(cwords), /\bfree\b/i.test(cwords)], [false, false, false]);
  check("R the docs: STUDIO.md has the Carousel; CAROUSELS.md points at the Studio", [/^## Carousel/m.test(readFileSync("docs/STUDIO.md", "utf8")), /Studio/.test(readFileSync("docs/CAROUSELS.md", "utf8"))], [true, true]);

  // ── CS1 (2026-10-25 — opus5-changes/2026-10-25-carousel-stage/BRIEF.md): one big slide, a strip of the others ──────────
  section("CS1 the Carousel stage: one big slide, the strip (the photo first), the selection rules, the \"3 / 8\" words");
  const at = (min: number) => `2026-10-25T12:${String(min).padStart(2, "0")}:00.000Z`;
  /** the run view with each made slide's finishedAt (`times[i]` = its minute; absent = none) */
  const timed = (made: number, times: number[], o: Parameters<typeof view>[1] = {}) => {
    const v = view(made, o);
    return { ...v, steps: v.steps.map((x) => (x.key === "edit" && typeof x.mapIndex === "number" && x.status === "done" && times[x.mapIndex] !== undefined ? { ...x, finishedAt: at(times[x.mapIndex]) } : x)) };
  };
  const stripOf = (run: ReturnType<typeof CV.carouselRunOf> | null, hasPhoto = true) => {
    const stage = CV.carouselStageOf({ hasPhoto, planned: planned8, run, characterName: "Elena/Valentine" });
    return CV.carouselStripOf({ stage, run, photo: hasPhoto ? (run?.photo ?? PH) : null });
  };
  const filledS = stripOf(null);
  check("CS1 the strip's order: the photo first (\"Photo\"), then every slot in plan order; before Run every slot waits; the drop target has none", [
    filledS.map((e) => e.key).join(), filledS.map((e) => e.state).join(), filledS[0].label, filledS[0].url, stripOf(null, false),
  ], ["photo,now · 1,now · 2,big · 1,big · 2,moment · 1,moment · 2,pro · 1,pro · 2", "photo,waiting,waiting,waiting,waiting,waiting,waiting,waiting,waiting", "Photo", PH, []]);
  // slides 0 and 2 landed at :06 and :07, slide 1 at :08 (out of order); 3 and 4 making
  const mk = CV.carouselRunOf(RUNC, timed(3, [6, 8, 7], { running: [3, 4] }), null);
  const mkS = stripOf(mk);
  check("CS1 a set being made: the strip's states and pictures (the made ones; a slide being made carries none of its own — the thumb shows the photo dimmed); when each landed (its edit item's finishedAt)", [
    mkS.map((e) => `${e.state}:${e.url ? "pic" : "-"}`).join(), mkS.filter((e) => e.kind === "slide").slice(0, 3).map((e) => e.doneAt), mk.slides[3].doneAt,
  ], ["photo:pic,made:pic,made:pic,made:pic,making:-,making:-,waiting:-,waiting:-,waiting:-", [Date.parse(at(6)), Date.parse(at(8)), Date.parse(at(7))], null]);
  check("CS1 the newest slide = the one that landed last (now · 2 at :08, not big · 1 — the last in plan order); without times, the last made in plan order; none landed → none", [
    CV.newestSlideOf(mkS)?.key, CV.newestSlideOf(stripOf(CV.carouselRunOf(RUNC, view(3, { running: [3, 4] }), null)))?.key, CV.newestSlideOf(stripOf(CV.carouselRunOf(RUNC, view(0, { running: [0, 1] }), null))),
  ], ["now · 2", "big · 1", null]);

  // the selection rules (the brief's ◆): a sequence of run views on ONE stage, the focus carried along
  const F = CV.stageFocusOf;
  const r0 = stripOf(CV.carouselRunOf(RUNC, view(0, { running: [0, 1] }), null));
  const r1 = stripOf(CV.carouselRunOf(RUNC, timed(1, [6], { running: [1, 2] }), null));
  const r2 = stripOf(CV.carouselRunOf(RUNC, timed(3, [6, 8, 7], { running: [3, 4] }), null));
  const r3 = stripOf(CV.carouselRunOf(RUNC, timed(4, [6, 8, 7, 9], { running: [4, 5] }), null));
  const rDone = stripOf(CV.carouselRunOf(RUNC, timed(8, [6, 8, 7, 9, 10, 11, 12, 13], { status: "done" }), null));
  const f0 = F(null, { runId: RUNC, entries: r0, making: true })!;
  const f1 = F(f0, { runId: RUNC, entries: r1, making: true })!;
  const f2 = F(f1, { runId: RUNC, entries: r2, making: true })!;
  const f3 = F(f2, { runId: RUNC, entries: r3, making: true })!;
  const fEnd = F(f3, { runId: RUNC, entries: rDone, making: false })!;
  check("CS1 while the set is made: the photo until the first slide lands, then the NEWEST slide each time one lands; done → it stays where it was (no jump at the end)", [
    [f0.key, f0.by], [f1.key, f1.by], [f2.key, f2.by], [f3.key, f3.by], [fEnd.key, fEnd === f3],
  ], [["photo", "auto"], ["now · 1", "auto"], ["now · 2", "auto"], ["big · 2", "auto"], ["big · 2", true]]);
  const u1 = CV.pickFocus(RUNC, "now · 1");
  const u2 = F(u1, { runId: RUNC, entries: r3, making: true })!;
  const u3 = F(u2, { runId: RUNC, entries: rDone, making: false })!;
  const uP = F(CV.pickFocus(RUNC, "photo"), { runId: RUNC, entries: r3, making: true })!;
  check("CS1 the user's own pick is kept while the set is made and after (no jumping after a click) — the photo too", [[u2.key, u2.by, u2 === u1], [u3.key, u3 === u1], [uP.key, uP.by]], [["now · 1", "user", true], ["now · 1", true], ["photo", "user"]]);
  const RUN2C = "9e1b0000-0000-4000-8000-0000000000c2";
  const failedS = stripOf(CV.carouselRunOf(RUNC, view(0, { status: "failed" }), null));
  check("CS1 a set opened after it finished → its FIRST made slide; nothing made → the photo; before Run → the photo; a new run on the stage starts over (the photo while none landed); a pick that vanished (the plan shrank) → the rule; the drop target → none", [
    F(null, { runId: RUNC, entries: rDone, making: false })?.key, F(null, { runId: RUNC, entries: failedS, making: false })?.key, F(null, { runId: null, entries: filledS, making: false })?.key,
    F(u3, { runId: RUN2C, entries: r0, making: true })?.key, F(CV.pickFocus(null, "pro · 2"), { runId: null, entries: stripOf(null).slice(0, 5), making: false })?.key, F(null, { runId: null, entries: [], making: false }),
  ], ["now · 1", "photo", "photo", "photo", "photo", null]);
  check("CS1 the rule settles in one pass (the page stores it during render): the same inputs give back the same object", [
    F(f2, { runId: RUNC, entries: r2, making: true }) === f2, F(fEnd, { runId: RUNC, entries: rDone, making: false }) === fEnd, F(f0, { runId: RUNC, entries: r0, making: true }) === f0,
  ], [true, true, true]);
  check("CS1 ← / → (the arrows, the swipe): the neighbour, clamped at the ends (none past them); the header's words: \"Photo\", \"3 / 8\" (the slide's place among the slides), \"8 / 8\"", [
    CV.stepKeyOf(rDone, "photo", 1), CV.stepKeyOf(rDone, "photo", -1), CV.stepKeyOf(rDone, "pro · 2", 1), CV.stepKeyOf(rDone, "big · 1", -1),
    CV.positionOf(rDone, "photo"), CV.positionOf(rDone, "big · 1"), CV.positionOf(rDone, "pro · 2"), CV.positionOf(stripOf(null).slice(0, 7), "moment · 2"), CV.positionOf(rDone, "gone"),
  ], ["now · 1", null, null, "now · 2", "Photo", "3 / 8", "8 / 8", "6 / 6", ""]);
  const lbI = CV.carouselLightboxItemsOf({ entries: stripOf(doneR), run: doneR, name: "Elena/Valentine", photoAr: 0.8 });
  check("CS1 Open → the lightbox's items: the photo (its measured shape, 4:5) + the MADE slides (the declined one left out); a slide names her and the model, carries the photo as its Made from (Side by side there) and its place", [
    lbI.map((x) => x.key).join(), [lbI[0].name, lbI[0].ratio, lbI[0].ar, lbI[0].sources.length, lbI[0].url], [lbI[1].name, lbI[1].ratio, lbI[1].id, lbI[1].url, lbI[1].sources[0].url, lbI[1].info], lbI.every((x) => !x.video),
  ], [
    "photo,now · 1,now · 2,big · 1,big · 2,moment · 1,pro · 1,pro · 2", ["Photo", "4:5", 0.8, 0, PH],
    ["Elena/Valentine · Nano Banana 2", "3:4", "8d2a · now · 1", `${PH}.slide-0.jpg`, PH, [{ label: "Run", value: "8d2a" }, { label: "Slide", value: "now · 1 · 1 of 8" }]], true,
  ]);

  // the stage rendered
  const srender = (name: string, phone: boolean, stage0?: string) => {
    const html = renderToStaticMarkup(h(CarouselMode as never, { phone, pane0: "stage", stage0 } as never));
    RENDERS.push({ name, html });
    return html;
  };
  const bigOf = (html: string) => /<div class="sc-big ([^"]*)" data-big="([^"]+)" data-state="(\w+)"/.exec(html)?.slice(1, 4) ?? null;
  const posOf = (html: string) => /data-pos="true">([^<]+)</.exec(html)?.[1] ?? null;
  const navOf = (html: string) => [...html.matchAll(/data-nav="(\w+)"/g)].map((m) => m[1]).join();
  const ringOf = (html: string) => [...html.matchAll(/class="sc-th [^"]*\bon" [^>]*aria-current="true" data-entry="([^"]+)"/g)].map((m) => m[1]);
  const actsOf = (html: string) => text(/<div class="sc-acts" data-stage-acts="true">([\s\S]*?)<\/div><\/div>/.exec(html)?.[1] ?? "");
  cstate({ photo, characterId: ELENA, runId: RUNC }, { runs: { [RUNC]: { startedAt: t0, view: view(8, { status: "done", declined: 5 }), sent: null, inSession: true, characterName: "Elena/Valentine" } } });
  const sd = srender("carousel cs1 done", false);
  check("CS1 a finished set opens on its first slide BIG: the original over its 400 thumb (a click opens it), the ink ring on its thumb, \"1 / 8\" in the header, both arrows (the photo before it), Open · Download | Download all · Open in History · Reuse", [
    bigOf(sd), /<img src="https:\/\/storage\.realstagram\.ai\/uploads\/u\/photo\.jpg\.slide-0\.jpg" alt="" draggable="false" style="background-image:url\(&quot;https:\/\/storage\.realstagram\.ai\/cdn-cgi\/image\/width=400,[^"]*slide-0\.jpg&quot;\)"\/>/.test(sd),
    ringOf(sd), posOf(sd), navOf(sd), actsOf(sd), /<div class="sv-shd"><span class="t">The set<\/span><span class="s">Elena\/Valentine · run 8d2a · 7 of 8 slides · \$0\.20<\/span><span class="pos" data-pos="true">1 \/ 8<\/span>/.test(sd),
  ], [["made open", "now · 1", "made"], true, ["now · 1"], "1 / 8", "prev,next", "OpenDownloadDownload allOpen in HistoryReuse", true]);
  const sdec = srender("carousel cs1 declined picked", false, "moment · 2");
  check("CS1 the declined slide picked: big and red with its words, \"6 / 8\", its Retry · $0.028 (the existing per-slide retry) before the set's actions; no Open / Download (no picture)", [
    bigOf(sdec), /<div class="sc-big bad"[^>]*><span class="w">Declined by Nano Banana 2<\/span><span class="tl">moment · 2<\/span>/.test(sdec), posOf(sdec), ringOf(sdec), actsOf(sdec), /data-retry="moment · 2">Retry · \$0\.028</.test(sdec),
  ], [["bad", "moment · 2", "declined"], true, "6 / 8", ["moment · 2"], "Retry · $0.028Download allOpen in HistoryReuse", true]);
  const sph = srender("carousel cs1 photo picked", false, "photo");
  const slast = srender("carousel cs1 last picked", false, "pro · 2");
  check("CS1 the photo picked: big, labelled \"Photo\", \"Photo\" in the header, no ← arrow; the last slide: \"8 / 8\", no → arrow", [
    bigOf(sph), /<span class="tl">Photo<\/span>/.test(sph), posOf(sph), navOf(sph), posOf(slast), navOf(slast),
  ], [["photo open", "photo", "photo"], true, "Photo", "next", "8 / 8", "prev"]);
  cstate({ photo, characterId: ELENA, runId: RUNC }, { runs: { [RUNC]: { startedAt: t0, view: timed(3, [6, 8, 7], { running: [3, 4] }), sent: null, inSession: true, characterName: "Elena/Valentine" } } });
  const smk = srender("carousel cs1 making", false);
  const smk2 = srender("carousel cs1 making picked", false, "big · 2");
  check("CS1 while made: the NEWEST landed slide is big (now · 2, \"2 / 8\"); a slide being made = the photo dimmed with the sweep bar (thumb and big), one not started = dashed; no set actions yet; the leave line", [
    bigOf(smk), posOf(smk), /class="sc-th making" title="big · 2" aria-label="big · 2" data-entry="big · 2" data-state="making"><img src="[^"]*width=200[^"]*photo\.jpg"[^>]*\/><span class="pg-bar media sweep"/.test(smk),
    /class="sc-th wait" title="moment · 2" aria-label="moment · 2" data-entry="moment · 2" data-state="waiting"><\/button>/.test(smk), /data-set-acts/.test(smk),
    bigOf(smk2), /<div class="sc-big making"[^>]*><img src="[^"]*width=400[^"]*photo\.jpg"[^>]*\/><span class="pg-bar media sweep"/.test(smk2), text(smk).includes("You can leave the page: the set lands in Feed and History too."),
  ], [["made open", "now · 2", "made"], "2 / 8", true, true, false, ["making", "big · 2", "making"], true, true]);
  cstate({ photo, characterId: ELENA });
  const sfill = srender("carousel cs1 filled", false);
  check("CS1 before Run: the photo big (\"Photo\"), the strip = the photo + 8 dashed slots, Open · Download for the photo, the hint", [
    bigOf(sfill), posOf(sfill), ringOf(sfill), [...sfill.matchAll(/class="sc-th wait"/g)].length, actsOf(sfill), text(sfill).includes("Change the plan and the slots and the price follow."),
  ], [["photo open", "photo", "photo"], "Photo", ["photo"], 8, "OpenDownload", true]);
  cstate({ photo, characterId: ELENA, runId: RUNC }, { runs: { [RUNC]: { startedAt: t0, view: view(8, { status: "done", declined: 5 }), sent: null, inSession: true, characterName: "Elena/Valentine" } } });
  const pdone = srender("carousel cs1 phone done", true);
  const pdec = srender("carousel cs1 phone declined", true, "moment · 2");
  check("CS1 the phone's Stage: \"1 / 8\" in the header, the big slide with both arrows, the strip (56 — the phone's class), Open · Download (44, two) over Download all · History · Reuse; a declined one: its Retry alone; then the poses", [
    /<div class="hd"><span class="t">The set<\/span><span class="s">run 8d2a · 7 of 8 slides · \$0\.20<\/span><span class="pos" data-pos="true">1 \/ 8<\/span>/.test(pdone), navOf(pdone), /class="sc-strip phone"/.test(pdone),
    text(/<div class="sc-pacts" data-slide-acts="true">([\s\S]*?)<\/div>/.exec(pdone)?.[1] ?? ""), /<\/div><div class="sv-acts phone" data-set-acts="true">/.test(pdone),
    text(/<div class="sc-pacts one" data-slide-acts="true">([\s\S]*?)<\/div>/.exec(pdec)?.[1] ?? ""), text(pdone).includes("The poses · Gemini 3.8 Flash"),
  ], [true, "prev,next", true, "OpenDownload", true, "Retry · $0.028", true]);
  const ccss = readFileSync("src/components/studio/studio.css", "utf8");
  check("CS1 the sizes: the big slide = the largest 3:4 the pane allows (a size container; ≤ 1200), the strip's thumbs 48 × 64 (42 × 56 on the phone), the Feed's ink ring; the old grid's rules gone", [
    /\.sc-bigwrap\{[^}]*container-type:size/.test(ccss), /\.sc-big\{[^}]*height:min\(100cqh,calc\(100cqw \* 4 \/ 3\),1200px\);aspect-ratio:3\/4/.test(ccss), /\.sc-th\{[^}]*width:48px;height:64px/.test(ccss), /\.sc-strip\.phone \.sc-th\{width:42px;height:56px\}/.test(ccss),
    /\.sc-th\.on::after\{[^}]*box-shadow:inset 0 0 0 2px var\(--m-ink\)/.test(ccss), /\.sc-(orig|grid|slot|pgrid|set)\b/.test(ccss),
  ], [true, true, true, true, true, false]);
  check("CS1 the docs: STUDIO.md's Carousel has the stage paragraph (CS1); REPORT.md names it", [/CS1/.test(readFileSync("docs/STUDIO.md", "utf8")), /CS1/.test(readFileSync("REPORT.md", "utf8"))], [true, true]);
  CT.set((x) => ({ ...x, draft: CT.empty() as never, runs: {} }));
}

// ── S ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
// (ST3, 2026-10-17 — the Image mode: a Qwen 2.1 swap by hand; opus5-changes/2026-10-17-studio/st3/BRIEF.md §2)
section("S the Image mode (ST3 — the brief §1)");
{
  const IV = await import("@/components/studio/imageView");
  const ImMod = await import("@/components/studio/useImage");
  const Im = ((ImMod as unknown as { default?: typeof ImMod }).default ?? ImMod) as typeof ImMod;
  const ImageMode = comp(await import("@/components/studio/ImageMode"));
  const PageMod = await import("@/components/studio/StudioPage");
  const ModeRow = named<AnyComp>(PageMod, "ModeRow");
  const { definition: IMG_DEF } = await import("@/lib/workflows/builtins/image");
  const { estSwapUsd } = await import("@/lib/pricing");
  const PS = await import("@/components/studio/photoShare");
  const PH = `https://storage.realstagram.ai/uploads/${U}/photos/car-selfie.jpg`;
  const RUNI = "9b1c0000-0000-4000-8000-0000000000a1";
  const OUT = (k: number) => `https://storage.realstagram.ai/swaps/${U}/${RUNI}/output_${k}.png`;
  const PHOTO = { url: PH, source: "history" as const, id: "abc#1", title: "Elena/Valentine", runId: "3c900000-0000-4000-8000-000000000001", characterId: ELENA };
  const OUTFIT = { id: "0f000000-0000-4000-8000-000000000001", url: "https://storage.realstagram.ai/wardrobe/u/outfit.png", name: "Red dress" };

  // the mode row (round 11, SR1 REPIN — the switch is gone, CHANGES §1.3): ‹ Studio · Image (h1) · the source line
  const sw = renderToStaticMarkup(h(ModeRow as never, { path: "image", source: "", empty: true, onStartOver: () => {} } as never));
  check("S the mode row (round 11): ‹ Studio → the door, Image as the h1, no switch, the idle line; ?mode=image reads back with its photo + for; its href is /studio/image", [
    /<a class="sv-back" title="Back to the Studio’s front door" data-back="true" href="\/studio">/.test(sw) || /href="\/studio"[^>]*class="sv-back"/.test(sw) || /class="sv-back"[^>]*href="\/studio"/.test(sw), /<h1>Image<\/h1>/.test(sw), /data-mode-link|sv-modes/.test(sw), text(sw).includes("Put her in a photo."),
    SV.readStudioParams(`?mode=image&photo=history%3Aabc%231&for=${ELENA}`), SV.studioImageHref("history", "abc#1", ELENA), SV.readStudioParams("?photo=trending:-1004:1").mode,
  ], [true, true, false, true, { mode: "image", reel: null, for: ELENA, photo: { source: "history", id: "abc#1" } }, `/studio/image?photo=history%3Aabc%231&for=${ELENA}`, "carousel"]);

  // pinned to the built-in
  const swap = IMG_DEF.steps.find((s) => s.kind === "gpu")!;
  const inp = (k: string) => IMG_DEF.inputs.find((i) => i.key === k)!;
  check("S pinned to builtins/image.ts: Prepare stops after `final` (prepareStopOf finds the gpu step); its worker; Steps 20/40/60/80 default 80; Batch 1–3; Extras ≤ 5; LUT 0–1 · 0.3; Size 0.25–2.5; the notes ≤ 2000", [
    PV.prepareStopOf(IMG_DEF), IV.IMAGE_STOP, swap.with?.worker === IV.IMAGE_WORKER, inp("steps").options, inp("steps").default, [inp("batch").min, inp("batch").max], inp("extras").maxItems,
    [inp("lutStrength").min, inp("lutStrength").max, inp("lutStrength").default], [inp("megapixels").min, inp("megapixels").max], inp("task").maxLength,
  ], ["final", "final", true, [...IV.STEP_OPTIONS], IV.IMAGE_DEFAULTS.steps, [1, 3], IV.EXTRAS_MAX, [0, 1, IV.IMAGE_DEFAULTS.lut], [IV.SIZE_RANGE.min, IV.SIZE_RANGE.max], IV.TASK_MAX]);
  check("S the named preparation steps cover the definition's keys; the writer's model is the definition's (Gemini 3.8 Flash)", [
    IV.IMAGE_PREP_STEPS.flatMap((g) => g.keys).filter((k) => !IMG_DEF.steps.some((s) => s.key === k)), IV.IMAGE_PREP_STEPS[1].model === getLlmModel(MODELS.swapPrompt)?.name,
    IV.imagePrepStepsOf([{ key: "who", title: "Character", status: "done" }, { key: "message", title: "m", status: "done" }, { key: "write", title: "Write the prompt", status: "running" }]).map((x) => x.text),
  ], [[], true, ["Character ✓", "Write the prompt · Gemini 3.8 Flash…", "Final prompt"]]);

  // the defaults for kind image
  const ids2 = (p: Record<string, { assetId: string | null } | null | undefined>) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v?.assetId]));
  const TG = JSON.parse(JSON.stringify(ELENA_C));
  TG.assets.face[0].for_use = "image";
  TG.assets.body[1].for_use = "qwen21-bfs";
  TG.assets.expressions[5].for_use = "video";
  check("S Face · Body · Expressions: Elena (all any) → ★ in each; tagged `image` → wins; tagged with the worker (qwen21-bfs) → wins; a `video` tag never wins for a swap; EX1: the three slots only (no Solo / Full); the numbering of the defaults", [
    ids2(IV.imageDefaultPicks(ELENA_C as never)), ids2(IV.imageDefaultPicks(TG)), IV.IMAGE_COPY.roles, IV.imageSlotsOf({ picks: IV.imageDefaultPicks(ELENA_C as never), clothing: false, extras: 0 }).tags,
    Object.keys(IV.imageDefaultPicks(ELENA_C as never)),
  ], [{ face: "f23", body: "b45", expressions: "e46" }, { face: "f44", body: "b5f", expressions: "e46" }, { face: "Face", body: "Body", expressions: "Expressions", extra: "Extra" }, { photo: "<image1>", face: "<image2>", body: "<image3>", expressions: "<image4>" }, ["face", "body", "expressions"]]);

  // the clothing
  check("S Clothing: None (default) sends outfitId null = no outfit picture, even with her ★ default (the run reader keeps the explicit null); Pick… sends the outfit's id", [
    IV.clothingOf({ mode: "none", byHand: null }, null), IV.clothingOf({ mode: "pick", byHand: OUTFIT }, null).outfitId, IV.clothingOf({ mode: "none", byHand: null }, OUTFIT).fromDefault,
    IV.clothingLineOf({ mode: "none", byHand: null }, null).line, IV.clothingLineOf({ mode: "none", byHand: null }, OUTFIT).line, IV.clothingLineOf({ mode: "pick", byHand: OUTFIT }, null).head, IV.clothingLineOf({ mode: "pick", byHand: null }, null).line,
  ], [{ sent: null, outfitId: null, fromDefault: false }, OUTFIT.id, false, "No outfit picture: she wears what the person in the photo wears.",
    "No outfit picture: she wears what the person in the photo wears.", "Picked · Red dress", "Pick an outfit from her wardrobe in the Library."]);

  // the extras
  let ex: { url: string; name: string }[] = [];
  for (let i = 0; i < 7; i++) ex = IV.withExtra(ex, { url: `${PH}.x${i}.png`, name: `x${i}` });
  check("S Extras: at most 5 (a sixth refused, a duplicate refused); each labelled with its <imageN> — after the clothing when it goes; the add buttons go at 5", [
    ex.length, IV.withExtra(ex.slice(0, 2), ex[0]).length, IV.extraTilesOf(ex.slice(0, 2), false, IV.imageDefaultPicks(ELENA_C as never)).tiles.map((t) => t.tag), IV.extraTilesOf(ex.slice(0, 2), true, IV.imageDefaultPicks(ELENA_C as never)).tiles.map((t) => t.tag), IV.extraTilesOf(ex, false, IV.imageDefaultPicks(ELENA_C as never)).canAdd, IV.extraTilesOf(ex, false, IV.imageDefaultPicks(ELENA_C as never)).count,
  ], [5, 2, ["<image5>", "<image6>"], ["<image6>", "<image7>"], false, "5 of 5"]);
  check("S <imageN> tags are tokens (TOKEN_RE) and the Image chips map them to the photo, her pictures, the clothing and the extras", [
    [..."x <image1> y <image12> z <image13> <image 2>".matchAll(SV.TOKEN_RE)].map((m) => m[0]),
    Object.entries(IV.imageTokenThumbs({ photo: PHOTO, picks: { face: { url: "https://storage.realstagram.ai/u/f.png", name: "f" }, body: { url: "https://storage.realstagram.ai/u/b.png", name: "b" }, expressions: { url: "https://storage.realstagram.ai/u/e.png", name: "e" } } as never, clothSent: OUTFIT, extras: [{ url: "https://storage.realstagram.ai/u/e1.png", name: "cup" }] })).map(([k, x]) => `${k}:${x.thumb ? "pic" : "-"}`),
    IV.imageTokenThumbs({ photo: null, picks: {}, clothSent: null, extras: [] })["<image1>"].thumb,
  ], [["<image1>", "<image12>"], ["<image1>:pic", "<image2>:pic", "<image3>:pic", "<image4>:pic", "<image5>:pic", "<image6>:pic"], null]);

  // the price
  const pr = (steps: number, batch: number, o: { hasPhoto?: boolean; hasPrompt?: boolean; rate?: number | null } = {}) =>
    IV.imagePriceOf({ hasPhoto: o.hasPhoto ?? true, hasPrompt: o.hasPrompt ?? true, settings: { ...IV.DEFAULT_IMAGE_SETTINGS, steps, batch }, rate: o.rate ?? null });
  check("S the price line at each steps / batch (pricing.ts per image × the batch — PK1: on the user's own key, \"your key\"); Run ≈ the total; no photo; no prompt", [
    IV.STEP_OPTIONS.map((s) => pr(s, 1).breakdown), [1, 2, 3].map((b) => pr(80, b).runPrice), pr(40, 2).breakdown, pr(80, 1, { hasPhoto: false }).breakdown, pr(80, 1, { hasPrompt: false }).breakdown,
    pr(80, 1).perImage === estSwapUsd(80, 1), pr(60, 3, { rate: 0.05 }).breakdown, IV.imageRateFromEstimate({ steps: [{ key: "write", kind: "llm", usd: 0.004 }, { key: "swap", kind: "gpu", usd: 0.128 }] }, 2),
  ], [
    ["1 × 20 steps × $0.032 · Qwen 2.1 · your key", "1 × 40 steps × $0.043 · Qwen 2.1 · your key", "1 × 60 steps × $0.054 · Qwen 2.1 · your key", "1 × 80 steps × $0.064 · Qwen 2.1 · your key"],
    ["≈ $0.06", "≈ $0.13", "≈ $0.19"], "2 × 40 steps × $0.043 · Qwen 2.1 · your key", "Pick a photo to see the price.", "1 × 80 steps × $0.064 · Qwen 2.1 · your key · Run needs a prompt", true,
    "3 × 60 steps × $0.05 · Qwen 2.1 · your key", 0.064,
  ]);

  // what Prepare and Run send
  const picksI = IV.imageDefaultPicks(ELENA_C as never);
  const pb = IV.imagePrepareBodyOf({ photo: PH, characterId: ELENA, picks: picksI, outfitId: null, extras: ex.slice(0, 1), task: "  same pose ", id: RUNI });
  check("S Prepare's body: builtin:image, the photo, her, the picture per slot (asset ids; AR1: every slot explicit; EX1: the three slots, no sheets), outfit null (None), the extras' URLs, the notes → task; the workflow's inputs from it", [pb, IV.imageWorkflowInputsOf(pb)], [
    { workflow: "builtin:image", photo: PH, character_id: ELENA, outfit_id: null, pictures: { face: "f23", body: "b45", expressions: "e46" }, extras: [`${PH}.x0.png`], task: "same pose", id: RUNI },
    { photo: PH, characterId: ELENA, refAssets: { face: "f23", body: "b45", expressions: "e46" }, outfitId: null, extras: [`${PH}.x0.png`], task: "same pose" },
  ]);
  const rb = IV.imageRunBodyOf({ photo: PH, characterId: ELENA, picks: picksI, outfitId: OUTFIT.id, extras: ex.slice(0, 2), task: "same pose", prompt: "head_swap: …", settings: { steps: 40, batch: 2, seed: "77", lut: 0.5, megapixels: 2 } }, RUNI);
  const rb0 = IV.imageRunBodyOf({ photo: PH, characterId: ELENA, picks: picksI, outfitId: null, extras: [], task: "", prompt: "P", settings: IV.DEFAULT_IMAGE_SETTINGS }, RUNI);
  check("S Run's body: ONE run of builtin:image with `prompt` = the page's prompt (the writer skipped), the image inputs, steps, batch, the seed, LUT / Size when set; the defaults send no seed / LUT / Size", [rb.ref, rb.body, rb0.body.inputs], [
    "builtin:image",
    { inputs: { photo: PH, characterId: ELENA, refAssets: { face: "f23", body: "b45", expressions: "e46" }, outfitId: OUTFIT.id, extras: [`${PH}.x0.png`, `${PH}.x1.png`], task: "same pose", prompt: "head_swap: …", steps: 40, batch: 2, seed: 77, lutStrength: 0.5, megapixels: 2 }, characterId: ELENA, id: RUNI },
    { photo: PH, characterId: ELENA, refAssets: { face: "f23", body: "b45", expressions: "e46" }, outfitId: null, prompt: "P", steps: 80, batch: 1 },
  ]);
  check("S Run's inputs are the definition's own keys (nothing else is sent)", Object.keys(rb.body.inputs).every((k) => IMG_DEF.inputs.some((i) => i.key === k)), true);

  // the prepared answer
  const pview = {
    id: RUNI, status: "paused", cost: { llmUsd: 0, paidUsd: 0 },
    steps: [
      { key: "who", title: "Character", status: "done", outputs: { references: { face: { url: `${S3}/f23.png` }, outfit: { id: OUTFIT.id, name: "Red dress", url: OUTFIT.url } } } },
      { key: "message", title: "Build the writer message", status: "done", outputs: { needWriter: true } },
      { key: "write", title: "Write the prompt", status: "done", usd: 0, outputs: { text: "she…", usd: 0.0031 } },
      { key: "final", title: "Final prompt", status: "done", outputs: { prompt: "maintain the realism … head_swap: start with <image1> … she…", writerUsd: 0.0031 } },
      { key: "swap", title: "Qwen 2.1", status: "pending" },
    ],
  };
  const pa = IV.imagePreparedOf(pview as never, { pictures: { face: `${S3}/f44.png` }, outfitId: null });
  check("S the paused preparation → the `final` prompt, the notes (a picture the workflow picked differently; her default outfit that went in with None), the cost (the writer's usd, on the swap's row)", [pa.inputs, pa.notes, pa.prepared.cost_usd, pa.workflow], [
    { prompt: "maintain the realism … head_swap: start with <image1> … she…" }, ["The face picture is the one the workflow picked.", "Her ★ default outfit Red dress went in as <image5>: the Image workflow sends it when none is picked."], 0.0031, "builtin:image",
  ]);

  // the status block
  const prepd = { runId: RUNI, text: "PROMPT", cost: 0.0031, notes: [] as string[], sig: "A" };
  const stt = (o: Record<string, unknown>) => IV.imageStatusOf({ hasPhoto: true, prep: { state: "idle" }, prepared: null, edited: false, sig: "A", running: null, runFailed: null, ...o } as never);
  check("S the status block: before (photo / none), preparing (the named steps), prepared (+ Edited), a picture changed since Prepare, failed, running", [
    stt({}).kind === "before" && (stt({}) as { text: string }).text, (IV.imageStatusOf({ hasPhoto: false, prep: { state: "idle" }, prepared: null, edited: false, sig: "", running: null, runFailed: null }) as { text: string }).text,
    stt({ prep: { state: "preparing", runId: RUNI, steps: [] } }), stt({ prepared: prepd, edited: true }), (stt({ prepared: prepd, sig: "B" }) as { notes: unknown[] }).notes,
    stt({ prep: { state: "failed", words: "Write the prompt: Gemini declined.", runId: RUNI } }), stt({ running: { runId: RUNI, cancelledPrepared: true } }),
  ], [
    "Prepare writes it from the photo, your notes and her pictures, or type your own.", "Pick a photo first. Prepare writes the prompt from it, or type your own.",
    { kind: "preparing", text: "Preparing with Qwen 2.1…", steps: [] },
    { kind: "prepared", text: "Prepared with Qwen 2.1 · run 9b1c · $0.0031 · ", runId: RUNI, href: `/history/${RUNI}`, edited: true, notes: [] },
    [{ text: "A picture changed since Prepare: the prompt still describes the old one. Prepare again, or edit it.", ink: true }],
    { kind: "failed", head: "Not prepared", words: " — Write the prompt: Gemini declined. Nothing in the form changed.", runId: RUNI, href: `/history/${RUNI}` },
    { kind: "running", text: "Sent as it reads · run 9b1c · only Qwen 2.1 is paid, on your key; the prepared run is cancelled" },
  ]);

  // the stage
  const irun = (o: Record<string, unknown> = {}) => ({ runId: RUNI, status: "running" as const, startedAt: t0, images: [] as string[], error: null, characterName: "Elena/Valentine", steps: 80, batch: 1, usd: 0.064, photo: PH, ...o });
  check("S the stage: drop; the photo (1 → \"Her version…\", 2–3 → \"Her 3 versions…\"); running (Qwen 2.1 · running · usually 1:50 at 80 steps); done (Side by side + n images · steps · cost); failed; the view → graded + the cost", [
    IV.imageStageOf({ hasPhoto: false, run: null, batch: 1, now: t0 }), IV.imageStageOf({ hasPhoto: true, run: null, batch: 1, now: t0 }), (IV.imageStageOf({ hasPhoto: true, run: null, batch: 3, now: t0 }) as { wait: string }).wait,
    IV.imageStageOf({ hasPhoto: true, run: irun(), batch: 1, now: t0 + 48_000 }), IV.imageStageOf({ hasPhoto: true, run: irun({ status: "done", images: [OUT(0), OUT(1)], batch: 2, usd: 0.128 }), batch: 1, now: t0 }),
    IV.imageStageOf({ hasPhoto: true, run: irun({ status: "failed", error: "The job failed." }), batch: 1, now: t0 }),
    IV.imageRunFromView({ status: "done", outputs: { graded: [OUT(0)], raw: ["r"] }, cost: { paidUsd: 0.0642, llmUsd: 0 } }), IV.imageRunFromView({ status: "failed", steps: [{ key: "swap", status: "failed", error: "Worker out of memory." }] }),
  ], [
    { kind: "drop" }, { kind: "photo", title: "Stage", sub: "The photo, until you run", wait: "Her version lands next to it when you run." }, "Her 3 versions land next to it when you run.",
    { kind: "running", title: "Stage", sub: "run 9b1c · Qwen 2.1", card: "Qwen 2.1 · running", time: "0:48 · usually 1:50", n: 1, pct: 0, sweep: false },
    { kind: "done", title: "Side by side", sub: "Elena/Valentine · run 9b1c · 2 images · 80 steps · $0.128", images: [OUT(0), OUT(1)] },
    { kind: "failed", title: "Stage", sub: "run 9b1c · Qwen 2.1", words: "The job failed." },
    { status: "done", images: [OUT(0)], usd: 0.0642 }, { status: "failed", error: "Worker out of memory." },
  ]);
  check("S the session strip: a swap run = its first image (the photo until then)", IV.imageSessionOf([irun({ status: "done", images: [OUT(0)] }), irun({ runId: "r2", startedAt: t0 + 1 })], RUNI).tiles.map((t) => [t.runId, t.thumb, t.current, t.running]), [["r2", PH, false, true], [RUNI, OUT(0), true, false]]);
  check("S Reuse: a run's view → the page (photo, her, refs, the outfit, extras, notes, the prompt as sent, the settings)", IV.imageReuseOf({
    inputs: { photo: PH, characterId: ELENA, refAssets: { face: "f23" }, outfitId: OUTFIT.id, extras: [`${PH}.x0.png`], task: "t", prompt: "P", steps: 40, batch: 2, seed: 5, lutStrength: 0.45 },
    steps: [{ key: "who", outputs: { references: { outfit: { url: OUTFIT.url, name: "Red dress" } } } }],
  }), { photo: PH, characterId: ELENA, refs: { face: "f23" }, outfit: OUTFIT, extras: [{ url: `${PH}.x0.png`, name: "car-selfie.jpg.x0.png" }], herExtras: [], task: "t", prompt: "P", settings: { steps: 40, batch: 2, seed: "5", lut: 0.45, megapixels: null }, model: "qwen", edit: null });

  // the photo shared with Carousel
  PS.photoShareTestHooks.reset();
  PS.sharePhoto("carousel", PHOTO, ELENA);
  check("S switching Image ↔ Carousel keeps the photo: the other mode's newer pick comes along; the mode that took it is not asked again", [
    PS.sharedPhotoFor("image", null)?.photo.url, PS.sharedPhotoFor("image", PH), PS.sharedPhotoFor("carousel", null),
  ], [PH, null, null]);

  // the panes rendered
  const IT = Im.imageTestHooks;
  T.set((x) => ({ ...x, characters: [ELENA_C as never], charError: null }));
  const istate = (d: Record<string, unknown> = {}, s: Record<string, unknown> = {}) =>
    IT.set((x) => ({ ...x, user: null, photoBusy: false, photoError: null, askCharacter: false, session: [], rates: {}, now: t0 + 48_000, ...s, draft: { ...IT.empty(), ...d } as never }));
  const irender = (name: string, phone = false, pane0: "inputs" | "prompt" | "stage" = "inputs") => {
    const html = renderToStaticMarkup(h(ImageMode as never, { phone, pane0 } as never));
    RENDERS.push({ name, html });
    return html;
  };
  istate();
  const iempty = irender("image empty");
  // round 11 (SR2 follow-up — RULE-actions): `Pick ▾`, no "…"
  check("S empty: Photo Pick / No photo yet; Prepare off; the prompt's no-photo placeholder; \"Pick a photo to see the price.\", Run off; the drop target with four sources", [
    /data-change-photo="true">Pick<svg/.test(iempty), /aria-disabled="true"[^>]*data-prepare="true"/.test(iempty), /data-placeholder="The prompt lands here\."/.test(iempty),
    /data-price="true">Pick a photo to see the price\.</.test(iempty), /aria-disabled="true"[^>]*data-run="true"/.test(iempty), text(iempty).includes("Drop a photo hereor bring one in. Her version lands next to it after Run.UploadLibraryHistoryTrending"),
  ], [true, true, true, true, true, true]);
  istate({ photo: PHOTO, characterId: ELENA, picks: picksI, extras: ex });
  const ifilled = irender("image filled");
  check("S filled: the photo's lines, the Face · Body · Expressions slots (EX1: positions — the picture in each, ringed, ★, their <imageN>; no Solo / Full rows), Clothing Pick ∣ None (round 11: no ellipsis; None lit, its line), Extras 5 of 5 (tags <image5>…<image9>, no add), the notes field, How it's made + the size line", [
    text(ifilled).includes("Elena/ValentineFrom History · run 3c90The person in it is replaced by her."), [...ifilled.matchAll(/data-slot="(\w+)"[^>]*><span class="lab">(\w+)(?:<span class="tok">([^<]+))?/g)].map((m) => `${m[2]}${m[3] ?? ""}`),
    /class="sv-th on" style="width:40px" data-thumb="cur"/.test(ifilled), [...ifilled.matchAll(/data-clothing="(\w+)">([^<]+)</g)].map((m) => m[2]), /aria-checked="true" class="on" data-clothing="none"/.test(ifilled),
    text(ifilled).includes("No outfit picture: she wears what the person in the photo wears."), [...ifilled.matchAll(/data-extra="([^"]+)"/g)].map((m) => m[1].replace(/&lt;|&gt;/g, "")), /data-extra-library/.test(ifilled), text(ifilled).includes("Five extras: remove one to add another."),
    /placeholder="What should change\? e\.g\. same pose, her face and body; keep the background"/.test(ifilled), text(ifilled).includes("Gemini 3.8 Flash writes the swap prompt from your notes and the pictures. Qwen 2.1 replaces the person in the photo with her."),
    text(ifilled).includes("Comes out at 1.4 MP, the template's size, unless Size is set."),
  ], [true, ["Face&lt;image2&gt;", "Body&lt;image3&gt;", "Expressions&lt;image4&gt;"], true, ["Pick", "None"], true, true, ["image5", "image6", "image7", "image8", "image9"], false, true, true, true, true]);
  check("S filled, the prompt pane: Prepare ≈ $0.01 on; the before line; Steps = a slider 40–80 at 80 (Daniel, 2026-10-17), Batch 1 ∣ 2 ∣ 3 (1 lit), Seed, Advanced (closed); the price + Run ≈ $0.06 (off — no prompt yet)", [
    /aria-disabled="false"[^>]*data-prepare="true">[\s\S]*?Prepare<span class="p">≈ \$0\.01<\/span>/.test(ifilled), text(ifilled).includes("Prepare writes it from the photo, your notes and her pictures, or type your own."),
    [...ifilled.matchAll(/type="range" min="(\d+)" max="(\d+)" step="1"[^>]*data-steps="true" value="(\d+)"/g)].map((m) => `${m[1]}-${m[2]}@${m[3]}`), /data-steps="true" value="80"\/><span class="n">80<\/span>/.test(ifilled), /aria-checked="true" class="on" data-value="1">1</.test(ifilled),
    /data-seed="true"/.test(ifilled), /aria-expanded="false"[^>]*data-advanced="true"/.test(ifilled), /data-lut/.test(ifilled),
    /data-price="true">1 × 80 steps × \$0\.064 · Qwen 2\.1 · your key · Run needs a prompt</.test(ifilled), /aria-disabled="true"[^>]*data-run="true">[\s\S]*?Run<span class="p">≈ \$0\.06<\/span>/.test(ifilled),
  ], [true, true, ["40-80@80"], true, true, true, true, false, true, true]);
  istate({ photo: PHOTO, characterId: ELENA, picks: picksI, prompt: "PROMPT edited", prepared: prepd, settings: { ...IV.DEFAULT_IMAGE_SETTINGS, batch: 3, lut: 0.5 }, clothing: { mode: "pick", byHand: OUTFIT } });
  const iprep = irender("image prepared");
  check("S prepared: the prepared line (run 9b1c · $0.0031 · Open the run), Edited · Revert, the marked edit; Clothing Picked · Red dress (<image5>); Advanced open (LUT set); 3 × 80 · Run ≈ $0.19 on", [
    text(iprep).includes("Prepared with Qwen 2.1 · run 9b1c · $0.0031 · Open the run"), /data-edited="true">Edited/.test(iprep), /data-revert="true">Revert/.test(iprep), /<span class="mk"> edited<\/span>/.test(promptHtml("PROMPT edited", "PROMPT", {}, SV.STUDIO_COPY.emptySlot)),
    text(iprep).includes("Picked · Red dress"), /Clothing<\/span><span class="tok">&lt;image5&gt;/.test(iprep), /aria-expanded="true"[^>]*data-advanced="true"/.test(iprep), /data-lut="true"/.test(iprep),
    /data-price="true">3 × 80 steps × \$0\.064 · Qwen 2\.1 · your key</.test(iprep), /aria-disabled="false"[^>]*data-run="true">[\s\S]*?Run<span class="p">≈ \$0\.19<\/span>/.test(iprep),
  ], [true, true, true, true, true, true, true, true, true, true]);
  // round 11 (SR2 follow-up — RULE-actions 3): Image's Revert is the quiet button too (outlined, never underlined)
  check("S round 11: Revert is a quiet button (sv-ol q), not the underlined link", [/<button type="button" class="sv-ol q sv-rv" data-revert="true">Revert<\/button>/.test(iprep), /sv-revert/.test(iprep)], [true, false]);
  istate({ photo: PHOTO, characterId: ELENA, picks: picksI, prompt: "P", runId: RUNI }, { session: [irun({ batch: 2 })] });
  const irunning = irender("image running");
  istate({ photo: PHOTO, characterId: ELENA, picks: picksI, prompt: "P", runId: RUNI }, { session: [irun({ status: "done", images: [OUT(0), OUT(1)], batch: 2, usd: 0.128 })] });
  const idone = irender("image done");
  check("S running: the original + 2 running cards (Qwen 2.1 · running, 0:48 · usually 3:40), the leave line, Run → Running (off); done: Side by side, the original + 2 outputs, Open in History · Reuse · Download, Run again", [
    (irunning.match(/class="si-card run"/g) ?? []).length, text(irunning).includes("Qwen 2.1 · running0:48 · usually 3:40"), text(irunning).includes("You can leave the page: it lands in Feed and History too."), /aria-disabled="true"[^>]*data-run="true">[\s\S]*?Running/.test(irunning),
    text(idone).includes("Side by sideElena/Valentine · run 9b1c · 2 images · 80 steps · $0.128"), (idone.match(/data-output="\d"/g) ?? []).length, text(idone).includes("The original"), text(idone).includes("Open in HistoryReuseDownload"), /data-run="true">[\s\S]*?Run again/.test(idone),
  ], [2, true, true, true, true, 2, true, true, true]);
  // PG1: the worker's live progress on the card
  const SAMPLING = { phase: "sampling", stage: 2, stages: 3, step: 2, stage_steps: 40, steps_done: 42, steps_total: 80, pct: 42, elapsed: 48.3 };
  check("PG Image before the worker speaks: the card as before, its bar at 0 (empty track, never a fake fill)", [/<div class="si-card run">[\s\S]*?data-pct="0"><span style="width:0%"><\/span>/.test(irunning), count(irunning, "sv-grow")], [true, 0]);
  istate({ photo: PHOTO, characterId: ELENA, picks: picksI, prompt: "P", runId: RUNI }, { session: [irun({ batch: 1, progress: SAMPLING })] });
  const ilive = irender("image running live");
  istate({ photo: PHOTO, characterId: ELENA, picks: picksI, prompt: "P", runId: RUNI }, { session: [irun({ batch: 1, progress: { ...SAMPLING, phase: "writing prompt", pct: 0 } })] });
  const iwrite = irender("image running writing");
  check("PG Image with the worker's progress: \"Qwen 2.1 · sampling 42 of 80 · stage 2 of 3 · 0:48\" (mono numbers) + \"usually 1:50\", the bar at 42 on media; the session tile's bar at its foot; writing → the sweep", [
    text(ilive).includes("Qwen 2.1 · sampling 42 of 80 · stage 2 of 3 · 0:48usually 1:50"), /<span class="pg-n">0:48<\/span>/.test(ilive), /class="si-card run"[\s\S]*?<span class="pg-bar media"[^>]*aria-valuenow="42"[^>]*data-pct="42"><span style="width:42%">/.test(ilive),
    /data-session-run="9b1c0000-0000-4000-8000-0000000000a1"[^>]*>[\s\S]*?<span class="pg-bar media"[^>]*data-pct="42">/.test(ilive), /class="pg-bar media sweep"[^>]*data-pct="sweep"/.test(iwrite),
  ], [true, true, true, true, true]);
  check("PG imageSessionOf: a running tile's bar (0 until the worker speaks, then its pct); a finished tile none", IV.imageSessionOf([irun({ progress: SAMPLING }), irun({ runId: "r0", startedAt: t0 - 1 }), irun({ runId: "r1", startedAt: t0 - 2, status: "done", images: [OUT(0)] })], RUNI).tiles.map((t) => [t.runId.slice(0, 4), t.pct, t.sweep]), [["9b1c", 42, false], ["r0", 0, false], ["r1", null, false]]);
  istate({ photo: PHOTO, characterId: ELENA, picks: picksI });
  const iphone = irender("image phone inputs", true);
  const iphoneP = irender("image phone prompt", true, "prompt");
  check("S the phone: Inputs ∣ Prompt ∣ Stage (Inputs lit), the action bar Prepare ≈ $0.01 + Run; the Prompt tab's settings rows and the price under them", [
    [...iphone.matchAll(/data-pane="(\w+)">(\w+)/g)].map((m) => m[2]).join(), /aria-selected="true" class="on" data-pane="inputs"/.test(iphone), /class="sv-pprep"[^>]*data-prepare="true">Prepare<span class="p">≈ \$0\.01<\/span>/.test(iphone),
    /data-action-bar="true"><span class="hl-glass up"[^>]*><\/span><button[^>]*class="sv-pprep"[\s\S]*?class="sv-prun"/.test(iphone), /class="si-prow" data-setting="steps"/.test(iphoneP), text(iphoneP).includes("1 × 80 steps × $0.064 · Qwen 2.1 · your key · Run needs a prompt"),
  ], ["Inputs,Prompt,Stage", true, true, true, true, true]);
  const iwords = JSON.stringify(IV.IMAGE_COPY);
  // AR2: the edit models' words run on the key — Qwen 2.1's (every other word, and the Qwen renders) never say it
  const AR2_KEYS = ["modelLine", "modelLinePhone", "runningEdit", "runTipEdit", "editQuoted"];
  const qwenWords = JSON.stringify(Object.fromEntries(Object.entries(IV.IMAGE_COPY).filter(([k]) => !AR2_KEYS.includes(k)))) + JSON.stringify(IV.IMAGE_COPY.modelLine.qwen) + JSON.stringify(IV.IMAGE_COPY.modelLinePhone.qwen);
  // SR1 follow-up (2026-10-31) REPIN: PK1 (2026-10-30, 143a4a1) put the Qwen 2.1 swap on the user's own RunPod key and
  // changed the words on purpose ("only Qwen 2.1 is paid, on your key"; the phone case above already pins "· your key") —
  // the old expectation "never on your key (the swap is the app's)" lagged it
  check("S every step names its model; no host name; free never shown; Qwen 2.1 says \"on your key\" (PK1: the swap runs on the user's RunPod key)", [/atlas|openrouter|runpod/i.test(iwords), /\$0(\.0+)?(?![.\d])/.test(iwords), /\bfree\b/i.test(iwords), /on your key/.test(qwenWords + [ifilled, iprep, idone].map(text).join(""))], [false, false, false, true]);
  check("S the docs: STUDIO.md has the Image mode; SWAP_QWEN21.md points at the Studio", [/^## Image \(ST3\)/m.test(readFileSync("docs/STUDIO.md", "utf8")), /the Studio's Image mode/.test(readFileSync("docs/SWAP_QWEN21.md", "utf8"))], [true, true]);
}

// ── V ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
// (ST3 scope extension, 2026-10-17 — Daniel: "in Studio I can't add misc items for Wan 3.0": Props + Background, Wan only)
section("V Video · Props and Background (Wan only)");
{
  const PROP = (i: number, label = `the cup ${i}`) => ({ url: `https://storage.realstagram.ai/wardrobe/${U}/props/p${i}.png`, label, name: `p${i}.png` });
  const BG = { id: "0b000000-0000-4000-8000-000000000001", url: `https://storage.realstagram.ai/wardrobe/${U}/backgrounds/beach.png`, name: "Beach" };
  let ps: ReturnType<typeof PROP>[] = [];
  for (let i = 0; i < 8; i++) ps = SV.withProp(ps, PROP(i));
  check("V at most 6 props (a seventh refused); a picture's name → a label Wan takes (no @, one line, no extension)", [ps.length, SV.propLabelOf("@red_cup.png"), SV.propLabelOf("two\nlines"), SV.propLabelOf(""), SV.propLabelValid("a@b"), SV.propLabelValid("the red cup")], [6, "red cup", "two lines", "the prop", false, true]);
  check("V the Wan job's @ order (compose's uploads()): face, body, expressions, the outfit when it goes, the background, then the props", [
    SV.wanTokensOf({ body: true, expressions: true, outfit: true, background: true, props: 2 }), SV.wanTokensOf({ body: true, expressions: true, outfit: false, background: false, props: 1 }).props,
  ], [{ face: "@Image1", body: "@Image2", expressions: "@Image3", outfit: "@Image4", background: "@Image5", props: ["@Image6", "@Image7"], extras: [] }, ["@Image4"]]); // EX2: + `extras` (her extras' tokens — none here)
  const vb = SV.runBodyOf({ model: WAN, clip: CLIP, characterId: ELENA, picks, outfit: { mode: "own", id: null, url: null }, note: "", prompt: "P", settings: SV.DEFAULT_SETTINGS.wan, voice: null, props: ps.slice(0, 2), background: BG }, RUN2);
  const sb = SV.runBodyOf({ model: SD, clip: CLIP, characterId: ELENA, picks, outfit: { mode: "none", id: null, url: null }, note: "", prompt: "P", settings: SV.DEFAULT_SETTINGS.seedance, voice: null, props: ps, background: BG }, RUN2);
  check("V Run (Wan) sends `props` [{ url, label }] and `backgroundId`; Seedance sends neither (it has no such inputs)", [vb.body.inputs.props, vb.body.inputs.backgroundId, "props" in sb.body.inputs, "backgroundId" in sb.body.inputs], [
    [{ url: ps[0].url, label: "the cup 0" }, { url: ps[1].url, label: "the cup 1" }], BG.id, false, false,
  ]);
  check("V the run's inputs are builtin:video's own keys", Object.keys(vb.body.inputs).every((k) => WAN_DEF.inputs.some((i) => i.key === k)), true);
  check("V Prepare's body (Wan) carries the props and the background's id; Seedance's never", [
    PV.prepareBodyOf(WAN, { clip: CLIP, characterId: ELENA, picks, outfitId: null, props: ps.slice(0, 1), backgroundId: BG.id }), "props" in PV.prepareBodyOf(SD, { clip: CLIP, characterId: ELENA, picks, outfitId: null, props: ps, backgroundId: BG.id }),
  ], [{ workflow: "builtin:video", clip: CLIP, character_id: ELENA, outfit_id: null, pictures: { face: "f23", body: "b45", expressions: "e46" }, props: [{ url: ps[0].url, label: "the cup 0" }], background_id: BG.id }, false]);
  const tt = SV.wanTokenThumbsOf({ picks, outfitUrl: null, background: BG, props: ps.slice(0, 2), thumb: (u) => `t:${u}` });
  check("V the editor's chips by token: @Image4 = the background, @Image5/6 = the props (their pictures, their labels) when there is no outfit", [tt["@Image4"], tt["@Image5"], tt["@Image6"].title, "@Image7" in tt], [
    { thumb: `t:${BG.url}`, title: "Background" }, { thumb: `t:${ps[0].url}`, title: "the cup 0" }, "the cup 1", false,
  ]);
  const chip = promptHtml("She holds @Image5 on @Image4.", null, { face: { thumb: "f", title: "Face" } }, SV.STUDIO_COPY.emptySlot, tt);
  check("V a prop's chip carries its picture (the token past @Image4 is found by text)", [/data-tok="@Image5" title="the cup 0"><img src="t:[^"]+p0\.png"/.test(chip), /data-tok="@Image4" title="Background"/.test(chip)], [true, true]);
  state({ props: ps.slice(0, 2), background: BG, outfit: { mode: "own", byHand: null } });
  const vr = render("video props + background");
  // round 11 (SR2 — CHANGES §3.5): one section, two rows — `Background · The clip’s` / a picked one (its thumb, its name,
  // its token) · Library; `Props · None · up to 6` / the count · Library — the props' tiles under the row; no paragraph,
  // no Keep ∣ Pick… switch, no "…"
  // SR6 REPIN (BRIEF-SR6 "Outfit / Background / Props rows"): a picked background's name is its picture's title and alt (was
  // drawn after the thumb — `BackgroundBeach@Image4Library`)
  check("V the Video inputs (Wan, round 11; SR6): Props 2 of 6 · Library, the tiles with their @Image tokens (@Image5 / @Image6 after the background), the labels editable in place, ×; no paragraph; Background · (its thumb, titled Beach) @Image4 · Library", [
    text(vr).includes("Props2 of 6Library"), [...vr.matchAll(/class="tg">(@Image\d)</g)].map((m) => m[1]), [...vr.matchAll(/data-prop-label="\d"[^>]*>|value="([^"]+)"[^>]*data-prop-label/g)].length >= 2, /data-remove-prop="0"/.test(vr), /data-prop-library="true">Library</.test(vr),
    text(vr).includes("Each goes in as its own @Image with its label") || /data-bg="(keep|pick)"|Library…|Pick…/.test(vr),
    /title="Beach" data-bg-picked="true"><img src="[^"]+beach\.png" alt="Beach"/.test(vr), text(vr).includes("Background@Image4Library"), /data-bg-library="true">Library</.test(vr),
  ], [true, ["@Image5", "@Image6"], true, true, true, false, true, true, true]);
  state({ props: [], background: null, outfit: { mode: "own", byHand: null } });
  const vr0 = render("video no props, the clip's background");
  check("V round 11: nothing picked → `Background · The clip’s` and `Props · None · up to 6` (mute)", [text(vr0).includes("BackgroundThe clip’sLibrary"), /<span class="v mute">None · up to 6<\/span>/.test(vr0)], [true, true]);
  state({ model: "seedance" });
  const sdr = render("seedance no props");
  check("V Seedance: no Props row, no Background row", [/data-section="props"/.test(sdr), /data-section="background"/.test(sdr)], [false, false]);
  state({ props: ps });
  const full = render("video 6 props");
  // round 11: full → Library waits (its tooltip says why); no paragraph
  check("V six props: Library disabled with the words; no line under the row", [/disabled="" title="6 in all, her extras and the props: leave one out to add another\." data-prop-library="true"/.test(full), text(full).includes("6 props: remove one to add another.")], [true, false]);
  state({});
}

// ── X ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
// (ST4, 2026-10-17 — Daniel: "a simple prompt should not use Gemini … just a script"; removable pictures; the sound; a
// bigger Side by side)
section("X ST4 · Simple prompt, No picture, the sound, the widths");
{
  const IVx = await import("@/components/studio/imageView");
  const LBM = await import("@/components/lightbox/lightboxModel");
  const NAME = "Elena/Valentine";
  const sp = (o: Partial<Parameters<typeof SV.simplePromptOf>[0]> = {}) => SV.simplePromptOf({ model: WAN, name: NAME, gender: "woman", picks, outfit: true, background: false, note: "", ...o });
  const noBody = { ...picks, body: null };
  const faceOnly = { face: picks.face, body: null, expressions: null };
  check("X the Simple prompt's variants (the exact strings, the job's @ numbering)", [
    sp(), sp({ outfit: false }), sp({ picks: noBody }), sp({ picks: noBody, outfit: false }), sp({ picks: faceOnly }), sp({ picks: faceOnly, outfit: false }),
    sp({ background: true }), sp({ outfit: false, background: true }), sp({ picks: { ...picks, expressions: null }, background: true }), sp({ note: "  Same walk, slower.  " }), sp({ gender: "man", name: "Marco", background: true }),
  ], [
    "Create me a video same as @Video1 but replace the character with the character Elena/Valentine (@Image1, @Image2, @Image3) and make her wear the outfit of @Image4.",
    "Create me a video same as @Video1 but replace the character with the character Elena/Valentine (@Image1, @Image2, @Image3).",
    "Create me a video same as @Video1 but replace the character with the character Elena/Valentine (@Image1, @Image2) and make her wear the outfit of @Image3.",
    "Create me a video same as @Video1 but replace the character with the character Elena/Valentine (@Image1, @Image2).",
    "Create me a video same as @Video1 but replace the character with the character Elena/Valentine (@Image1) and make her wear the outfit of @Image2.",
    "Create me a video same as @Video1 but replace the character with the character Elena/Valentine (@Image1).",
    "Create me a video same as @Video1 but replace the character with the character Elena/Valentine (@Image1, @Image2, @Image3) and make her wear the outfit of @Image4 and put her in the place of @Image5.",
    "Create me a video same as @Video1 but replace the character with the character Elena/Valentine (@Image1, @Image2, @Image3) and put her in the place of @Image4.",
    "Create me a video same as @Video1 but replace the character with the character Elena/Valentine (@Image1, @Image2) and make her wear the outfit of @Image3 and put her in the place of @Image4.",
    "Create me a video same as @Video1 but replace the character with the character Elena/Valentine (@Image1, @Image2, @Image3) and make her wear the outfit of @Image4. Same walk, slower.",
    "Create me a video same as @Video1 but replace the character with the character Marco (@Image1, @Image2, @Image3) and make him wear the outfit of @Image4 and put him in the place of @Image5.",
  ]);
  check("X … none for Seedance (its prompt is a structured text), none without a face picture or a name", [sp({ model: SD }), sp({ picks: { body: picks.body } }), sp({ name: " " })], [null, null, null]);
  // the store: Simple prompt writes it as a typed prompt (no prepared line, no marks); props are never named
  const PROPX = { url: `https://storage.realstagram.ai/wardrobe/${U}/props/cup.png`, label: "the red cup", name: "cup.png" };
  const BGX = { id: "0b000000-0000-4000-8000-000000000001", url: `https://storage.realstagram.ai/wardrobe/${U}/backgrounds/beach.png`, name: "Beach" };
  state({ picks: noBody, outfit: { mode: "pick", byHand: { id: "w1", url: "https://storage.realstagram.ai/wardrobe/u/outfit/red.png", name: "red dress" } }, props: [PROPX], background: BGX, note: "She lifts the red cup.", prepared: prepared({ cancelled: true }), prompt: "old" });
  St.simplePrompt();
  const dx = T.get().draft;
  check("X Simple prompt in the store: the text in the editor, the prepared line gone; the prop rides but is never named; the note closes it", [dx.prompt, dx.prepared, /cup\.png|the red cup @/.test(dx.prompt)], [
    "Create me a video same as @Video1 but replace the character with the character Elena/Valentine (@Image1, @Image2) and make her wear the outfit of @Image3 and put her in the place of @Image4. She lifts the red cup.", null, false,
  ]);
  const sx = render("simple prompt in the editor");
  const chipsX = SV.videoTokenThumbsOf(WAN, { picks: dx.picks, outfitUrl: "https://storage.realstagram.ai/wardrobe/u/outfit/red.png", background: dx.background, props: dx.props, thumb: (u) => u });
  const edX = promptHtml(dx.prompt, null, { clip: { thumb: "clip.jpg", title: "the clip" } }, SV.STUDIO_COPY.emptySlot, chipsX);
  check("X … the chips light up (each token → the picture now in its place): @Video1 the clip, @Image2 = Expressions (Body emptied), @Image3 the outfit, @Image4 the background; nothing red", [
    /data-tok="@Video1" title="the clip"><img/.test(edX), /data-tok="@Image2" title="Expressions"><img/.test(edX), /data-tok="@Image3" title="Outfit"><img/.test(edX), /data-tok="@Image4" title="Background"><img/.test(edX), /class="tk empty/.test(edX),
  ], [true, true, true, true, false]);
  check("X the Simple prompt button (Wan): outline beside Prepare, no price, the tooltip; Seedance has none; the phone's short word", [
    /class="sv-prep simple" aria-disabled="false" aria-label="Simple prompt" title="Written from your inputs by a script — no model\. Edit it as you like\." data-simple="true">Simple prompt<\/button><button type="button" class="sv-prep"/.test(sx),
  ], [true]);
  state({ model: "seedance" });
  const sdx = render("seedance no simple");
  state({});
  const phx = render("phone simple", true);
  check("X … Seedance: no Simple prompt; the phone: Prepare · Simple · Run in the action bar", [/data-simple/.test(sdx), /data-prepare="true">Prepare<span class="p">≈ \$0.01<\/span><\/button><button type="button" class="sv-pprep simple"[^>]*data-simple="true">Simple<\/button><button type="button" class="sv-prun"/.test(phx)], [false, true]);

  // No picture: the tokens move up, the bodies say none, the rows / the menu
  check("X the tokens from what is present: Wan without Body → Expressions @Image2, the outfit @Image3, the background @Image4; Seedance without Expressions → Body @Image 2, the outfit @Image 3", [
    SV.slotTokensOf(WAN, { body: false, expressions: true, outfit: true, background: true }), SV.slotTokensOf(SD, { body: true, expressions: false, outfit: true }),
  ], [{ face: "@Image1", body: null, expressions: "@Image2", outfit: "@Image3", background: "@Image4", props: [], extras: [] }, { face: "@Image 1", body: "@Image 2", expressions: null, outfit: "@Image 3", background: null, props: [], extras: [] }]); // EX2: + `extras`
  const rbx = SV.runBodyOf({ model: WAN, clip: CLIP, characterId: ELENA, picks: noBody, outfit: { mode: "own", id: null, url: null }, note: "", prompt: "P", settings: SV.DEFAULT_SETTINGS.wan, voice: null }, RUN2);
  check("X Run and Prepare send an emptied slot as null (the character step leaves the role out — absent would be her picker's picture)", [
    (rbx.body.inputs.characters as { refAssets: unknown }[])[0].refAssets, PV.prepareBodyOf(WAN, { clip: CLIP, characterId: ELENA, picks: { ...picks, expressions: null }, outfitId: null }).pictures,
  ], [{ face: "f23", body: null, expressions: "e46" }, { face: "f23", body: "b45", expressions: null }]);
  const rowNone = SV.slotRowOf(WAN, ELENA_C as never, "body", null, null);
  const rowE2 = SV.slotRowOf(WAN, ELENA_C as never, "expressions", picks.expressions, "@Image2");
  check("X an emptied row: no token, the dashed tile (one thumb fewer beside it), none lit; the rows after it carry their new token", [
    rowNone.empty, rowNone.token, rowNone.thumbs.map((t) => [t.assetId, t.on]), rowNone.emptyTitle, rowE2.token, rowE2.empty,
  ], [true, "", [["b45", false], ["b5f", false]], "Body: no picture goes in · pick one", "@Image2", false]);
  const mB = SV.slotMenuOf(WAN, ELENA_C as never, "body", null, null);
  check("X the slot menu: \"No picture\" after her pictures for Body / Expressions (lit when the slot is empty); none for the Face (required)", [
    mB.none, SV.slotMenuOf(WAN, ELENA_C as never, "expressions", picks.expressions).none?.on, SV.slotMenuOf(WAN, ELENA_C as never, "face", picks.face).none,
  ], [{ label: "No picture", meta: "Nothing goes in; the pictures after it move up one.", on: true }, false, null]);
  state({ picks: noBody });
  const nb = render("body emptied");
  // round 11 (SR2): Wan's pictures are one grid — a body left out is no tick on either body tile (no token); the expression
  // sheet takes @Image2 on its tile (the slot row's dashed tile is Seedance's now — the same row as before)
  // SR6 REPIN (BRIEF-SR6 "Her pictures"): a tile carries an aria-label (its label, and its token while ticked) and no label
  // under it (was `<span class="lb">Expressions ★</span>` after the picture)
  check("X markup (Wan, round 11; SR6): no body ticked (both body tiles unticked, no token on them); the ticked expression sheet reads @Image2 (its aria-label `Expressions ★ · @Image2`, no label under it)", [
    /aria-checked="false" aria-label="Body ★" title="[^"]*" class="hp-t" data-her-pic="b45" data-kind="body"><span class="pic"><img[^>]*><span class="tick" aria-hidden="true"><\/span><span class="star"/.test(nb),
    /aria-checked="false" aria-label="Body" title="[^"]*" class="hp-t" data-her-pic="b5f" data-kind="body"><span class="pic"><img[^>]*><span class="tick" aria-hidden="true"><\/span><\/span><\/button>/.test(nb),
    /aria-checked="true" aria-label="Expressions ★ · @Image2" title="[^"]*" class="hp-t on" data-her-pic="e46" data-kind="expressions"><span class="pic">[\s\S]*?<span class="tok">@Image2<\/span><\/span><\/button>/.test(nb),
  ], [true, true, true]);
  state({ model: "seedance", picks: noBody });
  const nbs = render("body emptied (Seedance)");
  check("X markup (Seedance): the Body row's dashed tile (52 wide, +, its title, ringed as the choice), no Body token; Expressions reads @Image 2", [
    /<button type="button" role="radio" aria-checked="true" title="Body: no picture goes in · pick one" class="sv-th none on" style="width:52px" data-thumb="none"><svg/.test(nbs),
    /<span class="lab">Body<\/span>/.test(nbs), /<span class="lab">Expressions<span class="tok">@Image 2<\/span><\/span>/.test(nbs),
  ], [true, true, true]);
  const chipsNB = SV.videoTokenThumbsOf(WAN, { picks: noBody, outfitUrl: null, background: null, props: [], thumb: (u) => `t:${u}` });
  const oldPrompt = promptHtml("Body from @Image2, sheet @Image3.", null, { face: { thumb: "f", title: "Face" } }, SV.STUDIO_COPY.emptySlot, chipsNB);
  check("X a prompt written before the slot was emptied: @Image2 now shows the expression sheet, @Image3 (nothing there) is red", [
    /data-tok="@Image2" title="Expressions"><img src="t:[^"]+e46\.png"/.test(oldPrompt), /<span class="tk empty" contenteditable="false" data-tok="@Image3" title="No picture in this slot">@Image3<\/span>/.test(oldPrompt),
  ], [true, true]);
  const chipsSD = SV.videoTokenThumbsOf(SD, { picks: { ...picks, expressions: null }, outfitUrl: null, background: null, props: [], thumb: (u) => `t:${u}` });
  check("X Seedance's chips follow its order without the sheet: @Image 2 = Body, @Image 3 empty", [chipsSD["@Image 2"].title, chipsSD["@Image 3"].thumb], ["Body", null]);
  // Reuse: a run's null role comes back as No picture
  check("X the store: clearPicture empties Body (never the Face)", (() => {
    state({});
    St.clearPicture("body");
    St.clearPicture("face");
    const p = T.get().draft.picks;
    return [p.body, !!p.face];
  })(), [null, true]);

  // the sound
  const runX = { runId: RUN2, model: "wan" as const, status: "done" as const, startedAt: Date.parse("2026-10-17T10:00:00Z"), video: `${CLIP}.out.mp4`, error: null, characterName: NAME, resolution: "480p", seconds: 14, usd: 0.86, clip: { url: CLIP, poster: `${CLIP}.poster.jpg`, seconds: 15 } };
  // VT2 (2026-10-25 — Daniel's change B; repinned: the speaker is the app's ONE mute, the clips play at the app's one
  // volume — SOUND_VOLUME 0.5 and the draft's own `sound` / setSound went; src/lib/ui/volume.ts)
  const Vol = await import("@/lib/ui/volume");
  state({ runId: RUN2 }, { session: [runX] });
  const on = render("done, sound on");
  Vol.setVolumeMuted(true);
  state({ runId: RUN2 }, { session: [runX] });
  const off = render("done, sound off");
  check("X VT2 the speaker: the app's mute on both cards (aria-pressed) — heard by default (0.3); the app muted → both cards and the clip tile muted", [
    Vol.DEFAULT_VOLUME.level, count(on, /<button type="button" class="spk" aria-pressed="true" aria-label="Sound" title="Sound on · click to mute"/), count(off, /<button type="button" class="spk off" aria-pressed="false" aria-label="Sound" title="Sound off · click to unmute"/),
    count(on, 'data-sound-state="on"'), count(off, 'data-sound-state="off"'),
  ], [0.3, 2, 2, 3, 3]);
  check("X VT2 the draft holds no sound (the app's volume does); Start over leaves the app's mute as it was", (() => {
    St.startOver();
    const r = ["sound" in T.get().draft, Vol.getVolume().muted];
    Vol.setVolumeMuted(false);
    return r;
  })(), [false, true]);

  // the widths
  const cssX = readFileSync("src/components/studio/studio.css", "utf8");
  state({ runId: RUN2 }, { session: [runX] });
  const two = render("done, two cards");
  state({});
  const one = render("clip only");
  // SR7 REPIN (BRIEF-SR7 "The stage"): the pair's body is a SIZE container (was inline-size) with 14 under it too (was 0 —
  // the pair fills the stage's height); the desktop pair's height = min(the body's height less what is under it, the width's
  // 8/9) (was min(533.33px, 100vh − 360px, the width's)) — at 1440 the width still binds: 300 × 533; the 533.33 rule stays
  // as the phone's pair (unchanged)
  check("X the panes: one card 360 · 540 · 540; two cards 360 · 440 · 640 (sum 1440); the pair 300 × 533, gap 12, 14 from the edges", [
    SV.PANE_WIDTHS, SV.PANE_WIDTHS.two.reduce((a, b) => a + b, 0), SV.PAIR_CARD.w * 2 + SV.PAIR_CARD.gap + SV.PAIR_CARD.pad * 2, Math.round((SV.PAIR_CARD.w * 16) / 9),
    /\.sv-panes\{[^}]*grid-template-columns:360px 540px minmax\(0,1fr\)/.test(cssX), /\.sv-panes\.two\{grid-template-columns:360px 440px minmax\(0,1fr\)\}/.test(cssX),
    /\.sv-panes\.two \.sv-sbody\{padding:0 14px 14px;container-type:size\}/.test(cssX), /\.sv-cards\.two \.row\{gap:12px\}/.test(cssX), /\.sv-cards\.two \.sv-card\{height:min\(533\.33px,/.test(cssX),
    /\.sv-panes \.sv-cards\.two \.sv-card\{height:min\(100cqh,calc\(\(100cqw - 12px\) \* 8 \/ 9\)\)\}/.test(cssX),
    /class="sv-panes two" data-studio="video" data-panes="two"/.test(two), /class="sv-panes" data-studio="video" data-panes="one"/.test(one),
  ], [{ one: [360, 540, 540], two: [360, 440, 640] }, 1440, 640, 533, true, true, true, true, true, true, true, true]);
  const items = SV.stageLightboxItemsOf({ run: runX, clip: null, name: NAME });
  check("X a card clicked → the Panel lightbox: her version (the clip as its source → Side by side there) and the original; the cards open it", [
    items.map((x) => x.key), items[0].url, LBM.compareSourceOf(items[0] as never)?.url, items[1].url, count(two, 'class="sv-card open"'),
  ], [["out", "orig"], `${CLIP}.out.mp4`, CLIP, CLIP, 2]);
  void IVx;
}

// ── Y ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
// (ST4 scope extension 2 — Daniel: "when you type @ it should automatically show a dropdown of what images are available …
// also for Qwen: it uses <>, so @ there just makes <imageN>")
section("Y the @ menu");
{
  const IVy = await import("@/components/studio/imageView");
  const { TokenMenu } = EdMod as unknown as { TokenMenu: (p: { rows: unknown[]; active: number }) => ReactElement };
  const PROPY = { url: `https://storage.realstagram.ai/wardrobe/${U}/props/cup.png`, label: "the red cup", name: "cup.png" };
  const OUT = "https://storage.realstagram.ai/wardrobe/u/outfit/red.png";
  const slotsW = { clip: { thumb: "clip.jpg", title: "the clip" } };
  const wanChips = SV.videoTokenThumbsOf(WAN, { picks, outfitUrl: OUT, background: null, props: [PROPY], thumb: (u) => `t:${u}` });
  const rowsW = SV.tokenMenuOf("wan", slotsW, wanChips, "");
  check("Y Wan: one row per reference with a picture, in the job's numbering — the clip, her three, the outfit, the prop by its label", rowsW.map((r) => `${r.token} · ${r.words}`), [
    "@Video1 · the clip", "@Image1 · her face", "@Image2 · her body", "@Image3 · her expressions", "@Image4 · the outfit", "@Image5 · the red cup",
  ]);
  check("Y … an emptied slot is not offered (Body gone: the sheet is @Image2)", SV.tokenMenuOf("wan", slotsW, SV.videoTokenThumbsOf(WAN, { picks: { ...picks, body: null }, outfitUrl: null, background: null, props: [], thumb: (u) => u }), "").map((r) => r.token), ["@Video1", "@Image1", "@Image2"]);
  const sdChips = SV.videoTokenThumbsOf(SD, { picks, outfitUrl: OUT, background: null, props: [], thumb: (u) => u });
  check("Y Seedance: @Image 1… in its order (face, expressions, body, outfit), then @Audio 1 the voice; no @Video1 (the clip is not sent)", SV.tokenMenuOf("seedance", { clip: { thumb: "c", title: "the clip" }, voice: { thumb: null, title: "Voice" } }, sdChips, "").map((r) => `${r.token} · ${r.words}`), [
    "@Image 1 · her face", "@Image 2 · her expressions", "@Image 3 · her body", "@Image 4 · the outfit", "@Audio 1 · her voice",
  ]);
  const imChips = IVy.imageTokenThumbs({ photo: { url: "https://storage.realstagram.ai/uploads/u/photo.jpg", name: "photo.jpg" }, picks, clothSent: { url: OUT, name: "red dress" }, extras: [{ url: "https://storage.realstagram.ai/uploads/u/hat.png", name: "hat.png" } as never] });
  check("Y Image (Qwen): <image1> the photo, <image2…4> her face, body, expressions, <image5> the clothing, <image6> the extra", SV.tokenMenuOf("image", {}, imChips, "").map((r) => `${r.token} · ${r.words}`), [
    "<image1> · the photo", "<image2> · her face", "<image3> · her body", "<image4> · her expressions", "<image5> · the clothing", "<image6> · extra · hat.png",
  ]);
  check("Y the filter: what is typed after the @ (\"im2\" → @Image2, \"out\" → the outfit, \"cup\" → the prop, \"vid\" → the clip, \"img6\" in Image → <image6>)", [
    SV.tokenMenuOf("wan", slotsW, wanChips, "im2").map((r) => r.token), SV.tokenMenuOf("wan", slotsW, wanChips, "out").map((r) => r.token), SV.tokenMenuOf("wan", slotsW, wanChips, "cup").map((r) => r.token),
    SV.tokenMenuOf("wan", slotsW, wanChips, "vid").map((r) => r.token), SV.tokenMenuOf("image", {}, imChips, "img6").map((r) => r.token), SV.tokenMenuOf("wan", slotsW, wanChips, "zz").length,
  ], [["@Image2"], ["@Image4"], ["@Image5"], ["@Video1"], ["<image6>"], 0]);
  check("Y the trigger: an @ at a word's start with what follows it (never inside an e-mail address)", [SV.tokenQueryAt("hi @Im", 6), SV.tokenQueryAt("@", 1), SV.tokenQueryAt("mail me@x", 9), SV.tokenQueryAt("a @b c", 6)], [
    { start: 3, query: "Im" }, { start: 0, query: "" }, null, null,
  ]);
  check("Y a pick replaces the typed @… with the token and a space (an existing space reused); in Image the @ makes <imageN>", [
    SV.applyTokenPick("Hold @im", 8, 3, "@Image5"), SV.applyTokenPick("a @ b", 3, 1, "@Image1"), SV.applyTokenPick("put @ here", 5, 1, "<image2>"),
  ], [{ text: "Hold @Image5 ", caret: 13 }, { text: "a @Image1 b", caret: 10 }, { text: "put <image2> here", caret: 13 }]);
  const after = SV.applyTokenPick("Hold @im", 8, 3, "@Image5").text;
  check("Y … and the token lands as a chip (the prop's picture behind it)", /<span class="tk" contenteditable="false" data-tok="@Image5" title="the red cup"><img src="t:[^"]+cup\.png"/.test(promptHtml(after, null, slotsW as never, SV.STUDIO_COPY.emptySlot, wanChips)), true);
  const menuHtml = renderToStaticMarkup(h(TokenMenu as never, { rows: rowsW.slice(0, 2), active: 1 } as never)).replace(/<link rel="preload"[^>]*\/>/g, "");
  check("Y the menu's markup: a listbox, a row per reference (the 14 px thumb, the token in mono, the words), the active one lit", menuHtml,
    '<div class="sv-tokmenu hl-pop" role="listbox" aria-label="References" data-token-menu="true"><button type="button" role="option" aria-selected="false" data-token-row="@Video1"><img src="clip.jpg" alt="" draggable="false"/><span class="t">@Video1</span><span class="w">the clip</span></button><button type="button" role="option" aria-selected="true" class="on" data-token-row="@Image1"><img src="t:https://storage.realstagram.ai/characters/57ca70db-0fd8-4c77-aaf6-28ac44cef6bb/b990f6fe-fa50-4ce7-a401-861e0102e6e4/refs/f23.png" alt="" draggable="false"/><span class="t">@Image1</span><span class="w">her face</span></button></div>');
}

// ── SV1 (2026-10-19): the clip picker's Saved tab ───────────────────────────────────────────────────────────────────
section("SV1 the clip picker's Saved tab");
{
  const CP = comp(await import("@/components/studio/ClipPicker"));
  check("SV1 the sources: Trending · Saved · Library · History · Upload; Saved's empty line", [SV.STUDIO_COPY.sources.join(" · "), SV.STUDIO_COPY.pickerEmpty.Saved], ["Trending · Saved · Library · History · Upload", "No saved reels here yet — Save to… on any reel in Trending."]);
  const pk = renderToStaticMarkup(h(CP as never, { phone: true, anchor: null, character: null, current: null, onClose: () => {} } as never));
  check("SV1 the picker's switch carries Saved second (the phone sheet renders on the server)", [...pk.matchAll(/data-src="([^"]+)"/g)].map((m) => m[1]), ["Trending", "Saved", "Library", "History", "Upload"]);
  const src = readFileSync("src/components/studio/ClipPicker.tsx", "utf8");
  check("SV1 Saved reads the user's Saved reels (readSaved), filters by the folder menu (with the ancestors), and a pick = the reel's id (takeReel)", [
    src.includes("readSaved()"), src.includes("folderSetOf(sTree, t.folders ?? []).includes(folder)"), src.includes("data-saved-folder"), /if \(t\.reelId\) St\.takeReel\(t\.reelId\)/.test(src), src.includes("reelId: c.trendingId"),
  ], [true, true, true, true, true]);
}

// ── OS (slice OS1, 2026-10-19): Open in the Studio — three REAL rows (scripts/fixtures/studio/, read once, read-only) ──
section("OS Open in the Studio (OS1 — the references, the settings and the prompt exactly as sent)");
{
  const FR = await import("@/components/studio/fromRow");
  const IV = await import("@/components/studio/imageView");
  const ImMod = await import("@/components/studio/useImage");
  const Im = ((ImMod as unknown as { default?: typeof ImMod }).default ?? ImMod) as typeof ImMod;
  const ImageMode = comp(await import("@/components/studio/ImageMode"));
  const CarMod = await import("@/components/studio/useCarousel");
  const Car = ((CarMod as unknown as { default?: typeof CarMod }).default ?? CarMod) as typeof CarMod;
  const CarouselMode = comp(await import("@/components/studio/CarouselMode"));
  const fx = (f: string) => JSON.parse(readFileSync(`scripts/fixtures/studio/${f}`, "utf8"));
  const ROLES_ = ["face", "body", "expressions"] as const;
  const QW = fx("qwen-swap.row.json");
  const WW = fx("wan-workflow.row.json");
  const WV = fx("wan-workflow.view.json");
  const WB = fx("wan-bar.row.json");
  const ANNA = "bb767d08-7ecf-48e6-995b-06ff2ac7f056";
  const AREF = `https://storage.realstagram.ai/characters/${U}/${ANNA}/refs`;
  const aAsset = (id: string, role: "face" | "body" | "expressions", file: string) => ({
    id, character_id: ANNA, role, url: `${AREF}/${file}`, name: file, width: 1000, height: 1000, is_default: false, sort: 0, created_at: "2026-10-01T10:00:00Z", for_use: "any", label: null,
  });
  // Anna as the rows sent her: face 233a, body 0b19, expressions 50d6 (ANNA_PART: her expression sheet since removed)
  const annaOf = (withSheet: boolean) => ({
    id: ANNA, user_id: U, name: "Anna Lush", gender: "woman", template_id: null, notes: "", extra: "", settings: {}, default_outfit_id: null, avatar_url: null, created_at: "2026-10-01T10:00:00Z", updated_at: "2026-10-19T10:00:00Z",
    assets: {
      face: [aAsset("233a86bc-1839-4b94-9f48-32ed9e332e70", "face", "1792021822530-b63e2a08.png"), aAsset("f0000000-0000-4000-8000-0000000000f1", "face", "other-face.png")],
      body: [aAsset("0b199283-e165-4090-a787-60e9316e85fc", "body", "1792074553820-9fac7eb1.png")],
      expressions: withSheet ? [aAsset("50d6823a-9134-4347-a85b-a890777e0792", "expressions", "1792074801382-c10972cb.png")] : [aAsset("e0000000-0000-4000-8000-0000000000e1", "expressions", "newer-sheet.png")],
    },
    default_outfit: { id: "d0000000-0000-4000-8000-0000000000d1", url: "https://storage.realstagram.ai/wardrobe/u/default.png", name: "her default" },
  });
  const ANNA_FULL = annaOf(true);
  const ANNA_PART = annaOf(false);

  // the exact prompt, per shape — what the model got, pinned against the row's own field
  const qp = FR.sentPromptOf(QW);
  const wp = FR.sentPromptOf(WW);
  const bp = FR.sentPromptOf(WB);
  const promptStep = (WV.steps as { key: string; outputs: Record<string, unknown> | null }[]).find((s) => s.key === "prompt")!.outputs!;
  check("OS the exact prompt: Qwen swap = row.prompt (the trimmed text node 496 got); Wan workflow = params.run.sent.prompt (= inputs.prompt = the prompt step's promptWire); Wan bar = params.prompt trimmed (the submit's .trim() — the row keeps the closing \\n)", [
    qp === QW.prompt, QW.prompt === QW.prompt.trim(), qp!.length, qp === QW.params.promptMeta.geminiOutput,
    wp === WW.params.run.sent.prompt, wp === WW.params.run.inputs.prompt, wp === promptStep.promptWire, wp!.length,
    bp === WB.params.prompt.trim(), WB.params.prompt.endsWith("\n"), bp!.length,
  ], [true, true, 1716, false, true, true, true, 466, true, true, 5478]);

  // which rows open, where
  const upscale = { id: "b5420746-0000-4000-8000-000000000001", mode: "upscale", model: "byteplus/video/upscaler", prompt: "[upscale]", params: { upscale: { source: "x" } } };
  const seedance = { ...WW, id: "5eedace0-0000-4000-8000-000000000001", params: { ...WW.params, run: { ...WW.params.run, model: "bytedance/seedance-2.5/reference-to-video" } } };
  const nano = { id: "28f9c80b-0000-4000-8000-000000000001", mode: "model", model: "google/nano-banana-2/edit-developer", prompt: "x", params: { run: { model: "google/nano-banana-2/edit-developer", inputs: { prompt: "x", images: [] } } } };
  const twoPeople = { ...WB, id: "dded29b3-0000-4000-8000-000000000002", params: { ...WB.params, job: { ...WB.params.job, characters: [WB.params.job.characters[0], WB.params.job.characters[0]] } } };
  const oneClickFailed = { ...QW, id: "4b6e0000-0000-4000-8000-000000000003", prompt: "", status: "failed" };
  const slide = { id: "e97cca13-0000-4000-8000-000000000001", mode: "carousel", model: "google/nano-banana-2/edit-developer", prompt: "", character_id: ANNA, params: { carousel: { id: "c0000000-0000-4000-8000-0000000000c1", idx: 2, of: 4, style: "big", n: 1, plan: { styles: ["big", "pro"], perStyle: 2 }, photoUrl: `https://storage.realstagram.ai/uploads/${U}/p.jpg`, characterName: "Anna Lush", faceAssetId: "233a86bc-1839-4b94-9f48-32ed9e332e70" } } };
  const wfSlide = { id: "f5e59560-0000-4000-8000-000000000001", mode: "model", model: "google/nano-banana-2/edit-developer", prompt: "x", params: { run: { model: "google/nano-banana-2/edit-developer", inputs: { prompt: "x" } }, workflow: { runId: "8d2a0000-0000-4000-8000-0000000000aa", stepId: "s", key: "edit" } } };
  // round 11 (SR1, 2026-10-31) REPIN: the addresses are the mode's path (/studio/image|wan|carousel?from=) — here, below and in AR2 OS1
  check("OS which outputs open: a Qwen swap → Image; a Wan workflow row → Video; an old Wan bar row → Video; a slide → Carousel (a workflow's slide by its run); hidden: an upscale, Seedance, another model's raw run, two people, a swap that never got its prompt", [
    FR.rowKindOf(QW), FR.rowKindOf(WW), FR.rowKindOf(WB), FR.rowKindOf(slide),
    FR.studioTargetOf(QW)?.href, FR.studioTargetOf(WW)?.href, FR.studioTargetOf(WB)?.href, FR.studioTargetOf(slide)?.href, FR.studioTargetOf(wfSlide, { workflowRef: "builtin:carousel" })?.href,
    [upscale, seedance, nano, twoPeople, oneClickFailed].map((r) => FR.studioTargetOf(r as never)), FR.studioTargetOf(wfSlide),
  ], ["swap", "wanRun", "wanBar", "carousel",
    `/studio/image?from=${QW.id}`, `/studio/wan?from=${WW.id}`, `/studio/wan?from=${WB.id}`, `/studio/carousel?from=${slide.id}`, "/studio/carousel?from=8d2a0000-0000-4000-8000-0000000000aa",
    [null, null, null, null, null], null]);
  check("OS History's run rows: a finished one-off run of Image / Video / Carousel opens by its run id; a batch, Seedance, Upscale, a saved workflow do not; ?from= reads back", [
    FR.studioTargetOfRun({ id: "e3040213-de1e-4eeb-900f-f599672da154", slug: "builtin:video", batch: false })?.href, FR.studioTargetOfRun({ id: "e3040213-de1e-4eeb-900f-f599672da154", slug: "builtin:image", batch: false })?.mode,
    FR.studioTargetOfRun({ id: "e3040213-de1e-4eeb-900f-f599672da154", slug: "builtin:video", batch: true }), FR.studioTargetOfRun({ id: "e3040213-de1e-4eeb-900f-f599672da154", slug: "builtin:seedance", batch: false }),
    FR.studioTargetOfRun({ id: "e3040213-de1e-4eeb-900f-f599672da154", slug: "builtin:upscale", batch: false }), FR.studioTargetOfRun({ id: "e3040213-de1e-4eeb-900f-f599672da154", slug: "11112222-0000-4000-8000-000000000000", batch: false }),
    SV.readStudioParams(`?mode=image&from=${QW.id.toUpperCase()}`), SV.readStudioParams("?mode=video&from=junk").from,
  ], [`/studio/wan?from=e3040213-de1e-4eeb-900f-f599672da154`, "image", null, null, null, null, { mode: "image", reel: null, for: null, photo: null, from: QW.id }, undefined]);

  // Image: the Qwen swap row (4b6e) — her expression sheet since removed from her set: it still shows, from the run
  const im = FR.imageFromRow(QW, ANNA_PART as never) as Exclude<ReturnType<typeof FR.imageFromRow>, { error: string }>;
  check("OS Image from 4b6e: the draft's prompt === the row's prompt (byte for byte); the photo = params.swap.canvasUrl; the task kept", [im.prompt === QW.prompt, im.photo.url === QW.params.swap.canvasUrl, im.photo.source, im.task === QW.params.swap.task, im.characterId], [true, true, "history", true, ANNA]);
  check("OS Image the slots: Head / Body by her asset ids (still hers), Expressions by its URL marked \"from the run\" (no longer in her set) — never her ★, never a re-pick; Clothing None (the row sent none — not her ★ default outfit); no extras", [
    ROLES_.map((r) => [im.picks[r]?.assetId ?? null, im.picks[r]?.url === QW.params.swap.refs[r === "face" ? "head" : r], !!im.picks[r]?.fromRun]), im.clothing, im.extras,
  ], [[["233a86bc-1839-4b94-9f48-32ed9e332e70", true, false], ["0b199283-e165-4090-a787-60e9316e85fc", true, false], [null, true, true]], { mode: "none", byHand: null }, []]);
  check("OS Image the settings = the row's: 70 steps (the slider keeps it), batch 2, the EXACT seed 4044834480 (the run rolled it; set here, so not random), LUT 0.3, the template's size; no note (every fact is on the row)", [im.settings, im.opened.notes], [{ steps: 70, batch: 2, seed: "4044834480", lut: 0.3, megapixels: null }, []]);
  const ib = IV.imageRunBodyOf({ photo: im.photo.url, characterId: ANNA, picks: im.picks, outfitId: IV.clothingOf(im.clothing, null).outfitId, extras: im.extras, task: im.task, prompt: im.prompt, settings: im.settings }, "r1").body.inputs;
  check("OS Image Run from there = the typed-prompt path: prompt === the row's (the writer skipped), the same pictures (ids, the removed sheet by its URL), outfitId null, 70 · 2 · seed 4044834480, LUT / Size left to the template as the row had them", [
    ib.prompt === QW.prompt, ib.refAssets, ib.outfitId, [ib.steps, ib.batch, ib.seed], "lutStrength" in ib, "megapixels" in ib, ib.photo === QW.params.swap.canvasUrl,
  ], [true, { face: "233a86bc-1839-4b94-9f48-32ed9e332e70", body: "0b199283-e165-4090-a787-60e9316e85fc", expressions: QW.params.swap.refs.expressions }, null, [70, 2, 4044834480], false, false, true]);
  const line = FR.openedLineOf(im.opened, { prompt: im.prompt, sig: FR.openedSigImage(im) });
  const edited = FR.openedLineOf(im.opened, { prompt: `${im.prompt} more`, sig: FR.openedSigImage(im) });
  const reseeded = FR.openedLineOf(im.opened, { prompt: im.prompt, sig: FR.openedSigImage({ ...im, settings: { ...im.settings, seed: "" } }) });
  check("OS the status line: `Opened from run 4b6e · exactly as sent · Open the run` (a one-off row: History opens its row); \"edited since\" after a prompt edit or a changed setting", [
    `${line.lead}${line.run}${line.tail}${SV.STUDIO_COPY.openRun}`, line.href, edited.tail, reseeded.exact,
  ], ["Opened from run 4b6e · exactly as sent · Open the run", `/history?run=${QW.id}`, " · edited since · ", false]);

  // the Image panes rendered from that draft
  T.set((x) => ({ ...x, characters: [ANNA_PART as never], charError: null }));
  Im.imageTestHooks.set((x) => ({ ...x, user: null, photoBusy: false, photoError: null, askCharacter: false, session: [], rates: {}, opening: null, openError: null, draft: { ...Im.imageTestHooks.empty(), ...im, handoff: `from:${QW.id}` } as never }));
  const ih = renderToStaticMarkup(h(ImageMode as never, { phone: false } as never));
  RENDERS.push({ name: "image opened", html: ih });
  check("OS Image rendered: the status line (no Prepare line), the run id in mono + Open the run → History; the three pictures (the sheet's tile labelled `from the run`); Clothing None lit; Steps 70; the seed; the prompt in the editor as typed", [
    /data-status="opened"/.test(ih), /data-opened="exact"/.test(ih), text(ih).includes("Opened from run 4b6e · exactly as sent · Open the run"), new RegExp(`<a class="ul ink"[^>]*href="/history\\?run=${QW.id}"`).test(ih), /data-status="prepared"/.test(ih),
    count(ih, 'class="sv-th on"'), count(ih, '<span class="run">from the run</span>'), /aria-checked="true" class="on" data-clothing="none"/.test(ih), /<span class="n">70<\/span>/.test(ih), /value="4044834480"/.test(ih), text(ih).includes(SV.STUDIO_COPY.chars(QW.prompt.length)),
  ], [true, true, true, true, false, 3, 1, true, true, true, true]);
  // the editor's chips (its HTML is drawn by an effect — promptHtml is what it paints): the row's <imageN> tags lit with the pictures sent
  const iChips = IV.imageTokenThumbs({ photo: im.photo, picks: im.picks, clothSent: null, extras: im.extras });
  const iHtml = promptHtml(im.prompt, null, {}, SV.STUDIO_COPY.emptySlot, iChips);
  check("OS Image the prompt as the editor paints it: every <imageN> the row's prompt names is lit with the picture behind it (none empty); the text joins back byte for byte", [
    [...new Set([...iHtml.matchAll(/data-tok="(&lt;image\d+&gt;)"/g)].map((m) => m[1]))].length > 0, count(iHtml, 'class="tk empty"'), text(iHtml) === im.prompt,
  ], [true, 0, true]);
  Im.imageTestHooks.set((x) => ({ ...x, opening: QW.id, draft: { ...Im.imageTestHooks.empty(), handoff: `from:${QW.id}` } as never }));
  const iopening = renderToStaticMarkup(h(ImageMode as never, { phone: false } as never));
  Im.imageTestHooks.set((x) => ({ ...x, opening: null, openError: FR.OPEN_COPY.cannot }));
  const ifailed = renderToStaticMarkup(h(ImageMode as never, { phone: false } as never));
  check("OS while it reads: `Opening run 4b6e…`; a row that cannot be mapped: `Not opened — …` (red)", [/data-status="opening"/.test(iopening) && text(iopening).includes("Opening run 4b6e…"), /data-status="notOpened"/.test(ifailed) && text(ifailed).includes("Not opened — That output cannot be opened in the Studio: the row does not hold what was sent.")], [true, true]);
  Im.imageTestHooks.set((x) => ({ ...x, opening: null, openError: null, draft: Im.imageTestHooks.empty() as never }));

  // Video: the Wan workflow row (run e304) with its run view
  const wv = FR.videoFromRow(WW, WV, ANNA_FULL as never) as Exclude<ReturnType<typeof FR.videoFromRow>, { error: string }>;
  check("OS Video from run e304: prompt === params.run.sent.prompt; the clip = the video Wan got; Anna's three pictures by their ids; the Outfit = the row's (picked, by its URL, its name); the two props with their labels in @ order; no background; the note = the run's `extra`", [
    wv.prompt === WW.params.run.sent.prompt, wv.clip.url === WW.params.run.inputs.refers.at(-1).url, ROLES_.map((r) => wv.picks[r]?.assetId), wv.outfit,
    wv.props.map((p) => p.label), wv.background, wv.note === WV.inputs.extra, wv.characterId,
  ], [true, true, ["233a86bc-1839-4b94-9f48-32ed9e332e70", "0b199283-e165-4090-a787-60e9316e85fc", "50d6823a-9134-4347-a85b-a890777e0792"],
    { mode: "pick", byHand: { id: WW.params.references.outfit.url, url: WW.params.references.outfit.url, name: "black-oversized-tee-lace-thong" } },
    ["Change bedsheets and remove deco… 20261018142607", "Anna tattoo reference — left sleeve (profile, 3/4, full arm)"], null, true, ANNA]);
  check("OS Video the settings = what Wan got (480p · 9 s · adaptive · sound on); no seed on the row → empty + SAID; the line names run e304 → its run view", [
    wv.settings, wv.opened.notes, wv.opened.runId, wv.opened.href,
  ], [{ resolution: "480p", duration: 9, ratio: "adaptive", audio: true, seed: "" }, ["The row does not record its seed: Wan 3.0 Prime picked one, so Run picks a new one."], "e3040213-de1e-4eeb-900f-f599672da154", "/history/e3040213-de1e-4eeb-900f-f599672da154"]);
  const toks = SV.wanTokensOf({ body: !!wv.picks.body, expressions: !!wv.picks.expressions, outfit: true, background: !!wv.background, props: wv.props.length });
  const upTok = (promptStep.uploads as { role: string; token: string }[]).filter((u) => u.role !== "video").map((u) => `${u.role}:${u.token}`);
  check("OS Video the @ order the Studio sends = the one the run sent (the prompt step's uploads): face @Image1 … the props @Image5, @Image6", [
    [`face:${toks.face}`, `body:${toks.body}`, `expressions:${toks.expressions}`, `outfit:${toks.outfit}`, ...toks.props.map((t) => `prop:${t}`)], upTok,
  ], [upTok, ["face:@Image1", "body:@Image2", "expressions:@Image3", "outfit:@Image4", "prop:@Image5", "prop:@Image6"]]);
  const vb = SV.runBodyOf({ model: WAN, clip: wv.clip.url, characterId: ANNA, picks: wv.picks, outfit: { mode: "pick", id: wv.outfit.byHand!.id, url: wv.outfit.byHand!.url }, note: wv.note, prompt: wv.prompt, settings: wv.settings, voice: null, props: wv.props, background: wv.background }, "r2").body.inputs;
  check("OS Video Run from there: promptOverride === the sent prompt + analyze:false (no Gemini, nothing prepared); the same pictures, the outfit by its URL, the props, 480p · 9 · adaptive · sound; no seed", [
    vb.promptOverride === WW.params.run.sent.prompt, vb.analyze, vb.characters, vb.props, [vb.resolution, vb.duration, vb.ratio, vb.audio], "seed" in vb, "backgroundId" in vb,
  ], [true, false, [{ characterId: ANNA, outfitId: WW.params.references.outfit.url, refAssets: { face: "233a86bc-1839-4b94-9f48-32ed9e332e70", body: "0b199283-e165-4090-a787-60e9316e85fc", expressions: "50d6823a-9134-4347-a85b-a890777e0792" } }],
    WV.inputs.props, ["480p", 9, "adaptive", true], false, false]);
  const noView = FR.videoFromRow(WW, null, ANNA_FULL as never) as typeof wv;
  check("OS … without its run view the row's own references (E1) give the same roles; the note it does not hold is SAID", [noView.prompt === wv.prompt, noView.props, ROLES_.map((r) => noView.picks[r]?.url === wv.picks[r]?.url), noView.opened.notes], [true, wv.props, [true, true, true], ["The row does not record its note.", "The row does not record its seed: Wan 3.0 Prime picked one, so Run picks a new one."]]);

  // Video: the old bar row (dded) — her character since gone
  const bv = FR.videoFromRow(WB, null, null) as typeof wv;
  check("OS Video from the old bar row dded: prompt === params.prompt trimmed; the clip (6.82 s); the three pictures from their URLs (her character gone — each `from the run`); Outfit None (no outfit picture went in); the note = job.user; 480p · 7 s · adaptive · sound; no seed → SAID; her name kept", [
    bv.prompt === WB.params.prompt.trim(), [bv.clip.url === WB.params.job.clip.url, bv.clip.seconds], ROLES_.map((r) => [bv.picks[r]?.url === WB.params.uploads.find((u: { role: string }) => u.role === r).url, bv.picks[r]?.fromRun]), bv.outfit, bv.note === WB.params.job.user,
    bv.settings, bv.opened.notes, bv.opened.characterName, bv.opened.href, bv.characterId,
  ], [true, [true, 6.82], [[true, true], [true, true], [true, true]], { mode: "none", byHand: null }, true, { resolution: "480p", duration: 7, ratio: "adaptive", audio: true, seed: "" },
    ["The row does not record its seed: Wan 3.0 Prime picked one, so Run picks a new one.", "Aria is not one of yours any more: the pictures still come from the run, but Run needs one of your characters."], "Aria", `/history?run=${WB.id}`, "6605cdb1-c139-434e-a688-2f6b99f9665a"]);
  // SR1 follow-up (Fable 2026-10-31) REPIN: the Video mode is named Wan 3.0
  check("OS a row opened in the wrong mode says so; two people refused in words", [FR.videoFromRow(QW, null, null), FR.imageFromRow(WB, null), FR.videoFromRow(twoPeople as never, null, null)], [{ error: "That output opens in Image." }, { error: "That output opens in Wan 3.0 Prime." }, { error: "That video has more than one person: the Studio makes one." }]);

  // the Video panes rendered from the workflow row's draft
  T.set((x) => ({ ...x, user: null, clipBusy: null, clipError: null, askCharacter: false, session: [], characters: [ANNA_FULL as never], charError: null, opening: null, openError: null,
    draft: { ...T.empty("wan"), ...wv, clip: { ...wv.clip, seconds: 9, poster: `${wv.clip.url}.poster.jpg` }, settings: { wan: wv.settings, seedance: { ...SV.DEFAULT_SETTINGS.seedance } }, handoff: `from:${WW.id}` } as never }));
  const vh = render("video opened");
  // round 11 (SR2): the row's three pictures are three ticks in her grid (the grid reads the opened slots — still "exactly
  // as sent": the opened signature is the grid's payload); the outfit row names the outfit (no "Picked ·")
  // SR6 REPIN (BRIEF-SR6): the outfit's name is its picture's title (was drawn — `Outfit@Image4black-oversized-…`); the
  // prompt's header has no character count (was `<n> characters`)
  check("OS Video rendered (SR6): the status line `Opened from run e304 · exactly as sent · Open the run` + the seed note; the three pictures ticked; Outfit `black-oversized-tee-lace-thong` (its picture's title); the two props; Length 9 s; no character count", [
    text(vh).includes("Opened from run e304 · exactly as sent · Open the run"), text(vh).includes("The row does not record its seed"), count(vh, 'class="hp-t on"'),
    /data-outfit="(picked|default)"/.test(vh) && text(vh).includes("Outfit@Image4Library") && /class="or-pic on" title="black-oversized-tee-lace-thong · /.test(vh),
    count(vh, "data-prop-label") >= 2 || count(vh, 'data-prop=') >= 2, /9 s/.test(text(vh)), !text(vh).includes(SV.STUDIO_COPY.chars(WW.params.run.sent.prompt.length)),
  ], [true, true, 3, true, true, true, true]);
  const vChips = SV.videoTokenThumbsOf(WAN, { picks: wv.picks, outfitUrl: wv.outfit.byHand!.url, background: wv.background, props: wv.props, thumb: (u: string) => `t:${u}` });
  const vHtml = promptHtml(wv.prompt, null, { clip: { thumb: null, title: "the clip" } } as never, SV.STUDIO_COPY.emptySlot, vChips);
  check("OS Video the prompt as the editor paints it: @Video1 + @Image1…@Image4 lit (her face, body, expressions, the outfit — the row's pictures), none empty; the text joins back byte for byte", [
    [...new Set([...vHtml.matchAll(/data-tok="(@\w+)"/g)].map((m) => m[1]))], count(vHtml, 'class="tk empty"'), text(vHtml) === wv.prompt,
    ["@Image1", "@Image2", "@Image3", "@Image4"].map((t) => vChips[t].thumb === `t:${t === "@Image4" ? wv.outfit.byHand!.url : wv.picks[ROLES_[Number(t.slice(-1)) - 1]]!.url}`),
  ], [["@Video1", "@Image1", "@Image2", "@Image3", "@Image4"], 0, true, [true, true, true, true]]);
  T.set((x) => ({ ...x, opening: null, openError: null, draft: T.empty("wan") as never }));

  // Carousel: a slide (the photo, the plan, her face — the slides are made again)
  const cv = FR.carouselFromRow(slide as never, null, ANNA_FULL as never) as Exclude<ReturnType<typeof FR.carouselFromRow>, { error: string }>;
  const cvr = FR.carouselFromRow(null, { id: "8d2a0000-0000-4000-8000-0000000000aa", workflow: { slug: "builtin:carousel" }, inputs: { photo: slide.params.carousel.photoUrl, characterId: ANNA, faceAssetId: "233a86bc-1839-4b94-9f48-32ed9e332e70", plan: { styles: ["now"], perStyle: 2, counts: { now: 1 } } } }, ANNA_FULL as never) as typeof cv;
  check("OS Carousel from a slide: the photo, her, her face, the plan (Big · Pro × 2); from a carousel run: its inputs; the line says the slides are made again", [
    [cv.photo.url, cv.characterId, cv.faceAssetId, cv.plan.on, cv.plan.counts.big], [cvr.photo.url === cv.photo.url, cvr.plan.on.now, cvr.plan.counts.now, cvr.opened.href],
    (() => { const l = FR.openedLineOf(cv.opened, { sig: "" }); return `${l.lead}${l.run}${l.tail}${SV.STUDIO_COPY.openRun}`; })(),
  ], [[slide.params.carousel.photoUrl, ANNA, "233a86bc-1839-4b94-9f48-32ed9e332e70", { now: false, big: true, moment: false, pro: true }, 2], [true, true, 1, "/history/8d2a0000-0000-4000-8000-0000000000aa"],
    `Opened from run ${slide.id.slice(0, 4)} · the photo, the plan and her face · the slides are made again, not the poses · Open the run`]);
  Car.carouselTestHooks.set((x) => ({ ...x, user: null, photoBusy: false, photoError: null, askCharacter: false, runs: {}, rates: {}, opening: null, openError: null, draft: { ...Car.carouselTestHooks.empty(), ...cv, handoff: `from:${slide.id}` } as never }));
  const ch = renderToStaticMarkup(h(CarouselMode as never, { phone: false } as never));
  RENDERS.push({ name: "carousel opened", html: ch });
  check("OS Carousel rendered: the line over the tiles; Big and Pro on", [text(ch).includes("Opened from run e97c · the photo, the plan and her face · the slides are made again, not the poses · Open the run"), /data-status="opened"/.test(ch)], [true, true]);
  Car.carouselTestHooks.set((x) => ({ ...x, draft: Car.carouselTestHooks.empty() as never }));

  // the files: the address hand-off wired in each mode, Start over drops ?from=, the loader reads only
  const src = (f: string) => readFileSync(`src/components/studio/${f}`, "utf8");
  check("OS the wiring: each mode's begin() opens ?from= (a fresh draft keyed from:<id>); Start over drops it; the loader only reads (the row under RLS, the run view) — no POST", [
    ["useStudio.ts", "useImage.ts", "useCarousel.ts"].map((f) => /const fromKey = p\.from \? `from:\$\{p\.from\}` : null;/.test(src(f)) && /void openFrom\(p\.from!, fromKey\)/.test(src(f))),
    (src("StudioPage.tsx").match(/params\.from\) router\.replace/g) ?? []).length, /method: "POST"|runWorkflow|postJson/.test(src("openFrom.ts")),
  ], [[true, true, true], 3, false]);
}

// ── EX1 (was AR1) ───────────────────────────────────────────────────────────────────────────────────────────────────
// (EX1, 2026-10-25 — opus5-changes/2026-10-25-extras/BRIEFS.md "EX1"; Daniel: "in the character, there should be face,
// body, expressions, and like extra … sometimes it can be face, sometimes it can be a full character sheet") — a slot is
// a POSITION: Face · Body · Expressions each hold one picture, any of hers; her extras are toggles in the Extras row.
// AR1's per-version toggles and its Solo / Full rows are gone (they were this section's checks).
section("EX1 the slots are positions; her extras");
{
  const IV = await import("@/components/studio/imageView");
  const PVx = await import("@/components/studio/prepareView");
  const FR = await import("@/components/studio/fromRow");
  const ImMod = await import("@/components/studio/useImage");
  const Im = ((ImMod as unknown as { default?: typeof ImMod }).default ?? ImMod) as typeof ImMod;
  const ImageMode = comp(await import("@/components/studio/ImageMode"));
  const extra = (id: string, label: string, sort: number) => ({ ...asset(id, "face", `${id}.png`, false), role: "extra" as const, label, sort, width: 2000, height: 1000 });
  const ELENA_X = { ...ELENA_C, assets: { ...ELENA_C.assets, extra: [extra("xt", "Tattoo", 0), extra("xf", "Full sheet", 1), extra("xs", "Solo sheet", 2)] } };
  const PH = `https://storage.realstagram.ai/uploads/${U}/photos/car-selfie.jpg`;
  const PHOTO = { url: PH, source: "history" as const, id: "abc#1", title: "Elena/Valentine", runId: "3c900000-0000-4000-8000-000000000001", characterId: ELENA };
  const def = IV.imageDefaultPicks(ELENA_X as never);
  const mine = (id: string) => PVx.pickOfAsset([...ELENA_X.assets.face, ...ELENA_X.assets.body, ...ELENA_X.assets.expressions, ...ELENA_X.assets.extra].find((a) => a.id === id)! as never, "picked");
  const tags = (p: Record<string, unknown>, clothing = false, extras = 0) => IV.imageSlotsOf({ picks: p as never, clothing, extras, c: ELENA_X as never });

  check("EX1 the defaults: her ★ face, body and expressions in the three slots — nothing else (no Solo / Full; her extras start off)", [
    Object.fromEntries(Object.entries(def).map(([k, v]) => [k, v ? v.assetId : null])), IV.IMAGE_ROLES,
  ], [{ face: "f23", body: "b45", expressions: "e46" }, ["face", "body", "expressions"]]);
  check("EX1 the numbering follows what goes (photo, the slots that hold a picture, the clothing, her extras + the others — no gaps); a slot holding another kind is named by what it is", [
    tags(def).tags, tags({ ...def, body: null }, true, 2), tags({ ...def, face: mine("xf") }).said, tags({ ...def, face: mine("b45"), body: null }).said,
  ], [
    { photo: "<image1>", face: "<image2>", body: "<image3>", expressions: "<image4>" },
    { tags: { photo: "<image1>", face: "<image2>", expressions: "<image3>", clothing: "<image4>" }, extras: ["<image5>", "<image6>"], count: 6, room: 4, said: "<image1> is the photo, <image2> her face, <image3> her expressions, <image4> the clothing, <image5>–<image6> the extras" },
    '<image1> is the photo, <image2> her "Full sheet", <image3> her body, <image4> her expressions',
    "<image1> is the photo, <image2> her body picture, <image3> her expressions",
  ]);
  check("EX1 what Prepare / Run send: the three slots only — any picture of hers by its id (her full sheet as the face), a URL for a Library / Upload pick, null = not sent; Qwen's face never null", [
    IV.refAssetsOf({ ...def, face: mine("xf"), body: null, expressions: { ...mine("e46"), assetId: null, url: "https://storage.realstagram.ai/uploads/u/e.png" } } as never), IV.refAssetsOf({ face: null, body: null } as never),
  ], [{ face: "xf", body: null, expressions: "https://storage.realstagram.ai/uploads/u/e.png" }, { body: null, expressions: null }]);

  // the slot menu: every picture of hers, grouped — the slot's kind ★ first, the other kinds, her extras by label (A–Z)
  const menuF = IV.imageSlotMenuOf(ELENA_X as never, "face", def.face, "<image2>");
  const menuB = IV.imageSlotMenuOf(ELENA_X as never, "body", def.body, "<image3>");
  const menuFe = IV.imageSlotMenuOf(ELENA_X as never, "face", def.face, "<image2>", IV.IMAGE_MODELS.find((m) => m.key === "nano")!);
  check("EX1 the slot menu (the Video mode's pattern): all her pictures grouped — Face (★ first) · Body · Expressions · Extras by label; the slot's own kind first; the one in the slot lit; No picture except on Qwen 2.1's Face", [
    menuF.groups.map((g) => `${g.title}:${g.rows.map((r) => r.assetId).join(",")}`), menuB.groups.map((g) => g.kind), menuF.groups[0].rows.filter((r) => r.on).map((r) => r.assetId),
    menuF.groups[3].rows.map((r) => [r.name, r.meta, r.star]), menuF.count, menuF.none, menuB.none?.label, menuFe.none?.label,
  ], [
    ["Face:f23,f44", "Body:b45,b5f", "Expressions:e46,e2,ecp,e28,eim,evi", "Extras:xf,xs,xt"], ["body", "face", "expressions", "extra"], ["f23"],
    [["Full sheet", "extra · any", false], ["Solo sheet", "extra · any", false], ["Tattoo", "extra · any", false]], "13 of hers", null, "No picture", "No picture",
  ]);
  const rowF = IV.imageSlotRowOf(ELENA_X as never, "face", mine("xf"), "<image2>");
  const rowB = IV.imageSlotRowOf(ELENA_X as never, "body", null, "<image3>");
  check("EX1 the slot row: the picture in it (her full sheet in the Face slot: its label under the tile, its shape's width, no ★), the Face locked on Qwen; an empty Body: the dashed tile, no tag; `+N` = the rest of her pictures", [
    rowF.cur && [rowF.cur.caption, rowF.cur.width, rowF.cur.star, rowF.cur.title], rowF.locked, rowF.tag, rowF.more, rowB.cur, rowB.tag, rowB.emptyTitle, rowB.more,
  ], [["Full sheet", 84, false, "Full sheet · in the Face slot · click for all her pictures"], true, "<image2>", "+12", null, "", "Body: no picture goes in · pick one", "+13"]);

  // the store: a slot takes any of her pictures; the Face cannot be emptied on Qwen; her extras toggle (≤ 5 extras in all)
  T.set((x) => ({ ...x, characters: [ELENA_X as never], charError: null }));
  const IT = Im.imageTestHooks;
  IT.set((x) => ({ ...x, user: null, photoBusy: false, photoError: null, askCharacter: false, session: [], rates: {}, opening: null, openError: null, now: t0, draft: { ...IT.empty(), photo: PHOTO, characterId: ELENA, picks: def } as never }));
  Im.pickAssetFor("face", "xf");
  const faceNow = IT.get().draft.picks.face?.assetId;
  Im.leaveOut("face");
  const faceKept = IT.get().draft.picks.face?.assetId;
  Im.leaveOut("body");
  const bodyOut = IT.get().draft.picks.body;
  Im.toggleHerExtra("xt");
  Im.toggleHerExtra("xs");
  const two = IT.get().draft.herExtras.map((x) => [x.assetId, x.label]);
  Im.toggleHerExtra("xt");
  const one = IT.get().draft.herExtras.map((x) => x.assetId);
  IT.set((x) => ({ ...x, draft: { ...x.draft, extras: [1, 2, 3, 4].map((i) => ({ url: `${PH}.x${i}.png`, name: `x${i}` })) } }));
  // the refusal is a toast (the page's): a window that hears it
  const toasts: string[] = [];
  const gw = globalThis as unknown as { window?: unknown };
  const hadWindow = "window" in gw;
  if (!hadWindow) gw.window = { dispatchEvent: (e: { detail?: { detail?: string } }) => (toasts.push(String(e.detail?.detail ?? "")), true) };
  Im.toggleHerExtra("xf");
  if (!hadWindow) delete gw.window;
  const capped = [...IT.get().draft.herExtras.map((x) => x.assetId), ...toasts];
  check("EX1 the store: pickAssetFor puts her full-sheet extra in the Face slot; No picture refused on Qwen's Face, taken on the Body; her extras toggle on in order (with their labels) and off; a sixth extra (hers + the others) refused", [
    faceNow, faceKept, bodyOut, two, one, capped,
  ], ["xf", "xf", null, [["xt", "Tattoo"], ["xs", "Solo sheet"]], ["xs"], ["xs", "Five extras in all: leave one out to add another."]]);

  // the Extras row and the bodies
  const row = IV.extraTilesOf([{ url: `${PH}.x1.png`, name: "x1" }], true, def, IV.IMAGE_MODELS[0], { c: ELENA_X as never, on: [{ assetId: "xs", url: `${S3}/xs.png`, label: "Solo sheet" }] });
  check("EX1 the Extras row: her extras as toggles by label (A–Z), off by default, the one on tagged (after the clothing), the hand-added extra after hers; the count is both", [
    row.toggles.map((t) => [t.label, t.on, t.tag]), row.tiles.map((t) => t.tag), row.count, row.toggles[2].title,
  ], [[["Full sheet", false, ""], ["Solo sheet", true, "<image6>"], ["Tattoo", false, ""]], ["<image7>"], "2 of 5", "Tattoo · click to send it"]);
  const her = [{ assetId: "xs", url: `${S3}/xs.png`, label: "Solo sheet" }];
  const rb = IV.imageRunBodyOf({ photo: PH, characterId: ELENA, picks: { ...def, face: mine("xf") }, outfitId: null, extras: [{ url: `${PH}.x1.png`, name: "x1" }], task: "", prompt: "P", settings: IV.DEFAULT_IMAGE_SETTINGS, herExtras: her }, "r9").body.inputs;
  const pb = IV.imagePrepareBodyOf({ photo: PH, characterId: ELENA, picks: def, outfitId: null, extras: [], task: "", herExtras: her });
  check("EX1 Run / Prepare: her extras by id (`extraAssets` / `extra_assets`), the hand-added extras by URL after; the Face slot's extra by its id", [
    [rb.refAssets, rb.extraAssets, rb.extras], [pb.extra_assets, IV.imageWorkflowInputsOf(pb).extraAssets],
  ], [[{ face: "xf", body: "b45", expressions: "e46" }, ["xs"], [`${PH}.x1.png`]], [["xs"], ["xs"]]]);
  check("EX1 Reuse: a run's extraAssets come back as her extras (ids)", IV.imageReuseOf({ inputs: { photo: PH, characterId: ELENA, refAssets: { face: "xf" }, extraAssets: ["xs"], prompt: "P" }, steps: [] }).herExtras, ["xs"]);

  // rendered: the Face slot holding her full sheet, her Solo sheet toggled on
  IT.set((x) => ({ ...x, draft: { ...IT.empty(), photo: PHOTO, characterId: ELENA, picks: { ...def, face: mine("xf"), body: null }, herExtras: her } as never }));
  const html = renderToStaticMarkup(h(ImageMode as never, { phone: false } as never));
  RENDERS.push({ name: "image ex1 slots", html });
  const rows = [...html.matchAll(/data-slot="(\w+)" data-on="(\d)"><span class="lab">(\w+)(?:<span class="tok">([^<]+)<\/span>)?/g)].map((m) => `${m[3]}:${m[2]}:${(m[4] ?? "").replace(/&lt;|&gt;/g, "")}`);
  check("EX1 rendered: three slot rows with their tags NOW (Body out → no tag); the Face shows her full sheet with its label under it + \"needed by Qwen 2.1\"; the Qwen note under the slots; her extras as toggles (Solo sheet on, tagged); the placeholder names her \"Full sheet\"", [
    rows, /data-face-needed="true">needed by Qwen 2\.1</.test(html), /data-slot="face"[\s\S]*?data-thumb="cur"[\s\S]*?<span class="cap" data-slot-caption="true">Full sheet<\/span>/.test(html),
    /data-qwen-note="true">A tight face picture works best in the first slot \(Qwen 2\.1 swaps the head\)\.</.test(html),
    [...html.matchAll(/data-her-extra="(\w+)" data-on="(\d)">[\s\S]*?<span class="lb">([^<]+)<\/span>/g)].map((m) => `${m[3]}:${m[2]}`), /data-on="1">[^]*?<span class="tg">&lt;image4&gt;<\/span>/.test(html.slice(html.indexOf('data-her-extra="xs"'))),
    /data-placeholder="Describe the swap, or press Prepare\. A typed prompt goes to Qwen 2\.1 exactly as it reads: &lt;image1&gt; is the photo, &lt;image2&gt; her &quot;Full sheet&quot;, &lt;image3&gt; her expressions, &lt;image4&gt; the extra\."/.test(html),
  ], [["Face:1:image2", "Body:0:", "Expressions:1:image3"], true, true, true, ["Full sheet:0", "Solo sheet:1", "Tattoo:0"], true, true]);
  IT.set((x) => ({ ...x, draft: { ...IT.empty(), photo: PHOTO, characterId: ELENA, picks: def, model: "nano" } as never }));
  const nano = renderToStaticMarkup(h(ImageMode as never, { phone: false } as never));
  IT.set((x) => ({ ...x, draft: { ...IT.empty(), photo: PHOTO, characterId: ELENA, picks: { ...def, body: null } } as never }));
  const phone = renderToStaticMarkup(h(ImageMode as never, { phone: true } as never));
  RENDERS.push({ name: "image ex1 slots phone", html: phone });
  check("EX1 an edit model: no Qwen note, no Face chip; the phone: the same three slots, Body out", [
    /data-qwen-note/.test(nano), /data-face-needed/.test(nano), [...phone.matchAll(/data-slot="(\w+)" data-on="(\d)"/g)].map((m) => `${m[1]}:${m[2]}`),
  ], [false, false, ["face:1", "body:0", "expressions:1"]]);

  // OS1: a row's pictures restore the positions and her extras; an AR1 row's sheet opens as her extra (+ the note)
  const QW = JSON.parse(readFileSync("scripts/fixtures/studio/qwen-swap.row.json", "utf8"));
  const r1 = JSON.parse(JSON.stringify(QW));
  r1.params.swap.refs.head = `${S3}/xf.png`;
  r1.params.swap.refs.extras = [`${S3}/xt.png`, "https://storage.realstagram.ai/uploads/u/hat.png"];
  r1.params.swap.refAssets = { face: "xf", extras: ["xt"] };
  const im1 = FR.imageFromRow(r1, ELENA_X as never) as Exclude<ReturnType<typeof FR.imageFromRow>, { error: string }>;
  const r2 = JSON.parse(JSON.stringify(QW));
  r2.params.swap.refs.solo = `${S3}/xs.png`;
  r2.params.swap.refs.clothing = "https://storage.realstagram.ai/wardrobe/u/outfit.png";
  const im2 = FR.imageFromRow(r2, ELENA_X as never) as Exclude<ReturnType<typeof FR.imageFromRow>, { error: string }>;
  check("EX1 OS1: her full sheet in the Face slot comes back as her picture (by id); her Tattoo extra toggled on, the hand-added hat a plain extra; an AR1 row's solo sheet → her \"Solo sheet\" extra on, with the note when the clothing went", [
    im1.picks.face?.assetId, im1.herExtras.map((x) => x.label), im1.extras.map((x) => x.url.split("/").pop()), FR.openedLineOf(im1.opened, { prompt: im1.prompt, sig: FR.openedSigImage(im1) }).exact,
    FR.openedLineOf(im1.opened, { prompt: im1.prompt, sig: FR.openedSigImage({ ...im1, herExtras: [] }) }).exact, im2.herExtras.map((x) => x.label), im2.opened.notes.includes(FR.OPEN_COPY.sheetMoved),
  ], ["xf", ["Tattoo"], ["hat.png"], true, false, ["Solo sheet"], true]);
  IT.set((x) => ({ ...x, draft: IT.empty() as never }));
  T.set((x) => ({ ...x, characters: [ELENA_C as never] }));
}

// ── EX2 ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
// (EX2, 2026-10-25 — opus5-changes/2026-10-25-extras/BRIEFS.md "EX2"; Daniel: "sometimes it can be face, sometimes it can
// be a full character sheet … face is required in video swap") — the Video mode's slots are POSITIONS (the menu lists all
// her pictures, grouped — EX1's slotChoicesOf), her extras are toggles in a new Extras row: Wan reads each as a PROP (the
// first props, ≤ 6 with the hand-added ones — nothing new in the numbering), Seedance as a reference after the outfit
// (up to the model's own cap: 30 pictures, the catalog's schema — no longer 4).
section("EX2 Video: the slots are positions; her extras (Wan: the first props; Seedance: after the outfit)");
{
  const FR = await import("@/components/studio/fromRow");
  const WC = await import("@/lib/wan/compose");
  const { PERSON_EXTRAS_MAX } = await import("@/lib/workflows/nodes/character");
  const { SEEDANCE_MAX_IMAGES } = await import("@/lib/workflows/builtins/seedance");
  const { normalizeSchema } = await import("@/lib/models/schema");
  const extra = (id: string, label: string, sort: number) => ({ ...asset(id, "face", `${id}.png`, false), role: "extra" as const, label, sort, width: 2000, height: 1000 });
  const ELENA_X = { ...ELENA_C, assets: { ...ELENA_C.assets, extra: [extra("xt", "Tattoo", 0), extra("xf", "Full sheet", 1), extra("xs", "Solo sheet", 2)] } };
  const all = [...ELENA_X.assets.face, ...ELENA_X.assets.body, ...ELENA_X.assets.expressions, ...ELENA_X.assets.extra];
  const mine = (id: string) => PV.pickOfAsset(all.find((a) => a.id === id)! as never, "picked");
  const TAT = { assetId: "xt", url: `${S3}/xt.png`, label: "Tattoo" };
  const FULL = { assetId: "xf", url: `${S3}/xf.png`, label: "Full sheet" };
  const P = (i: number) => ({ url: `https://storage.realstagram.ai/wardrobe/${U}/props/p${i}.png`, label: `the cup ${i}`, name: `p${i}.png` });
  const slots = { face: mine("xf"), body: null, expressions: mine("e46") };

  // the caps: Wan's 10 pictures and 6 props (compose); Seedance's 30 = its schema's reference_images (the catalog's own)
  const sdSchema = normalizeSchema({ id: SD.model, kind: "video" } as never, JSON.parse(readFileSync("scripts/fixtures/models/schemas/bytedance-seedance-2.5-reference-to-video.json", "utf8")));
  check("EX2 the caps: Wan 10 pictures, her extras + the props ≤ 6 (compose's MAX_IMAGES / MAX_PROPS); Seedance 30 pictures = the schema's reference_images maxItems (= SEEDANCE_MAX_IMAGES), her extras ≤ 10 (the character step's PERSON_EXTRAS_MAX; 4 + 10 < 30)", [
    [WAN.maxImages, WAN.extrasMax], [SD.maxImages, SD.extrasMax], sdSchema.fields.find((f) => f.name === "reference_images")?.maxItems, SEEDANCE_MAX_IMAGES,
    WAN.maxImages === WC.MAX_IMAGES && WAN.extrasMax === WC.MAX_PROPS, SD.extrasMax === Math.min(PERSON_EXTRAS_MAX, SD.maxImages - 4),
  ], [[10, 6], [30, 10], 30, 30, true, true]);

  // the slot menu: every picture of hers, grouped — the slot's kind ★ first, the other kinds, her extras by label
  const mF = SV.slotMenuOf(WAN, ELENA_X as never, "face", slots.face, "@Image1");
  const mB = SV.slotMenuOf(SD, ELENA_X as never, "body", null, "");
  check("EX2 the slot menu = EX1's: the slot's kind (★ first), the other two kinds, Extras by label (A–Z, \"extra · any\"); the picture in it lit (her full sheet in the Face); 13 of hers; no No picture on the Face (required — Daniel), Body has it (on when empty)", [
    mF.groups.map((g) => [g.kind, g.title, g.rows.map((r) => r.key)]), mF.groups[3].rows.map((r) => [r.name, r.meta, r.on]), mF.count, mF.none, mB.none, mB.groups[0].kind,
  ], [
    [["face", "Face", ["f23", "f44"]], ["body", "Body", ["b45", "b5f"]], ["expressions", "Expressions", ["e46", "e2", "ecp", "e28", "eim", "evi"]], ["extra", "Extras", ["xf", "xs", "xt"]]],
    [["Full sheet", "extra · any", true], ["Solo sheet", "extra · any", false], ["Tattoo", "extra · any", false]], "13 of hers", null,
    { label: "No picture", meta: "Nothing goes in; the pictures after it move up one.", on: true }, "body",
  ]);
  // the slot row: another kind of hers in the slot shows first, at its own width, said by what it is
  const rF = SV.slotRowOf(WAN, ELENA_X as never, "face", slots.face, "@Image1");
  check("EX2 the slot row: her full sheet in the Face slot shows first, lit, at its shape's width (84 / phone 96), `her \"Full sheet\" in the face slot`, no ★; her faces after it; +N = her pictures not on the row (13 − 3)", [
    rF.thumbs.map((t) => [t.assetId, t.on, t.star, t.width]), rF.thumbs[0].widthPhone, rF.thumbs[0].title, rF.more, rF.token,
    SV.slotRowOf(WAN, ELENA_X as never, "body", mine("b45")).thumbs[0].title.startsWith("Frame 45"),
  ], [[["xf", true, false, 84], ["f23", false, true, 40], ["f44", false, false, 40]], 96, 'her "Full sheet" in the face slot · any', "+10", "@Image1", true]);

  // the numbering: Wan — her extras ARE the first props (nothing new); Seedance — after the outfit
  check("EX2 the tokens: Wan — her extras the first props (@Image5–6 after the outfit), the hand-added after them, ≤ 6 together; Seedance — after the outfit (@Image 5–6), one fewer when a slot is empty", [
    SV.wanTokensOf({ body: true, expressions: true, outfit: true, background: false, props: 5, extras: 2 }),
    SV.slotTokensOf(SD, { body: true, expressions: true, outfit: true, extras: 2 }).extras, SV.slotTokensOf(SD, { body: false, expressions: true, outfit: false, extras: 1 }).extras,
    SV.slotTokensOf(WAN, { body: false, expressions: true, outfit: false, background: true, props: 1, extras: 1 }),
  ], [
    { face: "@Image1", body: "@Image2", expressions: "@Image3", outfit: "@Image4", background: null, props: ["@Image7", "@Image8", "@Image9", "@Image10"], extras: ["@Image5", "@Image6"] },
    ["@Image 5", "@Image 6"], ["@Image 3"],
    { face: "@Image1", body: null, expressions: "@Image2", outfit: null, background: "@Image3", props: ["@Image5"], extras: ["@Image4"] },
  ]);
  const wt = SV.videoTokenThumbsOf(WAN, { picks: slots as never, outfitUrl: null, background: null, props: [P(0)], herExtras: [TAT], c: ELENA_X as never, thumb: (u) => `t:${u}` });
  const st = SV.videoTokenThumbsOf(SD, { picks: slots as never, outfitUrl: null, background: null, props: [P(0)], herExtras: [TAT, FULL], c: ELENA_X as never, thumb: (u) => `t:${u}` });
  check("EX2 the chips: Wan @Image1 = her full sheet in the face slot, @Image3 = Extra · Tattoo (a prop to Wan), @Image4 = the hand-added prop; Seedance @Image 1…30 drawn (its cap — was 4), @Image 3 / 4 = her extras, the rest empty; the @ menu reads them", [
    wt["@Image1"].title, wt["@Image2"].title, wt["@Image3"], wt["@Image4"].title, Object.keys(st).filter((k) => /^@Image \d+$/.test(k)).length, st["@Image 3"].title, st["@Image 4"].title, st["@Image 5"].title, st["@Image 30"].title,
    SV.tokenMenuOf("wan", { clip: { thumb: null, title: "the clip" } }, wt).map((r) => `${r.token} ${r.words}`),
  ], [
    'her "Full sheet" in the face slot', "Expressions", { thumb: `t:${S3}/xt.png`, title: "Extra · Tattoo" }, "the cup 0", 30, "Extra · Tattoo", "Extra · Full sheet", "No picture in this slot", "No picture in this slot",
    ["@Video1 the clip", '@Image1 her "Full sheet" in the face slot', "@Image2 her expressions", "@Image3 extra · Tattoo", "@Image4 the cup 0"],
  ]);
  check("EX2 TOKEN_RE reads Seedance's @Image 1…30 (and Wan's @Image13…30 as tokens, drawn empty), never @Image 31", [...SV.segmentsOf("@Image 14 @Image 30 @Image 31 @Image13", null).filter((x) => x.kind === "tok").map((x) => x.text)], ["@Image 14", "@Image 30", "@Image13"]);

  // what Run / Prepare send: her extras by id on the character entry; Wan's props after them within 6
  const six = [0, 1, 2, 3, 4, 5].map(P);
  const wr = SV.runBodyOf({ model: WAN, clip: CLIP, characterId: ELENA, picks: slots as never, outfit: { mode: "own", id: null, url: null }, note: "", prompt: "P", settings: SV.DEFAULT_SETTINGS.wan, voice: null, props: six, background: null, herExtras: [TAT] }, RUN2).body.inputs;
  const sr = SV.runBodyOf({ model: SD, clip: CLIP, characterId: ELENA, picks: slots as never, outfit: { mode: "none", id: null, url: null }, note: "", prompt: "P", settings: SV.DEFAULT_SETTINGS.seedance, voice: null, props: six, background: null, herExtras: [TAT, FULL] }, RUN2).body.inputs;
  const wp = PV.prepareBodyOf(WAN, { clip: CLIP, characterId: ELENA, picks: slots as never, outfitId: null, props: six, herExtras: [TAT] });
  const sp = PV.prepareBodyOf(SD, { clip: CLIP, characterId: ELENA, picks: slots as never, outfitId: null, herExtras: [TAT, FULL] });
  check("EX2 Run: the character entry names the picture per slot (her full sheet's id as the face, Body null) and her extras by id (`extras`); Wan's props after them, ≤ 6 together (5 here); Seedance: her extras, no props; Prepare's `extra_assets` the same", [
    (wr.characters as unknown[])[0], (wr.props as unknown[]).length, (sr.characters as unknown[])[0], "props" in sr, [wp.extra_assets, wp.props?.length, wp.pictures], [sp.extra_assets, "props" in sp],
    Object.keys(wr).every((k) => WAN_DEF.inputs.some((i) => i.key === k)), Object.keys(sr).every((k) => SD_DEF.inputs.some((i) => i.key === k)),
  ], [
    { characterId: ELENA, outfitId: null, refAssets: { face: "xf", body: null, expressions: "e46" }, extras: ["xt"] }, 5,
    { characterId: ELENA, outfitId: null, refAssets: { face: "xf", body: null, expressions: "e46" }, extras: ["xt", "xf"] }, false,
    [["xt"], 5, { face: "xf", body: null, expressions: "e46" }], [["xt", "xf"], false], true, true,
  ]);
  check("EX2 Simple prompt never names her extras (they ride as props)", SV.simplePromptOf({ model: WAN, name: "Elena", picks: slots as never, outfit: false, background: false }), "Create me a video same as @Video1 but replace the character with the character Elena (@Image1, @Image2).");

  // the Extras row
  const xw = SV.videoExtrasOf(WAN, ELENA_X as never, [TAT], { picks: slots as never, outfit: false, background: false, props: 1 });
  const xwFull = SV.videoExtrasOf(WAN, ELENA_X as never, [TAT], { picks: slots as never, outfit: false, background: false, props: 5 });
  const xs = SV.videoExtrasOf(SD, ELENA_X as never, [TAT, FULL], { picks: slots as never, outfit: false, background: false, props: 6 });
  const BAD = { ...ELENA_X, assets: { ...ELENA_X.assets, extra: [extra("xb", "the @cup", 0)] } };
  check("EX2 the Extras row: her extras by label (A–Z), off by default, the one on with its @Image (Wan @Image3, before the prop); the count = hers + the props of 6 (Seedance: hers of 10); full → the words; a label Wan cannot read is flagged", [
    xw.toggles.map((t) => [t.label, t.on, t.tok, t.width]), xw.count, xw.room, xw.line, [xwFull.count, xwFull.room, xwFull.line], [xs.toggles.map((t) => `${t.label}:${t.tok}`), xs.count, xs.line],
    xw.toggles[2].title, xw.toggles[0].title, SV.videoExtrasOf(WAN, BAD as never, [], { picks: slots as never, outfit: false, background: false, props: 0 }).toggles.map((t) => [t.bad, t.title]),
    SV.videoExtrasOf(SD, BAD as never, [], { picks: slots as never, outfit: false, background: false, props: 0 }).toggles[0].bad, SV.videoExtrasOf(WAN, ELENA_C as never, [], { picks: slots as never, outfit: false, background: false, props: 0 }).none,
  ], [
    [["Full sheet", false, "", 84], ["Solo sheet", false, "", 84], ["Tattoo", true, "@Image3", 84]], "2 of 6", true, SV.STUDIO_COPY.extrasLine.wan,
    ["6 of 6", false, "6 in all, her extras and the props: leave one out to add another."], [["Full sheet:@Image 4", "Solo sheet:", "Tattoo:@Image 3"], "2 of 10", SV.STUDIO_COPY.extrasLine.seedance],
    "Tattoo · goes in as @Image3 · click to leave it out", "Full sheet · click to send it",
    [[true, "the @cup · Wan reads a label with no @ and on one line: rename it on her page."]], false, true,
  ]);
  const ten = Array.from({ length: 10 }, (_, i) => ({ assetId: `x${i}`, url: `u${i}`, label: `L${i}` }));
  const fullAsset = all.find((a) => a.id === "xf")!;
  check("EX2 toggling: on at the end, off out; Wan refuses a 7th with the props (5 props + 1 on), Seedance an 11th; a prop past 6 with her extras is refused too", [
    SV.toggledVideoExtras(WAN, [TAT], fullAsset as never, 1).map((x) => x.label), SV.toggledVideoExtras(WAN, [TAT], all.find((a) => a.id === "xt")! as never, 1), SV.toggledVideoExtras(WAN, [TAT], fullAsset as never, 5).length,
    SV.toggledVideoExtras(SD, ten, fullAsset as never, 0).length, SV.withProp([0, 1, 2, 3, 4].map(P), P(5), 1).length, SV.withProp([0, 1, 2, 3].map(P), P(5), 1).length,
  ], [["Tattoo", "Full sheet"], [], 1, 10, 5, 5]);

  // rendered: Wan — her full sheet in the Face slot, Body No picture, her Tattoo on, one prop
  state({ characters: undefined, picks: slots, herExtras: [TAT], props: [P(0)], prompt: "She wears @Image3 on her arm; @Image1 is her." }, { characters: [ELENA_X as never] });
  const wh = render("video ex2 wan");
  const sections = [...wh.matchAll(/data-section="(\w+)"/g)].map((m) => m[1]);
  // the editor fills its HTML on the client (promptHtml — the chips by token text the pane hands it)
  const chips = promptHtml("She wears @Image3 on her arm; @Image1 is her.", null, {}, SV.STUDIO_COPY.emptySlot, wt);
  // round 11 (SR2): Wan's pictures are ONE grid — the Extras row is gone (her extras are tiles). This draft is EX2's: her
  // Full sheet (an extra) in the Face slot. In the grid a picture's place follows its KIND, so it reads as an extra and no
  // face is ticked: the red line, and Prepare / Simple prompt / Run wait until a face is checked (BRIEF decision 5). The
  // extras in grid order (her page's: Tattoo, then Full sheet): e46 @Image1, Tattoo @Image2, Full sheet @Image3, the prop
  // @Image4 (Props 1 of 4: her two extras take two of the 6). The pure chips (videoTokenThumbsOf — Seedance's now) as before.
  // SR6 REPIN (BRIEF-SR6 "Her pictures"): a tile carries its aria-label before its title (the pattern allows it — was none)
  const tilesOn = [...wh.matchAll(/aria-checked="true" aria-label="[^"]*" title="[^"]*" class="hp-t on" data-her-pic="(\w+)" data-kind="\w+"><span class="pic">(?:(?!<\/button>)[\s\S])*?<span class="tok">(@Image\d+)<\/span>/g)].map((m) => `${m[1]}:${m[2]}`);
  check("EX2 rendered (Wan, round 11): no Extras row (the grid); the EX2 face-slot full sheet reads as an extra → no face ticked: the red line, Prepare / Simple / Run wait; the ticks in grid order with their tokens; Props 1 of 4 with the prop @Image4; the pure chips as before", [
    sections.slice(0, 6), tilesOn, /data-her-line="noface"/.test(wh) && text(wh).includes(SV.STUDIO_COPY.herNoFace),
    /aria-disabled="true"[^>]*data-prepare/.test(wh), /aria-disabled="true"[^>]*data-simple/.test(wh), /aria-disabled="true"[^>]*data-run/.test(wh),
    text(wh).includes("Props1 of 4"), [...wh.matchAll(/class="tg">(@Image\d)</g)].map((m) => m[1]),
    /data-tok="@Image3" title="Extra · Tattoo"><img src="[^"]*xt\.png/.test(chips), /data-tok="@Image1" title="her &quot;Full sheet&quot; in the face slot"/.test(chips),
  ], [["clip", "character", "outfit", "background", "props", "note"], ["e46:@Image1", "xt:@Image2", "xf:@Image3"], true, true, true, true, true, ["@Image4"], true, true]);
  state({ model: "seedance", picks: slots, herExtras: [TAT], prompt: "@Image 3 on her arm." }, { characters: [ELENA_X as never] });
  const sh = render("video ex2 seedance");
  check("EX2 rendered (Seedance): the Extras row (1 of 10), no Props; Tattoo on as @Image 3 (face, expressions, then her extras); its chip", [
    /data-section="extras"/.test(sh), /data-section="props"/.test(sh), text(sh).includes("Extras1 of 10"), /data-her-extra="xt" data-on="1">[\s\S]*?<span class="tg">@Image 3<\/span>/.test(sh),
    /data-tok="@Image 3" title="Extra · Tattoo"/.test(promptHtml("@Image 3 on her arm.", null, {}, SV.STUDIO_COPY.emptySlot, st)),
  ], [true, false, true, true, true]);
  // round 11: the Extras toggles are Seedance's now
  state({ model: "seedance", picks: slots, herExtras: [TAT] }, { characters: [ELENA_X as never] });
  const ph = render("video ex2 phone", true);
  state({ model: "seedance" }, { characters: [ELENA_C as never] });
  const none = render("video ex2 none");
  check("EX2 the phone (Seedance): the toggles at the phone's width (96); none of hers → the words and her page", [
    /data-her-extra="xt" data-on="1"><button type="button" aria-pressed="true" title="[^"]+" class="sv-th on" style="width:96px"/.test(ph),
    /data-extras-none="true">None of hers yet: a sheet, an angle, a tattoo — add them on her page\. <a class="sv-link inl" href="\/characters\/b990f6fe-fa50-4ce7-a401-861e0102e6e4">Her page<\/a>/.test(none),
  ], [true, true]);

  // OS1: a Wan row whose first props are her extras → toggled on; the rest stay props (so the numbering opens as it ran)
  const WW = JSON.parse(readFileSync("scripts/fixtures/studio/wan-workflow.row.json", "utf8"));
  const WV = JSON.parse(readFileSync("scripts/fixtures/studio/wan-workflow.view.json", "utf8"));
  const ANNA = "bb767d08-7ecf-48e6-995b-06ff2ac7f056";
  const AREF = `https://storage.realstagram.ai/characters/${U}/${ANNA}/refs`;
  const TAT_URL = `${AREF}/1792022227009-d60f1192.png`;
  const an = (id: string, role: string, file: string, label: string | null = null) => ({ id, character_id: ANNA, role, url: `${AREF}/${file}`, name: file, width: 1000, height: 1000, is_default: false, sort: 0, created_at: "2026-10-01T10:00:00Z", for_use: "any", label });
  const ANNA_X = {
    id: ANNA, user_id: U, name: "Anna Lush", gender: "woman", template_id: null, notes: "", extra: "", settings: {}, default_outfit_id: null, avatar_url: null, created_at: "2026-10-01T10:00:00Z", updated_at: "2026-10-25T10:00:00Z",
    assets: { face: [an("233a86bc-1839-4b94-9f48-32ed9e332e70", "face", "1792021822530-b63e2a08.png")], body: [an("0b199283-e165-4090-a787-60e9316e85fc", "body", "1792074553820-9fac7eb1.png")],
      expressions: [an("50d6823a-9134-4347-a85b-a890777e0792", "expressions", "1792074801382-c10972cb.png")], extra: [an("a7000000-0000-4000-8000-0000000000a7", "extra", "1792022227009-d60f1192.png", "Tattoo")] },
    default_outfit: null,
  };
  const asRan = FR.videoFromRow(WW, WV, ANNA_X as never) as Exclude<ReturnType<typeof FR.videoFromRow>, { error: string }>;
  // the same run had her tattoo FIRST (as the who step now puts her extras): swap the two props in the refers, the
  // references, the prompt step's uploads, and name it on the character entry
  const r2 = JSON.parse(JSON.stringify(WW));
  const v2 = JSON.parse(JSON.stringify(WV));
  const refers = r2.params.run.inputs.refers as { url: string }[];
  const iT = refers.findIndex((x) => x.url === TAT_URL);
  [refers[iT - 1], refers[iT]] = [refers[iT], refers[iT - 1]];
  r2.params.references.props.reverse();
  const ups = (v2.steps as { key: string; outputs: { uploads: { role: string; url: string }[] } }[]).find((s) => s.key === "prompt")!.outputs.uploads;
  const k = ups.findIndex((u) => u.url === TAT_URL);
  [ups[k - 1], ups[k]] = [ups[k], ups[k - 1]];
  v2.inputs.characters = [{ ...(v2.inputs.characters?.[0] ?? {}), extras: ["a7000000-0000-4000-8000-0000000000a7"] }];
  const opened = FR.videoFromRow(r2, v2, ANNA_X as never) as Exclude<ReturnType<typeof FR.videoFromRow>, { error: string }>;
  check("EX2 OS1: a Wan row whose FIRST prop is her extra → it opens toggled on (by the entry's id), the upload stays a prop after it; the real row (her tattoo second, after an upload) keeps both as props — the @ numbering opens exactly as it ran; the line `exactly as sent`, `edited since` once untoggled", [
    opened.herExtras.map((x) => [x.assetId, x.label]), opened.props.map((p) => p.url.split("/").pop()), asRan.herExtras.length, asRan.props.length,
    FR.openedLineOf(opened.opened, { prompt: opened.prompt, sig: FR.openedSigVideo({ ...opened, outfitUrl: opened.outfit.byHand?.url ?? null }) }).exact,
    FR.openedLineOf(opened.opened, { prompt: opened.prompt, sig: FR.openedSigVideo({ ...opened, outfitUrl: opened.outfit.byHand?.url ?? null, herExtras: [] }) }).exact,
    FR.openedSigVideo({ ...asRan, outfitUrl: asRan.outfit.byHand?.url ?? null }) === FR.openedSigVideo({ ...asRan, outfitUrl: asRan.outfit.byHand?.url ?? null, herExtras: undefined }),
  ], [[["a7000000-0000-4000-8000-0000000000a7", "Tattoo"]], ["1792326403822-26972370.jpg"], 0, 2, true, false, true]);
  state({});
}

// ── AR2 ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
// (AR2, 2026-10-24 — opus5-changes/2026-10-24-adam-review/BRIEFS.md "AR2"; Daniel: "we should have Nano Banana, we should
// have Grok image, we should have ChatGPT image. All of them should be available.") — the Image mode's model switch
section("AR2 the model switch (Qwen 2.1 · Nano Banana 2 · Grok Imagine Image 2.0 · GPT Image 2)");
{
  const IV = await import("@/components/studio/imageView");
  const FR = await import("@/components/studio/fromRow");
  const EM = await import("@/lib/imageEdit/models");
  const { normalizeSchema } = await import("@/lib/models/schema");
  const { getCatalogEntry } = await import("@/lib/models/catalog");
  const ImMod = await import("@/components/studio/useImage");
  const Im = ((ImMod as unknown as { default?: typeof ImMod }).default ?? ImMod) as typeof ImMod;
  const ImageMode = comp(await import("@/components/studio/ImageMode"));
  const PH = `https://storage.realstagram.ai/uploads/${U}/photos/car-selfie.jpg`;
  const PHOTO = { url: PH, source: "history" as const, id: "abc#1", title: "Elena/Valentine", runId: "3c900000-0000-4000-8000-000000000001", characterId: ELENA };
  const def = IV.imageDefaultPicks(ELENA_C as never);
  const NANO = EM.editModelOf("nano")!;
  const GROK = EM.editModelOf("grok")!;
  const GPT = EM.editModelOf("gpt")!;

  check("AR2 the four, in order: Qwen 2.1 (the worker, builtin:image, the default) · Nano Banana 2 · Grok Imagine Image 2.0 · GPT Image 2 (builtin:image-edit); their caps and namings; the favourites' ids", [
    IV.IMAGE_MODELS.map((m) => [m.key, m.label, m.workflow, m.max, m.naming, m.favId]), IV.imageModelOf("nope").key, IV.imageModelOf("xai/grok-imagine-image-2.0/edit").key,
  ], [[
    ["qwen", "Qwen 2.1", "builtin:image", 10, "qwen", "worker:qwen21-bfs"],
    ["nano", "Nano Banana 2", "builtin:image-edit", 14, "ordinal", "google/nano-banana-2/edit-developer"],
    ["grok", "Grok Imagine Image 2.0", "builtin:image-edit", 5, "grok", "xai/grok-imagine-image-2.0/edit"],
    ["gpt", "GPT Image 2", "builtin:image-edit", 10, "ordinal", "openai/gpt-image-2-developer/edit"],
  ], "qwen", "grok"]);
  // the table = the schemas (scripts/fixtures/models/schemas — the catalog's own) and the price list
  const facts = EM.EDIT_MODELS.map((m) => {
    const raw = JSON.parse(readFileSync(`scripts/fixtures/models/schemas/${m.id.replaceAll("/", "-")}.json`, "utf8"));
    const n = normalizeSchema({ id: m.id, kind: "image" } as never, raw);
    const field = (k: string) => n.fields.find((f) => f.name === k);
    const list = field(m.list);
    const settingsOk = m.settings.every((sp) => {
      const f = field(sp.key);
      const vals = (f?.options ?? []).map((o) => String(typeof o === "object" ? (o as { value: unknown }).value : o));
      return !!f && JSON.stringify(vals) === JSON.stringify(sp.options.map((o) => o.value)) && (f.default === undefined ? sp.default === null : String(f.default) === sp.default);
    });
    const promptDoc = String(raw.components.schemas.Input.properties.prompt?.description ?? "");
    const entry = getCatalogEntry(m.id);
    return [m.key, list?.kind, list?.accept, list?.maxItems === m.max, settingsOk, /<IMAGE_0>/.test(promptDoc) === (m.naming === "grok"), entry?.kind, !!entry && entry.price.rows.some((r) => r.usd === m.listUsd && r.estimated === m.listEstimated)];
  });
  check("AR2 the table = the catalog's schemas: the picture list field (uploads of images, its maxItems = the cap), every setting's options and default (none → Auto), the prompt's citations (only Grok's schema documents <IMAGE_0>), the default tier's list price", facts, [
    ["nano", "uploads", "image", true, true, true, "image", true], ["grok", "uploads", "image", true, true, true, "image", true], ["gpt", "uploads", "image", true, true, true, "image", true],
  ]);
  const grokRaw = JSON.parse(readFileSync("scripts/fixtures/models/schemas/xai-grok-imagine-image-2.0-edit.json", "utf8"));
  check("AR2 Grok: the non-developer variant (5 pictures; its developer twin takes 3) and its per-picture charge as the schema states it", [
    grokRaw.components.schemas.Input.properties.image_urls.maxItems, JSON.parse(readFileSync("scripts/fixtures/models/schemas/xai-grok-imagine-image-2.0-developer-edit.json", "utf8")).components.schemas.Input.properties.image_urls.maxItems,
    /billed at \$0\.01/.test(grokRaw.components.schemas.Input.properties.image_urls.description), GROK.perPictureUsd,
  ], [5, 3, true, 0.01]);

  // the slots per model
  const slots = (naming: "qwen" | "ordinal" | "grok", max: number, p: Record<string, unknown> = def, clothing = false, extras = 0) => IV.imageSlotsOf({ picks: p as never, clothing, extras, naming, max });
  check("AR2 the tags follow the model's naming: Qwen <image2>; a plain list \"2nd\" (the placeholder in words); Grok <IMAGE_1> (0-based); the room is the model's cap", [
    slots("ordinal", 14, def, true, 2).tags, slots("ordinal", 14, def, false, 2).said, slots("grok", 5, def, true, 2), slots("qwen", 10).tags.body,
  ], [
    { photo: "1st", face: "2nd", body: "3rd", expressions: "4th", clothing: "5th" },
    "the first picture is the photo, the second her face, the third her body, the fourth her expressions, the fifth–sixth the extras",
    { tags: { photo: "<IMAGE_0>", face: "<IMAGE_1>", body: "<IMAGE_2>", expressions: "<IMAGE_3>", clothing: "<IMAGE_4>" }, extras: [], count: 5, room: 0, said: "<IMAGE_0> is the photo, <IMAGE_1> her face, <IMAGE_2> her body, <IMAGE_3> her expressions, <IMAGE_4> the clothing" },
    "<image3>",
  ]);
  check("AR2 every role a choice on an edit model: the face left out goes as null (Qwen's never); over the cap → the words", [
    IV.refAssetsOf({ face: null, body: def.body } as never, { faceFree: true }), IV.refAssetsOf({ face: null } as never), IV.picturesCountOf({ picks: def as never, clothing: true, extras: 2 }),
    IV.overMaxOf(IV.imageModelOf("grok"), 7), IV.overMaxOf(IV.imageModelOf("nano"), 7),
  ], [
    { face: null, body: "b45", expressions: null }, { body: null, expressions: null }, 7, // EX1: the three slots (AR1's solo / full keys gone)
    "Grok Imagine Image 2.0 takes 5 pictures in all, the photo included: leave 2 out.", null,
  ]);

  // the settings and the price (QP1's words)
  check("AR2 the settings rows = the schema's: Nano Ratio (Auto first — no default) · Resolution 1K; Grok Ratio Auto · Resolution · Quality Medium; GPT Size 1024 × 1024 · Quality Medium; a change is marked", [
    IV.editSettingRows(NANO, {}).map((r) => [r.label, r.value, r.current, r.options.length, r.edited]), IV.editSettingRows(GROK, { quality: "low" }).map((r) => [r.label, r.value, r.edited]),
    IV.editSettingRows(GPT, { size: "1024x1536" }).map((r) => [r.label, r.value, r.edited]), IV.editChoiceOf(""), EM.editSettingsBody(NANO, { aspect_ratio: null, resolution: "2k" }),
  ], [
    [["Ratio", "Auto", "", 11, false], ["Resolution", "1K", "1k", 3, false]], [["Ratio", "Auto", false], ["Resolution", "1K", false], ["Quality", "Low", true]],
    [["Size", "1024 × 1536", true], ["Quality", "Medium", false]], null, { resolution: "2k" },
  ]);
  const price = (m: typeof NANO, quote: { usd: number; quoted: boolean; estimated: boolean } | null, o: Record<string, unknown> = {}) =>
    IV.editPriceOf({ m, chosen: {}, hasPhoto: true, hasPrompt: true, pictures: 4, quote, ...o } as never);
  const pq = price(NANO, { usd: 0.028, quoted: true, estimated: false });
  const pl = price(NANO, null);
  const pg = price(GPT, { usd: 0.02884, quoted: true, estimated: true });
  const pk = price(GROK, { usd: 0.07, quoted: true, estimated: false });
  check("AR2 the price: quoted on the key (exact → \"$0.03\" on Run; token-billed GPT → ≈); before the quote the list's tier, \"estimated\"; Grok's per-picture charge in words; no photo / no prompt words", [
    [pq.breakdown, pq.runPrice, pq.quoted], [pl.breakdown, pl.runPrice, pl.quoted], [pg.breakdown, pg.runPrice], [pk.breakdown, pk.runPrice, pk.usd],
    price(NANO, null, { hasPhoto: false }).breakdown, price(NANO, { usd: 0.028, quoted: true, estimated: false }, { hasPrompt: false }).breakdown,
  ], [
    ["1K · Nano Banana 2 · quoted on your key $0.028", "$0.03", true], ["1K · Nano Banana 2 · $0.028 · estimated", "≈ $0.03", false],
    ["1024 × 1024 · Medium · GPT Image 2 · quoted on your key ≈ $0.0288", "≈ $0.03"],
    ["1K · Medium · Grok Imagine Image 2.0 · quoted on your key $0.07 + 4 pictures × $0.01", "$0.11", 0.11],
    "Pick a photo to see the price.", "1K · Nano Banana 2 · quoted on your key $0.028 · Run needs a prompt",
  ]);
  check("AR2 the dry run's model step → the quote (quoted / estimated); the refusal on the key (Video's words)", [
    IV.editQuoteFromEstimate({ steps: [{ key: "write", kind: "llm", usd: 0.004 }, { key: "edit", kind: "model", usd: 0.028, text: "1K · $0.028 /pic · quoted on your key $0.028", quoted: true }] }),
    IV.editQuoteFromEstimate({ steps: [{ key: "edit", kind: "model", usd: 0.02884, text: "… · quoted on your key ≈ $0.0288", quoted: true }] }),
    IV.editQuoteFromEstimate({ steps: [{ key: "edit", kind: "model", usd: 0.028, text: "1K + Web Search disabled · $0.028 /pic" }] }),
    IV.editRefusalOf("Nano Banana 2", { hasKey: false, balance: null, usd: 0.03 })?.text, IV.editRefusalOf("Nano Banana 2", { hasKey: true, balance: { usd: 0.01, text: "$0.01" }, usd: 0.03 })?.kind,
  ], [
    { usd: 0.028, quoted: true, estimated: false }, { usd: 0.02884, quoted: true, estimated: true }, { usd: 0.028, quoted: false, estimated: true },
    "No key for Nano Banana 2 yet. Runs are paid on your own key.", "balance",
  ]);

  // what Prepare and Run send
  const picksNoFace = { ...def, face: null };
  const prep = IV.imagePrepareBodyOf({ photo: PH, characterId: ELENA, picks: picksNoFace as never, outfitId: null, extras: [], task: " keep it ", id: RUN, model: "grok", edit: { grok: { quality: "low", aspect_ratio: "9:16" } } });
  const runB = IV.imageRunBodyOf({ photo: PH, characterId: ELENA, picks: picksNoFace as never, outfitId: null, extras: [{ url: `${PH}.x.png`, name: "x" }], task: "", prompt: "P", settings: IV.DEFAULT_IMAGE_SETTINGS, model: "gpt", edit: {} }, RUN);
  const runQ = IV.imageRunBodyOf({ photo: PH, characterId: ELENA, picks: def as never, outfitId: null, extras: [], task: "", prompt: "P", settings: IV.DEFAULT_IMAGE_SETTINGS }, RUN);
  check("AR2 Prepare's body on an edit model: builtin:image-edit, the model's id and its settings (the defaults filled, Auto left out), the face null — its inputs carry model + settings", [
    prep.workflow, prep.model, prep.settings, prep.pictures.face, IV.imageWorkflowInputsOf(prep).model, IV.imageWorkflowInputsOf(prep).settings,
  ], ["builtin:image-edit", "xai/grok-imagine-image-2.0/edit", { aspect_ratio: "9:16", resolution: "1k", quality: "low" }, null, "xai/grok-imagine-image-2.0/edit", { aspect_ratio: "9:16", resolution: "1k", quality: "low" }]);
  check("AR2 Run on an edit model: ONE run of builtin:image-edit — the same pictures and words, the prompt as it reads, the model + its settings; no steps / batch / seed. Qwen 2.1 as before", [
    runB.ref, Object.keys(runB.body.inputs), runB.body.inputs.model, runB.body.inputs.settings, (runB.body.inputs.refAssets as Record<string, unknown>).face, runQ.ref, "steps" in runQ.body.inputs,
  ], ["builtin:image-edit", ["photo", "characterId", "refAssets", "outfitId", "extras", "prompt", "model", "settings"], "openai/gpt-image-2-developer/edit", { size: "1024x1024", quality: "medium" }, null, "builtin:image", true]);

  // the store: the switch, the face, the room
  T.set((x) => ({ ...x, characters: [ELENA_C as never], charError: null }));
  const IT = Im.imageTestHooks;
  const base = (d: Record<string, unknown> = {}) => IT.set((x) => ({ ...x, user: null, photoBusy: false, photoError: null, askCharacter: false, session: [], rates: {}, quotes: {}, opening: null, openError: null, now: t0, draft: { ...IT.empty(), photo: PHOTO, characterId: ELENA, picks: def, ...d } as never }));
  base();
  Im.setModel("nano");
  Im.leaveOut("face");
  const outOnNano = IT.get().draft.picks.face;
  Im.setModel("qwen");
  const backOnQwen = IT.get().draft.picks.face?.assetId;
  Im.setModel("grok");
  Im.setEditSetting("grok", "quality", "low");
  check("AR2 the store: on Nano Banana 2 the face can be left out; back on Qwen 2.1 her ★ face returns (locked); a setting kept per model; a fresh draft keeps the model", [
    outOnNano, backOnQwen, IT.get().draft.model, IT.get().draft.edit, IT.empty().model,
  ], [null, "f23", "grok", { grok: { quality: "low" } }, "qwen"]);

  // the status words name the model
  const st = (o: Record<string, unknown>) => IV.imageStatusOf({ hasPhoto: true, prep: { state: "idle" }, prepared: null, edited: false, sig: "s", running: null, runFailed: null, ...o } as never);
  check("AR2 the status names the model: preparing / prepared (\"Prepared with Nano Banana 2 · run 5e35 · $0.0041 · \") / running on the key; a prompt prepared for another model says so", [
    (st({ prep: { state: "preparing", runId: RUN, steps: [] }, model: "nano" }) as { text: string }).text, (st({ prepared: { runId: RUN, text: "x", cost: 0.0041, notes: [], sig: "s", model: "nano" }, model: "nano" }) as { text: string }).text,
    (st({ running: { runId: RUN, cancelledPrepared: false }, model: "gpt" }) as { text: string }).text,
    (st({ prepared: { runId: RUN, text: "x", cost: 0.0041, notes: [], sig: "s", model: "nano" }, model: "gpt" }) as { notes: { text: string }[] }).notes.map((n) => n.text),
  ], [
    "Preparing with Nano Banana 2…", "Prepared with Nano Banana 2 · run 5e35 · $0.0041 · ", "Sent as it reads · run 5e35 · only GPT Image 2 is paid, on your key",
    ["Prepared for Nano Banana 2: prepare again for GPT Image 2, or run it as it reads."],
  ]);
  const stage = IV.imageStageOf({ hasPhoto: true, batch: 1, now: t0 + 12_000, edit: true, run: { runId: RUN, status: "running", startedAt: t0, images: [], error: null, characterName: "Elena", steps: 0, batch: 1, usd: 0.03, photo: PH, model: "nano" } });
  const done = IV.imageStageOf({ hasPhoto: true, batch: 1, now: t0, edit: true, run: { runId: RUN, status: "done", startedAt: t0, images: ["https://storage.realstagram.ai/o.png"], error: null, characterName: "Elena", steps: 0, batch: 1, usd: 0.028, photo: PH, model: "nano" } });
  check("AR2 the stage on an edit model: \"Nano Banana 2 · running\" + the clock (no progress, no \"usually\"); done: the model in the line; the outputs' `images` read", [
    stage.kind === "running" ? [stage.card, stage.time, stage.sub] : stage.kind, done.kind === "done" ? done.sub : done.kind,
    IV.imageRunFromView({ status: "done", outputs: { image: "https://storage.realstagram.ai/o.png", images: ["https://storage.realstagram.ai/o.png"] }, cost: { paidUsd: 0.028 } }).images,
  ], [["Nano Banana 2 · running", "0:12", "run 5e35 · Nano Banana 2"], "Elena · run 5e35 · 1 image · Nano Banana 2 · $0.028", ["https://storage.realstagram.ai/o.png"]]);
  check("AR2 Reuse of an edit run: its model, its settings, a face it left out stays out", (() => {
    const r = IV.imageReuseOf({ inputs: { photo: PH, characterId: ELENA, model: "openai/gpt-image-2-developer/edit", settings: { size: "1024x1536", quality: "high" }, refAssets: { face: null, body: "b45" }, prompt: "P" }, steps: [] });
    return [r.model, r.edit, r.refs.face];
  })(), ["gpt", { size: "1024x1536", quality: "high" }, null]);

  // rendered: Nano Banana 2 on the switch
  base({ model: "nano", picks: { ...def, face: null }, prompt: "" });
  const html = renderToStaticMarkup(h(ImageMode as never, { phone: false } as never));
  RENDERS.push({ name: "image ar2 nano", html });
  check("AR2 rendered on Nano Banana 2: the switch's four in order, Nano on; the line; no \"needed by Qwen 2.1\" chip; the face out (no tag); the tags 1st…; its settings (Ratio · Resolution) and no Steps / Batch / Seed; the price line; Prepare's tip names it", [
    [...html.matchAll(/data-model="(\w+)">([^<]+)</g)].map((m) => `${m[1]}:${m[2]}`), /aria-checked="true" class="on" data-model="nano"/.test(html),
    /data-model-line="true">Nano Banana 2 edits the photo with the pictures you pick · on your key</.test(html), /data-face-needed/.test(html),
    [...html.matchAll(/data-slot="(\w+)" data-on="(\d)"><span class="lab">(\w+)(?:<span class="tok">([^<]+)<\/span>)?/g)].map((m) => `${m[1]}:${m[2]}:${m[4] ?? ""}`),
    [...html.matchAll(/data-setting="(\w+)"/g)].map((m) => m[1]), /data-steps/.test(html),
    /data-price="true"[^>]*>1K · Nano Banana 2 · \$0\.028 · estimated · Run needs a prompt</.test(html), /title="Gemini 3\.8 Flash looks at the photo and her pictures and writes the prompt for Nano Banana 2/.test(html),
  ], [
    ["qwen:Qwen 2.1", "nano:Nano Banana 2", "grok:Grok Imagine Image 2.0", "gpt:GPT Image 2"], true, true, false,
    ["face:0:", "body:1:2nd", "expressions:1:3rd"], ["aspect_ratio", "resolution"], false, true, true, // EX1: the three slots
  ]);
  base({ model: "qwen" });
  const qhtml = renderToStaticMarkup(h(ImageMode as never, { phone: false } as never));
  check("AR2 rendered back on Qwen 2.1: the face chip, the <imageN> tags, Steps / Batch / Seed, on your key (PK1)", [
    /data-face-needed/.test(qhtml), /data-slot="face" data-on="1"><span class="lab">Face<span class="tok">&lt;image2&gt;/.test(qhtml), /data-steps/.test(qhtml), /· your key/.test(qhtml), /data-edit-settings/.test(qhtml),
  ], [true, true, true, true, false]);
  base({ model: "grok", extras: [{ url: `${PH}.x1.png`, name: "x1" }, { url: `${PH}.x2.png`, name: "x2" }] });
  const ghtml = renderToStaticMarkup(h(ImageMode as never, { phone: true, pane0: "inputs" } as never));
  RENDERS.push({ name: "image ar2 grok phone", html: ghtml });
  check("AR2 the phone on Grok: over its 5 pictures → the words in the inputs (Prepare and Run wait); the switch's phone line", [
    /data-over-max="true">Grok Imagine Image 2\.0 takes 5 pictures in all, the photo included: leave 1 out\.</.test(ghtml), /data-model-line="true">An edit, 5 pictures at most · on your key</.test(ghtml),
    /aria-disabled="true"[^>]*data-prepare/.test(ghtml),
  ], [true, true, true]);

  // OS1: an edit model's row → Image on that model
  const RID = "9e1d0000-0000-4000-8000-000000000003";
  const WRUN = "4b6e0000-0000-4000-8000-000000000004";
  const face = `${S3}/f23.png`;
  const list = [PH, face, `${S3}/b45.png`, `${PH}.x1.png`];
  const editRow = {
    id: RID, status: "completed", mode: "model", model: "openai/gpt-image-2-developer/edit", prompt: null, character_id: ELENA,
    params: {
      workflow: { runId: WRUN, slug: "builtin:image-edit" },
      references: { face: { assetId: "f23", url: face }, body: { assetId: "b45", url: `${S3}/b45.png` } },
      run: { model: "openai/gpt-image-2-developer/edit", name: "GPT Image 2 Developer Edit", kind: "image", task: "image-to-image", endpoint: "generateImage", resultPath: "result",
        inputs: { prompt: "Replace the person in the first picture…", images: list, size: "1024x1536", quality: "high" }, sent: { prompt: "Replace the person in the first picture…" },
        estimate: { usd: 0.03 }, note: null, characterId: ELENA, characterName: "Elena/Valentine", vertical: [] },
    },
  };
  const view = { id: WRUN, workflow: { slug: "builtin:image-edit" }, inputs: { photo: PH, characterId: ELENA, task: "keep the car", model: "openai/gpt-image-2-developer/edit" },
    steps: [{ key: "message", kind: "script", status: "done", outputs: { roles: ["photo", "face", "body", "extra"], images: list, image_urls: null } }] };
  const ed = FR.editFromRow(editRow as never, view as never, ELENA_C as never) as Exclude<ReturnType<typeof FR.editFromRow>, { error: string }>;
  check("AR2 OS1: an edit model's row (a builtin:image-edit run) → Image on GPT Image 2: the pictures by the run's roles (the photo, her face and body by her ids, the extra), the prompt exactly as sent, its settings, the notes from the run; the address and its hint", [
    FR.rowKindOf(editRow as never), ed.model, ed.photo.url, (["face", "body", "expressions"] as const).map((r) => ed.picks[r]?.assetId ?? (ed.picks[r] === null ? "out" : "?")),
    ed.extras.map((x) => x.url), ed.clothing.mode, ed.prompt, ed.edit, ed.task, ed.opened.kind, FR.openedLineOf(ed.opened, { prompt: ed.prompt, sig: FR.openedSigImage({ ...ed, edit: { gpt: ed.edit } }) }).exact,
    FR.studioTargetOf(editRow as never)?.href, FR.studioTargetOf(editRow as never)?.hint, FR.studioTargetOfRun({ id: WRUN, slug: "builtin:image-edit", batch: false })?.href,
  ], [
    "edit", "gpt", PH, ["f23", "b45", "out"], [`${PH}.x1.png`], "none", "Replace the person in the first picture…", { size: "1024x1536", quality: "high" }, "keep the car", "edit", true,
    `/studio/image?from=${RID}`, "Opens Image on GPT Image 2 with the photo, her pictures, the clothing, the extras, the settings and the prompt exactly as GPT Image 2 got them. Nothing is spent until you press Run.",
    `/studio/image?from=${WRUN}`,
  ]);
  const noView = FR.editFromRow(editRow as never, null, ELENA_C as never) as Exclude<ReturnType<typeof FR.editFromRow>, { error: string }>;
  check("AR2 OS1 without its run view: the roles from the row's references (face, body), the first picture the photo, the rest extras; the note that the row holds no notes", [
    (["face", "body"] as const).map((r) => noView.picks[r]?.assetId), noView.extras.length, noView.opened.notes,
  ], [["f23", "b45"], 1, ["The row does not record its note."]]);
  IT.set((x) => ({ ...x, draft: IT.empty() as never }));
}

// ── SR2 (round 11, 2026-10-31): Wan 3.0's inputs — her pictures as ONE grid of ticks, the numbering and the payload,
// the one-row outfit, Background and Props as rows, the status block's variants, the rule (opus5-changes/2026-10-31-studio-
// round-11/BRIEF.md "SR2"; handoff studio-round-11 CHANGES §3, §8) ─────────────────────────────────────────────────────
section("SR2 Wan 3.0's inputs: her pictures open, the numbering, the payload, the one-row outfit, the rule");
{
  const extra = (id: string, label: string, sort: number) => ({ ...asset(id, "face", `${id}.png`, false), role: "extra" as const, label, sort, width: 2000, height: 1000 });
  const HER = { ...ELENA_C, assets: { ...ELENA_C.assets, extra: [extra("xs", "Selfie", 0), extra("xt", "Tattoo", 1), extra("xb", "the @cup", 2)] } };
  const C = HER as never;
  const grid = SV.herGridOf(C);
  check("SR2 the grid: her page's order — faces (★ first), body (★ first), expressions (★ first, then her order), extras (her order); the labels (\"Face ★\", \"Selfie · extra\"); the tooltip = file · label · ★ her default", [
    grid.map((t) => t.key), grid.map((t) => t.label).slice(0, 5), grid.find((t) => t.key === "xs")!.label, grid[0].title, grid[1].title, grid.find((t) => t.key === "xs")!.title,
  ], [
    ["f23", "f44", "b45", "b5f", "e46", "e2", "ecp", "e28", "eim", "evi", "xs", "xt", "xb"], ["Face ★", "Face", "Body ★", "Body", "Expressions ★"], "Selfie · extra",
    "ChatGPT Image 23. sep. 2026, 17_58_31 1-Photoroom 1.png · Face · ★ her default", "Frame 44.png · Face", "xs.png · Selfie · extra",
  ]);
  const def = SV.defaultTicksOf(C, WAN.model);
  const N = (ticked: string[], o: Partial<{ outfit: boolean; background: boolean; props: number }> = {}, added: never[] = []) => SV.herNumberingOf(C, { ticked, added }, { outfit: true, background: false, props: 0, ...o });
  const n0 = N(def);
  check("SR2 her ★ defaults start ticked (the slots' rule: tagged for Wan → for videos → ★); the numbering: face @Image1, body @Image2, expressions @Image3, the outfit @Image4; today's payload; \"3 of 13 in\"", [
    def, n0.tokens, n0.outfit, n0.refAssets, n0.extraIds, n0.extraProps, n0.noFace, n0.count,
  ], [["f23", "b45", "e46"], { f23: "@Image1", b45: "@Image2", e46: "@Image3" }, "@Image4", { face: "f23", body: "b45", expressions: "e46" }, [], [], false, "Her pictures · 3 of 13 in"]);
  const n1 = N([...def, "xt"], { background: true, props: 1 });
  check("SR2 her extra ticked: after the outfit and the background, before the props (compose's order); sent by id in `extras` (today's payload — EX2's extrasAsProps)", [
    n1.tokens.xt, n1.background, n1.props, n1.extraIds, n1.extraProps,
  ], ["@Image6", "@Image5", ["@Image7"], ["xt"], []]);
  const n2 = N([...def, "f44", "xt"]);
  check("SR2 a second face ticked: an extra in grid order (before her extras); then every extra rides as a labelled prop by URL — the engine takes only her Extras pictures in `extras` (character.ts) — the numbers the same", [
    n2.tokens, n2.extras.map((t) => t.key), n2.extraIds, n2.extraProps.map((p) => [p.url.split("/").pop(), p.label]), n2.refAssets,
  ], [{ f23: "@Image1", b45: "@Image2", e46: "@Image3", f44: "@Image5", xt: "@Image6" }, ["f44", "xt"], [], [["f44.png", "Face"], ["xt.png", "Tattoo"]], { face: "f23", body: "b45", expressions: "e46" }]);
  check("SR2 the first ticked face wins (grid order), whichever was ticked first; a label Wan cannot read sends her extras as props (the label made readable) — no refusal", [
    N(["f44", "f23"]).face?.key, N(["f44", "f23"]).tokens, N([...def, "xb"]).extraIds, N([...def, "xb"]).extraProps.map((p) => p.label),
  ], ["f23", { f23: "@Image1", f44: "@Image3" }, [], ["the cup"]]);
  const n3 = N(["f23", "e46", "f44", "xt"]);
  check("SR2 taking one out renumbers at once (no body: the expressions @Image2, the outfit @Image3, the extras after); body null in refAssets (the role left out)", [n3.tokens, n3.outfit, n3.refAssets], [
    { f23: "@Image1", e46: "@Image2", f44: "@Image4", xt: "@Image5" }, "@Image3", { face: "f23", body: null, expressions: "e46" },
  ]);
  const n4 = N(["b45", "e46"], { outfit: false });
  check("SR2 no face ticked → noFace (Prepare, Simple prompt and Run wait); no face in refAssets; the tiles still numbered in the drawing's order", [n4.noFace, n4.refAssets, n4.tokens], [true, { body: "b45", expressions: "e46" }, { b45: "@Image1", e46: "@Image2" }]);
  const pk = { ticked: [...def], added: [] };
  check("SR2 toggling: in (kept in grid order) / out; a 7th with the props refused (5 props + 1 extra, + 1 more); out always allowed; an unknown key ignored", [
    SV.toggledHerPicks(C, pk, "xs", 0).pics.ticked, SV.toggledHerPicks(C, pk, "b45", 0).pics.ticked, SV.toggledHerPicks(C, { ticked: [...def, "xs"], added: [] }, "xt", 5).refused,
    SV.toggledHerPicks(C, { ticked: [...def, "xs"], added: [] }, "xs", 6).refused, SV.toggledHerPicks(C, pk, "nope", 0).pics === pk,
  ], [["f23", "b45", "e46", "xs"], ["f23", "e46"], true, false, true]);
  const LIB = { url: "https://storage.realstagram.ai/wardrobe/u/misc/sheet.png", name: "sheet", kind: "extra" as const };
  const wa = SV.withAddedPic(C, pk, LIB, 0);
  const ga = SV.herGridOf(C, wa.pics.added);
  const na = SV.herNumberingOf(C, wa.pics, { outfit: false, background: false, props: 0 });
  check("SR2 a picture from the Library / an upload: a tile after hers, ticked, labelled \"sheet · extra\", an extra (by URL, as a prop); one of hers by URL is her own tile", [
    wa.pics.ticked, ga[ga.length - 1].label, ga[ga.length - 1].title, na.tokens[LIB.url], na.extraProps, SV.withAddedPic(C, pk, { url: grid[1].url, name: "x", kind: "extra" }, 0).pics,
  ], [["f23", "b45", "e46", LIB.url], "sheet · extra", "sheet · added for this run", "@Image4", [{ url: LIB.url, label: "sheet" }], { ticked: ["f23", "f44", "b45", "e46"], added: [] }]);
  // the slots of a draft from before round 11 / Reuse / Open in the Studio → the grid
  const RUNPIC = "https://storage.realstagram.ai/uploads/u/old-face.png";
  const fromSlots = SV.herPicksFromSlots(C, { face: { url: RUNPIC, assetId: null, name: "old-face.png", forUse: "any", star: false, rule: "picked", fromRun: true }, body: null, expressions: PV.pickOfAsset(ELENA_C.assets.expressions[2] as never, "picked") }, [{ assetId: "xt", url: "", label: "Tattoo" }]);
  const nf = SV.herNumberingOf(C, fromSlots, { outfit: false, background: false, props: 0 });
  check("SR2 from slots: her pictures ticked by id; a picture the run sent that is no longer hers joins in its place (\"Face · from the run\") and keeps it (@Image1); a slot left empty ticks nothing; her extras ticked", [
    fromSlots, SV.herGridOf(C, fromSlots.added).slice(-1)[0].label, nf.tokens, nf.refAssets,
  ], [{ ticked: ["e46", "xt", RUNPIC], added: [{ url: RUNPIC, name: "old-face.png", kind: "face", fromRun: true }] }, "Face · from the run", { [RUNPIC]: "@Image1", e46: "@Image2", xt: "@Image3" }, { face: RUNPIC, body: null, expressions: "e46" }]);
  // what Run / Prepare send (the grid's places through today's slots)
  const run2 = SV.runBodyOf({ model: WAN, clip: CLIP, characterId: ELENA, picks: SV.picksOfNumbering(n2), outfit: { mode: "none", id: null, url: null }, note: "", prompt: "P", settings: SV.DEFAULT_SETTINGS.wan, voice: null, props: [{ url: "https://storage.realstagram.ai/wardrobe/u/props/cup.png", label: "the cup", name: "cup.png" }], background: null, herExtras: SV.herExtrasOfNumbering(n2), extraProps: n2.extraProps }, RUN2);
  const run1 = SV.runBodyOf({ model: WAN, clip: CLIP, characterId: ELENA, picks: SV.picksOfNumbering(n1), outfit: { mode: "none", id: null, url: null }, note: "", prompt: "P", settings: SV.DEFAULT_SETTINGS.wan, voice: null, props: [], background: null, herExtras: SV.herExtrasOfNumbering(n1), extraProps: n1.extraProps }, RUN2);
  const prep2 = PV.prepareBodyOf(WAN, { clip: CLIP, characterId: ELENA, picks: SV.picksOfNumbering(n2), outfitId: null, herExtras: SV.herExtrasOfNumbering(n2), extraProps: n2.extraProps });
  const prep1 = PV.prepareBodyOf(WAN, { clip: CLIP, characterId: ELENA, picks: SV.picksOfNumbering(n3), outfitId: null, herExtras: SV.herExtrasOfNumbering(N(["f23", "e46", "xt"])), extraProps: [] });
  check("SR2 Run's character entry and props: her extras by id (today's payload) — or every extra as the first props, by URL with its label, then the hand-added prop; Prepare sends the same pictures (pictures, extra_assets / props); a body left out = null", [
    (run1.body.inputs.characters as Record<string, unknown>[])[0], run1.body.inputs.props, (run2.body.inputs.characters as Record<string, unknown>[])[0], (run2.body.inputs.props as { label: string }[]).map((p) => p.label),
    [prep2.pictures, prep2.extra_assets, prep2.props?.map((p) => p.label)], [prep1.pictures, prep1.extra_assets, prep1.props],
  ], [
    { characterId: ELENA, outfitId: null, refAssets: { face: "f23", body: "b45", expressions: "e46" }, extras: ["xt"] }, undefined,
    { characterId: ELENA, outfitId: null, refAssets: { face: "f23", body: "b45", expressions: "e46" } }, ["Face", "Tattoo", "the cup"],
    [{ face: "f23", body: "b45", expressions: "e46" }, undefined, ["Face", "Tattoo"]], [{ face: "f23", body: null, expressions: "e46" }, ["xt"], undefined],
  ]);
  check("SR2 Simple prompt reads the grid's places (no body → two pictures; the outfit takes the next number)", SV.simplePromptOf({ model: WAN, name: "Elena", picks: SV.picksOfNumbering(n3), outfit: true, background: false }), "Create me a video same as @Video1 but replace the character with the character Elena (@Image1, @Image2) and make her wear the outfit of @Image3.");
  // the chips: the picture NOW behind each token; a token with none is red ("No picture in this place now")
  const chips2 = SV.wanGridTokenThumbsOf(n3, { outfitUrl: "https://storage.realstagram.ai/wardrobe/u/outfit/gym.jpeg", background: null, props: [], thumb: (u) => `t:${u}` });
  const html2 = promptHtml("@Image1 wears @Image3; @Image4 and @Image5; @Image6 is gone.", null, {}, SV.STUDIO_COPY.emptyPlace, chips2);
  check("SR2 the chips follow the numbering (the face, the expression sheet, the outfit, the extras by label); @Image6 (nothing there now) is red: --m-red on 14 %, no thumb, title \"No picture in this place now\"", [
    chips2["@Image1"], chips2["@Image3"].title, chips2["@Image4"].title, chips2["@Image5"].title, chips2["@Image6"],
    /<span class="tk empty" contenteditable="false" data-tok="@Image6" title="No picture in this place now">@Image6<\/span>/.test(html2),
    /\.sv-prompt \.tk\.empty\{color:var\(--m-red\);background:color-mix\(in srgb,var\(--m-red\) 14%,transparent\)/.test(readFileSync("src/components/studio/studio.css", "utf8")),
  ], [{ thumb: `t:${ELENA_C.assets.face[1].url}`, title: "Face" }, "Outfit", "Extra · Face", "Extra · Tattoo", { thumb: null, title: "No picture in this place now" }, true, true]);
  // the status block: her pictures changed since Prepare (in place of the outfit's note), the typed line, the doors
  const stw = (o: Partial<Parameters<typeof SV.statusOf>[0]>) => SV.statusOf({ model: WAN, hasClip: true, prep: { state: "idle" }, prepared: null, edited: false, outfitSig: "none", running: null, runFailed: null, ...o });
  const sig0 = SV.picsSigOf(n0);
  const notesOf = (v: ReturnType<typeof SV.statusOf>) => (v.kind === "prepared" ? v.notes : v);
  check("SR2 the status block: her pictures changed since Prepare (ink — in place of the outfit's note); the same places → no note; a preparation from before round 11 (no signature) says nothing; the outfit swapped (same places) → the outfit's note with its token now; Own clothes = None", [
    notesOf(stw({ prepared: prepared({ picsSig: sig0, outfitSig: "pick:o1" }) as never, picsSig: SV.picsSigOf(N([...def, "xt"])), outfitSig: "none" })),
    notesOf(stw({ prepared: prepared({ picsSig: sig0, outfitSig: "pick:o1" }) as never, picsSig: sig0, outfitSig: "pick:o1" })),
    notesOf(stw({ prepared: prepared({ outfitSig: "pick:o1" }) as never, picsSig: SV.picsSigOf(N([...def, "xt"])), outfitSig: "pick:o1" })),
    notesOf(stw({ prepared: prepared({ picsSig: sig0, outfitSig: "pick:o1" }) as never, picsSig: sig0, outfitSig: "pick:o2", outfitTok: "@Image3" })),
    notesOf(stw({ prepared: prepared({ outfitSig: "own" }) as never, outfitSig: "none" })),
  ], [
    [{ text: "Her pictures changed since Prepare, so the @Image numbers moved. Prepare again, or edit the prompt.", ink: true }], [], [],
    [{ text: "The outfit changed since Prepare: the prompt still dresses her from @Image3. Prepare again, or edit it.", ink: true }], [],
  ]);
  check("SR2 the typed line (Simple prompt); running carries its run's link; the workflow's link and tooltip", [stw({ typed: true }), stw({ running: { runId: RUN2, cancelledPrepared: true } }), SV.workflowHref(WAN), SV.STUDIO_COPY.workflowTip(SV.WORKFLOW_NAMES.wan), [WAN_DEF.name, SD_DEF.name]], [
    { kind: "typed", text: "Written from your inputs by a script, no model. Edit it as you like." },
    { kind: "running", text: "Sent as it reads · run 7a1f · only Wan 3.0 Prime is paid; the prepared run is cancelled", href: `/history/${RUN2}` },
    "/workflows/builtin:video", "Video · Wan 3.0 Prime, in Workflows", [SV.WORKFLOW_NAMES.wan, SV.WORKFLOW_NAMES.seedance],
  ]);
  check("SR2 the refused block names the model, never the provider (BRIEF decision 13): an LLM key missing → \"No key for Wan 3.0 Prime yet…\" · Connect it on Settings (Carousel keeps the provider's words)", [
    SV.refusalOf(WAN, { hasKey: true, balance: null, usd: 0.86, missing: ["openrouter"], modelNamed: true }), SV.refusalOf(WAN, { hasKey: true, balance: null, usd: 0.86, missing: ["openrouter"] })?.text,
  ], [{ kind: "nokey", text: "No key for Wan 3.0 Prime yet. Runs are paid on your own key.", phone: "No key for Wan 3.0 Prime yet. Runs are paid on your own key.", action: "Connect it on Settings", href: "/settings#keys" }, "No OpenRouter key yet. Runs are paid on your own key."]);
  // the clip over 14 s (CHANGES §3.2): trimmed as a copy, the stage's range, Length Auto · 14 s, ≈ $0.86
  const long = SV.clipLinesOf(WAN, clip(42));
  check("SR2 a clip over 14 s: the ink line \"…trimmed to its first 14 s, as a copy…\", the 2 px bar to 14 / 42, the stage's \"0:42 · uses 0:00–0:14\", Length Auto · 14 s, ≈ $0.86; 12 s: \"All 12 s go in…\" (mute)", [
    [long.trim, long.trimInk, long.usedPct], SV.STUDIO_COPY.uses("0:42", 14), SV.settingsRows(WAN, SV.DEFAULT_SETTINGS.wan, SV.sentSecondsOf(WAN, 42, "auto"), null)[1].value,
    SV.priceOf(WAN, { clipSeconds: 42, settings: SV.DEFAULT_SETTINGS.wan, rate: null, hasPrompt: true }).runPrice, [SV.clipLinesOf(WAN, clip(12)).trim, SV.clipLinesOf(WAN, clip(12)).trimInk],
  ], [
    ["The clip was trimmed to its first 14 s, as a copy. The original stays as it is.", true, 33.3], "0:42 · uses 0:00–0:14", "Auto · 14 s", "≈ $0.86", ["All 12 s go in. Wan 3.0 Prime takes up to 14 s.", false],
  ]);
  check("SR2 the words (CHANGES §3.2, §3.7, §3.8): no clip; the drop target; Prepare's tooltip; Simple prompt's", [
    SV.STUDIO_COPY.noClipLineOf(WAN.label, WAN.cap), SV.STUDIO_COPY.dropLineOf(WAN.label, WAN.cap), SV.STUDIO_COPY.prepTipWan, SV.STUDIO_COPY.simpleTip,
  ], [
    "Trending · Saved · Library · History · Upload. Wan 3.0 Prime takes up to 14 s.", "or bring one in. It plays here, and her version lands next to it after Run. Wan 3.0 Prime takes up to 14 s.",
    "Gemini 3.8 Flash watches the clip and writes the prompt and the settings · ≈ $0.01 · the run pauses before Wan 3.0 Prime", "Written from your inputs by a script — no model. Edit it as you like.",
  ]);

  // rendered: the Wan inputs with her ★ defaults (and her ★ default outfit)
  const DEFO = { id: "0f000000-0000-4000-8000-000000000001", url: "https://storage.realstagram.ai/wardrobe/u/outfit/gym.jpeg", name: "x", description: "White crewneck, black biker shorts", user_id: U, kind: "outfit", folder: "outfits" };
  state({ outfit: { mode: null, byHand: null }, clip: clip(12) }, { characters: [{ ...HER, default_outfit: DEFO } as never] });
  const w = render("SR2 wan filled");
  const inputs = w.slice(w.indexOf('aria-label="Inputs"'), w.indexOf('aria-label="Prompt"'));
  // SR6 REPIN (BRIEF-SR6 "Her pictures"): a tile's aria-label comes before its title (the pattern allows it); the header reads
  // `Her pictures` alone, no `Her page ↗` (was `Her pictures · 3 of 13 in` + the link); no line under the grid (was `Her ★
  // defaults are in. …`) — the add tile as before
  const tiles = [...w.matchAll(/<button type="button" role="checkbox" aria-checked="(true|false)" aria-label="[^"]*" title="[^"]*" class="hp-t( on)?" data-her-pic="([^"]+)" data-kind="(\w+)">/g)];
  check("SR2 rendered (Wan; SR6): the sections (clip · character · outfit · background · props · note — no Extras, no Model); 13 role=checkbox tiles in her page's order, 3 ticked; their tokens; ★ on the three defaults; the header `Her pictures` alone (no count, no `Her page ↗`); the add tile Library · or Upload; no line under the grid", [
    [...w.matchAll(/data-section="(\w+)"/g)].map((m) => m[1]), tiles.length, tiles.filter((m) => m[1] === "true").map((m) => m[3]),
    [...w.matchAll(/data-her-pic="(\w+)" data-kind="\w+"><span class="pic">(?:(?!<\/button>)[\s\S])*?<span class="tok">(@Image\d+)<\/span>/g)].map((m) => `${m[1]}:${m[2]}`), count(w, '<span class="star" aria-label="her default">★</span>'),
    /<div class="hp-hd"><span class="c">Her pictures<\/span><\/div>/.test(w) && !/data-her-page|Her page/.test(w),
    /title="Add a picture for this run · Library · Upload" data-her-library="true"><svg[^>]*>[\s\S]*?<\/svg>Library<\/button><button type="button" class="up" data-her-upload="true">or Upload<\/button>/.test(w),
    !/data-her-line=/.test(w) && !text(w).includes(SV.STUDIO_COPY.herLine),
  ], [["clip", "character", "outfit", "background", "props", "note"], 13, ["f23", "b45", "e46"], ["f23:@Image1", "b45:@Image2", "e46:@Image3"], 3, true, true, true]);
  // SR6 REPIN (BRIEF-SR6 "Outfit / Background / Props rows"): her ★ default outfit's name and `★ her default` are its picture's
  // title (were drawn beside it — `Outfit@Image4White crewneck, black biker shorts★ her defaultLibrary`)
  check("SR2 rendered (Wan; SR6): the outfit row (her ★ default: the picture titled `its name · ★ her default`, Library, × \"No outfit picture\", @Image4 on the header); Background · The clip’s · Library; Props · None · up to 6 · Library; RULE-actions: no \"…\" on an inputs label, no underlined action in the inputs", [
    /data-outfit="default"/.test(w), text(w).includes("Outfit@Image4Library") && /class="or-pic on" title="White crewneck, black biker shorts · ★ her default"/.test(w), /aria-label="No outfit picture" title="No outfit picture" data-outfit-none="true"/.test(w),
    text(w).includes("BackgroundThe clip’sLibrary"), text(w).includes("PropsNone · up to 6Library"), /…/.test(text(inputs)), /class="(sv-link mute|sv-revert|ul)"/.test(inputs),
  ], [true, true, true, true, true, false, false]);
  // SR6 REPIN (BRIEF-SR6 "The prompt pane"): with a clip the status block holds Open the workflow alone (was after `Prepare
  // writes it from the clip, or type your own.`); with no clip its line stays (a first-use state — not in SR6's list)
  check("SR2 rendered (Wan; SR6): Prepare's tooltip; Open the workflow with no before line; the drop line and `Pick` with no clip", [
    /title="Gemini 3\.8 Flash watches the clip and writes the prompt and the settings · ≈ \$0\.01 · the run pauses before Wan 3\.0 Prime"/.test(w), text(w).includes("Open the workflow") && !text(w).includes(SV.STUDIO_COPY.before),
    (() => { state({ clip: null }); const e = render("SR2 wan empty"); return [text(e).includes("or bring one in. It plays here, and her version lands next to it after Run. Wan 3.0 Prime takes up to 14 s."), /data-change-clip="true">Pick<svg/.test(e), text(e).includes("No clip yetTrending · Saved · Library · History · Upload. Wan 3.0 Prime takes up to 14 s.")]; })(),
  ], [true, true, [true, true, true]]);
  // no face ticked: the red line; Prepare, Simple prompt and Run wait
  state({ pics: { ticked: ["b45", "e46", "xt"], added: [] }, prompt: "P" }, { characters: [HER as never] });
  const nofc = render("SR2 wan no face");
  check("SR2 rendered: no face ticked → the red line (--m-red), Prepare / Simple prompt / Run disabled; the tokens follow (body @Image1)", [
    /<span class="sv-line red" data-her-line="noface">Wan 3\.0 Prime needs one picture of her face\. Check one to prepare or run\.<\/span>/.test(nofc), /aria-disabled="true"[^>]*data-prepare/.test(nofc), /aria-disabled="true"[^>]*data-simple/.test(nofc), /aria-disabled="true"[^>]*data-run/.test(nofc),
    /\.sv-line\.red\{color:var\(--m-red\)\}/.test(readFileSync("src/components/studio/studio.css", "utf8")), /data-her-pic="b45" data-kind="body"><span class="pic">(?:(?!<\/button>)[\s\S])*?<span class="tok">@Image1<\/span>/.test(nofc),
  ], [true, true, true, true, true, true]);
  // the store: a tile clicked → the draft's ticks; the payload follows; switching her re-ticks her ★ defaults
  state({ outfit: { mode: "none", byHand: null } }, { characters: [HER as never] });
  St.toggleHerPicture("xt");
  const after = T.get().draft;
  St.toggleHerPicture("b45");
  const after2 = T.get().draft;
  St.chooseCharacter(ELENA);
  check("SR2 the store: a tick lands in the draft (pics, grid order); out renumbers; the numbering the panes and Run read (St.wanNumberingOf); switching her ticks her ★ defaults again", [
    after.pics, St.wanNumberingOf(after).tokens, after2.pics?.ticked, St.wanNumberingOf(after2).tokens, T.get().draft.pics, St.herPicksOf(T.get().draft).ticked,
  ], [{ ticked: ["f23", "b45", "e46", "xt"], added: [] }, { f23: "@Image1", b45: "@Image2", e46: "@Image3", xt: "@Image4" }, ["f23", "e46", "xt"], { f23: "@Image1", e46: "@Image2", xt: "@Image3" }, null, ["f23", "b45", "e46"]]);
  // prepared, then her pictures changed: the ink line; the second line; Revert a quiet button
  state({ prompt: WAN_TEXT, prepared: prepared({ picsSig: SV.picsSigOf(N(def, { outfit: false })), outfitSig: "none" }), pics: { ticked: [...def, "xt"], added: [] }, outfit: { mode: "none", byHand: null } }, { characters: [HER as never] });
  const moved = render("SR2 prepared, pictures changed");
  check("SR2 rendered: prepared, then a picture ticked → \"Her pictures changed since Prepare…\" (ink), then the second line Open the run · Open the workflow", [
    /<span class="nt ink" data-pics-changed="true">Her pictures changed since Prepare, so the @Image numbers moved\. Prepare again, or edit the prompt\.<\/span><div class="lk" data-doors="true">/.test(moved),
  ], [true]);
  // Simple prompt → the typed line, only the workflow's door
  state({ outfit: { mode: "none", byHand: null } }, { characters: [HER as never] });
  St.simplePrompt();
  const typed = render("SR2 simple prompt typed");
  check("SR2 rendered: Simple prompt → the typed line (no prepared line), Open the workflow only; the prompt the script wrote", [
    /data-status="typed"><span>Written from your inputs by a script, no model\. Edit it as you like\.<\/span><div class="lk" data-doors="true"><a class="ul" title="Video · Wan 3\.0 Prime, in Workflows" data-open-workflow="true"/.test(typed), /data-open-run/.test(typed), T.get().draft.simple, T.get().draft.prompt,
  ], [true, false, true, "Create me a video same as @Video1 but replace the character with the character Elena/Valentine (@Image1, @Image2, @Image3)."]);
  // the phone (390): the grid in the Inputs tab, the doors in the Prompt tab's status
  state({}, { characters: [HER as never] });
  const pw = render("SR2 wan phone", true);
  check("SR2 the phone: the grid and the one-row outfit in the Inputs tab; no slot rows, no Model", [/class="hp-grid"/.test(pw), /data-outfit=/.test(pw), /data-slot=/.test(pw), /data-section="model"/.test(pw)], [true, true, false, false]);
  // Seedance keeps its slots (BRIEF decision 3), with the one-row outfit
  state({ model: "seedance" }, { characters: [HER as never] });
  const sw = render("SR2 seedance");
  check("SR2 Seedance (as today): the slot rows, Voice, its Extras toggles; the one-row outfit; no grid, no Background / Props rows, no Model", [
    count(sw, /data-slot="(face|body|expressions)"/), /data-slot="voice"/.test(sw), /data-section="extras"/.test(sw), /data-outfit=/.test(sw), /class="hp-grid"/.test(sw), /data-section="(background|props)"/.test(sw), /data-section="model"/.test(sw),
  ], [3, true, true, true, false, false, false]);
  state({});
  // the SR2 follow-up (Fable, 2026-10-31): the rule and the model-named refusal on Image and Carousel too
  {
    const IVf = await import("@/components/studio/imageView");
    const CVf = await import("@/components/studio/carouselView");
    const nk = (label: string) => ({ kind: "nokey", text: `No key for ${label} yet. Runs are paid on your own key.`, phone: `No key for ${label} yet. Runs are paid on your own key.`, action: "Connect it on Settings", href: "/settings#keys" });
    check("SR2 follow-up: a missing key names the model, never the provider — Image's Qwen 2.1 (the GPU key or the writer's), an edit model (Nano Banana 2), Carousel (Nano Banana 2); none missing → none", [
      SV.modelKeyRefusal("Qwen 2.1", ["runpod"]), SV.modelKeyRefusal("Qwen 2.1", ["openrouter"])?.text, IVf.editRefusalOf("Nano Banana 2", { hasKey: true, balance: null, usd: 0.03, missing: ["openrouter"] }),
      SV.refusalOf({ label: CVf.CAROUSEL_COPY.model } as never, { hasKey: true, balance: null, usd: 0.23, missing: ["openrouter"], modelNamed: true }), SV.modelKeyRefusal("Qwen 2.1", []),
    ], [nk("Qwen 2.1"), nk("Qwen 2.1").text, { kind: "nokey", text: nk("Nano Banana 2").text, action: "Connect it on Settings", href: "/settings#keys" }, nk("Nano Banana 2"), null]);
    check("SR2 follow-up: RULE-actions — no \"…\" on a Studio label (`Pick`, `Library`, Image's Clothing `Pick`, Carousel's `Pick`, the slot's +N words); the files call no provider-named refusal", [
      SV.STUDIO_COPY.pickClip, SV.STUDIO_COPY.library, SV.STUDIO_COPY.moreLabel(0), IVf.IMAGE_COPY.clothingModes.pick, CVf.CAROUSEL_COPY.pick,
      ["ImageMode.tsx", "CarouselMode.tsx", "imageView.ts", "carouselView.ts"].some((f) => /providerKeyRefusal\(/.test(readFileSync(`src/components/studio/${f}`, "utf8"))),
      /modelNamed: true/.test(readFileSync("src/components/studio/CarouselMode.tsx", "utf8")),
    ], ["Pick", "Library", "Library · Upload", "Pick", "Pick", false, true]);
  }
  // the drafts per mode (round 11 — Fable's asks with SR1): an old Seedance draft in `.video` moves once to `.seedance` (a
  // newer one there wins) and Wan starts empty; an edit just before a hop wan → seedance lands under Wan's key (begin()
  // flushes the waiting save); every save stamps `savedAt` (the door's Continue row)
  {
    const mem = new Map<string, string>();
    const g = globalThis as unknown as { localStorage?: unknown };
    const had = g.localStorage;
    g.localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
    const VK = `rs.studio.v1.${U}.video`;
    const SK = `rs.studio.v1.${U}.seedance`;
    mem.set(VK, JSON.stringify({ ...T.empty("seedance"), note: "old seedance" }));
    T.set((x) => ({ ...x, user: null }));
    St.begin(U, "");
    const moved = [mem.has(VK), JSON.parse(mem.get(SK) ?? "{}").note, T.get().draft.model, T.get().draft.note];
    mem.clear();
    mem.set(VK, JSON.stringify({ ...T.empty("seedance"), note: "old" }));
    mem.set(SK, JSON.stringify({ ...T.empty("seedance"), note: "newer" }));
    T.set((x) => ({ ...x, user: null }));
    St.begin(U, "");
    const kept = [mem.has(VK), JSON.parse(mem.get(SK) ?? "{}").note];
    mem.clear();
    T.set((x) => ({ ...x, user: null }));
    St.begin(U, "");
    St.setNote("wan note");
    St.begin(`${U}|seedance`, "");
    const wanSaved = JSON.parse(mem.get(VK) ?? "{}");
    const hop = [wanSaved.note, typeof wanSaved.savedAt === "number", mem.has(SK), T.get().draft.note];
    g.localStorage = had;
    T.set((x) => ({ ...x, user: null }));
    check("SR2 the drafts per mode: an old Seedance draft in .video moves to .seedance once (Wan opens empty); a newer .seedance draft wins; an edit just before a hop lands under its own key, with savedAt", [moved, kept, hop], [
      [false, "old seedance", "wan", ""], [false, "newer"], ["wan note", true, false, ""],
    ]);
  }
}

// ── SR4 (round 11, 2026-10-31): Wan 3.0 bulk — the draft, the numbering per reel, the table's words and states, the prices,
// the footer by state, what Run sends (opus5-changes/2026-10-31-studio-round-11/BRIEF.md "SR4"; handoff studio-round-11 CHANGES
// §5–§7). SR5 (round 12, 2026-11-05) REPINS in place (each marked "SR5 REPIN" with why) and its own checks below (section SR5:
// handoff wan-bulk-round-12 CHANGES §1–§3; opus5-changes/2026-11-05-wan-bulk-round-12/BRIEF.md F1–F11). The fixtures are round
// 12's: the shared inputs carry no outfit (her ★ default never applies in a bulk — F1); each reel's outfit is its own (the
// drawn set up: reels 1–3 so far; prepared: every reel but 6). Offline: nothing is prepared or run here.
section("SR4 Wan 3.0 bulk: the draft, the table, the prices, the runs (round 12's fixtures)");
const DV4 = await import("@/components/studio/door/doorView");
const BulkMode4 = comp(await import("@/components/studio/bulk/BulkMode"));
const StudioPage4 = await import("@/components/studio/StudioPage");
const ModeRow4 = named<AnyComp>(StudioPage4, "ModeRow");
const phoneStripOf4 = named<(path: string, empty: boolean, onStartOver: () => void, reel?: unknown) => { title: string; back: string; tab?: boolean; actions?: unknown }>(StudioPage4, "phoneStripOf");
const extra4 = (id: string, label: string, sort: number) => ({ ...asset(id, "face", `${id}.png`, false), role: "extra" as const, label, sort, width: 2000, height: 1000 });
const OUTFIT4 = { id: "0a1f0000-0000-4000-8000-0000000000aa", url: "https://storage.realstagram.ai/wardrobe/u/outfits/gym.png", name: "White crewneck, black biker shorts", description: "White crewneck, black biker shorts" };
// her ★ default outfit is set — and never worn in a bulk (F1)
const HER4 = { ...ELENA_C, default_outfit_id: OUTFIT4.id, default_outfit: OUTFIT4, assets: { ...ELENA_C.assets, extra: [extra4("xs", "Selfie", 0)] } };
const C4 = HER4 as never;
// the seven reels picked in Trending (the mock's): handle, seconds
const REELS4: [string, string, number][] = [["-100:1", "lena.moves", 11], ["-100:2", "mila.on.tour", 12], ["-100:3", "lena.moves", 12], ["-100:4", "studio.amelie", 9], ["-100:5", "nightshift.nora", 11], ["-100:6", "maya.daily", 14], ["-100:7", "lena.moves", 16]];
const clipOf4 = (id: string, handle: string, seconds: number) => ({ url: `https://storage.realstagram.ai/trending/instagram/${id}/0.mp4`, seconds, poster: `https://storage.realstagram.ai/trending/instagram/${id}/0.mp4.poster.jpg`, source: "trending" as const, reelId: id, handle, network: "instagram" });
const NOTE4 = "Same walk. Swap the ball for a coffee cup.";
const run4 = (n: number) => `5e4${n}aa00-0000-4000-8000-00000000000${n}`;
const prep4 = (n: number, text = `P${n}`) => ({ runId: run4(n), model: "wan" as const, text, cost: 0.0051, notes: [], clipUsed: null, clipAsked: clipOf4(...REELS4[n - 1]).url, outfitSig: "pick", settings: { ...SV.DEFAULT_SETTINGS.wan } });
// each reel's own outfit (the drawing's: reel 3 wears the white crewneck — the same picture as her ★ default; reel 6 none)
const fit4 = (k: string, name: string) => ({ id: `0a1f0000-0000-4000-8000-0000000000${k}`, url: `https://storage.realstagram.ai/wardrobe/u/outfits/${k}.png`, name });
const FITS4 = [fit4("b1", "Grey hoodie, black shorts"), fit4("b2", "Navy tee, black shorts"), { id: OUTFIT4.id, url: OUTFIT4.url, name: OUTFIT4.name }, fit4("b4", "Cream zip romper"), fit4("b5", "Red tee, light jeans"), null, fit4("b7", "Black crop, scrunch shorts")];
const worn4 = (i: number) => (FITS4[i] ? { outfit: { mode: "pick" as const, byHand: FITS4[i]! } } : {});
const base4 = () => {
  const b = SV.newBulkOf(REELS4.map((r) => r[0]), ELENA, "trending");
  return { ...b, shared: { ...b.shared, picks: PV.defaultPicks(C4, WAN.model) }, reels: b.reels.map((r, i) => ({ ...r, clip: clipOf4(...REELS4[i]) })) } as ReturnType<typeof SV.newBulkOf>;
};
const NOW4 = Date.parse("2026-10-31T19:00:00Z");
type SR4Bulk = ReturnType<typeof SV.newBulkOf>;
const O4 = { c: C4, rate: (r: string) => SV.FALLBACK_RATE.wan[r] ?? 0, now: NOW4 };
// the drawn states (Bulk2.dc.html's stage prop): set up (outfits on reels 1–3 so far) · prepared (reel 2 left out, 3 with its
// own note + its prompt edited, 6 with no outfit, 3 and 4 ticked) · running (2 finished, 4 running) · finished
const BASE4 = base4();
const SETUP4 = { ...BASE4, reels: BASE4.reels.map((r, i) => (i < 3 ? { ...r, own: worn4(i) } : r)) };
const PREPARED4 = { ...BASE4, reels: BASE4.reels.map((r, i) => ({
  ...r, out: i === 1, ticked: i === 2 || i === 3, prepared: prep4(i + 1), prompt: i === 2 ? "P3 + by hand" : `P${i + 1}`,
  own: i === 2 ? { ...worn4(i), note: NOTE4 } : worn4(i),
})) };
const batch4 = "ba7c0000-0000-4000-8000-0000000000bb";
const child4 = (k: number) => `7a${(20 + k).toString(16)}0000-0000-4000-8000-0000000000${(10 + k).toString().padStart(2, "0")}`;
const ran4 = (i: number, k: number, status: "running" | "done" | "failed", o: Record<string, unknown> = {}) => ({ runId: child4(k), batchId: batch4, item: k, alone: false, status, startedAt: NOW4 - 33_000, video: status === "done" ? `https://storage.realstagram.ai/workflows/u/${child4(k)}/output_0.mp4` : null, genId: status === "done" ? `9e${k}00000-0000-4000-8000-000000000000` : null, error: null, usd: 0, ...o });
const inIdx4 = [0, 2, 3, 4, 5, 6];
const RUNNING4 = { ...PREPARED4, reels: PREPARED4.reels.map((r, i) => (i === 1 ? r : { ...r, ticked: false, prepared: { ...r.prepared!, cancelled: true }, run: ran4(i, inIdx4.indexOf(i), inIdx4.indexOf(i) < 2 ? "done" : "running") })) };
const DONE4 = { ...RUNNING4, reels: RUNNING4.reels.map((r, i) => (i === 1 ? r : { ...r, run: ran4(i, inIdx4.indexOf(i), "done") })) };
const put4 = (b: SR4Bulk, view: number | null) => T.set((x) => ({ ...x, user: null, characters: [C4], charError: null, session: [], now: NOW4, askCharacter: false, bulk: b as never, view, draft: T.bulkView(b as never, view) }));
const renderBulk4 = (name: string, b: SR4Bulk, view: number | null, phone = false) => {
  put4(b, view);
  const html = renderToStaticMarkup(h(BulkMode4 as never, { phone, path: "/studio/wan", search: `reels=-100%3A1&for=${ELENA}&src=trending` } as never));
  RENDERS.push({ name, html });
  return html;
};
{
  const { WORKFLOW_LIMITS } = await import("@/lib/workflows/types");
  const C = C4, O = O4, NOTE = NOTE4, REELS = REELS4, clipOf = clipOf4, run = run4, child = child4, ran = ran4, batch = batch4, NOW = NOW4;
  const SETUP = SETUP4, PREPARED = PREPARED4, RUNNING = RUNNING4, DONE = DONE4, DV = DV4, OUTFIT = OUTFIT4;

  check("SR4 the address: ?reels= (two or more) is the bulk; ?open=3 (1-based) opens reel 3 on the single screen; the hand-off key = the reels in order + For; Open / the way back keep the other params", [
    SV.readStudioParams(`?reels=-100:1,-100:2&for=${ELENA}&src=trending&open=3`, "wan").open, SV.readStudioParams("?open=0", "wan").open, SV.readStudioParams("?open=x", "wan").open,
    SV.bulkHandoffOf(["-100:1", "-100:2"], ELENA), SV.bulkOpenHref("/studio/wan", `reels=-100%3A1,-100%3A2&for=${ELENA}&src=trending`, 2), SV.bulkOpenHref("/studio/wan", `reels=-100%3A1,-100%3A2&open=3`, null),
  ], [3, undefined, undefined, `bulk:-100:1,-100:2|${ELENA}`, `/studio/wan?reels=-100%3A1,-100%3A2&for=${ELENA}&src=trending&open=3`, "/studio/wan?reels=-100%3A1,-100%3A2"]);
  // SR5 REPIN (F1): the shared outfit is "none" from the start (was mode null = her ★ default)
  check("SR4 a fresh bulk: kind bulk in the Wan key's shape, the reels in order, For = her, nothing loaded / prepared / run, the shared inputs at the defaults (no outfit — F1)", [
    (({ v, kind, model, src, handoff }) => ({ v, kind, model, src, handoff }))(SV.newBulkOf(["-100:1", "-100:2"], ELENA, "saved")), SV.newBulkOf(["-100:1"], null, null).reels[0], SV.newBulkOf(["-100:1"], ELENA, null).shared,
  ], [
    { v: 1, kind: "bulk", model: "wan", src: "saved", handoff: `bulk:-100:1,-100:2|${ELENA}` },
    { id: "-100:1", clip: null, clipError: null, out: false, ticked: false, own: {}, prompt: "", simple: false, prepared: null, prep: { state: "idle" }, run: null },
    { characterId: ELENA, picks: {}, pics: null, herExtras: [], outfit: { mode: "none", byHand: null }, note: "", props: [], background: null, settings: SV.DEFAULT_SETTINGS.wan },
  ]);

  // the numbering per reel (the shared grid, or the reel's own; its outfit its own)
  const OWNPICS = { ...PREPARED, reels: PREPARED.reels.map((r, i) => (i === 3 ? { ...r, own: { ...r.own, pics: { ticked: ["f23", "e46", "xs"], added: [] } } } : r)) };
  check("SR4 the numbering per reel: her ★ defaults (face @Image1, body @Image2, expressions @Image3) + its own outfit @Image4; a reel's own ticks renumber it alone (no body: expressions @Image2, the outfit @Image3, her extra @Image4); no outfit of its own: no @Image4; the shared ones never carry an outfit", [
    SV.bulkNumberingOf(OWNPICS, 0, C).tokens, SV.bulkNumberingOf(OWNPICS, 0, C).outfit, SV.bulkNumberingOf(OWNPICS, 3, C).tokens, SV.bulkNumberingOf(OWNPICS, 3, C).outfit,
    SV.bulkNumberingOf(OWNPICS, 3, C).refAssets, SV.bulkNumberingOf(OWNPICS, 5, C).outfit, SV.bulkNumberingOf(OWNPICS, null, C).tokens, SV.bulkNumberingOf(OWNPICS, null, C).outfit,
  ], [
    { f23: "@Image1", b45: "@Image2", e46: "@Image3" }, "@Image4", { f23: "@Image1", e46: "@Image2", xs: "@Image4" }, "@Image3", { face: "f23", body: null, expressions: "e46" }, null, { f23: "@Image1", b45: "@Image2", e46: "@Image3" }, null,
  ]);

  // the reel's own changes: kept when the shared inputs move, dropped when equal again; her switched: their own pictures of her go
  const B1 = SV.bulkRediffOf(PREPARED, { ...PREPARED.shared, note: "Slow it down." }, C);
  const B2 = SV.bulkRediffOf(PREPARED, { ...PREPARED.shared, note: NOTE }, C);
  const B3 = SV.bulkRediffOf(OWNPICS, { ...OWNPICS.shared, characterId: "11110000-0000-4000-8000-000000000001", picks: {}, pics: null }, C);
  const effOf = (b: SR4Bulk, i: number) => SV.bulkEffectiveOf(b, i);
  // SR5 REPIN (round 12): her switched → the reels' own pictures of HER go; their outfits stay (a Library picture, the reel's own — was: both went)
  check("SR4 own changes: the shared note changed → reel 3 keeps its own, the others take it; the shared note = reel 3's → its note is as for all again (its outfit stays its own); her switched → their own pictures of her go, their outfits stay", [
    effOf(B1, 0).note, effOf(B1, 2).note, B1.reels[2].own, B2.reels[2].own, B3.reels[3].own, B3.reels[5].own,
  ], ["Slow it down.", NOTE, { ...worn4(2), note: NOTE }, worn4(2), worn4(3), {}]);
  const own = (shared: Record<string, unknown>, eff: Record<string, unknown>) => Object.keys(SV.bulkOwnOf({ ...BASE4.shared, ...shared } as never, { ...BASE4.shared, ...eff } as never, C));
  // SR5 REPIN (F1): against the empty shared outfit — a Library pick (even of her ★ default's picture) IS its own; "none" is as for all (was the reverse)
  check("SR4 bulkOwnOf: the outfit compared as worn — a pick is the reel's own (her ★ default's picture too), none = as for all (F1); pictures by their ticks; props, background, settings by value", [
    own({}, { outfit: { mode: "pick", byHand: OUTFIT } }), own({}, { outfit: { mode: "none", byHand: null } }), own({}, { outfit: { mode: null, byHand: null } }), own({}, { pics: { ticked: ["f23", "b45", "e46"], added: [] } }), own({}, { pics: { ticked: ["f23"], added: [] } }),
    own({}, { settings: { ...SV.DEFAULT_SETTINGS.wan, resolution: "720p" } }), own({}, { props: [{ url: "u", label: "the cup", name: "cup" }], background: { id: "bg", url: "b", name: "Beach" } }),
  ], [["outfit"], [], [], [], ["pics"], ["settings"], ["props", "background"]]);

  // the table (§2.2–§2.5), drawn states
  const vS = SV.bulkViewOf(SETUP, O);
  const vP = SV.bulkViewOf(PREPARED, O);
  const vR = SV.bulkViewOf(RUNNING, O);
  const vD = SV.bulkViewOf(DONE, O);
  // SR5 REPIN (§2.3 line 1): a left-out reel's length stands alone (`0:12` — was `0:12 · left out`; the status says Left out)
  check("SR4 the rows' reel and price (round 11 §7: min(length, 14) × $0.0612 — 9 s ≈ $0.55 · 11 s ≈ $0.67 · 12 s ≈ $0.73 · 14 s ≈ $0.86; over 14 s trimmed); a left-out row", [
    vS.rows.map((r) => [r.handle, r.len, r.trim]), vP.rows[1].len, vP.rows[1].status,
  ], [[
    ["@lena.moves", "0:11 · ≈ $0.67", false], ["@mila.on.tour", "0:12 · ≈ $0.73", false], ["@lena.moves", "0:12 · ≈ $0.73", false], ["@studio.amelie", "0:09 · ≈ $0.55", false],
    ["@nightshift.nora", "0:11 · ≈ $0.67", false], ["@maya.daily", "0:14 · ≈ $0.86", false], ["@lena.moves", "0:16 · ≈ $0.86", true],
  ], "0:12", "Left out"]);
  // SR5 REPIN (§2.2): the set-up status line counts the reels that have an outfit
  // SR6 REPIN (BRIEF-SR6 "The footer"): the price line without the arithmetic — `7 reels · 83 s · on your key` (was `… · 83 s ×
  // $0.0612 · on your key · 8 run at once`); the set-up words stay in the view (the page no longer draws them — SR6 below)
  check("SR4 set up (01): `7 in`; Prepare all ≈ $0.07; the status line `… · 3 of 7 have an outfit. …` (not drawn since SR6); nothing tickable; `7 reels · 83 s · on your key`; Run all 7 ≈ $5.08 disabled (no prompts yet)", [
    vS.forAll, vS.count, [vS.prep.label, vS.prep.price, vS.prep.disabled], vS.status, vS.all, vS.footer.price, vS.footer.ticked, (({ kind, label, price, disabled }) => ({ kind, label, price, disabled }))(vS.footer.main), vS.rows.map((r) => r.tags.length ? r.tags : r.status),
  ], [
    "For all 7 reels", "7 in", ["Prepare all", "≈ $0.07", false],
    { kind: "setup", text: "Add each reel’s outfit and pictures on its row · 3 of 7 have an outfit. Prepare all writes each prompt from its own clip.", spin: false, check: false },
    { checked: "false", disabled: true }, "7 reels · 83 s · on your key", null, { kind: "run", label: "Run all 7", price: "≈ $5.08", disabled: true },
    ["Not prepared", "Not prepared", "Not prepared", "Not prepared", "Not prepared", "Not prepared", "Not prepared"],
  ]);
  // SR5 REPIN (§2.3 Only this reel): reel 6's `No outfit picture` chip is gone (its row shows `+ Outfit`)
  // SR6 REPIN (BRIEF-SR6 "The footer"): `6 reels · 71 s · on your key` (was `… · 71 s × $0.0612 · on your key · 8 run at once`)
  check("SR4 prepared (02): `6 in · 1 left out`; Prepare all again ≈ $0.06; `Prepared 6 with Wan 3.0 Prime · $0.031 · 1 prompt edited by hand · …`; the header box mixed; Run 2 ticked ≈ $1.29; Run all 6 ≈ $4.35 (reel 6 runs with no outfit — §2.5); the chips; ✓ Prepared · run 5e41; ▶'s title", [
    vP.forAll, vP.count, [vP.prep.label, vP.prep.price], vP.status.text, vP.all.checked, vP.footer.price, vP.footer.ticked && [vP.footer.ticked.label, vP.footer.ticked.price, vP.footer.ticked.idx],
    [vP.footer.main.label, vP.footer.main.price, vP.footer.main.disabled, vP.footer.main.idx], vP.rows.map((r) => r.tags), [vP.rows[0].status, vP.rows[0].sub, vP.rows[0].check], vP.rows[2].runTitle, vP.rows.map((r) => [r.canTick, r.ticked, r.canRun]),
  ], [
    "For all 6 reels", "6 in · 1 left out", ["Prepare all again", "≈ $0.06"], "Prepared 6 with Wan 3.0 Prime · $0.031 · 1 prompt edited by hand · run them all, the ticked ones, or one with its ▶", "mixed",
    "6 reels · 71 s · on your key", ["Run 2 ticked", "≈ $1.29", [2, 3]], ["Run all 6", "≈ $4.35", false, [0, 2, 3, 4, 5, 6]],
    [[], [], [`Note: ${NOTE}`, "Prompt edited"], [], [], [], []], ["Prepared", "run 5e41", true], "Run just this reel · ≈ $0.73",
    [[true, false, true], [false, false, false], [true, true, true], [true, true, true], [true, false, true], [true, false, true], [true, false, true]],
  ]);
  // SR5 REPIN (§2.3 line 1): Finished's sub is `run 7a14` (her version's seconds are on her video now — was `0:11 · run 7a14`)
  check("SR4 running (03): `Sent as they read · 2 finished, 4 running · …`; Finished (600) `run 7a14` with her version's still (the phone's); Running + the elapsed; Running (disabled); Prepare all off; no ▶, no × on a run reel", [
    vR.status, [vR.rows[0].status, vR.rows[0].sub, vR.rows[0].strong, vR.rows[0].her], [vR.rows[3].status, vR.rows[3].sub, vR.rows[3].spin], [vR.footer.main.kind, vR.footer.main.label, vR.footer.main.disabled], vR.prep.disabled, vR.footer.ticked,
    vR.rows.map((r) => [r.canRun, r.canLeave]),
  ], [
    { kind: "running", text: "Sent as they read · 2 finished, 4 running · each lands in Feed and History too", spin: true, check: false },
    ["Finished", "run 7a14", true, { thumb: `https://storage.realstagram.ai/workflows/u/${child(0)}/output_0.mp4.poster.jpg` }], ["Running", "0:33", true], ["running", "Running", true], true, null,
    [[false, false], [false, false], [false, false], [false, false], [false, false], [false, false], [false, false]],
  ]);
  // SR6 REPIN (BRIEF-SR6 "The footer"): `6 reels · 71 s · paid on your key` (was `… · 71 s × $0.0612 · paid on your key`)
  check("SR4 finished (04): `6 finished · $4.35 on your key · each is in History`; `6 reels · 71 s · paid on your key`; Download 6 (her versions, as they were made)", [
    vD.status.text, vD.footer.price, [vD.footer.main.kind, vD.footer.main.label, vD.footer.main.title, vD.footer.main.idx], DV.continueRowOf("wan", DONE, () => "Elena/Valentine", NOW)?.line,
  ], ["6 finished · $4.35 on your key · each is in History", "6 reels · 71 s · paid on your key", ["download", "Download 6", "Her versions, as they were made", [0, 2, 3, 4, 5, 6]], "for Elena/Valentine · 6 finished, 1 left out"]);
  // two ran on their own (Run 2 ticked); one failed (round 11 decision 11)
  const ALONE = { ...PREPARED, reels: PREPARED.reels.map((r, i) => (i === 2 || i === 3 ? { ...r, ticked: false, prepared: { ...r.prepared!, cancelled: true }, run: { ...ran(i, i === 2 ? 0 : 1, "done"), alone: true } } : r)) };
  const vA = SV.bulkViewOf(ALONE, O);
  const FAILED = { ...ALONE, reels: ALONE.reels.map((r, i) => (i === 3 ? { ...r, run: { ...r.run!, status: "failed" as const, video: null, genId: null, error: "The model refused the clip.\nstep video: 422" } } : r)) };
  const vF = SV.bulkViewOf(FAILED, O);
  check("SR4 after Run 2 ticked: ` · 2 run on their own`; Run the other 4 ≈ $3.06 (50 s); a failed reel: `Failed` red, its title the error's first line, ▶ runs it again, no tick, not in Run the other", [
    vA.count, [vA.footer.main.label, vA.footer.main.price, vA.footer.main.idx], [vF.rows[3].status, vF.rows[3].tone, vF.rows[3].title, vF.rows[3].canRun, vF.rows[3].canTick], vF.footer.main.idx, vF.count,
  ], ["6 in · 1 left out · 2 run on their own", ["Run the other 4", "≈ $3.06", [0, 4, 5, 6]], ["Failed", "red", "The model refused the clip.", true, false], [0, 4, 5, 6], "6 in · 1 left out · 2 run on their own"]);
  check("SR4 the status, state by state (round 11 §5.4 + decision 11 + the not-drawn: the clip on its way / not brought in, a preparation that failed)", (() => {
    const one = (r: Record<string, unknown>) => {
      const row = SV.bulkRowOf({ ...BASE4, reels: [{ ...BASE4.reels[0], ...r }] }, 0, O);
      return [row.state, row.status, row.sub, row.tone, row.title];
    };
    return [
      one({}), one({ clip: null }), one({ clip: null, clipError: "This reel is gone from the feed." }), one({ prep: { state: "preparing", runId: run(1), model: "wan", steps: [] } }), one({ prep: { state: "failed", words: "No face found.\nmore", runId: run(1) } }),
      one({ prompt: "x", simple: true }), one({ prompt: "x" }), one({ out: true }),
    ];
  })(), [
    ["waiting", "Not prepared", "", "mute", null], ["loading", "Copying the clip…", "", "mute", null], ["noclip", "No clip", "", "red", "This reel is gone from the feed."], ["preparing", "Preparing…", "", "mute", null],
    ["unprepared", "Not prepared", "", "red", "No face found."], ["typed", "Written", "Simple prompt", "ink", null], ["typed", "Written", "By hand", "ink", null], ["out", "Left out", "", "faint", null],
  ]);
  const TYPED = { ...SETUP, reels: SETUP.reels.map((r, i) => ({ ...r, out: i === 1, prompt: "x", simple: true })) };
  check("SR4 Simple prompts: the script's prompt per reel (its own outfit: reel 6 without it); `Written by the script for 6 reels, no model. …`; Run all enabled", [
    SV.bulkSimplePromptOf(PREPARED, 0, { c: C }), SV.bulkSimplePromptOf(PREPARED, 5, { c: C }), SV.bulkViewOf(TYPED, O).status.text, SV.bulkViewOf(TYPED, O).footer.main.disabled,
  ], [
    "Create me a video same as @Video1 but replace the character with the character Elena/Valentine (@Image1, @Image2, @Image3) and make her wear the outfit of @Image4.",
    "Create me a video same as @Video1 but replace the character with the character Elena/Valentine (@Image1, @Image2, @Image3).", "Written by the script for 6 reels, no model. Open one to read or edit it.", false,
  ]);
  const NOFACE = { ...PREPARED, shared: { ...PREPARED.shared, pics: { ticked: ["b45", "e46"], added: [] } } };
  check("SR4 no face in her pictures: Prepare all, Simple prompts, Run all and Run ticked wait; no row can be ticked or run", [
    SV.bulkViewOf(NOFACE, O).prep.disabled, SV.bulkViewOf(NOFACE, O).simpleDisabled, SV.bulkViewOf(NOFACE, O).footer.main.disabled, SV.bulkViewOf(NOFACE, O).rows.some((r) => r.canTick || r.canRun),
  ], [true, true, true, false]);

  // what the runs send: ▶ = today's single Run for the reel; Run ticked / Run all = ONE batch, each item the reel's FULL inputs
  // (round 12: its own outfit, background and props — the batch already sent them per item: F2, F11, no engine change)
  const body3 = SV.runBodyOf(SV.bulkRunSourceOf(PREPARED, 2, { c: C, clip: "https://storage.realstagram.ai/uploads/u/trim-3.mp4" }), batch);
  const body6 = SV.runBodyOf(SV.bulkRunSourceOf(PREPARED, 5, { c: C, clip: clipOf(...REELS[5]).url }), batch);
  const declared = new Set(WAN_DEF.inputs.map((x) => x.key));
  check("SR4 a reel's run inputs: the clip that goes, characters[0] (refAssets in its places, ITS outfit — none → null), its note as `extra`, `promptOverride` = its prompt as written, `analyze: false`, its settings — every key a declared input of builtin:video (items merge over inputs: no engine change); 8 at once = the engine's cap", [
    body3.ref, body3.body.inputs, body6.body.inputs.characters, [...Object.keys(body3.body.inputs)].filter((k) => !declared.has(k)), SV.BULK_CONCURRENCY === WORKFLOW_LIMITS.maxConcurrency, SV.BULK_COPY.runNote(6),
  ], [
    "builtin:video",
    {
      clip: "https://storage.realstagram.ai/uploads/u/trim-3.mp4", characters: [{ characterId: ELENA, outfitId: OUTFIT.id, refAssets: { face: "f23", body: "b45", expressions: "e46" } }], extra: NOTE, promptOverride: "P3 + by hand",
      resolution: "480p", duration: "auto", analyze: false, ratio: "adaptive", audio: true,
    },
    [{ characterId: ELENA, outfitId: null, refAssets: { face: "f23", body: "b45", expressions: "e46" } }], [], true, "Bulk in the Studio · 6 reels",
  ]);

  // SR5 REPIN (F5): the opened reel's source line drops `Bulk · reel 3 of 7 ·` (`Reel 3 of 7` is the mode row's h1 now)
  check("SR4 the mode row's source line: the table `7 reels from Trending · for Elena/Valentine` (Saved / none); a reel opened `@lena.moves · 0:12 · for Elena/Valentine`", [
    SV.bulkSourceLineOf(PREPARED, null, "Elena/Valentine"), SV.bulkSourceLineOf({ ...PREPARED, src: "saved" }, null, null), SV.bulkSourceLineOf({ ...PREPARED, src: null }, null, "Elena/Valentine"), SV.bulkSourceLineOf(PREPARED, 2, "Elena/Valentine"),
  ], ["7 reels from Trending · for Elena/Valentine", "7 reels from Saved", "7 reels · for Elena/Valentine", "@lena.moves · 0:12 · for Elena/Valentine"]);
  check("SR4 the door's Continue row (round 11 §2.3, unchanged — F10): `Wan 3.0 Prime · Bulk · 7 reels from Trending` / `for Elena/Valentine · 6 prepared, 1 left out, not run`, the first clip's poster; the other states", [
    (({ mode, rest, line, thumb }) => ({ mode, rest, line, thumb }))(DV.continueRowOf("wan", { ...PREPARED, savedAt: NOW }, () => "Elena/Valentine", NOW)!),
    DV.bulkStateWords(SETUP.reels as never), DV.bulkStateWords(RUNNING.reels as never), DV.bulkStateWords(TYPED.reels as never), DV.bulkStateWords(FAILED.reels as never),
    DV.continueRowOf("wan", { ...SETUP, reels: SETUP.reels.map((r) => ({ ...r, prep: { state: "preparing", runId: run(1), model: "wan", steps: [] } })) }, () => null, NOW)?.line,
  ], [
    { mode: "Wan 3.0 Prime", rest: "Bulk · 7 reels from Trending", line: "for Elena/Valentine · 6 prepared, 1 left out, not run", thumb: clipOf(...REELS[0]).poster },
    "not prepared yet", "2 finished, 4 running, 1 left out", "6 written, 1 left out, not run", "1 finished, 1 failed, 4 prepared, 1 left out", "Preparing",
  ]);

  // the store: the view is the bulk's — a change on the left pane goes to the shared inputs, on a reel's screen to its own
  put4(PREPARED, 2);
  St.setNote("Hold the cup in the left hand.");
  const afterReel = T.get().bulk!;
  put4(afterReel as never, null);
  St.setNote("Slower.");
  const afterShared = T.get().bulk!;
  put4(PREPARED, 3);
  St.toggleHerPicture("b45");
  const ticks = T.get().bulk!;
  put4(PREPARED, 5);
  St.setSetting("resolution", "720p");
  const settings5 = T.get().bulk!;
  // SR5 REPIN (round 12's fixtures + F4): reel 3's own outfit rides in its `own`; its pictures changed on its screen after Prepare → it is stale now (Pictures changed); reel 6's `No outfit picture` chip is gone
  check("SR4 the store: a reel's screen writes its own (note, pictures, settings — the others untouched; its pictures changed after Prepare → stale, F4); the left pane writes the shared inputs (the reel keeps its own); the opened reel's view = its effective inputs", [
    afterReel.reels[2].own, afterReel.shared.note, afterShared.shared.note, afterShared.reels[2].own, afterShared.reels.map((r) => SV.bulkEffectiveOf(afterShared, afterShared.reels.indexOf(r)).note),
    ticks.reels[3].own, SV.bulkTagsOf(ticks, 3), SV.bulkStateOf(ticks.reels[3]), settings5.reels[5].own.settings?.resolution, SV.bulkTagsOf(settings5, 5), T.bulkView(PREPARED as never, 2).note, T.bulkView(PREPARED as never, 5).outfit,
  ], [
    { ...worn4(2), note: "Hold the cup in the left hand." }, "", "Slower.", { ...worn4(2), note: "Hold the cup in the left hand." }, ["Slower.", "Slower.", "Hold the cup in the left hand.", "Slower.", "Slower.", "Slower.", "Slower."],
    { pics: { ticked: ["f23", "e46"], added: [] }, ...worn4(3) }, ["Her pictures"], "stale", "720p", ["Settings: 720p"], NOTE, { mode: "none", byHand: null },
  ]);
  put4(PREPARED, null);
  St.bulkSetOut(0, true);
  St.bulkTick(4);
  const outTick = T.get().bulk!;
  St.bulkTickAll([0, 2, 3]);
  const tickAll = T.get().bulk!.reels.map((r) => r.ticked);
  put4(SETUP, null);
  St.bulkSimplePrompts();
  const simple = T.get().bulk!;
  put4(PREPARED, null);
  St.startOver();
  const over = T.get();
  // SR5: `Use them for all 7` is retired (F1) — its case went; the row actions are SR5's below
  check("SR4 the store's bulk actions: × leaves a reel out (unticked) / tick / the header ticks all; Simple prompts writes every reel's (no model); Start over drops the bulk (a single, empty Wan draft)", [
    [outTick.reels[0].out, outTick.reels[4].ticked], tickAll, simple.reels.map((r) => [r.simple, r.prompt.slice(0, 30)]).slice(0, 2),
    [over.bulk, over.view, over.draft.clip, over.draft.characterId, over.draft.prompt],
  ], [
    [true, true], [true, false, true, true, false, false, false], [[true, "Create me a video same as @Vid"], [true, "Create me a video same as @Vid"]], [null, null, null, null, ""],
  ]);

  const rowBulk = renderToStaticMarkup(h(ModeRow4 as never, { path: "wan", source: SV.bulkSourceLineOf(PREPARED, null, "Elena/Valentine"), empty: false, onStartOver: () => {}, tag: DV.MODE_ROW_COPY.bulk } as never));
  RENDERS.push({ name: "bulk mode row", html: rowBulk });
  const pageSrc4 = readFileSync("src/components/studio/StudioPage.tsx", "utf8");
  check("SR4 the mode row (round 11 §1.3, §5.1): `Wan 3.0 Prime · Bulk · 7 reels from Trending · for Elena/Valentine` · Start over; StudioPage mounts the bulk on /studio/wan (the Bulk tag on the table only)", [
    /<h1>Wan 3\.0 Prime<\/h1><span class="sv-tag">Bulk<\/span><span class="src">7 reels from Trending · for Elena\/Valentine<\/span>/.test(rowBulk), /data-start-over/.test(rowBulk),
    /bulk \? <BulkMode phone=\{phone\} path=\{`\/studio\/\$\{path\}`\} search=\{search\} \/>/.test(pageSrc4), /tag=\{bulk && s\.view === null \? MODE_ROW_COPY\.bulk : null\}/.test(pageSrc4),
  ], [true, true, true, true]);
}

// ── SR5 (round 12, 2026-11-05): the left is for all, the reels are big, each row adds its own pictures, back in the mode row ──
section("SR5 Wan 3.0 bulk, round 12: for all (left), the big rows and their References, + Outfit / + Picture / ×, Pictures changed, a reel opened");
{
  const C = C4, O = O4, PREPARED = PREPARED4, SETUP = SETUP4, RUNNING = RUNNING4, DONE = DONE4, NOTE = NOTE4, NOW = NOW4;
  const BG = { id: "bg000000-0000-4000-8000-0000000000c1", url: "https://storage.realstagram.ai/wardrobe/u/backgrounds/park.png", name: "Park at dusk" };
  const CUP = { url: "https://storage.realstagram.ai/wardrobe/u/misc/cup.png", label: "Coffee cup", name: "cup.png" };
  const BAG = { url: "https://storage.realstagram.ai/wardrobe/u/misc/bag.png", label: "Tote bag", name: "bag.png" };

  // F1 the draft: the shared inputs never carry an outfit, a background or props; her ★ default outfit never applies
  const pushed = SV.bulkRediffOf(PREPARED, { ...PREPARED.shared, outfit: { mode: "pick", byHand: FITS4[0]! }, background: BG, props: [CUP] }, C);
  const typed1 = { ...BASE4, reels: BASE4.reels.map((r, i) => (i === 0 ? { ...r, prompt: "x" } : r)) };
  check("SR5 F1: the shared inputs are kept empty of an outfit, a background and props (whatever is handed in; every reel keeps its own); her ★ default outfit is set and never worn — a reel with no outfit of its own sends `outfitId: null`", [
    [pushed.shared.outfit, pushed.shared.background, pushed.shared.props], pushed.reels.map((r) => Object.keys(r.own)), SV.bulkSharedOf({ ...PREPARED.shared, background: BG, props: [CUP] }).props,
    SV.bulkNumberingOf(BASE4, 0, C).outfit, SV.bulkOutfitOf({ mode: null, byHand: null }), SV.bulkOutfitOf({ mode: "pick", byHand: null }), SV.bulkOutfitOf({ mode: "pick", byHand: FITS4[0]! })?.name,
    (SV.runBodyOf(SV.bulkRunSourceOf(typed1, 0, { c: C, clip: clipOf4(...REELS4[0]).url }), "x").body.inputs.characters as { outfitId: string | null }[])[0].outfitId,
  ], [
    [{ mode: "none", byHand: null }, null, []], [["outfit"], ["outfit"], ["outfit", "note"], ["outfit"], ["outfit"], [], ["outfit"]], [],
    null, null, null, "Grey hoodie, black shorts", null,
  ]);
  // a bulk saved in round 11: her ★ default as the shared outfit, a shared background and props; a reel's own "none" outfit / no background / no props
  const V1 = {
    ...PREPARED, shared: { ...PREPARED.shared, outfit: { mode: null, byHand: null }, background: BG, props: [CUP] },
    reels: PREPARED.reels.map((r, i) => ({ ...r, own: i === 0 ? { outfit: { mode: "none", byHand: null }, background: null, props: [] } : i === 1 ? { outfit: { mode: "pick", byHand: null } } : i === 2 ? { outfit: { mode: "pick", byHand: FITS4[2]! }, note: NOTE, props: [BAG] } : {} })),
  } as unknown as SR4Bulk;
  const V2 = SV.bulkRound12Of(V1);
  check("SR5 F1 a bulk saved before round 12, read now: its shared outfit, background and props dropped; each reel's own kept — an own no-outfit / no background / no props is as for all now (the key goes)", [
    [V2.shared.outfit, V2.shared.background, V2.shared.props], V2.reels.slice(0, 4).map((r) => r.own), V2.reels[3] === V1.reels[3],
  ], [[{ mode: "none", byHand: null }, null, []], [{}, {}, { outfit: { mode: "pick", byHand: FITS4[2] }, note: NOTE, props: [BAG] }, {}], true]);

  // §2.3 References: her pictures (for all) ∣ this reel (its outfit, background, props); the tokens as the job numbers them (F2)
  const RICH = { ...PREPARED, shared: { ...PREPARED.shared, pics: { ticked: ["f23", "b45", "e46", "xs"], added: [] } }, reels: PREPARED.reels.map((r, i) => (i === 0 ? { ...r, own: { ...r.own, background: BG, props: [CUP] } } : r)) };
  const g0 = SV.bulkRefGroupsOf(RICH, 0, C);
  const g5 = SV.bulkRefGroupsOf(PREPARED, 5, C);
  const gOwn = SV.bulkRefGroupsOf({ ...PREPARED, reels: PREPARED.reels.map((r, i) => (i === 3 ? { ...r, own: { ...r.own, pics: { ticked: ["f23", "e46"], added: [] } } } : r)) }, 3, C);
  check("SR5 §2.3 References (F2): `Her pictures · for all` — the places, then her extras (@Image1 @Image2 @Image3 @Image6 when the reel has an outfit and a background); `This reel · only here` — its outfit @Image4, its background @Image5, its props @Image7; each title and ×; the room the 6 leave", [
    g0.hers.map((t) => [t.tok, t.label, t.title, t.remove]), g0.mine.map((t) => [t.key, t.tok, t.label, t.title, t.remove]), [g0.room, g0.outfit],
    [g5.hers.map((t) => t.tok), g5.mine, g5.room, g5.outfit], gOwn.hers.map((t) => t.title),
  ], [
    [["@Image1", "Face", "@Image1 · Face · from the left, in every reel", null], ["@Image2", "Body", "@Image2 · Body · from the left, in every reel", null], ["@Image3", "Expressions", "@Image3 · Expressions · from the left, in every reel", null], ["@Image6", "Selfie · extra", "@Image6 · Selfie · extra · from the left, in every reel", null]],
    [
      ["outfit", "@Image4", "Outfit", "@Image4 · Outfit · Grey hoodie, black shorts · this reel only", { key: "outfit", label: "Take the outfit off reel 1" }],
      ["bg", "@Image5", "Background", "@Image5 · Background · Park at dusk · this reel only", { key: "bg", label: "Take the background off reel 1" }],
      ["prop:0", "@Image7", "Coffee cup", "@Image7 · Coffee cup · this reel only", { key: "prop:0", label: "Take Coffee cup off reel 1" }],
    ],
    [4, true],
    [["@Image1", "@Image2", "@Image3"], [], 6, false], ["@Image1 · Face · this reel only", "@Image2 · Expressions · this reel only"],
  ]);
  const vP = SV.bulkViewOf(PREPARED, O);
  const vR = SV.bulkViewOf(RUNNING, O);
  const vD = SV.bulkViewOf(DONE, O);
  const vS = SV.bulkViewOf(SETUP, O);
  const PREPPING = { ...PREPARED, reels: PREPARED.reels.map((r, i) => (i === 0 ? { ...r, prepared: null, prompt: "", prep: { state: "preparing" as const, runId: run4(1), model: "wan" as const, steps: [] } } : r)) };
  const FULL = { ...PREPARED, reels: PREPARED.reels.map((r, i) => (i === 0 ? { ...r, own: { ...r.own, props: [CUP, BAG, CUP, BAG, CUP, BAG] } } : r)) };
  check("SR5 §2.3 + F3 `+ Outfit` (no outfit yet) / `+ Picture` (room left) and the ×: on a reel that can change — never while it prepares, runs or has run, nor left out; `+ Picture` gone when the 6 are full", [
    vS.rows.map((r) => [r.askOutfit, r.askPicture, r.editable]), vP.rows.map((r) => r.askOutfit), SV.bulkViewOf(PREPPING, O).rows[0].editable, vR.rows.map((r) => r.editable), vD.rows[1].editable,
    SV.bulkViewOf(FULL, O).rows[0].askPicture, SV.bulkViewOf(FULL, O).rows[0].mine.length,
  ], [
    [[false, true, true], [false, true, true], [false, true, true], [true, true, true], [true, true, true], [true, true, true], [true, true, true]],
    [false, false, false, false, false, true, false], false, [false, false, false, false, false, false, false], false, false, 7,
  ]);
  // her version's slot (§2.3's table, F7) and the original's chrome
  const slots = (v: ReturnType<typeof SV.bulkViewOf>) => v.rows.map((r) => [r.slot.kind, r.slot.spin, r.slot.t1, r.slot.t2]);
  check("SR5 §2.3 her version's slot, state by state: not prepared `Her version` / `lands here after Run`; preparing (spinner) `Preparing` / `writing its prompt`; prepared or written `ready to run`; running (spinner) `Running` / `0:33 · about 3 min`; finished her video (the original's chrome, its seconds used); left out `Left out`", [
    slots(vS)[0], SV.bulkViewOf(PREPPING, O).rows[0].slot, slots(vP).slice(0, 3), slots(vR).slice(0, 4), [vD.rows[0].slot.kind, vD.rows[0].slot.video, vD.rows[0].slot.poster, vD.rows[0].used, vD.rows[6].used],
    SV.bulkViewOf({ ...DONE, reels: DONE.reels.map((r, i) => (i === 0 ? { ...r, run: { ...r.run!, video: null } } : r)) }, O).rows[0].slot.kind,
  ], [
    ["dash", false, "Her version", "lands here after Run"], { kind: "dash", spin: true, t1: "Preparing", t2: "writing its prompt", video: null, poster: null },
    [["dash", false, "Her version", "ready to run"], ["dash", false, "Left out", ""], ["dash", false, "Her version", "ready to run"]],
    [["video", false, "Her version", ""], ["dash", false, "Left out", ""], ["video", false, "Her version", ""], ["dash", true, "Running", "0:33 · about 3 min"]],
    ["video", `https://storage.realstagram.ai/workflows/u/${child4(0)}/output_0.mp4`, `https://storage.realstagram.ai/workflows/u/${child4(0)}/output_0.mp4.poster.jpg`, "0:11", "0:14"], "stub",
  ]);
  check("SR5 §2.3 the original: its whole length on the gradient (`0:16`), the 2 px used bar over 14 s (14 / 16 = 87.5 %), `· trimmed to its first 14 s` on line 1; a reel within 14 s: 100 %, no bar", [
    [vS.rows[6].clipLen, vS.rows[6].usedPct, vS.rows[6].trim, vS.rows[6].used], [vS.rows[0].clipLen, vS.rows[0].usedPct, vS.rows[0].trim], SV.BULK_COPY.trimmed,
  ], [["0:16", 87.5, true, "0:14"], ["0:11", 100, false], "· trimmed to its first 14 s"]);

  // F4 Pictures changed: a reel's pictures changed after its prompt was written
  const c4 = C;
  const st1 = SV.bulkStaleOf(PREPARED, { ...PREPARED, reels: PREPARED.reels.map((r, i) => (i === 0 ? { ...r, own: {} } : i === 4 ? { ...r, own: { ...r.own, props: [CUP] } } : i === 5 ? { ...r, own: { note: "Slow." } } : r)) }, c4);
  const s0 = st1.bulk.reels[0];
  const left = SV.bulkStaleOf(PREPARED, { ...PREPARED, shared: { ...PREPARED.shared, pics: { ticked: ["f23", "e46"], added: [] } } }, c4);
  const TY = { ...SETUP, reels: SETUP.reels.map((r, i) => (i < 2 ? { ...r, prompt: `S${i}`, simple: true } : r)) };
  const tyS = SV.bulkStaleOf(TY, { ...TY, reels: TY.reels.map((r, i) => (i < 4 ? { ...r, own: {} } : r)) }, c4);
  const runS = SV.bulkStaleOf(RUNNING, { ...RUNNING, reels: RUNNING.reels.map((r) => ({ ...r, own: {} })) }, c4);
  check("SR5 F4 a reel prepared or written whose outfit / background / props change goes stale — its paused prepared run cancelled, `prepared` → null, `simple` → false, unticked, its prompt KEPT; her pictures changed on the left: every such reel; a note change, a reel with no prompt yet, a running or finished reel: nothing; nothing moved → the same object", [
    st1.cancel, [s0.stale, s0.prepared, s0.prompt, s0.simple, s0.ticked], st1.bulk.reels.map((r) => !!r.stale), st1.bulk.reels[4].prepared, left.cancel.length, left.bulk.reels.map((r) => !!r.stale),
    tyS.cancel, tyS.bulk.reels.map((r) => [!!r.stale, r.simple, r.prompt]), runS.bulk === RUNNING || runS.bulk.reels.every((r) => !r.stale), SV.bulkStaleOf(PREPARED, PREPARED, c4).bulk === PREPARED,
  ], [
    [run4(1), run4(5)], [true, null, "P1", false, false], [true, false, false, false, true, false, false], null, 6, [true, false, true, true, true, true, true],
    [], [[true, false, "S0"], [true, false, "S1"], [false, false, ""], [false, false, ""], [false, false, ""], [false, false, ""], [false, false, ""]], true, true,
  ]);
  const STALE = st1.bulk;
  const vX = SV.bulkViewOf(STALE, O);
  check("SR5 F4 the stale row: `Pictures changed` (ink, no check, its title), her version `lands here after Run`, no tick, no ▶; Run all waits while any reel is stale; Prepare all and Simple prompts take it (≈ $0.06 for the 6 in)", [
    [vX.rows[0].state, vX.rows[0].status, vX.rows[0].tone, vX.rows[0].check, vX.rows[0].title, vX.rows[0].sub], [vX.rows[0].slot.t1, vX.rows[0].slot.t2], [vX.rows[0].canTick, vX.rows[0].canRun, vX.rows[0].ticked],
    [vX.footer.main.label, vX.footer.main.disabled], [vX.prep.label, vX.prep.price, vX.prep.disabled, vX.simpleDisabled], vX.status.text,
  ], [
    ["stale", "Pictures changed", "ink", false, "Its pictures changed since the prompt was written. Prepare all, or Simple prompts, writes it again.", ""], ["Her version", "lands here after Run"], [false, false, false],
    ["Run all 6", true], ["Prepare all again", "≈ $0.06", false, false], "Prepared 4 with Wan 3.0 Prime · $0.020 · 1 prompt edited by hand · run them all, the ticked ones, or one with its ▶",
  ]);
  const wrote = (f: (r: SR4Bulk["reels"][number]) => SR4Bulk["reels"][number]) => SV.bulkStaleOf(STALE, { ...STALE, reels: STALE.reels.map((r, i) => (i === 0 ? f(r) : r)) }, c4).bulk.reels[0];
  check("SR5 F4 written again → not stale: its prompt edited by hand on its screen, Simple prompts, a preparation, a run on its screen; a picture change alone keeps it stale", [
    [wrote((r) => ({ ...r, prompt: "P1 fixed" })).stale, SV.bulkStateOf(wrote((r) => ({ ...r, prompt: "P1 fixed" })))], wrote((r) => ({ ...r, prompt: "S", simple: true })).stale,
    wrote((r) => ({ ...r, prep: { state: "preparing", runId: run4(1), model: "wan", steps: [] } })).stale, wrote((r) => ({ ...r, run: ran4(0, 0, "running") })).stale, wrote((r) => ({ ...r, own: worn4(1) })).stale,
  ], [[false, "typed"], false, false, false, true]);

  // F3 the store's row actions: × on its outfit / its other pictures patch THAT reel (never the view on screen); the reel goes stale
  put4(PREPARED, 2);
  St.bulkRemoveOutfit(0);
  const xo = T.get();
  put4({ ...PREPARED, reels: PREPARED.reels.map((r, i) => (i === 4 ? { ...r, own: { ...r.own, background: BG, props: [CUP, BAG] } } : r)) } as never, null);
  St.bulkRemovePicture(4, "prop:0");
  St.bulkRemovePicture(4, "bg");
  const xp = T.get().bulk!;
  put4(RUNNING, null);
  St.bulkRemoveOutfit(3);
  const xr = T.get().bulk!;
  check("SR5 F3 the row's ×: the outfit off reel 1 (as for all again — no outfit; it goes stale, its paused run cancelled) while reel 3 is on screen (its view untouched); a prop, then the background off reel 5; refused on a running reel", [
    [xo.bulk!.reels[0].own, SV.bulkStateOf(xo.bulk!.reels[0]), xo.view, xo.draft.note, xo.draft.outfit], [xp.reels[4].own.props, xp.reels[4].own.background, SV.bulkStateOf(xp.reels[4])], xr.reels[3].own,
  ], [[{}, "stale", 2, NOTE, worn4(2).outfit], [[BAG], undefined, "stale"], worn4(3)]);

  // F5 a reel opened: the mode row's way back and way through
  const nav = SV.bulkReelNavOf(PREPARED, 2);
  const ONE_IN = { ...PREPARED, reels: PREPARED.reels.map((r, i) => ({ ...r, out: i !== 4 })) };
  check("SR5 F5 the mode row of a reel opened: `Reel 3 of 7`, `Back to the bulk, all 7 reels`; ‹ › name where they go and skip the left-out reel 2 (‹ from reel 3 = reel 1), round the ends (‹ from reel 1 = reel 7, › from reel 7 = reel 1); no other reel in → none", [
    nav, [SV.bulkReelNavOf(PREPARED, 0).prev, SV.bulkReelNavOf(PREPARED, 6).next], [SV.bulkReelNavOf(ONE_IN, 4).prev, SV.bulkReelNavOf(ONE_IN, 4).next], SV.BULK_COPY.back("Wan 3.0 Prime"),
  ], [
    { title: "Reel 3 of 7", backTip: "Back to the bulk, all 7 reels", prev: { i: 0, label: "Reel 1 of 7" }, next: { i: 3, label: "Reel 4 of 7" } }, [{ i: 6, label: "Reel 7 of 7" }, { i: 0, label: "Reel 1 of 7" }], [null, null], "Wan 3.0 Prime bulk",
  ]);
  const at = (i: number | null) => SV.bulkOpenHref("/studio/wan", `reels=-100%3A1&for=${ELENA}&src=trending&open=3`, i);
  const REEL = { back: { href: at(null), label: SV.BULK_COPY.back("Wan 3.0 Prime"), title: nav.backTip }, title: nav.title, prev: { href: at(0), label: nav.prev!.label }, next: { href: at(3), label: nav.next!.label } };
  const rowReel = renderToStaticMarkup(h(ModeRow4 as never, { path: "wan", source: SV.bulkSourceLineOf(PREPARED, 2, "Elena/Valentine"), empty: false, onStartOver: () => {}, tag: null, reel: REEL } as never));
  RENDERS.push({ name: "bulk reel mode row", html: rowReel });
  const strip = phoneStripOf4("wan", false, () => {}, REEL);
  check("SR5 F5 the mode row rendered: `‹ Wan 3.0 Prime bulk` (to the table, its title) · `Reel 3 of 7` (the h1, tabular) · `@lena.moves · 0:12 · for Elena/Valentine` · `Changes here are for this reel only` · ‹ › (replace, labelled) — no Start over, no Bulk tag; the phone's pushed strip: `Reel 3 of 7`, Back → the table, ‹ › as its actions", [
    new RegExp(`class="sv-back" title="Back to the bulk, all 7 reels" data-back="bulk" href="/studio/wan\\?reels=-100%3A1&amp;for=${ELENA}&amp;src=trending">.*Wan 3\\.0 Prime bulk</a>`).test(rowReel),
    /<h1 class="tn">Reel 3 of 7<\/h1><span class="src">@lena\.moves · 0:12 · for Elena\/Valentine<\/span>/.test(rowReel), text(rowReel).includes("Changes here are for this reel only"),
    [...rowReel.matchAll(/class="sv-nav" aria-label="([^"]+)" title="\1" data-reel-(prev|next)/g)].map((m) => [m[2], m[1]]), /data-start-over|sv-tag/.test(rowReel),
    [strip.title, strip.back, strip.tab, !!strip.actions],
  ], [true, true, true, [["prev", "Reel 1 of 7"], ["next", "Reel 4 of 7"]], false, ["Reel 3 of 7", at(null), true, true]]);

  // the renders (desktop: set up, prepared, running, finished, a stale row; the phone; a reel opened)
  const rS = renderBulk4("bulk set up", SETUP, null);
  // SR6 REPIN (BRIEF-SR6 "The bulk", "Her pictures"): the band `For all 7 reels` alone (was + `Her pictures, the note and the
  // settings go to every reel. …`); no `Her page` (was the ↗ icon button `Open her page`); no line under the grid (was `Ticked
  // ones go to every reel, …`); the length line is the Settings header's title (was drawn under the settings — the rule)
  check("SR5 §2.1 the left pane rendered (SR6): `For all 7 reels` alone; her grid with no `Her page`, the add tile's title, no line under it; NO Outfit, Background or Props; the note `For every reel. Optional`; the 4 settings, the length line their header's title", [
    /<section class="bk-forall" data-for-all="7"><span class="t">For all 7 reels<\/span><\/section>/.test(rS) && !text(rS).includes(SV.BULK_COPY.forAllLine),
    !/data-her-page|Her page|Open her page/.test(rS), /title="Add a picture of her · Library or Upload" data-her-library/.test(rS),
    !/data-her-line=/.test(rS) && !text(rS).includes(SV.BULK_COPY.herLine), [/data-section="outfit"/.test(rS), /class="sv-sec bp"|data-section="bg"|BackgroundEach/.test(text(rS)) || /class="bp-row"/.test(rS)],
    /placeholder="For every reel\. Optional"/.test(rS), [...rS.matchAll(/data-setting="(\w+)"/g)].map((m) => m[1]),
    /<span class="sv-hd" title="Length is each reel’s own, up to 14 s\. A longer reel is trimmed to its first 14 s, as a copy\.">Settings<\/span>/.test(rS) && !text(rS).includes(SV.BULK_COPY.settingsLine),
  ], [true, true, true, true, [false, false], true, ["resolution", "audio", "ratio", "seed"], true]);
  check("SR5 §2.2 + §2.3 the right pane rendered (01): the select-all box left of `Reels`, no column header row; 7 rows of 16 · 168 · 168 · 1fr · auto (SR7; was 112) — 7 originals (`Original`, the length, one used bar), 7 dashed slots; References: 21 of hers, 3 outfits, 4 `+ Outfit`, 7 `+ Picture`; ▶ none; Open › 7; × 7", [
    /<div class="bk-hd"><button type="button" role="checkbox" aria-checked="false" aria-label="Select every reel" title="Select every reel" aria-disabled="true" class="bk-cb" data-tick-all="1"><\/button><span class="t">Reels<\/span><span class="c">7 in<\/span>/.test(rS), /bk-cols/.test(rS),
    count(rS, /role="listitem" class="bk-row/), count(rS, /class="bk-vid" title="The original · hover plays it with sound"/), count(rS, /<span class="chip">Original<\/span>/), count(rS, /class="bar"/), count(rS, /class="bk-slot" data-slot=/),
    count(rS, /class="bk-ref" title="@Image\d · [^"]+ · from the left, in every reel"/), count(rS, /class="bk-ref mine"/), count(rS, /data-add-outfit=/), count(rS, /data-add-picture=/), count(rS, /data-remove="outfit"/),
    count(rS, /data-run-one=/), count(rS, /data-open-reel=/), count(rS, /data-leave=/), /<span class="grad">.*?0:16<\/span>/.test(rS),
    // SR6 REPIN (BRIEF-SR6 "The bulk"): set up, the status line says nothing — Open the workflow alone (was `Add each reel’s
    // outfit and pictures on its row · 3 of 7 have an outfit. Prepare all writes …`)
    /data-bulk-status="setup"><span class="w"><\/span><a class="ul"[^>]*data-open-workflow="true"[^>]*>Open the workflow<\/a><\/div>/.test(rS) && !text(rS).includes("have an outfit"),
  ], [true, false, 7, 7, 7, 1, 7, 21, 3, 4, 7, 3, 0, 7, 7, true, true]);
  // SR6 REPIN (BRIEF-SR6 "The bulk"): the groups read `For all` ∣ `This reel`, the old words their titles (were `Her pictures ·
  // for all` ∣ `This reel · only here` drawn); no name under a tile (was `Outfit` — the title says it); the add tiles `+ Outfit`
  // / `+ Picture` with no word under them (were `none yet` / `any other`)
  check("SR5 §2.3 the groups' words and a tile (01; SR6): `For all` ∣ `This reel` (titled `Her pictures · for all` ∣ `This reel · only here`); the outfit's tile white with its token, no name under it (its title), its × `Take the outfit off reel 1`; `+ Outfit` (its title); `+ Picture` (its title); line 1 `1 @lena.moves 0:11 · ≈ $0.67 | Not prepared`", [
    count(rS, /<span class="gl" title="Her pictures · for all">For all<\/span>/), count(rS, /<span class="gl" title="This reel · only here">This reel<\/span>/),
    /<span class="bk-ref mine" title="@Image4 · Outfit · Grey hoodie, black shorts · this reel only" data-ref="outfit"><span class="pic"><img[^>]*><span class="tok">@Image4<\/span><button type="button" class="x" aria-label="Take the outfit off reel 1" title="Take the outfit off reel 1" data-remove="outfit"><svg[^>]*>[\s\S]*?<\/svg><\/button><\/span><\/span>/.test(rS) && !/class="lb"/.test(rS),
    /title="An outfit for this reel · Library or Upload" data-add-outfit="4"><span class="tile"><svg[^>]*><path[^>]*><\/path><\/svg>Outfit<\/span><\/button>/.test(rS),
    /title="A prop, a background, any picture for this reel · Library or Upload" data-add-picture="1"><span class="tile"><svg[^>]*><path[^>]*><\/path><\/svg>Picture<\/span><\/button>/.test(rS),
    text(rS.match(/<span class="l1 fade">.*?<\/span><\/span><\/span>/)?.[0] ?? ""),
  ], [7, 7, true, true, true, "1@lena.moves0:11 · ≈ $0.67Not prepared"]);
  const rP = renderBulk4("bulk prepared", PREPARED, null);
  check("SR5 the table rendered (02): the header box mixed; 2 rows ticked; ✓ `Prepared run 5e41`; reel 2 left out (its line, `Put back`, no references); reel 6 `+ Outfit`; the chips; ▶ 6 (`Run just this reel · ≈ $0.73`), Open › 6, × 6; Run 2 ticked and Run all 6", [
    /role="checkbox" aria-checked="mixed" aria-label="Select every reel"/.test(rP), count(rP, /class="bk-row on"/), /<span class="w">Prepared<\/span><span class="s">run 5e41<\/span>/.test(rP),
    /class="bk-row out" data-reel="2"/.test(rP) && /<span class="outl">Left out of this bulk\. Nothing is prepared or run for it\.<\/span>/.test(rP), count(rP, /class="outl"/), count(rP, /data-put-back=/), count(rP, /data-add-outfit=/), /data-add-outfit="6"/.test(rP),
    count(rP, /class="tag"/), /<span class="tag" title="Note: Same walk\. Swap the ball for a coffee cup\.">/.test(rP), count(rP, /data-run-one=/), count(rP, /data-open-reel=/), count(rP, /data-leave=/), /aria-label="Run just this reel · ≈ \$0\.73"/.test(rP),
    /data-run-ticked="true">.*Run 2 ticked<span class="p">≈ \$1\.29<\/span>/.test(rP), /data-bulk-main="run">.*Run all 6<span class="p">≈ \$4\.35<\/span>/.test(rP),
  ], [true, 2, true, true, 1, 1, 1, true, 2, true, 6, 6, 6, true, true, true]);
  const rR = renderBulk4("bulk running", RUNNING, null);
  const rD = renderBulk4("bulk finished", DONE, null);
  check("SR5 running and finished rendered (03, 04): her version's video in the original's chrome (`Her version`, its seconds used) on the finished rows, the spinner slot `Running` / `0:33 · about 3 min` on the running ones; no × and no + on a run reel; Download 6", [
    count(rR, /class="bk-vid her" title="Her version · hover plays it with sound"/), count(rR, /<span class="chip">Her version<\/span>/), count(rR, /class="bk-slot" data-slot="running"><span class="sv-spin" aria-hidden="true"><\/span><span class="t1">Running<\/span><span class="t2">0:33 · about 3 min<\/span>/),
    count(rR, /data-remove=|data-add-outfit=|data-add-picture=/), count(rD, /class="bk-vid her"/), /<span class="w">Finished<\/span><span class="s">run 7a14<\/span>/.test(rD), /data-bulk-main="download">.*Download 6/.test(rD),
  ], [2, 2, 4, 0, 6, true, true]);
  const rX = renderBulk4("bulk pictures changed", STALE, null);
  check("SR5 F4 a stale row rendered: `Pictures changed` with its title, no check, no ▶; Run all 6 disabled", [
    /<span class="bk-sti ink" title="Its pictures changed since the prompt was written\. Prepare all, or Simple prompts, writes it again\." data-state="stale"><span class="w">Pictures changed<\/span><\/span>/.test(rX),
    /data-run-one="1"/.test(rX), /aria-disabled="true" title="Runs every reel[^"]*" data-bulk-main="run">.*Run all 6/.test(rX),
  ], [true, false, true]);
  const rPh = renderBulk4("bulk phone", PREPARED, null, true);
  check("SR5 F9 the phone: tabs Inputs ∣ Reels; round 11's rows = clip · name and price · status · Open (no References, no chips, no + — on the reel's own screen); the 72 px action bar (Prepare all · Simple · Run all 6)", [
    [...rPh.matchAll(/role="tab" aria-selected="(\w+)"[^>]*data-pane="(\w+)"/g)].map((m) => [m[2], m[1]]), count(rPh, /class="bk-prow( out)?"/), count(rPh, /class="bk-ref|data-add-|class="tag"/), count(rPh, /data-open-reel="/),
    /data-action-bar="true".*data-prepare-all="true".*data-simple-prompts="true".*data-bulk-main="run"/.test(rPh), text(rPh).includes("Run all 6≈ $4.35"),
  ], [[["inputs", "false"], ["reels", "true"]], 7, 0, 6, true, true]);
  const rO = renderBulk4("bulk reel opened", PREPARED, 2);
  const rO6 = renderBulk4("bulk reel 6 opened", PREPARED, 5);
  check("SR5 F6 a reel opened (05): the single Wan screen, NO band; its outfit row = its own (`White crewneck, black biker shorts`, not `★ her default` though it is her ★ default's picture); its own note tagged `Only this reel` (the only tag); reel 6: `No outfit picture` + Library, no tag; Background / Props its own", [
    // SR6 REPIN (BRIEF-SR6 "Outfit / Background / Props rows"): its outfit's name is the picture's title (was drawn)
    /data-studio="video"/.test(rO), /bk-band|data-bulk-band|All 7 reels|Use them for all/.test(rO), /data-outfit="picked"/.test(rO) && /class="or-pic on" title="White crewneck, black biker shorts · Chosen by hand in the Library\."/.test(rO) && !text(rO).includes("★ her default"),
    count(rO, /data-only-this-reel=/), /<span class="sv-own" data-only-this-reel="note">Only this reel<\/span>/.test(rO), /value="Same walk\. Swap the ball for a coffee cup\."/.test(rO),
    /data-outfit="none"/.test(rO6), count(rO6, /data-only-this-reel=/), SV.bulkOwnFlagsOf(PREPARED, 2), SV.bulkOwnFlagsOf(PREPARED, 5),
  ], [true, false, true, 1, true, true, true, 0, { pics: false, note: true }, { pics: false, note: false }]);
  const files = ["src/components/studio/bulk/BulkBand.tsx"].filter((f) => existsSync(f));
  const css5 = readFileSync("src/components/studio/studio.css", "utf8");
  check("SR5 the retired: BulkBand.tsx gone; no `Use them for all`, `As for all`, `No outfit picture for this reel`, column headers in BULK_COPY; the bulk CSS without the band or the 80-high row", [
    files, /Use them for all|As for all|No outfit picture for this reel|colRefs|bulkBandOf|bulkUseForAll/.test(JSON.stringify(Object.keys(SV.BULK_COPY)) + Object.values(SV.BULK_COPY).map(String).join(" ") + Object.keys(SV).join(" ")),
    // SR7 REPIN (BRIEF-SR7 "The bulk's rows"): the row 16 · 168 · 168 · 1fr · auto (was 16 · 112 · 112), the same gaps and padding
    /\.bk-band|\.bk-cols/.test(css5), /grid-template-columns:16px 168px 168px minmax\(0,1fr\) auto;column-gap:14px;align-items:start;padding:14px 16px/.test(css5),
  ], [[], false, false, true]);
  void NOW;
}

// ── SR6 (2026-11-05): the Studio says less (opus5-changes/2026-11-05-wan-bulk-round-12/BRIEF-SR6-less-text.md; Daniel: "remove
// her page … there's a lot of text … titles of images, 'Katzu face cropped', why do we need to show this … it should be
// intuitive what goes where"). A word that NAMES what a picture shows or EXPLAINS a control is not drawn (most of them a
// title / aria-label now); states, prices, actions, the inputs the model reads and the counts one acts on stay. The older
// checks it changed are marked "SR6 REPIN" in place.
section("SR6 the Studio says less: the single Wan screen, Seedance, the bulk, a reel opened, the phone");
{
  // nowhere on Wan's screens: `Her page`, a name line under a tile, the line under her grid, the words under the add tiles
  const SAID = /Her page|data-her-page|class="lb"|data-her-line="in"|class="sub"|class="q"/;
  const grid6 = SV.herGridOf(ELENA_C as never);
  state({ clip: clip(12), prompt: "P" });
  const one = render("SR6 wan");
  const ins = one.slice(one.indexOf('aria-label="Inputs"'), one.indexOf('aria-label="Prompt"'));
  check("SR6 the single Wan screen: no `Her page`, no name under a tile, `Her pictures` alone; a ticked tile's aria-label = its label · its token, its title = herGridOf's (the name, the label, ★ her default)", [
    SAID.test(one), /<div class="hp-hd"><span class="c">Her pictures<\/span><\/div>/.test(one),
    [...one.matchAll(/role="checkbox" aria-checked="true" aria-label="([^"]+)" title="([^"]*)"/g)].map((m) => [m[1], m[2]]),
  ], [false, true, grid6.filter((t) => ["f23", "b45", "e46"].includes(t.key)).map((t, i) => [`${t.label} · @Image${i + 1}`, t.title])]);
  check("SR6 the clip: its tile, `@lena.moves`, Change — no `From Trending · Instagram · 0:12`, no `All 12 s go in…`; over 14 s the trimmed line stays (ink — the price depends on it)", [
    /<div class="meta"><span class="h">@lena\.moves<\/span><\/div>/.test(ins), /data-change-clip="true">Change<svg/.test(ins), /From Trending|Instagram|go in\./.test(text(ins)),
    (() => { state({ clip: clip(42) }); const o = render("SR6 wan over 14 s"); return /<span class="h">@lena\.moves<\/span><span class="tr ink">The clip was trimmed to its first 14 s, as a copy\. The original stays as it is\.<\/span><\/div>/.test(o); })(),
  ], [true, true, false, true]);
  check("SR6 the prompt pane and the footer: the header `Prompt` + Simple prompt + Prepare (no count); `480p · 12 s · on your key` titled with the arithmetic, Run ≈ $0.73; a quoted price keeps its word; no clip → the price's state line as before", [
    /<div class="sv-phd"><span class="t">Prompt<\/span><span class="sp"><\/span><button/.test(one),
    /<span class="sv-price" title="480p · 12 s × \$0\.0612 · on your key">480p · 12 s · on your key<\/span>/.test(one), /data-run="true">[\s\S]*?Run<span class="p">≈ \$0\.73<\/span>/.test(one),
    SV.STUDIO_COPY.priceShort("720p", 10, true), (() => { state({ clip: null }); return text(render("SR6 wan no clip")).includes("Pick a clip to see the price."); })(),
  ], [true, true, true, "720p · 10 s · quoted on your key", true]);
  check("SR6 the before line: gone with a clip; with no clip `Pick a clip first. …` stays (a first-use state, not in SR6's list)", [
    text(one).includes(SV.STUDIO_COPY.before), (() => { state({ clip: null }); return text(render("SR6 wan no clip 2")).includes(SV.STUDIO_COPY.beforeNoClip); })(),
  ], [false, true]);
  // Seedance draws the same VideoMode: the shared cuts; its Extras line keeps its `Her page` link (a Seedance-only row — the
  // brief's "Not touched")
  state({ model: "seedance", clip: clip(12), prompt: "P" });
  const sd6 = render("SR6 seedance");
  check("SR6 Seedance: the clip without its meta line, `Stage` alone, no session strip, the price line `720p · 12 s · on your key` (the estimate in its title); its Extras' `Her page` link stays", [
    /From Trending|go in\./.test(text(sd6.slice(sd6.indexOf('aria-label="Inputs"'), sd6.indexOf('aria-label="Prompt"')))), /<div class="sv-shd"><span class="t">Stage<\/span><\/div>/.test(sd6), /data-session=/.test(sd6),
    (sd6.match(/<span class="sv-price" title="([^"]+)">([^<]+)<\/span>/) ?? []).slice(1), /data-extras-none="true">[\s\S]*?Her page<\/a>/.test(sd6),
  ], [false, true, false, [`${SV.DEFAULT_SETTINGS.seedance.resolution} · 12 s × ${SV.rateText(SV.FALLBACK_RATE.seedance[SV.DEFAULT_SETTINGS.seedance.resolution], true)} · on your key`, `${SV.DEFAULT_SETTINGS.seedance.resolution} · 12 s · on your key`], true]);
  // the phone: the same cuts (the Inputs tab; the stage's dashed card is pinned pure — its words are its title)
  state({ clip: clip(12), prompt: "P" });
  const ph6 = render("SR6 wan phone", true);
  check("SR6 the phone (Inputs): no `Her page`, no names, `Her pictures` alone, the clip `@lena.moves` + Change only", [
    SAID.test(ph6), /<span class="c">Her pictures<\/span>/.test(ph6), /<div class="meta"><span class="h">@lena\.moves<\/span><button type="button" class="sv-ol sv-change" data-change-clip="true">Change<\/button><\/div>/.test(ph6),
  ], [false, true, true]);
  // the bulk: set up, prepared, a reel opened, the phone
  const b6 = renderBulk4("SR6 bulk set up", SETUP4, null);
  const p6 = renderBulk4("SR6 bulk prepared", PREPARED4, null);
  const o6 = renderBulk4("SR6 bulk reel opened", PREPARED4, 2);
  const ph6b = renderBulk4("SR6 bulk phone", PREPARED4, null, true);
  check("SR6 the bulk: no `Her page`, no name under a tile, no word under an add tile, no line under her grid — set up, prepared and a reel opened; the footer `7 reels · 83 s · on your key` / `6 reels · 71 s · on your key` (desktop and the phone); a status line that is a state stays (`Prepared 6 …`)", [
    [SAID.test(b6), SAID.test(p6), SAID.test(o6), SAID.test(ph6b)],
    [(b6.match(/<span class="pr">([^<]+)<\/span>/) ?? [])[1], (p6.match(/<span class="pr">([^<]+)<\/span>/) ?? [])[1], (ph6b.match(/<span class="bk-pprice">([^<]+)<\/span>/) ?? [])[1]],
    text(p6).includes("Prepared 6 with Wan 3.0 Prime"),
  ], [[false, false, false, false], ["7 reels · 83 s · on your key", "6 reels · 71 s · on your key", "6 reels · 71 s · on your key"], true]);
  const css6 = readFileSync("src/components/studio/studio.css", "utf8");
  check("SR6 the files: HerPictures has no `Her page` (no Link, no pageTip / line / herPageHref); BulkMode passes neither; the CSS of the removed words is gone (.hp-page, .hp-t .lb, .bk-ref .lb, .bk-add .sub, .bk-forall .l, .or-row .tx .m, .gl .q)", [
    /next\/link|pageTip|herPageHref|\bline\b\??:/.test(readFileSync("src/components/studio/inputs/HerPictures.tsx", "utf8")), /pageTip=|line=\{BULK_COPY/.test(readFileSync("src/components/studio/bulk/BulkMode.tsx", "utf8")),
    /\.hp-page|\.hp-t \.lb|\.bk-ref \.lb|\.bk-add \.sub|\.bk-forall \.l\b|\.or-row \.tx \.m|\.gl \.q/.test(css6),
  ], [false, false, false]);
  state({});
}

// ── SR7 (2026-11-05): bigger media (opus5-changes/2026-11-05-wan-bulk-round-12/BRIEF-SR7-bigger-media.md; Daniel: "ok we can
// make media bigger on the reels panel now" · "also in stage panel"). The bulk's rows: the original and her version 168 × 299
// (was 112 × 199), the reference and add tiles 76 × 101 (was 60 × 80) — the chip, the length and the token chip their size;
// the stage: the clip (and the pair) fills the stage's height — the body a size container, the line / the actions under the
// pair kept out of its height (data-below). The phone: unchanged. The older checks it changed are marked "SR7 REPIN".
section("SR7 bigger media: the bulk's rows (168 × 299, the tiles 76 × 101) and the stage (the clip fills its height)");
{
  const css7 = readFileSync("src/components/studio/studio.css", "utf8");
  const rule = (sel: string) => new RegExp(`(^|\\n)${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\{([^}]*)\\}`).exec(css7)?.[2] ?? "";
  const px = (body: string, prop: string) => Number(new RegExp(`(^|;)\\s*${prop}:([\\d.]+)px`).exec(body)?.[2] ?? NaN);
  const vid = rule(".bk-vid"), slot = rule(".bk-slot"), pic = rule(".bk-ref .pic"), tile = rule(".bk-add .tile");
  check("SR7 the bulk's rows (CSS): the original and her version (and her slot) 168 × 299 — 9:16; the reference and add tiles 76 × 101 — 3:4; the tiles' boxes 76 wide", [
    [px(vid, "width"), px(vid, "height")], [px(slot, "width"), px(slot, "height")], Math.abs(px(vid, "width") / px(vid, "height") - 9 / 16) < 0.002,
    [px(pic, "width"), px(pic, "height")], [px(tile, "width"), px(tile, "height")], Math.abs(px(pic, "width") / px(pic, "height") - 3 / 4) < 0.005,
    px(rule(".bk-ref"), "width"), px(rule(".bk-add"), "width"),
  ], [[168, 299], [168, 299], true, [76, 101], [76, 101], true, 76, 76]);
  check("SR7 the chrome on a video: the gradient 51 and the used bar 3 (1.5×); the chip 18 high at 10.5 px, the length 11 px, the token chip 15 at 9.5 px and the × 18 — their size", [
    px(rule(".bk-vid .grad"), "height"), px(rule(".bk-vid .bar"), "height"), px(rule(".bk-vid .bar span"), "height"),
    [px(rule(".bk-vid .chip"), "height"), px(rule(".bk-vid .chip"), "font-size")], px(rule(".bk-vid .grad"), "font-size"), [px(rule(".bk-ref .tok"), "height"), px(rule(".bk-ref .tok"), "font-size")], px(rule(".bk-ref .x"), "width"),
  ], [51, 3, 3, [18, 10.5], 11, [15, 9.5], 18]);
  check("SR7 the phone's bulk unchanged: the 36 × 64 clip, the rows 80 high", [[px(rule(".bk-clip"), "width"), px(rule(".bk-clip"), "height")], /\.bk-prow\{min-height:80px;/.test(css7)], [[36, 64], true]);
  check("SR7 the stage (CSS): the Video stage's body a size container, 16 under it; the clip min(its height, its width's 16/9) — no fixed 540 / 100vh; the pair less 30 (the running line) / 42 (the actions); the phone's cards keep height:auto", [
    /\.sv-panes\[data-studio="video"\] \.sv-sbody\{padding:0 16px 16px;container-type:size\}/.test(css7),
    /\.sv-card\{position:relative;height:min\(100cqh,calc\(100cqw \* 16 \/ 9\)\);aspect-ratio:9\/16;/.test(css7), /calc\(100vh - 362px\)|height:min\(540px/.test(css7),
    /\.sv-panes \.sv-cards\.two\[data-below="line"\] \.sv-card\{height:min\(calc\(100cqh - 30px\),calc\(\(100cqw - 12px\) \* 8 \/ 9\)\)\}/.test(css7),
    /\.sv-panes \.sv-cards\.two\[data-below="acts"\] \.sv-card\{height:min\(calc\(100cqh - 42px\),calc\(\(100cqw - 12px\) \* 8 \/ 9\)\)\}/.test(css7),
    /\.sv\.phone \.sv-card\{flex:1;height:auto;min-width:0;box-shadow:none\}/.test(css7), /\.sv-sbody\{flex:1;min-height:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:0 16px\}/.test(css7),
  ], [true, true, false, true, true, true, true]);
  // the renders of section M (the clip, running, done): what is under the cards is named on them (the CSS keeps its height out)
  check("SR7 the stage rendered: the clip alone — no data-below; running — `line` and the leave line; done — `acts` and Open in History · Reuse · Download", [
    /<div class="sv-cards">/.test(clipStage) && !/data-below=/.test(clipStage),
    /<div class="sv-cards two" data-below="line"><div class="row">/.test(running) && /<span class="sv-under">You can leave the page/.test(running),
    /<div class="sv-cards two" data-below="acts"><div class="row">/.test(done) && /<div class="sv-acts">/.test(done),
  ], [true, true, true]);
}

// ── Q ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
section("Q the files, the words");
const gone = ["src/components/playground/useManual.ts", "src/components/playground/manualView.ts", "src/components/playground/ManualParts.tsx", "src/components/playground/SlotPicker.tsx", "src/lib/playground/prepare.ts", "src/app/api/playground/prepare/route.ts", "src/app/api/playground/clip/route.ts"];
check("Q the M1 layer moved: its Playground files are gone; the Studio's routes exist (maxDuration 300 / 120)", [gone.filter((f) => existsSync(f)), /maxDuration = 300/.test(readFileSync("src/app/api/studio/prepare/route.ts", "utf8")), /maxDuration = 120/.test(readFileSync("src/app/api/studio/clip/route.ts", "utf8"))], [[], true, true]);
check("Q next.config.ts: the tracing key /api/studio (ffmpeg + sharp); none for /api/playground", [/"\/api\/studio": \["\.\/node_modules\/ffmpeg-static\/ffmpeg", \.\.\.SHARP_LINUX\]/.test(nextCfg), /"\/api\/playground"/.test(nextCfg)], [true, false]);
check("Q the prepare note reads the Studio", readFileSync("src/lib/studio/prepare.ts", "utf8").includes('PREPARE_NOTE = "Prepared in the Studio"'), true);
const css = readFileSync("src/components/studio/studio.css", "utf8");
const pairs = [...css.matchAll(/(-webkit-)?backdrop-filter:[^;}]+[;}]\s*(-webkit-)?backdrop-filter/g)].map((m) => (m[1] ? "webkit-first" : "plain-first"));
check("Q studio.css defines no token of its own; --m-mark lives in hairline.css (light + dark)", [/(^|[{;\s])--[a-z0-9-]+\s*:/m.test(css), (readFileSync("src/app/hairline.css", "utf8").match(/--m-mark:rgba\(255,(204,0,\.26|214,10,\.2)\)/g) ?? []).length, pairs.every((x) => x === "webkit-first")], [false, 2, true]);
const words = JSON.stringify(SV.STUDIO_COPY) + RENDERS.map((r) => text(r.html)).join(" ");
check(`Q no host name in any word or render (${RENDERS.length} renders)`, /atlas|openrouter|runpod/i.test(words.replace(/Atlas key/g, "")), false);
check("Q free is never shown: no \"$0\" amount, no \"free\"", [/\$0(\.0+)?(?![.\d])/.test(words), /\bfree\b/i.test(words)], [false, false]);

console.log(`${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);
