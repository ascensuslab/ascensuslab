// Per-user Atlas Cloud API keys (Phase Z3 — carousels are bring-your-own-key).
// Server-only. Keys are AES-256-GCM-encrypted with ATLAS_KEY_SECRET before
// they touch the database and are NEVER returned to a browser — the UI only
// ever sees key_last4. The atlas_keys table has RLS on with zero policies;
// all access is service-role, scoped by user_id here.
//
// Missing ATLAS_KEY_SECRET fails LOUD (PoolConfigError pattern): a half-
// configured deploy must not silently strand or corrupt stored keys.

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

export class AtlasKeyConfigError extends Error {
  constructor(msg: string) { super(msg); this.name = "AtlasKeyConfigError"; }
}

function secretKey(): Buffer {
  const secret = process.env.ATLAS_KEY_SECRET;
  if (!secret || secret.length < 16) {
    throw new AtlasKeyConfigError("ATLAS_KEY_SECRET is not set — carousel keys cannot be stored or read");
  }
  return createHash("sha256").update(secret).digest();
}

// v1:base64(iv | authTag | ciphertext)
export function encryptAtlasKey(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secretKey(), iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `v1:${Buffer.concat([iv, cipher.getAuthTag(), ct]).toString("base64")}`;
}

export function decryptAtlasKey(stored: string): string {
  if (!stored.startsWith("v1:")) throw new AtlasKeyConfigError("unknown atlas key ciphertext version");
  const raw = Buffer.from(stored.slice(3), "base64");
  const iv = raw.subarray(0, 12);
  const tag = raw.subarray(12, 28);
  const ct = raw.subarray(28);
  const decipher = createDecipheriv("aes-256-gcm", secretKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8");
}

export type AtlasKeyMeta = { set: boolean; last4: string | null; savedAt: string | null };

/** The user's decrypted key, or null when they haven't saved one (including
 *  when the atlas_keys table doesn't exist yet — same "no key" degrade as the
 *  carousels tables). A row that fails to DECRYPT (stored under a different
 *  ATLAS_KEY_SECRET — e.g. the local-dev secret vs the Vercel one on the
 *  shared database) also degrades to null: the UI shows the key panel again
 *  and a re-paste re-encrypts under the current secret. Only a MISSING secret
 *  still throws (AtlasKeyConfigError — a half-configured deploy must be loud). */
export async function getAtlasKeyForUser(db: SupabaseClient, userId: string): Promise<string | null> {
  const { data, error } = await db
    .from("atlas_keys").select("key_ciphertext")
    .eq("user_id", userId).maybeSingle();
  if (error) return null; // table missing / transient — behaves as "no key yet"
  if (!data?.key_ciphertext) return null;
  try {
    return decryptAtlasKey(data.key_ciphertext);
  } catch (e) {
    if (e instanceof AtlasKeyConfigError && e.message.includes("ATLAS_KEY_SECRET is not set")) throw e;
    console.error("atlas key row undecryptable (different ATLAS_KEY_SECRET?) — treating as unset");
    return null;
  }
}

export async function getAtlasKeyMeta(db: SupabaseClient, userId: string): Promise<AtlasKeyMeta> {
  const { data, error } = await db
    .from("atlas_keys").select("key_last4, updated_at")
    .eq("user_id", userId).maybeSingle();
  if (error || !data) return { set: false, last4: null, savedAt: null };
  return { set: true, last4: data.key_last4, savedAt: data.updated_at };
}

export async function setAtlasKeyForUser(db: SupabaseClient, userId: string, plainKey: string): Promise<void> {
  const ciphertext = encryptAtlasKey(plainKey);
  const { error } = await db.from("atlas_keys").upsert({
    user_id: userId,
    key_ciphertext: ciphertext,
    key_last4: plainKey.slice(-4),
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error(`could not store the key: ${error.message}`);
}

export async function deleteAtlasKeyForUser(db: SupabaseClient, userId: string): Promise<void> {
  const { error } = await db.from("atlas_keys").delete().eq("user_id", userId);
  if (error) throw new Error(`could not remove the key: ${error.message}`);
}
