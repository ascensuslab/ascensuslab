// SU1 (2026-12-17): files from the computer into a Saved folder (docs/changes/2026-12-17-saved-upload-su1.md).
// Pins: what Saved takes (sortUploads — pictures, MP4 / WebM, the presign's sizes, HEIC / MOV refused in words, the
// drop's cap), the app's own drags never read as files (isFileDrag), the route's body (readUploadBody — the account's
// uploads only, the extension the kind's, the names cleaned, at most 50 a request), the row (uploadRowOf — the lightbox
// edit's shape with model "upload": $0 for every money reader, the Feed's / Saved's sets take it, its model line
// "Upload"), the tray's words and bar (lib/uploads/model.ts), the presign's caps shared (UPLOAD_MAX_BYTES), and the wiring
// (the route, the page's drop, the tree's and cards' `files`, the picker's "upload" mode, the tray's rows).
// Run: npm run saved-upload:golden
import { readFileSync } from "node:fs";
import { COUNT_AS_MAX, UPLOAD_ACCEPT, UPLOAD_BODY_MAX, UPLOAD_COPY, UPLOAD_DROP_MAX, UPLOAD_MODEL, cleanName, isFileDrag, isUploadRow, outputClassOf, paramsCountedAs, readCountAsBody, readUploadBody, sortUploads, uploadClassOf, uploadClassOfAs, uploadKindOf, uploadRowOf } from "@/lib/saved/upload";
import { UPLOAD_MAX_BYTES } from "@/lib/mediaTypes";
import { isEditRow, editSecondsOf } from "@/lib/editedMediaModel";
import { MODEL_NAMES, galleryOf } from "@/components/feed/jobsView";
import { rowToJob } from "@/lib/jobs";
import { APP_WORDS } from "@/lib/activityWords";
import { storageBase } from "@/lib/brand";
import { UP_COPY, isUpEnded, newUpJob, trimUpJobs, upFailedLineOf, upFractionOf, upLineOf, upStatusOf, type UpJob } from "@/lib/uploads/model";

let ok = 0;
let bad = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) ok++;
  else {
    bad++;
    console.log(`FAIL ${name}\n  got  ${g}\n  want ${w}`);
  }
}
const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const MB = 1024 * 1024;

// ── what Saved takes ──
check("kind: jpeg", uploadKindOf("image/jpeg"), "image");
check("kind: png with params", uploadKindOf("Image/PNG; charset=binary"), "image");
check("kind: mp4", uploadKindOf("video/mp4"), "video");
check("kind: webm", uploadKindOf("video/webm"), "video");
check("kind: mov is not taken", uploadKindOf("video/quicktime"), null);
check("kind: heic is not taken", uploadKindOf("image/heic"), null);
check("kind: svg is not taken", uploadKindOf("image/svg+xml"), null);
check("kind: audio is not taken", uploadKindOf("audio/mpeg"), null);
check("accept lists pictures and videos only", UPLOAD_ACCEPT.split(",").every((t) => t.startsWith("image/") || t.startsWith("video/")), true);

