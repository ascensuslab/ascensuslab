// The brand's files, made from ONE path (BM1, 2026-10-30 — docs/BRAND.md "The mark"). Run: `npx tsx scripts/brand-icons.mts`
// (or `npm run brand:icons`). Idempotent: a file whose bytes would not change is left alone; every file is printed with
// its size in pixels.
//
// The source is the Ascensus agency's chevron (ascensusagency.com, its tab icon icon.svg, taken 2026-10-30): AGENCY_ICON
// below is that file as served, the dark rounded tile with the white chevron. The app's mark is the same chevron in a
// 32 box, MARK_PATH in src/components/shell/BrandMark.tsx (the component draws it); this script checks that MARK_PATH is
// the agency's path under one scale + move (nothing reshaped), then writes:
//   public/brand/mark.svg      the bare mark, currentColor — the SAME path and box as BrandMark (the strip's hover sweep,
//                              hairline.css .hl-logo::after, is masked by this file over the drawn mark)
//   src/app/icon.svg           the tab icon: the bare mark, #0f0f11 / #f5f5f7 under prefers-color-scheme: dark
//   public/brand/lockup.svg    horizontal: the mark + "ASCENSUS LAB" in letter-spaced caps, 32 high, currentColor
//   src/app/apple-icon.png     180 × 180, the agency's tile as is
//   src/app/favicon.ico        16 + 32 + 48, the agency's tile as is (PNG entries, the ICO header written here)
//   public/brand/app-icon.png  180 × 180, the bare mark #0f0f11 on white; app-icon-dark.png #f5f5f7 on #0f0f11
//   public/brand/auth-wall.webp 2400 × 1260, the sign-in splash: the og-image's arrangement (the chevron above
//                              "ASCENSUS", "LAB" between two rules, silver on near-black)
//
// The letters are live text with the stack below. The lockup is laid out letter by letter (each letter at its own x,
// from the Avenir Next metrics in AVENIR — the same spacing in any browser, whatever font it falls back to). The splash
// is rasterised here, so it needs the font: before writing it the script measures a word and refuses (exit 1) when the
// rendered font is not Avenir Next (a machine without it — macOS has it).
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..");

// tsx loads the .tsx component as CommonJS: a named export may sit on `default`
const BM = (await import("@/components/shell/BrandMark")) as unknown as Record<string, unknown>;
const MARK_PATH = (BM.MARK_PATH ?? (BM.default as Record<string, unknown> | undefined)?.MARK_PATH) as string;
if (typeof MARK_PATH !== "string" || !MARK_PATH.startsWith("M")) throw new Error("BrandMark.tsx exports no MARK_PATH");

// ascensusagency.com/icon.svg as served on 2026-10-30 (a copy: design/brand/agency/icon.svg — design/ is never committed)
const AGENCY_ICON = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs><linearGradient id="ag" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#26262c"/><stop offset="1" stop-color="#08080a"/></linearGradient></defs><rect width="64" height="64" rx="18" fill="url(#ag)"/><rect x="0.75" y="0.75" width="62.5" height="62.5" rx="17.4" fill="none" stroke="rgba(255,255,255,0.14)" stroke-width="1.5"/><path d="M32 13 L49.5 50.5 H41 L32 30.5 L23 50.5 H14.5 Z" fill="#fff"/></svg>`;
const AGENCY_PATH = /<path d="([^"]+)"/.exec(AGENCY_ICON)![1];

// the 64 box → the 32 box (BrandMark's header says why these numbers)
const SCALE = 0.68, DX = -5.76, DY = -6.34;
const STACK = `Montserrat, 'Avenir Next', 'Helvetica Neue', Arial, sans-serif`;
const r2 = (v: number) => Math.round(v * 100) / 100;

