// The (app) layout's reads (moved out of src/app/(app)/layout.tsx on 2026-12-12 for OP9's early flush, unchanged): the
// profile first (the name, the kill switch, the ACCOUNT the person acts for), then the key states, the ambient still,
// the team seed and the RV gate together. Every reader already falls back on an error (no keys · the email · the solo
// seed · no still · RV off); each read is also bounded: one that has not answered within SHELL_READ_MS gives its
// fallback, so a hung read never holds the page for good (before OP9 a hung read meant no answer at all).
// OP9 (ii): the layout asks all of it in ONE database call first (readShellOne + shellRestOf, at the end of this file);
// these reads are its fallback (the function not applied yet, an error, no answer in time).

import { NO_PROVIDER_KEYS, type ProviderKeyStates } from "@/lib/providerKeys";
import { getProviderKeyStates, keyStatesOfRows, type KeyRow } from "@/lib/providerKeyStore";
import { isOwnStorageUrl } from "@/lib/media";
import { displayStillOf } from "@/lib/poster";
import { createAdminClient } from "@/lib/supabase/server";
import { agencyAccountId, agencyOwnerSeat, keepSeat, rvAllowedFor } from "@/lib/voice/ownerGate";
import { thumbUrl } from "@/lib/thumb";
import { soloSeed, type TeamRole, type TeamSeed } from "@/lib/team";
import { readTeamSeed, teamSeedOfRows, type MemberRow, type NameRow, type SeatRow } from "@/lib/teamStore";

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
    return profileOfRow(data as ProfileRow | null, userId, teamReady);
  } catch {
    return profileFallback(userId);
  }
}

type ProfileRow = { username?: unknown; is_active?: unknown; account_id?: unknown };
/** the profile row (or none) → what the layout uses of it. Pure: readProfile and the one-read seed both map here. */
export function profileOfRow(row: ProfileRow | null | undefined, userId: string, teamReady = true): ShellProfile {
  const n = row?.username;
  const acc = teamReady && typeof row?.account_id === "string" && row.account_id ? row.account_id.toLowerCase() : userId;
  return { name: typeof n === "string" && n.trim() ? n.trim() : null, deactivated: row?.is_active === false, accountId: acc, teamReady };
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
    return ambientOfRows((data ?? []) as { image_urls: unknown }[]);
  } catch (e) {
    console.error("(app) layout: ambient read failed (the veil alone):", e instanceof Error ? e.message : e);
    return null;
  }
}

