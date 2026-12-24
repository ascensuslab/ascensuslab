/**
 * VB1 (2026-12-22) — reads a whole clip for the video editor's Body sliders, on its own thread: the page only draws.
 *
 * 1. "open": every frame once. Her cut-out and body zones on a crop round her (detectSubject.ts, the photo editor's own
 *    reader: on the whole frame it is too coarse when she is small), the camera's step from the frame before (camera.ts),
 *    a cut = a new shot. At the end the zones are steadied (steady.ts). About every second one frame is a key.
 * 2. "background" (the first time a slider moves): the clip once more. The real background from the frames round each key
 *    (plate.ts), and for each frame how the key's background lies on it. Then what no frame shows: the fill model, key by
 *    key, its session closed after (modelWorker.ts).
 * 3. Her body-part maps on a few frames (partMap.ts), which make the zones exact (partZones.ts).
 *
 * Models never run side by side, the finders are freed before the first of them starts, and the page closes this worker
 * when it is done. The file never leaves the browser.
 */
import { ALL_FORMATS, BlobSource, CanvasSink, Input } from "mediabunny";
import { buildAiCleanPlate } from "@/components/lightbox/retouch/v2/aiInpaint";
import { newCanvas } from "@/components/lightbox/retouch/v2/canvas";
import { analyzePhotoSubject, closePhotoAnalysis } from "@/components/lightbox/retouch/v2/detectSubject";
import { oneModelAtATime, smallDevice } from "@/components/lightbox/retouch/v2/modelWorker";
import { segmentBodyParts } from "@/components/lightbox/retouch/v2/partMap";
import { zonesFromPartMap, type PartFit } from "@/components/lightbox/retouch/v2/partZones";
import { at, corners, follow, greyOf, IDENTITY, invert, motionOf, mul, pyramid, type Grey, type Mat3, type Pyramid } from "./camera";
import { grow, pack, unpack } from "./matte";
import { closeSoftly, GRID, gridAt, keyOf, leftOver, paintInto, spread, steadyGrids, unseen, type Grid, type Key, type Rgba } from "./plate";
import { steadyZones, type Zones } from "./steady";
import { nextBox, outOfBox, sharesOf, type Box, type Carry, type FrameRead, type ReadMessage, type ReadRequest } from "./track";

const post = (m: ReadMessage, move: Transferable[] = []) => (self as unknown as Worker).postMessage(m, move);
const FULL: Box = { x: 0, y: 0, w: 1, h: 1 };
/** the frames are read at this size at most; the page draws the source's own pixels */
const LONG = 1280;
/** keys: never closer than this (s), and not more of them than this on a clip */
const KEY_GAP = 0.9;
const KEYS = 16;
/** the frames whose background a key looks at, before and after it */
const LOOK = new Set([1, 2, 3, 4, 6, 8, 10, 13, 16, 20, 24, 30]);

const canvasOf = (w: number, h: number) => {
  const c = newCanvas();
  c.width = w;
  c.height = h;
  return { c, g: c.getContext("2d", { willReadFrequently: true })! };
};

type Seen = { read: FrameRead; /** this frame's points → the frame before (half size); null = a cut */ step: Mat3 | null };
type Clip = { blob: Blob; W: number; H: number; gw: number; gh: number; seen: Seen[]; keys: Key[]; keyPyr: Pyramid[]; shots: number[]; fps: number; duration: number };

let clip: Clip | null = null;
const ms: Record<string, number> = {};
const took = (k: string, t0: number) => (ms[k] = Math.round((ms[k] ?? 0) + performance.now() - t0));

/** the clip's frames in order, drawn at the working size */
async function* framesOf(blob: Blob, W: number, H: number): AsyncGenerator<{ image: CanvasImageSource; t: number }> {
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) return;
    const sink = new CanvasSink(track, { width: W, height: H, fit: "fill", poolSize: 2 });
    for await (const c of sink.canvases()) yield { image: c.canvas, t: c.timestamp };
  } finally {
    input.dispose();
  }
}

