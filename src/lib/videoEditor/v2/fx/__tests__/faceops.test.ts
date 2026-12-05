// Retouch (fx) — remodelage du visage (warp/faceops.ts) : sens de chaque curseur, effet
// identique (en unités IOD) quel que soit la taille du visage, gate 0 = rien, côté lointain
// atténué quand le visage est tourné, aucun pli à ± 100.
// Lancement : npx tsx --test lib/video-editor/v2/fx/__tests__/faceops.test.ts
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Field } from "../warp/field";
import { applyFace, faceFrame } from "../warp/faceops";
import { FOLD, type FaceSnapshot, type FxFace } from "../types";
import { SYN_H, SYN_W, syntheticFace } from "./fixtures/synthetic";

const faceField = (snap: FaceSnapshot, face: FxFace): Field => {
  const f = new Field(SYN_W, SYN_H);
  applyFace(f, face, snap);
  return f;
};
const dot = (a: number[], b: readonly number[]): number => a[0] * b[0] + a[1] * b[1];

describe("visage : chaque curseur va dans le sens documenté", () => {
  const snap = syntheticFace({ iod: 80, cy: 460 }), F = faceFrame(snap)!;
  const { u, v, iod, c } = F;
  const at = (q: readonly number[], face: FxFace): number[] => faceField(snap, face).sample(q[0], q[1]);
  const add = (p: readonly number[], a: number, b: number): [number, number] => [p[0] + iod * (a * u[0] + b * v[0]), p[1] + iod * (a * u[1] + b * v[1])];
  const cases: [string, keyof FxFace, [number, number], (d: number[], q: [number, number]) => number][] = [
    // Yeux + : le point regarde vers le centre de l'œil (agrandit).
    ["yeux", "eyes", add(F.irisR, 0.15, 0), (d, q) => -dot(d, [q[0] - F.irisR[0], q[1] - F.irisR[1]])],
    // Nez + : regarde vers l'extérieur le long de u (affine).
    ["nez", "nose", add(F.pt(4), 0.2, 0), (d) => dot(d, u)],
    // Lèvres + : regarde vers le milieu de la bouche le long de v (épaissit).
    ["lèvres", "lips", add(F.pt(14), 0, 0.08), (d) => -dot(d, v)],
    // Menton + : le contenu descend, le point regarde vers le haut (−v).
    ["menton", "chin", F.pt(152), (d) => -dot(d, v)],
    // Front + : le haut du front descend, le point regarde vers le haut.
    ["front", "forehead", F.pt(10), (d) => -dot(d, v)],
    // Largeur + : regarde vers l'extérieur le long de u (affine).
    ["largeur", "width", add(c, 0.55, 0.9), (d) => dot(d, u)],
    // Mâchoire + : côté gauche de l'image (qu < 0), regarde vers l'extérieur (−u).
    ["mâchoire", "jaw", F.pt(58), (d) => -dot(d, u)],
  ];
  for (const [name, key, q, sense] of cases) {
    it(`${name} : + dans le sens documenté, − à l'opposé`, () => {
      const plus = sense(at(q, { [key]: 100 }), q), minus = sense(at(q, { [key]: -100 }), q);
      assert.ok(plus > 0.05, `${name} + : ${plus}`);
      assert.ok(minus < -0.03, `${name} − : ${minus}`);
    });
  }
  it("mâchoire + : le côté droit de l'image regarde vers +u (symétrique)", () => {
    const q = F.pt(288);
    assert.ok(dot(at(q, { jaw: 100 }), u) > 0.05);
  });
});

describe("visage : effet identique en unités IOD (près / loin)", () => {
  const A = syntheticFace({ iod: 48, cx: 330, cy: 420 }), B = syntheticFace({ iod: 96, cx: 380, cy: 520 });
  const FA = faceFrame(A)!, FB = faceFrame(B)!;
  for (const key of ["width", "jaw", "chin", "eyes", "nose", "lips", "forehead"] as (keyof FxFace)[]) {
    it(`${key} à 70`, () => {
      const fa = faceField(A, { [key]: 70 }), fb = faceField(B, { [key]: 70 });
      let worst = 0, peak = 0;
      for (let a = -1.6; a <= 1.6; a += 0.1) for (let b = -1.6; b <= 2.6; b += 0.1) {
        const qa = [FA.c[0] + FA.iod * (a * FA.u[0] + b * FA.v[0]), FA.c[1] + FA.iod * (a * FA.u[1] + b * FA.v[1])];
        const qb = [FB.c[0] + FB.iod * (a * FB.u[0] + b * FB.v[0]), FB.c[1] + FB.iod * (a * FB.u[1] + b * FB.v[1])];
        const da = fa.sample(qa[0], qa[1]), db = fb.sample(qb[0], qb[1]);
        worst = Math.max(worst, Math.hypot(da[0] / FA.iod - db[0] / FB.iod, da[1] / FA.iod - db[1] / FB.iod));
        peak = Math.max(peak, Math.hypot(db[0], db[1]) / FB.iod);
      }
      assert.ok(peak > 0.002, `${key} bouge`);
      // Seule différence : la grille (4 V) échantillonne le petit visage plus grossièrement.
      assert.ok(worst <= 0.12 * peak, `${key} : écart ${worst} IOD pour un pic de ${peak}`);
    });
  }
});

