// Tests du schéma Retouch (fx/schema : ranges, normalize, needs, summary).
// Lancement : npx tsx --test lib/video-editor/v2/fx/__tests__/*.test.ts
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CURVE_PRESET_IDS,
  FX_RANGES,
  activeParts,
  defaultOf,
  fxActive,
  fxEqual,
  fxGeoHash,
  fxNeeds,
  fxShapeError,
  fxStabHash,
  fxSummary,
  mergeFx,
  normalizeFx,
  partActive,
  rangeOf,
  readFx,
  replaceFxPatch,
  resolvePart,
} from "../schema";
import { FX_PARTS, HUE_BANDS, MAX_FX_JSON_BYTES, mulberry32, stableStringify, type ClipFx, type FxPart } from "../types";

const LUT_ID = "a".repeat(64);
const FORBIDDEN = /null|undefined|token|storage|fetch/i;

function safeJson(v: unknown): string {
  try {
    return JSON.stringify(v) ?? String(v);
  } catch {
    return "[unserialisable]";
  }
}

/** Lève-t-il, avec un message conforme aux règles d'explain() du MCP ? Renvoie le message. */
function strictError(raw: unknown): string {
  let msg = "";
  assert.throws(() => normalizeFx(raw, "strict"), (e: unknown) => {
    msg = (e as Error).message;
    return true;
  }, `no error for ${safeJson(raw)}`);
  assert.match(msg, /^[A-Z][^\n]*$/, msg);
  assert.ok(msg.length < 120, `too long: ${msg}`);
  assert.ok(!FORBIDDEN.test(msg), `forbidden word: ${msg}`);
  return msg;
}

/** fx brut aléatoire (valeurs valides) tiré de FX_RANGES. */
function randomFx(rnd: () => number, density = 0.25): Record<string, unknown> {
  const fx: Record<string, unknown> = {};
  const put = (path: string, v: unknown) => {
    const segs = path.split(".");
    let o = fx;
    for (const s of segs.slice(0, -1)) o = (o[s] ??= {}) as Record<string, unknown>;
    o[segs[segs.length - 1]] = v;
  };
  for (const s of FX_RANGES) {
    if (rnd() > density) continue;
    if (s.path === "lut.intensity") continue;
    if (s.kind === "int") put(s.path, Math.round(s.min! + rnd() * (s.max! - s.min!)));
    else if (s.kind === "bool") put(s.path, rnd() < 0.5);
    else if (s.kind === "enum") put(s.path, s.values![Math.floor(rnd() * s.values!.length)]);
  }
  if (rnd() < 0.3) {
    const n = 2 + Math.floor(rnd() * 7);
    const pts: [number, number][] = [];
    for (let i = 0; i < n; i++) pts.push([i / (n - 1), Math.min(1, Math.max(0, i / (n - 1) + (rnd() - 0.5) * 0.3))]);
    put("color.curves.master", pts);
    if (rnd() < 0.5) put("color.curves.preset", CURVE_PRESET_IDS[Math.floor(rnd() * CURVE_PRESET_IDS.length)]);
  }
  if (rnd() < 0.3) fx.lut = { id: LUT_ID, name: "Kodak 2383", size: 33, intensity: Math.round(rnd() * 100) };
  if (rnd() < 0.2) fx.on = false;
  if (rnd() < 0.2) fx.preset = "film-35";
  return fx;
}

