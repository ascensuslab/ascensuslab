// Retouch (fx) — pipeline temporel (analysis/temporal.ts) : hystérésis (≤ 1 bascule sur un
// score bruité, fondu ≤ 1/9 par échantillon), durée minimale, sens du regard figé par
// segment, gate (petits trous fermés, rampes, longs trous à 0), T verrouillé pour un plan
// « buste seul », jamais à cheval sur une coupe, déterminisme au bit près.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { FACE_IDX, FACE_LOOPS, FACE_N, LIMB_SAMPLES, POSE, POSE_N, TOR_N, mulberry32 } from "../types";
import { runTemporal, type RawSampleRec, type TemporalInput } from "../analysis/temporal";
import type { Kinematics, Shape } from "../analysis/measure";
import type { RawFace } from "../analysis/face";

const W = 720, H = 1280, RATE = 30;

interface KinOpts { side?: number; back?: number; facing?: number; hipVis?: number; legL?: number; legR?: number; open?: number; T?: number; sx?: number; valid?: boolean }

function fakeKin(o: KinOpts = {}): Kinematics {
  const T = o.T ?? 420, sx = o.sx ?? 360, S: [number, number] = [sx, 400], Hc: [number, number] = [sx, 400 + T];
  const lm = new Float32Array(2 * POSE_N), vis = new Float32Array(POSE_N).fill(0.95);
  for (let i = 0; i < POSE_N; i++) { lm[2 * i] = sx + ((i % 5) - 2) * 40; lm[2 * i + 1] = 300 + i * 25; }
  lm[2 * POSE.shL] = sx + 140; lm[2 * POSE.shL + 1] = 400; lm[2 * POSE.shR] = sx - 140; lm[2 * POSE.shR + 1] = 400;
  return {
    valid: o.valid ?? true, presence: 1, shVis: 0.95, hipVis: o.hipVis ?? 0.9, partial: (o.hipVis ?? 0.9) < 0.3,
    S, Hc, T, sw: 280, swRaw: 280, angle: Math.PI / 2,
    side: o.side ?? 0.67, back: o.back ?? 0.6, facing: o.facing ?? 0, legL: o.legL ?? 1, legR: o.legR ?? 1, openScore: o.open ?? 0.9,
    lm, vis, pres: new Float32Array(POSE_N).fill(1),
  };
}

function fakeShape(T = 420): Shape {
  const prof = (): Shape["free"] => {
    const e = new Float32Array(2 * TOR_N).fill(0.25 * T), m = new Float32Array(2 * TOR_N).fill(0.45 * T);
    return { e, g: new Float32Array(2 * TOR_N), o: new Float32Array(2 * TOR_N), a: new Float32Array(2 * TOR_N), m };
  };
  const limb = { a: new Float32Array(4 * LIMB_SAMPLES).fill(22), b: new Float32Array(4 * LIMB_SAMPLES).fill(22), ma: new Float32Array(4 * LIMB_SAMPLES).fill(40), mb: new Float32Array(4 * LIMB_SAMPLES).fill(40) };
  return { free: prof(), arm: prof(), armHas: new Uint8Array(2 * TOR_N), limb, head: { c: [360, 250], r: 90, p: [360, 330] }, top: 160, bot: 1280, tw: 0.66, th: 1.12 };
}

function fakeFace(cx = 360, cy = 260, iod = 70): RawFace {
  const pts = new Float32Array(2 * FACE_N);
  FACE_IDX.forEach((mesh, i) => {
    const r = FACE_LOOPS.irisR.includes(mesh as never), l = FACE_LOOPS.irisL.includes(mesh as never);
    const ph = i * 0.7;
    pts[2 * i] = r ? cx - iod / 2 : l ? cx + iod / 2 : cx + 1.2 * iod * Math.cos(ph);
    pts[2 * i + 1] = r || l ? cy : cy + 1.4 * iod * Math.sin(ph);
  });
  return { pts, yaw: 0, pitch: 0, roll: 0, iod, faceH: 2.4 * iod, cx, cy, axis: 0 };
}

function input(n: number, at: (k: number, t: number) => Partial<RawSampleRec>, o: Partial<TemporalInput> = {}): TemporalInput {
  const ts = Float64Array.from({ length: n }, (_, k) => k / RATE);
  const samples: RawSampleRec[] = Array.from({ length: n }, (_, k) => {
    const shapeTried = k % 3 === 0 || k === n - 1;
    const base: RawSampleRec = { t: ts[k], face: fakeFace(), kin: fakeKin(), shape: shapeTried ? fakeShape() : null, shapeTried };
    const p = at(k, ts[k]);
    const rec = { ...base, ...p };
    if (p.kin === null) rec.shape = null;
    return rec;
  });
  return { level: "body", W, H, srcLong: 1280, ts, samples, shots: [{ k0: 0, k1: n - 1 }], lines: [[]], ...o };
}

