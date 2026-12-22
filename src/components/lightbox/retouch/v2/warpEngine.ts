import type { BodyAnalysis, MeshCage, PushStroke, V2Recipe, WarpPin } from "./types";

export type FieldGrid = {
  w: number;
  h: number;
  /** Interleaved [du, dv] backward displacement in normalized UV coords (sample input at uv + D(uv)) */
  data: Float32Array;
};

/** Smooth radial bump (1 - t^2)^2 for t in [0, 1] */
function falloff(t2: number): number {
  if (t2 >= 1) return 0;
  const u = 1 - t2;
  return u * u;
}

/** Cubic Hermite smoothstep */
function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Sample field bilinearly at normalized (u, v) */
function sampleField(data: Float32Array, w: number, h: number, u: number, v: number): [number, number] {
  const fx = Math.max(0, Math.min(w - 1.001, u * (w - 1)));
  const fy = Math.max(0, Math.min(h - 1.001, v * (h - 1)));
  const x0 = fx | 0;
  const y0 = fy | 0;
  const x1 = Math.min(w - 1, x0 + 1);
  const y1 = Math.min(h - 1, y0 + 1);
  const tx = fx - x0;
  const ty = fy - y0;

  const i00 = (y0 * w + x0) * 2;
  const i10 = (y0 * w + x1) * 2;
  const i01 = (y1 * w + x0) * 2;
  const i11 = (y1 * w + x1) * 2;

  const w00 = (1 - tx) * (1 - ty);
  const w10 = tx * (1 - ty);
  const w01 = (1 - tx) * ty;
  const w11 = tx * ty;

  return [
    data[i00] * w00 + data[i10] * w10 + data[i01] * w01 + data[i11] * w11,
    data[i00 + 1] * w00 + data[i10 + 1] * w10 + data[i01 + 1] * w01 + data[i11 + 1] * w11,
  ];
}

/**
 * Evaluate a localized MeshCage's forward offset (dx, dy) at normalized point (u, v)
 * using smooth cubic-weighted Catmull/bilinear interpolation over the cage grid.
 * Outer boundary nodes are pinned to (0, 0), guaranteeing C1 continuity outside the box.
 */
function evalCageOffset(cage: MeshCage, u: number, v: number): [number, number] {
  if (u <= cage.x0 || u >= cage.x1 || v <= cage.y0 || v >= cage.y1) return [0, 0];
  const nx = ((u - cage.x0) / (cage.x1 - cage.x0)) * cage.cols;
  const ny = ((v - cage.y0) / (cage.y1 - cage.y0)) * cage.rows;
  const stride = cage.cols + 1;

  // Smooth B-spline-like basis across neighboring nodes (radius 2 cells) for buttery organic warps
  const ix0 = Math.max(0, Math.floor(nx) - 1);
  const ix1 = Math.min(cage.cols, Math.ceil(nx) + 1);
  const iy0 = Math.max(0, Math.floor(ny) - 1);
  const iy1 = Math.min(cage.rows, Math.ceil(ny) + 1);

  let dx = 0;
  let dy = 0;
  let wSum = 0;

  const bspline = (d: number) => {
    const a = Math.abs(d);
    if (a >= 2) return 0;
    if (a < 1) return (4 - 6 * a * a + 3 * a * a * a) / 6;
    const t = 2 - a;
    return (t * t * t) / 6;
  };

  for (let r = iy0; r <= iy1; r++) {
    const wy = bspline(ny - r);
    if (wy <= 0) continue;
    for (let c = ix0; c <= ix1; c++) {
      const wx = bspline(nx - c);
      if (wx <= 0) continue;
      const w = wx * wy;
      const off = cage.offsets[r * stride + c];
      if (off) {
        dx += off[0] * w;
        dy += off[1] * w;
      }
      wSum += w;
    }
  }
  if (wSum <= 1e-6) return [0, 0];
  // Smooth taper to zero right at the outer box border so no seam is ever visible
  const bx = Math.min((u - cage.x0) / (cage.x1 - cage.x0), (cage.x1 - u) / (cage.x1 - cage.x0));
  const by = Math.min((v - cage.y0) / (cage.y1 - cage.y0), (cage.y1 - v) / (cage.y1 - cage.y0));
  const edge = smoothstep(0, 0.16, Math.min(bx, by));
  return [(dx / wSum) * edge, (dy / wSum) * edge];
}