// ── the one-path check: MARK_PATH = the agency's path × SCALE + (DX, DY), command for command ─────────────────────────
type Cmd = { c: string; n: number[] };
const parsePath = (d: string): Cmd[] =>
  [...d.matchAll(/([MLHVZ])([^MLHVZ]*)/g)].map((m) => ({ c: m[1], n: m[2].trim() ? m[2].trim().split(/[\s,]+/).map(Number) : [] }));
{
  const a = parsePath(AGENCY_PATH), b = parsePath(MARK_PATH);
  const moved = a.map(({ c, n }) => ({ c, n: n.map((v, i) => r2(v * SCALE + (c === "V" || (c !== "H" && i % 2 === 1) ? DY : DX))) }));
  const same = moved.length === b.length && moved.every((m, i) => m.c === b[i].c && m.n.length === b[i].n.length && m.n.every((v, j) => Math.abs(v - b[i].n[j]) < 1e-9));
  if (!same) throw new Error(`MARK_PATH is not the agency's chevron × ${SCALE} + (${DX}, ${DY}): expected ${moved.map((m) => m.c + m.n.join(" ")).join("")}`);
}

// ── letters: Avenir Next (Demi Bold 600, Bold 700), units per 1000 em, measured with this machine's librsvg at 500 px:
//    ink left / right from the origin, advance; caps 708 high ────────────────────────────────────────────────────────────
type Glyph = { x0: number; x1: number; adv: number };
const AVENIR: Record<string, Glyph> = {
  A700: { x0: -14, x1: 742, adv: 730 }, S700: { x0: 16, x1: 556, adv: 592 }, C700: { x0: 40, x1: 696, adv: 696 },
  E700: { x0: 72, x1: 568, adv: 608 }, N700: { x0: 72, x1: 718, adv: 790 }, U700: { x0: 66, x1: 674, adv: 738 },
  L600: { x0: 78, x1: 506, adv: 510 }, A600: { x0: -8, x1: 714, adv: 706 }, B600: { x0: 78, x1: 602, adv: 646 },
};
const CAP = 0.708;

/** A word set letter by letter from its ink's left edge: each letter's x, and the ink's right edge. */
function setWord(word: string, weight: number, fs: number, trackEm: number, inkLeft: number) {
  const gs = [...word].map((ch) => {
    const g = AVENIR[`${ch}${weight}`];
    if (!g) throw new Error(`no metrics for ${ch} at ${weight}`);
    return g;
  });
  const xs: number[] = [];
  let x = inkLeft - (gs[0].x0 * fs) / 1000;
  gs.forEach((g) => {
    xs.push(x);
    x += (g.adv / 1000 + trackEm) * fs;
  });
  const inkRight = xs[xs.length - 1] + (gs[gs.length - 1].x1 * fs) / 1000;
  return { xs, inkLeft, inkRight, width: inkRight - inkLeft };
}
const tspans = (word: string, xs: number[]) => [...word].map((ch, i) => `<tspan x="${r2(xs[i])}">${ch}</tspan>`).join("");

