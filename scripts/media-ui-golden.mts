// Media UI golden (INSTANT, 2026-10-06 — docs/INSTANT.md §1 rule 1 "a grid never opens a video", §3 "VideoStill";
// opus5-changes/2026-10-06-instant/b-video-still): offline, no network, no browser. The pure parts the stills run on
// (the error chain's steps, the probe's URL, the slot gate) and VideoStill / CardMedia / the lightboxes
// rendered to a string (react-dom/server — effects never run, so this is what a page paints before anything loads):
//   (a) a video on our storage → ONE <img>: the cdn-cgi variant of `…mp4.poster.jpg` at 400, no <video>
//   (b) an explicit poster on another host (Trending's poster_url) → that poster, untouched (thumbUrl passes it)
//   (c) another host's mp4 with no poster → no <img>, straight to the probe — which mounts only once near the
//       viewport and granted a slot (so nothing at first paint); its URL is `…#t=0.5`
//   (d) a blob: preview → the probe at once, <video preload="metadata"> on the bare blob URL
//   ((e) the Studio gallery and (f) its RB1 feed runs went with the Studio — Hairline U8, 2026-10-13; the Feed's tiles
//   are feed-ui-golden's (k): zero <video>)
//   (g) Hairline U1 (2026-10-12): the Panel lightbox (lightbox/Lightbox.tsx — Hairline README §2) — the top strip's
//       strings (the id, "Wan 3.0 · one call · 9:16 · 2 / 3", the keys, the three buttons' tooltips), the ORIGINAL on the
//       stage (the one unmuted <video>, its poster; a picture's own file, never a thumb), the controls ("0:00 / 0:12"),
//       the arrows at the ends, the bottom strip (stills only, the current one ringed, "n of N"), the details panel
//       (Details · Hide, the current row, Made from, Info rows, the note, Download original "MP4" / "MP4 · 13.4 MB",
//       Open workflow, Copy id) and the Trending variant (Open original ↗, no Made from, the Reel rows, its note)
//   (h) the phone lightbox (lightbox/PhoneLightbox.tsx — phone CHANGES §1 "Lightbox" + "Details sheet"): Close · the id ·
//       "2 / 3" · Details; the original on the stage + the play chip "0:00 / 0:12"; the sideways strip (stills, the open
//       one outlined, "Open <id>"); the details sheet (the workflow, the facts line, Download original, Copy id + Open
//       workflow side by side); closed by default
//   (o) OS1 (2026-10-19): "Open in the Studio" — the panel's row after Open workflow (its hint in the markup, hidden), the
//       phone sheet's 48 px row after Download original; none without `studio`, none on Trending
// then uploadFile without a DOM (the poster capture is skipped, the video URL comes back), UI1 (2026-11-11) uploadFile's
// progress (with onProgress the PUT goes through a fake XMLHttpRequest; without it the fetch as before), and an inventory of every
// <video> left in src/components/** against an explicit allowlist (players and stages only), plus no
// preload="metadata" / preload="auto" outside it.        npm run media:ui-golden   (exit 0 = N/N OK)
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import VideoStillMod, { PROBE_MAX, makeGate, probeSrc } from "@/components/ui/VideoStill";
import { stillSteps } from "@/lib/tileStill";
import CardMediaMod from "@/components/CardMedia";
import { uploadFile } from "@/lib/uploadClient";
import LightboxMod from "@/components/lightbox/Lightbox";
import PhoneLightboxMod from "@/components/lightbox/PhoneLightbox";
import { lbMetaOf, mediaHeightOf, stripWindowOf, fileMetaOf, type LbItem } from "@/components/lightbox/lightboxModel";
import { displayUrl } from "@/lib/thumb";

