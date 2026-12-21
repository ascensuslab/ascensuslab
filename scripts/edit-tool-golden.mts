// The Edit tool (ED1, 2026-12-21 — src/lib/studio/edit.ts, src/lib/studio/tools.ts, src/lib/editedMediaModel.ts): the
// tool is one of the Studio's tools; the file in its bar and its saved edits read back; a stored file's generations row and
// name come out of its address. No network, no React.
//   npm run edit-tool:golden        exit 0 = all passed
import { EDIT_TRIES_MAX, EDIT_WORDS, editOn, editPic, editSourcePic, isEditEngine, isEditTry, readEditDraft, readEditTries } from "@/lib/studio/edit";
import { TOOL_KEYS, TOOL_NAME, TOOL_VERB, isBrowserTool, isToolEngine, toolId, toolKeyOf } from "@/lib/studio/tools";
import { editFileNameOf, generationRowOfUrl } from "@/lib/editedMediaModel";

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
const ROW = "0f3c2a9e-1b7d-4c58-9a21-6d4e8f0b7c13";
const SESSION = "11111111-1111-4111-8111-111111111111";

// ── Edit is a tool ──
check("Edit is the sixth tool, after Draw", [TOOL_KEYS[TOOL_KEYS.length - 1], TOOL_KEYS.length], ["edit", 6]);
check("its engine id, its name, its button", [toolId("edit"), toolKeyOf("tool:edit"), isToolEngine("tool:edit"), TOOL_NAME.edit, TOOL_VERB.edit], ["tool:edit", "edit", true, "Edit", "Save as new"]);
check("a made-up tool is none; Edit's tries are kept in the browser (free, no run)", [toolKeyOf("tool:editor"), isBrowserTool("edit"), isBrowserTool("cutout")], [null, true, false]);

// ── the file in the bar ──
const pic = { url: `${S}/generations/u1/${ROW}/a.jpg`, kind: "image" as const, label: "Try 3", from: "Trending", off: true as const };
check("a picture goes in as it is (no tick, no extras)", editOn(pic), { v: 1, input: { url: pic.url, kind: "image", label: "Try 3", from: "Trending" } });
const vid = { url: `${S}/generations/u1/${ROW}/v.mp4`, kind: "video" as const, label: "Reel", from: "Saved", poster: `${S}/p.jpg` };
check("a video keeps its poster", editOn(vid).input?.poster, `${S}/p.jpg`);
check("nothing in = no file", editOn(null), { v: 1, input: null });
check("a kept draft reads back (picture and video)", [readEditDraft(editOn(pic)).input?.kind, readEditDraft(editOn(vid)).input?.kind, readEditDraft(editOn(vid)).input?.poster], ["image", "video", `${S}/p.jpg`]);
check("a kept draft with no address, or junk, is nothing to edit", [readEditDraft({ v: 1, input: { url: "blob:x", kind: "image" } }).input, readEditDraft("x").input, readEditDraft(null).input], [null, null, null]);

// ── the saved edits (tries) ──
const t = { id: "edit:abc", at: 5, url: `${S}/generations/u1/${ROW}/e.jpg`, kind: "image", row: ROW, folder: { id: "f1", path: "Aria/Generations" }, from: { url: pic.url, kind: "image", label: "Try 3", from: "Trending" }, session: SESSION };
check("a saved edit reads back whole", readEditTries([t]), [t]);
check("an edit with no row, no address, a wrong id or a bad session is dropped / cleaned", [
  readEditTries([{ ...t, row: undefined }]).length,
  readEditTries([{ ...t, url: "blob:x" }]).length,
  readEditTries([{ ...t, id: "draw:abc" }]).length,
  readEditTries([{ ...t, from: { url: "x" } }]).length,
  readEditTries([{ ...t, session: "nope" }])[0]?.session,
  readEditTries([{ ...t, folder: 5 }])[0]?.folder,
  readEditTries([{ ...t, kind: "gif" }])[0]?.kind,
], [0, 0, 0, 0, null, null, "image"]);
check("at most EDIT_TRIES_MAX are kept", readEditTries(Array.from({ length: EDIT_TRIES_MAX + 5 }, (_, i) => ({ ...t, id: `edit:${i}` }))).length, EDIT_TRIES_MAX);
check("isEditTry", [isEditTry("edit:1"), isEditTry("draw:1"), isEditTry("frame:1")], [true, false, false]);
const [et] = readEditTries([t]);
check("an edit as a picture for the bar, and its source (the original, not the edit)", [editPic(et, 4), editPic(et, null).from, editSourcePic(et)], [
  { url: t.url, kind: "image", label: "Edited", from: "Try 4" },
  "Edit",
  { url: pic.url, kind: "image", label: "Try 3", from: "Trending" },
]);

// ── a stored file's row and name ──
check("a generations file's row, any case, with or without a folder after it", [
  generationRowOfUrl(`${S}/generations/u1/${ROW}/a.jpg`),
  generationRowOfUrl(`${S}/generations/u1/${ROW.toUpperCase()}`),
  generationRowOfUrl(`${S}/generations/u1/${ROW}`),
], [ROW, ROW, ROW]);
check("another kind of key has no row", [generationRowOfUrl(`${S}/uploads/u1/${ROW}.jpg`), generationRowOfUrl(`${S}/generations/u1/not-a-uuid/a.jpg`)], [null, null]);
check("the file's name from its address (decoded, no query); a bare one gets a default", [
  editFileNameOf(`${S}/a/b%20c.png?x=1#y`, "image"),
  editFileNameOf(`${S}/`, "image"),
  editFileNameOf(`${S}/`, "video"),
], ["b c.png", "picture.jpg", "video.mp4"]);

// ── ED2: Edit is listed under Custom (the owner, 12-21: "i want custom engine editor instead"), its id stays tool:edit ──
{
  const { customRows, toolRows } = await import("@/components/studio/play/engineCustom");
  const row = customRows("image").find((r) => r.id === toolId("edit"));
  check("Edit is a Custom row of the Image Studio (the app's mark, ready, free) and no longer a Tools row", [row?.name, row?.tag, row?.price, row?.custom, row?.ready, toolRows().some((r) => r.id === "tool:edit"), toolRows("video").some((r) => r.id === "tool:edit")], ["Edit", EDIT_WORDS.tag, "Free", true, true, false, false]);
  // ED4 REPIN (2026-12-21, the owner: "show it at the bottom of custom engines always" + "a different icon … and different color"):
  // always the last row, after the Testing ones, on its own tile (sliders on pink to violet)
  check("not in the Video Studio's Custom; always the last row, after the Testing ones, on its own tile", [customRows("video").some((r) => r.id === "tool:edit"), customRows("image").map((r) => r.id), row?.tile], [false, ["custom:character-swap", "custom:describe", "custom:qwen21", "custom:carousel", "custom:krea2", "tool:edit"], "edit"]);
  check("isEditEngine: the tool's id alone", [isEditEngine("tool:edit"), isEditEngine("tool:draw"), isEditEngine("custom:edit"), isEditEngine(null)], [true, false, false, false]);
}

console.log(`edit-tool golden: ${pass}/${pass + fail}`);
if (fail) process.exit(1);