describe("FX_RANGES", () => {
  it("covers every part with valid, capitalised and unique rows", () => {
    const paths = new Set<string>();
    const snakes = new Set<string>();
    for (const s of FX_RANGES) {
      assert.ok(!paths.has(s.path), `duplicate path ${s.path}`);
      paths.add(s.path);
      assert.ok(!snakes.has(s.snake), `duplicate snake ${s.snake}`);
      snakes.add(s.snake);
      assert.equal(s.path.split(".")[0], s.part);
      assert.match(s.label, /^[A-Z]/);
      assert.match(s.snake, /^[a-z_.]+$/);
      if (s.kind === "int") {
        assert.ok(typeof s.def === "number" && s.def >= s.min! && s.def <= s.max!, s.path);
        assert.ok(Number.isInteger(s.min) && Number.isInteger(s.max));
      }
      if (s.kind === "enum") assert.ok(s.values!.includes(s.def as never) || s.def === "", s.path);
      assert.equal(rangeOf(s.path), s);
    }
    for (const p of FX_PARTS) assert.ok(FX_RANGES.some((s) => s.part === p), p);
    assert.equal(FX_RANGES.filter((s) => s.part === "body").length, 11);
    assert.equal(FX_RANGES.filter((s) => s.path.startsWith("color.hsl.")).length, 24);
  });

  it("matches the spec table on sample rows", () => {
    assert.deepEqual(rangeOf("body.protect"), { path: "body.protect", part: "body", kind: "int", min: 0, max: 100, step: 1, def: 0, label: "Background protection", snake: "protect_background" });
    assert.equal(rangeOf("skin.texture")!.def, 60);
    assert.equal(rangeOf("skin.even")!.snake, "even_tone");
    assert.equal(rangeOf("color.hsl.red.h")!.label, "Color red hue");
    assert.equal(rangeOf("color.hsl.blue.l")!.snake, "hsl.blue.luminance");
    assert.equal(rangeOf("color.split.shadowSat")!.snake, "split_toning.shadow_amount");
    assert.equal(rangeOf("color.split.highlightHue")!.def, 40);
    assert.equal(rangeOf("grain.cadence")!.def, 30);
    assert.deepEqual(rangeOf("grain.cadence")!.values, [30, 24, 18, 12]);
    assert.equal(rangeOf("film.leakSeed")!.max, 9999);
    assert.equal(rangeOf("stabilize.maxZoom")!.max, 20);
    assert.equal(rangeOf("detail.protectSkin")!.def, true);
    assert.equal(rangeOf("lut.intensity")!.def, 100);
    assert.equal(rangeOf("nope"), undefined);
    assert.deepEqual([...CURVE_PRESET_IDS], ["soft", "strong", "matte", "faded"]);
    assert.equal(defaultOf("grain.size"), 35);
    assert.equal(defaultOf("on"), true);
    assert.equal(defaultOf("skin.look"), undefined);
  });
});

