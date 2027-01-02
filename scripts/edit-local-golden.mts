// The local editor's settings (scripts/ops/edit-local/src/recipe.ts): what Claude / a person writes → the app's recipe.
// No browser, no network.   npm run edit-local:golden        exit 0 = all passed
import { parseRecipe, parsePairs, warps } from "./ops/edit-local/src/recipe";
import { createEmptyRecipe } from "@/components/lightbox/retouch/v2/types";

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}\n  got  ${g}\n  want ${w}`);
  }
}
function throws(name: string, fn: () => unknown, has: string) {
  try {
    fn();
    fail++;
    console.log(`FAIL ${name}: no error`);
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    if (m.includes(has)) pass++;
    else {
      fail++;
      console.log(`FAIL ${name}\n  got  ${m}\n  want …${has}…`);
    }
  }
}

// nothing = the app's empty recipe (an untouched picture)
check("empty settings = empty recipe", parseRecipe({}).recipe, createEmptyRecipe());
check("undefined and null too", [parseRecipe(undefined).recipe, parseRecipe(null).recipe], [createEmptyRecipe(), createEmptyRecipe()]);
check("an empty recipe moves nothing", warps(parseRecipe({}).recipe), false);

// the sliders (the panel's polarity: negative = smaller / slimmer / shorter)
const a = parseRecipe({ body: { waist: -30, hips: 15 }, skin: { smooth: 40, tone: -5 } }).recipe;
check("body words: waist, hips → buttHips", [a.body.waist, a.body.buttHips], [-30, 15]);
check("skin", a.skin, { tone: -5, warmth: 0, smooth: 40, glow: 0 });
check("sliders move the shape; skin alone does not", [warps(a), warps(parseRecipe({ skin: { smooth: 40 } }).recipe)], [true, false]);
throws("a slider out of range", () => parseRecipe({ body: { waist: 130 } }), "outside -100..100");
throws("smooth cannot be negative", () => parseRecipe({ skin: { smooth: -1 } }), "outside 0..100");
throws("an unknown slider says which are known", () => parseRecipe({ body: { ears: 5 } }), "not a setting");
throws("an unknown top key", () => parseRecipe({ bodys: {} }), "not a setting");
throws("not an object", () => parseRecipe([]), "JSON object");

// the mesh: a box, interior nodes moved; the outer ring stays still
const m = parseRecipe({ mesh: [{ box: [0.3, 0.2, 0.7, 0.6], cols: 4, rows: 4, moves: [{ col: 2, row: 2, dx: 0.01, dy: -0.02 }] }] }).recipe;
check("one cage, 5 × 5 nodes, the middle one moved", [m.cages.length, m.cages[0].offsets.length, m.cages[0].offsets[2 * 5 + 2], m.cages[0].offsets[0]], [1, 25, [0.01, -0.02], [0, 0]]);
check("a moved node = the picture moves", warps(m), true);
check("a cage with no move = nothing moves", warps(parseRecipe({ mesh: [{ box: [0.3, 0.2, 0.7, 0.6] }] }).recipe), false);
throws("the outer ring cannot be moved", () => parseRecipe({ mesh: [{ box: [0.3, 0.2, 0.7, 0.6], moves: [{ col: 0, row: 1, dx: 0.01, dy: 0 }] }] }), "outside 1..3");
throws("a box needs four numbers", () => parseRecipe({ mesh: [{ box: [0.3, 0.2] }] }), "box");
check("the box is kept inside the picture and at least 0.1 wide (the app's own makeCage)", [parseRecipe({ mesh: [{ box: [0.5, 0.5, 0.52, 0.52] }] }).recipe.cages[0].x1, parseRecipe({ mesh: [{ box: [-0, 0, 1, 1] }] }).recipe.cages[0].x0], [0.6, 0.02]);

// what the editor's Copy settings writes (the app's own cages) comes back the same
const copied = { lockBackground: true, bgLockStrength: 100, body: { head: 0, breasts: 0, waist: -45, buttHips: 0, thighs: 0, legs: 0, arms: 0, shoulders: 0, neck: 0 }, skin: { tone: 0, warmth: 0, smooth: 0, glow: 0 }, heals: [], cages: m.cages, pins: [], strokes: [], zones: {} };
const back = parseRecipe(copied).recipe;
check("Copy settings round trip: waist, cage", [back.body.waist, back.cages[0].offsets[2 * 5 + 2], back.cages[0].x0], [-45, [0.01, -0.02], m.cages[0].x0]);

// pins, strokes, heals
const p = parseRecipe({ pins: [{ x: 0.4, y: 0.5, tx: 0.39, ty: 0.5 }, { x: 0.1, y: 0.1, tx: 0.9, ty: 0.9, locked: true }], strokes: [{ tool: "shrink", radius: 0.06, strength: 0.6, points: [[0.5, 0.5], [0.52, 0.5]] }], heals: [{ x: 0.5, y: 0.4, r: 0.02, sx: 0.55, sy: 0.4 }] }).recipe;
check("a locked pin stays where it is", [p.pins[1].tx, p.pins[1].ty, p.pins[0].locked], [0.1, 0.1, false]);
check("strokes and heals are kept", [p.strokes.length, p.heals.length, p.strokes[0].tool], [1, 1, "shrink"]);
throws("an unknown brush", () => parseRecipe({ strokes: [{ tool: "paint", radius: 0.05, strength: 0.5, points: [[0.5, 0.5]] }] }), "one of push, bloat, shrink, restore");

// background lock, zones
const lb = parseRecipe({ lockBackground: false, bgLockStrength: 60, zones: { head: { cx: 0.5 } } });
check("lock background off, strength, zones as given", [lb.recipe.lockBackground, lb.recipe.bgLockStrength, lb.zones], [false, 60, { head: { cx: 0.5 } }]);
throws("an unknown zone", () => parseRecipe({ zones: { nose: {} } }), "not a setting");

// the command line's pairs
check("--body waist=-30,hips=10", parsePairs("waist=-30,hips=10", "--body"), { waist: -30, hips: 10 });
throws("a bad pair", () => parsePairs("waist", "--body"), "should look like");

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
