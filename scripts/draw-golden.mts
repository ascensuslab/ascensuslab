// The Draw tool's marks (DT1, 2026-12-01 — src/lib/studio/marks.ts; first the Edit page's, which DT1 removed): the marks
// read back and their geometry, the pen's smooth path and its pressure, every mark an object (found under a point,
// moved, resized by its handles), and the old Edit page's runs: they still read and open in the Image Studio; /edit
// goes there. No network, no React.
//   npm run draw:golden        exit 0 = all passed
import {
  arrowHead, boxOf, brushPath, brushPieces, handlesOf, isEmptyMark, markAt, markBox, movedMark, placedImage, pressureWidth, readMarks, resizedMark, smoothPoint, strokeOf,
  type Mark,
} from "@/lib/studio/marks";
import { isEditNote, originalOfStamp } from "@/lib/edit/edit";
import { readStudioStamp } from "@/lib/studio/play";
import { madeInTargetOf } from "@/components/studio/fromRow";
import { destOf, STRIP_TABS } from "@/components/shell/dest";
import { readFileSync } from "node:fs";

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

const S = "https://storage.example.com";
const box: Mark = { t: "rect", c: "#ff2d2d", s: "m", x1: 300, y1: 200, x2: 100, y2: 50 };

// ── the marks read back ──
check("marks read back: bad colour, odd pen, empty text and unknown kinds dropped; size defaults to m", readMarks([
  box,
  { t: "brush", c: "#ffd400", s: "l", p: [1, 2, 3, 4] },
  { t: "brush", c: "#ffd400", s: "l", p: [1, 2, 3] },
  { t: "ellipse", c: "red", s: "m", x1: 0, y1: 0, x2: 1, y2: 1 },
  { t: "text", c: "#ffffff", x: 5, y: 6, text: "  " },
  { t: "text", c: "#ffffff", x: 5, y: 6, text: "hat" },
  { t: "star" },
]), [box, { t: "brush", c: "#ffd400", s: "l", p: [1, 2, 3, 4] }, { t: "text", c: "#ffffff", s: "m", x: 5, y: 6, text: "hat" }]);
check("a pen's pressure reads back with its points; a pressure list that does not match is dropped (the stroke kept)", readMarks([
  { t: "brush", c: "#000000", s: "m", p: [1, 2, 3, 4], q: [0.2, 0.8] },
  { t: "brush", c: "#000000", s: "m", p: [1, 2, 3, 4], q: [0.2] },
]), [{ t: "brush", c: "#000000", s: "m", p: [1, 2, 3, 4], q: [0.2, 0.8] }, { t: "brush", c: "#000000", s: "m", p: [1, 2, 3, 4] }]);
const pasted: Mark = { t: "image", url: `${S}/hoops.png`, x: 10, y: 20, w: 300, h: 150 };
check("a picture on top reads back; one without a size or a web address is dropped", readMarks([pasted, { t: "image", url: "data:x", x: 0, y: 0, w: 5, h: 5 }, { t: "image", url: `${S}/x.png`, x: 0, y: 0, w: 0, h: 5 }]), [pasted]);
check("a picture put on top: a third of the width, its own shape, in the middle", placedImage(`${S}/p.png`, { w: 400, h: 200 }, { w: 1500, h: 2000 }), { t: "image", url: `${S}/p.png`, x: 500, y: 875, w: 500, h: 250 });
check("a tall picture put on a wide one stays inside a third of the height", placedImage(`${S}/p.png`, { w: 100, h: 400 }, { w: 1600, h: 900 }), { t: "image", url: `${S}/p.png`, x: 763, y: 300, w: 75, h: 300 });
check("a dropped picture is centred on the drop point", placedImage(`${S}/p.png`, { w: 400, h: 200 }, { w: 1500, h: 2000 }, [300, 400]), { t: "image", url: `${S}/p.png`, x: 50, y: 275, w: 500, h: 250 });
check("a box in any drag direction", boxOf(box), { x: 100, y: 50, w: 200, h: 150 });
check("line widths follow the long edge", [strokeOf("s", 1000, 2000), strokeOf("m", 1000, 2000), strokeOf("l", 1000, 2000), strokeOf("s", 100, 100)], [8, 16, 30, 2]);
check("an arrow's head ends on its tip", arrowHead({ x1: 0, y1: 0, x2: 100, y2: 0 }, 4).slice(2, 4), [100, 0]);
check("a tap without a drag is no mark", [isEmptyMark({ ...box, x2: 301, y2: 201 }), isEmptyMark(box)], [true, false]);

