// Uniformes (gpu/uniforms.ts) : fx neutre = identité, formules des curseurs, cellule du grain,
// indice d'image du grain, rayons de la peau, noyaux de flou et niveaux de pyramide.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { blurTaps, leakPhases, leakState, levelSize, packUniforms, pyramidLevel, skinSigmas, type UniformCtx } from "../gpu/uniforms";
import { m3Apply } from "../gpu/color-ref";
import { FX_CALIBRATION, type Affine2x3, type ClipFx } from "../types";
import { RETOUCH_PRESETS, applyCard } from "../schema/presets";

const ID: Affine2x3 = [1, 0, 0, 1, 0, 0];
const ctx = (o: Partial<UniformCtx> = {}): UniformCtx => ({ out: { w: 1080, h: 1920 }, frame: { w: 1080, h: 1920, toFrame: ID }, timelineTime: 0, ...o });

describe("packUniforms — neutral", () => {
  it("a neutral fx gives identity uniforms with every pass off", () => {
    for (const fx of [undefined, null, {}, { on: false, skin: { smooth: 80 }, grain: { amount: 50 } }, { grain: { size: 50 } }, { skin: { texture: 20 } }] as (ClipFx | null | undefined)[]) {
      const u = packUniforms(fx, ctx());
      assert.equal(u.active, false, JSON.stringify(fx));
      assert.equal(u.color.on, false);
      assert.equal(u.color.expMul, 1);
      assert.equal(u.color.wb, null);
      assert.equal(u.color.tone, null);
      assert.equal(u.color.ok.on, false);
      assert.equal(u.curves, null);
      assert.equal(u.lut, null);
      assert.equal(u.skin.composite, false);
      assert.equal(u.skin.finish, false);
      assert.equal(u.warp.denoise, 0);
      assert.equal(u.clarity.on, false);
      assert.equal(u.detail.sharpen, 0);
      assert.equal(u.fade, 0);
      for (const k of ["vignette", "bloom", "halation", "aberration", "leak", "grain"] as const) assert.equal(u[k].on, false, k);
      assert.equal(u.ditherSeed, 0, "static dither seed without grain");
    }
  });

  it("toFrame and the frame units", () => {
    const u = packUniforms({ film: { vignette: 30 } }, ctx({ out: { w: 540, h: 960 }, frame: { w: 1080, h: 1920, toFrame: [2, 0, 0, 2, 0, 0] } }));
    assert.deepEqual(Array.from(u.frame.toFrame), [2, 0, 0, 0, 2, 0, 0, 0, 1]);
    assert.equal(u.frame.uF, 1);
    assert.equal(u.frame.uOut, 0.5, "half-size processing: half an output px per 1080-frame px");
    assert.deepEqual(Array.from(u.frame.toFrameInvLin), [0.5, -0, -0, 0.5]);
  });
});

