// The Playground cards' pictures (PC1, 2026-10-31 — docs/MODELS.md "The cards' pictures"; part 2 "the logos" the same day).
// Run: `npx tsx scripts/models-pictures.mts` (or `npm run models:pictures`).
//
// What a run does:
//  1. Reads the one catalog the Playground shows (unified.ts listUnified({ all: true }) through catalogView's catalogRows —
//     the media snapshot + curated, the chat models, the GPU worker) and makes the TARGETS: the 16 family files
//     (`<familySlugOf>`, the fallback) and one file per (developer × family) pair the rows hold (`vendorFamilySlugOf` =
//     `<developerSlugOf>__<familySlugOf>`). The slug functions are catalogView's (Agent A's contract), imported, not
//     re-implemented.
//  2. Draws one SVG per target (composition v2 below), has sharp rasterise it at 1024 × 1024 and encodes WebP: lossless when
//     that fits in 80 KB, else lossy q 90 (q 82 if that still does not fit).
//  3. Writes public/models/<slug>.webp SAFELY. public/models/manifest.json records the sha256 of every file this script
//     wrote ({ "generated": { "<slug>": "<sha256>" } }). A target file that is missing → written and recorded; present with
//     the sha of its record → ours: re-rendered when the bytes change ("written"), else "unchanged"; present with another
//     sha, or with no record → a designed file (Daniel's): LEFT ALONE, reported "designed (kept)", and its record dropped.
//     To go back to the generated picture, delete the designed file and run again. A file of ours that is no longer a
//     target (a pair the catalog lost) is kept and reported "stale (ours)".
//  4. Lists public/models/*.webp — every file, designed or generated, per-model (/models/<modelSlugOf>.webp), developer ×
//     family or family — and writes src/components/playground/modelPictures.ts from that listing (MODEL_PICTURES sorted +
//     MODEL_PICTURE_SET): the Playground reads that module, never the network. Drop a file in the folder, run this, and
//     the card picks it.
//  It prints one line per file (written / unchanged / designed (kept) / stale (ours), its size in bytes), then the count
//  and the total bytes. Exit 1 when a picture it would write is over 80 KB, not 1024 × 1024, or draws inside the safe margin
//  (that file is then NOT written), or when a .webp in the folder is not named as a slug (left out of the module: rename it).
//
// The composition rule — every picture follows it; a new family is one FAMILIES entry, a new developer one LOGOS line:
//  - The box is 1024 × 1024; nothing is drawn inside the 8 % safe margin (82 px) on any side (checked on every render).
//  - The ground: one soft dark-neutral gradient, #26272e top-left → #1b1c21 bottom-right (never pure black, never white:
//    the picture brings its own ground and sits as well on the light tile as on the dark one).
//  - The ink: silver-white #eceef2 for the OUTPUT, the hero. The INPUT is drawn the same way at 55 % (group opacity).
//    Photo backdrops are slate #393b44; sprocket holes and badge glyphs #1c1d22. One quiet accent, gold #e6c36a (the
//    family of the app's --m-mark, "the text the user changed"), used sparingly, only in the OUTPUT, and only for the
//    thing that changed: the speed lines, the restyled outfit, the swapped face, the sharpened corners, the speech, the
//    turn. (Gold on the slate goes olive under alpha: the accent is always drawn solid.)
//  - THE DRAWING (input → output): input LEFT, output RIGHT, both centred on y 512. Every glyph is drawn in a 400 × 500
//    slot (4:5, a portrait) centred on its origin. The OUTPUT slot sits at (742, 512), scale 1 (500 high = 49 % of the
//    box, x 542–942); the INPUT slot at (230, 512), scale 0.74 (296 × 370 = 36 %, x 82–378). Between them the same arrow
//    on every card: ARROW_D, ink at 85 %, stroke 26 (2.5 %), round caps and joins, x 399–519.
//  - Filled, bold shapes: at 36 px a family card must still read "small shape → bigger shape". Strokes are 20 in the slot
//    (≥ 14 px in the box after the input's 0.74); the frame's edge is 20, its corner 11 % of its width (≥ 28).
//  - The recurring subject: a portrait bust (a head over rounded shoulders, BUST_*) inside a rounded photo frame — the
//    same bust everywhere a photo appears, scaled with its frame, the shoulders running off the frame's bottom.
//  - Composition v2 (part 2, Daniel 2026-10-31: "make like a logo based cards"):
//    · a FAMILY file (`<family>`): the drawing as above is the hero, plus the provider disc;
//    · a DEVELOPER × FAMILY file (`<developer>__<family>`): the HERO is the developer's logo, fitted (its drawn extent,
//      measured) into a 300 × 300 box centred at (512, 440) (Daniel's pick D, 2026-10-31: of A–E he chose the smaller logo + the larger strip) — a wordmark takes the box's width, a square mark its height;
//      a mono file in the ink, a colour file as it is; the MONOGRAM where LOGOS has no file (the developer word's initials:
//      the first letter of its first two words, Helvetica Neue 700 in the ink, in a ring of the box's size, stroke 14, ink
//      at 35 %). Under it THE STRIP: the drawing scaled 0.46 about its centre, centred at (512, 820) (x 314–710, y 705–935);
//    · the PROVIDER DISC, top right on all three: a 168 px disc of #1b1c21 with a 3 px ring (ink at 30 %) centred at
//      (858, 166) — its right edge at 942, its top at 82: the corner of the safe margin — the serving provider's mark fitted
//      into 112 × 112 in the ink (Daniel: at 80 the OpenRouter mark was a blob on the tile); the family decides the
//      provider: chat → OpenRouter, face-swap → RunPod, else Atlas Cloud. (The pictures may show the provider — Daniel's
//      word, part 2; the product's strings still never name one.)
//  - The logos: scripts/models-pictures/logos/*.svg (lobe-icons, MIT; runpod.svg from runpod.io — ATTRIBUTION.md there),
//    kept byte for byte as shipped; the app's own models carry public/brand/mark.svg. The Wan models (catalogView's
//    isWanId → the developer slug "wan", Daniel 2026-10-31: Wan's own mark, not Alibaba's) carry wan.png. A mark with no
//    vector may be a .png: cropped to its drawn extent, resized by sharp (lanczos) to its fitted size and embedded as a
//    data: image; a .svg of the same name wins when there is one. No marketing art.
//
// The glyph vocabulary (one function each, composed per family):
//  text       three rounded bars of falling length (a prompt)
//  photo      a rounded frame (slate backdrop, ink edge) with the bust
//  photos     two photos tilted ±11° out behind a third, larger and lower (references)
//  film       an ink plate with a window (the bust) and five sprocket holes in the band above and below
//  wave       nine rounded vertical bars of varying height
//  soft       any glyph smaller and blurred (feGaussianBlur 9) — the low-resolution input
//  video      the photo with the bust moved right, three gold speed lines behind its head, a play badge top-right
//  talking    the photo with the bust, two gold sound arcs at the mouth, and the play badge
//  cube       an isometric cube, faces in three inks (+ a gold "turn" arc under it for Image to 3D)
//  textBlock  a rounded frame with four lines (the last one short)
//  corners    four gold viewfinder corners around the output (the sharpened edge, upscales)
//  faceIn     a round face frame (an avatar: the bust, ink) cut into a target photo's corner; the swap's output is the
//             target photo with the face gold
//  chatIn     a small photo over a two-bar text line
// Per family (input → output):
//  text-to-image  text → photo                 image-to-image  photo → photo, the outfit gold (the changed area)
//  upscale-image  soft small photo → photo + corners              text-to-video  text → video
//  image-to-video photo → video                reference-to-video  photos → video
//  video-to-video film → film, the outfit gold upscale-video  soft small film → film + corners
//  audio-to-video wave + photo → talking       text-to-audio  text → wave
//  audio-to-text  wave → textBlock             video-to-text  film → textBlock
//  image-to-3d    photo → cube + turn          text-to-3d     text → cube
//  chat           chatIn → textBlock           face-swap      faceIn → photo, the face gold
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const DIR = join(ROOT, "public/models");
const MANIFEST = join(DIR, "manifest.json");
const MODULE = join(ROOT, "src/components/playground/modelPictures.ts");
const REL = (abs: string) => abs.slice(ROOT.length + 1);

