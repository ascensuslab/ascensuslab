// Retouch (fx) — garde-fous anti-plis (warp/guard.ts, build.ts, plan.ts) : la borne en forme
// fermée égale la dichotomie, l'enveloppe ne dépasse jamais la borne brute, et des curseurs
// aléatoires à ± 100 (corps + visage + jambes) gardent le composé sans pli (det ≥ 0.5,
// |cisaillement| ≤ 0.45), aux gains instantanés comme aux gains du plan.
// Lancement : npx tsx --test lib/video-editor/v2/fx/__tests__/guard.test.ts
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { COMPOSITE_STEPS, detGainBound, fieldGainBound, gainEnvelope, rowGainBound, minRowSlope } from "../warp/guard";
import { buildSample, rawGains, rawGroups } from "../warp/build";
import { computePlan } from "../warp/plan";
import { fieldMetrics } from "../warp/index";
import { Field, gridMetrics } from "../warp/field";
import { FOLD, FX_BODY_KEYS, FX_FACE_KEYS, mulberry32, type ClipFx, type FxAnalysis } from "../types";
import { SYN_H, SYN_W, syntheticAnalysis, syntheticBody, syntheticFace, type PoseKind } from "./fixtures/synthetic";

const detAt = (a: number, b: number, c: number, d: number, g: number): number => (1 + g * a) * (1 + g * d) - g * g * b * c;

describe("borne de gain en forme fermée", () => {
  it("égale la dichotomie à 1e-4 près (jacobiens aléatoires)", () => {
    const rnd = mulberry32(7);
    let checked = 0;
    for (let n = 0; n < 4000; n++) {
      const a = (rnd() - 0.5) * 4, b = (rnd() - 0.5) * 4, c = (rnd() - 0.5) * 4, d = (rnd() - 0.5) * 4;
      for (const detMin of [FOLD.detMinBody, FOLD.detMinFace, FOLD.detMinComposite]) {
        const g = detGainBound(a + d, a * d - b * c, detMin);
        // Dichotomie : premier g > 0 où det(I + gG) atteint detMin (balayage puis bissection).
        let lo = 0, hi = NaN;
        for (let x = 1e-3; x <= 10; x += 1e-3) { if (detAt(a, b, c, d, x) <= detMin) { hi = x; break; } lo = x; }
        if (Number.isNaN(hi)) { assert.ok(!(g < 10 - 1e-3), `racine manquée : ${g}`); continue; }
        for (let it = 0; it < 60; it++) { const m = (lo + hi) / 2; if (detAt(a, b, c, d, m) <= detMin) hi = m; else lo = m; }
        assert.ok(Math.abs(g - (lo + hi) / 2) <= 1e-4, `(${a}, ${b}, ${c}, ${d}) detMin ${detMin} : ${g} ≠ ${(lo + hi) / 2}`);
        checked++;
      }
    }
    assert.ok(checked > 3000);
  });

  it("borne d'un champ entier = plus grand g qui tient det et cisaillement (dichotomie)", () => {
    const rnd = mulberry32(11);
    for (let n = 0; n < 12; n++) {
      const f = new Field(200, 200, 50);
      for (let k = 0; k < 6; k++) {
        const x = 30 + rnd() * 140, y = 30 + rnd() * 140;
        if (rnd() < 0.5) f.push(x, y, (rnd() - 0.5) * 60, (rnd() - 0.5) * 60, 20 + rnd() * 40, 1);
        else f.scale([x, y], 20 + rnd() * 40, (rnd() - 0.5) * 1.6);
      }
      const ok = (g: number): boolean => {
        const m = gridMetrics(Float32Array.from(f.dx, (v) => v * g), Float32Array.from(f.dy, (v) => v * g), f.gw, f.gh, f.cell);
        return m.minDet >= FOLD.detMinBody - 1e-6 && m.maxShear <= FOLD.shearMaxBody + 1e-6; // champ mis à l'échelle en float32
      };
      const g = fieldGainBound(f.dx, f.dy, f.gw, f.gh, f.cell, FOLD.detMinBody, FOLD.shearMaxBody);
      assert.ok(ok(g), `la borne ${g} tient`);
      if (g < 1) {
        let lo = 0, hi = 1;
        for (let it = 0; it < 50; it++) { const m = (lo + hi) / 2; if (ok(m)) lo = m; else hi = m; }
        assert.ok(Math.abs(g - lo) <= 1e-4, `${g} ≠ ${lo}`);
      }
      // Tout gain plus petit est sûr aussi.
      for (const t of [0.25, 0.5, 0.75]) assert.ok(ok(g * t));
    }
  });

  it("lignes : 1 + g·row′ ≥ 0.8", () => {
    const lut = new Float32Array(2048);
    for (let o = 0; o < 2048; o++) lut[o] = -0.08 * Math.sin((Math.PI * o) / 2047) ** 2;
    const g = rowGainBound(lut);
    assert.ok(g < 1 && g > 0);
    assert.ok(1 + g * minRowSlope(lut) >= FOLD.rowDerivMin - 1e-9);
    assert.equal(rowGainBound(new Float32Array(2048)), 1);
  });
});

