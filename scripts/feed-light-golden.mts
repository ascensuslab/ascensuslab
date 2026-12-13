// OP12 D1 — the Feed Lightbox shows a lighter picture first (the owner, 12-08: "a lighter picture first, then the full-size
// one"; docs/changes/2026-12-08-op12-feed-light.md). Offline, free, no network.
//   A  the rule: tilePreviewOf = the tile's own 400 px variant; lightboxItemOf carries it as `light` for a picture (never a
//      video; the original stays `url`); stagePictureOf / stageRequestOf: display first, else light, else the original; never
//      light with the raw on show, for a reference, or when the light is the original itself (a non-storage url)
//   B  the wiring: FeedGrid's tile and the Lightbox's light picture read the one rule; the stage draws StagePicture for a
//      light item, on the desktop and the phone; the original waits ORIGINAL_REST_MS (not when already loaded this visit),
//      shows only once decoded, its download dropped on leave; the neighbours ahead ask stageRequestOf; Download and
//      Compare never read `light`
//   C  (SP-W5 3, 2026-12-12) the item the desktop Lightbox OPENS on asks its original at once: there is no step to rest
//      from, and the one loaded ahead still waits for its load; the first step clears it, so every item stepped to keeps
//      ORIGINAL_REST_MS; the phone keeps the rest
//                                                                     npm run feed-light:golden   (exit 0 = N/N OK)
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const src = (p: string) => readFileSync(join(ROOT, p), "utf8");
/** the source without comments (a pin on code, not on the words about it) */
const code = (p: string) => src(p).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1").replace(/\{\s*\}/g, "{}");

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) {
    pass++;
    console.log(`PASS  ${name}`);
  } else {
    fail++;
    console.log(`FAIL  ${name}\n  got  ${g?.slice(0, 900)}\n  want ${w?.slice(0, 900)}`);
  }
}

const { BRAND } = await import("@/lib/brand");
const T = await import("@/lib/thumb");
const L = await import("@/components/lightbox/lightboxModel");
const F = await import("@/components/feed/feedItems");
const S = BRAND.storageUrl;
const pic = `${S}/generations/u/run/output_0.png`;
const tile = `${S}/cdn-cgi/image/width=400,quality=78,format=auto/generations/u/run/output_0.png`;

// ── A · the rule ─────────────────────────────────────────────────────────────────────────────────────────────────────
check("A tilePreviewOf = the tile's 400 px variant (the same URL FeedGrid draws); a non-storage url / a video pass through", [
  F.tilePreviewOf(pic), F.tilePreviewOf(pic) === T.thumbUrl(pic, 400), F.tilePreviewOf("https://elsewhere.example/a.png"), F.tilePreviewOf(`${S}/generations/u/v.mp4`),
], [tile, true, "https://elsewhere.example/a.png", `${S}/generations/u/v.mp4`]);

const base: Parameters<typeof L.stagePictureOf>[0] = { key: "k", url: pic, video: false, ar: 0.5625, ratio: "9:16", id: "x", name: "n", seconds: 0, sources: [], info: [], file: { type: "PNG" } };
const off = { feed: true, raw: false, original: false };
const lit = { ...base, light: tile };
const graded = { ...lit, raw: `${S}/generations/u/run/raw_0.png` };
const shown = { ...lit, display: `${S}/cdn-cgi/image/width=1200,quality=85,format=webp/generations/u/run/output_0.png` };
const ref = { ...lit, reference: { cutout: `${S}/characters/u/c/cut.png` } as never };
check("A stagePictureOf: a light item → the original + its light; none → the original alone; display wins over light", [
  L.stagePictureOf(lit, off), L.stagePictureOf(base, off), L.stagePictureOf(shown, off)?.light, L.stagePictureOf(shown, off)?.display === shown.display,
], [{ url: pic, display: null, light: tile }, { url: pic, display: null, light: null }, null, true]);
check("A the light never stands in for another picture: the raw on show → none (graded off → the light); a reference → none; light = url (non-storage) → none; a video → null", [
  L.stagePictureOf(graded, { ...off, raw: true }), L.stagePictureOf(graded, off)?.light, L.stagePictureOf(ref, off)?.light,
  L.stagePictureOf({ ...base, url: "https://elsewhere.example/a.png", light: "https://elsewhere.example/a.png" }, off)?.light, L.stagePictureOf({ ...lit, video: true }, off),
], [{ url: graded.raw, display: null, light: null }, tile, null, null, null]);
check("A stageRequestOf (the neighbours ahead): display, else light, else the original — never a light item's original", [
  L.stageRequestOf(lit, off), L.stageRequestOf(shown, off), L.stageRequestOf(base, off), L.stageRequestOf(graded, { ...off, raw: true }),
], [tile, shown.display, pic, graded.raw]);
check("A lbShownOf with the raw on drops the light (it is the graded picture's preview); raw off keeps it", [
  L.lbShownOf(graded, true).light, L.lbShownOf(graded, false).light,
], [null, tile]);
check("A the rest before an original is asked for: a quarter second (a fast step asks for nothing)", L.ORIGINAL_REST_MS, 250);

