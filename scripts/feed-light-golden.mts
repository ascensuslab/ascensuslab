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
//   D  (LS1, 2026-12-14, the owner: "images take longer time to load when in lightbox") EVERY page's Lightbox draws a
//      picture on our storage from its screen-sized 1200 px WebP (displayUrl — the Studio's stage already shows it) first,
//      the original over it once loaded and decoded; the page's tile preview (the Feed's) only under it while it loads;
//      the original waits for the light picture; the neighbours ahead ask the screen picture, never an original; the
//      phone's reference stage too. Repins in A, B and C are marked "LS1 REPIN".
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
const screen = (u: string) => `${S}/cdn-cgi/image/width=1200,quality=85,format=webp${u.slice(S.length)}`;

// ── A · the rule ─────────────────────────────────────────────────────────────────────────────────────────────────────
check("A tilePreviewOf = the tile's 400 px variant (the same URL FeedGrid draws); a non-storage url / a video pass through", [
  F.tilePreviewOf(pic), F.tilePreviewOf(pic) === T.thumbUrl(pic, 400), F.tilePreviewOf("https://elsewhere.example/a.png"), F.tilePreviewOf(`${S}/generations/u/v.mp4`),
], [tile, true, "https://elsewhere.example/a.png", `${S}/generations/u/v.mp4`]);