/**
 * Rigid Moving Least Squares (Schaefer et al., SIGGRAPH 2006) — inverse mapping from target
 * positions `q_i` (current pin positions) back to rest positions `p_i` so we directly produce
 * the backward displacement D(u, v) = f_inv(u, v) - (u, v).
 */
function applyRigidMlsPins(data: Float32Array, w: number, h: number, pins: WarpPin[], aspect: number): void {
  const moved = pins.some((p) => !p.locked && Math.hypot(p.tx - p.x, p.ty - p.y) > 1e-4);
  if (!moved) return;

  // Include 8 fixed border anchor points so the frame stays grounded unless overridden by nearby pins
  const ctrl: Array<{ qx: number; qy: number; px: number; py: number }> = [
    { qx: 0, qy: 0, px: 0, py: 0 },
    { qx: 0.5, qy: 0, px: 0.5, py: 0 },
    { qx: 1, qy: 0, px: 1, py: 0 },
    { qx: 0, qy: 0.5, px: 0, py: 0.5 },
    { qx: 1, qy: 0.5, px: 1, py: 0.5 },
    { qx: 0, qy: 1, px: 0, py: 1 },
    { qx: 0.5, qy: 1, px: 0.5, py: 1 },
    { qx: 1, qy: 1, px: 1, py: 1 },
  ];
  for (const p of pins) {
    ctrl.push({
      qx: p.locked ? p.x : p.tx,
      qy: p.locked ? p.y : p.ty,
      px: p.x,
      py: p.y,
    });
  }

  const n = ctrl.length;
  const weights = new Float32Array(n);
  const eps = 1e-4;

  for (let y = 0; y < h; y++) {
    const vy = y / (h - 1);
    for (let x = 0; x < w; x++) {
      const vx = x / (w - 1);
      // Scale x by aspect so distance & rotation are isotropic in pixel space
      const vxs = vx * aspect;

      let wSum = 0;
      let qStarX = 0;
      let qStarY = 0;
      let pStarX = 0;
      let pStarY = 0;

      for (let i = 0; i < n; i++) {
        const dx = vxs - ctrl[i].qx * aspect;
        const dy = vy - ctrl[i].qy;
        const d2 = dx * dx + dy * dy + eps;
        // Alpha = 1.5 gives crisp locality while remaining silky smooth
        const wi = 1 / (d2 * Math.sqrt(d2));
        weights[i] = wi;
        wSum += wi;
        qStarX += wi * ctrl[i].qx * aspect;
        qStarY += wi * ctrl[i].qy;
        pStarX += wi * ctrl[i].px * aspect;
        pStarY += wi * ctrl[i].py;
      }

      qStarX /= wSum;
      qStarY /= wSum;
      pStarX /= wSum;
      pStarY /= wSum;

      // Rigid MLS: find best 2D rotation matrix aligning qHat -> pHat
      let a = 0;
      let b = 0;
      for (let i = 0; i < n; i++) {
        const wi = weights[i];
        const qhx = ctrl[i].qx * aspect - qStarX;
        const qhy = ctrl[i].qy - qStarY;
        const phx = ctrl[i].px * aspect - pStarX;
        const phy = ctrl[i].py - pStarY;
        a += wi * (qhx * phx + qhy * phy);
        b += wi * (qhx * phy - qhy * phx);
      }

      const norm = Math.hypot(a, b);
      let fx = pStarX;
      let fy = pStarY;
      if (norm > 1e-7) {
        const c = a / norm;
        const s = b / norm;
        const rx = vxs - qStarX;
        const ry = vy - qStarY;
        fx = pStarX + (c * rx - s * ry);
        fy = pStarY + (s * rx + c * ry);
      }

      const du = fx / aspect - vx;
      const dv = fy - vy;
      const idx = (y * w + x) * 2;
      data[idx] += du;
      data[idx + 1] += dv;
    }
  }
}

