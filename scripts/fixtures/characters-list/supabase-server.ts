// The characters-list golden's stand-in for src/lib/supabase/server.ts: both clients are the golden's fake database.
const db = () => (globalThis as Record<string, unknown>).__chListDb as never;
export async function createClient() {
  return db();
}
export function createAdminClient() {
  return db();
}