const s = sortUploads([
  { name: "a.jpg", type: "image/jpeg", size: 2 * MB },
  { name: "b.mp4", type: "video/mp4", size: 40 * MB },
  { name: "c.HEIC", type: "", size: 3 * MB },
  { name: "d.mov", type: "video/quicktime", size: 30 * MB },
  { name: "e.pdf", type: "application/pdf", size: MB },
  { name: "f.png", type: "image/png", size: 33 * MB },
  { name: "g.mp4", type: "video/mp4", size: 501 * MB },
  { name: "h.webp", type: "image/webp", size: 0 },
]);
check("sort: the taken ones, in order", s.take.map((t) => [t.file.name, t.kind]), [["a.jpg", "image"], ["b.mp4", "video"]]);
check("sort: the others, each with its reason", s.refused.map((r) => [r.name, r.why]), [
  ["c.HEIC", UPLOAD_COPY.heic],
  ["d.mov", UPLOAD_COPY.mov],
  ["e.pdf", UPLOAD_COPY.type],
  ["f.png", UPLOAD_COPY.tooBig("image")],
  ["g.mp4", UPLOAD_COPY.tooBig("video")],
  ["h.webp", UPLOAD_COPY.empty],
]);
check("sort: a picture's cap = the presign's", UPLOAD_COPY.tooBig("image"), "bigger than 32 MB");
check("sort: a video's cap = the presign's", UPLOAD_COPY.tooBig("video"), "bigger than 500 MB");
const many = sortUploads(Array.from({ length: UPLOAD_DROP_MAX + 3 }, (_, i) => ({ name: `${i}.jpg`, type: "image/jpeg", size: 10 })));
check("sort: one drop takes UPLOAD_DROP_MAX", many.take.length, UPLOAD_DROP_MAX);
check("sort: the rest said in one line", many.refused, [{ name: "", why: UPLOAD_COPY.tooMany(3) }]);

// ── a drag of files from the computer, never one of the app's own ──
check("drag: Finder files", isFileDrag(["Files"]), true);
check("drag: a Saved tile", isFileDrag(["application/x-rs-saved", "text/plain"]), false);
check("drag: a Studio picture carrying Files", isFileDrag(["Files", "application/x-ascensus-pic"]), false);
check("drag: text", isFileDrag(["text/plain"]), false);

// ── the route's body ──
const ACC = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const FOLDER = "33333333-3333-4333-8333-333333333333";
const up = (o: string, name: string) => `${storageBase()}/uploads/${o}/${name}`;
const good = readUploadBody(
  {
    folder_id: FOLDER.toUpperCase(),
    files: [
      { url: up(ACC, "1-aa.jpg"), kind: "image", name: "/Users/me/Desktop/IMG_1.jpg", bytes: 2048, width: 1080, height: 1920 },
      { url: up(ACC, "2-bb.mp4"), kind: "video", name: "reel\u0007.mp4", bytes: 9000, width: 720, height: 1280, duration: 12.34567 },
      { url: up(ACC, "1-aa.jpg"), kind: "image", name: "again.jpg" },
    ],
  },
  [ACC],
);
check("body: read", "ok" in good, true);
if ("ok" in good) {
  check("body: the folder, lower case", good.ok.folder_id, FOLDER);
  check("body: a url twice is one file", good.ok.files.length, 2);
  check("body: the picture", good.ok.files[0], { url: up(ACC, "1-aa.jpg"), kind: "image", name: "IMG_1.jpg", bytes: 2048, width: 1080, height: 1920, duration: null });
  check("body: the video (its seconds to the ms, the name cleaned)", good.ok.files[1], { url: up(ACC, "2-bb.mp4"), kind: "video", name: "reel.mp4", bytes: 9000, width: 720, height: 1280, duration: 12.346 });
}
const err = (b: unknown, owners = [ACC]) => {
  const r = readUploadBody(b, owners);
  return "error" in r ? r.error : "ok";
};
check("body: not an object", err(null).startsWith("expected"), true);
check("body: no folder", err({ files: [{ url: up(ACC, "a.jpg"), kind: "image", name: "a" }] }), "folder_id must be a folder's id");
check("body: no files", err({ folder_id: FOLDER, files: [] }), "files must list at least one file");
check("body: too many", err({ folder_id: FOLDER, files: Array.from({ length: UPLOAD_BODY_MAX + 1 }, (_, i) => ({ url: up(ACC, `${i}.jpg`), kind: "image", name: "x" })) }), `at most ${UPLOAD_BODY_MAX} files a request`);
check("body: another account's file", err({ folder_id: FOLDER, files: [{ url: up(OTHER, "a.jpg"), kind: "image", name: "a" }] }), "each file must be one of your uploads");
check("body: a file of the account's team owner is the account's", err({ folder_id: FOLDER, files: [{ url: up(OTHER, "a.jpg"), kind: "image", name: "a" }] }, [ACC, OTHER]), "ok");
check("body: a generation is no upload", err({ folder_id: FOLDER, files: [{ url: `${storageBase()}/generations/${ACC}/a.jpg`, kind: "image", name: "a" }] }), "each file must be one of your uploads");
check("body: a .mov as a video", err({ folder_id: FOLDER, files: [{ url: up(ACC, "a.mov"), kind: "video", name: "a" }] }), ".mov is not a video Saved takes");
check("body: a .mp4 named a picture", err({ folder_id: FOLDER, files: [{ url: up(ACC, "a.mp4"), kind: "image", name: "a" }] }), ".mp4 is not a picture Saved takes");
check("body: a sound", err({ folder_id: FOLDER, files: [{ url: up(ACC, "a.mp3"), kind: "audio", name: "a" }] }), "kind must be image or video");
check("name: empty → the kind", [cleanName("", "image"), cleanName("  ", "video")], ["picture", "video"]);