/**
 * Apply manual Push / Bloat / Shrink / Restore brush strokes via backward composition.
 */
function applyPushStrokes(data: Float32Array, w: number, h: number, strokes: PushStroke[], aspect: number): void {
  if (!strokes.length) return;
  const tmp = new Float32Array(data.length);

  for (const st of strokes) {
    const rad = Math.max(0.015, st.radius);
    const invR2 = 1 / (rad * rad);

    if (st.tool === "push") {
      for (let i = 1; i < st.points.length; i++) {
        const [x0, y0] = st.points[i - 1];
        const [x1, y1] = st.points[i];
        const mdx = (x1 - x0) * st.strength * 0.85;
        const mdy = (y1 - y0) * st.strength * 0.85;
        if (Math.hypot(mdx, mdy) < 1e-5) continue;

        const minX = Math.max(0, Math.floor(((x1 - rad / aspect) - 0.01) * (w - 1)));
        const maxX = Math.min(w - 1, Math.ceil(((x1 + rad / aspect) + 0.01) * (w - 1)));
        const minY = Math.max(0, Math.floor(((y1 - rad) - 0.01) * (h - 1)));
        const maxY = Math.min(h - 1, Math.ceil(((y1 + rad) + 0.01) * (h - 1)));

        tmp.set(data);
        for (let y = minY; y <= maxY; y++) {
          const vy = y / (h - 1);
          const dy = vy - y1;
          for (let x = minX; x <= maxX; x++) {
            const vx = x / (w - 1);
            const dx = (vx - x1) * aspect;
            const t2 = (dx * dx + dy * dy) * invR2;
            const f = falloff(t2);
            if (f <= 0) continue;
            // Backward composition: moving pixel toward (x1,y1) means sampling from -(mdx,mdy)
            const ox = -mdx * f;
            const oy = -mdy * f;
            const [pu, pv] = sampleField(tmp, w, h, vx + ox, vy + oy);
            const idx = (y * w + x) * 2;
            data[idx] = pu + ox;
            data[idx + 1] = pv + oy;
          }
        }
      }
    } else if (st.tool === "bloat" || st.tool === "shrink") {
      const sign = st.tool === "bloat" ? -1 : 1; // backward: sampling closer to center bloats outward
      for (const [cx, cy] of st.points) {
        const minX = Math.max(0, Math.floor((cx - rad / aspect) * (w - 1)));
        const maxX = Math.min(w - 1, Math.ceil((cx + rad / aspect) * (w - 1)));
        const minY = Math.max(0, Math.floor((cy - rad) * (h - 1)));
        const maxY = Math.min(h - 1, Math.ceil((cy + rad) * (h - 1)));
        const amp = st.strength * 0.14 * sign;

        tmp.set(data);
        for (let y = minY; y <= maxY; y++) {
          const vy = y / (h - 1);
          const dy = vy - cy;
          for (let x = minX; x <= maxX; x++) {
            const vx = x / (w - 1);
            const dxRaw = vx - cx;
            const dx = dxRaw * aspect;
            const t2 = (dx * dx + dy * dy) * invR2;
            const f = falloff(t2);
            if (f <= 0) continue;
            const ox = dxRaw * f * amp;
            const oy = dy * f * amp;
            const [pu, pv] = sampleField(tmp, w, h, vx + ox, vy + oy);
            const idx = (y * w + x) * 2;
            data[idx] = pu + ox;
            data[idx + 1] = pv + oy;
          }
        }
      }
    } else if (st.tool === "restore") {
      for (const [cx, cy] of st.points) {
        const minX = Math.max(0, Math.floor((cx - rad / aspect) * (w - 1)));
        const maxX = Math.min(w - 1, Math.ceil((cx + rad / aspect) * (w - 1)));
        const minY = Math.max(0, Math.floor((cy - rad) * (h - 1)));
        const maxY = Math.min(h - 1, Math.ceil((cy + rad) * (h - 1)));
        for (let y = minY; y <= maxY; y++) {
          const vy = y / (h - 1);
          const dy = vy - cy;
          for (let x = minX; x <= maxX; x++) {
            const vx = x / (w - 1);
            const dx = (vx - cx) * aspect;
            const f = falloff((dx * dx + dy * dy) * invR2) * st.strength * 0.4;
            if (f <= 0) continue;
            const idx = (y * w + x) * 2;
            data[idx] *= 1 - f;
            data[idx + 1] *= 1 - f;
          }
        }
      }
    }
  }
}