// tsx loads the .tsx components as CommonJS: an ESM default import is then the whole module — take its `default`
const comp = <T,>(m: T): T => (typeof m === "function" ? m : (m as unknown as { default: T }).default);
const VideoStill = comp(VideoStillMod);
const CardMedia = comp(CardMediaMod);
const Lightbox = comp(LightboxMod);
const PhoneLightbox = comp(PhoneLightboxMod);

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
const imgSrcs = (html: string) => [...html.matchAll(/<img [^>]*src="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));

const S = "https://storage.realstagram.ai";
const USER = "9834611f-1c9d-4374-b6cb-e2c761cec2c4";
const OWN = `${S}/generations/${USER}/5d0f5c2a-aaaa-4bbb-8ccc-dddd00001111/output_0.mp4`;
const OWN_POSTER = `${OWN}.poster.jpg`;
const OWN_THUMB = (w: number) => `${S}/cdn-cgi/image/width=${w},quality=78,format=auto${OWN_POSTER.slice(S.length)}`;
const FOREIGN = "https://cdn.agency.example/reels/abc123.mp4";
const FOREIGN_POSTER = "https://cdn.agency.example/reels/abc123.jpg";
const BLOB = "blob:https://www.realstagram.ai/0f1e2d3c-4b5a-6978-8a9b-0c1d2e3f4a5b";

// ── the chain (pure) ────────────────────────────────────────────────────────────────────────
check("steps: ours → variant, bare poster, the ensure route, the probe", stillSteps(OWN, undefined, 400), [
  { kind: "img", url: OWN_THUMB(400) },
  { kind: "img", url: OWN_POSTER },
  { kind: "ensure" },
  { kind: "probe" },
]);
check("steps: ours at 64", stillSteps(OWN, null, 64)[0], { kind: "img", url: OWN_THUMB(64) });
check("steps: a fragment / query on ours is dropped for the poster", stillSteps(`${OWN}#t=0.1`, undefined, 200)[1], { kind: "img", url: OWN_POSTER });
check("steps: theirs + their poster → the poster once (no transform), then the probe (never the ensure route)",
  stillSteps(FOREIGN, FOREIGN_POSTER, 400), [{ kind: "img", url: FOREIGN_POSTER }, { kind: "probe" }]);
check("steps: theirs, no poster → the probe only", stillSteps(FOREIGN, null, 400), [{ kind: "probe" }]);
check("steps: blob: → the probe only", stillSteps(BLOB, undefined, 400), [{ kind: "probe" }]);
check("steps: data: → the probe only", stillSteps("data:video/mp4;base64,AAAA", undefined, 400), [{ kind: "probe" }]);
check("steps: a picture is no video (no poster convention)", stillSteps(`${S}/uploads/${USER}/a.png`, undefined, 400), [{ kind: "probe" }]);
const OWN_EXPLICIT = `${S}/uploads/${USER}/still.jpg`;
check("steps: an explicit poster on ours, video ours → it, bare, then the ensure route", stillSteps(OWN, OWN_EXPLICIT, 200), [
  { kind: "img", url: `${S}/cdn-cgi/image/width=200,quality=78,format=auto/uploads/${USER}/still.jpg` },
  { kind: "img", url: OWN_EXPLICIT },
  { kind: "ensure" },
  { kind: "probe" },
]);
// SB2b: a Trending reel on ours is in no one's folder — the poster route only refuses it (403, a console error)
const TREND = `${S}/trends/media/-1004285810078_7760.mp4`;
// OP12 REPIN (12-08): the store names a video's still `<name>.jpg`, not our `.mp4.poster.jpg` (15 of 323,874 have ours)
check("steps: a Trending reel on ours → the store's own still <name>.jpg, bare, then the probe (never the ensure route)", stillSteps(TREND, undefined, 64), [
  { kind: "img", url: `${S}/cdn-cgi/image/width=64,quality=78,format=auto/trends/media/-1004285810078_7760.jpg` },
  { kind: "img", url: `${S}/trends/media/-1004285810078_7760.jpg` },
  // the few store videos with only our own still: one more step before the probe
  { kind: "img", url: `${S}/cdn-cgi/image/width=64,quality=78,format=auto/trends/media/-1004285810078_7760.mp4.poster.jpg` },
  { kind: "probe" },
]);
check("steps: a Trending copy in her own folder keeps the ensure route", stillSteps(`${S}/uploads/${USER}/trending/C1/0.mp4`, undefined, 64).map((x) => x.kind), ["img", "img", "ensure", "probe"]);
check("probe: theirs → #t=0.5", probeSrc(FOREIGN), `${FOREIGN}#t=0.5`);
check("probe: ours with a fragment → replaced", probeSrc(`${OWN}#t=0.1`), `${OWN}#t=0.5`);
check("probe: at 0.1", probeSrc(OWN, 0.1), `${OWN}#t=0.1`);
check("probe: a blob: preview as it is", probeSrc(BLOB), BLOB);

// ── the slot gate (the probe cap) ───────────────────────────────────────────────────────────
{
  const g = makeGate(2);
  const ran: string[] = [];
  g.request(() => ran.push("a"));
  g.request(() => ran.push("b"));
  const cancelC = g.request(() => ran.push("c"));
  g.request(() => ran.push("d"));
  check("gate: 2 run, 2 wait", [ran, g.stats()], [["a", "b"], { held: 2, waiting: 2 }]);
  cancelC();
  check("gate: a cancelled waiter leaves the queue", g.stats(), { held: 2, waiting: 1 });
  g.release();
  check("gate: a release hands the slot on (FIFO)", [ran, g.stats()], [["a", "b", "d"], { held: 2, waiting: 0 }]);
  g.release();
  g.release();
  g.release();
  check("gate: releases never go below zero", g.stats(), { held: 0, waiting: 0 });
  check("gate: the probe cap", PROBE_MAX, 4);
}

// ── rendered (what the page paints first) ─────────────────────────────────────────────────────
{
  const a = renderToStaticMarkup(h(VideoStill, { src: OWN }));
  check("(a) ours: one <img>, the 400 variant of the poster", imgSrcs(a), [OWN_THUMB(400)]);
  check("(a) ours: no <video>", count(a, "<video"), 0);
  check("(a) ours: lazy + async", [count(a, 'loading="lazy"'), count(a, 'decoding="async"'), count(a, 'draggable="false"')], [1, 1, 1]);
  check("(a) ours: the step", count(a, 'data-vs="img"'), 1);
  check("(a) ours with hover: still no <video> at rest, the box listens", [count(a, "<video"), count(a, "pointer-events")], [0, 0]);
  const quiet = renderToStaticMarkup(h(VideoStill, { src: OWN, hoverPlay: false }));
  check("(a) a still with nothing to do lets the pointer through", count(quiet, "pointer-events:none"), 1);
  const w200 = renderToStaticMarkup(h(VideoStill, { src: OWN, thumbWidth: 200, className: "flow" }));
  check("(a) ours at 200, flow", [imgSrcs(w200), count(w200, 'class="rs-vstill flow"')], [[OWN_THUMB(200)], 1]);

  const b = renderToStaticMarkup(h(VideoStill, { src: FOREIGN, poster: FOREIGN_POSTER }));
  check("(b) theirs + poster: the poster untouched", imgSrcs(b), [FOREIGN_POSTER]);
  check("(b) theirs + poster: no <video>", count(b, "<video"), 0);

  const c = renderToStaticMarkup(h(VideoStill, { src: FOREIGN }));
  check("(c) theirs, no poster: no <img>, the probe step", [count(c, "<img"), count(c, 'data-vs="probe"')], [0, 1]);
  check("(c) theirs, no poster: nothing loads before the viewport + a slot", count(c, "<video"), 0);

  const d = renderToStaticMarkup(h(VideoStill, { src: BLOB }));
  check("(d) blob: the probe at once", [count(d, "<img"), count(d, "<video"), count(d, 'preload="metadata"')], [0, 1, 1]);
  check("(d) blob: on the bare preview URL", count(d, `src="${BLOB}"`), 1);

  const cm = renderToStaticMarkup(h(CardMedia, { url: OWN, thumbWidth: 200, title: "t", draggable: true, generationId: "g1" }));
  check("CardMedia video: the still, no <video>, no controls", [imgSrcs(cm), count(cm, "<video"), count(cm, "controls")], [[OWN_THUMB(200)], 0, 0]);
  check("CardMedia video: the box drags (the payload is the video's URL — dragstart)", count(cm, 'draggable="true"'), 1);
  const cmImg = renderToStaticMarkup(h(CardMedia, { url: `${S}/uploads/${USER}/a.png`, thumbWidth: 200 }));
  check("CardMedia picture: unchanged (one <img>, the 200 variant)", imgSrcs(cmImg), [`${S}/cdn-cgi/image/width=200,quality=78,format=auto/uploads/${USER}/a.png`]);
}

// ── (g) the Hairline Panel lightbox ─────────────────────────────────────────────────────────────────────────
{
  const v = (k: number, extra: Partial<LbItem> = {}): LbItem => ({
    key: `k${k}`,
    url: `${S}/generations/${USER}/r${k}/output_0.mp4`,
    video: true,
    ar: 9 / 16,
    ratio: "9:16",
    id: `fde5/c-00${k}`,
    name: "Wan 3.0 · one call",
    seconds: 12,
    sources: [
      { label: "Clip", meta: "clip01.mp4 · 0:12", thumb: `${S}/uploads/${USER}/clip01.mp4`, video: true },
      { label: "Face", meta: "Elena/Valentine", thumb: `${S}/characters/${USER}/face.jpg` },
    ],
    info: [
      { label: "Run", value: "fde5" },
      { label: "Date", value: "7 Oct" },
      { label: "Output", value: "720 × 1280 · 9:16" },
      { label: "Length", value: "0:12" },
      { label: "Cost", value: "≈ $0.78 · your key" },
      { label: "File", value: "output_0.mp4" },
    ],
    file: { type: "MP4", bytes: null },
    link: { href: "/workflows/abc" },
    thumb: `${S}/generations/${USER}/r${k}/output_0.mp4`,
    // LE4: a Lab output, as the Feed's lightboxItemOf marks it (Edit is offered only on these)
    generated: true,
    ...extra,
  });
  const items = [v(1), v(2), v(3, { ar: 3 / 4, ratio: "3:4", video: false, url: `${S}/generations/${USER}/r3/output_0.png`, thumb: `${S}/generations/${USER}/r3/output_0.png` })];
  const lb = renderToStaticMarkup(h(Lightbox, { items, openKey: "k2", onOpen: () => {} }));
  const txt = (html: string) => html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|").replace(/&amp;/g, "&");
  const top = lb.slice(lb.indexOf('<div class="lb-top"'), lb.indexOf('<div class="lb-mid"'));
  check("(g) top strip: the id · the meta · the keys", txt(top).split("|").filter((x) => x.trim() && !x.includes("=")), ["…", "Wan 3.0 · one call · 9:16 · 2 / 3", "← → · i · esc", "Edit"]); // LE1 REPIN: Edit (a video on our storage); MI1 REPIN (2026-12-14): the id is the stored one, read by its file ("…" while read), never the page's "fde5/c-002"
  check("(g) top strip: Details (on) · Download · Close", [...top.matchAll(/title="([^"]+)"/g)].map((m) => m[1]).concat(String(count(top, "lb-btn on"))), ["Edit this video — the original stays as it is", "Details · i", "Download", "Close · esc", "1"]); // LE1 REPIN: Edit first
  check("(g) the stage plays the ORIGINAL (its poster), the one unmuted <video>", [count(lb, "<video"), count(lb, `src="${items[1].url}"`), count(lb, `poster="${items[1].url}.poster.jpg"`), count(lb, "muted")], [1, 1, 1, 0]);
  check("(g) the media's height by shape (9:16 → 680, 3:4 → 620, 16:9 → 500), clamped to the room", [count(lb, "height:min(680px, 100%)"), [9 / 16, 3 / 4, 16 / 9, 1].map(mediaHeightOf)], [1, [680, 620, 500, 620]]);
  check("(g) the controls: play, \"0:00 / 0:12\", volume, the 2 px bar", [count(lb, 'class="lb-ctl"'), txt(lb.slice(lb.indexOf('<span class="tm">'), lb.indexOf('<span class="sp">', lb.indexOf('<span class="tm">')))).replace(/\|/g, ""), count(lb, 'aria-label="Sound off"'), count(lb, 'class="bar"')], [1, "0:00 / 0:12", 1, 1]);
  check("(g) the arrows, both live in the middle", [count(lb, 'title="Previous · ←"'), count(lb, 'title="Next · →"'), count(lb, "disabled")], [1, 1, 0]);
  // LE4 (Adam, 12-05: edits only on what Ascensus Lab made): no Edit button at all on an item not marked generated, on a
  // reference, or in the Trending variant — the same file on our storage
  const editIn = (its: LbItem[], variant?: "trending") => {
    const html = renderToStaticMarkup(h(Lightbox, { items: its, openKey: "k2", onOpen: () => {}, ...(variant ? { variant } : {}) }));
    return count(html.slice(html.indexOf('<div class="lb-top"'), html.indexOf('<div class="lb-mid"')), "Edit this");
  };
  check("(g) LE4 Edit only on a Lab output: generated · not marked · a reference · the Trending variant", [
    editIn(items),
    editIn(items.map((x) => ({ ...x, generated: undefined }))),
    editIn(items.map((x) => ({ ...x, reference: { cut: null, copyId: "a", card: { a: "Aria · 01", b: "Face" } } }))),
    editIn(items, "trending"),
  ], [1, 0, 0, 0]);
  const first = renderToStaticMarkup(h(Lightbox, { items, openKey: "k1", onOpen: () => {} }));
  check("(g) the first: ← disabled", count(first, 'disabled="" title="Previous · ←"') + count(first, 'title="Previous · ←" aria-label="Previous · ←" disabled=""'), 1);
  const strip = lb.slice(lb.indexOf('class="lb-strip"'), lb.indexOf("<aside"));
  check("(g) the bottom strip: every neighbour, stills only (no <video>), the current ringed, \"n of N\"", [count(strip, 'class="lb-th'), count(strip, 'class="lb-th on"'), count(strip, "<video"), [...strip.matchAll(/title="(\d+ of \d+)"/g)].map((m) => m[1])], [3, 1, 0, ["1 of 3", "2 of 3", "3 of 3"]]);
  check("(g) the strip's widths at 68 px: the real shapes", [...strip.matchAll(/style="width:(\d+)px"/g)].map((m) => Number(m[1])), [38, 38, 51]);
  check("(g) the strip window: centred, bounded by the budget", [stripWindowOf([0.5625, 0.5625, 0.5625, 0.5625, 0.5625], 2, 80), stripWindowOf([0.5625, 0.5625], 0, 1000)], [[0, 4], [0, 1]]);
  const panel = lb.slice(lb.indexOf("<aside"));
  check("(g) the panel's words, in order", txt(panel).split("|").filter((x) => x.trim()), [
    "Details", "Hide", "Wan 3.0 · one call", "…" /* MI1 REPIN: the stored id (being read), was "fde5/c-002" */, "Made from", "Clip", "clip01.mp4 · 0:12", "Face", "Elena/Valentine", "Info",
    "Run", "fde5", "Date", "7 Oct", "Output", "720 × 1280 · 9:16", "Length", "0:12", "Cost", "≈ $0.78 · your key", "File", "output_0.mp4",
    "Plays the original file; the download is that file, never re-encoded.", "Download original", "MP4", "Open workflow", "Copy id",
  ]);
  check("(g) Open workflow → the workflow", count(panel, 'href="/workflows/abc"'), 1);
  check("(g) the file's words: the type alone, or with its size", [fileMetaOf({ type: "MP4" }), fileMetaOf({ type: "MP4", bytes: 13_400_000 }), fileMetaOf({ type: "PNG", bytes: 412_000 })], ["MP4", "MP4 · 13.4 MB", "PNG · 412 KB"]);
  const pic = renderToStaticMarkup(h(Lightbox, { items, openKey: "k3", onOpen: () => {} }));
  // LS1 REPIN (2026-12-14): the first paint is the file's screen-sized picture (displayUrl, never a 400 px thumb); the original
  // goes over it in the browser once that one is in (StagePicture), so the server's markup names it not yet
  check("(g) a picture: its screen-sized picture on the stage first (never a thumb), the original after it, no player", [count(pic, `<img src="${displayUrl(items[2].url)}"`), count(pic, `<img src="${items[2].url}"`), count(pic, "<video"), count(pic, "height:min(620px, 100%)")], [1, 0, 0, 1]);
  const one = renderToStaticMarkup(h(Lightbox, { items: [items[0]], openKey: "k1", onOpen: () => {} }));
  check("(g) one item: \"i · esc\", no count, no arrows, no strip", [count(one, ">i · esc<"), lbMetaOf(items[0], 0, 1), count(one, "lb-arrow"), count(one, "lb-bottom")], [1, "Wan 3.0 · one call · 9:16", 0, 0]);
  check("(g) closed: nothing", renderToStaticMarkup(h(Lightbox, { items, openKey: null, onOpen: () => {} })), "");
  const reel = v(1, {
    name: "@sofia.lux",
    sources: [],
    info: [
      { label: "Platform", value: "Instagram" },
      { label: "Region", value: "United States" },
      { label: "Views", value: "4.1M" },
      { label: "Status", value: "Recreated" },
      { label: "Tags", value: "#grwm #mirror" },
    ],
    link: { href: "https://www.instagram.com/reel/abc/", external: true },
  });
  const tr = renderToStaticMarkup(h(Lightbox, { items: [reel, v(2)], openKey: "k1", onOpen: () => {}, variant: "trending" }));
  const trPanel = tr.slice(tr.indexOf("<aside"));
  // LT1 REPIN (2026-11-04, Daniel: "rename the trending to 'Trending Hub'"): the page's name in the meta and the second line
  check("(g) Trending: the meta says Trending", lbMetaOf(reel, 0, 2, "trending"), "Trending Hub · 9:16 · 1 / 2");
  check("(g) Trending: no Made from, the Reel rows, its note, Open original ↗ (a new tab)", [
    count(trPanel, "Made from"),
    txt(trPanel).split("|").filter((x) => x.trim()),
    count(trPanel, 'target="_blank"'),
  ], [
    0,
    ["Details", "Hide", "@sofia.lux", "On Trending Hub", "Reel", "Platform", "Instagram", "Region", "United States", "Views", "4.1M", "Status", "Recreated", "Tags", "#grwm #mirror",
      "The original reel, as it was posted.", "Download original", "MP4", "Open original", "Copy id"],
    1,
  ]);
  // U6 (2026-10-12): an item's own poster (a reel's still on the agency's storage) feeds the stage and every thumb — a
  // strip never probes the mp4
  const AP = "https://cdn.agency.example/r1.jpg";
  const trp = renderToStaticMarkup(h(Lightbox, { items: [{ ...reel, url: "https://cdn.agency.example/r1.mp4", poster: AP }, v(2)], openKey: "k1", onOpen: () => {}, variant: "trending" }));
  check("(g) Trending poster: the stage's poster + the strip thumb + the current row's thumb are the item's still", [count(trp, `poster="${AP}"`), count(trp, `src="${AP}"`)], [1, 2]);
}

// ── (h) the phone lightbox ──────────────────────────────────────────────────────────────────────────────────
{
  const v = (k: number, extra: Partial<LbItem> = {}): LbItem => ({
    key: `k${k}`,
    url: `${S}/generations/${USER}/r${k}/output_0.mp4`,
    video: true,
    ar: 9 / 16,
    ratio: "9:16",
    id: `fde5/c-00${k}`,
    name: "Wan 3.0 · one call",
    seconds: 12,
    sources: [],
    info: [],
    file: { type: "MP4", bytes: null },
    link: { href: "/workflows/abc" },
    facts: "7 Oct · 26 finished · 2 failed · $19.84 spent · run fde5",
    thumb: `${S}/generations/${USER}/r${k}/output_0.mp4`,
    ...extra,
  });
  const items = [v(1), v(2), v(3, { ar: 16 / 9 })];
  const txt = (html: string) => html.replace(/></g, ">|<").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").split("|").filter((x) => x.trim());
  const closed = renderToStaticMarkup(h(PhoneLightbox, { items, index: 1, onOpen: () => {} }));
  check("(h) phone: the top bar — Close · the id · 2 / 3 · Details (off)", [
    txt(closed.slice(closed.indexOf('<div class="plb-top"'), closed.indexOf('<div class="plb-media"'))),
    [...closed.slice(0, closed.indexOf('<div class="plb-media"')).matchAll(/aria-label="([^"]+)"/g)].map((m) => m[1]).slice(1),
    count(closed, 'class="plb-44 on"'),
  ], [["…" /* MI1 REPIN: the stored id (being read), was "fde5/c-002" */, "2 / 3"], ["Close", "Details"], 0]);
  check("(h) phone: the original on the stage (its poster), the play chip", [count(closed, "<video"), count(closed, `src="${items[1].url}"`), count(closed, `poster="${items[1].url}.poster.jpg"`), txt(closed.slice(closed.indexOf('<button type="button" class="plb-chip"'), closed.indexOf("</button>", closed.indexOf("plb-chip")) + 9)).join("")], [1, 1, 1, "0:00 / 0:12"]);
  const strip = closed.slice(closed.indexOf('<div class="plb-strip"'));
  check("(h) phone: the strip — every neighbour at its shape, stills only, the open one outlined, \"Open <id>\"", [count(strip, 'class="plb-th'), count(strip, 'class="plb-th on"'), count(strip, "<video"), [...strip.matchAll(/aspect-ratio:([0-9.]+)/g)].map((m) => m[1]), [...strip.matchAll(/aria-label="(Open [^"]+)"/g)].map((m) => m[1])], [
    3, 1, 0, ["0.5625", "0.5625", "1.7778"], ["Open fde5/c-001", "Open fde5/c-002", "Open fde5/c-003"],
  ]);
  check("(h) phone: the details sheet is closed on open", count(closed, "plb-sheet"), 0);
  const open = renderToStaticMarkup(h(PhoneLightbox, { items, index: 1, onOpen: () => {}, infoOpen: true }));
  const sheet = open.slice(open.indexOf('<div class="plb-sheet"'));
  check("(h) phone: the details sheet's words (the workflow, the facts, Download original, Copy id · Open workflow)", txt(sheet), [
    "Wan 3.0 · one call", "7 Oct · 26 finished · 2 failed · $19.84 spent · run fde5", "Download original", "Copy id", "Open workflow",
  ]);
  check("(h) phone: Details lit while open; Open workflow → the workflow; the two side by side", [count(open, 'class="plb-44 on"'), count(sheet, 'href="/workflows/abc"'), count(sheet, 'class="two"')], [1, 1, 1]);
  const pic = renderToStaticMarkup(h(PhoneLightbox, { items: [v(9, { video: false, url: `${S}/generations/${USER}/r9/output_0.png`, link: null })], index: 0, onOpen: () => {}, infoOpen: true }));
  // LS1 REPIN (2026-12-14): its screen-sized picture first (the original over it in the browser)
  check("(h) phone: a picture — its screen-sized picture first, no chip, no position, Copy id alone", [count(pic, `<img src="${displayUrl(`${S}/generations/${USER}/r9/output_0.png`)}"`), count(pic, "plb-chip"), count(pic, 'class="pos"'), count(pic, 'class="two one"'), count(pic, "Open workflow")], [1, 0, 0, 1, 0]);
  // U6 (2026-10-12 — the phone package's CHANGES §6 "Lightbox"): the Trending variant's caption block + Reel rows
  const IG = "M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4z";
  const preel: LbItem = {
    ...v(1, { url: "https://cdn.agency.example/r1.mp4", name: "@lena.moves", sub: "On Trending", sources: [], link: { href: "https://www.instagram.com/reel/abc/", external: true } }),
    poster: "https://cdn.agency.example/r1.jpg",
    info: [
      { label: "Platform", value: "Instagram", glyph: IG },
      { label: "Region", value: "France" },
      { label: "Status", value: "recreated in run fde5, for Elena/Valentine" },
    ],
    file: { type: "MP4", bytes: 12_400_000 },
    caption: { glyph: IG, platform: "Instagram", handle: "@lena.moves", views: "4.1M", avatar: "https://storage.example/e.jpg", status: "recreated in run fde5, for Elena/Valentine" },
  };
  const ptr = renderToStaticMarkup(h(PhoneLightbox, { items: [preel, v(2)], index: 0, onOpen: () => {}, variant: "trending", infoOpen: true }));
  const pcap = ptr.slice(ptr.indexOf('<div class="plb-cap">'), ptr.indexOf('<div class="plb-strip"'));
  check("(h) phone Trending: the caption — the logo (role img), the handle, '4.1M views', our avatar + the status", [
    count(pcap, 'role="img" aria-label="Instagram"'),
    txt(pcap),
    count(pcap, '<img src="https://storage.example/e.jpg"'),
  ], [1, ["@lena.moves", "4.1M views", "recreated in run fde5, for Elena/Valentine"], 1]);
  const psh = ptr.slice(ptr.indexOf('<div class="plb-sheet trend"'));
  check("(h) phone Trending: the sheet — @handle · On Trending · Reel rows (Platform as the logo) · the note · Download original MP4 · 12.4 MB · Copy id · Open original", txt(psh), [
    "@lena.moves", "On Trending", "Reel", "Platform", "Region", "France", "Status", "recreated in run fde5, for Elena/Valentine",
    "The original reel, as it was posted.", "Download originalMP4 · 12.4 MB", "Copy id", "Open original",
  ]);
  check("(h) phone Trending: the Platform row is the logo; Open original a new tab; no Open workflow; the strip's still is the poster", [
    count(psh, 'class="v" role="img" aria-label="Instagram"'),
    count(psh, 'target="_blank"'),
    count(ptr, "Open workflow"),
    count(ptr.slice(ptr.indexOf('<div class="plb-strip"'), ptr.indexOf('<div class="plb-sheet')), 'src="https://cdn.agency.example/r1.jpg"'),
  ], [1, 1, 0, 1]);
  check("(h) phone Feed: no caption block", count(renderToStaticMarkup(h(PhoneLightbox, { items, index: 1, onOpen: () => {} })), "plb-cap"), 0);
}

// ── uploadFile without a DOM: the poster step is skipped, the video's URL comes back ─────────────
{
  const calls: string[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    calls.push(`${init?.method ?? "GET"} ${url}`);
    if (url === "/api/upload/presign") {
      return new Response(JSON.stringify({ uploadUrl: "https://r2.example/put?sig=1", publicUrl: `${S}/uploads/${USER}/1-abc.mp4` }), { status: 200 });
    }
    return new Response(null, { status: 200 });
  }) as typeof fetch;
  try {
    const got = await uploadFile(new File([new Uint8Array([0, 0, 0, 24])], "clip.mp4", { type: "video/mp4" }));
    check("uploadFile (no DOM): the video's URL", got, `${S}/uploads/${USER}/1-abc.mp4`);
    check("uploadFile (no DOM): presign + PUT only (no poster)", calls, ["POST /api/upload/presign", "PUT https://r2.example/put?sig=1"]);
  } finally {
    globalThis.fetch = realFetch;
  }
}

// ── UI1 (2026-11-11 — opus5-changes/2026-11-11-reference-slots/BRIEF-UI1-foundation.md §4): uploadFile's progress. With
// `onProgress` and an XMLHttpRequest the PUT goes through XHR (a fake one here): the same presign, the same URL, the same
// Content-Type header, the same File body; the progress 0 → each new fraction → 1; a non-2xx retried once (the progress
// starts again); a dropped connection in words. Without `onProgress`, or without XHR, the PUT is the fetch, as before. ─────
{
  type Plan = { status?: number; events: [number, number][]; drop?: boolean };
  let plans: Plan[] = [];
  const made: FakeXhr[] = [];
  class FakeXhr {
    method = "";
    url = "";
    headers: Record<string, string> = {};
    body: unknown = null;
    status = 0;
    upload: { onprogress: ((e: { lengthComputable: boolean; loaded: number; total: number }) => void) | null } = { onprogress: null };
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    onabort: (() => void) | null = null;
    ontimeout: (() => void) | null = null;
    constructor() {
      made.push(this);
    }
    open(method: string, url: string) {
      this.method = method;
      this.url = url;
    }
    setRequestHeader(k: string, v: string) {
      this.headers[k] = v;
    }
    send(body: unknown) {
      this.body = body;
      const plan = plans.shift() ?? { status: 500, events: [] };
      queueMicrotask(() => {
        for (const [loaded, total] of plan.events) this.upload.onprogress?.({ lengthComputable: true, loaded, total });
        if (plan.drop) this.onerror?.();
        else {
          this.status = plan.status ?? 200;
          this.onload?.();
        }
      });
    }
  }
  const calls: string[] = [];
  const presignBodies: unknown[] = [];
  const realFetch = globalThis.fetch;
  const g = globalThis as unknown as { XMLHttpRequest?: unknown };
  const realXhr = g.XMLHttpRequest;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    calls.push(`${init?.method ?? "GET"} ${url}`);
    if (url === "/api/upload/presign") {
      presignBodies.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ uploadUrl: "https://r2.example/put?sig=2", publicUrl: `${S}/characters/${USER}/c1/refs/1-abc.png` }), { status: 200 });
    }
    return new Response(null, { status: 200 });
  }) as typeof fetch;
  const scope = { kind: "refs" as const, characterId: "c1" };
  const png = () => new File([new Uint8Array(10)], "04.png", { type: "image/png" });
  try {
    g.XMLHttpRequest = FakeXhr;
    plans = [{ status: 200, events: [[0, 10], [3, 10], [3, 10], [10, 10]] }];
    const seen: number[] = [];
    const file = png();
    const got = await uploadFile(file, { scope, onProgress: (f) => seen.push(f) });
    check("UI1 uploadFile + onProgress: the URL; the presign by fetch (the same body: name, type, size, scope), the PUT by XHR — never a fetch PUT", [
      got, calls, presignBodies, made.length,
    ], [`${S}/characters/${USER}/c1/refs/1-abc.png`, ["POST /api/upload/presign"], [{ filename: "04.png", type: "image/png", size: 10, scope }], 1]);
    check("UI1 the XHR PUT: PUT to the presigned URL, the one Content-Type header, the File itself as the body", [made[0].method, made[0].url, made[0].headers, made[0].body === file], ["PUT", "https://r2.example/put?sig=2", { "Content-Type": "image/png" }, true]);
    // UI1 REPIN (the review, 2026-11-11): every byte sent says 0.99, not 1 — was [0, 0.3, 1]
    check("UI1 the progress: 0 when the PUT starts, each NEW fraction of the bytes (a repeat says nothing; all of them sent = 0.99), 1 on the 2xx", seen, [0, 0.3, 0.99, 1]);

    calls.length = 0;
    made.length = 0;
    plans = [{ status: 403, events: [[5, 10]] }, { status: 200, events: [[4, 10]] }];
    const again: number[] = [];
    await uploadFile(png(), { scope, onProgress: (f) => again.push(f) });
    check("UI1 a non-2xx PUT is retried once (a new presign, a new XHR); the progress starts again from 0; no 1 for the refused PUT", [calls, made.length, again], [["POST /api/upload/presign", "POST /api/upload/presign"], 2, [0, 0.5, 0, 0.4, 1]]);

    // the review (2026-11-11): a browser fires the last upload event at loaded === total before the answer — a PUT refused
    // AFTER its whole body went up (R2's 403 on a signature or a size) must still never say 1
    made.length = 0;
    plans = [{ status: 403, events: [[10, 10]] }, { status: 200, events: [[10, 10]] }];
    const fullThenRefused: number[] = [];
    await uploadFile(png(), { scope, onProgress: (f) => fullThenRefused.push(f) });
    const firstPut = fullThenRefused.slice(0, fullThenRefused.indexOf(0, 1));
    check("UI1 the whole body sent, then a 403: the refused PUT says 0.99 at most, never 1; the retry's 2xx says 1", [made.length, fullThenRefused, firstPut.includes(1), Math.max(...firstPut)], [2, [0, 0.99, 0, 0.99, 1], false, 0.99]);

    plans = [{ status: 403, events: [] }, { status: 403, events: [] }];
    const refused = await uploadFile(png(), { scope, onProgress: () => {} }).then(() => "resolved", (e: Error) => e.message);
    plans = [{ drop: true, events: [[2, 10]] }, { drop: true, events: [] }];
    const dropped = await uploadFile(png(), { scope, onProgress: () => {} }).then(() => "resolved", (e: Error) => e.message);
    check("UI1 refused twice → \"upload failed (HTTP 403)\" (the fetch path's words); the connection dropped twice → \"the connection dropped\" (the toast: \"04.png: the connection dropped\")", [refused, dropped], ["upload failed (HTTP 403)", "the connection dropped"]);

    calls.length = 0;
    made.length = 0;
    await uploadFile(png(), { scope });
    check("UI1 no onProgress (an XMLHttpRequest there): the fetch PUT exactly as before, no XHR made", [calls, made.length], [["POST /api/upload/presign", "PUT https://r2.example/put?sig=2"], 0]);

    g.XMLHttpRequest = undefined;
    calls.length = 0;
    const noXhr: number[] = [];
    await uploadFile(png(), { scope, onProgress: (f) => noXhr.push(f) });
    check("UI1 onProgress with no XMLHttpRequest (a server, a test): the fetch PUT, no progress heard", [calls, made.length, noXhr], [["POST /api/upload/presign", "PUT https://r2.example/put?sig=2"], 0, []]);
  } finally {
    globalThis.fetch = realFetch;
    if (realXhr === undefined) delete g.XMLHttpRequest;
    else g.XMLHttpRequest = realXhr;
  }
}