// ── the SVGs ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const markSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="currentColor"><path fill-rule="evenodd" d="${MARK_PATH}"/></svg>\n`;
const iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><style>path{fill:#0f0f11}@media (prefers-color-scheme:dark){path{fill:#f5f5f7}}</style><path fill-rule="evenodd" d="${MARK_PATH}"/></svg>\n`;

/** The horizontal lockup: the mark in its 32 box, then ASCENSUS (Bold) LAB (Demi Bold), caps 11 high centred on the box,
 *  0.42 em between letters, 0.9 em between the words, 12 from the chevron's right corner to the A. */
function lockupSvg() {
  const fs = 15.5, track = 0.42;
  const base = r2(16 + (CAP * fs) / 2);
  const a = setWord("ASCENSUS", 700, fs, track, 27.9 + 12);
  const l = setWord("LAB", 600, fs, track, a.inkRight + 0.9 * fs);
  const w = r2(l.inkRight + 2);
  const t = (word: string, weight: number, xs: number[]) =>
    `<text y="${base}" font-family="${STACK}" font-weight="${weight}" font-size="${fs}">${tspans(word, xs)}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} 32" fill="currentColor"><path fill-rule="evenodd" d="${MARK_PATH}"/>${t("ASCENSUS", 700, a.xs)}${t("LAB", 600, l.xs)}</svg>\n`;
}

/** The sign-in splash, drawn in the og-image's 1200 × 630 frame (its measured places) and rendered at 2400 × 1260. */
function splashSvg() {
  const CX = 600;
  // the chevron: apex at y 215.5, 102.5 high (the og's), the agency's path as is
  const h = 102.5, s = h / 37.5;
  const chev = `<path d="${AGENCY_PATH}" transform="translate(${CX} 215.5) scale(${s.toFixed(4)}) translate(-32 -13)" fill="url(#cg)"/>`;
  // ASCENSUS: Bold, 47 px (caps 33.3), 0.41 em, 385 wide (the og's), baseline 372; LAB: Demi Bold 18.75 px, 0.48 em, baseline 404.6
  const fsA = 47, fsL = 18.75;
  const wA = setWord("ASCENSUS", 700, fsA, 0.41, 0).width;
  const a = setWord("ASCENSUS", 700, fsA, 0.41, CX - wA / 2);
  const wL = setWord("LAB", 600, fsL, 0.48, 0).width;
  const l = setWord("LAB", 600, fsL, 0.48, CX - wL / 2);
  // the rules: 2 px at y 398, 10 in from ASCENSUS's ends, 30 from LAB
  const rule = (x0: number, x1: number) => `<rect x="${r2(x0)}" y="398" width="${r2(x1 - x0)}" height="2" fill="#c2c2c6"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="2400" height="1260" viewBox="0 0 1200 630">
<defs>
<linearGradient id="cg" x1="0" y1="0" x2="1" y2="0.35"><stop offset="0" stop-color="#d4d4d7"/><stop offset=".45" stop-color="#f4f4f5"/><stop offset="1" stop-color="#fbfbfb"/></linearGradient>
<linearGradient id="tg" gradientUnits="userSpaceOnUse" x1="${r2(a.inkLeft)}" y1="330" x2="${r2(a.inkRight)}" y2="380"><stop offset="0" stop-color="#c3c3c7"/><stop offset=".22" stop-color="#e9e9eb"/><stop offset=".45" stop-color="#c9c9cd"/><stop offset=".62" stop-color="#ececee"/><stop offset=".85" stop-color="#d6d6d9"/><stop offset="1" stop-color="#b4b4b9"/></linearGradient>
<linearGradient id="lg" gradientUnits="userSpaceOnUse" x1="${r2(l.inkLeft)}" y1="390" x2="${r2(l.inkRight)}" y2="406"><stop offset="0" stop-color="#bdbdc1"/><stop offset=".5" stop-color="#d9d9dc"/><stop offset="1" stop-color="#c4c4c8"/></linearGradient>
</defs>
<rect width="1200" height="630" fill="#08080a"/>
${chev}
<text y="372" font-family="${STACK}" font-weight="700" font-size="${fsA}" fill="url(#tg)">${tspans("ASCENSUS", a.xs)}</text>
<text y="404.6" font-family="${STACK}" font-weight="600" font-size="${fsL}" fill="url(#lg)">${tspans("LAB", l.xs)}</text>
${rule(a.inkLeft + 10, l.inkLeft - 30)}${rule(l.inkRight + 30, a.inkRight - 10)}
</svg>`;
}

// ── rasters ───────────────────────────────────────────────────────────────────────────────────────────────────────────
const tileSvg = (px: number) => AGENCY_ICON.replace(`<svg viewBox="0 0 64 64"`, `<svg width="${px}" height="${px}" viewBox="0 0 64 64"`);
const tilePng = (px: number) => sharp(Buffer.from(tileSvg(px))).png({ compressionLevel: 9 }).toBuffer();

/** The bare mark on a flat ground, 180 × 180 RGB: the 32 box drawn at 104 px from (38, 38) — the old app icon's frame. */
const appIcon = (ink: string, ground: string) =>
  sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180"><rect width="180" height="180" fill="${ground}"/><svg x="38" y="38" width="104" height="104" viewBox="0 0 32 32"><path fill-rule="evenodd" fill="${ink}" d="${MARK_PATH}"/></svg></svg>`))
    .removeAlpha().png({ compressionLevel: 9 }).toBuffer();

/** ICONDIR + one ICONDIRENTRY per PNG (planes 1, 32 bpp), then the PNGs as they are. */
function ico(entries: { px: number; png: Buffer }[]) {
  const head = Buffer.alloc(6 + 16 * entries.length);
  head.writeUInt16LE(0, 0);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(entries.length, 4);
  let offset = head.length;
  entries.forEach(({ px, png }, i) => {
    const e = 6 + 16 * i;
    head.writeUInt8(px >= 256 ? 0 : px, e);
    head.writeUInt8(px >= 256 ? 0 : px, e + 1);
    head.writeUInt8(0, e + 2);
    head.writeUInt8(0, e + 3);
    head.writeUInt16LE(1, e + 4);
    head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(png.length, e + 8);
    head.writeUInt32LE(offset, e + 12);
    offset += png.length;
  });
  return Buffer.concat([head, ...entries.map((x) => x.png)]);
}

/** Is the stack's Bold rendered by Avenir Next here? "ASCENSUS" at 500 px, no tracking: its ink width from AVENIR ± 1 %. */
async function avenirRenders() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="3200" height="700"><rect width="3200" height="700"/><text x="100" y="600" font-family="${STACK}" font-weight="700" font-size="500" fill="#fff">ASCENSUS</text></svg>`;
  const { data, info } = await sharp(Buffer.from(svg)).greyscale().raw().toBuffer({ resolveWithObject: true });
  let x0 = -1, x1 = -1;
  for (let x = 0; x < info.width; x++) {
    let on = false;
    for (let y = 0; y < info.height && !on; y++) on = data[y * info.width + x] > 127;
    if (on) { if (x0 < 0) x0 = x; x1 = x + 1; }
  }
  const want = setWord("ASCENSUS", 700, 500, 0, 0).width;
  return { ok: x0 >= 0 && Math.abs(x1 - x0 - want) / want < 0.01, got: x1 - x0, want: r2(want) };
}

// ── write ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
async function describe(rel: string, bytes: Buffer) {
  if (rel.endsWith(".svg")) return `viewBox ${/viewBox="([^"]+)"/.exec(bytes.toString())?.[1]}`;
  if (rel.endsWith(".ico")) {
    const n = bytes.readUInt16LE(4);
    return `ICO ${Array.from({ length: n }, (_, i) => `${bytes[6 + 16 * i] || 256}×${bytes[7 + 16 * i] || 256}`).join(" + ")} (PNG)`;
  }
  const m = await sharp(bytes).metadata();
  return `${m.width}×${m.height} ${m.format} ${m.channels === 4 ? "RGBA" : m.channels === 3 ? "RGB" : `${m.channels}ch`}`;
}
async function put(rel: string, bytes: Buffer | string) {
  const buf = typeof bytes === "string" ? Buffer.from(bytes) : bytes;
  const abs = join(ROOT, rel);
  let old: Buffer | null = null;
  try { old = readFileSync(abs); } catch { /* new file */ }
  const same = old !== null && old.equals(buf);
  if (!same) writeFileSync(abs, buf);
  console.log(`${same ? "unchanged" : "written  "}  ${rel.padEnd(28)} ${(await describe(rel, buf)).padEnd(30)} ${buf.length} B`);
}

await put("public/brand/mark.svg", markSvg);
await put("src/app/icon.svg", iconSvg);
await put("public/brand/lockup.svg", lockupSvg());
await put("src/app/apple-icon.png", await tilePng(180));
await put("src/app/favicon.ico", ico(await Promise.all([16, 32, 48].map(async (px) => ({ px, png: await tilePng(px) })))));
await put("public/brand/app-icon.png", await appIcon("#0f0f11", "#ffffff"));
await put("public/brand/app-icon-dark.png", await appIcon("#f5f5f7", "#0f0f11"));
const font = await avenirRenders();
if (font.ok) {
  await put("public/brand/auth-wall.webp", await sharp(Buffer.from(splashSvg())).webp({ lossless: true, effort: 6 }).toBuffer());
} else {
  console.error(`NOT written  public/brand/auth-wall.webp — the stack did not render as Avenir Next ("ASCENSUS" ${font.got} px wide, want ${font.want}); run this on a Mac`);
  process.exitCode = 1;
}
