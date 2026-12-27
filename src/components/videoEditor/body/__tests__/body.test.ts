// VB1 — the pure half of the Body sliders on video: the camera's motion, the steadied zones, the kept cut-outs, the
// backgrounds and the rules between them. npm run video-editor:test
import assert from "node:assert/strict";
import { test } from "node:test";
import { at, corners, follow, greyOf, IDENTITY, invert, motionOf, mul, pyramid, type Mat3 } from "../camera";
import { grow, pack, unpack } from "../matte";
import { closeSoftly, GRID, gridAt, keyOf, leftOver, paintInto, spread, steadyGrids, unseen, type Rgba } from "../plate";
import { smooth, steadyZones, withoutJumps, type Zones } from "../steady";
import { nextBox, outOfBox, sharesOf } from "../track";
import { amountsOf, fieldOf, hasBody, withoutBody } from "../amounts";

/** a smooth random picture that can be read anywhere */
const scene = (x: number, y: number) =>
  128 + 40 * Math.sin(x * 0.21 + Math.cos(y * 0.13) * 2) + 35 * Math.cos(y * 0.17 + x * 0.05) + 25 * Math.sin((x + y) * 0.33) * Math.cos(x * 0.09);
const picture = (w: number, h: number, m: Mat3 = IDENTITY): Rgba => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [u, v] = at(m, x, y);
      const g = scene(u, v);
      data.set([g, g * 0.9, g * 0.8, 255], (y * w + x) * 4);
    }
  return { w, h, data };
};

test("the camera's motion comes back from two pictures, with her left out", () => {
  const w = 200;
  const h = 320;
  // the point (x, y) of `b` shows what `a` shows at m(x, y)
  const m: Mat3 = [1.01, 0.008, 3.2, -0.008, 1.01, -2.1, 0, 0, 1];
  const a = picture(w, h);
  const b = picture(w, h, m);
  const her = new Uint8Array(w * h);
  for (let y = 100; y < 300; y++) for (let x = 70; x < 130; x++) her[y * w + x] = 1;
  const ga = greyOf(a.data, w, h);
  const gb = greyOf(b.data, w, h);
  const p = corners(gb, her);
  for (let i = 0; i < p.length; i += 2) assert.equal(her[p[i + 1] * w + p[i]], 0);
  const got = motionOf(p, follow(pyramid(gb), pyramid(ga), p));
  assert.ok(got && got.agree > 0.9, `agree ${got?.agree}`);
  for (const [x, y] of [[10, 10], [190, 10], [100, 160], [10, 310], [190, 310]] as const) {
    const [u, v] = at(got.m, x, y);
    const [U, V] = at(m, x, y);
    assert.ok(Math.hypot(u - U, v - V) < 0.35, `${x},${y}: ${u - U}, ${v - V}`);
  }
  const back = mul(got.m, invert(got.m)!);
  back.forEach((v, i) => assert.ok(Math.abs(v / back[8] - IDENTITY[i]) < 1e-6));
});

test("a cut-out comes back as it was, much smaller", () => {
  const w = 288;
  const h = 512;
  const a = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const d = 80 + 20 * Math.sin(y * 0.05) - Math.abs(x - 144);
      a[y * w + x] = Math.max(0, Math.min(255, Math.round(d * 60 + 128)));
    }
  const p = pack(a);
  assert.ok(p.length < a.length / 12, `${p.length}`);
  const b = unpack(p, a.length);
  let worst = 0;
  for (let i = 0; i < a.length; i++) worst = Math.max(worst, Math.abs(a[i] - b[i]));
  assert.ok(worst <= 2, `${worst}`);
  const noise = Uint8Array.from({ length: 5000 }, (_, i) => (i * 7919) % 256);
  const c = unpack(pack(noise), noise.length);
  for (let i = 0; i < c.length; i++) assert.ok(Math.abs(c[i] - noise[i]) <= 2);
  const dot = new Uint8Array(21 * 21);
  dot[10 * 21 + 10] = 1;
  const g = grow(dot, 21, 21, 3);
  assert.equal(g.reduce((s, v) => s + v, 0), 49);
});