// ── (o) Open in the Studio (OS1) ───────────────────────────────────────────────────────────────────────────────
{
  const STUDIO = { href: "/studio?mode=video&from=5df9ae93-5c36-8495-a48a-936d1ba86789", hint: "Opens Video with the clip, her pictures, the outfit, the props, the settings and the prompt exactly as Wan 3.0 got them. Nothing is spent until you press Run." };
  const v = (k: number, extra: Partial<LbItem> = {}): LbItem => ({
    key: `k${k}`, url: `${S}/generations/${USER}/r${k}/output_0.mp4`, video: true, ar: 9 / 16, ratio: "9:16", id: `e304`, name: "Video · Wan 3.0", seconds: 9, sources: [], info: [],
    file: { type: "MP4", bytes: null }, link: { href: "/workflows/builtin%3Avideo" }, facts: "18 Oct · Video · Wan 3.0", thumb: `${S}/generations/${USER}/r${k}/output_0.mp4`, ...extra,
  });
  const words = (html: string) => html.replace(/></g, ">|<").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").split("|").filter((x) => x.trim());
  const panel = (html: string) => html.slice(html.indexOf("<aside"));
  const withS = panel(renderToStaticMarkup(h(Lightbox, { items: [v(1, { studio: STUDIO })], openKey: "k1", onOpen: () => {} })));
  const without = panel(renderToStaticMarkup(h(Lightbox, { items: [v(1)], openKey: "k1", onOpen: () => {} })));
  const trend = panel(renderToStaticMarkup(h(Lightbox, { items: [v(1, { studio: STUDIO, link: { href: "https://www.instagram.com/reel/abc/", external: true } })], openKey: "k1", onOpen: () => {}, variant: "trending" })));
  // LD1 REPIN (2026-12-17, Adam: "open in studio in first imo instead of download"): Open in the Studio is the panel's
  // first action and its black one (dl mk-man main); Download original outlined under it
  check("(o) the panel: … Open in the Studio (black; its hint kept in the markup, never shown) · Download original (outlined) · Open workflow · Copy id; the link to the Studio's address", [
    words(withS).slice(-5), count(withS, `href="${STUDIO.href.replace(/&/g, "&amp;")}"`), count(withS, 'class="dl mk-man main"'), count(withS, 'class="dl ol"'), count(without, '<button type="button" class="dl">'),
  ], [["Open in the Studio", STUDIO.hint, "Download originalMP4", "Open workflow", "Copy id"], 1, 1, 1, 1]);
  check("(o) none without it; never on Trending", [count(without, "data-open-studio"), count(trend, "data-open-studio")], [0, 0]);
  const ph = renderToStaticMarkup(h(PhoneLightbox, { items: [v(1, { studio: STUDIO })], index: 0, onOpen: () => {}, infoOpen: true }));
  const sheet = ph.slice(ph.indexOf('<div class="plb-sheet"'));
  // LD1 REPIN (2026-12-17): the sheet in the desktop panel's order — Open in the Studio the black 48 px first action
  check("(o) phone: the details sheet — Open in the Studio (black 48 px) · Download original (outlined) · Copy id · Open workflow", [words(sheet), count(sheet, 'class="dl mk-man"'), count(sheet, 'class="dl ol"')], [["Video · Wan 3.0", "18 Oct · Video · Wan 3.0", "Open in the Studio", "Download original", "Copy id", "Open workflow"], 1, 1]);
}

