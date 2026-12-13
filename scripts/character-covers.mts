// Character card covers (2026-12-13, src/lib/characterCover.ts): the picture each card of the /characters grid shows —
// display only. From her slot 01 (the neutral front face) and its no-background copy: her cut-out on CARD_COVER_BG,
// scaled and placed by coverPlacement (the same face size, the eye line at the same height), COVER_W × COVER_H JPEG.
// Local and free: macOS Vision through the reference kit's Swift helpers (built once with swiftc into --bin), sharp for
// the pixels. A character with no no-background copy is cut out locally with scripts/references/matte.py.
//   npx tsx scripts/character-covers.mts [--out DIR] [--only Aria,Isa] [--user UUID] [--bin DIR]
//       LOCAL (the default): reads the characters and their pictures, writes DIR/<name>.jpg; nothing is written anywhere else
//   npx tsx scripts/character-covers.mts --upload [--only …]
//       also puts each cover under her folder (characters/{user}/{id}/cover/card-<hash>.jpg) and sets
//       characters.settings.card_cover to it (the stored settings object merged, nothing else changed). Her avatar_url,
//       her slots and every existing file are never touched; nothing is deleted. Only on the owner's word.
// Reads .env.local itself; values are never printed.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import sharp from "sharp";
import { createClient } from "@supabase/supabase-js";
import { CARD_COVER_BG, COVER_H, COVER_W, cardCoverOf, coverPlacement, type CoverSource } from "@/lib/characterCover";
import { FACE_SLOT } from "@/lib/characterSlots";

const ROOT = resolve(import.meta.dirname, "..");
const KIT = resolve(ROOT, "scripts/references");
const TEAM = "561c2781-1ac1-4914-8501-82ccb4669f37";
/** a side of her cut-out closer than this to the picture's border = the picture's frame cuts her there */
const EDGE_TOUCH = 12;
/** a cut edge is pushed this far past the cover's border, so rounding never leaves a sliver of it inside */
const EDGE_SAFE = 3;
/** how deep the studio background's pale rim reaches into her outline (defringe), as a share of the source's width
 *  (~8 px on a 1776 px picture, ~16 on a 3504 px one) */
const FRINGE = 0.0045;

