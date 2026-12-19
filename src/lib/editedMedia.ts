"use client";

// LE1 (2026-12-05, docs/changes/2026-12-05-lightbox-editors-le1.md): saving an edit made in the lightbox (the photo
// editor; the video editor calls the same helper). ONE path for both:
//   1. the file goes up through the app's one upload path (uploadClient → /api/upload/presign; a picture is a JPEG or a
//      PNG, a video an MP4 — its poster is made by uploadClient as for any video). Kept out of the Library
//      (`library: false`): an edit is an output, not a reference.
//   2. POST /api/edits → a NEW completed generations row (endpoint / mode "edit"): the edit is an output of the account —
//      at the top of All generations, with the source output's character. The original is never replaced.
//   3. when the original sits in a Saved folder (`from.folder`), the edit is saved in the SAME folder
//      (saveOutputsToFolder — the Saved readers re-read). Otherwise nothing more: All generations is where it is found.

import { uploadFile, type UploadProgress } from "@/lib/uploadClient";
import { saveOutputsToFolder } from "@/components/saved/useSaved";
import { savedHref } from "@/components/saved/SaveRows";
import { EDIT_COPY, EDIT_TYPES, type EditKind } from "@/lib/editedMediaModel";

export type { EditKind } from "@/lib/editedMediaModel";

/** what a saved edit answers (the lightbox's line "Saved as a new picture · Open"; the video editor's onSaved) */
export type SavedEdit = {
  kind: EditKind;
  /** the edited file on our storage */
  url: string;
  /** its generations row (a new output of the account) */
  row: string;
  /** the Saved folder it was filed in (the original's); null = not filed (All generations) */
  folder: { id: string; path: string } | null;
  /** where Open goes: the folder, else All generations */
  href: string;
  /** set when the exported picture had to be shrunk to fit the browser's GPU texture limit */
  resized?: { width: number; height: number } | null;
};

/** where the edit came from (all optional) */
export type EditFrom = {
  /** the original's file */
  url?: string | null;
  /** the source output's generations row (its character is carried) */
  row?: string | null;
  /** a Trending item's id */
  item?: string | null;
  /** the Saved folder the original sits in — the edit is filed there too */
  folder?: { id: string; path: string } | null;
};

const FEED_HREF = "/feed";

/** an extension for the type (the presign names the key by the type; this is only the File's name) */
const extOf = (type: string) => (type === "image/png" ? "png" : type === "video/mp4" ? "mp4" : "jpg");

export async function saveEditedMedia(
  blob: Blob,
  opts: { name: string; kind: EditKind; from?: EditFrom; width?: number | null; height?: number | null; duration?: number | null; onProgress?: UploadProgress },
): Promise<SavedEdit> {
  const type = (blob.type || "").split(";")[0].trim().toLowerCase();
  if (!EDIT_TYPES[opts.kind].includes(type)) throw new Error(EDIT_COPY.badType(opts.kind));
  const base = (opts.name || (opts.kind === "image" ? "picture" : "video")).replace(/\.[a-z0-9]{2,5}$/i, "");
  const file = new File([blob], `${base}.${extOf(type)}`, { type });
  const url = await uploadFile(file, { library: false, ...(opts.onProgress ? { onProgress: opts.onProgress } : {}) });
  const from = opts.from ?? {};
  const res = await fetch("/api/edits", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      url,
      kind: opts.kind,
      name: file.name,
      width: opts.width ?? null,
      height: opts.height ?? null,
      ...(opts.kind === "video" && opts.duration ? { duration: opts.duration } : {}),
      from: { row: from.row ?? null, url: from.url ?? null, item: from.item ?? null },
    }),
  });
  const body = (await res.json().catch(() => null)) as { row?: string; error?: string } | null;
  if (!res.ok || !body?.row) throw new Error(body?.error ?? `saving the edit failed (HTTP ${res.status})`);
  const row = body.row;
  let folder: SavedEdit["folder"] = null;
  if (from.folder) {
    try {
      const r = await saveOutputsToFolder(from.folder.id, [row]);
      folder = r.folder ?? from.folder;
    } catch (e) {
      // the edit is saved (All generations); only the filing failed — said once, never thrown
      console.warn(`the edit was not filed in ${from.folder.path}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return { kind: opts.kind, url, row, folder, href: folder ? savedHref(folder.id) : FEED_HREF };
}