describe("visage : gate, côté lointain, plis", () => {
  it("gate 0 : rien ne bouge ; gate 0.5 : à peu près la moitié", () => {
    const off = new Field(SYN_W, SYN_H);
    assert.equal(applyFace(off, { width: 100, jaw: 100, eyes: 100 }, syntheticFace({ gate: 0 })), false);
    assert.equal(off.used(), false);
    const full = faceField(syntheticFace(), { jaw: 60 }).metrics().maxDispV, half = faceField(syntheticFace({ gate: 0.5 }), { jaw: 60 }).metrics().maxDispV;
    assert.ok(half > 0.4 * full && half < 0.6 * full, `${half} vs ${full}`);
  });

  it("visage tourné : le côté lointain (vers où pointe le nez) est atténué", () => {
    // Largeur : points symétriques de l'ellipse.
    const width = (yaw: number): number => {
      const s = syntheticFace({ iod: 80, yaw }), F = faceFrame(s)!, f = faceField(s, { width: 100 });
      const q = (a: number): number[] => [F.c[0] + F.iod * (a * F.u[0] + 0.9 * F.v[0]), F.c[1] + F.iod * (a * F.u[1] + 0.9 * F.v[1])];
      const far = q(0.7), near = q(-0.7), dF = f.sample(far[0], far[1]), dN = f.sample(near[0], near[1]);
      return Math.hypot(dF[0], dF[1]) / Math.hypot(dN[0], dN[1]);
    };
    assert.ok(Math.abs(width(0) - 1) < 0.05, `largeur de face : symétrique (${width(0)})`);
    assert.ok(width(Math.PI / 6) < 0.8, `largeur tournée de 30° : ${width(Math.PI / 6)}`);
    assert.ok(width(-Math.PI / 6) > 1.25, `largeur tournée de −30° : l'autre côté (${width(-Math.PI / 6)})`);
    // Mâchoire : points du maillage symétriques (58 à gauche de l'image, 288 à droite), déplacement
    // rapporté à la distance à la ligne médiane (la perspective rapproche déjà le côté lointain).
    const jaw = (yaw: number): number => {
      const s = syntheticFace({ iod: 80, yaw }), F = faceFrame(s)!, f = faceField(s, { jaw: 100 });
      const rel = (m: number): number => {
        const p = F.pt(m), d = f.sample(p[0], p[1]), qu = Math.abs((p[0] - F.c[0]) * F.u[0] + (p[1] - F.c[1]) * F.u[1]);
        return Math.hypot(d[0], d[1]) / qu;
      };
      return rel(288) / rel(58);
    };
    assert.ok(Math.abs(jaw(0) - 1) < 0.05, `mâchoire de face : symétrique (${jaw(0)})`);
    assert.ok(jaw(Math.PI / 6) < 0.8, `mâchoire tournée de 30° : ${jaw(Math.PI / 6)}`);
    assert.ok(jaw(-Math.PI / 6) > 1.25, `mâchoire tournée de −30° : ${jaw(-Math.PI / 6)}`);
  });

  it("aucun pli du visage seul à ± 100 (borne du groupe visage tenue sans gain)", () => {
    const keys = ["width", "jaw", "chin", "eyes", "nose", "lips", "forehead"] as (keyof FxFace)[];
    for (const sgn of [1, -1]) {
      for (const key of keys) {
        const m = faceField(syntheticFace({ iod: 90 }), { [key]: 100 * sgn }).metrics();
        assert.ok(m.minDet >= FOLD.detMinFace && m.maxShear <= FOLD.shearMaxFace, `${key} ${sgn > 0 ? "+" : "−"}100 : det ${m.minDet}, cis. ${m.maxShear}`);
      }
    }
  });

  it("sans iris valables : rien", () => {
    const s = syntheticFace();
    const bad = { ...s, pts: new Float32Array(s.pts.length) };
    assert.equal(faceFrame(bad), null);
    assert.equal(applyFace(new Field(SYN_W, SYN_H), { width: 100 }, bad), false);
  });
});
