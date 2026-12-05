// Retouch (fx) — jambes et cou (warp/legs.ts) : même cadre (première et dernière ligne en
// place), visage jamais écrasé, à genoux = rien, pieds hors cadre en fondu continu et monotone.
// Lancement : npx tsx --test lib/video-editor/v2/fx/__tests__/legs.test.ts
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { legsRowMap, rowAt } from "../warp/legs";
import { chestUpSamples, rawGroups } from "../warp/build";
import { ROW_N } from "../types";
import { SYN_H, SYN_W, syntheticAnalysis, syntheticBody } from "./fixtures/synthetic";

const H = SYN_H;
/** Ligne de la source (V) montrée par la ligne de sortie y (V), convention « gpu ». */
const src = (lut: Float32Array, y: number): number => y + rowAt(lut, y, H) * H;
const monotone = (lut: Float32Array): boolean => {
  let prev = -Infinity;
  for (let o = 0; o < ROW_N; o++) { const y = o / (ROW_N - 1) + lut[o]; if (y < prev - 1e-7) return false; prev = y; }
  return true;
};

describe("jambes plus longues : le cadre garde sa taille", () => {
  for (const body of [{ legs: 100 }, { legs: -100 }, { legs: 50, neck: 50 }, { neck: 100 }, { neck: -100 }]) {
    it(`${JSON.stringify(body)} : première et dernière ligne en place (± 0.002), table monotone`, () => {
      const lut = legsRowMap(body, syntheticBody("front"), SYN_W, H)!;
      assert.ok(lut, "une table");
      assert.equal(lut.length, ROW_N);
      assert.ok(Math.abs(lut[0]) < 0.002 && Math.abs(lut[ROW_N - 1]) < 0.002, `${lut[0]} ${lut[ROW_N - 1]}`);
      assert.ok(monotone(lut));
    });
  }

  it("jambes + : les jambes s'étirent, la place vient du fond au-dessus de la tête, le visage n'est pas écrasé", () => {
    const snap = syntheticBody("front"), lut = legsRowMap({ legs: 100 }, snap, SYN_W, H)!;
    // Bande des jambes (mi-cuisse → chevilles) : la source avance moins vite que la sortie.
    const yk = 1000, band = (src(lut, yk + 40) - src(lut, yk)) / 40;
    assert.ok(band < 0.95, `étirement ${band}`);
    // Le haut de la tête monte (la place est prise au-dessus).
    assert.ok(src(lut, 120) - 120 > 0.003 * H, "la tête monte");
    // Visage (P10 → menton) : rapport ≈ 1.
    const head = snap.head!, y0 = head.c[1] - 0.6 * head.r, y1 = head.p[1];
    const face = (src(lut, y1) - src(lut, y0)) / (y1 - y0);
    assert.ok(Math.abs(face - 1) < 0.03, `visage ${face}`);
  });

  it("cou + : la bande menton → épaules s'étire", () => {
    const snap = syntheticBody("front"), lut = legsRowMap({ neck: 100 }, snap, SYN_W, H)!;
    const a = snap.head!.p[1] + 10, b = snap.S[1] - 10;
    assert.ok((src(lut, b) - src(lut, a)) / (b - a) < 0.9);
  });

  it("aucun curseur, ou gate 0 : null", () => {
    assert.equal(legsRowMap({}, syntheticBody("front"), SYN_W, H), null);
    assert.equal(legsRowMap({ legs: 100 }, syntheticBody("front", { gate: 0 }), SYN_W, H), null);
  });
});

describe("jambes : poses où rien ne doit s'étirer", () => {
  it("à genoux : null", () => {
    assert.equal(legsRowMap({ legs: 100 }, syntheticBody("kneeling"), SYN_W, H), null);
    assert.equal(legsRowMap({ legs: -100 }, syntheticBody("kneeling"), SYN_W, H), null);
  });
  it("aucune jambe valide (genoux invisibles) : null", () => {
    assert.equal(legsRowMap({ legs: 100 }, syntheticBody("front", { views: { legL: 0, legR: 0 } }), SYN_W, H), null);
  });
  it("buste seul (partiel) : null", () => {
    assert.equal(legsRowMap({ legs: 100 }, syntheticBody("chestUp"), SYN_W, H), null);
  });
});

