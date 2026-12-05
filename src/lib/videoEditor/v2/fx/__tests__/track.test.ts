// Retouch (fx) — analyse chargée (sidecar/track.ts) : règle de snapFrame, sampleAt (coupes,
// VFR), instantanés, faceAt qui passe par les échantillons.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ANALYSIS_VERSION, FACE_N, FX_ENGINE_ID, LIMB_SAMPLES, POSE_N, TOR_N, fxaChannels,
  type FxAnalysisData, type FxAnalysisLevel, type FxaChannelId, type FxaHeader,
} from "../types";
import { createAnalysis, loadAnalysis } from "../sidecar/track";
import { encodeSidecar } from "../sidecar/format";

/** Analyse aux horodatages `ts` (VFR possible), plans débutant en `cuts`. */
function data(ts: number[], level: FxAnalysisLevel, cuts: number[] = [], frameTs = ts): FxAnalysisData {
  const n = ts.length;
  const channels: Partial<Record<FxaChannelId, Float32Array>> = {};
  for (const c of fxaChannels(level)) {
    const arr = new Float32Array(c.dims * n);
    for (let d = 0; d < c.dims; d++) for (let k = 0; k < n; k++) {
      // Valeur = fonction connue de (canal, dimension, k) pour vérifier la reconstruction.
      arr[d * n + k] = c.id === "ts" ? ts[k] : c.type === "u8" ? ((d + k) % 10) / 10 : c.offset ? 600 + d + 3 * k : 10 + d * 0.5 + k;
    }
    channels[c.id] = arr;
  }
  const starts = [0, ...cuts];
  const header: FxaHeader = {
    v: ANALYSIS_VERSION, engine: FX_ENGINE_ID, level, models: { vision: "1.1.0", face: "f" }, delegate: "CPU", runningMode: "VIDEO",
    media: { w: 720, h: 1280, dur: ts[n - 1] + 0.04, fps: 30, hdr: false, tsOrigin: 0, rotation: 0 },
    space: { L: 1280, W: 720, H: 1280 }, t0: 0, t1: ts[n - 1] + 0.04, rate: 30, n, frames: frameTs.length,
    shots: starts.map((k0, i) => ({ k0, k1: (i + 1 < starts.length ? starts[i + 1] : n) - 1, t0: ts[k0], t1: ts[(i + 1 < starts.length ? starts[i + 1] : n) - 1], static: true, lines: i === 1 ? [300, 0, 1280, 0] : [] })),
    channels: fxaChannels(level).slice(), stats: { coverage: 1, faceCoverage: 1, ms: 0 }, createdAt: "2026-10-26T00:00:00.000Z",
  };
  return { header, frameTs: Float64Array.from(frameTs), channels };
}

describe("snapFrame", () => {
  it("plus grand horodatage ≤ t + 1e-3, sinon le premier", () => {
    const an = createAnalysis(data([0.1, 0.2, 0.3], "face", [], [0.1, 0.1333, 0.1667, 0.2, 0.2333, 0.3]), 1);
    assert.equal(an.snapFrame(0), 0.1);
    assert.equal(an.snapFrame(0.1999), 0.2, "dans la tolérance de 1e-3");
    assert.equal(an.snapFrame(0.1985), 0.1667);
    assert.equal(an.snapFrame(0.25), 0.2333);
    assert.equal(an.snapFrame(9), 0.3);
  });
});

describe("sampleAt", () => {
  const ts = Array.from({ length: 20 }, (_, k) => k / 10);
  const an = createAnalysis(data(ts, "body", [10]), 0xabcdef01);

  it("identité du contenu et interpolation dans un plan", () => {
    assert.equal(an.id, "body:abcdef01");
    const r = an.sampleAt(0.25)!;
    assert.equal(r.k0, 2); assert.equal(r.k1, 3); assert.ok(Math.abs(r.a - 0.5) < 1e-6, "horodatages en f32");
    assert.deepEqual(an.sampleAt(0.3), { k0: 3, k1: 4, a: 0, shot: 0 });
    assert.deepEqual(an.sampleAt(0.30005), { k0: 3, k1: 4, a: 0, shot: 0 }, "a < 1e-3 : sur k0");
  });

  it("à cheval sur une coupe : l'échantillon le plus proche, sans mélange", () => {
    assert.deepEqual(an.sampleAt(0.92), { k0: 9, k1: 9, a: 0, shot: 0 });
    assert.deepEqual(an.sampleAt(0.97), { k0: 10, k1: 10, a: 0, shot: 1 });
    assert.equal(an.sampleAt(1.0)!.shot, 1);
  });

  it("hors de [t0, t1] : null ; covers", () => {
    assert.equal(an.sampleAt(-0.01), null);
    assert.equal(an.sampleAt(5), null);
    assert.ok(an.covers(0, 1.94));
    assert.ok(!an.covers(0, 2.5));
  });

  it("VFR : horodatages irréguliers", () => {
    const v = createAnalysis(data([0, 0.03, 0.1, 0.11, 0.3], "face"), 2);
    const r = v.sampleAt(0.2)!;
    assert.equal(r.k0, 3);
    assert.equal(r.k1, 4);
    assert.ok(Math.abs(r.a - 0.09 / 0.19) < 1e-6);
    assert.deepEqual(v.sampleAt(0.3 - 1.5e-4), { k0: 4, k1: 4, a: 0, shot: 0 }, "a > 1 − 1e-3 : sur k1");
  });
});