// ── the row ──
const NOW = "2026-12-17T03:00:00.000Z";
const row = uploadRowOf({ url: up(ACC, "2-bb.mp4"), kind: "video", name: "reel.mp4", bytes: 9000, width: 720, height: 1280, duration: 12.5 }, { id: "row-1", userId: ACC, startedBy: "person-1", now: NOW });
check("row: the edit's shape, model upload", row, {
  id: "row-1",
  user_id: ACC,
  started_by: "person-1",
  status: "completed",
  endpoint: "edit",
  model: UPLOAD_MODEL,
  mode: "edit",
  prompt: "reel.mp4",
  params: { edit: { kind: "video", name: "reel.mp4", duration: 12.5 }, upload: { name: "reel.mp4", bytes: 9000 }, width: 720, height: 1280 },
  image_urls: [up(ACC, "2-bb.mp4")],
  completed_at: NOW,
});
const pic = uploadRowOf({ url: up(ACC, "1-aa.jpg"), kind: "image", name: "a.jpg", bytes: null, width: null, height: null, duration: null }, { id: "row-2", userId: ACC, startedBy: null, now: NOW });
check("row: a picture without facts (no size, no maker)", [pic.started_by, (pic.params as Record<string, unknown>).width, (pic.params as Record<string, unknown>).upload], [undefined, undefined, { name: "a.jpg" }]);
check("row: no character", "character_id" in row, false);
check("row: an edit for every money reader ($0)", isEditRow(row as { mode: string }), true);
check("row: its length", editSecondsOf(row.params), 12.5);
check("row: is an upload", [isUploadRow(row as { model: string; mode: string }), isUploadRow({ model: "photo-editor", mode: "edit" }), isUploadRow({ model: "upload", mode: "video" })], [true, false, false]);
check("row: the model line", MODEL_NAMES[UPLOAD_MODEL], "Upload");
const job = rowToJob({ ...row, created_at: NOW } as unknown as Parameters<typeof rowToJob>[0]);
check("row: a video tile in the set", [galleryOf([job]).length, job.images?.[0]], [1, up(ACC, "2-bb.mp4")]);
check("activity: the route has words", APP_WORDS["POST /api/saved/uploads"], "Uploaded files into Saved");

