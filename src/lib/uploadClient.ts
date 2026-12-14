// Direct-to-R2 upload, the only client upload path: ask /api/upload/presign for a short-lived signed URL, then PUT the
// file straight to the bucket — Vercel never sees the bytes (its functions cap request bodies at ~4.5 MB). The
// signature pins the exact Content-Type and byte size, so the File must be sent unmodified.
// Poster (docs/INSTANT.md): after a video's PUT the browser captures its frame at 0.5 s (a detached <video> on the
// blob URL → canvas, longest edge 720, JPEG 0.82) and PUTs it beside the video as `<key>.poster.jpg` (presign
// `{ posterFor, size }`), so grids show the still and never open the mp4. Awaited, but a failure only warns (GET
// /api/media/poster makes a missing one later). Browser only (no `document` → skipped).
// References (docs/LIBRARY.md "References"): a PICTURE uploaded WITHOUT a scope (any input slot; uploads/{account}/…) is
// filed into the Library after its PUT: POST /api/wardrobe { kind: "misc", folder: "props/references", … } through
// addWardrobeItem (it drops the client caches). AWAITED — the row exists before the run that uses the picture is
// created (createRun records the use) — but it never fails the upload. Videos and scoped uploads file nothing. The route
// answers the existing row for a URL already filed.
// Hash (AM1, 2026-12-14): an unscoped picture goes with its sha256 (lib/uploadHash.ts), which the route puts in the key: the
// Studio then recognises the same file uploaded again. No hash (too big, not computed) → the upload goes as before.
// Progress: with `onProgress` and an XMLHttpRequest in the window, the PUT goes through XHR so `upload.onprogress` can
// report — same presign, URL, Content-Type, body and answers. `onProgress(fraction)` hears 0 when a PUT starts (again on
// the retry), each new fraction sent — capped at 0.99, since a browser reports every byte sent before the PUT has
// answered — and 1 ONLY when the PUT answered 2xx. Without `onProgress` (or XHR) the PUT is a plain fetch.

import { fileImageSize } from "@/lib/imageSize";
import { hashOfPicture } from "@/lib/uploadHash";
import { POSTER_AT_SECONDS, POSTER_MAX_EDGE } from "@/lib/poster";
import { LIBRARY_REFERENCES, addWardrobeItem } from "@/lib/wardrobe";

/** Where a picture is filed, pictures only: { kind: "refs", characterId } → characters/{user}/{characterId}/refs/
 *  (the route checks the character is the caller's); { kind: "wardrobe" } → wardrobe/{user}/outfit/,
 *  { kind: "backgrounds" } → wardrobe/{user}/background/ and { kind: "misc" } → wardrobe/{user}/misc/ (the
 *  account-wide library). Without a scope a file goes to uploads/{user}/. */
export type PresignScope = { kind: "refs"; characterId: string } | { kind: "wardrobe" | "backgrounds" | "misc" };
export const PRESIGN_SCOPE_KINDS: readonly PresignScope["kind"][] = ["refs", "wardrobe", "backgrounds", "misc"];
/** How much of the file's PUT went up, 0…1 (see the header): 1 only once the PUT answered 2xx. */
export type UploadProgress = (fraction: number) => void;
/** The most the bytes sent can say before the PUT answers (see the header). */
const UPLOAD_SENT_CAP = 0.99;
/** `library: false` keeps an unscoped picture out of the Library (a working copy, e.g. the Edit page's marked picture) */
export async function uploadFile(file: File, opts?: { scope?: PresignScope; onProgress?: UploadProgress; library?: false }): Promise<string> {
  const url = await putFile(file, opts);
  if (!opts?.scope && opts?.library !== false && file.type.startsWith("image/")) await fileReference(file, url);
  return url;
}

