// Tests des cartes et puces Retouch (fx/schema/presets.ts), valeurs exactes de la spec §4.
// Lancement : npx tsx --test lib/video-editor/v2/fx/__tests__/*.test.ts
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  BODY_CHIPS,
  COLOR_CHIPS,
  CURVE_PRESETS,
  CURVE_PRESET_IDS,
  FACE_CHIPS,
  GRAIN_STOCKS,
  RETOUCH_PRESETS,
  RETOUCH_PRESET_IDS,
  SKIN_LOOKS,
  STAB_CHIPS,
  applyCard,
  applyChip,
  cardActive,
  cardById,
  chipActive,
  fxActive,
  fxNeeds,
  grainCellPx,
  normalizeFx,
  removeCard,
  resetChip,
  toggleCard,
  toggleChip,
  type FxChip,
} from "../schema";
import { FX_BODY_KEYS, FX_FACE_KEYS, type ClipFx } from "../types";

const ALL_CHIPS: readonly FxChip[] = [...BODY_CHIPS, ...FACE_CHIPS, ...SKIN_LOOKS, ...COLOR_CHIPS, ...CURVE_PRESETS, ...GRAIN_STOCKS, ...STAB_CHIPS];
const card = (id: string) => cardById(id)!;

describe("cards (RETOUCH_PRESETS)", () => {
  it("are the 14 cards of §4.2, in order, with the exact values", () => {
    assert.deepEqual(RETOUCH_PRESETS.map((c) => c.id), [...RETOUCH_PRESET_IDS]);
    assert.equal(RETOUCH_PRESETS.length, 14);
    const golden: Record<string, [string, object, string?]> = {
      "natural-glow": ["Natural glow", { skin: { smooth: 30, texture: 70, even: 15, conceal: 10, glow: 12, brighten: 6 }, color: { vibrance: 8 }, detail: { sharpen: 12 } }],
      "soft-skin": ["Soft skin", { skin: { smooth: 48, texture: 55, even: 30, conceal: 25, brighten: 10, shine: 25 }, detail: { denoise: 15 } }],
      "fresh-face": ["Fresh face", { skin: { smooth: 20, texture: 70, teeth: 30, eyes: 30, circles: 35 } }],
      snatched: ["Snatched", { body: { waist: 24, hips: 12, thighs: 10, arms: 10, legs: 16 } }, "body"],
      curvy: ["Curvy", { body: { waist: 34, hips: 34, breasts: 22, legs: 10 } }, "body"],
      slim: ["Slim", { body: { waist: 26, hips: -10, belly: 22, thighs: 22, arms: 22, shoulders: 6, legs: 18 } }, "body"],
      "v-face": ["V-face", { face: { width: 18, jaw: 25, chin: 8, eyes: 8 } }, "face"],
      "clean-crisp": ["Clean & crisp", { detail: { denoise: 25, sharpen: 35, clarity: 15 }, color: { vibrance: 10, contrast: 6 } }],
      "film-35": ["Film 35", { grain: { amount: 30, size: 35, roughness: 45, color: 12, response: "film", cadence: 24 }, film: { fade: 12, halation: 25, vignette: 15, vignetteFeather: 60 }, color: { contrast: 8, saturation: -8 } }],
      "film-16": ["Film 16", { grain: { amount: 26, size: 45, roughness: 45, color: 8, cadence: 24 }, film: { fade: 18, halation: 30, vignette: 22 }, color: { contrast: 10, saturation: -12, temperature: 6 } }],
      "super-8": ["Super 8", { grain: { amount: 32, size: 65, roughness: 55, color: 10, response: "shadows", cadence: 18 }, film: { fade: 24, halation: 35, aberration: 20, vignette: 32, leak: 25, leakHue: 28 }, color: { temperature: 15, contrast: 12, saturation: -14 } }],
      dreamy: ["Dreamy", { film: { bloom: 35, bloomRadius: 60, bloomThreshold: 60, halation: 15, fade: 10 }, skin: { smooth: 35, texture: 60, glow: 25 } }],
      steady: ["Steady", { stabilize: { mode: "smooth", strength: 60, maxZoom: 8 } }, "face"],
      "pro-reel": ["Pro Reels", { skin: { smooth: 28, texture: 70, even: 15, conceal: 10, glow: 8 }, body: { waist: 18, hips: 8, legs: 12 }, detail: { denoise: 15, sharpen: 18 }, grain: { amount: 18, size: 30, roughness: 45, color: 10, cadence: 24 }, stabilize: { mode: "smooth", strength: 40, maxZoom: 6 } }, "body"],
    };
    for (const c of RETOUCH_PRESETS) {
      const [label, parts, needs] = golden[c.id];
      assert.equal(c.label, label, c.id);
      assert.deepEqual(c.parts, parts, c.id);
      assert.equal(c.needs, needs, c.id);
    }
    assert.equal(card("pro-reel").label, "Pro Reels", "plural, always");
  });

  it("every card validates strictly, is active and its needs match fxNeeds", () => {
    for (const c of RETOUCH_PRESETS) {
      const fx = normalizeFx({ ...c.parts }, "strict");
      assert.ok(fx, c.id);
      assert.ok(fxActive(fx), c.id);
      const lvl = fxNeeds(fx).level;
      if (c.needs) assert.equal(lvl, c.needs, c.id);
      else assert.ok(lvl === null || lvl === "face", `${c.id}: skin cards preview without analysis`);
      assert.ok(Object.isFrozen(c) && Object.isFrozen(c.parts), "data is frozen");
    }
  });

  it("applyCard replaces only the parts it defines and sets the marker", () => {
    const snatched = applyCard(undefined, card("snatched"))!;
    assert.deepEqual(snatched, { preset: "snatched", body: { waist: 24, hips: 12, thighs: 10, arms: 10, legs: 16 } });
    const both = applyCard(snatched, card("film-35"))!;
    assert.deepEqual(both.body, snatched.body, "film-35 after snatched keeps the body");
    assert.equal(both.preset, "film-35");
    assert.equal(both.grain!.amount, 30);
    assert.ok(cardActive(both, card("film-35")));
    assert.ok(cardActive(both, card("snatched")), "values decide, not the marker");
    // Une partie définie est REMPLACÉE en entier (pas fusionnée).
    const glow = applyCard({ color: { contrast: 40, hsl: { red: { h: 10 } } }, detail: { denoise: 50 } }, card("natural-glow"))!;
    assert.deepEqual(glow.color, { vibrance: 8 });
    assert.deepEqual(glow.detail, { sharpen: 12 });
    const soft = applyCard(glow, card("soft-skin"))!;
    assert.deepEqual(soft.skin, { smooth: 48, texture: 55, even: 30, conceal: 25, brighten: 10, shine: 25 });
    assert.deepEqual(soft.color, { vibrance: 8 }, "soft-skin does not define colour");
    // Les réglages en pause le restent.
    assert.equal(applyCard({ on: false, body: { waist: 5 } }, card("film-16"))!.on, false);
  });

  it("tapping an active card removes its parts and the marker, never other parts", () => {
    const start: ClipFx = { body: { waist: 5 }, lut: { id: "c".repeat(64), name: "Teal", size: 17 } };
    const on = toggleCard(start, card("film-35"))!;
    assert.ok(cardActive(on, card("film-35")));
    const off = toggleCard(on, card("film-35"));
    assert.deepEqual(off, start);
    assert.ok(!cardActive(off, card("film-35")));
    assert.equal(toggleCard(toggleCard(undefined, card("dreamy")), card("dreamy")), undefined);
    // Une carte modifiée à la main n'est plus active : la retaper la réapplique.
    const tweaked = { ...on, grain: { ...on.grain, amount: 31 } };
    assert.ok(!cardActive(tweaked, card("film-35")));
    assert.ok(cardActive(toggleCard(tweaked, card("film-35")), card("film-35")));
    assert.deepEqual(removeCard({ body: { waist: 5 }, preset: "snatched" }, card("film-35")), { body: { waist: 5 } });
  });

  it("drops stabilize on stills", () => {
    const pro = applyCard(undefined, card("pro-reel"), { still: true })!;
    assert.equal(pro.stabilize, undefined);
    assert.ok(pro.body && pro.skin && pro.grain && pro.detail);
    assert.ok(cardActive(pro, card("pro-reel"), { still: true }));
    assert.ok(!cardActive(pro, card("pro-reel")));
    assert.equal(applyCard(undefined, card("steady"), { still: true }), undefined, "nothing applies to a photo");
    assert.deepEqual(applyCard({ grain: { amount: 9 } }, card("steady"), { still: true }), { grain: { amount: 9 } });
    assert.ok(!cardActive(undefined, card("steady"), { still: true }), "a card with nothing left is never active");
  });
});

