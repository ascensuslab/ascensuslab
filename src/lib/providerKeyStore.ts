// Per-user provider keys — the store (PK1, 2026-10-30 — docs/PROVIDER_KEYS.md; Daniel: "make runpod/atlas/openrouter all
// be through private keys … any user can add their own keys" → "go"; no app key, no app fallback). The Atlas BYOK store
// of Phase Z3 / phase-ai (several named keys per account, one active — docs/ATLAS_KEYS.md) with `provider` first-class:
// every rule below holds per (user, provider). Server-only. atlasKeyStore.ts is a set of thin wrappers over it (the
// Atlas provider, the old names and shapes) so its importers do not change.
//
// Keys are AES-256-GCM-encrypted with ATLAS_KEY_SECRET (the name stays: it decrypts every stored provider key) before
// they touch the database and are NEVER returned to a browser — the UI only ever sees name + key_last4 (+ `extra`,
// never secret: RunPod's endpoint ids). The provider_keys table (phase-bs; atlas_keys before it) has RLS on with zero
// policies; all access is service-role, scoped by user_id here.
//
// A row per key — id · provider · name · active · deleted_at · extra. Exactly one ACTIVE undeleted key per (user,
// provider) (partial unique index provider_keys_one_active): the provider's calls run on it. A delete is SOFT — the
// ciphertext is blanked, name + last4 stay, so old rows can still say "Work key ····99ee (deleted)". Activation is two
// UPDATEs (clear the others of that provider, set one) — there is no RPC (agents never touch the schema); the unique
// index makes a concurrent activation lose loudly (23505) and the loser retries once.
//
// A key is checked with its provider before it is stored (free calls): Atlas validateAtlasKey, OpenRouter GET
// /api/v1/key, RunPod GET /v2/{endpoint}/health — the key AND its endpoint (a RunPod key needs its endpoint id per
// worker in `extra.endpoints`, refused without one before any call).
//
// A missing / too-short ATLAS_KEY_SECRET fails LOUD — on a read as on a write (PK1 C, Fable 2026-10-30: it never reads as
// "no key"): ProviderKeyConfigError, 503 at the key routes, a failed step with these words in the engine. A row that
// does not decrypt under a PRESENT secret (another deploy's) still reads as unset — the UI asks for the key again.

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getAtlasBalance, validateAtlasKey } from "@/lib/atlas";
import { getOpenrouterKeyInfo, validateOpenrouterKey } from "@/lib/openrouter";
import { validateRunpodKey } from "@/lib/runpod";
import { PROVIDERS, PROVIDER_IDS, providerName, providerOf, type ProviderId } from "@/lib/providers";
import {
  ENDPOINT_ID_RE,
  NO_PROVIDER_KEYS,
  emptyExtra,
  readKeyExtra,
  type BalanceOf,
  type DeletedKey,
  type KeyInfo,
  type KeyState,
  type KeySummary,
  type ProviderKeyExtra,
  type ProviderKeyStates,
} from "@/lib/providerKeys";
import { RUNPOD_WORKER_IDS } from "@/lib/workflows/runpodWorkerList";

type Obj = Record<string, unknown>;

export class ProviderKeyConfigError extends Error {
  constructor(msg: string) { super(msg); this.name = "ProviderKeyConfigError"; }
}
/** A refusal the route answers as 400 (bad name, bad key, the provider said no) or 404 (not the user's). */
export class ProviderKeyInputError extends Error {
  constructor(msg: string, readonly status: 400 | 404 = 400) { super(msg); this.name = "ProviderKeyInputError"; }
}

const TABLE = "provider_keys";

/** The words of a missing / too-short secret — what readCiphertext re-throws (every other decrypt failure degrades). */
export const KEY_SECRET_MISSING = "the key secret is not configured (ATLAS_KEY_SECRET) — keys cannot be stored or read";

function secretKey(): Buffer {
  const secret = process.env.ATLAS_KEY_SECRET;
  if (!secret || secret.length < 16) throw new ProviderKeyConfigError(KEY_SECRET_MISSING);
  return createHash("sha256").update(secret).digest();
}

// v1:base64(iv | authTag | ciphertext)
function encryptKey(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secretKey(), iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `v1:${Buffer.concat([iv, cipher.getAuthTag(), ct]).toString("base64")}`;
}

