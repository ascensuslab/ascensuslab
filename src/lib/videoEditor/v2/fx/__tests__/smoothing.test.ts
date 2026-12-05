// Retouch (fx) — filtres temporels (math/smooth.ts) : zéro-phase, Hampel, PCHIP,
// Savitzky-Golay, érosion/dilatation, poids nuls.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  crossfade, dwellMerge, fillGaps, gaussSmooth, hampel, medianFilter, pchipResample, runMax, runMin, savgol, savgolCoeffs, schmitt, weightedMedian,
} from "../math/smooth";

const grid = (n: number, rate = 30): Float64Array => Float64Array.from({ length: n }, (_, k) => k / rate);

describe("gaussienne normalisée (zéro-phase)", () => {
  it("ne déphase pas une sinusoïde (décalage < 1e-6 s au centre du plan)", () => {
    const n = 300, ts = grid(n), f = 1.3, x = Float64Array.from(ts, (t) => Math.sin(2 * Math.PI * f * t + 0.4));
    const y = gaussSmooth(x, ts, 0.07);
    // Phase par projection sur sin/cos, loin des bouts.
    let ss = 0, sc = 0, ys = 0, yc = 0;
    for (let k = 60; k < 240; k++) {
      const s = Math.sin(2 * Math.PI * f * ts[k]), c = Math.cos(2 * Math.PI * f * ts[k]);
      ss += x[k] * s; sc += x[k] * c; ys += y[k] * s; yc += y[k] * c;
    }
    const phx = Math.atan2(sc, ss), phy = Math.atan2(yc, ys);
    assert.ok(Math.abs(phx - phy) / (2 * Math.PI * f) < 1e-6, `shift ${(phx - phy) / (2 * Math.PI * f)} s`);
    assert.ok(Math.hypot(ys, yc) < Math.hypot(ss, sc), "amplitude réduite");
  });

  it("garde une rampe exactement (réflexion impaire), jusqu'aux bouts", () => {
    const ts = grid(90), x = Float64Array.from(ts, (t) => 12 + 37 * t);
    const y = gaussSmooth(x, ts, 0.2, { reflect: "odd" });
    for (let k = 0; k < x.length; k++) assert.ok(Math.abs(y[k] - x[k]) < 1e-9, `k=${k}`);
  });

  it("réflexion paire : une constante reste constante, des poids nuls sont ignorés", () => {
    const ts = grid(40), x = new Float64Array(40).fill(5), w = new Float64Array(40).fill(1);
    x[10] = 1e6; w[10] = 0;
    const y = gaussSmooth(x, ts, 0.1, { reflect: "even", w });
    for (let k = 0; k < 40; k++) if (k !== 10) assert.ok(Math.abs(y[k] - 5) < 1e-12);
    assert.ok(Math.abs(y[10] - 5) < 1e-12, "l'échantillon sans poids est lissé par ses voisins");
  });

  it("tous les poids nuls dans la fenêtre : valeur d'entrée gardée", () => {
    const ts = grid(10), x = Float64Array.from({ length: 10 }, (_, k) => k), w = new Float64Array(10);
    const y = gaussSmooth(x, ts, 0.05, { w });
    assert.deepEqual(Array.from(y), Array.from(x));
  });

  it("ne mélange jamais deux plans (plage [a, b])", () => {
    const ts = grid(60), x = Float64Array.from({ length: 60 }, (_, k) => (k < 30 ? 0 : 100));
    const y = gaussSmooth(x, ts, 0.1, { a: 0, b: 29 });
    gaussSmooth(x, ts, 0.1, { a: 30, b: 59, out: y });
    for (let k = 0; k < 30; k++) assert.ok(Math.abs(y[k]) < 1e-9);
    for (let k = 30; k < 60; k++) assert.ok(Math.abs(y[k] - 100) < 1e-9);
  });
});