describe("instantanés", () => {
  const ts = Array.from({ length: 12 }, (_, k) => k / 30);
  const d = data(ts, "body", [6]);
  const an = createAnalysis(d, 3);

  it("corps : canaux dims-major remis à leur place, lignes du plan", () => {
    const k = 7, n = ts.length, b = an.body(k)!;
    const v = (id: FxaChannelId, dim: number): number => d.channels[id]![dim * n + k];
    assert.equal(b.k, k);
    assert.equal(b.S[0], v("axis", 0));
    assert.equal(b.Hc[1], v("axis", 3));
    assert.equal(b.T, v("scaleT", 0));
    assert.equal(b.lm.length, 2 * POSE_N);
    assert.equal(b.lm[5], v("pose", 5));
    assert.equal(b.tor.e.length, 2 * TOR_N);
    assert.equal(b.tor.m[TOR_N + 3], v("tor", (TOR_N + 3) * 4 + 3));
    assert.equal(b.limb.mb[LIMB_SAMPLES + 2], v("limb", (LIMB_SAMPLES + 2) * 4 + 3));
    assert.ok(Math.abs(b.views.facing - (2 * v("view", 2) - 1)) < 1e-6);
    assert.deepEqual(Array.from(b.lines), [300, 0, 1280, 0]);
    assert.deepEqual(Array.from(an.body(2)!.lines), []);
    assert.equal(an.body(7), b, "LRU : même objet");
    assert.equal(createAnalysis(data(ts, "face"), 3).body(1), null, "niveau visage : pas de corps");
  });

  it("visage : points FACE_IDX, angles, tailles", () => {
    const f = an.face(4)!, n = ts.length;
    assert.equal(f.pts.length, 2 * FACE_N);
    assert.equal(f.pts[11], d.channels.face![11 * n + 4]);
    assert.equal(f.iod, d.channels.faceSize![4]);
  });
});

describe("faceAt (Catmull-Rom dans le plan)", () => {
  const ts = Array.from({ length: 16 }, (_, k) => k / 30);
  const an = createAnalysis(data(ts, "face", [8]), 4);

  it("passe exactement par les échantillons", () => {
    for (let k = 0; k < 16; k++) {
      const f = an.faceAt(ts[k])!;
      const s = an.face(k)!;
      assert.deepEqual(Array.from(f.pts), Array.from(s.pts), `k=${k}`);
      assert.equal(f.yaw, s.yaw);
    }
  });

  it("entre deux échantillons : sur la courbe (linéaire ici), jamais à cheval sur la coupe", () => {
    const f = an.faceAt((ts[3] + ts[4]) / 2)!, a = an.face(3)!, b = an.face(4)!;
    for (let i = 0; i < f.pts.length; i += 37) assert.ok(Math.abs(f.pts[i] - (a.pts[i] + b.pts[i]) / 2) < 1e-3);
    const g = an.faceAt(ts[7] + 0.004)!;
    assert.deepEqual(Array.from(g.pts), Array.from(an.face(7)!.pts));
  });
});

describe("loadAnalysis", () => {
  it("décode un FXA1 et donne l'identité du brut", async () => {
    const d = data(Array.from({ length: 10 }, (_, k) => k / 30), "face");
    const bytes = await encodeSidecar(d);
    const an = await loadAnalysis(bytes);
    assert.match(an.id, /^face:[0-9a-f]{8}$/);
    const again = await loadAnalysis(bytes.buffer.slice(0) as ArrayBuffer);
    assert.equal(again.id, an.id);
  });
});