/** her and a ring round her (`r` pixels), at half size */
function herAt(read: FrameRead, gw: number, gh: number, r: number): Uint8Array {
  const out = new Uint8Array(gw * gh);
  if (!read.matte) return out;
  const a = unpack(read.matte, read.w * read.h);
  const { box } = read;
  for (let y = Math.max(0, Math.floor(box.y * gh)); y < Math.min(gh, Math.ceil((box.y + box.h) * gh)); y++) {
    const sy = Math.min(read.h - 1, Math.max(0, Math.floor((((y + 0.5) / gh - box.y) / box.h) * read.h)));
    for (let x = Math.max(0, Math.floor(box.x * gw)); x < Math.min(gw, Math.ceil((box.x + box.w) * gw)); x++) {
      const sx = Math.min(read.w - 1, Math.max(0, Math.floor((((x + 0.5) / gw - box.x) / box.w) * read.w)));
      if (a[sy * read.w + sx] > 12) out[y * gw + x] = 1;
    }
  }
  return r ? grow(out, gw, gh, r) : out;
}

/** where she is in a cut-out, 0..1 of it; null = nobody */
function boundsOf(a: Float32Array, w: number, h: number): Box | null {
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  let n = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (a[y * w + x] < 0.5) continue;
      n++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  return n < w * h * 0.004 ? null : { x: x0 / w, y: y0 / h, w: (x1 + 1 - x0) / w, h: (y1 + 1 - y0) / h };
}

const cropped = canvasOf(8, 8);

/** the crop's sides are whole steps of this (px): the finders make their room anew for every new size */
const STEP = 32;

/** a crop's side made up to a whole number of steps, inside the picture: [where it starts, how long it is] */
function whole(from: number, len: number, all: number, k: number): [number, number] {
  const to = Math.min(all, Math.round((Math.ceil((len * k) / STEP - 0.01) * STEP) / k));
  return to <= len ? [from, len] : [Math.max(0, Math.min(all - to, from - ((to - len) >> 1))), to];
}

/** one frame on a crop */
async function readOn(image: CanvasImageSource, box: Box, W: number, H: number, parts: boolean) {
  const bw = Math.max(16, Math.min(W, Math.ceil(box.w * W)));
  const bh = Math.max(16, Math.min(H, Math.ceil(box.h * H)));
  const k = Math.min(1, 512 / Math.max(bw, bh));
  const [x0, w] = whole(Math.min(W - bw, Math.floor(box.x * W)), bw, W, k);
  const [y0, h] = whole(Math.min(H - bh, Math.floor(box.y * H)), bh, H, k);
  const { c, g } = cropped;
  c.width = Math.max(64, Math.round(w * k));
  c.height = Math.max(64, Math.round(h * k));
  g.imageSmoothingQuality = "high";
  g.drawImage(image, x0, y0, w, h, 0, 0, c.width, c.height);
  const a = await analyzePhotoSubject(c, { parts, skin: false });
  const on: Box = { x: x0 / W, y: y0 / H, w: w / W, h: h / H };
  const her = boundsOf(a.alpha, a.maskW, a.maskH);
  return { a, on, her: her && { x: on.x + her.x * on.w, y: on.y + her.y * on.h, w: her.w * on.w, h: her.h * on.h } };
}