// ── the rule's numbers ────────────────────────────────────────────────────────────────────────────────────────────────
const BOX = 1024, SAFE = 82, LIMIT = 80 * 1024;
const GROUND = ["#26272e", "#1b1c21"] as const;
const INK = "#eceef2", ACC = "#e6c36a", CARD = "#393b44", HOLE = "#1c1d22";
const DIM = 0.55;
const SW = 20; // every stroke, in slot units
const IN = { x: 230, y: 512, s: 0.74 }, OUT = { x: 742, y: 512, s: 1 };
const ARROW_D = "M412 512H506M470 476L506 512L470 548";
const r2 = (v: number) => Math.round(v * 100) / 100;

/** The defs of one picture (clip paths, the blur) and its id counter. */
class Svg {
  defs: string[] = [];
  private n = 0;
  id(prefix: string) { return `${prefix}${++this.n}`; }
}

// ── the bust: designed for a 460-high window (the 400 × 500 frame's inside), origin = the window's centre ─────────────
const BUST_BODY = "M-165 262C-165 124-96 76 0 76C96 76 165 124 165 262Z";
const BUST_HEAD = { cy: -46, r: 86 };
function bust(x: number, y: number, k: number, body = INK, head = body) {
  return `<g transform="translate(${r2(x)} ${r2(y)}) scale(${r2(k)})"><path d="${BUST_BODY}" fill="${body}"/><circle cy="${BUST_HEAD.cy}" r="${BUST_HEAD.r}" fill="${head}"/></g>`;
}

/** A rounded frame w × h centred on (x, y): the slate card, `inner` clipped to the edge's centre line, the ink edge on
 *  top (it covers the content's clipped edge: no antialiasing seam). */
function frame(d: Svg, w: number, h: number, inner: string, x = 0, y = 0) {
  const rx = Math.max(SW + 8, 0.11 * w), id = d.id("c");
  const box = `x="${r2(x - w / 2 + SW / 2)}" y="${r2(y - h / 2 + SW / 2)}" width="${r2(w - SW)}" height="${r2(h - SW)}" rx="${r2(rx)}"`;
  d.defs.push(`<clipPath id="${id}"><rect ${box}/></clipPath>`);
  return `<rect ${box} fill="${CARD}"/><g clip-path="url(#${id})">${inner}</g><rect ${box} fill="none" stroke="${INK}" stroke-width="${SW}"/>`;
}

/** A round frame of radius r centred on (x, y), the same build: slate disc, clipped content, ink edge. */
function roundFrame(d: Svg, r: number, inner: string, x = 0, y = 0) {
  const id = d.id("c"), c = `cx="${r2(x)}" cy="${r2(y)}" r="${r2(r - SW / 2)}"`;
  d.defs.push(`<clipPath id="${id}"><circle ${c}/></clipPath>`);
  return `<circle ${c} fill="${CARD}"/><g clip-path="url(#${id})">${inner}</g><circle ${c} fill="none" stroke="${INK}" stroke-width="${SW}"/>`;
}

