import { boxFilter } from "./detectSubject";

/**
 * Builds the two layers that enable Peachy-style background-preserving body & mesh warping:
 *
 * 1. Color-decontaminated Foreground (`fgCanvas`, RGBA):
 *    Pushes clean interior foreground RGB outward by ~6 px across the semi-transparent matte edge
 *    so shrinking or enlarging never drags dark/bright background halo fringes with it.
 *
 * 2. Thin-Rim Clean-Plate Background (`bgCleanCanvas`, RGB):
 *    Leaves every true background pixel (outside the subject) 100% ORIGINAL and UNTOUCHED.
 *    Inside the subject silhouette, builds a smooth, structure-aware clean plate via a
 *    multi-scale Push-Pull pyramid + directional boundary continuation so shrinking a waist,
 *    head, or thigh reveals clean background instead of bending walls, posts, or tiles.
 */

export type TwoLayerTextures = {
  /** Color-decontaminated foreground RGBA (RGB = clean foreground color, A = refined alpha matte) */
  fgCanvas: HTMLCanvasElement;
  /** Original background outside subject + clean-plate inpainted interior */
  bgCleanCanvas: HTMLCanvasElement;
  /** Skin mask texture (R = skin 0..255) */
  skinCanvas: HTMLCanvasElement;
  width: number;
  height: number;
};

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

/**
 * Multi-scale Push-Pull pyramid inpainting on a Float32 RGBA buffer where `a = 1` means
 * known clean background and `a = 0` means masked subject pixels to fill.
 * Runs in ~15-25 ms at 512px and produces smooth, edge-respecting clean plates with zero ML download.
 */
