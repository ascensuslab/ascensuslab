// The Edit page's pure logic (src/lib/edit/edit.ts) and its "Open in Edit" (studio/fromRow.ts): the page read back, the
// marks read back and their geometry, the run's stamp written and read back, and which page a result opens in.
// No network, no React.
import {
  DEFAULT_EDIT_MODEL, MARKS_LINE, arrowHead, imageAt, placedImage, boxOf, brushPath, editNoteOf, editStampOf, isEditNote, isEmptyMark, markedKeyOf, newEditDraft, openedEditDraft, originalOfStamp, readEditDraft, readMarks, strokeOf,
  type Mark,
} from "@/lib/edit/edit";
import { readStudioStamp, type StudioPic } from "@/lib/studio/play";
import { madeInTargetOf } from "@/components/studio/fromRow";
import { fitsKind } from "@/lib/studio/templateKind";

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
const pic = (n: string): StudioPic => ({ url: `${S}/${n}`, kind: "image", label: n, from: "test" });
const box: Mark = { t: "rect", c: "#ff2d2d", s: "m", x1: 300, y1: 200, x2: 100, y2: 50 };

check("a fresh page: Seedream 5.5, no picture, the marks line visible in the prompt", [newEditDraft().model, newEditDraft().picture, newEditDraft().prompt.trim()], [DEFAULT_EDIT_MODEL, null, MARKS_LINE]);
check("junk reads back as a fresh page", [readEditDraft(null), readEditDraft({ v: 2 })].every((d) => JSON.stringify(d) === JSON.stringify(newEditDraft())), true);
check("a model no longer offered falls back to the default", readEditDraft({ v: 1, model: "x/y" }).model, DEFAULT_EDIT_MODEL);
check("marks read back: bad colour, odd brush, empty text and unknown kinds dropped; size defaults to m", readMarks([
  box,
  { t: "brush", c: "#ffd400", s: "l", p: [1, 2, 3, 4] },
  { t: "brush", c: "#ffd400", s: "l", p: [1, 2, 3] },
  { t: "ellipse", c: "red", s: "m", x1: 0, y1: 0, x2: 1, y2: 1 },
  { t: "text", c: "#ffffff", x: 5, y: 6, text: "  " },
  { t: "text", c: "#ffffff", x: 5, y: 6, text: "hat" },
  { t: "star" },
]), [box, { t: "brush", c: "#ffd400", s: "l", p: [1, 2, 3, 4] }, { t: "text", c: "#ffffff", s: "m", x: 5, y: 6, text: "hat" }]);
const pasted: Mark = { t: "image", url: `${S}/hoops.png`, x: 10, y: 20, w: 300, h: 150 };
check("a picture on top reads back; one without a size or a web address is dropped", readMarks([pasted, { t: "image", url: "data:x", x: 0, y: 0, w: 5, h: 5 }, { t: "image", url: `${S}/x.png`, x: 0, y: 0, w: 0, h: 5 }]), [pasted]);
check("a picture put on top: a third of the width, its own shape, in the middle", placedImage(`${S}/p.png`, { w: 400, h: 200 }, { w: 1500, h: 2000 }), { t: "image", url: `${S}/p.png`, x: 500, y: 875, w: 500, h: 250 });
check("a tall picture put on a wide one stays inside a third of the height", placedImage(`${S}/p.png`, { w: 100, h: 400 }, { w: 1600, h: 900 }), { t: "image", url: `${S}/p.png`, x: 763, y: 300, w: 75, h: 300 });
check("a dropped picture is centred on the drop point", placedImage(`${S}/p.png`, { w: 400, h: 200 }, { w: 1500, h: 2000 }, [300, 400]), { t: "image", url: `${S}/p.png`, x: 50, y: 275, w: 500, h: 250 });
check("the topmost picture under a point", [imageAt([pasted, box, { ...pasted, x: 200 }], 250, 50), imageAt([pasted], 5, 5), imageAt([box], 150, 100)], [2, -1, -1]);
check("a box in any drag direction", boxOf(box), { x: 100, y: 50, w: 200, h: 150 });
check("line widths follow the long edge", [strokeOf("s", 1000, 2000), strokeOf("m", 1000, 2000), strokeOf("l", 1000, 2000), strokeOf("s", 100, 100)], [8, 16, 30, 2]);
check("a brush path; one point still draws a dot", [brushPath([1, 2, 3, 4]), brushPath([5, 5])], ["M1 2L3 4", "M5 5L5.1 5"]);
check("an arrow's head ends on its tip", arrowHead({ x1: 0, y1: 0, x2: 100, y2: 0 }, 4).slice(2, 4), [100, 0]);
check("a tap without a drag is no mark", [isEmptyMark({ ...box, x2: 301, y2: 201 }), isEmptyMark(box)], [true, false]);
check("the marked copy's key changes with the marks", markedKeyOf("u", [box]) === markedKeyOf("u", [{ ...box, c: "#111111" }]), false);