type PhotoOpts = { w?: number; h?: number; x?: number; y?: number; body?: string; head?: string };
/** photo: the frame with the bust (its scale follows the frame's height). */
function photo(d: Svg, { w = 400, h = 500, x = 0, y = 0, body = INK, head = body }: PhotoOpts = {}) {
  const k = (h - 2 * SW) / 460;
  return frame(d, w, h, bust(x, y, k, body, head), x, y);
}

/** photos: three photos fanned — two tilted ±11° out to the upper left and right (220 × 275, centres ±64, −46), the
 *  front one lower and larger (260 × 325, centre y 42); the back ones' heads stay just under the front one's top. */
function photos(d: Svg) {
  const back = (sx: number) => `<g transform="rotate(${sx * 11} ${sx * 64} -46)">${photo(d, { w: 220, h: 275, x: sx * 64, y: -46 })}</g>`;
  return `${back(-1)}${back(1)}${photo(d, { w: 260, h: 325, y: 42 })}`;
}

/** The play badge: an ink disc with a dark triangle. */
function play(x: number, y: number, r = 44) {
  return `<circle cx="${r2(x)}" cy="${r2(y)}" r="${r}" fill="${INK}"/><path d="M${r2(x - r * 0.28)} ${r2(y - r * 0.44)}L${r2(x + r * 0.5)} ${r2(y)}L${r2(x - r * 0.28)} ${r2(y + r * 0.44)}Z" fill="${HOLE}" stroke="${HOLE}" stroke-width="8" stroke-linejoin="round"/>`;
}

/** video: the bust moved right with three gold speed lines behind its head, the play badge in the top-right corner. */
function video(d: Svg, w = 400, h = 500) {
  const k = (h - 2 * SW) / 460, hx = 24 * k, hy = BUST_HEAD.cy * k, hr = BUST_HEAD.r * k;
  const line = (dy: number, len: number) =>
    `<path d="M${r2(hx - hr - 26 - len)} ${r2(hy + dy)}H${r2(hx - hr - 26)}" stroke="${ACC}" stroke-width="${SW}" stroke-linecap="round"/>`;
  return frame(d, w, h, bust(hx, 0, k) + line(-44, 34) + line(0, 58) + line(44, 34)) + play(w / 2 - SW - 58, -h / 2 + SW + 58);
}

/** talking: the bust, two gold sound arcs at its mouth (right of the head), the play badge. */
function talking(d: Svg) {
  const k = 1, hx = -22, hy = BUST_HEAD.cy * k, mouthY = hy + 26;
  const arc = (r: number, a0: number, a1: number) => {
    const p = (a: number) => `${r2(hx + r * Math.cos((a * Math.PI) / 180))} ${r2(mouthY + r * Math.sin((a * Math.PI) / 180))}`;
    return `<path d="M${p(a0)}A${r} ${r} 0 0 1 ${p(a1)}" fill="none" stroke="${ACC}" stroke-width="${SW}" stroke-linecap="round"/>`;
  };
  const inner = bust(hx, 0, k) + arc(122, -34, 34) + arc(166, -30, 30);
  return frame(d, 400, 500, inner) + play(400 / 2 - SW - 58, -500 / 2 + SW + 58);
}

/** film: an ink plate, the window with the bust, five sprocket holes in each band. */
function film(d: Svg, { w = 400, h = 500, body = INK }: { w?: number; h?: number; body?: string } = {}) {
  const band = 0.15 * h, rx = Math.max(SW + 8, 0.11 * w), id = d.id("c");
  const wx = -w / 2 + SW, wy = -h / 2 + band, ww = w - 2 * SW, wh = h - 2 * band;
  d.defs.push(`<clipPath id="${id}"><rect x="${r2(wx - 4)}" y="${r2(wy - 4)}" width="${r2(ww + 8)}" height="${r2(wh + 8)}" rx="${r2(0.03 * w)}"/></clipPath>`);
  const k = wh / 400;
  const hw = 0.09 * w, hh = 0.056 * h;
  const holes = [-1, 1].flatMap((side) => [0, 1, 2, 3, 4].map((i) => {
    const cx = -w / 2 + (w * (i + 0.5)) / 5, cy = side * (h / 2 - band / 2);
    return `<rect x="${r2(cx - hw / 2)}" y="${r2(cy - hh / 2)}" width="${r2(hw)}" height="${r2(hh)}" rx="${r2(hh * 0.28)}" fill="${HOLE}"/>`;
  })).join("");
  return `<rect x="${r2(-w / 2)}" y="${r2(-h / 2)}" width="${w}" height="${h}" rx="${r2(rx)}" fill="${INK}"/>`
    + `<rect x="${r2(wx)}" y="${r2(wy)}" width="${r2(ww)}" height="${r2(wh)}" rx="${r2(0.03 * w)}" fill="${CARD}"/>`
    + `<g clip-path="url(#${id})">${bust(0, wy + wh / 2 + 0.07 * wh, k, body, INK)}</g>` + holes;
}

/** text: three rounded bars of falling length, left-aligned in the slot. */
function text(w = 400, x = -200, y = 0, n = 3) {
  const lens = [1, 0.79, 0.55].slice(0, n), bh = 46, gap = 40, top = y - (n * bh + (n - 1) * gap) / 2;
  return lens.map((f, i) => `<rect x="${r2(x)}" y="${r2(top + i * (bh + gap))}" width="${r2(w * f)}" height="${bh}" rx="${bh / 2}" fill="${INK}"/>`).join("");
}

