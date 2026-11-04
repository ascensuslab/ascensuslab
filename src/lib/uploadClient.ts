// Direct-to-R2 upload, the only client upload path: ask /api/upload/presign
// for a short-lived signed URL, then PUT the file straight to the bucket —
// Vercel never sees the bytes (its functions cap request bodies at ~4.5 MB,
// which large images and every video blow through). The signature pins the
// exact Content-Type and byte size, so the File must be sent unmodified.
// The poster (2026-10-06, docs/INSTANT.md §3 — "everything instant"): after a video's PUT the browser captures
// its frame at 0.5 s (a detached <video> on the file's blob URL → canvas, longest edge 720, JPEG 0.82) and
// PUTs it beside the video as `<key>.poster.jpg` (presign `{ posterFor, size }`), so every grid shows the
// still and never opens the mp4. Awaited (well under a second), but a failure only warns: the video URL is
// returned either way (GET /api/media/poster makes a missing one later). Browser only (no `document` → skipped).
// References (LB2, 2026-11-04 — docs/LIBRARY.md "References"; Daniel: "I just add a random picture to the reference on
// anything. That should actually go to the library … as like references"): a PICTURE uploaded WITHOUT a scope (every input
// slot — the Studio's, the Playground's, the LLM page's; uploads/{account}/…) is filed into the Library after its PUT:
// POST /api/wardrobe { kind: "misc", folder: "props/references", url, name, width, height } through addWardrobeItem (it
// drops the client caches), the size read as the Library's own upload reads it (src/lib/imageSize.ts). AWAITED — the row
// exists before the run that uses the picture is created (createRun records the use) — but it never fails the upload: a
// filing error is one console.warn and the URL is returned either way. Videos (clips) and scoped uploads (the
// Characters', the Library's own) file nothing. The route answers the existing row for a URL already filed (a reuse).

import { fileImageSize } from "@/lib/imageSize";
import { POSTER_AT_SECONDS, POSTER_MAX_EDGE } from "@/lib/poster";
import { LIBRARY_REFERENCES, addWardrobeItem } from "@/lib/wardrobe";

/** Where a picture is filed (docs/CHARACTERS_BULK_WAN.md §2 + "Wardrobe (2026-09-25b)" + "Misc
 *  (2026-09-30)"), pictures only: { kind: "refs", characterId } → characters/{user}/{characterId}/refs/
 *  (a character's face / body / expression sheet — the route checks the character is the
 *  caller's); { kind: "wardrobe" } → wardrobe/{user}/outfit/, { kind: "backgrounds" } →
 *  wardrobe/{user}/background/ and { kind: "misc" } → wardrobe/{user}/misc/ (the account-wide
 *  library; no character). Without a scope a file goes to uploads/{user}/ as always. */
export type PresignScope = { kind: "refs"; characterId: string } | { kind: "wardrobe" | "backgrounds" | "misc" };
export const PRESIGN_SCOPE_KINDS: readonly PresignScope["kind"][] = ["refs", "wardrobe", "backgrounds", "misc"];
export async function uploadFile(file: File, opts?: { scope?: PresignScope }): Promise<string> {
  const url = await putFile(file, opts);
  if (!opts?.scope && file.type.startsWith("image/")) await fileReference(file, url);
  return url;
}

/** LB2: an input's picture → the Library's Misc / references (see the header). Never throws; a failure is one console.warn. */
async function fileReference(file: File, url: string): Promise<void> {
  try {
    const size = await fileImageSize(file).catch(() => null);
    await addWardrobeItem({ kind: "misc", folder: LIBRARY_REFERENCES, url, name: file.name || null, width: size?.w ?? null, height: size?.h ?? null });
  } catch (e) {
    console.warn(`the picture was not filed in the Library (${url}): ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** The presign + the PUT (+ a video's poster), twice at most → the file's public URL. */
async function putFile(file: File, opts?: { scope?: PresignScope }): Promise<string> {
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
        }),
      });
      // Parse defensively — a platform error page is text, not JSON.
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.uploadUrl) {
        throw new Error(body?.error ?? `upload failed (HTTP ${res.status})`);
      }
      const put = await fetch(body.uploadUrl, {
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
