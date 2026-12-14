// scripts/studio-saved-seed-golden.mts only: the browser client (src/lib/supabase/client.ts) → the golden's fake world
// (globalThis.__savedSeedDb). Never used by the app.
export function createClient(): unknown {
  const db = (globalThis as Record<string, unknown>).__savedSeedDb;
  if (!db) throw new Error("saved-seed fake client: the golden set no world");
  return db;
}