/** wave: nine rounded bars. */
const WAVE = [0.34, 0.62, 0.88, 0.52, 1, 0.7, 0.9, 0.46, 0.26];
function wave(w = 400, hmax = 440, x = 0, y = 0) {
  const bw = Math.max(SW + 8, 0.07 * w), step = (w - bw) / (WAVE.length - 1);
  return WAVE.map((f, i) => {
    const bh = Math.max(bw, hmax * f);
    return `<rect x="${r2(x - w / 2 + i * step)}" y="${r2(y - bh / 2)}" width="${r2(bw)}" height="${r2(bh)}" rx="${r2(bw / 2)}" fill="${INK}"/>`;
  }).join("");
}

/** textBlock: a rounded frame with four lines, the last one short. */
function textBlock(d: Svg, w = 400, h = 440) {
  const pad = 56, lh = 34, gap = 40, iw = w - 2 * pad, top = -(4 * lh + 3 * gap) / 2;
  const lines = [1, 1, 1, 0.56].map((f, i) => `<rect x="${r2(-w / 2 + pad)}" y="${r2(top + i * (lh + gap))}" width="${r2(iw * f)}" height="${lh}" rx="${lh / 2}" fill="${INK}"/>`).join("");
  return frame(d, w, h, "") + lines;
}

/** cube: an isometric cube of edge a centred on (0, cy); top in ink, the sides in two greys; corners rounded. */
function cube(a: number, cy = 0) {
  const c = Math.cos(Math.PI / 6) * a;
  const P = { t: [0, -a], ur: [c, -a / 2], lr: [c, a / 2], b: [0, a], ll: [-c, a / 2], ul: [-c, -a / 2], o: [0, 0] } as const;
  const face = (pts: (keyof typeof P)[], fill: string) =>
    `<path d="M${pts.map((p) => `${r2(P[p][0])} ${r2(P[p][1] + cy)}`).join("L")}Z" fill="${fill}" stroke="${fill}" stroke-width="18" stroke-linejoin="round"/>`;
  return face(["ul", "o", "b", "ll"], "#b6b9c1") + face(["o", "ur", "lr", "b"], "#83868f") + face(["t", "ur", "o", "ul"], INK);
}

/** turn: a gold arc round the front of the cube's base (an ellipse's lower half, 192° → −12°) with an arrowhead where
 *  it goes round to the back. */
function turn(cy: number, rx = 148, ry = 56) {
  const s = `fill="none" stroke="${ACC}" stroke-width="${SW}" stroke-linecap="round" stroke-linejoin="round"`;
  const at = (deg: number) => [rx * Math.cos((deg * Math.PI) / 180), cy + ry * Math.sin((deg * Math.PI) / 180)];
  const [x0, y0] = at(192), [x1, y1] = at(-12);
  const t = (-12 * Math.PI) / 180, dx = rx * Math.sin(t), dy = -ry * Math.cos(t), len = Math.hypot(dx, dy);
  const ux = dx / len, uy = dy / len, L = 40, a = (36 * Math.PI) / 180;
  const arm = (sg: number) => `${r2(x1 - L * (ux * Math.cos(a) - sg * uy * Math.sin(a)))} ${r2(y1 - L * (uy * Math.cos(a) + sg * ux * Math.sin(a)))}`;
  return `<path d="M${r2(x0)} ${r2(y0)}A${rx} ${ry} 0 0 0 ${r2(x1)} ${r2(y1)}" ${s}/><path d="M${arm(1)}L${r2(x1)} ${r2(y1)}L${arm(-1)}" ${s}/>`;
}

/** corners: four gold viewfinder corners around a w × h envelope (the sharpened edge). */
function corners(w = 400, h = 500, len = 74) {
  const x = w / 2 - SW / 2, y = h / 2 - SW / 2;
  const one = (sx: number, sy: number) => `M${sx * x} ${r2(sy * (y - len))}V${sy * y}H${r2(sx * (x - len))}`;
  return `<path d="${one(-1, -1)}${one(1, -1)}${one(1, 1)}${one(-1, 1)}" fill="none" stroke="${ACC}" stroke-width="${SW}" stroke-linecap="round" stroke-linejoin="round"/>`;
}

/** soft: the glyph blurred (the low-resolution input). */
function soft(d: Svg, inner: string) {
  const id = d.id("b");
  d.defs.push(`<filter id="${id}" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="9"/></filter>`);
  return `<g filter="url(#${id})">${inner}</g>`;
}

/** faceIn: a round face frame (the bust in the photo's proportions, an avatar) over the target photo's top-left corner,
 *  cut out of it by a ground ring. The face stays ink: the gold face is the output's. */
function faceIn(d: Svg) {
  const r = 96, fx = -104, fy = -150, k = 0.42;
  const face = roundFrame(d, r, bust(fx, fy - 12 - BUST_HEAD.cy * k, k), fx, fy);
  return photo(d, { w: 316, h: 395, x: 42, y: 52.5 }) + `<circle cx="${fx}" cy="${fy}" r="${r + 14}" fill="${GROUND[0]}"/>` + face;
}

/** chatIn: a small photo over a two-bar text line. */
function chatIn(d: Svg) {
  return photo(d, { w: 220, h: 275, x: -90, y: -112 }) + text(400, -200, 152, 2);
}