// lightboxItemOf on a real FeedItem shape: a picture carries light, a video none; url stays the original
const fi = (video: boolean, url: string) => ({ key: "r#0", url, video, ar: 0.5625, ratio: "9:16", id: "x", name: "n", seconds: 0, k: 0, job: { id: "r", dbId: "r", params: {}, status: "done", prompt: "", startedAt: 0 } }) as never;
const lp = F.lightboxItemOf(fi(false, pic));
const lv = F.lightboxItemOf(fi(true, `${S}/generations/u/run/output_0.mp4`));
check("A lightboxItemOf: a picture → light = the tile's preview, url = the original; a video → no light", [lp.light, lp.url, "light" in lv], [tile, pic, false]);

// ── B · the wiring ───────────────────────────────────────────────────────────────────────────────────────────────────
const grid = code("src/components/feed/FeedGrid.tsx");
const lb = code("src/components/lightbox/Lightbox.tsx");
const sp = code("src/components/lightbox/StagePicture.tsx");
const phone = code("src/components/lightbox/PhoneLightbox.tsx");
const cmp = code("src/components/lightbox/ComparePair.tsx");
const css0 = src("src/components/lightbox/lightbox.css");
check("B FeedGrid's tile draws tilePreviewOf (the one rule), no second 400 px expression", [/src=\{tilePreviewOf\(src\)\}/.test(grid), /thumbUrl\(src, 400\)/.test(grid)], [true, false]);
check("B the stage: display → Still, else light → StagePicture (inside ZoomBox, keyed per item), else the original; the preload reads stagePictureOf + preloadRequestOf", [
  // SP-W5 3 REPIN (2026-12-12): + rest={item.key !== openedOn} (C pins it)
  /pic\.display \? \([\s\S]{0,120}<Still[\s\S]{0,120}\) : pic\.light \? \([\s\S]{0,80}<StagePicture url=\{pic\.url\} light=\{pic\.light\} className="lb-img" rest=\{item\.key !== openedOn\} \/>/.test(lb),
  /<ZoomBox key=\{item\.key\}>[\s\S]{0,400}<StagePicture/.test(lb),
  /preloadRequestOf\(stagePictureOf\(adj, \{ feed: feedLb, raw: rawWanted, original: origWanted \}\), isOriginalLoaded\)/.test(lb),
], [true, true, true]);
check("B StagePicture: the original only after ORIGINAL_REST_MS, shown on load + decode, the light hidden after, the download dropped on leave", [
  // SP-W5 3 REPIN (2026-12-12): the rest is ORIGINAL_REST_MS unless `rest` is false (the opening item; C)
  /setTimeout\(\(\) => setWant\(true\), rest \? ORIGINAL_REST_MS : 0\)/.test(sp), /clearTimeout/.test(sp), /\{ask && \(/.test(sp),
  /im\.decode\(\)[\s\S]{0,80}setOn\(true\)/.test(sp), /removeAttribute\("src"\)/.test(sp), /lb-light\$\{on \? " off" : ""\}/.test(sp), /lb-orig\$\{on \? " on" : ""\}/.test(sp),
], [true, true, true, true, true, true, true]);
const css = css0;
check("B the CSS: the original invisible until on, the light leaves only after the fade (no flash, no see-through cut-out)", [
  /img\.lb-orig\{opacity:0\}/.test(css), /img\.lb-orig\.on\{opacity:1;transition:opacity \.12s ease-out\}/.test(css), /img\.lb-light\.off\{opacity:0;transition:opacity 0s linear \.12s\}/.test(css),
], [true, true, true]);
check("B the phone stage draws the same light-first picture through the one rule (the item is already the file on show), stacked in .plb-lit; Compare and Download never read `light`", [
  /const pic = stagePictureOf\(item, \{ feed: false, raw: false, original: false \}\);\s*if \(pic\?\.light\) \{\s*return \(\s*<div className="plb-lit">\s*<StagePicture url=\{pic\.url\} light=\{pic\.light\} className="plb-img" alt=\{item\.id\} \/>/.test(phone),
  /<Stage key=\{item\.key\} item=\{view\}/.test(phone), /\.plb-lit\{position:relative;width:100%;height:100%\}/.test(css0), /\.plb-lit>\.plb-img\{position:absolute;inset:0\}/.test(css0),
  /\.light\b/.test(cmp), /download[^\n]*\.light\b/i.test(lb),
], [true, true, true, true, false, false]);
const lo = code("src/components/lightbox/loadedOriginals.ts");
check("B an original already loaded on this page (a step back, the Raw toggle, the one loaded ahead) is drawn at once: no rest, no fade, no decode wait, over its preview until its load (the preview hidden then), its download cancelled on a step away (ref orig); the stage's own load writes it; the preview falls back to the original if its transformation is refused", [
  /const \[seen\] = useState\(\(\) => isOriginalLoaded\(url\)\);/.test(sp),
  /if \(seen\) \{[\s\S]{0,500}<img src=\{light\}[^>]*lb-light\$\{on \? " gone" : ""\}[\s\S]{0,200}<img ref=\{orig\} src=\{url\} alt=\{alt\} className=\{`\$\{className\} lb-seen`\} draggable=\{false\} data-original onLoad=\{\(\) => setOn\(true\)\} \/>/.test(sp),
  /img\.lb-seen\{background:transparent\}/.test(css0) && /img\.lb-light\.gone\{visibility:hidden\}/.test(css0),
  /markOriginalLoaded\(url\);/.test(sp), /<img src=\{light\}[^>]*onError=\{thumbFallback\}/.test(sp), /const loaded = new Set/.test(sp),
], [true, true, true, true, true, false]);
check("B ONE original ahead: only once the one on show has loaded, the next in the last step's direction, kept on a step to it, cancelled on a step elsewhere / close (aheadActionOf), never when saving data, written to loadedOriginals on load", [
  /const shownLoaded = useOriginalLoaded\(shownPic\?\.light \? shownPic\.url : null\);/.test(lb),
  /const nextOriginal = item && shownLoaded \? nextOriginalOf\(index, walk\.dir, items\.length, \(i\) => stagePictureOf\(items\[i\], stageOpts\), isOriginalLoaded\) : null;/.test(lb),
  /if \(index !== walk\.index\) setWalk\(\{ index, dir: index >= 0 && walk\.index >= 0 && index < walk\.index \? -1 : 1 \}\);/.test(lb),
  /if \(\(navigator[^\n]*saveData\) return cancelAhead\(\);/.test(lb),
  /const a = aheadActionOf\(\{ shown: aheadShown, shownLoaded, next: nextOriginal, inflight: aheadInFlight\(\) \}\);\s*if \(a\.cancel\) cancelAhead\(\);\s*if \(a\.start\) startAhead\(a\.start\);\s*\}, \[aheadShown, shownLoaded, nextOriginal\]\);/.test(lb),
  /if \(!open\) return;\s*return \(\) => releaseAhead\(\);\s*\}, \[open\]\);/.test(lb),
  /im\.onload = \(\) => \{\s*markOriginalLoaded\(url\);/.test(lo), /if \(inflight && !inflight\.im\.complete\) \{\s*inflight\.im\.src = "";/.test(lo),
  /listeners/.test(lo) && /useSyncExternalStore/.test(lo),
], [true, true, true, true, true, true, true, true, true]);
{
  const O = await import("@/components/lightbox/loadedOriginals");
  const at = (m: Record<number, { url: string; light: string | null } | null>) => (i: number) => m[i] ?? null;
  const pics = { 0: { url: "o0", light: "l0" }, 1: { url: "o1", light: "l1" }, 2: { url: "o2", light: null }, 3: { url: "o3", light: "l3" } };
  const none = () => false;
  check("B nextOriginalOf: the next in the step's direction; none past either end, for an item with no light (a video, the raw on show, a display item), or one already loaded", [
    O.nextOriginalOf(0, 1, 4, at(pics), none), O.nextOriginalOf(1, -1, 4, at(pics), none), O.nextOriginalOf(0, -1, 4, at(pics), none), O.nextOriginalOf(3, 1, 4, at(pics), none),
    O.nextOriginalOf(1, 1, 4, at(pics), none), O.nextOriginalOf(0, 1, 4, at(pics), (u) => u === "o1"), O.nextOriginalOf(2, 1, 4, at({ 3: null }), none),
  ], ["o1", "o0", null, null, null, null, null]);
  const act = (shown: string | null, shownLoaded: boolean, next: string | null, inflight: string | null) => O.aheadActionOf({ shown, shownLoaded, next, inflight });
  check("B aheadActionOf: a step TO the picture in flight keeps it while not loaded; loaded (the stage's own load first) → the leftover cancelled and the next started; the one on show loaded → start the next; the next already in flight → keep; a step elsewhere → cancel; nothing loaded yet → nothing starts", [
    act("o1", false, null, "o1"), act("o1", true, "o2", "o1"), act("o0", true, "o1", null), act("o0", true, "o1", "o1"), act("o3", false, null, "o1"), act("o3", true, "o4", "o1"), act("o0", false, "o1", null), act(null, false, null, "o1"),
  ], [
    { cancel: false, start: null }, { cancel: true, start: "o2" }, { cancel: false, start: "o1" }, { cancel: false, start: null }, { cancel: true, start: null }, { cancel: true, start: "o4" }, { cancel: false, start: null }, { cancel: true, start: null },
  ]);
  check("B the stage takes over a load ahead of its own picture: once that url is loaded it asks for the original at once (no rest)", [
    /const ahead = useOriginalLoaded\(url\);\s*const ask = want \|\| ahead;/.test(sp), /\{ask && \(/.test(sp),
  ], [true, true]);
  const pk = (url: string, light: string | null, display: string | null = null) => ({ url, light, display });
  check("B preloadRequestOf: a neighbour whose original this page loaded → that original (held, no download); else its display / light / original as its stage asks; nothing → null", [
    O.preloadRequestOf(pk("o1", "l1"), (u) => u === "o1"), O.preloadRequestOf(pk("o1", "l1"), none), O.preloadRequestOf(pk("o2", null, "d2"), (u) => u === "o2"), O.preloadRequestOf(pk("o3", null), none), O.preloadRequestOf(null, none),
  ], ["o1", "l1", "d2", "o3", null]);
  check("B the one loaded ahead stays held after its load (until the next replaces it or the close): startAhead keeps it in `held`, its load does not drop it, releaseAhead (the close) does", [
    /inflight = mine;\s*held = im;/.test(lo), /im\.onload = \(\) => \{\s*markOriginalLoaded\(url\);\s*if \(inflight === mine\) inflight = null;\s*\};/.test(lo),
    /export function releaseAhead\(\): void \{\s*cancelAhead\(\);\s*held = null;/.test(lo),
  ], [true, true, true]);
  O.markOriginalLoaded("u1");
  check("B markOriginalLoaded / isOriginalLoaded", [O.isOriginalLoaded("u1"), O.isOriginalLoaded("u2")], [true, false]);
}
check("B the neighbour preload (OP12 follow-up): a video neighbour → the still its stage shows first (its poster), no blank stage before its first frame", /if \(adj\.video\) return adj\.poster \?\? displayStillOf\(adj\.url\) \?\? "";/.test(lb), true);
check("B the Lightbox's links are not prefetched (each step prefetched Open in Studio / Open in Carousel / Open workflow for nothing)", [
  (src("src/components/lightbox/Lightbox.tsx").match(/<Link [^>]*prefetch=\{false\}/g) ?? []).length, (src("src/components/lightbox/PhoneLightbox.tsx").match(/<Link [^>]*prefetch=\{false\}/g) ?? []).length,
  /<Link href=\{carouselEngineHref\(url\)\}[^>]*prefetch=\{false\}/.test(src("src/components/lightbox/OpenCarousel.tsx")),
  (src("src/components/lightbox/Lightbox.tsx").match(/<Link /g) ?? []).length, (src("src/components/lightbox/PhoneLightbox.tsx").match(/<Link /g) ?? []).length,
], [2, 2, true, 2, 2]);
// CR1 REPIN (2026-12-12): + the phone's reel bar (Do manually in Copy this reel…'s place) — three links, none prefetched
check("B Trending's Do manually row in the Lightbox is not prefetched (live: 2 Studio prefetches per reel step)", [
  (src("src/components/trending/copy/DoManually.tsx").match(/<Link href=\{r\.href\} prefetch=\{false\}/g) ?? []).length,
  (src("src/components/trending/copy/DoManually.tsx").match(/<Link /g) ?? []).length,
], [3, 3]);
{
  // OP12 store stills: a store file (trends/…) shows the store's own <name>.jpg; ours keeps .mp4.poster.jpg
  const P = await import("../src/lib/poster");
  const { storageBase } = await import("../src/lib/brand");
  const S = storageBase();
  check("B displayStillOf: a store reel, its _p preview, a post's video, media/ → <name>.jpg", [
    P.displayStillOf(`${S}/trends/profiles/instagram_x/DadS6f5x3wz.mp4`),
    P.displayStillOf(`${S}/trends/profiles/instagram_x/DadS6f5x3wz_p.mp4`),
    P.displayStillOf(`${S}/trends/profiles/instagram_x/posts/C46f_2.mp4#t=0.5`),
    P.displayStillOf(`${S}/trends/media/-100_1819.mp4?x=1`),
  ], [`${S}/trends/profiles/instagram_x/DadS6f5x3wz.jpg`, `${S}/trends/profiles/instagram_x/DadS6f5x3wz.jpg`, `${S}/trends/profiles/instagram_x/posts/C46f_2.jpg`, `${S}/trends/media/-100_1819.jpg`]);
  check("B displayStillOf: ours, a trending/ copy, another host, a picture, blob:, a 2-segment trends key", [
    P.displayStillOf(`${S}/generations/u1/r1/output_0.mp4`),
    P.displayStillOf(`${S}/trending/tiktok/profile_tiktok_1/0.mp4`),
    P.displayStillOf("https://cdn.example.com/trends/a/b.mp4"),
    P.displayStillOf(`${S}/trends/media/x.jpg`),
    P.displayStillOf("blob:https://x/1"),
    P.displayStillOf(`${S}/trends/x.mp4`),
  ], [`${S}/generations/u1/r1/output_0.mp4.poster.jpg`, `${S}/trending/tiktok/profile_tiktok_1/0.mp4.poster.jpg`, null, null, null, `${S}/trends/x.mp4.poster.jpg`]);
  check("B posterUrlOf (writers / checkers) unchanged for a store file", P.posterUrlOf(`${S}/trends/media/-100_1819.mp4`), `${S}/trends/media/-100_1819.mp4.poster.jpg`);
  // (SP-W5 14: the chain moved to lib/tileStill.ts, unchanged; VideoStill imports it)
  const V = await import("../src/lib/tileStill");
  check("B stillSteps: a carried poster still wins over the store rule", V.stillSteps(`${S}/trends/media/-100_1819.mp4`, `${S}/trends/media/other.jpg`, 64).map((x) => (x.kind === "img" ? x.url : x.kind)), [`${S}/cdn-cgi/image/width=64,quality=78,format=auto/trends/media/other.jpg`, `${S}/trends/media/other.jpg`, "probe"]);
  check("B stillSteps: a store reel's whole chain — its .jpg resized, bare, then our own still (the 15 that have only it), then the probe", V.stillSteps(`${S}/trends/profiles/x/A_p.mp4`, null, 200).map((x) => (x.kind === "img" ? x.url : x.kind)), [`${S}/cdn-cgi/image/width=200,quality=78,format=auto/trends/profiles/x/A.jpg`, `${S}/trends/profiles/x/A.jpg`, `${S}/cdn-cgi/image/width=200,quality=78,format=auto/trends/profiles/x/A_p.mp4.poster.jpg`, "probe"]);
  const disp = ["src/components/lightbox/Lightbox.tsx", "src/components/lightbox/PhoneLightbox.tsx", "src/components/lightbox/ComparePair.tsx", "src/components/lightbox/CompareGrid.tsx", "src/components/lightbox/LightboxEditors.tsx", "src/components/studio/play/tools/KeyframePlayer.tsx", "src/components/studio/play/shared.tsx", "src/components/studio/play/composer/stills.ts", "src/components/studio/play/source/dragMedia.tsx", "src/lib/shell/shellSeed.ts"] /* the (app) layout's ambient still, moved there with OP9's early flush; CR1: TrendingMaking draws no still (the Copy sheet's reel thumb left with it) */;
  check("B the display places use displayStillOf, never posterUrlOf", disp.filter((f) => /\bposterUrlOf\b/.test(src(f)) || !/\bdisplayStillOf\(/.test(src(f))), []);
  check("B the writers keep posterUrlOf", ["src/lib/posterServer.ts", "src/lib/trending/copy.ts", "src/lib/faststart.ts"].filter((f) => /displayStillOf/.test(src(f))), []);
}
// ── C the opening item asks at once (SP-W5 3) ──
{
  check("C StagePicture: `rest` defaults to true and only shortens the wait to the next task (a timer still: a dev double effect keeps the src)", [
    /rest = true/.test(sp), /const \[want, setWant\] = useState\(seen\);/.test(sp), /setTimeout\(\(\) => setWant\(true\), rest \? ORIGINAL_REST_MS : 0\)/.test(sp),
  ], [true, true, true]);
  check("C the Lightbox: the key it opens on (set on open, and on a first render already open), cleared on the first step or the close; the stage rests on every other item; the phone keeps the rest", [
    /const \[openedOn, setOpenedOn\] = useState<string \| null>\(drawn \? openKey : null\);/.test(lb),
    /if \(drawn !== wasOpen\) setOpenedOn\(drawn \? openKey : null\);\s*if \(drawn !== wasOpen\) \{\s*setWasOpen\(drawn\);/.test(lb),
    /if \(openedOn && item && item\.key !== openedOn\) setOpenedOn\(null\);/.test(lb),
    /<StagePicture url=\{pic\.url\} light=\{pic\.light\} className="lb-img" rest=\{item\.key !== openedOn\} \/>/.test(lb),
    /<StagePicture url=\{pic\.url\} light=\{pic\.light\} className="plb-img" alt=\{item\.id\} \/>/.test(phone),
  ], [true, true, true, true, true]);
}
check("B the npm script", /"feed-light:golden": "tsx scripts\/feed-light-golden\.mts"/.test(src("package.json")), true);

console.log(`\n${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);