// ── the pen: a smooth curve; its pressure sets the width ──
check("the pen: two points a line, one point a dot", [brushPath([1, 2, 3, 4]), brushPath([5, 5])], ["M1 2L3 4", "M5 5L5.1 5"]);
check("the pen: a curve through the points' midpoints (each point its control), the ends exact", brushPath([0, 0, 10, 0, 20, 10, 30, 10]), "M0 0Q10 0 15 5Q20 10 25 10L30 10");
check("no pressure: one piece at the line's width", brushPieces([0, 0, 10, 0, 20, 10], undefined, 8), [{ d: "M0 0Q10 0 15 5L20 10", w: 8 }]);
const pieces = brushPieces([0, 0, 10, 0, 20, 10, 30, 10], [0.1, 0.5, 1, 1], 10);
check("a pen's pressure: the same curve in pieces, light thin and firm thick", [pieces.length, pieces.map((x) => x.d).join(""), pieces[1].w < pieces[2].w, pressureWidth(10, 0.5) > 9 && pressureWidth(10, 0.5) < 11],
  [4, "M0 0L5 0M5 0Q10 0 15 5M15 5Q20 10 25 10M25 10L30 10", true, true]);
check("the hand's jitter smoothed a little (the next point a little behind)", smoothPoint([0, 0], [10, 20]), [6, 11]);

// ── every mark an object ──
const W = 1000;
const H = 1000;
const circle: Mark = { t: "ellipse", c: "#2f7bff", s: "m", x1: 100, y1: 100, x2: 500, y2: 500 };
const inner: Mark = { t: "rect", c: "#ff2d2d", s: "m", x1: 250, y1: 250, x2: 350, y2: 350 };
const arrow: Mark = { t: "arrow", c: "#ffd400", s: "m", x1: 600, y1: 600, x2: 900, y2: 900 };
const pen: Mark = { t: "brush", c: "#ff2d2d", s: "m", p: [100, 800, 200, 820, 300, 800] };
const words: Mark = { t: "text", c: "#ff2d2d", s: "m", x: 600, y: 100, text: "Swap this" };
const all = [circle, inner, arrow, pen, words];
const at = (x: number, y: number) => markAt(all, x, y, W, H, 10);
check("found under a point: a circle's line, a box inside it (the smaller first), an arrow's line, a pen's line, words; nothing", [at(300, 102), at(300, 300), at(200, 200), at(750, 752), at(200, 821), at(650, 100), at(50, 950)], [0, 1, 0, 2, 3, 4, -1]);
check("the topmost line wins", markAt([box, { ...box, c: "#000000" }], 100, 120, W, H, 10), 1);
check("moved: a box, a pen stroke, words", [movedMark(box, 10, -5), movedMark(pen, 1, 2), movedMark(words, -100, 0)], [
  { ...box, x1: 310, y1: 195, x2: 110, y2: 45 }, { ...pen, p: [101, 802, 201, 822, 301, 802] }, { ...words, x: 500 },
]);
check("handles: a box's and a circle's four corners, an arrow's two ends, a picture's and a stroke's corner, words none", [circle, box, arrow, pasted, pen, words].map((m) => handlesOf(m, W, H).map((h) => h.k).join(",")), [
  "nw,ne,sw,se", "nw,ne,sw,se", "a,b", "se", "se", "",
]);
check("resized: a box's corner (the one across stays), an arrow's end, a picture keeps its shape", [
  resizedMark(box, "nw", 50, 20, W, H), resizedMark(circle, "se", 700, 600, W, H), resizedMark(arrow, "a", 500, 500, W, H), resizedMark(pasted, "se", 610, 0, W, H),
], [
  { ...box, x1: 300, y1: 200, x2: 50, y2: 20 }, { ...circle, x1: 100, y1: 100, x2: 700, y2: 600 }, { ...arrow, x1: 500, y1: 500 }, { ...pasted, w: 600, h: 300 },
]);
// its box: 96, 796, 208 × 28 (the line's half width around the points); its corner dragged to twice the width
const pb = markBox(pen, W, H);
check("a pen stroke scales from its box's top-left (its own shape kept)", [pb, resizedMark(pen, "se", pb.x + pb.w * 2, 0, W, H)], [{ x: 96, y: 796, w: 208, h: 28 }, { ...pen, p: [104, 804, 304, 844, 504, 804] }]);
check("words' box: measured at the font size, around the baseline's middle", markBox(words, W, H, (t, px) => t.length * px * 0.5), { x: 600, y: 100 - 42 * 0.6, w: 9 * 42 * 0.5, h: 42 * 1.2 });

