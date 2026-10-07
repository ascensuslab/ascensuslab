// Media UI golden (INSTANT, 2026-10-06 — docs/INSTANT.md §1 rule 1 "a grid never opens a video", §3 "VideoStill";
// opus5-changes/2026-10-06-instant/b-video-still): offline, no network, no browser. The pure parts the stills run on
// (the error chain's steps, the probe's URL, the slot gate) and VideoStill / CardMedia / GenCard / the Studio gallery
// rendered to a string (react-dom/server — effects never run, so this is what a page paints before anything loads):
//   (a) a video on our storage → ONE <img>: the cdn-cgi variant of `…mp4.poster.jpg` at 400, no <video>
//   (b) an explicit poster on another host (Trending's poster_url) → that poster, untouched (thumbUrl passes it)
//   (c) another host's mp4 with no poster → no <img>, straight to the probe — which mounts only once near the
//       viewport and granted a slot (so nothing at first paint); its URL is `…#t=0.5`
//   (d) a blob: preview → the probe at once, <video preload="metadata"> on the bare blob URL
//   (e) the Studio gallery with three done video rows → three stills, zero <video>
//   (f) RB1 (2026-10-07): the feed with a workflow's runs — a video run about Aria → its poster still, ▶ its duration input,
//       her chip; an image run about her → ONE <img> of the picture's 400 variant (never a VideoStill / a poster on a
//       picture), no ▶; a run about nobody → no tile
// then uploadFile without a DOM (the poster capture is skipped, the video URL comes back), and an inventory of every
// <video> left in src/components/** against an explicit allowlist (players and stages only), plus no
// preload="metadata" / preload="auto" outside it.        npm run media:ui-golden   (exit 0 = N/N OK)
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import VideoStillMod, { PROBE_MAX, makeGate, probeSrc, stillSteps } from "@/components/ui/VideoStill";
import CardMediaMod from "@/components/CardMedia";
import GenCardMod from "@/components/studio/GenCard";
import VideoGalleryMod from "@/components/studio/VideoGallery";
import { StudioCtx, type StudioStore } from "@/components/studio/useStudioState";
import { uploadFile } from "@/lib/uploadClient";
import type { Job } from "@/lib/jobs";

// tsx loads the .tsx components as CommonJS: an ESM default import is then the whole module — take its `default`
const comp = <T,>(m: T): T => (typeof m === "function" ? m : (m as unknown as { default: T }).default);
const VideoStill = comp(VideoStillMod);
const CardMedia = comp(CardMediaMod);
const GenCard = comp(GenCardMod);
const VideoGallery = comp(VideoGalleryMod);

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

// ── the generation card and the Studio gallery ─────────────────────────────────────────────────
const doneRow = (id: string, url: string, startedAt: number): Job => ({
  id,
  dbId: id,
  seed: 0,
  prompt: "",
  width: 0,
  height: 0,
  status: "done",
  images: [url],
  startedAt,
  mode: "video",
  params: {},
});
{
  const gc = renderToStaticMarkup(
    h(GenCard, { j: doneRow("r1", OWN, 1), className: "st-tile st-cp-vid", video: true, thumbWidth: 200, play: { text: "0:09", className: "tl" }, onClick: () => {} }),
  );
  check("GenCard video: the still (200), no <video>", [imgSrcs(gc), count(gc, "<video")], [[OWN_THUMB(200)], 0]);
  check("GenCard video: the page's media class rides on the still", count(gc, 'class="rs-vstill st-gmedia"'), 1);

  const urls = [0, 1, 2].map((k) => OWN.replace("output_0", `output_${k}`));
  const store = {
    jobs: urls.map((u, k) => doneRow(`v${k}`, u, 1000 - k)),
    mode: "video",
    videoFilter: { kind: "all" },
    video: { characters: [] },
    setLightboxId: () => {},
    dismissCard: () => {},
    retrySwap: () => {},
    carousel: { retrySlide: () => {} },
  } as unknown as StudioStore;
  const e = renderToStaticMarkup(h(StudioCtx.Provider, { value: store }, h(VideoGallery)));
  check("(e) Studio: three tiles", count(e, /class="st-tile st-vtile done"/), 3);
  check("(e) Studio: zero <video>", count(e, "<video"), 0);
  check("(e) Studio: three stills, each its poster's 400 variant", imgSrcs(e), urls.map((u) => `${S}/cdn-cgi/image/width=400,quality=78,format=auto${u.slice(S.length)}.poster.jpg`));
  check("(e) Studio: the still carries the tile's reveal class", count(e, 'class="rs-vstill st-vstill"'), 3);
  check("(e) Studio: an old row with no length shows the bare ▶", count(e, ">▶</span>"), 3);
  check("(e) Studio: the tile's hover drives the still (the still lets the pointer through)", count(e, "pointer-events:none"), 3);
}

