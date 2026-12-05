// Retouch (fx) — stabilisation « verrou sur le sujet » (warp/stabilize.ts) et mouvement des
// masques (warp/motion.ts) : tremblement réduit d'au moins 80 % à la force 60, aucun coin hors
// de la source sur 1000 trajectoires aléatoires, verrou constant par plan, plafond de zoom par
// atténuation, sujet introuvable → null, rotation bornée à ±4°.
// Lancement : npx tsx --test lib/video-editor/v2/fx/__tests__/stabilize.test.ts
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeStab, stabMatrix, STAB_ROT_MAX } from "../warp/stabilize";
import { maskMotion } from "../warp/motion";
import { faceFrame } from "../warp/faceops";
import { mat3Apply } from "../math/mat3";
import { mulberry32, type ClipFx, type FxAnalysis, type FxClipPlan, type NRect } from "../types";
import { syntheticAnalysis, syntheticBody, syntheticFace } from "./fixtures/synthetic";

const FULL: NRect = { x: 0, y: 0, w: 1, h: 1 };
/** Plan minimal portant seulement le chemin de stabilisation. */
const planOf = (an: FxAnalysis, fx: ClipFx): FxClipPlan => {
  const n = an.n, ones = new Float32Array(n).fill(1);
  return { key: "k", analysisId: an.id, geoHash: "0", stabHash: "0", gains: { body: ones, rows: ones, face: ones, composite: ones }, stab: computeStab(an, fx), faceMedianV: 0 };
};
/** Gaussienne (Box-Muller) déterministe. */
const gauss = (rnd: () => number): number => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());

function faceTrack(o: { n: number; W?: number; H?: number; path: (k: number) => [number, number]; roll?: (k: number) => number; gate?: (k: number) => number; shotStarts?: number[]; id?: string }): FxAnalysis {
  const W = o.W ?? 720, H = o.H ?? 1280;
  return syntheticAnalysis({
    n: o.n, rate: 30, level: "face", W, H, id: o.id ?? "face:stab", shotStarts: o.shotStarts,
    face: (k) => { const [cx, cy] = o.path(k); return { ...syntheticFace({ cx, cy, iod: 70, roll: o.roll ? o.roll(k) : 0, gate: o.gate ? o.gate(k) : 1 }), k, t: k / 30 }; },
  });
}
/** Où le sujet (centre suivi c_k) apparaît dans la sortie (V) : inverse de S_k. */
function subjectOut(plan: FxClipPlan, an: FxAnalysis, k: number): [number, number] {
  const m = stabMatrix(plan, an, an.ts[k], FULL), W = an.header.space.W, H = an.header.space.H;
  // Inverse de la matrice uv → uv appliqué au sujet.
  const a = m[0], b = m[1], c = m[3], d = m[4], e = m[6], f = m[7], det = a * d - b * c;
  const F = faceFrame(an.face(k))!, sx = F.c[0] / W - e, sy = F.c[1] / H - f;
  return [((d * sx - c * sy) / det) * W, ((-b * sx + a * sy) / det) * H];
}
const energy2 = (x: number[]): number => { let s = 0; for (let k = 1; k + 1 < x.length; k++) { const d = x[k + 1] - 2 * x[k] + x[k - 1]; s += d * d; } return s; };