function pushPullInpaint(data: Float32Array, w: number, h: number): void {
  type Level = { w: number; h: number; buf: Float32Array };
  const levels: Level[] = [{ w, h, buf: data }];

  // Pull phase: downsample valid (weighted by alpha) pixels down to coarse level
  let cur = levels[0];
  while (cur.w > 4 && cur.h > 4) {
    const nw = Math.max(2, Math.ceil(cur.w / 2));
    const nh = Math.max(2, Math.ceil(cur.h / 2));
    const next = new Float32Array(nw * nh * 4);
    for (let y = 0; y < nh; y++) {
      const sy0 = Math.min(cur.h - 1, y * 2);
      const sy1 = Math.min(cur.h - 1, sy0 + 1);
      for (let x = 0; x < nw; x++) {
        const sx0 = Math.min(cur.w - 1, x * 2);
        const sx1 = Math.min(cur.w - 1, sx0 + 1);
        let r = 0,
          g = 0,
          b = 0,
          wSum = 0;
        const idxs = [
          (sy0 * cur.w + sx0) * 4,
          (sy0 * cur.w + sx1) * 4,
          (sy1 * cur.w + sx0) * 4,
          (sy1 * cur.w + sx1) * 4,
        ];
        for (const k of idxs) {
          const wt = cur.buf[k + 3];
          if (wt > 1e-4) {
            r += cur.buf[k] * wt;
            g += cur.buf[k + 1] * wt;
            b += cur.buf[k + 2] * wt;
            wSum += wt;
          }
        }
        const di = (y * nw + x) * 4;
        if (wSum > 1e-4) {
          next[di] = r / wSum;
          next[di + 1] = g / wSum;
          next[di + 2] = b / wSum;
          next[di + 3] = wSum * 0.25;
        }
      }
    }
    cur = { w: nw, h: nh, buf: next };
    levels.push(cur);
  }

  // Ensure coarsest level has no holes
  const top = levels[levels.length - 1];
  let avgR = 128,
    avgG = 128,
    avgB = 128,
    cnt = 0;
  for (let i = 0; i < top.w * top.h; i++) {
    if (top.buf[i * 4 + 3] > 0.01) {
      avgR += top.buf[i * 4];
      avgG += top.buf[i * 4 + 1];
      avgB += top.buf[i * 4 + 2];
      cnt++;
    }
  }
  if (cnt > 0) {
    avgR /= cnt;
    avgG /= cnt;
    avgB /= cnt;
  }
  for (let i = 0; i < top.w * top.h; i++) {
    if (top.buf[i * 4 + 3] <= 0.01) {
      top.buf[i * 4] = avgR;
      top.buf[i * 4 + 1] = avgG;
      top.buf[i * 4 + 2] = avgB;
      top.buf[i * 4 + 3] = 1;
    }
  }

  // Push phase: bilinearly upsample coarse level into missing pixels, then run 2 local neighbor relax passes
  for (let li = levels.length - 2; li >= 0; li--) {
    const fine = levels[li];
    const coarse = levels[li + 1];
    for (let y = 0; y < fine.h; y++) {
      const cy = ((y + 0.5) * coarse.h) / fine.h - 0.5;
      const y0 = Math.max(0, Math.min(coarse.h - 1, Math.floor(cy)));
      const y1 = Math.min(coarse.h - 1, y0 + 1);
      const fy = cy - y0;
      for (let x = 0; x < fine.w; x++) {
        const di = (y * fine.w + x) * 4;
        const a = fine.buf[di + 3];
        if (a >= 0.99) continue;
        const cx = ((x + 0.5) * coarse.w) / fine.w - 0.5;
        const x0 = Math.max(0, Math.min(coarse.w - 1, Math.floor(cx)));
        const x1 = Math.min(coarse.w - 1, x0 + 1);
        const fx = cx - x0;

        const i00 = (y0 * coarse.w + x0) * 4;
        const i10 = (y0 * coarse.w + x1) * 4;
        const i01 = (y1 * coarse.w + x0) * 4;
        const i11 = (y1 * coarse.w + x1) * 4;

        const w00 = (1 - fx) * (1 - fy);
        const w10 = fx * (1 - fy);
        const w01 = (1 - fx) * fy;
        const w11 = fx * fy;

        const cr = coarse.buf[i00] * w00 + coarse.buf[i10] * w10 + coarse.buf[i01] * w01 + coarse.buf[i11] * w11;
        const cg = coarse.buf[i00 + 1] * w00 + coarse.buf[i10 + 1] * w10 + coarse.buf[i01 + 1] * w01 + coarse.buf[i11 + 1] * w11;
        const cb = coarse.buf[i00 + 2] * w00 + coarse.buf[i10 + 2] * w10 + coarse.buf[i01 + 2] * w01 + coarse.buf[i11 + 2] * w11;

        fine.buf[di] = fine.buf[di] * a + cr * (1 - a);
        fine.buf[di + 1] = fine.buf[di + 1] * a + cg * (1 - a);
        fine.buf[di + 2] = fine.buf[di + 2] * a + cb * (1 - a);
      }
    }
    // Multigrid harmonic relaxation at this scale (holds known a >= 0.99 boundary pixels fixed!)
    const iters = li === 0 ? 4 : 4;
    for (let pass = 0; pass < iters; pass++) {
      for (let y = 1; y < fine.h - 1; y++) {
        const row = y * fine.w;
        for (let x = 1; x < fine.w - 1; x++) {
          const idx = row + x;
          const p = idx * 4;
          const a = fine.buf[p + 3];
          if (a >= 0.99) continue;
          const l = (idx - 1) * 4;
          const r = (idx + 1) * 4;
          const u = (idx - fine.w) * 4;
          const d = (idx + fine.w) * 4;
          const nr = 0.25 * (fine.buf[l] + fine.buf[r] + fine.buf[u] + fine.buf[d]);
          const ng = 0.25 * (fine.buf[l + 1] + fine.buf[r + 1] + fine.buf[u + 1] + fine.buf[d + 1]);
          const nb = 0.25 * (fine.buf[l + 2] + fine.buf[r + 2] + fine.buf[u + 2] + fine.buf[d + 2]);
          fine.buf[p] = fine.buf[p] * a + nr * (1 - a);
          fine.buf[p + 1] = fine.buf[p + 1] * a + ng * (1 - a);
          fine.buf[p + 2] = fine.buf[p + 2] * a + nb * (1 - a);
        }
      }
    }
    // Mark all pixels valid at this level for the next finer level
    for (let i = 0; i < fine.w * fine.h; i++) {
      fine.buf[i * 4 + 3] = 1;
    }
  }
}

