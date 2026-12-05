// Retouch (fx) — mesure d'un échantillon (portage de PE build) : torse rectangulaire
// synthétique et barre verticale du fond → bords e et marges m attendus (m s'arrête avant
// la ligne) ; buste seul (hanches prédites) → gate > 0 et partial = 1.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { POSE, POSE_N, TOR_DT, TOR_N, TOR_T0 } from "../types";
import { measureKinematics, measureShape, type ShapeInput } from "../analysis/measure";
import { LineCollector, houghLines, toLineGrid, type LineFrame } from "../analysis/lines";
import { runTemporal, type RawSampleRec } from "../analysis/temporal";
import type { NormLm } from "../analysis/masks-cpu";

const W = 720, H = 1280;          // espace V (portrait 9:16)
const AW = 405, AH = 720;         // image d'analyse (720 px)
const AXIS_X = 360, HALF = 100;   // torse : x = 360 ± 100 V
const BAR_X0 = 514, BAR_X1 = 526; // barre sombre du fond (V)

interface SceneOpts { chestUp?: boolean; bar?: boolean }

/** Scène synthétique : mur gris, torse rectangulaire couleur peau, bras écartés, barre verticale. */
function scene(o: SceneOpts = {}): ShapeInput {
  const lm: NormLm[] = Array.from({ length: POSE_N }, () => ({ x: 0.5, y: 0.2, z: 0, visibility: 0.05 }));
  const set = (i: number, xV: number, yV: number, v = 0.99): void => { lm[i] = { x: xV / W, y: yV / H, z: 0, visibility: v }; };
  const shY = o.chestUp ? 800 : 360, hipY = o.chestUp ? 1560 : 800;
  set(POSE.nose, AXIS_X, shY - 170); set(POSE.earL, AXIS_X + 45, shY - 180); set(POSE.earR, AXIS_X - 45, shY - 180);
  set(2, AXIS_X + 20, shY - 195); set(5, AXIS_X - 20, shY - 195); set(9, AXIS_X + 12, shY - 140); set(10, AXIS_X - 12, shY - 140);
  set(POSE.shL, AXIS_X + 130, shY); set(POSE.shR, AXIS_X - 130, shY);
  // Bras écartés, loin du torse.
  set(POSE.elL, AXIS_X + 250, shY + 120); set(POSE.elR, AXIS_X - 250, shY + 120);
  set(POSE.wrL, AXIS_X + 300, shY + 260); set(POSE.wrR, AXIS_X - 300, shY + 260);
  set(POSE.hpL, AXIS_X + 60, hipY, o.chestUp ? 0.05 : 0.99); set(POSE.hpR, AXIS_X - 60, hipY, o.chestUp ? 0.05 : 0.99);
  set(POSE.knL, AXIS_X + 60, hipY + 280, o.chestUp ? 0.01 : 0.99); set(POSE.knR, AXIS_X - 60, hipY + 280, o.chestUp ? 0.01 : 0.99);
  set(POSE.anL, AXIS_X + 60, hipY + 560, 0.01); set(POSE.anR, AXIS_X - 60, hipY + 560, 0.01);
  const k = AW / W;
  const person = new Float32Array(AW * AH), px = new Uint8ClampedArray(AW * AH * 4);
  const top = o.chestUp ? shY - 20 : shY - 20, bot = o.chestUp ? H : hipY + 60;
  for (let y = 0; y < AH; y++) for (let x = 0; x < AW; x++) {
    const xv = (x + 0.5) / k, yv = (y + 0.5) / k, i = y * AW + x;
    const inT = (Math.abs(xv - AXIS_X) <= HALF && yv >= top && yv <= bot) || Math.hypot(xv - AXIS_X, yv - (shY - 100)) < 90;
    const inBar = !!o.bar && xv >= BAR_X0 && xv <= BAR_X1;
    person[i] = inT ? 1 : 0;
    const c = inT ? [200, 150, 120] : inBar ? [60, 60, 70] : [180, 180, 176];
    px[4 * i] = c[0]; px[4 * i + 1] = c[1]; px[4 * i + 2] = c[2]; px[4 * i + 3] = 255;
  }
  const kin = measureKinematics(lm, W, H);
  return { lm, kin, W, H, pixels: px, aw: AW, ah: AH, seg: { w: AW, h: AH, person, hair: null }, poseMask: { w: AW, h: AH, data: person } };
}