test("the real background of another frame closes the hole, her own pixels never do", () => {
  const w = 160;
  const h = 240;
  const gw = w / 2;
  const gh = h / 2;
  const half = (r: Rgba) => {
    const d = new Uint8ClampedArray(gw * gh * 4);
    for (let y = 0; y < gh; y++)
      for (let x = 0; x < gw; x++)
        for (let c = 0; c < 4; c++) {
          const s = (y * 2 * w + x * 2) * 4 + c;
          d[(y * gw + x) * 4 + c] = (r.data[s] + r.data[s + 4] + r.data[s + w * 4] + r.data[s + w * 4 + 4]) / 4;
        }
    return greyOf(d, gw, gh);
  };
  const stand = (r: Rgba, x0: number, x1: number) => {
    const mask = new Uint8Array(gw * gh);
    for (let y = 40; y < 220; y++) for (let x = x0; x < x1; x++) r.data.set([255, 0, 0, 255], (y * w + x) * 4);
    for (let y = 18; y < 112; y++) for (let x = (x0 >> 1) - 2; x < (x1 >> 1) + 2; x++) mask[y * gw + x] = 1;
    return mask;
  };
  const clean = picture(w, h);
  // the same place, seen 4 px further right, and she has walked on by 26 px
  const other = picture(w, h, [1, 0, 4, 0, 1, 0, 0, 0, 1]);
  const mine = picture(w, h);
  const holeA = stand(mine, 60, 100);
  const herB = stand(other, 90, 130);
  const key = keyOf(0, mine, half(mine), holeA);
  const none = new Float32Array(GRID.w * GRID.h * GRID.n);
  assert.ok(paintInto(key, other, half(other), herB, [1, 0, -2, 0, 1, 0, 0, 0, 1], none, 1));
  const rest = unseen(key);
  const W = key.x1 - key.x0;
  let seen = 0;
  for (let y = 50; y < 210; y++)
    for (let x = 60; x < 100; x++) {
      const o = (y * w + x) * 4;
      if (rest[(y - key.y0) * W + x - key.x0]) continue;
      seen++;
      for (let c = 0; c < 3; c++) assert.ok(Math.abs(mine.data[o + c] - clean.data[o + c]) < 12, `${x},${y}`);
    }
  assert.ok(seen > 160 * 20, `${seen}`);
  closeSoftly(mine, rest, key);
  for (let y = 40; y < 220; y++)
    for (let x = 60; x < 100; x++) {
      const o = (y * w + x) * 4;
      assert.ok(mine.data[o] < 250 && mine.data[o + 1] > 20, "no red left");
    }
});

test("readings spread over the grid, a wrong one is left out", () => {
  const g = new Float32Array(GRID.w * GRID.h * GRID.n);
  const pts: number[] = [];
  const vals: number[] = [];
  for (let y = 10; y < 640; y += 30)
    for (let x = 10; x < 360; x += 30) {
      pts.push(x, y);
      vals.push(x === 130 && y === 310 ? 15 : x / 100, 1);
    }
  spread(g, 0, pts, vals, 2, 360, 640, 1.5);
  assert.ok(Math.abs(gridAt(g, 180 / 359, 0.5, 0) - 1.8) < 0.15);
  assert.ok(Math.abs(gridAt(g, 130 / 359, 310 / 639, 0) - 1.3) < 0.2);
  assert.ok(Math.abs(gridAt(g, 0.3, 0.3, 1) - 1) < 1e-3);
  const [a, , c] = steadyGrids([Float32Array.of(0), Float32Array.of(3), Float32Array.of(0)]);
  assert.ok(a[0] > 0 && a[0] < 1.5 && Math.abs(a[0] - c[0]) < 1e-6);
  const l = leftOver(Float32Array.of(10, 10, 20, 20, 30, 30), Float32Array.of(12, 10, NaN, NaN, 90, 30), IDENTITY, null, 100, 100);
  assert.deepEqual(l, { pts: [10, 10], off: [2, 0] });
});

const zonesAt = (cx: number, jump = 0): Zones => {
  const e = { cx: cx + jump, cy: 0.5, rx: 0.1 + jump, ry: 0.05 };
  return {
    width: 720, height: 1280, maskW: 288, maskH: 512, view: jump ? "front" : "side", hasPose: true,
    head: { ...e, chinY: 0.3, boxLeft: 0.4, boxRight: 0.6, boxTop: 0.1, neckEnd: 0.35, hairMinX: 0.4, hairMaxX: 0.6, hairMinY: 0.1, hairMaxY: 0.3 },
    chest: { ...e, leftCx: cx - 0.05, rightCx: cx + 0.05, facingSide: 1 }, waist: e, hips: { ...e, cy: 0.6, backBias: 0 },
    thighs: { left: e, right: null }, arms: { left: { x0: cx, y0: 0.3, x1: cx, y1: 0.5, r: 0.03 }, right: null },
    shoulders: { y: 0.35, leftX: 0.6, rightX: 0.4, width: 0.2 }, legsBand: { hipY: 0.6, footY: 0.95 }, neckBand: { chinY: 0.3, shoulderY: 0.35, cx, rx: 0.05 },
  };
};