describe("Hampel", () => {
  it("retire un pic de 10 σ et garde les marches", () => {
    const ts = grid(120);
    let seed = 7;
    const rnd = (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
    const x = Float64Array.from({ length: 120 }, (_, k) => (k < 60 ? 100 : 160) + 2 * rnd());
    x[30] = 100 + 10 * 0.58 + 5 + 5; // > 10 σ du bruit (σ ≈ 0.58) au-delà du plancher de 5
    const w = hampel(x, ts, null, 0.15, 5);
    assert.equal(w[30], 0, "pic retiré");
    let removed = 0;
    for (let k = 0; k < 120; k++) if (k !== 30 && w[k] === 0) removed++;
    assert.equal(removed, 0, "la marche à k = 60 et le bruit restent");
  });

  it("moins de 3 valeurs valides : rien n'est retiré", () => {
    const ts = grid(5), x = Float64Array.from([0, 1000, 0, 0, 0]), w = Float64Array.from([0, 1, 0, 1, 0]);
    assert.deepEqual(Array.from(hampel(x, ts, w, 0.15, 1)), [0, 1, 0, 1, 0]);
  });
});

describe("comblement des trous (PCHIP)", () => {
  it("trou court comblé de façon monotone entre des données monotones", () => {
    const ts = grid(40), x = Float64Array.from(ts, (t) => t * t * 50), w = new Float64Array(40).fill(1);
    for (let k = 12; k <= 20; k++) { w[k] = 0; x[k] = NaN; }
    const g = fillGaps(x, ts, w, 0.5);
    for (let k = 1; k < 40; k++) assert.ok(g.x[k] >= g.x[k - 1] - 1e-12, `monotone en ${k}`);
    for (let k = 12; k <= 20; k++) { assert.equal(g.filled[k], 1); assert.equal(g.long[k], 0); }
  });

  it("pas de dépassement près d'un plateau (Fritsch–Carlson)", () => {
    const X = [0, 1, 2, 3, 4], Y = [0, 0, 1, 1, 1];
    const xs = Float64Array.from({ length: 41 }, (_, i) => i / 10);
    const y = pchipResample(X, Y, xs);
    for (const v of y) assert.ok(v >= -1e-12 && v <= 1 + 1e-12, `${v}`);
  });

  it("trou long tenu à la dernière valeur et marqué", () => {
    const ts = grid(60), x = Float64Array.from({ length: 60 }, (_, k) => k), w = new Float64Array(60).fill(1);
    for (let k = 10; k < 40; k++) w[k] = 0; // 1 s
    const g = fillGaps(x, ts, w, 0.5);
    for (let k = 10; k < 40; k++) { assert.equal(g.x[k], 9); assert.equal(g.long[k], 1); }
    assert.equal(g.long[9], 0);
    assert.equal(g.long[40], 0);
  });

  it("plan sans aucune valeur valide : vide", () => {
    const g = fillGaps(new Float64Array(5), grid(5), new Float64Array(5), 0.5);
    assert.equal(g.empty, true);
  });
});

describe("Savitzky-Golay", () => {
  it("coefficients de somme 1, qui reproduisent une parabole (toutes positions)", () => {
    for (const win of [5, 7, 9]) for (let pos = 0; pos < win; pos++) {
      const c = savgolCoeffs(win, 2, pos);
      const s = c.reduce((p, q) => p + q, 0);
      assert.ok(Math.abs(s - 1) < 1e-12, `somme ${s}`);
      let y = 0;
      for (let i = 0; i < win; i++) y += c[i] * (3 - 2 * i + 0.5 * i * i);
      assert.ok(Math.abs(y - (3 - 2 * pos + 0.5 * pos * pos)) < 1e-9);
    }
  });

  it("une parabole traverse le filtre inchangée, bords compris", () => {
    const x = Float64Array.from({ length: 30 }, (_, k) => 0.3 * k * k - 4 * k + 2);
    const y = savgol(x, 7, 2);
    for (let k = 0; k < 30; k++) assert.ok(Math.abs(y[k] - x[k]) < 1e-8);
  });

  it("plan trop court : copie", () => {
    const x = Float64Array.from([1, 5, 2]);
    assert.deepEqual(Array.from(savgol(x, 7, 2, 0, 1)), [1, 5, 2]);
  });
});

describe("érosion, dilatation, médianes", () => {
  it("runMin / runMax ± fenêtre en secondes", () => {
    const ts = grid(10, 10), x = Float64Array.from([5, 5, 1, 5, 5, 5, 9, 5, 5, 5]);
    assert.deepEqual(Array.from(runMin(x, ts, 0.1)), [5, 1, 1, 1, 5, 5, 5, 5, 5, 5]);
    assert.deepEqual(Array.from(runMax(x, ts, 0.1)), [5, 5, 5, 5, 5, 9, 9, 9, 5, 5]);
  });

  it("médiane glissante et médiane pondérée", () => {
    assert.deepEqual(Array.from(medianFilter([1, 9, 2, 8, 3], 1)), [5, 2, 8, 3, 5.5]);
    assert.equal(weightedMedian([1, 2, 3, 100], [1, 1, 1, 0]), 2);
    assert.ok(Number.isNaN(weightedMedian([1, 2], [0, 0])));
  });
});

describe("décisions → poids continus", () => {
  it("Schmitt : confirmation datée du début de la série, NaN sans effet", () => {
    const s = [1, 1, 0.2, 0.2, 0.2, 1, 0.2, NaN, 0.2, 0.2, 0.9, 0.9, 0.9];
    const bits = schmitt(s, { enter: 0.45, exit: 0.55, dir: "below", confirmIn: 3, confirmOut: 3 });
    assert.deepEqual(Array.from(bits), [0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0]);
  });

  it("durée minimale : fusion de gauche à droite", () => {
    const ts = grid(20, 10), b = Uint8Array.from([0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1]);
    dwellMerge(b, ts, 0.3);
    assert.deepEqual(Array.from(b), [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
  });

  /** Runs (début, fin) d'une suite binaire. */
  const runsOf = (b: Uint8Array): [number, number][] => {
    const out: [number, number][] = [];
    for (let s = 0; s < b.length;) { let e = s; while (e + 1 < b.length && b[e + 1] === b[s]) e++; out.push([s, e]); s = e + 1; }
    return out;
  };

  it("durée minimale : aucune limite de fusions sur un plan long et agité (180 s à 15 Hz)", () => {
    const n = 2700, ts = grid(n, 15), b = new Uint8Array(n);
    for (let k = 0; k < n; k++) b[k] = Math.floor(k / 3) % 2; // séries de 0.2 s
    dwellMerge(b, ts, 0.4);
    const short = runsOf(b).filter(([s, e]) => ts[e] - ts[s] + 1 / 15 < 0.4 - 1e-9 && !(s === 0 && e === n - 1));
    assert.equal(short.length, 0);
  });

  it("durée minimale : même résultat qu'un balayage complet recommencé depuis le début", () => {
    // Référence : l'algorithme d'origine (une fusion par passe, nouvelle passe depuis a), sans plafond.
    const reference = (bits: Uint8Array, t: Float64Array, minDwell: number): Uint8Array => {
      const step = 1 / 30;
      for (let changed = true; changed;) {
        changed = false;
        for (let s = 0; s < bits.length;) {
          let e = s;
          while (e + 1 < bits.length && bits[e + 1] === bits[s]) e++;
          if (!(s === 0 && e === bits.length - 1) && t[e] - t[s] + step < minDwell - 1e-9) {
            const v = s === 0 ? bits[e + 1] : bits[s - 1];
            for (let k = s; k <= e; k++) bits[k] = v;
            changed = true;
            break;
          }
          s = e + 1;
        }
      }
      return bits;
    };
    let seed = 7;
    const rnd = (): number => ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32);
    for (let trial = 0; trial < 200; trial++) {
      const n = 20 + Math.floor(rnd() * 400), ts = grid(n), b = new Uint8Array(n);
      let v = rnd() < 0.5 ? 1 : 0;
      for (let k = 0; k < n; k++) { if (rnd() < 0.25) v = 1 - v; b[k] = v; }
      const dwell = 0.05 + rnd() * 0.5;
      assert.deepEqual(Array.from(dwellMerge(b.slice(), ts, dwell)), Array.from(reference(b.slice(), ts, dwell)), `essai ${trial}`);
    }
  });

  it("fondu : pas ≤ 1/9 par échantillon à 30 Hz sur 0.3 s, plateaux exacts", () => {
    const ts = grid(90), b = Float64Array.from({ length: 90 }, (_, k) => (k >= 45 ? 1 : 0));
    const y = crossfade(b, ts, 0.3);
    let maxStep = 0;
    for (let k = 1; k < 90; k++) maxStep = Math.max(maxStep, Math.abs(y[k] - y[k - 1]));
    assert.ok(maxStep <= 1 / 9 + 1e-12, `${maxStep}`);
    assert.equal(y[0], 0);
    assert.equal(y[89], 1);
  });
});