describe("normalizeFx strict", () => {
  it("rejects out-of-range values, wrong types and unknown keys with readable sentences", () => {
    assert.equal(strictError({ body: { waist: 101 } }), "Body waist must be between -100 and 100.");
    assert.equal(strictError({ body: { waist: "12" } }), "Body waist must be between -100 and 100.");
    assert.equal(strictError({ body: { waist: Number.NaN } }), "Body waist must be between -100 and 100.");
    assert.equal(strictError({ skin: { smooth: -1 } }), "Skin smoothing must be between 0 and 100.");
    assert.equal(strictError({ color: { hsl: { red: { h: 200 } } } }), "Color red hue must be between -100 and 100.");
    assert.equal(strictError({ color: { split: { shadowHue: 400 } } }), "Shadow tint hue must be between 0 and 360.");
    assert.equal(strictError({ grain: { response: "grainy" } }), "Grain response must be one of: film, flat, shadows.");
    assert.equal(strictError({ grain: { cadence: 25 } }), "Grain speed must be one of: 30, 24, 18, 12.");
    assert.equal(strictError({ stabilize: { mode: "on" } }), "Stabilize mode must be one of: off, smooth, lock.");
    assert.equal(strictError({ detail: { protectSkin: "yes" } }), "Protect skin must be true or false.");
    assert.equal(strictError({ stabilize: { rotation: 1 } }), "Stabilize rotation must be true or false.");
    assert.equal(strictError({ body: { tummy: 10 } }), "Unknown retouch setting: body.tummy.");
    assert.equal(strictError({ sparkle: 1 }), "Unknown retouch setting: sparkle.");
    assert.equal(strictError({ color: { hsl: { pink: { h: 1 } } } }), "Unknown retouch setting: color.hsl.pink.");
    assert.equal(strictError({ color: { hsl: { red: { hue: 1 } } } }), "Unknown retouch setting: color.hsl.red.hue.");
    assert.equal(strictError({ color: { curves: { luma: [[0, 0], [1, 1]] } } }), "Unknown retouch setting: color.curves.luma.");
    assert.equal(strictError({ lut: { id: "xyz", name: "A", size: 33 } }), "LUT id must be 64 hexadecimal characters.");
    assert.equal(strictError({ lut: { id: LUT_ID, name: "", size: 33 } }), "LUT name must be 1 to 80 characters long.");
    assert.equal(strictError({ lut: { id: LUT_ID, name: "A", size: 66 } }), "LUT size must be between 2 and 65.");
    assert.equal(strictError({ lut: { id: LUT_ID, name: "A", size: 33, intensity: 120 } }), "LUT intensity must be between 0 and 100.");
    assert.equal(strictError({ temporal: { denoise: 1 } }), "This retouch setting is not available yet.");
    assert.equal(strictError({ body: { zones: [] } }), "This retouch setting is not available yet.");
    assert.equal(strictError({ body: 5 }), "Body settings must be an object.");
    assert.equal(strictError({ on: "yes" }), "Retouch on/off must be true or false.");
    assert.equal(strictError({ v: 2 }), "Retouch settings version must be one of: 1.");
    strictError({ preset: "Not An Id!" });
    strictError("fx");
    strictError([1, 2]);
    // Une clé inconnue très longue reste un message court et sûr.
    strictError({ ["x".repeat(500)]: 1 });
  });

  it("validates curves: 2..8 pairs in [0, 1] with increasing x", () => {
    assert.equal(strictError({ color: { curves: { master: [[0, 0], [0.5, 0.6], [0.5, 0.7], [1, 1]] } } }), "Curve points must have increasing x values.");
    assert.equal(strictError({ color: { curves: { master: [[0.6, 0], [0.5, 1]] } } }), "Curve points must have increasing x values.");
    assert.equal(strictError({ color: { curves: { master: [[0, 0]] } } }), "Curve points must be between 2 and 8.");
    assert.equal(strictError({ color: { curves: { master: Array.from({ length: 9 }, (_, i) => [i / 8, i / 8]) } } }), "Curve points must be between 2 and 8.");
    assert.equal(strictError({ color: { curves: { master: [[0, 0], [1, 1.5]] } } }), "Curve point values must be between 0 and 1.");
    assert.equal(strictError({ color: { curves: { master: [[0, 0], [1, 1]], preset: "wavy" } } }), "Curve must be one of: soft, strong, matte, faded.");
    const ok = normalizeFx({ color: { curves: { master: [[0, 0.1], [1, 0.9]], preset: "matte" } } }, "strict");
    assert.deepEqual(ok, { color: { curves: { master: [[0, 0.1], [1, 0.9]], preset: "matte" } } });
  });

  it("caps the JSON at 8 KB", () => {
    assert.equal(strictError({ lut: { id: LUT_ID, name: "x".repeat(MAX_FX_JSON_BYTES), size: 33 } }), "Retouch settings are too large.");
    assert.equal(strictError({ color: { curves: { master: Array.from({ length: 2000 }, (_, i) => [i / 2000, 0.5]) } } }), "Retouch settings are too large.");
    // Un cycle n'est pas sérialisable.
    const cyc: Record<string, unknown> = { body: { waist: 10 } };
    cyc.self = cyc;
    assert.equal(strictError(cyc), "Invalid retouch settings.");
  });

  it("accepts valid input and returns the canonical form", () => {
    assert.deepEqual(normalizeFx({ v: 1, body: { waist: 24.4, hips: 0 }, grain: { amount: 0, size: 50 } }, "strict"), { body: { waist: 24 }, grain: { size: 50 } });
    assert.equal(normalizeFx(undefined, "strict"), undefined);
    assert.equal(normalizeFx(null, "strict"), undefined);
    assert.equal(normalizeFx({}, "strict"), undefined);
    assert.equal(normalizeFx({ on: false, preset: "film-35" }, "strict"), undefined, "on and preset alone are dropped");
    assert.deepEqual(normalizeFx({ on: false, preset: "film-35", film: { fade: 10 } }, "strict"), { on: false, preset: "film-35", film: { fade: 10 } });
    assert.deepEqual(normalizeFx({ on: true, film: { fade: 10 } }, "strict"), { film: { fade: 10 } });
    // Valeurs à la borne ± 1e-6 acceptées et rabotées.
    assert.deepEqual(normalizeFx({ body: { waist: 100.0000001 } }, "strict"), { body: { waist: 100 } });
  });
});