const base: Parameters<typeof L.stagePictureOf>[0] = { key: "k", url: pic, video: false, ar: 0.5625, ratio: "9:16", id: "x", name: "n", seconds: 0, sources: [], info: [], file: { type: "PNG" } };
const off = { feed: true, raw: false, original: false };
const lit = { ...base, light: tile };
const graded = { ...lit, raw: `${S}/generations/u/run/raw_0.png` };
const shown = { ...lit, display: `${S}/cdn-cgi/image/width=1200,quality=85,format=webp/generations/u/run/output_0.png` };
const ref = { ...lit, reference: { cut: `${S}/characters/u/c/cut.png` } as never };
// LS1 REPIN (2026-12-14): `light` = the file's screen-sized picture on every page; the page's tile preview is `tile` under it
check("A stagePictureOf: a light item → the original + its screen picture + its tile under it; none → the original + its screen picture; display wins over both", [
  L.stagePictureOf(lit, off), L.stagePictureOf(base, off), L.stagePictureOf(shown, off),
], [{ url: pic, display: null, light: screen(pic), tile }, { url: pic, display: null, light: screen(pic), tile: null }, { url: pic, display: shown.display, light: null, tile: null }]);
// LS1 REPIN: the raw on show and a reference get their OWN screen picture (never the graded tile); off-storage: the tile's preview or nothing
check("A the light never stands in for another picture: the raw on show → its own screen picture, no tile (graded off → the graded one + the tile); a reference → its copy's screen picture, no tile; off storage → the page's preview, else none; a video → null", [
  L.stagePictureOf(graded, { ...off, raw: true }), L.stagePictureOf(graded, off), L.stagePictureOf(ref, off),
  L.stagePictureOf({ ...base, url: "https://elsewhere.example/a.png", light: "https://elsewhere.example/a.png" }, off)?.light,
  L.stagePictureOf({ ...base, url: "https://elsewhere.example/a.png", light: "https://elsewhere.example/a-small.png" }, off),
  L.stagePictureOf({ ...lit, video: true }, off),
], [
  { url: graded.raw, display: null, light: screen(graded.raw), tile: null }, { url: pic, display: null, light: screen(pic), tile },
  { url: `${S}/characters/u/c/cut.png`, display: null, light: screen(`${S}/characters/u/c/cut.png`), tile: null },
  null, { url: "https://elsewhere.example/a.png", display: null, light: "https://elsewhere.example/a-small.png", tile: null }, null,
]);
// LS1 REPIN: the screen picture for every storage picture (was: the tile's preview, or the ORIGINAL for an item with none)
check("A stageRequestOf (the neighbours ahead): display, else the screen picture — never an original on our storage", [
  L.stageRequestOf(lit, off), L.stageRequestOf(shown, off), L.stageRequestOf(base, off), L.stageRequestOf(graded, { ...off, raw: true }),
  L.stageRequestOf({ ...base, url: "https://elsewhere.example/a.png" }, off),
], [screen(pic), shown.display, screen(pic), screen(graded.raw), "https://elsewhere.example/a.png"]);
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
  // SP-W5 3 REPIN (2026-12-12): + rest={item.key !== openedOn} (C pins it); LS1 REPIN: + key={pic.url} tile={pic.tile} (D)
  /pic\.display \? \([\s\S]{0,120}<Still[\s\S]{0,120}\) : pic\.light \? \([\s\S]{0,300}<StagePicture key=\{pic\.url\} url=\{pic\.url\} light=\{pic\.light\} tile=\{pic\.tile\} className="lb-img" rest=\{item\.key !== openedOn\} \/>/.test(lb),
  /<ZoomBox key=\{item\.key\}>[\s\S]{0,400}<StagePicture/.test(lb),
  /preloadRequestOf\(stagePictureOf\(adj, \{ feed: feedLb, raw: rawWanted, original: origWanted \}\), isOriginalLoaded\)/.test(lb),
], [true, true, true]);
check("B StagePicture: the original only after ORIGINAL_REST_MS, shown on load + decode, the light hidden after, the download dropped on leave", [
  // SP-W5 3 REPIN (2026-12-12): the rest is ORIGINAL_REST_MS unless `rest` is false (the opening item; C)
  // LS1 REPIN: the decode wait is whenDecoded's (the light picture's load uses it too); the light class carries the tile's lb-mid first (BB1 REPIN 2026-12-17: lb-fade — lb-mid is the stage row's name)
  /setTimeout\(\(\) => setWant\(true\), rest \? ORIGINAL_REST_MS : 0\)/.test(sp), /clearTimeout/.test(sp), /\{ask && \(/.test(sp),
  /im\.decode\(\)[\s\S]{0,80}\.then\(then\)/.test(sp) && /markOriginalLoaded\(url\);\s*whenDecoded\(e\.currentTarget, \(\) => setOn\(true\)\);/.test(sp),
  /removeAttribute\("src"\)/.test(sp), /lb-light\$\{tile \? ` lb-fade\$\{lit \? " in" : ""\}` : ""\}\$\{on \? " off" : ""\}/.test(sp), /lb-orig\$\{on \? " on" : ""\}/.test(sp),
], [true, true, true, true, true, true, true]);
const css = css0;
check("B the CSS: the original invisible until on, the light leaves only after the fade (no flash, no see-through cut-out)", [
  /img\.lb-orig\{opacity:0\}/.test(css), /img\.lb-orig\.on\{opacity:1;transition:opacity \.12s ease-out\}/.test(css), /img\.lb-light\.off\{opacity:0;transition:opacity 0s linear \.12s\}/.test(css),
], [true, true, true]);
check("B the phone stage draws the same light-first picture through the one rule (the item is already the file on show), stacked in .plb-lit; Compare and Download never read `light`", [
  // LS1 REPIN: + key={pic.url} tile={pic.tile}
  /const pic = stagePictureOf\(item, \{ feed: false, raw: false, original: false \}\);\s*if \(pic\?\.light\) \{\s*return \(\s*<div className="plb-lit">\s*<StagePicture key=\{pic\.url\} url=\{pic\.url\} light=\{pic\.light\} tile=\{pic\.tile\} className="plb-img" alt=\{item\.id\} \/>/.test(phone),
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
  // LS1 REPIN: else the rest AND the light picture in (D)
  check("B the stage takes over a load ahead of its own picture: once that url is loaded it asks for the original at once (no rest)", [
    /const ahead = useOriginalLoaded\(url\);\s*const ask = ahead \|\| \(want && lit\);/.test(sp), /\{ask && \(/.test(sp),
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
    // LS1 REPIN: + key / tile
    /<StagePicture key=\{pic\.url\} url=\{pic\.url\} light=\{pic\.light\} tile=\{pic\.tile\} className="lb-img" rest=\{item\.key !== openedOn\} \/>/.test(lb),
    /<StagePicture key=\{pic\.url\} url=\{pic\.url\} light=\{pic\.light\} tile=\{pic\.tile\} className="plb-img" alt=\{item\.id\} \/>/.test(phone),
  ], [true, true, true, true, true]);
}
// ── D LS1: every page draws its screen-sized picture first (2026-12-14) ──
{
  const O = await import("@/lib/studio/outputLightbox");
  const out = `${S}/characters/u/c/images/run/output_0.png`;
  const [studio] = O.plainTryItems([{ no: 3, url: out, video: false, model: "Seedream 5.5", at: 0 }]);
  const studioOpts = { feed: false, raw: false, original: false };
  const shared = src("src/components/studio/play/shared.tsx");
  check("D a Studio output (no light, no display: the item every page but the Feed hands over) → its screen picture first, no tile; the neighbours ahead ask that, never its original", [
    "light" in studio, L.stagePictureOf(studio, studioOpts), L.stageRequestOf(studio, studioOpts),
  ], [false, { url: out, display: null, light: screen(out), tile: null }, screen(out)]);
  check("D that screen picture is the very URL the Studio's stage already shows (shared.tsx Media big: displayUrl) — a cache hit when the Lightbox opens from there", [
    T.displayUrl(out) === screen(out), /const src = big \? displayUrl\(url\) : thumbUrl\(url, w\);/.test(shared),
  ], [true, true]);
  check("D the one original ahead now runs on every page (its rule keys on a light picture): after the shown original, the next one's — one at a time", [
    (await import("@/components/lightbox/loadedOriginals")).nextOriginalOf(0, 1, 2, (i) => L.stagePictureOf([studio, { ...studio, key: "b", url: `${S}/characters/u/c/images/run2/output_0.png` }][i], studioOpts), () => false),
  ], [`${S}/characters/u/c/images/run2/output_0.png`]);
  check("D StagePicture: the original is asked for only once the rest is over AND the light picture has loaded + decoded (they never share the line); a refused transformation falls back (thumbFallback) and still lets it in", [
    /const \[lit, setLit\] = useState\(false\);/.test(sp), /const ask = ahead \|\| \(want && lit\);/.test(sp),
    /src=\{light\}[\s\S]{0,400}onError=\{thumbFallback\}\s*onLoad=\{\(e\) => whenDecoded\(e\.currentTarget, \(\) => setLit\(true\)\)\}/.test(sp),
  ], [true, true, true]);
  check("D the tile (when the page gives one) draws at once under the light picture, which stays invisible until decoded then fades in; the tile goes after that fade", [
    /\{tile && \([\s\S]{0,120}<img src=\{tile\} alt="" aria-hidden="true" className=\{`\$\{className\} lb-light lb-tile\$\{lit \? " off" : ""\}`\}/.test(sp),
    /lb-light\$\{tile \? ` lb-fade\$\{lit \? " in" : ""\}` : ""\}\$\{on \? " off" : ""\}/.test(sp),
    /img\.lb-fade\{opacity:0\}/.test(css0), /img\.lb-fade\.in\{opacity:1;transition:opacity \.12s ease-out\}/.test(css0),
    // same specificity: .lb-light.off must come AFTER .lb-fade.in, so the light picture still leaves under the original
    css0.indexOf("img.lb-fade.in{") >= 0 && css0.indexOf("img.lb-fade.in{") < css0.indexOf("img.lb-light.off{"),
  ], [true, true, true, true, true]);
  check("D the phone's reference stage draws its screen picture first too (stagePictureOf on the reference, the copy while cut), keyed by its file", [
    /const light = stagePictureOf\(item, \{ feed: false, raw: false, original: !cut \}\)\?\.light \?\? null;/.test(phone),
    /<StagePicture key=\{url\} url=\{url\} light=\{light\} className="plb-img" alt=\{item\.id\} \/>/.test(phone),
    L.stagePictureOf({ ...base, reference: { cut: `${S}/characters/u/c/cut.png` } as never }, { ...studioOpts, original: true })?.light,
  ], [true, true, screen(pic)]);
  check("D Download, Compare and the zoom keep the original: nothing outside the stage reads the screen picture", [/download[^\n]*\.light\b/i.test(lb), /\.light\b/.test(cmp), /\.tile\b/.test(cmp)], [false, false, false]);
}
check("B the npm script", /"feed-light:golden": "tsx scripts\/feed-light-golden\.mts"/.test(src("package.json")), true);

console.log(`\n${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);
