// Mathématiques de la couleur (gpu/color-ref.ts, miroir CPU des shaders) : neutre = identité,
// Bradford, courbe de contraste, combinaisons de tonalité monotones, OKLab, bandes de teinte.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  bradfordWB, buildCurveLut, contrastCurve, contrastK, curveEval, gamutFit, gradeRef, hueBandWeights, linearToOklab, linearToSrgb,
  luma, m3Apply, okGrade, oklabToLinear, srgbToLinear, toneApply, toneCurve, vignetteWeight, type Vec3,
} from "../gpu/color-ref";
import { packUniforms } from "../gpu/uniforms";
import { HUE_BAND_CENTERS, mulberry32 } from "../types";

const rnd = mulberry32(2026);
const randRgb = (): Vec3 => [rnd(), rnd(), rnd()];
const IDENT: Affine = [1, 0, 0, 1, 0, 0];
type Affine = [number, number, number, number, number, number];
const ctx = { out: { w: 1080, h: 1920 }, frame: { w: 1080, h: 1920, toFrame: IDENT }, timelineTime: 0 };

describe("neutral grade", () => {
  it("is the identity within 1e-6 (and packs as identity)", () => {
    const u = packUniforms({}, ctx);
    assert.equal(u.active, false);
    for (let i = 0; i < 5000; i++) {
      const c = randRgb();
      const o = gradeRef(c, { expMul: u.color.expMul, wb: u.color.wb, tone: u.color.tone, ok: null, curves: u.curves, lut: null, fade: u.fade });
      for (let k = 0; k < 3; k++) assert.ok(Math.abs(o[k] - c[k]) < 1e-6);
    }
  });

  it("the sRGB transfer round-trips", () => {
    for (let i = 0; i <= 1000; i++) {
      const x = i / 1000;
      assert.ok(Math.abs(linearToSrgb(srgbToLinear(x)) - x) < 1e-12);
    }
  });

  it("a linear stage with neutral values (exposure 0 only) returns the same colour within 1e-6", () => {
    for (let i = 0; i < 2000; i++) {
      const c = randRgb();
      const o = gradeRef(c, { expMul: 1, wb: bradfordWB(0, 0), tone: { contrast: 0, highlights: 0, shadows: 0, whites: 0, blacks: 0 }, ok: null, curves: null, lut: null, fade: 0 });
      for (let k = 0; k < 3; k++) assert.ok(Math.abs(o[k] - c[k]) < 1e-6, `${c} → ${o}`);
    }
  });
});

describe("white balance (Bradford)", () => {
  it("(0, 0) is exactly I", () => {
    assert.deepEqual(Array.from(bradfordWB(0, 0)), [1, 0, 0, 0, 1, 0, 0, 0, 1]);
  });

  it("white keeps its luminance; + temperature is warmer, + tint is more magenta", () => {
    for (const [t, ti] of [[100, 0], [-100, 0], [0, 100], [0, -100], [60, -40], [-30, 70]]) {
      const w = m3Apply(bradfordWB(t, ti), [1, 1, 1]);
      assert.ok(Math.abs(luma(w) - 1) < 1e-9, `(${t}, ${ti}) white luminance ${luma(w)}`);
    }
    const warm = m3Apply(bradfordWB(50, 0), [0.5, 0.5, 0.5]);
    assert.ok(warm[0] > warm[2] + 0.02, `warmer: ${warm}`);
    const cool = m3Apply(bradfordWB(-50, 0), [0.5, 0.5, 0.5]);
    assert.ok(cool[2] > cool[0] + 0.02, `cooler: ${cool}`);
    const mag = m3Apply(bradfordWB(0, 50), [0.5, 0.5, 0.5]);
    assert.ok(mag[1] < mag[0] && mag[1] < mag[2], `magenta: ${mag}`);
  });

  it("is continuous in its parameters", () => {
    const a = bradfordWB(0.5, 0), b = bradfordWB(0, 0);
    for (let i = 0; i < 9; i++) assert.ok(Math.abs(a[i] - b[i]) < 2e-3);
  });
});

describe("tone", () => {
  it("the contrast curve is monotone with fixed endpoints for every value", () => {
    for (let v = -100; v <= 100; v += 5) {
      const k = contrastK(v);
      assert.ok(Math.abs(contrastCurve(0, k)) < 1e-12 && Math.abs(contrastCurve(1, k) - 1) < 1e-12, `endpoints at ${v}`);
      let prev = -1;
      for (let i = 0; i <= 2000; i++) {
        const y = contrastCurve(i / 2000, k);
        assert.ok(y >= prev - 1e-12, `monotone at ${v}`);
        prev = y;
      }
    }
    assert.equal(contrastK(100), 0.6);
    assert.equal(contrastK(-100), -0.5);
  });

  it("stays monotone for every tone combination at ±100", () => {
    for (const c of [-100, 0, 100]) for (const h of [-1, 0, 1]) for (const s of [-1, 0, 1]) for (const w of [-1, 0, 1]) for (const b of [-1, 0, 1]) {
      const t = { contrast: contrastK(c), highlights: h, shadows: s, whites: w, blacks: b };
      let prev = -1;
      for (let i = 0; i <= 1000; i++) {
        const y = toneCurve(i / 1000, t);
        assert.ok(y >= prev - 1e-12, `${JSON.stringify(t)} at ${i / 1000}`);
        prev = y;
      }
    }
  });

  it("the luminance rescale keeps colours in gamut and lifts blacks neutrally", () => {
    const t = { contrast: 0.6, highlights: 0.5, shadows: 1, whites: 1, blacks: 1 };
    for (let i = 0; i < 3000; i++) {
      const o = toneApply([srgbToLinear(rnd()), srgbToLinear(rnd()), srgbToLinear(rnd())], t);
      for (const v of o) assert.ok(v >= -1e-9 && v <= 1 + 1e-9);
    }
    const blk = toneApply([0, 0, 0], { contrast: 0, highlights: 0, shadows: 0, whites: 0, blacks: 1 });
    assert.ok(blk[0] > 0.01 && Math.abs(blk[0] - blk[1]) < 1e-9 && Math.abs(blk[1] - blk[2]) < 1e-9, `neutral lift ${blk}`);
    const g = gamutFit([1.4, 0.5, 0.2]);
    assert.ok(Math.max(...g) <= 1 + 1e-9 && Math.abs(luma(g) - Math.min(1, luma([1.4, 0.5, 0.2]))) < 1e-9);
  });
});

