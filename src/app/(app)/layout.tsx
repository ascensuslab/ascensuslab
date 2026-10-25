// The (app) group's layout — a SERVER component since 2026-09-26. One server pass per page
// load: who the user is (no user → /login; middleware.ts gates every request already, this is
// the belt-and-braces that used to be a client-side getUser effect), then the Atlas key state,
// handed to the client <AppShell> as its provider's starting state. Before, the client fetched
// the Atlas key route up to five times per load. (The dev-mode flag rode along here until the
// image pipeline was removed, 2026-09-26.)
//
// Hairline (slice U0, 2026-10-12): the same pass also reads the account's name (the menu's identity) and the default
// ambient still — the account's newest finished output's (the Feed's table, `generations`): a video's poster sibling
// (src/lib/poster.ts), a picture itself, through the 400 px thumb variant (it is blurred 80 px — the original is never
// needed). The three reads run together; any of them failing falls back (no keys · the email · no still = the veil).
//
// Reading cookies makes every (app) route dynamic (ƒ) — expected and accepted.
// Login/signup/auth live outside this group and keep their own chrome.

import { redirect } from "next/navigation";
import AppShell from "@/components/shell/AppShell";
import "@/components/models/models.css";
import "@/components/run/run-sheet.css"; // the preset menu + dialog the editor opens (RunPresetDialog — what is left of the Run sheet's sheet, U8)
import "@/components/search/search.css"; // Search · ⌘K, the palette + the phone screen (Hairline A2, 2026-10-13)
import { NO_KEYS, type KeyState } from "@/lib/atlasKeys";
import { getAtlasKeyState } from "@/lib/atlasKeyStore";
import { isOwnStorageUrl } from "@/lib/media";
import { posterUrlOf } from "@/lib/poster";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { thumbUrl } from "@/lib/thumb";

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

/** The profile's username, else null (the email stands in), and whether the account is switched off (H1, 2026-10-24:
 *  the kill switch here too — a page load of a deactivated account goes to /login, like the middleware; a read error
 *  fails open here, as the middleware's does: the API routes are the closed gate). */
async function readProfile(userId: string): Promise<{ name: string | null; deactivated: boolean }> {
  try {
    const { data } = await createAdminClient().from("profiles").select("username, is_active").eq("id", userId).maybeSingle();
    const row = data as { username?: unknown; is_active?: unknown } | null;
    const n = row?.username;
    return { name: typeof n === "string" && n.trim() ? n.trim() : null, deactivated: row?.is_active === false };
  } catch {
    return { name: null, deactivated: false };
  }
}

const PICTURE_RE = /\.(png|jpe?g|webp|avif)(?:[?#]|$)/i;

/** The default ambient still: the newest finished output on our storage (a video → its poster, a picture → itself),
 *  as the 400 px variant; null when there is none or the read fails (the veil alone). One admin read of the newest
 *  few finished rows (the first one with a usable output wins — a 3D file or another host's URL is skipped). */
async function readAmbient(userId: string): Promise<string | null> {
  try {
    const { data } = await createAdminClient()
      .from("generations")
      .select("image_urls")
      .eq("user_id", userId)
      .eq("status", "completed")
      .not("image_urls", "is", null)
      .order("created_at", { ascending: false })
      .limit(10);
    for (const row of (data ?? []) as { image_urls: unknown }[]) {
      const urls = Array.isArray(row.image_urls) ? row.image_urls : [];
      for (const u of urls) {
        if (typeof u !== "string" || !isOwnStorageUrl(u)) continue;
        const still = posterUrlOf(u) ?? (PICTURE_RE.test(u) ? u : null);
        if (still) return thumbUrl(still, 400);
      }
    }
    return null;
  } catch (e) {
    console.error("(app) layout: ambient read failed (the veil alone):", e instanceof Error ? e.message : e);
    return null;
  }
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // the session from the JWT (getClaims — verified locally, H1 / P6; no Auth round trip per page load)
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims().catch(() => ({ data: null }));
  const userId = typeof data?.claims?.sub === "string" ? data.claims.sub : "";
  if (!userId) redirect("/login");

  const [keyMeta, profile, ambient] = await Promise.all([readKeyState(userId), readProfile(userId), readAmbient(userId)]);
  if (profile.deactivated) redirect("/login?error=deactivated");
  const name = profile.name;
  const email = typeof data?.claims?.email === "string" && data.claims.email ? data.claims.email : null;

  return (
    <AppShell initialKeyMeta={keyMeta} account={{ name: name ?? email ?? "", email }} ambient={ambient}>
      {children}
    </AppShell>
  );
}