/**
 * Dilates foreground colors outward across the alpha boundary so semi-transparent pixels
 * carry pure foreground color instead of mixed background fringe.
 */
function bleedForegroundColor(rgba: Uint8ClampedArray, alpha: Float32Array, w: number, h: number, passes = 3): Uint8ClampedArray<ArrayBuffer> {
  const n = w * h;
  const r = new Float32Array(n);
  const g = new Float32Array(n);
  const b = new Float32Array(n);
  const valid = new Float32Array(n);

  for (let i = 0; i < n; i++) {
    const a = alpha[i];
    if (a > 0.72) {
      r[i] = rgba[i * 4];
      g[i] = rgba[i * 4 + 1];
      b[i] = rgba[i * 4 + 2];
      valid[i] = 1;
    }
  }

  const nr = new Float32Array(n);
  const ng = new Float32Array(n);
  const nb = new Float32Array(n);
  const nv = new Float32Array(n);

  for (let p = 0; p < passes; p++) {
    nr.set(r);
    ng.set(g);
    nb.set(b);
    nv.set(valid);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (valid[i] >= 0.99) continue;
        let sr = 0,
          sg = 0,
          sb = 0,
          sw = 0;
        const nbs = [i - 1, i + 1, i - w, i + w];
        for (const k of nbs) {
          const wt = valid[k];
          if (wt > 0.1) {
            sr += r[k] * wt;
            sg += g[k] * wt;
            sb += b[k] * wt;
            sw += wt;
          }
        }
        if (sw > 0.1) {
          nr[i] = sr / sw;
          ng[i] = sg / sw;
          nb[i] = sb / sw;
          nv[i] = 1;
        }
      }
    }
    r.set(nr);
    g.set(ng);
    b.set(nb);
    valid.set(nv);
  }

  const out = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    const a = alpha[i];
    if (valid[i] > 0.5 && a < 0.95) {
      // Unmix fringe: blend toward pure interior foreground RGB on semi-transparent edges
      const mixClean = a < 0.72 ? 1 : (0.95 - a) / 0.23;
      out[i * 4] = clampByte(rgba[i * 4] * (1 - mixClean) + r[i] * mixClean);
      out[i * 4 + 1] = clampByte(rgba[i * 4 + 1] * (1 - mixClean) + g[i] * mixClean);
      out[i * 4 + 2] = clampByte(rgba[i * 4 + 2] * (1 - mixClean) + b[i] * mixClean);
    } else {
      out[i * 4] = rgba[i * 4];
      out[i * 4 + 1] = rgba[i * 4 + 1];
      out[i * 4 + 2] = rgba[i * 4 + 2];
    }
    out[i * 4 + 3] = clampByte(a * 255);
  }
  return out;
}

/** the matte's long side at most (BP4): the picture's own size up to 2K */
const MATTE_SIDE = 2048;

/**
 * BP4 (2026-12-22): her cut-out's edge at (nearly) the picture's own size. The 512 px matte stretched over a 1600 px
 * picture is a staircase of 3 px steps, which showed on every outline a slider moved. The guided filter's two planes are
 * smooth, so they are made at the matte's size, stretched, and applied to the full-size brightness (He & Sun's fast
 * guided filter): the edge follows her real outline.
 */