// ── the old Edit page's runs; /edit ──
const stamp = {
  v: 1, page: "edit", model: "bytedance/seedream-v5.5/edit", prompt: "Give her a hat.", pictures: [{ url: `${S}/a-marked.jpg`, kind: "image", label: "a", from: "x" }], settings: {}, characterId: null, template: null, edited: false,
  edit: { original: { url: `${S}/a.jpg`, kind: "image", label: "a", from: "x" }, marked: `${S}/a-marked.jpg`, marks: [box] },
};
check("an old Edit try: its note, the original it started from; the Studio still reads its stamp", [isEditNote("Edit · Seedream 5.5"), isEditNote("Studio · x"), originalOfStamp(stamp), originalOfStamp({ page: "studio" }), readStudioStamp(stamp)?.prompt], [true, false, `${S}/a.jpg`, null, "Give her a hat."]);
const runId = "22222222-2222-2222-2222-222222222222";
const edited = madeInTargetOf({ id: "33333333-3333-3333-3333-333333333333", params: { note: "Edit · Seedream 5.5", workflow: { runId } } });
check("an old Edit try's result opens in the Image Studio", [edited?.href, edited?.label], [`/studio/images?open=${runId}`, "Open in Studio"]);
check("a Studio try still opens in the Studio", madeInTargetOf({ id: "33333333-3333-3333-3333-333333333333", params: { note: "Studio · Seedream 5.5", workflow: { runId } } })?.href, `/studio?open=${runId}`);
const editPage = readFileSync("src/app/(app)/edit/page.tsx", "utf8");
check("/edit goes to the Image Studio with Draw picked; /edit?open=<run> opens that try there", [/redirect\(open \? `\/studio\/images\?open=\$\{open\}` : "\/studio\/images\?tool=draw"\)/.test(editPage), /EditPage|edit\.css/.test(editPage)], [true, false]);
check("no Edit tab; /edit lights nothing", [STRIP_TABS.some((t) => t.href === "/edit"), destOf("/edit")], [false, null]);
const play = readFileSync("src/components/studio/play/StudioPlay.tsx", "utf8");
check("?tool=draw picks Draw in the Image Studio", /tool = studio === "image" \? toolKeyOf\(`tool:\$\{q\.get\("tool"\) \?\? ""\}`\) : null;/.test(play) && /tool && !open \? \{ \.\.\.base, model: toolId\(tool\) \} : engine && !open \? /.test(play), true); // BK1 repin: ?engine=character-swap sits beside it

console.log(`draw golden: ${pass}/${pass + fail}`);
if (fail) process.exit(1);
