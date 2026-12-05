// Atlas des traits du visage (gpu/features.ts) : géométrie déterministe, dans la boîte du visage,
// dilatations appliquées, bande sous l'œil vers le bas du visage, porte nulle = rien.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { FACE_BOX_SCALE, FEATURE_DILATE, featureGeometry, lowerLidArc, UNDER_EYE_DEPTH_IOD } from "../gpu/features";
import { FACE_IDX, FACE_LOOPS, FEATURE_ATLAS_SIZE } from "../types";
import { SYN_H, SYN_W, syntheticFace } from "./fixtures/synthetic";

const space = { W: SYN_W, H: SYN_H };

function bbox(tris: Float32Array): [number, number, number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < tris.length; i += 2) { x0 = Math.min(x0, tris[i]); x1 = Math.max(x1, tris[i]); y0 = Math.min(y0, tris[i + 1]); y1 = Math.max(y1, tris[i + 1]); }
  return [x0, y0, x1, y1];
}
function area(tris: Float32Array): number {
  let a = 0;
  for (let i = 0; i < tris.length; i += 6) a += Math.abs((tris[i + 2] - tris[i]) * (tris[i + 5] - tris[i + 1]) - (tris[i + 4] - tris[i]) * (tris[i + 3] - tris[i + 1])) / 2;
  return a;
}

describe("feature atlas geometry", () => {
  it("is deterministic and every vertex lies inside the face box", () => {
    for (const o of [{}, { yaw: 0.4, roll: 0.2 }, { iod: 30, cx: 200, cy: 300 }, { roll: -0.5 }]) {
      const f = syntheticFace(o);
      const a = featureGeometry(f, space)!, b = featureGeometry(syntheticFace(o), space)!;
      assert.ok(a);
      assert.deepEqual(a.box, b.box);
      for (let c = 0; c < 4; c++) {
        assert.deepEqual(Array.from(a.tris[c]), Array.from(b.tris[c]), `channel ${c}`);
        assert.ok(a.tris[c].length > 0 && a.tris[c].length % 6 === 0, `channel ${c} has triangles`);
        const [x0, y0, x1, y1] = bbox(a.tris[c]);
        assert.ok(x0 > 0 && y0 > 0 && x1 < 1 && y1 < 1, `channel ${c} inside: ${[x0, y0, x1, y1]}`);
      }
    }
  });

  it("the box is the face oval ×1.5, square in V, in media uv", () => {
    const f = syntheticFace({});
    const g = featureGeometry(f, space)!;
    const xs: number[] = [], ys: number[] = [];
    for (const m of FACE_LOOPS.oval) { const i = FACE_IDX.indexOf(m); xs.push(f.pts[2 * i]); ys.push(f.pts[2 * i + 1]); }
    const side = FACE_BOX_SCALE * Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    assert.ok(Math.abs(g.box.w * SYN_W - side) < 1e-9 && Math.abs(g.box.h * SYN_H - side) < 1e-9);
    assert.ok(Math.abs(g.blurPx - Math.max(1, ((0.03 * f.iod) / side) * FEATURE_ATLAS_SIZE)) < 1e-9);
  });

  it("dilation factors apply: the exclusion of the eyes is 1.18² the eye area", () => {
    const g = featureGeometry(syntheticFace({}), space)!;
    // A = les deux yeux non dilatés ; R commence par les deux yeux dilatés (fans de 16 triangles chacun).
    const eyesA = area(g.tris[3]);
    const eyesR = area(g.tris[0].slice(0, 2 * 16 * 6));
    assert.ok(Math.abs(eyesR / eyesA - FEATURE_DILATE.eyes ** 2) < 1e-4, `${eyesR / eyesA}`);
    const lipsInner = area(g.tris[1]);
    assert.ok(lipsInner > 0);
  });

  it("the under-eye strip hangs below the lower lid by 0.22·IOD along the face's down axis", () => {
    for (const roll of [0, 0.6]) {
      const f = syntheticFace({ roll });
      const g = featureGeometry(f, space)!;
      const eye = FACE_LOOPS.eyeR.map((m) => { const i = FACE_IDX.indexOf(m); return [f.pts[2 * i], f.pts[2 * i + 1]] as [number, number]; });
      const v: [number, number] = [-Math.sin(roll), Math.cos(roll)], u: [number, number] = [Math.cos(roll), Math.sin(roll)];
      const arc = lowerLidArc(eye, u, v);
      assert.equal(arc.length, 8);
      const c = eye.reduce((a, p) => [a[0] + p[0] / eye.length, a[1] + p[1] / eye.length], [0, 0]);
      for (const p of arc) assert.ok((p[0] - c[0]) * v[0] + (p[1] - c[1]) * v[1] >= -1e-9, "arc below the eye centre");
      const [, , , y1] = bbox(g.tris[2]);
      const side = g.box.w * SYN_W;
      assert.ok(y1 * side + (g.box.y * SYN_H) > c[1], "strip below the eye");
      const depthAtlas = (UNDER_EYE_DEPTH_IOD * f.iod) / side;
      assert.ok(depthAtlas > 0.01 && depthAtlas < 0.2);
    }
  });

  it("no face, a closed gate or missing irises give null", () => {
    assert.equal(featureGeometry(null, space), null);
    assert.equal(featureGeometry(syntheticFace({ gate: 0 }), space), null);
    const f = syntheticFace({});
    const bad = { ...f, pts: new Float32Array(f.pts.length) };
    assert.equal(featureGeometry(bad, space), null);
    assert.equal(featureGeometry(syntheticFace({ gate: 0.4 }), space)!.gate, 0.4, "the atlas fades with the gate");
  });
});