function fineMatte(
  img: HTMLImageElement | HTMLCanvasElement,
  rgba: Uint8ClampedArray,
  alpha: Float32Array,
  w: number,
  h: number,
  fullW: number,
  fullH: number,
): { w: number; h: number; data: Float32Array } {
  const n = w * h;
  const lum = new Float32Array(n);
  const ll = new Float32Array(n);
  const la = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const l = (0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]) / 255;
    lum[i] = l;
    ll[i] = l * l;
    la[i] = l * alpha[i];
  }
  const tmp = new Float32Array(n);
  const box = (src: Float32Array) => {
    const out = new Float32Array(n);
    boxFilter(src, w, h, 3, tmp, out);
    return out;
  };
  const mL = box(lum);
  const mA = box(alpha);
  const mLL = box(ll);
  const mLA = box(la);
  const a = new Float32Array(n);
  const b = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    a[i] = (mLA[i] - mL[i] * mA[i]) / (Math.max(0, mLL[i] - mL[i] * mL[i]) + 0.0015);
    b[i] = mA[i] - a[i] * mL[i];
  }
  const sa = box(a);
  const sb = box(b);

  const k = Math.min(1, MATTE_SIDE / Math.max(fullW, fullH));
  const W = Math.max(1, Math.round(fullW * k));
  const H = Math.max(1, Math.round(fullH * k));
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const cx = c.getContext("2d", { willReadFrequently: true })!;
  cx.drawImage(img, 0, 0, W, H);
  const px = cx.getImageData(0, 0, W, H).data;
  const data = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const fy = Math.max(0, Math.min(h - 1, ((y + 0.5) * h) / H - 0.5));
    const y0 = Math.floor(fy);
    const r0 = y0 * w;
    const r1 = Math.min(h - 1, y0 + 1) * w;
    const ty = fy - y0;
    for (let x = 0; x < W; x++) {
      const fx = Math.max(0, Math.min(w - 1, ((x + 0.5) * w) / W - 0.5));
      const x0 = Math.floor(fx);
      const x1 = Math.min(w - 1, x0 + 1);
      const tx = fx - x0;
      const k00 = (1 - tx) * (1 - ty);
      const k10 = tx * (1 - ty);
      const k01 = (1 - tx) * ty;
      const k11 = tx * ty;
      const A = sa[r0 + x0] * k00 + sa[r0 + x1] * k10 + sa[r1 + x0] * k01 + sa[r1 + x1] * k11;
      const B = sb[r0 + x0] * k00 + sb[r0 + x1] * k10 + sb[r1 + x0] * k01 + sb[r1 + x1] * k11;
      const i = y * W + x;
      const l = (0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2]) / 255;
      // half way at 0.65, where the matte used to cut (it was applied twice)
      const t = Math.max(0, Math.min(1, (A * l + B - 0.35) / 0.6));
      data[i] = t * t * (3 - 2 * t);
    }
  }
  // one pixel of softness, so the edge stays smooth when a slider stretches it
  const soft = new Float32Array(W * H);
  boxFilter(data, W, H, 1, new Float32Array(W * H), soft);
  return { w: W, h: H, data: soft };
}

/**
 * Builds both the decontaminated foreground layer and clean-plate background layer.
 * Keeps original resolution for crisp export while running inpaint at working matte resolution
 * and compositing cleanly into full-resolution untouched background pixels!
 */
