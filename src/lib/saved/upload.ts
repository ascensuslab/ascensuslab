// SU1 (2026-12-17 — the owner: "we need to be able to upload content directly to saved locally, it should be as easy as
// drag and drop", "also multiple content", "it should look nice and be fast"; docs/changes/2026-12-17-saved-upload-su1.md):
// pictures and videos from the computer go straight into a Saved folder. A file goes up through the app's one upload path
// (uploadClient → /api/upload/presign, as is: never re-encoded), then POST /api/saved/uploads makes it ONE completed
// `generations` row of the account and saves that row in the folder — a save is a pointer (docs/SAVED.md), so the
// upload is an output like a lightbox edit or a grid cut: their shape (editedMediaModel: endpoint / mode "edit",
// params.edit { kind, name, duration? } — every money reader prices it $0, the Feed's and Saved's sets take it) with its
// own model "upload" (the tiles' model line reads "Upload") and params.upload { name, bytes }. No character: a file from
// the computer says nothing of who is in it.
// PURE (client and server): what is taken (`sortUploads` — the browser's check before anything is sent), the route's
// body (`readUploadBody`), the row (`uploadRowOf`) and the words. `npm run saved-upload:golden`.

import { EDIT_ENDPOINT, EDIT_MODE } from "@/lib/editedMediaModel";
import { UPLOAD_MAX_BYTES, bareType, mediaExt } from "@/lib/mediaTypes";
import { isUnderStoragePrefix } from "@/lib/storagePath";

export type UploadKind = "image" | "video";

/** the row's model: what made it (the Feed's model line, jobsView MODEL_NAMES) */
export const UPLOAD_MODEL = "upload";

/** the types Saved takes: the pictures and videos every tile, lightbox and player of the app shows. Not HEIC / HEIF (no
 *  browser but Safari draws them), not MOV / M4V (the app tells a video by .mp4 / .webm) */
export const UPLOAD_TYPES: Readonly<Record<UploadKind, readonly string[]>> = {
  image: ["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif", "image/avif"],
  video: ["video/mp4", "video/webm"],
};
/** the file chooser's accept= (the same list) */
export const UPLOAD_ACCEPT = [...UPLOAD_TYPES.image, ...UPLOAD_TYPES.video].join(",");
/** the most files one request of the route files (the browser sends them as they finish, in requests of up to this) */
export const UPLOAD_BODY_MAX = 50;
/** the most files one drop takes (more → the first ones, the rest named) */
export const UPLOAD_DROP_MAX = 500;