describe("normalizeFx lenient", () => {
  it("clamps, rounds and drops what is invalid, never throws", () => {
    assert.deepEqual(
      normalizeFx({ body: { waist: 250, hips: "x", tummy: 4, arms: -12.6 }, sparkle: 1, temporal: {}, grain: { response: "grainy", amount: 20 } }, "lenient"),
      { body: { waist: 100, arms: -13 }, grain: { amount: 20 } },
    );
    assert.equal(normalizeFx("fx", "lenient"), undefined);
    assert.equal(normalizeFx({ body: { waist: -0.2 } }, "lenient"), undefined);
    assert.deepEqual(normalizeFx({ lut: { id: LUT_ID.toUpperCase(), name: "  My\u0000 LUT ", size: 70.2, intensity: 100 } }, "lenient"), { lut: { id: LUT_ID, name: "My LUT", size: 65 } });
    assert.equal(normalizeFx({ lut: { id: "bad", name: "A", size: 33 } }, "lenient"), undefined);
    assert.deepEqual(normalizeFx({ lut: { id: LUT_ID, size: 17 } }, "lenient"), { lut: { id: LUT_ID, name: "LUT", size: 17 } });
    const emoji = normalizeFx({ lut: { id: LUT_ID, name: "a" + "\u{1F600}".repeat(50), size: 17 } }, "lenient")!.lut!.name;
    assert.equal(emoji.length, 79, "never splits a surrogate pair");
    assert.ok(!/[\ud800-\udbff]$/.test(emoji));
    const cyc: Record<string, unknown> = { body: { waist: 10 } };
    cyc.self = cyc;
    assert.deepEqual(normalizeFx(cyc, "lenient"), { body: { waist: 10 } });
    const throwing = { get body(): unknown { throw new Error("boom"); } };
    assert.equal(normalizeFx(throwing, "lenient"), undefined);
  });

  it("repairs curves: sorts, clamps, drops duplicates and identities", () => {
    assert.deepEqual(normalizeFx({ color: { curves: { master: [[1, 1.4], [0, 0.1], [0.5, 0.5], [0.5, 0.9]] } } }, "lenient"), { color: { curves: { master: [[0, 0.1], [0.5, 0.5], [1, 1]] } } });
    assert.equal(normalizeFx({ color: { curves: { master: [[0, 0], [0.5, 0.5], [1, 1]], preset: "soft" } } }, "lenient"), undefined, "identity curve with a marker only");
    assert.equal(normalizeFx({ color: { curves: { master: [[0, 0]] } } }, "lenient"), undefined);
    // Diagonale qui ne couvre pas [0, 1] : pas une identité (extension constante).
    assert.ok(normalizeFx({ color: { curves: { r: [[0.2, 0.2], [0.8, 0.8]] } } }, "lenient"));
  });

  it("canonical form drops defaults but keeps a lone non-default value", () => {
    assert.deepEqual(normalizeFx({ grain: { size: 50 } }, "lenient"), { grain: { size: 50 } });
    assert.equal(normalizeFx({ grain: { size: 35, amount: 0, response: "film", cadence: 30 } }, "lenient"), undefined);
    assert.deepEqual(normalizeFx({ skin: { texture: 60, smooth: 30, look: "dewy" } }, "lenient"), { skin: { smooth: 30, look: "dewy" } });
    assert.deepEqual(normalizeFx({ detail: { protectSkin: true, sharpen: 10 } }, "lenient"), { detail: { sharpen: 10 } });
    assert.deepEqual(normalizeFx({ detail: { protectSkin: false } }, "lenient"), { detail: { protectSkin: false } });
    assert.deepEqual(normalizeFx({ color: { hsl: { red: { h: 0, s: 0 }, blue: { s: 12 } } } }, "lenient"), { color: { hsl: { blue: { s: 12 } } } });
    // Une teinte sans quantité n'est pas gardée.
    assert.deepEqual(normalizeFx({ color: { split: { shadowHue: 180, highlightHue: 20, highlightSat: 10, balance: 5 } } }, "lenient"), { color: { split: { highlightHue: 20, highlightSat: 10, balance: 5 } } });
    assert.equal(normalizeFx({ color: { split: { shadowHue: 180 } } }, "lenient"), undefined);
    assert.deepEqual(normalizeFx({ lut: { id: LUT_ID, name: "A", size: 33, intensity: 0 } }, "lenient"), { lut: { id: LUT_ID, name: "A", size: 33, intensity: 0 } });
    assert.deepEqual(normalizeFx({ stabilize: { mode: "smooth", strength: 50, maxZoom: 10, target: "face" } }, "lenient"), { stabilize: { mode: "smooth" } });
    // Ordre des clés stable (ordre de la table), quel que soit l'ordre d'entrée.
    assert.equal(JSON.stringify(normalizeFx({ body: { legs: 5, waist: 3 } }, "lenient")), '{"body":{"waist":3,"legs":5}}');
  });

  it("is idempotent and agrees with strict on valid random input", () => {
    const rnd = mulberry32(7);
    for (let i = 0; i < 400; i++) {
      const raw = randomFx(rnd);
      const s = normalizeFx(raw, "strict");
      const l = normalizeFx(raw, "lenient");
      assert.deepEqual(s, l);
      assert.deepEqual(normalizeFx(l, "strict"), l, "canonical is a fixed point");
    }
  });
});

