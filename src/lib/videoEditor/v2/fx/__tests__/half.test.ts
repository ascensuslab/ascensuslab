// Demi-flottants (gpu/half.ts) : conformes à IEEE 754 binary16 (arrondi au plus proche pair),
// valeurs limites, déterminisme.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fromHalf, fromHalfArray, halfIsFinite, toHalf, toHalfArray } from "../gpu/half";
import { mulberry32 } from "../types";

/** Oracle indépendant : Math.f16round (Node ≥ 24) sur la valeur déjà arrondie en float32. */
const f16round = (Math as unknown as { f16round?: (x: number) => number }).f16round;

describe("half floats (CPU conversion)", () => {
  it("edge values match IEEE binary16", () => {
    const cases: [number, number][] = [
      [0, 0x0000], [-0, 0x8000], [1, 0x3c00], [-2, 0xc000], [0.5, 0x3800],
      [65504, 0x7bff], [65519, 0x7bff], [65520, 0x7c00], [1e6, 0x7c00], [-1e6, 0xfc00],
      [Infinity, 0x7c00], [-Infinity, 0xfc00],
      [2 ** -14, 0x0400], [2 ** -24, 0x0001], [2 ** -25, 0x0000], [1.5 * 2 ** -25, 0x0001], [3 * 2 ** -25, 0x0002],
      [2 ** -26, 0x0000], [1023 * 2 ** -24, 0x03ff],
      [1 + 2 ** -11, 0x3c00], [1 + 3 * 2 ** -11, 0x3c02], [1 + 2 ** -10, 0x3c01], [0.1, 0x2e66], [1 / 3, 0x3555],
    ];
    for (const [x, h] of cases) assert.equal(toHalf(x), h, `toHalf(${x})`);
    assert.ok(Number.isNaN(fromHalf(toHalf(NaN))));
    assert.equal(toHalf(NaN) & 0x7c00, 0x7c00);
    assert.ok(toHalf(NaN) & 0x3ff, "NaN keeps a non-zero mantissa");
    assert.equal(fromHalf(0x7bff), 65504);
    assert.equal(fromHalf(0x0001), 2 ** -24);
    assert.equal(fromHalf(0x8000), -0);
    assert.equal(fromHalf(0xfc00), -Infinity);
    assert.equal(halfIsFinite(0x7c00), false);
    assert.equal(halfIsFinite(0x7bff), true);
  });

  it("matches an independent binary16 rounding on random float32 values", (t) => {
    if (!f16round) { t.skip("Math.f16round not available"); return; }
    const rnd = mulberry32(7);
    for (let i = 0; i < 200_000; i++) {
      const e = Math.floor(rnd() * 44) - 28;
      const x = Math.fround((rnd() * 2 - 1) * 2 ** e);
      const h = toHalf(x);
      const want: number = f16round(x);
      assert.equal(fromHalf(h), want, `x = ${x}`);
    }
  });

  it("round-trips every finite half exactly", () => {
    for (let h = 0; h < 0x10000; h++) {
      if (!halfIsFinite(h)) continue;
      assert.equal(toHalf(fromHalf(h)), h, `0x${h.toString(16)}`);
    }
  });

  it("is deterministic (same input, same bytes)", () => {
    const rnd = mulberry32(42);
    const src = Float32Array.from({ length: 4096 }, () => (rnd() - 0.5) * 3);
    const a = toHalfArray(src), b = toHalfArray(Float32Array.from(src));
    assert.deepEqual(Array.from(a), Array.from(b));
    const back = fromHalfArray(a);
    for (let i = 0; i < src.length; i++) assert.ok(Math.abs(back[i] - src[i]) <= Math.abs(src[i]) * 2 ** -11 + 2 ** -25);
  });
});