async function open(blob: Blob): Promise<void> {
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  if (!track) throw new Error("This file has no video track.");
  if (!(await track.canDecode())) throw new Error("This browser cannot open this video for body edits.");
  const [sw, sh, duration, stats] = await Promise.all([track.getDisplayWidth(), track.getDisplayHeight(), input.computeDuration(), track.computePacketStats(200)]);
  input.dispose();
  const k = Math.min(1, LONG / Math.max(sw, sh));
  const W = Math.round((sw * k) / 2) * 2;
  const H = Math.round((sh * k) / 2) * 2;
  const fps = stats.averagePacketRate || 30;
  const gw = W >> 1;
  const gh = H >> 1;
  const c: Clip = { blob, W, H, gw, gh, seen: [], keys: [], keyPyr: [], shots: [0], fps, duration };
  clip = c;
  post({ type: "about", w: sw, h: sh, duration, fps });

  const small = canvasOf(gw, gh);
  const full = canvasOf(W, H);
  const gap = Math.max(KEY_GAP, duration / KEYS);
  let box = FULL;
  let before: Pyramid | null = null;
  let fromKey: Mat3 = IDENTITY;
  let keyT = -Infinity;
  for await (const { image, t } of framesOf(blob, W, H)) {
    const i = c.seen.length;
    let t0 = performance.now();
    const parts = i % 3 === 0;
    let r = await readOn(image, box, W, H, parts);
    // the first look is at the whole frame; so is the next one when she is gone from the crop
    if ((box === FULL && r.her && r.her.w * r.her.h < 0.7) || (!r.her && box !== FULL)) {
      box = r.her ? nextBox(r.her, r.her) : FULL;
      r = await readOn(image, box, W, H, parts);
    }
    box = r.her ? nextBox(box === FULL ? r.her : box, r.her) : FULL;
    const { alpha, skin, hair, parts: found, ...z } = r.a;
    void skin;
    void hair;
    void found;
    const bytes = new Uint8Array(alpha.length);
    for (let q = 0; q < bytes.length; q++) bytes[q] = Math.round(alpha[q] * 255);
    // a frame the detector did not see says nothing about her chest: the pose's guess must not pull the line
    const zones: Zones | null = r.her && z.hasPose ? { ...outOfBox(z, r.on), ...(parts ? {} : { chest: null }), width: sw, height: sh } : null;
    const read: FrameRead = { t, box: r.on, w: r.a.maskW, h: r.a.maskH, matte: r.her ? pack(bytes) : null, zones };
    took("read", t0);

    t0 = performance.now();
    small.g.drawImage(image, 0, 0, gw, gh);
    const grey = greyOf(small.g.getImageData(0, 0, gw, gh).data, gw, gh);
    const pyr = pyramid(grey);
    const her = herAt(read, gw, gh, 8);
    let step: Mat3 | null = IDENTITY;
    if (before) {
      const p = corners(grey, her);
      const m = motionOf(p, follow(pyr, before, p));
      step = m && m.agree > 0.35 ? m.m : unlike(grey, before[0]) ? null : (m?.m ?? IDENTITY);
      if (step && !m) step = IDENTITY;
    }
    if (!step) c.shots.push(i);
    fromKey = step && i ? mul(fromKey, step) : IDENTITY;
    // a new key: a new shot, the camera has moved on, or some time has gone by
    const moved = moveOf(fromKey, gw, gh);
    if (!step || i === 0 || t - keyT >= gap * 2.5 || (t - keyT >= gap && moved > 0.03)) {
      full.g.drawImage(image, 0, 0, W, H);
      const rgba: Rgba = { w: W, h: H, data: full.g.getImageData(0, 0, W, H).data };
      c.keys.push(keyOf(i, rgba, grey, herAt(read, gw, gh, Math.round(Math.max(gw, gh) * 0.016))));
      c.keyPyr.push(pyr);
      fromKey = IDENTITY;
      keyT = t;
    }
    before = pyr;
    took("camera", t0);
    c.seen.push({ read, step });
    post({ type: "frame", i, read, p: Math.min(1, t / Math.max(0.1, duration)) });
    // the finders use the graphics chip: the page gets its turn to draw between two frames
    await new Promise((r) => setTimeout(r, 6));
  }
  const t0 = performance.now();
  post({ type: "read", zones: steadyShots(c, new Map()), shots: c.shots, found: c.seen.some((s) => s.read.zones) });
  took("steady", t0);
  void closePhotoAnalysis();
}

/** the zones of every shot steadied, with the part maps read so far */
function steadyShots(c: Clip, fits: ReadonlyMap<number, PartFit>): (Zones | null)[] {
  return c.shots.flatMap((a, s) => {
    const b = c.shots[s + 1] ?? c.seen.length;
    const own = new Map([...fits].filter(([f]) => f >= a && f < b).map(([f, v]) => [f - a, v]));
    return steadyZones(c.seen.slice(a, b).map((x) => x.read.zones), c.fps, own);
  });
}

