// The app's secret box (TH2, 2026-11-01 — a pure MOVE out of providerKeyStore.ts, PK1 2026-10-30). SERVER-ONLY.
// AES-256-GCM under a key derived from ATLAS_KEY_SECRET (sha256 of it — the name stays: it decrypts every stored provider
// key). The format is unchanged — `v1:base64(iv 12 | authTag 16 | ciphertext)` — so every ciphertext already stored still
// opens. Two users today: the provider keys (providerKeyStore.ts, which re-exports the error and the words below so its
// importers do not change) and the Trend Hub connection (src/lib/trending/hubConnections.ts — the tokens — and the OAuth
// state cookie of src/app/api/agency/oauth/*).
// A missing / too-short secret fails LOUD (ProviderKeyConfigError with KEY_SECRET_MISSING's words — PK1 C, Fable
// 2026-10-30: it never reads as "no key"). The class keeps its name: `instanceof` holds wherever it was caught before.

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

export class ProviderKeyConfigError extends Error {
  constructor(msg: string) { super(msg); this.name = "ProviderKeyConfigError"; }
}

/** The words of a missing / too-short secret — what readCiphertext re-throws (every other decrypt failure degrades). */
export const KEY_SECRET_MISSING = "the key secret is not configured (ATLAS_KEY_SECRET) — keys cannot be stored or read";

export function secretKey(): Buffer {
  const secret = process.env.ATLAS_KEY_SECRET;
  if (!secret || secret.length < 16) throw new ProviderKeyConfigError(KEY_SECRET_MISSING);
  return createHash("sha256").update(secret).digest();
}

// v1:base64(iv | authTag | ciphertext)
export function encryptKey(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secretKey(), iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `v1:${Buffer.concat([iv, cipher.getAuthTag(), ct]).toString("base64")}`;
}

export function decryptKey(stored: string): string {
  if (!stored.startsWith("v1:")) throw new ProviderKeyConfigError("unknown key ciphertext version");
  const raw = Buffer.from(stored.slice(3), "base64");
  const iv = raw.subarray(0, 12);
  const tag = raw.subarray(12, 28);
  const ct = raw.subarray(28);
  const decipher = createDecipheriv("aes-256-gcm", secretKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8");
}