function decryptKey(stored: string): string {
  if (!stored.startsWith("v1:")) throw new ProviderKeyConfigError("unknown key ciphertext version");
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
 *  secret. A MISSING (or too short) secret throws ProviderKeyConfigError (a half-configured deploy
 *  must be loud — PK1 C fixed the check, which compared against words secretKey() never said). */
function readCiphertext(stored: string | null | undefined, provider: ProviderId): string | null {
  if (!stored) return null; // "" = a soft-deleted key
  try {
    return decryptKey(stored);
  } catch (e) {
    if (e instanceof ProviderKeyConfigError && e.message === KEY_SECRET_MISSING) throw e;
    console.error(`${provider} key row undecryptable (different ATLAS_KEY_SECRET?) — treating as unset`);
    return null;
  }
}

// ── shapes (what a browser may see: never the key) — defined client-safe in providerKeys.ts ──

export const PROVIDER_KEY_NAME_MAX = 40;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UNIQUE_VIOLATION = "23505";

type KeyRow = {
  id: string;
  name: string | null;
  key_last4: string | null;
  active: boolean;
  created_at: string;
  deleted_at: string | null;
  extra?: unknown;
};
const COLS = "id, name, key_last4, active, created_at, deleted_at, extra";

const summaryOf = (r: KeyRow): KeySummary => ({ id: r.id, name: r.name || "API key", last4: r.key_last4 ?? "????" });
/** a live row → KeyInfo; `extra` only when the key carries something (Atlas / OpenRouter rows: never) */
function infoOf(r: KeyRow): KeyInfo {
  const extra = readKeyExtra(r.extra);
  return { ...summaryOf(r), active: r.active, createdAt: r.created_at, ...(emptyExtra(extra) ? {} : { extra }) };
}
const deletedOf = (r: KeyRow): DeletedKey => ({ ...summaryOf(r), deletedAt: r.deleted_at as string });

/** A name as typed → trimmed, one line, 1–40 characters; else a ProviderKeyInputError. */
export function cleanKeyName(raw: unknown): string {
  const name = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "";
  if (!name) throw new ProviderKeyInputError("Give the key a name.");
  if (name.length > PROVIDER_KEY_NAME_MAX) throw new ProviderKeyInputError(`A key name is at most ${PROVIDER_KEY_NAME_MAX} characters.`);
  return name;
}

function checkId(id: unknown): string {
  if (typeof id !== "string" || !UUID_RE.test(id)) throw new ProviderKeyInputError("That key is not one of yours.", 404);
  return id;
}

function checkProvider(p: unknown): ProviderId {
  const id = providerOf(p);
  if (!id) throw new ProviderKeyInputError("That is not a provider the app knows.");
  return id;
}


/** What a body / a tool gave as `extra` → the provider's clean extra, or a refusal in words: a RunPod key needs an
 *  endpoint id for a worker of runpod.json; the other providers' keys take none. */
function cleanExtraFor(provider: ProviderId, raw: unknown): ProviderKeyExtra {
  const given = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>).endpoints : undefined;
  const pairs = given && typeof given === "object" && !Array.isArray(given) ? Object.entries(given as Record<string, unknown>) : [];
  const endpoints: Record<string, string> = {};
  for (const [worker, ep] of pairs) {
    if (!RUNPOD_WORKER_IDS.includes(worker)) throw new ProviderKeyInputError(`There is no worker "${worker.slice(0, 40)}" to give an endpoint to.`);
    const e = typeof ep === "string" ? ep.trim() : "";
    if (!ENDPOINT_ID_RE.test(e)) throw new ProviderKeyInputError("that doesn't look like an endpoint id");
    endpoints[worker] = e;
  }
  const has = Object.keys(endpoints).length > 0;
  const aKey = `${/^[aeiou]/i.test(providerName(provider)) ? "An" : "A"} ${providerName(provider)} key`;
  if (PROVIDERS[provider].needsEndpoint && !has) throw new ProviderKeyInputError(`${aKey} needs its endpoint id.`);
  if (!PROVIDERS[provider].needsEndpoint && has) throw new ProviderKeyInputError(`${aKey} takes no endpoint id.`);
  return has ? { endpoints } : {};
}