// ── the inventory: no <video> at rest anywhere in src/components ─────────────────────────────────
// file → [how many <video> elements, why each may stay]. Everything else must use VideoStill.
const ALLOWED_VIDEO: Record<string, [number, string]> = {
  "src/components/playground/ModelPage.tsx": [1, "U4 (2026-10-12): the model page's output stage — a still with ▶ at rest, the player only after the click (controls)"],
  "src/components/ui/VideoStill.tsx": [2, "the probe (a video with no poster yet; capped) and the hover player"],
  "src/components/lightbox/Lightbox.tsx": [1, "the Hairline lightbox's stage player (the original, sound, our controls)"],
  "src/components/lightbox/PhoneLightbox.tsx": [1, "the phone lightbox's stage player (the original, sound, the play chip)"],
  "src/components/lightbox/ComparePair.tsx": [2, "U9 (2026-10-13) Side by side: the two stage players while compare is on — the original (muted, its own file) and the output (the sound); drawn in place of the stage player, only on the toggle"],
};
// preload="metadata" / preload="auto" may only appear in these (the probe / hover and the scrubber / stage players)
const ALLOWED_PRELOAD: Record<string, number> = {
  "src/components/ui/VideoStill.tsx": 2,
};
// slice C deletes these (2026-10-06) — not ours to judge
const SKIP_DIRS = ["src/components/board", "src/components/describe"];
const root = process.cwd();
function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return SKIP_DIRS.includes(relative(root, p)) ? [] : walk(p);
    return /\.(tsx|ts)$/.test(n) ? [p] : [];
  });
}
const stripComments = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
const videoSeen: Record<string, number> = {};
const preloadSeen: Record<string, number> = {};
for (const p of walk(join(root, "src/components"))) {
  const code = stripComments(readFileSync(p, "utf8"));
  const rel = relative(root, p);
  const v = count(code, /<video\b/);
  const pre = count(code, /preload="(metadata|auto)"/);
  if (v) videoSeen[rel] = v;
  if (pre) preloadSeen[rel] = pre;
}
const want = Object.fromEntries(Object.entries(ALLOWED_VIDEO).map(([f, [n]]) => [f, n]));
const sortObj = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));
check("inventory: <video> only in the players / stages (the allowlist)", sortObj(videoSeen), sortObj(want));
check("inventory: preload only in the probe / hover and the players", sortObj(preloadSeen), sortObj(ALLOWED_PRELOAD));
// VT2 (2026-10-25 — Daniel's change B: ONE volume for the whole app): every file that plays a <video> with sound follows
// src/lib/ui/volume.ts (followVolume / volumeRef / applyVolume); no fixed volume and no own per-page sound pref is left
// OP2 (2026-12-07): the Lightbox's stage players follow it through stageVideo (lightbox/stageVideo.ts: followVolume + the
// download released on unmount)
const followsVolume = (src: string) =>
  (/from "@\/lib\/ui\/volume"/.test(src) && /followVolume|volumeRef|applyVolume/.test(stripComments(src))) ||
  (/from "@\/components\/lightbox\/stageVideo"/.test(src) && /stageVideo\(/.test(stripComments(src)));
const volUsers = Object.keys(ALLOWED_VIDEO).filter((f) => followsVolume(readFileSync(join(root, f), "utf8")));
check("VT2 inventory: every player follows the app's one volume (the allowlist, all of it)", volUsers.sort(), Object.keys(ALLOWED_VIDEO).sort());
const fixed = walk(join(root, "src/components")).filter((p) => /\.volume\s*=\s*[0-9.]|SOUND_VOLUME|rs\.trending\.sound/.test(stripComments(readFileSync(p, "utf8")))).map((p) => relative(root, p));
check("VT2 inventory: no fixed volume, no SOUND_VOLUME, no rs.trending.sound pref in a component", fixed, []);

{
  const sv = readFileSync(join(root, "src/components/lightbox/stageVideo.ts"), "utf8");
  check("OP2 stageVideo: follows the volume and releases the download once the element left the page (pause, src off, load)",
    [/const off = followVolume\(v\);/.test(sv), /if \(!v\.isConnected\) releaseVideo\(v\);/.test(sv), /v\.pause\(\);\s*v\.removeAttribute\("src"\);\s*v\.load\(\);/.test(sv)],
    [true, true, true]);
  const lbFiles = ["Lightbox.tsx", "PhoneLightbox.tsx", "ComparePair.tsx", "CompareGrid.tsx"].map((f) => stripComments(readFileSync(join(root, "src/components/lightbox", f), "utf8")));
  check("OP2 every Lightbox video lets go of its file on unmount (stage, phone stage, the pair's two, the grid's tiles)",
    lbFiles.map((src) => (src.match(/stageVideo\(v\)|releaseWhenGone\(v\)/g) ?? []).length), [1, 1, 2, 1]);
}
console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