describe("enveloppe temporelle : g̃ ≤ g partout, sans saut, par plan", () => {
  it("séries aléatoires (avec coupes) : g̃ ≤ g et 0 ≤ g̃", () => {
    const rnd = mulberry32(3);
    for (let n = 0; n < 200; n++) {
      const len = 5 + Math.floor(rnd() * 300), g = new Float32Array(len);
      for (let k = 0; k < len; k++) g[k] = rnd() < 0.85 ? 1 - 0.2 * rnd() : rnd();
      const shots = [{ k0: 0 }, { k0: Math.floor(rnd() * len) }, { k0: Math.floor(rnd() * len) }];
      const e = gainEnvelope(g, shots);
      for (let k = 0; k < len; k++) assert.ok(e[k] <= g[k] && e[k] >= 0, `k ${k} : ${e[k]} > ${g[k]}`);
    }
  });
  it("un pli à venir baisse la force en douceur avant (≤ 0.3 s), sans marche", () => {
    const g = new Float32Array(120).fill(1);
    for (let k = 60; k < 120; k++) g[k] = 0.4;
    const e = gainEnvelope(g, []);
    assert.equal(e[40], 1);
    assert.ok(e[55] < 1 && e[55] > 0.4, "commence à baisser avant");
    assert.ok(Math.abs(e[60] - 0.4) < 1e-6, "atteint la borne à temps");
    let step = 0;
    for (let k = 1; k < 120; k++) step = Math.max(step, Math.abs(e[k] - e[k - 1]));
    assert.ok(step < 0.6 * 0.2, `plus grande marche ${step}`);
  });
  it("ne traverse jamais une coupe", () => {
    const g = new Float32Array(100).fill(1);
    g[52] = 0.1;
    const e = gainEnvelope(g, [{ k0: 0 }, { k0: 50 }]);
    for (let k = 0; k < 50; k++) assert.equal(e[k], 1);
    assert.ok(e[50] <= 0.1 + 1e-6);
  });
  it("paliers du gain composé : {1, 0.9, …, 0} en float32", () => {
    assert.equal(COMPOSITE_STEPS.length, 11);
    assert.equal(COMPOSITE_STEPS[0], 1);
    assert.equal(COMPOSITE_STEPS[10], 0);
    assert.equal(COMPOSITE_STEPS[1], Math.fround(0.9));
  });
});

/* ─────────────── composé : curseurs aléatoires à ± 100 ─────────────── */

const POSES: PoseKind[] = ["front", "side", "back", "chestUp", "small", "attached"];
/** Visage posé sur la tête de la silhouette. */
function faceOnHead(kind: PoseKind, yaw = 0): ReturnType<typeof syntheticFace> {
  const b = syntheticBody(kind), h = b.head!;
  return syntheticFace({ cx: h.c[0], cy: h.c[1] - 0.15 * h.r, iod: 0.62 * h.r, yaw });
}
function randomFx(rnd: () => number): ClipFx {
  const body: Record<string, number> = {}, face: Record<string, number> = {};
  for (const k of FX_BODY_KEYS) if (rnd() < 0.55) body[k] = rnd() < 0.5 ? 100 : -100;
  for (const k of FX_FACE_KEYS) if (rnd() < 0.55) face[k] = rnd() < 0.5 ? 100 : -100;
  if (rnd() < 0.3) body.protect = Math.round(rnd() * 100);
  return { body, face };
}
const assertBounds = (m: { minDet: number; maxShear: number }, what: string): void => {
  assert.ok(m.minDet >= FOLD.detMinComposite, `${what} : minDet ${m.minDet}`);
  assert.ok(m.maxShear <= FOLD.shearMaxComposite, `${what} : cisaillement ${m.maxShear}`);
};