const view = (out: ReturnType<typeof runTemporal>, v: number, n: number): Float64Array => Float64Array.from({ length: n }, (_, k) => out.channels.view![v * n + k]);
const transitions = (x: ArrayLike<number>): number => { let c = 0; for (let k = 1; k < x.length; k++) if ((x[k] > 0.5) !== (x[k - 1] > 0.5)) c++; return c; };
const maxStep = (x: ArrayLike<number>): number => { let m = 0; for (let k = 1; k < x.length; k++) m = Math.max(m, Math.abs(x[k] - x[k - 1])); return m; };

describe("décisions : hystérésis et fondu", () => {
  const n = 180;
  const rnd = mulberry32(42);
  const noise = Float64Array.from({ length: n }, () => (rnd() - 0.5) * 2);
  const cases: { name: string; v: number; kin: (u: number, z: number) => KinOpts }[] = [
    // u : 0 → 1 sur le plan (le score traverse ses deux seuils), z : bruit ±1.
    { name: "côté (swRaw/T : 0.45 / 0.55)", v: 0, kin: (u, z) => ({ side: 0.62 - 0.24 * u + 0.045 * z }) },
    { name: "dos (−0.06 / +0.02)", v: 1, kin: (u, z) => ({ back: 0.1 - 0.25 * u + 0.035 * z }) },
    { name: "buste seul (visibilité des hanches 0.3 / 0.5)", v: 3, kin: (u, z) => ({ hipVis: 0.65 - 0.5 * u + 0.09 * z }) },
    { name: "pieds hors cadre (1.02 / 0.99)", v: 6, kin: (u, z) => ({ open: 0.95 + 0.12 * u + 0.012 * z }) },
  ];
  for (const c of cases) {
    it(`${c.name} : au plus 1 bascule, pas ≤ 1/9`, () => {
      const out = runTemporal(input(n, (k) => ({ kin: fakeKin(c.kin(k / (n - 1), noise[k])) })));
      const w = view(out, c.v, n);
      assert.ok(transitions(w) <= 1, `${transitions(w)} bascules`);
      assert.ok(transitions(w) === 1, "la décision change bien une fois");
      assert.ok(maxStep(w) <= 1 / 9 + 1e-6, `pas ${maxStep(w)}`);
    });
  }

  it("jambes par côté : bruit 0/1 isolé ignoré (confirmation 0.15 s)", () => {
    const out = runTemporal(input(n, (k) => ({ kin: fakeKin({ legL: k > 90 ? 0 : k % 7 === 0 ? 0 : 1, legR: 1 }) })));
    const l = view(out, 4, n), r = view(out, 5, n);
    assert.equal(transitions(l), 1);
    assert.equal(transitions(r), 0);
    assert.ok(maxStep(l) <= 1 / 9 + 1e-6);
  });

  it("durée minimale : une série de 0.2 s « de côté » est fusionnée", () => {
    const out = runTemporal(input(90, (k) => ({ kin: fakeKin({ side: k >= 40 && k < 46 ? 0.2 : 0.7 }) })));
    const s = view(out, 0, 90);
    assert.ok(Math.max(...s) < 1e-9, "aucune vue de côté");
  });

  it("sens du regard figé par segment de côté (majorité)", () => {
    const n2 = 120;
    const out = runTemporal(input(n2, (k) => ({ kin: fakeKin({ side: k >= 30 && k < 90 ? 0.2 : 0.7, facing: k % 4 === 0 ? -1 : 1 }) })));
    const f = view(out, 2, n2), s = view(out, 0, n2);
    for (let k = 0; k < n2; k++) if (s[k] > 0) assert.ok(Math.abs(f[k] - 1) < 1e-6, `facing01 ${f[k]} en ${k} (côté ${s[k]})`);
  });
});

