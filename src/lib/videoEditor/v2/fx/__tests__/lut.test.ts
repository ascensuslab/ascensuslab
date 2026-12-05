// LUT 3D (gpu/lut.ts + interpolation tétraédrique de gpu/color-ref.ts) : lecture .cube,
// FXL1 aller-retour, identité sha256, LUT identité exacte.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";
import { decodeFxl, encodeFxl, identityLut, LUT_TOO_LARGE, LUT_UNREADABLE, lutId, parseCube, sha256Hex, sha256HexSync } from "../gpu/lut";
import { lutSampleTetra, lutToFloat, type Vec3 } from "../gpu/color-ref";
import { fromHalf } from "../gpu/half";
import { mulberry32 } from "../types";

function cubeText(n: number, f: (r: number, g: number, b: number) => Vec3, head = ""): string {
  const lines = [head, `LUT_3D_SIZE ${n}`];
  for (let b = 0; b < n; b++) for (let g = 0; g < n; g++) for (let r = 0; r < n; r++) {
    const v = f(r / (n - 1), g / (n - 1), b / (n - 1));
    lines.push(v.map((x) => x.toFixed(6)).join(" "));
  }
  return lines.join("\n");
}

describe(".cube parsing", () => {
  it("reads TITLE, comments, DOMAIN and R-fastest data", () => {
    const text = [
      "# Created by a test",
      'TITLE "Warm print"',
      "",
      "LUT_3D_SIZE 2",
      "DOMAIN_MIN 0 0 0",
      "DOMAIN_MAX 1 1 1 # trailing comment",
      "0 0 0",
      "1 0 0",
      "0 1 0",
      "1 1 0",
      "0 0 1",
      "1 0 1",
      "0 1 1",
      "1 1 1",
    ].join("\r\n");
    const d = parseCube(text);
    assert.equal(d.size, 2);
    assert.equal(d.title, "Warm print");
    assert.deepEqual(d.domainMin, [0, 0, 0]);
    assert.deepEqual(d.domainMax, [1, 1, 1]);
    // Entrée 1 = (r=1, g=0, b=0) : R varie le plus vite.
    assert.deepEqual([1, 0, 0], Array.from(d.data.slice(3, 6), fromHalf));
    assert.deepEqual([0, 1, 0], Array.from(d.data.slice(6, 9), fromHalf));
    assert.deepEqual([0, 0, 1], Array.from(d.data.slice(12, 15), fromHalf));
  });

  it("accepts a custom DOMAIN and LUT_3D_INPUT_RANGE", () => {
    const a = parseCube(cubeText(3, (r, g, b) => [r, g, b], "DOMAIN_MIN -0.1 0 0\nDOMAIN_MAX 1.5 2 1"));
    assert.deepEqual(a.domainMin, [-0.1, 0, 0]);
    assert.deepEqual(a.domainMax, [1.5, 2, 1]);
    const b = parseCube(cubeText(3, (r, g, b) => [r, g, b], "LUT_3D_INPUT_RANGE 0 4"));
    assert.deepEqual(b.domainMax, [4, 4, 4]);
  });

  it("rejects 1D LUTs, wrong counts, NaN, junk and sizes over 65", () => {
    assert.throws(() => parseCube("LUT_1D_SIZE 4\n0 0 0\n0.3 0.3 0.3\n0.6 0.6 0.6\n1 1 1"), { message: LUT_UNREADABLE });
    const ok = cubeText(2, (r, g, b) => [r, g, b]);
    assert.throws(() => parseCube(ok.split("\n").slice(0, -1).join("\n")), { message: LUT_UNREADABLE }, "missing line");
    assert.throws(() => parseCube(`${ok}\n0 0 0`), { message: LUT_UNREADABLE }, "extra line");
    assert.throws(() => parseCube(ok.replace(/\n1\.000000 1\.000000 1\.000000$/, "\nnan 1 1")), { message: LUT_UNREADABLE });
    assert.throws(() => parseCube(ok.replace(/\n1\.000000 1\.000000 1\.000000$/, "\n1 1")), { message: LUT_UNREADABLE });
    assert.throws(() => parseCube(ok.replace(/\n1\.000000 1\.000000 1\.000000$/, "\n1 1 1x")), { message: LUT_UNREADABLE });
    assert.throws(() => parseCube("LUT_3D_SIZE 66\n"), { message: LUT_TOO_LARGE });
    assert.throws(() => parseCube("LUT_3D_SIZE 1\n0 0 0"), { message: LUT_UNREADABLE });
    assert.throws(() => parseCube("0 0 0\nLUT_3D_SIZE 2"), { message: LUT_UNREADABLE });
    assert.throws(() => parseCube("DOMAIN_MIN 1 1 1\nDOMAIN_MAX 0 0 0\n" + ok), { message: LUT_UNREADABLE });
    assert.throws(() => parseCube(""), { message: LUT_UNREADABLE });
    assert.equal(parseCube(cubeText(65, (r, g, b) => [r, g, b])).size, 65);
  });
});