describe("mergeFx", () => {
  const cur = normalizeFx({
    body: { waist: 20, legs: 10 },
    color: { contrast: 10, hsl: { red: { h: 10, s: 5 }, blue: { l: 8 } }, split: { shadowHue: 200, shadowSat: 20 }, curves: { master: [[0, 0.1], [1, 0.9]], preset: "matte" } },
    lut: { id: LUT_ID, name: "Kodak 2383", size: 33 },
    grain: { amount: 30 },
  }, "strict");

  it("merges each part key by key", () => {
    const m = mergeFx(cur, { body: { hips: 15, legs: 0 }, grain: { size: 60 } })!;
    assert.deepEqual(m.body, { waist: 20, hips: 15 });
    assert.deepEqual(m.grain, { amount: 30, size: 60 });
    assert.deepEqual(m.color, cur!.color, "untouched parts stay");
  });

  it("merges hsl per band and split key by key, replaces curves", () => {
    const m = mergeFx(cur, { color: { hsl: { red: { s: 0 }, green: { h: -20 } }, split: { highlightHue: 30, highlightSat: 15 }, curves: { r: [[0, 0.2], [1, 1]] } } })!;
    assert.deepEqual(m.color!.hsl, { red: { h: 10 }, green: { h: -20 }, blue: { l: 8 } });
    assert.deepEqual(m.color!.split, { shadowHue: 200, shadowSat: 20, highlightHue: 30, highlightSat: 15 });
    assert.deepEqual(m.color!.curves, { r: [[0, 0.2], [1, 1]] }, "curves replaced whole");
    assert.equal(m.color!.contrast, 10);
    // Une bande à null est retirée (le contrat type le permet par { h: 0, s: 0, l: 0 } ; null est toléré).
    const n = mergeFx(cur, { color: { hsl: { red: null as unknown as undefined }, split: null, curves: null } })!;
    assert.deepEqual(mergeFx(cur, { color: { hsl: { red: { h: 0, s: 0, l: 0 } } } })!.color!.hsl, { blue: { l: 8 } });
    assert.deepEqual(n.color, { contrast: 10, hsl: { blue: { l: 8 } } });
  });

  it("null removes a part, a value or the preset marker", () => {
    const m = mergeFx({ ...cur!, preset: "film-35" }, { grain: null, preset: null, body: { waist: null as unknown as number } })!;
    assert.equal(m.grain, undefined);
    assert.equal(m.preset, undefined);
    assert.deepEqual(m.body, { legs: 10 });
    assert.equal(mergeFx({ body: { waist: 10 } }, { body: null }), undefined, "nothing left");
  });

  it("LUT: intensity updates the LUT in place, needs a LUT, a new id replaces it", () => {
    assert.deepEqual(mergeFx(cur, { lut: { intensity: 60 } })!.lut, { id: LUT_ID, name: "Kodak 2383", size: 33, intensity: 60 });
    assert.deepEqual(mergeFx(mergeFx(cur, { lut: { intensity: 60 } }), { lut: { intensity: 100 } })!.lut, { id: LUT_ID, name: "Kodak 2383", size: 33 });
    assert.throws(() => mergeFx({ body: { waist: 10 } }, { lut: { intensity: 50 } }), { message: "Import a LUT first." });
    assert.throws(() => mergeFx(undefined, { lut: { intensity: 50 } }), { message: "Import a LUT first." });
    const other = "b".repeat(64);
    assert.deepEqual(mergeFx(cur, { lut: { id: other, name: "Fuji", size: 17 } })!.lut, { id: other, name: "Fuji", size: 17 });
    assert.equal(mergeFx(cur, { lut: null })!.lut, undefined);
  });

  it("validates the merged result strictly and reads the current fx leniently", () => {
    assert.throws(() => mergeFx(cur, { body: { waist: 300 } }), { message: "Body waist must be between -100 and 100." });
    assert.throws(() => mergeFx(cur, { sparkle: 1 } as never), { message: "Unknown retouch setting: sparkle." });
    // Un fx enregistré par une version plus récente (clé inconnue) ne bloque pas les modifications.
    const future = { body: { waist: 10, zones: [1] }, futurePart: { a: 1 } } as unknown as ClipFx;
    assert.deepEqual(mergeFx(future, { body: { hips: 5 } }), { body: { waist: 10, hips: 5 } });
    assert.throws(() => mergeFx(cur, "x" as never), { message: "Retouch settings must be an object." });
  });

  it("on: false is kept, on: true is the default", () => {
    const off = mergeFx(cur, { on: false })!;
    assert.equal(off.on, false);
    assert.equal(mergeFx(off, { on: true })!.on, undefined);
  });

  it("replaceFxPatch gives exactly the target from any current fx", () => {
    const rnd = mulberry32(11);
    for (let i = 0; i < 300; i++) {
      const a = normalizeFx(randomFx(rnd), "lenient");
      const b = normalizeFx(randomFx(rnd), "lenient");
      const patch = replaceFxPatch(b);
      const got = patch === null ? undefined : mergeFx(a, patch);
      assert.deepEqual(got, b);
    }
    assert.equal(replaceFxPatch(undefined), null);
  });
});

