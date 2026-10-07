// The (app) group's layout — a SERVER component since 2026-09-26. One server pass per page
// load: who the user is (no user → /login; middleware.ts gates every request already, this is
// the belt-and-braces that used to be a client-side getUser effect), then the Atlas key state,
// handed to the client <AppShell> as its provider's starting state. Before, the client fetched
// the Atlas key route up to five times per load. (The dev-mode flag rode along here until the
// image pipeline was removed, 2026-09-26.)
//
// Reading cookies makes every (app) route dynamic (ƒ) — expected and accepted.
// Login/signup/auth live outside this group and keep their own chrome.

import { redirect } from "next/navigation";
import AppShell from "@/components/rail/AppShell";
// the carousel's own stylesheet (2026-10-04: the Studio bar, the gallery group, the lightbox, History, the character
// page, Bulk › Carousels) — loaded here, not by the components, so the pure goldens can import them (tsx loads no CSS)
import "@/components/carousel/carousel.css";
import "@/components/models/models.css";
import "@/components/run/run-sheet.css"; // the Run sheet (mounted once in AppShell, 2026-10-08)
import { NO_KEYS, type KeyState } from "@/lib/atlasKeys";
import { getAtlasKeyState } from "@/lib/atlasKeyStore";
import { createAdminClient, createClient } from "@/lib/supabase/server";

/** The key state (names + last four only — never a key; since 2026-09-26 every key of the account
 *  and which one is active). Any error reads as "no keys" (the bar then asks for a key; the
 *  provider's focus re-read corrects it once the store answers). */
async function readKeyState(userId: string): Promise<KeyState> {
  try {
    return await getAtlasKeyState(createAdminClient(), userId);
  } catch (e) {
    console.error("(app) layout: atlas key state read failed (reading as no keys):", e instanceof Error ? e.message : e);
    return NO_KEYS;
  }
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const keyMeta = await readKeyState(user.id);

  return <AppShell initialKeyMeta={keyMeta}>{children}</AppShell>;
}