// ── the tray ──
const base = newUpJob({ id: "u1", title: UPLOAD_COPY.title("Aria / Reels", 3), folder: { id: FOLDER, path: "Aria / Reels" }, total: 3, totalBytes: 30 * MB, now: 1 });
check("tray: the title", base.title, "Aria / Reels · 3 files");
check("tray: starts uploading", [base.phase, upLineOf(base), upFractionOf(base), upStatusOf(base)], ["upload", "Uploading 0 of 3 · 0 of 30 MB", 0, "running"]);
const mid: UpJob = { ...base, done: 1, bytes: 12 * MB };
check("tray: on the way (by the bytes)", [upLineOf(mid), upFractionOf(mid)], ["Uploading 1 of 3 · 12 of 30 MB", 0.4]);
const done: UpJob = { ...base, phase: "done", done: 3, bytes: 30 * MB, endedAt: 2 };
check("tray: done", [upLineOf(done), upStatusOf(done), isUpEnded(done), upFractionOf(done)], ["Uploaded · 3 files · 30 MB", "done", true, 1]);
const part: UpJob = { ...done, done: 2, lost: 1, failed: [{ name: "b.mp4", why: "the connection dropped" }] };
check("tray: one left out", [upLineOf(part), upStatusOf(part), upFailedLineOf(part)], ["Uploaded 2 of 3 · 30 MB", "failed", { line: "Not uploaded: b.mp4", all: "b.mp4 — the connection dropped" }]);
const refusedToo = upFailedLineOf({ failed: [{ name: "a.heic", why: UPLOAD_COPY.heic }, { name: "b.mov", why: UPLOAD_COPY.mov }, { name: "c.pdf", why: UPLOAD_COPY.type }, { name: "", why: UPLOAD_COPY.tooMany(4) }] });
check("tray: several left out", refusedToo?.line, "Not uploaded: a.heic, b.mov +2");
const failed: UpJob = { ...base, phase: "failed", error: "No such folder in your Saved (list_saved_folders has yours).", endedAt: 2 };
check("tray: failed", [upLineOf(failed), upStatusOf(failed)], ["Failed · No such folder in your Saved (list_saved_folders has yours).", "failed"]);
check("tray: the head", [UP_COPY.head(0), UP_COPY.head(2)], ["", "2 uploading"]);
const ended = Array.from({ length: 10 }, (_, i): UpJob => ({ ...done, id: `e${i}` }));
check("tray: keeps 8 ended and every running one", trimUpJobs([base, ...ended]).map((j) => j.id), ["u1", "e0", "e1", "e2", "e3", "e4", "e5", "e6", "e7"]);