/** Ask the provider whether the key works (free calls; RunPod: once per endpoint). A refusal throws in words. */
async function checkWithProvider(provider: ProviderId, plain: string, extra: ProviderKeyExtra): Promise<void> {
  const checks: Promise<{ valid: boolean; reason?: string }>[] = [];
  if (provider === "atlas") checks.push(validateAtlasKey(plain));
  else if (provider === "openrouter") checks.push(validateOpenrouterKey(plain));
  else for (const ep of Object.values(extra.endpoints ?? {})) checks.push(validateRunpodKey(plain, ep));
  for (const check of checks) {
    const r = await check;
    if (!r.valid) throw new ProviderKeyInputError(r.reason ?? "the key was refused");
  }
}

// ── reads ──────────────────────────────────────────────────────────────────

const activeFirst = (list: KeyInfo[]): KeyInfo[] => [...list.filter((k) => k.active), ...list.filter((k) => !k.active)];
const stateOf = (keys: KeyInfo[], deleted: DeletedKey[]): KeyState => {
  const a = keys.find((k) => k.active) ?? null;
  const active = a ? { id: a.id, name: a.name, last4: a.last4 } : null;
  return { active, keys, deleted, set: active !== null, last4: active?.last4 ?? null };
};

/** The user's live keys of one provider (undeleted): the active one first, then oldest → newest. A missing table /
 *  transient error reads as "no keys" (the same degrade as before phase-ai). */
export async function listProviderKeys(db: SupabaseClient, userId: string, provider: ProviderId): Promise<KeyInfo[]> {
  const { data, error } = await db
    .from(TABLE).select(COLS)
    .eq("user_id", userId).eq("provider", provider).is("deleted_at", null)
    .order("created_at", { ascending: true })
    .returns<KeyRow[]>();
  if (error || !data) return [];
  return activeFirst(data.map(infoOf));
}

/** The user's soft-deleted keys of one provider, newest deletion first — name + last4 only, for attribution. */
export async function listDeletedProviderKeys(db: SupabaseClient, userId: string, provider: ProviderId): Promise<DeletedKey[]> {
  const { data, error } = await db
    .from(TABLE).select(COLS)
    .eq("user_id", userId).eq("provider", provider).not("deleted_at", "is", null)
    .order("deleted_at", { ascending: false })
    .returns<KeyRow[]>();
  if (error || !data) return [];
  return data.map(deletedOf);
}

/** One provider's state (the Atlas key route's answer, the (app) layout's seed until PK1 C): the live keys, the deleted
 *  ones (attribution), the active one, and the legacy `set` / `last4` derived from it. */
export async function getProviderKeyState(db: SupabaseClient, userId: string, provider: ProviderId): Promise<KeyState> {
  const [keys, deleted] = await Promise.all([listProviderKeys(db, userId, provider), listDeletedProviderKeys(db, userId, provider)]);
  return stateOf(keys, deleted);
}

/** Every provider's state in ONE read (the keys route and the (app) layout from PK1 C). The same rules as
 *  getProviderKeyState per provider; a read error reads as "no keys" everywhere; a row of a provider the registry does
 *  not hold is ignored. */
export async function getProviderKeyStates(db: SupabaseClient, userId: string): Promise<ProviderKeyStates> {
  const { data, error } = await db
    .from(TABLE).select(`${COLS}, provider`)
    .eq("user_id", userId)
    .order("created_at", { ascending: true })
    .returns<(KeyRow & { provider: string })[]>();
  const out: ProviderKeyStates = { ...NO_PROVIDER_KEYS };
  if (error || !data) return out;
  for (const p of PROVIDER_IDS) {
    const mine = data.filter((r) => r.provider === p);
    const keys = activeFirst(mine.filter((r) => (r.deleted_at ?? null) === null).map(infoOf));
    const deleted = mine
      .filter((r) => (r.deleted_at ?? null) !== null)
      .sort((a, b) => (String(a.deleted_at) < String(b.deleted_at) ? 1 : String(a.deleted_at) > String(b.deleted_at) ? -1 : 0))
      .map(deletedOf);
    out[p] = stateOf(keys, deleted);
  }
  return out;
}

/** The ACTIVE undeleted key of one provider, decrypted, with what it carries — or null (none active, table missing, or
 *  undecryptable under this deploy's secret). */
async function activeRow(
  db: SupabaseClient,
  userId: string,
  provider: ProviderId,
): Promise<{ summary: KeySummary; key: string; extra: ProviderKeyExtra } | null> {
  const { data, error } = await db
    .from(TABLE).select(`${COLS}, key_ciphertext`)
    .eq("user_id", userId).eq("provider", provider).eq("active", true).is("deleted_at", null)
    .maybeSingle<KeyRow & { key_ciphertext: string | null }>();
  if (error || !data) return null;
  const key = readCiphertext(data.key_ciphertext, provider);
  return key ? { summary: summaryOf(data), key, extra: readKeyExtra(data.extra) } : null;
}