/** the newest finished rows' image_urls (newest first) → the ambient still, or null. Pure. */
export function ambientOfRows(rows: readonly { image_urls: unknown }[]): string | null {
  for (const row of rows) {
    const urls = Array.isArray(row.image_urls) ? row.image_urls : [];
    for (const u of urls) {
      if (typeof u !== "string" || !isOwnStorageUrl(u)) continue;
      const still = displayStillOf(u) ?? (PICTURE_RE.test(u) ? u : null);
      if (still) return thumbUrl(still, 400);
    }
  }
  return null;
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

// ── OP9 (ii), 2026-12-12: the same reads in ONE database call ────────────────────────────────────────────────────────
// public.shell_seed(p_person, p_agency) (supabase/2026-12-12-op9-shell-seed.sql) answers the rows of all of the reads
// above in one round trip: the profile, the account's keys (names + last four only), its newest finished outputs'
// image_urls, its members, the person's seats and their accounts' names, and the agency seat. The shaping stays here,
// in the same pure functions the reads above use, so both ways give the same values. Missing (not applied yet: PGRST202
// / 42883) or no answer in SHELL_FN_MS → the reads above, and the function is asked again only after SHELL_FN_RETRY_MS
// (a slow database costs the deadline once a minute per instance, not on every page); any other error or another shape
// → the reads above. Each kind is logged once per process.

export const SHELL_FN = "shell_seed";
export const SHELL_FN_RETRY_MS = 60_000;
/** the one call's own deadline (it answers in tens of ms): shorter than the reads', so a hung call followed by both
 *  fallback steps stays near the reads' own worst case (1.5 + 3 + 3 s, then 3 + 3 s for the next minute) */
export const SHELL_FN_MS = 1_500;

export type ShellSeedRows = {
  profile: ProfileRow | null;
  keys: (KeyRow & { provider: string })[];
  ambient: { image_urls: unknown }[];
  members: MemberRow[];
  seats: SeatRow[];
  names: NameRow[];
  agency_seat: { role?: unknown; removed_at?: unknown } | null;
};

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
/** the function's answer has the shape the shaping expects. Pure. */
export function isShellSeedRows(v: unknown): v is ShellSeedRows {
  return (
    isObj(v) &&
    (v.profile === null || isObj(v.profile)) &&
    (v.agency_seat === null || isObj(v.agency_seat)) &&
    ["keys", "ambient", "members", "seats", "names"].every((k) => Array.isArray(v[k]))
  );
}

/** a "the function is not there" answer: PostgREST's PGRST202 or Postgres' 42883 */
export const fnMissing = (e: { code?: unknown } | null | undefined): boolean => e?.code === "PGRST202" || e?.code === "42883";

const fnState = { missingUntil: 0, loggedMissing: false, loggedSlow: false, loggedError: false };
/** the golden's reset (a new process) */
export const resetShellFn = () => Object.assign(fnState, { missingUntil: 0, loggedMissing: false, loggedSlow: false, loggedError: false });

const FN_TIMEOUT = Symbol("timeout");
/** One call of shell_seed → the profile and the rows; null = read the way above (missing, an error, no answer in time). */
export async function readShellOne(userId: string, ms = SHELL_FN_MS, now: () => number = Date.now): Promise<{ profile: ShellProfile; rows: ShellSeedRows } | null> {
  if (now() < fnState.missingUntil) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const call = (async () => {
      const { data, error } = await createAdminClient().rpc(SHELL_FN, { p_person: userId, p_agency: agencyAccountId() });
      if (error) throw Object.assign(new Error(error.message || String(error.code)), { code: error.code });
      if (!isShellSeedRows(data)) throw new Error("an answer of another shape");
      return data;
    })();
    // a call that fails after the deadline is nobody's to handle (the race has moved on): said so here, not left to the
    // race's own subscription (the audit's note on #365)
    void call.catch(() => {});
    const got = await Promise.race([call, new Promise<typeof FN_TIMEOUT>((r) => (timer = setTimeout(() => r(FN_TIMEOUT), ms)))]);
    if (got === FN_TIMEOUT) {
      // a slow database: not asked again for a minute (the reads, each bounded, carry the pages meanwhile)
      fnState.missingUntil = now() + SHELL_FN_RETRY_MS;
      if (!fnState.loggedSlow) console.error(`(app) layout: ${SHELL_FN} gave no answer in ${ms} ms; the layout reads as before (asked again after ${SHELL_FN_RETRY_MS / 1000} s; logged once)`);
      fnState.loggedSlow = true;
      return null;
    }
    return { profile: profileOfRow(got.profile, userId), rows: got };
  } catch (e) {
    if (fnMissing(e as { code?: unknown })) {
      fnState.missingUntil = now() + SHELL_FN_RETRY_MS;
      if (!fnState.loggedMissing) console.error(`(app) layout: ${SHELL_FN} is not in the database yet; the layout reads as before (asked again every ${SHELL_FN_RETRY_MS / 1000} s; logged once)`);
      fnState.loggedMissing = true;
    } else {
      if (!fnState.loggedError) console.error(`(app) layout: ${SHELL_FN} failed (the layout reads as before; logged once):`, e instanceof Error ? e.message : e);
      fnState.loggedError = true;
    }
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** readShellRest's five values from shell_seed's rows, with no read: the same pure shaping, and the agency seat row
 *  kept first (keepSeat) so the RV gate and the seat (the same calls as readShellRest's — "View as a manager" and the
 *  email rules as there) answer from it. The same order. */
export async function shellRestOf(
  rows: ShellSeedRows,
  { accountId, userId, display, email, role }: { accountId: string; userId: string; display: string; email: string | null; role: TeamRole },
): Promise<[ProviderKeyStates, string | null, TeamSeed, boolean, boolean]> {
  const actor = { id: userId, name: display, role };
  keepSeat(userId, rows.agency_seat);
  return Promise.all([
    keyStatesOfRows(rows.keys),
    ambientOfRows(rows.ambient),
    teamSeedOfRows(rows.members, rows.seats, rows.names, accountId, actor),
    within(rvAllowedFor(email, userId), SHELL_READ_MS, false, "the RV gate read"),
    within(agencyOwnerSeat(userId), SHELL_READ_MS, false, "the agency seat read"),
  ]);
}
