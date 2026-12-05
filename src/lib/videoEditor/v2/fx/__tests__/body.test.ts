// Retouch (fx) — curseurs du corps (warp/body.ts) : remappage monotone par tranche, vue de
// dos sans poitrine ni ventre, continuité (Lipschitz) dans les mesures et les poids de vue,
// protection du fond, buste seul (selfie) : poitrine / épaules / bras oui, jambes / cuisses non.
// Lancement : npx tsx --test lib/video-editor/v2/fx/__tests__/body.test.ts
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Field } from "../warp/field";
import { applyBody } from "../warp/body";
import { legsRowMap } from "../warp/legs";
import { SlicePrep, sliceSrc, sliceSrcFree } from "../math/pchip";
import { TOR_N, type BodySnapshot, type FxBody } from "../types";
import { PARITY_SLIDERS, SYN_H, SYN_W, syntheticBody, type BodyOpts, type PoseKind } from "./fixtures/synthetic";

const bodyField = (snap: BodySnapshot, body: FxBody, protect?: number): Field => {
  const f = new Field(SYN_W, SYN_H);
  applyBody(f, body, snap, protect == null ? {} : { protect });
  return f;
};
const maxDiff = (a: Field, b: Field): number => {
  let m = 0;
  for (let k = 0; k < a.dx.length; k++) m = Math.max(m, Math.hypot(a.dx[k] - b.dx[k], a.dy[k] - b.dy[k]));
  return m;
};
const maxDisp = (a: Field): number => {
  let m = 0;
  for (let k = 0; k < a.dx.length; k++) m = Math.max(m, Math.hypot(a.dx[k], a.dy[k]));
  return m;
};
/** Cartes du corps de la spec (§4.3, PE × 0.8). */
const CHIPS: FxBody[] = [
  { waist: 26, hips: 13, thighs: 11, arms: 11, legs: 18 },
  { waist: 36, hips: 36, breasts: 24, legs: 12 },
  { waist: 28, hips: -12, belly: 24, thighs: 24, arms: 24, shoulders: 8, legs: 20 },
];
const POSES: PoseKind[] = ["front", "side", "back", "chestUp", "small", "attached"];

describe("corps : remappage monotone (jamais de pli le long d'une tranche)", () => {
  for (const body of [{ waist: 100 }, { waist: -100 }, { hips: 100 }, { hips: -100 }, { belly: 100, breasts: -60 }, { shoulders: 100 }]) {
    it(`face, ${JSON.stringify(body)} : x ↦ x + D(x)·p croissant à travers chaque tranche`, () => {
      const snap = syntheticBody("front"), f = bodyField(snap, body);
      const T = Math.hypot(snap.Hc[0] - snap.S[0], snap.Hc[1] - snap.S[1]);
      const ax = (snap.Hc[0] - snap.S[0]) / T, ay = (snap.Hc[1] - snap.S[1]) / T, px = ay, py = -ax;
      const s = [0, 0];
      let moved = false;
      for (let i = 2; i < TOR_N - 2; i++) {
        const t = -0.25 + i * 0.025, cx = snap.S[0] + ax * t * T, cy = snap.S[1] + ay * t * T;
        let prev = -Infinity;
        for (let v = -340; v <= 340; v += 1) {
          const x = cx + px * v, y = cy + py * v;
          if (x < 0 || x > SYN_W || y < 0 || y > SYN_H) continue;
          f.sample(x, y, s);
          const src = v + s[0] * px + s[1] * py;
          if (Math.abs(s[0]) + Math.abs(s[1]) > 0.05) moved = true;
          assert.ok(src >= prev - 1e-3, `pli à la tranche ${i}, v = ${v}`);
          prev = src;
        }
      }
      assert.ok(moved, "le curseur déplace quelque chose");
    });
  }

  it("la taille affine les deux bords, rien ne bouge au-delà de la marge, la poitrine ne bouge pas", () => {
    const snap = syntheticBody("front"), f = bodyField(snap, { waist: 100 });
    const yw = snap.S[1] + 0.6875 * snap.T, xc = snap.S[0], e = 88;
    const s = [0, 0];
    assert.ok(f.sample(xc + e, yw, s)[0] > 4, "bord droit : regarde vers l'extérieur");
    assert.ok(f.sample(xc - e, yw, s)[0] < -4, "bord gauche : regarde vers l'extérieur");
    assert.ok(Math.abs(f.sample(xc + 260, yw, s)[0]) < 1e-6, "au-delà de la marge");
    assert.ok(Math.abs(f.sample(xc + 116, snap.S[1] + 0.05 * snap.T, s)[0]) < 0.5, "poitrine");
  });
});