describe("fxShapeError", () => {
  it("accepts every canonical output and unknown keys", () => {
    const rnd = mulberry32(3);
    for (let i = 0; i < 400; i++) {
      const c = normalizeFx(randomFx(rnd, 0.6), "lenient");
      if (c) assert.equal(fxShapeError(c), null, JSON.stringify(c));
    }
    assert.equal(fxShapeError({ future: { a: 1, b: "x", c: [1, 2], d: [[0, 1]] } }), null);
    assert.equal(fxShapeError({}), null);
  });

  it("rejects non-objects, bad leaves, depth over 4 and over 8 KB", () => {
    for (const bad of [null, undefined, 1, "x", [], [1], true]) assert.equal(fxShapeError(bad), "Invalid retouch settings.");
    assert.equal(fxShapeError({ a: { b: { c: { d: 1 } } } }), null, "depth 4 is fine");
    assert.equal(fxShapeError({ a: { b: { c: { d: { e: 1 } } } } }), "Invalid retouch settings.");
    assert.equal(fxShapeError({ a: Number.POSITIVE_INFINITY }), "Invalid retouch settings.");
    assert.equal(fxShapeError({ a: null }), "Invalid retouch settings.");
    assert.equal(fxShapeError({ a: "x".repeat(101) }), "Invalid retouch settings.");
    assert.equal(fxShapeError({ a: Array.from({ length: 17 }, () => 1) }), "Invalid retouch settings.");
    assert.equal(fxShapeError({ a: [[1, 2, 3]] }), "Invalid retouch settings.");
    assert.equal(fxShapeError({ a: [{ x: 1 }] }), "Invalid retouch settings.");
    assert.equal(fxShapeError({ a: new Date() }), "Invalid retouch settings.");
    const big: Record<string, string> = {};
    for (let i = 0; i < 200; i++) big[`k${i}`] = "x".repeat(50);
    assert.equal(fxShapeError(big), "Retouch settings are too large.");
  });
});

describe("readFx", () => {
  it("is lenient and memoised per fx object", () => {
    const fx = { body: { waist: 300 }, junk: 1 };
    const a = readFx({ fx });
    assert.deepEqual(a, { body: { waist: 100 } });
    assert.equal(readFx({ fx }), a, "same object returned");
    assert.equal(readFx({}), undefined);
    assert.equal(readFx({ fx: "x" }), undefined);
    assert.equal(readFx(null), undefined);
    const neutral = { grain: { amount: 0 } };
    assert.equal(readFx({ fx: neutral }), undefined);
    assert.equal(readFx({ fx: neutral }), undefined);
  });
});