describe("FXL1", () => {
  it("round-trips exactly and has the documented size", () => {
    const rnd = mulberry32(3);
    const d = parseCube(cubeText(17, (r, g, b) => [r * 0.9 + rnd() * 0.05, g ** 1.1, b * 0.8 + 0.1], 'TITLE "x"'));
    const bytes = encodeFxl(d);
    assert.equal(bytes.length, 32 + 6 * 17 ** 3);
    assert.equal(String.fromCharCode(...bytes.slice(0, 4)), "FXL1");
    const back = decodeFxl(bytes);
    assert.equal(back.size, 17);
    assert.deepEqual(back.domainMin, d.domainMin);
    assert.deepEqual(back.domainMax, d.domainMax);
    assert.deepEqual(Array.from(back.data), Array.from(d.data));
    assert.deepEqual(Array.from(encodeFxl(back)), Array.from(bytes), "re-encoding gives identical bytes");
  });

  it("rejects bad magic, version, length and NaN cells", () => {
    const bytes = encodeFxl(identityLut(3));
    const bad = (mut: (b: Uint8Array) => void) => { const b = bytes.slice(); mut(b); return b; };
    assert.throws(() => decodeFxl(bad((b) => { b[0] = 0x41; })), { message: LUT_UNREADABLE });
    assert.throws(() => decodeFxl(bad((b) => { b[4] = 9; })), { message: LUT_UNREADABLE });
    assert.throws(() => decodeFxl(bytes.slice(0, bytes.length - 2)), { message: LUT_UNREADABLE });
    assert.throws(() => decodeFxl(bad((b) => { b[33] = 0x7e; b[32] = 0x00; })), { message: LUT_UNREADABLE }, "NaN half");
    assert.throws(() => decodeFxl(bad((b) => { b[6] = 66; })), { message: LUT_TOO_LARGE });
  });

  it("the id is the sha256 hex of the FXL1 bytes (subtle and JS fallback agree)", async () => {
    const bytes = encodeFxl(identityLut(5));
    const id = await lutId(bytes);
    assert.match(id, /^[0-9a-f]{64}$/);
    assert.equal(id, createHash("sha256").update(bytes).digest("hex"));
    assert.equal(sha256HexSync(bytes), id);
    for (const s of ["", "abc", "a".repeat(55), "a".repeat(56), "a".repeat(64), "a".repeat(1000)]) {
      const b = new TextEncoder().encode(s);
      assert.equal(sha256HexSync(b), createHash("sha256").update(b).digest("hex"), `len ${s.length}`);
      assert.equal(await sha256Hex(b), createHash("sha256").update(b).digest("hex"));
    }
  });
});

describe("tetrahedral interpolation (CPU reference of the shader)", () => {
  it("an identity LUT is exact", () => {
    for (const n of [2, 17, 33, 65]) {
      const L = lutToFloat(identityLut(n));
      const rnd = mulberry32(n);
      for (let i = 0; i < 2000; i++) {
        const c: Vec3 = [rnd(), rnd(), rnd()];
        const o = lutSampleTetra(L, c);
        for (let k = 0; k < 3; k++) assert.ok(Math.abs(o[k] - c[k]) < 1e-6, `n=${n} ${c} → ${o}`);
      }
    }
  });

  it("reproduces grid nodes exactly and stays continuous across the 6 tetrahedra", () => {
    const d = parseCube(cubeText(9, (r, g, b) => [r * r, Math.sqrt(g), (r + b) / 2]));
    const L = lutToFloat(d);
    const node = lutSampleTetra(L, [0.5, 0.25, 0.75]);
    const i = ((6 * 9 + 2) * 9 + 4) * 3;
    assert.deepEqual(node.map((x) => +x.toFixed(6)), [L.rgb[i], L.rgb[i + 1], L.rgb[i + 2]].map((x) => +x.toFixed(6)));
    // Petit pas à travers une diagonale (fr = fg) : pas de saut.
    const a = lutSampleTetra(L, [0.3, 0.3 + 1e-7, 0.1]), b = lutSampleTetra(L, [0.3 + 1e-7, 0.3, 0.1]);
    for (let k = 0; k < 3; k++) assert.ok(Math.abs(a[k] - b[k]) < 1e-5);
  });

  it("remaps the file's domain", () => {
    const d = identityLut(5);
    const L = lutToFloat({ ...d, domainMin: [0, 0, 0], domainMax: [2, 2, 2] });
    const o = lutSampleTetra(L, [1, 0.5, 2]);
    assert.ok(Math.abs(o[0] - 0.5) < 1e-6 && Math.abs(o[1] - 0.25) < 1e-6 && Math.abs(o[2] - 1) < 1e-6);
  });
});
