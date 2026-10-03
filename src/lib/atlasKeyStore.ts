// Per-user Atlas Cloud API keys (Phase Z3 BYOK; several named keys per account since
// 2026-09-26 — docs/ATLAS_KEYS.md). Server-only. Keys are AES-256-GCM-encrypted with
// ATLAS_KEY_SECRET before they touch the database and are NEVER returned to a browser — the UI
// only ever sees name + key_last4. The atlas_keys table has RLS on with zero policies; all
// access is service-role, scoped by user_id here.
//
// 2026-09-26 (phase-ai): a row per key — id · name · active · deleted_at. Exactly one ACTIVE
// undeleted key per user (partial unique index atlas_keys_one_active): Wan submits on it. A
// delete is SOFT — the ciphertext is blanked, name + last4 stay, so old videos can still say
// "Work key ····99ee (deleted)". Activation is two UPDATEs (clear the others, set one) — there is
// no RPC (agents never touch the schema); the unique index makes a concurrent activation lose
// loudly (23505) and the loser retries once.
//
// Missing ATLAS_KEY_SECRET fails LOUD (PoolConfigError pattern): a half-configured deploy must
// not silently strand or corrupt stored keys.

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getAtlasBalance, validateAtlasKey } from "@/lib/atlas";
import type { DeletedKey, KeyBalance, KeyInfo, KeyState, KeySummary } from "@/lib/atlasKeys";

export class AtlasKeyConfigError extends Error {
  constructor(msg: string) { super(msg); this.name = "AtlasKeyConfigError"; }
}
/** A refusal the route answers as 400 (bad name, bad key, Atlas said no) or 404 (not the user's). */
export class AtlasKeyInputError extends Error {
  constructor(msg: string, readonly status: 400 | 404 = 400) { super(msg); this.name = "AtlasKeyInputError"; }
}

function secretKey(): Buffer {
  const secret = process.env.ATLAS_KEY_SECRET;
  if (!secret || secret.length < 16) {
    throw new AtlasKeyConfigError("ATLAS_KEY_SECRET is not set — Atlas keys cannot be stored or read");
  }
  return createHash("sha256").update(secret).digest();
}

// v1:base64(iv | authTag | ciphertext)
function encryptAtlasKey(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secretKey(), iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `v1:${Buffer.concat([iv, cipher.getAuthTag(), ct]).toString("base64")}`;
}