describe("activity and needs", () => {
  it("partActive follows the §3.4 table", () => {
    const cases: [FxPart, unknown, boolean][] = [
      ["body", { protect: 80 }, false],
      ["body", { waist: 1 }, true],
      ["body", { waist: 0.3 }, false],
      ["face", { lips: -5 }, true],
      ["skin", { texture: 90, look: "dewy" }, false],
      ["skin", { glow: -20 }, true],
      ["skin", { circles: 5 }, true],
      ["color", { hsl: { red: { h: 0 } } }, false],
      ["color", { hsl: { red: { l: 3 } } }, true],
      ["color", { split: { shadowHue: 100, balance: 20 } }, false],
      ["color", { split: { highlightSat: 1 } }, true],
      ["color", { curves: { master: [[0, 0], [1, 1]] } }, false],
      ["color", { curves: { g: [[0, 0], [1, 0.9]] } }, true],
      ["color", { exposure: -3 }, true],
      ["lut", { id: LUT_ID, name: "A", size: 33 }, true],
      ["lut", { id: LUT_ID, name: "A", size: 33, intensity: 0 }, false],
      ["lut", { intensity: 50 }, false],
      ["grain", { size: 80, roughness: 10 }, false],
      ["grain", { amount: 1 }, true],
      ["film", { bloomRadius: 90, vignetteFeather: 10 }, false],
      ["film", { vignette: -10 }, true],
      ["film", { leak: 5 }, true],
      ["detail", { protectSkin: false }, false],
      ["detail", { clarity: -5 }, true],
      ["stabilize", { strength: 90, target: "body" }, false],
      ["stabilize", { mode: "lock" }, true],
    ];
    for (const [part, v, want] of cases) assert.equal(partActive(part, v), want, `${part} ${JSON.stringify(v)}`);
  });

  it("fxActive needs a visible effect and on !== false", () => {
    assert.equal(fxActive(undefined), false);
    assert.equal(fxActive({ grain: { size: 50 } }), false);
    assert.equal(fxActive({ grain: { amount: 10 } }), true);
    assert.equal(fxActive({ on: false, grain: { amount: 10 } }), false);
    assert.deepEqual(activeParts({ on: false, grain: { amount: 10 }, body: { protect: 3 }, detail: { sharpen: 4 } }), ["grain", "detail"]);
  });

  it("fxNeeds truth table", () => {
    const L = (fx: ClipFx, still = false) => fxNeeds(fx, { still }).level;
    assert.equal(L({ skin: { smooth: 30 } }), "face", "skin needs only the face");
    assert.equal(L({ face: { eyes: 10 } }), "face");
    assert.equal(L({ body: { waist: 10 } }), "body");
    assert.equal(L({ body: { waist: 10 }, skin: { smooth: 5 } }), "body");
    assert.equal(L({ stabilize: { mode: "smooth" } }), "face", "default target is the face");
    assert.equal(L({ stabilize: { mode: "smooth", target: "body" } }), "body");
    assert.equal(L({ stabilize: { mode: "smooth", target: "body" } }, true), null, "a still never stabilises");
    assert.equal(L({ grain: { amount: 20 }, color: { contrast: 5 }, lut: { id: LUT_ID, name: "A", size: 33 } }), null);

    const n = fxNeeds({ body: { waist: 10 }, skin: { smooth: 5 }, lut: { id: LUT_ID, name: "A", size: 33 }, stabilize: { mode: "lock" } });
    assert.deepEqual(n, { active: true, level: "body", geometry: true, stabilize: true, features: true, liveMask: true, lut: true, parts: ["body", "skin", "lut", "stabilize"] });
    const still = fxNeeds({ stabilize: { mode: "lock" } }, { still: true });
    assert.equal(still.active, false);
    assert.equal(still.stabilize, false);
    assert.deepEqual(fxNeeds({ face: { jaw: 4 } }), { active: true, level: "face", geometry: true, stabilize: false, features: false, liveMask: false, lut: false, parts: ["face"] });
    assert.equal(fxNeeds({ detail: { sharpen: 10 } }).liveMask, true, "skin-protected sharpening needs the live mask");
    assert.equal(fxNeeds({ detail: { sharpen: 10, protectSkin: false } }).liveMask, false);
    assert.equal(fxNeeds({ detail: { denoise: 10 } }).liveMask, false);
    assert.equal(fxNeeds({ detail: { clarity: -10 } }).liveMask, true);
    assert.equal(fxNeeds({ on: false, body: { waist: 10 } }).active, false);
    assert.equal(fxNeeds({ on: false, body: { waist: 10 } }).level, null);
    assert.equal(fxNeeds(undefined).active, false);
  });

  it("geoHash and stabHash are stable and track only their parts", () => {
    const a: ClipFx = { body: { waist: 10 }, face: { eyes: 5 }, grain: { amount: 20 } };
    const h = fxGeoHash(a);
    assert.match(h, /^[0-9a-f]{8}$/);
    assert.equal(fxGeoHash({ face: { eyes: 5 }, body: { waist: 10 } }), h, "key order does not matter");
    assert.equal(fxGeoHash({ ...a, grain: { amount: 90 }, color: { contrast: 50 } }), h, "colour does not change geometry");
    assert.equal(fxGeoHash({ ...a, body: { waist: 10.2 } }), h, "canonical values");
    assert.notEqual(fxGeoHash({ ...a, body: { waist: 11 } }), h);
    assert.notEqual(fxGeoHash({ ...a, face: { eyes: 6 } }), h);
    assert.notEqual(fxGeoHash({ ...a, body: { waist: 10, protect: 20 } }), h);
    assert.notEqual(fxGeoHash({ ...a, on: false }), h);
    for (const s of FX_RANGES.filter((r) => (r.part === "body" || r.part === "face") && r.kind === "int")) {
      const v = (s.def as number) === s.max ? s.min! : (s.def as number) + 1;
      const [part, key] = s.path.split(".");
      assert.notEqual(fxGeoHash({ ...a, [part]: { ...(a as Record<string, object>)[part], [key]: v } } as ClipFx), h, s.path);
    }
    const st = fxStabHash({ stabilize: { mode: "smooth" } });
    assert.equal(fxStabHash({ stabilize: { mode: "smooth", strength: 50 }, body: { waist: 40 } }), st);
    assert.notEqual(fxStabHash({ stabilize: { mode: "smooth", strength: 60 } }), st);
    assert.equal(fxGeoHash(undefined), fxGeoHash({}));
  });
});

