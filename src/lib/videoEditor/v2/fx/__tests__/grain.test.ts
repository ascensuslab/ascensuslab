// Grain (gpu/grain-tile.ts) : tuile déterministe (empreinte figée), statistiques, raccord
// sans couture, correction de variance (σ constant quelle que soit la phase), décorrélation
// d'une image de grain à la suivante, pcg2d figé, maths déterministes exactes.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";
import {
  GRAIN_TILE_SIZE, bilinearVariance, detCosSin2Pi, detExp, detLog, grainBlockOffset, grainCellPx, grainFrameIndex,
  grainLuma, grainResponseAt, grainSampleRef, grainTile, pcg2d, GRAIN_RESPONSE_CURVES,
} from "../gpu/grain-tile";
import { fromHalf } from "../gpu/half";

const TILE_SHA256 = "a1c2a8f3773c5b5398f92e84f4d5bce2b8b4979804fcc747822db6a4f733ced9";

function stats(xs: ArrayLike<number>): { mean: number; sd: number } {
  let m = 0;
  for (let i = 0; i < xs.length; i++) m += xs[i];
  m /= xs.length;
  let v = 0;
  for (let i = 0; i < xs.length; i++) v += (xs[i] - m) ** 2;
  return { mean: m, sd: Math.sqrt(v / xs.length) };
}
function corr(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const A = stats(a), B = stats(b);
  let s = 0;
  for (let i = 0; i < a.length; i++) s += (a[i] - A.mean) * (b[i] - B.mean);
  return s / a.length / (A.sd * B.sd);
}

describe("grain tile", () => {
  const tile = grainTile();
  const N = GRAIN_TILE_SIZE;
  const chan = (c: number): Float64Array => {
    const o = new Float64Array(N * N);
    for (let i = 0; i < N * N; i++) o[i] = fromHalf(tile.half[i * 4 + c]);
    return o;
  };

  it("is deterministic: golden sha256 of the RGBA16F bytes", () => {
    assert.equal(tile.half.length, N * N * 4);
    assert.equal(createHash("sha256").update(new Uint8Array(tile.half.buffer, tile.half.byteOffset, tile.half.byteLength)).digest("hex"), TILE_SHA256);
    assert.equal(grainTile(), tile, "memoised");
  });

  it("each channel has mean 0 (±0.02) and standard deviation 1 (±2%) as uploaded", () => {
    for (let c = 0; c < 4; c++) {
      const s = stats(chan(c));
      assert.ok(Math.abs(s.mean) < 0.02, `channel ${c} mean ${s.mean}`);
      assert.ok(Math.abs(s.sd - 1) < 0.02, `channel ${c} sd ${s.sd}`);
    }
  });

  it("measures the neighbour correlation of each channel (fine < Cb/Cr < coarse)", () => {
    const [f, g, b, a] = tile.rho1;
    assert.ok(f > 0.2 && f < 0.5, `fine ${f}`);
    assert.ok(g > 0.8 && g < 0.9, `coarse ${g}`);
    assert.ok(b > 0.7 && b < 0.85 && a > 0.7 && a < 0.85, `chroma ${b} ${a}`);
  });

  it("wraps seamlessly (the correlation across the edge equals the inner one)", () => {
    for (let c = 0; c < 4; c++) {
      const x = chan(c);
      const inner: number[] = [], innerB: number[] = [], edgeA: number[] = [], edgeB: number[] = [];
      const vInA: number[] = [], vInB: number[] = [], vEdA: number[] = [], vEdB: number[] = [];
      for (let y = 0; y < N; y++) {
        inner.push(x[y * N + 200]); innerB.push(x[y * N + 201]);
        edgeA.push(x[y * N + N - 1]); edgeB.push(x[y * N]);
        vInA.push(x[200 * N + y]); vInB.push(x[201 * N + y]);
        vEdA.push(x[(N - 1) * N + y]); vEdB.push(x[y]);
      }
      const rho = tile.rho1[c];
      for (const r of [corr(edgeA, edgeB), corr(vEdA, vEdB)]) assert.ok(Math.abs(r - rho) < 0.12, `channel ${c}: edge ${r} vs ρ1 ${rho}`);
      assert.ok(Math.abs(corr(inner, innerB) - rho) < 0.12);
      assert.ok(Math.abs(corr(vInA, vInB) - rho) < 0.12);
    }
  });
});

