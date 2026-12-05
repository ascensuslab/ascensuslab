// Retouch (fx) — parité du portage TS de la géométrie avec l'éditeur photo (PE).
// Goldens : scripts/fx-pe-golden.mjs (PE dans node:vm, untangle neutralisé), 6 silhouettes ×
// 12 jeux de curseurs, FIELD_RES = 400, poids de vue purs, protection 0. Le champ TS doit
// égaler celui de PE à 1e-3 V près à chaque nœud stocké, et la table des lignes aussi
// (bords doux PE 0.02·H, centres PE).
// Lancement : npx tsx --test lib/video-editor/v2/fx/__tests__/pe-parity.test.ts
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { Field } from "../warp/field";
import { applyBody } from "../warp/body";
import { legsRowMap } from "../warp/legs";
import { PARITY_POSES, PARITY_SLIDERS, syntheticBody } from "./fixtures/synthetic";

interface GoldenCase {
  pose: string; slider: number; gw: number; gh: number;
  field: { i0: number; j0: number; i1: number; j1: number; stride: number; count: number; dx: string; dy: string; maxDispV: number; sumAbsV: number } | null;
  row: { n: number; v: string } | null;
}
const golden = JSON.parse(readFileSync(path.join(__dirname, "fixtures", "pe-golden.json"), "utf8")) as {
  res: number; W: number; H: number; quant: number; legsSoft: number; cases: GoldenCase[]; poses: string[]; sliders: Record<string, number>[];
};

/** base64 → gunzip → varint zigzag → somme cumulée → valeurs (× quant). */
function unpack(b64: string, quant: number): Float64Array {
  const bytes = zlib.gunzipSync(Buffer.from(b64, "base64"));
  const out: number[] = [];
  let acc = 0, z = 0, mul = 1;
  for (const b of bytes) {
    z += (b & 127) * mul;
    if (b & 128) { mul *= 128; continue; }
    acc += z % 2 ? -(z + 1) / 2 : z / 2;
    out.push(acc * quant);
    z = 0; mul = 1;
  }
  return Float64Array.from(out);
}

const TOL = 1e-3;

describe("parité avec l'éditeur photo (goldens)", () => {
  it("les goldens couvrent les 6 silhouettes × 12 jeux de curseurs actuels", () => {
    assert.deepEqual(golden.poses, PARITY_POSES.map((p) => p.id));
    assert.deepEqual(golden.sliders, PARITY_SLIDERS);
    assert.equal(golden.cases.length, 72);
  });

  for (const c of golden.cases) {
    const pose = PARITY_POSES.find((p) => p.id === c.pose)!;
    const sliders = golden.sliders[c.slider];
    it(`${c.pose} × ${JSON.stringify(sliders)}`, () => {
      const snap = syntheticBody(pose.kind, { W: golden.W, H: golden.H, ...(pose.opts ?? {}) });
      const f = new Field(golden.W, golden.H, golden.res);
      applyBody(f, sliders, snap);
      assert.equal(f.gw, c.gw); assert.equal(f.gh, c.gh);
      let worst = 0;
      if (c.field) {
        const gx = unpack(c.field.dx, golden.quant), gy = unpack(c.field.dy, golden.quant);
        assert.equal(gx.length, c.field.count);
        let n = 0;
        for (let j = c.field.j0; j <= c.field.j1; j += c.field.stride) for (let i = c.field.i0; i <= c.field.i1; i += c.field.stride) {
          const k = j * f.gw + i;
          worst = Math.max(worst, Math.abs(f.dx[k] - gx[n]), Math.abs(f.dy[k] - gy[n]));
          n++;
        }
        // Hors de la boîte de PE, rien ne bouge non plus.
        let outside = 0, maxDisp = 0;
        for (let j = 0; j < f.gh; j++) for (let i = 0; i < f.gw; i++) {
          const k = j * f.gw + i, d = Math.hypot(f.dx[k], f.dy[k]);
          maxDisp = Math.max(maxDisp, d);
          if (i < c.field.i0 || i > c.field.i1 || j < c.field.j0 || j > c.field.j1) outside = Math.max(outside, d);
        }
        assert.ok(outside <= TOL, `déplacement hors de la boîte PE : ${outside}`);
        assert.ok(Math.abs(maxDisp - c.field.maxDispV) <= TOL, `déplacement max ${maxDisp} ≠ PE ${c.field.maxDispV}`);
      } else {
        let maxDisp = 0;
        for (let k = 0; k < f.dx.length; k++) maxDisp = Math.max(maxDisp, Math.abs(f.dx[k]), Math.abs(f.dy[k]));
        assert.ok(maxDisp <= TOL, `PE ne bouge rien, le portage bouge ${maxDisp} V`);
      }
      assert.ok(worst <= TOL, `écart max au champ PE : ${worst} V`);
      const row = legsRowMap(sliders, snap, golden.W, golden.H, { soft: golden.legsSoft, centers: "pe" });
      if (!c.row) assert.equal(row, null, "PE ne fait pas de table des lignes ici");
      else {
        assert.ok(row, "PE fait une table des lignes ici");
        const g = unpack(c.row.v, golden.quant);
        let rw = 0;
        for (let o = 0; o < g.length; o++) rw = Math.max(rw, Math.abs(row![o] * golden.H - g[o]));
        assert.ok(rw <= TOL, `écart max à la table PE : ${rw} V`);
      }
    });
  }
});