describe("tranches : évaluations préparées = sliceSrc au bit près", () => {
  it("SlicePrep (torse) et sliceSrcFree (membres) donnent exactement sliceSrc", () => {
    let x = 12345;
    const rnd = (): number => { x = (x * 1103515245 + 12345) >>> 0; return x / 4294967296; };
    const prep = new SlicePrep();
    for (let n = 0; n < 4000; n++) {
      const e = rnd() * 150, g = e + (rnd() < 0.5 ? 0 : rnd() * 10), o = g + rnd() * 50, a = rnd() < 0.3 ? 0 : rnd() < 0.5 ? 1 : rnd() * 0.2;
      const m = (rnd() < 0.5 ? o : e) + rnd() * 120, d = (rnd() - 0.5) * 40, cap = 0.2 + 0.25 * rnd();
      prep.set(e, g, o, a, m, d, cap);
      for (let k = 0; k < 6; k++) {
        const av = rnd() * (m + 20);
        assert.equal(prep.src(av), sliceSrc(e, g, o, a, m, d, av, cap));
        assert.equal(sliceSrcFree(e, m, d, av, cap), sliceSrc(e, 0, 0, 0, m, d, av, cap));
      }
    }
  });
});

describe("corps : vue de dos", () => {
  it("de dos, poitrine et ventre ne font rien", () => {
    assert.equal(bodyField(syntheticBody("back"), { breasts: 100, belly: 100 }).used(), false);
    assert.equal(bodyField(syntheticBody("back"), { breasts: -100, belly: -100 }).used(), false);
  });
  it("de côté avec le dos tourné (tête par-dessus l'épaule) : rien non plus", () => {
    const snap = syntheticBody("side", { views: { back: 1 } });
    assert.equal(bodyField(snap, { breasts: 100, belly: 100 }).used(), false);
  });
  it("la taille et les hanches marchent de dos", () => {
    assert.ok(maxDisp(bodyField(syntheticBody("back"), { waist: 100, hips: 100 })) > 3);
  });
});

describe("corps : continuité (pas de saut d'une image à l'autre)", () => {
  for (const kind of POSES) {
    it(`${kind} : bords e + 0.1 V → |ΔD| ≤ 0.5 V (12 jeux de curseurs + cartes)`, () => {
      for (const body of [...PARITY_SLIDERS, ...CHIPS]) {
        const a = bodyField(syntheticBody(kind), body), b = bodyField(syntheticBody(kind, { ePlus: 0.1 }), body);
        const d = maxDiff(a, b);
        assert.ok(d <= 0.5, `${JSON.stringify(body)} : ${d} V`);
      }
    });
    // Les cartes : ≤ 0.05 V (spec). Curseurs à ± 100 : un fondu linéaire entre deux vues change le
    // champ d'environ 1 % de l'effet d'arrivée par 0.01 de poids — borne de Lipschitz 15 V par unité
    // (≈ 1.25 × le plus grand déplacement d'un curseur à ± 100 sur ces silhouettes), sans saut.
    it(`${kind} : un poids de vue ± 0.01 → ≤ 0.05 V (cartes) et ≤ 0.15 V (± 100)`, () => {
      const snap0 = syntheticBody(kind);
      const moves: [keyof BodySnapshot["views"], number][] = [["side", 0.01], ["side", -0.01], ["back", 0.01], ["back", -0.01], ["facing", 0.01], ["facing", -0.01], ["partial", 0.01], ["partial", -0.01]];
      for (const [body, tol] of [...CHIPS.map((c) => [c, 0.05] as const), ...PARITY_SLIDERS.map((c) => [c, 0.15] as const)]) {
        const base = bodyField(snap0, body);
        for (const [key, dv] of moves) {
          const v = snap0.views[key] + dv;
          if (v < (key === "facing" ? -1 : 0) || v > 1) continue;
          const opts: BodyOpts = { views: { [key]: v } };
          const d = maxDiff(base, bodyField(syntheticBody(kind, opts), body));
          assert.ok(d <= tol, `${JSON.stringify(body)} ${key}${dv > 0 ? "+" : "−"} : ${d} V`);
        }
      }
    });
  }

  it("gate → 0 : le champ s'éteint en douceur (proportionnel)", () => {
    const body = { waist: 60, hips: 40, arms: 30 };
    const full = maxDisp(bodyField(syntheticBody("front"), body));
    const half = maxDisp(bodyField(syntheticBody("front", { gate: 0.5 }), body));
    const none = bodyField(syntheticBody("front", { gate: 0 }), body);
    assert.ok(half > 0.3 * full && half < 0.7 * full, `${half} vs ${full}`);
    assert.equal(none.used(), false);
  });
});

