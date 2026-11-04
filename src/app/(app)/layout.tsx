// The (app) group's layout — a SERVER component since 2026-09-26. One server pass per page
// load: who the user is (no user → /login; middleware.ts gates every request already, this is
// the belt-and-braces that used to be a client-side getUser effect), then the key states (PK1, 2026-10-30: every
// provider's — Atlas Cloud · OpenRouter · RunPod — in one read),
// handed to the client <AppShell> as its provider's starting state. Before, the client fetched
// the Atlas key route up to five times per load. (The dev-mode flag rode along here until the
// image pipeline was removed, 2026-09-26.)
//
// Hairline (slice U0, 2026-10-12): the same pass also reads the account's name (the menu's identity) and the default
// ambient still — the account's newest finished output's (the Feed's table, `generations`): a video's poster sibling
// (src/lib/poster.ts), a picture itself, through the 400 px thumb variant (it is blurred 80 px — the original is never
// needed). The three reads run together; any of them failing falls back (no keys · the email · no still = the veil).
//
// TM1 (2026-11-04 — docs/TEAM.md): the session's sub is the PERSON; the profile read answers their ACCOUNT too
// (profiles.account_id — an owner's is their own id; before phase-by: the person's own). The keys and the ambient are the
// ACCOUNT's (every row's user_id); the menu's name is the PERSON's; the team seed (teamStore.readTeamSeed — the account's
// live people, team mode) goes to AppShell → useTeam(). A member who was removed is deactivated → /login as before.
//
// Reading cookies makes every (app) route dynamic (ƒ) — expected and accepted.
// Login/signup/auth live outside this group and keep their own chrome.

import { redirect } from "next/navigation";
import AppShell from "@/components/shell/AppShell";
import "@/components/models/models.css";
import "@/components/run/run-sheet.css"; // the preset menu + dialog the editor opens (RunPresetDialog — what is left of the Run sheet's sheet, U8)
import "@/components/search/search.css"; // Search · ⌘K, the palette + the phone screen (Hairline A2, 2026-10-13)
import { NO_PROVIDER_KEYS, type ProviderKeyStates } from "@/lib/providerKeys";
import { getProviderKeyStates } from "@/lib/providerKeyStore";
import { isOwnStorageUrl } from "@/lib/media";
import { posterUrlOf } from "@/lib/poster";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { thumbUrl } from "@/lib/thumb";
import { soloSeed, type TeamRole, type TeamSeed } from "@/lib/team";
import { readTeamSeed } from "@/lib/teamStore";

/** Every provider's key state (names + last four only — never a key; every key of the account and which one is active
 *  per provider). Any error reads as "no keys" (the bar then asks for a key; the provider's focus re-read corrects it
 *  once the store answers). */
async function readKeyStates(userId: string): Promise<ProviderKeyStates> {
  try {
    return await getProviderKeyStates(createAdminClient(), userId);
  } catch (e) {
    console.error("(app) layout: key states read failed (reading as no keys):", e instanceof Error ? e.message : e);
    return NO_PROVIDER_KEYS;
  }
}

/** The profile's username, else null (the email stands in), and whether the account is switched off (H1, 2026-10-24:
 *  the kill switch here too — a page load of a deactivated account goes to /login, like the middleware; a read error
 *  fails open here, as the middleware's does: the API routes are the closed gate). TM1: + the ACCOUNT the person acts
 *  for (profiles.account_id; phase-by not applied → the column is missing → their own id, `teamReady` false). */
async function readProfile(userId: string): Promise<{ name: string | null; deactivated: boolean; accountId: string; teamReady: boolean }> {
  try {
    const admin = createAdminClient();
    const read = (cols: string) => admin.from("profiles").select(cols).eq("id", userId).maybeSingle();
    let teamReady = true;
    let { data, error } = await read("username, is_active, account_id");
    if (error && (error.code === "42703" || error.code === "PGRST204")) {
      teamReady = false;
      ({ data, error } = await read("username, is_active"));
    }
    const row = data as { username?: unknown; is_active?: unknown; account_id?: unknown } | null;
    const n = row?.username;
    const acc = teamReady && typeof row?.account_id === "string" && row.account_id ? row.account_id.toLowerCase() : userId;
    return { name: typeof n === "string" && n.trim() ? n.trim() : null, deactivated: row?.is_active === false, accountId: acc, teamReady };
  } catch {
    return { name: null, deactivated: false, accountId: userId, teamReady: false };
  }
}

/** TM1: the team seed (teamStore.readTeamSeed — any failure there is the individual seed already; here the client too) */
async function readTeam(accountId: string, actor: { id: string; name: string; role: TeamRole }): Promise<TeamSeed> {
  try {
    return await readTeamSeed(createAdminClient(), accountId, actor);
  } catch {
    return { ...soloSeed(actor.id, actor.name), role: actor.role, account: { id: accountId, name: actor.id === accountId ? actor.name : "" } };
  }
}

/** an owner's seed read before the profile answered (no name yet): the person's own name where the rows gave none (TM1e:
 *  the workspaces' personal entry too) */
function namedSeed(seed: TeamSeed, name: string): TeamSeed {
  const fill = (p: { id: string; name: string }) => (p.name ? p : { ...p, name });
  return {
    ...seed,
    actor: fill(seed.actor),
    account: seed.account.id === seed.actor.id ? fill(seed.account) : seed.account,
    people: seed.people.map((p) => (p.id === seed.actor.id ? fill(p) : p)),
    workspaces: { ...seed.workspaces, personal: fill(seed.workspaces.personal) },
  };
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

  // TM1: the reads go together as the person's own account (every owner's — no extra round trip); a MEMBER's profile names
  // the owner's account, and the account's keys, ambient and team are read again for it
  const [profile, ownKeys, ownAmbient, ownTeam] = await Promise.all([
    readProfile(userId),
    readKeyStates(userId),
    readAmbient(userId),
    readTeam(userId, { id: userId, name: "", role: "owner" }),
  ]);
  if (profile.deactivated) redirect("/login?error=deactivated");
  const accountId = profile.accountId;
  const name = profile.name;
  const email = typeof data?.claims?.email === "string" && data.claims.email ? data.claims.email : null;
  const display = name ?? email ?? "";
  const role: TeamRole = accountId === userId ? "owner" : "member";
  const [keyStates, ambient, team] =
    role === "member"
      ? await Promise.all([readKeyStates(accountId), readAmbient(accountId), readTeam(accountId, { id: userId, name: display, role })])
      : [ownKeys, ownAmbient, profile.teamReady ? namedSeed(ownTeam, display) : undefined];

  return (
    <AppShell initialKeyStates={keyStates} account={{ name: name ?? email ?? "", email }} ambient={ambient} team={team}>
      {children}
    </AppShell>
  );
}