describe("pieds hors cadre : fondu continu et monotone", () => {
  it("ouvert : l'étirement sort par le bas, le haut reste", () => {
    const lut = legsRowMap({ legs: 100 }, syntheticBody("front", { views: { open: 1 } }), SYN_W, H)!;
    assert.ok(Math.abs(lut[0]) < 0.002, "haut en place");
    assert.ok(lut[ROW_N - 1] < -0.005, `bas : ${lut[ROW_N - 1]}`);
    assert.ok(monotone(lut));
  });
  it("plus courtes pieds dehors : rien (on n'invente pas de jambes)", () => {
    assert.equal(legsRowMap({ legs: -100 }, syntheticBody("front", { views: { open: 1 } }), SYN_W, H), null);
  });
  // Fondu linéaire : un pas de 0.01 change la table d'au plus ~1 % de l'écart total
  // fermé ↔ ouvert (jamais de saut), et chaque étape reste monotone.
  const span = (a: Float32Array | null, b: Float32Array | null): number => {
    let d = 0;
    for (let o = 0; o < ROW_N; o++) d = Math.max(d, Math.abs((a ? a[o] : 0) - (b ? b[o] : 0)) * H);
    return d;
  };
  it("continu en `open` et monotone tout du long", () => {
    for (const legs of [100, -100, 40]) {
      const full = span(legsRowMap({ legs }, syntheticBody("front", { views: { open: 0 } }), SYN_W, H), legsRowMap({ legs }, syntheticBody("front", { views: { open: 1 } }), SYN_W, H));
      let prev: Float32Array | null = null;
      for (let i = 0; i <= 100; i++) {
        const open = i / 100;
        const lut = legsRowMap({ legs }, syntheticBody("front", { views: { open } }), SYN_W, H);
        const cur = lut ?? new Float32Array(ROW_N);
        assert.ok(monotone(cur), `monotone à open = ${open}`);
        if (prev) {
          let d = 0;
          for (let o = 0; o < ROW_N; o++) d = Math.max(d, Math.abs(cur[o] - prev[o]) * H);
          assert.ok(d <= 0.012 * full + 1e-3, `legs ${legs}, open ${open} : saut ${d} V (écart total ${full})`);
        }
        prev = cur;
      }
    }
  });
  it("continu dans les poids des jambes et de vue : pas de saut à 0+ (l'écart rétrécit avec le pas)", () => {
    // La place prise au fond est plafonnée (PE) : l'effet sature, la pente près de 0 est plus forte
    // que la moyenne — mais un pas 10 × plus petit donne un écart ~10 × plus petit (aucune marche).
    const at = (views: Record<string, number>): Float32Array | null => legsRowMap({ legs: 100 }, syntheticBody("front", { views }), SYN_W, H);
    const paths: [Record<string, number>, (e: number) => Record<string, number>][] = [
      [{ legL: 0, legR: 0 }, (e) => ({ legL: e, legR: 0 })],
      [{ side: 0 }, (e) => ({ side: e })],
      [{ back: 0 }, (e) => ({ back: e })],
      [{ partial: 0 }, (e) => ({ partial: e })],
      [{ partial: 1 }, (e) => ({ partial: 1 - e })],
    ];
    for (const [a, b] of paths) {
      const A = at(a), big = span(A, at(b(0.01))), small = span(A, at(b(0.001)));
      assert.ok(small <= 0.15 * big + 1e-4, `${JSON.stringify(a)} : pas 0.001 → ${small} V, pas 0.01 → ${big} V`);
    }
  });
});

describe("table : convention des échantillons", () => {
  it("« gpu » (o/(N−1)) et « pe » ((o + 0.5)/N) décrivent le même remappage", () => {
    const snap = syntheticBody("front");
    const g = legsRowMap({ legs: 80, neck: 30 }, snap, SYN_W, H)!, p = legsRowMap({ legs: 80, neck: 30 }, snap, SYN_W, H, { centers: "pe" })!;
    let worst = 0;
    for (let o = 1; o < ROW_N - 1; o++) {
      const y = (o + 0.5) / ROW_N;
      worst = Math.max(worst, Math.abs(rowAt(g, y * H, H) - p[o]) * H);
    }
    assert.ok(worst < 0.05, `${worst} V`);
  });
});