describe("grain sampling (CPU mirror of the final shader)", () => {
  const tile = grainTile();
  const phases = [0, 0.25, 0.5, 0.75];
  const sdAt = (px: number, py: number, ch: number, correct: boolean, fi = 7): number => {
    const xs: number[] = [];
    for (let j = 0; j < 160; j++) for (let i = 0; i < 160; i++) xs.push(grainSampleRef(3 * i + px + 0.0, 3 * j + py, fi, correct, tile)[ch]);
    return stats(xs).sd;
  };

  it("the variance correction keeps σ flat across cell phases within 3% (no lattice)", () => {
    for (const ch of [0, 1, 2]) {
      const sds = phases.flatMap((px) => phases.map((py) => sdAt(px, py, ch, true)));
      const lo = Math.min(...sds), hi = Math.max(...sds);
      assert.ok(hi / lo < 1.03, `channel ${ch}: ${lo.toFixed(4)}..${hi.toFixed(4)}`);
      assert.ok(Math.abs((lo + hi) / 2 - 1) < 0.06, `unit σ on average (${((lo + hi) / 2).toFixed(4)})`);
    }
  });

  it("without the correction the lattice would show (the test is meaningful)", () => {
    const a = sdAt(0, 0, 0, false), b = sdAt(0.5, 0.5, 0, false);
    assert.ok(a / b > 1.15, `${a} vs ${b}`);
    assert.ok(Math.abs(bilinearVariance(0, 0.4) - 1) < 1e-12 && Math.abs(bilinearVariance(1, 0.4) - 1) < 1e-12);
  });

  it("consecutive grain frames are decorrelated (< 0.05) and the same frame is identical", () => {
    const at = (fi: number) => {
      const xs: number[] = [];
      for (let j = 0; j < 120; j++) for (let i = 0; i < 120; i++) xs.push(grainLuma(...(grainSampleRef(2.3 * i + 0.17, 2.3 * j + 0.41, fi, true, tile).slice(0, 2) as [number, number]), 0.4));
      return xs;
    };
    const f10 = at(10), f11 = at(11), f12 = at(12);
    assert.ok(Math.abs(corr(f10, f11)) < 0.05, `${corr(f10, f11)}`);
    assert.ok(Math.abs(corr(f11, f12)) < 0.05);
    assert.deepEqual(at(10), f10);
  });

  it("roughness mixes fine and coarse at unit variance", () => {
    const xs: number[] = [];
    for (let j = 0; j < 150; j++) for (let i = 0; i < 150; i++) {
      const g = grainSampleRef(3 * i + 0.3, 3 * j + 0.6, 3, true, tile);
      xs.push(grainLuma(g[0], g[1], 0.5));
    }
    assert.ok(Math.abs(stats(xs).sd - 1) < 0.08, `${stats(xs).sd}`);
  });

  it("pcg2d and block offsets are pinned (golden values, same as the GLSL)", () => {
    assert.deepEqual(pcg2d(0, 0), [417608103, 90043601]);
    assert.deepEqual(pcg2d(1, 2), [45825804, 214070181]);
    assert.deepEqual(pcg2d(4096, 4096 ^ 0x9e37), [2043756770, 3265047947]);
    assert.deepEqual(pcg2d(0xffffffff, 123456789), [643044843, 4126885475]);
    const o = grainBlockOffset(0, 0, 0);
    assert.ok(Number.isInteger(o[0]) && o[0] >= 0 && o[0] < 512 && Number.isInteger(o[1]) && o[1] >= 0 && o[1] < 512);
    assert.notDeepEqual(grainBlockOffset(0, 0, 1), o, "the offset changes with the grain frame");
  });
});

describe("grain timing and size", () => {
  it("frame index: stable at i/30 and i/60, independent of the output fps", () => {
    for (let i = 0; i < 2000; i++) {
      assert.equal(grainFrameIndex(i / 30, 30), i);
      assert.equal(grainFrameIndex(i / 60, 30), Math.floor(i / 2), "60 fps export at cadence 30 repeats each grain frame twice");
      assert.equal(grainFrameIndex(i / 24, 24), i);
      assert.equal(grainFrameIndex((2 * i) / 60, 30), grainFrameIndex(i / 30, 30));
    }
    assert.equal(grainFrameIndex(1.0, 12), 12);
    assert.equal(grainFrameIndex(-1, 30), 0);
  });

  it("the cell is never below 1.5 px at 1080 for size 0..100", () => {
    for (let s = 0; s <= 100; s++) assert.ok(grainCellPx(s, 1080) >= 1.5 - 1e-12);
    assert.equal(grainCellPx(0, 1080), 1.5);
    assert.equal(grainCellPx(100, 1080), 4);
    assert.equal(grainCellPx(35, 2160), 2 * grainCellPx(35, 1080), "frame units");
  });

  it("response curves are piecewise linear on 8 knots", () => {
    assert.equal(grainResponseAt(GRAIN_RESPONSE_CURVES.film, 0), 0.35);
    assert.equal(grainResponseAt(GRAIN_RESPONSE_CURVES.film, 1), 0.25);
    assert.ok(Math.abs(grainResponseAt(GRAIN_RESPONSE_CURVES.film, 0.5 / 7) - 0.55) < 1e-12);
    assert.equal(grainResponseAt(GRAIN_RESPONSE_CURVES.flat, 0.37), 1);
  });
});

describe("deterministic maths (bit-identical across JS engines)", () => {
  it("log, exp and cos/sin agree with the platform within 1e-14", () => {
    for (let i = 1; i < 5000; i++) {
      const x = i / 313;
      assert.ok(Math.abs(detLog(x) - Math.log(x)) < 1e-14);
      assert.ok(Math.abs(detExp(-x) / Math.exp(-x) - 1) < 1e-14);
    }
    assert.ok(Math.abs(detLog(2 ** -32) - Math.log(2 ** -32)) < 1e-13);
    for (let i = 0; i < 4096; i++) {
      const u = i / 4096, [c, s] = detCosSin2Pi(u);
      assert.ok(Math.abs(c - Math.cos(2 * Math.PI * u)) < 1e-14 && Math.abs(s - Math.sin(2 * Math.PI * u)) < 1e-14, `${u}`);
    }
  });
});