describe("corps : protection du fond", () => {
  it("protect = 0 donne exactement le comportement par défaut (PE)", () => {
    const snap = syntheticBody("front");
    for (const body of PARITY_SLIDERS) assert.equal(maxDiff(bodyField(snap, body), bodyField(snap, body, 0)), 0);
  });
  it("protect > 0 : élargir déplace moins le bord (plafond plus bas), le fond bouge moins par pixel", () => {
    const snap = syntheticBody("attached", { lineX: 620 });
    const a = bodyField(snap, { hips: 100 }), b = bodyField(snap, { hips: 100 }, 100);
    assert.ok(maxDisp(b) <= maxDisp(a) + 1e-6, `${maxDisp(b)} > ${maxDisp(a)}`);
    // La marge élargie étale la compression : le gradient maximal du fond baisse.
    assert.ok(b.metrics().minDet >= a.metrics().minDet - 1e-6, `${b.metrics().minDet} < ${a.metrics().minDet}`);
    // Jamais au-delà d'une ligne droite du fond.
    const s = [0, 0];
    for (let y = 0; y < SYN_H; y += 8) assert.ok(Math.abs(b.sample(622, y, s)[0]) < 1e-6, `la ligne x = 620 bouge en y = ${y}`);
  });
  it("protect est continu (pas de saut à p = 0+)", () => {
    const snap = syntheticBody("front", { lineX: 600 });
    const d = maxDiff(bodyField(snap, { waist: 60, hips: 40 }, 0), bodyField(snap, { waist: 60, hips: 40 }, 1));
    assert.ok(d < 0.2, `${d}`);
  });
});

describe("corps : buste seul (selfie, hanches hors cadre)", () => {
  const snap = syntheticBody("chestUp");
  it("l'instantané est partiel", () => {
    assert.equal(snap.views.partial, 1);
    assert.equal(snap.views.legL + snap.views.legR, 0);
  });
  for (const body of [{ breasts: 100 }, { breasts: -100 }, { shoulders: 100 }, { shoulders: -100 }, { arms: 100 }, { arms: -100 }]) {
    it(`${JSON.stringify(body)} déplace quelque chose`, () => assert.ok(maxDisp(bodyField(snap, body)) > 0.5));
  }
  for (const body of [{ thighs: 100 }, { thighs: -100 }]) {
    it(`${JSON.stringify(body)} ne fait rien`, () => assert.equal(bodyField(snap, body).used(), false));
  }
  for (const body of [{ legs: 100 }, { legs: -100 }]) {
    it(`${JSON.stringify(body)} : pas de table des lignes`, () => assert.equal(legsRowMap(body, snap, SYN_W, SYN_H), null));
  }
});