/** two pictures with nothing in common: a cut */
function unlike(a: Grey, b: Grey): boolean {
  let d = 0;
  let n = 0;
  for (let i = 0; i < a.data.length; i += 37) {
    d += Math.abs(a.data[i] - b.data[i]);
    n++;
  }
  return d / n > 26;
}

/** how far the picture has moved, as a share of its width */
function moveOf(m: Mat3, w: number, h: number): number {
  let d = 0;
  for (const [x, y] of [[0, 0], [w, 0], [0, h], [w, h], [w / 2, h / 2]] as const) {
    const [u, v] = at(m, x, y);
    d += Math.hypot(u - x, v - y);
  }
  return d / 5 / w;
}

/** half-size points of one picture → the same in 0..1 */
const unit = (m: Mat3, w: number, h: number): Mat3 => mul(mul([1 / w, 0, 0.5 / w, 0, 1 / h, 0.5 / h, 0, 0, 1], m), [w, 0, -0.5, 0, h, -0.5, 0, 0, 1]);

async function background(): Promise<void> {
  const c = clip;
  if (!c) return;
  const { W, H, gw, gh, seen, keys, keyPyr } = c;
  const n = seen.length;
  const at0 = keys.map((k) => k.frame);
  const shotOf = (i: number): [number, number] => {
    let s = 0;
    while (s + 1 < c.shots.length && c.shots[s + 1] <= i) s++;
    return [c.shots[s], (c.shots[s + 1] ?? n) - 1];
  };
  // frame → key along the camera's steps
  const forward: Mat3[] = [IDENTITY];
  for (let i = 1; i < n; i++) forward.push(seen[i].step ? mul(forward[i - 1], seen[i].step!) : IDENTITY);
  const to = (i: number, j: number): Mat3 | null => {
    // forward[i] = frame i → the first frame of its shot
    const back = invert(forward[j]);
    return back && mul(back, forward[i]);
  };
  const shares = seen.map((_, i) => sharesOf(i, at0, shotOf(i)));
  const grids = keys.map(() => new Map<number, Grid>());

  const small = canvasOf(gw, gh);
  const full = canvasOf(W, H);
  let i = 0;
  for await (const { image } of framesOf(c.blob, W, H)) {
    if (i >= n) break;
    const [a, b] = shotOf(i);
    const looks = keys.map((k, j) => ({ j, d: Math.abs(k.frame - i) })).filter(({ j, d }) => at0[j] >= a && at0[j] <= b && LOOK.has(d));
    const shows = shares[i].map((s) => s.key);
    const wanted = new Set([...shows, ...looks.map((l) => l.j)]);
    if (wanted.size) {
      let t0 = performance.now();
      small.g.drawImage(image, 0, 0, gw, gh);
      const px = small.g.getImageData(0, 0, gw, gh).data;
      const grey = greyOf(px, gw, gh);
      const pyr = pyramid(grey);
      const her = herAt(seen[i].read, gw, gh, 9);
      const p = corners(grey, her);
      let src: Rgba | null = null;
      for (const j of wanted) {
        const m = to(i, at0[j]);
        const back = m && invert(m);
        if (!m || !back) continue;
        const key = keys[j];
        t0 = performance.now();
        const q = j >= 0 && at0[j] === i ? p : follow(pyr, keyPyr[j], p, m);
        const left = leftOver(p, q, m, key.hole, gw, gh);
        took("follow", t0);
        if (shows.includes(j)) {
          t0 = performance.now();
          const g: Grid = new Float32Array(GRID.w * GRID.h * GRID.n);
          spread(g, 0, left.pts, left.off, 2, gw, gh, 1.5);
          lightInto(g, m, px, her, key, gw, gh);
          grids[j].set(i, g);
          took("carry", t0);
        }
        const look = looks.find((l) => l.j === j);
        if (look) {
          t0 = performance.now();
          if (!src) {
            full.g.drawImage(image, 0, 0, W, H);
            src = { w: W, h: H, data: full.g.getImageData(0, 0, W, H).data };
          }
          // the same pairs the other way round: from the key into this frame
          const pts: number[] = [];
          const off: number[] = [];
          for (let k = 0; k < left.pts.length; k += 2) {
            const [mx, my] = at(m, left.pts[k], left.pts[k + 1]);
            const qx = mx + left.off[k];
            const qy = my + left.off[k + 1];
            const [bx, by] = at(back, qx, qy);
            pts.push(qx, qy);
            off.push(left.pts[k] - bx, left.pts[k + 1] - by);
          }
          const g: Grid = new Float32Array(GRID.w * GRID.h * GRID.n);
          spread(g, 0, pts, off, 2, gw, gh, 1.5);
          paintInto(key, src, grey, her, back, g, look.d);
          took("paint", t0);
        }
      }
    }
    i++;
    if (i % 4 === 0) post({ type: "stage", stage: "background", p: i / n });
  }

  // steadied over time, key by key
  const carry: Carry[][] = seen.map(() => []);
  keys.forEach((_, j) => {
    const own = [...grids[j]].sort((x, y) => x[0] - y[0]);
    steadyGrids(own.map(([, g]) => g)).forEach((g, k) => {
      const f = own[k][0];
      const m = to(f, at0[j]);
      if (m) carry[f].push({ key: j, m: unit(m, gw, gh), grid: g });
    });
  });
  post({ type: "carry", carry });

  const rests = keys.map((key, j) => {
    const rest = unseen(key);
    closeSoftly(key.rgba, rest, key);
    show(key, j);
    return rest;
  });
  for (let j = 0; j < keys.length; j++) {
    post({ type: "stage", stage: "fill", p: j / keys.length });
    const t0 = performance.now();
    if (await fill(keys[j], rests[j]).catch((e) => (console.warn("[video body] the background stays soft:", e), false))) show(keys[j], j);
    took("fill", t0);
  }
}