const d = { ...newEditDraft(), picture: pic("a.jpg"), marks: [box], refs: [pic("face.jpg")], prompt: "Give her a hat.", template: { id: "11111111-1111-1111-1111-111111111111", name: "Hat" } };
const sent = [{ ...pic("a.jpg"), url: `${S}/a-marked.jpg` }, pic("face.jpg")];
const stamp = editStampOf(d, { original: d.picture!, marked: `${S}/a-marked.jpg`, sent, settings: { size: "1584*2816" }, characterId: null, templatePrompt: "Give her a cap." });
check("the stamp: page edit, the pictures as sent, the original and the marked copy, edited from the template", [stamp.page, stamp.pictures.map((p) => p.url), stamp.edit.original.url, stamp.edit.marked, stamp.edited, stamp.edit.marks?.length], ["edit", [`${S}/a-marked.jpg`, `${S}/face.jpg`], `${S}/a.jpg`, `${S}/a-marked.jpg`, true, 1]);
check("the Studio's reader still reads an Edit stamp", readStudioStamp(stamp)?.prompt, "Give her a hat.");
const long = editStampOf({ ...d, marks: Array.from({ length: 400 }, () => ({ t: "brush", c: "#ff2d2d", s: "m", p: [1000, 1000, 1001, 1001, 1002, 1002] }) as Mark) }, { original: d.picture!, marked: null, sent, settings: {}, characterId: null, templatePrompt: null });
check("marks too long to keep are left out of the stamp", long.edit.marks, null);
const back = openedEditDraft(JSON.parse(JSON.stringify(stamp)), newEditDraft());
check("a try opened again: the original (not the marked copy), its marks, the references, prompt, settings", back && [back.picture?.url, back.marks, back.refs.map((r) => r.url), back.prompt, back.settings[DEFAULT_EDIT_MODEL], back.marked], [`${S}/a.jpg`, [box], [`${S}/face.jpg`], "Give her a hat.", { size: "1584*2816" }, null]);
check("a Studio stamp is not an Edit try", openedEditDraft({ v: 1, model: "m", prompt: "p" }, newEditDraft()), null);
check("the original a try started from", [originalOfStamp(stamp), originalOfStamp({ page: "studio" })], [`${S}/a.jpg`, null]);
check("the note", [editNoteOf("Seedream 5.5", "Hat"), isEditNote("Edit · Seedream 5.5"), isEditNote("Studio · x")], ["Edit · Seedream 5.5 · Hat", true, false]);
const runId = "22222222-2222-2222-2222-222222222222";
check("an Edit try's result opens on the Edit page", madeInTargetOf({ id: "33333333-3333-3333-3333-333333333333", params: { note: "Edit · Seedream 5.5", workflow: { runId } } })?.href, `/edit?open=${runId}`);
check("a Studio try still opens in the Studio", madeInTargetOf({ id: "33333333-3333-3333-3333-333333333333", params: { note: "Studio · Seedream 5.5", workflow: { runId } } })?.href, `/studio?open=${runId}`);

// TE2 · Edit lists the image templates only (kind "image"): a video one (or a kind-less one tagged before TE2 = video) never; a kind-less untagged one yes
check("TE2 Edit's templates: image + kind-less untagged, never video", [
  { kind: "image" as const, engines: ["seedream"] }, { kind: "image" as const, engines: [] as string[] }, { kind: null, engines: [] as string[] }, { kind: "video" as const, engines: ["wan"] }, { kind: null, engines: ["wan"] },
].map((t) => fitsKind(t, "image")), [true, true, true, false, false]);

console.log(`edit golden: ${pass}/${pass + fail}`);
if (fail) process.exit(1);