/** The key a provider's calls run on: `{ id, name, last4, key }` (exactly these four — callers spread the rest into a
 *  row's params) or null; the callers answer 428 with the provider's noKey code. */
export async function getActiveProviderKey(
  db: SupabaseClient,
  userId: string,
  provider: ProviderId,
): Promise<(KeySummary & { key: string }) | null> {
  const row = await activeRow(db, userId, provider);
  return row ? { ...row.summary, key: row.key } : null;
}

/** One specific key of the user's (of that provider), decrypted, active or not — settling polls a job on the key it was
 *  SUBMITTED on (keys change; another key cannot see that job). Null when deleted (ciphertext blanked), unknown, of
 *  another provider, or undecryptable. */
export async function getProviderKeyById(db: SupabaseClient, userId: string, provider: ProviderId, id: string): Promise<string | null> {
  if (!UUID_RE.test(id)) return null;
  const { data, error } = await db
    .from(TABLE).select("key_ciphertext")
    .eq("user_id", userId).eq("provider", provider).eq("id", id).is("deleted_at", null)
    .maybeSingle<{ key_ciphertext: string | null }>();
  if (error || !data) return null;
  return readCiphertext(data.key_ciphertext, provider);
}

/** Every live key of one provider, decrypted: `{ id, key }` — `key` null when the row does not decrypt under this
 *  deploy's secret. SERVER ONLY (the balance reads): a key never leaves the server. */
export async function listProviderKeySecrets(
  db: SupabaseClient,
  userId: string,
  provider: ProviderId,
): Promise<{ id: string; key: string | null }[]> {
  const { data, error } = await db
    .from(TABLE).select("id, key_ciphertext")
    .eq("user_id", userId).eq("provider", provider).is("deleted_at", null)
    .returns<{ id: string; key_ciphertext: string | null }[]>();
  if (error) throw new Error(`could not read the keys: ${error.message}`);
  return (data ?? []).map((r) => ({ id: r.id, key: readCiphertext(r.key_ciphertext, provider) }));
}

/** One key's balance read, per provider (a free call): Atlas GET /public/v1/balance; OpenRouter GET /api/v1/key (its
 *  spend, its cap, what is left — the cap and what is left null on a key with none); RunPod has no balance read. */
type Settled<B> = B extends { ok: true } ? Omit<B, "id"> : never;
type BalanceRead<B> = (key: string) => Promise<Settled<B> | { ok: false; error: string }>;
const BALANCE_READS: { [P in ProviderId]?: BalanceRead<BalanceOf[P]> } = {
  atlas: async (key) => {
    const b = await getAtlasBalance(key);
    if (!b.ok) return { ok: false, error: b.error };
    return { ok: true, balance: b.balance, cash: b.cash, bonus: b.bonus, frozen: b.frozen, currency: b.currency };
  },
  openrouter: async (key) => {
    const i = await getOpenrouterKeyInfo(key);
    if (!i.ok) return { ok: false, error: i.status === 0 ? "no answer" : i.error };
    return { ok: true, usage: i.usage, limit: i.limit, remaining: i.limit === null ? null : i.limitRemaining };
  },
};

/** Each live key's balance, read from its provider in parallel (free; no cache, the caller decides when to re-read):
 *  ids and numbers, never a key. A key that does not decrypt here, or that the provider refuses / does not answer for,
 *  is `{ id, ok: false, error }`. A provider without a balance read answers []. A read error / a missing
 *  ATLAS_KEY_SECRET throws (the route answers 500 / 503). */
export async function getProviderKeyBalances<P extends ProviderId>(db: SupabaseClient, userId: string, provider: P): Promise<BalanceOf[P][]> {
  const read = BALANCE_READS[provider] as BalanceRead<BalanceOf[P]> | undefined;
  if (!read) return [];
  const keys = await listProviderKeySecrets(db, userId, provider);
  const settled = await Promise.allSettled(
    keys.map(({ key }) =>
      key ? read(key) : Promise.resolve({ ok: false as const, error: "key unreadable on this server — paste it again" }),
    ),
  );
  return settled.map((s, i) => {
    const id = keys[i].id;
    if (s.status === "rejected") return { id, ok: false, error: "balance check failed" } as BalanceOf[P];
    const b = s.value;
    if (!b.ok) return { id, ok: false, error: (b as { error: string }).error } as BalanceOf[P];
    const { ok: _ok, ...nums } = b as { ok: true } & Obj;
    void _ok;
    return { id, ok: true, ...nums } as BalanceOf[P];
  });
}