describe("chips", () => {
  it("validate strictly, have unique ids per list and values inside their scope", () => {
    for (const list of [BODY_CHIPS, FACE_CHIPS, SKIN_LOOKS, COLOR_CHIPS, CURVE_PRESETS, GRAIN_STOCKS, STAB_CHIPS] as readonly (readonly FxChip[])[]) {
      const ids = list.map((c) => c.id);
      assert.equal(new Set(ids).size, ids.length);
    }
    for (const c of ALL_CHIPS) {
      for (const k of Object.keys(c.values)) assert.ok(c.scope.includes(k), `${c.part}/${c.id}: ${k} outside the scope`);
      assert.doesNotThrow(() => normalizeFx({ [c.part]: c.values }, "strict"), `${c.part}/${c.id}`);
      assert.match(c.label, /^[A-Z0-9]/);
    }
    assert.deepEqual(BODY_CHIPS[0].scope, FX_BODY_KEYS);
    assert.deepEqual(FACE_CHIPS[0].scope, FX_FACE_KEYS);
    assert.deepEqual(CURVE_PRESETS.map((c) => c.id), ["linear", ...CURVE_PRESET_IDS]);
  });

  it("hold the exact values of §4.3", () => {
    assert.deepEqual(BODY_CHIPS.map((c) => [c.id, c.values]), [
      ["natural", { waist: 26, hips: 13, thighs: 11, arms: 11, legs: 18 }],
      ["curvy", { waist: 36, hips: 36, breasts: 24, legs: 12 }],
      ["slim", { waist: 28, hips: -12, belly: 24, thighs: 24, arms: 24, shoulders: 8, legs: 20 }],
    ]);
    assert.deepEqual(FACE_CHIPS.map((c) => [c.id, c.values]), [
      ["natural", { width: 12, jaw: 8, eyes: 8, nose: 8 }],
      ["v-line", { width: 20, jaw: 30, chin: 8 }],
      ["doll", { eyes: 25, nose: 18, lips: 15, width: 12 }],
      ["soft", { width: 8, eyes: 6, lips: 8 }],
    ]);
    assert.deepEqual(SKIN_LOOKS.map((c) => [c.id, c.values]), [
      ["natural", { smooth: 30, conceal: 13, glow: 9, brighten: 5, texture: 70, even: 10, look: "natural" }],
      ["creamy", { smooth: 49, conceal: 30, glow: 0, brighten: 10, texture: 50, even: 25, look: "creamy" }],
      ["dewy", { smooth: 32, conceal: 15, glow: 38, brighten: 7, texture: 65, even: 12, look: "dewy" }],
      ["velvet", { smooth: 44, conceal: 34, glow: -30, brighten: 9, texture: 55, even: 20, look: "velvet" }],
    ]);
    assert.deepEqual(COLOR_CHIPS.map((c) => c.id), ["clean", "warm-glow", "cool-crisp", "moody", "pastel", "golden-hour", "teal-orange"]);
    assert.deepEqual(COLOR_CHIPS[3].values, { exposure: -10, contrast: 22, highlights: -25, shadows: -10, saturation: -15, split: { shadowHue: 210, shadowSat: 18, highlightHue: 35, highlightSat: 12 } });
    assert.deepEqual(GRAIN_STOCKS.map((c) => [c.id, c.values]), [
      ["35mm-fine", { amount: 18, size: 25, roughness: 25, color: 8, response: "film", cadence: 24 }],
      ["35mm", { amount: 24, size: 35, roughness: 40, color: 12, response: "film", cadence: 24 }],
      ["16mm", { amount: 26, size: 45, roughness: 45, color: 8, response: "film", cadence: 24 }],
      ["8mm", { amount: 32, size: 65, roughness: 55, color: 10, response: "shadows", cadence: 18 }],
      ["digital", { amount: 20, size: 15, roughness: 20, color: 35, response: "flat", cadence: 30 }],
    ]);
    assert.deepEqual(STAB_CHIPS.map((c) => [c.id, c.values]), [["gentle", { mode: "smooth", strength: 25 }], ["smooth", { mode: "smooth", strength: 50 }], ["locked", { mode: "lock" }]]);
    assert.deepEqual(CURVE_PRESETS[4].values, { curves: { master: [[0, 0.12], [0.5, 0.52], [1, 0.92]], preset: "faded" } });
  });

  it("set their scope (missing keys back to default) and leave the rest of the part", () => {
    const start: ClipFx = { body: { waist: 10, neck: 30, protect: 40 }, color: { contrast: 5 } };
    const curvy = applyChip(start, BODY_CHIPS[1])!;
    assert.deepEqual(curvy.body, { waist: 36, hips: 36, breasts: 24, legs: 12, protect: 40 }, "neck back to 0, protect outside the scope");
    assert.deepEqual(curvy.color, start.color);
    assert.ok(chipActive(curvy, BODY_CHIPS[1]));
    assert.ok(!chipActive(curvy, BODY_CHIPS[2]));
    const slim = applyChip(curvy, BODY_CHIPS[2])!;
    assert.deepEqual(slim.body, { waist: 28, hips: -12, belly: 24, thighs: 24, arms: 24, shoulders: 8, legs: 20, protect: 40 });
    // Retaper une puce active remet son scope au défaut.
    const reset = toggleChip(slim, BODY_CHIPS[2])!;
    assert.deepEqual(reset.body, { protect: 40 });
    assert.deepEqual(resetChip(slim, BODY_CHIPS[2]), reset);
    assert.ok(chipActive(toggleChip(reset, BODY_CHIPS[2]), BODY_CHIPS[2]));
  });

  it("colour chips replace scalars and split, keep hsl and curves", () => {
    const start: ClipFx = { color: { contrast: 40, exposure: 10, hsl: { red: { h: 8 } }, curves: { master: [[0, 0.1], [1, 1]] } } };
    const moody = applyChip(start, COLOR_CHIPS[3])!;
    assert.deepEqual(moody.color!.hsl, { red: { h: 8 } });
    assert.deepEqual(moody.color!.curves, start.color!.curves);
    assert.equal(moody.color!.exposure, -10);
    assert.deepEqual(moody.color!.split, { shadowSat: 18, highlightHue: 35, highlightSat: 12 }, "default shadow hue 210 is implied");
    assert.ok(chipActive(moody, COLOR_CHIPS[3]));
    const clean = applyChip(moody, COLOR_CHIPS[0])!;
    assert.equal(clean.color!.split, undefined, "split is in the scope");
    assert.equal(clean.color!.exposure, undefined);
    assert.deepEqual(clean.color!.hsl, { red: { h: 8 } });
  });

  it("skin looks set the look marker; curve presets replace or remove the curves", () => {
    const dewy = applyChip({ skin: { teeth: 20 } }, SKIN_LOOKS[2])!;
    assert.deepEqual(dewy.skin, { smooth: 32, texture: 65, even: 12, conceal: 15, glow: 38, brighten: 7, teeth: 20, look: "dewy" });
    assert.ok(chipActive(dewy, SKIN_LOOKS[2]));
    assert.deepEqual(toggleChip(dewy, SKIN_LOOKS[2]), { skin: { teeth: 20 } });
    const soft = applyChip({ color: { curves: { r: [[0, 0.1], [1, 1]] }, vibrance: 5 } }, CURVE_PRESETS[1])!;
    assert.deepEqual(soft.color, { vibrance: 5, curves: { master: [[0, 0], [0.25, 0.22], [0.75, 0.78], [1, 1]], preset: "soft" } });
    assert.ok(chipActive(soft, CURVE_PRESETS[1]));
    assert.ok(!chipActive(soft, CURVE_PRESETS[0]));
    const linear = applyChip(soft, CURVE_PRESETS[0])!;
    assert.deepEqual(linear.color, { vibrance: 5 });
    assert.ok(chipActive(linear, CURVE_PRESETS[0]));
  });

  it("stabilize chips set every stabilize key", () => {
    const gentle = applyChip({ stabilize: { mode: "lock", target: "body", maxZoom: 15 } }, STAB_CHIPS[0])!;
    assert.deepEqual(gentle.stabilize, { mode: "smooth", strength: 25 });
    assert.deepEqual(applyChip(undefined, STAB_CHIPS[1]), { stabilize: { mode: "smooth" } });
    assert.ok(chipActive({ stabilize: { mode: "smooth" } }, STAB_CHIPS[1]));
    assert.equal(toggleChip({ stabilize: { mode: "lock" } }, STAB_CHIPS[2]), undefined);
  });

  it("every grain stock cell is at least 1.5 px (D2 floor)", () => {
    const want: Record<string, number> = { "35mm-fine": 2.1, "35mm": 2.4, "16mm": 2.625, "8mm": 3.125, digital: 1.9 };
    for (const s of GRAIN_STOCKS) {
      const cell = grainCellPx(s.values.size ?? 35);
      assert.ok(cell >= 1.5, s.id);
      assert.ok(Math.abs(cell - want[s.id]) < 0.06, `${s.id}: ${cell}`);
    }
    for (const c of RETOUCH_PRESETS) if (c.parts.grain) assert.ok(grainCellPx(c.parts.grain.size ?? 35) >= 1.5, c.id);
    for (let size = 0; size <= 100; size++) assert.ok(grainCellPx(size) >= 1.5);
    assert.equal(grainCellPx(0), 1.5);
    assert.equal(grainCellPx(100), 4);
  });
});