/** an input's picture → the Library's Misc / references (see the header). Never throws; a failure is one console.warn. */
async function fileReference(file: File, url: string): Promise<void> {
  try {
    const size = await fileImageSize(file).catch(() => null);
    await addWardrobeItem({ kind: "misc", folder: LIBRARY_REFERENCES, url, name: file.name || null, width: size?.w ?? null, height: size?.h ?? null });
  } catch (e) {
    console.warn(`the picture was not filed in the Library (${url}): ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** The presign + the PUT (+ a video's poster), twice at most → the file's public URL. */
async function putFile(file: File, opts?: { scope?: PresignScope; onProgress?: UploadProgress; library?: false }): Promise<string> {
  const onProgress = opts?.onProgress;
  const hash = opts?.scope || opts?.library === false ? null : await hashOfPicture(file);
  let lastError = "upload failed";
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch("/api/upload/presign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          filename: file.name,
          type: file.type,
          size: file.size,
          ...(opts?.scope ? { scope: opts.scope } : {}),
          ...(hash ? { hash } : {}),
        }),
      });
      // Parse defensively — a platform error page is text, not JSON.
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.uploadUrl) {
        throw new Error(body?.error ?? `upload failed (HTTP ${res.status})`);
      }
      const put =
        onProgress && typeof XMLHttpRequest !== "undefined"
          ? await xhrPut(body.uploadUrl, file, onProgress)
          : await fetch(body.uploadUrl, {
              method: "PUT",
              headers: { "Content-Type": file.type },
              body: file,
            });
      if (!put.ok) throw new Error(`upload failed (HTTP ${put.status})`);
      const publicUrl = body.publicUrl as string;
      if (file.type.startsWith("video/")) await uploadPoster(file, publicUrl);
      return publicUrl;
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e);
    }
  }
  throw new Error(lastError);
}

/** The PUT through XMLHttpRequest, for its upload progress (see the header): the same Content-Type header and the same File
 *  body as the fetch → { ok, status } as fetch answers them. A dropped connection rejects, as fetch's does. */
function xhrPut(url: string, file: File, onProgress: UploadProgress): Promise<{ ok: boolean; status: number }> {
  return new Promise((resolve, reject) => {
    let last = -1;
    const report = (f: number) => {
      if (f === last) return;
      last = f;
      try {
        onProgress(f);
      } catch (e) {
        console.warn(`upload progress listener failed: ${e instanceof Error ? e.message : String(e)}`);
      }
    };
    const x = new XMLHttpRequest();
    x.open("PUT", url);
    x.setRequestHeader("Content-Type", file.type);
    // Below 1 while the body goes up: a browser fires the last upload event at loaded === total BEFORE the answer, so a
    // refused PUT (R2's 403 on a signature or a size) would say 1 and the bar would fill, then fall back on the retry.
    x.upload.onprogress = (e) => {
      if (e.lengthComputable && e.total > 0) report(Math.min(UPLOAD_SENT_CAP, Math.max(0, e.loaded / e.total)));
    };
    x.onload = () => {
      const ok = x.status >= 200 && x.status < 300;
      if (ok) report(1);
      resolve({ ok, status: x.status });
    };
    x.onerror = () => reject(new Error("the connection dropped"));
    x.onabort = () => reject(new Error("the upload was stopped"));
    x.ontimeout = () => reject(new Error("the upload timed out"));
    report(0);
    x.send(file);
  });
}

const POSTER_AT = POSTER_AT_SECONDS;
const POSTER_EDGE = POSTER_MAX_EDGE;
const POSTER_QUALITY = 0.82;
const POSTER_TIMEOUT_MS = 8_000;

/** The video's still beside it (see the header). Never throws; a failure is one console.warn. */
async function uploadPoster(file: File, videoUrl: string): Promise<void> {
  if (typeof document === "undefined") return;
  try {
    const jpeg = await captureFrame(file);
    const res = await fetch("/api/upload/presign", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ posterFor: videoUrl, size: jpeg.size }),
    });
    const body = await res.json().catch(() => null);
    if (!res.ok || !body?.uploadUrl) throw new Error(body?.error ?? `presign HTTP ${res.status}`);
    const put = await fetch(body.uploadUrl, { method: "PUT", headers: { "Content-Type": "image/jpeg" }, body: jpeg });
    if (!put.ok) throw new Error(`PUT HTTP ${put.status}`);
  } catch (e) {
    console.warn(`poster not uploaded for ${videoUrl}: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** The frame at POSTER_AT s of a local video file as a JPEG (longest edge ≤ POSTER_EDGE), within POSTER_TIMEOUT_MS. */
function captureFrame(file: File): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    let done = false;
    const finish = (err: Error | null, blob?: Blob) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      v.removeAttribute("src");
      v.load();
      URL.revokeObjectURL(url);
      if (err || !blob) reject(err ?? new Error("no frame"));
      else resolve(blob);
    };
    const timer = setTimeout(() => finish(new Error("timed out reading the frame")), POSTER_TIMEOUT_MS);
    v.muted = true;
    v.playsInline = true;
    v.preload = "metadata";
    v.addEventListener("error", () => finish(new Error("the browser could not read the video")), { once: true });
    v.addEventListener(
      "loadedmetadata",
      () => {
        // a clip shorter than 0.5 s: its middle
        const d = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : POSTER_AT * 2;
        v.currentTime = Math.min(POSTER_AT, d / 2);
      },
      { once: true },
    );
    v.addEventListener(
      "seeked",
      () => {
        const w0 = v.videoWidth;
        const h0 = v.videoHeight;
        if (!w0 || !h0) return finish(new Error("no picture in the video"));
        const k = Math.min(1, POSTER_EDGE / Math.max(w0, h0));
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(w0 * k));
        c.height = Math.max(1, Math.round(h0 * k));
        const x = c.getContext("2d");
        if (!x) return finish(new Error("no canvas"));
        x.drawImage(v, 0, 0, c.width, c.height);
        c.toBlob((b) => finish(b ? null : new Error("could not encode the frame"), b ?? undefined), "image/jpeg", POSTER_QUALITY);
      },
      { once: true },
    );
    v.src = url;
  });
}