for (const line of readFileSync(resolve(ROOT, ".env.local"), "utf8").split("\n")) {
  const m = /^([A-Z0-9_]+)=([^#\n]*)/.exec(line);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim().replace(/^"|"$/g, "").split(/\s/)[0];
}
const arg = (name: string): string | null => (process.argv.includes(name) ? (process.argv[process.argv.indexOf(name) + 1] ?? null) : null);
const upload = process.argv.includes("--upload");
const only = (arg("--only") ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
const user = arg("--user") ?? TEAM;
const out = resolve(arg("--out") ?? join(tmpdir(), "character-covers"));
const bin = resolve(arg("--bin") ?? join(tmpdir(), "character-covers-bin"));
mkdirSync(out, { recursive: true });
mkdirSync(bin, { recursive: true });
const work = mkdtempSync(join(tmpdir(), "character-covers-work-"));

// the Swift helpers, built once (marks: pupils + face box; cutout: the original's outline, and with personmask matte.py)
for (const tool of ["marks", "cutout", "personmask"]) {
  if (!existsSync(join(bin, tool))) execFileSync("swiftc", ["-O", join(KIT, `${tool}.swift`), "-o", join(bin, tool)], { stdio: "inherit" });
}

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const sha8 = (b: Buffer) => createHash("sha256").update(b).digest("hex").slice(0, 8);
const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "character";
async function get(url: string): Promise<Buffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} on ${url.split("/").pop()}`);
  return Buffer.from(await res.arrayBuffer());
}

type Side = "top" | "right" | "bottom" | "left";

/** her subject's box (alpha > 8) in a cut-out */
async function alphaBox(png: Buffer): Promise<{ x0: number; y0: number; x1: number; y1: number; w: number; h: number }> {
  const { data, info } = await sharp(png).ensureAlpha().extractChannel(3).raw().toBuffer({ resolveWithObject: true });
  let x0 = info.width, y0 = info.height, x1 = -1, y1 = -1;
  for (let y = 0; y < info.height; y++) {
    const row = y * info.width;
    for (let x = 0; x < info.width; x++) {
      if (data[row + x] > 8) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) throw new Error("the cut-out is empty");
  return { x0, y0, x1, y1, w: info.width, h: info.height };
}

/** the sides where the picture's own frame cuts her: her subject reaches the border there */
async function cutSides(png: Buffer): Promise<Set<Side>> {
  const b = await alphaBox(png);
  const sides = new Set<Side>();
  if (b.x0 <= EDGE_TOUCH) sides.add("left");
  if (b.y0 <= EDGE_TOUCH) sides.add("top");
  if (b.w - 1 - b.x1 <= EDGE_TOUCH) sides.add("right");
  if (b.h - 1 - b.y1 <= EDGE_TOUCH) sides.add("bottom");
  return sides;
}

const lum = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;

/** the studio background's lightness in her original: the median of the pixels Vision's outline leaves out */
async function backgroundLum(src: string, fg: Buffer): Promise<number> {
  const { data, info } = await sharp(src).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const mask = await sharp(fg).ensureAlpha().extractChannel(3).resize(info.width, info.height, { fit: "fill" }).raw().toBuffer();
  const hist = new Array<number>(256).fill(0);
  let count = 0;
  for (let i = 0; i < info.width * info.height; i++) {
    if (mask[i] > 2) continue;
    hist[Math.round(lum(data[i * 3], data[i * 3 + 1], data[i * 3 + 2]))]++;
    count++;
  }
  if (count < 1000) return 240; // she fills the picture: a light studio wall, as every set picture has
  let seen = 0;
  for (let v = 0; v < 256; v++) if ((seen += hist[v]) >= count / 2) return v;
  return 240;
}

/** her cut-out: the stored no-background copy, else matte.py on the original (local); the sides her original cuts (read
 *  on the ORIGINAL: the stored copy is trimmed to her outline, so its own borders no longer say it); the studio
 *  background's lightness (defringe) */
async function cutOut(a: { url: string; nobg_url: string | null }, base: string): Promise<{ png: Buffer; sides: Set<Side>; bgLum: number; how: string }> {
  const src = join(work, `${base}.src.png`);
  const fg = join(work, `${base}.fg.png`);
  writeFileSync(src, await sharp(await get(a.url)).rotate().png().toBuffer());
  execFileSync(join(bin, "cutout"), [src, fg], { stdio: "ignore" });
  const outline = readFileSync(fg);
  const bgLum = await backgroundLum(src, outline);
  if (a.nobg_url) {
    const png = await sharp(await get(a.nobg_url)).ensureAlpha().png().toBuffer();
    return { png, sides: await cutSides(outline), bgLum, how: "stored no-background copy" };
  }
  const dst = join(work, `${base}.cut.png`);
  execFileSync("python3", ["-I", join(KIT, "matte.py"), src, dst], { env: { ...process.env, REF_BIN: bin }, stdio: "ignore" });
  const png = readFileSync(dst);
  return { png, sides: await cutSides(png), bgLum, how: "cut out here (matte.py)" };
}

/** pupils + face box (Vision, on the cut-out flattened on the cover's background); the cut sides at her outline */
async function measure(png: Buffer, sides: Set<Side>, base: string): Promise<CoverSource> {
  const flat = join(work, `${base}.flat.png`);
  await sharp(png).flatten({ background: CARD_COVER_BG }).png().toFile(flat);
  const line = execFileSync(join(bin, "marks"), [flat], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim().split("\n").pop() ?? "{}";
  const d = JSON.parse(line) as { leftPupil?: number[][]; rightPupil?: number[][]; box?: number[] };
  const lp = d.leftPupil?.[0];
  const rp = d.rightPupil?.[0];
  if (!lp || !rp || !d.box) throw new Error("no face found");
  const b = await alphaBox(png);
  const cut: CoverSource["cut"] = {};
  if (sides.has("left")) cut.left = b.x0 + EDGE_SAFE;
  if (sides.has("top")) cut.top = b.y0 + EDGE_SAFE;
  if (sides.has("right")) cut.right = b.x1 - EDGE_SAFE;
  if (sides.has("bottom")) cut.bottom = b.y1 - EDGE_SAFE;
  return { w: b.w, h: b.h, eyes: { lx: lp[0], ly: lp[1], rx: rp[0], ry: rp[1] }, faceW: d.box[2], cut };
}

/** box mean of a w × h plane, radius r (separable, prefix sums) */
function boxMean(a: Float32Array, w: number, h: number, r: number): Float32Array {
  const tmp = new Float32Array(a.length);
  const out = new Float32Array(a.length);
  const line = new Float64Array(Math.max(w, h) + 1);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) line[x + 1] = line[x] + a[y * w + x];
    for (let x = 0; x < w; x++) {
      const lo = Math.max(0, x - r), hi = Math.min(w, x + r + 1);
      tmp[y * w + x] = (line[hi] - line[lo]) / (hi - lo);
    }
  }
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) line[y + 1] = line[y] + tmp[y * w + x];
    for (let y = 0; y < h; y++) {
      const lo = Math.max(0, y - r), hi = Math.min(h, y + r + 1);
      out[y * w + x] = (line[hi] - line[lo]) / (hi - lo);
    }
  }
  return out;
}

/** Her outline's pixels still carry the studio background (a pale rim on dark hair, light haze between strands, once she
 *  is on another background). Each edge pixel is read as a mix of her own colour just inside (F) and the studio
 *  background (lightness `bgLum`): how much of it is her = (bg − pixel) / (bg − F), by lightness. The pixel then takes F
 *  and that share as its alpha (never more than it had) — a pale rim becomes a soft edge of her colour, a gap of studio
 *  wall becomes transparent, a strand darker than inside is kept as is. Away from her inside (no F near), only the
 *  pixels about as light as the studio wall fade out. Works on the scaled piece (cover pixels); `band` = how deep into her
 *  outline (cover pixels). */
async function defringe(png: Buffer, band: number, bgLum: number): Promise<Buffer> {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const n = w * h;
  const solid = new Float32Array(n);
  for (let i = 0; i < n; i++) solid[i] = data[i * 4 + 3] >= 250 ? 1 : 0;
  // her inside: solid, and solid all around (`band` px) — the colour source; the band outside it is what may change
  const inner = boxMean(solid, w, h, band);
  for (let i = 0; i < n; i++) inner[i] = inner[i] > 0.999 ? 1 : 0;
  // her colour just inside, around each pixel: a smooth (three-pass box ≈ Gaussian) mean of the inside
  const r = Math.max(2, Math.round((band + 2) / 1.5));
  const smooth = (x: Float32Array) => boxMean(boxMean(boxMean(x, w, h, r), w, h, r), w, h, r);
  const weight = smooth(inner);
  const est: Float32Array[] = [];
  for (let c = 0; c < 3; c++) {
    const plane = new Float32Array(n);
    for (let i = 0; i < n; i++) plane[i] = data[i * 4 + c] * inner[i];
    est.push(smooth(plane));
  }
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  for (let i = 0; i < n; i++) {
    const a = data[i * 4 + 3] / 255;
    if (inner[i] === 1 || a === 0) continue;
    const L = lum(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
    // with no inside near: only what is as light as the studio wall fades (a dark strand, a white strap stay)
    const fade = clamp((Math.abs(L - bgLum) - 6) / 24);
    const near = clamp((weight[i] - 0.02) / 0.1);
    let alpha = a * fade;
    if (near > 0) {
      const fr = est[0][i] / weight[i], fgc = est[1][i] / weight[i], fb = est[2][i] / weight[i];
      const LF = lum(fr, fgc, fb);
      if (bgLum - LF > 12 && L > LF) {
        // lighter than her inside: re-read as F + studio wall
        const share = clamp((bgLum - L) / (bgLum - LF));
        alpha = near * Math.min(a, share) + (1 - near) * alpha;
        data[i * 4] = Math.round(data[i * 4] + (fr - data[i * 4]) * near);
        data[i * 4 + 1] = Math.round(data[i * 4 + 1] + (fgc - data[i * 4 + 1]) * near);
        data[i * 4 + 2] = Math.round(data[i * 4 + 2] + (fb - data[i * 4 + 2]) * near);
      } else if (L <= LF || bgLum - LF <= 12) alpha = near * a + (1 - near) * alpha; // as dark as inside, or she is as light as the wall: kept
    }
    data[i * 4 + 3] = Math.round(alpha * 255);
  }
  return sharp(data, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
}

/** the cover: the cut-out scaled and placed on the background, COVER_W × COVER_H, JPEG 4:4:4 */
async function compose(png: Buffer, src: CoverSource, bgLum: number): Promise<{ jpg: Buffer; zoom: number; scale: number }> {
  const p = coverPlacement(src);
  const sw = Math.round(src.w * p.scale);
  const sh = Math.round(src.h * p.scale);
  const x = Math.round(p.x);
  const y = Math.round(p.y);
  // the part of the scaled picture inside the cover (sharp composites only what fits)
  const left = Math.max(0, -x), top = Math.max(0, -y);
  const width = Math.min(sw, COVER_W - x) - left, height = Math.min(sh, COVER_H - y) - top;
  const scaled = await sharp(png).resize(sw, sh, { kernel: "lanczos3", fit: "fill" }).png().toBuffer();
  // the pale rim's depth follows the source's size and the scale
  const piece = await defringe(await sharp(scaled).extract({ left, top, width, height }).png().toBuffer(), Math.max(3, Math.round(FRINGE * src.w * p.scale)), bgLum);
  const jpg = await sharp({ create: { width: COVER_W, height: COVER_H, channels: 4, background: CARD_COVER_BG } })
    .composite([{ input: piece, left: Math.max(0, x), top: Math.max(0, y) }])
    .flatten({ background: CARD_COVER_BG })
    .jpeg({ quality: 92, chromaSubsampling: "4:4:4", mozjpeg: true })
    .toBuffer();
  return { jpg, zoom: p.zoom, scale: p.scale };
}

const { data: chars, error: ce } = await admin.from("characters").select("id, user_id, name, settings").eq("user_id", user).order("created_at");
if (ce || !chars) throw new Error("characters could not be read: " + ce?.message);
let failed = 0;
const putBytesToR2 = upload ? (await import("@/lib/r2")).putBytesToR2 : null;

for (const c of chars as { id: string; user_id: string; name: string; settings: unknown }[]) {
  const settings = c.settings && typeof c.settings === "object" && !Array.isArray(c.settings) ? (c.settings as Record<string, unknown>) : {};
  if (settings.retired === true) continue;
  if (only.length && !only.includes(c.name.toLowerCase())) continue;
  const base = slug(c.name);
  try {
    const { data: rows, error } = await admin.from("character_assets").select("url, nobg_url, slot").eq("character_id", c.id).eq("slot", FACE_SLOT).limit(1);
    if (error) throw new Error(error.message);
    const a = rows?.[0] as { url: string; nobg_url: string | null } | undefined;
    if (!a) {
      console.log(`${c.name}: no slot 01 (front face) — skipped, her card keeps today's picture`);
      continue;
    }
    const { png, sides, bgLum, how } = await cutOut(a, base);
    const src = await measure(png, sides, base);
    const { jpg, zoom, scale } = await compose(png, src, bgLum);
    const file = join(out, `${base}.jpg`);
    writeFileSync(file, jpg);
    const cuts = Object.keys(src.cut).join("+") || "none";
    const note = zoom > 1.0005 ? `  ENLARGED ×${zoom.toFixed(3)} (a cut edge would show at the standard size)` : "";
    console.log(`${c.name} (${c.id.slice(0, 8)}): slot 01 ${src.w}×${src.h}, ${how}, studio wall ${bgLum}; face ${src.faceW}px → ×${scale.toFixed(3)}; cut sides ${cuts} → ${file}  ${(jpg.length / 1024).toFixed(0)} KB${note}`);
    if (!putBytesToR2) continue;
    const key = `characters/${c.user_id}/${c.id}/cover/card-${sha8(jpg)}.jpg`;
    if (cardCoverOf(settings)?.endsWith(`/${key}`)) {
      console.log("  already her card cover");
      continue;
    }
    const up = await putBytesToR2(key, jpg, "image/jpeg");
    // the stored settings, read again just before the write, merged: only card_cover changes
    const { data: cur, error: re } = await admin.from("characters").select("settings").eq("id", c.id).eq("user_id", c.user_id).maybeSingle();
    if (re || !cur) throw new Error("settings could not be read again: " + (re?.message ?? "not found"));
    const now = cur.settings && typeof cur.settings === "object" && !Array.isArray(cur.settings) ? (cur.settings as Record<string, unknown>) : {};
    const { error: we } = await admin.from("characters").update({ settings: { ...now, card_cover: up.url } }).eq("id", c.id).eq("user_id", c.user_id);
    if (we) throw new Error("card_cover NOT saved: " + we.message);
    console.log(`  uploaded and set: ${up.url}`);
  } catch (e) {
    failed++;
    console.log(`${c.name}: FAILED — ${e instanceof Error ? e.message : String(e)}`);
  }
}
console.log(failed ? `\n${failed} failed` : upload ? "\ndone" : `\nlocal run: covers in ${out}; nothing was uploaded or saved`);
process.exit(failed ? 1 : 0);