test("her zones follow her without trembling; one wrong frame changes nothing", () => {
  const n = 48;
  const path = (i: number) => 0.4 + 0.004 * i;
  const raw = Array.from({ length: n }, (_, i) => (i === 7 ? null : zonesAt(path(i) + 0.004 * (i % 2 ? 1 : -1), i === 20 ? 0.12 : 0)));
  const s = steadyZones(raw, 24);
  s.forEach((z, i) => {
    assert.ok(z?.waist && Math.abs(z.waist.cx - path(i)) < 0.0035, `${i}: ${z?.waist?.cx} ${path(i)}`);
    assert.ok(Math.abs(z.waist.rx - 0.1) < 0.004);
    assert.equal(z.view, "side");
    assert.equal(z.thighs.right, null);
  });
  // a part map on two frames: its waist is 0.02 to the right and 20 % wider, on every frame between
  const w = { cx: path(10) + 0.02, cy: 0.5, rx: 0.12, ry: 0.05 };
  const fit = (f: number) => ({ head: null, arms: { left: null, right: null }, thighs: { left: null, right: null }, hips: null, chest: null, waist: { ...w, cx: path(f) + 0.02 } });
  const t = steadyZones(raw, 24, new Map([[10, fit(10)], [30, fit(30)]]));
  assert.ok(Math.abs(t[20]!.waist!.cx - path(20) - 0.02) < 0.005);
  assert.ok(Math.abs(t[40]!.waist!.rx - 0.12) < 0.005);
  assert.deepEqual(steadyZones([null, null], 24), [null, null]);
  assert.ok(withoutJumps(Float64Array.of(1, 1, 9, 1, 1), 2)[2] === 1);
  const line = Float64Array.from({ length: 20 }, (_, i) => i);
  smooth(line, 2).forEach((v, i) => assert.ok(Math.abs(v - i) < 1e-9));
});

test("crops, shares of the backgrounds and the sliders' amounts", () => {
  const z = outOfBox(zonesAt(0.5), { x: 0.2, y: 0.4, w: 0.5, h: 0.5 });
  assert.ok(Math.abs(z.waist!.cx - 0.45) < 1e-9 && Math.abs(z.waist!.cy - 0.65) < 1e-9 && Math.abs(z.waist!.rx - 0.05) < 1e-9);
  assert.equal(z.width, 720);
  const b = nextBox({ x: 0.3, y: 0.3, w: 0.2, h: 0.4 }, { x: 0.2, y: 0.3, w: 0.3, h: 0.5 });
  assert.ok(b.x < 0.2 && b.x + b.w > 0.5 && b.y + b.h > 0.8);
  assert.deepEqual(sharesOf(3, [0, 24, 48], [0, 59]), [{ key: 0, share: 1 }]);
  const mid = sharesOf(12, [0, 24, 48], [0, 59]);
  assert.equal(mid.length, 2);
  assert.ok(Math.abs(mid[0].share + mid[1].share - 1) < 1e-9 && mid[0].share === 0.5);
  assert.deepEqual(sharesOf(26, [0, 24], [25, 59]), []);
  // the clip's own signs: + = smaller head, slimmer waist
  assert.equal(amountsOf({ head: 18, waist: 35, hips: 45 }).body.head, -18);
  assert.equal(amountsOf({ waist: 35 }).body.waist, -35);
  assert.equal(hasBody({ body: { protect: 40 } }), false);
  assert.equal(hasBody({ body: { belly: 10 } }), true);
  assert.equal(hasBody({ on: false, body: { belly: 10 } }), false);
  assert.deepEqual(withoutBody({ body: { waist: 3 }, skin: { tone: 5 } }), { skin: { tone: 5 } });
  const f = fieldOf({ belly: 50 }, zonesAt(0.5) as Zones, 720, 1280);
  assert.ok(f.data.some((v) => Math.abs(v) > 0.002));
});