function show(key: Key, index: number): void {
  const rgba = key.rgba.data.slice();
  post({ type: "key", index, picture: { frame: key.frame, w: key.rgba.w, h: key.rgba.h, rgba } }, [rgba.buffer]);
}

/** how much lighter or darker the frame is than the key beside her, where both show real background */
function lightInto(g: Grid, m: Mat3, px: Uint8ClampedArray, her: Uint8Array, key: Key, gw: number, gh: number): void {
  const pts: number[] = [];
  const vals: number[] = [];
  const near = grow(her, gw, gh, 26);
  const K = key.rgba;
  const kx = K.w / gw;
  const ky = K.h / gh;
  for (let y = 4; y < gh - 4; y += 11) {
    for (let x = 4; x < gw - 4; x += 11) {
      if (her[y * gw + x] || !near[y * gw + x]) continue;
      const [mx, my] = at(m, x, y);
      const u = mx + gridAt(g, x / (gw - 1), y / (gh - 1), 0);
      const v = my + gridAt(g, x / (gw - 1), y / (gh - 1), 1);
      const ux = Math.round(u);
      const uy = Math.round(v);
      if (ux < 1 || uy < 1 || ux >= gw - 1 || uy >= gh - 1 || key.hole[uy * gw + ux]) continue;
      const o = (y * gw + x) * 4;
      // the key at half size: the mean of its 2 × 2
      const bx = Math.min(K.w - 2, Math.floor(ux * kx));
      const by = Math.min(K.h - 2, Math.floor(uy * ky));
      const s = (by * K.w + bx) * 4;
      pts.push(x, y);
      for (let c = 0; c < 3; c++) {
        const d = px[o + c] - (K.data[s + c] + K.data[s + 4 + c] + K.data[s + K.w * 4 + c] + K.data[s + K.w * 4 + 4 + c]) / 4;
        vals.push(Math.max(-50, Math.min(50, d)));
      }
    }
  }
  spread(g, 2, pts, vals, 3, gw, gh, 22);
}