describe("resolvePart", () => {
  it("fills every key with its default", () => {
    const b = resolvePart("body", { waist: 12 });
    assert.equal(b.waist, 12);
    assert.equal(b.hips, 0);
    assert.equal(b.protect, 0);
    assert.equal(Object.keys(b).length, 11);
    const s = resolvePart("skin", undefined);
    assert.equal(s.texture, 60);
    assert.equal(s.look, undefined);
    assert.equal(resolvePart("skin", { look: "dewy" }).look, "dewy");
    const c = resolvePart("color", { hsl: { red: { h: 5 } }, split: { shadowSat: 10 } });
    assert.deepEqual(c.hsl.red, { h: 5, s: 0, l: 0 });
    assert.deepEqual(c.hsl.magenta, { h: 0, s: 0, l: 0 });
    assert.deepEqual(c.split, { shadowHue: 210, shadowSat: 10, highlightHue: 40, highlightSat: 0, balance: 0 });
    assert.deepEqual(c.curves, {});
    assert.equal(Object.keys(c.hsl).length, HUE_BANDS.length);
    assert.equal(resolvePart("lut", undefined), null);
    assert.deepEqual(resolvePart("lut", { id: LUT_ID, name: "A", size: 33 }), { id: LUT_ID, name: "A", size: 33, intensity: 100 });
    assert.deepEqual(resolvePart("grain", { amount: 500 }), { amount: 100, size: 35, roughness: 40, color: 15, response: "film", cadence: 30 });
    assert.deepEqual(resolvePart("stabilize", {}), { mode: "off", target: "face", strength: 50, maxZoom: 10, rotation: false });
    assert.deepEqual(resolvePart("detail", {}), { sharpen: 0, clarity: 0, denoise: 0, protectSkin: true });
  });
});

describe("fxSummary", () => {
  it("lists active parts with non-default values under snake names", () => {
    const s = fxSummary({
      body: { waist: 24 },
      skin: { even: 20, texture: 70 },
      grain: { amount: 30, size: 40 },
      film: { bloomRadius: 80 }, // inactive part
      color: { hsl: { red: { h: 10 } }, split: { shadowHue: 200, shadowSat: 15 }, curves: { master: [[0, 0.1], [1, 1]], preset: "matte" } },
      lut: { id: LUT_ID, name: "Kodak 2383", size: 33, intensity: 60 },
    });
    assert.deepEqual(s, {
      body: { waist: 24 },
      skin: { texture: 70, even_tone: 20 },
      color: { hsl: { red: { hue: 10 } }, split_toning: { shadow_hue: 200, shadow_amount: 15 }, curve: "matte" },
      lut: { name: "Kodak 2383", id: LUT_ID, intensity: 60 },
      grain: { amount: 30, size: 40 },
      needsAnalysis: "body",
    });
    assert.equal(fxSummary(undefined), null);
    assert.equal(fxSummary({ grain: { size: 50 } }), null, "neutral fx is absent");
    assert.deepEqual(fxSummary({ film: { bloomRadius: 70, bloom: 20 } }), { film: { bloom: 20, bloom_radius: 70 } });
  });

  it("flags a paused retouch, the active card and the analysis level", () => {
    assert.deepEqual(fxSummary({ on: false, skin: { smooth: 30 } }), { skin: { smooth: 30 }, paused: true, needsAnalysis: "face" });
    const card = fxSummary({ preset: "film-35", grain: { amount: 30, roughness: 45, color: 12, cadence: 24 }, film: { fade: 12, halation: 25, vignette: 15, vignetteFeather: 60 }, color: { contrast: 8, saturation: -8 } })!;
    assert.equal(card.preset, "film-35");
    assert.equal(card.needsAnalysis, undefined);
    assert.equal(fxSummary({ preset: "film-35", grain: { amount: 5 } })!.preset, undefined, "marker of a card no longer matching");
  });
});

describe("fxEqual", () => {
  it("compares canonical forms", () => {
    assert.ok(fxEqual({ body: { waist: 10, hips: 0 } }, { body: { waist: 10.1 } }));
    assert.ok(fxEqual(undefined, { grain: { amount: 0 } }));
    assert.ok(!fxEqual({ body: { waist: 10 } }, { body: { waist: 11 } }));
    assert.equal(stableStringify(normalizeFx({ body: { legs: 1, waist: 2 } }, "lenient")), stableStringify({ body: { waist: 2, legs: 1 } }));
  });
});
