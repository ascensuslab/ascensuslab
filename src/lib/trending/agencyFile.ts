// The agency gives some files at its Worker's address (`…workers.dev/o/trends/…`) although it writes the same file, under
// the same key, into OUR bucket (docs/TRENDING.md "One storage"). TD1: such a file is used where it is, never copied a
// second time under `trending/`. SERVER-ONLY (the HEAD); ownAddressOf is pure.
import { isOwnStorageUrl } from "@/lib/media";
import { R2_PUBLIC, headR2 } from "@/lib/r2";
import { isAgencyMediaUrl } from "@/lib/trending/mediaHosts";

/** our address of the file the agency's Worker serves at `/o/trends/…`; null = any other address */
export function ownAddressOf(url: unknown): string | null {
  if (!isAgencyMediaUrl(url)) return null;
  const path = new URL(url).pathname;
  if (!path.startsWith("/o/trends/")) return null;
  const own = `${R2_PUBLIC()}${path.slice(2)}`;
  return isOwnStorageUrl(own) ? own : null;
}

/** the bucket key of a file on our storage; null = not one */
export function keyOfOwn(url: unknown): string | null {
  if (!isOwnStorageUrl(url)) return null;
  try {
    return decodeURIComponent(new URL(url).pathname.slice(1)) || null;
  } catch {
    return null;
  }
}

/** The agency's file as it lies in our bucket, or null: another address, no such object, or not the size the feed says
 *  (then it is copied as before). Never throws. */
export async function ownFileOf(url: unknown, bytes: number | null | undefined, head: typeof headR2 = headR2): Promise<{ url: string; bytes: number } | null> {
  const own = ownAddressOf(url);
  const key = own && keyOfOwn(own);
  if (!own || !key) return null;
  try {
    const size = (await head(key))?.size ?? 0;
    return size > 0 && (bytes == null || bytes === size) ? { url: own, bytes: size } : null;
  } catch (e) {
    console.warn(`trending copy: ${key} could not be looked up (${e instanceof Error ? e.message : String(e)}), copied as before`);
    return null;
  }
}