// ── writes ─────────────────────────────────────────────────────────────────

/** Make `id` the user's one active key of its provider: clear the provider's others, set this one. A concurrent
 *  activation makes the set lose on provider_keys_one_active (23505) — then the pair runs once more (the last writer
 *  wins, as a user would expect). */
export async function activateProviderKey(db: SupabaseClient, userId: string, provider: ProviderId, id: string): Promise<void> {
  checkProvider(provider);
  checkId(id);
  const { data: target, error: readErr } = await db
    .from(TABLE).select("id")
    .eq("user_id", userId).eq("provider", provider).eq("id", id).is("deleted_at", null)
    .maybeSingle();
  if (readErr) throw new Error(`could not read the key: ${readErr.message}`);
  if (!target) throw new ProviderKeyInputError("That key is not one of yours.", 404);
  for (let attempt = 0; attempt < 2; attempt++) {
    const { error: clearErr } = await db
      .from(TABLE).update({ active: false })
      .eq("user_id", userId).eq("provider", provider).eq("active", true).neq("id", id);
    if (clearErr) throw new Error(`could not switch keys: ${clearErr.message}`);
    const { data: set, error: setErr } = await db
      .from(TABLE).update({ active: true })
      .eq("user_id", userId).eq("provider", provider).eq("id", id).is("deleted_at", null)
      .select("id");
    if (!setErr) {
      if (!set || set.length === 0) throw new ProviderKeyInputError("That key is not one of yours.", 404); // deleted meanwhile
      return;
    }
    if (setErr.code !== UNIQUE_VIOLATION || attempt === 1) throw new Error(`could not switch keys: ${setErr.message}`);
  }
}

/** Add a key of one provider: checked with the provider first (free), stored encrypted. It becomes the active key of
 *  its provider when the user has no active one there (their first) or when `activate` is asked; otherwise it is added
 *  inactive. No name → "API key" for the provider's first, "API key N" after. `extra`: a RunPod key's
 *  `{ endpoints: { "<worker id>": "<endpoint id>" } }` — required there, refused elsewhere. */
export async function addProviderKey(
  db: SupabaseClient,
  userId: string,
  provider: ProviderId,
  input: { key: string; name?: unknown; activate?: boolean; extra?: unknown },
): Promise<KeyInfo> {
  checkProvider(provider);
  const plain = input.key.trim();
  if (plain.length < 8) throw new ProviderKeyInputError("that doesn't look like an API key");
  const current = await listProviderKeys(db, userId, provider);
  const name = input.name === undefined || input.name === null || input.name === ""
    ? (current.length === 0 ? "API key" : `API key ${current.length + 1}`)
    : cleanKeyName(input.name);
  const extra = cleanExtraFor(provider, input.extra);
  await checkWithProvider(provider, plain, extra);
  const ciphertext = encryptKey(plain);
  const now = new Date().toISOString();
  const { data, error } = await db
    .from(TABLE)
    .insert({
      user_id: userId, provider, name, key_ciphertext: ciphertext, key_last4: plain.slice(-4), active: false, updated_at: now,
      ...(emptyExtra(extra) ? {} : { extra }),
    })
    .select(COLS)
    .single<KeyRow>();
  if (error || !data) throw new Error(`could not store the key: ${error?.message ?? "no row"}`);
  const makeActive = input.activate === true || !current.some((k) => k.active);
  if (makeActive) await activateProviderKey(db, userId, provider, data.id);
  return { ...summaryOf(data), active: makeActive, createdAt: data.created_at, ...(emptyExtra(extra) ? {} : { extra }) };
}

/** Rename one of the user's live keys (1–40 characters). Rows already made keep the name they were made under in their
 *  params; attribution prefers the live name when the key exists. */
