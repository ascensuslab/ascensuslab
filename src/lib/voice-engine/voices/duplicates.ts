// Duplicate samples in Instant Voice Clone. ElevenLabs refuses the whole clone with "ElevenLabs 400: You cannot upload
// the same file twice" without saying which one: duplicates are found BEFORE sending, by the SHA-256 of the exact
// bytes that will be sent (no conversion, no cut). Two samples are duplicates only if their bytes are identical;
// never by name ("X.mp4" and "X (1).mp4" are often the same file). Pure logic, tested by test/voices.test.ts.
import { createHash } from "node:crypto";

/** A sample of the list: its id and fingerprint (null = not computed yet or unreadable). */
export interface Fingerprinted { id: string; hash: string | null | undefined }

export interface DuplicateReport {
  /** Groups of at least two identical samples, in list order; the first of each group is the original. */
  groups: string[][];
  /** Copies to remove (every sample of a group but the first), in list order. */
  copies: string[];
}

export function findDuplicates(items: readonly Fingerprinted[]): DuplicateReport {
  const byHash = new Map<string, string[]>();
  for (const it of items) {
    if (!it.hash) continue;
    const g = byHash.get(it.hash);
    if (g) g.push(it.id); else byHash.set(it.hash, [it.id]);
  }
  const groups = [...byHash.values()].filter((g) => g.length > 1);
  const copySet = new Set(groups.flatMap((g) => g.slice(1)));
  return { groups, copies: items.filter((it) => copySet.has(it.id)).map((it) => it.id) };
}

/** The list without the copies (the first of each group stays, order kept). */
export function withoutDuplicates<T extends Fingerprinted>(items: readonly T[]): T[] {
  const copies = new Set(findDuplicates(items).copies);
  return items.filter((it) => !copies.has(it.id));
}

/** ElevenLabs' refusal for two identical files. */
export function isSameFileError(message: string | null | undefined): boolean {
  return /same file twice|upload the same file|duplicate(d)? (file|sample|audio)s?/i.test(String(message ?? ""));
}

/** SHA-256 (hex) of a sample's bytes, as they will be sent to ElevenLabs. */
export function sha256Hex(data: Uint8Array | ArrayBuffer): string {
  return createHash("sha256").update(data instanceof Uint8Array ? data : new Uint8Array(data)).digest("hex");
}