/** audio-to-video's input: a photo over a waveform. */
function waveAndPhoto(d: Svg) {
  return photo(d, { w: 268, h: 335, x: -66, y: -82 }) + wave(400, 118, 0, 186);
}

// ── the 16 families (slug → input, output) ────────────────────────────────────────────────────────────────────────────
type Draw = (d: Svg) => string;
const FAMILIES: Record<string, { input: Draw; output: Draw }> = {
  "text-to-image": { input: () => text(), output: (d) => photo(d) },
  "image-to-image": { input: (d) => photo(d), output: (d) => photo(d, { body: ACC, head: INK }) },
  "upscale-image": { input: (d) => soft(d, photo(d, { w: 250, h: 312 })), output: (d) => photo(d, { w: 336, h: 420 }) + corners() },
  "text-to-video": { input: () => text(), output: (d) => video(d) },
  "image-to-video": { input: (d) => photo(d), output: (d) => video(d) },
  "reference-to-video": { input: (d) => photos(d), output: (d) => video(d) },
  "video-to-video": { input: (d) => film(d), output: (d) => film(d, { body: ACC }) },
  "upscale-video": { input: (d) => soft(d, film(d, { w: 250, h: 312 })), output: (d) => film(d, { w: 336, h: 420 }) + corners() },
  "audio-to-video": { input: (d) => waveAndPhoto(d), output: (d) => talking(d) },
  "text-to-audio": { input: () => text(), output: () => wave() },
  "audio-to-audio": { input: () => wave(), output: () => wave(400, 440) },
  "audio-to-text": { input: () => wave(), output: (d) => textBlock(d) },
  "video-to-text": { input: (d) => film(d), output: (d) => textBlock(d) },
  "image-to-3d": { input: (d) => photo(d), output: () => cube(164, -40) + turn(112) },
  "text-to-3d": { input: () => text(), output: () => cube(200) },
  "chat": { input: (d) => chatIn(d), output: (d) => textBlock(d) },
  "face-swap": { input: (d) => faceIn(d), output: (d) => photo(d, { head: ACC }) },
};