const sliceOf = (t: number): number => Math.round((t - TOR_T0) / TOR_DT);

describe("mesure du torse (PE build)", () => {
  it("rectangle : bords e à la demi-largeur, marges m dans le fond (sans ligne)", () => {
    const inp = scene();
    assert.ok(inp.kin.valid);
    assert.equal(inp.kin.partial, false);
    const r = measureShape(inp)!;
    assert.ok(r, "forme mesurée");
    for (const t of [0.2, 0.5, 0.8]) {
      const i = sliceOf(t);
      for (const c of [0, 1]) {
        const e = r.shape.free.e[c * TOR_N + i], m = r.shape.free.m[c * TOR_N + i];
        assert.ok(Math.abs(e - HALF) < 5, `t=${t} côté ${c}: e=${e}`);
        // PE : m = e + max(0.9e, 0.2T) sans voisin, borné au cadre.
        const T = inp.kin.T, want = e + Math.max(0.9 * e, 0.2 * T);
        assert.ok(Math.abs(m - want) < 6, `t=${t} côté ${c}: m=${m} ≠ ${want}`);
      }
    }
    assert.equal(r.shape.armHas.reduce((p, q) => p + q, 0), 0, "bras loin du torse : jamais attachés");
    assert.ok(r.shape.head && r.shape.head.r > 0, "tête mesurée");
  });

  it("barre verticale du fond : la ligne est trouvée et m s'arrête avant elle", () => {
    const inp = scene({ bar: true });
    const r = measureShape(inp)!;
    const g = toLineGrid(inp.pixels, r.M, r.hair, AW, AH);
    const lines = houghLines({ k: 0, t: 0, ...g, S: inp.kin.S, Hc: inp.kin.Hc, T: inp.kin.T, sw: inp.kin.sw }, W, H);
    const near = lines.filter((l) => Math.abs(l[3]) < 0.05 && Math.abs(l[0] - BAR_X0) < 12);
    assert.ok(near.length >= 1, `ligne de la barre trouvée : ${JSON.stringify(lines.map((l) => l.map((v) => Math.round(v * 100) / 100)))}`);
    // Photo (une décision) avec ces lignes : la marge droite s'arrête à la barre, la gauche non.
    const rec: RawSampleRec = { t: 0, face: null, kin: inp.kin, shape: r.shape, shapeTried: true };
    const out = runTemporal({ level: "body", W, H, srcLong: 848, ts: new Float64Array([0]), samples: [rec], shots: [{ k0: 0, k1: 0 }], lines: [lines.flat()], still: true });
    const tor = out.channels.tor!, n = 1;
    const mOf = (c: number, i: number): number => tor[((c * TOR_N + i) * 4 + 3) * n];
    const eOf = (c: number, i: number): number => tor[((c * TOR_N + i) * 4) * n];
    for (const t of [0.3, 0.6]) {
      const i = sliceOf(t);
      const mR = mOf(1, i), mL = mOf(0, i), eR = eOf(1, i);
      const dv = BAR_X0 - AXIS_X;
      // La ligne est trouvée à ± 2 px de la grille de 360 px (≈ 7 V) ; la marge s'arrête 2 V avant elle.
      assert.ok(mR <= dv - 1 && mR >= Math.max(eR + 1.5, dv - 14), `t=${t}: marge droite ${mR} (barre à ${dv})`);
      assert.ok(mL > mR + 20, `t=${t}: marge gauche ${mL} non bornée`);
    }
  });
});

