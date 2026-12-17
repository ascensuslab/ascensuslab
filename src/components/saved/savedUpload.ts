"use client";

// SU1 (2026-12-17, docs/changes/2026-12-17-saved-upload-su1.md): files from the computer into a Saved folder — the ONE
// runner behind the Saved page's drop (on the grid, a folder card or a folder of the pane) and its Upload button.
//   1. lib/saved/upload.ts sortUploads: what Saved takes (pictures, MP4 / WebM videos, the presign's sizes); the rest
//      is named on the tray's row before anything is sent.
//   2. UPLOAD_AT_ONCE files go up at the same time through the app's one upload path (uploadClient, as they are — never
//      re-encoded; a video's poster made as for any video; kept out of the Library: `library: false`), each with its
//      size read first (a picture's pixels, a video's pixels and seconds — the tiles' shape and length).
//   3. as each lands it is queued; ONE request at a time (POST /api/saved/uploads) files every file queued so far — so
//      the first tiles show at once and a big drop costs a few requests, not one a file. The Saved readers are told
//      at most every TELL_MS (and once at the end).
// Progress: a row of the running-jobs tray (lib/uploads/store.ts; RunTray's UploadRow) — the bytes sent, the files
// filed, each file left out by name. While an upload runs, leaving the tab asks first (the browser's own question).
// Never throws: everything that goes wrong is on the row.

import { uploadFile } from "@/lib/uploadClient";
import { fileImageSize } from "@/lib/imageSize";
import { toast } from "@/components/ui/feedback";
import { UPLOAD_BODY_MAX, UPLOAD_COPY, sortUploads, type UploadKind, type UploadedFile } from "@/lib/saved/upload";
import { startUpload } from "@/lib/uploads/store";
import { fileUploadsToFolder, savedOutputsChanged } from "@/components/saved/useSaved";

/** files on their way up at the same time */
const UPLOAD_AT_ONCE = 4;
/** the Saved readers are told at most this often while an upload runs */
const TELL_MS = 1500;
/** a video's size and length are read within this, else sent without them */
const FACTS_TIMEOUT_MS = 6000;

let running = 0;
const onLeave = (e: BeforeUnloadEvent) => {
  e.preventDefault();
  e.returnValue = "";
};

/** upload `files` into `folder` (see the header). Resolves once every file is dealt with. */
export async function uploadToSaved(files: readonly File[], folder: { id: string; path: string }): Promise<void> {
  const { take, refused } = sortUploads(files);
  if (!take.length) {
    if (refused.length) toast({ kind: "err", title: UPLOAD_COPY.notTaken, detail: refused.map((r) => (r.name ? `${r.name}: ${r.why}` : r.why)).join(" · ") });
    return;
  }
  const totalBytes = take.reduce((n, t) => n + t.file.size, 0);
  const job = startUpload({ title: UPLOAD_COPY.title(folder.path, take.length), folder, total: take.length, totalBytes });
  for (const r of refused) job.fileFailed(r.name, r.why, false);

  if (running++ === 0) window.addEventListener("beforeunload", onLeave);
  // the bytes sent of each file (its PUT's fraction × its size)
  const sent = new Float64Array(take.length);
  const tellBytes = () => job.bytes(sent.reduce((a, b) => a + b, 0));

  // the files up, waiting to be filed; ONE filing request at a time
  const queue: { i: number; f: UploadedFile }[] = [];
  let filing: Promise<void> | null = null;
  const told: string[] = [];
  let lastTell = 0;
  let tellTimer: ReturnType<typeof setTimeout> | null = null;
  const tellNow = () => {
    if (tellTimer) clearTimeout(tellTimer);
    tellTimer = null;
    lastTell = Date.now();
    if (told.length) savedOutputsChanged(told.splice(0));
  };
  const tellSoon = () => {
    if (tellTimer) return;
    tellTimer = setTimeout(tellNow, Math.max(0, TELL_MS - (Date.now() - lastTell)));
  };
  const file = async () => {
    while (queue.length) {
      const part = queue.splice(0, UPLOAD_BODY_MAX);
      try {
        const a = await fileUploadsToFolder(folder.id, part.map((p) => p.f));
        const missing = new Set(a.missing);
        a.rows.forEach((row, k) => {
          const p = part[k];
          if (!p) return;
          if (missing.has(row)) job.fileFailed(take[p.i].file.name, "it was not saved in the folder", true);
          else job.fileDone();
        });
        told.push(...a.rows.filter((r) => !missing.has(r)));
        tellSoon();
      } catch (e) {
        const why = e instanceof Error ? e.message : String(e);
        for (const p of part) job.fileFailed(take[p.i].file.name, why, true);
      }
    }
    filing = null;
  };
  const kick = () => {
    if (!filing) filing = file();
  };

  const one = async (i: number) => {
    const { file: f, kind } = take[i];
    try {
      const facts = await factsOf(f, kind);
      const url = await uploadFile(f, {
        library: false,
        onProgress: (x) => {
          sent[i] = x * f.size;
          tellBytes();
        },
      });
      sent[i] = f.size;
      tellBytes();
      queue.push({ i, f: { url, kind, name: f.name, bytes: f.size, ...facts } });
      kick();
    } catch (e) {
      sent[i] = f.size;
      tellBytes();
      job.fileFailed(f.name, e instanceof Error ? e.message : String(e), true);
    }
  };

  try {
    let next = 0;
    await Promise.all(
      Array.from({ length: Math.min(UPLOAD_AT_ONCE, take.length) }, async () => {
        while (next < take.length) await one(next++);
      }),
    );
    // the last filing (and whatever it left queued)
    while (filing) await filing;
    tellNow();
    job.end();
  } catch (e) {
    job.fail(e instanceof Error ? e.message : String(e));
  } finally {
    if (--running === 0) window.removeEventListener("beforeunload", onLeave);
  }
}

/** a picture's pixels; a video's pixels and seconds (its metadata, read from the file). Never throws: unknown = null */
async function factsOf(f: File, kind: UploadKind): Promise<{ width: number | null; height: number | null; duration: number | null }> {
  if (kind === "image") {
    const s = await fileImageSize(f).catch(() => null);
    return { width: s?.w ?? null, height: s?.h ?? null, duration: null };
  }
  return videoFacts(f).catch(() => ({ width: null, height: null, duration: null }));
}

function videoFacts(f: File): Promise<{ width: number | null; height: number | null; duration: number | null }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(f);
    const v = document.createElement("video");
    let done = false;
    const finish = (r: { width: number | null; height: number | null; duration: number | null } | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      v.removeAttribute("src");
      v.load();
      URL.revokeObjectURL(url);
      if (r) resolve(r);
      else reject(new Error("no metadata"));
    };
    const timer = setTimeout(() => finish(null), FACTS_TIMEOUT_MS);
    v.muted = true;
    v.preload = "metadata";
    v.addEventListener("error", () => finish(null), { once: true });
    v.addEventListener(
      "loadedmetadata",
      () =>
        finish({
          width: v.videoWidth || null,
          height: v.videoHeight || null,
          duration: Number.isFinite(v.duration) && v.duration > 0 ? v.duration : null,
        }),
      { once: true },
    );
    v.src = url;
  });
}