function decryptAtlasKey(stored: string): string {
  if (!stored.startsWith("v1:")) throw new AtlasKeyConfigError("unknown atlas key ciphertext version");
  const raw = Buffer.from(stored.slice(3), "base64");
  const iv = raw.subarray(0, 12);
  const tag = raw.subarray(12, 28);
  const ct = raw.subarray(28);
  const decipher = createDecipheriv("aes-256-gcm", secretKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8");
}

/** A stored ciphertext → the key, or null. A row that fails to DECRYPT (stored under a different
 *  ATLAS_KEY_SECRET — e.g. the local-dev secret vs the Vercel one on the shared database)
 *  degrades to null: the UI asks for the key again and a re-paste stores it under the current
 *  secret. Only a MISSING secret still throws (a half-configured deploy must be loud). */
function readCiphertext(stored: string | null | undefined): string | null {
  if (!stored) return null; // "" = a soft-deleted key
  try {
    return decryptAtlasKey(stored);
  } catch (e) {
    if (e instanceof AtlasKeyConfigError && e.message.includes("ATLAS_KEY_SECRET is not set")) throw e;
    console.error("atlas key row undecryptable (different ATLAS_KEY_SECRET?) — treating as unset");
    return null;
  }
}

// ── shapes (what a browser may see: never the key) — defined client-safe in atlasKeys.ts ──

export type AtlasKeySummary = KeySummary;
export type AtlasKeyInfo = KeyInfo;
export type AtlasKeyDeleted = DeletedKey;

export const ATLAS_KEY_NAME_MAX = 40;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UNIQUE_VIOLATION = "23505";

type KeyRow = {
  id: string;
  name: string | null;
  key_last4: string | null;
  active: boolean;
  created_at: string;
  deleted_at: string | null;
};
const COLS = "id, name, key_last4, active, created_at, deleted_at";

const summaryOf = (r: KeyRow): AtlasKeySummary => ({ id: r.id, name: r.name || "Atlas key", last4: r.key_last4 ?? "????" });

/** A name as typed → trimmed, one line, 1–40 characters; else an AtlasKeyInputError. */
export function cleanKeyName(raw: unknown): string {
  const name = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "";
  if (!name) throw new AtlasKeyInputError("Give the key a name.");
  if (name.length > ATLAS_KEY_NAME_MAX) throw new AtlasKeyInputError(`A key name is at most ${ATLAS_KEY_NAME_MAX} characters.`);
  return name;
}

function checkId(id: unknown): string {
  if (typeof id !== "string" || !UUID_RE.test(id)) throw new AtlasKeyInputError("That key is not one of yours.", 404);
  return id;
}

// ── reads ──────────────────────────────────────────────────────────────────

/** The user's live keys (undeleted): the active one first, then oldest → newest. A missing
 *  table / transient error reads as "no keys" (the same degrade as before phase-ai). */
export async function listAtlasKeys(db: SupabaseClient, userId: string): Promise<AtlasKeyInfo[]> {
  const { data, error } = await db
    .from("atlas_keys").select(COLS)
    .eq("user_id", userId).is("deleted_at", null)
    .order("created_at", { ascending: true })
    .returns<KeyRow[]>();
  if (error || !data) return [];
  const list = data.map((r) => ({ ...summaryOf(r), active: r.active, createdAt: r.created_at }));
  return [...list.filter((k) => k.active), ...list.filter((k) => !k.active)];
}

/** The user's soft-deleted keys, newest deletion first — name + last4 only, for attribution. */
export async function listDeletedAtlasKeys(db: SupabaseClient, userId: string): Promise<AtlasKeyDeleted[]> {
  const { data, error } = await db
    .from("atlas_keys").select(COLS)
    .eq("user_id", userId).not("deleted_at", "is", null)
    .order("deleted_at", { ascending: false })
    .returns<KeyRow[]>();
  if (error || !data) return [];
  return data.map((r) => ({ ...summaryOf(r), deletedAt: r.deleted_at as string }));
}

/** Everything the browser gets (GET /api/account/atlas-key, every write's answer, the (app)
 *  layout's seed): the live keys, the deleted ones (attribution), the active one, and the legacy
 *  `set` / `last4` derived from it. */
export async function getAtlasKeyState(db: SupabaseClient, userId: string): Promise<KeyState> {
  const [keys, deleted] = await Promise.all([listAtlasKeys(db, userId), listDeletedAtlasKeys(db, userId)]);
  const a = keys.find((k) => k.active) ?? null;
  const active = a ? { id: a.id, name: a.name, last4: a.last4 } : null;
  return { active, keys, deleted, set: active !== null, last4: active?.last4 ?? null };
}

/** The key Wan submits on: the ACTIVE undeleted key, decrypted — or null (none active, table
 *  missing, or undecryptable under this deploy's secret; the callers answer 428 no_atlas_key). */
export async function getActiveAtlasKey(
  db: SupabaseClient,
  userId: string,
): Promise<(AtlasKeySummary & { key: string }) | null> {
  const { data, error } = await db
    .from("atlas_keys").select(`${COLS}, key_ciphertext`)
    .eq("user_id", userId).eq("active", true).is("deleted_at", null)
    .maybeSingle<KeyRow & { key_ciphertext: string | null }>();
  if (error || !data) return null;
  const key = readCiphertext(data.key_ciphertext);
  return key ? { ...summaryOf(data), key } : null;
}

/** One specific key of the user's, decrypted, active or not — settling polls a prediction on the
 *  key it was SUBMITTED on (2026-09-26: keys change; another key cannot see that prediction).
 *  Null when deleted (ciphertext blanked), unknown, or undecryptable. */
export async function getAtlasKeyById(db: SupabaseClient, userId: string, id: string): Promise<string | null> {
  if (!UUID_RE.test(id)) return null;
  const { data, error } = await db
    .from("atlas_keys").select("key_ciphertext")
    .eq("user_id", userId).eq("id", id).is("deleted_at", null)
    .maybeSingle<{ key_ciphertext: string | null }>();
  if (error || !data) return null;
  return readCiphertext(data.key_ciphertext);
}

/** Every live key of the user's, decrypted: `{ id, key }` — `key` null when the row does not
 *  decrypt under this deploy's secret. SERVER ONLY (2026-09-26, Costs › Keys balances): the
 *  balance route calls Atlas with these and answers ids + numbers; a key never leaves the server. */
export async function listAtlasKeySecrets(
  db: SupabaseClient,
  userId: string,
): Promise<{ id: string; key: string | null }[]> {
  const { data, error } = await db
    .from("atlas_keys").select("id, key_ciphertext")
    .eq("user_id", userId).is("deleted_at", null)
    .returns<{ id: string; key_ciphertext: string | null }[]>();
  if (error) throw new Error(`could not read the keys: ${error.message}`);
  return (data ?? []).map((r) => ({ id: r.id, key: readCiphertext(r.key_ciphertext) }));
}

/** Each live key's balance, read from Atlas in parallel (GET /public/v1/balance — free; no cache, the
 *  caller decides when to re-read): ids and numbers, never a key. A key that does not decrypt here, or
 *  that Atlas refuses / does not answer for, is `{ id, ok: false, error }`. Extracted 2026-10-03 from
 *  GET /api/account/atlas-balance (its answer unchanged) so the MCP tools read the same figures. A read
 *  error / a missing ATLAS_KEY_SECRET throws (the route answers 500 / 503). */
export async function getAtlasKeyBalances(db: SupabaseClient, userId: string): Promise<KeyBalance[]> {
  const keys = await listAtlasKeySecrets(db, userId);
  const settled = await Promise.allSettled(
    keys.map(({ key }) =>
      key ? getAtlasBalance(key) : Promise.resolve({ ok: false as const, error: "key unreadable on this server — paste it again", status: 0 }),
    ),
  );
  return settled.map((s, i): KeyBalance => {
    const id = keys[i].id;
    if (s.status === "rejected") return { id, ok: false, error: "balance check failed" };
    const b = s.value;
    if (!b.ok) return { id, ok: false, error: b.error };
    return { id, ok: true, balance: b.balance, cash: b.cash, bonus: b.bonus, frozen: b.frozen, currency: b.currency };
  });
}

// ── writes ─────────────────────────────────────────────────────────────────

/** Make `id` the user's one active key: clear the others, set this one. A concurrent activation
 *  makes the set lose on atlas_keys_one_active (23505) — then the pair runs once more (the last
 *  writer wins, as a user would expect). */
export async function activateAtlasKey(db: SupabaseClient, userId: string, id: string): Promise<void> {
  checkId(id);
  const { data: target, error: readErr } = await db
    .from("atlas_keys").select("id")
    .eq("user_id", userId).eq("id", id).is("deleted_at", null)
    .maybeSingle();
  if (readErr) throw new Error(`could not read the key: ${readErr.message}`);
  if (!target) throw new AtlasKeyInputError("That key is not one of yours.", 404);
  for (let attempt = 0; attempt < 2; attempt++) {
    const { error: clearErr } = await db
      .from("atlas_keys").update({ active: false })
      .eq("user_id", userId).eq("active", true).neq("id", id);
    if (clearErr) throw new Error(`could not switch keys: ${clearErr.message}`);
    const { data: set, error: setErr } = await db
      .from("atlas_keys").update({ active: true })
      .eq("user_id", userId).eq("id", id).is("deleted_at", null)
      .select("id");
    if (!setErr) {
      if (!set || set.length === 0) throw new AtlasKeyInputError("That key is not one of yours.", 404); // deleted meanwhile
      return;
    }
    if (setErr.code !== UNIQUE_VIOLATION || attempt === 1) throw new Error(`could not switch keys: ${setErr.message}`);
  }
}

/** Add a key: checked with Atlas first (validateAtlasKey — free), stored encrypted. It becomes
 *  the active key when the user has no active key (their first) or when `activate` is asked;
 *  otherwise it is added inactive. No name → "Atlas key" for the first, "Atlas key N" after. */
export async function addAtlasKey(
  db: SupabaseClient,
  userId: string,
  input: { key: string; name?: unknown; activate?: boolean },
): Promise<AtlasKeyInfo> {
  const plain = input.key.trim();
  if (plain.length < 8) throw new AtlasKeyInputError("that doesn't look like an API key");
  const current = await listAtlasKeys(db, userId);
  const name = input.name === undefined || input.name === null || input.name === ""
    ? (current.length === 0 ? "Atlas key" : `Atlas key ${current.length + 1}`)
    : cleanKeyName(input.name);
  const check = await validateAtlasKey(plain);
  if (!check.valid) throw new AtlasKeyInputError(check.reason ?? "Atlas rejected this key");
  const ciphertext = encryptAtlasKey(plain);
  const now = new Date().toISOString();
  const { data, error } = await db
    .from("atlas_keys")
    .insert({ user_id: userId, name, key_ciphertext: ciphertext, key_last4: plain.slice(-4), active: false, updated_at: now })
    .select(COLS)
    .single<KeyRow>();
  if (error || !data) throw new Error(`could not store the key: ${error?.message ?? "no row"}`);
  const makeActive = input.activate === true || !current.some((k) => k.active);
  if (makeActive) await activateAtlasKey(db, userId, data.id);
  return { ...summaryOf(data), active: makeActive, createdAt: data.created_at };
}

/** Rename one of the user's live keys (1–40 characters). Videos already made keep the name
 *  they were made under in params.atlasKey; attribution prefers the live name when the key exists. */
export async function renameAtlasKey(db: SupabaseClient, userId: string, id: string, rawName: unknown): Promise<void> {
  checkId(id);
  const name = cleanKeyName(rawName);
  const { data, error } = await db
    .from("atlas_keys").update({ name, updated_at: new Date().toISOString() })
    .eq("user_id", userId).eq("id", id).is("deleted_at", null)
    .select("id");
  if (error) throw new Error(`could not rename the key: ${error.message}`);
  if (!data || data.length === 0) throw new AtlasKeyInputError("That key is not one of yours.", 404);
}

/** Soft delete: the ciphertext blanked, deleted_at set, name + last4 kept. Deleting the active
 *  key makes the newest remaining key active (or leaves none — Wan then asks for a key). */
export async function softDeleteAtlasKey(db: SupabaseClient, userId: string, id: string): Promise<void> {
  checkId(id);
  const now = new Date().toISOString();
  const { data, error } = await db
    .from("atlas_keys").update({ key_ciphertext: "", deleted_at: now, active: false, updated_at: now })
    .eq("user_id", userId).eq("id", id).is("deleted_at", null)
    .select("id, active");
  if (error) throw new Error(`could not remove the key: ${error.message}`);
  if (!data || data.length === 0) throw new AtlasKeyInputError("That key is not one of yours.", 404);
  // was it the active one? (the update above cleared it) — then nobody is active now
  const left = await listAtlasKeys(db, userId);
  if (left.length > 0 && !left.some((k) => k.active)) {
    const newest = [...left].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0];
    await activateAtlasKey(db, userId, newest.id);
  }
}