describe("stabilisation : tremblement", () => {
  it("force 60 : énergie du tremblement réduite d'au moins 80 % (x et y)", () => {
    const rnd = mulberry32(5), n = 180;
    const jit = Array.from({ length: n }, () => [3 * gauss(rnd), 3 * gauss(rnd)]);
    const path = (k: number): [number, number] => [360 + 40 * Math.sin((2 * Math.PI * 0.2 * k) / 30) + jit[k][0], 500 + 25 * Math.cos((2 * Math.PI * 0.13 * k) / 30) + jit[k][1]];
    const an = faceTrack({ n, path }), plan = planOf(an, { stabilize: { mode: "smooth", strength: 60 } });
    assert.ok(plan.stab, "un chemin");
    assert.equal(plan.stab!.k, 1, "pas d'atténuation (zoom suffisant)");
    for (const axis of [0, 1]) {
      const inp = Array.from({ length: n }, (_, k) => faceFrame(an.face(k))!.c[axis]);
      const out = Array.from({ length: n }, (_, k) => subjectOut(plan, an, k)[axis]);
      const r = energy2(out) / energy2(inp);
      assert.ok(r <= 0.2, `axe ${axis} : ${(100 * (1 - r)).toFixed(1)} % de réduction seulement`);
    }
  });

  it("verrou (lock) : le sujet reste au même endroit de la sortie dans chaque plan", () => {
    const rnd = mulberry32(9), n = 90;
    const path = (k: number): [number, number] => [360 + 20 * Math.sin(k / 9) + 2 * gauss(rnd), 520 + 15 * Math.sin(k / 13) + 2 * gauss(rnd)];
    const an = faceTrack({ n, path, shotStarts: [50] }), plan = planOf(an, { stabilize: { mode: "lock", strength: 50, maxZoom: 20 } });
    assert.ok(plan.stab);
    for (const [a, b] of [[0, 49], [50, 89]]) {
      const p0 = subjectOut(plan, an, a);
      for (let k = a; k <= b; k++) {
        const p = subjectOut(plan, an, k);
        assert.ok(Math.hypot(p[0] - p0[0], p[1] - p0[1]) < 0.05, `plan ${a} : k ${k} bouge de ${Math.hypot(p[0] - p0[0], p[1] - p0[1])} V`);
      }
    }
  });
});

describe("stabilisation : jamais de bord noir", () => {
  it("1000 trajectoires aléatoires : les 4 coins restent dans la source (échantillons et milieux)", () => {
    const rnd = mulberry32(2026);
    let capped = 0, withPath = 0;
    for (let n = 0; n < 1000; n++) {
      const land = rnd() < 0.3, W = land ? 1280 : 720, H = land ? 720 : 1280, len = 12 + Math.floor(rnd() * 40);
      const amp = 2 + rnd() * 60, drift = (rnd() - 0.5) * 6, jump = rnd() < 0.2 ? Math.floor(rnd() * len) : -1;
      const base: [number, number] = [W * (0.3 + 0.4 * rnd()), H * (0.3 + 0.4 * rnd())];
      const pts = Array.from({ length: len }, (_, k) => [base[0] + drift * k + amp * gauss(rnd) * 0.3 + (k > jump && jump >= 0 ? amp : 0), base[1] + amp * gauss(rnd) * 0.3] as [number, number]);
      const rolls = Array.from({ length: len }, () => (rnd() - 0.5) * 0.3);
      const an = faceTrack({ n: len, W, H, path: (k) => pts[k], roll: (k) => rolls[k], shotStarts: rnd() < 0.3 ? [Math.floor(len / 2)] : [], id: `face:rand${n}` });
      const fx: ClipFx = { stabilize: { mode: rnd() < 0.5 ? "smooth" : "lock", strength: Math.round(rnd() * 100), maxZoom: Math.round(rnd() * 20), rotation: rnd() < 0.5 } };
      const plan = planOf(an, fx);
      if (!plan.stab) continue;
      withPath++;
      if (plan.stab.k < 1) capped++;
      assert.ok(plan.stab.zoom >= 1 && plan.stab.zoom <= 1 + fx.stabilize!.maxZoom! / 100 + 1e-9, `zoom ${plan.stab.zoom}`);
      for (let k = 0; k < len; k++) {
        for (const tt of [an.ts[k], k + 1 < len ? (an.ts[k] + an.ts[k + 1]) / 2 : an.ts[k]]) {
          const m = stabMatrix(plan, an, tt, FULL);
          const tol = tt === an.ts[k] ? 1e-6 : 2e-4;
          for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
            const [x, y] = mat3Apply(m, u, v);
            assert.ok(x >= -tol && x <= 1 + tol && y >= -tol && y <= 1 + tol, `trajectoire ${n}, t ${tt} : coin (${u}, ${v}) → (${x}, ${y})`);
          }
        }
      }
    }
    assert.ok(withPath > 900, `${withPath} chemins`);
    assert.ok(capped > 20, `le plafond de zoom a servi (${capped})`);
  });

  it("plafond de zoom : Δ et ρ atténués (k < 1), zoom = 1 + maxZoom/100", () => {
    const rnd = mulberry32(17), n = 60;
    const path = (k: number): [number, number] => [360 + 60 * gauss(rnd), 640 + 60 * gauss(rnd)];
    const an = faceTrack({ n, path }), st = computeStab(an, { stabilize: { mode: "lock", maxZoom: 5 } })!;
    assert.ok(st.k < 1 && st.k > 0, `k ${st.k}`);
    assert.ok(Math.abs(st.zoom - 1.05) < 1e-12);
    const free = computeStab(an, { stabilize: { mode: "lock", maxZoom: 20 } })!;
    assert.ok(free.k >= st.k);
  });

  it("zoom maximal 0 : pas de zoom, donc rien ne bouge (k ≈ 0)", () => {
    const an = faceTrack({ n: 30, path: (k) => [360 + 5 * Math.sin(k), 640] });
    const st = computeStab(an, { stabilize: { mode: "smooth", maxZoom: 0 } })!;
    assert.equal(st.zoom, 1);
    assert.ok(st.k < 1e-5);
  });
});

