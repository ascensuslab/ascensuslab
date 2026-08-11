// Direct-to-R2 upload, the only client upload path: ask /api/upload/presign
// for a short-lived signed URL, then PUT the file straight to the bucket —
// Vercel never sees the bytes (its functions cap request bodies at ~4.5 MB,
// which large images and every video blow through). The signature pins the
// exact Content-Type and byte size, so the File must be sent unmodified.

export async function uploadFile(file: File): Promise<string> {
  let lastError = "upload failed";
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch("/api/upload/presign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filename: file.name, type: file.type, size: file.size }),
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
      return body.publicUrl as string;
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e);
    }
  }
  throw new Error(lastError);
}