describe("cou d'une vidéo au buste : la place vient du bas du cadre (neckRoom « below »)", () => {
  /** Décalage de la table (V) à la ligne de sortie y. */
  const off = (lut: Float32Array | null, y: number): number => (lut ? rowAt(lut, y, H) * H : 0);
  it("cou + : la tête et le fond au-dessus du menton ne bougent pas, la bande s'étire de 1 + 0.25·v, le buste descend", () => {
    for (const neck of [30, 100]) {
      const snap = syntheticBody("chestUp", { dy: -330 }), lut = legsRowMap({ neck }, snap, SYN_W, H, { neckRoom: "below" })!;
      const chin = snap.head!.p[1], ysh = snap.S[1];
      for (let y = 0; y <= chin - 0.01 * H; y += 8) assert.ok(Math.abs(off(lut, y)) < 0.05, `neck ${neck} : ligne ${y} décalée de ${off(lut, y)} V`);
      // Milieu de la bande : la sortie avance 1 + 0.25·v fois plus vite que la source (bords doux exclus).
      const a = chin + 0.25 * (ysh - chin), b = chin + 0.6 * (ysh - chin);
      const stretch = (b - a) / (src(lut, b) - src(lut, a));
      assert.ok(Math.abs(stretch - (1 + 0.25 * neck / 100)) < 0.01, `neck ${neck} : étirement ${stretch}`);
      // Sous la bande : décalage constant (le buste descend), le bas sort du cadre.
      const below = off(lut, ysh + 0.05 * H), bottom = off(lut, H - 1);
      assert.ok(below < -1 && Math.abs(below - bottom) < 0.05, `neck ${neck} : sous la bande ${below} V, bas ${bottom} V`);
      assert.ok(Math.abs(lut[0]) < 1e-6 && monotone(lut));
    }
  });
  it("cou − : même table que PE (rien ne peut entrer par le bas du cadre)", () => {
    const snap = syntheticBody("chestUp", { dy: -200 });
    const a = legsRowMap({ neck: -60 }, snap, SYN_W, H, { neckRoom: "below" }), b = legsRowMap({ neck: -60 }, snap, SYN_W, H);
    assert.deepEqual(a, b);
  });
  it("vidéo au buste qui monte et descend (la place au-dessus de la tête apparaît et disparaît) : la tête et le fond au-dessus restent immobiles", () => {
    const an = syntheticAnalysis({ n: 90, rate: 30, level: "body", body: (k, t) => syntheticBody("chestUp", { dy: -390 + 90 * Math.sin(2 * Math.PI * t * 0.5), views: { partial: 1 }, k, t }) });
    assert.ok(chestUpSamples(an).every((v) => v === 1), "plan au buste");
    let worstAbove = 0, worstStep = 0, prev: number | null = null, stretched = 0;
    for (let k = 0; k < an.n; k++) {
      const snap = an.body(k)!, row = rawGroups(an, k, { body: { neck: 30 } }).row;
      if (row) stretched++;
      const chin = snap.head!.p[1];
      for (let y = 0; y < chin - 0.01 * H; y += 16) worstAbove = Math.max(worstAbove, Math.abs(row ? rowAt(row, y, H) * H : 0));
      const y0 = 0.05 * H, v = row ? rowAt(row, y0, H) * H : 0;
      if (prev !== null) worstStep = Math.max(worstStep, Math.abs(v - prev));
      prev = v;
    }
    assert.equal(stretched, an.n, "le cou s'allonge à chaque image");
    assert.ok(worstAbove < 0.05, `au-dessus du menton : ${worstAbove} V`);
    assert.ok(worstStep < 0.05, `fond en haut du cadre, d'une image à l'autre : ${worstStep} V`);
  });
  it("corps entier, ou photo au buste : la règle de PE (la place vient du fond au-dessus de la tête)", () => {
    const full = syntheticAnalysis({ n: 10, rate: 30, level: "body", body: (k, t) => syntheticBody("front", { k, t }) });
    assert.ok(chestUpSamples(full).every((v) => v === 0));
    const snap = full.body(3)!, row = rawGroups(full, 3, { body: { neck: 50 } }).row;
    assert.deepEqual(row, legsRowMap({ neck: 50 }, snap, SYN_W, H, { centers: "gpu" }));
    const still = syntheticAnalysis({ n: 1, rate: 0, level: "body", body: () => syntheticBody("chestUp") });
    assert.ok(chestUpSamples(still).every((v) => v === 0));
  });
});