/**
 * Light Jacobian foldover relaxation so extreme edits stay smooth without tearing.
 */
function relaxFoldovers(data: Float32Array, w: number, h: number, iters = 6): void {
  const dxStep = 1 / (w - 1);
  const dyStep = 1 / (h - 1);
  for (let it = 0; it < iters; it++) {
    let anyBad = false;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = (y * w + x) * 2;
        const il = (y * w + (x - 1)) * 2;
        const ir = (y * w + (x + 1)) * 2;
        const iu = ((y - 1) * w + x) * 2;
        const id = ((y + 1) * w + x) * 2;

        const dudx = 1 + (data[ir] - data[il]) / (2 * dxStep);
        const dudy = (data[id] - data[iu]) / (2 * dyStep);
        const dvdx = (data[ir + 1] - data[il + 1]) / (2 * dxStep);
        const dvdy = 1 + (data[id + 1] - data[iu + 1]) / (2 * dyStep);
        const det = dudx * dvdy - dudy * dvdx;

        if (det < 0.32) {
          anyBad = true;
          data[i] = 0.25 * (data[il] + data[ir] + data[iu] + data[id]);
          data[i + 1] = 0.25 * (data[il + 1] + data[ir + 1] + data[iu + 1] + data[id + 1]);
        }
      }
    }
    if (!anyBad) break;
  }
}

/** Does the picture's top edge cut her head? One that only comes near it (cutTop false) scales freely over the locked
 *  background (BP4). */
const isCut = (hd: NonNullable<BodyAnalysis["head"]>, lockBackground: boolean) => (lockBackground && hd.cutTop !== undefined ? hd.cutTop : hd.boxTop <= 0.015);

/**
 * BP6 (2026-12-22, Bartolic: "when her head is like cropped a little on the top and then we try to make it smaller … it kinda
 * pulls down"): a head the picture cuts has no crown to bring down. Shrinking it towards the chin, pinned to the top edge,
 * made it narrow and long. It shrinks towards the top edge instead, the same in both directions: the cut stays at the edge,
 * the chin comes up, and her body follows, evenly longer from the chin to the bottom edge (head −50 on a head a quarter of
 * the picture high: 4 %). Returns how far above its source a row lands (both 0..1), or null when the head is whole, bigger
 * or untouched.
 */
export function cutHeadLift(amount: number, head: BodyAnalysis["head"], lockBackground: boolean): ((v: number) => number) | null {
  if (amount >= 0 || !head || !isCut(head, lockBackground)) return null;
  const s = headScale(amount);
  const chin = Math.min(0.95, head.chinY);
  const chinNow = chin * s;
  return (v) => (v <= chinNow ? v * (1 / s - 1) : ((chin - chinNow) * (1 - v)) / (1 - chinNow));
}

/** the Head slider's scale: ±27 % at ±100 */
const headScale = (amount: number) => 1 + (amount / 100) * 0.27;

/**
 * Computes the complete backward displacement field from Body sliders + Mesh Cages + Free Pins + Push Strokes.
 * Runs in ~2-5 ms on CPU at 180px long side for 60 FPS interactive sculpting.
 */