describe("stabilisation : sujet, rotation, cas limites", () => {
  it("moins de 50 % d'échantillons avec gate > 0.5 → null", () => {
    const an = faceTrack({ n: 40, path: () => [360, 640], gate: (k) => (k < 22 ? 0.2 : 1) });
    assert.equal(computeStab(an, { stabilize: { mode: "smooth" } }), null);
    const ok = faceTrack({ n: 40, path: () => [360, 640], gate: (k) => (k < 18 ? 0.2 : 1) });
    assert.ok(computeStab(ok, { stabilize: { mode: "smooth" } }));
  });
  it("coupée (off), photo ou pause : null / identité", () => {
    const an = faceTrack({ n: 20, path: () => [360, 640] });
    assert.equal(computeStab(an, { stabilize: { mode: "off" } }), null);
    assert.equal(computeStab(an, { on: false, stabilize: { mode: "smooth" } }), null);
    const still = syntheticAnalysis({ n: 1, rate: 0, level: "face", id: "face:still", face: () => syntheticFace() });
    assert.equal(computeStab(still, { stabilize: { mode: "smooth" } }), null);
    const id = stabMatrix(null, an, 0, FULL);
    assert.deepEqual(Array.from(id), [1, 0, 0, 0, 1, 0, 0, 0, 1]);
  });
  it("rotation : le roulis de sortie est lissé, la correction bornée à ±4°", () => {
    const rnd = mulberry32(31), n = 120;
    const roll = Array.from({ length: n }, (_, k) => 0.05 * Math.sin(k / 20) + 0.03 * gauss(rnd));
    const an = faceTrack({ n, path: () => [360, 600], roll: (k) => roll[k] });
    const plan = planOf(an, { stabilize: { mode: "smooth", strength: 60, rotation: true, maxZoom: 20 } });
    const st = plan.stab!;
    for (let k = 0; k < n; k++) assert.ok(Math.abs(st.dth[k]) <= STAB_ROT_MAX + 1e-6);
    // Angle de sortie = angle de la source − ρ (convention de stabMatrix).
    const inp = Array.from({ length: n }, (_, k) => faceFrame(an.face(k))!.roll), out = inp.map((r, k) => r - st.dth[k]);
    assert.ok(energy2(out) <= 0.2 * energy2(inp), `${energy2(out)} vs ${energy2(inp)}`);
    // Vérifié sur la matrice : une direction de la source à l'angle θ ressort à l'angle θ − ρ.
    const k = 40, m = stabMatrix(plan, an, an.ts[k], FULL), W = 720, H = 1280;
    const F = faceFrame(an.face(k))!;
    const toOut = (x: number, y: number): [number, number] => {
      const a = m[0], b = m[1], c = m[3], d = m[4], det = a * d - b * c, sx = x / W - m[6], sy = y / H - m[7];
      return [((d * sx - c * sy) / det) * W, ((-b * sx + a * sy) / det) * H];
    };
    const p = toOut(F.irisR[0], F.irisR[1]), q = toOut(F.irisL[0], F.irisL[1]);
    assert.ok(Math.abs(Math.atan2(q[1] - p[1], q[0] - p[0]) - out[k]) < 1e-4);
  });
  it("cible corps : (S + Hc)/2 suivi, tremblement réduit", () => {
    const rnd = mulberry32(77), n = 120;
    const jit = Array.from({ length: n }, () => [4 * gauss(rnd), 4 * gauss(rnd)]);
    const an = syntheticAnalysis({ n, rate: 30, id: "body:stab", body: (k) => syntheticBody("front", { cx: 360 + jit[k][0], dy: jit[k][1], k, t: k / 30 }) });
    const st = computeStab(an, { stabilize: { mode: "smooth", target: "body", strength: 60 } })!;
    assert.equal(st.target, "body");
    const inp = Array.from({ length: n }, (_, k) => st.cx[k]), out = inp.map((x, k) => x - st.dx[k]);
    assert.ok(energy2(out) <= 0.2 * energy2(inp));
  });
});