describe("OKLab / OKLCh", () => {
  it("round-trips within 1e-5", () => {
    for (let i = 0; i < 5000; i++) {
      const c = randRgb();
      const back = oklabToLinear(linearToOklab(c));
      for (let k = 0; k < 3; k++) assert.ok(Math.abs(back[k] - c[k]) < 1e-5, `${c} → ${back}`);
    }
  });

  it("an HSL band changes only its own hues", () => {
    for (let band = 0; band < 8; band++) {
      const hsl = new Float32Array(32);
      hsl[band * 4] = 30; hsl[band * 4 + 1] = 0.6; hsl[band * 4 + 2] = 0.5;
      const p = { hsl, saturation: 0, vibrance: 0, splitSh: [0, 0] as [number, number], splitHi: [0, 0] as [number, number], balance: 0 };
      let moved = 0;
      for (let i = 0; i < 4000; i++) {
        const c = randRgb();
        const lab = linearToOklab(c);
        const h = ((Math.atan2(lab[2], lab[1]) * 180) / Math.PI + 360) % 360;
        const d = Math.abs(((h - HUE_BAND_CENTERS[band] + 540) % 360) - 180);
        const o = okGrade(c, p);
        const diff = Math.max(...o.map((v, k) => Math.abs(v - c[k])));
        if (d >= 45) assert.ok(diff < 1e-6, `band ${band}: hue ${h.toFixed(1)} (${d.toFixed(1)}° away) moved by ${diff}`);
        else if (diff > 1e-3) moved++;
      }
      assert.ok(moved > 20, `band ${band} does something (${moved})`);
    }
  });

  it("band weights are normalised (Σ ≤ 1) and gated on chroma", () => {
    for (let h = 0; h < 360; h += 0.5) {
      const w = hueBandWeights(h, 0.2);
      const s = w.reduce((a, b) => a + b, 0);
      assert.ok(s <= 1 + 1e-12 && s > 0.3, `h=${h} Σ=${s}`);
    }
    assert.equal(hueBandWeights(25, 0.01).reduce((a, b) => a + b, 0), 0, "greys are untouched");
  });

  it("saturation −100 gives greys; vibrance protects skin through S", () => {
    const grey = okGrade([0.6, 0.2, 0.1], { hsl: null, saturation: -1, vibrance: 0, splitSh: [0, 0], splitHi: [0, 0], balance: 0 });
    const lab = linearToOklab(grey);
    assert.ok(Math.hypot(lab[1], lab[2]) < 1e-6);
    const p = { hsl: null, saturation: 0, vibrance: 1, splitSh: [0, 0] as [number, number], splitHi: [0, 0] as [number, number], balance: 0 };
    const c: Vec3 = [0.3, 0.25, 0.22];
    const plain = linearToOklab(okGrade(c, p, 0)), skin = linearToOklab(okGrade(c, p, 1)), base = linearToOklab(c);
    const C = (l: Vec3) => Math.hypot(l[1], l[2]);
    assert.ok(C(plain) > C(skin) && C(skin) > C(base));
  });
});

describe("curves and vignette", () => {
  it("presets go through their points, are monotone and stay in [0, 1]", () => {
    const pts: [number, number][] = [[0, 0.08], [0.25, 0.26], [0.75, 0.76], [1, 0.95]];
    for (const [x, y] of pts) assert.ok(Math.abs(curveEval(pts, x) - y) < 1e-12);
    const lut = buildCurveLut({ master: pts })!;
    let prev = -1;
    for (let i = 0; i < 256; i++) { const v = lut[i * 4 + 3]; assert.ok(v >= prev && v >= 0 && v <= 1); prev = v; assert.equal(lut[i * 4], Math.fround(i / 255)); }
    assert.equal(buildCurveLut({}), null);
    assert.equal(buildCurveLut(undefined), null);
  });

  it("vignette weight is 0 at the centre and 1 in the corners", () => {
    assert.equal(vignetteWeight(540, 960, 1080, 1920, 0.5, 0), 0);
    assert.ok(Math.abs(vignetteWeight(0, 0, 1080, 1920, 0.5, 0) - 1) < 1e-12);
    assert.ok(Math.abs(vignetteWeight(1080, 1920, 1080, 1920, 0.5, 1) - 1) < 1e-12);
  });
});
