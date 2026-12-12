// The (app) group's layout — a SERVER component. One server pass per page load: who the user is (no user → /login;
// the middleware gates every request already, this is belt-and-braces), every provider's key state in one read, the
// account's name (the menu's identity) and the default ambient still — the account's newest finished output (a video's
// poster sibling, src/lib/poster.ts, or a picture itself) through the 400 px thumb variant (it is blurred 80 px — the
// original is never needed). The reads run together; any failing falls back (no keys · the email · no still = the veil).
// All of it is handed to the client <AppShell> as its starting state.
//
// Teams (docs/TEAM.md): the session's sub is the PERSON; the profile read answers their ACCOUNT too
// (profiles.account_id — an owner's is their own id). The keys and the ambient are the ACCOUNT's (every row's user_id);
// the menu's name is the PERSON's; the team seed (teamStore.readTeamSeed) goes to AppShell → useTeam(). A removed member
// is deactivated → /login.
//
// Reading cookies makes every (app) route dynamic (ƒ) — expected and accepted.
// Login/signup/auth live outside this group and keep their own chrome.

import { redirect } from "next/navigation";
import AppShell from "@/components/shell/AppShell";
import "@/components/models/models.css";
import "@/components/search/search.css"; // Search · ⌘K, the palette + the phone screen
import "@/components/runTray/runTray.css"; // NT1 · the running-jobs tray (AppShell draws it)
import { NO_PROVIDER_KEYS, type ProviderKeyStates } from "@/lib/providerKeys";
import { getProviderKeyStates } from "@/lib/providerKeyStore";
import { isOwnStorageUrl } from "@/lib/media";
import { displayStillOf } from "@/lib/poster";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { agencyOwnerSeat, rvAllowedFor } from "@/lib/voice/ownerGate";
import { viewingAsManager } from "@/lib/viewAsServer";
import { thumbUrl } from "@/lib/thumb";
import { soloSeed, type TeamRole, type TeamSeed } from "@/lib/team";
import { readTeamSeed } from "@/lib/teamStore";
import { claimsOptions } from "@/lib/supabase/jwks";
import { seenRole } from "@/lib/viewAs";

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

/** The profile's username, else null (the email stands in), and whether the account is switched off (the kill switch
 *  here too — a page load of a deactivated account goes to /login; a read error fails open, as the middleware's does:
 *  the API routes are the closed gate). Also the ACCOUNT the person acts for (profiles.account_id; the column missing →
 *  their own id, `teamReady` false). */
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

/** the team seed (teamStore.readTeamSeed — any failure there is the individual seed already; here the client too) */
async function readTeam(accountId: string, actor: { id: string; name: string; role: TeamRole }): Promise<TeamSeed> {
  try {
    return await readTeamSeed(createAdminClient(), accountId, actor);
  } catch {
    return { ...soloSeed(actor.id, actor.name), role: actor.role, account: { id: accountId, name: actor.id === accountId ? actor.name : "" } };
  }
}

/** an owner's seed read before the profile answered (no name yet): the person's own name where the rows gave none (the
 *  workspaces' personal entry too) */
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
        const still = displayStillOf(u) ?? (PICTURE_RE.test(u) ? u : null);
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
  // the session from the JWT (getClaims — verified locally; no Auth round trip per page load)
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims(undefined, claimsOptions()).catch(() => ({ data: null }));
  const userId = typeof data?.claims?.sub === "string" ? data.claims.sub : "";
  if (!userId) redirect("/login");

  // Read profile first so team members don't waste 5 speculative DB queries on their personal account before re-reading the team's.
  const profile = await readProfile(userId);
  if (profile.deactivated) redirect("/login?error=deactivated");
  const accountId = profile.accountId;
  const name = profile.name;
  const email = typeof data?.claims?.email === "string" && data.claims.email ? data.claims.email : null;
  const display = name ?? email ?? "";
  const role: TeamRole = accountId === userId ? "owner" : "manager";
  const [keyStates, ambient, rawTeam, rv, seat, viewing] = await Promise.all([
    readKeyStates(accountId),
    readAmbient(accountId),
    readTeam(accountId, { id: userId, name: display, role }),
    rvAllowedFor(email, userId),
    agencyOwnerSeat(userId),
    viewingAsManager(),
  ]);
  const seeded = role === "manager" ? rawTeam : (profile.teamReady ? namedSeed(rawTeam, display) : undefined);
  // VA1 "View as a manager" (viewAs.ts): offered to the agency's owners, and to anyone the mode changes (an owner seat in
  // a team — so a browser left in the mode always shows the way back); while on, the seat reads as a manager here too
  const offered = seat || (accountId !== userId && seeded?.role === "owner");
  const team = seeded && viewing ? { ...seeded, role: seenRole(seeded.role, true, { accountId, personId: userId }) } : seeded;
  const viewAs = offered ? { on: viewing } : undefined;

  return (
    <AppShell initialKeyStates={keyStates} account={{ name: name ?? email ?? "", email, rv, viewAs }} ambient={ambient} team={team}>
      {children}
    </AppShell>
  );
}