describe("buste seul (selfie)", () => {
  it("hanches prédites : cinématique valide, partial, puis gate > 0 et view.partial = 1", () => {
    const inp = scene({ chestUp: true });
    assert.ok(inp.kin.valid, "axe par les hanches prédites");
    assert.equal(inp.kin.partial, true);
    assert.ok(inp.kin.Hc[1] > H, "hanches sous le cadre");
    // swRaw/T (0.34) dirait « de côté » ; la profondeur des épaules dit « de face ».
    assert.ok(inp.kin.swRaw / inp.kin.T < 0.45);
    assert.ok(inp.kin.side > 0.55, `vue ${inp.kin.side}`);
    // Épaules tournées (profondeurs écartées) : de côté.
    const turned = inp.lm.map((q) => ({ ...q! }));
    turned[POSE.shL]!.z = 0.6; turned[POSE.shR]!.z = -0.6;
    assert.ok(measureKinematics(turned, W, H).side < 0.45);
    const r = measureShape(inp);
    assert.ok(r, "torse mesuré sur la partie visible");
    // 1 s à 30 Hz, forme 1 échantillon sur 3.
    const n = 30, ts = Float64Array.from({ length: n }, (_, k) => k / 30);
    const samples: RawSampleRec[] = Array.from({ length: n }, (_, k) => ({ t: ts[k], face: null, kin: inp.kin, shape: k % 3 === 0 || k === n - 1 ? r!.shape : null, shapeTried: k % 3 === 0 || k === n - 1 }));
    const out = runTemporal({ level: "body", W, H, srcLong: 848, ts, samples, shots: [{ k0: 0, k1: n - 1 }], lines: [[]] });
    const gate = out.channels.gate!, view = out.channels.view!;
    for (let k = 0; k < n; k++) {
      assert.ok(gate[k] > 0.99, `gate ${gate[k]} en ${k}`);
      assert.ok(view[3 * n + k] > 0.99, `partial ${view[3 * n + k]} en ${k}`);
    }
    assert.ok(out.coverage > 0.9);
  });
});

describe("lignes du fond par plan (LineCollector)", () => {
  /** Vignette 360 px : mur, barre sombre à barX (V), personne rectangulaire centrée en px (V). */
  const frame = (k: number, t: number, barX: number, px: number, texture = 0): LineFrame => {
    const w = 203, h = 360, kv = h / H;
    const gray = new Float32Array(w * h), M = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const xv = (x + 0.5) / kv, yv = (y + 0.5) / kv, i = y * w + x;
      const person = Math.abs(xv - px) < 110 && yv > 300;
      M[i] = person ? 1 : 0;
      gray[i] = person ? 0.75 : Math.abs(xv - barX) < 7 ? 0.22 : 0.7 + texture * Math.sin((xv - barX) / 9) * Math.sin(yv / 23);
    }
    return { k, t, w, h, gray, M, hair: null, S: [px, 420], Hc: [px, 860], T: 440, sw: 300 };
  };

  it("plan fixe : plaque de fond médiane, la barre est trouvée même là où la personne passe", () => {
    const c = new LineCollector(W, H, 2);
    // La personne passe devant la barre (x = 560) pendant une partie du plan.
    for (let i = 0; i < 20; i++) c.add(frame(3 * i, i / 10, 560, 300 + 14 * i));
    const [shot] = c.finish([{ t0: 0, t1: 1.9 }]);
    assert.equal(shot.static, true);
    const lines: number[][] = [];
    for (let i = 0; i < shot.lines.length; i += 4) lines.push(shot.lines.slice(i, i + 4));
    const xMid = (l: number[]): number => l[0] + l[3] * (760 - l[1]);
    assert.ok(lines.some((l) => Math.abs(l[3]) < 0.05 && Math.abs(xMid(l) - 560) < 14), JSON.stringify(lines));
  });

  it("caméra qui bouge : seules les lignes retrouvées dans les vignettes voisines restent", () => {
    const c = new LineCollector(W, H, 2);
    // Panoramique sur un mur texturé : tout le fond glisse, aucun fond fixe.
    for (let i = 0; i < 20; i++) c.add(frame(3 * i, i / 10, 120 + 25 * i, 360, 0.2));
    const [shot] = c.finish([{ t0: 0, t1: 1.9 }]);
    assert.equal(shot.static, false);
    assert.ok(shot.lines.length / 4 <= 80);
  });
});