describe("gate du corps", () => {
  it("ferme les petits trous, monte à l'intérieur des séries, longs trous à 0", () => {
    const n = 150;
    const out = runTemporal(input(n, (k) => (k === 30 || k === 31 ? { kin: null } : k >= 70 && k < 100 ? { kin: null } : {})));
    const g = out.channels.gate!;
    // Le trou de 2 échantillons (k = 30, 31) est fermé ; la rampe vers le long trou commence 0.25 s avant lui.
    for (let k = 0; k < 62; k++) assert.ok(g[k] > 0.999, `petit trou fermé (k=${k}, gate ${g[k]})`);
    for (let k = 70; k < 100; k++) assert.equal(g[k], 0, `trou de 1 s : gate 0 (k=${k})`);
    assert.ok(g[69] < 0.05 && g[100] < 0.05, "rampes à l'intérieur des séries valides");
    assert.ok(g[108] > 0.99, "pleine force 0.25 s après le retour");
    assert.ok(g[0] > 0.999, "pas de rampe au bord du plan");
    assert.ok(maxStep(g) <= 1 / (0.125 * RATE) + 1e-6);
  });

  it("le gate du visage tombe aussi à 0 dans un long trou", () => {
    const n = 120;
    const out = runTemporal(input(n, (k) => (k >= 40 && k < 80 ? { face: null } : {}), { level: "face" }));
    const g = out.channels.faceGate!;
    for (let k = 40; k < 80; k++) assert.equal(g[k], 0);
    assert.ok(g[10] > 0.99 && g[110] > 0.99);
    assert.ok(maxStep(g) <= 1 / 9 + 1e-6);
  });
});

describe("formes et échelles", () => {
  it("un plan surtout « buste seul » verrouille T sur sa médiane", () => {
    const n = 90, rnd = mulberry32(3);
    const out = runTemporal(input(n, () => ({ kin: fakeKin({ hipVis: 0.05, T: 420 + (rnd() - 0.5) * 60 }) })));
    const T = out.channels.scaleT!;
    for (let k = 1; k < n; k++) assert.equal(T[k], T[0]);
    assert.ok(Math.abs(T[0] - 420) < 15);
  });

  it("formes relatives au corps : un zoom (T × 1.2) agrandit les largeurs d'autant", () => {
    const n = 60;
    const out = runTemporal(input(n, (k) => ({ kin: fakeKin({ T: k < 30 ? 400 : 480 }), shape: k % 3 === 0 || k === n - 1 ? fakeShape(k < 30 ? 400 : 480) : null }), { shots: [{ k0: 0, k1: 29 }, { k0: 30, k1: 59 }], lines: [[], []] }));
    const e = (k: number): number => out.channels.tor![(10 * 4) * n + k];
    assert.ok(Math.abs(e(10) - 100) < 1, `${e(10)}`);
    assert.ok(Math.abs(e(50) - 120) < 1, `${e(50)}`);
  });

  it("jamais à cheval sur une coupe", () => {
    const n = 60;
    const out = runTemporal(input(n, (k) => ({ kin: fakeKin({ sx: k < 30 ? 200 : 520 }), face: fakeFace(k < 30 ? 200 : 520) }), { shots: [{ k0: 0, k1: 29 }, { k0: 30, k1: 59 }], lines: [[], []] }));
    const ax = out.channels.axis!, fc = out.channels.face!;
    for (let k = 0; k < 30; k++) assert.ok(Math.abs(ax[k] - 200) < 1e-3, `S.x ${ax[k]} en ${k}`);
    for (let k = 30; k < 60; k++) assert.ok(Math.abs(ax[k] - 520) < 1e-3, `S.x ${ax[k]} en ${k}`);
    // Iris droit (premier point de irisR) : centre − IOD/2.
    const slot = FACE_IDX.indexOf(FACE_LOOPS.irisR[0]);
    assert.ok(Math.abs(fc[(2 * slot) * n + 29] - (200 - 35)) < 0.01);
    assert.ok(Math.abs(fc[(2 * slot) * n + 30] - (520 - 35)) < 0.01);
  });
});

describe("déterminisme", () => {
  it("mêmes entrées → mêmes canaux au bit près", () => {
    const n = 120, rnd = mulberry32(9);
    const noise = Float64Array.from({ length: n * 4 }, () => rnd() - 0.5);
    const mk = (): TemporalInput => input(n, (k) => ({ kin: fakeKin({ side: 0.5 + 0.2 * noise[k], T: 420 + 30 * noise[n + k], sx: 360 + 8 * noise[2 * n + k] }), face: fakeFace(360 + 5 * noise[3 * n + k]) }));
    const a = runTemporal(mk()), b = runTemporal(mk());
    for (const id of Object.keys(a.channels) as (keyof typeof a.channels)[]) {
      assert.deepEqual(Buffer.from(a.channels[id]!.buffer), Buffer.from(b.channels[id]!.buffer), id);
    }
  });
});
