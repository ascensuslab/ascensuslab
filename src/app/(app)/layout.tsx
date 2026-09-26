// The (app) group's layout — a SERVER component since 2026-09-26. One server pass per page
// load: who the user is (no user → /login; middleware.ts gates every request already, this is
// the belt-and-braces that used to be a client-side getUser effect), then the Atlas key meta,
// handed to the client <AppShell> as its provider's starting state. Before, the client fetched
// the Atlas key route up to five times per load. (The dev-mode flag rode along here until the
// image pipeline was removed, 2026-09-26.)
//
// Reading cookies makes every (app) route dynamic (ƒ) — expected and accepted.
// Login/signup/auth live outside this group and keep their own chrome.

import { redirect } from "next/navigation";
import AppShell from "@/components/rail/AppShell";
import type { KeyMeta } from "@/components/ui/AtlasKeyPanel";
import { getAtlasKeyMeta } from "@/lib/atlasKeyStore";
import { createAdminClient, createClient } from "@/lib/supabase/server";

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

  const keyMeta = await readKeyMeta(user.id);

  return <AppShell initialKeyMeta={keyMeta}>{children}</AppShell>;
}
