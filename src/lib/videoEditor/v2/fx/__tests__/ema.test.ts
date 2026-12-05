// Retouch (fx) — moyenne exponentielle des masques vivants (masks/ema.ts) : indépendante de
// la cadence, règles de remise à zéro, même image = pas de mise à jour, recalage par le
// mouvement du sujet.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { EMA_TAU, MaskEma, emaAlpha, warpPlanes } from "../masks/ema";

const plane = (w: number, h: number, v: number): { w: number; h: number; data: Uint8Array } => ({ w, h, data: new Uint8Array(4 * w * h).fill(v) });

describe("EMA des masques", () => {
  it("α indépendant de la cadence : 10 Hz et 30 Hz convergent vers la même valeur", () => {
    const a = new MaskEma(), b = new MaskEma();
    a.update("k", 0, plane(2, 2, 0)); b.update("k", 0, plane(2, 2, 0));
    for (let i = 1; i <= 3; i++) a.update("k", i / 10, plane(2, 2, 255));
    for (let i = 1; i <= 9; i++) b.update("k", i / 30, plane(2, 2, 255));
    const want = 1 - Math.exp(-0.3 / EMA_TAU);
    assert.ok(Math.abs(a.value("k", 0) - want) < 1e-6, `${a.value("k", 0)} vs ${want}`);
    assert.ok(Math.abs(b.value("k", 0) - want) < 1e-6, `${b.value("k", 0)} vs ${want}`);
    assert.ok(Math.abs(emaAlpha(0.05) - (1 - Math.exp(-1))) < 1e-12);
  });

  it("même frameTime : masque réutilisé, sans mise à jour", () => {
    const e = new MaskEma();
    e.update("k", 1, plane(2, 2, 0));
    const m1 = e.update("k", 1.04, plane(2, 2, 200));
    const m2 = e.update("k", 1.04, plane(2, 2, 10));
    assert.equal(m2, m1);
    assert.equal(m2.version, m1.version);
  });

  it("remise à zéro : retour en arrière, écart > 0.5 s, autre élément, autre taille", () => {
    const e = new MaskEma();
    e.update("k", 1, plane(2, 2, 0));
    assert.equal(e.update("k", 0.9, plane(2, 2, 255)).data[0], 255, "retour en arrière");
    e.update("k", 1, plane(2, 2, 0));
    assert.equal(e.update("k", 1.6, plane(2, 2, 255)).data[0], 255, "écart > 0.5 s");
    e.update("k", 2, plane(2, 2, 0), { item: "a" });
    assert.equal(e.update("k", 2.04, plane(2, 2, 255), { item: "b" }).data[0], 255, "autre élément");
    assert.equal(e.update("k", 2.08, plane(3, 2, 100), { item: "b" }).data[0], 100, "autre taille");
    // Sinon : mélange partiel.
    const v = e.update("k", 2.1, plane(3, 2, 0), { item: "b" }).data[0];
    assert.ok(v > 0 && v < 100, `${v}`);
    e.reset("k");
    assert.equal(e.get("k"), null);
  });

  it("recalage : l'état suit le mouvement du sujet avant le mélange", () => {
    const w = 64, h = 64, e = new MaskEma();
    const spot = (x0: number): { w: number; h: number; data: Uint8Array } => {
      const p = plane(w, h, 0);
      for (let y = 20; y < 40; y++) for (let x = x0; x < x0 + 10; x++) p.data[4 * (y * w + x)] = 255;
      return p;
    };
    e.update("k", 0, spot(10));
    // Le sujet s'est déplacé de 10 px de masque (= 10·1280/64 V) vers la droite en 0.1 s.
    const dxV = 10 * 1280 / 64;
    const m = e.update("k", 0.1, spot(20), { motion: () => [1, 0, 0, 1, dxV, 0] });
    assert.ok(m.data[4 * (30 * w + 25)] > 250, "le masque est là où est le sujet");
    assert.ok(m.data[4 * (30 * w + 12)] < 5, "pas de traîne à l'ancienne place");
  });

  it("warpPlanes : l'identité ne change rien ; une affine singulière est refusée", () => {
    const src = new Uint8Array(4 * 4 * 4).map((_, i) => i % 251), out = new Uint8Array(src.length);
    assert.equal(warpPlanes(src, 4, 4, [1, 0, 0, 1, 0, 0], out), true);
    assert.deepEqual(Array.from(out), Array.from(src));
    assert.equal(warpPlanes(src, 4, 4, [0, 0, 0, 0, 0, 0], out), false);
  });
});