export async function renameProviderKey(db: SupabaseClient, userId: string, provider: ProviderId, id: string, rawName: unknown): Promise<void> {
  checkProvider(provider);
  checkId(id);
  const name = cleanKeyName(rawName);
  const { data, error } = await db
    .from(TABLE).update({ name, updated_at: new Date().toISOString() })
    .eq("user_id", userId).eq("provider", provider).eq("id", id).is("deleted_at", null)
    .select("id");
  if (error) throw new Error(`could not rename the key: ${error.message}`);
  if (!data || data.length === 0) throw new ProviderKeyInputError("That key is not one of yours.", 404);
}

/** Change what a live key carries (a RunPod key's endpoint ids — the whole set replaced, checked with RunPod first on
 *  the stored key). Refused for a provider whose keys carry nothing. */
export async function setProviderKeyExtra(db: SupabaseClient, userId: string, provider: ProviderId, id: string, rawExtra: unknown): Promise<void> {
  checkProvider(provider);
  checkId(id);
  const extra = cleanExtraFor(provider, rawExtra);
  const { data: row, error: readErr } = await db
    .from(TABLE).select("id, key_ciphertext")
    .eq("user_id", userId).eq("provider", provider).eq("id", id).is("deleted_at", null)
    .maybeSingle<{ id: string; key_ciphertext: string | null }>();
  if (readErr) throw new Error(`could not read the key: ${readErr.message}`);
  if (!row) throw new ProviderKeyInputError("That key is not one of yours.", 404);
  const plain = readCiphertext(row.key_ciphertext, provider);
  if (!plain) throw new ProviderKeyInputError("That key cannot be read on this server — add it again.");
  await checkWithProvider(provider, plain, extra);
  const { data, error } = await db
    .from(TABLE).update({ extra, updated_at: new Date().toISOString() })
    .eq("user_id", userId).eq("provider", provider).eq("id", id).is("deleted_at", null)
    .select("id");
  if (error) throw new Error(`could not change the key: ${error.message}`);
  if (!data || data.length === 0) throw new ProviderKeyInputError("That key is not one of yours.", 404);
}

/** Soft delete: the ciphertext blanked, deleted_at set, name + last4 (and extra) kept. Deleting the active key makes the
 *  newest remaining key OF THAT PROVIDER active (or leaves none — its calls then ask for a key). */
export async function softDeleteProviderKey(db: SupabaseClient, userId: string, provider: ProviderId, id: string): Promise<void> {
  checkProvider(provider);
  checkId(id);
  const now = new Date().toISOString();
  const { data, error } = await db
    .from(TABLE).update({ key_ciphertext: "", deleted_at: now, active: false, updated_at: now })
    .eq("user_id", userId).eq("provider", provider).eq("id", id).is("deleted_at", null)
    .select("id, active");
  if (error) throw new Error(`could not remove the key: ${error.message}`);
  if (!data || data.length === 0) throw new ProviderKeyInputError("That key is not one of yours.", 404);
  // was it the active one? (the update above cleared it) — then nobody is active now
  const left = await listProviderKeys(db, userId, provider);
  if (left.length > 0 && !left.some((k) => k.active)) {
    const newest = [...left].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0];
    await activateProviderKey(db, userId, provider, newest.id);
  }
}

// ── what the callers resolve ──────────────────────────────────────────────

/** A RunPod worker's auth on the user's own account: the active RunPod key + its endpoint id for that worker, or null
 *  (no active key, undecryptable, or no endpoint given for the worker) — the caller answers 428 no_runpod_key. */
export async function getRunpodAuth(
  db: SupabaseClient,
  userId: string,
  workerId: string,
): Promise<{ key: string; endpoint: string; id: string; name: string; last4: string } | null> {
  const row = await activeRow(db, userId, "runpod");
  const endpoint = row?.extra.endpoints?.[workerId];
  if (!row || !endpoint) return null;
  return { key: row.key, endpoint, ...row.summary };
}

/** The providers among `providers` the user cannot run on yet (no active, readable key — a RunPod key also needs an
 *  endpoint), in registry order, each once. [] = everything can run. The pre-check of a run before any row exists. */
export async function missingProviderKey(db: SupabaseClient, userId: string, providers: readonly ProviderId[]): Promise<ProviderId[]> {
  const asked = PROVIDER_IDS.filter((p) => providers.includes(p));
  const rows = await Promise.all(asked.map((p) => activeRow(db, userId, p)));
  return asked.filter((p, i) => {
    const row = rows[i];
    if (!row) return true;
    return PROVIDERS[p].needsEndpoint && emptyExtra(row.extra);
  });
}
