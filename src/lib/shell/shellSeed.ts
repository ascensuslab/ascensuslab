// The (app) layout's reads (moved out of src/app/(app)/layout.tsx on 2026-12-12 for OP9's early flush, unchanged): the
// profile first (the name, the kill switch, the ACCOUNT the person acts for), then the key states, the ambient still,
// the team seed and the RV gate together. Every reader already falls back on an error (no keys · the email · the solo
// seed · no still · RV off); since the layout's head now leaves BEFORE these reads (a Suspense boundary over them),
// each read is also bounded: one that has not answered within SHELL_READ_MS gives its fallback, so a hung read can
// never leave a page on the empty fallback after the head went out.

import { NO_PROVIDER_KEYS, type ProviderKeyStates } from "@/lib/providerKeys";
import { getProviderKeyStates } from "@/lib/providerKeyStore";
import { isOwnStorageUrl } from "@/lib/media";
import { displayStillOf } from "@/lib/poster";
import { createAdminClient } from "@/lib/supabase/server";
import { agencyOwnerSeat, rvAllowedFor } from "@/lib/voice/ownerGate";
import { thumbUrl } from "@/lib/thumb";
import { soloSeed, type TeamRole, type TeamSeed } from "@/lib/team";
import { readTeamSeed } from "@/lib/teamStore";

/** a layout read that has not answered by then gives its fallback (they answer in 20–60 ms on www) */
export const SHELL_READ_MS = 3_000;

/** `p`, or `fallback` once `ms` pass without an answer (the late answer is then ignored); a rejection → `fallback` too.
 *  Never rejects, never leaves a timer behind. */
export function within<T>(p: Promise<T>, ms: number, fallback: T, what: string): Promise<T> {
  return new Promise<T>((resolve) => {
    const t = setTimeout(() => {
      console.error(`(app) layout: ${what} gave no answer in ${ms} ms (its fallback is used)`);
      resolve(fallback);
    }, ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(t);
        console.error(`(app) layout: ${what} failed (its fallback is used):`, e instanceof Error ? e.message : e);
        resolve(fallback);
      },
    );
  });
}

/** Every provider's key state (names + last four only — never a key; every key of the account and which one is active
 *  per provider). Any error reads as "no keys" (the bar then asks for a key; the provider's focus re-read corrects it
 *  once the store answers). */
export async function readKeyStates(userId: string): Promise<ProviderKeyStates> {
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
export async function readProfile(userId: string): Promise<ShellProfile> {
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
    return profileFallback(userId);
  }
}

/** the team seed (teamStore.readTeamSeed — any failure there is the individual seed already; here the client too) */
export async function readTeam(accountId: string, actor: { id: string; name: string; role: TeamRole }): Promise<TeamSeed> {
  try {
    return await readTeamSeed(createAdminClient(), accountId, actor);
  } catch {
    return teamFallback(accountId, actor);
  }
}

/** the individual seed readTeam gives on an error (and the deadline gives) */
export const teamFallback = (accountId: string, actor: { id: string; name: string; role: TeamRole }): TeamSeed => ({
  ...soloSeed(actor.id, actor.name),
  role: actor.role,
  account: { id: accountId, name: actor.id === accountId ? actor.name : "" },
});

/** an owner's seed read before the profile answered (no name yet): the person's own name where the rows gave none (the
 *  workspaces' personal entry too) */
export function namedSeed(seed: TeamSeed, name: string): TeamSeed {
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
export async function readAmbient(userId: string): Promise<string | null> {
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

export type ShellProfile = { name: string | null; deactivated: boolean; accountId: string; teamReady: boolean };
/** what readProfile gives on an error: no name (the email stands in), not deactivated (fails open, as the middleware's
 *  read: the API routes are the closed gate), the person's own account */
export const profileFallback = (userId: string): ShellProfile => ({ name: null, deactivated: false, accountId: userId, teamReady: false });

/** step 1: the profile, bounded */
export function readShellProfile(userId: string, ms = SHELL_READ_MS): Promise<ShellProfile> {
  return within(readProfile(userId), ms, profileFallback(userId), "the profile read");
}

/** step 2: the key states, the ambient still, the team seed, the RV gate and the agency seat (VA1: who is offered "View
 *  as a manager") together, each bounded */
export function readShellRest(
  { accountId, userId, display, email, role }: { accountId: string; userId: string; display: string; email: string | null; role: TeamRole },
  ms = SHELL_READ_MS,
): Promise<[ProviderKeyStates, string | null, TeamSeed, boolean, boolean]> {
  const actor = { id: userId, name: display, role };
  return Promise.all([
    within(readKeyStates(accountId), ms, NO_PROVIDER_KEYS, "the key states read"),
    within(readAmbient(accountId), ms, null, "the ambient read"),
    within(readTeam(accountId, actor), ms, teamFallback(accountId, actor), "the team read"),
    within(rvAllowedFor(email, userId), ms, false, "the RV gate read"),
    within(agencyOwnerSeat(userId), ms, false, "the agency seat read"),
  ]);
}