export function buildTwoLayers(
  img: HTMLImageElement | HTMLCanvasElement,
  alpha: Float32Array,
  skin: Float32Array,
  maskW: number,
  maskH: number,
): TwoLayerTextures {
  const fullW = "naturalWidth" in img ? img.naturalWidth : img.width;
  const fullH = "naturalHeight" in img ? img.naturalHeight : img.height;

  // Working copy of image at maskW x maskH
  const work = document.createElement("canvas");
  work.width = maskW;
  work.height = maskH;
  const wctx = work.getContext("2d", { willReadFrequently: true })!;
  wctx.drawImage(img, 0, 0, maskW, maskH);
  const wRgba = wctx.getImageData(0, 0, maskW, maskH).data;

  // 1) Dilate mask (+4 px at 512px) so wispy flyaway hair strands around the crown are cleanly erased
  const dil = new Uint8Array(maskW * maskH);
  const rad = 4;
  for (let y = 0; y < maskH; y++) {
    for (let x = 0; x < maskW; x++) {
      if (alpha[y * maskW + x] > 0.05) {
        const y0 = Math.max(0, y - rad);
        const y1 = Math.min(maskH - 1, y + rad);
        const x0 = Math.max(0, x - rad);
        const x1 = Math.min(maskW - 1, x + rad);
        for (let yy = y0; yy <= y1; yy++) {
          for (let xx = x0; xx <= x1; xx++) dil[yy * maskW + xx] = 1;
        }
      }
    }
  }

  // 2) Run fast Push-Pull inpainting on masked pixels, followed by Harmonic (Laplace) relaxation
  // so color & lighting gradients match the boundary seamlessly with ZERO visible seam!
  const inp = new Float32Array(maskW * maskH * 4);
  for (let i = 0; i < maskW * maskH; i++) {
    if (dil[i] === 0) {
      inp[i * 4] = wRgba[i * 4];
      inp[i * 4 + 1] = wRgba[i * 4 + 1];
      inp[i * 4 + 2] = wRgba[i * 4 + 2];
      inp[i * 4 + 3] = 1;
    }
  }
  pushPullInpaint(inp, maskW, maskH);

  // Structure + Texture synthesis: find nearest clean background pixel (via fast 2-pass Chamfer distance
  // transform) and mirror high-frequency texture from just outside the silhouette onto the smooth harmonic
  // lighting base! Keeps walls smooth while preserving crisp clouds, cornstalks, foliage, and wood grain.
  const nPix = maskW * maskH;
  const nearX = new Int16Array(nPix);
  const nearY = new Int16Array(nPix);
  const dist2 = new Int32Array(nPix);
  const INF = 1 << 28;
  for (let y = 0; y < maskH; y++) {
    for (let x = 0; x < maskW; x++) {
      const i = y * maskW + x;
      if (dil[i] === 0) {
        nearX[i] = x;
        nearY[i] = y;
        dist2[i] = 0;
      } else {
        nearX[i] = -1;
        nearY[i] = -1;
        dist2[i] = INF;
      }
    }
  }
  const relaxDist = (x: number, y: number, nx: number, ny: number) => {
    const ni = ny * maskW + nx;
    const sx = nearX[ni];
    if (sx < 0) return;
    const sy = nearY[ni];
    const d = (x - sx) * (x - sx) + (y - sy) * (y - sy);
    const i = y * maskW + x;
    if (d < dist2[i]) {
      dist2[i] = d;
      nearX[i] = sx;
      nearY[i] = sy;
    }
  };
  // Forward pass
  for (let y = 0; y < maskH; y++) {
    for (let x = 0; x < maskW; x++) {
      if (dil[y * maskW + x] === 0) continue;
      if (x > 0) relaxDist(x, y, x - 1, y);
      if (y > 0) relaxDist(x, y, x, y - 1);
      if (x > 0 && y > 0) relaxDist(x, y, x - 1, y - 1);
      if (x < maskW - 1 && y > 0) relaxDist(x, y, x + 1, y - 1);
    }
  }
  // Backward pass
  for (let y = maskH - 1; y >= 0; y--) {
    for (let x = maskW - 1; x >= 0; x--) {
      if (dil[y * maskW + x] === 0) continue;
      if (x < maskW - 1) relaxDist(x, y, x + 1, y);
      if (y < maskH - 1) relaxDist(x, y, x, y + 1);
      if (x < maskW - 1 && y < maskH - 1) relaxDist(x, y, x + 1, y + 1);
      if (x > 0 && y < maskH - 1) relaxDist(x, y, x - 1, y + 1);
    }
  }

  // Blend crisp mirrored background texture (high-pass detail + local color) into the thin rim
  const synth = new Float32Array(inp);
  for (let y = 0; y < maskH; y++) {
    for (let x = 0; x < maskW; x++) {
      const i = y * maskW + x;
      if (dil[i] === 0) continue;
      const bx = nearX[i];
      const by = nearY[i];
      if (bx < 0) continue;
      const dx = bx - x;
      const dy = by - y;
      const d = Math.hypot(dx, dy);
      if (d > 42) continue; // only need crisp texture inside the ~42px rim
      // Mirror across the boundary into clean untouched background (clamped 2..28px outside)
      const step = Math.min(24, Math.max(2, d));
      const mx = Math.max(0, Math.min(maskW - 1, Math.round(bx + (dx / Math.max(0.5, d)) * step)));
      const my = Math.max(0, Math.min(maskH - 1, Math.round(by + (dy / Math.max(0.5, d)) * step)));
      const mi = my * maskW + mx;
      if (dil[mi] !== 0) continue;
      // Fade mirrored texture smoothly into harmonic base as depth increases
      const texW = Math.max(0, 1 - d / 36) * 0.82;
      const p = i * 4;
      const bp = (by * maskW + bx) * 4;
      const mp = mi * 4;
      // Combine harmonic lighting base with mirrored real texture detail (prevents dark/bright patch jumps)
      for (let c = 0; c < 3; c++) {
        const detail = wRgba[mp + c] - wRgba[bp + c];
        const target = wRgba[mp + c] * 0.55 + (inp[p + c] + detail * 0.75) * 0.45;
        synth[p + c] = inp[p + c] * (1 - texW) + target * texW;
      }
    }
  }
  inp.set(synth);

  // Soft 2px feather on the fill alpha edge so there is never a hard transition step
  const dilFeather = new Float32Array(maskW * maskH);
  for (let i = 0; i < maskW * maskH; i++) dilFeather[i] = dil[i];
  const dilTmp = new Float32Array(maskW * maskH);
  for (let p = 0; p < 2; p++) {
    dilTmp.set(dilFeather);
    for (let y = 1; y < maskH - 1; y++) {
      const row = y * maskW;
      for (let x = 1; x < maskW - 1; x++) {
        const i = row + x;
        if (dil[i] === 0) continue;
        dilFeather[i] = 0.2 * (dilTmp[i] + dilTmp[i - 1] + dilTmp[i + 1] + dilTmp[i - maskW] + dilTmp[i + maskW]);
      }
    }
  }

  // Put low-res inpainted fill into a canvas
  const fillLow = document.createElement("canvas");
  fillLow.width = maskW;
  fillLow.height = maskH;
  const fctx = fillLow.getContext("2d")!;
  const fillImg = fctx.createImageData(maskW, maskH);
  for (let i = 0; i < maskW * maskH; i++) {
    fillImg.data[i * 4] = clampByte(inp[i * 4]);
    fillImg.data[i * 4 + 1] = clampByte(inp[i * 4 + 1]);
    fillImg.data[i * 4 + 2] = clampByte(inp[i * 4 + 2]);
    fillImg.data[i * 4 + 3] = clampByte(dilFeather[i] * 255);
  }
  fctx.putImageData(fillImg, 0, 0);

  // Full-resolution clean plate: untouched full-res original everywhere outside subject,
  // smooth clean-plate fill strictly inside the dilated silhouette!
  const bgCleanCanvas = document.createElement("canvas");
  bgCleanCanvas.width = fullW;
  bgCleanCanvas.height = fullH;
  const bctx = bgCleanCanvas.getContext("2d")!;
  bctx.drawImage(img, 0, 0, fullW, fullH);
  bctx.imageSmoothingEnabled = true;
  bctx.imageSmoothingQuality = "high";
  bctx.drawImage(fillLow, 0, 0, fullW, fullH);

  // 3) Foreground decontaminated canvas (decontaminated RGB, upscaled cleanly under the full-res RGB)
  const fgCleanLow = bleedForegroundColor(wRgba, alpha, maskW, maskH, 3);
  for (let i = 3; i < fgCleanLow.length; i += 4) fgCleanLow[i] = 255; // colour only: the fine matte below cuts her out
  const fgLowCanvas = document.createElement("canvas");
  fgLowCanvas.width = maskW;
  fgLowCanvas.height = maskH;
  const fgLowCtx = fgLowCanvas.getContext("2d")!;
  fgLowCtx.putImageData(new ImageData(fgCleanLow, maskW, maskH), 0, 0);

  // Full-resolution foreground canvas:
  // Inside interior (alpha > 0.85) use razor-sharp full-res original RGB; along the semi-transparent
  // edge use the color-decontaminated RGB; alpha channel carries the refined matte.
  const fgCanvas = document.createElement("canvas");
  fgCanvas.width = fullW;
  fgCanvas.height = fullH;
  const fgCtx = fgCanvas.getContext("2d")!;
  // First draw decontaminated RGB (handles fringe), then draw sharp full-res inside opaque interior,
  // then mask alpha by the guided-filtered matte.
  fgCtx.drawImage(fgLowCanvas, 0, 0, fullW, fullH);

  // Build crisp full-res alpha mask canvas
  const matte = fineMatte(img, wRgba, alpha, maskW, maskH, fullW, fullH);
  const alphaFine = document.createElement("canvas");
  alphaFine.width = matte.w;
  alphaFine.height = matte.h;
  const actx = alphaFine.getContext("2d")!;
  const aData = actx.createImageData(matte.w, matte.h);
  const innerData = actx.createImageData(matte.w, matte.h);
  for (let i = 0; i < matte.data.length; i++) {
    const a = matte.data[i];
    const b = clampByte(a * 255);
    aData.data[i * 4 + 3] = b;
    // Interior core mask (only where fully opaque foreground, > 0.88)
    const core = a > 0.88 ? clampByte(((a - 0.88) / 0.12) * 255) : 0;
    innerData.data[i * 4 + 3] = core;
  }

  // Stamp full-res sharp RGB into the opaque core so zero sharpness is lost on the subject!
  const sharpCore = document.createElement("canvas");
  sharpCore.width = fullW;
  sharpCore.height = fullH;
  const sctx = sharpCore.getContext("2d")!;
  const coreFine = document.createElement("canvas");
  coreFine.width = matte.w;
  coreFine.height = matte.h;
  coreFine.getContext("2d")!.putImageData(innerData, 0, 0);
  sctx.drawImage(coreFine, 0, 0, fullW, fullH);
  sctx.globalCompositeOperation = "source-in";
  sctx.drawImage(img, 0, 0, fullW, fullH);

  fgCtx.drawImage(sharpCore, 0, 0);
  // Apply final refined alpha channel cleanly
  actx.putImageData(aData, 0, 0);
  fgCtx.globalCompositeOperation = "destination-in";
  fgCtx.drawImage(alphaFine, 0, 0, fullW, fullH);
  fgCtx.globalCompositeOperation = "source-over";

  // 4) Skin mask canvas
  const skinCanvas = document.createElement("canvas");
  skinCanvas.width = maskW;
  skinCanvas.height = maskH;
  const skCtx = skinCanvas.getContext("2d")!;
  const skImg = skCtx.createImageData(maskW, maskH);
  for (let i = 0; i < maskW * maskH; i++) {
    const v = clampByte(skin[i] * 255);
    skImg.data[i * 4] = v;
    skImg.data[i * 4 + 1] = v;
    skImg.data[i * 4 + 2] = v;
    skImg.data[i * 4 + 3] = 255;
  }
  skCtx.putImageData(skImg, 0, 0);

  return { fgCanvas, bgCleanCanvas, skinCanvas, width: fullW, height: fullH };
}