describe("mouvement des masques (maskMotion)", () => {
  it("corps : similitude qui envoie (S, Hc) d'un instant sur l'autre", () => {
    const an = syntheticAnalysis({ n: 10, rate: 30, id: "body:motion", body: (k) => syntheticBody("front", { cx: 300 + 10 * k, dy: 3 * k, k, t: k / 30 }) });
    const mm = maskMotion(an)(an.ts[1], an.ts[7])!;
    const b1 = an.body(1)!, b7 = an.body(7)!;
    for (const [p, q] of [[b1.S, b7.S], [b1.Hc, b7.Hc]]) {
      const x = mm[0] * p[0] + mm[2] * p[1] + mm[4], y = mm[1] * p[0] + mm[3] * p[1] + mm[5];
      assert.ok(Math.hypot(x - q[0], y - q[1]) < 1e-6);
    }
  });
  it("visage : milieu des iris, échelle (IOD) et roulis", () => {
    const an = syntheticAnalysis({ n: 10, rate: 30, level: "face", id: "face:motion", face: (k) => ({ ...syntheticFace({ cx: 360 + 5 * k, cy: 500, iod: 60 + 2 * k, roll: 0.02 * k }), k, t: k / 30 }) });
    const mm = maskMotion(an)(an.ts[2], an.ts[8])!;
    const f2 = faceFrame(an.face(2))!, f8 = faceFrame(an.face(8))!;
    const x = mm[0] * f2.c[0] + mm[2] * f2.c[1] + mm[4], y = mm[1] * f2.c[0] + mm[3] * f2.c[1] + mm[5];
    assert.ok(Math.hypot(x - f8.c[0], y - f8.c[1]) < 1e-6);
    assert.ok(Math.abs(Math.hypot(mm[0], mm[1]) - f8.iod / f2.iod) < 1e-6);
    assert.ok(Math.abs(Math.atan2(mm[1], mm[0]) - (f8.roll - f2.roll)) < 1e-6);
  });
  it("sujet absent ou hors de l'analyse : null", () => {
    const an = syntheticAnalysis({ n: 10, rate: 30, level: "face", id: "face:motion-gate", face: (k) => ({ ...syntheticFace({ gate: k > 5 ? 0 : 1 }), k, t: k / 30 }) });
    assert.equal(maskMotion(an)(an.ts[1], an.ts[8]), null);
    assert.equal(maskMotion(an)(an.ts[1], 99), null);
    assert.ok(maskMotion(an)(an.ts[1], an.ts[3]));
  });
});
