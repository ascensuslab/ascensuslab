// Model favourites — the user's starred models, server side (AR4, 2026-10-24 — Daniel: "maybe add some to the favorites
// and they are displayed first"; docs/MODELS.md "Favourites + Others (AR4)"). One row per (user, model) in
// model_favourites (supabase/phase-bj-model-favourites.sql — FOR DANIEL; until it runs every read answers "not available"
// and nothing throws). The routes write through the service role, scoped to the user here; RLS lets a user read their own.
//   readFavourites(db, user)        → { available: true, ids (the order starred) } | { available: false }
//   addFavourite(db, user, id)      → the same, after the insert (a second star is a no-op; > FAV_MAX refused)
//   removeFavourite(db, user, id)   → the same, after the delete (an id not starred is a no-op)
//   favouriteIdRefusal(id, known)   → the words when the id is not a model the app knows (pure)
// SERVER ONLY (the route hands in the admin client); the words and the id rule are pure.

import type { SupabaseClient } from "@supabase/supabase-js";
import { isAppModelId } from "@/lib/models/appModels";

export const FAV_MAX = 100;
export const FAV_ID_MAX = 200;
export const FAV_WORDS = {
  unavailable: "Favourites aren’t available yet",
  unavailableDetail: "They switch on once the database is updated — nothing was changed.",
  unknown: (id: string) => `No model \`${id}\` — star one from the Playground.`,
  full: `Up to ${FAV_MAX} favourites — remove one first.`,
  badBody: "Send { model } — the model's id.",
} as const;

export type FavouritesAnswer = { available: true; ids: string[] } | { available: false; ids: [] };

/** null when `id` names a model the app knows (a catalog id, or one of the app's own — appModels.ts), else the words */
export function favouriteIdRefusal(id: unknown, known: (id: string) => boolean): string | null {
  if (typeof id !== "string" || !id.trim() || id.length > FAV_ID_MAX) return FAV_WORDS.badBody;
  const s = id.trim();
  return known(s) || isAppModelId(s) ? null : FAV_WORDS.unknown(s);
}

// ── the database (phase-bj, the service role; every call scoped to the user) ─────────────────────────────────────────
type PgErr = { code?: string | null; message: string } | null;
/** the table (or a column) missing: phase-bj not applied — PostgREST's and Postgres' codes */
const MISSING = new Set(["42P01", "PGRST205", "42703", "PGRST204"]);
export class FavouritesMissing extends Error {
  constructor() {
    super(FAV_WORDS.unavailable);
  }
}
export class FavouritesRefusal extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
function check(e: PgErr, what: string): void {
  if (!e) return;
  if (MISSING.has(e.code ?? "")) throw new FavouritesMissing();
  throw new Error(`model favourites ${what}: ${e.message || e.code || "no answer from the database"}`);
}

/** the three calls the store makes — the admin client's (dbFavourites) or a golden's fake */
export type FavDb = {
  list: (userId: string) => Promise<{ data: { model_id: string }[] | null; error: PgErr }>;
  insert: (userId: string, modelId: string) => Promise<{ error: PgErr }>;
  remove: (userId: string, modelId: string) => Promise<{ error: PgErr }>;
};

/** the admin client's calls on model_favourites */
export function dbFavourites(admin: SupabaseClient): FavDb {
  const t = () => admin.from("model_favourites");
  return {
    list: async (userId) => {
      const { data, error } = await t().select("model_id").eq("user_id", userId).order("created_at", { ascending: true }).limit(FAV_MAX + 50);
      return { data: (data ?? null) as { model_id: string }[] | null, error };
    },
    insert: async (userId, modelId) => {
      const { error } = await t().upsert({ user_id: userId, model_id: modelId }, { onConflict: "user_id,model_id", ignoreDuplicates: true });
      return { error };
    },
    remove: async (userId, modelId) => {
      const { error } = await t().delete().eq("user_id", userId).eq("model_id", modelId);
      return { error };
    },
  };
}

async function list(db: FavDb, userId: string): Promise<string[]> {
  const { data, error } = await db.list(userId);
  check(error, "read");
  return (data ?? []).map((r) => r.model_id).filter((x): x is string => typeof x === "string" && !!x);
}

/** the user's favourites in the order starred; the table missing → not available (never an error) */
export async function readFavourites(db: FavDb, userId: string): Promise<FavouritesAnswer> {
  try {
    return { available: true, ids: await list(db, userId) };
  } catch (e) {
    if (e instanceof FavouritesMissing) return { available: false, ids: [] };
    throw e;
  }
}

/** star `modelId` (already starred: nothing changes) → the list after it; the table missing → not available */
export async function addFavourite(db: FavDb, userId: string, modelId: string): Promise<FavouritesAnswer> {
  try {
    const ids = await list(db, userId);
    if (ids.includes(modelId)) return { available: true, ids };
    if (ids.length >= FAV_MAX) throw new FavouritesRefusal(FAV_WORDS.full, 400);
    check((await db.insert(userId, modelId)).error, "insert");
    return { available: true, ids: [...ids, modelId] };
  } catch (e) {
    if (e instanceof FavouritesMissing) return { available: false, ids: [] };
    throw e;
  }
}

/** unstar `modelId` (not starred: nothing changes) → the list after it; the table missing → not available */
export async function removeFavourite(db: FavDb, userId: string, modelId: string): Promise<FavouritesAnswer> {
  try {
    check((await db.remove(userId, modelId)).error, "delete");
    return { available: true, ids: (await list(db, userId)).filter((x) => x !== modelId) };
  } catch (e) {
    if (e instanceof FavouritesMissing) return { available: false, ids: [] };
    throw e;
  }
}
