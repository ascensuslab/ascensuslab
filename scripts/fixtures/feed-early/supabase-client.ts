// scripts/feed-early-golden.mts only: the browser client (src/lib/supabase/client.ts) → the golden's fake world
// (globalThis.__feedEarlyDb — scripts/feed-first-fake.ts fakeDb's client, plus an auth stub). Never used by the app.
export function createClient(): unknown {
  const db = (globalThis as Record<string, unknown>).__feedEarlyDb;
  if (!db) throw new Error("feed-early fake client: the golden set no world");
  return db;
}