describe("composé : aucun pli à ± 100 (gains instantanés)", () => {
  for (const kind of POSES) {
    it(`${kind} : 20 combinaisons aléatoires corps + visage + lignes`, () => {
      const rnd = mulberry32(100 + POSES.indexOf(kind));
      const an = syntheticAnalysis({ n: 1, rate: 30, id: `body:guard-${kind}`, body: () => syntheticBody(kind), face: () => faceOnHead(kind) });
      let cut = 0;
      for (let n = 0; n < 20; n++) {
        const fx = randomFx(rnd), g = rawGains(an, 0, fx), p = buildSample(an, 0, fx, g);
        for (const x of [g.body, g.face, g.rows, g.composite]) assert.ok(x >= 0 && x <= 1);
        assertBounds(p.metrics, `${kind} ${JSON.stringify(fx)}`);
        // Les métriques recalculées depuis les produits (uv, comme le shader) disent la même chose.
        assertBounds(fieldMetrics(p, an.header.space), `${kind} (produits)`);
        if (g.composite < 1) cut++;
      }
      assert.ok(cut < 20, "le gain composé ne coupe pas tout");
    });
  }

  it("cartes de la spec (snatched, curvy, slim, v-face) : gains ≈ 1, aucun pli", () => {
    const cards: ClipFx[] = [
      { body: { waist: 24, hips: 12, thighs: 10, arms: 10, legs: 16 } },
      { body: { waist: 34, hips: 34, breasts: 22, legs: 10 } },
      { body: { waist: 26, hips: -10, belly: 22, thighs: 22, arms: 22, shoulders: 6, legs: 18 } },
      { face: { width: 18, jaw: 25, chin: 8, eyes: 8 } },
    ];
    for (const kind of POSES) {
      const an = syntheticAnalysis({ n: 1, rate: 30, id: `body:cards-${kind}`, body: () => syntheticBody(kind), face: () => faceOnHead(kind) });
      for (const fx of cards) {
        const g = rawGains(an, 0, fx), p = buildSample(an, 0, fx, g);
        assertBounds(p.metrics, `${kind} ${JSON.stringify(fx)}`);
        assert.ok(g.body > 0.99 && g.face > 0.99 && g.rows > 0.99 && g.composite === 1, `${kind} ${JSON.stringify(fx)} : gains ${JSON.stringify(g)}`);
      }
    }
  });

  it("chaque curseur seul à ± 100 sur chaque silhouette", () => {
    for (const kind of POSES) {
      const an = syntheticAnalysis({ n: 1, rate: 30, id: `body:single-${kind}`, body: () => syntheticBody(kind), face: () => faceOnHead(kind, 0.3) });
      for (const k of [...FX_BODY_KEYS.map((x) => ["body", x]), ...FX_FACE_KEYS.map((x) => ["face", x])]) {
        for (const v of [100, -100]) {
          const fx: ClipFx = { [k[0]]: { [k[1]]: v } };
          const p = buildSample(an, 0, fx, rawGains(an, 0, fx));
          assertBounds(p.metrics, `${kind} ${k.join(".")} ${v}`);
        }
      }
    }
  });
});

describe("composé : aucun pli aux gains du plan (échantillons d'une vidéo qui bouge)", () => {
  it("3 silhouettes × 4 combinaisons aléatoires, 18 échantillons chacune", async () => {
    const rnd = mulberry32(42);
    for (const kind of ["front", "side", "attached"] as PoseKind[]) {
      const an: FxAnalysis = syntheticAnalysis({
        n: 18, rate: 30, id: `body:plan-${kind}`, shotStarts: [11],
        body: (k) => syntheticBody(kind, { cx: SYN_W / 2 + 6 * Math.sin(k / 3), dy: 3 * Math.cos(k / 2), ePlus: 0.6 * Math.sin(k), k, t: k / 30 }),
        face: (k) => { const f = faceOnHead(kind, 0.2 * Math.sin(k / 4)); return { ...f, k, t: k / 30 }; },
      });
      for (let n = 0; n < 4; n++) {
        const fx = randomFx(rnd), plan = await computePlan(an, fx);
        for (let k = 0; k < an.n; k++) {
          const raw = rawGains(an, k, fx);
          const g = { body: plan.gains.body[k], rows: plan.gains.rows[k], face: plan.gains.face[k], composite: plan.gains.composite[k] };
          assert.ok(g.body <= raw.body && g.face <= raw.face && g.rows <= raw.rows, `k ${k} : enveloppe au-dessus de la borne brute`);
          assertBounds(buildSample(an, k, fx, g).metrics, `${kind} k ${k} ${JSON.stringify(fx)}`);
        }
      }
    }
  });
});

describe("groupes bruts", () => {
  it("niveau visage : seul le visage bouge (pas de corps ni de lignes)", () => {
    const an = syntheticAnalysis({ n: 1, level: "face", id: "face:only", face: () => syntheticFace() });
    const raw = rawGroups(an, 0, { body: { waist: 100, legs: 100 }, face: { jaw: 50 } });
    assert.equal(raw.body, null); assert.equal(raw.row, null); assert.ok(raw.face);
    assert.equal(raw.W, SYN_W); assert.equal(raw.H, SYN_H);
  });
  it("retouche en pause (on: false) : rien", () => {
    const an = syntheticAnalysis({ n: 1, id: "body:off", body: () => syntheticBody("front"), face: () => syntheticFace() });
    const p = buildSample(an, 0, { on: false, body: { waist: 100 } }, { body: 1, rows: 1, face: 1, composite: 1 });
    assert.equal(p.field, null); assert.equal(p.row, null);
  });
});