export function buildDisplacementField(
  recipe: V2Recipe,
  analysis: BodyAnalysis | null,
  imgW: number,
  imgH: number,
  longSide = 128,
): FieldGrid {
  const LONG = longSide;
  const scale = LONG / Math.max(imgW, imgH);
  const w = Math.max(48, Math.round(imgW * scale));
  const h = Math.max(48, Math.round(imgH * scale));
  const data = new Float32Array(w * h * 2);
  const aspect = imgW / imgH;
  const b = recipe.body;

  const hasBody =
    b.head !== 0 ||
    b.breasts !== 0 ||
    b.waist !== 0 ||
    b.buttHips !== 0 ||
    b.thighs !== 0 ||
    b.legs !== 0 ||
    b.arms !== 0 ||
    b.shoulders !== 0 ||
    b.neck !== 0;

  if (!hasBody && recipe.cages.length === 0 && recipe.pins.length === 0 && recipe.strokes.length === 0) {
    return { w: 2, h: 2, data: new Float32Array(8) };
  }

  // ── 1) Automatic Body Proportion Warps (all consistent polarity: - smaller/slimmer, + bigger/fuller) ──
  if (hasBody && analysis?.hasPose) {
    const lift = cutHeadLift(b.head, analysis.head, recipe.lockBackground);
    for (let y = 0; y < h; y++) {
      const vOut = y / (h - 1);
      // everything below reads the picture where the lift takes this row from, so each zone stays on its part of her
      const up = lift ? lift(vOut) : 0;
      const v = vOut + up;
      for (let x = 0; x < w; x++) {
        const u = x / (w - 1);
        let du = 0;
        let dv = 0;

        // HEAD (- smaller, + bigger) — TRUE UNIFORM RIGID SCALE across face + forehead + crown + back of skull!
        // Uses the explicit (and user-editable!) Head box [boxLeft..boxRight, boxTop..chinY] + neck taper [chinY..neckEnd].
        if (b.head !== 0 && analysis.head) {
          const hd = analysis.head;
          const pivotX = hd.cx;
          const pivotY = hd.chinY;
          const leftEdge = hd.boxLeft;
          const rightEdge = hd.boxRight;
          const topEdge = hd.boxTop;
          const neckEnd = Math.max(pivotY + 0.02, hd.neckEnd);
          const boxW = Math.max(0.04, rightEdge - leftEdge);
          const boxH = Math.max(0.04, pivotY - topEdge);

          const vWeight = v <= pivotY ? 1.0 : smoothstep(neckEnd, pivotY - boxH * 0.05, v);
          const padX = Math.max(0.014, boxW * 0.14);
          const hWeight =
            u < leftEdge
              ? smoothstep(leftEdge - padX, leftEdge, u)
              : u > rightEdge
                ? smoothstep(rightEdge + padX, rightEdge, u)
                : 1.0;

          const padTop = Math.max(0.018, boxH * 0.18);
          const topWeight =
            topEdge <= 0.008
              ? 1.0
              : v < topEdge
                ? smoothstep(topEdge - padTop, topEdge, v)
                : 1.0;

          const wHead = vWeight * hWeight * topWeight;
          if (wHead > 0.001) {
            const s = headScale(b.head);
            const k = (1 / s - 1) * wHead;
            const yExtra = v > pivotY ? smoothstep(neckEnd, pivotY, v) : 1.0;
            du += (u - pivotX) * k;
            // BP6: a head the picture cuts gets its height from the lift
            if (!lift || v > pivotY) dv += (v - pivotY) * k * (v > pivotY ? 0.35 + 0.65 * yExtra : 1.0);
          }
        }

        // BREASTS (- smaller, + bigger) — dual-lobe radial sculpt; works on close-ups AND full body!
        if (b.breasts !== 0 && analysis.chest) {
          const ch = analysis.chest;
          const lobes = [
            { cx: ch.leftCx, cy: ch.cy },
            { cx: ch.rightCx, cy: ch.cy },
          ];
          const rX = ch.rx * 0.72;
          const rY = ch.ry * 0.92;
          const amp = -(b.breasts / 100) * 0.42;
          for (const lobe of lobes) {
            const dx = (u - lobe.cx) / rX;
            const dy = (v - lobe.cy) / rY;
            const f = falloff(dx * dx + dy * dy);
            if (f > 0) {
              du += (u - lobe.cx) * amp * f;
              // Slight lift/roundness on enlargement
              dv += (v - lobe.cy) * amp * f * 0.85;
            }
          }
        }

        // WAIST (- slimmer, + wider) — smooth horizontal pinch around waist
        if (b.waist !== 0 && analysis.waist) {
          const ws = analysis.waist;
          const dx = (u - ws.cx) / (ws.rx * 1.35);
          const dy = (v - ws.cy) / (ws.ry * 1.45);
          const f = falloff(dx * dx + dy * dy);
          if (f > 0) {
            // Backward: negative waist (slimmer) samples FURTHER from center (+k)
            const k = -(b.waist / 100) * 0.42 * f;
            du += (u - ws.cx) * k;
          }
        }

        // BUTT / HIPS (- smaller, + fuller) — pose-aware for 3/4 back views (test-2-cornfield.jpg!)
        if (b.buttHips !== 0 && analysis.hips) {
          const hp = analysis.hips;
          const dx = (u - hp.cx) / (hp.rx * 1.45);
          const dy = (v - hp.cy) / (hp.ry * 1.35);
          const f = falloff(dx * dx + dy * dy);
          if (f > 0) {
            // Directional bias on 3/4 back views: sculpt the protruding glute curve more strongly
            const sideSign = u >= hp.cx ? 1 : -1;
            const bias = 1 + hp.backBias * sideSign * 0.55;
            const k = -(b.buttHips / 100) * 0.4 * f * Math.max(0.45, bias);
            du += (u - hp.cx) * k;
            // Subtle lower-glute fullness when enlarging in back/3-4 view
            if (analysis.view === "back" || analysis.view === "side") {
              dv += (v - hp.cy) * k * 0.35;
            }
          }
        }

        // THIGHS (- slimmer, + fuller)
        if (b.thighs !== 0) {
          const kBase = -(b.thighs / 100) * 0.36;
          for (const th of [analysis.thighs.left, analysis.thighs.right]) {
            if (!th) continue;
            const dx = (u - th.cx) / (th.rx * 1.35);
            const dy = (v - th.cy) / (th.ry * 1.15);
            const f = falloff(dx * dx + dy * dy);
            if (f > 0) du += (u - th.cx) * kBase * f;
          }
        }

        // ARMS (- slimmer, + fuller) — perpendicular squeeze/expand along upper arm & elbow capsule
        if (b.arms !== 0) {
          const kBase = -(b.arms / 100) * 0.42;
          for (const arm of [analysis.arms.left, analysis.arms.right]) {
            if (!arm) continue;
            const ax = arm.x1 - arm.x0;
            const ay = arm.y1 - arm.y0;
            const len2 = ax * ax + ay * ay + 1e-6;
            const proj = Math.max(0, Math.min(1, ((u - arm.x0) * ax + (v - arm.y0) * ay) / len2));
            // Taper gently near shoulder (proj=0) and wrist (proj=1) so joints stay natural
            const endTaper = smoothstep(0, 0.18, proj) * smoothstep(1.0, 0.85, proj);
            const px = arm.x0 + ax * proj;
            const py = arm.y0 + ay * proj;
            const d = Math.hypot((u - px) * aspect, v - py);
            // a part-map arm (BP2, fit): r is her arm's half thickness → the whole arm moves evenly (0.9 at its edge, as
            // the wide pose capsule moved it) and nothing past 1.8 r (her chest, her waist) moves
            const reach = arm.fit ? 1 - smoothstep(arm.r * 0.8, arm.r * 1.8, d) : falloff((d / (arm.r * 1.65)) ** 2);
            const f = reach * (0.35 + 0.65 * endTaper);
            if (f > 0) {
              du += (u - px) * kBase * f;
              dv += (v - py) * kBase * f;
            }
          }
        }

        // SHOULDERS (- narrower, + broader) — pulls outer shoulder caps & deltoids smoothly inward/outward
        // while keeping the neck/centerline protected so the neck doesn't pinch!
        if (b.shoulders !== 0 && analysis.shoulders) {
          const sh = analysis.shoulders;
          const scx = (sh.leftX + sh.rightX) * 0.5;
          const halfW = Math.max(0.06, sh.width * 0.5);
          const dx = (u - scx) / (halfW * 2.15);
          const dy = (v - sh.y) / Math.max(0.07, halfW * aspect * 1.25);
          const f = falloff(dx * dx + dy * dy);
          if (f > 0) {
            const outerW = smoothstep(0.15, 0.72, Math.abs(u - scx) / halfW);
            du += (u - scx) * -(b.shoulders / 100) * 0.34 * f * (0.25 + 0.75 * outerW);
          }
        }

        // NECK (- shorter, + longer)
        if (b.neck !== 0 && analysis.neckBand) {
          const nk = analysis.neckBand;
          const ny = (nk.chinY + nk.shoulderY) * 0.5;
          const ry = Math.max(0.035, Math.abs(nk.shoulderY - nk.chinY) * 0.9);
          const dx = (u - nk.cx) / (nk.rx * 1.6);
          const dy = (v - ny) / (ry * 1.6);
          const f = falloff(dx * dx + dy * dy);
          if (f > 0) dv += (v - nk.shoulderY) * -(b.neck / 100) * 0.3 * f;
        }

        // LEGS (- shorter, + longer) — vertical stretch anchored cleanly at feet (foreground-only when Lock BG is ON!)
        if (b.legs !== 0 && analysis.legsBand) {
          const lg = analysis.legsBand;
          const band = Math.max(0.1, lg.footY - lg.hipY);
          if (v > lg.hipY - 0.05 && v < lg.footY + 0.03) {
            const t = Math.max(0, Math.min(1, (v - lg.hipY) / band));
            // Smooth arch that peaks mid-leg and hits 0 at feet so shoes stay planted
            const wLeg = Math.sin(t * Math.PI);
            // Positive legs = longer = pull upper legs/hips upward (sample lower v in output -> positive dv above? Wait:
            // to elongate legs visually, pixels inside the leg band sample closer to hip/foot midpoint -> compress source Y range)
            const stretch = (b.legs / 100) * 0.125;
            dv += (0.5 - t) * stretch * (0.35 + 0.65 * wLeg);
          }
        }

        const idx = (y * w + x) * 2;
        data[idx] = du;
        data[idx + 1] = dv + up;
      }
    }
  }

  // ── 2) Localized Mesh Cages (Grid Mode) ──
  if (recipe.cages.length > 0) {
    for (let y = 0; y < h; y++) {
      const v = y / (h - 1);
      for (let x = 0; x < w; x++) {
        const u = x / (w - 1);
        for (const cage of recipe.cages) {
          // Backward approximation: subtract forward cage offset (with 1 fixed-point refinement step)
          const [ox1, oy1] = evalCageOffset(cage, u, v);
          if (ox1 === 0 && oy1 === 0) continue;
          const [ox2, oy2] = evalCageOffset(cage, u - ox1, v - oy1);
          const idx = (y * w + x) * 2;
          data[idx] -= ox2;
          data[idx + 1] -= oy2;
        }
      }
    }
  }

  // ── 3) Free Pins (Rigid Moving Least Squares) ──
  if (recipe.pins.length > 0) {
    applyRigidMlsPins(data, w, h, recipe.pins, aspect);
  }

  // ── 4) Push / Bloat / Shrink / Restore Strokes ──
  if (recipe.strokes.length > 0) {
    applyPushStrokes(data, w, h, recipe.strokes, aspect);
  }

  // ── 5) Anti-fold guard ──
  relaxFoldovers(data, w, h, 6);

  return { w, h, data };
}
