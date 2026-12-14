// AM1 (2026-12-14): the same picture uploaded again is recognised by its content — the browser's sha256 of the file, kept
// in the upload's key (POST /api/upload/presign): `uploads/<account>/<ms>-<8 hex>-h<32 hex>.<ext>`. Uploads made before
// have no hash in their key and are only recognised by their address. Pure but for hashOfPicture (browser).

/** the hash a browser may send: the file's sha256 in hex, nothing else */
export const UPLOAD_HASH_RE = /^[0-9a-f]{64}$/;
/** what the key keeps of it (128 bits; "h" is no hex digit, so no older key reads as one) */
export const uploadHashPart = (sha256: string): string => `h${sha256.slice(0, 32)}`;
const HASHED_RE = /(?:^|\/)\d{10,16}-[0-9a-f]{8}-h([0-9a-f]{32})\.[a-z0-9]{2,5}$/;
/** the hash a stored file's path says, else null */
export const hashOfPath = (path: string): string | null => HASHED_RE.exec(path)?.[1] ?? null;

/** a bigger picture is uploaded without its hash */
export const HASH_MAX_BYTES = 30 * 1024 * 1024;
/** a picture's sha256 in hex; null = not a picture, too big, or the browser could not (the upload then goes as before) */
export async function hashOfPicture(file: Blob): Promise<string | null> {
  if (!file.type.startsWith("image/") || file.size > HASH_MAX_BYTES) return null;
  try {
    const d = new Uint8Array(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()));
    return Array.from(d, (b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    return null;
  }
}