// ── the ground and the drawing ────────────────────────────────────────────────────────────────────────────────────────
const groundSvg = (body = "", defs = "") => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${BOX}" height="${BOX}" viewBox="0 0 ${BOX} ${BOX}">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${GROUND[0]}"/><stop offset="1" stop-color="${GROUND[1]}"/></linearGradient>${defs}</defs>
<rect width="${BOX}" height="${BOX}" fill="url(#g)"/>${body}
</svg>`;

/** The family's input → output drawing: the input slot (55 %), the arrow, the output slot. */
function drawing(d: Svg, { input, output }: { input: Draw; output: Draw }) {
  const inp = input(d), out = output(d);
  return `\n<g transform="translate(${IN.x} ${IN.y}) scale(${IN.s})" opacity="${DIM}">${inp}</g>`
    + `\n<path d="${ARROW_D}" fill="none" stroke="${INK}" stroke-opacity=".85" stroke-width="26" stroke-linecap="round" stroke-linejoin="round"/>`
    + `\n<g transform="translate(${OUT.x} ${OUT.y}) scale(${OUT.s})">${out}</g>`;
}

// ── the logos (part 2) ────────────────────────────────────────────────────────────────────────────────────────────────
const LOGO_DIR = join(ROOT, "scripts/models-pictures/logos");
const BRAND_MARK = join(ROOT, "public/brand/mark.svg");
/** developerSlugOf → its logo file, where the file's name differs from the slug (a "-color" file where the set has one,
 *  or the set's own name for the maker). A slug whose file has the SAME name (openai, xai, ibm, reka, lightricks …) is
 *  not listed: it resolves by the file's existence (logoFileOf), so the table never spells a maker the slug already
 *  names. The app's own models → the app's mark; any developer with neither → the monogram. BytePlus (ByteDance's cloud
 *  brand) folds into bytedance in developerSlugOf: the set has no BytePlus mark, the ByteDance mark stands in. */
const LOGOS: Record<string, string> = {
  qwen: "qwen-color", google: "google-color", mistral: "mistral-color", deepseek: "deepseek-color", meta: "meta-color",
  nvidia: "nvidia-color", minimax: "minimax-color", tencent: "tencent-color", aionlabs: "aionlabs-color",
  bytedance: "bytedance-color", cohere: "cohere-color", amazon: "bedrock-color", perplexity: "perplexity-color",
  xiaomi: "xiaomimimo", poolside: "poolside-color", sakana: "sakana-color", nous: "nousresearch", upstage: "upstage-color",
  microsoft: "microsoft-color", morph: "morph-color", stepfun: "stepfun-color", arcee: "arcee-color", baidu: "baidu-color",
  venice: "venice-color", fireworks: "fireworks-color", kling: "kling-color", alibaba: "alibaba-color", vidu: "vidu-color",
  "black-forest-labs": "bfl", pixverse: "pixverse-color", luma: "luma-color", meshy: "meshy-color", tripo: "tripo-color",
  inclusionai: "ling-color", kwaipilot: "kwaipilot-color", "dots-studio": "dotsstudio",
};

/** the serving providers' marks (the corner disc); the family decides: chat → OpenRouter, face-swap → RunPod, else Atlas */
const PROVIDERS = {
  atlas: { file: "atlascloud", word: "Atlas Cloud" },
  openrouter: { file: "openrouter", word: "OpenRouter" },
  runpod: { file: "runpod", word: "RunPod" },
} as const;
type ProviderKey = keyof typeof PROVIDERS;
const providerOf = (family: string): ProviderKey => (family === "chat" ? "openrouter" : family === "face-swap" ? "runpod" : "atlas");
const PROVIDER_FILES = new Set<string>(Object.values(PROVIDERS).map((p) => p.file));

/** a developer's logo: the app's mark for its own models; the table's file; else the file named as the slug, if the folder
 *  has one — its .svg, else its .png (wan.png) — never a provider's mark; else null (the monogram) */
function logoFileOf(dev: string): string | null {
  if (dev === "ascensus-lab") return BRAND_MARK;
  if (LOGOS[dev]) return join(LOGO_DIR, `${LOGOS[dev]}.svg`);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(dev) || PROVIDER_FILES.has(dev)) return null;
  return [".svg", ".png"].map((ext) => join(LOGO_DIR, `${dev}${ext}`)).find((f) => existsSync(f)) ?? null;
}

/** A mark's root attributes it paints with, its inside, and its drawn extent in its own units (measured, not its viewBox:
 *  a wordmark in a square box is short and wide). */
type Mark = { attrs: string; inner: string; x: number; y: number; w: number; h: number };
const MARKS = new Map<string, Promise<Mark | null>>();
const markOf = (file: string) => {
  if (!MARKS.has(file)) MARKS.set(file, loadMark(file));
  return MARKS.get(file)!;
};
async function loadMark(file: string): Promise<Mark | null> {
  if (!existsSync(file)) return null;
  const src = readFileSync(file, "utf8").replace(/<!--[\s\S]*?-->/g, "").replace(/<\?xml[\s\S]*?\?>/g, "");
  const open = /<svg\b([^>]*)>/.exec(src), end = src.lastIndexOf("</svg>");
  if (!open || end < open.index) throw new Error(`${REL(file)}: no <svg> root`);
  const attr = (n: string) => new RegExp(`(?:^|\\s)${n}="([^"]*)"`).exec(open[1])?.[1];
  const vb = (attr("viewBox") ?? "0 0 24 24").trim().split(/[\s,]+/).map(Number);
  const attrs = ["fill", "fill-rule", "clip-rule", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin"]
    .map((n) => (attr(n) === undefined ? "" : ` ${n}="${attr(n)}"`)).join("");
  const inner = src.slice(open.index + open[0].length, end).replace(/<title>[\s\S]*?<\/title>/g, "").trim();
  // the drawn extent: rendered 1200 wide on transparent, the alpha's bounding box, back in the mark's units
  const W = 1200, H = Math.round((W * vb[3]) / vb[2]);
  const probe = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="${vb.join(" ")}" color="${INK}"${attrs}>${inner}</svg>`;
  const { data } = await sharp(Buffer.from(probe)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (data[(y * W + x) * 4 + 3] <= 8) continue;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  if (x1 < 0) throw new Error(`${REL(file)}: draws nothing`);
  const u = vb[2] / W;
  return { attrs, inner, x: vb[0] + x0 * u, y: vb[1] + y0 * u, w: (x1 + 1 - x0) * u, h: (y1 + 1 - y0) * u };
}
/** A mark fitted by its drawn extent into w × h centred on (cx, cy); currentColor = the ink. */
function placeMark(m: Mark, cx: number, cy: number, w: number, h: number) {
  const s = Math.min(w / m.w, h / m.h), r5 = (v: number) => Math.round(v * 1e5) / 1e5;
  return `<g transform="translate(${r2(cx - (m.x + m.w / 2) * s)} ${r2(cy - (m.y + m.h / 2) * s)}) scale(${r5(s)})" color="${INK}"${m.attrs}>${m.inner}</g>`;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** the developer word's initials: the first letter of its first two words ("Thinking Machines" → "TM", "TheDrummer" → "T") */
const initialsOf = (word: string) => word.trim().split(/\s+/).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join("");
/** letters centred on (cx, cy): Helvetica Neue 700 in the ink (its caps ≈ 0.71 em, so the baseline sits 0.355 em under the centre) */
const letters = (s: string, cx: number, cy: number, fs: number) =>
  `<text x="${r2(cx)}" y="${r2(cy + 0.355 * fs)}" text-anchor="middle" font-family="Helvetica Neue, Arial, sans-serif" font-weight="700" font-size="${r2(fs)}" fill="${INK}">${esc(s)}</text>`;
/** the monogram: the initials in a ring of the box's size (stroke 14, ink at 35 %) */
function monogram(word: string, cx: number, cy: number, size: number) {
  const ini = initialsOf(word);
  return `<circle cx="${cx}" cy="${cy}" r="${size / 2 - 7}" fill="none" stroke="${INK}" stroke-opacity=".35" stroke-width="14"/>`
    + letters(ini, cx, cy, (ini.length > 1 ? 0.4 : 0.54) * size);
}

// ── composition v2 ────────────────────────────────────────────────────────────────────────────────────────────────────
const HERO = { x: 512, y: 440, size: 300 };
const STRIP = { y: 820, s: 0.46 };
const DISC = { x: 858, y: 166, r: 84, mark: 112 };

/** A raster logo: the alpha's bounding box cropped, resized (lanczos) to its fitted size inside w × h, embedded centred on
 *  (cx, cy) as a data: PNG at whole pixels. */
async function placeRaster(file: string, cx: number, cy: number, w: number, h: number) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let x0 = info.width, y0 = info.height, x1 = -1, y1 = -1;
  for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
    if (data[(y * info.width + x) * 4 + 3] <= 8) continue;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  if (x1 < 0) throw new Error(`${REL(file)}: draws nothing`);
  const cw = x1 + 1 - x0, ch = y1 + 1 - y0, s = Math.min(w / cw, h / ch), tw = Math.round(cw * s), th = Math.round(ch * s);
  const png = await sharp(file).extract({ left: x0, top: y0, width: cw, height: ch }).resize(tw, th, { kernel: "lanczos3" }).png({ compressionLevel: 9 }).toBuffer();
  return `<image x="${Math.round(cx - tw / 2)}" y="${Math.round(cy - th / 2)}" width="${tw}" height="${th}" xlink:href="data:image/png;base64,${png.toString("base64")}"/>`;
}
async function heroOf(dev: { slug: string; word: string }) {
  const file = logoFileOf(dev.slug);
  if (!file) return monogram(dev.word, HERO.x, HERO.y, HERO.size);
  if (file.endsWith(".png")) return placeRaster(file, HERO.x, HERO.y, HERO.size, HERO.size);
  const m = await markOf(file);
  if (!m) throw new Error(`the logo for "${dev.slug}" is missing: ${REL(file)}`);
  return placeMark(m, HERO.x, HERO.y, HERO.size, HERO.size);
}
async function discOf(p: ProviderKey) {
  const m = await markOf(join(LOGO_DIR, `${PROVIDERS[p].file}.svg`));
  const inside = m ? placeMark(m, DISC.x, DISC.y, DISC.mark, DISC.mark) : letters(initialsOf(PROVIDERS[p].word).slice(0, 1), DISC.x, DISC.y, 0.8 * DISC.mark);
  return `<circle cx="${DISC.x}" cy="${DISC.y}" r="${DISC.r}" fill="${GROUND[1]}"/>`
    + `<circle cx="${DISC.x}" cy="${DISC.y}" r="${DISC.r - 1.5}" fill="none" stroke="${INK}" stroke-opacity=".3" stroke-width="3"/>${inside}`;
}

/** what one file shows: its family's drawing, and for a developer × family file the developer (its slug, its word) */
type Spec = { family: string; dev?: { slug: string; word: string } };
async function cardSvg(spec: Spec) {
  const d = new Svg();
  const art = drawing(d, FAMILIES[spec.family]);
  const disc = await discOf(providerOf(spec.family));
  if (!spec.dev) return groundSvg(`${art}\n${disc}`, d.defs.join(""));
  const strip = `<g transform="translate(512 ${STRIP.y}) scale(${STRIP.s}) translate(-512 -512)">${art}</g>`;
  return groundSvg(`\n${await heroOf(spec.dev)}\n${strip}\n${disc}`, d.defs.join(""));
}

// ── the targets: the 16 families + every (developer × family) pair the catalog's rows hold ────────────────────────────
// catalogView's slug functions (Agent A's contract) over the rows the Playground shows (the golden reads the same: unified)
const cat = await import("@/components/playground/catalogView");
const uni = await import("@/lib/models/unified");
const TARGETS = new Map<string, Spec>(Object.keys(FAMILIES).map((f) => [f, { family: f }]));
const WORD = new Map<string, string>(); // developer slug → the first developer word the rows give it (the monogram's)
const NO_DRAWING = new Set<string>();
for (const r of cat.catalogRows(uni.listUnified({ all: true }))) {
  const family = cat.familySlugOf(r), dev = cat.developerSlugOf(r.developer);
  if (!(family in FAMILIES)) { NO_DRAWING.add(family); continue; }
  if (!WORD.has(dev)) WORD.set(dev, r.developer);
  const slug = cat.vendorFamilySlugOf(r);
  // the pair's developer is its file's prefix (vendorFamilySlugOf: "wan" for the Wan ids, whatever their developer word)
  const pairDev = slug.slice(0, slug.indexOf("__"));
  if (!TARGETS.has(slug)) TARGETS.set(slug, { family, dev: { slug: pairDev, word: WORD.get(pairDev) ?? r.developer } });
}
for (const f of NO_DRAWING) console.error(`NO DRAWING       family "${f}" — its rows fall back to their still / cover: add it to FAMILIES`);

// ── render + checks ───────────────────────────────────────────────────────────────────────────────────────────────────
const rgb = (svg: string) => sharp(Buffer.from(svg)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const ground = await rgb(groundSvg());

/** The drawn pixels outside the safe margin (a channel off the bare ground by more than 2). */
function outsideSafe(px: Buffer) {
  let n = 0;
  for (let y = 0; y < BOX; y++) for (let x = 0; x < BOX; x++) {
    if (x >= SAFE && x < BOX - SAFE && y >= SAFE && y < BOX - SAFE) continue;
    const i = (y * BOX + x) * 3;
    if (Math.abs(px[i] - ground.data[i]) > 2 || Math.abs(px[i + 1] - ground.data[i + 1]) > 2 || Math.abs(px[i + 2] - ground.data[i + 2]) > 2) n++;
  }
  return n;
}

async function render(svg: string) {
  const { data } = await rgb(svg);
  const raw = { raw: { width: BOX, height: BOX, channels: 3 as const } };
  let bytes = await sharp(data, raw).webp({ lossless: true, effort: 6 }).toBuffer(), mode = "lossless";
  for (const q of [90, 82]) {
    if (bytes.length <= LIMIT) break;
    bytes = await sharp(data, raw).webp({ quality: q, effort: 6, smartSubsample: true }).toBuffer();
    mode = `lossy q${q}`;
  }
  return { bytes, mode, outside: outsideSafe(data) };
}

/** `fn` over `items`, at most `n` at a time (librsvg draws one picture per thread), results in order */
async function pool<T, R>(items: readonly T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i]); }
  }));
  return out;
}

// ── write ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
/** a family, a developer × family ("<dev>__<family>") or a per-model slug */
const SLUG = /^[a-z0-9.]+(?:-[a-z0-9.]+)*(?:__[a-z0-9.]+(?:-[a-z0-9.]+)*)?$/;
const line = (status: string, rel: string, info: string, size: number) =>
  console.log(`${status.padEnd(16)} ${rel.padEnd(58)} ${info.padEnd(24)} ${String(size).padStart(6)} B`);
async function dims(bytes: Buffer) {
  const m = await sharp(bytes).metadata();
  return { ok: m.width === BOX && m.height === BOX && m.format === "webp" && bytes.length <= LIMIT, info: `${m.width}×${m.height} ${m.format}` };
}
function putText(abs: string, body: string) {
  const old = existsSync(abs) ? readFileSync(abs, "utf8") : null;
  if (old !== body) writeFileSync(abs, body);
  line(old === body ? "unchanged" : "written", REL(abs), "", Buffer.byteLength(body));
}

mkdirSync(DIR, { recursive: true });
let manifest: { generated: Record<string, string> } = { generated: {} };
if (existsSync(MANIFEST)) {
  const parsed = JSON.parse(readFileSync(MANIFEST, "utf8")) as { generated?: Record<string, string> };
  manifest = { generated: { ...(parsed.generated ?? {}) } };
}

// a target whose file is not ours (another sha, or no record) is Daniel's: never rendered over
const slugsToDo: string[] = [];
for (const slug of [...TARGETS.keys()].sort()) {
  const abs = join(DIR, `${slug}.webp`);
  if (existsSync(abs) && sha(readFileSync(abs)) !== manifest.generated[slug]) {
    delete manifest.generated[slug];
    const cur = readFileSync(abs), m = await dims(cur);
    line("designed (kept)", REL(abs), m.info + (m.ok ? "" : " — NOT 1024×1024 ≤ 80 KB"), cur.length);
  } else slugsToDo.push(slug);
}
const rendered = await pool(slugsToDo, 4, async (slug) => render(await cardSvg(TARGETS.get(slug)!)));
for (const [i, slug] of slugsToDo.entries()) {
  const abs = join(DIR, `${slug}.webp`), rel = REL(abs), { bytes, mode, outside } = rendered[i];
  const m = await dims(bytes);
  if (!m.ok || outside > 0) {
    console.error(`NOT written      ${rel}  ${m.info} ${mode} ${bytes.length} B${outside ? ` — ${outside} px drawn inside the ${SAFE} px safe margin` : " — over 80 KB or not 1024×1024"}`);
    process.exitCode = 1;
    continue;
  }
  const cur = existsSync(abs) ? readFileSync(abs) : null;
  if (cur && cur.equals(bytes)) { line("unchanged", rel, `${m.info} ${mode}`, bytes.length); continue; }
  writeFileSync(abs, bytes);
  manifest.generated[slug] = sha(bytes);
  line("written", rel, `${m.info} ${mode}`, bytes.length);
}

// the folder: every .webp is in the module; the ones that are not targets are designed (per-model) or stale (ours)
const slugs: string[] = [];
let total = 0;
for (const f of readdirSync(DIR).filter((x) => x.endsWith(".webp")).sort()) {
  const slug = f.slice(0, -".webp".length), bytes = readFileSync(join(DIR, f));
  if (!SLUG.test(slug)) {
    console.error(`NOT a slug       public/models/${f} — rename it to /models/<modelSlugOf(id)>.webp, <developer>__<family>.webp or <family>.webp; left out of the module`);
    process.exitCode = 1;
    continue;
  }
  slugs.push(slug);
  total += bytes.length;
  if (TARGETS.has(slug)) continue;
  const m = await dims(bytes), ours = sha(bytes) === manifest.generated[slug];
  line(ours ? "stale (ours)" : "designed (kept)", `public/models/${f}`, m.info + (m.ok ? "" : " — NOT 1024×1024 ≤ 80 KB"), bytes.length);
}

// a record whose file is gone and is no longer a target is dropped (a missing target was written again above)
for (const slug of Object.keys(manifest.generated)) if (!TARGETS.has(slug) && !existsSync(join(DIR, `${slug}.webp`))) delete manifest.generated[slug];
const sorted = Object.fromEntries(Object.entries(manifest.generated).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
putText(MANIFEST, `${JSON.stringify({ generated: sorted }, null, 2)}\n`);
putText(MODULE, [
  "// GENERATED by scripts/models-pictures.mts (`npm run models:pictures`) — do not edit. The pictures under public/models/",
  "// (their slugs, no extension), sorted: the per-model files (modelSlugOf) and the family files (familySlugOf).",
  "export const MODEL_PICTURES: readonly string[] = [",
  ...slugs.sort().map((s) => `  "${s}",`),
  "];",
  "export const MODEL_PICTURE_SET: ReadonlySet<string> = new Set(MODEL_PICTURES);",
  "",
].join("\n"));
const devFiles = slugs.filter((s) => s.includes("__")).length, famFiles = slugs.filter((s) => s in FAMILIES).length;
console.log(`${slugs.length} pictures in public/models (${devFiles} developer × family, ${slugs.length - devFiles - famFiles} per-model, ${famFiles} family) · ${total} bytes (${(total / 1024 / 1024).toFixed(2)} MB)`);
