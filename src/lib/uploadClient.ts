// Direct-to-R2 upload, the only client upload path: ask /api/upload/presign
// for a short-lived signed URL, then PUT the file straight to the bucket —
// Vercel never sees the bytes (its functions cap request bodies at ~4.5 MB,
// which large images and every video blow through). The signature pins the
// exact Content-Type and byte size, so the File must be sent unmodified.

/** Where a picture is filed (docs/CHARACTERS_BULK_WAN.md §2 + "Wardrobe (2026-09-25b)" + "Misc
 *  (2026-09-30)"), pictures only: { kind: "refs", characterId } → characters/{user}/{characterId}/refs/
 *  (a character's face / body / expression sheet — the route checks the character is the
 *  caller's); { kind: "wardrobe" } → wardrobe/{user}/outfit/, { kind: "backgrounds" } →
 *  wardrobe/{user}/background/ and { kind: "misc" } → wardrobe/{user}/misc/ (the account-wide
 *  library; no character). Without a scope a file goes to uploads/{user}/ as always. */
export type PresignScope = { kind: "refs"; characterId: string } | { kind: "wardrobe" | "backgrounds" | "misc" };
export const PRESIGN_SCOPE_KINDS: readonly PresignScope["kind"][] = ["refs", "wardrobe", "backgrounds", "misc"];

export async function uploadFile(file: File, opts?: { scope?: PresignScope }): Promise<string> {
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
      return body.publicUrl as string;
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e);
    }
  }
  throw new Error(lastError);
}