/** what no frame shows, drawn by the photo editor's fill model on the crop round her */
async function fill(key: Key, rest: Uint8Array): Promise<boolean> {
  let n = 0;
  for (const v of rest) n += v;
  if (n < 400) return false;
  const { rgba } = key;
  const pad = Math.round(Math.max(rgba.w, rgba.h) * 0.06);
  const x0 = Math.max(0, key.x0 - pad);
  const y0 = Math.max(0, key.y0 - pad);
  const w = Math.min(rgba.w, key.x1 + pad) - x0;
  const h = Math.min(rgba.h, key.y1 + pad) - y0;
  const { c, g } = canvasOf(w, h);
  g.putImageData(new ImageData(rgba.data as Uint8ClampedArray<ArrayBuffer>, rgba.w, rgba.h), -x0, -y0);
  const alpha = new Float32Array(w * h);
  const W = key.x1 - key.x0;
  for (let y = key.y0; y < key.y1; y++) for (let x = key.x0; x < key.x1; x++) if (rest[(y - key.y0) * W + x - key.x0]) alpha[(y - y0) * w + x - x0] = 1;
  const plate = await buildAiCleanPlate(c, alpha, w, h);
  const out = plate.canvas.getContext("2d")!.getImageData(0, 0, w, h).data;
  for (let y = 0; y < h; y++) rgba.data.set(out.subarray(y * w * 4, (y + 1) * w * 4), ((y + y0) * rgba.w + x0) * 4);
  return true;
}

/** her body-part maps on a few frames, spread over the clip */
async function partMaps(): Promise<void> {
  const c = clip;
  if (!c || smallDevice()) return;
  const withHer = c.keys.map((k) => k.frame).filter((f) => c.seen[f].read.zones);
  const want = Math.min(4, Math.max(1, Math.round(c.duration / 1.2)), withHer.length);
  if (!want) return;
  const picks = new Set(Array.from({ length: want }, (_, i) => withHer[Math.floor(((i + 0.5) * withHer.length) / want)]));
  const fits = new Map<number, PartFit>();
  const t0 = performance.now();
  let i = 0;
  let done = 0;
  for await (const { image } of framesOf(c.blob, c.W, c.H)) {
    const f = i++;
    if (!picks.has(f)) continue;
    post({ type: "stage", stage: "parts", p: done / picks.size });
    const { read } = c.seen[f];
    const { box, zones } = read;
    if (!zones || !read.matte) continue;
    const { c: cut, g } = canvasOf(Math.round(box.w * c.W), Math.round(box.h * c.H));
    g.drawImage(image, box.x * c.W, box.y * c.H, box.w * c.W, box.h * c.H, 0, 0, cut.width, cut.height);
    const map = await segmentBodyParts(cut).catch(() => null);
    done++;
    if (!map) continue;
    // the zones back on the crop, where the map was made
    const inv: Box = { x: -box.x / box.w, y: -box.y / box.h, w: 1 / box.w, h: 1 / box.h };
    const a = unpack(read.matte, read.w * read.h);
    const alpha = Float32Array.from(a, (v) => v / 255);
    const own = { ...outOfBox(zones, inv), width: cut.width, height: cut.height, maskW: read.w, maskH: read.h, alpha, skin: alpha, hair: alpha };
    fits.set(f, outOfBox(zonesFromPartMap(own, map), box));
    post({ type: "zones", zones: steadyShots(c, fits) });
    if (done >= picks.size) break;
  }
  took("parts", t0);
}

let running: Promise<void> = Promise.resolve();
oneModelAtATime();
self.onmessage = (e: MessageEvent<ReadRequest>) => {
  const m = e.data;
  const guard = (f: () => Promise<void>) => {
    running = running.then(f).catch((err: unknown) => post({ type: "failed", message: String((err as Error)?.message ?? err) }));
  };
  if (m.type === "open") guard(() => open(m.blob));
  else if (m.type === "background")
    guard(async () => {
      if (clip?.seen.some((s) => s.read.zones)) {
        await background();
        await partMaps();
      }
      post({ type: "done", ms });
    });
};