// ── (f) RB1: the feed's model runs about a character ─────────────────────────────────────────────────────────
{
  const ARIA = "c1a00000-0000-4000-8000-000000000001";
  const runJob = (id: string, kind: "video" | "image", url: string, startedAt: number, characterId: string | null): Job => ({
    ...doneRow(id, url, startedAt),
    mode: "model",
    kind,
    characterId,
    params: {
      run: {
        model: kind === "video" ? "alibaba/wan-3.0-prime/reference-to-video" : "google/nano-banana-2/edit-developer",
        name: kind === "video" ? "Wan 3.0 Prime Reference-to-Video" : "Nano Banana 2 Edit Developer",
        kind,
        endpoint: kind === "video" ? "generateVideo" : "generateImage",
        inputs: kind === "video" ? { prompt: "@Video1 …", duration: 5 } : { prompt: "her at the beach" },
        estimate: { usd: 0.31, row: "x", unit: "/s", units: 5, estimated: false, text: "x" },
        characterId,
        characterName: characterId ? "Aria" : undefined,
      },
      workflow: { runId: "0b5e7a11-2222-4333-8444-555566667777", stepId: "s", key: "video", attempt: 1 },
    },
  });
  const PIC = `${S}/generations/${USER}/5d0f5c2a-aaaa-4bbb-8ccc-dddd00002222/output_0.png`;
  const store = {
    jobs: [runJob("rv", "video", OWN, 1000, ARIA), runJob("ri", "image", PIC, 999, ARIA), runJob("rn", "video", OWN.replace("output_0", "output_9"), 998, null)],
    mode: "video",
    videoFilter: { kind: "all" },
    video: { characters: [] },
    setLightboxId: () => {},
    dismissCard: () => {},
    retrySwap: () => {},
    carousel: { retrySlide: () => {} },
  } as unknown as StudioStore;
  const f = renderToStaticMarkup(h(StudioCtx.Provider, { value: store }, h(VideoGallery)));
  check("(f) feed runs: two tiles (the run about nobody is out)", [count(f, /class="st-tile st-vtile done"/), count(f, 'data-id="rn"')], [2, 0]);
  check("(f) feed runs: the video's poster still, then the picture's own 400 variant (no poster on a picture)", imgSrcs(f), [
    OWN_THUMB(400),
    `${S}/cdn-cgi/image/width=400,quality=78,format=auto${PIC.slice(S.length)}`,
  ]);
  check("(f) feed runs: zero <video>, one ▶ (its duration input, 0:05), none on the picture", [count(f, "<video"), count(f, ">▶ 0:05</span>"), count(f, "▶")], [0, 1, 1]);
  check("(f) feed runs: her chip on both (the name it was made with)", count(f, '<span class="nm">Aria</span>'), 2);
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

// ── the inventory: no <video> at rest anywhere in src/components ─────────────────────────────────
// file → [how many <video> elements, why each may stay]. Everything else must use VideoStill.
const ALLOWED_VIDEO: Record<string, [number, string]> = {
  "src/components/ui/VideoStill.tsx": [2, "the probe (a video with no poster yet; capped) and the hover player"],
  "src/components/VideoScrubber.tsx": [1, "the trim scrubber — a player the user scrubs (the clip panel)"],
  "src/components/studio/ClipPanel.tsx": [1, "the clip panel's player — open only while the clip card is hovered / pinned"],
  "src/components/bar/Peek.tsx": [1, "a video slot's peek — mounted only while the slot is hovered"],
  "src/components/ui/MediaLightbox.tsx": [1, "the lightbox stage (controls, sound)"],
  "src/components/trending/TrendingRail.tsx": [1, "the side panel's stage player"],
  "src/components/trending/TrendingHighlights.tsx": [1, "its lightbox stage player"],
};
// preload="metadata" / preload="auto" may only appear in these (the probe / hover and the scrubber / stage players)
const ALLOWED_PRELOAD: Record<string, number> = {
  "src/components/ui/VideoStill.tsx": 2,
  "src/components/VideoScrubber.tsx": 1,
  "src/components/trending/TrendingRail.tsx": 1,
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

console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);
