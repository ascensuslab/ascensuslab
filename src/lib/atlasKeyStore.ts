// Per-user Atlas Cloud API keys (Phase Z3 BYOK; several named keys per account since 2026-09-26 — docs/ATLAS_KEYS.md).
// Server-only. PK1 (2026-10-30 — docs/PROVIDER_KEYS.md): the store is src/lib/providerKeyStore.ts, one store for every
// provider (Atlas Cloud · OpenRouter · RunPod; the table provider_keys, phase-bs). This file is its Atlas face — thin
// wrappers with the old names, signatures and shapes, so its importers (the Wan / upscale / carousel / model starts,
// the settles, the routes, the MCP) do not change. Every rule (encryption with ATLAS_KEY_SECRET, one active key,
// soft delete, the 23505 retry) lives in the store.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { DeletedKey, KeyBalance, KeyInfo, KeyState, KeySummary } from "@/lib/providerKeys";
import {
  activateProviderKey,
  addProviderKey,
  getActiveProviderKey,
  getProviderKeyBalances,
  getProviderKeyById,
  getProviderKeyState,
  listDeletedProviderKeys,
  listProviderKeySecrets,
  listProviderKeys,
  renameProviderKey,
  softDeleteProviderKey,
} from "@/lib/providerKeyStore";

/** The provider errors under their old names (the same classes: `instanceof` holds either way). */
export {
  ProviderKeyConfigError as AtlasKeyConfigError,
  ProviderKeyInputError as AtlasKeyInputError,
  PROVIDER_KEY_NAME_MAX as ATLAS_KEY_NAME_MAX,
  cleanKeyName,
} from "@/lib/providerKeyStore";

// ── shapes (what a browser may see: never the key) — defined client-safe in providerKeys.ts ──

export type AtlasKeySummary = KeySummary;
export type AtlasKeyInfo = KeyInfo;
export type AtlasKeyDeleted = DeletedKey;

// ── reads ──────────────────────────────────────────────────────────────────

/** The user's live Atlas keys (undeleted): the active one first, then oldest → newest. */
export function listAtlasKeys(db: SupabaseClient, userId: string): Promise<AtlasKeyInfo[]> {
  return listProviderKeys(db, userId, "atlas");
}

/** The user's soft-deleted Atlas keys, newest deletion first — name + last4 only, for attribution. */
export function listDeletedAtlasKeys(db: SupabaseClient, userId: string): Promise<AtlasKeyDeleted[]> {
  return listDeletedProviderKeys(db, userId, "atlas");
}

/** The Atlas key state (the MCP's key tools; GET /api/account/keys answers every provider's — getProviderKeyStates). */
export function getAtlasKeyState(db: SupabaseClient, userId: string): Promise<KeyState> {
  return getProviderKeyState(db, userId, "atlas");
}

/** The key Wan submits on: the ACTIVE undeleted Atlas key, decrypted — `{ id, name, last4, key }` — or null (the
 *  callers answer 428 no_atlas_key). */
export function getActiveAtlasKey(db: SupabaseClient, userId: string): Promise<(AtlasKeySummary & { key: string }) | null> {
  return getActiveProviderKey(db, userId, "atlas");
}

/** One specific Atlas key of the user's, decrypted, active or not (settling polls on the key it was SUBMITTED on). */
export function getAtlasKeyById(db: SupabaseClient, userId: string, id: string): Promise<string | null> {
  return getProviderKeyById(db, userId, "atlas", id);
}

/** Every live Atlas key, decrypted: `{ id, key }` — SERVER ONLY (the balance reads). */
export function listAtlasKeySecrets(db: SupabaseClient, userId: string): Promise<{ id: string; key: string | null }[]> {
  return listProviderKeySecrets(db, userId, "atlas");
}

/** Each live Atlas key's balance (GET /public/v1/balance — free): ids and numbers, never a key. */
export function getAtlasKeyBalances(db: SupabaseClient, userId: string): Promise<KeyBalance[]> {
  return getProviderKeyBalances(db, userId, "atlas");
}

// ── writes ─────────────────────────────────────────────────────────────────

/** Make `id` the user's one active Atlas key. */
export function activateAtlasKey(db: SupabaseClient, userId: string, id: string): Promise<void> {
  return activateProviderKey(db, userId, "atlas", id);
}

/** Add an Atlas key: checked with Atlas first (validateAtlasKey — free), stored encrypted; active when it is the first
 *  or `activate` is asked. */
export function addAtlasKey(
  db: SupabaseClient,
  userId: string,
  input: { key: string; name?: unknown; activate?: boolean },
): Promise<AtlasKeyInfo> {
  return addProviderKey(db, userId, "atlas", { key: input.key, name: input.name, activate: input.activate });
}

/** Rename one of the user's live Atlas keys (1–40 characters). */
export function renameAtlasKey(db: SupabaseClient, userId: string, id: string, rawName: unknown): Promise<void> {
  return renameProviderKey(db, userId, "atlas", id, rawName);
}

/** Soft delete an Atlas key; deleting the active one activates the newest remaining Atlas key. */
export function softDeleteAtlasKey(db: SupabaseClient, userId: string, id: string): Promise<void> {
  return softDeleteProviderKey(db, userId, "atlas", id);
}