describe("packUniforms — slider formulas", () => {
  it("skin", () => {
    const u = packUniforms({ skin: { smooth: 50, conceal: 40, even: 30, texture: 70, glow: -20, brighten: 10, shine: 25, teeth: 30, eyes: 20, circles: 35 } }, ctx());
    assert.ok(Math.abs(u.skin.kMid - 0.9 * (1 - 0.5 ** 1.6)) < 1e-12);
    assert.ok(Math.abs(u.skin.kCon - 0.45 * 0.4) < 1e-12);
    assert.ok(Math.abs(u.skin.kEvY - 0.35 * 0.3) < 1e-12 && Math.abs(u.skin.kEvC - 0.8 * 0.3) < 1e-12);
    assert.equal(u.skin.keep, 0.7);
    assert.equal(u.skin.glow, -0.2);
    assert.equal(u.skin.circles, 0.35);
    assert.ok(u.skin.composite && u.skin.finish && u.warp.skinMask && u.active);
    assert.ok(packUniforms({ skin: { smooth: 100 } }, ctx()).skin.kMid <= 0.9 + 1e-12, "never more than 90 % removal");
    // texture par défaut = 60
    assert.equal(packUniforms({ skin: { smooth: 10 } }, ctx()).skin.keep, 0.6);
  });

  it("colour", () => {
    const u = packUniforms({ color: { exposure: 50, temperature: 40, contrast: -100, highlights: 30, saturation: -20, vibrance: 15, hsl: { red: { h: 100, s: -50, l: 20 } }, split: { shadowHue: 180, shadowSat: 50, balance: 40 } } }, ctx());
    assert.equal(u.color.expMul, 2);
    assert.ok(u.color.wb);
    const w = m3Apply(u.color.wb!, [0.5, 0.5, 0.5]);
    assert.ok(w[0] > w[2], "warmer");
    assert.equal(u.color.tone!.contrast, -0.5);
    assert.equal(u.color.tone!.highlights, 0.3);
    assert.equal(u.color.ok.saturation, -0.2);
    assert.equal(u.color.ok.vibrance, 0.15);
    assert.deepEqual(Array.from(u.color.ok.hsl!.slice(0, 4)).map((x) => +x.toFixed(6)), [30, -0.5, 0.2, 0]);
    assert.ok(Math.abs(u.color.ok.splitSh[0] + 0.03) < 1e-9 && Math.abs(u.color.ok.splitSh[1]) < 1e-9, "0.06·50/100 at 180°");
    assert.deepEqual(u.color.ok.splitHi, [0, 0], "no highlight amount, no tint");
    assert.equal(u.color.ok.balance, 0.4);
    assert.ok(packUniforms({ color: { curves: { master: [[0, 0.1], [1, 0.9]] } } }, ctx()).curves);
  });

  it("detail, film and LUT", () => {
    const u = packUniforms({ detail: { denoise: 40, sharpen: 50, clarity: -30, protectSkin: false }, film: { fade: 20, bloom: 50, bloomRadius: 100, bloomThreshold: 0, halation: 25, aberration: 50, vignette: -40, vignetteFeather: 100, vignetteRoundness: 50, leak: 40, leakHue: 30 }, lut: { id: "a".repeat(64), name: "x", size: 33, intensity: 60 } }, ctx());
    assert.equal(u.warp.denoise, 0.4);
    assert.ok(Math.abs(u.warp.sigmaY - (0.01 + 0.05 * 0.4)) < 1e-12);
    assert.equal(u.warp.sigmaC, 2 * u.warp.sigmaY);
    assert.equal(u.detail.sharpen, 0.5);
    assert.equal(u.detail.ps, 0);
    assert.equal(u.clarity.cl, -0.3);
    assert.equal(u.clarity.sigmaB, 0.02 * 1080);
    assert.equal(u.fade, 0.2);
    assert.equal(u.bloom.amount, 0.4);
    assert.equal(u.bloom.th, 0.5);
    assert.equal(u.bloom.knee, 0.25);
    assert.equal(u.bloom.levels, 6);
    assert.equal(u.halation.amount, 0.3);
    assert.equal(u.aberration.k, 0.003);
    assert.equal(u.vignette.amt, -0.4);
    assert.ok(Math.abs(u.vignette.lo - (1 - 0.9 - 0.05)) < 1e-12);
    assert.equal(u.vignette.round, 0.5);
    assert.deepEqual(u.lut, { id: "a".repeat(64), mix: 0.6 });
    assert.ok(u.leak.on && u.leak.amount > 0);
    assert.equal(packUniforms({ lut: { id: "a".repeat(64), name: "x", size: 33, intensity: 0 } }, ctx()).lut, null);
  });

  it("grain: σ from the calibration, cell from the size, chroma from colour", () => {
    const u = packUniforms({ grain: { amount: 50, size: 0, roughness: 70, color: 40, response: "shadows", cadence: 24 } }, ctx({ timelineTime: 1 }));
    assert.ok(Math.abs(u.grain.sigma - FX_CALIBRATION.grainGain * 0.5) < 1e-12);
    assert.ok(Math.abs(u.grain.chroma - FX_CALIBRATION.grainChroma * 0.4) < 1e-12);
    assert.equal(u.grain.rough, 0.7);
    assert.equal(u.grain.cell, 1.5);
    assert.deepEqual(Array.from(u.grain.response).map((x) => +x.toFixed(4)), [1, 1, 0.9, 0.7, 0.5, 0.35, 0.25, 0.15]);
    assert.equal(u.fi, 24);
    assert.equal(u.ditherSeed, 24, "dither seeded by fi when grain is on");
  });

  it("the grain cell is never below 1.5 px at 1080 for size 0..100", () => {
    for (let s = 0; s <= 100; s++) {
      const u = packUniforms({ grain: { amount: 10, size: s } }, ctx());
      assert.ok(u.grain.cell >= 1.5 - 1e-12, `size ${s}: ${u.grain.cell}`);
      const u4k = packUniforms({ grain: { amount: 10, size: s } }, ctx({ frame: { w: 2160, h: 3840, toFrame: ID } }));
      assert.ok(Math.abs(u4k.grain.cell - 2 * u.grain.cell) < 1e-12, "frame units");
    }
  });

  it("fi is stable for t = i/30 and i/60 and independent of the output fps", () => {
    for (let i = 0; i < 600; i++) {
      const a = packUniforms({ grain: { amount: 10 } }, ctx({ timelineTime: i / 30 })).fi;
      assert.equal(a, i);
      const b = packUniforms({ grain: { amount: 10 } }, ctx({ timelineTime: (2 * i) / 60 })).fi;
      assert.equal(b, a, "60 fps export at frame 2i = 30 fps frame i");
      const c = packUniforms({ grain: { amount: 10 } }, ctx({ timelineTime: (2 * i + 1) / 60 })).fi;
      assert.equal(c, a, "the in-between 60 fps frame repeats the grain");
    }
  });

  it("every card packs without NaN", () => {
    for (const card of RETOUCH_PRESETS) {
      const fx = applyCard(undefined, card);
      const u = packUniforms(fx, ctx({ timelineTime: 3.7, faceHOut: 600 }));
      const flat = JSON.stringify(u, (_k, v) => (v instanceof Float32Array ? Array.from(v) : v));
      assert.ok(!/NaN|null,"?Infinity/.test(flat.replace(/"wb":null|"tone":null|"hsl":null|"curves":null|"lut":null/g, "")), card.id);
    }
  });
});

describe("skin radii, blur taps and pyramid levels", () => {
  it("σ1..σ3 follow the face height, clamped in frame units", () => {
    assert.deepEqual(skinSigmas(null, 1), [1.2, 6, 24]);
    const [a, b, c] = skinSigmas(500, 1);
    assert.equal(a, 3);
    assert.equal(b, 14);
    assert.equal(c, 40);
    const s = skinSigmas(300, 1);
    assert.ok(Math.abs(s[0] - 1.8) < 1e-12 && Math.abs(s[1] - 10.5) < 1e-12 && Math.abs(s[2] - 30) < 1e-12);
    assert.deepEqual(skinSigmas(10, 0.5), [0.4, 1.5, 5]);
  });

  it("the 9-tap bilinear-pair kernel sums to 1 and has the Gaussian variance", () => {
    for (const s of [0.5, 1, 1.5, 2.2, 3]) {
      const { off, w } = blurTaps(s);
      let sum = w[0], v = 0;
      for (let i = 1; i < 5; i++) sum += 2 * w[i];
      assert.ok(Math.abs(sum - 1) < 1e-6, `σ=${s}`);
      // Variance discrète (paires ramenées à leur barycentre : la variance est un peu sous-estimée).
      for (let i = 1; i < 5; i++) v += 2 * w[i] * off[i] * off[i];
      assert.ok(v <= s * s + 1e-6 && v > 0.8 * s * s - 0.05, `σ=${s}: ${v}`);
    }
  });

  it("levels keep σ between 1.5 and 3 texels when they can, and subtract the reduction blur", () => {
    assert.deepEqual(pyramidLevel(1), { level: 0, sigma: 1 });
    const l = pyramidLevel(20);
    assert.equal(l.level, 3);
    assert.ok(l.sigma >= 1.5 && l.sigma <= 3, `${l.sigma}`);
    assert.ok(Math.abs(l.sigma - Math.sqrt(400 - 0.25 * (1 + 4 + 16)) / 8) < 1e-12);
    assert.equal(pyramidLevel(400, 5).level, 5);
    assert.deepEqual(levelSize(1081, 1919, 2), { w: 271, h: 480 });
  });

  it("light leaks are deterministic in time and seed", () => {
    assert.deepEqual(leakPhases(3), leakPhases(3));
    assert.notDeepEqual(leakPhases(3), leakPhases(4));
    assert.deepEqual(leakState(2.5, 30, 1), leakState(2.5, 30, 1));
    const a = leakState(0, 30, 0), b = leakState(10, 30, 0);
    assert.notDeepEqual(a.c1, b.c1, "it moves");
    assert.ok(a.pulse >= 0.2 && a.pulse <= 1);
  });
});
