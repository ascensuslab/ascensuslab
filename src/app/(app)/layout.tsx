// The (app) group's layout — a SERVER component since 2026-09-26. One server pass per page
// load: who the user is (no user → /login; middleware.ts gates every request already, this is
// the belt-and-braces that used to be a client-side getUser effect), then — in parallel — the
// dev-mode flag and the Atlas key meta, handed to the client <AppShell> as its providers'
// starting state. Before, the client fetched /api/account/dev-mode (holding the page unmounted
// until it answered) and the Atlas key route up to five times per load.
//
// Reading cookies makes every (app) route dynamic (ƒ) — expected and accepted.
// Login/signup/auth live outside this group and keep their own chrome.

import { redirect } from "next/navigation";
import AppShell from "@/components/rail/AppShell";
import type { KeyMeta } from "@/components/ui/AtlasKeyPanel";
import { getAtlasKeyMeta } from "@/lib/atlasKeyStore";
import { devAllowed, readDevMode } from "@/lib/devModeServer";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import type { DevModeFlag } from "@/lib/useDevMode";

/** Fails CLOSED: any error (DevModeDbError before the migration included) reads as off, so the
 *  app renders with images hidden — never an error page. A missing profile row = off. */
async function readDevFlag(user: { id: string; email?: string | null }): Promise<DevModeFlag> {
  const allowed = devAllowed(user.email);
  if (!allowed) return { allowed: false, on: false };
  try {
    return { allowed, on: await readDevMode(createAdminClient(), user.id) };
  } catch (e) {
    console.error("(app) layout: dev mode read failed (reading as off):", e instanceof Error ? e.message : e);
    return { allowed, on: false };
  }
}

/** {set, last4} only — savedAt stays on the server. Any error reads as "not set" (the bar then
 *  asks for the key; the provider's focus re-read corrects it once the store answers). */
async function readKeyMeta(userId: string): Promise<KeyMeta> {
  try {
    const m = await getAtlasKeyMeta(createAdminClient(), userId);
    return { set: m.set, last4: m.last4 };
  } catch (e) {
    console.error("(app) layout: atlas key meta read failed (reading as not set):", e instanceof Error ? e.message : e);
    return { set: false, last4: null };
  }
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [devMode, keyMeta] = await Promise.all([readDevFlag(user), readKeyMeta(user.id)]);

  return (
    <AppShell initialDevMode={devMode} initialKeyMeta={keyMeta}>
      {children}
    </AppShell>
  );
}
