// Retouch (fx) — champ de déformation (warp/field.ts) : sémantique de composition, outils
// portés de l'éditeur photo, oracle untangle sur la dent de scie de PE, unités de packed().
// Lancement : npx tsx --test lib/video-editor/v2/fx/__tests__/field.test.ts
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Field, falloff, gridMetrics } from "../warp/field";
import { FIELD_RES_V, V_LONG } from "../types";

const close = (a: number, b: number, tol: number, msg?: string): void => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ""} ${a} ≠ ${b} (±${tol})`);

describe("Field : grille et unités", () => {
  it("cellule = V_LONG/FIELD_RES_V = 4 V, nœuds jusqu'au bord compris", () => {
    const f = new Field(720, 1280);
    assert.equal(f.cell, V_LONG / FIELD_RES_V);
    assert.equal(f.cell, 4);
    assert.equal(f.gw, Math.ceil(720 / 4) + 1);
    assert.equal(f.gh, Math.ceil(1280 / 4) + 1);
    const p = new Field(720, 1280, 400);
    assert.equal(p.cell, 3.2);
  });

  it("packed() : déplacement en uv (dx/W, dy/H), entrelacé par nœud", () => {
    const f = new Field(720, 1280);
    const k = 37 * f.gw + 21;
    f.dx[k] = 7.2; f.dy[k] = -12.8;
    const u = f.packed();
    assert.equal(u.length, 2 * f.gw * f.gh);
    close(u[2 * k], 0.01, 1e-7); close(u[2 * k + 1], -0.01, 1e-7);
    assert.equal(u[2 * k + 2], 0);
  });

  it("falloff : (1 − t²)², nul à partir de 1", () => {
    assert.equal(falloff(0), 1);
    close(falloff(0.5), 0.5625, 1e-12);
    assert.equal(falloff(1), 0);
    assert.equal(falloff(2), 0);
  });
});

describe("Field : composition (apply)", () => {
  it("D_new(q) = D_old(q + o) + o, avec D_old interpolé bilinéairement", () => {
    const f = new Field(1000, 1000, 400);
    f.push(500, 500, 40, 0, 100, 1);
    const old = new Field(1000, 1000, 400);
    old.dx.set(f.dx); old.dy.set(f.dy);
    const o = [6.3, -2.1];
    f.apply(400, 400, 600, 600, 8, (qx, qy, out) => { out[0] = o[0]; out[1] = o[1]; return true; });
    const s = [0, 0];
    let worst = 0;
    for (let j = 0; j < f.gh; j++) for (let i = 0; i < f.gw; i++) {
      const k = j * f.gw + i, qx = i * f.cell, qy = j * f.cell;
      const inBox = i >= Math.floor(400 / f.cell) && i <= Math.ceil(600 / f.cell) && j >= Math.floor(400 / f.cell) && j <= Math.ceil(600 / f.cell);
      if (inBox) { old.sample(qx + o[0], qy + o[1], s); worst = Math.max(worst, Math.abs(f.dx[k] - (s[0] + o[0])), Math.abs(f.dy[k] - (s[1] + o[1]))); }
      else worst = Math.max(worst, Math.abs(f.dx[k] - old.dx[k]), Math.abs(f.dy[k] - old.dy[k]));
    }
    assert.ok(worst < 1e-4, `écart ${worst}`);
  });

  it("pousser déplace le contenu le long du geste ; restaurer le ramène", () => {
    const f = new Field(1000, 1000, 400);
    f.push(500, 500, 40, 0, 100, 1);
    const v = f.sample(540, 500)[0];
    assert.ok(v < -25 && v > -45, `regarde en arrière ≈ −40 : ${v}`);
    for (let i = 0; i < 4; i++) f.restore(500, 500, 150, 1);
    assert.ok(Math.abs(f.sample(540, 500)[0]) < 5);
  });

  it("échelle : a > 0 agrandit (regarde vers le centre) ; une zone protégée ne bouge pas", () => {
    const g = new Field(1000, 1000, 400);
    g.scale([500, 500], 120, 0.3);
    assert.ok(g.sample(550, 500)[0] < -5);
    const h = new Field(1000, 1000, 400);
    h.protect(500, 500, 200, 1);
    h.push(500, 500, 40, 0, 100, 1);
    assert.ok(Math.abs(h.sample(500, 500)[0]) < 1e-6);
    assert.ok(h.anyProtect());
  });

  it("squeeze : resserre vers l'axe, rien ne bouge au loin", () => {
    const q = new Field(1000, 1000, 400);
    q.squeeze([500, 500], [0, 1], 50, 100, 100, 0.1);
    assert.ok(q.sample(600, 500)[0] > 5 && q.sample(400, 500)[0] < -5);
    assert.ok(Math.abs(q.sample(900, 500)[0]) < 1e-6);
  });

  it("scale2 : anisotrope dans un repère tourné (seulement le long de u si av = 0)", () => {
    const f = new Field(1000, 1000, 400);
    const u: [number, number] = [Math.SQRT1_2, Math.SQRT1_2];
    f.scale2([500, 500], u, 150, 80, -0.1, 0);
    // Point sur l'axe u : le déplacement est parallèle à u et regarde vers l'extérieur (rétrécit).
    const d = f.sample(500 + 50 * u[0], 500 + 50 * u[1]);
    assert.ok(d[0] * u[0] + d[1] * u[1] > 1, "regarde vers l'extérieur le long de u");
    close(-d[0] * u[1] + d[1] * u[0], 0, 0.05, "rien le long de u⊥");
    // Point sur l'axe u⊥ : ne bouge (presque) pas.
    const e = f.sample(500 - 40 * u[1], 500 + 40 * u[0]);
    assert.ok(Math.hypot(e[0], e[1]) < 0.05);
    // Hors de l'ellipse : rien.
    const far = f.sample(500 + 200 * u[0], 500 + 200 * u[1]);
    assert.equal(Math.hypot(far[0], far[1]), 0);
  });
});

describe("Field : métriques, mélange, composition de champs", () => {
  it("metrics : identité, puis échelle uniforme connue", () => {
    const f = new Field(400, 400, 100);
    let m = f.metrics();
    assert.equal(m.minDet, 1); assert.equal(m.maxShear, 0); assert.equal(m.maxDispV, 0); assert.equal(m.minRowDeriv, 1);
    // D(q) = (−0.2·x, 0.1·y) : det = 0.8·1.1 = 0.88, cisaillement 0.
    for (let j = 0; j < f.gh; j++) for (let i = 0; i < f.gw; i++) { const k = j * f.gw + i; f.dx[k] = -0.2 * i * f.cell; f.dy[k] = 0.1 * j * f.cell; }
    m = f.metrics();
    close(m.minDet, 0.88, 1e-5); close(m.maxShear, 0, 1e-6);
    // Cisaillement : D = (0.3·y, 0).
    const s = new Field(400, 400, 100);
    for (let j = 0; j < s.gh; j++) for (let i = 0; i < s.gw; i++) s.dx[j * s.gw + i] = 0.3 * j * s.cell;
    close(s.metrics().maxShear, 0.3, 1e-5);
    close(gridMetrics(s.dx, s.dy, s.gw, s.gh, s.cell).minDet, 1, 1e-6);
  });

  it("lerpFrom : mélange linéaire nœud par nœud", () => {
    const a = new Field(200, 200, 50), b = new Field(200, 200, 50), c = new Field(200, 200, 50);
    a.push(100, 100, 10, 0, 50, 1); b.push(100, 100, 0, 10, 50, 1);
    c.lerpFrom(a, b, 0.25);
    const k = 25 * c.gw + 25;
    close(c.dx[k], a.dx[k] * 0.75 + b.dx[k] * 0.25, 1e-6);
    close(c.dy[k], a.dy[k] * 0.75 + b.dy[k] * 0.25, 1e-6);
  });

  it("composeWith : D(s) = gO·A(s) + gI·B(s + gO·A(s))", () => {
    const A = new Field(400, 400, 100), B = new Field(400, 400, 100);
    A.push(200, 200, 20, 0, 80, 1); B.scale([210, 200], 60, 0.2);
    const A0 = new Field(400, 400, 100); A0.dx.set(A.dx); A0.dy.set(A.dy);
    A.composeWith(B, 0.7, 0.5);
    const s = [0, 0];
    let worst = 0;
    for (let j = 0; j < A.gh; j++) for (let i = 0; i < A.gw; i++) {
      const k = j * A.gw + i, ox = 0.7 * A0.dx[k], oy = 0.7 * A0.dy[k];
      B.sample(i * A.cell + ox, j * A.cell + oy, s);
      worst = Math.max(worst, Math.abs(A.dx[k] - (ox + 0.5 * s[0])), Math.abs(A.dy[k] - (oy + 0.5 * s[1])));
    }
    assert.ok(worst < 1e-5, `écart ${worst}`);
  });
});

describe("untangle (oracle de test seulement)", () => {
  it("la dent de scie de PE sort sans pli ni cisaillement fort (minDet ≥ 0.5, |cis.| ≤ 0.45)", () => {
    const sf = new Field(1000, 1000, 400);
    for (let j = 100; j < 300; j++) for (let i = 100; i < 300; i++) sf.dx[j * sf.gw + i] = (j % 2 ? 1 : -1) * 3 * sf.cell;
    const before = sf.metrics();
    assert.ok(before.maxShear > 1, "la dent de scie cisaille fortement avant");
    const it = sf.untangle();
    assert.ok(it > 0 && it <= 40);
    const m = sf.metrics();
    assert.ok(m.minDet >= 0.5, `minDet ${m.minDet}`);
    assert.ok(m.maxShear <= 0.45, `cisaillement ${m.maxShear}`);
  });

  it("un champ sans pli reste tel quel", () => {
    const f = new Field(400, 400, 100);
    f.push(200, 200, 5, 0, 80, 1);
    const copy = Float32Array.from(f.dx);
    assert.equal(f.untangle(), 0);
    assert.deepEqual(f.dx, copy);
  });
});