export const UPLOAD_COPY = {
  button: "Upload",
  buttonTip: "Upload pictures and videos from your computer into this folder — or drag them onto the page",
  buttonTipAll: "Upload pictures and videos from your computer into a folder — or drag them onto a folder",
  dropHere: (path: string) => `Drop to upload to ${path}`,
  dropPick: "Drop to upload — then pick the folder",
  dropSub: "Pictures and videos · several at once",
  pickerTitle: "Upload to…",
  pickerVerb: "Upload here",
  files: (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "file" : "files"}`,
  /** the tray row's title: "Aria / Reels · 12 files" */
  title: (path: string, n: number) => `${path} · ${UPLOAD_COPY.files(n)}`,
  notTaken: "Not uploaded",
  heic: "HEIC pictures can't be shown in the browser — export them as JPEG first",
  mov: "MOV and M4V videos aren't taken — export as MP4 first",
  type: "only pictures (JPEG, PNG, WebP, GIF, AVIF) and videos (MP4, WebM)",
  tooBig: (kind: UploadKind) => `bigger than ${Math.round(UPLOAD_MAX_BYTES[kind] / 1024 / 1024)} MB`,
  empty: "the file is empty",
  tooMany: (n: number) => `${n.toLocaleString("en-US")} more files left out — one drop takes ${UPLOAD_DROP_MAX}`,
  promptOf: (name: string) => name,
} as const;

/** is this drag files from the computer (Finder, the desktop)? — "Files" among its types and none of the app's own drags
 *  (a tile of the page, a picture of the Studio: application/x-rs-… / application/x-ascensus-…). Pure. */
export const isFileDrag = (types: readonly string[]): boolean => types.includes("Files") && !types.some((t) => t.startsWith("application/x-rs-") || t.startsWith("application/x-ascensus-"));

/** a file as the browser has it (the bits sortUploads reads) */
export type FileLike = { name: string; type: string; size: number };
export type UploadRefused = { name: string; why: string };

/** a file's kind when Saved takes its type, else null */
export function uploadKindOf(type: unknown): UploadKind | null {
  const t = bareType(type);
  return UPLOAD_TYPES.image.includes(t) ? "image" : UPLOAD_TYPES.video.includes(t) ? "video" : null;
}

/** what a drop or the chooser brought → the files to upload (in order, at most UPLOAD_DROP_MAX) and the others, each with
 *  its reason in plain words. Pure. */
export function sortUploads<F extends FileLike>(files: readonly F[]): { take: { file: F; kind: UploadKind }[]; refused: UploadRefused[] } {
  const take: { file: F; kind: UploadKind }[] = [];
  const refused: UploadRefused[] = [];
  let over = 0;
  for (const f of files) {
    const t = bareType(f.type);
    const ext = /\.([a-z0-9]{2,5})$/i.exec(f.name)?.[1]?.toLowerCase() ?? "";
    const kind = uploadKindOf(t);
    if (!kind) {
      const why = t === "image/heic" || t === "image/heif" || ext === "heic" || ext === "heif" ? UPLOAD_COPY.heic : t === "video/quicktime" || t === "video/x-m4v" || ext === "mov" || ext === "m4v" ? UPLOAD_COPY.mov : UPLOAD_COPY.type;
      refused.push({ name: f.name, why });
    } else if (!(f.size > 0)) refused.push({ name: f.name, why: UPLOAD_COPY.empty });
    else if (f.size > UPLOAD_MAX_BYTES[kind]) refused.push({ name: f.name, why: UPLOAD_COPY.tooBig(kind) });
    else if (take.length >= UPLOAD_DROP_MAX) over++;
    else take.push({ file: f, kind });
  }
  if (over) refused.push({ name: "", why: UPLOAD_COPY.tooMany(over) });
  return { take, refused };
}

/** one file of the route's body: the uploaded file on our storage (uploads/<account>/…) and what the browser read of it */
export type UploadedFile = { url: string; kind: UploadKind; name: string; bytes: number | null; width: number | null; height: number | null; duration: number | null };
export type UploadBody = { folder_id: string; files: UploadedFile[] };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const dim = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v > 0 && v <= 20_000 ? v : null);
/** a video's seconds: > 0, ≤ 6 h, kept to the millisecond */
const secs = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v > 0 && v <= 21_600 ? Math.round(v * 1000) / 1000 : null);
const bytesOf = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v > 0 && v <= UPLOAD_MAX_BYTES.video ? v : null);
/** the file's own name, cleaned: no folders, no control characters, ≤ 200 */
export function cleanName(v: unknown, kind: UploadKind): string {
  const raw = typeof v === "string" ? v : "";
  const base = raw.split(/[\\/]/).pop() ?? "";
  const name = base.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 200);
  return name || (kind === "image" ? "picture" : "video");
}

/** POST /api/saved/uploads' body, checked: a folder id and 1–UPLOAD_BODY_MAX files, each one of the ACCOUNT's uploads
 *  (`owners` = the account's storage ids) of a type Saved takes (the key's extension is the presign's, from the type). */
export function readUploadBody(b: unknown, owners: readonly string[]): { ok: UploadBody } | { error: string } {
  if (!isObj(b)) return { error: "expected { folder_id, files: [{ url, kind, name, bytes?, width?, height?, duration? }] }" };
  const folder = typeof b.folder_id === "string" && UUID_RE.test(b.folder_id) ? b.folder_id.toLowerCase() : null;
  if (!folder) return { error: "folder_id must be a folder's id" };
  if (!Array.isArray(b.files) || !b.files.length) return { error: "files must list at least one file" };
  if (b.files.length > UPLOAD_BODY_MAX) return { error: `at most ${UPLOAD_BODY_MAX} files a request` };
  const files: UploadedFile[] = [];
  const seen = new Set<string>();
  for (const f of b.files) {
    if (!isObj(f)) return { error: "each file must be { url, kind, name }" };
    const kind = f.kind === "image" || f.kind === "video" ? f.kind : null;
    if (!kind) return { error: "kind must be image or video" };
    const url = typeof f.url === "string" && f.url.length <= 2048 ? f.url : "";
    if (!owners.some((o) => isUnderStoragePrefix(url, ["uploads", o]))) return { error: "each file must be one of your uploads" };
    const ext = /\.([a-z0-9]{2,5})$/i.exec(url)?.[1]?.toLowerCase() ?? "";
    if (!UPLOAD_TYPES[kind].some((t) => mediaExt(t) === ext)) return { error: `${ext ? `.${ext}` : "this file"} is not a ${kind === "image" ? "picture" : "video"} Saved takes` };
    if (seen.has(url)) continue;
    seen.add(url);
    files.push({ url, kind, name: cleanName(f.name, kind), bytes: bytesOf(f.bytes), width: dim(f.width), height: dim(f.height), duration: kind === "video" ? secs(f.duration) : null });
  }
  return { ok: { folder_id: folder, files } };
}

/** the generations row an upload writes: completed at once, image_urls = the file (the lightbox edit's shape, model
 *  "upload"). Pure. */
export function uploadRowOf(f: UploadedFile, o: { id: string; userId: string; startedBy: string | null; now: string }): Record<string, unknown> {
  return {
    id: o.id,
    user_id: o.userId,
    ...(o.startedBy ? { started_by: o.startedBy } : {}),
    status: "completed",
    endpoint: EDIT_ENDPOINT,
    model: UPLOAD_MODEL,
    mode: EDIT_MODE,
    prompt: UPLOAD_COPY.promptOf(f.name),
    params: {
      edit: { kind: f.kind, name: f.name, ...(f.duration ? { duration: f.duration } : {}) },
      upload: { name: f.name, ...(f.bytes ? { bytes: f.bytes } : {}) },
      ...(f.width && f.height ? { width: f.width, height: f.height } : {}),
    },
    image_urls: [f.url],
    completed_at: o.now,
  };
}

/** an upload's row (model "upload" on the edit's mode). Pure. */
export const isUploadRow = (r: { model?: string | null; mode?: string | null }): boolean => r.model === UPLOAD_MODEL && r.mode === EDIT_MODE;

// ── UA1 (2026-12-21, Bartolic: "uploads should count as uploads/imported unless we move it to other … we can move it to
// other category with right click or in lightbox if that item is in imported") ──
// What an uploaded file counts as in Saved: Imported, its own category beside Generated and Originals (From's fourth
// choice, its own shelf in a folder) — until someone counts it as Generated (our own content made outside the app, e.g.
// a swap made on the Mac) or as an Original (something to copy). One row, one answer, for the whole account: the row's
// params.saved_as ("generated" | "original"; absent = Imported). Only an upload's row can be counted; a row made in the
// app is always Generated.

/** an upload's category in Saved */
export type UploadClass = "imported" | "generated" | "original";
/** the row's params key that holds a counted upload's category */
export const UPLOAD_AS_KEY = "saved_as";
/** the most rows one request counts (the Saved route's batch) */
export const COUNT_AS_MAX = 200;

/** an output row's category when it is an upload (null = not an upload — made in the app, always Generated). Pure. */
export function uploadClassOf(r: { model?: string | null; mode?: string | null; params?: unknown }): UploadClass | null {
  if (!isUploadRow(r)) return null;
  const v = isObj(r.params) ? r.params[UPLOAD_AS_KEY] : null;
  return v === "generated" || v === "original" ? v : "imported";
}
/** a stored value of params.saved_as read back (the tree's lean read: `params->>saved_as`) */
export const uploadClassOfAs = (v: unknown): UploadClass => (v === "generated" || v === "original" ? v : "imported");
/** an upload's params counted as `as` (Imported = the key taken away). Pure. */
export function paramsCountedAs(params: unknown, as: UploadClass): Record<string, unknown> {
  const p: Record<string, unknown> = isObj(params) ? { ...params } : {};
  if (as === "imported") delete p[UPLOAD_AS_KEY];
  else p[UPLOAD_AS_KEY] = as;
  return p;
}

/** PATCH /api/saved/uploads { ids: [<generation row id>, …] (1–COUNT_AS_MAX), as: "generated" | "original" | "imported" } */
export function readCountAsBody(b: unknown): { ok: { ids: string[]; as: UploadClass } } | { error: string } {
  if (!isObj(b)) return { error: 'expected { ids: [<upload row id>, …], as: "generated" | "original" | "imported" }' };
  if (b.as !== "generated" && b.as !== "original" && b.as !== "imported") return { error: 'as: "generated", "original" or "imported"' };
  if (!Array.isArray(b.ids) || !b.ids.length) return { error: "ids: one or more upload row ids" };
  if (b.ids.length > COUNT_AS_MAX) return { error: `ids: at most ${COUNT_AS_MAX} a request` };
  const ids = [...new Set(b.ids.map((x) => (typeof x === "string" ? x.trim().toLowerCase() : "")))];
  if (ids.some((x) => !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x))) return { error: "ids: row ids (uuids)" };
  return { ok: { ids, as: b.as } };
}

export const COUNT_AS_COPY = {
  /** the Lightbox's row and the menu's words */
  row: "Counts as",
  of: { imported: "Imported", generated: "Generated", original: "Original" } as Record<UploadClass, string>,
  to: { generated: "Count as Generated", original: "Count as Original", imported: "Back to Imported" } as Record<UploadClass, string>,
  toPicked: (n: number, as: UploadClass) => (as === "imported" ? `Back to Imported (${n} selected)` : `Count ${n} selected as ${as === "generated" ? "Generated" : "Original"}`),
  tip: {
    generated: "An uploaded file of ours: it shows under Generated and in All generations (for everyone on the account)",
    original: "An uploaded file to copy: it shows under Originals (for everyone on the account)",
    imported: "Back to Imported, where every uploaded file starts",
  } as Record<UploadClass, string>,
  done: (n: number, as: UploadClass) => `${n.toLocaleString("en-US")} ${n === 1 ? "file counts" : "files count"} as ${as === "generated" ? "Generated" : as === "original" ? "Original" : "Imported"} now`,
  none: "Nothing changed: only uploaded files can be counted, and these already count that way",
  failed: "Not changed",
} as const;
/** an output row's category in Saved: Generated (made in the app, or an upload counted so), Imported, Original. Pure. */
export const outputClassOf = (r: { model?: string | null; mode?: string | null; params?: unknown }): UploadClass => uploadClassOf(r) ?? "generated";
/** UA1: the account's uploads that do NOT count as Generated, by row id (the tree's counts); an upload counted as
 *  Generated is in neither */
export type UploadSets = { imported: ReadonlySet<string>; original: ReadonlySet<string> };