// ── shared caps and the wiring ──
check("caps: the presign reads UPLOAD_MAX_BYTES", [/UPLOAD_MAX_BYTES\[/.test(src("src/app/api/upload/presign/route.ts")), /MAX_VIDEO_BYTES|MAX_IMAGE_BYTES/.test(src("src/app/api/upload/presign/route.ts"))], [true, false]);
const tiny: UpJob = { ...base, phase: "done", done: 3, bytes: 3000, totalBytes: 3000, endedAt: 2 };
check("tray: a tiny batch never says 0 MB", [upLineOf(tiny), upLineOf({ ...tiny, phase: "upload", done: 1 })], ["Uploaded · 3 files", "Uploading 1 of 3"]);
check("caps: 32 / 500 / 50 MB", [UPLOAD_MAX_BYTES.image, UPLOAD_MAX_BYTES.video, UPLOAD_MAX_BYTES.audio].map((b) => b / MB), [32, 500, 50]);
const route = src("src/app/api/saved/uploads/route.ts");
check("route: the folder checked before any row is written", route.indexOf("folderOf(") > 0 && route.indexOf("folderOf(") < route.indexOf('.from("generations").insert'), true);
check("route: saved through saveOutputs", /saveOutputs\(db, user\.id, b\.ok\.folder_id, ids\)/.test(route), true);
check("route: the account's storage ids", /user\.ownerIds/.test(route), true);
const page = src("src/components/saved/SavedPage.tsx");
check("page: the drop and the button", [/useSavedUpload\(/.test(page), /upload\.takeDrop\(folderId, e\)/.test(page), /\{uploadBtn\}/.test(page), /on: !embed/.test(page)], [true, true, true, true]);
check("page: the tree and the cards take files", [/files=\{!embed\}\s*\/>/.test(page) || /FolderCards[^\n]*files=\{!embed\}/.test(page), /onDrop=\{onDrop\}\s*files=\{!embed\}/.test(page)], [true, true]);
check("page: no folder open → the picker's upload mode", /kind: "upload", n: files\.length/.test(page), true);
check("picker: an upload mode", /\| \{ kind: "upload"; n: number \}/.test(src("src/components/saved/SavePicker.tsx")), true);
const runner = src("src/components/saved/savedUpload.ts");
check("runner: kept out of the Library, never re-encoded (the one upload path)", /uploadFile\(f, \{\s*library: false/.test(runner), true);
check("runner: one filing request at a time", /if \(!filing\) filing = file\(\)/.test(runner), true);
const tray = src("src/components/runTray/RunTray.tsx");
check("tray: the upload rows", [/<UploadRow /.test(tray), /useUploads\(\)/.test(tray), /dismissUploads\(upEnded/.test(tray)], [true, true, true]);

// ── UA1 (2026-12-21): what an upload counts as in Saved — Imported until counted as Generated or an Original ──
const upRow = uploadRowOf({ url: "https://x/a.png", kind: "image", name: "a.png", bytes: 1, width: 1, height: 1, duration: null }, { id: "i", userId: "u", startedBy: null, now: "n" }) as { model: string; mode: string; params: Record<string, unknown> };
check("ua1: a new upload is Imported; a row made in the app is not an upload (Generated)", [uploadClassOf(upRow), uploadClassOf({ model: "seedream", mode: "image", params: { saved_as: "original" } }), outputClassOf({ model: "seedream", mode: "image" }), outputClassOf(upRow)], ["imported", null, "generated", "imported"]);
check("ua1: counted, it is what it was counted as; an unknown value reads as Imported", [uploadClassOf({ ...upRow, params: paramsCountedAs(upRow.params, "generated") }), uploadClassOf({ ...upRow, params: paramsCountedAs(upRow.params, "original") }), uploadClassOf({ ...upRow, params: { ...upRow.params, saved_as: "x" } }), uploadClassOfAs(null), uploadClassOfAs("original")], ["generated", "original", "imported", "imported", "original"]);
const counted = paramsCountedAs(upRow.params, "generated");
check("ua1: counting keeps every other key; back to Imported takes the key away; the row's params are not changed in place", [counted.upload, counted.edit, counted.saved_as, "saved_as" in paramsCountedAs(counted, "imported"), "saved_as" in upRow.params, paramsCountedAs(null, "original")], [upRow.params.upload, upRow.params.edit, "generated", false, false, { saved_as: "original" }]);
const U1 = "11111111-1111-4111-8111-111111111111";
check("ua1: the route's body", [
  "ok" in readCountAsBody({ ids: [U1.toUpperCase()], as: "generated" }) ? (readCountAsBody({ ids: [U1.toUpperCase(), U1], as: "generated" }) as { ok: { ids: string[] } }).ok.ids : null,
  "error" in readCountAsBody({ ids: [U1], as: "trending" }), "error" in readCountAsBody({ ids: [], as: "original" }), "error" in readCountAsBody({ ids: ["x"], as: "original" }), "error" in readCountAsBody({ ids: Array.from({ length: COUNT_AS_MAX + 1 }, () => U1), as: "imported" }), "error" in readCountAsBody(null),
], [[U1], true, true, true, true, true]);
check("ua1: the route changes only the account's upload rows, one row at a time, keeping its params", [/\.eq\("user_id", user\.id\)\s*\.eq\("model", UPLOAD_MODEL\)\s*\.eq\("mode", EDIT_MODE\)/.test(route), /update\(\{ params: paramsCountedAs\(r\.params, b\.ok\.as\) \}\)\.eq\("user_id", user\.id\)\.eq\("id", r\.id\)/.test(route), /export async function PATCH/.test(route)], [true, true, true]);
check("ua1: the tree's read counts the Imported uploads and the Originals apart", /select\("id, saved_as:params->>saved_as"\)/.test(src("src/lib/saved/store.ts")), true);

console.log(`saved-upload golden: ${ok} ok, ${bad} failing`);
if (bad) process.exit(1);
